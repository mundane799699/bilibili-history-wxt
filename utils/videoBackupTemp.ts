/**
 * 视频备份的临时存储：下载的视频流/音频流优先写入 OPFS（扩展私有文件系统）。
 *
 * 为什么不直接拼成内存 Blob：Chrome 对 Blob 有总量限制（64 位桌面版内存部分固定 2GB，
 * 超出部分需要换页到磁盘，磁盘紧张时换页失败），GB 级视频的 Blob 会被标记为损坏，
 * 之后读取时抛 NotReadableError。写进 OPFS 后拿到的是磁盘文件引用，不受这个限制；
 * 真没空间时 write 会直接抛 QuotaExceededError，报错也更明确。
 *
 * 浏览器不支持 OPFS（或隐私模式下不可用）时回退为内存 Blob。
 */

const TEMP_DIR = "video-backup-tmp";
/** 攒够这么多字节再写一次，减少写入次数 */
const WRITE_BATCH = 8 * 1024 * 1024;

export interface StreamSink {
  write(chunk: Uint8Array): Promise<void>;
  /** 写完后返回完整内容 */
  finish(): Promise<Blob>;
  abort(): Promise<void>;
}

export type StreamSinkFactory = () => Promise<StreamSink>;

export interface VideoBackupWorkspace {
  /** 为某一路流创建写入器；同一 label 再次调用会清空重写（用于换地址重试） */
  createSink(label: string): StreamSinkFactory;
  /** 删除本任务产生的临时文件 */
  dispose(): Promise<void>;
}

const concatChunks = (chunks: Uint8Array[], size: number) => {
  const out = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.length;
  }
  return out;
};

/** 回退方案：按批归并成 Blob，避免大量小 Uint8Array 常驻 JS 堆 */
const createMemorySink: StreamSinkFactory = async () => {
  const parts: Blob[] = [];
  let buffer: Uint8Array[] = [];
  let bufferSize = 0;
  const flush = () => {
    if (!buffer.length) return;
    parts.push(new Blob(buffer as BlobPart[]));
    buffer = [];
    bufferSize = 0;
  };
  return {
    async write(chunk) {
      buffer.push(chunk);
      bufferSize += chunk.length;
      if (bufferSize >= WRITE_BATCH) flush();
    },
    async finish() {
      flush();
      return new Blob(parts);
    },
    async abort() {
      parts.length = 0;
      buffer = [];
    },
  };
};

const memoryWorkspace: VideoBackupWorkspace = {
  createSink: () => createMemorySink,
  dispose: async () => {},
};

const getTempDir = async () => {
  const root = await navigator.storage.getDirectory();
  return root.getDirectoryHandle(TEMP_DIR, { create: true });
};

const createFileSink = (dir: FileSystemDirectoryHandle, name: string): StreamSinkFactory => {
  return async () => {
    const handle = await dir.getFileHandle(name, { create: true });
    // keepExistingData 默认为 false：从空文件开始写
    const writable = await handle.createWritable();
    let buffer: Uint8Array[] = [];
    let bufferSize = 0;
    const flush = async () => {
      if (!bufferSize) return;
      const data = concatChunks(buffer, bufferSize);
      buffer = [];
      bufferSize = 0;
      await writable.write(data);
    };
    return {
      async write(chunk) {
        buffer.push(chunk);
        bufferSize += chunk.length;
        if (bufferSize >= WRITE_BATCH) await flush();
      },
      async finish() {
        await flush();
        await writable.close();
        return handle.getFile();
      },
      async abort() {
        buffer = [];
        bufferSize = 0;
        await writable.abort().catch(() => {});
      },
    };
  };
};

/** 为一个备份任务准备临时存储 */
export async function createVideoBackupWorkspace(taskId: string): Promise<VideoBackupWorkspace> {
  let dir: FileSystemDirectoryHandle;
  try {
    if (
      typeof navigator === "undefined" ||
      !navigator.storage?.getDirectory ||
      typeof FileSystemFileHandle === "undefined" ||
      typeof FileSystemFileHandle.prototype.createWritable !== "function"
    ) {
      return memoryWorkspace;
    }
    dir = await getTempDir();
  } catch (error) {
    console.warn("OPFS 不可用，视频备份改用内存暂存:", error);
    return memoryWorkspace;
  }

  const safeId = taskId.replace(/[^\w-]/g, "_");
  const names = new Set<string>();
  return {
    createSink(label) {
      const name = `${safeId}-${label}`;
      names.add(name);
      return createFileSink(dir, name);
    },
    async dispose() {
      for (const name of names) {
        await dir.removeEntry(name).catch(() => {});
      }
      names.clear();
    },
  };
}

/** 清空所有临时文件（执行器拿到锁时调用：此时没有别的执行者，剩下的都是残留） */
export async function clearVideoBackupTemp() {
  try {
    if (typeof navigator === "undefined" || !navigator.storage?.getDirectory) return;
    const root = await navigator.storage.getDirectory();
    await root.removeEntry(TEMP_DIR, { recursive: true });
  } catch {
    // 目录不存在或不可用，忽略
  }
}

/** 把浏览器存储相关的底层错误翻译成可操作的中文提示 */
export function describeVideoBackupError(error: unknown): string {
  const name = error instanceof DOMException || error instanceof Error ? error.name : "";
  if (name === "NotReadableError") {
    return "浏览器无法读取暂存的视频数据，通常是浏览器所在磁盘（Windows 一般为 C 盘）剩余空间不足，请清理磁盘空间后重试";
  }
  if (name === "QuotaExceededError") {
    return "磁盘剩余空间不足，无法暂存视频，请清理浏览器所在磁盘（Windows 一般为 C 盘）后重试";
  }
  return error instanceof Error ? error.message : String(error);
}
