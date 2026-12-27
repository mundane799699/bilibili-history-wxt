import { HistoryItem } from "@/utils/types";
import apiClient from "@/utils/apiClient";

export interface CloudHistoryRecord {
  id: number | string;
  business: string | null;
  bvid: string | null;
  cid: number | string | null;
  title: string | null;
  tag_name: string | null;
  cover: string | null;
  view_at: number | string | null;
  uri: string | null;
  author_name: string | null;
  author_mid: number | string | null;
  progress?: number | null;
  duration?: number | null;
  is_fav?: boolean | null;
}

export interface CloudHistoryPagination {
  page: number;
  pageSize: number;
  totalCount: number;
  totalPages: number;
  hasNextPage: boolean;
  hasPrevPage: boolean;
}

export interface CloudHistoryPageResponse {
  history: CloudHistoryRecord[];
  pagination: CloudHistoryPagination;
}

export const uploadBatchHistory = async (batch: HistoryItem[]) => {
  // Strip local-only upload marker before sending snapshots to /api/history.
  const payload = batch.map(({ uploaded: _uploaded, ...record }) => record);
  const response = await apiClient.post("/api/history", payload);
  return response;
};

export const fetchCloudHistoryPage = async (
  page: number,
  pageSize = 100,
  signal?: AbortSignal,
): Promise<CloudHistoryPageResponse> => {
  const response = await apiClient.get("/api/history", {
    params: { page, pageSize },
    signal,
  });
  return response as unknown as CloudHistoryPageResponse;
};
