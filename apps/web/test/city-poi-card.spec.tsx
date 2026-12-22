import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { CITY_MAP_POIS, poiGuideCard, type PoiDef } from "@avoria/game-config";
import { CityMap2D } from "../src/components/CityMap2D";
import { CityPoiCard } from "../src/components/CityPoiCard";
import { CityTripStrip } from "../src/components/CityTripStrip";
import { useJobPins } from "../src/hooks/use-job-pins";
import { MAX_CITY_STOPS } from "../src/lib/city-stops";

vi.mock("../src/hooks/use-job-pins", () => ({ useJobPins: vi.fn() }));
vi.mock("../src/lib/job-state", () => ({ useJobState: () => null }));

const poi = (code: string) => CITY_MAP_POIS.find((p) => p.code === code)!;
const [tea, market, vet, salon] = ["tra_da_ba_tu", "cho_troi", "thu_y", "tiem_goi_dau"].map(poi) as [PoiDef, PoiDef, PoiDef, PoiDef];
const noop = () => {};
const html = (node: React.ReactElement) => renderToStaticMarkup(node);

function card(place: PoiDef, hour: number, overrides: Partial<Parameters<typeof CityPoiCard>[0]> = {}) {
  return html(createElement(CityPoiCard, {
    poi: place,
    zone: "Hàng Trống",
    distance: "120 m",
    eta: "1p20s đi bộ · 12s xe đạp",
    guide: poiGuideCard(place, hour),
    stopIndex: -1,
    isTarget: false,
    tripFull: false,
    onRoute: noop,
    onAddStop: noop,
    onRemoveStop: noop,
    onCancel: noop,
    onClose: noop,
    ...overrides,
  }));
}

it("thẻ địa điểm ghi giờ mở, dịch vụ, mẹo và ghi chú văn hoá", () => {
  const out = card(tea, 3);
  for (const label of ["Giờ mở", "Dịch vụ", "Mẹo", "Văn hoá"]) expect(out).toContain(`<dt>${label}</dt>`);
  expect(out).toContain("Bà Tư có mặt cả ngày");
  expect(out).toContain("đang có mặt");
  expect(out).toContain("Nghỉ trà đá · Nhận nhiệm vụ");
  expect(out).toContain(poiGuideCard(tea, 3).culture);
  // Mẹo và văn hoá nằm sau nút Xem thêm trên màn hẹp (CSS ẩn/hiện), giờ và dịch vụ luôn hiện
  expect(out.match(/<div class="cm-poi-note">/g)).toHaveLength(2);
  expect(out).toContain('class="cm-poi-more-btn" aria-expanded="false"');
  expect(out).toContain("Xem mẹo và chú thích");
  expect(out.indexOf("<dt>Giờ mở</dt>")).toBeLessThan(out.indexOf("<dt>Dịch vụ</dt>"));
  // Khoảng cách và thời gian đi vẫn như cũ
  expect(out).toContain("120 m");
  expect(out).toContain("1p20s đi bộ · 12s xe đạp");
  // Chưa ghim: có cả Chỉ đường và Thêm chặng (bật)
  expect(out).toContain(">Chỉ đường</button>");
  expect(out.match(/<button[^>]*>Thêm chặng<\/button>/)?.[0]).not.toContain("disabled");
});

it("thẻ báo NPC chưa có mặt ngoài giờ trực; chỗ không NPC thì mở cả ngày", () => {
  const culture = poi("nha_van_hoa");
  const evening = card(culture, 18);
  expect(evening).toContain("Cô Hòa 6:00–17:00");
  expect(evening).toContain("chưa có mặt");
  expect(evening).toContain("dd class=\"away\"");
  expect(card(culture, 9)).toContain("đang có mặt");
  const station = card(poi("cay_xang_1"), 2);
  expect(station).toContain("Mở cả ngày");
  expect(station).toContain("<dt>Dịch vụ</dt><dd>Đổ xăng</dd>");
  expect(station).not.toContain("có mặt");
});

it("điểm đã ghim thì thay nút chỉ đường bằng Bỏ chặng kèm số chặng", () => {
  const out = card(market, 12, { stopIndex: 2, isTarget: true });
  expect(out).toContain(">Bỏ chặng</button>");
  expect(out).toContain("Chặng 3");
  expect(out).not.toContain("Chỉ đường");
  expect(out).not.toContain("Thêm chặng");
});

it("đích đặt từ nơi khác (không thuộc lộ trình) vẫn hủy được như trước", () => {
  const out = card(vet, 12, { isTarget: true });
  expect(out).toContain(">Hủy chỉ đường</button>");
  expect(out).not.toContain("Thêm chặng");
  expect(out).not.toContain("Bỏ chặng");
});

it("đủ 3 chặng thì Thêm chặng tắt và nói lý do cạnh nút", () => {
  const out = card(salon, 12, { tripFull: true });
  const button = out.match(/<button[^>]*>Thêm chặng<\/button>/)?.[0]!;
  expect(button).toContain("disabled");
  expect(button).toContain('aria-describedby="cm-trip-full-hint"');
  expect(out).toContain(`Đã đủ ${MAX_CITY_STOPS} chặng ghim`);
  expect(out).toContain('id="cm-trip-full-hint"');
  // Đã ghim rồi thì không nhắc lại lý do
  expect(card(salon, 12, { tripFull: true, stopIndex: 1 })).not.toContain("Đã đủ");
});

it("dải Lộ trình liệt kê ghim theo thứ tự, đánh dấu chặng đang dẫn và cho bỏ từng ghim", () => {
  const onRemove = vi.fn();
  const onCancel = vi.fn();
  expect(html(createElement(CityTripStrip, { stops: [], leadCode: null, onRemove, onCancel }))).toBe("");
  const out = html(createElement(CityTripStrip, { stops: [tea, market, vet], leadCode: tea.code, onRemove, onCancel }));
  expect(out).toContain(`${MAX_CITY_STOPS}/${MAX_CITY_STOPS}`);
  const items = out.match(/<li[^>]*>.*?<\/li>/g) ?? [];
  expect(items).toHaveLength(3);
  expect(items[0]).toContain('class="active"');
  expect(items[0]).toContain("Đang dẫn: Quán Trà Đá Bà Tư");
  expect(items[1]).toContain("Chặng kế: Chợ Trời Hoa Sữa");
  expect(items[2]).toContain("Chặng kế: Phòng khám Thú y");
  expect([...out.matchAll(/<i class="num" aria-hidden="true">(\d)<\/i>/g)].map((m) => m[1])).toEqual(["1", "2", "3"]);
  expect(out.match(/class="active"/g)).toHaveLength(1);
  expect(out).toContain('aria-label="Bỏ chặng Chợ Trời Hoa Sữa"');
  expect(out).toContain(">Hủy lộ trình</button>");
  // Chưa vào phố (chưa có đích) thì không chặng nào đánh dấu đang dẫn
  expect(html(createElement(CityTripStrip, { stops: [tea], leadCode: null, onRemove, onCancel }))).not.toContain("Đang dẫn");
});

it("bản đồ vẽ số ghim, ghi chặng trong tên ghim và nét đứt cho các chặng sau", () => {
  vi.mocked(useJobPins).mockReturnValue([]);
  const base = { center: tea.at, pos: { ...tea.at, heading: 0 }, pois: [tea, market], zoom: 6, target: tea, route: [], level: 99, interactive: true, onPickPoi: noop };
  const plain = html(createElement(CityMap2D, base));
  expect(plain).not.toContain("của lộ trình");
  expect(plain).not.toContain('fill="#2456c4"');
  expect(plain).not.toContain('stroke="#2f9a4a"');

  // Tuyến ngắn hơn 2 điểm (đi không tới) thì không vẽ
  const out = html(createElement(CityMap2D, { ...base, stops: [tea, market], nextLegs: [[tea.at, market.at], [tea.at]] }));
  expect(out.match(/aria-label="[^"]*của lộ trình"/g)).toEqual([
    'aria-label="Quán Trà Đá Bà Tư · Chặng 1 của lộ trình"',
    'aria-label="Chợ Trời Hoa Sữa · Chặng 2 của lộ trình"',
  ]);
  expect(out.match(/<text[^>]*font-weight="900" fill="#fff">\d<\/text>/g)?.map((text) => text.match(/>(\d)</)![1])).toEqual(["1", "2"]);
  const badges = [...out.matchAll(/<circle cx="([-\d.e]+)" cy="([-\d.e]+)" r="[\d.]+" fill="#2456c4"/g)].map((m) => [Number(m[1]), Number(m[2])] as [number, number]);
  expect(badges).toHaveLength(2);
  // Chặng sau nằm ngay tâm điểm; chặng đầu dời sang góc phải-trên để không che cờ đích
  expect(badges[1]![0]).toBeCloseTo(market.at.x, 5);
  expect(badges[1]![1]).toBeCloseTo(market.at.y, 5);
  const [dx, dy] = [badges[0]![0] - tea.at.x, badges[0]![1] - tea.at.y];
  expect(dx).toBeGreaterThan(0);
  expect(dx).toBeCloseTo(-dy, 5);
  expect(out.match(/stroke="#2f9a4a"/g)).toHaveLength(1);
  expect(out.match(/href="\/icons\/map\/destination\.webp"/g)).toHaveLength(1);
});
