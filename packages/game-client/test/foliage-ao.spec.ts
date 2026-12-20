import { expect, it } from "vitest";
import { makeKit, v } from "../src/kit";
import { foliage } from "../src/tree-geometry";

it("bakes darker centers and unchanged rims into the original leaf triangles", () => {
  const kit = makeKit({ leafCards: "#ffffff" });
  const center = v(20, 7, -25);
  foliage(kit.add, kit.rnd, center, 1, { cards: "leafCards" }, 0.6);
  const geo = kit.finish()[0]![1];
  const pos = geo.getAttribute("position");
  const colors = geo.getAttribute("color");
  expect(pos.count).toBe(24 * 6);
  let contrast = 0;
  for (let i = 0; i < pos.count; i += 6) {
    const tones = [];
    for (let k = i; k < i + 6; k++) {
      const x = pos.getX(k) - center.x;
      const y = (pos.getY(k) - center.y) / 0.6;
      const z = pos.getZ(k) - center.z;
      const radius = Math.hypot(x, y, z);
      tones.push({ radius, tone: colors.getX(k) });
    }
    tones.sort((a, b) => a.radius - b.radius);
    expect(tones[0]!.tone).toBeLessThanOrEqual(tones[5]!.tone);
    if (tones[5]!.radius >= 1) contrast = Math.max(contrast, tones[5]!.tone - tones[0]!.tone);
  }
  expect(contrast).toBeGreaterThan(0.08);
});
