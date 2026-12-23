"use client";
import { useLayoutEffect, useEffect, useMemo, useState } from "react";
import { Canvas, useThree } from "@react-three/fiber";
import {
  FURNITURE,
  decorRect,
  furniture,
  roomError,
  roomSize,
  type RoomPiece,
} from "@avoria/game-config";
import { roomGeometry } from "@avoria/game-client";
import type { RoomAction, RoomState } from "@avoria/contracts";
import { api, idempotentApi } from "../../lib/api";

function Interior({
  room,
  draft,
  move,
}: {
  room: RoomState;
  draft?: RoomPiece;
  move: (p: RoomPiece) => void;
}) {
  const size = useThree((s) => s.size);
  const invalidate = useThree((s) => s.invalidate);
  const camera = useThree((s) => s.camera);
  const n = roomSize(room.level);
  const selected = draft?.code;
  const geometry = useMemo(
    () =>
      roomGeometry(
        room.level,
        room.placed.filter((p) => p.code !== selected),
      ),
    [room, selected],
  );
  const preview = useMemo(
    () => (draft ? roomGeometry(room.level, [draft], false) : null),
    [draft, room.level],
  );
  useEffect(() => () => preview?.dispose(), [preview]);
  const item = selected ? furniture(selected) : undefined;
  const [x, z, a, b] =
    draft && item ? decorRect(item, draft.x, draft.z, draft.rot) : [0, 0, 0, 0];
  function drag(px: number, pz: number) {
    if (!draft || !item) return;
    const left = Math.round(px - (a - x) / 2),
      top = item.surface === "wall" ? 0 : Math.round(pz - (b - z) / 2);
    if (left !== x || top !== z) move({ ...draft, x: left, z: top });
  }
  useEffect(() => () => geometry.dispose(), [geometry]);
  useLayoutEffect(() => {
    camera.position.set(n / 2, 30, n / 2 + 26);
    camera.lookAt(n / 2, 1, n / 2);
    camera.zoom = Math.min(
      size.width / (n + 1.8),
      size.height / (n * 0.76 + 4),
    );
    camera.updateProjectionMatrix();
    invalidate();
  }, [camera, n, size, invalidate]);
  return (
    <>
      <hemisphereLight intensity={1.85} groundColor="#cb9174" />
      <directionalLight position={[4, 12, 8]} intensity={2} />
      <mesh geometry={geometry}>
        <meshStandardMaterial vertexColors />
      </mesh>
      {preview && draft && (
        <>
          <mesh geometry={preview}>
            <meshStandardMaterial vertexColors />
          </mesh>
          <gridHelper
            args={[n, n, 0x67472f, 0x997653]}
            position={[n / 2, 0.08, n / 2]}
          />
          <mesh position={[(a + x) / 2, 0.14, (b + z) / 2]}>
            <boxGeometry args={[a - x, 0.06, b - z]} />
            <meshBasicMaterial
              color={
                roomError(room.level, draft, room.placed)
                  ? "#f32234"
                  : "#3aff80"
              }
              transparent
              opacity={0.68}
              depthTest={false}
            />
          </mesh>
          <mesh
            rotation={[-Math.PI / 2, 0, 0]}
            position={[n / 2, 0, n / 2]}
            onPointerDown={(e) => drag(e.point.x, e.point.z)}
            onPointerMove={(e) => {
              if (e.buttons) drag(e.point.x, e.point.z);
            }}
          >
            <planeGeometry args={[n + 4, n + 6]} />
            <meshBasicMaterial visible={false} />
          </mesh>
        </>
      )}
    </>
  );
}

export function HomeRoom({
  onClose,
  onChanged,
  level,
  owner,
}: {
  onClose: () => void;
  onChanged: () => void;
  level: number;
  owner?: string;
}) {
  const [room, setRoom] = useState<RoomState>();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<RoomPiece>();
  const [busy, setBusy] = useState(false);
  const selected = draft && furniture(draft.code);
  const invalid = draft && room && roomError(room.level, draft, room.placed);
  async function save(action: RoomAction) {
    setBusy(true);
    setError("");
    try {
      const next = await idempotentApi<RoomState>("v1/home/room", {
        method: "POST",
        body: JSON.stringify(action),
      });
      setRoom(next);
      setDraft(undefined);
      if (action.action === "buy") onChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không lưu được");
    } finally {
      setBusy(false);
    }
  }

  const [error, setError] = useState("");
  useEffect(() => {
    void api<RoomState>(
      "v1/home/room" + (owner ? "?owner=" + encodeURIComponent(owner) : ""),
    )
      .then(setRoom)
      .catch(() => setError("Không tải được phòng"));
  }, [owner]);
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
      <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
        <button className="gpn-btn" style={{ minHeight: 44 }} onClick={onClose}>
          Ra vườn
        </button>
        <strong>
          {room ? "Nhà cấp " + room.level : error || "Đang vào nhà…"}
        </strong>
        {!owner && room && (
          <button
            className="gpn-btn"
            disabled={busy}
            onClick={() => {
              setDraft(undefined);
              setError("");
              setOpen(!open);
            }}
          >
            {open ? "Đóng" : "Nội thất"}
          </button>
        )}
      </div>
      {room && error && <div role="alert">{error}</div>}
      <div
        style={{ width: "100%", flex: 1, minHeight: 0, touchAction: "none" }}
      >
        {room && (
          <Canvas orthographic frameloop="demand" dpr={[1, 2]}>
            <Interior room={room} draft={draft} move={setDraft} />
          </Canvas>
        )}
      </div>
      {room && open && !owner && (
        <div
          style={{
            width: "100%",
            maxWidth: 850,
            maxHeight: "40%",
            overflow: "auto",
            display: "grid",
            gap: 5,
            gridAutoRows: "max-content",
            gridTemplateColumns: "repeat(auto-fit,minmax(160px,1fr))",
          }}
        >
          {FURNITURE.map((i) => {
            const owned = room.owned.includes(i.code),
              placed = room.placed.find((q) => q.code === i.code);
            return (
              <button
                key={i.code}
                className={"gpn-btn" + (owned ? "" : " alt")}
                disabled={busy || level < i.level}
                onClick={() => {
                  if (!owned) {
                    void save({ action: "buy", code: i.code });
                    return;
                  }
                  setError("");
                  setOpen(false);
                  setDraft(
                    placed ?? {
                      code: i.code,
                      x: 4,
                      z: i.surface === "wall" ? 0 : 3,
                      rot: 0,
                    },
                  );
                }}
              >
                {i.name} ·{" "}
                {owned
                  ? placed
                    ? "Dời / cất"
                    : "Đặt"
                  : level < i.level
                    ? "Cấp " + i.level
                    : "Mua " + i.xu.toLocaleString("vi-VN") + " Xu"}
              </button>
            );
          })}
        </div>
      )}
      {draft && selected && room && (
        <>
          <strong aria-live="polite">
            {invalid || "Kéo hoặc chạm để đặt"} · {selected.name}
          </strong>
          <div
            style={{
              display: "flex",
              gap: 4,
              flexWrap: "wrap",
              justifyContent: "center",
            }}
          >
            {selected.surface !== "wall" && (
              <button
                className="gpn-btn alt"
                onClick={() => setDraft({ ...draft, rot: (draft.rot + 1) % 4 })}
              >
                Xoay
              </button>
            )}
            {room.placed.some((q) => q.code === draft.code) && (
              <button
                className="gpn-btn alt"
                disabled={busy}
                onClick={() => void save({ action: "store", code: draft.code })}
              >
                Cất
              </button>
            )}
            <button
              className="gpn-btn"
              disabled={busy || !!invalid}
              onClick={() => void save({ ...draft, action: "place" })}
            >
              Đặt
            </button>
          </div>
        </>
      )}
    </div>
  );
}
