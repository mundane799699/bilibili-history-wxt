/**
 * WebDAV 自动双向同步：先拉取远端并合并到本地，再把本地推送到远端，避免单向覆盖丢数据。
 */
import {
  DEFAULT_WEBDAV_SYNC_ITEMS,
  WEBDAV_AUTO_SYNC_ENABLED,
  WEBDAV_AUTO_SYNC_INTERVAL,
  WEBDAV_LAST_SYNC,
  WEBDAV_SYNC_ITEMS,
  WebDavSyncItems,
} from "@/utils/constants";
import { DATA_ITEMS } from "@/utils/backupDataItems";
import { getStorageValue, setStorageValue } from "@/utils/storage";
import { loadWebDavConfig, withWebDavOperationLock } from "@/utils/webdav";
import { syncWebDavItems } from "@/utils/webdavSync";
import { getMsUntilDue, singleFlight } from "./shared/utils";

/** 拉取 → 合并 → 推送（仅同步用户勾选的数据项） */
async function autoSyncWebDav(): Promise<void> {
  const config = await loadWebDavConfig();
  if (!config?.serverUrl) {
    console.log("WebDAV 未配置，跳过自动同步");
    return;
  }

  const enabledKeys = await getStorageValue<WebDavSyncItems>(
    WEBDAV_SYNC_ITEMS,
    DEFAULT_WEBDAV_SYNC_ITEMS,
  );
  const entries = DATA_ITEMS.filter((entry) => enabledKeys[entry.key]);
  if (entries.length === 0) {
    console.log("WebDAV 同步数据项均未勾选，跳过自动同步");
    return;
  }

  console.log(`开始 WebDAV 双向同步（${entries.map((entry) => entry.label).join("、")}）...`);
  const { downloaded, skippedDownloads, uploaded, skippedUploads } = await syncWebDavItems(
    config,
    entries,
  );
  console.log(
    `[WebDAV 同步] 下载 ${downloaded} 个文件（跳过未变化的 ${skippedDownloads} 个），上传 ${uploaded} 个文件（跳过未变化的 ${skippedUploads} 个）`,
  );

  await setStorageValue(WEBDAV_LAST_SYNC, Date.now());
}

/** 同一时刻只跑一次；withWebDavOperationLock 还会与前端页面的手动 WebDAV 操作互斥 */
const runWebDavSyncOnce = singleFlight(() => withWebDavOperationLock(autoSyncWebDav));

/** 定时任务：开启了自动同步且距上次同步超过设定间隔才执行 */
export async function runScheduledWebDavSync(): Promise<void> {
  const enabled = await getStorageValue(WEBDAV_AUTO_SYNC_ENABLED, false);
  if (!enabled) return;

  const intervalMinutes = await getStorageValue(WEBDAV_AUTO_SYNC_INTERVAL, 30);
  const msUntilDue = await getMsUntilDue(WEBDAV_LAST_SYNC, intervalMinutes);
  if (msUntilDue > 0) {
    console.log(`WebDAV 自动同步：还需 ${Math.ceil(msUntilDue / 60_000)} 分钟，暂时跳过`);
    return;
  }

  await runWebDavSyncOnce();
}
