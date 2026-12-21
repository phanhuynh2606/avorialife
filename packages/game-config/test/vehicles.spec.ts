import { describe, expect, it } from "vitest";
import { CAR_SHOP_GROUPS, INTERIORS, vehicleCategoryLabel, DEFAULT_GAMEPLAY_CONFIG, VEHICLES, applyVehiclesConfig, parseConfigPayload, parseStoredConfigPayload, vehicleSpeed } from "../src";

describe("Config xe (16 mẫu, Admin chỉnh số)", () => {
  it("bổ sung số chỗ cho bản cũ và kiểm tra giới hạn khi đăng", () => {
    const legacy = Object.fromEntries(Object.entries(VEHICLES).map(([code, { seats: _, ...v }]) => [code, v]));
    expect(parseStoredConfigPayload("vehicles", legacy)).toEqual(VEHICLES);
    expect(Object.fromEntries(Object.entries(VEHICLES).map(([code, v]) => [code, v.seats]))).toEqual({
      bicycle: 1, ebike: 1, motorbike: 2, adventure: 2, scooter_ev: 2,
      car: 4, sedan_ev: 4, coupe: 4, suv: 7, fullsize_suv: 7, jeep: 7,
      sport: 2, muscle: 2, supercar: 2, supercar_ev: 2, classic: 2,
    });
    expect(() => parseConfigPayload("vehicles", { ...VEHICLES, bicycle: { ...VEHICLES.bicycle, seats: 2 } })).toThrow();
  });

  it("mỗi ô tô có đúng một nhóm và một bục nằm trong khu mang tên nhóm", () => {
    const room = INTERIORS.showroom_oto!;
    if (room.kind !== "showroom") throw new Error("Thiếu showroom");
    const cars = Object.keys(VEHICLES).filter(code => VEHICLES[code]!.kind === "car").sort();
    expect(CAR_SHOP_GROUPS.flatMap(group => group.codes).sort()).toEqual(cars);
    expect(room.slots.map(slot => slot.car).sort()).toEqual(cars);
    for (const slot of room.slots) {
      const zones = room.zones.filter(z => slot.x >= z.x && slot.x <= z.x + z.w && slot.y >= z.y && slot.y <= z.y + z.d);
      expect(zones.map(z => z.name)).toEqual([vehicleCategoryLabel(slot.car, VEHICLES[slot.car]!)]);
    }
    expect(vehicleCategoryLabel("muscle", VEHICLES.muscle!)).toBe("Tầm trung");
    expect(vehicleCategoryLabel("scooter_ev", VEHICLES.scooter_ev!)).toBe("Cao cấp");
  });

  it("bản mặc định hợp lệ; xoá mẫu hoặc thêm mã chưa có mô hình bị chặn", () => {
    const def = DEFAULT_GAMEPLAY_CONFIG.vehicles;
    expect(() => parseConfigPayload("vehicles", def)).not.toThrow();
    const { coupe: _, ...missing } = def;
    expect(() => parseConfigPayload("vehicles", missing)).toThrow(/không được xoá/);
    expect(() => parseConfigPayload("vehicles", { ...def, xe_la: def.car })).toThrow(/chưa có mô hình/);
  });

  it("hai xe điện dùng đúng giá duyệt trong bản mới và bản đã lưu", () => {
    const { scooter_ev, supercar_ev, ...legacy } = DEFAULT_GAMEPLAY_CONFIG.vehicles;
    const restored = parseStoredConfigPayload("vehicles", legacy);
    expect(restored.scooter_ev).toMatchObject({ energy: "electric", soldAt: "tiem_xe_dap", priceXu: 50000, priceGems: 50 });
    expect(restored.supercar_ev).toMatchObject({ energy: "electric", soldAt: "showroom_oto", priceXu: 700000, priceGems: 700 });
    expect(restored.scooter_ev).toEqual(scooter_ev);
    expect(restored.supercar_ev).toEqual(supercar_ev);
    expect(parseStoredConfigPayload("vehicles", { ...legacy, scooter_ev: { ...scooter_ev, priceXu: 51000 } }).scooter_ev!.priceXu).toBe(51000);
    expect(() => parseConfigPayload("vehicles", legacy)).toThrow();
  });

  it("giá showroom và giá bổ sung cho bảng cũ thiếu SUV cỡ lớn", () => {
    const { fullsize_suv, ...old } = DEFAULT_GAMEPLAY_CONFIG.vehicles;
    expect([old.car, old.jeep, old.muscle, fullsize_suv, old.suv].map(v => [v!.priceXu, v!.priceGems]))
      .toEqual([[55000, 55], [130000, 130], [180000, 180], [230000, 230], [400000, 400]]);
    expect(parseStoredConfigPayload("vehicles", old).fullsize_suv).toEqual(fullsize_suv);
    const custom = { ...fullsize_suv, priceXu: 240000 };
    expect(parseStoredConfigPayload("vehicles", { ...old, fullsize_suv: custom }).fullsize_suv).toEqual(custom);
  });

  it("siêu xe nhanh nhất; ô tô và xe máy nằm trong dải tốc độ đã chốt", () => {
    const fleet = Object.values(VEHICLES);
    const cars = fleet.filter(v => v.kind === "car").map(v => v.speed);
    const motorbikes = fleet.filter(v => v.kind === "ebike" || v.kind === "motorbike").map(v => v.speed);
    expect(Math.min(...cars)).toBe(14);
    expect(Math.max(...cars)).toBe(19.4);
    expect(fleet.filter(v => v.speed === 19.4).map(v => v.name)).toEqual([
      VEHICLES.supercar!.name, VEHICLES.supercar_ev!.name,
    ]);
    expect(Math.min(...motorbikes)).toBe(11);
    expect(Math.max(...motorbikes)).toBe(13);
  });

  it("xe đắt có tầm bằng hoặc xa hơn trong cùng nhóm năng lượng", () => {
    const fleet = Object.values(VEHICLES).sort((a, b) => a.priceXu - b.priceXu);
    for (const [energy, min, max] of [["electric", 3000, 5300], ["petrol", 5000, 8000]] as const) {
      const ranges = fleet.filter(v => v.energy === energy).map(v => v.rangeM);
      expect(ranges).toEqual([...ranges].sort((a, b) => a - b));
      expect(ranges[0]).toBe(min);
      expect(ranges.at(-1)).toBe(max);
    }
    expect(VEHICLES.classic!.priceGems).toBeNull();
  });

  it("bản publish ghi đè số mặc định; mã lạ bị bỏ qua", () => {
    const old = VEHICLES.jeep!;
    applyVehiclesConfig({ jeep: { ...old, speed: 20 }, xe_la: old });
    expect(vehicleSpeed("jeep", 100)).toBe(20);
    expect(VEHICLES.xe_la).toBeUndefined();
    // mặc định seed DB không bị ghi đè theo
    expect(DEFAULT_GAMEPLAY_CONFIG.vehicles.jeep!.speed).toBe(old.speed);
    applyVehiclesConfig({ jeep: old });
  });
});
