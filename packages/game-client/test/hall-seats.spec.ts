import { describe, expect, it } from "vitest";
import { INTERIORS, type GameHallDef } from "@avoria/game-config";
import type { TableSummary } from "@avoria/contracts";
import { hallSeatOf, setHallSeats, TABLE_SEATS } from "../src/interior/hall-seats";

const hall = INTERIORS.khu_tro_choi as GameHallDef;
const live = (slot: number, players: (string | null)[], status: TableSummary["status"] = "playing"): TableSummary => ({
  id: String(slot), code: "AAAAA", game: hall.tables[slot]!.game, economy: "free_chips", stake: 0,
  seats: players.length, filled: players.filter(Boolean).length, status, rules: null, spot: { room: 1, slot }, players,
});

describe("hall-seats", () => {
  it("người ngồi đúng ghế quanh bàn, quay mặt vào tâm bàn", () => {
    setHallSeats(hall.tables, [live(4, ["a", null, "c"])]);
    const t = hall.tables[4]!;
    const a = hallSeatOf("a")!;
    // quay mặt (sin yaw, cos yaw) về phía tâm bàn
    const toCenter = Math.atan2(t.x - a.x, t.y - a.z);
    expect(Math.cos(a.yaw - toCenter)).toBeCloseTo(1);
    expect(hallSeatOf("c")).toBeDefined();
    expect(hallSeatOf("b")).toBeUndefined();
  });

  it("ghế vượt số ghế 3D, bàn đã xong hoặc rời phòng thì đứng", () => {
    const n = TABLE_SEATS[hall.tables[4]!.kind];
    setHallSeats(hall.tables, [live(4, [...Array(n).fill(null), "x"]), live(5, ["y"], "ended")]);
    expect(hallSeatOf("x")).toBeUndefined();
    expect(hallSeatOf("y")).toBeUndefined();
    setHallSeats(hall.tables, [live(4, ["a"])]);
    setHallSeats([], []);
    expect(hallSeatOf("a")).toBeUndefined();
  });
});
