import { useEffect, useState, type RefObject } from "react";
import type { ConvoyState } from "@avoria/contracts";
import type { Point } from "@avoria/game-config";
import type { createRealtimeClient } from "../../lib/realtime";

export function ConvoyStatus({
  convoy,
  rt,
  position,
}: {
  convoy: NonNullable<ConvoyState>;
  rt: Pick<
    ReturnType<typeof createRealtimeClient>,
    "nearbyPlayer" | "leaveConvoy"
  >;
  position: RefObject<Point | null>;
}) {
  const [direction, setDirection] = useState<{
    angle: number;
    meters: number;
  } | null>(null);
  useEffect(() => {
    if (convoy.leading) return;
    function locate() {
      const p = rt.nearbyPlayer(convoy.leaderId),
        me = position.current;
      if (!me || !p?.riding || p.x === null || p.y === null)
        return setDirection(null);
      const dx = p.x - me.x,
        dy = p.y - me.y;
      setDirection({
        angle: Math.atan2(dy, dx),
        meters: Math.round(Math.hypot(dx, dy)),
      });
    }
    locate();
    const timer = setInterval(locate, 250);
    return () => clearInterval(timer);
  }, [convoy, rt, position]);
  return (
    <button
      type="button"
      className="gpn-btn sm alt"
      style={{
        maxWidth: "min(340px,85vw)",
        whiteSpace: "normal",
        overflowWrap: "anywhere",
      }}
      onClick={rt.leaveConvoy}
    >
      {convoy.leading ? (
        `Đoàn của bạn · ${convoy.count}/${convoy.limit} xe · Giải tán`
      ) : (
        <span>
          {convoy.name} ·{" "}
          {direction ? (
            <>
              <svg
                role="img"
                aria-label="Hướng trưởng đoàn, Bắc ở trên"
                width="16"
                height="16"
                viewBox="0 0 16 16"
                style={{ transform: `rotate(${direction.angle}rad)` }}
              >
                <path d="M1 2L15 8 1 14 4 8Z" fill="currentColor" />
              </svg>{" "}
              {direction.meters} m
            </>
          ) : (
            "Ngoài tầm nhìn"
          )}{" "}
          · Rời đoàn
        </span>
      )}
    </button>
  );
}
