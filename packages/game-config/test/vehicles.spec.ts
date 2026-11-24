import { describe, expect, it } from "vitest";
import { DEFAULT_GAMEPLAY_CONFIG, VEHICLES, applyVehiclesConfig, parseConfigPayload, vehicleSpeed } from "../src";

describe("Config xe (13 mẫu, Admin chỉnh số)", () => {
  it("bản mặc định hợp lệ; xoá mẫu hoặc thêm mã chưa có mô hình bị chặn", () => {
    const def = DEFAULT_GAMEPLAY_CONFIG.vehicles;
    expect(() => parseConfigPayload("vehicles", def)).not.toThrow();
    const { coupe: _, ...missing } = def;
    expect(() => parseConfigPayload("vehicles", missing)).toThrow(/không được xoá/);
    expect(() => parseConfigPayload("vehicles", { ...def, xe_la: def.car })).toThrow(/chưa có mô hình/);
  });

  it("xe đắt chạy nhanh hơn trong cùng loại; Huyền thoại không bán Kim cương", () => {
    const cars = Object.values(VEHICLES).filter((v) => v.kind === "car" && v.tier !== "legend").sort((a, b) => a.priceXu - b.priceXu);
    for (let i = 1; i < cars.length; i++) expect(cars[i]!.speed).toBeGreaterThanOrEqual(cars[i - 1]!.speed);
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
