import { Search } from "lucide-react";
import { useState, useRef, useEffect, useCallback } from "react";
import SongItem from "../../components/SongItem";
import { useMusicVolume } from "@/components/VolumeControl";
import { BILI_SEARCH_URL, ensureBiliSearchRule } from "@/utils/biliRequestRules";
import { PlayerTrack, useMusicPlayer } from "@/utils/musicPlayer";

// 定义搜索结果项的类型
export interface SearchResultItem {
  type: string;
  id: number;
  author: string;
  mid: number;
  typeid: string;
  typename: string;
  arcurl: string;
  aid: number;
  bvid: string;
  title: string;
  description: string;
  pic: string;
  play: number;
  video_review: number;
  favorites: number;
  tag: string;
  review: number;
  pubdate: number;
  senddate: number;
  duration: string;
  like: number;
  upic: string;
  danmaku: number;
  [key: string]: any;
}

/** 搜索结果转成播放器曲目：标题去掉高亮标签，封面补全协议 */
const toPlayerTrack = (item: SearchResultItem): PlayerTrack => ({
  bvid: item.bvid,
  title: item.title.replace(/<[^>]*>/g, ""),
  author: item.author,
  mid: item.mid,
  pic: item.pic.startsWith("//") ? `https:${item.pic}` : item.pic,
});

interface SearchPage {
  keyword: string;
  page: number;
}

async function fetchMusicPage({ keyword, page }: SearchPage): Promise<{
  results: SearchResultItem[];
  nextPage: SearchPage | null;
}> {
  await ensureBiliSearchRule();
  const params = new URLSearchParams({
    page: String(page),
    page_size: "42",
    platform: "pc",
    highlight: "1",
    keyword,
    search_type: "video",
    preload: "true",
    com2co: "true",
  });
  const response = await fetch(`${BILI_SEARCH_URL}?${params}`, {
    credentials: "include",
    signal: AbortSignal.timeout(15000),
  });

  // B 站限制访问时可能直接返回 HTML，先检查 HTTP 状态再解析 JSON。
  if (response.status === 412) {
    throw new Error("B 站暂时限制了搜索请求（HTTP 412），请先打开 B 站首页，确认能正常访问后再试");
  }
  if (response.status === 429) throw new Error("搜索请求过于频繁（HTTP 429），请稍后再试");
  if (!response.ok) throw new Error(`B 站搜索接口返回 HTTP ${response.status}`);

  const body = await response.json();
  if (typeof body?.code !== "number") throw new Error("B 站搜索响应格式异常");
  if (body.code === -412 || body.code === -352) {
    throw new Error(`B 站暂时限制了搜索请求（${body.code}），请稍后再试`);
  }
  if (body.code !== 0) {
    throw new Error(`${body.message || "B 站搜索接口返回错误"}（${body.code}）`);
  }

  const data = body.data;
  const results = data?.result ?? (data?.numResults === 0 ? [] : null);
  if (!Array.isArray(results) || results.some((item) => typeof item?.title !== "string")) {
    throw new Error("B 站未返回有效的搜索结果");
  }
  const next = Number(data.next);
  const nextPage =
    results.length > 0 && Number.isInteger(next) && next > page && next <= data.numPages
      ? { keyword, page: next }
      : null;
  return { results, nextPage };
}

function searchErrorMessage(error: unknown) {
  if (error instanceof DOMException && error.name === "TimeoutError") return "请求超时，请稍后再试";
  if (error instanceof TypeError) return "网络请求失败，请检查网络连接";
  if (error instanceof SyntaxError) return "B 站搜索接口返回了非 JSON 内容";
  return error instanceof Error ? error.message : "请稍后再试";
}

const SearchMusic = () => {
  // 应用已保存的音量（与「我喜欢的音乐」页共用）
  useMusicVolume();
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<SearchResultItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [nextPage, setNextPage] = useState<SearchPage | null>(null);
  const loadMoreRef = useRef<HTMLDivElement>(null);

  // 播放器在全局 store 中，切换到其他菜单也不会中断播放
  const current = useMusicPlayer((s) => s.current);
  const isPlaying = useMusicPlayer((s) => s.isPlaying);
  const isLoading = useMusicPlayer((s) => s.isLoading);
  const playError = useMusicPlayer((s) => s.error);
  const play = useMusicPlayer((s) => s.play);
  const togglePlay = useMusicPlayer((s) => s.togglePlay);
  const stop = useMusicPlayer((s) => s.stop);

  const handlePlay = (item: SearchResultItem) => {
    if (current?.bvid === item.bvid) {
      togglePlay();
      return;
    }
    const track = toPlayerTrack(item);
    void play(track, [track], "search");
  };

  const loadPage = useCallback(async (request: SearchPage) => {
    const firstPage = request.page === 1;
    setLoading(true);
    setError("");
    if (firstPage) {
      setNextPage(null);
      setSearchResults([]);
    }
    try {
      const { results, nextPage } = await fetchMusicPage(request);
      setSearchResults((previous) => (firstPage ? results : [...previous, ...results]));
      setNextPage(nextPage);
    } catch (err) {
      const label = firstPage ? "搜索失败" : "加载更多失败";
      setError(`${label}：${searchErrorMessage(err)}`);
      console.error(label, err);
    } finally {
      setLoading(false);
    }
  }, []);

  const handleSearch = () => {
    const keyword = searchQuery.trim();
    if (keyword && !loading) void loadPage({ keyword, page: 1 });
  };

  useEffect(() => {
    const element = loadMoreRef.current;
    // 翻页失败后等待手动重试，避免滚动监听器反复请求同一页。
    if (!element || !nextPage || loading || error) return;

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          observer.disconnect();
          void loadPage(nextPage);
        }
      },
      { rootMargin: "100px", threshold: 0.1 },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [loading, error, nextPage, loadPage]);

  return (
    <div className="min-h-screen bg-wash/30 dark:bg-night">
      {/* 搜索框区域 */}
      <div className="sticky top-0 z-20 backdrop-blur-md bg-white/70 dark:bg-night/80 border-b border-line/50 dark:border-night-line shadow-sm transition-all duration-300">
        <div className="max-w-4xl mx-auto p-4 md:p-6">
          <div className="relative flex items-center gap-3 group">
            <div className="relative flex-1">
              <div className="absolute inset-y-0 left-0 pl-4 flex items-center pointer-events-none text-ink-faint dark:text-night-muted group-focus-within:text-brand dark:group-focus-within:text-brand transition-colors duration-300">
                <Search size={20} />
              </div>
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && !event.nativeEvent.isComposing) handleSearch();
                }}
                placeholder="搜索你想听的歌曲..."
                className="w-full pl-11 pr-4 py-3.5 bg-white/80 dark:bg-night-card border border-line dark:border-night-line rounded-2xl text-ink-soft dark:text-night-text placeholder-ink-faint dark:placeholder-night-muted focus:bg-white dark:focus:bg-night-card focus:border-brand dark:focus:border-brand focus:ring-4 focus:ring-brand/20 dark:focus:ring-brand/20 transition-all duration-300 outline-none shadow-sm hover:border-brand/30 dark:hover:border-brand/30 hover:shadow-md disabled:opacity-70 disabled:cursor-not-allowed"
                disabled={loading}
              />
            </div>
            <button
              onClick={handleSearch}
              disabled={loading}
              className="px-6 py-3.5 bg-brand text-white font-medium rounded-2xl hover:bg-brand-strong focus:outline-none focus:ring-4 focus:ring-pink-200 dark:focus:ring-brand/25 transition-all duration-300 shadow-md hover:shadow-lg disabled:opacity-70 disabled:cursor-not-allowed transform active:scale-95 flex items-center justify-center min-w-[5rem]"
            >
              {loading ? (
                <div className="animate-spin w-5 h-5 border-2 border-white border-t-transparent rounded-full" />
              ) : (
                "搜索"
              )}
            </button>
          </div>
        </div>
      </div>

      {/* 错误提示 */}
      {error && !nextPage && (
        <div
          role="alert"
          className="max-w-6xl mx-auto mt-6 bg-red-50 dark:bg-red-500/5 border border-red-200 dark:border-red-500/20 text-red-700 dark:text-red-200 px-4 py-3 rounded-lg mb-6"
        >
          {error}
        </div>
      )}

      {/* 搜索结果 */}
      {searchResults.length > 0 && (
        <div className="mx-auto max-w-6xl py-2">
          <div className="space-y-4">
            {searchResults.map((item) => (
              <SongItem
                key={item.id}
                item={item}
                isPlaying={current?.bvid === item.bvid && isPlaying}
                isLoading={current?.bvid === item.bvid && isLoading}
                error={playError?.bvid === item.bvid ? playError.message : null}
                onPlay={handlePlay}
                onStop={stop}
              />
            ))}
          </div>
        </div>
      )}

      <div ref={loadMoreRef} className="text-center py-8 text-ink-muted dark:text-night-muted">
        {loading ? (
          "加载中..."
        ) : error && nextPage ? (
          <span role="alert">
            {error}
            <button
              className="ml-3 text-brand hover:underline"
              onClick={() => void loadPage(nextPage)}
            >
              重试
            </button>
          </span>
        ) : nextPage ? (
          "向下滚动加载更多"
        ) : null}
      </div>
    </div>
  );
};

export default SearchMusic;
