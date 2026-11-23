"use client";

import { useState } from "react";
import { FUEL_STATIONS, NEEDS_CONFIG, POIS, REST_CONFIG, SHOP_MEALS } from "@avoria/game-config";
import { api, ApiError } from "../../lib/api";
import { Sheet } from "../ui";
import { NpcAffinity } from "../NpcAffinity";
import { SideQuestButton } from "../SideQuestButton";
import { FishingPanel } from "../FishingPanel";
import { FuelStation, VehicleShop, type VehicleState } from "../VehiclePanel";
import type { DailyQuestResponse } from "../QuestPanel";

type Props = {
  poi: string;
  level: number | undefined;
  side: DailyQuestResponse["side"];
  vehicleState: VehicleState;
  onVehicleState(update: (prev: VehicleState) => VehicleState): void;
  onClose(): void;
  onOpenMinigame(): void;
  onOpenSide(code: string): void;
  onTalkBaTu(): void;
  onChanged(): Promise<void>;
  onToast(msg: string): void;
};

/** Bảng dịch vụ khi tới 1 điểm ngoài phố (ăn, nghỉ, xe, xăng, câu cá, gội đầu, cờ bàn đá). */
export function CityPoiSheet({ poi, level, side, vehicleState, onVehicleState, onClose, onOpenMinigame, onOpenSide, onTalkBaTu, onChanged, onToast }: Props) {
  const [busy, setBusy] = useState(false);
  const refresh = () => void onChanged().catch(() => undefined);

  // Gọi 1 dịch vụ trả Xu: khoá nút khi đang gửi, xong thì tải lại hồ sơ và đóng bảng
  const run = async (fn: () => Promise<string>, fallback: string) => {
    setBusy(true);
    try {
      onToast(await fn());
      await onChanged();
      onClose();
    } catch (e) {
      onToast(e instanceof ApiError ? e.message : fallback);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet title={POIS.find((p) => p.code === poi)?.name ?? "Ngoài phố"} onClose={onClose}>
      <NpcAffinity poiCode={poi} />
      {poi === "cong_vien" && (
        <button type="button" className="btn btn-primary" onClick={onOpenMinigame}>
          🎲 Chơi cờ bàn đá
        </button>
      )}
      <SideQuestButton poiCode={poi} side={side} onOpen={onOpenSide} />
      {poi === "tiem_tien_loi" && (
        <div className="gpn-qlist">
          <p>Ăn ngay tại quầy (tối đa 3 bữa/ngày):</p>
          {Object.values(SHOP_MEALS).map((m) => (
            <button
              key={m.code}
              type="button"
              className="btn btn-primary"
              disabled={busy}
              onClick={() =>
                run(async () => {
                  const res = await api<{ recovered: number }>("v1/shop/eat", {
                    method: "POST",
                    headers: { "Idempotency-Key": crypto.randomUUID() },
                    body: JSON.stringify({ mealCode: m.code }),
                  });
                  return `✓ Ăn ${m.name}: hồi +${res.recovered} Thể lực`;
                }, "Không mua được đồ ăn")
              }
            >
              {m.name} — {m.priceXu} Xu (+{m.energy} TL)
            </button>
          ))}
        </div>
      )}
      {(poi === "tra_da_ba_tu" || poi === "cong_vien") && (
        <div className="gpn-qlist">
          <p>
            Ngồi nghỉ 10 phút hồi Thể lực ×2 (tối đa {REST_CONFIG.maxMinutesPerDay} phút/ngày).
            {poi === "cong_vien" && ` Mở từ Cấp ${REST_CONFIG.parkUnlockLevel}.`}
          </p>
          <button
            type="button"
            className="btn btn-primary"
            disabled={busy}
            onClick={() =>
              run(async () => {
                const res = await api<{ restMinutesToday: number }>("v1/city/rest/start", {
                  method: "POST",
                  headers: { "Idempotency-Key": crypto.randomUUID() },
                  body: JSON.stringify({ poiCode: poi }),
                });
                return `✓ Bắt đầu nghỉ 10 phút (đã nghỉ ${res.restMinutesToday}/${REST_CONFIG.maxMinutesPerDay} phút hôm nay)`;
              }, "Chưa thể ngồi nghỉ lúc này")
            }
          >
            {poi === "tra_da_ba_tu"
              ? `Uống trà đá (${REST_CONFIG.teaPriceXu} Xu · 10 phút ×2)`
              : "Ngồi ghế đá (Miễn phí · 10 phút ×2)"}
          </button>
          {poi === "tra_da_ba_tu" && (
            <button type="button" className="gpn-btn" onClick={onTalkBaTu}>
              Nói chuyện với Bà Tư (Nhiệm vụ)
            </button>
          )}
        </div>
      )}
      {(poi === "tiem_xe_dap" || poi === "showroom_oto") && level !== undefined && (
        <VehicleShop
          shop={poi}
          level={level}
          state={vehicleState}
          onToast={onToast}
          onChanged={(next) => {
            onVehicleState(() => next);
            refresh();
          }}
        />
      )}
      {poi in FUEL_STATIONS && (
        <FuelStation
          code={poi}
          state={vehicleState}
          onToast={onToast}
          onRefueled={(kind, fuelM, chargeUntil) => {
            onVehicleState((prev) => ({
              ...prev,
              vehicles: prev.vehicles.map((v) => (v.kind === kind ? { ...v, fuelM, chargeUntil } : v)),
            }));
            refresh();
          }}
        />
      )}
      {poi === "khu_cau_ca" && <FishingPanel onToast={onToast} onChanged={onChanged} />}
      {poi === "tiem_goi_dau" && (
        <div className="gpn-qlist">
          <p>Chị Ngân: &quot;Ngồi xuống đây em, gội cái đầu cho mát, sạch sẽ thì làm gì cũng vui!&quot;</p>
          <p>Gội đầu: Sạch sẽ về đầy, Tâm trạng +{NEEDS_CONFIG.mood.sources.hair_wash?.gain} (1 lần vui/ngày). Mở từ Cấp {NEEDS_CONFIG.clean.unlockLevel}.</p>
          <button
            type="button"
            className="btn btn-primary"
            disabled={busy}
            onClick={() =>
              run(async () => {
                await api("v1/city/salon/wash", { method: "POST", headers: { "Idempotency-Key": crypto.randomUUID() } });
                return "✓ Gội đầu xong, thơm tho mát rượi! 🧴";
              }, "Chưa gội được, thử lại nhé")
            }
          >
            Gội đầu — {NEEDS_CONFIG.clean.salonPriceXu} Xu
          </button>
        </div>
      )}
      {poi === "tiem_may" && (
        <div className="gpn-qlist">
          <p>Hàng thời trang mới sẽ mở ở Task 57.</p>
        </div>
      )}
    </Sheet>
  );
}
