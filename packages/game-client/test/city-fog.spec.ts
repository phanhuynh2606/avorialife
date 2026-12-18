import { expect, it } from "vitest";
import { cityCameraFar, renderQuality } from "../src/world";

it.each(["Thấp", "Trung", "Cao"] as const)(
  "%s keeps street fronts clear through 110 m and hides the camera cutoff",
  (quality) => {
    for (const mobile of [false, true]) {
      const [near, far] = renderQuality(quality, mobile).cityFog;
      expect(near).toBeGreaterThanOrEqual(110);
      expect(far).toBeGreaterThan(near);
      expect(far).toBeLessThanOrEqual(cityCameraFar(quality, mobile));
    }
  },
);
