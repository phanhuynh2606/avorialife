"use client";

import { useState } from "react";
import type { PoiDef, PoiGuideCard } from "@avoria/game-config";
import { MAX_CITY_STOPS } from "../lib/city-stops";
import { POI_IMAGES } from "./city-map-view";

const FULL_HINT_ID = "cm-trip-full-hint";

/** Thẻ địa điểm trên Bản đồ lớn: giờ mở, dịch vụ, mẹo, ghi chú văn hoá và nút ghim chặng. */
export function CityPoiCard({
  poi,
  zone,
  distance,
  eta,
  guide,
  stopIndex,
  isTarget,
  tripFull,
  onRoute,
  onAddStop,
  onRemoveStop,
  onCancel,
  onClose,
}: {
  poi: PoiDef;
  zone: string;
  distance: string;
  eta: string;
  guide: PoiGuideCard;
  /** Thứ tự trong lộ trình, -1 nếu chưa ghim. */
  stopIndex: number;
  /** Đang là đích dẫn đường mà không thuộc lộ trình (đặt từ điện thoại, đơn Crab, việc làm). */
  isTarget: boolean;
  tripFull: boolean;
  onRoute: () => void;
  onAddStop: () => void;
  onRemoveStop: () => void;
  onCancel: () => void;
  onClose: () => void;
}) {
  const image = POI_IMAGES[poi.code];
  const inTrip = stopIndex >= 0;
  const canAdd = !inTrip && !isTarget;
  // Mẹo và văn hoá dài: màn hẹp gọn lại sau nút Xem thêm, màn rộng hiện sẵn.
  const [more, setMore] = useState(false);
  return (
    <div className="cm-poi-card">
      {image && (
        <img src={image} alt={poi.name} className="cm-poi-thumb" draggable={false} />
      )}
      <div className="cm-poi-meta">
        <div className="cm-poi-plaque">
          <strong>{poi.name}</strong>
          <span className="cm-zone-tag">{zone}</span>
          {inTrip && <span className="cm-zone-tag num">Chặng {stopIndex + 1}</span>}
        </div>
        <small className="cm-poi-route num">
          <span title="Khoảng cách theo đường phố">{distance}</span>
          {" · "}{eta}
        </small>
        <dl className={more ? "cm-poi-info open" : "cm-poi-info"}>
          <div>
            <dt>Giờ mở</dt>
            <dd className={guide.present === false ? "away" : undefined}>
              {guide.hours}
              {guide.present !== null && ` · ${guide.present ? "đang có mặt" : "chưa có mặt"}`}
            </dd>
          </div>
          {guide.services.length > 0 && (
            <div>
              <dt>Dịch vụ</dt>
              <dd>{guide.services.join(" · ")}</dd>
            </div>
          )}
          {guide.tip && (
            <div className="cm-poi-note">
              <dt>Mẹo</dt>
              <dd>{guide.tip}</dd>
            </div>
          )}
          <div className="cm-poi-note">
            <dt>Văn hoá</dt>
            <dd>{guide.culture}</dd>
          </div>
        </dl>
        <button
          type="button"
          className="cm-poi-more-btn"
          aria-expanded={more}
          onClick={() => setMore((open) => !open)}
        >
          {more ? "Thu gọn" : "Xem mẹo và chú thích"}
        </button>
        {canAdd && tripFull && (
          <small id={FULL_HINT_ID} className="cm-poi-hint">
            Đã đủ {MAX_CITY_STOPS} chặng ghim. Bỏ một ghim ở Lộ trình dưới bản đồ để thêm chỗ.
          </small>
        )}
      </div>
      <div className="cm-poi-act">
        {inTrip ? (
          <button type="button" className="gpn-btn sm danger" onClick={onRemoveStop}>
            Bỏ chặng
          </button>
        ) : isTarget ? (
          <button type="button" className="gpn-btn sm danger" onClick={onCancel}>
            Hủy chỉ đường
          </button>
        ) : (
          <>
            <button type="button" className="gpn-btn sm" onClick={onRoute}>
              Chỉ đường
            </button>
            <button
              type="button"
              className="gpn-btn sm alt"
              onClick={onAddStop}
              disabled={tripFull}
              aria-describedby={tripFull ? FULL_HINT_ID : undefined}
            >
              Thêm chặng
            </button>
          </>
        )}
        <button type="button" className="gpn-x sm" aria-label="Đóng thẻ" onClick={onClose}>
          ✕
        </button>
      </div>
    </div>
  );
}
