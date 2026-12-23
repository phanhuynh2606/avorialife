import { useState } from "react";
import type { RoomState, RoomAction } from "@avoria/contracts";
import {
  FURNITURE,
  furniture,
  roomError,
  type RoomPiece,
} from "@avoria/game-config";
import { GamePanel, ItemCard, DetailBar } from "../ui";
import { Icon } from "../icons";
import { idempotentApi } from "../../lib/api";
import styles from "./HomeRoom.module.css";

const fmt = (n: number) => n.toLocaleString("vi-VN");
function picture(code: string, size = 78) {
  // eslint-disable-next-line @next/next/no-img-element
  return (
    <img
      src={`/icons/home/${code}.webp`}
      alt=""
      width={size}
      height={size}
      draggable={false}
    />
  );
}

export function RoomPanel({
  room,
  level,
  gold,
  draft,
  floor,
  setDraft,
  close,
  update,
  refresh,
}: {
  room: RoomState;
  level: number;
  gold: string;
  draft?: RoomPiece;
  floor: number;
  setDraft: (piece?: RoomPiece) => void;
  close: () => void;
  update: (state: RoomState) => void;
  refresh: () => Promise<void>;
}) {
  const [code, select] = useState(FURNITURE[0]!.code);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const item = furniture(code)!;
  const owned = room.owned.includes(code);
  const placed = room.placed.find((p) => p.code === code);
  const missing = item.xu - Number(gold);
  const locked = level < item.level;
  async function save(action: RoomAction) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const state = await idempotentApi<RoomState>("v1/home/room", {
        method: "POST",
        body: JSON.stringify(action),
      });
      update(state);
      setDraft();
      if (action.action === "buy") await refresh();
      else close();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không lưu được nội thất");
    } finally {
      setBusy(false);
    }
  }
  if (draft) {
    const issue = roomError(room.level, draft, room.placed);
    return (
      <div className={styles.tools}>
        <strong role="status">
          {error ||
            issue ||
            (item.surface === "wall"
              ? "Chạm dọc tường để treo tranh"
              : "Kéo hoặc chạm để dời " + item.name)}
        </strong>
        <div>
          <button
            className="gpn-btn alt"
            disabled={busy}
            onClick={() => {
              setDraft();
              setError("");
            }}
          >
            Hủy
          </button>
          {item.surface !== "wall" && (
            <button
              className="gpn-btn alt"
              disabled={busy}
              onClick={() => setDraft({ ...draft, rot: (draft.rot + 1) % 4 })}
            >
              Xoay
            </button>
          )}
          {placed && (
            <button
              className="gpn-btn alt"
              disabled={busy}
              onClick={() => void save({ action: "store", code })}
            >
              Cất
            </button>
          )}
          <button
            className="gpn-btn"
            disabled={busy || !!issue}
            onClick={() => void save({ ...draft, action: "place" })}
          >
            Đặt
          </button>
        </div>
      </div>
    );
  }
  const price = fmt(item.xu) + " Xu";
  return (
    <GamePanel
      title={room.level === 3 ? "Nội thất · Tầng " + (floor + 1) : "Nội thất"}
      icon={picture(code, 66)}
      onClose={() => {
        if (!busy) close();
      }}
      footer={
        <DetailBar
          icon={picture(code, 88)}
          name={item.name}
          meta={
            error ||
            (owned
              ? placed
                ? "Đang ở tầng " + ((placed.floor ?? 0) + 1)
                : "Trong kho"
              : locked
                ? "Mở ở cấp " + item.level
                : missing > 0
                  ? "Thiếu " + fmt(missing) + " Xu"
                  : "Có " + fmt(Number(gold)) + " Xu")
          }
          actionLabel={owned ? (placed ? "Dời" : "Đặt") : "Mua " + price}
          actionDisabled={busy || (!owned && (locked || missing > 0))}
          onAction={() => {
            if (!owned) {
              void save({ action: "buy", code });
              return;
            }
            setDraft(
              placed && (placed.floor ?? 0) === floor
                ? placed
                : {
                    code,
                    x: 2,
                    z: item.surface === "wall" ? 0 : 3,
                    rot: 0,
                    floor,
                  },
            );
          }}
          extraAction={
            placed
              ? {
                  label: "Cất",
                  disabled: busy,
                  onClick: () => void save({ action: "store", code }),
                }
              : undefined
          }
        />
      }
    >
      <div className="gpn-grid">
        {FURNITURE.map((i) => (
          <ItemCard
            key={i.code}
            name={i.name}
            icon={picture(i.code)}
            selected={code === i.code}
            disabled={busy}
            onClick={() => {
              select(i.code);
              setError("");
            }}
            lockedLevel={i.level > level ? i.level : undefined}
            sub={
              room.owned.includes(i.code) ? (
                room.placed.some((p) => p.code === i.code) ? (
                  "Đã đặt"
                ) : (
                  "Trong kho"
                )
              ) : (
                <>
                  <Icon.coin />
                  {fmt(i.xu)}
                </>
              )
            }
          />
        ))}
      </div>
    </GamePanel>
  );
}
