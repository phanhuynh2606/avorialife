"use client";

// Trang so mô hình với bảng thiết kế: nền xám phẳng + đèn studio dịu như ảnh mẫu, 3 góc máy cố định để chụp tự động.
// /lab/asset?m=papaya&v=3q|front|side&h=4&f=1 — v bỏ trống thì xoay tự do; h: chiều cao cây để lùi máy; f: tiến độ quả (khế).
// m=character&o=0|1|2&a=idle|walk: nhân vật với bộ đồ mẫu thứ o; o=all đứng cả 3 bộ cạnh nhau để so thay đồ.
import React from "react";
import * as THREE from "three/webgpu";
import { Character, FarmCrops, FarmNpcs, PondWater, Shop, Yard, SAMPLE_LOOKS, Tree, type TreeKind } from "@avoria/game-client";
import { createGameBridge } from "@avoria/game-client/bridge";
import { PlotPanel } from "../../../components/PlotPanel";
import { LoadingScreen } from "../../../components/LoadingScreen";
import { Canvas, extend } from "@react-three/fiber";
import { CameraControls, useGLTF } from "@react-three/drei";

extend(THREE as never);

const BG = "#e6e6ea";
// Góc máy theo bảng: 3/4 nhìn chếch từ trên trước-trái; trước/hông gần trực giao (ống kính hẹp, đứng xa)
const VIEWS: Record<string, { pos: [number, number, number]; fov: number }> = {
  "3q": { pos: [-7, 4.8, 8.5], fov: 30 },
  front: { pos: [0, 2.1, 20], fov: 14 },
  side: { pos: [20, 2.1, 0], fov: 14 },
};

const COZY = ["Props/Prop_Soil_Tile", "Props/Prop_Soil_Tile_Watered", "Crops/Tomato/Tomato_S1_Seed", "Crops/Tomato/Tomato_S2_Sprout", "Crops/Tomato/Tomato_S3_Young", "Crops/Tomato/Tomato_S4_Growing", "Crops/Tomato/Tomato_S5_Flowering", "Crops/Tomato/Tomato_S6_Harvest", "Crops/Tomato/Tomato_Withered"];
function CozyModel({ name, x }: { name: string; x: number }) {
  const { scene } = useGLTF(`/vendor/cozyfarm/${name}.glb`);
  return <primitive object={scene.clone()} position={[x, 0, 0]} />;
}

const LAB_NOW = Date.parse("2026-01-01T00:00:00Z");
const LAB_CROPS = ["wheat", "carrot", "corn", "tomato", "strawberry", "potato", "watermelon", "peanut", "sunflower", "onion", "aloe", "pumpkin", "chili", "sugarcane", "rose"];
// 48 ô: lần lượt các loại cây, giai đoạn xoay vòng; vài ô bật khô/sâu/cỏ để xem dấu hiệu
// 36 ô mở: trạng thái xoay vòng (trống / vừa gieo / mầm / đang lớn / chín / héo / đang lớn đã bón), dấu hiệu bật xen kẽ;
// ô 36 mua được, ô 37+ bỏ hoang để xem đủ 13 trạng thái
const LAB_UNLOCKED = 36;
const LAB_PLOTS = Array.from({ length: LAB_UNLOCKED }, (_, i) => {
  const st = i % 7;
  const k = [0, 0.05, 0.3, 0.7, 1, 1, 0.6][st] ?? 0;
  return {
    plotIndex: i,
    status: st === 0 ? "EMPTY" : st === 4 ? "READY" : st === 5 ? "WITHERED" : "GROWING",
    cropKey: st === 0 ? null : `seed_${LAB_CROPS[Math.floor(i / 2) % LAB_CROPS.length]}`,
    plantedAt: new Date(LAB_NOW - k * 1000_000).toISOString(),
    harvestDueAt: new Date(LAB_NOW + (1 - k) * 1000_000).toISOString(),
    hasBug: i % 5 === 2,
    hasWeed: i % 6 === 3,
    hasWater: i % 3 === 0,
    fertilized: st === 6,
  } as const;
});

export default function AssetLab() {
  const q = new URLSearchParams(window.location.search);
  const kind = (q.get("m") ?? "papaya") as TreeKind;
  const view = VIEWS[q.get("v") ?? ""];
  // h = chiều cao cây theo bảng (m): góc máy mặc định khung cho cây 4 m, cây to hơn thì lùi máy theo tỉ lệ
  const k = Number(q.get("h") ?? 4) / 4;
  const base = view ?? VIEWS["3q"]!;
  const cam = { pos: base.pos.map((c) => c * k) as [number, number, number], fov: base.fov };
  if (q.get("m") === "loading") return <LoadingScreen />;
  if (q.get("m") === "plotui") {
    // 4 trạng thái bảng ô đất cạnh nhau để duyệt giao diện (không gọi API)
    const base = { hasBug: true, hasWeed: false, hasWater: false, fertilized: false, plantedAt: new Date(Date.now() - 60e3).toISOString(), harvestDueAt: new Date(Date.now() + 120e3).toISOString() };
    const noop = () => undefined;
    const plots = [
      { ...base, plotIndex: 0, status: "EMPTY", cropKey: null },
      { ...base, plotIndex: 1, status: "GROWING", cropKey: "seed_carrot" },
      { ...base, plotIndex: 2, status: "READY", cropKey: "seed_tomato" },
      { ...base, plotIndex: 3, status: "WITHERED", cropKey: "seed_corn" },
    ] as const;
    const items = [
      { code: "seed_wheat", name: "Hạt giống Lúa Mì", type: "SEED", quantity: 6 },
      { code: "seed_carrot", name: "Hạt giống Cà Rốt", type: "SEED", quantity: 3 },
      { code: "seed_tomato", name: "Hạt giống Cà Chua", type: "SEED", quantity: 12 },
    ];
    return (
      <main style={{ position: "fixed", inset: 0, background: "#6f9a3a" }}>
        {plots.map((p, i) => (
          <PlotPanel key={i} plot={{ ...p }} at={[20 + i * 270 - 28, 110]} items={items} offset={0} onClose={noop} onChanged={async () => undefined} onPatch={noop} onError={noop} />
        ))}
      </main>
    );
  }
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
        <color attach="background" args={[kind === ("pond" as TreeKind) ? "#8fb8d8" : BG]} />
        <hemisphereLight args={["#ffffff", "#c9c4b8", 1.6]} />
        <directionalLight position={[-6, 10, 6]} intensity={2.2} castShadow shadow-mapSize={[2048, 2048]} />
        {/* Nền cùng màu phông, chỉ hứng bóng để thấy cây chạm đất như ảnh mẫu */}
        {kind !== ("pond" as TreeKind) && (
          <mesh rotation-x={-Math.PI / 2} receiveShadow>
            <planeGeometry args={[80, 80]} />
            <meshStandardMaterial color={BG} roughness={1} />
          </mesh>
        )}
        {/* f = tiến độ lứa quả 0–1 (chỉ cây khế) để xem từng giai đoạn: hoa / quả non / chín */}
        {kind === ("tomato" as TreeKind) ? (
          // 7 giai đoạn cà chua Cozy Farm + 2 ô đất (khô/ướt) xếp hàng ngang để duyệt mô hình gốc
          <React.Suspense fallback={null}>
            {COZY.map((n, i) => (
              <CozyModel key={n} name={n} x={(i - (COZY.length - 1) / 2) * 1.1} />
            ))}
          </React.Suspense>
        ) : kind === ("crops" as TreeKind) ? (
          // 15 loại cây × giai đoạn giả: hàng = loại, cột = hạt/mầm/lớn/chín/héo; dời ruộng về giữa khung
          <group position={[-11.75, 0, 9.75]}>
            <Yard unlocked={LAB_UNLOCKED} />
            <FarmCrops bridge={createGameBridge()} plots={LAB_PLOTS} unlocked={LAB_UNLOCKED} clock={() => LAB_NOW} />
          </group>
        ) : kind === ("pond" as TreeKind) ? (
          // ao thật trong vườn, dời tâm ao về gốc khung; r=0 xem mức không gương
          <group position={[10.5, 0, -8.5]}>
            <Yard />
            <PondWater reflect={q.get("r") !== "0"} night={Number(q.get("n") ?? 0)} />
          </group>
        ) : kind === ("shop" as TreeKind) ? (
          // s = sau | tin, n = độ tối 0–1 để xem bóng điện
          <Shop id={q.get("s") === "tin" ? "tin" : "sau"} night={Number(q.get("n") ?? 0)} />
        ) : kind === ("npcs" as TreeKind) ? (
          // NPC đứng đúng toạ độ thế giới ngoài ngõ trước cổng: dời cả cụm về giữa khung
          <group position={[3, 0, -23]}>
            <FarmNpcs bridge={createGameBridge()} night={Number(q.get("n") ?? 0)} />
          </group>
        ) : kind === ("character" as TreeKind) ? (
          q.get("o") === "all" ? (
            SAMPLE_LOOKS.map((l, i) => <Character key={i} {...l} action={(["walk", "run"] as const).find((a) => a === q.get("a")) ?? "idle"} position={[(i - 1) * 0.9, 0, 0]} />)
          ) : (
            <Character {...SAMPLE_LOOKS[Number(q.get("o") ?? 0)]!} action={(["walk", "run"] as const).find((a) => a === q.get("a")) ?? "idle"} />
          )
        ) : (
          <Tree kind={kind} fruit={q.get("f") ? Number(q.get("f")) : undefined} />
        )}
        {!view && <CameraControls makeDefault />}
      </Canvas>
    </main>
  );
}
