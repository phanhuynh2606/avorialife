import { expect, it } from "vitest";
import {
  configFieldErrors,
  childSchema,
  emptyComposite,
  fieldKind,
  objectKeys,
  schemaOf,
} from "../src/lib/config-schema";

it("bảng nhiệm vụ lấy cột từ schema: có rewardXp/rewardXu dù dữ liệu chưa có", () => {
  const row = childSchema(childSchema(schemaOf("quest"), "tutorial"), "0");
  expect(objectKeys(row)).toEqual(
    expect.arrayContaining(["code", "rewardXp", "rewardXu"]),
  );
  expect(fieldKind(childSchema(row, "rewardXp"))).toBe("number");
  expect(fieldKind(childSchema(schemaOf("quest"), "dailyQuestBaseXu"))).toBe(
    "number",
  );
});

it("can start an absent object or array using the livestock schema", () => {
  const animal = childSchema(schemaOf("livestock"), "CHICKEN");
  expect(emptyComposite(childSchema(animal, "oldMeat"))).toEqual({});
  expect(emptyComposite(childSchema(animal, "tiers"))).toEqual([{}]);
  expect(emptyComposite(childSchema(animal, "lifespanCycles"))).toBeUndefined();
});

it("bảng thưởng mời bạn chỉnh được cấp, đơn vị và số lượng từng mốc", () => {
  const row = childSchema(childSchema(schemaOf("referral"), "milestones"), "0");
  expect(objectKeys(row)).toEqual(["level", "currency", "amount"]);
  expect(fieldKind(childSchema(row, "level"))).toBe("number");
  expect(fieldKind(childSchema(row, "currency"))).toBe("string");
  expect(fieldKind(childSchema(row, "amount"))).toBe("number");
});

it("mỗi domain có nhóm cho tất cả các trường gốc trong Zod", async () => {
  const { CONFIG_DOMAINS } = await import("@avoria/game-config");
  const { FIELD_LABELS, FIELD_SECTIONS } =
    await import("../src/constants/config-meta");
  expect(Object.keys(FIELD_SECTIONS).sort()).toEqual(
    [...CONFIG_DOMAINS].sort(),
  );

  for (const domain of CONFIG_DOMAINS) {
    const schema = schemaOf(domain);
    const keys = objectKeys(schema);
    const sections = FIELD_SECTIONS[domain];
    for (const { label, desc } of sections) {
      expect(label).not.toBe("");
      expect(desc).not.toBe("");
    }

    if (keys.length > 0) {
      const covered = sections.flatMap(({ keys }) => keys ?? []);
      expect(covered.sort(), domain).toEqual(keys.sort());
      for (const key of covered)
        expect(FIELD_LABELS[key], `${domain}.${key}`).toBeTruthy();
    } else {
      expect(sections.map((section) => section.keys)).toEqual([null]);
      expect(objectKeys(childSchema(schema, "_entry")).length).toBeGreaterThan(
        0,
      );
    }
  }
});

it("nhóm Chăn nuôi bao phủ trường con giống, sản phẩm, chuồng và thức ăn", async () => {
  const { LIVESTOCK_ENTRY_SECTIONS } =
    await import("../src/constants/config-field-sections");
  const schema = childSchema(schemaOf("livestock"), "CHICKEN");
  expect(
    LIVESTOCK_ENTRY_SECTIONS.flatMap<string>(({ keys }) => keys).sort(),
  ).toEqual(
    objectKeys(schema)
      .filter((key) => !["type", "barn", "kind"].includes(key))
      .sort(),
  );
  expect(fieldKind(childSchema(schema, "lifespanCycles"))).toBe("number");
  expect(
    fieldKind(
      childSchema(childSchema(childSchema(schema, "tiers"), "0"), "capacity"),
    ),
  ).toBe("number");
});
it("marks the chat protocol length as fixed by the schema", () => {
  expect(fieldKind(childSchema(schemaOf("chat"), "maxLength"))).toBe("literal");
});

it("chỉ rõ từng ô sai kể cả dòng lồng trong bảng Shipper", async () => {
  const { DEFAULT_GAMEPLAY_CONFIG } = await import("@avoria/game-config");
  const config = DEFAULT_GAMEPLAY_CONFIG.shipper;
  const errors = configFieldErrors("shipper", {
    ...config,
    motorbikeUnlockLevel: 0,
    carUnlockLevel: 51,
    fareTiers: config.fareTiers.map((row, index) =>
      index === 1 ? { ...row, pct: -1 } : row,
    ),
  });
  expect(errors.get("motorbikeUnlockLevel")).toBe("Nhập số lớn hơn 0.");
  expect(errors.get("carUnlockLevel")).toBe("Nhập số không quá 50.");
  expect(errors.has("fareTiers.1.pct")).toBe(true);
  expect(configFieldErrors("shipper", config).size).toBe(0);
});
