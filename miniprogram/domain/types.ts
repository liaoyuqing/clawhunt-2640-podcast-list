/** 播客栏目与节目的领域类型。字段名与后端 /api/mini/podcast 约定保持一致。 */

export type ColumnId = "all" | "interview" | "live";

export interface PodcastColumn {
  id: ColumnId;
  name: string;
}

export interface PodcastEpisode {
  /** 节目稳定 id，用于去重与播放器定位 */
  id: string;
  title: string;
  /** 嘉宾显示名（前端不展示真实身份信息） */
  guestName: string;
  /** 时长，单位秒 */
  durationSec: number;
  /** 发布日期，ISO 日期字符串 */
  publishedAt: string;
  /** 是否为合作内容 */
  isSponsored: boolean;
  /** 已听进度，单位秒；0 表示未听 */
  progressSec: number;
  /** 封面图片路径 */
  cover: string;
  /** 所属栏目；全部标签由前端聚合，不落库 */
  columnId: Exclude<ColumnId, "all">;
}

export interface EpisodeQuery {
  columnId: ColumnId;
  page: number;
  pageSize: number;
}

export interface EpisodePage {
  page: number;
  pageSize: number;
  total: number;
  hasMore: boolean;
  items: PodcastEpisode[];
}

export interface PlayerTrack {
  id: string;
  title: string;
  guestName: string;
  durationSec: number;
  cover: string;
}

export const COLUMNS: PodcastColumn[] = [
  { id: "all", name: "全部" },
  { id: "interview", name: "对谈" },
  { id: "live", name: "现场版" },
];

export const SPONSORED_LABEL = "合作内容";
export const LISTENED_LABEL = "已听完";
export const EMPTY_TEXT = "新节目准备中";
export const ERROR_TEXT = "加载失败，请检查网络后重试";
