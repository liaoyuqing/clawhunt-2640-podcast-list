import { buildEpisodeView, EpisodeView } from "../../../domain/episode-view";
import { resolvePlayTap } from "../../../domain/navigation";
import { EMPTY_TEXT, PodcastEpisode } from "../../../domain/types";
import { MOCK_EPISODES } from "../../../services/mock/podcast-data";
import { globalPlayer, PlayerSnapshot, toTrack } from "../../../services/player";

interface IEpisodeData {
  found: boolean;
  view: EpisodeView | null;
  playing: boolean;
  hasTrack: boolean;
  emptyText: string;
  highlights: string[];
}

interface IEpisodeCustom {
  episode: PodcastEpisode | null;
  unsubscribePlayer: (() => void) | null;
  onPlayTap: () => void;
  onBackToList: () => void;
}

function findEpisode(id: string): PodcastEpisode | null {
  for (const item of MOCK_EPISODES) {
    if (item.id === id) return item;
  }
  return null;
}

Page<IEpisodeData, IEpisodeCustom>({
  data: {
    found: false,
    view: null,
    playing: false,
    hasTrack: false,
    emptyText: EMPTY_TEXT,
    highlights: [],
  },

  episode: null,
  unsubscribePlayer: null,

  onLoad(query: Record<string, string | undefined>) {
    const id = String(query.id || "");
    this.episode = findEpisode(id);
    if (!this.episode) {
      this.setData({ found: false });
      return;
    }
    this.setData({
      found: true,
      view: buildEpisodeView(this.episode),
      highlights: [
        "嘉宾在会员空间平台一线负责增长与运营，本期只谈真实发生过的取舍。",
        "对谈部分保留现场问答，涉及的具体企业与数字均为虚构示例。",
      ],
    });
    this.unsubscribePlayer = globalPlayer.subscribe((snapshot: PlayerSnapshot) => {
      const track = snapshot.track;
      this.setData({
        playing: track !== null && track.id === id && snapshot.playing,
        hasTrack: track !== null,
      });
    });
  },

  onUnload() {
    if (this.unsubscribePlayer) this.unsubscribePlayer();
  },

  onPlayTap() {
    if (!this.episode) return;
    const snapshot = globalPlayer.getSnapshot();
    const cursor = snapshot.track ? { trackId: snapshot.track.id, playing: snapshot.playing } : null;
    const decision = resolvePlayTap(this.episode.id, cursor);
    if (decision.kind === "play") globalPlayer.play(toTrack(this.episode));
    else globalPlayer.toggle();
    console.info("[podcast] episode play", JSON.stringify({ id: this.episode.id, action: decision.kind }));
  },

  onBackToList() {
    wx.navigateBack({
      fail: () => wx.reLaunch({ url: "/pages/podcast/index" }),
    });
  },
});
