import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  CATALOG,
  PALETTES,
  fits,
  wornFiles,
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
