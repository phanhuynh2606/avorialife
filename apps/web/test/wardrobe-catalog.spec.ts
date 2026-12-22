import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  CATALOG,
  PALETTES,
  PRESETS,
  fits,
  wornFiles,
  withoutArea,
} from "../src/app/lab/wardrobe/catalog";

const PUBLIC = join(__dirname, "../public");

describe.each(Object.entries(CATALOG))("Tủ đồ %s", (_, catalog) => {
  const offered = catalog.slots.flatMap(({ options }) =>
    Object.keys(options).filter(Boolean),
  );

  it("bày đủ mọi món đã xuất từ Blender và món nào cũng có file", () => {
    expect([...offered].sort()).toEqual(
      Object.keys(catalog.rules.items).sort(),
    );
    for (const file of ["base", ...offered])
      expect(existsSync(join(PUBLIC, catalog.dir, file + ".glb")), file).toBe(
        true,
      );
  });

  it("món nào ngoài tóc cũng có bộ màu, và màu trỏ đúng ô nhuộm", () => {
    const slots = new Set(
      Object.values(catalog.rules.dyes).flatMap((d) => Object.keys(d)),
    );
    for (const file of offered.filter((f) => !f.startsWith("hair-"))) {
      // Mấn may cùng vải áo dài nên đi theo màu áo, không bán màu riêng.
      if (file === "headpiece-mai") continue;
      expect(PALETTES[file]?.length, file).toBeGreaterThan(1);
      for (const { id, colors } of PALETTES[file]!)
        for (const slot of Object.keys(colors))
          expect(slots.has(slot), `${file}/${id}: ${slot}`).toBe(true);
    }
  });
});

it.each(Object.entries(PRESETS))(
  "preset %s mặc đủ món và đúng bộ màu",
  (body, presets) => {
    const catalog = CATALOG[body]!;
    for (const { name, outfit, picked } of presets) {
      const { dress, hair, top, bottom, shoes, accessory } = outfit;
      const wanted = [
        dress,
        hair,
        top,
        bottom,
        shoes,
        ...accessory.split(","),
      ].filter(Boolean);
      expect(wornFiles(catalog, outfit).sort(), name).toEqual(wanted.sort());
      for (const file of wanted)
        expect(catalog.rules.items[file], file).toBeDefined();
      for (const [file, id] of Object.entries(picked))
        expect(
          PALETTES[file]?.some((p) => p.id === id),
          file,
        ).toBe(true);
    }
  },
);

it("ẩn phụ kiện không hợp bộ đang mặc", () => {
  const nu = CATALOG["Nữ"]!;
  expect(fits(nu, ["hair-bun"], "tiara-astra")).toBe(true);
  expect(fits(nu, ["hair-bob"], "tiara-astra")).toBe(false);
  const outfit = {
    dress: "",
    hair: "hair-bun",
    top: "polo",
    bottom: "cargo",
    shoes: "",
    accessory: "pin-polaris",
  };
  expect(wornFiles(CATALOG["Nam"]!, outfit)).not.toContain("pin-polaris");
});

it("mỗi vị trí chỉ đeo một phụ kiện", () => {
  const nu = CATALOG["Nữ"]!;
  // Đang đội mấn thì vẫn bấm được miện: miện thay chỗ mấn, hoa tai giữ nguyên.
  const rest = withoutArea(
    ["hair-bun", "headpiece-mai", "earrings-dew"],
    "tiara-astra",
  );
  expect(rest).toEqual(["hair-bun", "earrings-dew"]);
  expect(fits(nu, rest, "tiara-astra")).toBe(true);
});

it("món đội đầu và kính râm dùng được với mọi kiểu tóc", () => {
  for (const catalog of Object.values(CATALOG)) {
    const options = (slot: string) =>
      Object.keys(catalog.slots.find((s) => s.slot === slot)!.options);
    const any = options("accessory").filter((file) =>
      /^(hat-|headphones|bow-ribbon|glasses-sun)/.test(file),
    );
    expect(any.length).toBeGreaterThan(4);
    for (const hair of options("hair").filter(Boolean))
      for (const file of any)
        expect(fits(catalog, [hair], file), hair + file).toBe(true);
  }
});
