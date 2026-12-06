/** 收听进度归约：未听 / 听了一部分 / 已听完，并给出进度条百分比。 */

export type ListenState = "none" | "partial" | "done";

export function resolveListenState(progressSec: number, durationSec: number): ListenState {
  const progress = Number.isFinite(progressSec) ? progressSec : 0;
  const duration = Number.isFinite(durationSec) ? durationSec : 0;
  if (duration <= 0) return progress > 0 ? "done" : "none";
  if (progress <= 0) return "none";
  if (progress >= duration) return "done";
  return "partial";
}

/**
 * 进度条百分比，取整并夹在 1..99 之间（已听完由「已听完」标签表达，不显示进度条）。
 * 未听返回 0；部分收听至少 1%，避免细进度条不可见。
 */
export function resolveProgressPercent(progressSec: number, durationSec: number): number {
  const state = resolveListenState(progressSec, durationSec);
  if (state !== "partial") return 0;
  const raw = Math.round((progressSec / durationSec) * 100);
  return Math.min(99, Math.max(1, raw));
}
