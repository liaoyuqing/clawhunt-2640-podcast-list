import { canLoadMore, applyFirstPage, applyLoadError, applyLoadMoreError, applyNextPage, beginLoadMore, createPageState, PAGE_SIZE, PodcastPageState, switchColumn } from "../../domain/podcast-page";
import { resolveCardTap, resolvePlayTap, findEpisode } from "../../domain/navigation";
import { COLUMNS, ColumnId, ERROR_TEXT, PodcastColumn } from "../../domain/types";
import { createMockPodcastApi, MockMode, PodcastApi } from "../../services/podcast-api";
import { globalPlayer, PlayerSnapshot, PodcastPlayer, toTrack } from "../../services/player";

interface IPodcastData {
  loadState: string;
  columns: PodcastColumn[];
  activeColumnId: string;
  views: ReturnType<typeof buildViews>;
  total: number;
  hasMore: boolean;
  loadingMore: boolean;
  playingId: string;
  isPlaying: boolean;
  hasTrack: boolean;
  errorMessage: string;
  loadMoreError: string;
  skeletonRows: number[];
}

interface IPodcastCustom {
  api: PodcastApi;
  player: PodcastPlayer;
  mode: MockMode;
  state: PodcastPageState;
  unsubscribePlayer: (() => void) | null;
  autoPlayOnce: boolean;
  progressTicker: ReturnType<typeof setInterval> | null;
  loadColumns: () => Promise<void>;
  loadFirstPage: () => Promise<void>;
  loadNextPage: () => Promise<void>;
  applyState: (next: PodcastPageState) => void;
  syncPlayer: (snapshot: PlayerSnapshot) => void;
  playEpisode: (episodeId: string) => void;
  startProgressTicker: () => void;
  stopProgressTicker: () => void;
  onColumnTap: (event: WechatMiniprogram.TouchEvent) => void;
  onPlayTap: (event: WechatMiniprogram.TouchEvent) => void;
  onCardTap: (event: WechatMiniprogram.TouchEvent) => void;
  onSubscribeTap: () => void;
  onRetryTap: () => void;
  onRefreshTap: () => void;
  onRetryMoreTap: () => void;
}

function buildViews(list: PodcastPageState["views"]) {
  return list;
}

const MODES: Record<string, MockMode> = {
  "": "default",
  default: "default",
  playing: "default",
  empty: "empty",
  error: "error",
  slow: "slow",
};

function currentRoute(): string {
  const pages = getCurrentPages();
  const top = pages[pages.length - 1] as unknown as { route?: string };
  return (top && top.route) || "pages/podcast/index";
}

Page<IPodcastData, IPodcastCustom>({
  data: {
    loadState: "skeleton",
    columns: COLUMNS,
    activeColumnId: "all",
    views: [],
    total: 0,
    hasMore: true,
    loadingMore: false,
    playingId: "",
    isPlaying: false,
    hasTrack: false,
    errorMessage: "",
    loadMoreError: "",
    skeletonRows: [1, 2, 3],
  },

  api: createMockPodcastApi(),
  player: globalPlayer,
  mode: "default",
  state: createPageState("all"),
  unsubscribePlayer: null,
  autoPlayOnce: false,
  progressTicker: null,

  onLoad(query: Record<string, string | undefined>) {
    const requested = String(query.state || "");
    this.mode = MODES[requested] || "default";
    this.autoPlayOnce = requested === "playing";
    this.api = createMockPodcastApi({
      mode: this.mode,
      latencyMs: this.mode === "slow" ? 8000 : 120,
    });
    this.state = createPageState("all");
    this.unsubscribePlayer = this.player.subscribe((snapshot) => this.syncPlayer(snapshot));
    console.info("[podcast] page load", JSON.stringify({ route: currentRoute(), mode: this.mode }));
    void this.loadColumns();
    void this.loadFirstPage();
  },

  onShow() {
    this.syncPlayer(this.player.getSnapshot());
  },

  onUnload() {
    if (this.unsubscribePlayer) this.unsubscribePlayer();
    this.unsubscribePlayer = null;
    this.stopProgressTicker();
  },

  onPullDownRefresh() {
    void this.loadFirstPage().then(() => {
      wx.stopPullDownRefresh();
    });
  },

  onReachBottom() {
    void this.loadNextPage();
  },

  applyState(next: PodcastPageState) {
    this.state = next;
    this.setData({
      loadState: next.loadState,
      activeColumnId: next.columnId,
      views: next.views,
      total: next.total,
      hasMore: next.hasMore,
      loadingMore: next.loadingMore,
      errorMessage: next.errorMessage,
      loadMoreError: next.loadMoreError,
    });
  },

  syncPlayer(snapshot: PlayerSnapshot) {
    const active = snapshot.track && snapshot.playing ? snapshot.track.id : "";
    this.setData({
      playingId: active,
      isPlaying: snapshot.playing === true,
      hasTrack: snapshot.track !== null,
    });
  },

  async loadColumns() {
    try {
      const columns = await this.api.fetchColumns();
      if (columns.length) this.setData({ columns });
    } catch (error) {
      console.warn("[podcast] columns fallback", String(error));
    }
  },

  async loadFirstPage() {
    this.applyState(createPageState(this.state.columnId));
    try {
      const result = await this.api.fetchEpisodes({
        columnId: this.state.columnId,
        page: 1,
        pageSize: PAGE_SIZE,
      });
      this.state = applyFirstPage(this.state, result);
      this.applyState(this.state);
      console.info("[podcast] page loaded", JSON.stringify({
        column: this.state.columnId,
        page: this.state.page,
        length: this.state.episodes.length,
        uniqueIds: new Set(this.state.episodes.map((item) => item.id)).size,
        total: this.state.total,
      }));
      if (this.autoPlayOnce && this.state.views.length) {
        this.autoPlayOnce = false;
        this.playEpisode(this.state.views[0].id);
      }
    } catch (error) {
      this.state = applyLoadError(this.state, ERROR_TEXT);
      this.applyState(this.state);
      console.error("[podcast] first page failed", String(error));
    }
  },

  async loadNextPage() {
    if (!canLoadMore(this.state)) return;
    this.state = beginLoadMore(this.state);
    this.applyState(this.state);
    try {
      const result = await this.api.fetchEpisodes({
        columnId: this.state.columnId,
        page: this.state.page + 1,
        pageSize: PAGE_SIZE,
      });
      const outcome = applyNextPage(this.state, result);
      this.state = outcome.state;
      this.applyState(this.state);
      console.info("[podcast] page loaded", JSON.stringify({
        column: this.state.columnId,
        page: this.state.page,
        added: outcome.added,
        duplicated: outcome.duplicated,
        length: this.state.episodes.length,
        uniqueIds: new Set(this.state.episodes.map((item) => item.id)).size,
        total: this.state.total,
        hasMore: this.state.hasMore,
      }));
    } catch (error) {
      this.state = applyLoadMoreError(this.state, "加载更多失败");
      this.applyState(this.state);
      console.error("[podcast] load more failed", String(error));
    }
  },

  playEpisode(episodeId: string) {
    const episode = findEpisode(this.state.episodes, episodeId);
    if (!episode) return;
    const snapshot = this.player.getSnapshot();
    const cursor = snapshot.track ? { trackId: snapshot.track.id, playing: snapshot.playing } : null;
    const decision = resolvePlayTap(episodeId, cursor);
    if (decision.kind === "play") {
      this.player.play(toTrack(episode));
    } else {
      this.player.toggle();
    }
    console.info("[podcast] play tap", JSON.stringify({
      event: "play_tap",
      route: currentRoute(),
      trackId: episodeId,
      action: decision.kind,
      navigated: false,
      stayOnList: true,
    }));
  },

  onColumnTap(event: WechatMiniprogram.TouchEvent) {
    const id = String(event.currentTarget.dataset.id || "all") as ColumnId;
    if (id === this.state.columnId) return;
    console.info("[podcast] column switch", JSON.stringify({ from: this.state.columnId, to: id }));
    this.state = switchColumn(this.state, id);
    this.applyState(this.state);
    void this.loadFirstPage();
  },

  onPlayTap(event: WechatMiniprogram.TouchEvent) {
    const id = String(event.currentTarget.dataset.id || "");
    this.playEpisode(id);
    if (this.player.getSnapshot().playing) this.startProgressTicker();
  },

  onCardTap(event: WechatMiniprogram.TouchEvent) {
    const id = String(event.currentTarget.dataset.id || "");
    const tap = resolveCardTap(id);
    console.info("[podcast] card tap", JSON.stringify({ event: "card_tap", url: tap.url, route: currentRoute() }));
    wx.navigateTo({
      url: tap.url,
      fail: (error: WechatMiniprogram.GeneralCallbackResult) => {
        console.error("[podcast] navigate failed", error.errMsg || "");
      },
    });
  },

  onSubscribeTap() {
    wx.showToast({ title: "订阅功能即将上线", icon: "none" });
    console.info("[podcast] subscribe placeholder", JSON.stringify({ action: "subscribe_placeholder" }));
  },

  onRetryTap() {
    console.info("[podcast] retry", JSON.stringify({ column: this.state.columnId }));
    void this.loadFirstPage();
  },

  onRefreshTap() {
    void this.loadFirstPage();
  },

  onRetryMoreTap() {
    void this.loadNextPage();
  },

  /**
   * Mock 播放器没有音频上下文，无法自己推进 positionSec；
   * 用户点播放后由列表页每 1s 叠加 1s，迷你播放器的进度才会真实走动。
   * 仅用户点播放时启动，联调用的 state=playing 自动首播不启动，保持既有截图语义。
   */
  startProgressTicker() {
    if (this.progressTicker !== null) return;
    this.progressTicker = setInterval(() => {
      const snapshot = this.player.getSnapshot();
      if (!snapshot.playing || !snapshot.track) return;
      const next = Math.min(snapshot.track.durationSec, snapshot.positionSec + 1);
      this.player.seek(next);
    }, 1000);
  },

  stopProgressTicker() {
    if (this.progressTicker === null) return;
    clearInterval(this.progressTicker);
    this.progressTicker = null;
  },

  onShareAppMessage() {
    return {
      title: "创始人播客 · 会员空间",
      path: "/pages/podcast/index",
    };
  },
});
