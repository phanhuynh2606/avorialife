"use client";

import type { PoiDef } from "@avoria/game-config";
import { MAX_CITY_STOPS } from "../lib/city-stops";

/** Dải Lộ trình trên Bản đồ lớn: ghim theo thứ tự, bỏ từng ghim hoặc hủy cả lộ trình. */
export function CityTripStrip({
  stops,
  leadCode,
  onRemove,
  onCancel,
}: {
  stops: readonly PoiDef[];
  /** Mã chặng đang dẫn đường; null khi chưa dẫn (ở vườn). */
  leadCode: string | null;
  onRemove: (code: string) => void;
  onCancel: () => void;
}) {
  if (!stops.length) return null;
  return (
    <div className="cm-trip" role="group" aria-label="Lộ trình nhiều chặng">
      <div className="cm-trip-head">
        <b className="cm-trip-title">
          Lộ trình <span className="num">{stops.length}/{MAX_CITY_STOPS}</span> ghim
        </b>
        <button type="button" className="gpn-btn sm danger" onClick={onCancel}>
          Hủy lộ trình
        </button>
      </div>
      <ol className="cm-trip-list">
        {stops.map((stop, index) => {
          const lead = stop.code === leadCode;
          return (
            <li key={stop.code} className={lead ? "active" : undefined}>
              <i className="num" aria-hidden>{index + 1}</i>
              <span>{lead ? "Đang dẫn: " : "Chặng kế: "}{stop.name}</span>
              <button
                type="button"
                aria-label={`Bỏ chặng ${stop.name}`}
                title="Bỏ chặng này"
                onClick={() => onRemove(stop.code)}
              >
                ✕
              </button>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
