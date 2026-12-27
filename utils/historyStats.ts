/**
 * Pure single-pass O(N) aggregation engine for the Overview & Annual Review dashboard.
 * Computes timeline, completion rate, duration preference, creator loyalty, tag completion,
 * weekly/hourly rhythm, rewatch ranking, and calendar heatmap directly from local IndexedDB data.
 */
import type { HistoryEvent, HistoryItem } from "./types";

export type OverviewScope = "all" | number;
export type TimelineRange = "year" | "month12" | "day30";
export type BusinessBucketKey = "archive" | "pgc" | "live" | "article" | "cheese";

export interface TimelineBucket {
  key: string;
  label: string;
  fullLabel: string;
  count: number;
  startDate: string;
  endDate: string;
}

export interface CreatorRankItem {
  key: string;
  name: string;
  mid: number;
  count: number;
  share: number;
  trackedCount: number;
  completedCount: number;
  avgCompletionRate: number;
  fullyWatchedRate: number;
  loyaltyScore: number;
  estimatedWatchSeconds: number;
}

export interface HourlyBucket {
  hour: number;
  label: string;
  count: number;
}

export interface WeekdayBucket {
  dayIndex: number;
  label: string;
  fullLabel: string;
  count: number;
  share: number;
}

export interface PeriodDurationBucket {
  key: "dawn" | "morning" | "afternoon" | "evening";
  label: string;
  rangeLabel: string;
  shortCount: number;
  mediumCount: number;
  longCount: number;
  totalCount: number;
}

export interface CompletionBucket {
  key: "full" | "deep" | "half" | "brief" | "zero";
  label: string;
  count: number;
  share: number;
}

export interface DurationBandStat {
  key: "short" | "medium" | "long" | "extraLong";
  label: string;
  rangeHint: string;
  count: number;
  trackedCount: number;
  avgCompletionRate: number;
  fullyWatchedRate: number;
}

export interface ContentMixItem {
  key: BusinessBucketKey;
  label: string;
  count: number;
  share: number;
}

export interface TagRankItem {
  tag: string;
  count: number;
  share: number;
  trackedCount: number;
  avgCompletionRate: number;
}

export interface RewatchItem {
  contentKey: string;
  id: number;
  bvid: string;
  business: HistoryItem["business"];
  uri?: string;
  cid?: string;
  title: string;
  cover: string;
  authorName: string;
  tagName?: string;
  watchCount: number;
  avgIntervalDays: number | null;
  latestViewAt: number;
}

export interface HeatmapCell {
  date: string;
  count: number;
  level: 0 | 1 | 2 | 3 | 4;
  inRange: boolean;
}

export interface HeatmapWeek {
  monthLabel: string;
  days: HeatmapCell[];
}

export interface RhythmPersona {
  badge: string;
  periodLabel: string;
  peakHour: number;
  peakCount: number;
}

export interface InsightSegment {
  text: string;
  highlight?: boolean;
}

export interface HistoryOverviewStats {
  scope: OverviewScope;
  totalCount: number;
  uniqueCreatorCount: number;
  uniqueTagCount: number;
  totalActiveDays: number;
  last30DaysCount: number;
  earliestViewAt: number | null;
  latestViewAt: number | null;
  spanDays: number;
  estimatedWatchSeconds: number;
  avgDailyWatchSeconds: number;
  maxDurationDay: { date: string; seconds: number; count: number } | null;
  nightWatchCount: number;
  trackedProgressCount: number;
  completedCount: number;
  avgCompletionRate: number;
  fullyWatchedRate: number;
  timeline: {
    year: TimelineBucket[];
    month12: TimelineBucket[];
    day30: TimelineBucket[];
    scopeMonths: TimelineBucket[];
  };
  creators: {
    mostWatched: CreatorRankItem[];
    highestLoyalty: CreatorRankItem[];
  };
  hourly: HourlyBucket[];
  rhythm: RhythmPersona;
  weekday: WeekdayBucket[];
  weekendShare: number;
  periodDuration: PeriodDurationBucket[];
  completionBuckets: CompletionBucket[];
  durationBands: DurationBandStat[];
  contentMix: ContentMixItem[];
  tags: {
    mostWatched: TagRankItem[];
    highestCompletion: TagRankItem[];
  };
  rewatched: RewatchItem[];
  heatmap: {
    weeks: HeatmapWeek[];
    activeDays: number;
    longestStreak: number;
    longestStreakPeriod: { start: string; end: string } | null;
    currentStreak: number;
    currentStreakStart: string | null;
    peakDay: { date: string; count: number } | null;
  };
  narrative: InsightSegment[];
}

interface CreatorAccumulator {
  name: string;
  mid: number;
  count: number;
  latestViewAt: number;
  trackedCount: number;
  completedCount: number;
  completionSum: number;
  estimatedWatchSeconds: number;
}

interface TagAccumulator {
  count: number;
  trackedCount: number;
  completionSum: number;
}

interface DurationBandAccumulator {
  count: number;
  trackedCount: number;
  completedCount: number;
  completionSum: number;
}

const MAX_VALID_DURATION_SEC = 86400 * 3;
const TOP_CREATOR_LIMIT = 8;
const TOP_TAG_LIMIT = 8;
const TOP_REWATCH_LIMIT = 7;
const MIN_SAMPLE_FOR_RATE_RANK = 3;
const DAY_MS = 24 * 60 * 60 * 1000;

const BUSINESS_LABELS: Record<BusinessBucketKey, string> = {
  archive: "视频",
  pgc: "番剧",
  live: "直播",
  article: "专栏",
  cheese: "课堂",
};

const WEEKDAY_META = [
  { label: "周一", fullLabel: "星期一" },
  { label: "周二", fullLabel: "星期二" },
  { label: "周三", fullLabel: "星期三" },
  { label: "周四", fullLabel: "星期四" },
  { label: "周五", fullLabel: "星期五" },
  { label: "周六", fullLabel: "星期六" },
  { label: "周日", fullLabel: "星期日" },
] as const;

const DURATION_BAND_META: readonly {
  key: DurationBandStat["key"];
  label: string;
  rangeHint: string;
}[] = [
  { key: "short", label: "短视频", rangeHint: "< 5 分钟" },
  { key: "medium", label: "中等视频", rangeHint: "5 – 20 分钟" },
  { key: "long", label: "长视频", rangeHint: "20 – 60 分钟" },
  { key: "extraLong", label: "超长视频", rangeHint: "> 60 分钟" },
];

const pad2 = (value: number) => String(value).padStart(2, "0");

export const formatLocalDateKey = (date: Date): string =>
  `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;

const formatMonthKey = (year: number, monthIndex: number): string =>
  `${year}-${pad2(monthIndex + 1)}`;

const getMonthEndDate = (year: number, monthIndex: number): string => {
  const lastDay = new Date(year, monthIndex + 1, 0).getDate();
  return `${year}-${pad2(monthIndex + 1)}-${pad2(lastDay)}`;
};

const normalizeBusinessKey = (business: HistoryItem["business"]): BusinessBucketKey =>
  business === "article-list" ? "article" : business;

const getDurationBandKey = (durationSec: number): DurationBandStat["key"] => {
  if (durationSec < 300) return "short";
  if (durationSec < 1200) return "medium";
  if (durationSec < 3600) return "long";
  return "extraLong";
};

const getPeriodKey = (hour: number): PeriodDurationBucket["key"] => {
  if (hour < 6) return "dawn";
  if (hour < 12) return "morning";
  if (hour < 18) return "afternoon";
  return "evening";
};

const computeWatchMetrics = (
  item: HistoryItem,
): {
  validDuration: number | null;
  watchedSeconds: number;
  completionRate: number | null;
  isCompleted: boolean;
} => {
  const duration = Number(item.duration);
  if (!Number.isFinite(duration) || duration <= 0 || duration >= MAX_VALID_DURATION_SEC) {
    return { validDuration: null, watchedSeconds: 0, completionRate: null, isCompleted: false };
  }

  const progress = item.progress;
  if (progress === -1) {
    return {
      validDuration: duration,
      watchedSeconds: duration,
      completionRate: 1,
      isCompleted: true,
    };
  }
  if (typeof progress === "number" && Number.isFinite(progress) && progress >= 0) {
    const watched = Math.min(progress, duration);
    const rate = Math.min(1, watched / duration);
    return {
      validDuration: duration,
      watchedSeconds: watched,
      completionRate: rate,
      isCompleted: rate >= 0.98,
    };
  }
  return { validDuration: duration, watchedSeconds: 0, completionRate: null, isCompleted: false };
};

const classifyCompletionBucket = (rate: number, isCompleted: boolean): CompletionBucket["key"] => {
  if (isCompleted || rate >= 0.98) return "full";
  if (rate >= 0.75) return "deep";
  if (rate >= 0.25) return "half";
  if (rate > 0) return "brief";
  return "zero";
};

/** Extract all distinct years present in local history, sorted newest first. */
export function extractAvailableYears(items: HistoryItem[]): number[] {
  const years = new Set<number>();
  for (const item of items) {
    const viewAt = Number(item.view_at);
    if (!Number.isSafeInteger(viewAt) || viewAt <= 0) continue;
    years.add(new Date(viewAt * 1000).getFullYear());
  }
  return Array.from(years).sort((a, b) => b - a);
}

const recordCreator = (
  map: Map<string, CreatorAccumulator>,
  item: HistoryItem,
  viewAt: number,
  completionRate: number | null,
  isCompleted: boolean,
  watchedSeconds: number,
) => {
  const trimmedName = (item.author_name || "").trim();
  const mid = Number(item.author_mid);
  const validMid = Number.isSafeInteger(mid) && mid > 0 ? mid : 0;
  if (!trimmedName && validMid === 0) return;

  const key = validMid > 0 ? `mid:${validMid}` : `name:${trimmedName}`;
  let entry = map.get(key);
  if (!entry) {
    entry = {
      name: trimmedName || `UP主 ${validMid}`,
      mid: validMid,
      count: 0,
      latestViewAt: viewAt,
      trackedCount: 0,
      completedCount: 0,
      completionSum: 0,
      estimatedWatchSeconds: 0,
    };
    map.set(key, entry);
  }

  entry.count += 1;
  entry.estimatedWatchSeconds += watchedSeconds;
  if (completionRate !== null) {
    entry.trackedCount += 1;
    entry.completionSum += completionRate;
    if (isCompleted) entry.completedCount += 1;
  }
  // Prefer the newest observed display name in case the creator renamed their account.
  if (trimmedName && viewAt >= entry.latestViewAt) {
    entry.name = trimmedName;
    entry.latestViewAt = viewAt;
  }
};

const toCreatorRankItem = (
  key: string,
  entry: CreatorAccumulator,
  totalCount: number,
): CreatorRankItem => {
  const avgCompletionRate = entry.trackedCount > 0 ? entry.completionSum / entry.trackedCount : 0;
  const fullyWatchedRate = entry.trackedCount > 0 ? entry.completedCount / entry.trackedCount : 0;
  // Blend completion rate, full-watch rate, and logarithmic watch frequency for loyalty.
  const volumeBoost = Math.min(1, Math.log10(entry.count + 1) / 2);
  const loyaltyScore = avgCompletionRate * 0.55 + fullyWatchedRate * 0.25 + volumeBoost * 0.2;
  return {
    key,
    name: entry.name,
    mid: entry.mid,
    count: entry.count,
    share: totalCount > 0 ? entry.count / totalCount : 0,
    trackedCount: entry.trackedCount,
    completedCount: entry.completedCount,
    avgCompletionRate,
    fullyWatchedRate,
    loyaltyScore,
    estimatedWatchSeconds: entry.estimatedWatchSeconds,
  };
};

const buildYearTimeline = (yearMap: Map<number, number>): TimelineBucket[] =>
  Array.from(yearMap.entries())
    .sort((a, b) => b[0] - a[0])
    .map(([year, count]) => ({
      key: String(year),
      label: String(year),
      fullLabel: `${year} 年`,
      count,
      startDate: `${year}-01-01`,
      endDate: `${year}-12-31`,
    }));

const buildCalendarYearMonths = (monthMap: Map<string, number>, year: number): TimelineBucket[] => {
  const buckets: TimelineBucket[] = [];
  for (let monthIndex = 0; monthIndex < 12; monthIndex++) {
    const key = formatMonthKey(year, monthIndex);
    buckets.push({
      key,
      label: `${monthIndex + 1}月`,
      fullLabel: `${year}年${pad2(monthIndex + 1)}月`,
      count: monthMap.get(key) ?? 0,
      startDate: `${key}-01`,
      endDate: getMonthEndDate(year, monthIndex),
    });
  }
  return buckets;
};

const buildLast12MonthsTimeline = (
  monthMap: Map<string, number>,
  nowDate: Date,
): TimelineBucket[] => {
  const buckets: TimelineBucket[] = [];
  for (let offset = 11; offset >= 0; offset--) {
    const date = new Date(nowDate.getFullYear(), nowDate.getMonth() - offset, 1);
    const year = date.getFullYear();
    const monthIndex = date.getMonth();
    const key = formatMonthKey(year, monthIndex);
    buckets.push({
      key,
      label: `${monthIndex + 1}月`,
      fullLabel: `${year}年${pad2(monthIndex + 1)}月`,
      count: monthMap.get(key) ?? 0,
      startDate: `${key}-01`,
      endDate: getMonthEndDate(year, monthIndex),
    });
  }
  return buckets;
};

const buildLast30DaysTimeline = (
  dayMap: Map<string, number>,
  todayStart: Date,
): TimelineBucket[] => {
  const buckets: TimelineBucket[] = [];
  for (let offset = 29; offset >= 0; offset--) {
    const date = new Date(todayStart.getTime() - offset * DAY_MS);
    const key = formatLocalDateKey(date);
    buckets.push({
      key,
      label: `${date.getMonth() + 1}/${date.getDate()}`,
      fullLabel: key,
      count: dayMap.get(key) ?? 0,
      startDate: key,
      endDate: key,
    });
  }
  return buckets;
};

const resolveRhythmPersona = (hourlyCounts: number[]): RhythmPersona => {
  let peakHour = 22;
  let peakCount = 0;
  hourlyCounts.forEach((count, hour) => {
    if (count > peakCount) {
      peakCount = count;
      peakHour = hour;
    }
  });

  if (peakHour <= 5) return { badge: "凌晨修仙党", periodLabel: "凌晨", peakHour, peakCount };
  if (peakHour <= 11) return { badge: "早起充能派", periodLabel: "上午", peakHour, peakCount };
  if (peakHour <= 17) return { badge: "午后摸鱼王", periodLabel: "下午", peakHour, peakCount };
  if (peakHour <= 21) return { badge: "下班解压派", periodLabel: "晚间", peakHour, peakCount };
  return { badge: "深夜刷屏党", periodLabel: "深夜", peakHour, peakCount };
};

const getHeatmapLevel = (count: number, scaleTop: number): 0 | 1 | 2 | 3 | 4 => {
  if (count <= 0) return 0;
  if (scaleTop <= 1) return 4;
  const ratio = count / scaleTop;
  if (ratio <= 0.25) return 1;
  if (ratio <= 0.5) return 2;
  if (ratio <= 0.8) return 3;
  return 4;
};

const buildActivityHeatmap = (
  dayMap: Map<string, number>,
  scope: OverviewScope,
  todayStart: Date,
) => {
  const rangeStart =
    scope === "all" ? new Date(todayStart.getTime() - 364 * DAY_MS) : new Date(scope, 0, 1);
  const rangeEnd = scope === "all" ? todayStart : new Date(scope, 11, 31);

  const startWeekday = (rangeStart.getDay() + 6) % 7;
  const gridStart = new Date(rangeStart.getTime() - startWeekday * DAY_MS);
  const endWeekday = (rangeEnd.getDay() + 6) % 7;
  const gridEnd = new Date(rangeEnd.getTime() + (6 - endWeekday) * DAY_MS);

  const rangeDays = Math.round((rangeEnd.getTime() - rangeStart.getTime()) / DAY_MS) + 1;
  const nonZeroCounts: number[] = [];
  let activeDays = 0;
  let longestStreak = 0;
  let longestStreakPeriod: { start: string; end: string } | null = null;
  let runningStreak = 0;
  let runningStart = "";
  let peakDay: { date: string; count: number } | null = null;

  for (let offset = 0; offset < rangeDays; offset++) {
    const date = new Date(rangeStart.getTime() + offset * DAY_MS);
    const key = formatLocalDateKey(date);
    const count = dayMap.get(key) ?? 0;
    if (count > 0) {
      activeDays += 1;
      if (runningStreak === 0) runningStart = key;
      runningStreak += 1;
      if (runningStreak > longestStreak) {
        longestStreak = runningStreak;
        longestStreakPeriod = { start: runningStart, end: key };
      }
      nonZeroCounts.push(count);
      if (!peakDay || count > peakDay.count) {
        peakDay = { date: key, count };
      }
    } else {
      runningStreak = 0;
    }
  }

  let currentStreak = 0;
  let currentStreakStart: string | null = null;
  const streakAnchor = rangeEnd > todayStart ? todayStart : rangeEnd;
  const anchorCount = dayMap.get(formatLocalDateKey(streakAnchor)) ?? 0;
  const streakStartOffset = anchorCount > 0 ? 0 : 1;
  for (let offset = streakStartOffset; offset < rangeDays; offset++) {
    const date = new Date(streakAnchor.getTime() - offset * DAY_MS);
    if (date < rangeStart) break;
    const key = formatLocalDateKey(date);
    if ((dayMap.get(key) ?? 0) > 0) {
      currentStreak += 1;
      currentStreakStart = key;
    } else {
      break;
    }
  }

  // Use 95th percentile so a single outlier day does not flatten the heatmap gradient.
  nonZeroCounts.sort((a, b) => a - b);
  const p95Index = Math.min(nonZeroCounts.length - 1, Math.floor(nonZeroCounts.length * 0.95));
  const scaleTop = nonZeroCounts.length > 0 ? Math.max(1, nonZeroCounts[p95Index]) : 1;

  const weeks: HeatmapWeek[] = [];
  let lastMonthLabeled = -1;
  const totalGridDays = Math.round((gridEnd.getTime() - gridStart.getTime()) / DAY_MS) + 1;

  for (let weekStart = 0; weekStart < totalGridDays; weekStart += 7) {
    const days: HeatmapCell[] = [];
    let monthLabel = "";
    for (let dayIndex = 0; dayIndex < 7; dayIndex++) {
      const cellDate = new Date(gridStart.getTime() + (weekStart + dayIndex) * DAY_MS);
      const inRange = cellDate >= rangeStart && cellDate <= rangeEnd;
      const key = formatLocalDateKey(cellDate);
      const count = inRange ? (dayMap.get(key) ?? 0) : 0;
      if (inRange && cellDate.getDate() <= 7 && cellDate.getMonth() !== lastMonthLabeled) {
        monthLabel = `${cellDate.getMonth() + 1}月`;
        lastMonthLabeled = cellDate.getMonth();
      }
      days.push({
        date: key,
        count,
        level: inRange ? getHeatmapLevel(count, scaleTop) : 0,
        inRange,
      });
    }
    weeks.push({ monthLabel, days });
  }

  return {
    weeks,
    activeDays,
    longestStreak,
    longestStreakPeriod,
    currentStreak,
    currentStreakStart,
    peakDay,
  };
};

const computeRewatchedVideos = (events: HistoryEvent[], scope: OverviewScope): RewatchItem[] => {
  if (events.length === 0) return [];
  const grouped = new Map<string, { latest: HistoryEvent; times: number[] }>();

  for (const event of events) {
    const viewAt = Number(event.view_at);
    if (!Number.isSafeInteger(viewAt) || viewAt <= 0) continue;
    if (scope !== "all" && new Date(viewAt * 1000).getFullYear() !== scope) continue;

    const existing = grouped.get(event.content_key);
    if (!existing) {
      grouped.set(event.content_key, { latest: event, times: [viewAt] });
    } else {
      existing.times.push(viewAt);
      if (viewAt > existing.latest.view_at) existing.latest = event;
    }
  }

  const results: RewatchItem[] = [];
  for (const [contentKey, { latest, times }] of grouped.entries()) {
    if (times.length < 2) continue;
    times.sort((a, b) => a - b);
    const totalSpanSec = times[times.length - 1] - times[0];
    const avgIntervalSec = totalSpanSec / (times.length - 1);
    const avgIntervalDays =
      avgIntervalSec >= 3600 ? Math.max(1, Math.round(avgIntervalSec / 86400)) : null;

    results.push({
      contentKey,
      id: latest.id,
      bvid: latest.bvid,
      business: latest.business,
      uri: latest.uri,
      cid: latest.cid,
      title: latest.title || "未命名内容",
      cover: latest.cover || "",
      authorName: latest.author_name || "未知 UP 主",
      tagName: latest.tag_name,
      watchCount: times.length,
      avgIntervalDays,
      latestViewAt: latest.view_at,
    });
  }

  return results
    .sort((a, b) => b.watchCount - a.watchCount || b.latestViewAt - a.latestViewAt)
    .slice(0, TOP_REWATCH_LIMIT);
};

const buildNarrativeInsights = (params: {
  scope: OverviewScope;
  totalCount: number;
  activeDays: number;
  longestStreak: number;
  topTag?: TagRankItem;
  topCreator?: CreatorRankItem;
  rhythm: RhythmPersona;
  nightWatchCount: number;
  avgCompletionRate: number;
  trackedProgressCount: number;
}): InsightSegment[] => {
  if (params.totalCount === 0) return [];
  const segments: InsightSegment[] = [];
  const prefix = params.scope === "all" ? "累计记录 " : `${params.scope} 年共记录 `;
  segments.push(
    { text: prefix },
    { text: params.totalCount.toLocaleString(), highlight: true },
    { text: " 条足迹，活跃 " },
    { text: String(params.activeDays), highlight: true },
    { text: " 天" },
  );

  if (params.longestStreak >= 2) {
    segments.push({ text: "，最长连看 " }, { text: `${params.longestStreak} 天`, highlight: true });
  }
  if (params.topTag) {
    segments.push(
      { text: "；最偏爱「" },
      { text: params.topTag.tag, highlight: true },
      { text: "」" },
    );
  }
  if (params.rhythm.peakCount > 0) {
    segments.push(
      { text: `，偏爱在${params.rhythm.periodLabel} ` },
      { text: `${pad2(params.rhythm.peakHour)}:00`, highlight: true },
      { text: " 刷视频" },
    );
  }
  if (params.trackedProgressCount >= 5) {
    segments.push(
      { text: "，平均完播率 " },
      { text: `${Math.round(params.avgCompletionRate * 100)}%`, highlight: true },
    );
  }
  if (params.nightWatchCount >= 10) {
    segments.push(
      { text: "，共有 " },
      { text: `${params.nightWatchCount.toLocaleString()} 次`, highlight: true },
      { text: "深夜陪伴" },
    );
  }
  segments.push({ text: "。" });
  return segments;
};

export function computeHistoryOverviewStats(
  items: HistoryItem[],
  events: HistoryEvent[] = [],
  options: { scope?: OverviewScope; nowMs?: number } = {},
): HistoryOverviewStats {
  const scope = options.scope ?? "all";
  const nowMs = options.nowMs ?? Date.now();
  const nowDate = new Date(nowMs);
  const todayStart = new Date(nowDate.getFullYear(), nowDate.getMonth(), nowDate.getDate());
  const startOf30DaysSec = Math.floor((todayStart.getTime() - 29 * DAY_MS) / 1000);

  const yearMap = new Map<number, number>();
  const monthMap = new Map<string, number>();
  const dayMap = new Map<string, number>();
  const dayDurationMap = new Map<string, { seconds: number; count: number }>();
  const hourlyCounts = Array<number>(24).fill(0);
  const weekdayCounts = Array<number>(7).fill(0);
  const businessCounts: Record<BusinessBucketKey, number> = {
    archive: 0,
    pgc: 0,
    live: 0,
    article: 0,
    cheese: 0,
  };
  const completionCounts: Record<CompletionBucket["key"], number> = {
    full: 0,
    deep: 0,
    half: 0,
    brief: 0,
    zero: 0,
  };
  const durationBandMap: Record<DurationBandStat["key"], DurationBandAccumulator> = {
    short: { count: 0, trackedCount: 0, completedCount: 0, completionSum: 0 },
    medium: { count: 0, trackedCount: 0, completedCount: 0, completionSum: 0 },
    long: { count: 0, trackedCount: 0, completedCount: 0, completionSum: 0 },
    extraLong: { count: 0, trackedCount: 0, completedCount: 0, completionSum: 0 },
  };
  const periodDurationMap: Record<PeriodDurationBucket["key"], PeriodDurationBucket> = {
    dawn: {
      key: "dawn",
      label: "凌晨",
      rangeLabel: "00–05",
      shortCount: 0,
      mediumCount: 0,
      longCount: 0,
      totalCount: 0,
    },
    morning: {
      key: "morning",
      label: "上午",
      rangeLabel: "06–11",
      shortCount: 0,
      mediumCount: 0,
      longCount: 0,
      totalCount: 0,
    },
    afternoon: {
      key: "afternoon",
      label: "下午",
      rangeLabel: "12–17",
      shortCount: 0,
      mediumCount: 0,
      longCount: 0,
      totalCount: 0,
    },
    evening: {
      key: "evening",
      label: "晚上",
      rangeLabel: "18–23",
      shortCount: 0,
      mediumCount: 0,
      longCount: 0,
      totalCount: 0,
    },
  };
  const tagMap = new Map<string, TagAccumulator>();
  const creatorMap = new Map<string, CreatorAccumulator>();

  let totalCount = 0;
  let last30DaysCount = 0;
  let earliestViewAt: number | null = null;
  let latestViewAt: number | null = null;
  let estimatedWatchSeconds = 0;
  let trackedProgressCount = 0;
  let completedCount = 0;
  let completionSum = 0;
  let nightWatchCount = 0;

  for (const item of items) {
    const viewAt = Number(item.view_at);
    if (!Number.isSafeInteger(viewAt) || viewAt <= 0) continue;

    const date = new Date(viewAt * 1000);
    const year = date.getFullYear();
    if (scope !== "all" && year !== scope) continue;

    totalCount += 1;
    if (earliestViewAt === null || viewAt < earliestViewAt) earliestViewAt = viewAt;
    if (latestViewAt === null || viewAt > latestViewAt) latestViewAt = viewAt;
    if (viewAt >= startOf30DaysSec) last30DaysCount += 1;

    const monthKey = formatMonthKey(year, date.getMonth());
    const dayKey = formatLocalDateKey(date);
    const hour = date.getHours();
    const weekdayIdx = (date.getDay() + 6) % 7;

    yearMap.set(year, (yearMap.get(year) ?? 0) + 1);
    monthMap.set(monthKey, (monthMap.get(monthKey) ?? 0) + 1);
    dayMap.set(dayKey, (dayMap.get(dayKey) ?? 0) + 1);
    hourlyCounts[hour] += 1;
    weekdayCounts[weekdayIdx] += 1;
    if (hour >= 23 || hour < 5) nightWatchCount += 1;

    const businessKey = normalizeBusinessKey(item.business);
    if (businessKey in businessCounts) businessCounts[businessKey] += 1;

    const { validDuration, watchedSeconds, completionRate, isCompleted } =
      computeWatchMetrics(item);

    estimatedWatchSeconds += watchedSeconds;
    if (watchedSeconds > 0) {
      const dayDur = dayDurationMap.get(dayKey);
      if (dayDur) {
        dayDur.seconds += watchedSeconds;
        dayDur.count += 1;
      } else {
        dayDurationMap.set(dayKey, { seconds: watchedSeconds, count: 1 });
      }
    }

    if (completionRate !== null) {
      trackedProgressCount += 1;
      completionSum += completionRate;
      if (isCompleted) completedCount += 1;
      completionCounts[classifyCompletionBucket(completionRate, isCompleted)] += 1;
    }

    if (validDuration !== null) {
      const bandKey = getDurationBandKey(validDuration);
      const band = durationBandMap[bandKey];
      band.count += 1;
      if (completionRate !== null) {
        band.trackedCount += 1;
        band.completionSum += completionRate;
        if (isCompleted) band.completedCount += 1;
      }

      const period = periodDurationMap[getPeriodKey(hour)];
      period.totalCount += 1;
      if (validDuration < 300) period.shortCount += 1;
      else if (validDuration < 1200) period.mediumCount += 1;
      else period.longCount += 1;
    }

    const tag = (item.tag_name || "").trim();
    if (tag) {
      const existingTag = tagMap.get(tag);
      if (existingTag) {
        existingTag.count += 1;
        if (completionRate !== null) {
          existingTag.trackedCount += 1;
          existingTag.completionSum += completionRate;
        }
      } else {
        tagMap.set(tag, {
          count: 1,
          trackedCount: completionRate !== null ? 1 : 0,
          completionSum: completionRate ?? 0,
        });
      }
    }

    recordCreator(creatorMap, item, viewAt, completionRate, isCompleted, watchedSeconds);
  }

  let maxDurationDay: { date: string; seconds: number; count: number } | null = null;
  for (const [date, entry] of dayDurationMap.entries()) {
    if (!maxDurationDay || entry.seconds > maxDurationDay.seconds) {
      maxDurationDay = { date, seconds: entry.seconds, count: entry.count };
    }
  }

  const allCreators = Array.from(creatorMap.entries()).map(([key, entry]) =>
    toCreatorRankItem(key, entry, totalCount),
  );
  const mostWatchedCreators = [...allCreators]
    .sort((a, b) => b.count - a.count || b.estimatedWatchSeconds - a.estimatedWatchSeconds)
    .slice(0, TOP_CREATOR_LIMIT);
  const highestLoyaltyCreators = allCreators
    .filter((creator) => creator.trackedCount >= MIN_SAMPLE_FOR_RATE_RANK)
    .sort((a, b) => b.loyaltyScore - a.loyaltyScore || b.count - a.count)
    .slice(0, TOP_CREATOR_LIMIT);

  const allTags: TagRankItem[] = Array.from(tagMap.entries()).map(([tag, acc]) => ({
    tag,
    count: acc.count,
    share: totalCount > 0 ? acc.count / totalCount : 0,
    trackedCount: acc.trackedCount,
    avgCompletionRate: acc.trackedCount > 0 ? acc.completionSum / acc.trackedCount : 0,
  }));
  const mostWatchedTags = [...allTags].sort((a, b) => b.count - a.count).slice(0, TOP_TAG_LIMIT);
  const highestCompletionTags = allTags
    .filter((tag) => tag.trackedCount >= MIN_SAMPLE_FOR_RATE_RANK)
    .sort((a, b) => b.avgCompletionRate - a.avgCompletionRate || b.count - a.count)
    .slice(0, TOP_TAG_LIMIT);

  const contentMix: ContentMixItem[] = (
    Object.entries(businessCounts) as [BusinessBucketKey, number][]
  )
    .filter(([, count]) => count > 0)
    .sort((a, b) => b[1] - a[1])
    .map(([key, count]) => ({
      key,
      label: BUSINESS_LABELS[key],
      count,
      share: totalCount > 0 ? count / totalCount : 0,
    }));

  const completionBuckets: CompletionBucket[] = (
    [
      ["full", "完整看完"],
      ["deep", "深度观看 (75–99%)"],
      ["half", "看了一半 (25–74%)"],
      ["brief", "浅尝辄止 (1–24%)"],
      ["zero", "点开即走 (0%)"],
    ] as const
  ).map(([key, label]) => ({
    key,
    label,
    count: completionCounts[key],
    share: trackedProgressCount > 0 ? completionCounts[key] / trackedProgressCount : 0,
  }));

  const durationBands: DurationBandStat[] = DURATION_BAND_META.map(({ key, label, rangeHint }) => {
    const acc = durationBandMap[key];
    return {
      key,
      label,
      rangeHint,
      count: acc.count,
      trackedCount: acc.trackedCount,
      avgCompletionRate: acc.trackedCount > 0 ? acc.completionSum / acc.trackedCount : 0,
      fullyWatchedRate: acc.trackedCount > 0 ? acc.completedCount / acc.trackedCount : 0,
    };
  });

  const weekday: WeekdayBucket[] = WEEKDAY_META.map((meta, idx) => ({
    dayIndex: idx,
    label: meta.label,
    fullLabel: meta.fullLabel,
    count: weekdayCounts[idx],
    share: totalCount > 0 ? weekdayCounts[idx] / totalCount : 0,
  }));
  const weekendCount = weekdayCounts[5] + weekdayCounts[6];
  const weekendShare = totalCount > 0 ? weekendCount / totalCount : 0;

  const hourly: HourlyBucket[] = hourlyCounts.map((count, hour) => ({
    hour,
    label: `${pad2(hour)}:00`,
    count,
  }));
  const rhythm = resolveRhythmPersona(hourlyCounts);
  const heatmap = buildActivityHeatmap(dayMap, scope, todayStart);
  const avgCompletionRate = trackedProgressCount > 0 ? completionSum / trackedProgressCount : 0;
  const fullyWatchedRate = trackedProgressCount > 0 ? completedCount / trackedProgressCount : 0;

  const spanDays =
    earliestViewAt !== null
      ? Math.max(1, Math.floor((nowMs - earliestViewAt * 1000) / DAY_MS) + 1)
      : 0;
  const totalActiveDays = dayMap.size;
  const avgDailyWatchSeconds =
    totalActiveDays > 0 ? Math.round(estimatedWatchSeconds / totalActiveDays) : 0;

  const rewatched = computeRewatchedVideos(events, scope);
  const narrative = buildNarrativeInsights({
    scope,
    totalCount,
    activeDays: scope === "all" ? totalActiveDays : heatmap.activeDays,
    longestStreak: heatmap.longestStreak,
    topTag: mostWatchedTags[0],
    topCreator: mostWatchedCreators[0],
    rhythm,
    nightWatchCount,
    avgCompletionRate,
    trackedProgressCount,
  });

  return {
    scope,
    totalCount,
    uniqueCreatorCount: creatorMap.size,
    uniqueTagCount: tagMap.size,
    totalActiveDays,
    last30DaysCount,
    earliestViewAt,
    latestViewAt,
    spanDays,
    estimatedWatchSeconds,
    avgDailyWatchSeconds,
    maxDurationDay,
    nightWatchCount,
    trackedProgressCount,
    completedCount,
    avgCompletionRate,
    fullyWatchedRate,
    timeline: {
      year: buildYearTimeline(yearMap),
      month12: buildLast12MonthsTimeline(monthMap, nowDate),
      day30: buildLast30DaysTimeline(dayMap, todayStart),
      scopeMonths:
        scope === "all"
          ? buildLast12MonthsTimeline(monthMap, nowDate)
          : buildCalendarYearMonths(monthMap, scope),
    },
    creators: {
      mostWatched: mostWatchedCreators,
      highestLoyalty: highestLoyaltyCreators,
    },
    hourly,
    rhythm,
    weekday,
    weekendShare,
    periodDuration: [
      periodDurationMap.dawn,
      periodDurationMap.morning,
      periodDurationMap.afternoon,
      periodDurationMap.evening,
    ],
    completionBuckets,
    durationBands,
    contentMix,
    tags: {
      mostWatched: mostWatchedTags,
      highestCompletion: highestCompletionTags,
    },
    rewatched,
    heatmap,
    narrative,
  };
}

let cachedBiliName: string | null | undefined;

/**
 * Silently fetch current Bilibili nickname for the Hero banner greeting.
 * Cached per page lifecycle and returns null on any error or logged-out state.
 */
export async function fetchBiliDisplayName(): Promise<string | null> {
  if (cachedBiliName !== undefined) return cachedBiliName;
  try {
    const response = await fetch("https://api.bilibili.com/x/web-interface/nav", {
      credentials: "include",
      signal: AbortSignal.timeout(3000),
    });
    if (!response.ok) {
      cachedBiliName = null;
      return null;
    }
    const payload = (await response.json()) as {
      code?: number;
      data?: { isLogin?: boolean; uname?: string };
    };
    const uname = payload?.code === 0 && payload.data?.isLogin ? payload.data.uname?.trim() : "";
    cachedBiliName = uname || null;
    return cachedBiliName;
  } catch {
    cachedBiliName = null;
    return null;
  }
}

export const formatWatchHours = (seconds: number): string => {
  if (seconds <= 0) return "0 小时";
  const hours = seconds / 3600;
  if (hours >= 100) return `${Math.round(hours).toLocaleString()} 小时`;
  if (hours >= 1) return `${hours.toFixed(1)} 小时`;
  return `${Math.max(1, Math.round(seconds / 60))} 分钟`;
};

export const formatShortDuration = (seconds: number): string => {
  if (seconds <= 0) return "0m";
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  if (hours > 0) return `${hours}h ${minutes}m`;
  return `${Math.max(1, minutes)}m`;
};

export const getTimeOfDayGreeting = (date = new Date()): string => {
  const hour = date.getHours();
  if (hour < 6) return "夜深了";
  if (hour < 11) return "早上好";
  if (hour < 14) return "中午好";
  if (hour < 18) return "下午好";
  return "晚上好";
};
