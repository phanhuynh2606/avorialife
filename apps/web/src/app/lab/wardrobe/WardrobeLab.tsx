"use client";

import {
  Canvas,
  extend,
  useFrame,
  useLoader,
  useThree,
} from "@react-three/fiber";
import {
  OrbitControls,
  useAnimations,
  useGLTF,
  useProgress,
} from "@react-three/drei";
import {
  Suspense,
  useEffect,
  useLayoutEffect,
  useMemo,
  useState,
  useTransition,
} from "react";
import { EXRLoader } from "three/addons/loaders/EXRLoader.js";
import { clone } from "three/addons/utils/SkeletonUtils.js";
import { color, luminance, texture } from "three/tsl";
import * as THREE from "three/webgpu";
import { lightAt } from "@avoria/game-client/environment";
import { GameSelect } from "../../../components/GameSelect";
import { Segmented } from "../../../components/Segmented";
import FemaleAvatar, {
  FEMALE_WARDROBE,
  PALETTES,
  femaleOutfit,
  type FemaleOutfit,
} from "./FemaleAvatar";
import { retarget } from "./retarget";
import styles from "./wardrobe.module.css";

extend(THREE as never);

const DIR = "/models/characters/wardrobe/";
const MALE01 = "/models/characters/male_01.glb";
const ANIMS = "/models/characters/anims.glb?v=jog-20261210-2";
const q = new URLSearchParams(window.location.search);
const asset = (name: string) => DIR + name + ".glb?v=20261220-seam";
const CLIPS = {
  rest: "Dáng gốc",
  idle: "Đứng nghỉ",
  walk: "Đi bộ",
  run: "Chạy",
  run_to_walk: "Chạy rồi đi",
  waving: "Vẫy tay",
  sit: "Ngồi",
  driving: "Lái xe",
  jumping: "Nhảy",
  vault: "Vượt rào",
  digging: "Đào đất",
  planting: "Trồng cây",
  watering: "Tưới nước",
  pick_fruit: "Hái quả",
  hai_khe: "Hái khế",
  nho_co: "Nhổ cỏ",
};
const CLIP_OPTIONS = Object.entries(CLIPS).map(([value, label]) => ({
  value,
  label,
}));
const SLOTS = {
  hair: {
    label: "Kiểu tóc",
    initial: "hair-bun",
    options: {
      "hair-original": "Origin",
      "hair-fluffy": "Mái rủ",
      "hair-curly": "Xoăn",
      "hair-wolf": "Layer",
      "hair-bun": "Búi cao",
      "": "Trọc",
    },
  },
  top: {
    label: "Áo",
    initial: "bomber",
    options: {
      bomber: "Bomber",
      tee: "Áo thun",
      sweatshirt: "Thể thao",
      hoodie: "Hoodie",
      blazer: "Blazer",
      "": "Bỏ áo",
    },
  },
  bottom: {
    label: "Quần",
    initial: "cargo",
    options: {
      cargo: "Túi hộp",
      "cargo-canvas": "Túi hộp vải mới",
      shorts: "Quần đùi",
      joggers: "Jogger",
      trousers: "Quần tây",
      "": "Bỏ quần",
    },
  },
  shoes: {
    label: "Giày dép",
    initial: "sneakers",
    options: {
      sneakers: "Sneaker",
      oxford: "Oxford",
      "sandals-slide": "Dép quai ngang",
      "sandals-flipflop": "Dép xỏ ngón",
      "": "Chân trần",
    },
  },
} as const;
type Slot = keyof typeof SLOTS;
type Outfit = Record<Slot, string>;
const DYES = [
  "#281e22",
  "#784329",
  "#bc6136",
  "#ebbd80",
  "#bb5577",
  "#695697",
  "#306e73",
];
const DYE_GAIN: Record<string, number> = {
  "hair-original": 26,
  "hair-bun": 20,
  "hair-fluffy": 27,
  "hair-curly": 40,
  "hair-wolf": 7.6,
};

function initialItem(slot: Slot) {
  if (
    (slot === "top" && q.get("tee") === "0") ||
    (slot === "bottom" && q.get("shorts") === "0")
  )
    return "";
  const value = q.get(slot);
  return value !== null && Object.hasOwn(SLOTS[slot].options, value)
    ? value
    : SLOTS[slot].initial;
}

const isSkinned = (o: THREE.Object3D | undefined): o is THREE.SkinnedMesh =>
  !!o && (o as THREE.SkinnedMesh).isSkinnedMesh === true;

interface ItemProps {
  body: THREE.Object3D;
  file: string;
  dye: string;
}

function Item({ body, file, dye }: ItemProps) {
  const { scene } = useGLTF(asset(file), true);
  const { meshes, dyed } = useMemo(() => {
    const source = body.getObjectByProperty("isSkinnedMesh", true);
    if (!isSkinned(source)) throw new Error("Thiếu skeleton của nhân vật");
    const meshes: THREE.SkinnedMesh[] = [];
    let dyed: THREE.MeshStandardNodeMaterial | undefined;
    scene.traverse((o) => {
      if (!isSkinned(o)) return;
      const skeleton = source.skeleton;
      if (o.skeleton.bones.some((b, i) => b.name !== skeleton.bones[i]?.name)) {
        throw new Error("Sai thứ tự xương trong " + file);
      }
      // Mỗi món được xuất từ cùng bind pose. Dùng chung skeleton để đổi đồ giữa clip.
      const m = new THREE.SkinnedMesh(o.geometry, o.material);
      m.name = file;
      m.bind(skeleton, o.bindMatrix);
      m.frustumCulled = false;
      if (
        dye &&
        o.material instanceof THREE.MeshStandardMaterial &&
        o.material.map
      ) {
        dyed = new THREE.MeshStandardNodeMaterial();
        dyed.roughness = o.material.roughness;
        dyed.metalness = o.material.metalness;
        // Giữ sáng tối từng lọn như node Nhuộm tóc trong Blender.
        dyed.colorNode = luminance(texture(o.material.map).rgb)
          .mul(DYE_GAIN[file] ?? 1)
          .clamp(0, 1)
          .mul(color(dye));
        m.material = dyed;
      }
      meshes.push(m);
    });
    return { meshes, dyed };
  }, [body, scene, file, dye]);
  useEffect(() => () => dyed?.dispose(), [dyed]);
  return meshes.map((m, i) => <primitive key={i} object={m} dispose={null} />);
}

interface AvatarProps {
  outfit: Outfit;
  clip: string;
  dye: string;
  close: boolean;
}

function Avatar({ outfit, clip, dye, close }: AvatarProps) {
  const { scene } = useGLTF(q.get("base") ?? asset("base-male"), true);
  const { animations } = useGLTF(ANIMS);
  const ref = useGLTF(MALE01, true).scene;
  const model = useMemo(() => clone(scene), [scene]);
  const clips = useMemo(
    () => retarget(animations, model, ref),
    [animations, model, ref],
  );
  const { actions } = useAnimations(clips, model);
  useEffect(() => {
    const a = actions[clip];
    a?.reset().fadeIn(0.2).play();
    // ?t=0.4 dừng clip ở tỉ lệ thời lượng đó để chụp đối chứng cùng khung
    const t = q.get("t");
    if (a && t && Number.isFinite(Number(t))) {
      a.time = a.getClip().duration * THREE.MathUtils.clamp(Number(t), 0, 1);
      a.paused = true;
    }
    return () => {
      a?.stop();
    };
  }, [actions, clip]);
  const { top, bottom, shoes, hair } = outfit;
  useLayoutEffect(() => {
    const longSleeves = top !== "" && top !== "tee";
    const longPants = bottom !== "" && bottom !== "shorts";
    // Các cặp mesh là hai trạng thái của cùng Mask modifier trong Blender.
    const visible: Record<string, boolean> = {
      Body_Torso: !top,
      Body_UpperArm: !top,
      Body_Sleeve: top === "tee",
      Body_Forearm: !longSleeves,
      Body_Hand: longSleeves,
      Body_Hips: !bottom,
      Body_Thigh: !longPants,
      Body_Shin: !longPants,
      Body_Ankle: longPants,
    };
    for (const [name, show] of Object.entries(visible)) {
      const part = model.getObjectByName(name);
      if (part) part.visible = show;
    }
    const head = model.getObjectByName("Body_Head");
    if (isSkinned(head) && head.morphTargetInfluences) {
      const neck = head.morphTargetDictionary?.BomberNeck;
      if (neck !== undefined)
        head.morphTargetInfluences[neck] = Number(top === "bomber");
    }
  }, [model, top, bottom]);
  const lift = !shoes ? 0 : shoes.startsWith("sandals") ? 0.014 : 0.022;
  const headBone = useMemo(
    () => model.getObjectByName("mixamorigHead"),
    [model],
  );
  const center = useMemo(() => new THREE.Vector3(), []);
  useFrame(() => {
    model.position.set(0, lift, 0);
    if (close && headBone && clip !== "rest") {
      headBone.getWorldPosition(center);
      model.position.sub(center);
      model.position.y += 1.4;
    }
  });
  return (
    <primitive object={model} dispose={null}>
      {Object.values(outfit)
        .filter(Boolean)
        .map((file) => (
          <Item
            key={file}
            body={model}
            file={file}
            dye={file === hair ? dye : ""}
          />
        ))}
    </primitive>
  );
}

interface LightingProps {
  preview: boolean;
}

function Lighting({ preview }: LightingProps) {
  const { gl, scene } = useThree();
  const forest = useLoader(EXRLoader, DIR + "forest.exr");
  const noon = useMemo(() => lightAt(12), []);
  useLayoutEffect(() => {
    // Material Preview của file gốc dùng forest.exr, AgX, không bật đèn scene.
    forest.mapping = THREE.EquirectangularReflectionMapping;
    scene.environment = forest;
    scene.environmentIntensity = preview ? 0.9 : 0.5;
    gl.toneMapping = THREE.AgXToneMapping;
    return () => {
      scene.environment = null;
    };
  }, [forest, gl, scene, preview]);
  return preview ? null : (
    <>
      <hemisphereLight args={[noon.hemiSky, "#6f7f52", noon.hemi]} />
      <directionalLight
        position={noon.sun}
        intensity={noon.intensity}
        color={noon.color}
      />
    </>
  );
}

const VIEWS = ["Toàn thân", "Cận mặt", "Sau lưng"] as const;
const BODIES = ["Nam", "Nữ"] as const;
const LIGHTS = ["Material Preview", "Nắng trưa"] as const;
interface FramingProps {
  view: string;
  clip: string;
}

function Framing({ view, clip }: FramingProps) {
  const { camera, size } = useThree();
  const face = view === "Cận mặt";
  const targetY = face
    ? 1.52
    : clip === "vault"
      ? 1.15
      : clip === "waving"
        ? 1.04
        : 0.92;
  const height = face
    ? 0.72
    : clip === "rest"
      ? 1.98
      : clip === "vault" || clip === "jumping"
        ? 2.72
        : 2.24;
  const width = face ? 0.61 : clip === "rest" ? 1.27 : 1.98;
  const target = useMemo(() => new THREE.Vector3(0, targetY, 0), [targetY]);
  useLayoutEffect(() => {
    const point = q.get("cam")?.split(",").map(Number);
    const aim = q.get("tgt")?.split(",").map(Number);
    if (aim?.length === 3 && aim.every(Number.isFinite)) target.fromArray(aim);
    camera.position.set(
      0,
      targetY + (face ? 0.08 : 0.38),
      view === "Sau lưng" ? -4 : 4,
    );
    if (point?.length === 3 && point.every(Number.isFinite))
      camera.position.fromArray(point);
    camera.zoom = Math.min(size.height / height, size.width / width);
    camera.lookAt(target);
    camera.updateProjectionMatrix();
  }, [
    view,
    face,
    target,
    targetY,
    camera,
    size.width,
    size.height,
    height,
    width,
  ]);
  return <OrbitControls target={target} makeDefault />;
}

export default function WardrobeLab() {
  const [clip, setClip] = useState(
    CLIP_OPTIONS.find((option) => option.value === q.get("clip"))?.value ??
      "rest",
  );
  const [view, setView] = useState<string>(
    q.get("view") === "face" ? "Cận mặt" : "Toàn thân",
  );
  const [light, setLight] = useState<string>(
    q.get("light") === "game" ? "Nắng trưa" : "Material Preview",
  );
  const [outfit, setOutfit] = useState<Outfit>(() => ({
    top: initialItem("top"),
    bottom: initialItem("bottom"),
    shoes: initialItem("shoes"),
    hair: initialItem("hair"),
  }));
  const [dye, setDye] = useState("");
  const [body, setBody] = useState<string>(
    q.get("body") === "nu" ? "Nữ" : "Nam",
  );
  const [female, setFemale] = useState<FemaleOutfit>(() => femaleOutfit(q));
  const [paletteId, setPaletteId] = useState(q.get("palette") ?? "");
  const girl = body === "Nữ";
  const palettes = PALETTES[female.dress] ?? [];
  const palette = palettes.find((p) => p.id === paletteId) ?? palettes[0];
  const [loading, startTransition] = useTransition();
  const downloading = useProgress((state) => state.active);

  const hairDyes = (
    <div className={styles.dyes} role="group" aria-label="Nhuộm tóc">
      <button type="button" aria-pressed={!dye} onClick={() => setDye("")}>
        Gốc
      </button>
      {DYES.map((hex) => (
        <button
          key={hex}
          type="button"
          aria-label={"Màu tóc " + hex}
          aria-pressed={dye === hex}
          onClick={() => setDye(hex)}
        >
          <svg viewBox="0 0 32 32" aria-hidden="true">
            <circle cx="16" cy="16" r="13" fill={hex} />
          </svg>
        </button>
      ))}
    </div>
  );

  return (
    <main className={styles.lab}>
      <section className={styles.stage} aria-label="Xem nhân vật 3D">
        <Canvas
          orthographic
          camera={{ position: [0, 1.3, 4], near: 0.01, far: 30 }}
          gl={async (props) => {
            const r = new THREE.WebGPURenderer({
              ...(props as object),
              antialias: true,
              forceWebGL: q.has("webgl"),
            });
            await r.init();
            return r;
          }}
        >
          <color attach="background" args={["#3a3a3a"]} />
          <Framing view={view} clip={clip} />
          <Suspense fallback={null}>
            <Lighting preview={light === "Material Preview"} />
            {girl ? (
              <FemaleAvatar
                outfit={female}
                clip={clip}
                colors={palette?.colors}
                hairDye={dye}
              />
            ) : (
              <Avatar
                outfit={outfit}
                clip={clip}
                dye={dye}
                close={view === "Cận mặt"}
              />
            )}
          </Suspense>
        </Canvas>
        {downloading && (
          <span className={styles.loading} role="status">
            Đang tải nhân vật…
          </span>
        )}
        <div className={styles.views}>
          <Segmented
            label="Góc nhìn"
            value={view}
            options={VIEWS}
            onChange={setView}
          />
        </div>
      </section>
      <aside className={styles.panel} aria-label="Tùy chỉnh nhân vật">
        <header>
          <small>AVORIA LAB</small>
          <h1>Phòng thử đồ</h1>
        </header>
        <Segmented
          label="Nhân vật"
          options={BODIES}
          value={body}
          onChange={setBody}
        />
        <Segmented
          label="Ánh sáng"
          options={LIGHTS}
          value={light}
          onChange={setLight}
        />
        <div className={styles.motion}>
          <strong>Động tác</strong>
          <GameSelect
            label="Động tác"
            value={clip}
            options={CLIP_OPTIONS}
            onValueChange={setClip}
          />
        </div>
        {girl &&
          FEMALE_WARDROBE.filter(
            ({ slot }) =>
              !female.dress || (slot !== "top" && slot !== "bottom"),
          ).map(({ slot, label, options }) => (
            <div
              key={slot}
              className={styles.slot}
              role="group"
              aria-label={label}
            >
              <strong>{label}</strong>
              <div className={styles.choices}>
                {Object.entries(options).map(([value, name]) => (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={female[slot] === value}
                    onClick={() =>
                      startTransition(() =>
                        setFemale((old) => ({ ...old, [slot]: value })),
                      )
                    }
                  >
                    {name}
                  </button>
                ))}
              </div>
              {slot === "hair" && hairDyes}
              {slot === "dress" && palettes.length > 0 && (
                <div
                  className={styles.palettes}
                  role="group"
                  aria-label="Bộ màu"
                >
                  {palettes.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      aria-pressed={palette === p}
                      onClick={() => setPaletteId(p.id)}
                    >
                      <span aria-hidden="true">
                        {Object.values(p.colors)
                          .slice(0, 4)
                          .map((hex) => (
                            <i key={hex} style={{ background: hex }} />
                          ))}
                      </span>
                      {p.name}
                    </button>
                  ))}
                </div>
              )}
            </div>
          ))}
        {!girl &&
          (Object.keys(SLOTS) as Slot[]).map((slot) => (
            <div
              key={slot}
              className={styles.slot}
              role="group"
              aria-label={SLOTS[slot].label}
            >
              <strong>{SLOTS[slot].label}</strong>
              <div className={styles.choices}>
                {Object.entries(SLOTS[slot].options).map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={outfit[slot] === value}
                    onClick={() =>
                      startTransition(() =>
                        setOutfit((old) => ({ ...old, [slot]: value })),
                      )
                    }
                  >
                    {label}
                  </button>
                ))}
              </div>
              {slot === "hair" && outfit.hair && hairDyes}
            </div>
          ))}
        <p role="status">
          {loading
            ? "Đang thay đồ…"
            : "Kéo để xoay · Cuộn hoặc chụm để thu phóng"}
        </p>
      </aside>
    </main>
  );
}
