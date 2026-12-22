"use client";

import { ApiRoutes, type SpinStatus, type SpinResult } from "@avoria/contracts";
import { SPIN_KINDS } from "@avoria/game-config";
import { useEffect, useState } from "react";
import { api, ApiError } from "../lib/api";
import { GiPlantSeed, GiSparkles, GiStarMedal, GiTicket, Icon } from "./icons";
import styles from "./LuckySpin.module.css";

const icons = {
  xu: Icon.coin,
  seeds: GiPlantSeed,
  tickets: GiTicket,
  item: GiSparkles,
  jackpot: GiStarMedal,
};
const route = ApiRoutes.RETENTION.SPIN;

export function LuckySpin({ onChanged }: { onChanged: () => void }) {
  const [wheel, setWheel] = useState<SpinStatus>();
  const [draw, setDraw] = useState<SpinResult>();
  const [pending, setPending] = useState(false);
  const [moving, setMoving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    api<SpinStatus>(route).then(setWheel, () =>
      setError("Không tải được vòng quay."),
    );
  }, []);

  async function spin() {
    if (!wheel || pending || wheel.played) return;
    setPending(true);
    setError("");
    try {
      const result = await api<SpinResult>(route, { method: "POST" });
      setWheel({ ...wheel, played: true, prizes: result.prizes });
      setDraw(result);
      setMoving(!window.matchMedia("(prefers-reduced-motion: reduce)").matches);
      onChanged();
    } catch (e) {
      if (e instanceof ApiError && e.status === 409)
        setWheel({ ...wheel, played: true });
      setError(
        e instanceof ApiError ? e.message : "Không quay được, hãy thử lại.",
      );
    } finally {
      setPending(false);
    }
  }

  if (!wheel)
    return (
      <div className="gpn-empty" role="status">
        {error || "Đang tải vòng quay…"}
      </div>
    );
  const locked = wheel.level < wheel.unlockLevel;
  const step = 360 / wheel.prizes.length;
  return (
    <section className={styles.panel} aria-label="Vòng quay may mắn">
      <b>Mỗi ngày một lượt miễn phí</b>
      <div className={styles.frame} aria-hidden="true">
        <div
          className={styles.disc}
          style={{
            transform: `rotate(${draw ? 1440 - draw.index * step : 0}deg)`,
            transition: moving
              ? "transform 2.4s cubic-bezier(.15,.7,.1,1)"
              : "none",
          }}
          onTransitionEnd={() => setMoving(false)}
        >
          {wheel.prizes.map(({ percent }, i) => {
            const Prize = icons[SPIN_KINDS[i]!];
            return (
              <span key={i} style={{ transform: `rotate(${i * step}deg)` }}>
                <Prize />
                {percent}%
              </span>
            );
          })}
        </div>
        <div className={styles.hub}>
          <Icon.gifts />
        </div>
      </div>
      <div role="status">
        {error ||
          (moving
            ? "Đang quay…"
            : draw
              ? "Bạn nhận " + draw.result
              : locked
                ? `Mở từ cấp ${wheel.unlockLevel}`
                : wheel.played
                  ? "Hôm nay đã quay. Hẹn mai nhé!"
                  : "Chúc bạn may mắn!")}
      </div>
      <button
        type="button"
        className="gpn-btn"
        disabled={!moving && (locked || pending || wheel.played)}
        onClick={() => (moving ? setMoving(false) : void spin())}
      >
        {moving
          ? "Bỏ qua"
          : pending
            ? "Đang nhận kết quả…"
            : wheel.played
              ? "Đã quay"
              : "Quay miễn phí"}
      </button>
      <ol className={styles.odds}>
        {wheel.prizes.map(({ label, percent }, i) => {
          const Prize = icons[SPIN_KINDS[i]!];
          return (
            <li key={i} data-won={!moving && draw?.index === i}>
              <Prize />
              <span>{label}</span>
              <b>{percent}%</b>
            </li>
          );
        })}
      </ol>
      <small>Nếu đã có danh hiệu Bàn Tay Vàng, bạn chỉ nhận Xu ở ô này.</small>
    </section>
  );
}
