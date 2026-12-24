import { describe, expect, it } from "vitest";
import { cameraViewForFrame, frameForWardrobe, SALON_TABS, TAILOR_TABS } from "../src/components/wardrobe/focus";

describe("wardrobe camera focus & shop tabs", () => {
  it("tách Tóc khỏi Tiệm May Chị Lan và chỉ hiện Tóc ở Tiệm Gội Đầu Chị Ngân", () => {
    expect(TAILOR_TABS).not.toContain("hair");
    expect(TAILOR_TABS).toContain("preset");
    expect(TAILOR_TABS).toContain("top");
    expect(TAILOR_TABS).toContain("bottom");
    expect(TAILOR_TABS).toContain("shoes");
    expect(TAILOR_TABS).toContain("accessory");
    expect(SALON_TABS).toEqual(["hair"]);
  });

  it("chọn đúng góc máy ảnh theo từng loại trang phục và phụ kiện", () => {
    expect(frameForWardrobe("hair")).toBe("head");
    expect(frameForWardrobe("top")).toBe("chest");
    expect(frameForWardrobe("bottom")).toBe("legs");
    expect(frameForWardrobe("shoes")).toBe("feet");
    expect(frameForWardrobe("preset")).toBe("full");
    expect(frameForWardrobe("dress")).toBe("full");

    expect(frameForWardrobe("accessory", "bracelet-jade")).toBe("bracelet");
    expect(frameForWardrobe("accessory", "watch-classic")).toBe("watch");
    expect(frameForWardrobe("accessory", "wings-angel")).toBe("back");
    expect(frameForWardrobe("accessory", "bag-backpack")).toBe("back");
    expect(frameForWardrobe("accessory", "earrings-dew")).toBe("ear");
    expect(frameForWardrobe("accessory", "scarf-knit")).toBe("chest");
    expect(frameForWardrobe("accessory", "glasses-luna")).toBe("head");
  });

  it("đặt tọa độ camera cận đúng vị trí đầu, cổ tay trái/phải và sau lưng", () => {
    const [, headEyeY, , , headTargetY] = cameraViewForFrame("head");
    const [braceletEyeX, , , braceletTargetX] = cameraViewForFrame("bracelet");
    const [watchEyeX, , , watchTargetX] = cameraViewForFrame("watch");
    const [, , backEyeZ] = cameraViewForFrame("back");
    const [, , , , feetTargetY] = cameraViewForFrame("feet");

    expect(headTargetY).toBeGreaterThan(1.4);
    expect(headEyeY).toBeGreaterThan(1.4);
    expect(braceletTargetX).toBeLessThan(0);
    expect(braceletEyeX).toBeLessThan(braceletTargetX);
    expect(watchTargetX).toBeGreaterThan(0);
    expect(watchEyeX).toBeGreaterThan(watchTargetX);
    expect(backEyeZ).toBeLessThan(0);
    expect(feetTargetY).toBeLessThan(0.3);
  });
});
