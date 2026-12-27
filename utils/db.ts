import {
  DBConfig,
  HistoryCursor,
  HistoryDisplayMode,
  HistoryEvent,
  HistoryEventSource,
  HistoryItem,
  HistoryListItem,
  HistoryTombstone,
  HistoryV2Backup,
  LikedMusic,
  SubscribedCollection,
  SubscribedCollectionResource,
} from "./types";
import dayjs from "dayjs";
import { recordStorageWarning } from "./storageHealth";
import { getStorageValue, setStorageValue } from "./storage";
import {
  DELETED_HISTORY_IDS,
  HISTORY_EVENT_MIGRATION_REPORT,
  HISTORY_LEGACY_TOMBSTONES_MIGRATED,
} from "./constants";

const DB_CONFIG: DBConfig = {
  name: "bilibiliHistory",
  version: 8,
  stores: {
    history: {
      keyPath: "id",
      indexes: ["view_at", "view_at_id"],
    },
    historyEvents: {
      keyPath: "event_id",
      indexes: ["view_at", "view_at_event_id", "content_key", "content_key_view_at"],
    },
    historyTombstones: {
      keyPath: "tombstone_id",
      indexes: ["scope", "content_key", "deleted_at"],
    },
    likedMusic: {
      keyPath: "bvid",
      indexes: ["added_at"],
    },
    favFolders: {
      keyPath: "id",
      indexes: ["mid"],
    },
    favResources: {
      keyPath: ["folder_id", "id"],
      indexes: ["id", "folder_id", "fav_time"],
    },
    subscribedCollections: {
      keyPath: "id",
      indexes: ["mid"],
    },
    subscribedCollectionResources: {
      keyPath: "id",
      indexes: ["collection_id", "pubdate"],
    },
  },
};

let databasePromise: Promise<IDBDatabase> | null = null;

const HISTORY_BUSINESSES = new Set<HistoryItem["business"]>([
  "archive",
  "pgc",
  "article",
  "article-list",
  "live",
  "cheese",
]);

export const getHistoryContentKey = (item: Pick<HistoryItem, "business" | "id">): string =>
  `${item.business}:${item.id}`;

export const getHistoryEventId = (item: Pick<HistoryItem, "business" | "id" | "view_at">): string =>
  `${getHistoryContentKey(item)}:${item.view_at}`;

const createHistoryEvent = (
  item: HistoryItem,
  source: HistoryEventSource,
  observedAt = Date.now(),
): HistoryEvent | null => {
  const id = Number(item.id);
  const viewAt = Number(item.view_at);
  if (
    !HISTORY_BUSINESSES.has(item.business) ||
    !Number.isSafeInteger(id) ||
    id <= 0 ||
    !Number.isSafeInteger(viewAt) ||
    viewAt <= 0
  ) {
    return null;
  }

  const { uploaded: _uploaded, ...snapshot } = item;
  // 保留备份中的首次观测时间，避免恢复后仅因时间变化再次上传。
  const importedAt = source === "webdav" && "observed_at" in item ? item.observed_at : undefined;
  const normalized = { ...snapshot, id, view_at: viewAt } as Omit<HistoryItem, "uploaded">;
  return {
    ...normalized,
    event_id: getHistoryEventId(normalized),
    content_key: getHistoryContentKey(normalized),
    observed_at:
      typeof importedAt === "number" && Number.isSafeInteger(importedAt) && importedAt > 0
        ? importedAt
        : observedAt,
    schema_version: 1,
  };
};

const requestResult = <T>(request: IDBRequest<T>): Promise<T> =>
  new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

const transactionDone = (tx: IDBTransaction): Promise<void> =>
  new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error("IndexedDB transaction aborted"));
  });

export const openDB = (): Promise<IDBDatabase> => {
  if (databasePromise) return databasePromise;

  const connectionPromise = new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DB_CONFIG.name, DB_CONFIG.version);
    let migrationReport: { migrated: number; skipped: number; completed_at: number } | null = null;

    request.onerror = () => {
      if (databasePromise === connectionPromise) databasePromise = null;
      void recordStorageWarning(request.error, "open-history-database");
      reject(request.error);
    };
    request.onsuccess = () => {
      const database = request.result;
      database.onversionchange = () => {
        database.close();
        if (databasePromise === connectionPromise) databasePromise = null;
      };
      database.addEventListener("close", () => {
        if (databasePromise === connectionPromise) databasePromise = null;
      });

      if (!migrationReport) {
        resolve(database);
        return;
      }
      void setStorageValue(HISTORY_EVENT_MIGRATION_REPORT, migrationReport).then(
        () => resolve(database),
        () => resolve(database),
      );
    };

    request.onupgradeneeded = (event) => {
      console.log("onupgradeneeded");
      const db = (event.target as IDBOpenDBRequest).result;
      const transaction = (event.target as IDBOpenDBRequest).transaction!;
      const oldVersion = event.oldVersion;
      const newVersion = event.newVersion || DB_CONFIG.version;

      console.log(`数据库升级: ${oldVersion} -> ${newVersion}`);

      // 首次创建数据库 (oldVersion === 0)
      if (oldVersion === 0) {
        const historyStore = db.createObjectStore("history", { keyPath: "id" });
        historyStore.createIndex("view_at", "view_at", { unique: false });
        historyStore.createIndex("view_at_id", ["view_at", "id"], { unique: false });

        const historyEventsStore = db.createObjectStore("historyEvents", {
          keyPath: "event_id",
        });
        historyEventsStore.createIndex("view_at", "view_at", { unique: false });
        historyEventsStore.createIndex("view_at_event_id", ["view_at", "event_id"], {
          unique: false,
        });
        historyEventsStore.createIndex("content_key", "content_key", { unique: false });
        historyEventsStore.createIndex("content_key_view_at", ["content_key", "view_at"], {
          unique: false,
        });

        const historyTombstonesStore = db.createObjectStore("historyTombstones", {
          keyPath: "tombstone_id",
        });
        historyTombstonesStore.createIndex("scope", "scope", { unique: false });
        historyTombstonesStore.createIndex("content_key", "content_key", { unique: false });
        historyTombstonesStore.createIndex("deleted_at", "deleted_at", { unique: false });

        const likedMusicStore = db.createObjectStore("likedMusic", {
          keyPath: "bvid",
        });
        likedMusicStore.createIndex("added_at", "added_at", { unique: false });

        const favFoldersStore = db.createObjectStore("favFolders", {
          keyPath: "id",
        });
        favFoldersStore.createIndex("mid", "mid", { unique: false });

        const favResourcesStore = db.createObjectStore("favResources", {
          keyPath: ["folder_id", "id"],
        });
        favResourcesStore.createIndex("id", "id", { unique: false });
        favResourcesStore.createIndex("folder_id", "folder_id", { unique: false });
        favResourcesStore.createIndex("fav_time", "fav_time", { unique: false });

        const subscribedCollectionsStore = db.createObjectStore("subscribedCollections", {
          keyPath: "id",
        });
        subscribedCollectionsStore.createIndex("mid", "mid", { unique: false });

        const subscribedCollectionResourcesStore = db.createObjectStore(
          "subscribedCollectionResources",
          { keyPath: "id" },
        );
        subscribedCollectionResourcesStore.createIndex("collection_id", "collection_id", {
          unique: false,
        });
        subscribedCollectionResourcesStore.createIndex("pubdate", "pubdate", { unique: false });

        console.log("首次创建数据库和所有表");
      }

      // 从版本1升级：重命名viewTime字段为view_at
      if (oldVersion >= 1 && oldVersion < 2) {
        console.log("开始迁移数据：viewTime -> view_at");

        const store = transaction.objectStore("history");

        if (store.indexNames.contains("viewTime")) {
          store.deleteIndex("viewTime");
          console.log("删除旧的viewTime索引");
        }

        if (!store.indexNames.contains("view_at")) {
          store.createIndex("view_at", "view_at", { unique: false });
          console.log("创建新的view_at索引");
        }
        if (!store.indexNames.contains("view_at_id")) {
          store.createIndex("view_at_id", ["view_at", "id"], { unique: false });
        }

        const getAllRequest = store.getAll();
        getAllRequest.onsuccess = () => {
          const allRecords = getAllRequest.result;
          console.log(`开始迁移 ${allRecords.length} 条记录`);

          allRecords.forEach((record: any) => {
            if (record.viewTime !== undefined) {
              record.view_at = record.viewTime;
              delete record.viewTime;
              store.put(record);
            }
          });

          console.log("数据迁移完成");
        };

        getAllRequest.onerror = () => {
          console.error("数据迁移失败:", getAllRequest.error);
        };
      }

      if (oldVersion >= 1 && oldVersion < 7 && db.objectStoreNames.contains("favResources")) {
        const oldStore = transaction.objectStore("favResources");
        const getAllRequest = oldStore.getAll();
        getAllRequest.onsuccess = () => {
          const resources = getAllRequest.result;
          db.deleteObjectStore("favResources");
          const newStore = db.createObjectStore("favResources", {
            keyPath: ["folder_id", "id"],
          });
          newStore.createIndex("id", "id", { unique: false });
          newStore.createIndex("folder_id", "folder_id", { unique: false });
          newStore.createIndex("fav_time", "fav_time", { unique: false });
          let skipped = 0;
          resources.forEach((resource) => {
            const folderId = Number(resource.folder_id);
            const id = Number(resource.id);
            if (
              Number.isSafeInteger(folderId) &&
              folderId > 0 &&
              Number.isSafeInteger(id) &&
              id > 0
            ) {
              newStore.put({ ...resource, folder_id: folderId, id });
            } else {
              skipped++;
            }
          });
          if (skipped > 0) {
            console.warn(`收藏资源迁移跳过 ${skipped} 条无效记录`);
          }
        };
        getAllRequest.onerror = () => transaction.abort();
      }

      if (oldVersion >= 1 && oldVersion < 8) {
        let historyEventsStore: IDBObjectStore;
        if (!db.objectStoreNames.contains("historyEvents")) {
          historyEventsStore = db.createObjectStore("historyEvents", { keyPath: "event_id" });
          historyEventsStore.createIndex("view_at", "view_at", { unique: false });
          historyEventsStore.createIndex("view_at_event_id", ["view_at", "event_id"], {
            unique: false,
          });
          historyEventsStore.createIndex("content_key", "content_key", { unique: false });
          historyEventsStore.createIndex("content_key_view_at", ["content_key", "view_at"], {
            unique: false,
          });
        } else {
          historyEventsStore = transaction.objectStore("historyEvents");
        }

        if (!db.objectStoreNames.contains("historyTombstones")) {
          const tombstonesStore = db.createObjectStore("historyTombstones", {
            keyPath: "tombstone_id",
          });
          tombstonesStore.createIndex("scope", "scope", { unique: false });
          tombstonesStore.createIndex("content_key", "content_key", { unique: false });
          tombstonesStore.createIndex("deleted_at", "deleted_at", { unique: false });
        }

        if (db.objectStoreNames.contains("history")) {
          const historyStore = transaction.objectStore("history");
          if (!historyStore.indexNames.contains("view_at_id")) {
            historyStore.createIndex("view_at_id", ["view_at", "id"], { unique: false });
          }
          let migrated = 0;
          let skipped = 0;
          const cursorRequest = historyStore.openCursor();
          cursorRequest.onsuccess = () => {
            const cursor = cursorRequest.result;
            if (!cursor) {
              migrationReport = {
                migrated,
                skipped,
                completed_at: Date.now(),
              };
              return;
            }
            const item = cursor.value as HistoryItem;
            const event = createHistoryEvent(item, "migration");
            if (event) {
              historyEventsStore.put(event);
              migrated++;
            } else {
              skipped++;
            }
            cursor.continue();
          };
        }
      }

      // 兜底修复：检查并补创建所有缺失的 store
      // 修复旧版本 else-if 互斥导致部分 store 未创建的问题
      if (!db.objectStoreNames.contains("history")) {
        console.log("补创建history表");
        const historyStore = db.createObjectStore("history", { keyPath: "id" });
        historyStore.createIndex("view_at", "view_at", { unique: false });
        historyStore.createIndex("view_at_id", ["view_at", "id"], { unique: false });
      }

      if (!db.objectStoreNames.contains("historyEvents")) {
        const historyEventsStore = db.createObjectStore("historyEvents", {
          keyPath: "event_id",
        });
        historyEventsStore.createIndex("view_at", "view_at", { unique: false });
        historyEventsStore.createIndex("view_at_event_id", ["view_at", "event_id"], {
          unique: false,
        });
        historyEventsStore.createIndex("content_key", "content_key", { unique: false });
        historyEventsStore.createIndex("content_key_view_at", ["content_key", "view_at"], {
          unique: false,
        });
      }

      if (!db.objectStoreNames.contains("historyTombstones")) {
        const tombstonesStore = db.createObjectStore("historyTombstones", {
          keyPath: "tombstone_id",
        });
        tombstonesStore.createIndex("scope", "scope", { unique: false });
        tombstonesStore.createIndex("content_key", "content_key", { unique: false });
        tombstonesStore.createIndex("deleted_at", "deleted_at", { unique: false });
      }

      if (!db.objectStoreNames.contains("likedMusic")) {
        console.log("补创建likedMusic表");
        const likedMusicStore = db.createObjectStore("likedMusic", {
          keyPath: "bvid",
        });
        likedMusicStore.createIndex("added_at", "added_at", { unique: false });
      }

      if (!db.objectStoreNames.contains("favFolders")) {
        console.log("补创建favFolders表");
        const favFoldersStore = db.createObjectStore("favFolders", {
          keyPath: "id",
        });
        favFoldersStore.createIndex("mid", "mid", { unique: false });
      }

      if (!db.objectStoreNames.contains("favResources")) {
        console.log("补创建favResources表");
        const favResourcesStore = db.createObjectStore("favResources", {
          keyPath: ["folder_id", "id"],
        });
        favResourcesStore.createIndex("id", "id", { unique: false });
        favResourcesStore.createIndex("folder_id", "folder_id", { unique: false });
        favResourcesStore.createIndex("fav_time", "fav_time", { unique: false });
      }

      if (!db.objectStoreNames.contains("subscribedCollections")) {
        const subscribedCollectionsStore = db.createObjectStore("subscribedCollections", {
          keyPath: "id",
        });
        subscribedCollectionsStore.createIndex("mid", "mid", { unique: false });
      }

      if (!db.objectStoreNames.contains("subscribedCollectionResources")) {
        const subscribedCollectionResourcesStore = db.createObjectStore(
          "subscribedCollectionResources",
          { keyPath: "id" },
        );
        subscribedCollectionResourcesStore.createIndex("collection_id", "collection_id", {
          unique: false,
        });
        subscribedCollectionResourcesStore.createIndex("pubdate", "pubdate", { unique: false });
      }
    };
  });

  databasePromise = connectionPromise;
  return connectionPromise;
};

let legacyHistoryTombstoneMigration: Promise<void> | null = null;

export const ensureLegacyHistoryTombstonesMigrated = async (): Promise<void> => {
  if (legacyHistoryTombstoneMigration) return legacyHistoryTombstoneMigration;

  legacyHistoryTombstoneMigration = (async () => {
    const migrated = await getStorageValue(HISTORY_LEGACY_TOMBSTONES_MIGRATED, false);
    if (migrated) return;

    const deletedIds = await getStorageValue<number[]>(DELETED_HISTORY_IDS, []);
    if (deletedIds.length === 0) {
      await setStorageValue(HISTORY_LEGACY_TOMBSTONES_MIGRATED, true);
      return;
    }

    const db = await openDB();
    const readTx = db.transaction("history", "readonly");
    const historyStore = readTx.objectStore("history");
    const validIds = deletedIds.map(Number).filter((id) => Number.isSafeInteger(id) && id > 0);
    const items = await Promise.all(
      validIds.map((id) => requestResult(historyStore.get(id)) as Promise<HistoryItem | undefined>),
    );
    const tx = db.transaction("historyTombstones", "readwrite");
    const tombstoneStore = tx.objectStore("historyTombstones");
    const migratedAt = Date.now();
    const migratedThrough = Math.floor(migratedAt / 1000);

    validIds.forEach((id, index) => {
      const item = items[index];
      if (item && HISTORY_BUSINESSES.has(item.business)) {
        const contentKey = getHistoryContentKey(item);
        tombstoneStore.put({
          tombstone_id: `content:${contentKey}`,
          scope: "content",
          content_key: contentKey,
          deleted_through_view_at: Number(item.view_at) || migratedThrough,
          deleted_at: migratedAt,
          source: "import",
        } satisfies HistoryTombstone);
      } else {
        tombstoneStore.put({
          tombstone_id: `legacy:${id}`,
          scope: "legacy-id",
          legacy_id: id,
          deleted_through_view_at: migratedThrough,
          deleted_at: migratedAt,
          source: "import",
        } satisfies HistoryTombstone);
      }
    });

    await transactionDone(tx);
    await setStorageValue(HISTORY_LEGACY_TOMBSTONES_MIGRATED, true);
  })().catch((error) => {
    legacyHistoryTombstoneMigration = null;
    throw error;
  });

  return legacyHistoryTombstoneMigration;
};

/** 按删除范围建立索引，批量导入时每条记录只需三次查询。 */
const indexTombstones = (rows: HistoryTombstone[]) => {
  const events = new Set<string>();
  const contents = new Map<string, number>();
  const legacy = new Map<number, number>();
  for (const row of rows) {
    if (row.scope === "event" && row.event_id) events.add(row.event_id);
    if (row.scope === "content" && row.content_key) {
      contents.set(
        row.content_key,
        Math.max(contents.get(row.content_key) ?? 0, row.deleted_through_view_at),
      );
    }
    if (row.scope === "legacy-id" && row.legacy_id) {
      legacy.set(
        row.legacy_id,
        Math.max(legacy.get(row.legacy_id) ?? 0, row.deleted_through_view_at),
      );
    }
  }
  return (event: HistoryEvent) =>
    events.has(event.event_id) ||
    event.view_at <= (contents.get(event.content_key) ?? 0) ||
    event.view_at <= (legacy.get(event.id) ?? 0);
};

/** 读取量限制在当前页大小的常数倍，同时能看到同步期间用户刚做的删除。 */
const readPageTombstones = async (store: IDBObjectStore, events: HistoryEvent[]) => {
  const count = await requestResult(store.count());
  if (!count) return [];
  // 少量墓碑一次读取比逐条查三种主键开销低，更多时按主键查询。
  if (count <= events.length) return requestResult<HistoryTombstone[]>(store.getAll());
  const keys = new Set<string>();
  for (const event of events) {
    keys.add(`event:${event.event_id}`);
    keys.add(`content:${event.content_key}`);
    keys.add(`legacy:${event.id}`);
  }
  const results = await Promise.all(
    Array.from(keys, (key) => requestResult<HistoryTombstone | undefined>(store.get(key))),
  );
  return results.filter((row): row is HistoryTombstone => !!row);
};

// 只比较来自 B 站的快照字段，保留本地 uploaded 和首次观测时间。
const snapshotFields: (keyof Omit<HistoryItem, "uploaded">)[] = [
  "id",
  "business",
  "view_at",
  "bvid",
  "cid",
  "title",
  "tag_name",
  "cover",
  "uri",
  "author_name",
  "author_mid",
  "progress",
  "duration",
  "is_fav",
];
const sameSnapshot = (a: HistoryItem, b: HistoryItem) =>
  snapshotFields.every((key) => a[key] === b[key]);

export interface UpsertHistoryOptions {
  recordVisits?: boolean;
  legacyDeletedIds?: ReadonlySet<number>;
  /** Mark inserted or updated latest history items as already uploaded to cloud. */
  markUploaded?: boolean;
  /** Keep existing local snapshot when view_at matches to preserve local-only fields. */
  preserveExistingOnSameView?: boolean;
}

// Fill missing optional metadata on same-view merges without overwriting existing local values.
const backfillMissingMetadata = <T extends HistoryItem>(
  previous: T,
  incoming: HistoryItem,
): { merged: T; changed: boolean } => {
  const merged = { ...previous };
  let changed = false;

  if (previous.progress === undefined && incoming.progress !== undefined) {
    merged.progress = incoming.progress;
    changed = true;
  }
  if (previous.duration === undefined && incoming.duration !== undefined) {
    merged.duration = incoming.duration;
    changed = true;
  }
  if (previous.is_fav === undefined && incoming.is_fav !== undefined) {
    merged.is_fav = incoming.is_fav;
    changed = true;
  }
  if (!previous.cid && incoming.cid) {
    merged.cid = incoming.cid;
    changed = true;
  }
  if (!previous.tag_name && incoming.tag_name) {
    merged.tag_name = incoming.tag_name;
    changed = true;
  }
  if (!previous.uri && incoming.uri) {
    merged.uri = incoming.uri;
    changed = true;
  }

  return { merged, changed };
};

const resolveLatestHistoryWrite = (
  previous: HistoryItem | undefined,
  event: HistoryEvent,
  options: UpsertHistoryOptions,
): { item: HistoryItem; countsAsMerge: boolean; isNewView: boolean } | null => {
  if (previous) {
    if (previous.view_at > event.view_at) return null;
    if (previous.view_at === event.view_at) {
      if (options.preserveExistingOnSameView) {
        if (previous.business !== event.business) return null;
        const { merged, changed } = backfillMissingMetadata(previous, event);
        if (changed) {
          const uploaded = options.markUploaded ? true : previous.uploaded === true;
          return { item: { ...merged, uploaded }, countsAsMerge: true, isNewView: false };
        }
        if (options.markUploaded && previous.uploaded !== true) {
          // Confirm local record is already synced to cloud without overwriting local fields.
          return { item: { ...previous, uploaded: true }, countsAsMerge: false, isNewView: false };
        }
        return null;
      }
      if (sameSnapshot(previous, event)) return null;
    }
  }
  const sameView = previous?.business === event.business && previous.view_at === event.view_at;
  // Reset uploaded when a local snapshot changes (e.g. progress or is_fav updated) so cloud sync picks it up.
  const uploaded = Boolean(options.markUploaded);
  return {
    item: historyEventToItem(event, uploaded),
    countsAsMerge: true,
    isNewView: !sameView,
  };
};

export const upsertHistorySnapshots = async (
  history: HistoryItem[],
  source: HistoryEventSource = "bilibili",
  options: UpsertHistoryOptions = {},
) => {
  const counts = {
    newEvents: 0,
    updatedEvents: 0,
    newViews: 0,
    updatedLatest: 0,
    mergedCount: 0,
    skippedByTombstone: 0,
  };
  if (!history.length) return counts;
  const recordVisits = options.recordVisits ?? source !== "bilibili";

  await ensureLegacyHistoryTombstonesMigrated();
  const db = await openDB();
  const events = history
    .map((item) => createHistoryEvent(item, source))
    .filter((event): event is HistoryEvent => !!event);
  if (events.length < history.length)
    console.warn(`跳过 ${history.length - events.length} 条非法历史记录`);

  const stores = ["history", "historyTombstones"];
  if (recordVisits) stores.push("historyEvents");
  const tx = db.transaction(stores, "readwrite");
  const done = transactionDone(tx);
  try {
    const tombstoneStore = tx.objectStore("historyTombstones");
    const tombstones =
      source === "bilibili" || source === "cloud"
        ? await readPageTombstones(tombstoneStore, events)
        : await requestResult<HistoryTombstone[]>(tombstoneStore.getAll());
    const blocked = indexTombstones(tombstones);
    const latest = new Map<number, HistoryEvent>();
    const visits = new Map<string, HistoryEvent>();
    for (const event of events) {
      if (options.legacyDeletedIds?.has(event.id) || blocked(event)) {
        counts.skippedByTombstone++;
        continue;
      }
      if (recordVisits) visits.set(event.event_id, event);
      const current = latest.get(event.id);
      if (!current || event.view_at >= current.view_at) latest.set(event.id, event);
    }

    const mergedEventIds = new Set<string>();
    const latestStore = tx.objectStore("history");
    const writes = Array.from(latest.values(), async (event) => {
      const previous = await requestResult<HistoryItem | undefined>(latestStore.get(event.id));
      const write = resolveLatestHistoryWrite(previous, event, options);
      if (!write) return;
      latestStore.put(write.item);
      if (!write.countsAsMerge) return;
      if (write.isNewView) counts.newViews++;
      counts.updatedLatest++;
      mergedEventIds.add(event.event_id);
    });
    if (recordVisits) {
      const eventStore = tx.objectStore("historyEvents");
      for (const event of visits.values()) {
        writes.push(
          requestResult<HistoryEvent | undefined>(eventStore.get(event.event_id)).then(
            (previous) => {
              if (previous) {
                if (options.preserveExistingOnSameView) {
                  const { merged, changed } = backfillMissingMetadata(previous, event);
                  if (!changed) return;
                  eventStore.put(merged);
                  counts.updatedEvents++;
                  mergedEventIds.add(event.event_id);
                  return;
                }
                if (sameSnapshot(previous, event)) return;
              }
              eventStore.put({ ...event, observed_at: previous?.observed_at ?? event.observed_at });
              if (previous) counts.updatedEvents++;
              else counts.newEvents++;
              mergedEventIds.add(event.event_id);
            },
          ),
        );
      }
    }
    await Promise.all([...writes, done]);
    counts.mergedCount = mergedEventIds.size;
    return counts;
  } catch (error) {
    try {
      tx.abort();
    } catch {
      // 事务可能已自动回滚。
    }
    await done.catch(() => {});
    void recordStorageWarning(error, "save-history-transaction");
    throw error;
  }
};

export const saveHistory = async (history: HistoryItem[]): Promise<void> => {
  await upsertHistorySnapshots(history, "legacy-import");
};

const matchCondition = (
  item: HistoryListItem,
  keyword: string,
  dateRange: { start: string; end: string } | null,
  businessType: string,
  searchType: "all" | "title" | "up" | "bvid" | "avid" = "all",
) => {
  return (
    matchKeyword(item, keyword, searchType) &&
    matchDate(item, dateRange) &&
    matchBusinessType(item, businessType)
  );
};

const matchBusinessType = (item: HistoryListItem, businessType: string) => {
  if (!businessType || businessType === "all") return true;
  // 专栏有两种类型：article 和 article-list，这里统一处理
  if (businessType === "article") {
    return item.business === "article" || item.business === "article-list";
  }
  return item.business === businessType;
};

const matchDate = (item: HistoryListItem, dateRange: { start: string; end: string } | null) => {
  if (!dateRange || !dateRange.start) {
    return true;
  }
  const ts = Number(item.view_at);
  const d = dayjs(ts * 1000);
  const dateStr = d.format("YYYY-MM-DD");

  if (dateRange.start && !dateRange.end) {
    return dateStr === dateRange.start;
  }
  if (dateRange.start && dateRange.end) {
    return dateStr >= dateRange.start && dateStr <= dateRange.end;
  }
  return true;
};

const matchKeyword = (
  item: HistoryListItem,
  keyword: string,
  searchType: "all" | "title" | "up" | "bvid" | "avid" = "all",
) => {
  if (!keyword) return true;
  const lowerKeyword = keyword.toLowerCase();

  switch (searchType) {
    case "title":
      return item.title.toLowerCase().includes(lowerKeyword);
    case "up":
      return (
        item.author_name.toLowerCase().includes(lowerKeyword) ||
        (item.author_mid && String(item.author_mid).toLowerCase().includes(lowerKeyword))
      );
    case "bvid":
      return item.bvid && item.bvid.toLowerCase().includes(lowerKeyword);
    case "avid":
      return item.id && String(item.id).includes(lowerKeyword);
    case "all":
    default:
      return (
        item.title.toLowerCase().includes(lowerKeyword) ||
        item.author_name.toLowerCase().includes(lowerKeyword) ||
        (item.bvid && item.bvid.toLowerCase().includes(lowerKeyword)) ||
        (item.author_mid && String(item.author_mid).toLowerCase().includes(lowerKeyword)) ||
        (item.id && String(item.id).includes(lowerKeyword))
      );
  }
};

export const getTotalHistoryCount = async (
  mode: HistoryDisplayMode = "content",
): Promise<number> => {
  const db = await openDB();
  const storeName = mode === "visit" ? "historyEvents" : "history";
  const tx = db.transaction(storeName, "readonly");
  const store = tx.objectStore(storeName);

  return new Promise<number>((resolve, reject) => {
    const request = store.count();

    request.onsuccess = () => {
      resolve(request.result);
    };

    request.onerror = () => {
      console.error("获取历史记录总数失败:", request.error);
      reject(request.error);
    };
  });
};

export interface OverviewAssetCounts {
  historyEvents: number;
  favResources: number;
  likedMusic: number;
  subscribedCollections: number;
}

/** Read counts of secondary local stores in a single readonly IndexedDB transaction. */
export const getOverviewAssetCounts = async (): Promise<OverviewAssetCounts> => {
  const db = await openDB();
  const storeNames = [
    "historyEvents",
    "favResources",
    "likedMusic",
    "subscribedCollections",
  ] as const;
  const available = storeNames.filter((name) => db.objectStoreNames.contains(name));
  if (available.length === 0) {
    return { historyEvents: 0, favResources: 0, likedMusic: 0, subscribedCollections: 0 };
  }

  const tx = db.transaction(available, "readonly");
  const counts: OverviewAssetCounts = {
    historyEvents: 0,
    favResources: 0,
    likedMusic: 0,
    subscribedCollections: 0,
  };
  await Promise.all(
    available.map(async (name) => {
      counts[name] = await requestResult(tx.objectStore(name).count());
    }),
  );
  return counts;
};

export const getHistory = async (
  cursor: HistoryCursor | null = null,
  pageSize: number = 20,
  keyword: string = "",
  dateRange: { start: string; end: string } | null = null,
  businessType: string = "",
  searchType: "all" | "title" | "up" | "bvid" | "avid" = "all",
  mode: HistoryDisplayMode = "content",
): Promise<{ items: HistoryListItem[]; hasMore: boolean }> => {
  const db = await openDB();
  const storeName = mode === "visit" ? "historyEvents" : "history";
  const tx = db.transaction(storeName, "readonly");
  const store = tx.objectStore(storeName);
  const index = store.index(mode === "visit" ? "view_at_event_id" : "view_at_id");

  const range = cursor
    ? mode === "visit"
      ? IDBKeyRange.upperBound([cursor.view_at, cursor.event_id || ""], true)
      : IDBKeyRange.upperBound([cursor.view_at, cursor.id || 0], true)
    : null;

  // 使用游标按view_at降序获取指定页的数据
  const request = index.openCursor(range, "prev");
  const items: HistoryListItem[] = [];
  let hasMore = false;

  return new Promise((resolve, reject) => {
    request.onsuccess = (event) => {
      const cursor = (event.target as IDBRequest).result as IDBCursorWithValue;

      if (cursor) {
        const value = cursor.value as HistoryListItem;

        // 还没收集够一页：匹配的记录入列，继续扫描
        if (items.length < pageSize) {
          if (matchCondition(value, keyword, dateRange, businessType, searchType)) {
            items.push(value);
          }
          cursor.continue();
        } else if (matchCondition(value, keyword, dateRange, businessType, searchType)) {
          // 已收集够一页，但后面还有匹配项才算"还有更多"，避免被过滤项误报
          hasMore = true;
          resolve({
            items,
            hasMore,
          });
        } else {
          cursor.continue();
        }
      } else {
        // 没有更多数据了
        resolve({
          items,
          hasMore,
        });
      }
    };

    request.onerror = () => reject(request.error);
  });
};

// 同步成功后默认刷新第一页。无筛选时用索引计数，只读取当前页的记录。
export const getHistoryPage = async (
  page: number = 1,
  pageSize: number = 20,
  keyword: string = "",
  dateRange: { start: string; end: string } | null = null,
  businessType: string = "",
  searchType: "all" | "title" | "up" | "bvid" | "avid" = "all",
  mode: HistoryDisplayMode = "content",
): Promise<{ items: HistoryListItem[]; total: number }> => {
  const db = await openDB();
  const storeName = mode === "visit" ? "historyEvents" : "history";
  const tx = db.transaction(storeName, "readonly");
  const store = tx.objectStore(storeName);
  const index = store.index(mode === "visit" ? "view_at_event_id" : "view_at_id");

  const offset = (page - 1) * pageSize;
  const unfiltered = !keyword && !dateRange?.start && (!businessType || businessType === "all");
  const count = unfiltered ? await requestResult(index.count()) : undefined;
  if (count !== undefined && offset >= count) return { items: [], total: count };
  const request = index.openCursor(null, "prev");
  const items: HistoryListItem[] = [];
  let total = 0;
  let skip = unfiltered && offset > 0;

  return new Promise((resolve, reject) => {
    request.onsuccess = (event) => {
      const cursor = (event.target as IDBRequest).result as IDBCursorWithValue;

      if (!cursor) {
        resolve({ items, total: count ?? total });
      } else if (skip) {
        skip = false;
        cursor.advance(offset);
      } else if (count !== undefined) {
        items.push(cursor.value);
        if (items.length >= pageSize) resolve({ items, total: count });
        else cursor.continue();
      } else {
        const value = cursor.value as HistoryListItem;
        if (matchCondition(value, keyword, dateRange, businessType, searchType)) {
          if (total >= offset && items.length < pageSize) {
            items.push(value);
          }
          total++;
        }
        cursor.continue();
      }
    };

    request.onerror = () => reject(request.error);
  });
};

/** 清空主数据库中的全部业务数据，保留数据库结构与其他 IndexedDB 数据库。 */
export const clearAllDatabaseTables = async (): Promise<void> => {
  const database = await openDB();
  const storeNames = Object.keys(DB_CONFIG.stores).filter((name) =>
    database.objectStoreNames.contains(name),
  );
  if (storeNames.length === 0) return;

  const transaction = database.transaction(storeNames, "readwrite");
  const done = transactionDone(transaction);
  storeNames.forEach((name) => transaction.objectStore(name).clear());
  await done;
};

export const getItem = async (store: IDBObjectStore, key: string): Promise<any> => {
  return new Promise((resolve) => {
    const request = store.get(key);
    request.onsuccess = () => resolve(request.result);
  });
};

/** 获取本地已删除历史记录的墓碑 id 集合 */
export const getDeletedHistoryIds = async (): Promise<Set<number>> => {
  const ids = await getStorageValue<number[]>(DELETED_HISTORY_IDS, []);
  return new Set(ids.filter((id) => Number.isSafeInteger(id)));
};

/** 删除成功后记录墓碑，供 WebDAV 合并时剔除远端旧数据 */
export const addDeletedHistoryIds = async (ids: number[]): Promise<void> => {
  if (ids.length === 0) return;
  const current = await getDeletedHistoryIds();
  ids.forEach((id) => current.add(id));
  await setStorageValue(DELETED_HISTORY_IDS, [...current]);
};

export const clearHistory = async (): Promise<void> => {
  const db = await openDB();
  const tx = db.transaction(["history", "historyEvents", "historyTombstones"], "readwrite");
  const stores = ["history", "historyEvents", "historyTombstones"].map((name) =>
    tx.objectStore(name),
  );

  return new Promise<void>((resolve, reject) => {
    stores.forEach((store) => store.clear());
    tx.oncomplete = () => {
      console.log("历史记录已清空");
      resolve();
    };
    tx.onerror = () => {
      console.error("清空历史记录失败:", tx.error);
      reject(tx.error);
    };
  });
};

export const deleteHistoryItem = async (id: number): Promise<void> => {
  const db = await openDB();
  const tx = db.transaction("history", "readonly");
  const item = (await requestResult(tx.objectStore("history").get(id))) as HistoryItem | undefined;
  if (!item) return;
  await deleteHistoryContent(item.business, id);
};

const historyEventToItem = (event: HistoryEvent, uploaded = false): HistoryItem => {
  const {
    event_id: _eventId,
    content_key: _contentKey,
    observed_at: _observedAt,
    schema_version: _schemaVersion,
    ...item
  } = event;
  return { ...item, uploaded };
};

export const deleteHistoryEvent = async (
  event: HistoryEvent,
  source: HistoryTombstone["source"] = "extension-ui",
): Promise<void> => {
  const db = await openDB();
  const readTx = db.transaction(["history", "historyEvents"], "readonly");
  const latestPromise = requestResult(readTx.objectStore("history").get(event.id)) as Promise<
    HistoryItem | undefined
  >;
  const contentEventsPromise = requestResult(
    readTx.objectStore("historyEvents").index("content_key").getAll(event.content_key),
  ) as Promise<HistoryEvent[]>;
  const [latest, contentEvents] = await Promise.all([latestPromise, contentEventsPromise]);
  const replacement = contentEvents
    .filter((item) => item.event_id !== event.event_id)
    .sort((left, right) => right.view_at - left.view_at)[0];

  const tx = db.transaction(["history", "historyEvents", "historyTombstones"], "readwrite");
  const latestStore = tx.objectStore("history");
  const eventStore = tx.objectStore("historyEvents");
  const tombstoneStore = tx.objectStore("historyTombstones");
  const done = transactionDone(tx);

  tombstoneStore.put({
    tombstone_id: `event:${event.event_id}`,
    scope: "event",
    content_key: event.content_key,
    event_id: event.event_id,
    deleted_through_view_at: event.view_at,
    deleted_at: Date.now(),
    source,
  } satisfies HistoryTombstone);
  eventStore.delete(event.event_id);

  if (latest && latest.business === event.business && Number(latest.view_at) === event.view_at) {
    if (replacement) {
      latestStore.put(historyEventToItem(replacement));
    } else {
      latestStore.delete(event.id);
    }
  }

  await done;
};

export const deleteHistoryContent = async (
  business: HistoryItem["business"],
  id: number,
  source: HistoryTombstone["source"] = "extension-ui",
): Promise<void> => {
  const contentKey = getHistoryContentKey({ business, id });
  const db = await openDB();
  const readTx = db.transaction(["history", "historyEvents"], "readonly");
  const range = IDBKeyRange.only(contentKey);
  const eventsPromise = requestResult(
    readTx.objectStore("historyEvents").index("content_key").getAll(range),
  ) as Promise<HistoryEvent[]>;
  const latestPromise = requestResult(readTx.objectStore("history").get(id)) as Promise<
    HistoryItem | undefined
  >;
  const [events, latest] = await Promise.all([eventsPromise, latestPromise]);
  const cutoff = Math.max(
    0,
    latest?.business === business ? Number(latest.view_at) || 0 : 0,
    ...events.map((item) => Number(item.view_at) || 0),
  );

  const tx = db.transaction(["history", "historyEvents", "historyTombstones"], "readwrite");
  const latestStore = tx.objectStore("history");
  const eventStore = tx.objectStore("historyEvents");
  const tombstoneStore = tx.objectStore("historyTombstones");
  const done = transactionDone(tx);

  tombstoneStore.put({
    tombstone_id: `content:${contentKey}`,
    scope: "content",
    content_key: contentKey,
    deleted_through_view_at: cutoff,
    deleted_at: Date.now(),
    source,
  } satisfies HistoryTombstone);
  events.forEach((item) => eventStore.delete(item.event_id));
  if (latest?.business === business) latestStore.delete(id);
  await done;
};

/** 旧版完成过同步才允许推断初始边界。忽略上次成功后导入或部分同步的较新记录。 */
export const getInitialHistoryWatermark = async (lastSync: number): Promise<number> => {
  if (!Number.isSafeInteger(lastSync) || lastSync < 1000 || lastSync > Date.now()) return 0;
  const db = await openDB();
  const index = db.transaction("history").objectStore("history").index("view_at");
  const range = IDBKeyRange.bound(1, Math.floor(lastSync / 1000));
  const cursor = await requestResult(index.openCursor(range, "prev"));
  return cursor ? (createHistoryEvent(cursor.value, "migration")?.view_at ?? 0) : 0;
};

export const getAllHistory = async (limit?: number): Promise<HistoryItem[]> => {
  const db = await openDB();
  const tx = db.transaction("history", "readonly");
  const store = tx.objectStore("history");
  const index = store.index("view_at");
  if (!limit) return (await requestResult<HistoryItem[]>(index.getAll())).reverse();

  return new Promise((resolve, reject) => {
    const request = index.openCursor(null, "prev");
    const items: HistoryItem[] = [];

    request.onsuccess = (event) => {
      const cursor = (event.target as IDBRequest).result as IDBCursorWithValue;

      if (cursor) {
        items.push(cursor.value as HistoryItem);
        if (limit && items.length >= limit) {
          resolve(items);
        } else {
          cursor.continue();
        }
      } else {
        resolve(items);
      }
    };

    request.onerror = () => reject(request.error);
  });
};

export const getAllHistoryEvents = async (limit?: number): Promise<HistoryEvent[]> => {
  const db = await openDB();
  const tx = db.transaction("historyEvents", "readonly");
  const index = tx.objectStore("historyEvents").index("view_at_event_id");
  if (!limit) return (await requestResult<HistoryEvent[]>(index.getAll())).reverse();

  return new Promise((resolve, reject) => {
    const request = index.openCursor(null, "prev");
    const items: HistoryEvent[] = [];
    request.onsuccess = () => {
      const cursor = request.result;
      if (!cursor) {
        resolve(items);
        return;
      }
      items.push(cursor.value as HistoryEvent);
      if (limit && items.length >= limit) resolve(items);
      else cursor.continue();
    };
    request.onerror = () => reject(request.error);
  });
};

export const getAllHistoryTombstones = async (): Promise<HistoryTombstone[]> => {
  const db = await openDB();
  const tx = db.transaction("historyTombstones", "readonly");
  return requestResult(tx.objectStore("historyTombstones").getAll()) as Promise<HistoryTombstone[]>;
};

export const getHistoryTombstoneCount = async (): Promise<number> => {
  const db = await openDB();
  return requestResult(
    db.transaction("historyTombstones").objectStore("historyTombstones").count(),
  );
};

export const getHistoryV2Backup = async (): Promise<HistoryV2Backup> => {
  await ensureLegacyHistoryTombstonesMigrated();
  const [events, tombstones] = await Promise.all([
    getAllHistoryEvents(),
    getAllHistoryTombstones(),
  ]);
  return { schemaVersion: 2, events, tombstones, updatedAt: Date.now() };
};

// WebDAV 只上传一个 v2 文件。沿用旧客户端可读的行格式，但标明哪些行只还原到
// history。时间取自原快照，避免每次备份都因生成时间不同而重新上传。
export const getWebDavHistoryBackup = async () => {
  const [history, backup] = await Promise.all([getAllHistory(), getHistoryV2Backup()]);
  const eventCount = backup.events.length;
  const events = new Map(backup.events.map((event) => [event.event_id, event]));
  for (const item of history) {
    const event = events.get(getHistoryEventId(item));
    if (event && sameSnapshot(item, event)) continue;
    const snapshot = createHistoryEvent(item, "webdav", item.view_at * 1000);
    if (snapshot) backup.events.push({ ...snapshot, snapshot_only: true });
  }
  return { backup, contentCount: history.length, eventCount };
};

const applyAllHistoryTombstones = async (): Promise<number> => {
  const tombstones = await getAllHistoryTombstones();
  if (!tombstones.length) return 0;
  const blocked = indexTombstones(tombstones);
  const [events, latestItems] = await Promise.all([getAllHistoryEvents(), getAllHistory()]);
  const removedEvents = events.filter(blocked);
  // 关闭按观看同步后，最新记录可以没有对应事件。只回退确实命中墓碑的最新记录。
  const affected = new Set<number>();
  for (const item of latestItems) {
    const event = createHistoryEvent(item, "migration");
    if (event && blocked(event)) affected.add(item.id);
  }
  if (!removedEvents.length && !affected.size) return 0;

  const db = await openDB();
  const tx = db.transaction(["history", "historyEvents"], "readwrite");
  const latestStore = tx.objectStore("history");
  const eventStore = tx.objectStore("historyEvents");
  const done = transactionDone(tx);
  removedEvents.forEach((event) => eventStore.delete(event.event_id));
  // getAllHistoryEvents 按时间倒序，首个幸存的事件就是回退目标。
  for (const event of events) {
    if (affected.has(event.id) && !blocked(event)) {
      latestStore.put(historyEventToItem(event));
      affected.delete(event.id);
    }
  }
  affected.forEach((id) => latestStore.delete(id));
  await done;
  return removedEvents.length;
};

export const mergeHistoryV2Backup = async (
  backup: HistoryV2Backup,
): Promise<{ merged: number; skipped: number }> => {
  if (backup?.schemaVersion !== 2 || !Array.isArray(backup.events)) {
    throw new Error("无法识别的历史记录 v2 备份格式");
  }

  const db = await openDB();
  if (Array.isArray(backup.tombstones) && backup.tombstones.length > 0) {
    const existingTombstones = await getAllHistoryTombstones();
    const existingById = new Map(
      existingTombstones.map((tombstone) => [tombstone.tombstone_id, tombstone]),
    );
    const tx = db.transaction("historyTombstones", "readwrite");
    const store = tx.objectStore("historyTombstones");
    const done = transactionDone(tx);
    for (const rawTombstone of backup.tombstones) {
      const cutoff = Number(rawTombstone?.deleted_through_view_at);
      const deletedAt = Number(rawTombstone?.deleted_at);
      if (
        !rawTombstone?.tombstone_id ||
        !["event", "content", "legacy-id"].includes(rawTombstone.scope) ||
        !Number.isSafeInteger(cutoff) ||
        cutoff < 0 ||
        !Number.isFinite(deletedAt) ||
        deletedAt <= 0
      ) {
        continue;
      }
      if (rawTombstone.scope === "event" && !rawTombstone.event_id) continue;
      if (rawTombstone.scope === "content" && !rawTombstone.content_key) continue;
      if (
        rawTombstone.scope === "legacy-id" &&
        (!Number.isSafeInteger(rawTombstone.legacy_id) || Number(rawTombstone.legacy_id) <= 0)
      ) {
        continue;
      }
      // 与按页同步查询的主键一致，避免导入非标准 ID 后旧记录重新出现。
      const tombstoneId =
        rawTombstone.scope === "event"
          ? `event:${rawTombstone.event_id}`
          : rawTombstone.scope === "content"
            ? `content:${rawTombstone.content_key}`
            : `legacy:${rawTombstone.legacy_id}`;
      const tombstone: HistoryTombstone = {
        ...rawTombstone,
        tombstone_id: tombstoneId,
        deleted_through_view_at: cutoff,
        deleted_at: deletedAt,
        source: "import",
      };
      const existing = existingById.get(tombstone.tombstone_id);
      if (existing) {
        if (existing.deleted_at >= deletedAt && existing.deleted_through_view_at >= cutoff)
          continue;
        tombstone.deleted_at = Math.max(existing.deleted_at, deletedAt);
        tombstone.deleted_through_view_at = Math.max(existing.deleted_through_view_at, cutoff);
      }
      existingById.set(tombstoneId, tombstone);
      store.put(tombstone);
    }
    await done;
  }

  const removed = await applyAllHistoryTombstones();

  const snapshots: HistoryItem[] = [];
  const contentOnly: HistoryItem[] = [];
  for (const { snapshot_only, ...event } of backup.events) {
    (snapshot_only ? contentOnly : snapshots).push(event);
  }
  const result = await upsertHistorySnapshots(snapshots, "webdav");
  const latest = await upsertHistorySnapshots(contentOnly, "webdav", {
    recordVisits: false,
  });
  const merged = result.newEvents + result.updatedEvents + latest.updatedLatest;
  return { merged, skipped: backup.events.length - merged + removed };
};

export const getUnUploadedHistory = async (): Promise<HistoryItem[]> => {
  const db = await openDB();
  const tx = db.transaction("history", "readonly");
  const store = tx.objectStore("history");
  const index = store.index("view_at");

  return new Promise((resolve, reject) => {
    const request = index.openCursor(null, "prev");
    const items: HistoryItem[] = [];

    request.onsuccess = (event) => {
      const cursor = (event.target as IDBRequest).result as IDBCursorWithValue;

      if (cursor) {
        const item = cursor.value as HistoryItem;
        // 获取uploaded不为true的数据（包括undefined和false）
        if (item.uploaded !== true) {
          items.push(item);
        }
        cursor.continue();
      } else {
        resolve(items);
      }
    };

    request.onerror = () => reject(request.error);
  });
};

export const markHistoryAsUploaded = async (historyItems: HistoryItem[]): Promise<void> => {
  const db = await openDB();
  const tx = db.transaction("history", "readwrite");
  const store = tx.objectStore("history");

  return new Promise((resolve, reject) => {
    let operationsCompleted = 0;
    let operationsFailed = false;

    if (historyItems.length === 0) {
      resolve();
      return;
    }

    historyItems.forEach((item) => {
      if (operationsFailed) return;

      // 更新item的uploaded字段
      const updatedItem = { ...item, uploaded: true };
      const request = store.put(updatedItem);

      request.onsuccess = () => {
        operationsCompleted++;
      };

      request.onerror = () => {
        if (!operationsFailed) {
          operationsFailed = true;
          console.error("更新 IndexedDB 中项目的uploaded状态失败:", request.error, "项目:", item);
        }
      };
    });

    tx.oncomplete = () => {
      if (!operationsFailed) {
        console.log(`成功标记 ${historyItems.length} 条历史记录为已上传。`);
        resolve();
      } else {
        reject(new Error("部分或全部历史记录项更新失败，但事务意外完成。"));
      }
    };

    tx.onerror = () => {
      console.error("更新历史记录uploaded状态事务失败:", tx.error);
      reject(tx.error);
    };
  });
};

export const markAllHistoryAsUnuploaded = async (): Promise<void> => {
  const db = await openDB();
  const tx = db.transaction("history", "readwrite");
  const store = tx.objectStore("history");

  return new Promise<void>((resolve, reject) => {
    const request = store.openCursor();
    let updatedCount = 0;

    request.onsuccess = (event) => {
      const cursor = (event.target as IDBRequest).result as IDBCursorWithValue;

      if (cursor) {
        const item = cursor.value as HistoryItem;
        // 只有在尚未标记为未上传时才更新
        if (item.uploaded !== false) {
          const updatedItem = { ...item, uploaded: false };
          const updateRequest = cursor.update(updatedItem);
          updateRequest.onsuccess = () => {
            updatedCount++;
          };
        }
        cursor.continue();
      } else {
        // 游标完成，事务将自动完成。
      }
    };

    request.onerror = () => {
      console.error("在标记所有历史记录为未上传时发生错误:", request.error);
      reject(request.error);
    };

    tx.oncomplete = () => {
      console.log(`成功将 ${updatedCount} 条历史记录标记为未上传。`);
      resolve();
    };

    tx.onerror = () => {
      console.error("标记所有历史记录为未上传的事务失败:", tx.error);
      reject(tx.error);
    };
  });
};

// 喜欢音乐相关函数
export const saveLikedMusic = async (music: LikedMusic): Promise<void> => {
  const db = await openDB();
  const tx = db.transaction("likedMusic", "readwrite");
  const store = tx.objectStore("likedMusic");

  return new Promise((resolve, reject) => {
    const request = store.put(music);

    request.onsuccess = () => {
      console.log("喜欢的音乐已保存:", music.title);
      resolve();
    };

    request.onerror = () => {
      console.error("保存喜欢的音乐失败:", request.error);
      reject(request.error);
    };
  });
};

export const isLikedMusic = async (bvid: string): Promise<boolean> => {
  const db = await openDB();
  const tx = db.transaction("likedMusic", "readonly");
  const store = tx.objectStore("likedMusic");

  return new Promise((resolve, reject) => {
    const request = store.get(bvid);

    request.onsuccess = () => {
      resolve(!!request.result);
    };

    request.onerror = () => {
      console.error("检查音乐是否已喜欢失败:", request.error);
      reject(request.error);
    };
  });
};

export const getLikedMusic = async (
  lastAddedTime: number = Date.now(),
  pageSize: number = 20,
  keyword: string = "",
): Promise<{ items: LikedMusic[]; hasMore: boolean }> => {
  const db = await openDB();
  const tx = db.transaction("likedMusic", "readonly");
  const store = tx.objectStore("likedMusic");
  const index = store.index("added_at");

  const range = IDBKeyRange.upperBound(lastAddedTime, true);
  const request = index.openCursor(range, "prev");
  const items: LikedMusic[] = [];
  let hasMore = false;

  return new Promise((resolve, reject) => {
    request.onsuccess = (event) => {
      const cursor = (event.target as IDBRequest).result as IDBCursorWithValue;

      if (cursor) {
        const value = cursor.value as LikedMusic;

        if (items.length < pageSize) {
          if (
            !keyword ||
            value.title.toLowerCase().includes(keyword.toLowerCase()) ||
            value.author.toLowerCase().includes(keyword.toLowerCase())
          ) {
            items.push(value);
          }
          cursor.continue();
        } else {
          hasMore = true;
          resolve({ items, hasMore });
        }
      } else {
        resolve({ items, hasMore });
      }
    };

    request.onerror = () => {
      console.error("获取喜欢音乐失败:", request.error);
      reject(request.error);
    };
  });
};

export const getAllLikedMusic = async (): Promise<LikedMusic[]> => {
  const db = await openDB();
  const tx = db.transaction("likedMusic", "readonly");
  const store = tx.objectStore("likedMusic");
  const index = store.index("added_at");

  return new Promise((resolve, reject) => {
    const request = index.openCursor(null, "prev");
    const items: LikedMusic[] = [];

    request.onsuccess = (event) => {
      const cursor = (event.target as IDBRequest).result as IDBCursorWithValue;

      if (cursor) {
        items.push(cursor.value as LikedMusic);
        cursor.continue();
      } else {
        resolve(items);
      }
    };

    request.onerror = () => {
      console.error("获取所有喜欢音乐失败:", request.error);
      reject(request.error);
    };
  });
};

export const getTotalLikedMusicCount = async (): Promise<number> => {
  const db = await openDB();
  const tx = db.transaction("likedMusic", "readonly");
  const store = tx.objectStore("likedMusic");

  return new Promise<number>((resolve, reject) => {
    const request = store.count();

    request.onsuccess = () => {
      resolve(request.result);
    };

    request.onerror = () => {
      console.error("获取喜欢音乐总数失败:", request.error);
      reject(request.error);
    };
  });
};

export const deleteLikedMusic = async (bvid: string): Promise<void> => {
  const db = await openDB();
  const tx = db.transaction("likedMusic", "readwrite");
  const store = tx.objectStore("likedMusic");

  return new Promise<void>((resolve, reject) => {
    const request = store.delete(bvid);

    request.onsuccess = () => {
      console.log("喜欢的音乐删除成功, bvid =", bvid);
      resolve();
    };

    request.onerror = () => {
      console.error("删除喜欢的音乐失败, bvid =", bvid, request.error);
      reject(request.error);
    };
  });
};

// deleteLikedMusicByBvid 现在与 deleteLikedMusic 功能相同，保留为别名
export const deleteLikedMusicByBvid = deleteLikedMusic;

export const clearLikedMusic = async (): Promise<void> => {
  const db = await openDB();
  const tx = db.transaction("likedMusic", "readwrite");
  const store = tx.objectStore("likedMusic");

  return new Promise<void>((resolve, reject) => {
    const request = store.clear();

    request.onsuccess = () => {
      console.log("喜欢的音乐已全部清空");
      resolve();
    };

    request.onerror = () => {
      console.error("清空喜欢的音乐失败:", request.error);
      reject(request.error);
    };
  });
};

export const importLikedMusic = async (musicList: LikedMusic[]): Promise<void> => {
  const db = await openDB();
  const tx = db.transaction("likedMusic", "readwrite");
  const store = tx.objectStore("likedMusic");

  return new Promise((resolve, reject) => {
    let operationsCompleted = 0;
    let operationsFailed = false;

    if (musicList.length === 0) {
      resolve();
      return;
    }

    musicList.forEach((music) => {
      if (operationsFailed) return;

      const request = store.put(music);
      request.onsuccess = () => {
        operationsCompleted++;
      };
      request.onerror = () => {
        if (!operationsFailed) {
          operationsFailed = true;
          console.error("向 IndexedDB 中 put 喜欢音乐项目失败:", request.error, "项目:", music);
        }
      };
    });

    tx.oncomplete = () => {
      if (!operationsFailed) {
        console.log("所有喜欢音乐已成功导入。");
        resolve();
      } else {
        reject(new Error("部分或全部喜欢音乐项目导入失败，但事务意外完成。"));
      }
    };

    tx.onerror = () => {
      console.error("导入喜欢音乐事务失败:", tx.error);
      reject(tx.error);
    };
  });
};

import { FavoriteFolder, FavoriteResource } from "./types";

// 收藏夹相关函数
export const saveFavFolders = async (folders: FavoriteFolder[]): Promise<void> => {
  const db = await openDB();
  const tx = db.transaction("favFolders", "readwrite");
  const store = tx.objectStore("favFolders");

  return new Promise((resolve, reject) => {
    let operationsCompleted = 0;
    let operationsFailed = false;

    if (folders.length === 0) {
      resolve();
      return;
    }

    folders.forEach((folder) => {
      if (operationsFailed) return;
      const request = store.put(folder);
      request.onsuccess = () => operationsCompleted++;
      request.onerror = () => {
        if (!operationsFailed) {
          operationsFailed = true;
          reject(request.error);
        }
      };
    });

    tx.oncomplete = () => {
      if (!operationsFailed) resolve();
    };
    tx.onerror = () => reject(tx.error);
  });
};

export const replaceFavFolders = async (folders: FavoriteFolder[]): Promise<void> => {
  const db = await openDB();
  const tx = db.transaction("favFolders", "readwrite");
  const store = tx.objectStore("favFolders");

  return new Promise((resolve, reject) => {
    const clearRequest = store.clear();
    clearRequest.onsuccess = () => {
      folders.forEach((folder) => store.put(folder));
    };
    clearRequest.onerror = () => reject(clearRequest.error);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
};

export const getFavFolders = async (mid?: number): Promise<FavoriteFolder[]> => {
  const db = await openDB();
  const tx = db.transaction("favFolders", "readonly");
  const store = tx.objectStore("favFolders");

  return new Promise((resolve, reject) => {
    let request;
    if (mid) {
      const index = store.index("mid");
      request = index.getAll(mid);
    } else {
      request = store.getAll();
    }
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
};

export const saveFavResources = async (resources: FavoriteResource[]): Promise<void> => {
  const db = await openDB();
  const tx = db.transaction("favResources", "readwrite");
  const store = tx.objectStore("favResources");

  return new Promise((resolve, reject) => {
    let operationsCompleted = 0;
    let operationsFailed = false;

    if (resources.length === 0) {
      resolve();
      return;
    }

    // 递归处理每一个资源，因为我们需要在put之前可能进行get操作（异步）
    // 虽然可以在事务中并行发起请求，但为了逻辑清晰，我们使用 Promise.all 或者计数器

    // 这里我们直接发起所有请求，利用IndexedDB的事务特性
    resources.forEach((res) => {
      if (operationsFailed) return;

      // 检查是否是失效视频
      if (res.title === "已失效视频") {
        const getReq = store.get([res.folder_id, res.id]);
        getReq.onsuccess = () => {
          const oldData = getReq.result as FavoriteResource;
          let dataToSave = res;

          // 如果本地有旧数据，且旧数据是有效的（标题不是已失效视频）
          // 那么保留旧数据的关键元数据
          if (oldData && oldData.title !== "已失效视频") {
            dataToSave = {
              ...res,
              title: oldData.title,
              cover: oldData.cover,
              intro: oldData.intro,
              upper: oldData.upper,
              ctime: oldData.ctime, // 保持创建时间
              // 可以根据需要保留更多字段
            };
            console.log(`[失效保护] 保留了视频 ${oldData.id} 的元数据: ${oldData.title}`);
          }

          const putReq = store.put(dataToSave);
          putReq.onsuccess = () => CheckComplete();
          putReq.onerror = HandleError;
        };
        getReq.onerror = HandleError;
      } else {
        // 正常视频直接保存
        const putReq = store.put(res);
        putReq.onsuccess = () => CheckComplete();
        putReq.onerror = HandleError;
      }

      function HandleError(e: Event) {
        if (!operationsFailed) {
          operationsFailed = true;
          reject((e.target as IDBRequest).error);
        }
      }

      function CheckComplete() {
        operationsCompleted++;
        if (operationsCompleted === resources.length && !operationsFailed) {
          // 此时不能resolve，因为外层还有tx.oncomplete
        }
      }
    });

    tx.oncomplete = () => {
      if (!operationsFailed) resolve();
    };
    tx.onerror = () => reject(tx.error);
  });
};

export const checkIsFavorited = async (id: number): Promise<boolean> => {
  const db = await openDB();
  const tx = db.transaction("favResources", "readonly");
  const store = tx.objectStore("favResources");

  return new Promise((resolve) => {
    const request = store.index("id").count(id);
    request.onsuccess = () => {
      resolve(request.result > 0);
    };
    request.onerror = () => {
      resolve(false);
    };
  });
};

export const getFavResources = async (folderId?: number): Promise<FavoriteResource[]> => {
  const db = await openDB();
  const tx = db.transaction("favResources", "readonly");
  const store = tx.objectStore("favResources");

  return new Promise((resolve, reject) => {
    let request;
    if (folderId) {
      const index = store.index("folder_id");
      request = index.getAll(folderId);
    } else {
      request = store.getAll();
    }
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
};

export const replaceSubscribedCollections = async (
  collections: SubscribedCollection[],
): Promise<void> => {
  const db = await openDB();
  const tx = db.transaction("subscribedCollections", "readwrite");
  const store = tx.objectStore("subscribedCollections");

  return new Promise((resolve, reject) => {
    const clearRequest = store.clear();
    clearRequest.onsuccess = () => {
      collections.forEach((collection) => store.put(collection));
    };
    clearRequest.onerror = () => reject(clearRequest.error);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
};

export const getSubscribedCollections = async (): Promise<SubscribedCollection[]> => {
  const db = await openDB();
  const tx = db.transaction("subscribedCollections", "readonly");
  const store = tx.objectStore("subscribedCollections");

  return new Promise((resolve, reject) => {
    const request = store.getAll();
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
};

export const replaceSubscribedCollectionResources = async (
  collectionId: number,
  resources: SubscribedCollectionResource[],
): Promise<void> => {
  const db = await openDB();
  const tx = db.transaction("subscribedCollectionResources", "readwrite");
  const store = tx.objectStore("subscribedCollectionResources");
  const collectionIndex = store.index("collection_id");

  return new Promise((resolve, reject) => {
    // 先 diff 再写：新数据先 put，只在最后删除本地有而远端没有的键。
    // 避免"先清空后写入"在失败时留下被清空的本地数据。
    const existingKeysRequest = collectionIndex.getAllKeys(collectionId);
    existingKeysRequest.onsuccess = () => {
      const incomingKeys = new Set(resources.map((resource) => resource.id));
      resources.forEach((resource) => store.put(resource));
      existingKeysRequest.result.forEach((key) => {
        if (!incomingKeys.has(String(key))) {
          store.delete(key);
        }
      });
    };
    existingKeysRequest.onerror = () => reject(existingKeysRequest.error);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
};

export const getSubscribedCollectionResources = async (
  collectionId: number,
): Promise<SubscribedCollectionResource[]> => {
  const db = await openDB();
  const tx = db.transaction("subscribedCollectionResources", "readonly");
  const store = tx.objectStore("subscribedCollectionResources");
  const collectionIndex = store.index("collection_id");

  return new Promise((resolve, reject) => {
    const request = collectionIndex.getAll(collectionId);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
};

/** 获取所有订阅合集 */
export const getAllSubscribedCollections = async (): Promise<SubscribedCollection[]> => {
  return getSubscribedCollections();
};

/** 获取所有订阅合集资源 */
export const getAllSubscribedCollectionResources = async (): Promise<
  SubscribedCollectionResource[]
> => {
  const db = await openDB();
  const tx = db.transaction("subscribedCollectionResources", "readonly");
  const store = tx.objectStore("subscribedCollectionResources");

  return new Promise((resolve, reject) => {
    const request = store.getAll();
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
};

export const deleteFavResources = async (folderId: number, ids: number[]): Promise<void> => {
  const db = await openDB();
  const tx = db.transaction("favResources", "readwrite");
  const store = tx.objectStore("favResources");

  return new Promise((resolve, reject) => {
    let operationsCompleted = 0;
    let operationsFailed = false;

    if (ids.length === 0) {
      resolve();
      return;
    }

    ids.forEach((id) => {
      if (operationsFailed) return;
      const request = store.delete([folderId, id]);
      request.onsuccess = () => operationsCompleted++;
      request.onerror = () => {
        if (!operationsFailed) {
          operationsFailed = true;
          reject(request.error);
        }
      };
    });

    tx.oncomplete = () => {
      if (!operationsFailed) resolve();
    };
    tx.onerror = () => reject(tx.error);
  });
};

export const clearFavResourcesByFolder = async (folderId: number): Promise<number> => {
  const db = await openDB();
  const tx = db.transaction("favResources", "readwrite");
  const store = tx.objectStore("favResources");
  const index = store.index("folder_id");

  return new Promise((resolve, reject) => {
    let deletedCount = 0;
    const request = index.openCursor(IDBKeyRange.only(folderId));

    request.onsuccess = () => {
      const cursor = request.result;
      if (!cursor) return;

      const deleteRequest = cursor.delete();
      deleteRequest.onsuccess = () => {
        deletedCount++;
      };
      deleteRequest.onerror = () => tx.abort();
      cursor.continue();
    };
    request.onerror = () => reject(request.error);
    tx.oncomplete = () => resolve(deletedCount);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error("清空收藏夹本地数据失败"));
  });
};

export const deleteFavFolderWithResources = async (folderId: number): Promise<number> => {
  const db = await openDB();
  const tx = db.transaction(["favFolders", "favResources"], "readwrite");
  const folderStore = tx.objectStore("favFolders");
  const resourceStore = tx.objectStore("favResources");
  const folderIndex = resourceStore.index("folder_id");

  return new Promise((resolve, reject) => {
    let deletedResourceCount = 0;
    const deleteFolderRequest = folderStore.delete(folderId);
    const resourceCursorRequest = folderIndex.openCursor(IDBKeyRange.only(folderId));

    deleteFolderRequest.onerror = () => tx.abort();
    resourceCursorRequest.onsuccess = () => {
      const cursor = resourceCursorRequest.result;
      if (!cursor) return;

      const deleteResourceRequest = cursor.delete();
      deleteResourceRequest.onsuccess = () => {
        deletedResourceCount++;
      };
      deleteResourceRequest.onerror = () => tx.abort();
      cursor.continue();
    };
    resourceCursorRequest.onerror = () => tx.abort();
    tx.oncomplete = () => resolve(deletedResourceCount);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error("删除本地收藏夹失败"));
  });
};

// ========== 数据同步辅助函数 ==========

/**
 * 获取所有收藏夹文件夹
 */
export const getAllFavFolders = async (): Promise<FavoriteFolder[]> => {
  const db = await openDB();
  const tx = db.transaction("favFolders", "readonly");
  const store = tx.objectStore("favFolders");

  return new Promise((resolve, reject) => {
    const request = store.getAll();
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
};

/**
 * 获取所有收藏夹资源
 */
export const getAllFavResources = async (): Promise<FavoriteResource[]> => {
  const db = await openDB();
  const tx = db.transaction("favResources", "readonly");
  const store = tx.objectStore("favResources");

  return new Promise((resolve, reject) => {
    const request = store.getAll();
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
};

/**
 * 批量导入收藏夹文件夹（直接 upsert，无时间戳字段）
 */
export const importFavFolders = async (folders: FavoriteFolder[]): Promise<void> => {
  const db = await openDB();
  const tx = db.transaction("favFolders", "readwrite");
  const store = tx.objectStore("favFolders");

  return new Promise((resolve, reject) => {
    if (folders.length === 0) {
      resolve();
      return;
    }

    folders.forEach((folder) => {
      store.put(folder);
    });

    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
};

/**
 * 批量导入收藏夹资源（直接 upsert）
 */
export const importFavResources = async (resources: FavoriteResource[]): Promise<void> => {
  const db = await openDB();
  const tx = db.transaction("favResources", "readwrite");
  const store = tx.objectStore("favResources");

  return new Promise((resolve, reject) => {
    if (resources.length === 0) {
      resolve();
      return;
    }

    resources.forEach((res) => {
      store.put(res);
    });

    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
};

/** 批量导入订阅合集（直接 upsert，按合集信息覆盖） */
export const importSubscribedCollections = async (
  collections: SubscribedCollection[],
): Promise<void> => {
  const db = await openDB();
  const tx = db.transaction("subscribedCollections", "readwrite");
  const store = tx.objectStore("subscribedCollections");

  return new Promise((resolve, reject) => {
    if (collections.length === 0) {
      resolve();
      return;
    }

    collections.forEach((collection) => store.put(collection));
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
};

/**
 * 智能合并历史记录：按 view_at 时间戳比对，仅远端更新时覆盖。
 * 位于本地删除墓碑（DELETED_HISTORY_IDS）中的记录会被跳过，防止删除在
 * WebDAV 双向同步后复活。
 */
export const smartMergeHistory = async (
  remoteItems: HistoryItem[],
  deletedIds?: ReadonlySet<number>,
): Promise<{ merged: number; skipped: number }> => {
  const result = await upsertHistorySnapshots(remoteItems, "legacy-import", {
    legacyDeletedIds: deletedIds,
    recordVisits: false,
  });
  return { merged: result.updatedLatest, skipped: remoteItems.length - result.updatedLatest };
};

/**
 * 智能合并喜欢的音乐：按 added_at 时间戳比对
 */
export const smartMergeLikedMusic = async (
  remoteItems: LikedMusic[],
): Promise<{ merged: number; skipped: number }> => {
  const db = await openDB();
  const tx = db.transaction("likedMusic", "readwrite");
  const store = tx.objectStore("likedMusic");
  let merged = 0;
  let skipped = 0;

  return new Promise((resolve, reject) => {
    if (remoteItems.length === 0) {
      resolve({ merged: 0, skipped: 0 });
      return;
    }

    let processed = 0;
    const total = remoteItems.length;

    remoteItems.forEach((remoteItem) => {
      const getReq = store.get(remoteItem.bvid);
      getReq.onsuccess = () => {
        const localItem = getReq.result as LikedMusic | undefined;

        if (!localItem || remoteItem.added_at >= localItem.added_at) {
          store.put(remoteItem);
          merged++;
        } else {
          skipped++;
        }

        processed++;
      };
      getReq.onerror = () => {
        store.put(remoteItem);
        merged++;
        processed++;
      };
    });

    tx.oncomplete = () => resolve({ merged, skipped });
    tx.onerror = () => reject(tx.error);
  });
};

/**
 * 智能合并收藏夹资源：按 fav_time 时间戳比对
 */
export const smartMergeFavResources = async (
  remoteItems: FavoriteResource[],
): Promise<{ merged: number; skipped: number }> => {
  const db = await openDB();
  const tx = db.transaction("favResources", "readwrite");
  const store = tx.objectStore("favResources");
  let merged = 0;
  let skipped = 0;

  return new Promise((resolve, reject) => {
    if (remoteItems.length === 0) {
      resolve({ merged: 0, skipped: 0 });
      return;
    }

    let processed = 0;
    const total = remoteItems.length;

    remoteItems.forEach((remoteItem) => {
      const getReq = store.get([remoteItem.folder_id, remoteItem.id]);
      getReq.onsuccess = () => {
        const localItem = getReq.result as FavoriteResource | undefined;

        if (!localItem || remoteItem.fav_time >= localItem.fav_time) {
          store.put(remoteItem);
          merged++;
        } else {
          skipped++;
        }

        processed++;
      };
      getReq.onerror = () => {
        store.put(remoteItem);
        merged++;
        processed++;
      };
    });

    tx.oncomplete = () => resolve({ merged, skipped });
    tx.onerror = () => reject(tx.error);
  });
};

/**
 * 智能合并订阅合集资源：按视频发布时间比对。
 * 视频发布时间通常不可变；时间相同则以远端数据为准，补齐可能更新的标题或封面。
 */
export const smartMergeSubscribedCollectionResources = async (
  remoteItems: SubscribedCollectionResource[],
): Promise<{ merged: number; skipped: number }> => {
  const db = await openDB();
  const tx = db.transaction("subscribedCollectionResources", "readwrite");
  const store = tx.objectStore("subscribedCollectionResources");
  let merged = 0;
  let skipped = 0;

  return new Promise((resolve, reject) => {
    if (remoteItems.length === 0) {
      resolve({ merged: 0, skipped: 0 });
      return;
    }

    remoteItems.forEach((remoteItem) => {
      const getReq = store.get(remoteItem.id);
      getReq.onsuccess = () => {
        const localItem = getReq.result as SubscribedCollectionResource | undefined;

        if (!localItem || remoteItem.pubdate >= localItem.pubdate) {
          store.put(remoteItem);
          merged++;
        } else {
          skipped++;
        }
      };
      getReq.onerror = () => {
        store.put(remoteItem);
        merged++;
      };
    });

    tx.oncomplete = () => resolve({ merged, skipped });
    tx.onerror = () => reject(tx.error);
  });
};
