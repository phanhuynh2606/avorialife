import { expect, it } from "vitest";
import { CITY_MAP_POIS, type PoiDef } from "@avoria/game-config";
import {
  MAX_CITY_STOPS,
  addCityStop,
  loadCityStops,
  parseCityStops,
  reconcileCityStops,
  removeCityStop,
  saveCityStops,
} from "../src/lib/city-stops";

const poi = (code: string) => CITY_MAP_POIS.find((p) => p.code === code)!;
const [a, b, c, d] = ["tram_thu_mua", "tiem_tien_loi", "tra_da_ba_tu", "tiem_hat_giong"].map(poi) as [PoiDef, PoiDef, PoiDef, PoiDef];

it("ghim tối đa 3 điểm theo thứ tự bấm, không ghim trùng", () => {
  expect(MAX_CITY_STOPS).toBe(3);
  let stops: PoiDef[] = [];
  for (const stop of [a, b, c, d]) stops = addCityStop(stops, stop);
  expect(stops.map((stop) => stop.code)).toEqual([a.code, b.code, c.code]);
  expect(addCityStop(stops, a)).toBe(stops);
  // Điểm khác vị trí nhưng cùng mã (sạp ở cổng khác) vẫn tính là một ghim
  expect(addCityStop(stops, { ...d, at: { x: 1, y: 2 } })).toBe(stops);
  expect(addCityStop([], a).map((stop) => stop.code)).toEqual([a.code]);
});

it("bỏ ghim giữ nguyên thứ tự các ghim còn lại", () => {
  const stops = [a, b, c];
  expect(removeCityStop(stops, b.code).map((stop) => stop.code)).toEqual([a.code, c.code]);
  expect(removeCityStop(stops, a.code).map((stop) => stop.code)).toEqual([b.code, c.code]);
  expect(removeCityStop(stops, "khong_co")).toBe(stops);
  expect(removeCityStop(removeCityStop([a], a.code), b.code)).toEqual([]);
});

it("đọc ghim đã lưu: bỏ JSON hỏng, mã lạ, mã trùng và phần vượt 3 ghim", () => {
  expect(
    parseCityStops(
      '["tra_da_ba_tu","khong_co",5,"tra_da_ba_tu","tiem_tien_loi","tiem_may","cong_vien","ben_tau"]',
    ).map((stop) => stop.code),
  ).toEqual(["tra_da_ba_tu", "tiem_tien_loi", "tiem_may"]);
  expect(parseCityStops("x{")).toEqual([]);
  expect(parseCityStops('{"code":"tra_da_ba_tu"}')).toEqual([]);
  expect(parseCityStops('[""]')).toEqual([]);
  expect(parseCityStops(null)).toEqual([]);
  // Điểm khám phá (ngoài danh sách bản đồ lớn) vẫn chỉ đường được nên vẫn đọc lại được
  expect(parseCityStops('["discovery_hanoi_turtle"]').map((stop) => stop.code)).toEqual([
    "discovery_hanoi_turtle",
  ]);
});

it("lưu và đọc lại theo mã, xóa khóa khi hết ghim, không lỗi khi trình duyệt chặn", () => {
  const data = new Map<string, string>();
  const storage = {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
    removeItem: (key: string) => void data.delete(key),
  };
  saveCityStops(storage, [a, b]);
  expect([...data.values()]).toEqual(['["tram_thu_mua","tiem_tien_loi"]']);
  expect(loadCityStops(storage).map((stop) => stop.code)).toEqual([a.code, b.code]);
  saveCityStops(storage, []);
  expect(data.size).toBe(0);
  expect(loadCityStops(storage)).toEqual([]);
  expect(loadCityStops(undefined)).toEqual([]);
  const blocked = {
    getItem: () => { throw new Error("blocked"); },
    setItem: () => { throw new Error("blocked"); },
    removeItem: () => { throw new Error("blocked"); },
  };
  expect(loadCityStops(blocked)).toEqual([]);
  expect(() => saveCityStops(blocked, [a])).not.toThrow();
});

it.each([
  { name: "đang dẫn chặng đầu thì không làm gì", before: { code: a.code, inCity: true }, now: { code: a.code, inCity: true }, stops: [a, b], expected: null },
  { name: "ở vườn thì giữ ghim, chưa dẫn", before: { code: a.code, inCity: true }, now: { code: null, inCity: false }, stops: [a, b], expected: null },
  { name: "tải lại trang ở phố với ghim cũ thì dẫn tiếp", before: null, now: { code: null, inCity: true }, stops: [a, b], expected: "resume" },
  { name: "tải lại trang ở vườn với ghim cũ thì chờ", before: null, now: { code: null, inCity: false }, stops: [a, b], expected: null },
  { name: "vào phố với ghim cũ thì dẫn tiếp chặng đầu", before: { code: null, inCity: false }, now: { code: null, inCity: true }, stops: [a, b], expected: "resume" },
  { name: "hủy chỉ đường ở điện thoại thì bỏ lộ trình", before: { code: a.code, inCity: true }, now: { code: null, inCity: true }, stops: [a, b], expected: "clear" },
  { name: "đổi đích nơi khác thì bỏ lộ trình", before: { code: a.code, inCity: true }, now: { code: d.code, inCity: true }, stops: [a, b], expected: "clear" },
  { name: "đích đặt trước khi bản đồ dựng thì giữ đích ấy, bỏ lộ trình", before: null, now: { code: d.code, inCity: true }, stops: [a, b], expected: "clear" },
  { name: "đích trùng chặng đầu (đơn giao cùng chỗ) thì đi cùng nhau", before: null, now: { code: a.code, inCity: true }, stops: [a, b], expected: null },
  { name: "effect chạy lại sau resume thì không làm gì", before: { code: null, inCity: true }, now: { code: null, inCity: true }, stops: [a, b], expected: null },
  { name: "effect chạy lại sau clear thì không làm gì", before: { code: d.code, inCity: true }, now: { code: d.code, inCity: true }, stops: [a, b], expected: null },
  { name: "không có ghim thì không bao giờ tự dẫn", before: { code: a.code, inCity: true }, now: { code: null, inCity: true }, stops: [], expected: null },
])("lệch ghim và đích: $name", ({ before, now, stops, expected }) => {
  expect(reconcileCityStops(before, now, stops)).toBe(expected);
});
