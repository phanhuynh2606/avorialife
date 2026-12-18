import {
  useEffect,
  useRef,
  type Dispatch,
  type RefObject,
  type SetStateAction,
} from "react";
import * as THREE from "three/webgpu";
import type { AvatarClip } from "../avatar/constants";
import type { GameBridge } from "../bridge";
import { FARM } from "../farm";
import { findPath, lineClear, treeXZ } from "../player-walk";

export function usePlayerWalkAction(
  bridge: GameBridge | undefined,
  pos: THREE.Vector3,
  target: RefObject<THREE.Vector3 | null>,
  okRef: RefObject<(x: number, z: number) => boolean>,
  faceTo: RefObject<[number, number] | null>,
  setOneShot: Dispatch<SetStateAction<{ clip: AvatarClip; n: number } | null>>,
) {
  // Lệnh đi-tới-rồi-làm đang chạy: goal là điểm đứng cạnh ô/cây, face là chỗ quay mặt khi tới
  const walk = useRef<{
    id: number;
    goal: THREE.Vector3;
    face: [number, number];
    clip?: AvatarClip;
    route: THREE.Vector3[];
    cur: THREE.Vector3 | null;
  } | null>(null);
  // target hiện tại là điểm đang đi tới của lệnh đi-tới-rồi-làm (bấm phím/bấm chỗ khác sẽ thay target → không còn)
  const onRoute = (w: { cur: THREE.Vector3 | null }) =>
    !!target.current && target.current === w.cur;
  const arrived = useRef(false); // chỉ true khi chạm đích thật (không phải bị phím/bấm chỗ khác thay target)
  const stuckFor = useRef(0); // giây đi mà không nhích: kẹt rào/vật cản thì huỷ
  const finishWalk = (ok: boolean) => {
    const w = walk.current;
    if (!w) return;
    walk.current = null;
    bridge?.emit({ type: "walkDone", id: w.id, ok });
    if (!ok) return;
    faceTo.current = w.face;
    const clip = w.clip;
    if (clip) setOneShot((o) => ({ clip, n: (o?.n ?? 0) + 1 }));
  };
  useEffect(
    () =>
      bridge?.onCommand((c) => {
        if (c.type !== "walkTo") return;
        const p = c.tree
          ? treeXZ(c.tree)
          : c.plotIndex != null
            ? FARM.plots[c.plotIndex]
            : undefined;
        if (!p)
          return void bridge.emit({ type: "walkDone", id: c.id, ok: true });
        if (walk.current) finishWalk(false); // lệnh mới thay lệnh cũ
        target.current = null; // dừng bước cũ trước khi tính đường mới
        const ok = okRef.current; // va chạm theo cấp nhà hiện tại (listener chỉ đăng ký 1 lần)
        // ô trống bước lên cách tâm 0,25 m; ô có cây lớn chắn giữa ô thì lùi ra mép ô 0,56 m; cây khế đứng ngoài tán 1,4 m
        const d = Math.hypot(pos.x - p[0], pos.z - p[1]) || 1;
        const ring = (r: number) => [
          new THREE.Vector3(p[0] + ((pos.x - p[0]) / d) * r, 0, p[1] + ((pos.z - p[1]) / d) * r),
          ...Array.from(
            { length: 12 },
            (_, k) => new THREE.Vector3(p[0] + Math.cos((k * Math.PI) / 6) * r, 0, p[1] + Math.sin((k * Math.PI) / 6) * r),
          ).sort((a, b) => a.distanceTo(pos) - b.distanceTo(pos)),
        ].filter((v) => ok(v.x, v.z));
        const baseReach = c.tree ? 1.4 : 0.25;
        let reach = baseReach;
        let cands = ring(reach);
        if (!c.tree && !cands.length) {
          reach = 0.56;
          cands = ring(reach);
        }
        const front = cands[0] ?? new THREE.Vector3(p[0] + ((pos.x - p[0]) / d) * reach, 0, p[1] + ((pos.z - p[1]) / d) * reach);
        // đứng sẵn cạnh ô/cây mà không cách rào thì làm luôn (bỏ đoạn cuối chứa chính thân cây trên ô)
        const near =
          d <= reach + (c.tree ? 0.5 : 0.25) &&
          lineClear(pos, new THREE.Vector3(p[0], 0, p[1]), ok, c.tree ? reach * 0.6 : Math.max(0.55, reach));
        let goal = front,
          route: THREE.Vector3[] | null = null;
        if (!near)
          for (const v of cands)
            if ((route = findPath(pos, v, ok))) {
              goal = v;
              break;
            }
        walk.current = {
          id: c.id,
          goal,
          face: [p[0], p[1]],
          clip: c.clip,
          route: route ?? [],
          cur: null,
        };
        if (!near && !route) return void finishWalk(false); // không có đường tới
        if (near) {
          target.current = null; // đứng sẵn cạnh: dừng bước cũ rồi làm luôn
          finishWalk(true);
        } else {
          arrived.current = false;
          stuckFor.current = 0;
          walk.current.cur = walk.current.route.shift() ?? goal;
          target.current = walk.current.cur;
        }
      }),
    [bridge],
  );
  useEffect(
    () =>
      bridge?.onCommand((c) => {
        if (c.type !== "playClip") return;
        const p = c.plotIndex != null ? FARM.plots[c.plotIndex] : undefined;
        faceTo.current = c.tree ? [...treeXZ(c.tree)] : p ? [p[0], p[1]] : null;
        setOneShot((o) => ({ clip: c.clip, n: (o?.n ?? 0) + 1 }));
      }),
    [bridge],
  );
  return { walk, onRoute, arrived, stuckFor, finishWalk };
}
