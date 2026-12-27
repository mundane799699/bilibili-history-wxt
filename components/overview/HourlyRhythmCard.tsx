import { useState } from "react";
import { Clock3, Moon } from "lucide-react";
import { Card } from "@/components/ui/Primitives";
import { SegmentedSwitch, type SegmentedOption } from "./GradientBarChart";
import {
  formatShortDuration,
  type HourlyBucket,
  type PeriodDurationBucket,
  type RhythmPersona,
  type WeekdayBucket,
} from "@/utils/historyStats";

type RhythmMode = "hourly" | "weekday" | "periodDuration";

const RHYTHM_OPTIONS: readonly SegmentedOption<RhythmMode>[] = [
  { value: "hourly", label: "24 小时" },
  { value: "weekday", label: "星期" },
  { value: "periodDuration", label: "时段×时长" },
];

const AXIS_TICKS = ["00:00", "06:00", "12:00", "18:00", "23:00"];

interface HourlyRhythmCardProps {
  hourly: HourlyBucket[];
  rhythm: RhythmPersona;
  weekday: WeekdayBucket[];
  weekendShare: number;
  periodDuration: PeriodDurationBucket[];
  totalCount: number;
  avgDailyWatchSeconds: number;
  maxDurationDay: { date: string; seconds: number; count: number } | null;
  nightWatchCount: number;
  onSelectDate?: (date: string) => void;
}

const HourlyBarsView = ({
  hourly,
  rhythm,
  totalCount,
}: {
  hourly: HourlyBucket[];
  rhythm: RhythmPersona;
  totalCount: number;
}) => {
  const [hoveredHour, setHoveredHour] = useState<number | null>(null);
  const maxCount = hourly.reduce((max, item) => Math.max(max, item.count), 0);
  const activeBucket =
    hoveredHour !== null ? hourly[hoveredHour] : (hourly[rhythm.peakHour] ?? null);

  return (
    <>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-[12px] tabular-nums text-ink-muted dark:text-night-muted">
        <span>
          {activeBucket && maxCount > 0 ? (
            <>
              <span className="font-medium text-ink dark:text-night-text">
                {activeBucket.label} – {String(activeBucket.hour).padStart(2, "0")}:59
              </span>
              {" · "}
              {activeBucket.count.toLocaleString()} 条
              {totalCount > 0 && `（${((activeBucket.count / totalCount) * 100).toFixed(1)}%）`}
              {hoveredHour === null && " · 峰值"}
            </>
          ) : (
            "暂无时段数据"
          )}
        </span>
        {maxCount > 0 && (
          <span className="rounded-full bg-brand-soft px-2 py-0.5 text-[11px] font-medium text-brand-strong dark:bg-brand/15 dark:text-brand">
            {rhythm.badge}
          </span>
        )}
      </div>

      <div className="flex h-36 items-end gap-1">
        {hourly.map((bucket) => {
          const heightPercent =
            bucket.count > 0 && maxCount > 0
              ? Math.max(6, Math.round((bucket.count / maxCount) * 100))
              : 0;
          const isPeak = bucket.hour === rhythm.peakHour && maxCount > 0;
          const isHovered = hoveredHour === bucket.hour;

          return (
            <div
              key={bucket.hour}
              onMouseEnter={() => setHoveredHour(bucket.hour)}
              onMouseLeave={() => setHoveredHour((prev) => (prev === bucket.hour ? null : prev))}
              className="group relative flex h-full flex-1 cursor-default flex-col items-center justify-end"
              title={`${bucket.label}：${bucket.count.toLocaleString()} 条`}
            >
              <div className="relative flex h-full w-full items-end overflow-hidden rounded-t-md bg-wash/80 dark:bg-night-line/40">
                {bucket.count > 0 && (
                  <div
                    className={`w-full rounded-t-[4px] transition-all duration-200 ${
                      isHovered || isPeak
                        ? "bg-gradient-to-t from-brand-strong via-brand to-[#fc9b7a]"
                        : "bg-brand/55 group-hover:bg-brand dark:bg-brand/45 dark:group-hover:bg-brand"
                    }`}
                    style={{ height: `${heightPercent}%`, minHeight: "4px" }}
                  />
                )}
              </div>
            </div>
          );
        })}
      </div>

      <div className="mt-2 flex justify-between text-[11px] tabular-nums text-ink-faint dark:text-night-muted">
        {AXIS_TICKS.map((tick) => (
          <span key={tick}>{tick}</span>
        ))}
      </div>
    </>
  );
};

const WeekdayBarsView = ({
  weekday,
  weekendShare,
}: {
  weekday: WeekdayBucket[];
  weekendShare: number;
}) => {
  const maxCount = weekday.reduce((max, item) => Math.max(max, item.count), 0);
  const weekendPct = Math.round(weekendShare * 100);
  const badge = weekendPct >= 34 ? "周末狂刷派" : "工作日摸鱼派";

  return (
    <>
      <div className="mb-3 flex items-center justify-between gap-2 text-[12px] tabular-nums text-ink-muted dark:text-night-muted">
        <span>
          工作日 {100 - weekendPct}% · 周末 {weekendPct}%
        </span>
        <span className="rounded-full bg-brand-soft px-2 py-0.5 text-[11px] font-medium text-brand-strong dark:bg-brand/15 dark:text-brand">
          {badge}
        </span>
      </div>

      <div className="flex h-36 items-end justify-between gap-2.5">
        {weekday.map((item) => {
          const heightPercent =
            item.count > 0 && maxCount > 0
              ? Math.max(8, Math.round((item.count / maxCount) * 100))
              : 0;
          const isWeekend = item.dayIndex >= 5;
          return (
            <div
              key={item.dayIndex}
              className="flex h-full flex-1 flex-col items-center justify-end"
              title={`${item.fullLabel}：${item.count.toLocaleString()} 条（${(item.share * 100).toFixed(1)}%）`}
            >
              <span className="mb-1 text-[10.5px] tabular-nums text-ink-muted dark:text-night-muted">
                {item.count.toLocaleString()}
              </span>
              <div className="flex h-full w-full max-w-[30px] items-end overflow-hidden rounded-t-md bg-wash/80 dark:bg-night-line/40">
                {item.count > 0 && (
                  <div
                    className={`w-full rounded-t-[5px] ${
                      isWeekend
                        ? "bg-gradient-to-t from-brand-strong via-brand to-[#fc9b7a]"
                        : "bg-brand/65 dark:bg-brand/55"
                    }`}
                    style={{ height: `${heightPercent}%`, minHeight: "4px" }}
                  />
                )}
              </div>
              <span className="mt-1.5 text-[11px] text-ink-muted dark:text-night-muted">
                {item.label}
              </span>
            </div>
          );
        })}
      </div>
    </>
  );
};

const PeriodDurationView = ({ periods }: { periods: PeriodDurationBucket[] }) => {
  const maxTotal = periods.reduce((max, item) => Math.max(max, item.totalCount), 0);

  return (
    <>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-[11px] text-ink-muted dark:text-night-muted">
        <span>不同时段偏好的视频长度</span>
        <div className="flex items-center gap-2.5">
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-brand" />
            短(&lt;5m)
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-sky-400" />
            中(5–20m)
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-emerald-400" />
            长(&gt;20m)
          </span>
        </div>
      </div>

      {maxTotal === 0 ? (
        <div className="flex h-36 items-center justify-center rounded-xl bg-wash/60 text-[12.5px] text-ink-muted dark:bg-night-line/30 dark:text-night-muted">
          暂无带视频时长的数据，新同步的视频会自动统计
        </div>
      ) : (
        <div className="space-y-3 pt-1">
          {periods.map((period) => {
            const totalWidth =
              period.totalCount > 0
                ? Math.max(8, Math.round((period.totalCount / maxTotal) * 100))
                : 0;
            const shortPct =
              period.totalCount > 0 ? (period.shortCount / period.totalCount) * 100 : 0;
            const medPct =
              period.totalCount > 0 ? (period.mediumCount / period.totalCount) * 100 : 0;
            const longPct =
              period.totalCount > 0 ? (period.longCount / period.totalCount) * 100 : 0;

            return (
              <div key={period.key}>
                <div className="mb-1 flex items-baseline justify-between text-[12px]">
                  <span className="font-medium text-ink-soft dark:text-night-text">
                    {period.label}
                    <span className="ml-1.5 text-[11px] font-normal text-ink-faint dark:text-night-muted">
                      {period.rangeLabel}
                    </span>
                  </span>
                  <span className="tabular-nums text-[11.5px] text-ink-muted dark:text-night-muted">
                    短 {period.shortCount} · 中 {period.mediumCount} · 长 {period.longCount}
                  </span>
                </div>
                <div className="h-2.5 w-full overflow-hidden rounded-full bg-wash dark:bg-night-line/60">
                  {totalWidth > 0 && (
                    <div
                      className="flex h-full overflow-hidden rounded-full"
                      style={{ width: `${totalWidth}%` }}
                    >
                      {shortPct > 0 && (
                        <div className="h-full bg-brand" style={{ width: `${shortPct}%` }} />
                      )}
                      {medPct > 0 && (
                        <div className="h-full bg-sky-400" style={{ width: `${medPct}%` }} />
                      )}
                      {longPct > 0 && (
                        <div className="h-full bg-emerald-400" style={{ width: `${longPct}%` }} />
                      )}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </>
  );
};

export const HourlyRhythmCard = ({
  hourly,
  rhythm,
  weekday,
  weekendShare,
  periodDuration,
  totalCount,
  avgDailyWatchSeconds,
  maxDurationDay,
  nightWatchCount,
  onSelectDate,
}: HourlyRhythmCardProps) => {
  const [mode, setMode] = useState<RhythmMode>("hourly");

  return (
    <Card className="flex flex-col justify-between p-5 sm:p-6">
      <div>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Clock3 className="h-4 w-4 text-ink-muted dark:text-night-muted" />
            <h2 className="text-[14.5px] font-semibold tracking-[-0.01em] text-ink dark:text-night-text">
              时间与作息洞察
            </h2>
          </div>
          <SegmentedSwitch
            ariaLabel="切换时间洞察维度"
            options={RHYTHM_OPTIONS}
            value={mode}
            onChange={setMode}
          />
        </div>

        {mode === "hourly" && (
          <HourlyBarsView hourly={hourly} rhythm={rhythm} totalCount={totalCount} />
        )}
        {mode === "weekday" && <WeekdayBarsView weekday={weekday} weekendShare={weekendShare} />}
        {mode === "periodDuration" && <PeriodDurationView periods={periodDuration} />}
      </div>

      {/* Compact time investment pills */}
      <div className="mt-5 grid grid-cols-3 gap-2 border-t border-line pt-4 dark:border-night-line">
        <div className="rounded-lg bg-wash/60 px-2.5 py-2 dark:bg-night-line/35">
          <p className="text-[11px] text-ink-muted dark:text-night-muted">活跃日均</p>
          <p className="mt-0.5 text-[13px] font-semibold tabular-nums text-ink dark:text-night-text">
            {avgDailyWatchSeconds > 0 ? formatShortDuration(avgDailyWatchSeconds) : "—"}
          </p>
        </div>

        <button
          type="button"
          disabled={!maxDurationDay || !onSelectDate}
          onClick={() => maxDurationDay && onSelectDate?.(maxDurationDay.date)}
          className="rounded-lg bg-wash/60 px-2.5 py-2 text-left transition-colors enabled:cursor-pointer enabled:hover:bg-brand-soft/80 dark:bg-night-line/35 dark:enabled:hover:bg-brand/15"
          title={
            maxDurationDay ? `${maxDurationDay.date} 观看 ${maxDurationDay.count} 条` : undefined
          }
        >
          <p className="text-[11px] text-ink-muted dark:text-night-muted">单日最长</p>
          <p className="mt-0.5 truncate text-[13px] font-semibold tabular-nums text-brand-strong dark:text-brand">
            {maxDurationDay ? formatShortDuration(maxDurationDay.seconds) : "—"}
          </p>
        </button>

        <div className="rounded-lg bg-wash/60 px-2.5 py-2 dark:bg-night-line/35">
          <p className="flex items-center gap-1 text-[11px] text-ink-muted dark:text-night-muted">
            <Moon className="h-3 w-3" />
            深夜观看
          </p>
          <p className="mt-0.5 text-[13px] font-semibold tabular-nums text-ink dark:text-night-text">
            {nightWatchCount.toLocaleString()} 次
          </p>
        </div>
      </div>
    </Card>
  );
};
