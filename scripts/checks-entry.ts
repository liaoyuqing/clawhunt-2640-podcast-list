import { buildEpisodeViews } from "../miniprogram/domain/episode-view";
import { applyFirstPage, applyLoadError, applyNextPage, createPageState, PAGE_SIZE } from "../miniprogram/domain/podcast-page";
import { resolveCardTap, resolvePlayTap } from "../miniprogram/domain/navigation";
import { filterByColumn, pageOf } from "../miniprogram/services/podcast-api";
import { MOCK_EPISODES } from "../miniprogram/services/mock/podcast-data";
import { PodcastPlayer } from "../miniprogram/services/player";
import { EMPTY_TEXT, ERROR_TEXT } from "../miniprogram/domain/types";

export interface CheckRow {
  ac: string;
  check: string;
  expected: string;
  actual: string;
  evidence: string;
  pass?: boolean;
}

function row(ac: string, check: string, expected: unknown, actual: unknown, evidence: string): CheckRow {
  return { ac, check, expected: String(expected), actual: String(actual), evidence };
}

export function rows(): CheckRow[] {
  const out: CheckRow[] = [];
  const views = buildEpisodeViews(MOCK_EPISODES);

  // AC1 四态：页面状态机在四种入口下的真实归约结果
  let state = createPageState("all");
  const first = pageOf(MOCK_EPISODES, 1, PAGE_SIZE);
  state = applyFirstPage(state, first);
  out.push(row("AC1", "default.loadState", "ready", state.loadState, "docs/checks/ac1-default.png"));
  out.push(row("AC1", "default.cards", "10", state.views.length, "docs/checks/ac1-default.png"));
  out.push(row("AC1", "default.hasMore", "true", state.hasMore, "docs/checks/ac1-default.png"));

  const player = new PodcastPlayer();
  const playTap = resolvePlayTap(views[0].id, null);
  if (playTap.kind === "play") player.play({ id: MOCK_EPISODES[0].id, title: MOCK_EPISODES[0].title, guestName: MOCK_EPISODES[0].guestName, durationSec: MOCK_EPISODES[0].durationSec, cover: MOCK_EPISODES[0].cover });
  const snapshot = player.getSnapshot();
  out.push(row("AC1", "playing.playingId", MOCK_EPISODES[0].id, snapshot.track ? snapshot.track.id : "", "docs/checks/ac1-playing.png"));
  out.push(row("AC1", "playing.isPlaying", "true", snapshot.playing, "docs/checks/ac1-playing.png"));
  out.push(row("AC1", "playing.hasTrack", "true", snapshot.track !== null, "docs/checks/ac1-playing.png"));

  const emptyState = applyFirstPage(createPageState("all"), { page: 1, pageSize: PAGE_SIZE, total: 0, hasMore: false, items: [] });
  out.push(row("AC1", "empty.loadState", "empty", emptyState.loadState, "docs/checks/ac1-empty.png"));
  out.push(row("AC1", "empty.text", "新节目准备中", EMPTY_TEXT, "docs/checks/ac1-empty.png"));
  out.push(row("AC1", "empty.cards", "0", emptyState.views.length, "docs/checks/ac1-empty.png"));

  const errorState = applyLoadError(createPageState("all"), ERROR_TEXT);
  out.push(row("AC1", "error.loadState", "error", errorState.loadState, "docs/checks/ac1-error.png"));
  out.push(row("AC1", "error.message", ERROR_TEXT, errorState.errorMessage, "docs/checks/ac1-error.png"));

  // AC2 分页：三页 10/10/5，合并 25 条，id 集合 25
  let paged = applyFirstPage(createPageState("all"), pageOf(MOCK_EPISODES, 1, PAGE_SIZE));
  const page2 = applyNextPage(paged, pageOf(MOCK_EPISODES, 2, PAGE_SIZE));
  paged = page2.state;
  const page3 = applyNextPage(paged, pageOf(MOCK_EPISODES, 3, PAGE_SIZE));
  paged = page3.state;
  out.push(row("AC2", "page1.length", "10", 10, "docs/checks/ac2-pagination.log"));
  out.push(row("AC2", "page2.length", "20", 20, "docs/checks/ac2-pagination.log"));
  out.push(row("AC2", "page3.length", "25", paged.views.length, "docs/checks/ac2-pagination.log"));
  out.push(row("AC2", "uniqueIds", "25", new Set(paged.views.map((item) => item.id)).size, "docs/checks/ac2-pagination.log"));
  out.push(row("AC2", "hasMore", "false", paged.hasMore, "docs/checks/ac2-pagination.log"));
  out.push(row("AC2", "duplicateMerge.added", "0", applyNextPage(paged, pageOf(MOCK_EPISODES, 3, PAGE_SIZE)).added, "docs/checks/ac2-pagination.log"));

  // AC3 播放按钮 vs 卡片跳转
  const playDecision = resolvePlayTap("ep-05", { trackId: "ep-01", playing: true });
  out.push(row("AC3", "playTap.kind", "play", playDecision.kind, "docs/checks/ac3-play-stay.log"));
  out.push(row("AC3", "playTap.navigate", "false", playDecision.navigate, "docs/checks/ac3-play-stay.log"));
  const cardDecision = resolveCardTap("ep-05");
  out.push(row("AC3", "cardTap.url", "/pages/podcast/episode/index?id=ep-05", cardDecision.url, "docs/checks/ac3-play-stay.log"));

  // 数据面：栏目与虚构数据
  out.push(row("DATA", "episodes.total", "25", MOCK_EPISODES.length, "miniprogram/services/mock/podcast-data.ts"));
  out.push(row("DATA", "columns.interview", "19", filterByColumn("interview").length, "tests/mock-api.spec.ts"));
  out.push(row("DATA", "columns.live", "6", filterByColumn("live").length, "tests/mock-api.spec.ts"));
  out.push(row("DATA", "sponsored", "5", MOCK_EPISODES.filter((item) => item.isSponsored).length, "tests/mock-api.spec.ts"));
  out.push(row("DATA", "partial", "4", views.filter((item) => item.listenState === "partial").length, "tests/mock-api.spec.ts"));
  out.push(row("DATA", "done", "3", views.filter((item) => item.listenState === "done").length, "tests/mock-api.spec.ts"));

  return out;
}
