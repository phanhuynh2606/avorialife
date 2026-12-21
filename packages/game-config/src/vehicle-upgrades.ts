import { z } from "zod";
import type { VehicleDef } from "./world";

// Số chủ dự án duyệt 21/12/2026 (UPG-02); Admin chỉnh qua domain "vehicleUpgrades".
export const VEHICLE_UPGRADE_GROUPS = [
  "engine",
  "fuel",
  "charge",
  "tires",
  "brakes",
] as const;
export type VehicleUpgradeGroup = (typeof VEHICLE_UPGRADE_GROUPS)[number];
export type VehicleUpgradeLevels = Partial<Record<VehicleUpgradeGroup, number>>;

const defaultLevels = [16, 30, 45];
const defaultStepXu = 50;
const pct = z.number().min(0).max(100);
export const VehicleUpgradesSchema = z
  .object({
    /** Giá mỗi cấp tính theo % giá xe: phần tử i là giá lên cấp i+1. */
    pricePercent: z.array(pct.positive()).length(3),
    unlockLevels: z
      .array(z.number().int().positive())
      .length(3)
      .refine((levels) => levels.every((v, i) => !i || v > levels[i - 1]!))
      .default(defaultLevels),
    priceStepXu: z.number().int().positive().default(defaultStepXu),
    priceFloorXu: z.number().int().positive(),
    engine: z.object({ speedPercent: pct, accelPercent: pct }).strict(),
    fuel: z.object({ rangePercent: pct }).strict(),
    charge: z.object({ chargePercent: pct }).strict(),
    tires: z.object({ slipPercent: pct, curbLossPercent: pct }).strict(),
    brakes: z.object({ brakePercent: pct }).strict(),
  })
  .strict();
export type VehicleUpgradesConfig = z.infer<typeof VehicleUpgradesSchema>;

export const VEHICLE_UPGRADES_CONFIG: VehicleUpgradesConfig = {
  pricePercent: [5, 7, 8],
  unlockLevels: defaultLevels,
  priceStepXu: defaultStepXu,
  priceFloorXu: 500,
  engine: { speedPercent: 8, accelPercent: 20 },
  fuel: { rangePercent: 25 },
  charge: { chargePercent: 25 },
  tires: { slipPercent: 10, curbLossPercent: 15 },
  brakes: { brakePercent: 12 },
};

/** Đọc cột JSON trong DB; nhóm lạ hoặc cấp sai bị bỏ qua thay vì làm hỏng cả xe. */
export function readVehicleUpgrades(value: unknown): VehicleUpgradeLevels {
  const out: VehicleUpgradeLevels = {};
  if (!value || typeof value !== "object") return out;
  for (const g of VEHICLE_UPGRADE_GROUPS) {
    const lv = (value as Record<string, unknown>)[g];
    if (Number.isInteger(lv) && (lv as number) > 0) out[g] = lv as number;
  }
  return out;
}

export const maxUpgradeLevel = (cfg = VEHICLE_UPGRADES_CONFIG) =>
  cfg.pricePercent.length;

/** Nhóm nào áp được cho xe: xe đạp không có máy/bình, chỉ xe điện mới sạc. */
export function upgradeGroupsFor(def: VehicleDef): VehicleUpgradeGroup[] {
  return VEHICLE_UPGRADE_GROUPS.filter((g) =>
    g === "charge"
      ? !!def.chargeSeconds
      : g === "engine" || g === "fuel"
        ? def.energy !== "none"
        : true,
  );
}

/** Giá lên `nextLevel` (1-based); null khi vượt cấp tối đa hoặc nhóm không áp cho xe. */
export function upgradePrice(
  def: VehicleDef,
  group: VehicleUpgradeGroup,
  nextLevel: number,
  cfg = VEHICLE_UPGRADES_CONFIG,
) {
  const percent = cfg.pricePercent[nextLevel - 1];
  if (!percent || !upgradeGroupsFor(def).includes(group)) return null;
  const cost = Math.max(cfg.priceFloorXu, (def.priceXu * percent) / 100);
  return {
    GOLD: Math.ceil(cost / cfg.priceStepXu) * cfg.priceStepXu,
    requiredLevel: cfg.unlockLevels[nextLevel - 1]!,
  };
}

export function vehicleUpgradeView(
  def: VehicleDef | undefined,
  value: unknown,
  cfg: VehicleUpgradesConfig,
  playerLevel: number,
) {
  const upgrades = readVehicleUpgrades(value);
  const upgradePrices =
    def &&
    Object.fromEntries(
      upgradeGroupsFor(def).map((group) => {
        const price = upgradePrice(def, group, (upgrades[group] ?? 0) + 1, cfg);
        return [
          group,
          price && { ...price, locked: playerLevel < price.requiredLevel },
        ];
      }),
    );
  return { upgrades, upgradePrices };
}

/** Chỉ số sau nâng cấp: mức tăng/giảm cộng dồn tuyến tính theo cấp; hệ số nhân 1 = như xe gốc. */
export function upgradedVehicle(
  def: VehicleDef,
  levels: VehicleUpgradeLevels = {},
  cfg = VEHICLE_UPGRADES_CONFIG,
) {
  const allowed = upgradeGroupsFor(def);
  // Cấp lạ (âm, vượt trần, nhóm không áp cho xe) coi như 0 để dữ liệu hỏng không phá chỉ số.
  const lv = (g: VehicleUpgradeGroup) =>
    allowed.includes(g)
      ? Math.max(0, Math.min(maxUpgradeLevel(cfg), Math.floor(levels[g] ?? 0)))
      : 0;
  const scale = (g: VehicleUpgradeGroup, percent: number) =>
    Math.max(0, 1 + (lv(g) * percent) / 100);
  return {
    ...def,
    speed: def.speed * scale("engine", cfg.engine.speedPercent),
    rangeM: Math.round(def.rangeM * scale("fuel", cfg.fuel.rangePercent)),
    ...(def.chargeSeconds && {
      chargeSeconds: Math.max(
        1,
        Math.round(
          def.chargeSeconds * scale("charge", -cfg.charge.chargePercent),
        ),
      ),
    }),
    accelMul: scale("engine", cfg.engine.accelPercent),
    slipMul: scale("tires", -cfg.tires.slipPercent),
    curbLossMul: scale("tires", -cfg.tires.curbLossPercent),
    brakeDistanceMul: scale("brakes", -cfg.brakes.brakePercent),
  };
}

export function vehicleAcceleration(max: number, car: boolean, multiplier = 1) {
  return (max / (car ? 2.4 : 1.6)) * multiplier;
}
