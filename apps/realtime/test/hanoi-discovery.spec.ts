import {
  HANOI_DISCOVERIES,
  SPAWN_POINT,
  findCityNavigationRoute,
  hasReachedCityNavigationTarget,
  isWalkable,
} from "@avoria/game-config";
import { expect, it, vi } from "vitest";
import type { SocketData } from "../src/socket-auth";
import { createVisitChecks } from "../src/zone/visits";

it("các dấu có mã riêng và vùng ghi nhận không chồng nhau", () => {
  expect(new Set(HANOI_DISCOVERIES.map(({ code }) => code)).size).toBe(
    HANOI_DISCOVERIES.length,
  );
  for (const [i, a] of HANOI_DISCOVERIES.entries()) {
    for (const b of HANOI_DISCOVERIES.slice(i + 1)) {
      expect(
        Math.hypot(a.at.x - b.at.x, a.at.y - b.at.y),
        a.name + " / " + b.name,
      ).toBeGreaterThan(a.radius + b.radius);
    }
  }
});

it.each(HANOI_DISCOVERIES)(
  "chỉ đường và ghi dấu $name từ vị trí server",
  async (stop) => {
    expect(isWalkable(stop.at)).toBe(true);
    const route = findCityNavigationRoute(
      SPAWN_POINT,
      stop.at,
      false,
      stop.code,
    );
    expect(route.length).toBeGreaterThan(1);
    expect(hasReachedCityNavigationTarget(route.at(-1)!, stop)).toBe(true);
    const data: SocketData = {
      accountId: "account",
      playerId: "owner",
      username: "tester",
      zoneId: stop.zoneId,
      pos: stop.at,
      fuelM: 0,
      chargeUntil: 0,
      fuelUsed: 0,
      lastMoveAt: 0,
      presenceAt: 0,
      checkpointAt: 0,
      modCheckedAt: 0,
      lifecycle: 1,
      joining: false,
    };
    const recordDiscovery = vi.fn(async (_player: string, code: string) => ({
      code,
      completed: false,
    }));
    const notify = vi.fn();
    const { checkEventVisit } = createVisitChecks(
      { recordDiscovery },
      1000,
      notify,
    );
    checkEventVisit(
      {
        ...data,
        interior: {
          code: "room",
          room: 1,
          door: stop.at,
          doorZone: stop.zoneId,
        },
      },
      0,
    );
    checkEventVisit(
      { ...data, pos: { x: stop.at.x + stop.radius + 0.01, y: stop.at.y } },
      1,
    );
    expect(recordDiscovery).not.toHaveBeenCalled();
    checkEventVisit(data, 2);
    checkEventVisit(data, 3);
    await Promise.resolve();
    expect(recordDiscovery).toHaveBeenCalledExactlyOnceWith("owner", stop.code);
    expect(notify).toHaveBeenCalledExactlyOnceWith("owner", {
      code: stop.code,
      completed: false,
    });
  },
);
