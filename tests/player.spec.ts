import { describe, expect, it, vi } from "vitest";
import { PodcastPlayer, toTrack } from "@/services/player";
import { MOCK_EPISODES } from "@/services/mock/podcast-data";

const first = MOCK_EPISODES[0];
const second = MOCK_EPISODES[1];

describe("全局播放器服务", () => {
  it("初始没有节目，订阅时立刻收到一次快照", () => {
    const player = new PodcastPlayer();
    const listener = vi.fn();
    player.subscribe(listener);
    expect(listener).toHaveBeenCalledTimes(1);
    expect(listener.mock.calls[0][0]).toEqual({ track: null, playing: false, positionSec: 0 });
  });

  it("play 写入曲目并进入播放态，列表页无需跳转", () => {
    const player = new PodcastPlayer();
    const snapshot = player.play(toTrack(first));
    expect(snapshot.playing).toBe(true);
    expect(snapshot.track?.id).toBe(first.id);
    expect(snapshot.track?.title).toBe(first.title);
    expect(snapshot.track?.durationSec).toBe(first.durationSec);
    expect(player.getSnapshot().playing).toBe(true);
  });

  it("toggle 在同一条节目上暂停/继续，不会清空曲目", () => {
    const player = new PodcastPlayer();
    player.play(toTrack(first));
    expect(player.toggle().playing).toBe(false);
    expect(player.getSnapshot().track?.id).toBe(first.id);
    expect(player.toggle().playing).toBe(true);
  });

  it("播放中打开另一条节目会重置进度并替换曲目", () => {
    const player = new PodcastPlayer();
    player.play(toTrack(first));
    player.seek(120);
    expect(player.getSnapshot().positionSec).toBe(120);
    const next = player.play(toTrack(second));
    expect(next.track?.id).toBe(second.id);
    expect(next.positionSec).toBe(0);
    expect(next.playing).toBe(true);
  });

  it("seek 夹在 0..时长之间，stop 清空", () => {
    const player = new PodcastPlayer();
    player.play(toTrack(first));
    expect(player.seek(-10).positionSec).toBe(0);
    expect(player.seek(first.durationSec + 500).positionSec).toBe(first.durationSec);
    expect(player.stop()).toEqual({ track: null, playing: false, positionSec: 0 });
  });

  it("取消订阅后不再收到通知", () => {
    const player = new PodcastPlayer();
    const listener = vi.fn();
    const unsubscribe = player.subscribe(listener);
    unsubscribe();
    player.play(toTrack(first));
    expect(listener).toHaveBeenCalledTimes(1);
  });
});
