// Đồ trang trí trong vườn (PD-41 lưới 1 m): GLB và icon dùng chung mã vật phẩm trong game-config.
import { Suspense, useEffect, useMemo, useState } from "react";
import { useFrame, type ThreeEvent } from "@react-three/fiber";
import { useGLTF } from "@react-three/drei";
import * as THREE from "three/webgpu";
import { DECOR_CONFIG, decorPlaceError, decorRect, type DecorRect } from "@avoria/game-config";
import type { DecorView, GameBridge } from "./bridge";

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

interface GlbPropProps {
  code: string;
  castShadow: boolean;
  animate: boolean;
  night: number;
}

function GlbProp({ code, castShadow, animate, night }: GlbPropProps) {
  const { scene } = useGLTF(`/models/decor/${code}.glb`);
  const { obj, rotor, swing, water, glow, foam, peck, flies } = useMemo(() => {
    const obj = scene.clone(true);
    let glow: THREE.MeshStandardMaterial | undefined;
    obj.traverse((mesh) => {
      if (!(mesh instanceof THREE.Mesh)) return;
      mesh.castShadow = castShadow;
      mesh.receiveShadow = true;
      // Chỉ tách vật liệu chao đèn để ánh sáng không lan sang cả mô hình.
      if (mesh.name === "Glow" && mesh.material instanceof THREE.MeshStandardMaterial) {
        glow = mesh.material.clone();
        glow.emissive.set("#ff982e");
        mesh.material = glow;
      }
    });
    const flies = obj.getObjectByName("Flies");
    // Dùng chung ánh sáng chao đèn, không thêm point light cho từng đom đóm.
    flies?.traverse((mesh) => {
      if (mesh instanceof THREE.Mesh && glow) {
        mesh.material = glow;
        mesh.castShadow = false;
      }
    });
    return {
      flies, foam: obj.getObjectByName("Foam"), peck: obj.getObjectByName("Peck"),
      obj, glow, rotor: obj.getObjectByName("Rotor"),
      swing: obj.getObjectByName("Swing"), water: obj.getObjectByName("Water"),
    };
  }, [scene, castShadow]);

  useEffect(() => () => glow?.dispose(), [glow]);
  useEffect(() => {
    if (glow) glow.emissiveIntensity = night * 1.8;
    if (flies) flies.visible = animate && night > 0.5;
  }, [glow, flies, animate, night]);
  useFrame(({ clock }) => {
    if (!animate) return;
    const time = clock.elapsedTime;
    if (rotor) rotor.rotation.z = time * 0.65;
    if (swing) swing.rotation.x = Math.sin(time * 1.65) * 0.085;
    if (water) water.rotation.y = time * 0.16;
    if (foam) foam.position.y = -((time * 0.32) % 0.08);
    if (peck) peck.rotation.x = 1.25 * Math.max(0, Math.sin(time * 4)) ** 4;
    if (flies?.visible) {
      flies.rotation.y = time * 0.7;
      flies.position.y = Math.sin(time * 2) * 0.07;
    }
  });
  return <primitive object={obj} />;
}

function Piece({
  id,
  code,
  rect,
  rot = 0,
  ghost,
  bad,
  animate = true,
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
  animate?: boolean;
  castShadow?: boolean;
  night?: number;
  onClick?: (e: ThreeEvent<MouseEvent>) => void;
}) {
  const [x0, z0, x1, z1] = rect;
  const cx = (x0 + x1) / 2;
  const cz = (z0 + z1) / 2;
  const trackCollisionMesh = (node: THREE.Object3D | null) => {
    if (!id) return;
    if (node) decorMeshes.set(id, node);
    else decorMeshes.delete(id);
  };
  if (ghost) {
    return (
      <mesh ref={trackCollisionMesh} position={[cx, 0.3, cz]} onClick={onClick}>
        <boxGeometry args={[x1 - x0 - 0.15, 0.6, z1 - z0 - 0.15]} />
        <meshStandardMaterial
          color={bad ? "#d9534f" : "#6fcf73"}
          transparent
          opacity={0.55}
        />
      </mesh>
    );
  }
  return (
    <group ref={trackCollisionMesh} position={[cx, 0, cz]} rotation-y={-(rot * Math.PI) / 2} onClick={onClick}>
      <Suspense fallback={null}>
        <GlbProp code={code} castShadow={castShadow} animate={animate} night={night} />
      </Suspense>
    </group>
  );
}

export function DecorLayer({
  bridge,
  animate = true,
  castShadow = true,
  night = 0,
}: {
  bridge: GameBridge;
  animate?: boolean;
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
    () => items.filter((d) => Object.hasOwn(DECOR_CONFIG.items, d.itemCode)).map((d) => ({ d, r: decorRect(DECOR_CONFIG.items[d.itemCode]!, d.x, d.z, d.rot) })),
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
          animate={animate}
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
