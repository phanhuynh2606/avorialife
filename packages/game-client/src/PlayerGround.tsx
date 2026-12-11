import { useEffect, useRef, type RefObject } from "react";
import type { ThreeEvent } from "@react-three/fiber";
import { findCityRoute, WORLD_CONFIG } from "@avoria/game-config";
import { Vector3 } from "three/webgpu";
import type { GameBridge } from "./bridge";
import { cityRoute } from "./player-walk";

const CLICK_SLOP = 6;

interface PlayerGroundProps {
  bridge?: GameBridge;
  city: boolean;
  indoor: boolean;
  pos: Vector3;
  target: RefObject<Vector3 | null>;
  walkRoute: RefObject<Vector3[]>;
  riding: RefObject<boolean>;
  canMove: (x: number, z: number) => boolean;
}

export function PlayerGround({
  bridge,
  city,
  indoor,
  pos,
  target,
  walkRoute,
  riding,
  canMove,
}: PlayerGroundProps) {
  const pendingTouch = useRef<{ pointerId: number; point: Vector3 } | null>(
    null,
  );
  const moveTo = (point: Vector3, heldTouch = false) => {
    if (!canMove(point.x, point.z)) return;
    const to = point.clone().setY(0);
    // Giữ chạm trong phòng dùng tọa độ nội thất, vốn nằm ngoài mạng đường Hà Nội.
    const routeInCity = city && !(heldTouch && indoor);
    // đi bộ: tuyến tim đường phải tránh cả vật cản chỉ client biết (ghế đá, đồ vỉa hè, gốc cây)
    const route = routeInCity
      ? riding.current
        ? findCityRoute({ x: pos.x, y: pos.z }, { x: to.x, y: to.z }, true).map((p) => new Vector3(p.x, 0, p.y))
        : cityRoute(pos, to, canMove)
      : null;
    if (routeInCity && !route?.length) return;
    walkRoute.current = route && route.length > 1 ? route : [];
    target.current = walkRoute.current.shift() ?? to;
  };
  useEffect(() =>
    bridge?.onCommand((command) => {
      const touch = pendingTouch.current;
      if (
        command.type !== "holdGround" ||
        command.pointerId !== touch?.pointerId ||
        riding.current
      )
        return;
      pendingTouch.current = null;
      moveTo(touch.point, true);
    }),
  );

  const onPointerDown = (event: ThreeEvent<PointerEvent>) => {
    if (event.pointerType !== "touch") return;
    // Chỉ ghi điểm chạm khi mặt đất đứng trước mọi đối tượng tương tác trên tia.
    pendingTouch.current =
      event.intersections[0]?.eventObject === event.eventObject
        ? { pointerId: event.pointerId, point: event.point.clone() }
        : null;
  };
  return (
    <mesh
      rotation-x={-Math.PI / 2}
      position={
        city
          ? [
              WORLD_CONFIG.origin.x + WORLD_CONFIG.width / 2,
              0.001,
              WORLD_CONFIG.origin.y + WORLD_CONFIG.height / 2,
            ]
          : [0, 0.001, 0]
      }
      onPointerDown={onPointerDown}
      onClick={(event) => {
        if (event.delta <= CLICK_SLOP) moveTo(event.point);
      }}
      visible={false}
    >
      <planeGeometry
        args={city ? [WORLD_CONFIG.width, WORLD_CONFIG.height] : [160, 160]}
      />
    </mesh>
  );
}
