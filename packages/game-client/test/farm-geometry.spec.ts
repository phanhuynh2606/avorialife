import { expect, it } from "vitest";
import { buildFarmGeometry } from "../src/farm/farm-geometry";
import { geometryArrays, restoreGeometry } from "../src/geometry-transfer";

it("chuyển bộ lưới sân vườn cùng cầu bao qua worker", () => {
  const result = buildFarmGeometry({ kind: "yard", unlocked: 6, houseLevel: 1 });
  expect(result.kind).toBe("yard");
  const [group, geometry] = result.geos[0]!;
  const transfer = geometryArrays(geometry).map(({ array }) => array.buffer as ArrayBuffer);
  const received = structuredClone(geometry, { transfer });
  const mesh = restoreGeometry(received);
  expect(group).toBeTruthy();
  expect(mesh.getAttribute("position").count).toBeGreaterThan(0);
  expect(mesh.getAttribute("color").count).toBe(mesh.getAttribute("position").count);
  expect(mesh.boundingSphere?.radius).toBe(received.sphere[3]);
  mesh.dispose();
});
