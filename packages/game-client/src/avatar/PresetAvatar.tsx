// Nhân vật mẫu Meshy (xương Mixamo): 1 mesh + 1 material, đổi màu áo/quần/tóc bằng mask (R áo, G quần, B tóc) thay cho đồ rời.
// Động tác dùng chung mọi nhân vật trong anims.glb (scripts/build-anim-library.py), nhân vật chỉ chứa mesh + xương.
import { useEffect, useLayoutEffect, useMemo } from "react";
import { useAnimations, useGLTF, useTexture } from "@react-three/drei";
import * as THREE from "three/webgpu";
import { clone } from "three/addons/utils/SkeletonUtils.js";
import { dot, mix, texture, uniform, vec3 } from "three/tsl";
import { CHARACTERS_CONFIG, presetModelUrl } from "@avoria/game-config";
import { useClipPlayback } from "../hooks/use-clip-playback";

export type PresetColors = { top: string; bottom: string; hair: string };
const HEIGHT = 1.6;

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
const ANIMATIONS_URL = "/models/characters/anims.glb";
const maskUrl = (preset: string) => presetModelUrl(preset).replace(/\.glb$/, "_mask.png");
type Play = { clip?: string; nonce?: number; timeScale?: number; onFinished?: () => void; onReady?: () => void };

export function preloadPresetAvatar(preset = CHARACTERS_CONFIG.defaultPreset) {
  // Khởi động cả ba request trước khi từng Suspense phải chờ asset trước đó.
  useGLTF.preload(presetModelUrl(preset));
  useGLTF.preload(ANIMATIONS_URL);
  if (CHARACTERS_CONFIG.presets[preset]?.recolor) useTexture.preload(maskUrl(preset));
}

export function PresetAvatar({
  preset = CHARACTERS_CONFIG.defaultPreset,
  colors,
  ...play
}: { preset?: string; colors: PresetColors } & Play) {
  // có mask (<code>_mask.png) mới đổi màu được: theo cờ recolor của nhân vật (đi kèm file, không chỉnh ở Admin)
  return CHARACTERS_CONFIG.presets[preset]?.recolor ? (
    <MaskedPreset preset={preset} colors={colors} {...play} />
  ) : (
    <Preset preset={preset} {...play} />
  );
}

function MaskedPreset({
  preset,
  colors,
  ...play
}: { preset: string; colors: PresetColors } & Play) {
  const mask = useTexture(maskUrl(preset));
  return <Preset preset={preset} mask={mask} colors={colors} {...play} />;
}

function Preset({
  preset,
  clip = "idle",
  nonce,
  timeScale,
  onFinished,
  onReady,
  mask,
  colors,
}: { preset: string; mask?: THREE.Texture; colors?: PresetColors } & Play) {
  const { scene } = useGLTF(presetModelUrl(preset));
  const { animations } = useGLTF(ANIMATIONS_URL);
  const model = useMemo(() => clone(scene), [scene]);
  const u = useMemo(
    () => ({
      top: uniform(new THREE.Color()),
      bottom: uniform(new THREE.Color()),
      hair: uniform(new THREE.Color()),
      avg: uniform(new THREE.Vector3(0.2, 0.2, 0.2)),
    }),
    [],
  );

  useMemo(() => {
    model.traverse((o) => void ((o as THREE.Mesh).isMesh && (o.castShadow = true)));
    if (!mask) return;
    // mask là dữ liệu, không phải màu: đọc tuyến tính, cùng UV (glTF không lật Y)
    mask.colorSpace = THREE.NoColorSpace;
    mask.flipY = false;
    model.traverse((o) => {
      const m = o as THREE.SkinnedMesh;
      if (!m.isMesh) return;
      // giữ material gốc: React dev chạy useMemo 2 lần, lần sau m.material đã là bản node không có map
      const src = (m.userData.src ??= m.material) as THREE.MeshStandardMaterial;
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
    });
  }, [model, mask, u]);

  useMemo(() => {
    // phóng theo chiều cao bbox để khớp chuẩn HEIGHT bất kể đơn vị gốc từ Meshy
    model.scale.setScalar(1);
    model.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(model);
    const h = box.max.y - box.min.y;
    if (h > 0.1) model.scale.setScalar(HEIGHT / h);
  }, [model]);

  useEffect(() => {
    if (!colors) return;
    u.top.value.set(colors.top);
    u.bottom.value.set(colors.bottom);
    u.hair.value.set(colors.hair);
  }, [colors, u]);

  // Gắn động tác thẳng: nhân vật Meshy cùng mẫu xương Mixamo có trục xương gần nhau. Đã thử bù theo tư thế gốc từng xương
  // nhưng trục ngón/cổ tay lệch làm bàn tay vặn — gắn thẳng đẹp hơn (đã render kiểm Nam 2, Nữ 2)
  const clips = useMemo(() => {
    return animations.map((a) => {
      const c = a.clone();
      // bỏ kênh ngón tay: ngón mỗi nhân vật Meshy trục lệch tới ~17°, áp clip của người khác ra ngón rối → ngón giữ tư thế thả lỏng
      c.tracks = c.tracks.filter((t) => !/Hand(Thumb|Index|Middle|Ring|Pinky)/.test(t.name));
      for (const t of c.tracks) {
        // khoá hông theo mặt phẳng ngang: clip có dời gốc, game tự di chuyển nhân vật
        if (!t.name.endsWith("Hips.position")) continue;
        const v = t.values;
        for (let i = 0; i < v.length; i += 3) {
          v[i] = v[0]!;
          v[i + 2] = v[2]!;
        }
      }
      return c;
    });
  }, [animations]);
  const { actions, mixer } = useAnimations(clips, model);
  useClipPlayback(model, actions, mixer, clip, nonce, onFinished, timeScale);
  useLayoutEffect(() => onReady?.(), [model, onReady]);

  return <primitive object={model} />;
}
