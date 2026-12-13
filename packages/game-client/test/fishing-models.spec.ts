import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { it, expect } from "vitest";
import { FISHING_CONFIG as F } from "@avoria/game-config";
import { FISHING_MODELS } from "../src/bridge";

const folder = join(
  fileURLToPath(new URL("../../../apps/web/public/", import.meta.url)),
  FISHING_MODELS,
);
it.each([...F.common, ...F.rare, F.rareDefault])(
  "ships a skinned $code with a shared palette and log portrait",
  ({ code }) => {
    const glb = readFileSync(join(folder, code + ".glb"));
    expect(glb.toString("ascii", 0, 4)).toBe("glTF");
    expect(glb.readUInt32LE(8)).toBe(glb.length);
    const model = JSON.parse(
      glb.toString("utf8", 20, 20 + glb.readUInt32LE(12)),
    );
    expect(model.images).toMatchObject([{ uri: "shoal.png" }]);
    expect(
      model.skins[0].joints.map((i: number) => model.nodes[i].name),
    ).toContain("Tail");
    expect(
      readFileSync(join(folder, "shoal.png")).toString("ascii", 1, 4),
    ).toBe("PNG");
    const portrait = readFileSync(join(folder, code + ".webp"));
    expect(portrait.toString("ascii", 8, 16)).toBe("WEBPVP8X");
    expect(portrait[20]! & 0x10).toBe(0x10); // WebP alpha flag
  },
);
