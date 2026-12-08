import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { CITY_MAP_POIS, SPAWN_POINT, findCityNavigationRoute, inParkArea, isCityPoiInteractive, isWalkable } from "@avoria/game-config";
import { CityMap2D } from "../src/components/CityMap2D";
import { computeDestinationPin, foldVi, matchesMapFilter, matchesMapSearch, scaleBar } from "../src/components/city-map-view";
import { useJobPins } from "../src/hooks/use-job-pins";
import { jobPins } from "../src/lib/city-discovery";

vi.mock("../src/hooks/use-job-pins", () => ({ useJobPins: vi.fn() }));

it("tìm địa điểm gõ không dấu", () => {
  expect(foldVi("Trà Đá Bà Tư")).toContain(foldVi("ba tu"));
  expect(foldVi("Đường Hàng Đào")).toBe("duong hang dao");
});

it.each(["Vườn hoa Lý Thái Tổ", "vuon hoa ly thai to"])(
  "tìm được điểm chỉ đường tới Vườn hoa Lý Thái Tổ với %s",
  (query) => {
    const matches = CITY_MAP_POIS.filter((poi) => matchesMapSearch(poi, foldVi(query)));
    expect(matches.map((poi) => poi.name)).toEqual(["Vườn hoa Lý Thái Tổ"]);
    const [park] = matches;
    expect(isWalkable(park!.at)).toBe(true);
    expect(inParkArea(park!.at)).toBe(true);
    expect(isCityPoiInteractive(park!)).toBe(false);
    expect(matchesMapFilter(park!.code, "rest")).toBe(true);
    expect(findCityNavigationRoute(SPAWN_POINT, park!.at, false, park!.code).at(-1)).toEqual(park!.at);
  },
);

it.each([
  { locked: false, remaining: 3, showsJob: true },
  { locked: true, remaining: 3, showsJob: false },
  { locked: false, remaining: 0, showsJob: false },
  { locked: false, remaining: null, showsJob: false },
])("dấu ! phản ánh trạng thái ca làm trên ghim bản đồ %o", ({ locked, remaining, showsJob }) => {
  const job = jobPins(99, 0).find((pin) => pin.name === "Phát báo")!;
  vi.mocked(useJobPins).mockReturnValue([{ ...job, locked, remaining }]);
  const html = renderToStaticMarkup(createElement(CityMap2D, {
    center: job.poi.at,
    pos: { ...job.poi.at, heading: 0 },
    pois: [job.poi],
    zoom: 6,
    target: null,
    route: [],
    level: 99,
    filter: "jobs",
    marks: { [job.poi.code]: "?" },
  }));
  expect(html.includes(">!</text>")).toBe(showsJob);
  expect(html).toContain(">?</text>");
});

it("thước tỉ lệ chọn mốc tròn không dài quá khung", () => {
  // 5 m/px, tối đa 90 px → 200 m (40 px); 500 m sẽ dài 100 px
  expect(scaleBar(5, 90)).toEqual({ meters: 200, px: 40 });
  expect(scaleBar(0.5, 90).meters).toBe(20);
});

it("ghim điểm ngoài khung theo tia từ người chơi sau khi xoay bản đồ", () => {
  const view = { x: 100, y: 200, vw: 200, vh: 100 };
  const player = { x: 180, y: 250 };
  const inset = { x: 20, y: 10 };
  expect(computeDestinationPin(view, player, { x: 250, y: 260 }, 0, inset)).toEqual({
    at: { x: 250, y: 260 }, edge: false,
  });
  expect(computeDestinationPin(view, player, { x: 380, y: 300 }, 0, inset)).toEqual({
    at: { x: 280, y: 275 }, edge: true,
  });
  expect(computeDestinationPin(view, player, { x: 380, y: 300 }, 90, inset)).toEqual({
    at: { x: 185, y: 290 }, edge: true,
  });
});

it("vẽ ghim và khoảng cách ở mép khi minimap xoay", () => {
  const target = { ...CITY_MAP_POIS[0]!, at: { x: SPAWN_POINT.x + 500, y: SPAWN_POINT.y } };
  vi.mocked(useJobPins).mockReturnValue([]);
  const html = renderToStaticMarkup(createElement(CityMap2D, {
    center: SPAWN_POINT,
    pos: { ...SPAWN_POINT, heading: 0 },
    zoom: 5.5,
    rotation: 90,
    target,
    edgeDistance: "500 m",
    route: [],
    level: 1,
  }));
  expect(html).toContain("/icons/map/destination.webp");
  expect(html).toContain(">500 m</text>");
  expect(html.match(/\/icons\/map\/destination\.webp/g)).toHaveLength(1);
});
