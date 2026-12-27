/**
 * Pull cloud history records page by page and merge them into local IndexedDB.
 */
import axios from "axios";
import {
  fetchCloudHistoryPage,
  type CloudHistoryPageResponse,
  type CloudHistoryRecord,
} from "@/services/history";
import { HISTORY_VISIT_SYNC_ENABLED } from "@/utils/constants";
import { upsertHistorySnapshots } from "@/utils/db";
import { getStorageValue } from "@/utils/storage";
import type { HistoryItem } from "@/utils/types";

const CLOUD_FETCH_PAGE_SIZE = 100;
const MAX_PAGE_RETRIES = 2;
const RETRY_BASE_DELAY_MS = 800;

const VALID_BUSINESSES = new Set<HistoryItem["business"]>([
  "archive",
  "pgc",
  "article",
  "article-list",
  "live",
  "cheese",
]);

export interface CloudDownloadProgress {
  totalCount: number;
  fetchedCount: number;
  mergedCount: number;
  skippedCount: number;
  currentPage: number;
  totalPages: number;
  cancelled: boolean;
  unauthorized: boolean;
  errorMessage: string;
}

export interface CloudDownloadOptions {
  signal?: AbortSignal;
  onProgress?: (progress: CloudDownloadProgress) => void;
}

const toPositiveSafeInt = (value: unknown): number | null => {
  const num = Number(value);
  return Number.isSafeInteger(num) && num > 0 ? num : null;
};

const toSafeIntAtLeast = (value: unknown, min: number): number | null => {
  if (value === null || value === undefined || value === "") return null;
  const num = Number(value);
  return Number.isSafeInteger(num) && num >= min ? num : null;
};

const toOptionalBoolean = (value: unknown): boolean | null => {
  if (typeof value === "boolean") return value;
  return null;
};

/**
 * Adapter that converts a server history row into a local HistoryItem,
 * stripping backend-only columns and normalizing nullable fields.
 */
export const normalizeCloudHistoryRecord = (record: CloudHistoryRecord): HistoryItem | null => {
  const id = toPositiveSafeInt(record?.id);
  const viewAt = toPositiveSafeInt(record?.view_at);
  if (
    id === null ||
    viewAt === null ||
    typeof record.business !== "string" ||
    !VALID_BUSINESSES.has(record.business as HistoryItem["business"])
  ) {
    return null;
  }

  const authorMid = Number(record.author_mid);
  const item: HistoryItem = {
    id,
    business: record.business as HistoryItem["business"],
    bvid: typeof record.bvid === "string" ? record.bvid : "",
    title: typeof record.title === "string" ? record.title : "",
    cover: typeof record.cover === "string" ? record.cover : "",
    view_at: viewAt,
    author_name: typeof record.author_name === "string" ? record.author_name : "",
    author_mid: Number.isSafeInteger(authorMid) && authorMid > 0 ? authorMid : 0,
    uploaded: true,
  };

  if (record.cid !== null && record.cid !== undefined && record.cid !== "") {
    item.cid = String(record.cid);
  }
  if (typeof record.tag_name === "string" && record.tag_name.length > 0) {
    item.tag_name = record.tag_name;
  }
  if (typeof record.uri === "string" && record.uri.length > 0) {
    item.uri = record.uri;
  }
  const progress = toSafeIntAtLeast(record.progress, -1);
  if (progress !== null) {
    item.progress = progress;
  }
  const duration = toSafeIntAtLeast(record.duration, 0);
  if (duration !== null) {
    item.duration = duration;
  }
  const isFav = toOptionalBoolean(record.is_fav);
  if (isFav !== null) {
    item.is_fav = isFav;
  }
  return item;
};

const isAbortError = (error: unknown, signal?: AbortSignal): boolean =>
  Boolean(signal?.aborted) ||
  axios.isCancel(error) ||
  (error instanceof Error && (error.name === "AbortError" || error.name === "CanceledError"));

const isUnauthorizedError = (error: unknown): boolean =>
  axios.isAxiosError(error) && error.response?.status === 401;

const shouldRetryError = (error: unknown, signal?: AbortSignal): boolean => {
  if (isAbortError(error, signal) || !axios.isAxiosError(error)) return false;
  const status = error.response?.status;
  return !status || status >= 500 || status === 429;
};

const extractDownloadErrorMessage = (error: unknown): string => {
  if (isUnauthorizedError(error)) {
    return "登录状态已失效，请重新登录后再试";
  }
  if (axios.isAxiosError(error)) {
    const data = error.response?.data as { error?: unknown; message?: unknown } | undefined;
    if (typeof data?.error === "string" && data.error.trim()) return data.error;
    if (typeof data?.message === "string" && data.message.trim()) return data.message;
    if (!error.response) return "网络连接失败，请检查网络后重试";
    return `云端服务异常（${error.response.status}），请稍后重试`;
  }
  if (error instanceof Error && error.message) return error.message;
  return "取回云端数据失败，请稍后重试";
};

const waitWithAbort = (ms: number, signal?: AbortSignal): Promise<void> =>
  new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException("Aborted", "AbortError"));
      return;
    }
    const onAbort = () => {
      clearTimeout(timer);
      reject(new DOMException("Aborted", "AbortError"));
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    signal?.addEventListener("abort", onAbort, { once: true });
  });

const fetchPageWithRetry = async (
  page: number,
  signal?: AbortSignal,
): Promise<CloudHistoryPageResponse> => {
  for (let attempt = 0; ; attempt++) {
    try {
      const response = await fetchCloudHistoryPage(page, CLOUD_FETCH_PAGE_SIZE, signal);
      if (!response || !Array.isArray(response.history) || !response.pagination) {
        throw new Error("云端返回的数据格式异常");
      }
      return response;
    } catch (error) {
      if (attempt >= MAX_PAGE_RETRIES || !shouldRetryError(error, signal)) throw error;
      await waitWithAbort(RETRY_BASE_DELAY_MS * (attempt + 1), signal);
    }
  }
};

const dedupeAndNormalizePage = (records: CloudHistoryRecord[], seenIds: Set<number>) => {
  let uniqueCount = 0;
  const validItems: HistoryItem[] = [];

  for (const record of records) {
    const numericId = toPositiveSafeInt(record?.id);
    if (numericId !== null) {
      if (seenIds.has(numericId)) continue;
      seenIds.add(numericId);
    }
    uniqueCount++;
    const normalized = normalizeCloudHistoryRecord(record);
    if (normalized) validItems.push(normalized);
  }

  return { uniqueCount, validItems };
};

export async function downloadCloudHistory(
  options: CloudDownloadOptions = {},
): Promise<CloudDownloadProgress> {
  const { signal, onProgress } = options;
  const recordVisits = await getStorageValue(HISTORY_VISIT_SYNC_ENABLED, false);
  const progress: CloudDownloadProgress = {
    totalCount: 0,
    fetchedCount: 0,
    mergedCount: 0,
    skippedCount: 0,
    currentPage: 0,
    totalPages: 0,
    cancelled: false,
    unauthorized: false,
    errorMessage: "",
  };
  const seenIds = new Set<number>();

  try {
    for (let page = 1; ; page++) {
      if (signal?.aborted) {
        progress.cancelled = true;
        onProgress?.({ ...progress });
        return progress;
      }

      const { history: rawRecords, pagination } = await fetchPageWithRetry(page, signal);
      if (signal?.aborted) {
        progress.cancelled = true;
        onProgress?.({ ...progress });
        return progress;
      }

      const remoteTotal = Number(pagination.totalCount) || 0;
      const remotePages = Number(pagination.totalPages) || 0;
      progress.totalCount = Math.max(progress.totalCount, remoteTotal);
      progress.totalPages = Math.max(progress.totalPages, remotePages);
      progress.currentPage = page;

      if (page === 1 && progress.totalCount === 0 && rawRecords.length === 0) {
        return progress;
      }

      const { uniqueCount, validItems } = dedupeAndNormalizePage(rawRecords, seenIds);
      const mergeResult =
        validItems.length > 0
          ? await upsertHistorySnapshots(validItems, "cloud", {
              recordVisits,
              markUploaded: true,
              preserveExistingOnSameView: true,
            })
          : { mergedCount: 0 };

      const pageMerged = mergeResult.mergedCount;
      progress.fetchedCount += uniqueCount;
      progress.mergedCount += pageMerged;
      progress.skippedCount += Math.max(0, uniqueCount - pageMerged);
      progress.totalCount = Math.max(progress.totalCount, progress.fetchedCount);
      onProgress?.({ ...progress });

      const reachedEnd =
        rawRecords.length === 0 ||
        !pagination.hasNextPage ||
        (remotePages > 0 && page >= remotePages);
      if (reachedEnd) break;
    }
  } catch (error) {
    if (isAbortError(error, signal)) {
      progress.cancelled = true;
    } else {
      progress.unauthorized = isUnauthorizedError(error);
      progress.errorMessage = extractDownloadErrorMessage(error);
    }
    onProgress?.({ ...progress });
  }

  return progress;
}
