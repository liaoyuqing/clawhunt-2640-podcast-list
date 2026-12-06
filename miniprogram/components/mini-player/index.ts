import { formatDuration } from "../../domain/format";
import { globalPlayer, PlayerSnapshot } from "../../services/player";

Component({
  data: {
    track: null as null | PlayerSnapshot["track"],
    playing: false,
    stateText: "已暂停",
    positionText: "00:00",
    durationText: "00:00",
  },
  lifetimes: {
    attached() {
      const player = globalPlayer;
      (this as unknown as { unsubscribe: () => void }).unsubscribe = player.subscribe((snapshot) => {
        this.setData({
          track: snapshot.track,
          playing: snapshot.playing,
          stateText: snapshot.playing ? "正在播放" : "已暂停",
          positionText: formatDuration(snapshot.positionSec),
          durationText: formatDuration(snapshot.track ? snapshot.track.durationSec : 0),
        });
      });
    },
    detached() {
      const unsubscribe = (this as unknown as { unsubscribe?: () => void }).unsubscribe;
      if (unsubscribe) unsubscribe();
    },
  },
  methods: {
    onToggle() {
      globalPlayer.toggle();
      console.info("[podcast] mini player toggle", JSON.stringify({ playing: globalPlayer.getSnapshot().playing }));
    },
  },
});
