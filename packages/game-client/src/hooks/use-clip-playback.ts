// Phát động tác cho nhân vật xương Mixamo + gắn dụng cụ vào tay theo động tác (PresetAvatar dùng).
import { useEffect, useRef, type RefObject } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three/webgpu";
import { crossedFootstepPhase, FOOTSTEP_PHASES } from "@avoria/game-config";
import { buildToolGroup, type ToolId } from "../tools";
import { BENCH_CLIP, FOOT_CLIP, isMountClip } from "../avatar/constants";
import { matchGaitPhase } from "../avatar/gait-phase";

type HandBone = "mixamorigRightHand" | "mixamorigLeftHand";
const HANDS: HandBone[] = ["mixamorigRightHand", "mixamorigLeftHand"];

const UP = new THREE.Vector3(0, 1, 0);
const _pR = new THREE.Vector3();
const _pL = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _x = new THREE.Vector3();
const _y = new THREE.Vector3();
const _z = new THREE.Vector3();
const _mat = new THREE.Matrix4();

const CLIP_TOOLS: Partial<Record<string, { id: ToolId; hand?: HandBone; pos: [number, number, number]; rot: [number, number, number]; scale?: number }>> = {
  watering: { id: "tool_watering_can", pos: [0, 0.34, 0.02], rot: [Math.PI + 0.45, 0, 0], scale: 0.85 },
  pick_fruit: { id: "item_harvest_basket", hand: "mixamorigLeftHand", pos: [-0.02, 0.38, 0.02], rot: [Math.PI, 0, 0], scale: 0.8 },
  hai_khe: { id: "item_harvest_basket", hand: "mixamorigLeftHand", pos: [-0.02, 0.40, 0.02], rot: [Math.PI, 0, 0], scale: 0.8 },
};

const LOOPS = new Set<string>(["idle", "walk", "run", "driving", BENCH_CLIP.REST]);
// Chân trái vừa chạm đất ở cuối clip nhảy, trùng với đầu pha chống của vòng chạy.
const RUN_LANDING_PHASE = FOOTSTEP_PHASES.run[0];

/** Phát động tác (lặp/1 lần rồi gọi onFinished) + gắn dụng cụ vào tay theo động tác. */
export function useClipPlayback(scene: THREE.Object3D, actions: Record<string, THREE.AnimationAction | null>, mixer: THREE.AnimationMixer, clip: string, nonce: number | undefined, onFinished: (() => void) | undefined, timeScale = 1, progress?: RefObject<number>, onFootstep?: () => void) {
  const done = useRef(onFinished);
  done.current = onFinished;
  const previousClip = useRef(clip);
  const previousPhase = useRef(0);
  useEffect(() => {
    // Gắn dụng cụ tương ứng vào xương tay phải/trái theo từng động tác (chỉ hiện khi đang làm động tác)
    const spec = CLIP_TOOLS[clip];
    const targetHand = spec?.hand ?? "mixamorigRightHand";
    for (const handName of HANDS) {
      const hand = scene.getObjectByName(handName);
      if (!hand) continue;
      let holder = hand.getObjectByName("toolHolder") as THREE.Group | undefined;
      if (!holder) {
        if (!spec || handName !== targetHand) continue;
        holder = new THREE.Group();
        holder.name = "toolHolder";
        // Bù scale của xương Mixamo (thường theo cm) để dụng cụ dựng theo mét giữ đúng kích thước thật
        hand.updateMatrixWorld(true);
        const ws = new THREE.Vector3();
        hand.getWorldScale(ws);
        holder.scale.setScalar(1 / Math.max(ws.x, 1e-4));
        hand.add(holder);
      }
      for (const child of holder.children) child.visible = false;
      if (!spec || handName !== targetHand) continue;
      let mesh = holder.getObjectByName(spec.id);
      if (!mesh) {
        mesh = buildToolGroup(spec.id).group;
        mesh.name = spec.id;
        holder.add(mesh);
      }
      mesh.position.set(...spec.pos);
      mesh.rotation.set(...spec.rot);
      mesh.scale.setScalar(spec.scale ?? 1);
      mesh.visible = true;
    }
    // Xẻng xúc 2 tay: gắn thẳng lên scene để useFrame căn nối từ tay phải → tay trái mỗi khung hình
    let shovel = scene.getObjectByName("twoHand_tool_shovel");
    if (clip === "digging" && !shovel) {
      shovel = buildToolGroup("tool_shovel").group;
      shovel.name = "twoHand_tool_shovel";
      scene.add(shovel);
    }
    if (shovel) shovel.visible = clip === "digging";
  }, [scene, clip]);

  useFrame(() => {
    if (progress || (onFootstep && (clip === "walk" || clip === "run"))) {
      const action = actions[clip];
      if (action) {
        const phase = THREE.MathUtils.clamp(action.time / action.getClip().duration, 0, 1);
        if (progress) progress.current = phase;
        if (onFootstep && crossedFootstepPhase(clip, previousPhase.current, phase)) onFootstep();
        previousPhase.current = phase;
      }
    }
    if (clip !== "digging") return;
    const shovel = scene.getObjectByName("twoHand_tool_shovel");
    const handR = scene.getObjectByName("mixamorigRightHandMiddle1") ?? scene.getObjectByName("mixamorigRightHand");
    const handL = scene.getObjectByName("mixamorigLeftHandMiddle1") ?? scene.getObjectByName("mixamorigLeftHand");
    if (!shovel || !handR || !handL) return;
    scene.updateMatrixWorld(true);
    handR.getWorldPosition(_pR);
    handL.getWorldPosition(_pL);
    scene.worldToLocal(_pR);
    scene.worldToLocal(_pL);
    // Quy đổi sang đơn vị mét trong local space của scene (bù scene.scale) để đẩy khớp lòng bàn tay
    const u = 1 / Math.max(scene.scale.x, 1e-4);
    _pR.z += 0.06 * u;
    _pL.z += 0.07 * u;
    _pL.y -= 0.04 * u;
    _dir.subVectors(_pL, _pR);
    if (_dir.lengthSq() < 1e-6) return;
    _dir.normalize();
    const s = 1.05 * u;
    shovel.scale.setScalar(s);
    // Khóa mặt lõm (+Z của xẻng) luôn hướng lên trên để đúng dáng xúc đất
    _y.copy(_dir).negate();
    _x.crossVectors(UP, _y).normalize();
    _z.crossVectors(_x, _y).normalize();
    shovel.quaternion.setFromRotationMatrix(_mat.makeBasis(_x, _y, _z));
    shovel.position.copy(_pR).addScaledVector(_dir, 0.93 * s);
  });

  useEffect(() => {
    const a = actions[clip];
    const from = previousClip.current;
    const bicycleBoundary = isMountClip(clip) || isMountClip(from);
    const phase = from === FOOT_CLIP.RUN_JUMP && clip === "run" ? RUN_LANDING_PHASE
      : a ? matchGaitPhase(scene, a.getClip(), from) : 0;
    previousClip.current = clip;
    previousPhase.current = phase;
    // Dừng hẳn các clip đã mờ hết để mixer không cập nhật vô ích
    for (const x of Object.values(actions)) {
      if (x && x !== a && (bicycleBoundary || x.getEffectiveWeight() === 0)) x.stop();
    }
    if (!a) return;
    const once = !LOOPS.has(clip);
    a.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat, once ? 1 : Infinity);
    a.clampWhenFinished = once;
    a.reset();
    a.time = a.getClip().duration * phase;
    if (!bicycleBoundary) a.fadeIn(0.2);
    a.play();
    const fin = (e: { action: THREE.AnimationAction }) => void (e.action === a && done.current?.());
    mixer.addEventListener("finished", fin);
    return () => {
      mixer.removeEventListener("finished", fin);
      // The controller changes the avatar's origin at a bicycle clip boundary.
      if (isMountClip(clip)) a.stop();
      else a.fadeOut(0.2);
    };
  }, [actions, mixer, clip, nonce]);
  useEffect(() => {
    const a = actions[clip];
    if (a) a.timeScale = timeScale;
  }, [actions, clip, timeScale]);
}
