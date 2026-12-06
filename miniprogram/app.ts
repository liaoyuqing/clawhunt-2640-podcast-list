import { globalPlayer } from "./services/player";

App({
  globalData: {
    player: globalPlayer,
    siteName: "会员空间",
  },
  onLaunch() {
    console.info("[podcast] app launch", JSON.stringify({ player: "global" }));
  },
});
