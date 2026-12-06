import { PlayerTrack } from "../domain/types";
import { PodcastEpisode } from "../domain/types";

/**
 * 全局播放器服务。
 * 单例持有当前节目与播放状态，页面/组件只订阅快照，不各自维护一份播放态；
 * 因此列表页点「播放」时不需要跳转页面，迷你播放器与卡片动效都由同一份快照驱动。
 */
export interface PlayerSnapshot {
  track: PlayerTrack | null;
  playing: boolean;
  positionSec: number;
}

export type PlayerListener = (snapshot: PlayerSnapshot) => void;

const EMPTY: PlayerSnapshot = { track: null, playing: false, positionSec: 0 };

export class PodcastPlayer {
  private snapshot: PlayerSnapshot = { ...EMPTY };
  private listeners: PlayerListener[] = [];

  getSnapshot(): PlayerSnapshot {
    return this.snapshot;
  }

  subscribe(listener: PlayerListener): () => void {
    this.listeners.push(listener);
    listener(this.snapshot);
    return () => {
      this.listeners = this.listeners.filter((item) => item !== listener);
    };
  }

  private emit(next: PlayerSnapshot): PlayerSnapshot {
    this.snapshot = next;
    this.listeners.slice().forEach((listener) => listener(next));
    return next;
  }

  play(track: PlayerTrack): PlayerSnapshot {
    const same = this.snapshot.track && this.snapshot.track.id === track.id;
    return this.emit({
      track,
      playing: true,
      positionSec: same ? this.snapshot.positionSec : 0,
    });
  }

  toggle(): PlayerSnapshot {
    if (!this.snapshot.track) return this.snapshot;
    return this.emit({ ...this.snapshot, playing: !this.snapshot.playing });
  }

  pause(): PlayerSnapshot {
    if (!this.snapshot.track) return this.snapshot;
    return this.emit({ ...this.snapshot, playing: false });
  }

  seek(positionSec: number): PlayerSnapshot {
    if (!this.snapshot.track) return this.snapshot;
    const duration = this.snapshot.track.durationSec;
    const next = Math.max(0, Math.min(duration, Math.floor(positionSec)));
    return this.emit({ ...this.snapshot, positionSec: next });
  }

  stop(): PlayerSnapshot {
    return this.emit({ ...EMPTY });
  }
}

/** 进程内单例；app.ts 也把它挂在 globalData 上，便于其它页面复用同一实例。 */
export const globalPlayer = new PodcastPlayer();

export function toTrack(episode: PodcastEpisode): PlayerTrack {
  return {
    id: episode.id,
    title: episode.title,
    guestName: episode.guestName,
    durationSec: episode.durationSec,
    cover: episode.cover,
  };
}
