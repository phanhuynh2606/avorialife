"use client";

import { CROPS_CONFIG } from "@avoria/game-config";
import { useEffect, useRef, useState } from "react";
import { ItemIcon } from "../../ItemIcon";
import styles from "./tryout.module.css";

const STAGE = { SOWN: 0, THIRSTY: 1, GROWING: 2, RIPE: 3 } as const;
interface Plot {
  seed: string;
  stage: (typeof STAGE)[keyof typeof STAGE];
}
const NEXT_TAP = ["Đang nảy mầm", "Bấm để tưới", "Đang lớn", "Bấm để hái"];
const SPROUT_MS = 700;
const GROW_MS = 1400;

const duration = (seconds: number) =>
  seconds < 3600 ? `${Math.round(seconds / 60)} phút` : `${(seconds / 3600).toLocaleString("vi-VN", { maximumFractionDigits: 1 })} giờ`;

/** Sáu ô đất cho khách gieo, tưới, hái ngay trên trang chủ; cây lớn nhanh hơn trong game. */
export function GardenTry() {
  const [seed, setSeed] = useState("seed_wheat");
  const [plots, setPlots] = useState<(Plot | null)[]>(() => Array<null>(6).fill(null));
  const [xu, setXu] = useState(0);
  const [note, setNote] = useState("Chọn hạt giống rồi bấm vào ô đất.");
  const timers = useRef(new Set<number>());
  useEffect(() => {
    const running = timers.current;
    return () => running.forEach((timer) => window.clearTimeout(timer));
  }, []);
  const crop = CROPS_CONFIG[seed]!;

  const put = (index: number, plot: Plot | null) => setPlots((all) => all.map((old, i) => (i === index ? plot : old)));
  const later = (index: number, plot: Plot, ms: number) => {
    const timer = window.setTimeout(() => {
      timers.current.delete(timer);
      put(index, plot);
    }, ms);
    timers.current.add(timer);
  };

  function tap(index: number) {
    const plot = plots[index];
    if (!plot) {
      put(index, { seed, stage: STAGE.SOWN });
      later(index, { seed, stage: STAGE.THIRSTY }, SPROUT_MS);
      setNote(`Đã gieo ${crop.name}. Mầm lên là khát nước đấy.`);
      return;
    }
    const grown = CROPS_CONFIG[plot.seed]!;
    if (plot.stage === STAGE.THIRSTY) {
      put(index, { ...plot, stage: STAGE.GROWING });
      later(index, { ...plot, stage: STAGE.RIPE }, GROW_MS);
      setNote(`Đã tưới ${grown.name}.`);
    } else if (plot.stage === STAGE.RIPE) {
      const earned = grown.harvestQuantity * grown.sellXuPerUnit;
      put(index, null);
      setXu(xu + earned);
      setNote(`Hái ${grown.harvestQuantity} ${grown.name}, bán được ${earned.toLocaleString("vi-VN")} Xu.`);
    }
  }

  return (
    <div className={styles.garden}>
      <div className={styles.field}>
        <p className={styles.purse}>
          <img src="/icons/currency/currency_gold_coin.webp" alt="" width={32} height={32} />
          <strong>{xu.toLocaleString("vi-VN")}</strong> Xu
        </p>
        <div className={styles.plots}>
          {plots.map((plot, index) => (
            <button
              key={index}
              type="button"
              className={styles.plot}
              data-stage={plot?.stage}
              aria-label={`Ô đất ${index + 1}: ${plot ? `${CROPS_CONFIG[plot.seed]!.name}. ${NEXT_TAP[plot.stage]}` : `trống. Bấm để gieo ${crop.name}`}`}
              onClick={() => tap(index)}
            >
              {plot && (
                <span key={plot.stage} className={styles.plant}>
                  {plot.stage === STAGE.RIPE ? (
                    <ItemIcon code={plot.seed.replace("seed_", "crop_")} size={76} />
                  ) : (
                    <img src={`/icons/care/${plot.stage === STAGE.GROWING ? "stage_young" : plot.stage === STAGE.THIRSTY ? "stage_sprout" : "sow"}.webp`} alt="" width={76} height={76} />
                  )}
                </span>
              )}
              {plot?.stage === STAGE.THIRSTY && <img className={styles.need} src="/icons/care/water.webp" alt="" width={38} height={38} />}
              {plot?.stage === STAGE.RIPE && <img className={styles.need} src="/icons/care/harvest.webp" alt="" width={38} height={38} />}
            </button>
          ))}
        </div>
        <p className={styles.note} role="status">{note}</p>
      </div>
      <div className={styles.seeds}>
        <h3>{Object.keys(CROPS_CONFIG).length} loại cây, chọn thử một loại</h3>
        <ul>
          {Object.entries(CROPS_CONFIG).map(([code, item]) => (
            <li key={code}>
              <button type="button" aria-pressed={code === seed} onClick={() => setSeed(code)}>
                <ItemIcon code={code.replace("seed_", "crop_")} size={46} />
                {item.name}
              </button>
            </li>
          ))}
        </ul>
        <p>
          Trong game, {crop.name} mở ở cấp {crop.unlockLevel} và cần {duration(crop.growSeconds)} mới chín.
        </p>
      </div>
    </div>
  );
}
