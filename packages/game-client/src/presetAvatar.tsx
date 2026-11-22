// Nhân vật mẫu Meshy (xương Mixamo): 1 mesh + 1 material, đổi màu áo/quần/tóc bằng mask (R áo, G quần, B tóc) thay cho đồ rời.
// Động tác dùng chung mọi nhân vật trong anims.glb (scripts/build-anim-library.py), nhân vật chỉ chứa mesh + xương.
import { useEffect, useMemo } from "react";
import { useAnimations, useGLTF, useTexture } from "@react-three/drei";
import * as THREE from "three/webgpu";
import { clone } from "three/addons/utils/SkeletonUtils.js";
import { dot, float, mix, texture, uniform, vec3 } from "three/tsl";

export type PresetColors = { top: string; bottom: string; hair: string };
const HEIGHT = 1.6;
const DIR = "/models/characters";
/** Nhân vật đã có mask đổi màu; chưa có thì giữ màu gốc. */
const HAS_MASK = new Set<string>([]);

export function PresetAvatar({ preset = "male_02", colors, clip = "idle" }: { preset?: string; colors: PresetColors; clip?: string }) {
  return HAS_MASK.has(preset) ? <MaskedPreset preset={preset} colors={colors} clip={clip} /> : <Preset preset={preset} clip={clip} />;
}

function MaskedPreset({ preset, colors, clip }: { preset: string; colors: PresetColors; clip: string }) {
  const mask = useTexture(`${DIR}/${preset}_mask.png`);
  return <Preset preset={preset} clip={clip} mask={mask} colors={colors} />;
}

function Preset({ preset, clip, mask, colors }: { preset: string; clip: string; mask?: THREE.Texture; colors?: PresetColors }) {
  const { scene } = useGLTF(`${DIR}/${preset}.glb`);
  const { animations } = useGLTF(`${DIR}/anims.glb`);
  const model = useMemo(() => clone(scene), [scene]);
  const u = useMemo(() => ({ top: uniform(new THREE.Color()), bottom: uniform(new THREE.Color()), hair: uniform(new THREE.Color()) }), []);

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
      // giữ nếp vải/bóng của ảnh gốc: nhân độ sáng gốc với màu chọn (nhân thẳng màu gốc ra màu bẩn)
      const shade = dot(base, vec3(0.2126, 0.7152, 0.0722)).mul(1.8).min(float(1.25));
      let c = mix(base, u.top.mul(shade), k.r);
      c = mix(c, u.bottom.mul(shade), k.g);
      c = mix(c, u.hair.mul(shade), k.b);
      mat.colorNode = c;
      m.material = mat;
    });
  }, [model, mask, u]);

  useMemo(() => {
    // phóng theo chiều cao bbox: rig Meshy đặt tên xương không đồng nhất nên không đo theo xương đầu
    model.scale.setScalar(1);
    const h = new THREE.Box3().setFromObject(model).getSize(new THREE.Vector3()).y;
    if (h > 0.1) model.scale.setScalar(HEIGHT / h);
  }, [model]);

  useEffect(() => {
    if (!colors) return;
    u.top.value.set(colors.top);
    u.bottom.value.set(colors.bottom);
    u.hair.value.set(colors.hair);
  }, [colors, u]);

  // khoá hông theo mặt phẳng ngang: clip Meshy/Mixamo có dời gốc, game tự di chuyển nhân vật
  const clips = useMemo(
    () =>
      animations.map((a) => {
        const c = a.clone();
        for (const t of c.tracks) {
          if (!t.name.endsWith("Hips.position")) continue;
          const v = t.values;
          for (let i = 0; i < v.length; i += 3) {
            v[i] = v[0]!;
            v[i + 2] = v[2]!;
          }
        }
        return c;
      }),
    [animations],
  );
  const { actions } = useAnimations(clips, model);
  useEffect(() => {
    const a = actions[clip] ?? Object.values(actions)[0];
    a?.reset().fadeIn(0.2).play();
    return () => void a?.fadeOut(0.2);
  }, [clip, actions]);

  return <primitive object={model} />;
}
