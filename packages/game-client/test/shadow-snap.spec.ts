import { expect, it } from "vitest";
import { Matrix4, Vector3 } from "three/webgpu";
import { shadowSnap } from "../src/shadow-snap";

it.each([512, 1024])("aligns both light axes at %i without changing depth", (size) => {
  const step = 40 / size;
  for (const sun of [new Vector3(-20, 4, 10), new Vector3(0, 30, 10)]) {
    const view = new Matrix4().lookAt(sun, new Vector3(), new Vector3(0, 1, 0)).transpose();
    const snap = shadowSnap(sun, step);
    const start = new Vector3(-329.7, 0, 198.2);
    const end = snap(start.clone());
    expect(end.distanceTo(start)).toBeLessThanOrEqual(step / Math.SQRT2);
    expect(end.dot(sun)).toBeCloseTo(start.dot(sun), 9);
    const local = end.applyMatrix4(view);
    for (const d of [local.x, local.y]) expect(d / step).toBeCloseTo(Math.round(d / step), 9);
  }
});
