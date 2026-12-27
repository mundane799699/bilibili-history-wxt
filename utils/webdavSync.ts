import type { DataItemDef } from "./backupDataItems";
import {
  getDeletedHistoryIds,
  getTotalHistoryCount,
  getWebDavHistoryBackup,
  mergeHistoryV2Backup,
  getHistoryTombstoneCount,
  smartMergeHistory,
} from "./db";
import { ensureDirectory, type WebDavConfig } from "./webdav";
import { createWebDavTransferSession, digestArray, digestHistoryV2 } from "./webdavTransfer";

export const HISTORY_V2_FILE = "history-v2.json";

/** 手动和定时双向同步共用。先完成所有合并才允许推送，单向备份/恢复不走缓存。 */
export async function syncWebDavItems(
  config: WebDavConfig,
  items: DataItemDef[],
  onProgress?: (progress: { current: number; total: number; message: string }) => void,
) {
  if (!(await ensureDirectory(config))) throw new Error("WebDAV 备份目录创建失败");
  const transfer = await createWebDavTransferSession(config);
  const total = items.length * 2;
  try {
    for (const [current, item] of items.entries()) {
      onProgress?.({ current, total, message: `步骤 1/2：拉取${item.label}...` });
      if (item.key === "history") {
        await transfer.pull(item.file, {
          digest: digestArray,
          hasLocalData: async ({ count }) => (await getTotalHistoryCount("content")) >= count,
          merge: async (data) => smartMergeHistory(data, await getDeletedHistoryIds()),
        });
        await transfer.pull(HISTORY_V2_FILE, {
          digest: digestHistoryV2,
          hasLocalData: async ({ count, contentCount, tombstoneCount }) => {
            // 旧缓存缺少分表计数，重新合并一次，避免把部分丢失的数据推到远端。
            if (contentCount === undefined || tombstoneCount === undefined) return false;
            const [visits, contents, deleted] = await Promise.all([
              getTotalHistoryCount("visit"),
              getTotalHistoryCount("content"),
              getHistoryTombstoneCount(),
            ]);
            return visits >= count && contents >= contentCount && deleted >= tombstoneCount;
          },
          merge: mergeHistoryV2Backup,
        });
      } else {
        await transfer.pull(item.file, {
          digest: digestArray,
          hasLocalData: async ({ count }) => (await item.getAll()).length >= count,
          merge: item.merge,
        });
      }
    }
    for (const [index, item] of items.entries()) {
      onProgress?.({
        current: items.length + index,
        total,
        message: `步骤 2/2：推送${item.label}...`,
      });
      if (item.key === "history") {
        const { backup } = await getWebDavHistoryBackup();
        await transfer.push(HISTORY_V2_FILE, backup, { digest: digestHistoryV2 });
      } else {
        await transfer.push(item.file, await item.getAll(), { digest: digestArray });
      }
    }
    return transfer.stats;
  } finally {
    await transfer.finish();
  }
}
