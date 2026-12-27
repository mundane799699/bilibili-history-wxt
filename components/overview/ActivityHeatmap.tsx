import { useState } from "react";
import { Flame } from "lucide-react";
import { Card } from "@/components/ui/Primitives";
import type { HeatmapCell, HeatmapWeek } from "@/utils/historyStats";

interface ActivityHeatmapProps {
  title?: string;
  weeks: HeatmapWeek[];
  activeDays: number;
  longestStreak: number;
  longestStreakPeriod: { start: string; end: string } | null;
  currentStreak: number;
  currentStreakStart: string | null;
  peakDay: { date: string; count: number } | null;
  onSelectDate: (date: string) => void;
  onSelectDateRange?: (start: string, end: string) => void;
}

const WEEKDAY_LABELS = ["一", "", "三", "", "五", "", "日"];

const LEVEL_CLASSES: Record<HeatmapCell["level"], string> = {
  0: "bg-wash dark:bg-night-line/65",
  1: "bg-brand/20 dark:bg-brand/25",
  2: "bg-brand/45 dark:bg-brand/45",
  3: "bg-brand/75 dark:bg-brand/70",
  4: "bg-brand-strong dark:bg-brand",
};

const formatCompactRange = (start: string, end: string): string => {
  const shortStart = start.slice(5);
  const shortEnd = end.slice(5);
  return start.slice(0, 4) === end.slice(0, 4)
    ? `${shortStart} ~ ${shortEnd}`
    : `${start} ~ ${end}`;
};

export const ActivityHeatmap = ({
  title = "过去一年观看热力图",
  weeks,
  activeDays,
  longestStreak,
  longestStreakPeriod,
  currentStreak,
  currentStreakStart,
  peakDay,
  onSelectDate,
  onSelectDateRange,
}: ActivityHeatmapProps) => {
  const [hoveredCell, setHoveredCell] = useState<HeatmapCell | null>(null);

  return (
    <Card className="p-5 sm:p-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Flame className="h-4 w-4 text-brand-strong dark:text-brand" />
          <h2 className="text-[14.5px] font-semibold tracking-[-0.01em] text-ink dark:text-night-text">
            {title}
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1.5 text-[12px] tabular-nums text-ink-muted dark:text-night-muted">
          <span>
            活跃{" "}
            <strong className="font-semibold text-ink dark:text-night-text">{activeDays}</strong> 天
          </span>

          {longestStreakPeriod && onSelectDateRange ? (
            <button
              type="button"
              onClick={() => onSelectDateRange(longestStreakPeriod.start, longestStreakPeriod.end)}
              className="rounded-md bg-wash px-2 py-0.5 text-[11.5px] transition-colors hover:bg-brand-soft hover:text-brand-strong dark:bg-night-line/60 dark:hover:bg-brand/15 dark:hover:text-brand"
              title={`点击查看 ${longestStreakPeriod.start} 至 ${longestStreakPeriod.end} 的观看记录`}
            >
              最长连看 <strong className="font-semibold">{longestStreak}</strong> 天（
              {formatCompactRange(longestStreakPeriod.start, longestStreakPeriod.end)}）
            </button>
          ) : (
            <span>
              最长连看{" "}
              <strong className="font-semibold text-ink dark:text-night-text">
                {longestStreak}
              </strong>{" "}
              天
            </span>
          )}

          {currentStreak > 1 && (
            <span title={currentStreakStart ? `开始于 ${currentStreakStart}` : undefined}>
              当前连续{" "}
              <strong className="font-semibold text-brand-strong dark:text-brand">
                {currentStreak}
              </strong>{" "}
              天
            </span>
          )}

          {peakDay && (
            <button
              type="button"
              onClick={() => onSelectDate(peakDay.date)}
              className="rounded-md bg-brand-soft px-2 py-0.5 text-[11.5px] font-medium text-brand-strong transition-colors hover:bg-brand/20 dark:bg-brand/15 dark:text-brand dark:hover:bg-brand/25"
              title="点击查看这一天的观看记录"
            >
              单日最高 {peakDay.count} 条 · {peakDay.date}
            </button>
          )}
        </div>
      </div>

      <div className="overflow-x-auto pb-1">
        <div className="inline-flex flex-col gap-1.5">
          {/* Month labels row */}
          <div className="flex items-center pl-6">
            <div className="flex gap-[3px]">
              {weeks.map((week, idx) => (
                <div
                  key={idx}
                  className="w-[12px] overflow-visible whitespace-nowrap text-[10px] text-ink-faint dark:text-night-muted"
                >
                  {week.monthLabel}
                </div>
              ))}
            </div>
          </div>

          {/* Weekday axis + 7-row heatmap matrix */}
          <div className="flex items-start gap-2">
            <div className="flex w-4 flex-col gap-[3px] text-right text-[10px] leading-[12px] text-ink-faint dark:text-night-muted">
              {WEEKDAY_LABELS.map((label, idx) => (
                <span key={idx} className="h-[12px]">
                  {label}
                </span>
              ))}
            </div>

            <div className="flex gap-[3px]">
              {weeks.map((week, weekIdx) => (
                <div key={weekIdx} className="flex flex-col gap-[3px]">
                  {week.days.map((cell) => {
                    if (!cell.inRange) {
                      return <span key={cell.date} className="h-[12px] w-[12px]" />;
                    }
                    const isClickable = cell.count > 0;
                    return (
                      <button
                        key={cell.date}
                        type="button"
                        disabled={!isClickable}
                        onClick={() => isClickable && onSelectDate(cell.date)}
                        onMouseEnter={() => setHoveredCell(cell)}
                        onMouseLeave={() =>
                          setHoveredCell((prev) => (prev?.date === cell.date ? null : prev))
                        }
                        title={`${cell.date}：${cell.count} 条`}
                        aria-label={`${cell.date} 观看 ${cell.count} 条`}
                        className={`h-[12px] w-[12px] rounded-[2.5px] transition-transform ${
                          LEVEL_CLASSES[cell.level]
                        } ${
                          isClickable
                            ? "cursor-pointer hover:scale-125 hover:ring-1 hover:ring-brand-strong"
                            : "cursor-default"
                        }`}
                      />
                    );
                  })}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[11.5px] text-ink-muted dark:text-night-muted">
        <span className="tabular-nums">
          {hoveredCell
            ? hoveredCell.count > 0
              ? `${hoveredCell.date} · 观看了 ${hoveredCell.count.toLocaleString()} 条内容（点击查看当天记录）`
              : `${hoveredCell.date} · 当日无观看记录`
            : "悬停查看每日观看量，点击任意亮色格子直达当天历史"}
        </span>

        <div className="flex items-center gap-1.5 text-[11px] text-ink-faint dark:text-night-muted">
          <span>少</span>
          {([0, 1, 2, 3, 4] as const).map((level) => (
            <span
              key={level}
              className={`h-[10px] w-[10px] rounded-[2px] ${LEVEL_CLASSES[level]}`}
            />
          ))}
          <span>多</span>
        </div>
      </div>
    </Card>
  );
};
