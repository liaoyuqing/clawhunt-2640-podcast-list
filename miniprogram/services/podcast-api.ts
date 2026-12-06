import { ColumnId, COLUMNS, EpisodePage, EpisodeQuery, PodcastColumn } from "../domain/types";
import { MOCK_EPISODES } from "./mock/podcast-data";

/** 接口边界：页面只依赖这两个方法，接真实后端时替换实现即可。 */
export interface PodcastApi {
  fetchColumns(): Promise<PodcastColumn[]>;
  fetchEpisodes(query: EpisodeQuery): Promise<EpisodePage>;
}

export type MockMode = "default" | "empty" | "error" | "slow";

export interface MockOptions {
  /** empty：接口返回 0 条；error：请求失败；slow：延迟首屏以观察骨架屏 */
  mode?: MockMode;
  latencyMs?: number;
  /** 测试用：注入时钟/延迟实现 */
  wait?: (ms: number) => Promise<void>;
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function pageOf(list: typeof MOCK_EPISODES, page: number, pageSize: number): EpisodePage {
  const start = (page - 1) * pageSize;
  const items = list.slice(start, start + pageSize);
  const total = list.length;
  return {
    page,
    pageSize,
    total,
    hasMore: start + items.length < total,
    items,
  };
}

export function filterByColumn(columnId: ColumnId) {
  if (columnId === "all") return MOCK_EPISODES.slice();
  return MOCK_EPISODES.filter((item) => item.columnId === columnId);
}

export function createMockPodcastApi(options: MockOptions = {}): PodcastApi {
  const mode: MockMode = options.mode || "default";
  const latency = options.latencyMs === undefined ? 120 : options.latencyMs;
  const wait = options.wait || delay;

  return {
    async fetchColumns(): Promise<PodcastColumn[]> {
      await wait(Math.min(latency, 60));
      return COLUMNS.slice();
    },
    async fetchEpisodes(query: EpisodeQuery): Promise<EpisodePage> {
      await wait(mode === "slow" ? Math.max(latency, 6000) : latency);
      if (mode === "error") {
        throw new Error("mock network error: GET /api/mini/podcast/episodes");
      }
      if (mode === "empty") {
        return { page: query.page, pageSize: query.pageSize, total: 0, hasMore: false, items: [] };
      }
      return pageOf(filterByColumn(query.columnId), query.page, query.pageSize);
    },
  };
}
