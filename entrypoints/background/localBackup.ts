/**
 * 历史记录本地目录自动备份。
 */
import { isLocalHistoryBackupDue, runLocalHistoryBackup } from "@/utils/localHistoryBackup";
import type { LocalHistoryBackupRequest, LocalHistoryBackupResult } from "@/utils/types";
import type { MessageHandlerMap } from "./shared/types";
import { getErrorMessage, singleFlight } from "./shared/utils";

/** 定时任务与手动触发共用同一次执行，避免重复写文件 */
const runLocalHistoryBackupOnce = singleFlight((allowEmpty: boolean) =>
  runLocalHistoryBackup(allowEmpty),
);

/** 定时检查和重新授权后的补备份共用到期判断，未启用或未到期时不写文件。 */
async function runDueLocalHistoryBackup(): Promise<LocalHistoryBackupResult | null> {
  if (!(await isLocalHistoryBackupDue())) return null;
  return runLocalHistoryBackupOnce(false);
}

export async function runScheduledLocalBackup(): Promise<void> {
  const result = await runDueLocalHistoryBackup();
  if (result && !result.success) console.warn("本地自动备份未完成:", result.error);
}

export const localBackupMessageHandlers: MessageHandlerMap = {
  runDueLocalHistoryBackup,
  runLocalHistoryBackup: (message: LocalHistoryBackupRequest) =>
    runLocalHistoryBackupOnce(Boolean(message.allowEmpty)).catch(
      (error): LocalHistoryBackupResult => ({
        success: false,
        errorCode: "WRITE_FAILED",
        error: getErrorMessage(error, "本地备份失败"),
      }),
    ),
};
