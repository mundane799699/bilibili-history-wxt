import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import {
  Calendar,
  CalendarDays,
  Clock3,
  Database,
  Eye,
  EyeOff,
  History as HistoryIcon,
  Play,
  RefreshCw,
  TrendingUp,
  Users,
} from "lucide-react";
import { Button, Card, EmptyState } from "@/components/ui/Primitives";
import {
  GradientBarChart,
  SegmentedSwitch,
  type GradientBarItem,
  type SegmentedOption,
} from "@/components/overview/GradientBarChart";
import { CompletionAnalysisCard } from "@/components/overview/CompletionAnalysisCard";
import { HourlyRhythmCard } from "@/components/overview/HourlyRhythmCard";
import { ContentMixCard } from "@/components/overview/ContentMixCard";
import { RewatchCard } from "@/components/overview/RewatchCard";
import { ActivityHeatmap } from "@/components/overview/ActivityHeatmap";
import {
  getAllHistory,
  getAllHistoryEvents,
  getOverviewAssetCounts,
  type OverviewAssetCounts,
} from "@/utils/db";
import { HISTORY_LAST_SYNC, HISTORY_VISIT_SYNC_ENABLED } from "@/utils/constants";
import { getStorageValue } from "@/utils/storage";
import {
  checkStorageHealth,
  formatStorageSize,
  type StorageHealthReport,
} from "@/utils/storageHealth";
import { useUserStore } from "@/utils/store";
import type { HistoryEvent, HistoryItem } from "@/utils/types";
import {
  computeHistoryOverviewStats,
  extractAvailableYears,
  fetchBiliDisplayName,
  formatWatchHours,
  getTimeOfDayGreeting,
  type BusinessBucketKey,
  type OverviewScope,
  type TimelineRange,
} from "@/utils/historyStats";

type CreatorRankMode = "mostWatched" | "highestLoyalty";

const TIMELINE_OPTIONS: readonly SegmentedOption<TimelineRange>[] = [
  { value: "year", label: "按年份" },
  { value: "month12", label: "近 12 月" },
  { value: "day30", label: "近 30 天" },
];

const CREATOR_MODE_OPTIONS: readonly SegmentedOption<CreatorRankMode>[] = [
  { value: "mostWatched", label: "观看最多" },
  { value: "highestLoyalty", label: "真爱高完播" },
];

const WEEKDAY_NAMES = ["星期日", "星期一", "星期二", "星期三", "星期四", "星期五", "星期六"];

const formatTodayLabel = (date = new Date()): string =>
  `${date.getMonth() + 1}月${date.getDate()}日 ${WEEKDAY_NAMES[date.getDay()]}`;

const formatYearMonth = (unixSec: number): string => {
  const date = new Date(unixSec * 1000);
  return `${date.getFullYear()}年${String(date.getMonth() + 1).padStart(2, "0")}月`;
};

const formatRelativeSyncTime = (timestamp: number | null): string => {
  if (!timestamp) return "尚未同步";
  const diffMin = Math.floor((Date.now() - timestamp) / 60_000);
  if (diffMin < 1) return "刚刚同步";
  if (diffMin < 60) return `${diffMin} 分钟前同步`;
  const diffHour = Math.floor(diffMin / 60);
  if (diffHour < 24) return `${diffHour} 小时前同步`;
  return `${Math.floor(diffHour / 24)} 天前同步`;
};

const buildHistoryFilterUrl = (params: {
  q?: string;
  searchType?: "all" | "title" | "up" | "bvid" | "avid";
  type?: BusinessBucketKey;
  start?: string;
  end?: string;
}): string => {
  const query = new URLSearchParams();
  if (params.q) query.set("q", params.q);
  if (params.searchType) query.set("searchType", params.searchType);
  if (params.type) query.set("type", params.type);
  if (params.start) query.set("start", params.start);
  if (params.end) query.set("end", params.end);
  const serialized = query.toString();
  return serialized ? `/?${serialized}` : "/";
};

const KpiCell = ({
  icon,
  label,
  value,
  subtext,
}: {
  icon: ReactNode;
  label: string;
  value: string;
  subtext: string;
}) => (
  <div className="bg-white p-5 transition-colors hover:bg-wash/60 dark:bg-night-card dark:hover:bg-night-line/30">
    <div className="flex items-center gap-1.5 text-[12.5px] text-ink-muted dark:text-night-muted">
      <span className="text-brand-strong/80 dark:text-brand/85">{icon}</span>
      <span>{label}</span>
    </div>
    <p className="mt-2.5 text-[26px] font-bold leading-none tracking-[-0.02em] tabular-nums text-ink dark:text-night-text">
      {value}
    </p>
    <p className="mt-2 truncate text-[12px] text-ink-faint dark:text-night-muted" title={subtext}>
      {subtext}
    </p>
  </div>
);

const OverviewSkeleton = () => (
  <div className="space-y-5" aria-hidden="true">
    <div className="h-36 animate-pulse rounded-2xl border border-line bg-white dark:border-night-line dark:bg-night-card" />
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {Array.from({ length: 4 }, (_, idx) => (
        <div
          key={idx}
          className="h-28 animate-pulse rounded-2xl border border-line bg-white dark:border-night-line dark:bg-night-card"
        />
      ))}
    </div>
    <div className="h-64 animate-pulse rounded-2xl border border-line bg-white dark:border-night-line dark:bg-night-card" />
    <div className="grid gap-5 lg:grid-cols-2">
      <div className="h-60 animate-pulse rounded-2xl border border-line bg-white dark:border-night-line dark:bg-night-card" />
      <div className="h-60 animate-pulse rounded-2xl border border-line bg-white dark:border-night-line dark:bg-night-card" />
    </div>
  </div>
);

const Overview = () => {
  const navigate = useNavigate();
  const { userInfo } = useUserStore();

  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [historyItems, setHistoryItems] = useState<HistoryItem[]>([]);
  const [historyEvents, setHistoryEvents] = useState<HistoryEvent[]>([]);
  const [assetCounts, setAssetCounts] = useState<OverviewAssetCounts>({
    historyEvents: 0,
    favResources: 0,
    likedMusic: 0,
    subscribedCollections: 0,
  });
  const [storageHealth, setStorageHealth] = useState<StorageHealthReport | null>(null);
  const [lastSyncAt, setLastSyncAt] = useState<number | null>(null);
  const [syncVisits, setSyncVisits] = useState(false);
  const [biliName, setBiliName] = useState<string | null>(null);

  const [scope, setScope] = useState<OverviewScope>("all");
  const [privacyMode, setPrivacyMode] = useState(false);
  const [timelineRange, setTimelineRange] = useState<TimelineRange>("year");
  const [creatorMode, setCreatorMode] = useState<CreatorRankMode>("mostWatched");

  const loadOverviewData = useCallback(async (manualRefresh = false) => {
    if (manualRefresh) setIsRefreshing(true);
    try {
      const [items, events, counts, health, storedLastSync, storedSyncVisits] = await Promise.all([
        getAllHistory(),
        getAllHistoryEvents(),
        getOverviewAssetCounts(),
        checkStorageHealth(false).catch(() => null),
        getStorageValue<number | null>(HISTORY_LAST_SYNC, null),
        getStorageValue<boolean>(HISTORY_VISIT_SYNC_ENABLED, false),
      ]);
      setHistoryItems(items);
      setHistoryEvents(events);
      setAssetCounts(counts);
      setStorageHealth(health);
      setLastSyncAt(storedLastSync);
      setSyncVisits(storedSyncVisits);
    } catch (error) {
      console.error("Failed to load overview stats:", error);
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void loadOverviewData(false);
  }, [loadOverviewData]);

  useEffect(() => {
    let active = true;
    void fetchBiliDisplayName().then((name) => {
      if (active && name) setBiliName(name);
    });
    return () => {
      active = false;
    };
  }, []);

  const availableYears = useMemo(() => extractAvailableYears(historyItems), [historyItems]);

  // Reset scope to "all" if the currently selected year disappears after data refresh.
  useEffect(() => {
    if (scope !== "all" && availableYears.length > 0 && !availableYears.includes(scope)) {
      setScope("all");
    }
  }, [availableYears, scope]);

  const stats = useMemo(
    () => computeHistoryOverviewStats(historyItems, historyEvents, { scope }),
    [historyEvents, historyItems, scope],
  );

  const isYearScope = scope !== "all";
  const hasLoyaltyCreators = stats.creators.highestLoyalty.length > 0;
  const activeCreatorMode: CreatorRankMode =
    creatorMode === "highestLoyalty" && hasLoyaltyCreators ? "highestLoyalty" : "mostWatched";

  const timelineBars = useMemo<GradientBarItem[]>(() => {
    const buckets = isYearScope ? stats.timeline.scopeMonths : stats.timeline[timelineRange];
    return buckets.map((bucket) => ({
      key: bucket.key,
      label: bucket.label,
      fullLabel: bucket.fullLabel,
      value: bucket.count,
      share:
        (isYearScope || timelineRange === "year") && stats.totalCount > 0
          ? bucket.count / stats.totalCount
          : undefined,
      onClick: () =>
        navigate(buildHistoryFilterUrl({ start: bucket.startDate, end: bucket.endDate })),
    }));
  }, [isYearScope, navigate, stats, timelineRange]);

  const creatorBars = useMemo<GradientBarItem[]>(() => {
    const list =
      activeCreatorMode === "highestLoyalty"
        ? stats.creators.highestLoyalty
        : stats.creators.mostWatched;
    return list.map((creator) => {
      const avgPct = Math.round(creator.avgCompletionRate * 100);
      const detailParts = [`${creator.count.toLocaleString()} 条`];
      if (creator.trackedCount > 0) detailParts.push(`平均完成率 ${avgPct}%`);
      if (creator.estimatedWatchSeconds >= 60) {
        detailParts.push(`约 ${formatWatchHours(creator.estimatedWatchSeconds)}`);
      }
      return {
        key: creator.key,
        label: creator.name,
        fullLabel: creator.name,
        value: activeCreatorMode === "highestLoyalty" ? avgPct : creator.count,
        displayValue: activeCreatorMode === "highestLoyalty" ? `${avgPct}%` : undefined,
        extraDetail: detailParts.join(" · "),
        share: creator.share,
        onClick: () => navigate(buildHistoryFilterUrl({ q: creator.name, searchType: "up" })),
      };
    });
  }, [activeCreatorMode, navigate, stats.creators]);

  const displayName = biliName || userInfo?.name || "B站漫游者";
  const greeting = getTimeOfDayGreeting();
  const todayLabel = formatTodayLabel();

  const historySubtext = useMemo(() => {
    if (isYearScope) {
      return `覆盖 ${stats.uniqueTagCount.toLocaleString()} 个分区标签`;
    }
    if (syncVisits && assetCounts.historyEvents > stats.totalCount) {
      return `累计 ${assetCounts.historyEvents.toLocaleString()} 次观看`;
    }
    if (stats.earliestViewAt) {
      return `最早追溯至 ${formatYearMonth(stats.earliestViewAt)}`;
    }
    return "暂无记录";
  }, [assetCounts.historyEvents, isYearScope, stats, syncVisits]);

  const storageSubtext = useMemo(() => {
    const extras: string[] = [];
    if (assetCounts.favResources > 0) {
      extras.push(`收藏 ${assetCounts.favResources.toLocaleString()}`);
    }
    if (assetCounts.likedMusic > 0) {
      extras.push(`音乐 ${assetCounts.likedMusic.toLocaleString()}`);
    }
    if (extras.length > 0) return extras.join(" · ");
    return storageHealth?.storageProtected ? "已开启持久存储保护" : "本地浏览器存储";
  }, [assetCounts.favResources, assetCounts.likedMusic, storageHealth?.storageProtected]);

  const isLeapYear = isYearScope && (scope % 400 === 0 || (scope % 4 === 0 && scope % 100 !== 0));
  const yearTotalDays = isLeapYear ? 366 : 365;

  return (
    <div className="mx-auto max-w-[1080px] px-6 py-8 pb-16">
      {/* Page header + global year scope selector & privacy toggle */}
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <h1 className="text-[26px] font-semibold leading-tight tracking-[-0.02em] text-ink dark:text-night-text">
            {isYearScope ? `${scope} 年度概览` : "概览"}
          </h1>
          {isYearScope && (
            <span className="rounded-full bg-gradient-to-r from-brand/15 to-[#fc9b7a]/20 px-2.5 py-0.5 text-[11.5px] font-medium text-brand-strong dark:text-brand">
              年度回顾
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 text-[12.5px] text-ink-muted dark:text-night-muted">
          <span className="hidden tabular-nums sm:inline">
            {formatRelativeSyncTime(lastSyncAt)}
          </span>

          {availableYears.length > 0 && (
            <select
              aria-label="选择统计年份范围"
              value={String(scope)}
              onChange={(event) => {
                const val = event.target.value;
                setScope(val === "all" ? "all" : Number(val));
              }}
              className="h-8 rounded-lg border border-line bg-white px-2.5 text-[12.5px] font-medium text-ink-soft transition-colors hover:border-brand/35 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 dark:border-night-line dark:bg-night-card dark:text-night-text"
            >
              <option value="all">全部时间</option>
              {availableYears.map((year) => (
                <option key={year} value={String(year)}>
                  {year} 年
                </option>
              ))}
            </select>
          )}

          <button
            type="button"
            onClick={() => setPrivacyMode((prev) => !prev)}
            title={
              privacyMode ? "关闭隐私模式" : "开启隐私模式（模糊昵称、UP 主与视频标题，方便截图）"
            }
            aria-label={privacyMode ? "关闭隐私模式" : "开启隐私模式"}
            aria-pressed={privacyMode}
            className={`inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-[12px] font-medium transition-colors ${
              privacyMode
                ? "border-brand/40 bg-brand-soft text-brand-strong dark:border-brand/40 dark:bg-brand/15 dark:text-brand"
                : "border-line bg-white text-ink-muted hover:border-brand/30 hover:bg-brand-soft hover:text-brand-strong dark:border-night-line dark:bg-night-card dark:text-night-muted dark:hover:border-brand/40 dark:hover:bg-brand/10 dark:hover:text-brand"
            }`}
          >
            {privacyMode ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
            <span className="hidden sm:inline">{privacyMode ? "隐私中" : "隐私"}</span>
          </button>

          <button
            type="button"
            onClick={() => void loadOverviewData(true)}
            disabled={isLoading || isRefreshing}
            title="刷新概览统计"
            aria-label="刷新概览统计"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-line bg-white text-ink-muted transition-colors hover:border-brand/30 hover:bg-brand-soft hover:text-brand-strong disabled:opacity-50 dark:border-night-line dark:bg-night-card dark:text-night-muted dark:hover:border-brand/40 dark:hover:bg-brand/10 dark:hover:text-brand"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isRefreshing ? "animate-spin" : ""}`} />
          </button>
        </div>
      </div>

      {isLoading ? (
        <OverviewSkeleton />
      ) : (
        <div className="space-y-5 animate-fade-up">
          {/* 1. Hero welcome banner with narrative insights */}
          <section className="relative overflow-hidden rounded-2xl border border-line bg-white p-6 shadow-card dark:border-night-line dark:bg-night-card sm:p-7">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_88%_48%,rgba(251,114,153,0.16),transparent_56%)] dark:bg-[radial-gradient(circle_at_88%_48%,rgba(251,114,153,0.22),transparent_58%)]"
            />
            <div className="relative flex flex-col justify-between gap-5 sm:flex-row sm:items-center">
              <div className="min-w-0 flex-1">
                <p className="text-[11px] font-semibold tracking-[0.14em] text-brand-strong/90 dark:text-brand">
                  {isYearScope ? `${scope} BILIBILI ANNUAL REPORT` : "YOUR BILIBILI ARCHIVE"}
                </p>
                <h2 className="mt-2 truncate text-[24px] font-bold tracking-[-0.02em] text-ink dark:text-night-text sm:text-[28px]">
                  {greeting}，
                  <span className={privacyMode ? "select-none blur-[5px]" : ""}>{displayName}</span>
                </h2>
                <p className="mt-2 max-w-2xl text-[13px] leading-relaxed text-ink-muted dark:text-night-muted">
                  {stats.narrative.length > 0
                    ? stats.narrative.map((segment, index) =>
                        segment.highlight ? (
                          <span
                            key={index}
                            className="font-semibold tabular-nums text-brand-strong dark:text-brand"
                          >
                            {segment.text}
                          </span>
                        ) : (
                          <span key={index}>{segment.text}</span>
                        ),
                      )
                    : "本地历史、观看足迹与偏好画像，都会在这里一目了然。"}
                </p>
              </div>

              <div className="flex shrink-0 items-center gap-4">
                <div className="inline-flex items-center gap-1.5 text-[12.5px] tabular-nums text-ink-muted dark:text-night-muted">
                  <Calendar className="h-3.5 w-3.5 text-ink-faint dark:text-night-muted" />
                  <span>{todayLabel}</span>
                </div>
                <div
                  aria-hidden="true"
                  className="relative hidden h-[72px] w-[72px] items-center justify-center rounded-2xl border border-brand/20 bg-brand-soft/80 shadow-[0_0_28px_rgba(251,114,153,0.22)] sm:flex dark:border-brand/25 dark:bg-brand/10 dark:shadow-[0_0_32px_rgba(251,114,153,0.26)]"
                >
                  <span className="pointer-events-none absolute -inset-2.5 rounded-[22px] border border-brand/10 dark:border-brand/15" />
                  <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-[#fc9b7a] via-brand to-brand-strong text-white shadow-sm">
                    <Play className="ml-0.5 h-5 w-5 fill-current" />
                  </span>
                </div>
              </div>
            </div>
          </section>

          {stats.totalCount === 0 ? (
            <Card>
              <EmptyState
                icon={<HistoryIcon className="h-6 w-6" />}
                title={isYearScope ? `${scope} 年暂无观看记录` : "还没有本地历史记录"}
                description={
                  isYearScope
                    ? "可以切换到其他年份或查看全部时间的数据。"
                    : "同步一次 B 站观看历史后，这里会自动为你生成观看趋势、完成率分析、作息节律、UP 主榜单和年度热力图。"
                }
                action={
                  isYearScope ? (
                    <Button onClick={() => setScope("all")}>查看全部时间</Button>
                  ) : (
                    <Button onClick={() => navigate("/")}>前往历史记录</Button>
                  )
                }
              />
            </Card>
          ) : (
            <>
              {/* 2. Four-column connected KPI strip */}
              <section className="grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-line bg-line shadow-card dark:border-night-line dark:bg-night-line lg:grid-cols-4">
                <KpiCell
                  icon={<HistoryIcon className="h-3.5 w-3.5" />}
                  label={isYearScope ? "年度观看" : "本地历史"}
                  value={stats.totalCount.toLocaleString()}
                  subtext={historySubtext}
                />
                <KpiCell
                  icon={<Users className="h-3.5 w-3.5" />}
                  label="涉及 UP 主"
                  value={stats.uniqueCreatorCount.toLocaleString()}
                  subtext={
                    isYearScope
                      ? `平均每位 ${Math.max(1, Math.round(stats.totalCount / Math.max(1, stats.uniqueCreatorCount)))} 条`
                      : `近 30 天新增 ${stats.last30DaysCount.toLocaleString()} 条`
                  }
                />
                {stats.estimatedWatchSeconds > 0 ? (
                  <KpiCell
                    icon={<Clock3 className="h-3.5 w-3.5" />}
                    label="估算观看时长"
                    value={formatWatchHours(stats.estimatedWatchSeconds)}
                    subtext={`完整看完 ${stats.completedCount.toLocaleString()} 条（平均完播 ${Math.round(stats.avgCompletionRate * 100)}%）`}
                  />
                ) : (
                  <KpiCell
                    icon={<CalendarDays className="h-3.5 w-3.5" />}
                    label="累计活跃天数"
                    value={`${stats.totalActiveDays.toLocaleString()} 天`}
                    subtext={`涉猎 ${stats.uniqueTagCount.toLocaleString()} 个分区标签`}
                  />
                )}
                {isYearScope ? (
                  <KpiCell
                    icon={<CalendarDays className="h-3.5 w-3.5" />}
                    label="年度活跃天数"
                    value={`${stats.heatmap.activeDays} 天`}
                    subtext={`全年覆盖 ${Math.round((stats.heatmap.activeDays / yearTotalDays) * 100)}% · 最长连看 ${stats.heatmap.longestStreak} 天`}
                  />
                ) : (
                  <KpiCell
                    icon={<Database className="h-3.5 w-3.5" />}
                    label="数据占用"
                    value={storageHealth?.supported ? formatStorageSize(storageHealth.usage) : "—"}
                    subtext={storageSubtext}
                  />
                )}
              </section>

              {/* 3. Watch timeline gradient bar chart */}
              <GradientBarChart
                icon={<TrendingUp className="h-4 w-4" />}
                title={isYearScope ? `${scope} 年月度足迹` : "观看足迹"}
                subtitle="点击柱子直达对应时间段"
                items={timelineBars}
                dense={!isYearScope && timelineRange === "day30"}
                headerRight={
                  !isYearScope ? (
                    <SegmentedSwitch
                      ariaLabel="选择观看足迹时间粒度"
                      options={TIMELINE_OPTIONS}
                      value={timelineRange}
                      onChange={setTimelineRange}
                    />
                  ) : undefined
                }
              />

              {/* 4. Completion rate donut & duration-band completion comparison */}
              <CompletionAnalysisCard
                buckets={stats.completionBuckets}
                durationBands={stats.durationBands}
                trackedCount={stats.trackedProgressCount}
                avgCompletionRate={stats.avgCompletionRate}
                fullyWatchedRate={stats.fullyWatchedRate}
              />

              {/* 5. Two-column deep insight row */}
              <section className="grid gap-5 lg:grid-cols-2">
                <HourlyRhythmCard
                  hourly={stats.hourly}
                  rhythm={stats.rhythm}
                  weekday={stats.weekday}
                  weekendShare={stats.weekendShare}
                  periodDuration={stats.periodDuration}
                  totalCount={stats.totalCount}
                  avgDailyWatchSeconds={stats.avgDailyWatchSeconds}
                  maxDurationDay={stats.maxDurationDay}
                  nightWatchCount={stats.nightWatchCount}
                  onSelectDate={(date) =>
                    navigate(buildHistoryFilterUrl({ start: date, end: date }))
                  }
                />
                <ContentMixCard
                  contentMix={stats.contentMix}
                  mostWatchedTags={stats.tags.mostWatched}
                  highestCompletionTags={stats.tags.highestCompletion}
                  onSelectBusiness={(business) =>
                    navigate(buildHistoryFilterUrl({ type: business }))
                  }
                />
              </section>

              {/* 6. Top creators dual ranking chart */}
              <GradientBarChart
                icon={<Users className="h-4 w-4" />}
                title="常看 UP 主榜"
                subtitle={
                  activeCreatorMode === "highestLoyalty"
                    ? "至少 3 条带进度记录 · 按完成率与忠诚度综合排序"
                    : "按 UP 主聚合 · 点击查看相关历史"
                }
                items={creatorBars}
                emptyText="当前范围内暂无 UP 主统计"
                privacyMask={privacyMode}
                headerRight={
                  hasLoyaltyCreators ? (
                    <SegmentedSwitch
                      ariaLabel="切换 UP 主榜单排序维度"
                      options={CREATOR_MODE_OPTIONS}
                      value={activeCreatorMode}
                      onChange={setCreatorMode}
                    />
                  ) : undefined
                }
              />

              {/* 7. Most rewatched videos (auto-shown when multi-visit events exist) */}
              <RewatchCard items={stats.rewatched} privacyMode={privacyMode} />

              {/* 8. Calendar activity heatmap with clickable streak range */}
              <ActivityHeatmap
                title={isYearScope ? `${scope} 年观看热力图` : "过去一年观看热力图"}
                weeks={stats.heatmap.weeks}
                activeDays={stats.heatmap.activeDays}
                longestStreak={stats.heatmap.longestStreak}
                longestStreakPeriod={stats.heatmap.longestStreakPeriod}
                currentStreak={stats.heatmap.currentStreak}
                currentStreakStart={stats.heatmap.currentStreakStart}
                peakDay={stats.heatmap.peakDay}
                onSelectDate={(date) => navigate(buildHistoryFilterUrl({ start: date, end: date }))}
                onSelectDateRange={(start, end) => navigate(buildHistoryFilterUrl({ start, end }))}
              />
            </>
          )}
        </div>
      )}
    </div>
  );
};

export default Overview;
