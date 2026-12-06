import { describe, expect, it } from "vitest";
import { buildEpisodeUrl, findEpisode, resolveCardTap, resolvePlayTap } from "@/domain/navigation";
import { MOCK_EPISODES } from "@/services/mock/podcast-data";

describe("AC3 播放按钮不跳转", () => {
  it("没有正在播放的节目时，播放按钮语义是 play 且 navigate=false", () => {
    const tap = resolvePlayTap("ep-01", null);
    expect(tap.kind).toBe("play");
    expect(tap.navigate).toBe(false);
    expect(tap.trackId).toBe("ep-01");
    expect("url" in tap).toBe(false);
  });

  it("同一条节目再次点播放是切换，不是重新开始、也不是跳转", () => {
    const tap = resolvePlayTap("ep-01", { trackId: "ep-01", playing: true });
    expect(tap.kind).toBe("toggle");
    expect(tap.navigate).toBe(false);
  });

  it("换一条节目播放，语义回到 play", () => {
    const tap = resolvePlayTap("ep-02", { trackId: "ep-01", playing: true });
    expect(tap.kind).toBe("play");
    expect(tap.navigate).toBe(false);
  });

  it("卡片其余区域才是跳转，URL 指向节目页并带 id", () => {
    const tap = resolveCardTap("ep-07");
    expect(tap.kind).toBe("navigate");
    expect(tap.url).toBe("/pages/podcast/episode/index?id=ep-07");
    expect(buildEpisodeUrl("ep 07")).toBe("/pages/podcast/episode/index?id=ep%2007");
  });
});

describe("findEpisode", () => {
  it("按 id 命中，找不到返回 undefined", () => {
    expect(findEpisode(MOCK_EPISODES, "ep-25")?.title).toContain("年末会员访谈");
    expect(findEpisode(MOCK_EPISODES, "ep-99")).toBeUndefined();
  });
});
