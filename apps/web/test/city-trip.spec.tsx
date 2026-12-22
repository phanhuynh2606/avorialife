// @vitest-environment happy-dom
import { act, createElement, StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { CITY_MAP_POIS, type PoiDef } from "@avoria/game-config";
import { useCityTrip } from "../src/hooks/use-city-trip";

const poi = (code: string) => CITY_MAP_POIS.find((p) => p.code === code)!;
const [a, b, c, d] = ["tram_thu_mua", "tiem_tien_loi", "tra_da_ba_tu", "tiem_hat_giong"].map(poi) as [PoiDef, PoiDef, PoiDef, PoiDef];
const codes = (stops: { code: string }[]) => stops.map((stop) => stop.code);

const setTargetCode = vi.fn();
const setRoutedPoi = vi.fn();
const onNotice = vi.fn();
let trip: ReturnType<typeof useCityTrip>;

/** Giả phần trang chơi: đích là state của cha, đổi qua `setTargetCode` rồi dựng lại. */
function Harness({ inCity, targetCode }: { inCity: boolean; targetCode: string | null }) {
  const target = CITY_MAP_POIS.find((p) => p.code === targetCode) ?? null;
  trip = useCityTrip({ inCity, target, targetCode, setTargetCode, setRoutedPoi, onNotice });
  return null;
}

let root: ReturnType<typeof createRoot>;
let props: { inCity: boolean; targetCode: string | null; strict?: boolean };

const tree = () =>
  props.strict
    ? createElement(StrictMode, null, createElement(Harness, props))
    : createElement(Harness, props);

async function mount(next: { inCity?: boolean; targetCode?: string | null; strict?: boolean } = {}) {
  props = { inCity: true, targetCode: null, ...next };
  await act(async () => {
    root = createRoot(document.createElement("div"));
    root.render(tree());
  });
}

async function show(next: Partial<typeof props>) {
  Object.assign(props, next);
  await act(async () => root.render(tree()));
}

async function run(step: () => void) {
  await act(async () => step());
}

/** Thay đích như trang chơi làm sau khi CityPoiNav gọi setTargetCode. */
const lastTarget = () => setTargetCode.mock.calls.at(-1)?.[0] ?? null;

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  localStorage.clear();
  setTargetCode.mockReset();
  setRoutedPoi.mockReset();
  onNotice.mockReset();
});

afterEach(async () => {
  await act(async () => root.unmount());
  localStorage.clear();
  vi.unstubAllGlobals();
});

it("ghim tối đa 3 điểm; ghim đầu tiên lập tức thành đích, ghim sau không đổi đích", async () => {
  await mount();
  await run(() => trip.addStop(a));
  expect(codes(trip.stops)).toEqual([a.code]);
  expect(lastTarget()).toBe(a.code);
  await run(() => {
    trip.addStop(b);
    trip.addStop(c);
    trip.addStop(d);
    trip.addStop(a);
  });
  expect(codes(trip.stops)).toEqual([a.code, b.code, c.code]);
  expect(trip.full).toBe(true);
  expect(setTargetCode).toHaveBeenCalledTimes(1);
});

it("đến nơi chặng đầu thì dẫn tiếp chặng kế theo thứ tự, hết chặng thì dừng", async () => {
  await mount();
  await run(() => trip.addStop(a));
  await show({ targetCode: a.code });
  await run(() => trip.addStop(b));
  await run(() => trip.addStop(c));
  await show({ targetCode: a.code });
  const reached: string[] = [];
  for (const expected of [b, c]) {
    await run(() => reached.push(trip.arrive()!.name));
    expect(lastTarget()).toBe(expected.code);
    expect(setRoutedPoi.mock.calls.at(-1)?.[0]).toBe(expected);
    await show({ targetCode: expected.code });
  }
  expect(reached).toEqual([b.name, c.name]);
  await run(() => expect(trip.arrive()).toBeUndefined());
  expect(codes(trip.stops)).toEqual([]);
  expect(lastTarget()).toBeNull();
  // Đã hết lộ trình thì không tự mở lại
  await show({ targetCode: null });
  expect(codes(trip.stops)).toEqual([]);
});

it("bỏ chặng đang dẫn thì chuyển đích sang chặng kế; bỏ chặng cuối thì giữ đích; hủy thì bỏ hết", async () => {
  await mount();
  await run(() => trip.addStop(a));
  await show({ targetCode: a.code });
  await run(() => trip.addStop(b));
  await run(() => trip.addStop(c));
  await show({ targetCode: a.code });
  await run(() => trip.removeStop(c.code));
  expect(codes(trip.stops)).toEqual([a.code, b.code]);
  expect(lastTarget()).toBe(a.code);
  await run(() => trip.removeStop(a.code));
  expect(codes(trip.stops)).toEqual([b.code]);
  expect(lastTarget()).toBe(b.code);
  await show({ targetCode: b.code });
  await run(() => trip.cancel());
  expect(codes(trip.stops)).toEqual([]);
  expect(lastTarget()).toBeNull();
});

it("ghim lưu ở máy; tải lại trang ở phố thì dẫn tiếp, ở vườn thì chờ vào phố", async () => {
  await mount();
  await run(() => trip.addStop(b));
  await show({ targetCode: b.code });
  await run(() => trip.addStop(c));
  expect(JSON.parse(localStorage.getItem("avoria.city.stops")!)).toEqual([b.code, c.code]);
  await act(async () => root.unmount());
  setTargetCode.mockClear();

  await mount({ inCity: false });
  expect(codes(trip.stops)).toEqual([b.code, c.code]);
  expect(setTargetCode).not.toHaveBeenCalled();
  await show({ inCity: true });
  expect(lastTarget()).toBe(b.code);
  expect(onNotice).toHaveBeenLastCalledWith(`Tiếp tục lộ trình: ${b.name} → ${c.name}`);

  await act(async () => root.unmount());
  setTargetCode.mockReset();
  await mount({ targetCode: null });
  expect(codes(trip.stops)).toEqual([b.code, c.code]);
  expect(lastTarget()).toBe(b.code);
});

it("hủy hoặc đổi đích ở nơi khác thì bỏ lộ trình; đích đặt trước khi dựng bản đồ thì thắng", async () => {
  await mount();
  await run(() => trip.addStop(a));
  await show({ targetCode: a.code });
  await run(() => trip.addStop(b));
  await show({ targetCode: a.code });

  await show({ targetCode: d.code });
  expect(codes(trip.stops)).toEqual([]);
  expect(onNotice).toHaveBeenLastCalledWith("Đã đổi đích, bỏ lộ trình nhiều chặng");
  expect(setTargetCode).toHaveBeenCalledTimes(1);

  // Đích ấy xong rồi, ghim lộ trình mới từ đầu
  await show({ targetCode: null });
  await run(() => trip.addStop(a));
  await show({ targetCode: a.code });
  await run(() => trip.addStop(b));
  await show({ targetCode: a.code });
  // Điện thoại bấm Dừng: trang chơi đặt đích về null
  await show({ targetCode: null });
  expect(codes(trip.stops)).toEqual([]);
  expect(setTargetCode).toHaveBeenCalledTimes(2);

  await act(async () => root.unmount());
  localStorage.setItem("avoria.city.stops", JSON.stringify([b.code, c.code]));
  setTargetCode.mockReset();
  // Việc làm Phát báo đặt đích trước khi Bản đồ dựng lại
  await mount({ targetCode: d.code });
  expect(codes(trip.stops)).toEqual([]);
  expect(setTargetCode).not.toHaveBeenCalled();
});

it("đang có đích đặt từ nơi khác thì ghim mới xếp sau đích ấy", async () => {
  await mount({ targetCode: d.code });
  await run(() => trip.addStop(b));
  expect(codes(trip.stops)).toEqual([d.code, b.code]);
  expect(setTargetCode).not.toHaveBeenCalled();
  await run(() => expect(trip.arrive()?.code).toBe(b.code));
  expect(lastTarget()).toBe(b.code);
});

it("ở vườn chỉ ghim trước, không đặt đích", async () => {
  await mount({ inCity: false });
  await run(() => trip.addStop(a));
  await run(() => trip.addStop(b));
  expect(codes(trip.stops)).toEqual([a.code, b.code]);
  expect(setTargetCode).not.toHaveBeenCalled();
  await run(() => trip.removeStop(a.code));
  expect(codes(trip.stops)).toEqual([b.code]);
  expect(localStorage.getItem("avoria.city.stops")).toBe(JSON.stringify([b.code]));
});

it("StrictMode chạy effect hai lần: chỉ dẫn tiếp một lần, hủy rồi không tự mở lại", async () => {
  localStorage.setItem("avoria.city.stops", JSON.stringify([a.code, b.code]));
  await mount({ strict: true });
  expect(lastTarget()).toBe(a.code);
  expect(setTargetCode).toHaveBeenCalledTimes(1);
  expect(onNotice).toHaveBeenCalledTimes(1);
  await show({ targetCode: a.code });
  await show({ targetCode: null });
  expect(codes(trip.stops)).toEqual([]);
  expect(setTargetCode).toHaveBeenCalledTimes(1);
});

it("Chỉ đường thay cả lộ trình bằng một chặng; bấm hai lần trong cùng lượt vẫn đủ 3 ghim", async () => {
  await mount();
  await run(() => {
    trip.addStop(a);
    trip.addStop(b);
    trip.addStop(c);
    trip.addStop(d);
  });
  expect(codes(trip.stops)).toEqual([a.code, b.code, c.code]);
  await run(() => trip.routeTo(d));
  expect(codes(trip.stops)).toEqual([d.code]);
  expect(lastTarget()).toBe(d.code);
});
