import { useEffect, type ReactNode } from "react";
import { AlertCircle, CheckCircle2, Loader2, XCircle } from "lucide-react";
import { Button } from "@/components/ui/Primitives";

export type CloudTransferStatus = "running" | "success" | "cancelled" | "error";

export interface CloudTransferStat {
  label: string;
  value: number;
  valueClassName?: string;
}

export interface CloudTransferModalProps {
  isOpen: boolean;
  title: string;
  status: CloudTransferStatus;
  statusTitle: string;
  statusHint?: string;
  /** Percentage from 0 to 100, or null to show an indeterminate bar. */
  progressPercent: number | null;
  progressLabel?: string;
  stats: [CloudTransferStat, CloudTransferStat, CloudTransferStat];
  message?: string;
  messageTone?: "error" | "info";
  extraAction?: ReactNode;
  onCancel?: () => void;
  isCancelling?: boolean;
  onClose: () => void;
  footerAction?: ReactNode;
}

const renderStatusIcon = (status: CloudTransferStatus) => {
  switch (status) {
    case "running":
      return <Loader2 className="mx-auto h-8 w-8 animate-spin text-brand" />;
    case "success":
      return <CheckCircle2 className="mx-auto h-8 w-8 text-emerald-500" />;
    case "cancelled":
      return <AlertCircle className="mx-auto h-8 w-8 text-amber-500" />;
    case "error":
      return <XCircle className="mx-auto h-8 w-8 text-red-500" />;
  }
};

export const CloudTransferModal = ({
  isOpen,
  title,
  status,
  statusTitle,
  statusHint,
  progressPercent,
  progressLabel = "进度",
  stats,
  message,
  messageTone = "error",
  extraAction,
  onCancel,
  isCancelling = false,
  onClose,
  footerAction,
}: CloudTransferModalProps) => {
  const isRunning = status === "running";

  useEffect(() => {
    if (!isOpen || isRunning) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, isRunning, onClose]);

  if (!isOpen) return null;

  const messageClassName =
    messageTone === "info"
      ? "bg-amber-50 text-amber-700 dark:bg-amber-500/10 dark:text-amber-300"
      : "bg-red-50 text-red-600 dark:bg-red-500/10 dark:text-red-400";

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div className="mx-4 flex max-h-[90vh] w-full max-w-md flex-col rounded-2xl border border-line bg-white shadow-lift dark:border-night-line dark:bg-night-card">
        <div className="border-b border-line px-6 py-4 dark:border-night-line">
          <h2 className="text-[15px] font-semibold text-ink dark:text-night-text">{title}</h2>
        </div>

        <div className="flex-grow overflow-y-auto p-6">
          <div className="mb-6 text-center">
            {renderStatusIcon(status)}
            <h3 className="mt-3 text-[14px] font-medium text-ink dark:text-night-text">
              {statusTitle}
            </h3>
            {statusHint && (
              <p className="mt-1 text-[12.5px] text-ink-muted dark:text-night-muted">
                {statusHint}
              </p>
            )}
          </div>

          <div className="mb-5">
            <div className="mb-1.5 flex justify-between text-[12.5px]">
              <span className="text-ink-muted dark:text-night-muted">{progressLabel}</span>
              <span className="font-medium tabular-nums text-ink dark:text-night-text">
                {progressPercent === null && isRunning ? "获取中…" : `${progressPercent ?? 0}%`}
              </span>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-wash dark:bg-night-line">
              {progressPercent === null && isRunning ? (
                <div className="h-full w-full animate-pulse rounded-full bg-brand/60" />
              ) : (
                <div
                  className="h-full rounded-full bg-brand transition-all"
                  style={{ width: `${progressPercent ?? 0}%` }}
                />
              )}
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3 rounded-xl bg-wash p-4 text-center dark:bg-night-line/40">
            {stats.map((stat) => (
              <div key={stat.label}>
                <p className="text-[12px] text-ink-muted dark:text-night-muted">{stat.label}</p>
                <p
                  className={`mt-0.5 text-xl font-semibold tabular-nums ${
                    stat.valueClassName ?? "text-ink dark:text-night-text"
                  }`}
                >
                  {stat.value.toLocaleString()}
                </p>
              </div>
            ))}
          </div>

          {message && (
            <div
              className={`mt-4 rounded-xl px-3 py-2.5 text-center text-[12.5px] ${messageClassName}`}
            >
              {message}
            </div>
          )}

          {extraAction && <div className="mt-5">{extraAction}</div>}
        </div>

        {(isRunning && onCancel) || !isRunning ? (
          <div className="flex justify-end gap-2 border-t border-line px-6 py-3 dark:border-night-line">
            {isRunning && onCancel ? (
              <Button variant="secondary" size="sm" onClick={onCancel} disabled={isCancelling}>
                {isCancelling ? "正在取消…" : "取消取回"}
              </Button>
            ) : (
              <>
                {footerAction}
                <Button variant="secondary" size="sm" onClick={onClose}>
                  关闭
                </Button>
              </>
            )}
          </div>
        ) : null}
      </div>
    </div>
  );
};
