import { readdirSync } from "node:fs";
import { expect, it } from "vitest";
import {
  hasNpcModel,
  NPC_MODEL_CODES,
  npcModelPath,
} from "@avoria/assets-manifest";

it("lists exactly the NPC models shipped with the web client", () => {
  const files = readdirSync(
    new URL("../../../apps/web/public/models/npcs/", import.meta.url),
  ).filter((file) => file.endsWith(".glb"));
  expect(NPC_MODEL_CODES.map((code) => `${code}.glb`).sort()).toEqual(
    files.sort(),
  );
  for (const code of NPC_MODEL_CODES) {
    expect(hasNpcModel(code)).toBe(true);
    expect(npcModelPath(code)).toBe(`/models/npcs/${code}.glb`);
  }
  expect(hasNpcModel("missing-model")).toBe(false);
});
