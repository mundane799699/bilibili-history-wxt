export interface HistoryItem {
  bvid: string;
  title: string;
  cover: string;
  tag_name?: string;
  business: "archive" | "pgc" | "article" | "article-list" | "live" | "cheese";
  view_at: number;
  id: number;
  cid?: string;
  author_name: string;
  author_mid: number;
  uri?: string;
  uploaded?: boolean;
  progress?: number;
  duration?: number;
  is_fav?: boolean;
}

export type HistoryDisplayMode = "content" | "visit";

export type HistoryEventSource = "bilibili" | "legacy-import" | "webdav" | "migration" | "cloud";

export interface HistoryEvent extends Omit<HistoryItem, "uploaded"> {
  event_id: string;
  content_key: string;
  observed_at: number;
  schema_version: 1;
}

export interface HistoryTombstone {
  tombstone_id: string;
  scope: "event" | "content" | "legacy-id";
  content_key?: string;
  event_id?: string;
  legacy_id?: number;
  deleted_through_view_at: number;
  deleted_at: number;
  source: "extension-ui" | "bilibili-page" | "import";
}

export type HistoryListItem = HistoryItem | HistoryEvent;

export interface HistoryCursor {
  view_at: number;
  event_id?: string;
  id?: number;
}

export interface HistoryV2Backup {
  schemaVersion: 2;
  /** WebDAV 的独立文件用 snapshot_only 标记只需还原到 history 的快照。 */
  events: (HistoryEvent & { snapshot_only?: true })[];
  tombstones: HistoryTombstone[];
  updatedAt: number;
}

export interface LikedMusic {
  bvid: string;
  title: string;
  author: string;
  mid: number;
  pic: string;
  added_at: number;
}

export interface DBConfig {
  name: string;
  version: number;
  stores: {
    history: {
      keyPath: string;
      indexes: string[];
    };
    historyEvents: {
      keyPath: string;
      indexes: string[];
    };
    historyTombstones: {
      keyPath: string;
      indexes: string[];
    };
    likedMusic: {
      keyPath: string;
      indexes: string[];
    };
    favFolders: {
      keyPath: string;
      indexes: string[];
    };
    favResources: {
      keyPath: string | string[];
      indexes: string[];
    };
    subscribedCollections: {
      keyPath: string;
      indexes: string[];
    };
    subscribedCollectionResources: {
      keyPath: string;
      indexes: string[];
    };
  };
}

export interface SyncResponse {
  code: number;
  message: string;
  data: {
    list: HistoryItem[];
    has_more: boolean;
  };
}

export interface SyncHistoryRequest {
  action: "syncHistory";
  isFullSync: boolean;
}

export type SyncHistoryResponse =
  { success: true; message: string } | { success: false; error: string };

/** 历史记录同步的实时进度，只在内存中，后台每同步完一页通过 HistorySyncProgressMessage 广播 */
export interface HistorySyncProgress {
  status: "syncing" | "success" | "error";
  mode: "full" | "incremental";
  /** 已拉取的页数 */
  pages: number;
  /** 已从 B 站拉取的记录条数 */
  fetchedItems: number;
  /** 其中本地此前没有的新观看记录数 */
  newItems: number;
  /** 本次同步拉到的最新一条记录的观看时间（秒） */
  newestViewAt: number;
  /** 已回溯到的最早观看时间（秒），0 表示还没拉到数据 */
  oldestViewAt: number;
  /** 增量同步的目标水位（秒）：回溯到这里即结束，可据此估算进度；全量同步为 0 */
  targetViewAt: number;
  startedAt: number;
  updatedAt: number;
}

export interface HistorySyncProgressMessage {
  action: "historySyncProgress";
  progress: HistorySyncProgress;
}

export type LocalHistoryBackupErrorCode =
  | "NOT_ENABLED"
  | "NO_DIRECTORY"
  | "PERMISSION_REQUIRED"
  | "EMPTY_HISTORY_ANOMALY"
  | "READ_FAILED"
  | "WRITE_FAILED";

export interface LocalHistoryBackupRequest {
  action: "runLocalHistoryBackup";
  allowEmpty?: boolean;
}

export interface LocalHistoryBackupResult {
  success: boolean;
  fileName?: string;
  recordCount?: number;
  contentCount?: number;
  eventCount?: number;
  summary?: string;
  completedAt?: number;
  cleanupWarning?: string;
  errorCode?: LocalHistoryBackupErrorCode;
  error?: string;
}

export interface SyncFavoriteFolderRequest {
  action: "syncFavoriteFolder";
  folderId: number;
  folderTitle?: string;
  isFullSync: boolean;
}

export type SyncFavoriteFolderResponse =
  | {
      success: true;
      message: string;
      folderId: number;
      mode: "incremental" | "full";
    }
  | {
      success: false;
      error: string;
      status?: "paused" | "interrupted" | "error";
      nextPage?: number;
      retryAfter?: number;
    };

export interface SyncAllFavoriteFoldersRequest {
  action: "syncAllFavoriteFolders";
  folders: { id: number; title: string }[];
  isFullSync: boolean;
}

export type SyncAllFavoriteFoldersResponse =
  | {
      success: true;
      message: string;
      mode: "incremental" | "full";
    }
  | {
      success: false;
      error: string;
      status?: "paused" | "interrupted" | "error";
      currentFolderIndex?: number;
      currentFolderId?: number | null;
      nextPage?: number;
      retryAfter?: number;
    };

export type AllFavoriteFoldersSyncProgressStatus =
  "syncing" | "paused" | "interrupted" | "success" | "error";

export interface AllFavoriteFoldersSyncProgress {
  status: AllFavoriteFoldersSyncProgressStatus;
  mode: "full" | "incremental";
  currentFolderIndex: number;
  currentFolderId: number | null;
  currentFolderTitle: string;
  completedCount: number;
  totalFolders: number;
  failedFolders: { id: number; title: string; error: string }[];
  folderIds: number[];
  currentPage: number;
  nextPage: number;
  processedItems: number;
  totalItems: number;
  onlineResourceIds: number[];
  startedAt: number;
  updatedAt: number;
  message?: string;
  errorKind?: FavoriteFolderSyncErrorKind;
  retryAfter?: number;
  rateLimitCount?: number;
}

export type FavoriteFolderSyncProgressStatus =
  "syncing" | "paused" | "interrupted" | "success" | "error";

export type FavoriteFolderSyncErrorKind =
  "rate_limited" | "auth" | "network" | "server" | "data" | "unknown";

export interface FavoriteFolderSyncProgress {
  folderId: number;
  folderTitle: string;
  mode: "incremental" | "full";
  status: FavoriteFolderSyncProgressStatus;
  currentPage: number;
  nextPage: number;
  processedItems: number;
  totalItems: number;
  onlineResourceIds: number[];
  startedAt: number;
  updatedAt: number;
  message?: string;
  errorKind?: FavoriteFolderSyncErrorKind;
  retryAfter?: number;
  rateLimitCount?: number;
}

export interface RefreshFavoriteFoldersRequest {
  action: "refreshFavoriteFolders";
}

export type RefreshFavoriteFoldersResponse =
  { success: true; folderCount: number } | { success: false; error: string };

export interface FavoriteFolder {
  id: number;
  fid: number;
  mid: number;
  attr: number;
  title: string;
  fav_state: number;
  media_count: number;
  index: number; // API返回的顺序
}

export interface FavoriteResource {
  id: number; // 收藏夹内的资源ID
  type: number;
  title: string;
  cover: string;
  intro: string;
  duration: number;
  upper: {
    mid: number;
    name: string;
    face: string;
  };
  cnt_info: {
    collect: number;
    play: number;
    danmaku: number;
  };
  link: string;
  ctime: number;
  pubtime: number;
  fav_time: number;
  bv_id: string; // 有时候是 bvid
  bvid: string;
  folder_id: number; // 关联的收藏夹ID
  index: number; // 在收藏夹中的顺序
}

export interface SubscribedCollection {
  id: number;
  mid: number;
  title: string;
  cover: string;
  intro: string;
  ctime: number;
  mtime: number;
  media_count: number;
  upper: {
    mid: number;
    name: string;
    face: string;
  };
  index: number;
}

export interface SubscribedCollectionResource {
  id: string;
  collection_id: number;
  aid: number;
  bvid: string;
  title: string;
  cover: string;
  duration: number;
  author_name: string;
  author_mid: number;
  pubdate: number;
  index: number;
}
