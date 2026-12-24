// Nhân vật mẫu Meshy (xương Mixamo): 1 mesh + 1 material, đổi màu áo/quần/tóc bằng mask (R áo, G quần, B tóc) thay cho đồ rời.
// Động tác dùng chung mọi nhân vật trong anims.glb (scripts/build-anim-library.py), nhân vật chỉ chứa mesh + xương.
import { Suspense, use, useDeferredValue, useEffect, useLayoutEffect, useMemo, type RefObject } from "react";
import { useAnimations, useGLTF } from "@react-three/drei";
import { useLoader } from "@react-three/fiber";
import * as THREE from "three/webgpu";
import { clone } from "three/addons/utils/SkeletonUtils.js";
import { dot, mix, texture, uniform, vec3 } from "three/tsl";
import { CHARACTERS_CONFIG, FOOTSTEP_PHASES, PLAYER_HEIGHT, WORLD_CONFIG, presetModelUrl, type VehicleCode } from "@avoria/game-config";
import { useClipPlayback } from "../hooks/use-clip-playback";
import { shoeCandidates, soleHeight } from "./sole-height";
import { useDispose } from "../hooks/use-dispose";
import { usePrecompiled } from "../hooks/use-precompiled";
import { BENCH_CLIP, FOOT_CLIP, SIT_CLIP, VEHICLE_ANIMATIONS_URL, isMountClip } from "./constants";
import { createNpcPoseClips } from "../npc-animation";
import { Raincoat, type RaincoatFit } from "../raincoat";
import { ShipperUniform } from "../ShipperGear";
import { trackAvatarFiles, trackAvatarLoader } from "./asset-progress";
import { alignGaitHead } from "./gait-posture";
import type { Outfit } from "@avoria/contracts";
import { CATALOG, palettesFor, slotsOf, starterOutfit } from "@avoria/game-config/wardrobe";
import { OutfitParts, wardrobeUrl } from "./OutfitParts";
import { mergedBody } from "./merge-parts";
import { relaxHands } from "./relax-hands";
import { clipFitter, posedClips } from "./retarget";

export type PresetColors = { top: string; bottom: string; hair: string };
const HEIGHT = PLAYER_HEIGHT;
// Measuring a skinned mesh transforms every vertex. Clones share the same rest pose.
const restBounds = new WeakMap<THREE.Object3D, { height: number; spheres: THREE.Sphere[] }>();
const BICYCLE_AUTHOR_HEIGHT = 1.7;
const SHOE_OFFSETS = /(?:Toe_End|ToeBase|Foot)\.(?:position|scale)$/;
const TOE_ROTATION = /ToeBase\.quaternion$/;
const RUN_PLANT_START = 0.012;
const RUN_PLANT_END = 0.04;
const SWING_SHOE_FREEDOM = 0.35;
const sourceMaterials = new WeakMap<THREE.SkinnedMesh, THREE.MeshStandardMaterial>();
const GROUNDED_CLIPS = new Set([
  "idle",
  "walk",
  FOOT_CLIP.SLOW,
  "digging",
  "watering",
  "planting",
  "nho_co",
  "pick_fruit",
  "hai_khe",
  "waving",
]);
const preparedClips = new WeakMap<THREE.Object3D, {
  sources: readonly unknown[];
  ready: Promise<THREE.AnimationClip[]>;
}>();

/** Độ sáng trung bình ảnh gốc trong từng vùng mask (R áo, G quần, B tóc), đo trên bản thu nhỏ 128 px. */
function regionLuma(base: CanvasImageSource, mask: CanvasImageSource): [number, number, number] {
  const N = 128;
  const read = (img: CanvasImageSource) => {
    const c = document.createElement("canvas");
    c.width = c.height = N;
    const g = c.getContext("2d", { willReadFrequently: true })!;
    g.drawImage(img, 0, 0, N, N);
    return g.getImageData(0, 0, N, N).data;
  };
  const b = read(base);
  const m = read(mask);
  const sum = [0, 0, 0];
  const w = [0, 0, 0];
  for (let i = 0; i < b.length; i += 4) {
    // ảnh sRGB → tuyến tính gần đúng (mũ 2,2) cho khớp giá trị shader đọc ra
    const l = 0.2126 * (b[i]! / 255) ** 2.2 + 0.7152 * (b[i + 1]! / 255) ** 2.2 + 0.0722 * (b[i + 2]! / 255) ** 2.2;
    for (let k = 0; k < 3; k++) {
      const a = m[i + k]! / 255;
      sum[k]! += l * a;
      w[k]! += a;
    }
  }
  return [0, 1, 2].map((k) => Math.max(sum[k]! / Math.max(w[k]!, 1), 0.02)) as [number, number, number];
}
const ANIMATIONS_URL = "/models/characters/anims.glb?v=jog-20261210-2";
const IDLE_FEET_URL = "/models/characters/idle-feet.glb?v=posture-20261211";
const BICYCLE_ANIMATIONS_URL = "/models/characters/bicycle-transitions.glb";
const maskUrl = (preset: string) => presetModelUrl(preset).replace(/\.glb(?:\?.*)?$/, "_mask.png");
interface Play {
  transitionVehicle?: VehicleCode;
  benchHeight?: number;
  clip?: string;
  nonce?: number;
  timeScale?: number;
  progress?: RefObject<number>;
  onFinished?: () => void;
  onFootstep?: () => void;
  onReady?: () => void;
  /** Cảnh nhỏ như phòng trong nhà: hiện ngay, chờ biên dịch nền lâu hơn lần vẽ đầu. */
  immediate?: boolean;
  raincoat?: RaincoatFit;
  shipperOnDuty?: boolean;
  shipperCareerTier?: number;
}

export function preloadPresetAvatar(preset = CHARACTERS_CONFIG.defaultPreset, outfit?: Outfit) {
  // Khởi động các request trước khi từng Suspense phải chờ asset trước đó.
  const catalog = outfit && CATALOG[outfit.body === "nu" ? "Nữ" : "Nam"]!;
  const files = [...(catalog ? [MALE_REF, wardrobeUrl(catalog, "base"), ...outfit!.items.map((item) => wardrobeUrl(catalog, item))] : [presetModelUrl(preset)]), ANIMATIONS_URL, IDLE_FEET_URL, BICYCLE_ANIMATIONS_URL, VEHICLE_ANIMATIONS_URL];
  trackAvatarFiles(files);
  for (const url of files) useGLTF.preload(url, true, true, trackAvatarLoader);
  if (!outfit && CHARACTERS_CONFIG.presets[preset]?.recolor) useLoader.preload(THREE.TextureLoader, maskUrl(preset), trackAvatarLoader);
}

interface Library {
  animations: THREE.AnimationClip[];
  bicycleAnimations: THREE.AnimationClip[];
  carAnimations: THREE.AnimationClip[];
}

// Gắn động tác thẳng: nhân vật Meshy cùng mẫu xương Mixamo có trục xương gần nhau. Đã thử bù theo tư thế gốc từng xương
// nhưng trục ngón/cổ tay lệch làm bàn tay vặn — gắn thẳng đẹp hơn (đã render kiểm Nam 2, Nữ 2)
async function prepareClips(
  model: THREE.Object3D,
  { animations, bicycleAnimations, carAnimations }: Library,
  idleFeet?: THREE.AnimationClip,
  fit?: (clip: THREE.AnimationClip) => THREE.AnimationClip,
) {
  const result: THREE.AnimationClip[] = [];
  for (const a of [...animations, ...bicycleAnimations, ...carAnimations]) {
    const bicycle = isMountClip(a.name);
    const running = a.name === "run";
    const grounded = running || GROUNDED_CLIPS.has(a.name);
    const airborne = a.name === FOOT_CLIP.JUMP || a.name === FOOT_CLIP.VAULT;
    if (grounded || airborne) await new Promise<void>((resolve) => setTimeout(resolve, 0));
    const c = fit ? fit(a) : a.clone();
    if (a.name === "idle" && idleFeet) {
      for (const correction of idleFeet.tracks) {
        const index = c.tracks.findIndex((track) => track.name === correction.name);
        if (index >= 0) c.tracks[index] = correction.clone();
      }
    }
    // bỏ kênh ngón tay: ngón mỗi nhân vật Meshy trục lệch tới ~17°, áp clip của người khác ra ngón rối → ngón giữ tư thế thả lỏng
    // Giày của mọi preset bị kéo méo khi clip dùng chung ghi đè offset xương bàn chân hoặc bẻ mũi giày.
    c.tracks = c.tracks.filter((t) =>
      !/Hand(Thumb|Index|Middle|Ring|Pinky)/.test(t.name) &&
      !SHOE_OFFSETS.test(t.name) &&
      !TOE_ROTATION.test(t.name),
    );
    for (const t of c.tracks) {
      if (!t.name.endsWith("Hips.position")) continue;
      const v = t.values;
      // Giữ cùng khoảng bước cạnh xe trên mọi preset đã chuẩn hóa chiều cao.
      const stepScale = HEIGHT / (BICYCLE_AUTHOR_HEIGHT * model.scale.x);
      for (let i = 0; i < v.length; i += 3) {
        // Locomotion keeps the authored lateral weight transfer, centered around the origin.
        const gait = a.name === "walk";
        v[i] = bicycle ? v[i]! * stepScale : gait ? v[i]! : v[0]!;
        v[i + 2] = bicycle ? v[i + 2]! * stepScale : v[2]!;
      }
    }
    alignGaitHead(c, model, animations.find(clip => clip.name === "walk"), animations.find(clip => clip.name === "run"));
    if (running || a.name === "walk" || a.name === FOOT_CLIP.SLOW) {
      if (running || a.name === FOOT_CLIP.SLOW) {
        relaxRunningHands(c, model);
      }
      plantMovingShoes(c, model);
      if (running) calibrateRunStride(c, model);
    } else if (grounded) {
      groundClipShoes(c, model);
    } else if (airborne) {
      groundTakeoff(c, model);
    }
    result.push(c);
  }
  const jump = result.find((clip) => clip.name === FOOT_CLIP.JUMP);
  // Giữ đoạn đạp chân đến chạm đất trong clip gốc, bỏ nhún và đứng dậy tại chỗ.
  if (jump) result.push(THREE.AnimationUtils.subclip(jump, FOOT_CLIP.RUN_JUMP, 9, 25));
  return result;
}

/** Động tác đã khớp với thân này; mọi người dùng chung một thân chỉ tính một lần. */
function useBaseClips(
  scene: THREE.Object3D,
  model: THREE.Object3D,
  idleFeet?: THREE.AnimationClip,
  fit?: (clip: THREE.AnimationClip) => THREE.AnimationClip,
) {
  const { animations } = useGLTF(ANIMATIONS_URL);
  const { animations: bicycleAnimations } = useGLTF(BICYCLE_ANIMATIONS_URL);
  const { animations: carAnimations } = useGLTF(VEHICLE_ANIMATIONS_URL);
  // Chia việc đo đế giày giữa các tác vụ, giữ cùng promise qua các lần Suspense thử lại.
  const sources = [animations, idleFeet, bicycleAnimations, carAnimations];
  let batch = preparedClips.get(scene);
  if (!batch || sources.some((source, i) => source !== batch!.sources[i])) {
    batch = { sources, ready: prepareClips(model, { animations, bicycleAnimations, carAnimations }, idleFeet, fit) };
    preparedClips.set(scene, batch);
  }
  return use(batch.ready);
}

/** Phóng theo chiều cao bbox để khớp chuẩn HEIGHT; đo một lần cho mỗi thân `source`, các bản sao dùng lại. */
function fitHeight(copy: THREE.Object3D, source: THREE.Object3D) {
  copy.scale.setScalar(1);
  copy.updateMatrixWorld(true);
  let bounds = restBounds.get(source);
  if (!bounds) {
    const box = new THREE.Box3().setFromObject(copy);
    bounds = { height: box.max.y - box.min.y, spheres: [] };
    restBounds.set(source, bounds);
  }
  // SkeletonUtils preserves traversal order. Reuse the local boxes populated by setFromObject.
  const { height, spheres } = bounds;
  let index = 0;
  copy.traverse((node) => {
    const mesh = node as THREE.SkinnedMesh;
    if (!mesh.isSkinnedMesh) return;
    const sphere = (spheres[index] ??= mesh.boundingBox!.getBoundingSphere(new THREE.Sphere()));
    mesh.boundingSphere = sphere.clone();
    index++;
  });
  if (height > 0.1) copy.scale.setScalar(HEIGHT / height);
}

function useAvatarMotion(
  model: THREE.Object3D,
  clips: THREE.AnimationClip[],
  { transitionVehicle, clip = "idle", nonce, timeScale, progress, onFinished, onFootstep, onReady }: Play,
) {
  const { actions, mixer } = useAnimations(clips, model);
  // Gaits are matched to controller speeds; the old city-only 0.9 slowdown adds foot sliding.
  const playbackRate = clip === "walk" || clip === "run" || clip === FOOT_CLIP.SLOW ? 1 : timeScale;
  const fitted = transitionVehicle && `${clip}_${transitionVehicle}`;
  const playbackClip = fitted && clips.some((a) => a.name === fitted) ? fitted : clip;
  useClipPlayback(model, actions, mixer, playbackClip, nonce, onFinished, playbackRate, progress, onFootstep);
  useLayoutEffect(() => onReady?.(), [model, onReady]);
}

export function PresetAvatar({
  preset = CHARACTERS_CONFIG.defaultPreset,
  colors,
  outfit,
  ...play
}: { preset?: string; colors: PresetColors; outfit?: Outfit } & Play) {
  if (outfit) return <OutfitAvatar key={outfit.body} outfit={outfit} {...play} />;
  // có mask (<code>_mask.png) mới đổi màu được: theo cờ recolor của nhân vật (đi kèm file, không chỉnh ở Admin)
  return CHARACTERS_CONFIG.presets[preset]?.recolor ? (
    <MaskedPreset preset={preset} colors={colors} {...play} />
  ) : (
    <Preset preset={preset} {...play} />
  );
}

// Tư thế nghỉ mà các động tác được làm theo; chỉ có xương (scripts/build-rest-skeleton.py).
export const MALE_REF = "/models/characters/rest-skeleton.glb";
// Đầu thân mới cao hơn xương Head so với nhân vật cũ nên mũ phải nâng lên mới trùm hết tóc: [cao, sau, cỡ].
const HELMET_FIT = { nam: [0.05, 0, 1.03], nu: [0.05, 0, 1.08] } as const;
const HAIR_DYE = "03 Màu tóc";
// Mũ bảo hiểm và mũ áo mưa chiếm chỗ của các món đội đầu.
const HEADWEAR = /^(hat|headphones|tiara|headpiece|bow)/;

/** Áo mưa ôm sát người: váy xòe, áo dài, cánh và túi được thay bằng đồ gọn cho khỏi thò ra ngoài. */
function underCoat({ body, items }: Outfit) {
  const slim = /^(hair|glasses|joggers|trousers$|shorts|cargo|sneaker|oxford|sandals|shoes)/;
  const kept = items.filter((item) => slim.test(item));
  const plain = starterOutfit(body).items;
  return [...kept, plain[1]!, ...(items.some((item) => /^(joggers|trousers$|shorts|cargo)/.test(item)) ? [] : [plain[2]!])];
}

export function dyesOf({ items, colors }: Outfit) {
  const all: Record<string, string> = {};
  // Đầm đứng trước để hài đi theo màu đầm, trừ khi hài được chọn màu riêng.
  for (const item of [...items].sort((a, b) => +b.startsWith("dress") - +a.startsWith("dress"))) {
    const { hair, ...rest } = palettesFor(item).find((p) => p.id === colors[item])?.colors ?? {};
    Object.assign(all, rest, hair && { [HAIR_DYE]: hair });
  }
  return all;
}

function OutfitAvatar({ outfit: wanted, benchHeight, raincoat, shipperOnDuty, shipperCareerTier, ...play }: { outfit: Outfit } & Play) {
  // Đổi món: giữ bộ đang mặc cho tới khi món mới tải xong, không để nhân vật biến mất.
  const outfit = useDeferredValue(wanted);
  const catalog = CATALOG[outfit.body === "nu" ? "Nữ" : "Nam"]!;
  const { scene } = useGLTF(wardrobeUrl(catalog, "base"), true, true, trackAvatarLoader);
  const ref = useGLTF(MALE_REF, true, true, trackAvatarLoader).scene;
  const { model, fit, seated } = useMemo(() => {
    const model = clone(mergedBody(scene, clone));
    fitHeight(model, scene);
    relaxHands(model, ref);
    model.traverse((o) => void ((o as THREE.Mesh).isMesh && (o.castShadow = true)));
    return { model, fit: clipFitter(model, ref), seated: posedClips(model, true, benchHeight) };
  }, [scene, ref, benchHeight]);
  const base = useBaseClips(scene, model, undefined, fit);
  const clips = useMemo(
    () => base.concat(seated.filter((c) => c.name === SIT_CLIP || (Object.values(BENCH_CLIP) as string[]).includes(c.name))),
    [base, seated],
  );
  useAvatarMotion(model, clips, play);
  const covered = !!(shipperOnDuty || raincoat);
  const files = useMemo(
    () => (raincoat ? underCoat(outfit) : outfit.items).filter((item) => !covered || !HEADWEAR.test(item)),
    [outfit, covered, raincoat],
  );
  const dyes = useMemo(() => dyesOf(outfit), [outfit]);
  // Đế giày dày bao nhiêu thì nâng người bấy nhiêu; ngồi xe thì chân đặt theo xe.
  model.position.y = play.clip === "driving" ? 0 : catalog.rules.lift(slotsOf(catalog, files));
  useDispose(model, (copy) =>
    copy.traverse((object) => {
      const mesh = object as THREE.SkinnedMesh;
      if (mesh.isSkinnedMesh) mesh.skeleton.dispose();
    }),
  );
  const ready = usePrecompiled(play.immediate ? null : model);
  return (
    <group visible={ready}>
      <primitive object={model} dispose={null}>
        <OutfitParts catalog={catalog} model={model} files={files} colors={dyes} covered={covered} castShadow />
        {raincoat && (
          <Suspense fallback={null}>
            <Raincoat avatar={model} fit={raincoat} helmet={shipperOnDuty} />
          </Suspense>
        )}
      </primitive>
      {shipperOnDuty && <ShipperUniform avatar={model} careerTier={shipperCareerTier} fit={HELMET_FIT[outfit.body]} />}
    </group>
  );
}

function MaskedPreset({
  preset,
  colors,
  ...play
}: { preset: string; colors: PresetColors } & Play) {
  const mask = useLoader(THREE.TextureLoader, maskUrl(preset), trackAvatarLoader);
  return <Preset preset={preset} mask={mask} colors={colors} {...play} />;
}

function Preset({
  preset,
  benchHeight,
  raincoat,
  shipperOnDuty,
  shipperCareerTier,
  mask,
  colors,
  ...play
}: { preset: string; mask?: THREE.Texture; colors?: PresetColors } & Play) {
  const { scene } = useGLTF(presetModelUrl(preset), true, true, trackAvatarLoader);
  const idleFeet = useGLTF(IDLE_FEET_URL).animations.find((a) => a.name === preset);
  const model = useMemo(() => {
    const copy = clone(scene);
    fitHeight(copy, scene);
    return copy;
  }, [scene]);

  const baseClips = useBaseClips(scene, model, idleFeet);
  const u = useMemo(
    () => ({
      top: uniform(new THREE.Color()),
      bottom: uniform(new THREE.Color()),
      hair: uniform(new THREE.Color()),
      avg: uniform(new THREE.Vector3(0.2, 0.2, 0.2)),
    }),
    [],
  );

  const recolorMaterials = useMemo(() => {
    const created: THREE.MeshStandardNodeMaterial[] = [];
    model.traverse((o) => void ((o as THREE.Mesh).isMesh && (o.castShadow = true)));
    if (!mask) return created;
    // mask là dữ liệu, không phải màu: đọc tuyến tính, cùng UV (glTF không lật Y)
    mask.colorSpace = THREE.NoColorSpace;
    mask.flipY = false;
    model.traverse((o) => {
      const m = o as THREE.SkinnedMesh;
      if (!m.isMesh) return;
      // Giữ material gốc qua Strict Mode mà không mã hóa texture khi SkeletonUtils clone userData.
      const src = sourceMaterials.get(m) ?? (m.material as THREE.MeshStandardMaterial);
      sourceMaterials.set(m, src);
      const mat = new THREE.MeshStandardNodeMaterial();
      mat.normalMap = src.normalMap;
      mat.roughnessMap = src.roughnessMap;
      mat.metalnessMap = src.metalnessMap;
      mat.roughness = src.roughness;
      mat.metalness = src.metalness;
      const base = texture(src.map!).rgb;
      const k = texture(mask);
      // giữ nếp vải: độ sáng gốc chia trung bình của vùng → màu trung bình của vùng đúng màu chọn (đồ gốc tối vẫn lên màu sáng)
      const luma = dot(base, vec3(0.2126, 0.7152, 0.0722));
      // giảm tương phản 40% + chặn 0,55–1,15: giữ nếp vải, ép vệt xước sáng li ti có sẵn trong texture Meshy
      const shade = (avg: typeof u.avg.x) => luma.div(avg).sub(1).mul(0.6).add(1).clamp(0.55, 1.15);
      if (src.map?.image && mask.image) u.avg.value.fromArray(regionLuma(src.map.image as CanvasImageSource, mask.image as CanvasImageSource));
      let c = mix(base, u.top.mul(shade(u.avg.x)), k.r);
      c = mix(c, u.bottom.mul(shade(u.avg.y)), k.g);
      c = mix(c, u.hair.mul(shade(u.avg.z)), k.b);
      mat.colorNode = c;
      m.material = mat;
      created.push(mat);
    });
    return created;
  }, [model, mask, u]);

  useDispose(recolorMaterials, (materials) => {
    for (const mat of materials) mat.dispose();
  });

  useDispose(model, (copy) => {
    copy.traverse((object) => {
      const mesh = object as THREE.SkinnedMesh;
      if (mesh.isSkinnedMesh) mesh.skeleton.dispose();
      if ((object as THREE.Mesh).isMesh) (object as THREE.Object3D & { dispose?: () => void }).dispose?.();
    });
  });

  useEffect(() => {
    if (!colors) return;
    u.top.value.set(colors.top);
    u.bottom.value.set(colors.bottom);
    u.hair.value.set(colors.hair);
  }, [colors, u]);

  // Dựng tư thế ngồi + clip ngồi xuống/đứng dậy khỏi ghế 1 lần lúc mô hình vừa clone (còn tư thế gốc);
  // dựng lại khi mixer đã chạy sẽ lấy nhầm dáng đang diễn làm gốc
  const sitClip = useMemo(
    () =>
      createNpcPoseClips(model, true, benchHeight).filter(
        (c) => c.name === SIT_CLIP || (Object.values(BENCH_CLIP) as string[]).includes(c.name),
      ),
    [model, benchHeight],
  );

  const clips = useMemo(() => baseClips.concat(sitClip), [baseClips, sitClip]);
  useAvatarMotion(model, clips, play);
  const compressHair = !!(shipperOnDuty || raincoat);
  useLayoutEffect(() => {
    model.traverse((object) => {
      const mesh = object as THREE.SkinnedMesh;
      const hair = mesh.morphTargetDictionary?.HelmetHair;
      if (hair !== undefined && mesh.morphTargetInfluences) {
        mesh.morphTargetInfluences[hair] = compressHair ? 1 : 0;
      }
    });
  }, [model, compressHair]);
  const ready = usePrecompiled(play.immediate ? null : model);

  return (
    <group visible={ready}>
      <primitive object={model}>
        {raincoat && (
          <Suspense fallback={null}>
            <Raincoat avatar={model} fit={raincoat} helmet={shipperOnDuty} />
          </Suspense>
        )}
      </primitive>
      {shipperOnDuty && (
        <ShipperUniform avatar={model} careerTier={shipperCareerTier} />
      )}
    </group>
  );
}

/** Pose each preset's own finger axes; never borrow the FBX's finger or wrist rotations. */
export function relaxRunningHands(clip: THREE.AnimationClip, model: THREE.Object3D) {
  const pose = clone(model);
  pose.updateMatrixWorld(true);
  for (const side of ["Left", "Right"]) {
    const get = (name: string) => pose.getObjectByName(`mixamorig${side}Hand${name}`);
    const hand = get("");
    const middle = get("Middle1");
    const index = get("Index1");
    const pinky = get("Pinky1");
    if (!hand || !middle || !index || !pinky) continue;
    const forward = middle.getWorldPosition(new THREE.Vector3()).sub(hand.getWorldPosition(new THREE.Vector3())).normalize();
    const across = index.getWorldPosition(new THREE.Vector3()).sub(pinky.getWorldPosition(new THREE.Vector3())).normalize();
    const normal = new THREE.Vector3().crossVectors(across, forward).normalize().multiplyScalar(side === "Left" ? -1 : 1);
    for (const digit of ["Thumb", "Index", "Middle", "Ring", "Pinky"]) {
      for (let joint = 1; joint <= 3; joint++) {
        const bone = get(`${digit}${joint}`);
        const child = bone?.children[0];
        if (!bone?.parent || !child) continue;
        const direction = child.getWorldPosition(new THREE.Vector3()).sub(bone.getWorldPosition(new THREE.Vector3())).normalize();
        const desired = direction.clone();
        if (joint === 1) desired.lerp(forward, digit === "Thumb" ? 0.65 : 0.7).normalize();
        const curl = digit === "Thumb" ? 0.25 : [0.35, 0.55, 0.35][joint - 1]!;
        desired.multiplyScalar(Math.cos(curl)).addScaledVector(normal, Math.sin(curl)).normalize();
        const rotation = new THREE.Quaternion().setFromUnitVectors(direction, desired);
        const parent = bone.parent.getWorldQuaternion(new THREE.Quaternion());
        rotation.premultiply(parent.clone().invert()).multiply(parent);
        bone.quaternion.premultiply(rotation).normalize();
        pose.updateMatrixWorld(true);
        clip.tracks.push(new THREE.QuaternionKeyframeTrack(`${bone.name}.quaternion`, [0, clip.duration], [...bone.quaternion.toArray(), ...bone.quaternion.toArray()]));
      }
    }
  }
}

/** Thân đồ rời chia thành nhiều mảnh, phải đo đúng mảnh có bàn chân. */
function footMesh(model: THREE.Object3D) {
  const meshes = model.getObjectsByProperty("isSkinnedMesh", true) as THREE.SkinnedMesh[];
  return meshes.find(({ geometry, skeleton: { bones } }) => {
    const index = (end: string) => bones.findIndex((bone) => bone.name.endsWith(end));
    return shoeCandidates(geometry, index("LeftFoot"), index("LeftToeBase")).length > 3;
  }) ?? meshes[0];
}

type GroundSetup = ReturnType<typeof prepareGroundSetup>;

function prepareGroundSetup(clip: THREE.AnimationClip, model: THREE.Object3D, fps: number, requireTrack: boolean, loop = true) {
  // Dựng trước track tiếp đất từ chính đế giày của preset, không chạy phép đo trong mỗi khung hình.
  const pose = clone(model);
  pose.updateMatrixWorld(true);
  const mesh = footMesh(pose);
  const hipsTrack = clip.tracks.find((track) => track.name.endsWith("Hips.position"));
  const hips = hipsTrack && pose.getObjectByName(hipsTrack.name.replace(/\.position$/, ""));
  if (!mesh || !hipsTrack || !hips?.parent || clip.duration <= 0) return null;

  const { skinIndex, skinWeight, position } = mesh.geometry.attributes;
  if (!skinIndex || !skinWeight || !position) return null;
  const point = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  const vertex = (index: number, target: THREE.Vector3) =>
    mesh.getVertexPosition(index, target).applyMatrix4(mesh.matrixWorld);
  const soles = ["Left", "Right"].flatMap((side) => {
    const ankle = mesh.skeleton.bones.find((bone) => bone.name.endsWith(`${side}Foot`));
    const toe = mesh.skeleton.bones.find((bone) => bone.name.endsWith(`${side}ToeBase`));
    const track = ankle && clip.tracks.find((item) => item.name === `${ankle.name}.quaternion`);
    if (!ankle?.parent || !toe || (requireTrack && !track)) return [];
    const indices = shoeCandidates(mesh.geometry, mesh.skeleton.bones.indexOf(ankle), mesh.skeleton.bones.indexOf(toe));
    const forward = toe.getWorldPosition(new THREE.Vector3()).sub(ankle.getWorldPosition(point));
    forward.y = 0;
    forward.normalize();
    const across = new THREE.Vector3().crossVectors(up, forward);
    const sole: { index: number; y: number; along: number; across: number }[] = [];
    let bottom = Infinity;
    for (const index of indices) {
      vertex(index, point);
      bottom = Math.min(bottom, point.y);
      sole.push({ index, y: point.y, along: point.dot(forward), across: point.dot(across) });
    }
    const points = sole.filter(({ y }) => y <= bottom + 0.025).sort((a, b) => a.along - b.along);
    if (points.length < 4) return [];
    const count = Math.max(2, Math.floor(points.length * 0.2));
    const heel = points.slice(0, count);
    const tip = points.slice(-count);
    points.sort((a, b) => a.across - b.across);
    // Chỉ giữ vùng đế + mũi giày (~8 cm dưới đáy) để kiểm tra chạm đất nhanh hơn gấp nhiều lần.
    const shoeBottom = sole.filter(({ y }) => y <= bottom + 0.08);
    return [{ ankle, toe, parent: ankle.parent, track, points: shoeBottom, height: soleHeight(mesh, shoeBottom), heel, tip, left: points.slice(0, count), right: points.slice(-count) }];
  });
  if (!soles.length) return null;

  const steps = Math.ceil(clip.duration * fps);
  const times = Float32Array.from({ length: steps + 1 }, (_, i) => clip.duration * i / steps);
  const mixer = new THREE.AnimationMixer(pose);
  const action = mixer.clipAction(clip).play();
  if (!loop) {
    action.setLoop(THREE.LoopOnce, 1);
    action.clampWhenFinished = true;
  }
  const setPose = (index: number) => {
    mixer.setTime(index === steps ? loop ? 0 : clip.duration : times[index]!);
    pose.updateMatrixWorld(true);
  };
  const height = (sole: { height: () => number }) => sole.height();
  return { pose, hipsTrack, hips, hipsParent: hips.parent, soles, times, mixer, setPose, height, vertex, point, up };
}

/** Cân lại Hips.y theo chân thấp nhất mỗi khung hình để đứng/đi không lún hoặc lơ lửng đế giày. */
export function groundClipShoes(clip: THREE.AnimationClip, model: THREE.Object3D) {
  const setup = prepareGroundSetup(clip, model, 30, false, clip.name !== FOOT_CLIP.SLOW);
  if (!setup) return;
  const { hipsTrack, hips, hipsParent, soles, times, mixer, setPose, height } = setup;
  const hipPosition = new THREE.Vector3();
  const hipValues = new Float32Array(times.length * 3);
  times.forEach((_, frame) => {
    setPose(frame);
    let low = Infinity;
    for (const sole of soles) low = Math.min(low, height(sole));
    hips.getWorldPosition(hipPosition).y -= low;
    hipsParent.worldToLocal(hipPosition).toArray(hipValues, frame * 3);
  });
  mixer.stopAllAction();
  hipsTrack.times = times;
  hipsTrack.values = hipValues;
}

function groundTakeoff(clip: THREE.AnimationClip, model: THREE.Object3D) {
  const setup = prepareGroundSetup(clip, model, 30, false);
  if (!setup) return;
  const { hipsTrack, hips, hipsParent, soles, mixer, setPose, height } = setup;
  setPose(0);
  const point = hips.getWorldPosition(new THREE.Vector3());
  point.y -= Math.min(...soles.map(height));
  const offset = hipsParent.worldToLocal(point).y - hips.position.y;
  for (let i = 1; i < hipsTrack.values.length; i += 3)
    hipsTrack.values[i] = hipsTrack.values[i]! + offset;
  mixer.stopAllAction();
}

export function plantMovingShoes(clip: THREE.AnimationClip, model: THREE.Object3D) {
  const walking = clip.name !== "run";
  const setup: GroundSetup = prepareGroundSetup(clip, model, 120, true, clip.name !== FOOT_CLIP.SLOW);
  if (!setup) return;
  const { pose, hipsTrack, hips, hipsParent, soles, times, mixer, setPose, height, point, up } = setup;
  const { vertex } = setup;
  const runOut: number[][] = soles.map(() => []);
  const heights = Array.from(times, (_, i) => {
    setPose(i);
    if (!walking) soles.forEach((sole, side) => {
      const forward = sole.toe.getWorldPosition(new THREE.Vector3()).sub(sole.ankle.getWorldPosition(point));
      runOut[side]!.push(Math.asin(forward.normalize().x));
    });
    return soles.map(height);
  });
  const outCenter = runOut.map((values) => (Math.min(...values) + Math.max(...values)) / 2);
  const lows = soles.map((_, i) => Math.min(...heights.map((row) => row[i]!)));

  const heel = new THREE.Vector3();
  const tip = new THREE.Vector3();
  const direction = new THREE.Vector3();
  const lateral = new THREE.Vector3();
  const normal = new THREE.Vector3();
  const hipPosition = new THREE.Vector3();
  const parentRotation = new THREE.Quaternion();
  const parentInverse = new THREE.Quaternion();
  const correction = new THREE.Quaternion();
  const identity = new THREE.Quaternion();
  const shoeBasis = new THREE.Matrix4();
  const targetBasis = new THREE.Matrix4();
  const flatAcross = new THREE.Vector3(1, 0, 0);
  const targetForward = new THREE.Vector3();
  const targetNormal = new THREE.Vector3();
  const ankleValues = soles.map(() => new Float32Array(times.length * 4));
  const originalAnkles = soles.map(() => new THREE.Quaternion());
  const hipValues = new Float32Array(times.length * 3);
  const center = (points: { index: number }[], result: THREE.Vector3) => {
    result.set(0, 0, 0);
    for (const { index } of points) result.add(vertex(index, point));
    return result.multiplyScalar(1 / points.length);
  };
  times.forEach((_, frame) => {
    setPose(frame);
    const contact = lows.map((low, side) => {
      if (!walking)
        return 1 - THREE.MathUtils.smoothstep(heights[frame]![side]! - low, RUN_PLANT_START, RUN_PLANT_END);
      // Keep heel strike and toe-off; flatten only the planted middle of each step.
      const phase = (times[frame]! / clip.duration - FOOTSTEP_PHASES.walk[side]! + 1) % 1;
      return THREE.MathUtils.smoothstep(phase, 0, 0.05) *
        (1 - THREE.MathUtils.smoothstep(phase, 0.34, 0.45));
    });
    soles.forEach((sole, side) => {
      originalAnkles[side]!.copy(sole.ankle.quaternion);
      direction.subVectors(center(sole.tip, tip), center(sole.heel, heel)).normalize();
      lateral.subVectors(center(sole.right, tip), center(sole.left, heel)).normalize();
      normal.crossVectors(direction, lateral).normalize();
      if (normal.y > 0) {
        if (walking) {
          // Flatten and align the planted shoe; let the authored swing bank and turn.
          lateral.crossVectors(normal, direction).normalize();
          shoeBasis.makeBasis(lateral, normal, direction).invert();
          const pitch = direction.y * (1 - contact[side]!);
          targetForward.set(0, pitch, Math.sqrt(Math.max(0, 1 - pitch * pitch)));
          targetNormal.crossVectors(targetForward, flatAcross);
          targetBasis.makeBasis(flatAcross, targetNormal, targetForward);
          correction.setFromRotationMatrix(targetBasis.multiply(shoeBasis)).slerp(identity, (1 - contact[side]!) * SWING_SHOE_FREEDOM);
        } else correction.setFromUnitVectors(normal, up).slerp(identity, 1 - contact[side]!);
        sole.parent.getWorldQuaternion(parentRotation);
        parentInverse.copy(parentRotation).invert();
        correction.premultiply(parentInverse).multiply(parentRotation);
        sole.ankle.quaternion.premultiply(correction);
      }
      if (!walking) {
        // Use lateral tilt: swing toes can point down past vertical, where yaw flips by 180°.
        sole.ankle.updateWorldMatrix(true, true);
        direction.copy(sole.toe.getWorldPosition(tip)).sub(sole.ankle.getWorldPosition(heel)).normalize();
        const swing = (1 - contact[side]!) * direction.y * 2;
        const angle = (side === 0 ? 1 : -1) * THREE.MathUtils.degToRad(4 + swing) + (runOut[side]![frame]! - outCenter[side]!) * 0.35;
        const length = Math.hypot(direction.y, direction.z);
        targetForward.set(Math.sin(angle), direction.y / length * Math.cos(angle), direction.z / length * Math.cos(angle));
        correction.setFromUnitVectors(direction, targetForward);
        sole.parent.getWorldQuaternion(parentRotation);
        correction.premultiply(parentRotation.clone().invert()).multiply(parentRotation);
        sole.ankle.quaternion.premultiply(correction);
      }
      sole.ankle.quaternion.toArray(ankleValues[side]!, frame * 4);
    });
    pose.updateMatrixWorld(true);
    const support = contact.indexOf(Math.max(...contact));
    const corrected = soles.map(height);
    let shift = corrected[support]! * contact[support]!;
    // Chặn trường hợp chân còn lại hoặc pha chuyển tiếp vẫn lún âm dưới mặt đất.
    const minAfter = Math.min(...corrected) - shift;
    if (minAfter < 0) shift += minAfter;
    hips.getWorldPosition(hipPosition).y -= shift;
    hipsParent.worldToLocal(hipPosition).toArray(hipValues, frame * 3);
    soles.forEach(({ ankle }, side) => ankle.quaternion.copy(originalAnkles[side]!));
  });
  mixer.stopAllAction();
  soles.forEach(({ track }, i) => {
    if (!track) return;
    track.times = times;
    track.values = ankleValues[i]!;
  });
  hipsTrack.times = times;
  hipsTrack.values = hipValues;
}

/** Match the planted shoe's backward travel to the controller's unchanged running speed. */
export function calibrateRunStride(clip: THREE.AnimationClip, model: THREE.Object3D) {
  const setup = prepareGroundSetup(clip, model, 30, true);
  if (!setup || setup.soles.length !== 2) return;
  const mesh = footMesh(setup.pose)!;
  const center = (side: number, phase: number) => {
    setup.mixer.setTime(phase * clip.duration);
    setup.pose.updateMatrixWorld(true);
    const points = setup.soles[side]!.points;
    let z = 0;
    for (const { index } of points) z += mesh.getVertexPosition(index, setup.point).applyMatrix4(mesh.matrixWorld).z;
    return z / points.length;
  };
  const speed = FOOTSTEP_PHASES.run.reduce((sum, contact, side) => {
    const a = center(side, (contact + 0.05) % 1);
    const b = center(side, (contact + 0.11) % 1);
    return sum + (a - b) / (0.06 * clip.duration) / 2;
  }, 0);
  setup.mixer.stopAllAction();
  if (!Number.isFinite(speed) || speed <= 0) return;
  const stretch = THREE.MathUtils.clamp(speed / WORLD_CONFIG.runSpeed, 0.5, 2);
  for (const track of clip.tracks) {
    track.times = track.times.map((time) => time * stretch);
  }
  clip.duration *= stretch;
}
