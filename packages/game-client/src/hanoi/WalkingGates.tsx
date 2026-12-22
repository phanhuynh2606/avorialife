import { useEffect, useMemo } from "react";
import type { GameBridge } from "../bridge";
import * as THREE from "three/webgpu";
import {
  fromHanoiWorld,
  hanoiFootHeight,
  WALKING_STOPS,
  KIOSK_SLOTS,
  RING_STALL,
} from "@avoria/game-config";
import { useDispose } from "../hooks/use-dispose";

function buildGates() {
  const group = new THREE.Group();
  group.name = "walking-gates";
  const glow = new THREE.MeshBasicMaterial();
  const wood = new THREE.MeshBasicMaterial();
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 192;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#842121";
  ctx.fillRect(0, 0, 1024, 192);
  ctx.strokeStyle = "#ffcc68";
  ctx.lineWidth = 6;
  ctx.strokeRect(10, 10, 1004, 172);
  ctx.fillStyle = "#fff1b7";
  ctx.font = "bold 124px Arial";
  ctx.textAlign = "center";
  ctx.fillText("PHỐ ĐI BỘ", 512, 146);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  const sign = new THREE.MeshBasicMaterial({ map });
  const labelCanvas = document.createElement("canvas");
  labelCanvas.width = 512;
  labelCanvas.height = 128;
  const labelCtx = labelCanvas.getContext("2d")!;
  labelCtx.fillStyle = "#05605e";
  labelCtx.fillRect(0, 0, 512, 128);
  labelCtx.fillStyle = "#ffdf87";
  labelCtx.font = "bold 76px Arial";
  labelCtx.textAlign = "center";
  labelCtx.fillText("NÉM VÒNG", 256, 92);
  const labelMap = new THREE.CanvasTexture(labelCanvas);
  labelMap.colorSpace = THREE.SRGBColorSpace;
  const label = new THREE.Mesh(
    new THREE.PlaneGeometry(1.42, 0.36),
    new THREE.MeshBasicMaterial({ map: labelMap }),
  );
  group.add(label);
  const signs = new Map<
    number,
    THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>
  >();
  function rename(names: { slot: number; name: string }[]) {
    for (const [slot, mesh] of signs) {
      const texture = mesh.material.map!;
      const context = (texture.image as HTMLCanvasElement).getContext("2d")!;
      context.fillStyle = "#173c39";
      context.fillRect(0, 0, 768, 128);
      context.fillStyle = "#ffedb3";
      context.font = "bold 64px Arial";
      context.textAlign = "center";
      context.fillText(
        slot +
          " · " +
          (names.find((n) => n.slot === slot)?.name ?? "Ki-ốt HTX"),
        384,
        86,
        730,
      );
      texture.needsUpdate = true;
    }
  }
  const box = new THREE.InstancedMesh(new THREE.BoxGeometry(), wood, 320);
  const bulbs = new THREE.InstancedMesh(
    new THREE.SphereGeometry(0.5, 10, 6),
    glow,
    80,
  );
  const boards = new THREE.InstancedMesh(
    new THREE.PlaneGeometry(1, 1),
    sign,
    6,
  );
  group.add(box, bulbs, boards);
  box.count = bulbs.count = boards.count = 0;
  const dummy = new THREE.Object3D();
  for (const stop of WALKING_STOPS) {
    const stall = stop.code === RING_STALL.code;
    const point = fromHanoiWorld(stop.at);
    const yaw = stall ? 0 : point.y < -200 ? -Math.PI / 2 : Math.PI;
    const base = hanoiFootHeight(point);
    function add(
      mesh: THREE.InstancedMesh,
      color: string,
      x: number,
      y: number,
      z: number,
      w: number,
      h: number,
      d: number,
      angle = 0,
      back = false,
    ) {
      dummy.position
        .set(x, y, z)
        .applyAxisAngle(THREE.Object3D.DEFAULT_UP, yaw);
      dummy.position.x += point.x;
      dummy.position.y += base;
      dummy.position.z += point.y;
      dummy.rotation.set(0, yaw + (back ? Math.PI : 0), angle, "YXZ");
      dummy.scale.set(w, h, d);
      dummy.updateMatrix();
      mesh.setMatrixAt(mesh.count, dummy.matrix);
      mesh.setColorAt(mesh.count++, new THREE.Color(color));
    }
    const red = "#ae2921",
      gold = "#ffbd49";
    const gate = stall || Math.abs(point.y) > 200;
    if (gate) {
      add(box, red, 0, 4, 0, 5.8, 0.18, 0.48);
      add(box, gold, 0, 4.13, 0, 6, 0.08, 0.55);
      add(box, red, 0, 3.53, 0, 4.65, 0.86, 0.2);
      for (const side of [-1, 1])
        add(boards, "white", 0, 3.53, 0.11 * side, 4.6, 0.86, 1, 0, side < 0);
    }
    for (const side of [-1, 1]) {
      const x = 2.4 * side;
      add(box, red, x, 2, 0, 0.17, 4, 0.17);
      add(box, gold, x + side * 0.45, 3.05, 0, 1, 0.055, 0.055);
      add(box, gold, x, 0.23, 0, 0.28, 0.46, 0.28);
      add(box, gold, x, 3.12, 0, 0.25, 0.12, 0.25);
      add(
        box,
        side > 0 ? "#da3730" : "#008c88",
        x + side * 0.45,
        2.58,
        0,
        0.54,
        0.86,
        0.045,
      );
      add(box, gold, x + side * 0.45, 2.19, 0, 0.54, 0.065, 0.05);
      add(box, "#56322a", side * 1.2, 2.99, 0, 2.45, 0.025, 0.025, side * 0.15);
    }
    for (let i = -9; i <= 9; i++) {
      const x = i * 0.24,
        y = 2.81 + Math.abs(x) * 0.15;
      if (i % 4 === 0) {
        add(
          bulbs,
          i % 8 === 0 ? "#ff4525" : gold,
          x,
          y - 0.22,
          0,
          0.34,
          0.42,
          0.34,
        );
        add(box, gold, x, y - 0.035, 0, 0.15, 0.065, 0.15);
        add(box, gold, x, y - 0.44, 0, 0.15, 0.065, 0.15);
        add(box, red, x, y - 0.54, 0, 0.035, 0.16, 0.035);
      } else add(bulbs, "#ffdf87", x, y - 0.055, 0, 0.09, 0.115, 0.09);
    }
    if (stall) {
      label.position.set(point.x - 2.65, base + 0.5, point.y + 1.48);
      for (const slot of KIOSK_SLOTS) {
        const z = 2 + slot * 3.1,
          x = -2.65;
        const dy = hanoiFootHeight({ x: point.x + x, y: point.y + z }) - base;
        const shade = slot % 2 ? "#b93630" : "#0f8376";
        add(box, shade, x, dy + 0.45, z, 1, 0.9, 2.35);
        add(box, gold, x, dy + 0.93, z, 1.18, 0.1, 2.5);
        for (const side of [-1, 1])
          add(
            box,
            "#783720",
            x + 0.34,
            dy + 1.6,
            z + side * 1.06,
            0.12,
            1.4,
            0.12,
          );
        for (let i = -4; i <= 4; i++)
          add(
            box,
            i % 2 ? "#ffe4aa" : shade,
            x,
            dy + 2.38,
            z + i * 0.29,
            1.72,
            0.22,
            0.29,
            0.1,
          );
        const board = document.createElement("canvas");
        board.width = 768;
        board.height = 128;
        const map = new THREE.CanvasTexture(board);
        map.colorSpace = THREE.SRGBColorSpace;
        const mesh = new THREE.Mesh(
          new THREE.PlaneGeometry(2.4, 0.4),
          new THREE.MeshBasicMaterial({ map, side: THREE.DoubleSide }),
        );
        mesh.position.set(point.x + x - 0.78, base + dy + 1.99, point.y + z);
        mesh.rotation.y = -Math.PI / 2;
        signs.set(slot, mesh);
        group.add(mesh);
      }
      rename([]);
      add(box, red, -2.65, 0.42, 1.1, 1.5, 0.84, 0.74);
      add(box, gold, -2.65, 0.88, 1.1, 1.6, 0.09, 0.8);
      for (let i = -1; i <= 1; i++) {
        add(box, "#117f79", -2.65 + i * 0.44, 1.07, 1.1, 0.09, 0.32, 0.09);
        add(bulbs, gold, -2.65 + i * 0.44, 1.24, 1.1, 0.14, 0.14, 0.14);
      }
    }
  }
  return {
    group,
    rename,
    glow,
    wood,
    sign,
    dispose() {
      for (const mesh of [box, bulbs, boards]) {
        mesh.dispose();
        mesh.geometry.dispose();
      }
      for (const mesh of signs.values()) {
        mesh.material.map?.dispose();
        mesh.material.dispose();
        mesh.geometry.dispose();
      }
      label.geometry.dispose();
      for (const material of [wood, glow, sign, map, labelMap, label.material])
        material.dispose();
    },
  };
}

export function WalkingGates({
  night,
  bridge,
}: {
  night: number;
  bridge?: GameBridge;
}) {
  const gates = useMemo(buildGates, []);
  useEffect(
    () =>
      bridge?.onCommand((cmd) => {
        if (cmd.type === "kioskNames") gates.rename(cmd.names);
      }),
    [bridge, gates],
  );
  useDispose(gates, (g) => g.dispose());
  gates.wood.color.setScalar(0.86 - night * 0.42);
  gates.glow.color.setScalar(1 + night * 1.4);
  gates.sign.color.setScalar(1 + night * 0.6);
  return <primitive object={gates.group} />;
}
