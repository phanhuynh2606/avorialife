import { useState, type ComponentProps } from "react";
import { createPortal } from "react-dom";
import type { LakeView } from "@avoria/contracts";
import { RING_STALL, WALKING_STOPS } from "@avoria/game-config";
import { GiGame } from "../icons";
import { GamePanel } from "../ui";
import { QuickGame } from "./QuickGame";

export function WalkingStreet({
  stop,
  rt,
  onBalanceChanged,
  navigate,
}: Pick<ComponentProps<typeof QuickGame>, "rt" | "onBalanceChanged"> & {
  stop: (typeof WALKING_STOPS)[number];
  navigate(code: string): void;
}) {
  const [open, setOpen] = useState(false);
  const [play, setPlay] = useState(false);
  const [result, setResult] = useState<LakeView>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  function close() {
    setPlay(false);
    setOpen(false);
  }
  async function checkin() {
    setBusy(true);
    const reply = await rt.minigame<LakeView | { ok: false; error: string }>(
      "MINIGAME_QUICK",
      { action: "checkin" },
    );
    setBusy(false);
    if (!reply.ok) return setError(reply.error);
    setError("");
    setResult(reply);
    if (reply.tickets) void onBalanceChanged();
  }
  return open ? (
    createPortal(
      <GamePanel title="Phố đi bộ" icon={<GiGame />} onClose={close}>
        {play ? (
          <QuickGame
            game="ring"
            rt={rt}
            onBalanceChanged={onBalanceChanged}
            onBack={() => setPlay(false)}
          />
        ) : (
          <>
            <p>
              Check-in đủ {WALKING_STOPS.length} điểm trong ngày để nhận Phiếu
              Giải Trí một lần, trong hạn mức ngày.
            </p>
            <button className="gpn-btn" disabled={busy} onClick={checkin}>
              Check-in · {stop.name}
            </button>
            {error && <p role="alert">{error}</p>}
            {result && (
              <p role="status">
                Đã ghé {result.stops.length}/{WALKING_STOPS.length} điểm{" "}
                {result.tickets > 0 && ` · +${result.tickets} Phiếu Giải Trí`}
              </p>
            )}
            <div className="gpn-row-wrap">
              {WALKING_STOPS.filter(
                (p) => p !== stop && !result?.stops.includes(p.code),
              ).map((p) => (
                <button
                  key={p.code}
                  className="gpn-btn alt"
                  onClick={() => {
                    navigate(p.code);
                    close();
                  }}
                >
                  Đến {p.name}
                </button>
              ))}
              {stop.code === RING_STALL.code ? (
                <button className="gpn-btn" onClick={() => setPlay(true)}>
                  Ném vòng
                </button>
              ) : (
                <button
                  className="gpn-btn"
                  onClick={() => {
                    navigate(RING_STALL.code);
                    close();
                  }}
                >
                  Đến quầy Ném vòng
                </button>
              )}
            </div>
          </>
        )}
      </GamePanel>,
      document.body,
    )
  ) : (
    <button
      className="gpn-btn"
      style={{
        position: "absolute",
        left: "50%",
        bottom: "31%",
        transform: "translateX(-50%)",
        zIndex: 5,
      }}
      onClick={() => setOpen(true)}
    >
      Phố đi bộ
    </button>
  );
}
