/**
 * 从 B 站 playurl 返回的 dash.audio 条目里挑出可以在扩展页面直接播放的音频地址。
 *
 * playurl 的 baseUrl 经常是 PCDN 节点（如 *.mcdn.bilivideo.cn、*.edge.mountaintoys.cn），
 * 这些域名不在 biliRequestRules 的 DNR 规则里，请求不会被补上
 * Referer: https://www.bilibili.com，于是返回 403。
 * 因此优先使用 DNR 已覆盖的官方 CDN（*.bilivideo.com / *.akamaized.net）。
 */
export const BILI_CDN_DOMAINS = [
  "bilivideo.com",
  "akamaized.net",
  "ahdohpiechei.com",
  "nexusedgeio.com",
];

interface DashStream {
  id?: number;
  bandwidth?: number;
  baseUrl?: string;
  base_url?: string;
  backupUrl?: string[];
  backup_url?: string[];
}

const hostRank = (url: string) => {
  try {
    const { hostname } = new URL(url);
    const rank = BILI_CDN_DOMAINS.findIndex(
      (domain) => hostname === domain || hostname.endsWith(`.${domain}`),
    );
    return rank === -1 ? BILI_CDN_DOMAINS.length : rank;
  } catch {
    return Infinity;
  }
};

/** 返回 dash 条目（音频或视频）的全部候选地址，官方 CDN 优先 */
export const getStreamCandidates = (stream: DashStream): string[] => {
  const candidates = [
    stream?.baseUrl,
    stream?.base_url,
    ...(stream?.backupUrl ?? []),
    ...(stream?.backup_url ?? []),
  ].filter((url): url is string => typeof url === "string" && url.length > 0);
  // sort 是稳定排序，同一档内保持 B 站返回的原始顺序
  return [...new Set(candidates)].sort((a, b) => hostRank(a) - hostRank(b));
};

export interface AudioCandidate {
  url: string;
  qualityId?: number;
}

/** 规则覆盖的 CDN 优先，同一音质的备用地址用尽后再降级，其他节点留到最后。 */
export const getAudioCandidates = (streams: DashStream[]): AudioCandidate[] => {
  const preferred: AudioCandidate[] = [];
  const fallback: AudioCandidate[] = [];
  const seen = new Set<string>();
  const sorted = [...streams].sort((a, b) => (b.bandwidth ?? 0) - (a.bandwidth ?? 0));
  for (const stream of sorted) {
    for (const url of getStreamCandidates(stream)) {
      if (seen.has(url) || !/^https?:\/\//i.test(url)) continue;
      const rank = hostRank(url);
      if (!Number.isFinite(rank)) continue;
      seen.add(url);
      const list = rank < BILI_CDN_DOMAINS.length ? preferred : fallback;
      list.push({ url, qualityId: stream.id });
    }
  }
  return [...preferred, ...fallback];
};
