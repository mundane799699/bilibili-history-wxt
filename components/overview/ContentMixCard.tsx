import { useState } from "react";
import { Layers, Tag } from "lucide-react";
import { Card } from "@/components/ui/Primitives";
import { SegmentedSwitch, type SegmentedOption } from "./GradientBarChart";
import type { BusinessBucketKey, ContentMixItem, TagRankItem } from "@/utils/historyStats";

type TagRankMode = "count" | "completion";

const TAG_MODE_OPTIONS: readonly SegmentedOption<TagRankMode>[] = [
  { value: "count", label: "观看最多" },
  { value: "completion", label: "完成率最高" },
];

interface ContentMixCardProps {
  contentMix: ContentMixItem[];
  mostWatchedTags: TagRankItem[];
  highestCompletionTags: TagRankItem[];
  onSelectBusiness: (business: BusinessBucketKey) => void;
}

const BUSINESS_COLORS: Record<BusinessBucketKey, string> = {
  archive: "bg-brand",
  pgc: "bg-amber-400",
  live: "bg-sky-400",
  article: "bg-violet-400",
  cheese: "bg-emerald-400",
};

export const ContentMixCard = ({
  contentMix,
  mostWatchedTags,
  highestCompletionTags,
  onSelectBusiness,
}: ContentMixCardProps) => {
  const [tagMode, setTagMode] = useState<TagRankMode>("count");
  const hasCompletionTags = highestCompletionTags.length > 0;
  const activeMode: TagRankMode =
    tagMode === "completion" && hasCompletionTags ? "completion" : "count";
  const activeTags = activeMode === "completion" ? highestCompletionTags : mostWatchedTags;
  const maxTagCount = mostWatchedTags[0]?.count ?? 0;

  return (
    <Card className="flex flex-col justify-between p-5 sm:p-6">
      <div>
        <div className="mb-4 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Layers className="h-4 w-4 text-ink-muted dark:text-night-muted" />
            <h2 className="text-[14.5px] font-semibold tracking-[-0.01em] text-ink dark:text-night-text">
              内容构成与标签偏好
            </h2>
          </div>
          <span className="text-[11.5px] text-ink-faint dark:text-night-muted">点击分类筛选</span>
        </div>

        <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-wash dark:bg-night-line">
          {contentMix.map((item) => (
            <button
              key={item.key}
              type="button"
              onClick={() => onSelectBusiness(item.key)}
              title={`${item.label}：${item.count.toLocaleString()} 条（${(item.share * 100).toFixed(1)}%）`}
              className={`h-full transition-opacity hover:opacity-80 ${BUSINESS_COLORS[item.key]}`}
              style={{ width: `${Math.max(2, item.share * 100)}%` }}
              aria-label={`筛选${item.label}分类`}
            />
          ))}
        </div>

        <div className="mt-3 flex flex-wrap gap-2">
          {contentMix.map((item) => (
            <button
              key={item.key}
              type="button"
              onClick={() => onSelectBusiness(item.key)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-wash/50 px-2.5 py-1 text-[12px] text-ink-soft transition-colors hover:border-brand/35 hover:bg-brand-soft hover:text-brand-strong dark:border-night-line dark:bg-night-line/35 dark:text-night-text dark:hover:border-brand/40 dark:hover:bg-brand/10 dark:hover:text-brand"
            >
              <span className={`h-2 w-2 rounded-full ${BUSINESS_COLORS[item.key]}`} />
              <span>{item.label}</span>
              <span className="tabular-nums text-ink-muted dark:text-night-muted">
                {(item.share * 100).toFixed(item.share >= 0.1 ? 0 : 1)}%
              </span>
            </button>
          ))}
        </div>
      </div>

      <div className="mt-5 border-t border-line pt-4 dark:border-night-line">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-[12px] font-medium text-ink-muted dark:text-night-muted">
            <Tag className="h-3.5 w-3.5" />
            <span>分区 / 标签排行</span>
          </div>
          {hasCompletionTags && (
            <SegmentedSwitch
              ariaLabel="切换标签排行维度"
              options={TAG_MODE_OPTIONS}
              value={activeMode}
              onChange={setTagMode}
            />
          )}
        </div>

        {activeTags.length === 0 ? (
          <p className="text-[12.5px] text-ink-faint dark:text-night-muted">
            暂无分区标签数据，新同步的视频记录会自动归类展示。
          </p>
        ) : (
          <div className="grid grid-cols-2 gap-x-4 gap-y-2.5">
            {activeTags.map((item) => {
              const widthPercent =
                activeMode === "completion"
                  ? Math.max(8, Math.round(item.avgCompletionRate * 100))
                  : maxTagCount > 0
                    ? Math.max(8, Math.round((item.count / maxTagCount) * 100))
                    : 0;
              return (
                <div key={item.tag} className="min-w-0">
                  <div className="mb-1 flex items-baseline justify-between gap-2 text-[12px]">
                    <span
                      className="truncate font-medium text-ink-soft dark:text-night-text"
                      title={item.tag}
                    >
                      {item.tag}
                    </span>
                    <span className="shrink-0 tabular-nums text-[11.5px] text-ink-muted dark:text-night-muted">
                      {activeMode === "completion"
                        ? `${Math.round(item.avgCompletionRate * 100)}%`
                        : item.count.toLocaleString()}
                    </span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-wash dark:bg-night-line">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-brand-strong via-brand to-[#fc9b7a]"
                      style={{ width: `${widthPercent}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </Card>
  );
};
