import { describe, expect, it } from "vitest";
import {
  applyFirstPage,
  applyLoadError,
  applyLoadMoreError,
  applyNextPage,
  beginLoadMore,
  canLoadMore,
  createPageState,
  PAGE_SIZE,
  switchColumn,
} from "@/domain/podcast-page";
import { createMockPodcastApi, filterByColumn } from "@/services/podcast-api";

const api = createMockPodcastApi({ latencyMs: 0 });

async function loadAll(columnId: "all" | "interview" | "live" = "all") {
  let state = createPageState(columnId);
  const first = await api.fetchEpisodes({ columnId, page: 1, pageSize: PAGE_SIZE });
  state = applyFirstPage(state, first);
  while (canLoadMore(state)) {
    state = beginLoadMore(state);
    const next = await api.fetchEpisodes({ columnId, page: state.page + 1, pageSize: PAGE_SIZE });
    state = applyNextPage(state, next).state;
  }
  return state;
}

describe("AC2 触底加载 3 页共 25 条", () => {
  it("三页依次是 10 / 10 / 5 条", async () => {
    let state = createPageState("all");
    const p1 = await api.fetchEpisodes({ columnId: "all", page: 1, pageSize: PAGE_SIZE });
    expect(p1.items.length).toBe(10);
    state = applyFirstPage(state, p1);
    expect(state.loadState).toBe("ready");
    expect(state.hasMore).toBe(true);

    const p2 = await api.fetchEpisodes({ columnId: "all", page: 2, pageSize: PAGE_SIZE });
    const out2 = applyNextPage(state, p2);
    state = out2.state;
    expect(out2.added).toBe(10);
    expect(out2.duplicated).toBe(0);
    expect(state.episodes.length).toBe(20);

    const p3 = await api.fetchEpisodes({ columnId: "all", page: 3, pageSize: PAGE_SIZE });
    const out3 = applyNextPage(state, p3);
    state = out3.state;
    expect(out3.added).toBe(5);
    expect(state.episodes.length).toBe(25);
    expect(state.hasMore).toBe(false);
  });

  it("加载完 3 页后 length=25 且 id 集合大小=25（无重复）", async () => {
    const state = await loadAll("all");
    const ids = state.episodes.map((item) => item.id);
    expect(state.episodes.length).toBe(25);
    expect(new Set(ids).size).toBe(25);
    expect(state.views.length).toBe(25);
    expect(state.total).toBe(25);
    expect(state.page).toBe(3);
  });

  it("重复请求同一页不会产生重复卡片", async () => {
    let state = createPageState("all");
    const p1 = await api.fetchEpisodes({ columnId: "all", page: 1, pageSize: PAGE_SIZE });
    state = applyFirstPage(state, p1);
    const p2 = await api.fetchEpisodes({ columnId: "all", page: 2, pageSize: PAGE_SIZE });
    state = applyNextPage(state, p2).state;
    const again = applyNextPage(state, p2);
    expect(again.added).toBe(0);
    expect(again.duplicated).toBe(10);
    expect(again.state.episodes.length).toBe(20);
    expect(new Set(again.state.episodes.map((item) => item.id)).size).toBe(20);
  });

  it("空状态：首屏 0 条进入 empty 并保留空态文案入口", async () => {
    const emptyApi = createMockPodcastApi({ latencyMs: 0, mode: "empty" });
    let state = createPageState("all");
    const page = await emptyApi.fetchEpisodes({ columnId: "all", page: 1, pageSize: PAGE_SIZE });
    state = applyFirstPage(state, page);
    expect(state.loadState).toBe("empty");
    expect(state.episodes.length).toBe(0);
    expect(state.hasMore).toBe(false);
  });

  it("失败态：首屏失败进入 error，重试成功后回到 ready", async () => {
    const broken = createMockPodcastApi({ latencyMs: 0, mode: "error" });
    let state = createPageState("all");
    await expect(broken.fetchEpisodes({ columnId: "all", page: 1, pageSize: PAGE_SIZE })).rejects.toThrow("mock network error");
    state = applyLoadError(state, "加载失败，请检查网络后重试");
    expect(state.loadState).toBe("error");
    expect(state.errorMessage).toContain("加载失败");

    const page = await api.fetchEpisodes({ columnId: "all", page: 1, pageSize: PAGE_SIZE });
    state = applyFirstPage(state, page);
    expect(state.loadState).toBe("ready");
    expect(state.episodes.length).toBe(10);
  });

  it("追加失败保留已加载卡片，只在底部提示重试", async () => {
    let state = createPageState("all");
    const p1 = await api.fetchEpisodes({ columnId: "all", page: 1, pageSize: PAGE_SIZE });
    state = applyFirstPage(state, p1);
    state = beginLoadMore(state);
    state = applyLoadMoreError(state, "加载更多失败");
    expect(state.loadState).toBe("ready");
    expect(state.episodes.length).toBe(10);
    expect(state.loadingMore).toBe(false);
    expect(state.loadMoreError).toBe("加载更多失败");
    expect(canLoadMore(state)).toBe(true);
  });
});

describe("栏目切换", () => {
  it("三个栏目条数相加等于 25，切栏目清空旧列表回到骨架屏", async () => {
    expect(filterByColumn("interview").length + filterByColumn("live").length).toBe(25);
    expect(filterByColumn("interview").length).toBe(19);
    expect(filterByColumn("live").length).toBe(6);

    let state = await loadAll("interview");
    expect(state.episodes.length).toBe(19);
    const switched = switchColumn(state, "live");
    expect(switched.loadState).toBe("skeleton");
    expect(switched.episodes.length).toBe(0);
    expect(switched.columnId).toBe("live");

    state = await loadAll("live");
    expect(state.episodes.length).toBe(6);
    expect(state.hasMore).toBe(false);
  });

  it("栏目内分页只返回本栏目节目", async () => {
    const live = await loadAll("live");
    expect(live.episodes.every((item) => item.columnId === "live")).toBe(true);
    const interview = await loadAll("interview");
    expect(interview.episodes.every((item) => item.columnId === "interview")).toBe(true);
  });
});
