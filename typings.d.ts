/// <reference types="miniprogram-api-typings" />

interface IAppOption {
  globalData: {
    player: import("./miniprogram/services/player").PodcastPlayer;
    siteName: string;
  };
}
