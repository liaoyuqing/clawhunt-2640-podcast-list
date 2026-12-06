import { describe, expect, it } from "vitest";
import { formatDuration, formatGuest, formatPublishDate } from "@/domain/format";

describe("formatDuration", () => {
  it("按 mm:ss 输出并补零", () => {
    expect(formatDuration(0)).toBe("00:00");
    expect(formatDuration(9)).toBe("00:09");
    expect(formatDuration(59)).toBe("00:59");
    expect(formatDuration(60)).toBe("01:00");
    expect(formatDuration(599)).toBe("09:59");
    expect(formatDuration(2538)).toBe("42:18");
  });

  it("分钟不封顶，超过一小时仍按 60:00 起算", () => {
    expect(formatDuration(3599)).toBe("59:59");
    expect(formatDuration(3600)).toBe("60:00");
    expect(formatDuration(4206)).toBe("70:06");
  });

  it("秒向下取整，负数与非法值归零", () => {
    expect(formatDuration(1234.9)).toBe("20:34");
    expect(formatDuration(-5)).toBe("00:00");
    expect(formatDuration(Number.NaN)).toBe("00:00");
    expect(formatDuration(Number.POSITIVE_INFINITY)).toBe("00:00");
  });
});

describe("formatPublishDate", () => {
  it("保留 YYYY-MM-DD，带时间的串截断到日期", () => {
    expect(formatPublishDate("2026-11-28")).toBe("2026-11-28");
    expect(formatPublishDate("2026-11-28T10:20:30Z")).toBe("2026-11-28");
    expect(formatPublishDate(" 2026-01-05 ")).toBe("2026-01-05");
  });

  it("无法识别时返回空串，由模板兜底", () => {
    expect(formatPublishDate("2026/11/28")).toBe("");
    expect(formatPublishDate("")).toBe("");
    expect(formatPublishDate("not-a-date")).toBe("");
  });
});

describe("formatGuest", () => {
  it("拼出「嘉宾 · 名字」并处理空值", () => {
    expect(formatGuest("林知远")).toBe("嘉宾 · 林知远");
    expect(formatGuest("  程亦舟 ")).toBe("嘉宾 · 程亦舟");
    expect(formatGuest("")).toBe("嘉宾待定");
    expect(formatGuest("   ")).toBe("嘉宾待定");
  });
});
