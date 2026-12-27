import { useState, type ReactNode } from "react";
import { Card } from "@/components/ui/Primitives";

export interface GradientBarItem {
  key: string;
  label: string;
  fullLabel: string;
  value: number;
  /** Optional formatted value shown above the bar (e.g. "92%"). */
  displayValue?: string;
  /** Optional rich summary shown in the header hover pill. */
  extraDetail?: string;
  share?: number;
  onClick?: () => void;
}

export interface SegmentedOption<T extends string> {
  value: T;
  label: string;
}

export function SegmentedSwitch<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
}: {
  options: readonly SegmentedOption<T>[];
  value: T;
  onChange: (next: T) => void;
  ariaLabel: string;
}) {
  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className="inline-flex items-center rounded-lg bg-wash p-0.5 dark:bg-night-line/80"
    >
      {options.map((option) => {
        const active = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(option.value)}
            className={`rounded-md px-2.5 py-1 text-[11.5px] font-medium transition-colors ${
              active
                ? "bg-white text-ink shadow-sm dark:bg-night-card dark:text-night-text"
                : "text-ink-muted hover:text-ink-soft dark:text-night-muted dark:hover:text-night-text"
            }`}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

interface GradientBarChartProps {
  icon: ReactNode;
  title: string;
  subtitle?: string;
  headerRight?: ReactNode;
  items: GradientBarItem[];
  emptyText?: string;
  /** Compact mode hides per-bar top numbers when displaying dense series like 30 days. */
  dense?: boolean;
  unit?: string;
  privacyMask?: boolean;
}

const formatCompactValue = (value: number): string => {
  if (value >= 100_000) return `${(value / 10_000).toFixed(1)}w`;
  return value.toLocaleString();
};

const getBarHeightPercent = (value: number, maxValue: number): number => {
  if (value <= 0 || maxValue <= 0) return 0;
  return Math.max(4, Math.round((value / maxValue) * 100));
};

export const GradientBarChart = ({
  icon,
  title,
  subtitle,
  headerRight,
  items,
  emptyText = "当前时间范围内暂无记录",
  dense = false,
  unit = "条",
  privacyMask = false,
}: GradientBarChartProps) => {
  const [hoveredKey, setHoveredKey] = useState<string | null>(null);
  const maxValue = items.reduce((max, item) => Math.max(max, item.value), 0);
  const hoveredItem = items.find((item) => item.key === hoveredKey) ?? null;

  const barWidthClass = dense
    ? "w-full max-w-[14px]"
    : items.length > 10
      ? "w-5 sm:w-6"
      : "w-7 sm:w-8";

  const showDenseLabel = (index: number, total: number) =>
    index === 0 || index === total - 1 || index % 5 === 0;

  return (
    <Card className="p-5 sm:p-6">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2">
          <span className="text-ink-muted dark:text-night-muted">{icon}</span>
          <h2 className="text-[14.5px] font-semibold tracking-[-0.01em] text-ink dark:text-night-text">
            {title}
          </h2>
          {hoveredItem ? (
            <span className="hidden max-w-md truncate rounded-full bg-brand-soft px-2.5 py-0.5 text-[11.5px] font-medium tabular-nums text-brand-strong sm:inline-flex dark:bg-brand/15 dark:text-brand">
              <span className={privacyMask ? "blur-[4px]" : ""}>{hoveredItem.fullLabel}</span>
              {" · "}
              {hoveredItem.extraDetail ??
                `${hoveredItem.displayValue ?? `${hoveredItem.value.toLocaleString()} ${unit}`}${
                  hoveredItem.share !== undefined && hoveredItem.share > 0
                    ? `（${(hoveredItem.share * 100).toFixed(1)}%）`
                    : ""
                }`}
            </span>
          ) : (
            subtitle && (
              <span className="hidden text-[12px] text-ink-faint sm:inline dark:text-night-muted">
                {subtitle}
              </span>
            )
          )}
        </div>
        {headerRight && <div className="flex items-center gap-2">{headerRight}</div>}
      </div>

      {items.length === 0 || maxValue === 0 ? (
        <div className="flex h-44 items-center justify-center rounded-xl bg-wash/60 text-[13px] text-ink-muted dark:bg-night-line/30 dark:text-night-muted">
          {emptyText}
        </div>
      ) : (
        <div className="overflow-x-auto pb-1">
          <div
            className={`flex items-end ${
              dense
                ? "min-w-[520px] gap-1.5"
                : items.length > 9
                  ? "min-w-[600px] justify-between gap-2"
                  : "min-w-[460px] justify-around gap-3"
            }`}
          >
            {items.map((item, index) => {
              const heightPercent = getBarHeightPercent(item.value, maxValue);
              const isHovered = hoveredKey === item.key;
              const isClickable = Boolean(item.onClick && item.value > 0);
              const topText = item.displayValue ?? formatCompactValue(item.value);

              return (
                <button
                  key={item.key}
                  type="button"
                  disabled={!isClickable}
                  onClick={() => isClickable && item.onClick?.()}
                  onMouseEnter={() => setHoveredKey(item.key)}
                  onMouseLeave={() => setHoveredKey((prev) => (prev === item.key ? null : prev))}
                  onFocus={() => setHoveredKey(item.key)}
                  onBlur={() => setHoveredKey((prev) => (prev === item.key ? null : prev))}
                  title={
                    privacyMask
                      ? undefined
                      : `${item.fullLabel}: ${item.extraDetail ?? `${topText} ${item.displayValue ? "" : unit}`}${isClickable ? "（点击查看）" : ""}`
                  }
                  className={`group flex flex-1 flex-col items-center rounded-lg px-0.5 py-1 text-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50 ${
                    isClickable ? "cursor-pointer" : "cursor-default"
                  } ${dense ? "min-w-0" : "min-w-[54px] max-w-[116px]"}`}
                >
                  {!dense && (
                    <span
                      className={`mb-2 text-[11.5px] font-medium tabular-nums transition-colors ${
                        isHovered
                          ? "text-brand-strong dark:text-brand"
                          : "text-ink-muted dark:text-night-muted"
                      }`}
                    >
                      {topText}
                    </span>
                  )}

                  <div
                    className={`relative flex h-36 items-end justify-center overflow-hidden rounded-t-lg bg-gradient-to-t from-brand/[0.11] via-brand/[0.03] to-transparent dark:from-brand/[0.14] dark:via-brand/[0.04] dark:to-transparent ${barWidthClass}`}
                  >
                    {item.value > 0 ? (
                      <div
                        className={`w-full rounded-t-[6px] rounded-b-[2px] bg-gradient-to-t from-brand-strong via-brand to-[#fc9b7a] transition-all duration-300 ${
                          isHovered ? "brightness-110 shadow-[0_0_14px_rgba(251,114,153,0.45)]" : ""
                        }`}
                        style={{ height: `${heightPercent}%`, minHeight: "5px" }}
                      />
                    ) : (
                      <div className="h-[2px] w-full rounded-full bg-line dark:bg-night-line" />
                    )}
                  </div>

                  <span
                    className={`mt-2.5 w-full truncate text-[11.5px] transition-colors ${
                      isHovered
                        ? "font-medium text-ink dark:text-night-text"
                        : "text-ink-muted dark:text-night-muted"
                    } ${privacyMask ? "select-none blur-[4px]" : ""} ${
                      dense && !showDenseLabel(index, items.length) ? "invisible" : ""
                    }`}
                  >
                    {item.label}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </Card>
  );
};
