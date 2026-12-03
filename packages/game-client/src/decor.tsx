// Đồ trang trí trong vườn (PD-41 lưới 1 m): dựng mô hình thật theo `DecorItem.visual` trong game-config.
import { Suspense, useEffect, useMemo, useState } from "react";
import type { ThreeEvent } from "@react-three/fiber";
import { useGLTF } from "@react-three/drei";
import * as THREE from "three/webgpu";
import { DECOR_CONFIG, decorPlaceError, decorRect, type DecorRect, type DecorVisual } from "@avoria/game-config";
import type { DecorView, GameBridge } from "./bridge";
import { E, makeKit } from "./kit";
import { Tree } from "./trees";

/** Chân các món đã đặt cho va chạm người chơi (player.tsx đọc mỗi bước); DecorLayer ghi lại khi danh sách đổi. */
export const DECOR_BLOCKS: { id: string; rect: DecorRect }[] = [];
const decorMeshes = new Map<string, THREE.Object3D>();

export function decorObstacleHeight(id: string) {
  const object = decorMeshes.get(id);
  if (!object) return Infinity;
  const box = new THREE.Box3().setFromObject(object);
  return box.isEmpty() ? Infinity : box.max.y;
}

type Edit = { itemCode: string; rot: number; id?: string } | null;

const PROP_COLORS = {
  wood: "#9a5d2e",
  woodLight: "#c48446",
  clay: "#9e4d30",
  clayDark: "#6e331f",
  tea: "#5e7a34",
} as const;

type PropGeoList = readonly (readonly [string, THREE.BufferGeometry])[];

let stoolCache: PropGeoList | null = null;
function stoolGeos(): PropGeoList {
  if (stoolCache) return stoolCache;
  const { add, box, finish } = makeKit(PROP_COLORS, 41);
  // Ghế đẩu câu cá gỗ thấp: mặt ván 0,48 × 0,34 m, 4 chân hơi choãi + giằng ngang
  add("woodLight", box(0.48, 0.055, 0.34), [0, 0.42, 0], E(0, 0, 0), 0.06);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      add("wood", box(0.05, 0.41, 0.05), [sx * 0.17, 0.2, sz * 0.11], E(sz * 0.08, 0, -sx * 0.08), 0.08);
    }
    add("wood", box(0.035, 0.035, 0.22), [sx * 0.18, 0.14, 0], E(0, 0, 0), 0.06);
  }
  add("wood", box(0.36, 0.035, 0.035), [0, 0.14, 0], E(0, 0, 0), 0.06);
  stoolCache = finish();
  return stoolCache;
}

let teaCache: PropGeoList | null = null;
function teaSetGeos(): PropGeoList {
  if (teaCache) return teaCache;
  const { add, box, finish } = makeKit(PROP_COLORS, 47);
  // Bàn trà thấp 0,72 × 0,52 m + khay gỗ + ấm đất nung + 3 chén nhỏ
  add("woodLight", box(0.72, 0.05, 0.52), [0, 0.36, 0], E(0, 0, 0), 0.05);
  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) add("wood", box(0.055, 0.35, 0.055), [sx * 0.3, 0.175, sz * 0.2], E(0, 0, 0), 0.06);
  add("wood", box(0.46, 0.025, 0.32), [0, 0.398, 0], E(0, 0, 0), 0.04);
  add("clay", new THREE.SphereGeometry(0.095, 10, 8).scale(1.1, 0.78, 1.1), [-0.07, 0.47, -0.02], E(0, 0, 0), 0.04);
  add("clayDark", new THREE.CylinderGeometry(0.04, 0.045, 0.03, 10), [-0.07, 0.545, -0.02], E(0, 0, 0), 0.03);
  add("clay", new THREE.CylinderGeometry(0.015, 0.022, 0.1, 6), [0.02, 0.48, -0.02], E(0, 0, -0.9), 0.04);
  for (const [cx, cz] of [[0.1, 0.05], [0.16, -0.04], [0.04, 0.09]] as const) {
    add("clay", new THREE.CylinderGeometry(0.032, 0.024, 0.045, 8), [cx, 0.432, cz], E(0, 0, 0), 0.04);
    add("tea", new THREE.CircleGeometry(0.026, 8).rotateX(-Math.PI / 2), [cx, 0.453, cz], E(0, 0, 0), 0.02);
  }
  teaCache = finish();
  return teaCache;
}

/** Tải và nhân bản GLB nhẹ cho đồ trang trí, căn đáy chạm y = 0 và áp dụng castShadow theo mức đồ họa. */
function GlbProp({
  path,
  rotY = 0,
  post = false,
  castShadow,
  night,
}: {
  path: string;
  rotY?: number;
  post?: boolean;
  castShadow: boolean;
  night: number;
}) {
  const { scene } = useGLTF(path);
  const obj = useMemo(() => {
    const clone = scene.clone(true);
    clone.traverse((child) => {
      const mesh = child as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.castShadow = castShadow;
      mesh.receiveShadow = true;
    });
    return clone;
  }, [scene, castShadow]);
  const glow = post ? Math.max(0, (night - 0.15) / 0.5) : 0;
  return (
    <group rotation-y={rotY}>
      {post ? (
        <>
          {/* Cột gỗ treo đèn lồng cao 1,45 m trong sân */}
          <mesh position={[-0.18, 0.72, 0]} castShadow={castShadow} receiveShadow>
            <boxGeometry args={[0.07, 1.44, 0.07]} />
            <meshStandardMaterial color="#7a4a24" roughness={0.9} />
          </mesh>
          <mesh position={[0, 1.4, 0]} castShadow={castShadow} receiveShadow>
            <boxGeometry args={[0.42, 0.06, 0.06]} />
            <meshStandardMaterial color="#8f5a30" roughness={0.85} />
          </mesh>
          <primitive object={obj} position={[0.12, 0.86, 0]} />
          {glow > 0.05 && <pointLight position={[0.12, 1.05, 0]} color="#ffbe78" intensity={glow * 18} distance={5} decay={2} />}
        </>
      ) : (
        <primitive object={obj} />
      )}
    </group>
  );
}

function ProceduralProp({ geos, castShadow }: { geos: PropGeoList; castShadow: boolean }) {
  return (
    <group>
      {geos.map(([part, geo]) => (
        <mesh key={part} geometry={geo} dispose={null} castShadow={castShadow} receiveShadow>
          <meshStandardMaterial vertexColors roughness={0.88} />
        </mesh>
      ))}
    </group>
  );
}

function DecorVisualMesh({ visual, castShadow, night }: { visual: DecorVisual; castShadow: boolean; night: number }) {
  if (visual.kind === "glb") {
    return (
      <Suspense fallback={null}>
        <GlbProp path={visual.path} rotY={visual.rotY} post={visual.post} castShadow={castShadow} night={night} />
      </Suspense>
    );
  }
  if (visual.kind === "tree") return <Tree kind={visual.tree} scale={0.68} />;
  if (visual.kind === "stool") return <ProceduralProp geos={stoolGeos()} castShadow={castShadow} />;
  return <ProceduralProp geos={teaSetGeos()} castShadow={castShadow} />;
}

function Piece({
  id,
  code,
  rect,
  rot = 0,
  ghost,
  bad,
  castShadow = true,
  night = 0,
  onClick,
}: {
  id?: string;
  code: string;
  rect: DecorRect;
  rot?: number;
  ghost?: boolean;
  bad?: boolean;
  castShadow?: boolean;
  night?: number;
  onClick?: (e: ThreeEvent<MouseEvent>) => void;
}) {
  const item = DECOR_CONFIG.items[code];
  const [x0, z0, x1, z1] = rect;
  const cx = (x0 + x1) / 2;
  const cz = (z0 + z1) / 2;
  const trackCollisionMesh = (node: THREE.Object3D | null) => {
    if (!id) return;
    if (node) decorMeshes.set(id, node);
    else decorMeshes.delete(id);
  };
  if (ghost || !item?.visual) {
    return (
      <mesh ref={trackCollisionMesh} position={[cx, 0.3, cz]} castShadow={!ghost && castShadow} onClick={onClick}>
        <boxGeometry args={[x1 - x0 - 0.15, 0.6, z1 - z0 - 0.15]} />
        <meshStandardMaterial
          color={ghost ? (bad ? "#d9534f" : "#6fcf73") : (item?.color ?? "#999")}
          transparent={ghost}
          opacity={ghost ? 0.55 : 1}
        />
      </mesh>
    );
  }
  return (
    <group ref={trackCollisionMesh} position={[cx, 0, cz]} rotation-y={-(rot * Math.PI) / 2} onClick={onClick}>
      <DecorVisualMesh visual={item.visual} castShadow={castShadow} night={night} />
    </group>
  );
}

export function DecorLayer({
  bridge,
  castShadow = true,
  night = 0,
}: {
  bridge: GameBridge;
  castShadow?: boolean;
  night?: number;
}) {
  const [items, setItems] = useState<DecorView[]>([]);
  const [edit, setEdit] = useState<Edit>(null);
  const [hover, setHover] = useState<[number, number] | null>(null);
  useEffect(
    () =>
      bridge.onCommand((cmd) => {
        if (cmd.type !== "setDecor") return;
        setItems(cmd.items);
        setEdit(cmd.edit);
        if (!cmd.edit) setHover(null);
      }),
    [bridge],
  );
  const rects = useMemo(
    () => items.filter((d) => DECOR_CONFIG.items[d.itemCode]).map((d) => ({ d, r: decorRect(DECOR_CONFIG.items[d.itemCode]!, d.x, d.z, d.rot) })),
    [items],
  );
  useEffect(() => {
    DECOR_BLOCKS.length = 0;
    for (const { d, r } of rects)
      DECOR_BLOCKS.push({ id: d.id, rect: [r[0] + 0.075, r[1] + 0.075, r[2] - 0.075, r[3] - 0.075] });
    return () => { DECOR_BLOCKS.length = 0; };
  }, [rects]);
  // Ô đặt được: 1 tấm mờ mỗi vùng, viền lưới bằng gridHelper cỡ vùng
  const zones = useMemo(
    () =>
      DECOR_CONFIG.zones.map(([x0, z0, x1, z1]) => {
        const w = x1 - x0,
          d = z1 - z0,
          pts: number[] = [];
        for (let i = 0; i <= w; i++) pts.push(i - w / 2, 0, -d / 2, i - w / 2, 0, d / 2);
        for (let j = 0; j <= d; j++) pts.push(-w / 2, 0, j - d / 2, w / 2, 0, j - d / 2);
        const lines = new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
        return { cx: (x0 + x1) / 2, cz: (z0 + z1) / 2, w, d, lines };
      }),
    [],
  );

  const item = edit ? DECOR_CONFIG.items[edit.itemCode] : undefined;
  // góc ô sao cho món nằm giữa con trỏ
  const corner = (p: THREE.Vector3): [number, number] => {
    const r = item ? decorRect(item, 0, 0, edit!.rot) : [0, 0, 1, 1];
    return [Math.round(p.x - r[2]! / 2), Math.round(p.z - r[3]! / 2)];
  };
  const ghost = item && hover ? decorRect(item, hover[0], hover[1], edit!.rot) : null;
  const bad = ghost ? decorPlaceError(ghost, rects.filter((o) => o.d.id !== edit?.id).map((o) => o.r)) !== null : false;

  return (
    <>
      {rects.map(({ d, r }) => (
        <Piece
          key={d.id}
          id={d.id}
          code={d.itemCode}
          rect={r}
          rot={d.rot}
          castShadow={castShadow}
          night={night}
          onClick={(e) => {
            e.stopPropagation();
            bridge.emit({ type: "decorSelect", id: d.id });
          }}
        />
      ))}
      {edit && (
        <>
          {zones.map((z, i) => (
            <group key={i} position={[z.cx, 0.03, z.cz]}>
              <mesh
                rotation-x={-Math.PI / 2}
                onPointerMove={(e) => setHover(corner(e.point))}
                onClick={(e) => {
                  e.stopPropagation();
                  const [x, zz] = corner(e.point);
                  bridge.emit({ type: "decorPick", x, z: zz });
                }}
              >
                <planeGeometry args={[z.w, z.d]} />
                <meshBasicMaterial color="#fff6c8" transparent opacity={0.25} depthWrite={false} />
              </mesh>
              {/* lưới dùng lại giữa các lần bật chế độ trang trí: không để R3F huỷ khi gỡ (lần sau vẽ buffer đã huỷ → lỗi WebGPU) */}
              <lineSegments geometry={z.lines} dispose={null}>
                <lineBasicMaterial color="#ffffff" transparent opacity={0.6} />
              </lineSegments>
            </group>
          ))}
          {ghost && <Piece code={edit.itemCode} rect={ghost} rot={edit.rot} ghost bad={bad} />}
        </>
      )}
    </>
  );
}
