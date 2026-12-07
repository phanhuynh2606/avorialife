import { describe, expect, it } from "vitest";
import { calculateLazyEnergyRecovery, PETS_CONFIG, PET_TRICK, PetsSchema } from "@avoria/game-config";
import {
  nextPetFeeding,
  petBond,
  petBuffActive,
  petIsFed,
  petLooks,
  petIssueChances,
  pettingStatus,
  petTrickUnlocked,
} from "../src/pets";

describe("PET-001", () => {
  const now = new Date("2026-12-01T01:00:00Z");
  const hour = 3_600_000;

  it("giữ pet đói và tính thời gian no theo mốc lớn hơn", () => {
    expect(petIsFed({ fedUntil: now }, now)).toBe(false);
    expect(nextPetFeeding(now, now, PETS_CONFIG)).toEqual(
      new Date(+now + 24 * hour),
    );
    expect(nextPetFeeding(new Date(+now + 2 * hour), now, PETS_CONFIG)).toEqual(
      new Date(+now + 26 * hour),
    );
    expect(
      nextPetFeeding(new Date(+now + 7 * 24 * hour), now, PETS_CONFIG),
    ).toBeNull();
  });

  it("áp cooldown và số lượt mỗi ngày theo giờ Việt Nam", () => {
    expect(
      pettingStatus(new Date(+now - 60_000), 1, now, PETS_CONFIG).nextPetAt,
    ).toEqual(new Date(+now + hour - 60_000));
    expect(
      pettingStatus(new Date(+now - 2 * hour), 3, now, PETS_CONFIG).nextPetAt,
    ).toEqual(new Date("2026-12-01T17:00:00Z"));
    expect(
      pettingStatus(new Date("2026-11-30T16:59:00Z"), 3, now, PETS_CONFIG),
    ).toEqual({ today: 0, nextPetAt: null });
  });

  it("thỏ trừ điểm phần trăm trực tiếp và floor ở 0", () => {
    const care = petIssueChances({ pestChance: 0.02, weedChance: 0.15 }, 0.05);
    expect(care.pestChance).toBe(0);
    expect(care.weedChance).toBeCloseTo(0.1);
  });

  it("mèo chỉ tăng hồi tự nhiên trong thời gian no và buff cùng loại không cộng dồn", () => {
    const bonus = {
      from: new Date(+now + hour),
      until: new Date(+now + 2 * hour),
      rate: 0.1,
    };
    const energy = { NATURAL_RECOVER_MINUTES: 6, OVERNIGHT_HOURS: 10 };
    const end = new Date(+now + 3 * hour);
    const outcome = calculateLazyEnergyRecovery(
      10,
      100,
      now,
      end,
      energy,
      null,
      undefined,
      [bonus, bonus],
    );
    expect(outcome).toEqual({ newEnergy: 41, recovered: 31, anchor: end });
  });
});

describe("Bậc thân thú cưng", () => {
  const now = new Date("2026-12-01T01:00:00Z");
  const fed = new Date(+now + 3_600_000);
  it("mở trò đúng bậc và đọc được bản thiết lập cũ", () => {
    const { tricks, streetCare, accessories, ...legacy } = PETS_CONFIG;
    const config = PetsSchema.parse(legacy);
    expect(config).toMatchObject({ tricks, streetCare, accessories });
    expect(petTrickUnlocked(PET_TRICK.SIT, 29, config)).toBe(false);
    expect(petTrickUnlocked(PET_TRICK.SIT, 30, config)).toBe(true);
    expect(petTrickUnlocked(PET_TRICK.SHAKE, 100, config)).toBe(true);
    expect(petTrickUnlocked(PET_TRICK.ROLL, 250, config)).toBe(true);
    expect(petTrickUnlocked("constructor", 500, config)).toBe(false);
  });
  it("tính bậc theo mốc điểm thân", () => {
    expect(petBond(0, PETS_CONFIG)).toBe(1);
    expect(petBond(29, PETS_CONFIG)).toBe(1);
    expect(petBond(30, PETS_CONFIG)).toBe(2);
    expect(petBond(9999, PETS_CONFIG)).toBe(5);
  });
  it("buff chỉ bật khi no và đủ bậc thân", () => {
    expect(petBuffActive({ fedUntil: fed, affection: 0 }, now, PETS_CONFIG)).toBe(false);
    expect(petBuffActive({ fedUntil: fed, affection: 30 }, now, PETS_CONFIG)).toBe(true);
    expect(petBuffActive({ fedUntil: now, affection: 500 }, now, PETS_CONFIG)).toBe(false);
  });
  it("lớn dần theo bậc: con non → nhỡ → trưởng thành", () => {
    const scale = PETS_CONFIG.species.shiba.growthScale;
    expect(petLooks(0, scale, PETS_CONFIG)).toMatchObject({ stage: 0, scale: 0.7, bestie: false });
    expect(petLooks(99, scale, PETS_CONFIG)).toMatchObject({ stage: 0 });
    expect(petLooks(100, scale, PETS_CONFIG)).toMatchObject({ stage: 1, scale: 1 });
    expect(petLooks(499, scale, PETS_CONFIG)).toMatchObject({ stage: 1, bestie: false });
    expect(petLooks(500, scale, PETS_CONFIG)).toMatchObject({ stage: 2, scale: 1.4, bestie: true });
  });
});
