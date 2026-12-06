import { describe, expect, it } from "vitest";
import { createMockPodcastApi, filterByColumn, pageOf } from "@/services/podcast-api";
import { MOCK_EPISODES } from "@/services/mock/podcast-data";
import { buildEpisodeView } from "@/domain/episode-view";

describe("mock 数据集", () => {
  it("25 条虚构节目，id 唯一，字段齐全", () => {
    expect(MOCK_EPISODES.length).toBe(25);
    expect(new Set(MOCK_EPISODES.map((item) => item.id)).size).toBe(25);
    MOCK_EPISODES.forEach((item) => {
      expect(item.id.startsWith("ep-")).toBe(true);
      expect(item.title.length).toBeGreaterThan(6);
      expect(item.guestName.length).toBeGreaterThan(0);
      expect(item.durationSec).toBeGreaterThan(600);
      expect(item.durationSec).toBeLessThan(7200);
      expect(/^\d{4}-\d{2}-\d{2}$/.test(item.publishedAt)).toBe(true);
      expect(["/assets/cover-01.png", "/assets/cover-02.png", "/assets/cover-03.png", "/assets/cover-04.png", "/assets/cover-05.png", "/assets/cover-06.png", "/assets/cover-07.png", "/assets/cover-08.png"]).toContain(item.cover);
    });
  });

  it("合作内容 5 条、部分收听 4 条、听完 3 条", () => {
    expect(MOCK_EPISODES.filter((item) => item.isSponsored).length).toBe(5);
    const views = MOCK_EPISODES.map(buildEpisodeView);
    expect(views.filter((item) => item.listenState === "partial").length).toBe(4);
    expect(views.filter((item) => item.listenState === "done").length).toBe(3);
    expect(views.filter((item) => item.listenState === "none").length).toBe(18);
  });
});

describe("分页与栏目", () => {
  it("全部栏目按 10/10/5 分三页，hasMore 正确", async () => {
    const api = createMockPodcastApi({ latencyMs: 0 });
    const p1 = await api.fetchEpisodes({ columnId: "all", page: 1, pageSize: 10 });
    const p2 = await api.fetchEpisodes({ columnId: "all", page: 2, pageSize: 10 });
    const p3 = await api.fetchEpisodes({ columnId: "all", page: 3, pageSize: 10 });
    expect([p1.items.length, p2.items.length, p3.items.length]).toEqual([10, 10, 5]);
    expect([p1.hasMore, p2.hasMore, p3.hasMore]).toEqual([true, true, false]);
    expect(p1.total).toBe(25);
  });

  it("越界页返回空数组且 hasMore=false，不抛错", () => {
    const out = pageOf(MOCK_EPISODES, 9, 10);
    expect(out.items.length).toBe(0);
    expect(out.hasMore).toBe(false);
  });

  it("对谈 19 条、现场版 6 条，全部 = 两者之和", () => {
    expect(filterByColumn("interview").length).toBe(19);
    expect(filterByColumn("live").length).toBe(6);
    expect(filterByColumn("all").length).toBe(25);
  });

  it("error 模式请求失败、empty 模式返回 0 条", async () => {
    const errorApi = createMockPodcastApi({ latencyMs: 0, mode: "error" });
    await expect(errorApi.fetchEpisodes({ columnId: "all", page: 1, pageSize: 10 })).rejects.toThrow("mock network error");
    const emptyApi = createMockPodcastApi({ latencyMs: 0, mode: "empty" });
    const page = await emptyApi.fetchEpisodes({ columnId: "all", page: 1, pageSize: 10 });
    expect(page.items).toEqual([]);
    expect(page.total).toBe(0);
  });

  it("栏目接口返回 全部 / 对谈 / 现场版 三个标签", async () => {
    const api = createMockPodcastApi({ latencyMs: 0 });
    const columns = await api.fetchColumns();
    expect(columns.map((item) => item.name)).toEqual(["全部", "对谈", "现场版"]);
  });
});
