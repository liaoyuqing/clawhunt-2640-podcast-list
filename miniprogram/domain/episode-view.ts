import { formatDuration, formatGuest, formatPublishDate } from "./format";
import { ListenState, resolveListenState, resolveProgressPercent } from "./listen";
import { LISTENED_LABEL, PodcastEpisode, SPONSORED_LABEL } from "./types";

/** 卡片视图模型：WXML 只消费这里算好的字段，不在模板里做判断。 */
export interface EpisodeView {
  id: string;
  title: string;
  guestText: string;
  durationText: string;
  dateText: string;
  isSponsored: boolean;
  sponsoredText: string;
  listenState: ListenState;
  progressPercent: number;
  listenedText: string;
  cover: string;
}

export function buildEpisodeView(episode: PodcastEpisode): EpisodeView {
  const listenState = resolveListenState(episode.progressSec, episode.durationSec);
  return {
    id: episode.id,
    title: episode.title,
    guestText: formatGuest(episode.guestName),
    durationText: formatDuration(episode.durationSec),
    dateText: formatPublishDate(episode.publishedAt),
    isSponsored: episode.isSponsored === true,
    sponsoredText: SPONSORED_LABEL,
    listenState,
    progressPercent: resolveProgressPercent(episode.progressSec, episode.durationSec),
    listenedText: LISTENED_LABEL,
    cover: episode.cover,
  };
}

export function buildEpisodeViews(episodes: PodcastEpisode[]): EpisodeView[] {
  return episodes.map(buildEpisodeView);
}
