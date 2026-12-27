import { Repeat2, ExternalLink } from "lucide-react";
import { Card } from "@/components/ui/Primitives";
import { getContentUrl } from "@/utils/common";
import type { RewatchItem } from "@/utils/historyStats";
import type { HistoryItem } from "@/utils/types";

interface RewatchCardProps {
  items: RewatchItem[];
  privacyMode?: boolean;
}

const getRewatchUrl = (item: RewatchItem): string =>
  getContentUrl({
    id: item.id,
    bvid: item.bvid,
    business: item.business,
    uri: item.uri,
    cid: item.cid,
    title: item.title,
    cover: item.cover,
    view_at: item.latestViewAt,
    author_name: item.authorName,
    author_mid: 0,
  } satisfies HistoryItem);

export const RewatchCard = ({ items, privacyMode = false }: RewatchCardProps) => {
  if (items.length === 0) return null;

  const [champion, ...runnersUp] = items;
  const blurClass = privacyMode ? "select-none blur-[4px]" : "";

  return (
    <Card className="p-5 sm:p-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Repeat2 className="h-4 w-4 text-brand-strong dark:text-brand" />
          <h2 className="text-[14.5px] font-semibold tracking-[-0.01em] text-ink dark:text-night-text">
            最爱重温的视频
          </h2>
        </div>
        <span className="text-[12px] text-ink-faint dark:text-night-muted">
          基于本地多次观看记录统计
        </span>
      </div>

      {/* #1 Featured rewatch item */}
      <a
        href={getRewatchUrl(champion)}
        target="_blank"
        rel="noopener noreferrer"
        className="group flex flex-col gap-4 rounded-xl border border-brand/20 bg-gradient-to-br from-brand-soft/80 via-white to-[#fff7f3] p-3.5 transition-all hover:border-brand/40 hover:shadow-sm sm:flex-row sm:items-center dark:border-brand/25 dark:from-brand/15 dark:via-night-card dark:to-[#fc9b7a]/10"
      >
        {champion.cover && (
          <div className="relative aspect-video w-full shrink-0 overflow-hidden rounded-lg bg-wash sm:w-40 dark:bg-night-line">
            <img
              src={`${champion.cover}@480w_270h_1c.avif`}
              alt=""
              loading="lazy"
              referrerPolicy="no-referrer"
              className={`h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03] ${blurClass}`}
              onError={(event) => {
                const img = event.currentTarget;
                if (img.dataset.fallbackApplied) {
                  img.style.display = "none";
                  return;
                }
                img.dataset.fallbackApplied = "true";
                img.src = champion.cover;
              }}
            />
            <span className="absolute left-1.5 top-1.5 rounded-md bg-gradient-to-r from-brand-strong to-[#fc9b7a] px-1.5 py-0.5 text-[10.5px] font-semibold text-white shadow-sm">
              TOP 1
            </span>
          </div>
        )}

        <div className="min-w-0 flex-1">
          <p
            className={`line-clamp-2 text-[14px] font-semibold text-ink transition-colors group-hover:text-brand-strong dark:text-night-text dark:group-hover:text-brand ${blurClass}`}
          >
            {champion.title}
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-ink-muted dark:text-night-muted">
            <span className={blurClass}>UP 主：{champion.authorName}</span>
            {champion.tagName && (
              <span className="rounded bg-wash px-1.5 py-0.5 text-[11px] dark:bg-night-line">
                {champion.tagName}
              </span>
            )}
            <span className="inline-flex items-center gap-1 font-medium text-brand-strong dark:text-brand">
              观看 {champion.watchCount} 次
              <ExternalLink className="h-3 w-3 opacity-70" />
            </span>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-3 sm:flex-col sm:gap-0 sm:rounded-xl sm:border sm:border-line sm:bg-white/80 sm:px-3.5 sm:py-2 sm:text-center dark:sm:border-night-line dark:sm:bg-night-card/80">
          <span className="bg-gradient-to-r from-brand-strong to-[#fc9b7a] bg-clip-text text-[20px] font-bold tabular-nums text-transparent">
            {champion.avgIntervalDays !== null
              ? `${champion.avgIntervalDays}天`
              : `${champion.watchCount}次`}
          </span>
          <span className="text-[11px] text-ink-muted dark:text-night-muted">
            {champion.avgIntervalDays !== null ? "平均重温间隔" : "累计重温"}
          </span>
        </div>
      </a>

      {/* #2 - #7 Compact grid */}
      {runnersUp.length > 0 && (
        <div className="mt-3 grid gap-2.5 sm:grid-cols-2">
          {runnersUp.map((item, idx) => (
            <a
              key={item.contentKey}
              href={getRewatchUrl(item)}
              target="_blank"
              rel="noopener noreferrer"
              className="group flex items-center gap-3 rounded-xl border border-line bg-wash/35 p-2.5 transition-colors hover:border-brand/30 hover:bg-brand-soft/40 dark:border-night-line dark:bg-night-line/25 dark:hover:border-brand/35 dark:hover:bg-brand/10"
            >
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-wash text-[11.5px] font-semibold tabular-nums text-ink-muted dark:bg-night-line dark:text-night-muted">
                {idx + 2}
              </span>
              <div className="min-w-0 flex-1">
                <p
                  className={`truncate text-[13px] font-medium text-ink transition-colors group-hover:text-brand-strong dark:text-night-text dark:group-hover:text-brand ${blurClass}`}
                  title={privacyMode ? undefined : item.title}
                >
                  {item.title}
                </p>
                <p className="mt-0.5 truncate text-[11.5px] text-ink-muted dark:text-night-muted">
                  <span className={blurClass}>{item.authorName}</span>
                  {item.avgIntervalDays !== null && ` · 约 ${item.avgIntervalDays} 天/次`}
                </p>
              </div>
              <span className="shrink-0 rounded-full bg-brand-soft px-2 py-0.5 text-[11.5px] font-semibold tabular-nums text-brand-strong dark:bg-brand/15 dark:text-brand">
                {item.watchCount} 次
              </span>
            </a>
          ))}
        </div>
      )}
    </Card>
  );
};
