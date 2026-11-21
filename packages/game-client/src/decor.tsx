// Đồ trang trí trong vườn (PD-41 lưới 1 m). Mô hình thật chưa có: vẽ khối giữ chỗ theo màu config.
import { useEffect, useMemo, useState } from "react";
import type { ThreeEvent } from "@react-three/fiber";
import * as THREE from "three";
import { DECOR_CONFIG, decorPlaceError, decorRect, type DecorRect } from "@avoria/game-config";
import type { DecorView, GameBridge } from "./bridge";

/** Chân các món đã đặt cho va chạm người chơi (player.tsx đọc mỗi bước); DecorLayer ghi lại khi danh sách đổi. */
export const DECOR_BLOCKS: DecorRect[] = [];

type Edit = { itemCode: string; rot: number; id?: string } | null;

function Piece({ code, rect, ghost, bad, onClick }: { code: string; rect: DecorRect; ghost?: boolean; bad?: boolean; onClick?: (e: ThreeEvent<MouseEvent>) => void }) {
  const item = DECOR_CONFIG.items[code];
  const [x0, z0, x1, z1] = rect;
  return (
    <mesh position={[(x0 + x1) / 2, 0.3, (z0 + z1) / 2]} castShadow={!ghost} onClick={onClick}>
      <boxGeometry args={[x1 - x0 - 0.15, 0.6, z1 - z0 - 0.15]} />
      <meshStandardMaterial
        color={ghost ? (bad ? "#d9534f" : "#6fcf73") : (item?.color ?? "#999")}
        transparent={ghost}
        opacity={ghost ? 0.55 : 1}
      />
    </mesh>
  );
}

export function DecorLayer({ bridge }: { bridge: GameBridge }) {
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
    for (const { r } of rects) DECOR_BLOCKS.push([r[0] + 0.075, r[1] + 0.075, r[2] - 0.075, r[3] - 0.075]);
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
          code={d.itemCode}
          rect={r}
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
          {ghost && <Piece code={edit.itemCode} rect={ghost} ghost bad={bad} />}
        </>
      )}
    </>
  );
}
