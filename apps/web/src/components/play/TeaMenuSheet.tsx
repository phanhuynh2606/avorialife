"use client";

import { REST_CONFIG, TEA_MENU, type TeaMenuCode } from "@avoria/game-config";
import { mapIcon } from "../city-map-view";
import { Sheet } from "../ui";

type Props = {
  poi: string;
  /** Số Xu hiện có; `null` khi chưa tải được hồ sơ thì không mờ món nào. */
  gold: string | null;
  busy: boolean;
  onClose(): void;
  onOrder(code: TeaMenuCode): void;
};

/** Menu 3 món của quán Trà Đá Bà Tư: món nào cũng mở một lượt nghỉ, món có thưởng thì cộng ngay Thể lực. */
export function TeaMenuSheet({ poi, gold, busy, onClose, onOrder }: Props) {
  const xu = gold === null ? null : Number(gold);
  const rest = `Nghỉ ${REST_CONFIG.blockMinutes} phút, hồi Thể lực ×${REST_CONFIG.multiplier}`;
  return (
    <Sheet title="Menu Trà Đá Bà Tư" onClose={onClose} icon={<img className="hud-img" src={mapIcon(poi)} alt="" />}>
      <p>
        Ngồi cùng bạn bè hoặc vợ/chồng đang nghỉ ở quán: cộng thêm {REST_CONFIG.companionEnergy} Thể lực.
        Tối đa {REST_CONFIG.maxMinutesPerDay} phút nghỉ mỗi ngày.
      </p>
      <div className="gpn-qlist">
        {Object.values(TEA_MENU).map((item) => {
          const lack = xu !== null && xu < item.priceXu;
          return (
            <div key={item.code} className="gpn-fcard" data-item={item.code}>
              <div className="gpn-finfo">
                <strong>{item.name}</strong>
                <small>
                  {rest}
                  {item.energy > 0 && ` · cộng ngay ${item.energy} Thể lực`}
                </small>
              </div>
              <div className="gpn-factions">
                <button
                  type="button"
                  className="gpn-btn sm"
                  disabled={busy || lack}
                  aria-label={`Gọi ${item.name}, ${item.priceXu} Xu`}
                  onClick={() => onOrder(item.code)}
                >
                  Gọi · {item.priceXu} Xu
                </button>
                {lack && <small className="gpn-hint">Cần thêm {(item.priceXu - xu).toLocaleString("vi-VN")} Xu</small>}
              </div>
            </div>
          );
        })}
      </div>
    </Sheet>
  );
}
