import { PodcastEpisode } from "./types";

export const EPISODE_PAGE = "/pages/podcast/episode/index";

export function buildEpisodeUrl(id: string): string {
  return EPISODE_PAGE + "?id=" + encodeURIComponent(id);
}

export interface PlayerCursor {
  trackId: string;
  playing: boolean;
}

/** 播放按钮的点击语义：同一条节目在播/暂停时是切换，否则从头播这一条。 */
export type PlayTapKind = "play" | "toggle";

export interface PlayTap {
  kind: PlayTapKind;
  trackId: string;
  /** 播放按钮永远不产生跳转 */
  navigate: false;
}

export function resolvePlayTap(episodeId: string, cursor: PlayerCursor | null): PlayTap {
  if (cursor && cursor.trackId === episodeId) {
    return { kind: "toggle", trackId: episodeId, navigate: false };
  }
  return { kind: "play", trackId: episodeId, navigate: false };
}

/** 卡片其余区域的点击语义：进入节目页。 */
export interface CardTap {
  kind: "navigate";
  url: string;
}

export function resolveCardTap(episodeId: string): CardTap {
  return { kind: "navigate", url: buildEpisodeUrl(episodeId) };
}

export function findEpisode<T extends PodcastEpisode>(list: T[], id: string): T | undefined {
  return list.filter((item) => item.id === id)[0];
}
