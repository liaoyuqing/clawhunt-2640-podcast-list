import { buildEpisodeViews, EpisodeView } from "./episode-view";
import { ColumnId, EpisodePage, PodcastEpisode } from "./types";

export type LoadState = "skeleton" | "ready" | "empty" | "error";

export const PAGE_SIZE = 10;

export interface PodcastPageState {
  loadState: LoadState;
  columnId: ColumnId;
  episodes: PodcastEpisode[];
  views: EpisodeView[];
  page: number;
  pageSize: number;
  total: number;
  hasMore: boolean;
  loadingMore: boolean;
  errorMessage: string;
  loadMoreError: string;
}

export function createPageState(columnId: ColumnId = "all"): PodcastPageState {
  return {
    loadState: "skeleton",
    columnId,
    episodes: [],
    views: [],
    page: 0,
    pageSize: PAGE_SIZE,
    total: 0,
    hasMore: true,
    loadingMore: false,
    errorMessage: "",
    loadMoreError: "",
  };
}

/** 切栏目：回到骨架屏并清空列表，避免旧栏目的卡片串台。 */
export function switchColumn(state: PodcastPageState, columnId: ColumnId): PodcastPageState {
  const next = createPageState(columnId);
  next.pageSize = state.pageSize;
  return next;
}

export function applyFirstPage(state: PodcastPageState, result: EpisodePage): PodcastPageState {
  const items = result.items || [];
  const loadState: LoadState = items.length === 0 ? "empty" : "ready";
  return {
    ...state,
    loadState,
    episodes: items,
    views: buildEpisodeViews(items),
    page: result.page,
    pageSize: result.pageSize,
    total: result.total,
    hasMore: result.hasMore,
    loadingMore: false,
    errorMessage: "",
    loadMoreError: "",
  };
}

export interface NextPageOutcome {
  state: PodcastPageState;
  added: number;
  duplicated: number;
}

/**
 * 触底追加：按 id 去重，重复返回的条目不会进列表（接口抖动/重复触底都不产生重复卡）。
 */
export function applyNextPage(state: PodcastPageState, result: EpisodePage): NextPageOutcome {
  const known: Record<string, true> = {};
  state.episodes.forEach((item) => {
    known[item.id] = true;
  });
  let duplicated = 0;
  const fresh: PodcastEpisode[] = [];
  (result.items || []).forEach((item) => {
    if (known[item.id]) {
      duplicated += 1;
      return;
    }
    known[item.id] = true;
    fresh.push(item);
  });
  const episodes = state.episodes.concat(fresh);
  return {
    state: {
      ...state,
      episodes,
      views: buildEpisodeViews(episodes),
      page: result.page,
      total: result.total,
      hasMore: result.hasMore,
      loadingMore: false,
      loadMoreError: "",
    },
    added: fresh.length,
    duplicated,
  };
}

export function beginLoadMore(state: PodcastPageState): PodcastPageState {
  return { ...state, loadingMore: true, loadMoreError: "" };
}

/** 首屏失败：整页进入失败态，保留重试入口。 */
export function applyLoadError(state: PodcastPageState, message: string): PodcastPageState {
  return { ...state, loadState: "error", loadingMore: false, errorMessage: message };
}

/** 追加失败：保留已加载卡片，只在列表底部提示重试。 */
export function applyLoadMoreError(state: PodcastPageState, message: string): PodcastPageState {
  return { ...state, loadingMore: false, loadMoreError: message };
}

export function canLoadMore(state: PodcastPageState): boolean {
  return state.loadState === "ready" && state.hasMore && !state.loadingMore;
}
