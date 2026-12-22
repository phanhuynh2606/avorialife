"use client";

import { Canvas, extend, useLoader, useThree } from "@react-three/fiber";
import { OrbitControls, useProgress } from "@react-three/drei";
import {
  Suspense,
  useLayoutEffect,
  useMemo,
  useState,
  useTransition,
} from "react";
import { EXRLoader } from "three/addons/loaders/EXRLoader.js";
import * as THREE from "three/webgpu";
import { lightAt } from "@avoria/game-client/environment";
import { GameSelect } from "../../../components/GameSelect";
import { Segmented } from "../../../components/Segmented";
import Avatar from "./Avatar";
import {
  CATALOG,
  PALETTES,
  PRESETS,
  fits,
  initialOutfit,
  withoutArea,
  wornFiles,
  type Outfit,
  type Preset,
  type SlotName,
} from "./catalog";
import styles from "./wardrobe.module.css";

extend(THREE as never);

const DIR = "/models/characters/wardrobe/";
const q = new URLSearchParams(window.location.search);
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
const NEEDS: Record<string, string> = {
  "pin-polaris": "Cần mặc Tuxedo",
  "tiara-astra": "Cần tóc búi cao",
  "headpiece-mai": "Cần tóc búi cao",
};
const DYES = [
  "#281e22",
  "#784329",
  "#bc6136",
  "#ebbd80",
  "#bb5577",
  "#695697",
  "#306e73",
];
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
// Thân nam v3 đang chờ duyệt, để cạnh thân cũ cho dễ so sánh
const MALE_BASES = ["Hiện tại", "Bản v3"] as const;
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

const paletteOf = (file: string, id?: string) =>
  PALETTES[file]?.find((p) => p.id === id) ?? PALETTES[file]?.[0];

interface PaletteRowProps {
  name: string;
  file: string;
  defaults: Record<string, string>;
  picked?: string;
  onPick: (id: string) => void;
}

function PaletteRow({ name, file, defaults, picked, onPick }: PaletteRowProps) {
  const palettes = PALETTES[file] ?? [];
  const current = paletteOf(file, picked);
  return (
    <div className={styles.palettes} role="group" aria-label={"Bộ màu " + name}>
      {palettes.map((p) => (
        <button
          key={p.id}
          type="button"
          aria-pressed={current === p}
          onClick={() => onPick(p.id)}
        >
          <span aria-hidden="true">
            {Object.values({ ...defaults, ...p.colors })
              .slice(0, 4)
              .map((hex, i) => (
                <i key={i} style={{ background: hex }} />
              ))}
          </span>
          {p.name}
        </button>
      ))}
    </div>
  );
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
  const [dye, setDye] = useState("");
  const [body, setBody] = useState<string>(
    q.get("body") === "nu" ? "Nữ" : "Nam",
  );
  const [outfits, setOutfits] = useState<Record<string, Outfit>>(() =>
    Object.fromEntries(
      Object.entries(CATALOG).map(([name, c]) => [name, initialOutfit(c, q)]),
    ),
  );
  // Bộ màu nhớ theo từng món, nên đổi qua lại không mất lựa chọn.
  const [picked, setPicked] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      (q.get("palette") ?? "")
        .split(",")
        .filter(Boolean)
        .map((pair) => pair.split(":")),
    ),
  );
  const [maleBase, setMaleBase] = useState<string>(
    q.get("than") === "v3" ? "Bản v3" : "Hiện tại",
  );
  const base = body === "Nam" && maleBase === "Bản v3" ? "base-v3" : "base";
  const catalog = CATALOG[body]!;
  const outfit = outfits[body]!;
  const files = useMemo(() => wornFiles(catalog, outfit), [catalog, outfit]);
  const colors = useMemo(() => {
    const all: Record<string, string> = dye ? { "03 Màu tóc": dye } : {};
    // Đầm đứng trước để hài đi theo màu đầm, trừ khi hài được chọn màu riêng.
    for (const file of [...files].sort(
      (a, b) => Number(b === outfit.dress) - Number(a === outfit.dress),
    ))
      Object.assign(all, paletteOf(file, picked[file])?.colors);
    return all;
  }, [files, picked, dye, outfit.dress]);
  const wear = (slot: SlotName, value: string) =>
    startTransition(() =>
      setOutfits((old) => ({
        ...old,
        [body]: { ...old[body]!, [slot]: value },
      })),
    );
  const applyPreset = (preset: Preset) =>
    startTransition(() => {
      const current = outfits[body]!;
      // Đầm che áo và quần nhưng không xóa lựa chọn, để tháo đầm ra còn đồ cũ.
      const { top, bottom } = preset.outfit.dress ? current : preset.outfit;
      setOutfits({ ...outfits, [body]: { ...preset.outfit, top, bottom } });
      const kept = { ...picked };
      for (const file of wornFiles(catalog, preset.outfit)) delete kept[file];
      setPicked({ ...kept, ...preset.picked });
      setDye("");
    });
  const wearing = (preset: Preset) => {
    const worn = wornFiles(catalog, preset.outfit);
    return (
      !dye &&
      [...worn].sort().join() === [...files].sort().join() &&
      worn.every(
        (file) =>
          paletteOf(file, picked[file]) ===
          paletteOf(file, preset.picked[file]),
      )
    );
  };
  const accessories = outfit.accessory.split(",").filter(Boolean);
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
            <Avatar
              key={body + base}
              catalog={catalog}
              base={base}
              files={files}
              clip={clip}
              colors={colors}
              close={view === "Cận mặt"}
            />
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
        {body === "Nam" && (
          <Segmented
            label="Thân nam"
            options={MALE_BASES}
            value={maleBase}
            onChange={(value) => startTransition(() => setMaleBase(value))}
          />
        )}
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
        <div className={styles.slot} role="group" aria-label="Preset">
          <strong>Preset</strong>
          <div className={styles.choices}>
            {PRESETS[body]!.map((preset) => (
              <button
                key={preset.name}
                type="button"
                aria-pressed={wearing(preset)}
                onClick={() => applyPreset(preset)}
              >
                {preset.name}
              </button>
            ))}
          </div>
        </div>
        {catalog.slots
          .filter(
            ({ slot }) =>
              !outfit.dress || (slot !== "top" && slot !== "bottom"),
          )
          .map(({ slot, label, options }) => (
            <div
              key={slot}
              className={styles.slot}
              role="group"
              aria-label={label}
            >
              <strong>{label}</strong>
              <div className={styles.choices}>
                {Object.entries(options).map(([value, name]) => {
                  const extra = slot === "accessory";
                  const usable =
                    !extra || fits(catalog, withoutArea(files, value), value);
                  const on = extra
                    ? files.includes(value)
                    : outfit[slot] === value;
                  return (
                    <button
                      key={value}
                      type="button"
                      aria-pressed={on}
                      disabled={!usable}
                      title={
                        usable
                          ? undefined
                          : (NEEDS[value] ?? "Không hợp tóc hoặc áo đang mặc")
                      }
                      onClick={() =>
                        wear(
                          slot,
                          !extra
                            ? value
                            : (accessories.includes(value)
                                ? accessories.filter((a) => a !== value)
                                : [...withoutArea(accessories, value), value]
                              ).join(","),
                        )
                      }
                    >
                      {name}
                    </button>
                  );
                })}
              </div>
              {slot === "hair" && outfit.hair && hairDyes}
              {slot !== "hair" &&
                outfit[slot]
                  .split(",")
                  .filter((file) => files.includes(file))
                  .map((file) => (
                    <PaletteRow
                      key={file}
                      name={options[file]!}
                      file={file}
                      defaults={catalog.rules.dyes[file] ?? {}}
                      picked={picked[file]}
                      onPick={(id) =>
                        setPicked((old) => ({ ...old, [file]: id }))
                      }
                    />
                  ))}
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
