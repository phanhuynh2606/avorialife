import { expect, it } from "vitest";
import { cityCameraFar, renderQuality } from "../src/world";

it.each(["Thấp", "Trung", "Cao"] as const)(
  "%s keeps nearby streets clear and fades gradually before camera cutoff",
  (quality) => {
    for (const mobile of [false, true]) {
      const [near, far] = renderQuality(quality, mobile).cityFog;
      const minNear = quality === "Thấp" ? 95 : mobile ? 110 : 150;
      expect(near).toBeGreaterThanOrEqual(minNear);
      expect(far - near).toBeGreaterThanOrEqual(80);
      expect(far).toBeLessThanOrEqual(cityCameraFar(quality, mobile));
      // Sương phải dày hẳn trước cuối phố: xa hơn 470 m lộ mép bản đồ và lớp nhà nền không nhận sương (PO 19/12).
      expect(far).toBeLessThanOrEqual(470);
    }
  },
);
