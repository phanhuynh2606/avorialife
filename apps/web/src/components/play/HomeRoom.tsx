"use client";
import { useLayoutEffect, useEffect, useMemo, useState } from "react";
import { Canvas, useThree } from "@react-three/fiber";
import { roomSize } from "@avoria/game-config";
import { roomGeometry } from "@avoria/game-client";
import type { RoomState } from "@avoria/contracts";
import { api } from "../../lib/api";

function Interior({ room }: { room: RoomState }) {
  const size = useThree((s) => s.size);
  const camera = useThree((s) => s.camera);
  const n = roomSize(room.level);
  const geometry = useMemo(() => roomGeometry(room.level, room.placed), [room]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  useLayoutEffect(() => {
    camera.position.set(n / 2, 30, n / 2 + 26);
    camera.lookAt(n / 2, 1, n / 2);
    camera.zoom = Math.min(
      size.width / (n + 1.8),
      size.height / (n * 0.76 + 4),
    );
    camera.updateProjectionMatrix();
  }, [camera, n, size]);
  return (
    <>
      <hemisphereLight intensity={1.85} groundColor="#cb9174" />
      <directionalLight position={[4, 12, 8]} intensity={2} />
      <mesh geometry={geometry}>
        <meshStandardMaterial vertexColors />
      </mesh>
    </>
  );
}

export function HomeRoom({ onClose }: { onClose: () => void }) {
  const [room, setRoom] = useState<RoomState>();
  const [error, setError] = useState("");
  useEffect(() => {
    void api<RoomState>("v1/home/room")
      .then(setRoom)
      .catch(() => setError("Không tải được phòng"));
  }, []);
  return (
    <div
      role="dialog"
      aria-label="Trong nhà"
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 9999,
        background: "radial-gradient(#916147,#392333)",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        padding: 8,
        color: "#ffe8bb",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
        <button className="gpn-btn" style={{ minHeight: 44 }} onClick={onClose}>
          Ra vườn
        </button>
        <strong>
          {room ? "Nhà cấp " + room.level : error || "Đang vào nhà…"}
        </strong>
      </div>
      <div style={{ width: "100%", flex: 1, minHeight: 0 }}>
        {room && (
          <Canvas orthographic frameloop="demand" dpr={[1, 2]}>
            <Interior room={room} />
          </Canvas>
        )}
      </div>
    </div>
  );
}
