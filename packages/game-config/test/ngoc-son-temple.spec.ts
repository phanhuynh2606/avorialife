import { describe, expect, it } from "vitest";
import {
  NGOC_SON,
  NGOC_SON_PLAQUE,
  NGOC_SON_TEMPLE,
  NGOC_SON_TEMPLE_AT,
  TEMPLE_BLESSINGS,
  fromHanoiWorld,
  isWalkable,
  nearNgocSonTemple,
  toHanoiWorld,
} from "../src";

describe("UPG-09 · Đền Ngọc Sơn", () => {
  it("bia thuyết minh 4–6 câu, đúng sử liệu, không thêm năm nào khác", () => {
    expect(NGOC_SON_PLAQUE.length).toBeGreaterThanOrEqual(4);
    expect(NGOC_SON_PLAQUE.length).toBeLessThanOrEqual(6);
    for (const sentence of NGOC_SON_PLAQUE)
      expect(sentence).toMatch(/^\p{Lu}.+\.$/u);
    const text = NGOC_SON_PLAQUE.join(" ");
    for (const fact of [
      "đảo Ngọc",
      "hồ Hoàn Kiếm",
      "Văn Xương Đế Quân",
      "Đức Thánh Trần",
      "Trần Hưng Đạo",
      "1865",
      "Nguyễn Văn Siêu",
      "Tháp Bút",
      "Đài Nghiên",
      "cầu Thê Húc",
      "sơn đỏ",
    ]) {
      expect(text, fact).toContain(fact);
    }
    expect(text.match(/\b\d{4}\b/g)).toEqual(["1865"]);
  });

  it("20 câu tục ngữ, ca dao khích lệ, không trùng, có câu mẫu", () => {
    expect(TEMPLE_BLESSINGS).toHaveLength(20);
    expect(new Set(TEMPLE_BLESSINGS).size).toBe(20);
    for (const sentence of TEMPLE_BLESSINGS)
      expect(sentence).toMatch(/^\p{Lu}.+\.$/u);
    expect(TEMPLE_BLESSINGS).toContain("Có công mài sắt, có ngày nên kim.");
    expect(NGOC_SON_TEMPLE).toMatchObject({
      radius: 18,
      bellCooldownSeconds: 15,
      blessingEnergy: 10,
    });
  });

  it("vùng tương tác tính bằng tọa độ thế giới, bán kính 18 m quanh tâm đền", () => {
    expect(NGOC_SON_TEMPLE_AT).toEqual(toHanoiWorld(NGOC_SON));
    expect(nearNgocSonTemple(NGOC_SON_TEMPLE_AT)).toBe(true);
    expect(
      nearNgocSonTemple({
        x: NGOC_SON_TEMPLE_AT.x + 18,
        y: NGOC_SON_TEMPLE_AT.y,
      }),
    ).toBe(true);
    expect(
      nearNgocSonTemple({
        x: NGOC_SON_TEMPLE_AT.x + 18.5,
        y: NGOC_SON_TEMPLE_AT.y,
      }),
    ).toBe(false);
    // NGOC_SON nằm trong hệ bản đồ (3D); presence của người chơi là tọa độ thế giới
    expect(nearNgocSonTemple(NGOC_SON)).toBe(false);
    expect(fromHanoiWorld(NGOC_SON_TEMPLE_AT)).toEqual({
      x: NGOC_SON.x,
      y: NGOC_SON.y,
    });
  });

  it("sân trước cổng đền và lối đi hai bên vẫn là chỗ đứng được trong vùng tương tác", () => {
    for (const spot of [
      { x: 144, y: -263.5 },
      { x: 133.5, y: -275 },
      { x: 154.5, y: -275 },
    ]) {
      const at = toHanoiWorld(spot);
      expect(isWalkable(at), JSON.stringify(spot)).toBe(true);
      expect(nearNgocSonTemple(at), JSON.stringify(spot)).toBe(true);
    }
  });
});
