"use client";

import { playSound } from "@avoria/game-client/audio";
import { useEffect, useState } from "react";
import type { GameBridge } from "@avoria/game-client/bridge";
import { FISHING_CONFIG, NEEDS_CONFIG, PARK_POI_CODE, POI_SERVICE, POIS, REST_CONFIG, SHOP_MEALS, TEA_GREETINGS, TEA_MENU, type PoiService, type TeaMenuItem } from "@avoria/game-config";
import { idempotentApi, ApiError } from "../../lib/api";
import { AlertDialog, GamePanel, Sheet } from "../ui";
import wardrobeStyles from "../wardrobe/wardrobe.module.css";
import { usePurchaseConfirmation } from "../../hooks/use-purchase-confirmation";
import { NpcAffinity } from "../NpcAffinity";
import { SideQuestButton } from "../SideQuestButton";
import { FishingPanel } from "../FishingPanel";
import { JobPanel } from "../JobPanel";
import { TailorPanel } from "../TailorPanel";
import { TicketShopPanel } from "../TicketShopPanel";
import { FuelStation, VehiclePurchaseSheet, VehicleShop, type VehicleOrder, type VehicleState } from "../VehiclePanel";
import { mapIcon } from "../city-map-view";
import { TeaMenuSheet } from "./TeaMenuSheet";
import { BusinessPanel } from "./BusinessPanel";
import { CareerCenter } from "./CareerCenter";
import { WardPanel } from "./WardPanel";
import type { DailyQuestResponse } from "../QuestPanel";

// Thông báo HUD trên điện thoại chỉ rộng chừng nửa màn hình nên lời chào và phần thưởng hiện thành hai lần
const TEA_RESULT_TOAST_MS = 2200;

type Props = {
  bridge: GameBridge;
  onFoot: boolean;
  poi: string;
  level: number | undefined;
  side: DailyQuestResponse["side"];
  vehicleState: VehicleState;
  vehicleSelectionBlock: string | null;
  onVehicleState(update: (prev: VehicleState) => VehicleState): void;
  onClose(): void;
  onNavigate?(code:string): void;
  onOpenDrivingExam(): void;
  onOpenMinigame(): void;
  onOpenSide(code: string): void;
  onTalkBaTu(): void;
  onChanged(): Promise<void>;
  onToast(msg: string): void;
  /** Số dư và hàm cập nhật lạc quan cho bảng bán cá Ông Năm trong chòi câu. */
  gold: string | null;
  gems: number;
  onBalancePatch(deltaGold: number, deltaGems?: number): void;
  rt: Parameters<typeof JobPanel>[0]["rt"];
};

/** Bảng dịch vụ khi tới 1 điểm ngoài phố (ăn, nghỉ, xe, xăng, câu cá, gội đầu, cờ bàn đá). */
export function CityPoiSheet({ onNavigate, bridge, onFoot, poi, level, side, vehicleState, vehicleSelectionBlock, onVehicleState, onClose, onOpenDrivingExam, onOpenMinigame, onOpenSide, onTalkBaTu, onChanged, onToast, gold, gems, onBalancePatch, rt }: Props) {
  const [services, setServices] = useState(false);
  const [busy, setBusy] = useState(false);
  const def = POIS.find((p) => p.code === poi);
  const has = (s: PoiService) => !!def?.services?.includes(s);
  const shop = has(POI_SERVICE.PLAYER_SHOP) || has(POI_SERVICE.VEHICLE_SHOP) || has(POI_SERVICE.TICKET_SHOP);
  useEffect(() => {
    if (shop) playSound("door_shop");
  }, [poi, shop]);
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

  const purchase = usePurchaseConfirmation();
  const [order, setOrder] = useState<VehicleOrder>();
  const [teaMenu, setTeaMenu] = useState(false);
  // Gọi món quán Bà Tư: xong thì đóng menu, báo lời Bà Tư chào rồi mới tới phần thưởng (hai thông báo ngắn cho HUD điện thoại)
  const orderTea = (item: TeaMenuItem) =>
    run(async () => {
      const res = await idempotentApi<{ restMinutesToday: number; companion: { name: string } | null }>("v1/city/rest/start", {
        method: "POST", body: JSON.stringify({ poiCode: poi, item: item.code }),
      });
      setTeaMenu(false);
      setTimeout(
        () => onToast(`✓ ${[
          `${item.name}${item.energy > 0 ? ` +${item.energy} Thể lực` : ""}`,
          res.companion && `Ngồi cùng ${res.companion.name}: +${REST_CONFIG.companionEnergy} Thể lực`,
          `đã nghỉ ${res.restMinutesToday}/${REST_CONFIG.maxMinutesPerDay} phút hôm nay`,
        ].filter(Boolean).join(" · ")}`),
        TEA_RESULT_TOAST_MS,
      );
      return `✓ Bà Tư: "${TEA_GREETINGS[Math.floor(Math.random() * TEA_GREETINGS.length)]}"`;
    }, "Chưa thể gọi món lúc này");
  const updateVehicles = (next: VehicleState) => {
    onVehicleState(() => next);
    refresh();
  };
  if (def && has(POI_SERVICE.WARD_OFFICE)) {
    return <WardPanel rt={rt} poi={def} level={level ?? 1} onClose={onClose} onChanged={onChanged} onToast={onToast} />;
  }
  if (def && (has(POI_SERVICE.TAILOR) || has(POI_SERVICE.SALON))) {
    const salon = has(POI_SERVICE.SALON);
    return (
      <GamePanel
        size="lg"
        title={def.name}
        icon={<img className="hud-img" src={mapIcon(poi)} alt="" />}
        onClose={onClose}
      >
        <div className="gpn-qlist">
          <NpcAffinity poiCode={poi} />
          <SideQuestButton poiCode={poi} side={side} onOpen={onOpenSide} />
          <JobPanel onNavigate={onNavigate} poi={poi} level={level} rt={rt} onStarted={onClose} />
          {salon && (
            <div className={wardrobeStyles.salonWashCard}>
              <div className={wardrobeStyles.salonWashInfo}>
                <p>Chị Ngân: &quot;Ngồi xuống đây em, gội đầu cho mát hay đổi kiểu tóc mới nào!&quot;</p>
                <small>
                  Gội đầu: Sạch sẽ về đầy, Tâm trạng +{NEEDS_CONFIG.mood.sources.hair_wash?.gain} (1 lần vui/ngày). Mở từ Cấp {NEEDS_CONFIG.clean.unlockLevel}.
                </small>
              </div>
              <button
                type="button"
                className="gpn-btn sm"
                disabled={busy}
                onClick={() =>
                  run(async () => {
                    await idempotentApi("v1/city/salon/wash", { method: "POST" });
                    return "✓ Gội đầu xong, thơm tho mát rượi!";
                  }, "Chưa gội được, thử lại nhé")
                }
              >
                Gội đầu · {NEEDS_CONFIG.clean.salonPriceXu} Xu
              </button>
            </div>
          )}
          <TailorPanel mode={salon ? "salon" : "tailor"} onChanged={onChanged} onToast={onToast} />
        </div>
      </GamePanel>
    );
  }
  const fishingLocked = (level ?? 1) < FISHING_CONFIG.unlockLevel;
  if (def && has(POI_SERVICE.FISHING) && onFoot && !services && !fishingLocked) {
    return <FishingPanel bridge={bridge} poi={poi} level={level} gold={gold} gems={gems} onBalancePatch={onBalancePatch} onClose={onClose} onServices={def.npc || def.services?.some((s) => s !== POI_SERVICE.FISHING) ? () => setServices(true) : undefined} onToast={onToast} onChanged={onChanged} />;
  }

  return (
    <>
    <Sheet
      suspended={!!purchase.dialog || !!order || teaMenu}
      title={def?.name ?? "Ngoài phố"}
      onClose={onClose}
      icon={<img className="hud-img" src={mapIcon(poi)} alt="" />}
    >
      {has(POI_SERVICE.PLAYER_SHOP) ? <BusinessPanel rt={rt} navigate={onNavigate} poi={poi}/> : has(POI_SERVICE.JOB_CENTER) && onNavigate ? <CareerCenter rt={rt} navigate={onNavigate}/> : <NpcAffinity poiCode={poi} />}
      {has(POI_SERVICE.LICENSE_EXAM) && (
        <button type="button" className="gpn-btn" onClick={onOpenDrivingExam}>Trung tâm sát hạch</button>
      )}
      {poi !== PARK_POI_CODE && has(POI_SERVICE.MINIGAME) && (
        <button type="button" className="btn btn-primary" onClick={onOpenMinigame}>
          Sảnh trò chơi
        </button>
      )}
      {has(POI_SERVICE.TICKET_SHOP) && <TicketShopPanel onChanged={onChanged} onToast={onToast} />}
      <SideQuestButton poiCode={poi} side={side} onOpen={onOpenSide} />
      <JobPanel onNavigate={onNavigate} poi={poi} level={level} rt={rt} onStarted={onClose} />
      {has(POI_SERVICE.MEALS) && (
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
                  const res = await idempotentApi<{ recovered: number }>("v1/shop/eat", {
                    method: "POST", body: JSON.stringify({ mealCode: m.code }),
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
      {(has(POI_SERVICE.REST_TEA) || has(POI_SERVICE.REST_BENCH)) && (
        <div className="gpn-qlist">
          <p>
            Ngồi nghỉ 10 phút hồi Thể lực ×2 (tối đa {REST_CONFIG.maxMinutesPerDay} phút/ngày).
            {has(POI_SERVICE.REST_BENCH) && ` Mở từ Cấp ${REST_CONFIG.parkUnlockLevel}.`}
          </p>
          {has(POI_SERVICE.REST_TEA) ? (
            <button type="button" className="btn btn-primary" disabled={busy} onClick={() => setTeaMenu(true)}>
              Gọi món ({REST_CONFIG.teaPriceXu}–{TEA_MENU.huong_duong.priceXu} Xu · 10 phút ×2)
            </button>
          ) : (
            <button
              type="button"
              className="btn btn-primary"
              disabled={busy}
              onClick={() =>
                run(async () => {
                  const res = await idempotentApi<{ restMinutesToday: number }>("v1/city/rest/start", {
                    method: "POST", body: JSON.stringify({ poiCode: poi }),
                  });
                  return `✓ Bắt đầu nghỉ 10 phút (đã nghỉ ${res.restMinutesToday}/${REST_CONFIG.maxMinutesPerDay} phút hôm nay)`;
                }, "Chưa thể ngồi nghỉ lúc này")
              }
            >
              Ngồi ghế đá (Miễn phí · 10 phút ×2)
            </button>
          )}
          {has(POI_SERVICE.QUEST_GIVER) && (
            <button type="button" className="gpn-btn" onClick={onTalkBaTu}>
              Nói chuyện với Bà Tư (Nhiệm vụ)
            </button>
          )}
        </div>
      )}
      {has(POI_SERVICE.VEHICLE_SHOP) && level !== undefined && (
        <VehicleShop
          onRegistered={({ kind, plate, registeredAt }) => onVehicleState((prev) => ({
            ...prev,
            vehicles: prev.vehicles.map((v) => v.kind === kind ? { ...v, plate, registeredAt } : v),
          }))}
          selectionBlock={vehicleSelectionBlock}
          onPlatePurchase={setOrder}
          confirmPurchase={purchase.request}
          shop={poi}
          level={level}
          state={vehicleState}
          onToast={onToast}
          onChanged={updateVehicles}
        />
      )}
      {has(POI_SERVICE.FUEL) && (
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
      {has(POI_SERVICE.FISHING) && (fishingLocked
        ? <p>Câu cá mở ở Cấp {FISHING_CONFIG.unlockLevel}.</p>
        : onFoot
        ? <button type="button" className="gpn-btn" onClick={() => setServices(false)}>Câu cá</button>
        : <p>Hãy xuống xe và kết thúc chuyến đi trước khi câu cá.</p>)}
    </Sheet>
    {order && <VehiclePurchaseSheet order={order} onChanged={updateVehicles} onClose={() => setOrder(undefined)} />}
    {purchase.dialog && <AlertDialog {...purchase.dialog} />}
    {teaMenu && (
      <TeaMenuSheet
        poi={poi}
        gold={gold}
        busy={busy}
        onClose={() => setTeaMenu(false)}
        onOrder={(item) => void orderTea(TEA_MENU[item])}
      />
    )}
    </>
  );
}
