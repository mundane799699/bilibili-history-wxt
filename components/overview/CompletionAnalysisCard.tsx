import { useState } from "react";
import { Gauge } from "lucide-react";
import { Card } from "@/components/ui/Primitives";
import type { CompletionBucket, DurationBandStat } from "@/utils/historyStats";

interface CompletionAnalysisCardProps {
  buckets: CompletionBucket[];
  durationBands: DurationBandStat[];
  trackedCount: number;
  avgCompletionRate: number;
  fullyWatchedRate: number;
}

const BUCKET_COLORS: Record<CompletionBucket["key"], { stroke: string; dot: string }> = {
  full: { stroke: "#fb7299", dot: "bg-brand" },
  deep: { stroke: "#fc9b7a", dot: "bg-[#fc9b7a]" },
  half: { stroke: "#38bdf8", dot: "bg-sky-400" },
  brief: { stroke: "#a78bfa", dot: "bg-violet-400" },
  zero: { stroke: "#94a3b8", dot: "bg-slate-400" },
};

const DONUT_RADIUS = 50;
const DONUT_CIRCUMFERENCE = 2 * Math.PI * DONUT_RADIUS;

export const CompletionAnalysisCard = ({
  buckets,
  durationBands,
  trackedCount,
  avgCompletionRate,
  fullyWatchedRate,
}: CompletionAnalysisCardProps) => {
  const [hoveredKey, setHoveredKey] = useState<CompletionBucket["key"] | null>(null);

  if (trackedCount === 0) return null;

  const nonZeroBuckets = buckets.filter((bucket) => bucket.count > 0);
  let cumulativeShare = 0;
  const segments = nonZeroBuckets.map((bucket) => {
    const dashLength = bucket.share * DONUT_CIRCUMFERENCE;
    const dashOffset = -cumulativeShare * DONUT_CIRCUMFERENCE;
    cumulativeShare += bucket.share;
    return { bucket, dashLength, dashOffset };
  });

  const hoveredBucket = buckets.find((bucket) => bucket.key === hoveredKey) ?? null;
  const activeDurationBands = durationBands.filter((band) => band.count > 0);

  return (
    <Card className="p-5 sm:p-6">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Gauge className="h-4 w-4 text-ink-muted dark:text-night-muted" />
          <h2 className="text-[14.5px] font-semibold tracking-[-0.01em] text-ink dark:text-night-text">
            视频完成率与时长偏好
          </h2>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-[12px] tabular-nums text-ink-muted dark:text-night-muted">
          <span>
            完整观看率{" "}
            <strong className="font-semibold text-brand-strong dark:text-brand">
              {Math.round(fullyWatchedRate * 100)}%
            </strong>
          </span>
          <span className="text-ink-faint dark:text-night-muted">
            基于 {trackedCount.toLocaleString()} 条进度记录
          </span>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-12 lg:items-center">
        {/* Left: SVG completion donut + interactive legend */}
        <div className="flex flex-col items-center gap-5 sm:flex-row lg:col-span-5">
          <div className="relative h-36 w-36 shrink-0">
            <svg viewBox="0 0 132 132" className="h-full w-full -rotate-90">
              <circle
                cx="66"
                cy="66"
                r={DONUT_RADIUS}
                fill="none"
                className="stroke-wash dark:stroke-night-line"
                strokeWidth="15"
              />
              {segments.map(({ bucket, dashLength, dashOffset }) => {
                const isHovered = hoveredKey === bucket.key;
                const dimmed = hoveredKey !== null && !isHovered;
                return (
                  <circle
                    key={bucket.key}
                    cx="66"
                    cy="66"
                    r={DONUT_RADIUS}
                    fill="none"
                    stroke={BUCKET_COLORS[bucket.key].stroke}
                    strokeWidth={isHovered ? 18 : 15}
                    strokeDasharray={`${Math.max(1.5, dashLength - 1.5)} ${DONUT_CIRCUMFERENCE}`}
                    strokeDashoffset={dashOffset}
                    strokeLinecap="butt"
                    className={`cursor-pointer transition-all duration-200 ${
                      dimmed ? "opacity-35" : "opacity-100"
                    }`}
                    onMouseEnter={() => setHoveredKey(bucket.key)}
                    onMouseLeave={() =>
                      setHoveredKey((prev) => (prev === bucket.key ? null : prev))
                    }
                  />
                );
              })}
            </svg>
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
              <span className="text-[22px] font-bold leading-none tabular-nums text-ink dark:text-night-text">
                {hoveredBucket
                  ? `${Math.round(hoveredBucket.share * 100)}%`
                  : `${Math.round(avgCompletionRate * 100)}%`}
              </span>
              <span className="mt-1 max-w-[78px] truncate text-[11px] text-ink-muted dark:text-night-muted">
                {hoveredBucket ? hoveredBucket.label.split(" ")[0] : "平均完成率"}
              </span>
            </div>
          </div>

          <div className="w-full min-w-0 flex-1 space-y-2">
            {buckets.map((bucket) => {
              const isHovered = hoveredKey === bucket.key;
              return (
                <div
                  key={bucket.key}
                  onMouseEnter={() => setHoveredKey(bucket.key)}
                  onMouseLeave={() => setHoveredKey((prev) => (prev === bucket.key ? null : prev))}
                  className={`flex cursor-default items-center justify-between gap-2 rounded-lg px-2 py-1 text-[12px] transition-colors ${
                    isHovered ? "bg-wash dark:bg-night-line/60" : ""
                  }`}
                >
                  <span className="flex min-w-0 items-center gap-2 text-ink-soft dark:text-night-text">
                    <span
                      className={`h-2 w-2 shrink-0 rounded-full ${BUCKET_COLORS[bucket.key].dot}`}
                    />
                    <span className="truncate">{bucket.label}</span>
                  </span>
                  <span className="shrink-0 tabular-nums text-ink-muted dark:text-night-muted">
                    {bucket.count.toLocaleString()}
                    <span className="ml-1 text-[11px] text-ink-faint dark:text-night-muted">
                      ({Math.round(bucket.share * 100)}%)
                    </span>
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Right: Completion rate by video duration band */}
        <div className="border-t border-line pt-5 lg:col-span-7 lg:border-l lg:border-t-0 lg:pl-6 lg:pt-0 dark:border-night-line">
          <div className="mb-3 flex items-center justify-between text-[12px] text-ink-muted dark:text-night-muted">
            <span className="font-medium text-ink-soft dark:text-night-text">
              不同时长视频的完成率
            </span>
            <div className="flex items-center gap-3 text-[11px]">
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-full bg-gradient-to-r from-brand to-[#fc9b7a]" />
                平均完成率
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-full bg-sky-400" />
                完整看完率
              </span>
            </div>
          </div>

          <div className="space-y-3.5">
            {activeDurationBands.map((band) => {
              const avgPct = Math.round(band.avgCompletionRate * 100);
              const fullPct = Math.round(band.fullyWatchedRate * 100);
              return (
                <div key={band.key}>
                  <div className="mb-1.5 flex items-baseline justify-between gap-2 text-[12px]">
                    <div className="flex items-baseline gap-1.5">
                      <span className="font-medium text-ink dark:text-night-text">
                        {band.label}
                      </span>
                      <span className="text-[11px] text-ink-faint dark:text-night-muted">
                        {band.rangeHint}
                      </span>
                    </div>
                    <div className="flex items-center gap-3 tabular-nums text-[11.5px]">
                      <span className="text-ink-muted dark:text-night-muted">
                        {band.count.toLocaleString()} 个
                      </span>
                      <span className="font-semibold text-brand-strong dark:text-brand">
                        {avgPct}%
                      </span>
                      <span className="w-10 text-right text-sky-600 dark:text-sky-400">
                        {fullPct}%
                      </span>
                    </div>
                  </div>
                  <div className="space-y-1">
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-wash dark:bg-night-line">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-brand-strong via-brand to-[#fc9b7a] transition-all duration-300"
                        style={{ width: `${Math.max(avgPct > 0 ? 3 : 0, avgPct)}%` }}
                      />
                    </div>
                    <div className="h-1 w-full overflow-hidden rounded-full bg-wash/70 dark:bg-night-line/60">
                      <div
                        className="h-full rounded-full bg-sky-400/85 transition-all duration-300"
                        style={{ width: `${Math.max(fullPct > 0 ? 3 : 0, fullPct)}%` }}
                      />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </Card>
  );
};
