import { expect, it, vi } from "vitest";
import { MeshStandardMaterial, type Material } from "three/webgpu";
import { FACTORY_PAINT } from "@avoria/game-config";
import { paintMaterial, retainPaint } from "../src/vehicles/paint";

it("dùng lại sơn giữa hai xe và chỉ hủy khi xe cuối cùng rời phố", () => {
  const source = new MeshStandardMaterial();
  const first = new Set<Material>();
  const second = new Set<Material>();
  const style = { ...FACTORY_PAINT, paint: 1, rim: 2 };
  const body = paintMaterial(source, style, false, first);
  expect(body).not.toBe(source);
  expect(paintMaterial(source, { ...style }, false, second)).toBe(body);
  expect(paintMaterial(source, style, true, second)).not.toBe(body);
  expect(paintMaterial(source, FACTORY_PAINT, false, first)).toBe(source);
  const dispose = vi.spyOn(body, "dispose");
  const leave = retainPaint(first);
  const leaveLast = retainPaint(second);
  leave();
  leave();
  expect(dispose).not.toHaveBeenCalled();
  leaveLast();
  expect(dispose).toHaveBeenCalledTimes(1);
  expect(paintMaterial(source, style, false, new Set())).not.toBe(body);
});

it.each(["Tire", "Interior", "Trim", "Glass", "Light"])(
  "giữ nguyên %s khi đổi sơn và mâm",
  (name) => {
    const source = new MeshStandardMaterial({ name });
    const style = { ...FACTORY_PAINT, paint: 5, finish: 2, rim: 1, stripe: 1 };
    for (const wheel of [false, true]) {
      expect(paintMaterial(source, style, wheel, new Set())).toBe(source);
    }
  },
);
