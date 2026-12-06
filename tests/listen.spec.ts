import { describe, expect, it } from "vitest";
import { resolveListenState, resolveProgressPercent } from "@/domain/listen";

describe("resolveListenState", () => {
  it("未听、部分收听、已听完三态", () => {
    expect(resolveListenState(0, 3115)).toBe("none");
    expect(resolveListenState(1, 3115)).toBe("partial");
    expect(resolveListenState(980, 3115)).toBe("partial");
    expect(resolveListenState(3114, 3115)).toBe("partial");
    expect(resolveListenState(3115, 3115)).toBe("done");
  });

  it("进度超过时长按已听完处理，时长非法时不崩", () => {
    expect(resolveListenState(9999, 3115)).toBe("done");
    expect(resolveListenState(0, 0)).toBe("none");
    expect(resolveListenState(10, 0)).toBe("done");
    expect(resolveListenState(Number.NaN, 100)).toBe("none");
  });
});

describe("resolveProgressPercent", () => {
  it("部分收听给出 1..99 的整数百分比", () => {
    expect(resolveProgressPercent(980, 3115)).toBe(31);
    expect(resolveProgressPercent(1320, 2740)).toBe(48);
  });

  it("极小进度至少 1%，接近听完封顶 99%", () => {
    expect(resolveProgressPercent(1, 3600)).toBe(1);
    expect(resolveProgressPercent(3599, 3600)).toBe(99);
  });

  it("未听与已听完不显示进度条", () => {
    expect(resolveProgressPercent(0, 3600)).toBe(0);
    expect(resolveProgressPercent(3600, 3600)).toBe(0);
  });
});
