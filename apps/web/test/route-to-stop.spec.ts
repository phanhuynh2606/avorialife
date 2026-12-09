import { expect, it } from "vitest";
import { CITY_MAP_POIS, cityCurbStop, distance, findCityNavigationRoute, routeLength, SPAWN_POINT } from "@avoria/game-config";
import { routeToStop } from "../src/components/city-map-view";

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
