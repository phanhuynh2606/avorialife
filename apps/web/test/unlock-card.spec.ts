import { DECOR_CONFIG, FURNITURE, VEHICLES } from "@avoria/game-config";
import { describe, expect, it } from "vitest";
import { unlocksBetween } from "../src/components/UnlockCard";

const labels = (level: number) => unlocksBetween(level - 1, level).items.map((i) => i.label).join("\n");

describe("Thẻ mở khoá khi lên cấp", () => {
  it("báo đồ vườn đúng một lần ở cấp mở", () => {
    const items = unlocksBetween(1, 40).items;
    for (const decor of Object.values(DECOR_CONFIG.items)) {
      if (!decor.unlockLevel) continue;
      const label = `${decor.name} để trang trí vườn`;
      expect(items.filter(i => i.label === label)).toEqual([{ level: decor.unlockLevel, label }]);
    }
  });
  it("báo từng món nội thất đúng cấp", () => {
    for (const piece of FURNITURE.filter(i => i.xu)) {
      expect(labels(piece.level)).toContain(piece.name + " trong Nhà");
      expect(labels(piece.level-1)).not.toContain(piece.name + " trong Nhà");
    }
  });
  it("giới thiệu mọi xe phải mua đúng cấp mở; xe đạp miễn phí chỉ có một dòng", () => {
    for (const v of Object.values(VEHICLES).filter((x) => x.priceXu > 0))
      expect(labels(v.unlockLevel)).toContain(`${v.name} ở `);
    expect(labels(VEHICLES.bicycle!.unlockLevel).match(/xe đạp/gi)).toHaveLength(1);
  });

  it("báo hạt giống mới, Kết hôn và Hợp tác xã; không hứa tính năng chưa làm", () => {
    expect(labels(13)).toContain("Hạt giống Bí Đỏ ở tiệm Chú Sáu");
    expect(labels(8)).not.toContain("Sen Hồ Tây");
    expect(labels(30)).toContain("Kết Hôn");
    expect(labels(35)).toContain("Hợp tác xã");
    expect(unlocksBetween(25, 27).items.map(i => i.label)).toEqual(["Sập gụ trong Nhà → Nội thất", "Tivi cổ trong Nhà → Nội thất"]);
  });
});
