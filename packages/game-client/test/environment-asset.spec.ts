import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { expect, it } from "vitest";
import { SHOWROOM_ENVIRONMENT } from "@avoria/assets-manifest";

it("ships the byte-identical lobby HDR locally instead of fetching it during entry", () => {
  const file = readFileSync(
    new URL(`../../../apps/web/public${SHOWROOM_ENVIRONMENT}`, import.meta.url),
  );
  expect(file.subarray(0, 200).toString()).toContain("FORMAT=32-bit_rle_rgbe");
  expect(createHash("sha256").update(file).digest("hex")).toBe(
    "8b73849c956e2d97e7a6cfacbe9396d90a84fcbd9b24327a37a6629150055cca",
  );
});
