// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { CITY_MAP_POIS, cityCurbStop, distance, findCityNavigationRoute, routeLength, SPAWN_POINT } from "@avoria/game-config";
import { routeToStop } from "../src/components/city-map-view";
import { remainingRouteMeters, useCityRoute } from "../src/hooks/use-city-route";

it("tìm lại đường khi trở vào phố, đi lạc hoặc đổi phương tiện", () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const root = createRoot(document.createElement("div"));
  const shop = CITY_MAP_POIS.find((poi) => poi.code === "tiem_xe_dap")!;
  const start = { x: 222.52, y: 583.39 };
  let route: ReturnType<typeof useCityRoute> = [];
  function MapRoute({ x, y, driving }: { x: number; y: number; driving: boolean }) {
    route = useCityRoute(shop, x, y, driving);
    return null;
  }
  const move = (pos: typeof start, driving = false) =>
    act(() => root.render(createElement(MapRoute, { ...pos, driving })));
  try {
    move({ x: -1000, y: -1000 });
    expect(route).toHaveLength(0);
    move(start);
    expect(route[0]).toEqual(start);
    move(SPAWN_POINT);
    expect(route[0]).toEqual({ x: SPAWN_POINT.x, y: SPAWN_POINT.y });
    move(SPAWN_POINT, true);
    expect(route).toEqual(findCityNavigationRoute(
      { x: SPAWN_POINT.x, y: SPAWN_POINT.y }, shop.at, true, shop.code,
    ));
  } finally {
    act(() => root.unmount());
    vi.unstubAllGlobals();
  }
});

it("trừ quãng đã đi ngay cả khi chưa tính lại tuyến", () => {
  const route = [{ x: 0, y: 0 }, { x: 30, y: 0 }, { x: 30, y: 40 }];
  expect(remainingRouteMeters({ x: 10, y: 0 }, route)).toBe(60);
  expect(remainingRouteMeters({ x: 30, y: 12 }, route)).toBe(28);
  expect(remainingRouteMeters({ x: 30, y: 40 }, route)).toBe(0);
  expect(routeLength(route)).toBe(70);
});

// Vòng giao Crab ở sân Quán Trà Đá Bà Tư; QA 08/12 thấy tuyến lái xe dừng ở mép Phố Nhà Chung cách vòng 33 m.
const BA_TU_STOP = { x: 82.06, y: 627.43 };
const NHA_CHUNG = { x: 113.1, y: 615.56 };

it("tuyến lái xe tới vòng Crab trong sân đi tận vào vòng", () => {
  const road = findCityNavigationRoute(NHA_CHUNG, BA_TU_STOP, true);
  const route = routeToStop(NHA_CHUNG, BA_TU_STOP, true);
  expect(route.length).toBeGreaterThan(1);
  expect(distance(route.at(-1)!, BA_TU_STOP)).toBeLessThanOrEqual(1);
  expect(routeLength(route)).toBeGreaterThan(25);
  // Ghi lại nguyên nhân: tuyến chỉ bám lòng đường không vào tới sân.
  if (road.length) expect(distance(road.at(-1)!, BA_TU_STOP)).toBeGreaterThan(1);
});

it("tuyến Crab đến đúng tọa độ vòng trả khách phía Tiệm May", () => {
  const poi = CITY_MAP_POIS.find(({ code }) => code === "tiem_may")!;
  const stop = cityCurbStop(poi.at, poi.code)!;
  expect(routeToStop(SPAWN_POINT, stop, true).at(-1)).toEqual(stop);
});
