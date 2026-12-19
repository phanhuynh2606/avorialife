"use client";

import { Canvas, extend, useThree } from "@react-three/fiber";
import { OrbitControls, useAnimations, useGLTF } from "@react-three/drei";
import { Suspense, useEffect, useMemo, useState } from "react";
import { clone } from "three/addons/utils/SkeletonUtils.js";
import * as THREE from "three/webgpu";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";

extend(THREE as never);

// Thử base nam đồ rời (game-v3): cùng xương male_01 nên chạy thẳng anims.glb, chưa nối vào PresetAvatar.
const DIR = "/models/characters/wardrobe/";
const MALE01 = "/models/characters/male_01.glb";
// tỉ lệ giữ lại góc xoay cổ chân khi đi/chạy (thử trong lab, chưa chốt)
const FOOT_SWING = Number(new URLSearchParams(globalThis.location?.search).get("foot") ?? 0.5);
const ANIMS = "/models/characters/anims.glb?v=jog-20261210-2";
const HAIRS = ["", "hair-original", "hair-fluffy", "hair-wolf", "hair-bun", "hair-curly", "hair-layer", "hair-messy", "hair-sidepart", "hair-twoblock", "hair-undercut"];
const SHOES = ["", "sandals-slide", "sandals-flipflop"];
const CLIPS = ["idle", "walk", "run", "waving", "digging", "planting", "watering", "pick_fruit", "jumping"];
// vùng da bị đồ che kín -> ẩn để da không xuyên qua vải khi cử động
const HIDES: Record<string, string[]> = { tee: ["Body_Torso"], shorts: ["Body_Hips"] };

const isSkinned = (o: THREE.Object3D | undefined): o is THREE.SkinnedMesh => !!o && (o as THREE.SkinnedMesh).isSkinnedMesh === true;

function Item({ body, file }: { body: THREE.Object3D; file: string }) {
  const { scene } = useGLTF(DIR + file + ".glb", true);
  const meshes = useMemo(() => {
    const source = body.getObjectByProperty("isSkinnedMesh", true);
    if (!isSkinned(source)) return [];
    const joints = new Map(source.skeleton.bones.map((b) => [b.name, b]));
    const out: THREE.SkinnedMesh[] = [];
    scene.traverse((o) => {
      if (!isSkinned(o)) return;
      const bones = o.skeleton.bones.map((b) => joints.get(b.name));
      if (!bones.every((b) => b !== undefined)) return;
      const m = new THREE.SkinnedMesh(o.geometry, o.material);
      m.bind(new THREE.Skeleton(bones, o.skeleton.boneInverses), o.bindMatrix);
      m.frustumCulled = false;
      out.push(m);
    });
    return out;
  }, [body, scene]);
  return meshes.map((m, i) => <primitive key={i} object={m} dispose={null} />);
}

function Avatar({ items, clip }: { items: string[]; clip: string }) {
  const { scene } = useGLTF(new URLSearchParams(window.location.search).get("base") ?? DIR + "base-male.glb", true);
  const { animations } = useGLTF(ANIMS);
  const ref = useGLTF(MALE01, true).scene;
  const model = useMemo(() => clone(scene), [scene]);
  // anims.glb ghi vị trí khớp theo tỉ lệ male_01: giữ riêng Hips.position, xương khác chỉ xoay để không kéo méo thân base mới
  const clips = useMemo(() => {
    // Xương bàn chân base giữ phẳng (male_01 nghiêng theo đế giày): bù lệch tư thế nghỉ C = Wm⁻¹·Wo,
    // local mới = C(cha)⁻¹ · q · C(xương), nếu không cổ chân bị vặn khi đi.
    const fix = new Map<string, { parent: THREE.Quaternion; self: THREE.Quaternion }>();
    model.updateMatrixWorld(true);
    ref.updateMatrixWorld(true);
    const offset = (name: string) => {
      const o = model.getObjectByName(name), m = ref.getObjectByName(name);
      if (!o || !m) return new THREE.Quaternion();
      return m.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(o.getWorldQuaternion(new THREE.Quaternion()));
    };
    model.traverse((b) => {
      if (!(b as THREE.Bone).isBone || !b.parent) return;
      const self = offset(b.name), parent = offset(b.parent.name);
      if (self.angleTo(new THREE.Quaternion()) > 0.01 || parent.angleTo(new THREE.Quaternion()) > 0.01) fix.set(b.name, { parent: parent.invert(), self });
    });
    const q = new THREE.Quaternion();
    const q0 = new URLSearchParams(window.location.search);
    return animations.map((a) => {
      const c = a.clone();
      c.tracks = c.tracks.filter((t) =>
        (!t.name.endsWith(".position") || t.name.endsWith("Hips.position")) && !/Toe(Base|_End)\.quaternion$/.test(t.name)
        // như PresetAvatar: bỏ kênh ngón tay, ngón giữ tư thế thả lỏng
        && (q0.has("fingers") || !/Hand(Thumb|Index|Middle|Ring|Pinky)/.test(t.name)),
      );
      for (const t of c.tracks) {
        const f = t.name.endsWith(".quaternion") && fix.get(t.name.slice(0, -".quaternion".length));
        if (!f) continue;
        for (let i = 0; i < t.values.length; i += 4) {
          q.fromArray(t.values, i).premultiply(f.parent).multiply(f.self).toArray(t.values, i);
        }
      }
      // Clip làm cho giày đế dày: chân nhấc lên chúc mũi rất sâu, chân trần/dép lộ cổ chân gập -> giảm còn FOOT_SWING biên độ quanh tư thế nghỉ
      if (a.name === "walk" || a.name === "run") {
        for (const t of c.tracks) {
          const bone = /(Left|Right)Foot\.quaternion$/.test(t.name) && model.getObjectByName(t.name.slice(0, -".quaternion".length));
          if (!bone) continue;
          for (let i = 0; i < t.values.length; i += 4) {
            q.fromArray(t.values, i);
            q.copy(bone.quaternion).slerp(q, FOOT_SWING).toArray(t.values, i);
          }
        }
      }
      return c;
    });
  }, [animations, model, ref]);
  const { actions } = useAnimations(clips, model);
  useEffect(() => {
    const a = actions[clip];
    a?.reset().fadeIn(0.2).play();
    // ?t=0.4 dừng clip ở tỉ lệ thời lượng đó để chụp đối chứng cùng khung
    const t = new URLSearchParams(window.location.search).get("t");
    if (a && t) { a.time = a.getClip().duration * Number(t); a.paused = true; a.weight = 1; }
    return () => void a?.fadeOut(0.2);
  }, [actions, clip]);
  useEffect(() => {
    const hidden = new Set(items.flatMap((i) => HIDES[i] ?? []));
    model.traverse((o) => {
      if (o.name.startsWith("Body_")) o.visible = !hidden.has(o.name);
    });
  }, [model, items]);
  return (
    <primitive object={model}>
      {items.map((f) => (
        <Suspense key={f} fallback={null}>
          <Item body={model} file={f} />
        </Suspense>
      ))}
    </primitive>
  );
}

// ánh sáng môi trường dịu như viewport Blender; thiếu nó da lộ rõ nếp normal map và cạnh lưới
function SoftEnv() {
  const { gl, scene } = useThree();
  useEffect(() => {
    const pmrem = new THREE.PMREMGenerator(gl as unknown as THREE.WebGPURenderer);
    const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = env;
    scene.environmentIntensity = 0.55;
    return () => { scene.environment = null; env.dispose(); pmrem.dispose(); };
  }, [gl, scene]);
  return null;
}

export default function WardrobeLab() {
  const q = new URLSearchParams(window.location.search);
  const [clip, setClip] = useState(q.get("clip") ?? "idle");
  const [hair, setHair] = useState(q.get("hair") ?? "hair-original");
  const [tee, setTee] = useState(q.get("tee") !== "0");
  const [shorts, setShorts] = useState(q.get("shorts") !== "0");
  const [shoes, setShoes] = useState(q.get("shoes") ?? "sandals-slide");
  const items = [tee && "tee", shorts && "shorts", shoes, hair].filter(Boolean) as string[];
  const btn = (on: boolean) => ({ padding: "4px 8px", margin: 2, background: on ? "#7cc142" : "#fff6e6", border: "1px solid #7a3f1d", borderRadius: 6 });
  return (
    <main style={{ position: "fixed", inset: 0 }}>
      <Canvas
        camera={{ position: (q.get("cam")?.split(",").map(Number) ?? [1.6, 1.4, 2.6]) as [number, number, number], fov: 40 }}
        gl={async (props) => {
          const r = new THREE.WebGPURenderer({ ...(props as object), antialias: true, forceWebGL: q.has("webgl") });
          await r.init();
          return r;
        }}
      >
        <color attach="background" args={["#e3efda"]} />
        {/* đèn dịu: hemi 2 + nắng 2 làm áo cam/quần navy bạc màu so với render Codex */}
        <SoftEnv />
        <directionalLight position={[3, 5, 4]} intensity={0.8} />
        <Suspense fallback={null}>
          <Avatar items={items} clip={clip} />
        </Suspense>
        <OrbitControls target={(q.get("tgt")?.split(",").map(Number) ?? [0, 0.9, 0]) as [number, number, number]} />
      </Canvas>
      <div style={{ position: "absolute", left: 8, top: 8, maxWidth: 420, fontSize: 13 }}>
        <div>{CLIPS.map((c) => <button key={c} style={btn(c === clip)} onClick={() => setClip(c)}>{c}</button>)}</div>
        <div>{HAIRS.map((h) => <button key={h} style={btn(h === hair)} onClick={() => setHair(h)}>{h || "trọc"}</button>)}</div>
        <div>
          <button style={btn(tee)} onClick={() => setTee(!tee)}>áo</button>
          <button style={btn(shorts)} onClick={() => setShorts(!shorts)}>quần</button>
        </div>
        <div>{SHOES.map((s) => <button key={s} style={btn(s === shoes)} onClick={() => setShoes(s)}>{s || "chân trần"}</button>)}
        </div>
      </div>
    </main>
  );
}
