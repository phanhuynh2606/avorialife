// @vitest-environment happy-dom
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, it, vi } from "vitest";
import type { GameBridge } from "@avoria/game-client/bridge";
import { CityPoiNav } from "../src/components/CityPoiNav";

vi.mock("@avoria/game-client/audio", () => ({ playSfx: vi.fn() }));
vi.mock("../src/hooks/use-job-pins", () => ({ useJobPins: () => [] }));

const bridge = { onEvent: () => () => {}, send: () => {} } as unknown as GameBridge;

/** Dựng HTML của HUD CityPoiNav (bản đồ lớn đóng) với đích và ghim cho trước. */
function routeCard(targetCode: string | null, stops: string[] = [], inCity = true) {
  localStorage.setItem("avoria.city.stops", JSON.stringify(stops));
  return renderToStaticMarkup(
    createElement(CityPoiNav, {
      bridge,
      inCity,
      level: 18,
      mapOpen: false,
      onMapOpenChange: () => {},
      onReturnFarm: () => {},
      onNotice: () => {},
      targetCode,
      onTargetCodeChange: () => {},
    }),
  );
}
const cardOf = (html: string) => html.match(/<div class="cm-route-card".*?(?=<button type="button" class="cm-route-x")/s)?.[0] ?? "";

beforeEach(() => localStorage.clear());

it("thẻ lộ trình trên HUD ghi số chặng, số chặng còn lại và ETA", () => {
  const card = cardOf(routeCard("tra_da_ba_tu", ["tra_da_ba_tu", "cho_troi", "tiem_may"]));
  expect(card).not.toBe("");
  expect(card).toContain("Quán Trà Đá Bà Tư");
  expect(card).toContain("Lộ trình 3 chặng");
  // Màn thấp ẩn dòng "Lộ trình" và ETA, chỉ còn tên kèm số chặng nữa (CSS quyết định)
  expect(card).toContain('class="cm-route-more num"');
  expect(card).toContain(">+2</span>");
  expect(card).toContain('class="cm-route-eta"');
  // Chưa có tuyến (mới dựng) thì quãng đường tính thẳng từ vị trí người chơi
  expect(card).toMatch(/Còn \d+\s*m<span class="cm-route-eta"> · \d+ giây đi bộ/);
  expect(card.match(/src="\/icons\/gps-/g)).toHaveLength(1);
});

it("đích đơn lẻ không có dòng lộ trình hay số chặng", () => {
  const card = cardOf(routeCard("tra_da_ba_tu"));
  expect(card).toContain("Quán Trà Đá Bà Tư");
  expect(card).not.toContain("Lộ trình");
  expect(card).not.toContain("cm-route-more");
});

it("chưa có đích thì không vẽ thẻ lộ trình; ở vườn cũng không vẽ", () => {
  expect(routeCard(null, ["tra_da_ba_tu", "cho_troi"])).not.toContain("cm-route-card");
  expect(routeCard("tra_da_ba_tu", ["tra_da_ba_tu"], false)).not.toContain("cm-route-card");
});

it("ở trong tiệm thì bản đồ nhỏ đứng ở cửa tiệm, không lấy toạ độ trong phòng", () => {
  const html = renderToStaticMarkup(
    createElement(CityPoiNav, {
      bridge, inCity: true, level: 18, initialPos: { x: 0, y: 0 }, indoorPoi: "tiem_may",
      mapOpen: false, onMapOpenChange: () => {}, onReturnFarm: () => {},
    }),
  );
  expect(html).toContain("<small>Tiệm May Chị Lan</small>");
});
