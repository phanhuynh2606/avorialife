import { describe, expect, it } from "vitest";
import { shipperWeekWindow } from "../src";
import {
  betterNameBadge,
  getGameWeekWindow,
  nameBadgeStyle,
  WEEKLY_BADGE_BOARDS,
  WEEKLY_BOARDS,
  WEEKLY_BOARD_PLACES,
  WEEKLY_BOARD_STYLES,
} from "../src";

describe("BXH tuần cá nhân (UPG-04)", () => {
  it("cùng cửa sổ tuần với Vua Shipper: 00:00 thứ Hai giờ VN", () => {
    const sunday = new Date("2026-12-20T16:59:59Z");
    const monday = new Date("2026-12-20T17:00:00Z");
    const before = getGameWeekWindow(sunday);
    const after = getGameWeekWindow(monday);
    expect(before.start.toISOString()).toBe("2026-12-13T17:00:00.000Z");
    expect(after.start.toISOString()).toBe("2026-12-20T17:00:00.000Z");
    expect(after.end.toISOString()).toBe("2026-12-27T17:00:00.000Z");
    expect(after.previous).toEqual(before.start);
    expect(before.end).toEqual(after.start);
    expect(getGameWeekWindow(monday)).toEqual(shipperWeekWindow(monday));
  });

  it("mỗi bảng có tên, nhãn huy hiệu và đơn vị điểm; thứ tự ưu tiên đưa Vua Shipper lên trước", () => {
    expect(Object.keys(WEEKLY_BOARD_STYLES)).toEqual(
      Object.values(WEEKLY_BOARDS),
    );
    expect(Object.values(WEEKLY_BADGE_BOARDS)).toEqual([
      "shipper",
      ...Object.values(WEEKLY_BOARDS),
    ]);
    expect(WEEKLY_BOARD_PLACES).toBe(10);
  });

  it("một người một huy hiệu: hạng cao hơn thắng; cùng hạng thì Vua Shipper > Nông dân > Cung Giải Trí", () => {
    const shipper = { board: "shipper", rank: 5 };
    expect(betterNameBadge(shipper, { board: "farmer", rank: 5 })).toEqual(
      shipper,
    );
    expect(betterNameBadge(shipper, { board: "arcade", rank: 3 })).toEqual({
      board: "arcade",
      rank: 3,
    });
    expect(betterNameBadge(shipper, { board: "farmer", rank: 9 })).toEqual(
      shipper,
    );
    expect(
      betterNameBadge(
        { board: "arcade", rank: 2 },
        { board: "farmer", rank: 2 },
      ),
    ).toEqual({ board: "farmer", rank: 2 });
    expect(betterNameBadge(shipper, null)).toEqual(shipper);
  });

  it("chữ huy hiệu trên bảng tên theo khuôn Vua Shipper, không dùng emoji", () => {
    expect(nameBadgeStyle({ board: "shipper", rank: 2 })).toEqual({
      text: "Vua Shipper #2",
      color: "#ffd45a",
    });
    expect(nameBadgeStyle({ board: "farmer", rank: 3 })).toEqual({
      text: "Top 3 Nông dân",
      color: WEEKLY_BOARD_STYLES.farmer.color,
    });
    expect(nameBadgeStyle({ board: "arcade", rank: 1 }).text).toBe(
      "Top 1 Cung Giải Trí",
    );
  });
});
