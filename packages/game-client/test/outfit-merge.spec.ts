import { expect, it } from "vitest";
import * as THREE from "three/webgpu";
import { flatParts, mergedBody, tintFlat } from "../src/avatar/merge-parts";

function part(material: THREE.MeshStandardMaterial, morph = false) {
  const g = new THREE.BoxGeometry();
  const n = g.attributes.position!.count;
  g.setAttribute("skinIndex", new THREE.BufferAttribute(new Uint16Array(n * 4), 4));
  g.setAttribute("skinWeight", new THREE.BufferAttribute(new Float32Array(n * 4).fill(0.25), 4));
  if (morph) {
    g.morphAttributes.position = [new THREE.BufferAttribute(new Float32Array(n * 3), 3)];
    g.morphTargetsRelative = true;
  }
  return new THREE.SkinnedMesh(g, material);
}

it("gộp mảnh màu trơn, giữ mảnh có ảnh, đổi màu đúng vùng", () => {
  const dyed = new THREE.MeshStandardMaterial({ color: "#ff0000", roughness: 0.3, metalness: 0.9 });
  dyed.userData.dye = JSON.stringify({ slot: "Quai", gain: 1 });
  const scene = new THREE.Group().add(
    part(dyed),
    part(new THREE.MeshStandardMaterial({ color: "#00ff00" })),
    part(new THREE.MeshStandardMaterial({ map: new THREE.Texture() })),
  );
  const { flats, rest } = flatParts(scene);
  expect([flats.length, rest.length]).toEqual([1, 1]);
  const { geometry, paint } = tintFlat(flats[0]!);
  const at = (i: number) => new THREE.Color().fromBufferAttribute(geometry.getAttribute("color") as THREE.BufferAttribute, i).getHexString();
  paint({});
  expect([at(0), at(24)]).toEqual(["ff0000", "00ff00"]);
  paint({ Quai: "#0000ff" });
  expect([at(0), at(24)]).toEqual(["0000ff", "00ff00"]);
  expect(geometry.getAttribute("surface").getX(0)).toBeCloseTo(0.3);
});

it("giữ hình biến dạng tương đối để tóc và đầu không co về gốc", () => {
  const hair = new THREE.Group().add(part(new THREE.MeshStandardMaterial(), true));
  expect(tintFlat(flatParts(hair).flats[0]!).geometry.morphTargetsRelative).toBe(true);
  const skin = new THREE.MeshStandardMaterial();
  const body = mergedBody(new THREE.Group().add(part(skin, true), part(skin, true), part(skin)), (o) => o.clone());
  const meshes = body.children as THREE.SkinnedMesh[];
  expect(meshes.map((m) => [m.geometry.attributes.position!.count, m.geometry.morphTargetsRelative])).toEqual([[48, true], [24, false]]);
});
