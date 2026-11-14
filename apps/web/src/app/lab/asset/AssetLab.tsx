"use client";

// Trang so mô hình với bảng thiết kế: nền xám phẳng + đèn studio dịu như ảnh mẫu, 3 góc máy cố định để chụp tự động.
// /lab/asset?m=papaya&v=3q|front|side&h=4&f=1 — v bỏ trống thì xoay tự do; h: chiều cao cây để lùi máy; f: tiến độ quả (khế).
// m=character&o=0|1|2&a=idle|walk: nhân vật với bộ đồ mẫu thứ o; o=all đứng cả 3 bộ cạnh nhau để so thay đồ.
import React from "react";
import * as THREE from "three/webgpu";
import { Character, FarmNpcs, SAMPLE_LOOKS, Tree, type TreeKind } from "@avoria/game-client";
import { createGameBridge } from "@avoria/game-client/bridge";
import { Canvas, extend } from "@react-three/fiber";
import { CameraControls } from "@react-three/drei";

extend(THREE as never);

const BG = "#e6e6ea";
// Góc máy theo bảng: 3/4 nhìn chếch từ trên trước-trái; trước/hông gần trực giao (ống kính hẹp, đứng xa)
const VIEWS: Record<string, { pos: [number, number, number]; fov: number }> = {
  "3q": { pos: [-7, 4.8, 8.5], fov: 30 },
  front: { pos: [0, 2.1, 20], fov: 14 },
  side: { pos: [20, 2.1, 0], fov: 14 },
};

export default function AssetLab() {
  const q = new URLSearchParams(window.location.search);
  const kind = (q.get("m") ?? "papaya") as TreeKind;
  const view = VIEWS[q.get("v") ?? ""];
  // h = chiều cao cây theo bảng (m): góc máy mặc định khung cho cây 4 m, cây to hơn thì lùi máy theo tỉ lệ
  const k = Number(q.get("h") ?? 4) / 4;
  const base = view ?? VIEWS["3q"]!;
  const cam = { pos: base.pos.map((c) => c * k) as [number, number, number], fov: base.fov };
  return (
    <main style={{ position: "fixed", inset: 0, background: BG }}>
      <Canvas
        shadows
        camera={{ position: cam.pos, fov: cam.fov }}
        gl={async (props) => {
          const r = new THREE.WebGPURenderer({ ...(props as object), antialias: true });
          await r.init();
          return r;
        }}
        onCreated={({ camera }) => camera.lookAt(0, 2 * k, 0)}
      >
        <color attach="background" args={[BG]} />
        <hemisphereLight args={["#ffffff", "#c9c4b8", 1.6]} />
        <directionalLight position={[-6, 10, 6]} intensity={2.2} castShadow shadow-mapSize={[2048, 2048]} />
        {/* Nền cùng màu phông, chỉ hứng bóng để thấy cây chạm đất như ảnh mẫu */}
        <mesh rotation-x={-Math.PI / 2} receiveShadow>
          <planeGeometry args={[80, 80]} />
          <meshStandardMaterial color={BG} roughness={1} />
        </mesh>
        {/* f = tiến độ lứa quả 0–1 (chỉ cây khế) để xem từng giai đoạn: hoa / quả non / chín */}
        {kind === ("npcs" as TreeKind) ? (
          // NPC vườn đứng đúng toạ độ thế giới quanh gốc khế: dời cả cụm về giữa khung
          <group position={[18.3, 0, 8.6]}>
            <Tree kind="starfruit" position={[-18.3, 0, -8.6]} scale={1.15} />
            <FarmNpcs bridge={createGameBridge()} />
          </group>
        ) : kind === ("character" as TreeKind) ? (
          q.get("o") === "all" ? (
            SAMPLE_LOOKS.map((l, i) => <Character key={i} {...l} action={q.get("a") === "walk" ? "walk" : "idle"} position={[(i - 1) * 0.9, 0, 0]} />)
          ) : (
            <Character {...SAMPLE_LOOKS[Number(q.get("o") ?? 0)]!} action={q.get("a") === "walk" ? "walk" : "idle"} />
          )
        ) : (
          <Tree kind={kind} fruit={q.get("f") ? Number(q.get("f")) : undefined} />
        )}
        {!view && <CameraControls makeDefault />}
      </Canvas>
    </main>
  );
}
