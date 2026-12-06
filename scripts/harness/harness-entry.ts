import { buildEpisodeViews } from "../../miniprogram/domain/episode-view";
import { COLUMNS } from "../../miniprogram/domain/types";
import { MOCK_EPISODES } from "../../miniprogram/services/mock/podcast-data";
import { formatDuration } from "../../miniprogram/domain/format";

export interface HarnessPayload {
  view: Record<string, unknown>;
}

export type HarnessScenario = "default" | "playing";

export function harness(scenario: HarnessScenario = "default"): HarnessPayload {
  const episodes = MOCK_EPISODES.slice(0, 10);
  const views = buildEpisodeViews(episodes);
  const playing = scenario === "playing" && episodes.length > 0;
  return {
    view: {
      loadState: "ready",
      columns: COLUMNS,
      activeColumnId: "all",
      views,
      total: 25,
      hasMore: true,
      loadingMore: false,
      playingId: playing ? episodes[0].id : "",
      isPlaying: playing,
      hasTrack: playing,
      errorMessage: "",
      loadMoreError: "",
      skeletonRows: [1, 2, 3],
      track: playing
        ? {
            id: episodes[0].id,
            title: episodes[0].title,
            guestName: episodes[0].guestName,
            durationSec: episodes[0].durationSec,
            cover: episodes[0].cover,
          }
        : null,
      stateText: playing ? "正在播放" : "已暂停",
      positionText: formatDuration(0),
      durationText: formatDuration(playing ? episodes[0].durationSec : 0),
    },
  };
}
