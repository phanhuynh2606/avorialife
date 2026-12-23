import {
  FISHING_CONFIG,
  FUEL_STATIONS,
  HANOI_EAST_FISHING_ACCESS,
  HANOI_FISHING_ACCESS,
  HANOI_MAP,
  HANOI_OFFSET,
  SERVICE_BUILDINGS,
  SPAWN_POINT,
  courtPoint,
  serviceBuildingFrame,
  toHanoiWorld,
} from "@avoria/game-config";
import { describe, expect, it } from "vitest";
import { Vector3 } from "three/webgpu";
import { buildCityDetailPlan } from "../src/hanoi/city-detail-plan";
import { planHanoiProps, streetPropBoxes } from "../src/hanoi/HanoiPropsLayer";
import { hitsBench, setBenchSeats } from "../src/hanoi/hanoi-benches";
import { setPropBoxes } from "../src/hanoi/prop-colliders";
import { planSidewalkLife } from "../src/hanoi/sidewalk-plan";
import { avoidObstacles, cityRoute, cityWalkable, findPath, lineClear, rerouteWalk } from "../src/player-walk";

// một đoạn thẳng 4,5 m trên lối vào cây xăng, không có vật cản nào của bản đồ
const lot = (HANOI_MAP.lots ?? []).find(({ id }) => id in FUEL_STATIONS)!;
const at = (z: number) => {
  const p = toHanoiWorld(courtPoint(lot, 0, z));
  return new Vector3(p.x, 0, p.y);
};
const from = at(lot.d / 2 + 3.5), to = at(lot.d / 2 - 1);
const forward = to.clone().sub(from).setY(0);
const length = forward.length();
forward.normalize();
const side = new Vector3(-forward.z, 0, forward.x);
const along = (p: Vector3) => p.clone().sub(from).dot(forward);
const lateral = (p: Vector3) => p.clone().sub(from).dot(side);
/** Băng chắn vuông góc đường đi, bắt đầu cách điểm xuất phát `start` m, rộng `half` mỗi bên (Infinity = kín hết). */
const wall = (start: number, half: number) => (x: number, z: number) => {
  const a = along(new Vector3(x, 0, z)), l = lateral(new Vector3(x, 0, z));
  return !(a >= start && a <= start + 0.6 && Math.abs(l) <= half);
};
/** Mọi điểm trên mỗi đoạn đường (mẫu mỗi 5% đoạn, chừng 1–3 cm) đều đứng được. */
const expectClear = (route: Vector3[], ok: (x: number, z: number) => boolean) => {
  for (let i = 1; i < route.length; i++)
    for (let t = 0; t <= 1; t += 0.05) {
      const p = route[i - 1]!.clone().lerp(route[i]!, t);
      expect(ok(p.x, p.z), `leg ${i} at ${t}`).toBe(true);
    }
};

describe("findPath", () => {
  it("steps around an obstacle corner that pokes into a short hop", () => {
    // hai đầu bước chéo (0,5 m) đều đứng được nhưng vật cản nằm đúng giữa đoạn: đường thẳng qua đó là đi xuyên
    const blob = (x: number, z: number) => Math.hypot(x - 0.25, z - 0.25) > 0.04;
    const start = new Vector3(0, 0, 0), goal = new Vector3(1, 0, 1);
    const path = findPath(start, goal, blob, null)!;
    expect(path).not.toBeNull();
    expect(path!.at(-1)).toBe(goal);
    expectClear([start, ...path!], blob);
  });

  it("threads a passage that the 0.5 m grid cannot see when asked for finer cells", () => {
    // hai sân nối bằng lối hẹp 0,5 m nằm lệch nửa ô so với lưới 0,5 m: không có nút lưới nào nằm trong lối
    const open = (x: number, z: number) => (x < 0 || x > 6 ? Math.abs(z) < 3 : z > 0.5 && z < 1);
    const start = new Vector3(-2, 0, 0), goal = new Vector3(8, 0, 0);
    expect(findPath(start, goal, open, null)).toBeNull();
    const path = findPath(start, goal, open, null, [0.25, 0.05, 1500])!;
    expect(path).not.toBeNull();
    expect(path!.at(-1)).toBe(goal);
    expectClear([start, ...path!], open);
  });

  it("stops searching once it has visited the cell budget", () => {
    // đích đứng được nhưng bị kín: không có trần thì A* duyệt hết vùng trong khung mới chịu thua
    // vòng tròn bán kính 2 m quanh đích bị chặn, trừ chính điểm đích
    const sealed = (x: number, z: number) => {
      const d = Math.hypot(x - 40, z - 40);
      return d > 2 || d < 0.01;
    };
    let calls = 0;
    const counted = (x: number, z: number) => {
      calls++;
      return sealed(x, z);
    };
    const start = new Vector3(0, 0, 0), goal = new Vector3(40, 0, 40);
    expect(findPath(start, goal, counted, null, [0.5, 0.2, 100])).toBeNull();
    const budgeted = calls;
    calls = 0;
    expect(findPath(start, goal, counted, null, [0.5, 0.2, 5000])).toBeNull();
    expect(budgeted).toBeLessThan(calls / 5);
  });
});

describe("rerouteWalk", () => {
  // khối nhà có góc phải trên ở (3, 0): chiếm x <= 3 và z <= 0
  const block = (x: number, z: number) => !(x <= 3 && z <= 0);
  const plan = (a: Vector3, b: Vector3) => avoidObstacles([a, b], block);
  const next = new Vector3(3.06, 0, -3), last = new Vector3(6, 0, -3);

  it("plans again from where the avatar actually stands and keeps the rest of the route", () => {
    // tuyến đã soát đi sát góc (cách 6 cm) rồi rẽ xuống; đổi hướng sớm 10 cm nên từ chỗ đứng thật đường thẳng
    // tới điểm kế cắt xuyên góc nhà
    const stands = new Vector3(2.96, 0, 0.06);
    expect(lineClear(stands, next, block)).toBe(false);
    expect(plan(stands, next)!.at(-1)!.equals(next)).toBe(true);
    const route = rerouteWalk(stands, next, [last], plan)!;
    expect(route).not.toBeNull();
    expect(route!.slice(-2)).toEqual([next, last]);
    expectClear([stands, ...route!], block);
  });

  it("gives up when nothing can be walked from where the avatar stands", () => {
    const stands = new Vector3(2.96, 0, 0.06);
    const walled = (x: number, z: number) => {
      const d = Math.hypot(x - 2.96, z - 0.06);
      return d > 1 || d < 0.01;
    };
    expect(rerouteWalk(stands, next, [last], (a, b) => avoidObstacles([a, b], walled))).toBeNull();
  });
});

describe("avoidObstacles", () => {
  it("keeps the given route when nothing blocks the way", () => {
    const route = [from, at(lot.d / 2 + 1), to];
    expect(avoidObstacles(route, () => true)).toEqual(route);
  });

  it("walks around an obstacle the road route does not know about", () => {
    const ok = wall(1.8, 2);
    const route = avoidObstacles([from, to], ok)!;
    expect(route[route.length - 1]!.distanceTo(to)).toBeLessThan(1e-6);
    expect(route.length).toBeGreaterThan(2);
    expect(Math.max(...route.map((p) => Math.abs(lateral(p))))).toBeGreaterThan(2);
    expectClear(route, ok);
  });

  it("only searches around the blocked spot, so a long leg is still walked", () => {
    // vật cản nằm giữa đoạn đường 80 m: tìm đường trên cả đoạn sẽ vượt trần số ô rồi bỏ cuộc giữa chừng
    const ok = wall(40, 2);
    const far = from.clone().addScaledVector(forward, 80);
    const route = avoidObstacles([from, far], ok)!;
    expect(route[route.length - 1]!.distanceTo(far)).toBeLessThan(1e-6);
    expect(Math.max(...route.map((p) => Math.abs(lateral(p))))).toBeGreaterThan(2);
    expectClear(route, ok);
  });

  it("stops just short of the obstacle when there is no way around", () => {
    const ok = wall(1.8, Infinity);
    const route = avoidObstacles([from, to], ok)!;
    expect(route).toHaveLength(2);
    const stop = along(route[1]!);
    expect(stop).toBeGreaterThan(1.5);
    expect(stop).toBeLessThanOrEqual(1.8);
    expect(ok(route[1]!.x, route[1]!.z)).toBe(true);
  });

  it("drops a waypoint that sits inside an obstacle and still reaches the target", () => {
    // điểm gãy giữa đường bị chiếm nhưng xung quanh vẫn đi được: không được dừng ở điểm đó
    const middle = from.clone().addScaledVector(forward, length / 2);
    const ok = (x: number, z: number) => new Vector3(x, 0, z).distanceTo(middle) > 0.5;
    const route = avoidObstacles([from, middle, to], ok)!;
    expect(route[route.length - 1]!.distanceTo(to)).toBeLessThan(1e-6);
    expectClear(route, ok);
  });
});

describe("cityRoute", () => {
  // đích bấm đất bên kia món xe (phía lòng đường, lệch dọc phố 3 m) từ chỗ đứng trong dải đi bộ phía sau món;
  // kế hoạch đồ vỉa hè ghi toạ độ bản đồ nên cộng HANOI_OFFSET ra toạ độ người chơi
  const stand = (bike: (ReturnType<typeof planSidewalkLife>[number])) => {
    const across = bike.walkSide * (bike.depth / 2 + 0.6); // tâm dải đi bộ 1,2 m kế bên món
    const beside = bike.walkSide * -2.2;
    const at = (along: number, side: number) =>
      new Vector3(bike.x + HANOI_OFFSET.x + Math.cos(bike.yaw) * along + Math.sin(bike.yaw) * side, 0, bike.z + HANOI_OFFSET.y - Math.sin(bike.yaw) * along + Math.cos(bike.yaw) * side);
    return { from: at(0, across), to: at(3, beside) };
  };
  /** Mọi điểm trên tuyến (lấy mẫu mỗi `step` m) đều đứng được: nhân vật không khựng lại giữa hai điểm lấy mẫu của tìm đường. */
  const expectSolid = (route: Vector3[], ok: (x: number, z: number) => boolean, name: string, step = 0.02) => {
    for (let i = 1; i < route.length; i++) {
      const a = route[i - 1]!, b = route[i]!, n = Math.ceil(a.distanceTo(b) / step);
      for (let k = 0; k <= n; k++) {
        const x = a.x + ((b.x - a.x) * k) / Math.max(n, 1), z = a.z + ((b.z - a.z) * k) / Math.max(n, 1);
        if (!ok(x, z)) return expect(ok(x, z), `${name}: leg ${i}, ${k}/${n} at ${x.toFixed(3)},${z.toFixed(3)}`).toBe(true);
      }
    }
  };
  const pedestrian = (x: number, z: number) => cityWalkable(x, z) && !hitsBench(x, z);
  // bấm đất coi là tới nơi khi cách đích dưới 10 cm (player.tsx): đích nằm ngay sau góc vật cản thì tuyến dừng trước góc
  const ARRIVE = 0.1;
  /** Dựng phố như trong game rồi chạy `run`; gỡ đồ vỉa hè ra khỏi va chạm khi xong. */
  const inStreet = (run: () => void) => {
    const { sidewalk, benchObstacles } = buildCityDetailPlan();
    setBenchSeats(planHanoiProps({ trees: benchObstacles, sidewalk }).seats);
    setPropBoxes(streetPropBoxes(sidewalk, true));
    try {
      run();
    } finally {
      setBenchSeats([]);
      setPropBoxes([]);
    }
  };
  /** Các lần bấm: đứng trong dải đi bộ phía sau xe máy thứ `index` (mỗi 5 xe lấy 1), đích là điểm trên lòng phố
   *  bên kia xe máy đó (`gap` = 0) hoặc bên kia xe máy khác cách `gap` chiếc. */
  const clicks = (sidewalk: ReturnType<typeof planSidewalkLife>, gap: number) => {
    const bikes = sidewalk.filter(({ kind }) => kind === "motorbike");
    return bikes.flatMap((bike, index) => {
      const other = bikes[index + gap];
      if (index % 5 || !other) return [];
      const { from } = stand(bike), { to } = stand(other);
      return pedestrian(from.x, from.z) && pedestrian(to.x, to.z) ? [{ name: `bike ${index} +${gap}`, from, to }] : [];
    });
  };

  it("keeps every centimetre of the route standable, not only the sampled points", () => {
    // lần đầu chạy chỉ cách đúng lề một xe máy dựng ở phố Hàng Trống rồi khựng lại
    inStreet(() => {
      const from = new Vector3(92.546, 0, 120.764), to = new Vector3(92.098, 0, 125.322);
      expect(pedestrian(from.x, from.z) && pedestrian(to.x, to.z)).toBe(true);
      const route = cityRoute(from, to, pedestrian)!;
      expect(route!.at(-1)!.distanceTo(to)).toBeLessThan(1e-6);
      expectSolid(route!, pedestrian, "Hàng Trống");
    });
  });

  it("leaves an exit between the cafe and the street vendor in the Old Quarter", () => {
    inStreet(() => {
      const from = new Vector3(155.143789, 0, 310.645442);
      expect(pedestrian(from.x, from.z)).toBe(true);
      for (const to of [
        new Vector3(154.98123, 0, 314.890813),
        new Vector3(159.933943, 0, 311.340542),
      ]) {
        const route = cityRoute(from, to, pedestrian)!;
        expect(route.at(-1)!.distanceTo(to)).toBeLessThan(ARRIVE);
        expectSolid([from, ...route], pedestrian, "Old Quarter");
      }
    });
  });

  it("reaches both fishing decks and every seat while keeping posts and water blocked", () => {
    inStreet(() => {
      for (const code of [FISHING_CONFIG.poi, FISHING_CONFIG.eastPoi]) {
        const hut = SERVICE_BUILDINGS.find((b) => b.code === code)!;
        const { at } = serviceBuildingFrame(hut);
        const east = code === FISHING_CONFIG.eastPoi;
        const access = east ? HANOI_EAST_FISHING_ACCESS : HANOI_FISHING_ACCESS;
        const start = toHanoiWorld(at(0, -2.1));
        const from = new Vector3(start.x, 0, start.y);
        for (const local of [...access.stations, east ? HANOI_EAST_FISHING_ACCESS.entry : HANOI_FISHING_ACCESS.keeper]) {
          const p = toHanoiWorld(local);
          const to = new Vector3(p.x, 0, p.y);
          expect(pedestrian(p.x, p.y), code).toBe(true);
          const route = cityRoute(from, to, pedestrian)!;
          expect(route.at(-1)!.distanceTo(to), code).toBeLessThan(ARRIVE);
          expectSolid([from, ...route], pedestrian, code);
        }
        if (east) {
          for (const point of [at(1.2, 2.21), at(0, 4.9)]) {
            const p = toHanoiWorld(point);
            expect(pedestrian(p.x, p.y)).toBe(false);
          }
        }
      }
    });
  });

  it("continues past a blocked rejoin point on the way to the lakeside benches", () => {
    inStreet(() => {
      const from = new Vector3(SPAWN_POINT.x, 0, SPAWN_POINT.y);
      const to = new Vector3(444.420135, 0, 275.661975);
      const route = cityRoute(from, to, pedestrian)!;
      expect(route.at(-1)!.distanceTo(to)).toBeLessThan(ARRIVE);
      expectSolid([from, ...route], pedestrian, "lakeside", 0.05);
    });
  });

  it("walks around parked motorbikes all over the city without ever crossing one", () => {
    // 47 chỗ đứng kẹt sau một xe máy, bấm đất sang bên kia: mọi tuyến phải tới nơi (tuyến nào dừng giữa chừng là chỗ
    // tìm đường bỏ cuộc, cần xem lại) và không có điểm nào chạm vật cản
    inStreet(() => {
      const stalled: string[] = [];
      let tried = 0;
      for (const { name, from, to } of clicks(planSidewalkLife(), 0)) {
        tried++;
        const route = cityRoute(from, to, pedestrian)!;
        expectSolid(route!, pedestrian, name);
        if (route!.at(-1)!.distanceTo(to) > 1e-6) stalled.push(name);
      }
      expect(tried).toBeGreaterThan(40);
      expect(stalled).toEqual([]);
    });
  });

  it("reaches far targets from the same tight spots", () => {
    // bấm đất xa (tuyến dài hàng trăm mét, đi qua nhiều ngã tư có đồ vỉa hè): vòng cục bộ từng chỗ vướng nên không bỏ cuộc
    inStreet(() => {
      let tried = 0;
      for (const { name, from, to } of clicks(planSidewalkLife(), 12)) {
        tried++;
        const route = cityRoute(from, to, pedestrian)!;
        // tuyến dài cả cây số nên chỉ soi theo đúng bước tìm đường đảm bảo (5 cm)
        expectSolid(route!, pedestrian, name, 0.05);
        expect(route!.at(-1)!.distanceTo(to), name).toBeLessThan(ARRIVE);
      }
      expect(tried).toBeGreaterThan(20);
    }, 30000);
  }, 30_000);

  it("follows the road line when it is clear, and detours around a client-only obstacle", () => {
    expect(cityRoute(from, to, () => true)).toEqual([from, to]);
    const ok = wall(1.8, 2);
    const route = cityRoute(from, to, ok)!;
    expect(route[route.length - 1]!.distanceTo(to)).toBeLessThan(1e-6);
    expectClear(route, ok);
    expect(Math.max(...route.map((p) => Math.abs(lateral(p))))).toBeGreaterThan(2);
  });
});
