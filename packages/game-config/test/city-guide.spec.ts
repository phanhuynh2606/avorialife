import { describe, expect, it } from "vitest";
import {
  CITY_GUIDE,
  CITY_MAP_POIS,
  FUEL_STATIONS,
  NPCS,
  POI_SERVICE,
  POI_SERVICE_LABEL,
  isCityPoiInteractive,
  poiGuideCard,
  poiNpcHours,
} from "../src";

const poi = (code: string) => CITY_MAP_POIS.find((p) => p.code === code)!;
const HOURS = Array.from({ length: 24 }, (_, hour) => hour);

describe("thẻ Local Guide của điểm trên Bản đồ", () => {
  it("mỗi điểm bản đồ đều có thẻ hợp lệ ở mọi giờ", () => {
    for (const place of CITY_MAP_POIS) {
      for (const hour of HOURS) {
        const card = poiGuideCard(place, hour);
        const where = `${place.code} lúc ${hour}h`;
        expect(card.hours.trim(), where).not.toBe("");
        expect(card.culture.trim(), `${where} thiếu ghi chú văn hoá`).not.toBe("");
        if (card.tip !== undefined) expect(card.tip.trim(), where).not.toBe("");
        if (isCityPoiInteractive(place))
          expect(card.services.length, `${where} thiếu dịch vụ`).toBeGreaterThan(0);
      }
    }
  });

  it("thẻ phủ đúng danh sách điểm bản đồ, không thừa không thiếu", () => {
    expect(Object.keys(CITY_GUIDE).sort()).toEqual(
      CITY_MAP_POIS.map((place) => place.code).sort(),
    );
  });

  it("mọi dịch vụ đều có nhãn tiếng Việt riêng", () => {
    const labels = Object.values(POI_SERVICE).map((service) => POI_SERVICE_LABEL[service].trim());
    expect(labels.every(Boolean)).toBe(true);
    expect(new Set(labels).size).toBe(labels.length);
  });

  it("lịch NPC chỉ trỏ tới điểm có trên bản đồ, trong khoảng 0–24 giờ", () => {
    const codes = new Set(CITY_MAP_POIS.map((place) => place.code));
    for (const npc of NPCS) {
      expect(npc.schedule.length).toBeGreaterThan(0);
      for (const shift of npc.schedule) {
        expect(codes.has(shift.poi), `${npc.code} đứng ở ${shift.poi}`).toBe(true);
        const from = shift.from ?? 0;
        const to = shift.to ?? 24;
        expect(from).toBeGreaterThanOrEqual(0);
        expect(to).toBeLessThanOrEqual(24);
        expect(from).toBeLessThan(to);
      }
    }
  });

  it("giờ mở ghi rõ ca NPC trực; chỗ không có NPC thì mở cả ngày", () => {
    expect(poiGuideCard(poi("tra_da_ba_tu"), 3)).toMatchObject({
      present: true,
      hours: "Bà Tư có mặt cả ngày",
      services: ["Nghỉ trà đá", "Nhận nhiệm vụ", "Làm thêm: Rót trà đá"],
    });
    expect(poiGuideCard(poi("nha_van_hoa"), 12)).toMatchObject({
      present: true,
      hours: "Cô Hòa 6:00–17:00",
      services: ["Làm thêm: Phát báo"],
    });
    expect(poiGuideCard(poi("nha_van_hoa"), 18).present).toBe(false);
    expect(poiGuideCard(poi("nha_van_hoa"), 17).present).toBe(false);
    expect(poiGuideCard(poi("quang_truong"), 18)).toMatchObject({
      present: true,
      hours: "Cô Hòa 17:00–24:00",
    });
    expect(poiGuideCard(poi("quang_truong"), 3).present).toBe(false);
    expect(poiGuideCard(poi("khu_cau_ca"), 5).present).toBe(true);
    expect(poiGuideCard(poi("khu_cau_ca"), 4).present).toBe(false);
    expect(poiGuideCard(poi("vuon_hoa_ly_thai_to"), 0)).toMatchObject({
      present: null,
      hours: "Mở cả ngày",
      services: [],
    });
  });

  it("cây xăng và trạm sạc hiện đúng dịch vụ theo loại nhiên liệu", () => {
    for (const [code, fuel] of Object.entries(FUEL_STATIONS)) {
      expect(poiGuideCard(poi(code), 12).services).toEqual([fuel === "petrol" ? "Đổ xăng" : "Sạc pin"]);
      expect(poiGuideCard(poi(code), 12).present).toBeNull();
      expect(poiNpcHours(code)).toEqual([]);
    }
  });

  it("thẻ đổi theo giờ thực, không giữ trạng thái cũ", () => {
    const place = poi("nha_van_hoa");
    expect(HOURS.filter((hour) => poiGuideCard(place, hour).present === true)).toEqual([
      6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16,
    ]);
  });
});
