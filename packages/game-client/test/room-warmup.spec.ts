import { describe, expect, it } from "vitest";
import * as THREE from "three/webgpu";
import { roomWarmupScene } from "../src/interior/RoomWarmup";

describe("chuẩn bị sẵn shader phòng trong nhà", () => {
  // Three xếp đèn theo id: sai thứ tự hay thiếu đèn là shader không trùng và lần đầu vào nhà lại đứng hình.
  it.each([
    [1, ["HemisphereLight", "DirectionalLight"]],
    [2, ["HemisphereLight", "DirectionalLight"]],
    [3, ["HemisphereLight", "DirectionalLight", "PointLight"]],
  ])("nhà cấp %i có đúng đèn theo thứ tự của phòng thật", (level, types) => {
    const { scene, dispose } = roomWarmupScene(level);
    const lights = scene.children.filter((o) => (o as THREE.Light).isLight);
    expect(lights.sort((a, b) => a.id - b.id).map((l) => l.type)).toEqual(types);
    dispose();
  });

  it("dùng lại vật liệu nhân vật mà không lấy nhân vật khỏi vườn", () => {
    const player = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial());
    player.add(body);
    const { scene, dispose } = roomWarmupScene(1, player);
    expect(body.parent).toBe(player);
    expect(scene.children.some((o) => (o as THREE.Mesh).material === body.material)).toBe(true);
    dispose();
  });
});
