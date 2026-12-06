/** 纯格式化函数：时长 mm:ss、发布日期、嘉宾显示名。全部可单测。 */

function pad2(value: number): string {
  return value < 10 ? "0" + String(value) : String(value);
}

/**
 * 秒转 mm:ss。
 * 边界：负数与非法值按 0 处理；秒向下取整；分钟不封顶（80 分钟为 80:00）。
 */
export function formatDuration(totalSeconds: number): string {
  const safe = Number.isFinite(totalSeconds) ? Math.floor(totalSeconds) : 0;
  const clamped = safe > 0 ? safe : 0;
  const minutes = Math.floor(clamped / 60);
  const seconds = clamped % 60;
  return pad2(minutes) + ":" + pad2(seconds);
}

/**
 * 发布日期统一成 YYYY-MM-DD；带时间的 ISO 串截断到日期；无法识别返回空串，由模板兜底。
 */
export function formatPublishDate(value: string): string {
  if (typeof value !== "string") return "";
  const matched = /^(\d{4})-(\d{2})-(\d{2})/.exec(value.trim());
  if (!matched) return "";
  return matched[1] + "-" + matched[2] + "-" + matched[3];
}

export function formatGuest(name: string): string {
  const trimmed = typeof name === "string" ? name.trim() : "";
  return trimmed ? "嘉宾 · " + trimmed : "嘉宾待定";
}
