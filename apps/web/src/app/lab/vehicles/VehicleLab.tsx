"use client";

// Bộ xe đã chốt (file đã nén, đúng mét, bánh chạm đất); cột xám cao 1,7 m để so tỉ lệ người
import { Canvas, extend } from "@react-three/fiber";
import { Environment, OrbitControls, useGLTF } from "@react-three/drei";
import { Suspense, useMemo, useState } from "react";
import * as THREE from "three/webgpu";

extend(THREE as never);

const GROUPS = [
  ["Xe máy", [
    ["xm1_co_ban_xe_dap", "Cơ bản · Xe đạp"],
    ["xm2_trung_binh_xe_cub", "Trung bình · Xe cub"],
    ["xm3_sang_moto_classic", "Sang · Moto classic"],
    ["xm4_cao_cap_xe_phuot", "Cao cấp · Xe phượt"],
  ]],
  ["Ô tô", [
    ["oto1_co_ban_hatchback", "Cơ bản · Hatchback"],
    ["oto2_trung_binh_jeep", "Trung bình · Jeep"],
    ["oto2_trung_binh_muscle", "Trung bình · Muscle"],
    ["oto3_sang_suv_vuong", "Sang · SUV vuông"],
    ["oto3_sang_sedan_dien", "Sang · Sedan điện"],
    ["oto4_cao_cap_sieu_xe_cam", "Cao cấp · Siêu xe cam"],
    ["oto4_cao_cap_coupe_bac", "Cao cấp · Coupe bạc"],
    ["oto4_cao_cap_the_thao_do", "Cao cấp · Thể thao đỏ"],
    ["oto5_huyen_thoai_xe_co_1936", "Huyền thoại · Xe cổ 1936"],
  ]],
  ["NPC (không bán)", ["2", "3", "4", "7", "8", "9", "10"].map((n) => [`npc_lp${n}`, `NPC #${n}`])],
] as const;

function Model({ url, onInfo }: { url: string; onInfo: (s: string) => void }) {
  const { scene } = useGLTF(url);
  useMemo(() => {
    let tris = 0;
    scene.traverse((o) => {
      const g = (o as THREE.Mesh).geometry;
      if (g) tris += (g.index?.count ?? g.attributes.position!.count) / 3;
    });
    const s = new THREE.Box3().setFromObject(scene).getSize(new THREE.Vector3());
    onInfo(`${Math.round(tris).toLocaleString()} tam giác · ${s.x.toFixed(2)} × ${s.y.toFixed(2)} × ${s.z.toFixed(2)} m`);
  }, [scene, onInfo]);
  return <primitive object={scene} />;
}

export default function VehicleLab() {
  const [id, setId] = useState<string>(() => new URLSearchParams(location.search).get("id") ?? "xm1_co_ban_xe_dap");
  const [info, setInfo] = useState("");
  const url = `/models/vehicles/lab/${id}.glb`;
  // ?cam=x,y,z để chụp kiểm cùng một góc (vd. nhìn ngang từ +X kiểm đầu xe hướng +Z)
  // ?shot=1: chỉ còn xe trên nền trơn để render ảnh thẻ xe cho cửa hàng
  const [shot] = useState(() => new URLSearchParams(location.search).has("shot"));
  const [cam] = useState(() => (new URLSearchParams(location.search).get("cam")?.split(",").map(Number) ?? [4, 2.5, 5]) as [number, number, number]);
  return (
    <div style={{ display: "flex", height: "100vh", fontFamily: "sans-serif" }}>
      <div style={{ width: 230, overflow: "auto", padding: 8, background: "#f4ecd8" }}>
        {GROUPS.map(([title, items]) => (
          <div key={title}>
            <b>{title}</b>
            {items.map(([k, label]) => (
              <button key={k} onClick={() => setId(k)} style={{ display: "block", width: "100%", margin: "4px 0", padding: 6, textAlign: "left", background: k === id ? "#c9a46a" : "#fff8e8", border: "1px solid #8a6a3a", borderRadius: 6 }}>
                {label}
              </button>
            ))}
          </div>
        ))}
      </div>
      <div style={{ flex: 1, position: "relative" }}>
        <div id="info" style={{ position: "absolute", zIndex: 1, padding: 8, background: "#fff8", fontSize: 14 }}>
          <b>{id}</b> — {info}
        </div>
        <Canvas
          camera={{ position: cam, fov: 40 }}
          gl={async (props) => {
            const r = new THREE.WebGPURenderer({ ...(props as object), antialias: true });
            await r.init();
            return r;
          }}
        >
          <color attach="background" args={[shot ? "#f4efe4" : "#e3efda"]} />
          <hemisphereLight args={["#ffffff", "#b6c8a8", 1.2]} />
          <directionalLight position={[3, 5, 4]} intensity={2.5} />
          {/* phản chiếu trời để sơn bóng/kính không đen đặc như lúc chỉ có đèn */}
          <Environment preset="park" environmentIntensity={0.6} />
          {!shot && <gridHelper args={[20, 20]} />}
          {!shot && (
            <mesh position={[-1.5, 0.85, 0]}>
              <boxGeometry args={[0.4, 1.7, 0.25]} />
              <meshStandardMaterial color="#888" />
            </mesh>
          )}
          <Suspense fallback={null}>
            <Model key={url} url={url} onInfo={setInfo} />
          </Suspense>
          <OrbitControls target={[0, shot ? 0.45 : 0.6, 0]} makeDefault />
        </Canvas>
      </div>
    </div>
  );
}
