"use client";

import { BatchBar } from "../../components/BatchBar";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { onPause3d } from "../../lib/pause-3d";
import { createPortal } from "react-dom";
// Nhập riêng bridge để three.js không lọt vào bundle tải đầu (GameCanvas tải sau qua dynamic)
import { createGameBridge } from "@avoria/game-client/bridge";
import { applyVehiclesConfig, INTERIORS, DEFAULT_GAMEPLAY_CONFIG, DIG_CONFIG, LIVESTOCK_CONFIG, isMinigameVenue, NPCS, HANG_HANH, POI_SERVICE, POIS, VEHICLES, type BarnType, type VehicleCode, type VehicleDef } from "@avoria/game-config";
import { VehicleGauge, type VehicleState } from "../../components/VehiclePanel";
import { GaragePanel } from "../../components/GaragePanel";
import { useChargeLeft } from "../../hooks/use-charge-left";
import { CityPoiNav } from "../../components/CityPoiNav";
import { PhonePanel, type PhoneApp } from "../../components/PhonePanel";
import { VetPanel, type DogView } from "../../components/VetPanel";
import { DecorBar } from "../../components/DecorBar";
import { MinigamePanel } from "../../components/minigame/MinigamePanel";
import { CityPoiSheet } from "../../components/play/CityPoiSheet";
import { JobTracker, jobAt } from "../../components/JobPanel";
import { ExpandPlotSheet } from "../../components/play/ExpandPlotSheet";
import { HomeSheet } from "../../components/play/HomeSheet";
import { ChatReportSheet } from "../../components/play/ChatReportSheet";
import { useFarm } from "../../hooks/use-farm";
import { useBadges } from "../../hooks/use-badges";
import { useGuidance } from "../../hooks/use-guidance";
import { useCity } from "../../hooks/use-city";
import { ApiRoutes, type LobbyAck, type MinigameCode, type MinigameVenue, type TableSpot, type TableView } from "@avoria/contracts";
import { PlotPanel, TreePanel } from "../../components/PlotPanel";
import { Hud, type Profile } from "../../components/Hud";
import { PlayLoading } from "../../components/play/PlayLoading";
import { InventoryPanel } from "../../components/InventoryPanel";
import { NpcShopPanel } from "../../components/NpcShopPanel";
import { GiftPanel } from "../../components/GiftPanel";
import { QuestPanel } from "../../components/QuestPanel";
import { FriendsPanel, type VisitFarmData } from "../../components/FriendsPanel";
import { OrdersPanel } from "../../components/OrdersPanel";
import { BarnPanel, type BarnView } from "../../components/BarnPanel";
import { KitchenPanel } from "../../components/KitchenPanel";
import { MarketPanel } from "../../components/MarketPanel";
import { CityIntroOverlay, TutorialOverlay, TutorialPin } from "../../components/TutorialOverlay";
import { NPC_NAME, StoryDialog, StoryPin, needLine } from "../../components/StoryDialog";
import { UnlockCard } from "../../components/UnlockCard";
import { MailPanel } from "../../components/MailPanel";
import { api, ApiError, hasSession, logout, refreshSession, setReconnectListener } from "../../lib/api";
import { loadSettings } from "../../lib/settings";
import type { CharacterLook } from "@avoria/contracts";

// WebGL/WebGPU chỉ chạy trên trình duyệt
const GameCanvas = dynamic(
  () => import("@avoria/game-client").then((m) => m.GameCanvas),
  { ssr: false },
);

const BABY_ANIMAL_SCALE = 0.58;
/** Tỉ lệ kích thước (0.58–1) thuần hiển thị: vật nuôi mới mua lớn dần trong chu kỳ đầu. */
function animalGrowthScale(a: BarnView["animals"][number], now: number) {
  const cfg = LIVESTOCK_CONFIG[a.species];
  const cycleMs = cfg.cycleMinutes * 60_000;
  if (cfg.kind === "MEAT") {
    if (a.pendingCycles > 0) return 1;
    if (!a.readyAt) return BABY_ANIMAL_SCALE;
    const p = Math.min(1, Math.max(0, 1 - (Date.parse(a.readyAt) - now) / cycleMs));
    return BABY_ANIMAL_SCALE + (1 - BABY_ANIMAL_SCALE) * p;
  }
  if (!a.createdAt) return 1;
  const p = Math.min(1, Math.max(0, (now - Date.parse(a.createdAt)) / cycleMs));
  return BABY_ANIMAL_SCALE + (1 - BABY_ANIMAL_SCALE) * p;
}

type Me = {
  player: Omit<Profile, "gold" | "gems"> & {
    activeVehicle?: VehicleCode | null;
    vehicles?: VehicleState["vehicles"];
    hasDog?: boolean;
    inCity?: boolean;
    restUntil?: string | null;
    restMinutesToday?: number;
    unlockedEmotes?: string[];
  };
  wallet: { gold: string; gems: number; tickets?: number } | null;
  character: (CharacterLook & { appearanceSetAt: string | null; owned: string[] }) | null;
  home: { houseLevel: number } | null;
};

export default function PlayPage() {
  const router = useRouter();
  const bridge = useMemo(createGameBridge, []);
  const [profile, setProfile] = useState<Profile | null>(null);
  // Bàn minigame 3D đang mở thì dừng vòng render cảnh phố (sự kiện từ lib/pause-3d)
  const [paused3d, setPaused3d] = useState(false);
  useEffect(() => onPause3d(setPaused3d), []);
  const [error, setError] = useState<string | null>(null);
  const [reconnecting, setReconnecting] = useState(false);
  const [inventory, setInventory] = useState(false);
  const [npc, setNpc] = useState<"sau" | "tin" | null>(null);
  const [giftOpen, setGiftOpen] = useState(false);
  const [questOpen, setQuestOpen] = useState(false);
  const { farm, farmRef, visiting, visitingRef, setVisit, patchPlot, patchPlots, refreshFarm, refreshVisit, resendScene } = useFarm(bridge);
  const bagItems = useCallback(() => farmRef.current?.items, [farmRef]);
  const { badges, daily, refreshBadges } = useBadges(bagItems);
  const [sideOpen, setSideOpen] = useState<string | null>(null);
  const [friendsOpen, setFriendsOpen] = useState(false);
  const [kitchenOpen, setKitchenOpen] = useState(false);
  const [marketOpen, setMarketOpen] = useState(false);
  const [ordersOpen, setOrdersOpen] = useState(false);
  const [mailOpen, setMailOpen] = useState(false);
  const [barnOpen, setBarnOpen] = useState<BarnType | null>(null);
  const [guest, setGuest] = useState(false);
  const [selectedPlot, setSelectedPlot] = useState<number | null>(null);
  const [plotAt, setPlotAt] = useState<[number, number]>([0, 0]);
  const [toast, setToast] = useState<string | null>(null);
  const [sceneReady, setSceneReady] = useState(false);
  const [sceneLoading, setSceneLoading] = useState<{ label?: string; description?: string; progress?: number } | null>(null);
  const initialSettings = useMemo(loadSettings, []);
  const [phoneOpen, setPhoneOpen] = useState(false);
  const [mapOpen, setMapOpen] = useState(false);
  const [navTarget, setNavTarget] = useState<string | null>(null);
  const [vetOpen, setVetOpen] = useState<"clinic" | "farm" | null>(null);
  const [cityPoi, setCityPoi] = useState<string | null>(null);
  const [mgVenue, setMgVenue] = useState<MinigameVenue | null>(null);
  // bàn trong Cung Giải Trí: sảnh lọc theo trò của bàn
  const [mgGame, setMgGame] = useState<MinigameCode | undefined>();
  // Bấm E ở một bàn 3D: ngồi vào đúng bàn đó (phòng + chỉ số bàn)
  const [mgSpot, setMgSpot] = useState<TableSpot | undefined>();
  const [mgTable, setMgTable] = useState<TableView | null>(null);
  const [vehicleState, setVehicleState] = useState<VehicleState>({ active: null, vehicles: [] });
  const [garageOpen, setGarageOpen] = useState(false);
  const [autoRideCity, setAutoRideCity] = useState(false);
  const [rideSpeed, setRideSpeed] = useState(0);
  const [ridePushing, setRidePushing] = useState(false);
  const [riding, setRiding] = useState(false);
  const activeVehicle = vehicleState.vehicles.find((v) => v.kind === vehicleState.active);
  const activeCharging = useChargeLeft(activeVehicle?.chargeUntil);
  const [hasDog, setHasDog] = useState(false);
  const [dog, setDog] = useState<DogView | null>(null);
  const serverInCityRef = useRef(false);
  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(null), 3500);
    return () => clearTimeout(id);
  }, [toast]);
  // Giá/cấp/tốc độ xe theo bản Admin đã publish; lỗi thì giữ số mặc định trong code
  useEffect(() => {
    api<{ config: { vehicles?: Record<string, VehicleDef> } }>("v1/config")
      .then((r) => r.config.vehicles && applyVehiclesConfig(r.config.vehicles))
      .catch(() => {});
  }, []);
  const [selectedTree, setSelectedTree] = useState<string | null>(null);
  const [buyPlot, setBuyPlot] = useState<number | null>(null);

  // Nhân vật + màu cho cảnh; chỉ cập nhật khi đổi để không dựng lại nhân vật mỗi phút
  const [look, setLook] = useState<CharacterLook | null>(null);
  const [houseLevel, setHouseLevel] = useState<1 | 2 | 3>(1);
  const [homeOpen, setHomeOpen] = useState(false);

  const load = useCallback(async () => {
    try {
      const me = await api<Me>("v1/characters/me");
      if (!me.character?.appearanceSetAt) return router.replace("/create");
      const next = { preset: me.character.preset, colors: me.character.colors };
      setLook((prev) => (JSON.stringify(prev) === JSON.stringify(next) ? prev : next));
      setHouseLevel(Math.min(3, Math.max(1, me.home?.houseLevel ?? 1)) as 1 | 2 | 3);
      setVehicleState({ active: me.player.activeVehicle ?? null, vehicles: me.player.vehicles ?? [] });
      setHasDog(!!me.player.hasDog);
      serverInCityRef.current = !!me.player.inCity;
      setProfile({
        ...me.player,
        gold: me.wallet?.gold ?? "0",
        gems: me.wallet?.gems ?? 0,
        tickets: me.wallet?.tickets ?? 0,
      });
      setError(null);
    } catch (e) {
      if (e instanceof ApiError && e.status === 401)
        return router.replace("/login");
      setError(e instanceof ApiError ? e.message : "Không tải được nhân vật");
    }
  }, [router]);

  const enterVisit = useCallback((visit: VisitFarmData) => {
    setSelectedPlot(null); setSelectedTree(null); setBuyPlot(null);
    setVisit(visit);
  }, [setVisit]);

  const goHome = useCallback(() => {
    setSelectedPlot(null);
    setVisit(null);
  }, [setVisit]);

  // Mở trang (hoặc F5) thì access token trong bộ nhớ đã mất: lấy lại bằng cookie refresh.
  // shortcut: chưa có phiên thì vào xem cảnh 3D dạng khách (không HUD), bỏ khi mở chơi thật — trả lại router.replace("/login").
  // Chuồng trong cảnh theo dữ liệu thật: tải lại mỗi khi vườn đổi (mua/cho ăn/nâng chuồng đều gọi refreshAll → farm mới)
  const level = profile?.level;
  useEffect(() => {
    if (!hasDog) return;
    let active = true;
    api<DogView>(ApiRoutes.SOCIAL.DOG)
      .then((result) => { if (active) setDog((prev) => prev ?? result); })
      .catch(() => undefined);
    return () => { active = false; };
  }, [hasDog]);
  useEffect(() => {
    if (!level) return;
    if (visiting) {
      // chưa có API xem chuồng nhà bạn: vẽ đủ 3 chuồng bậc 1 trống như trước
      bridge.send({ type: "setBarns", level, visit: true, barns: ["CHICKEN", "COW", "PIG"].map((type) => ({ type, tier: 1, animals: [] })) });
      return;
    }
    let active = true;
    api<BarnView[]>("v1/livestock/barns")
      .then((all) => {
        if (!active) return;
        const now = Date.now() + (farm?.offset ?? 0);
        bridge.send({
          type: "setBarns",
          level,
          visit: false,
          barns: all.map((b) => ({
            type: b.type,
            tier: b.tier,
            animals: b.animals.map((a) => a.species),
            scales: b.animals.map((a) => animalGrowthScale(a, now)),
            feedRatio: b.troughCapacity > 0 ? Math.min(1, b.feedPortions / b.troughCapacity) : 0,
          })),
        });
      })
      .catch(() => undefined);
    return () => { active = false; };
  }, [bridge, level, visiting, farm]);

  const refreshAll = useCallback(async () => {
    await Promise.all([refreshFarm(), load(), refreshBadges(), refreshVisit()]);
  }, [refreshFarm, load, refreshBadges, refreshVisit]);

  const {
    story, sideQuests, activeTutorial, tutorialStep, tutorialTotal, tutorialHint, tutorialHudGuide,
    guide, mapMarks, lastHighlight,
    tutorialOpen, setTutorialOpen, tutorialIntro, markIntroSeen, reopenTutorial,
    cityIntroOpen, triggerCityIntro, closeCityIntro,
    storyOpen, setStoryOpen, unlock, closeUnlock, unlockGuide, setUnlockGuide,
  } = useGuidance({ bridge, profile, guest, daily, farm, visiting: !!visiting, sceneReady, refreshFarm });
  // Đi-tới-rồi-làm: giữ thao tác chờ theo id, cảnh báo walkDone thì chạy (tới nơi) hoặc bỏ (người chơi tự đi chỗ khác)
  const walkSeq = useRef(0);
  const walkRuns = useRef(new Map<number, () => void>());
  // đổi vườn (đi thăm / về nhà): bỏ thao tác đang chờ, không gửi nhầm sang vườn cũ
  useEffect(() => { walkRuns.current.clear(); }, [visiting?.owner.username]);
  const walkThen = useCallback((run: () => void, to: Omit<Extract<Parameters<typeof bridge.send>[0], { type: "walkTo" }>, "type" | "id">) => {
    const id = ++walkSeq.current;
    walkRuns.current.set(id, run);
    bridge.send({ type: "walkTo", id, ...to });
  }, [bridge]);

  useEffect(() => {
    // vừa đăng nhập xong (token còn trong bộ nhớ) thì vào luôn; chỉ F5/mở tab mới mới cần refresh bằng cookie
    setReconnectListener(setReconnecting);
    (hasSession() ? Promise.resolve(true) : refreshSession())
      .then((ok) => (ok ? load() : setGuest(true)))
      // thử lại hết mà máy chủ vẫn không trả lời: màn chờ báo lỗi + nút thử lại, không đá sang chế độ khách
      .catch((e) => setError(e instanceof ApiError ? e.message : "Không kết nối được máy chủ."));
    return () => setReconnectListener(null);
  }, [load]);

  // Thể lực hồi theo thời gian: cập nhật mỗi phút và khi quay lại tab
  useEffect(() => {
    if (guest) return;
    const id = setInterval(load, 60_000);
    window.addEventListener("focus", load);
    return () => {
      clearInterval(id);
      window.removeEventListener("focus", load);
    };
  }, [load, guest]);

  useEffect(() => {
    if (!profile || guest) return;
    const refresh = () => {
      refreshFarm().catch((e) => setError(e instanceof ApiError ? e.message : "Không tải được nông trại."));
      void refreshBadges();
    };
    refresh();
    const id = setInterval(refresh, 30_000);
    return () => clearInterval(id);
  }, [Boolean(profile), guest, refreshFarm, refreshBadges]);


  const closeInventory = useCallback(() => setInventory(false), []);
  const closeNpc = useCallback(() => setNpc(null), []);
  const closeGift = useCallback(() => setGiftOpen(false), []);
  const closeQuest = useCallback(() => setQuestOpen(false), []);
  const closeFriends = useCallback(() => setFriendsOpen(false), []);
  const closeOrders = useCallback(() => setOrdersOpen(false), []);
  const closeMail = useCallback(() => setMailOpen(false), []);
  const closeModals = useCallback(() => {
    setInventory(false); setNpc(null); setGiftOpen(false); setQuestOpen(false);
    setFriendsOpen(false); setOrdersOpen(false); setMailOpen(false); setBarnOpen(null);
    setKitchenOpen(false); setMarketOpen(false); setGarageOpen(false);
    setPhoneOpen(false); setMapOpen(false); setVetOpen(null); setCityPoi(null);
    setSelectedPlot(null); setSelectedTree(null); setBuyPlot(null);
  }, []);
  const patchBalance = useCallback((deltaGold: number, deltaGems = 0) => {
    setProfile((prev) => {
      if (!prev) return prev;
      const nextGold = BigInt(prev.gold) + BigInt(Math.trunc(deltaGold));
      return {
        ...prev,
        gold: (nextGold < 0n ? 0n : nextGold).toString(),
        gems: Math.max(0, prev.gems + deltaGems),
      };
    });
  }, []);

  const {
    place, placeKnown, interior, interiorRoom, sceneFade, enterInterior, leaveInterior, citySpawn, cityErr, cityReconnecting, realtimeRef,
    chat, reportMsg, setReportMsg, joinCity, leaveCity, sendMove, sendChat,
  } = useCity({
    bridge, profile, guest, serverInCityRef, closeModals,
    onToast: setToast,
    onVehicleFuel: (ev) => setVehicleState((prev) => ({
      ...prev,
      vehicles: prev.vehicles.map((v) => (v.kind === ev.kind ? { ...v, fuelM: ev.fuelM, chargeUntil: ev.chargeUntil } : v)),
    })),
    onMinigameState: (t) => {
      setMgTable(t);
      if (t) { setMgGame(undefined); setMgVenue(t.venue); }
    },
    onJobFinished: () => void load(),
  });

  // Từ phố bước vào Cung Giải Trí thì bảng chọn bàn tự mở (đổi tầng không mở lại); khách đóng bảng để tự đi tới bàn
  const prevInterior = useRef<string | null>(null);
  useEffect(() => {
    const from = prevInterior.current;
    prevInterior.current = interior;
    if (!interior || from === interior || !isMinigameVenue(interior) || INTERIORS[interior]?.kind !== "game_hall") return;
    setMgGame(undefined);
    setMgSpot(undefined);
    setMgVenue(interior);
  }, [interior]);

  // Vào bàn ở tầng khác (bấm trong bảng, mã bạn bè, tự gắn bàn trống) thì tự sang tầng đó để ngồi đúng ghế
  const tableRoom = mgTable?.venue === interior ? mgTable?.spot?.room : undefined;
  useEffect(() => {
    if (interior && tableRoom && tableRoom !== interiorRoom) enterInterior(interior, tableRoom);
  }, [mgTable?.id, tableRoom]); // eslint-disable-line react-hooks/exhaustive-deps -- chỉ chạy khi đổi bàn, không chạy lại khi đổi tầng xong

  // Trong Cung Giải Trí: tải sảnh định kỳ để biển trên từng bàn 3D hiện số bàn/người/mức cược
  useEffect(() => {
    const room = interior ? INTERIORS[interior] : undefined;
    if (room?.kind !== "game_hall" || !isMinigameVenue(room.poi)) return;
    const venue = room.poi;
    let alive = true;
    const load = () =>
      realtimeRef.current
        ?.minigame<LobbyAck | { ok: false }>("MINIGAME_LOBBY", { venue })
        // biển trên bàn 3D chỉ lấy bàn gắn chỗ của phòng mình đang đứng
        .then((r) => { if (alive && r.ok) bridge.send({ type: "hallTables", tables: r.tables.filter((t) => t.spot?.room === interiorRoom) }); })
        .catch(() => undefined);
    void load();
    const t = setInterval(load, 5_000);
    return () => { alive = false; clearInterval(t); };
    // vừa ngồi/rời bàn thì tải ngay để nhân vật vào/ra ghế không chờ tới lượt 5 giây
  }, [interior, interiorRoom, bridge, realtimeRef, mgTable?.id, mgTable?.mySeat]);

  // Lần đầu bước chân ra phố thì hiện hộp thoại hướng dẫn nhanh của Bà Tư
  useEffect(() => {
    if (place === "city") triggerCityIntro();
  }, [place, triggerCityIntro]);

  useEffect(() => bridge.onEvent((event) => {
    if (event.type === "ready") { setSceneReady(true); bridge.send(lastHighlight.current); }
    if (event.type === "sceneLoading") {
      setSceneLoading(event.active ? { label: event.label, description: event.description, progress: event.progress } : null);
      return;
    }
    if (event.type === "walkDone") {
      const run = walkRuns.current.get(event.id);
      walkRuns.current.delete(event.id);
      if (run && event.ok) run();
      else if (run) setToast("Đã huỷ thao tác vì bạn đi chỗ khác");
    }
    if (event.type === "ready") resendScene();
    if (event.type === "cityMove") {
      const sp = event.riding ? (event.speed ?? 0) : 0;
      setRiding(!!event.riding);
      setRidePushing(!!event.pushing);
      setRideSpeed((prev) => (Math.round(prev * 3.6) !== Math.round(sp * 3.6) || (sp === 0 && prev !== 0) ? sp : prev));
      sendMove(event.x, event.y, event.riding);
      return;
    }
    if (event.type === "returnFarm") { leaveCity(); return; }
    if (event.type === "leaveInterior") { closeModals(); leaveInterior(); return; }
    if (event.type === "changeFloor" && interior) {
      const hall = INTERIORS[interior];
      const next = interiorRoom + event.dir;
      if (hall?.kind !== "game_hall" || next < 1 || next > hall.floors) { setToast("Đây là tầng cao nhất"); return; }
      closeModals();
      enterInterior(interior, next);
      return;
    }
    if (event.type === "enterCity") {
      if (!profile) { setToast("Đăng nhập để ra phố gặp mọi người"); return; }
      if (visitingRef.current) { setToast("Hãy về vườn nhà trước khi ra phố"); return; }
      closeModals();
      joinCity();
      return;
    }
    if (!profile) return;
    if (event.type === "openCityPoi") {
      closeModals();
      // POI có NPC đứng: báo server "đã nói chuyện" (nhiệm vụ S13/S20); server tự kiểm khoảng cách và giờ đứng
      const poiNpc = NPCS.find((n) => n.schedule.some((s) => s.poi === event.code));
      const nudge = poiNpc && needLine(poiNpc.name, profile);
      if (nudge) setToast(nudge);
      if (poiNpc)
        void api("v1/city/npc/talk", { method: "POST", body: JSON.stringify({ poiCode: event.code }) })
          .then(() => refreshBadges())
          .catch(() => undefined);
      // Showroom: ngoài phố bấm E là bước vào phòng; trong phòng bấm E mới mở bảng mua
      // POI có phòng trong nhà (INTERIORS): ngoài phố bước vào cửa là vào phòng; trong phòng bấm E mới mở bảng mua
      const room = !interior && Object.entries(INTERIORS).find(([, r]) => r.poi === event.code);
      if (room) { enterInterior(room[0]); return; }
      const services = POIS.find((p) => p.code === event.code)?.services ?? [];
      // điểm chỉ có 1 dịch vụ dạng bảng riêng thì mở thẳng bảng đó; còn lại hiện bảng điểm phố
      const only = services.length === 1 ? services[0] : undefined;
      if (only === POI_SERVICE.SEED_SHOP) { setNpc("sau"); return; }
      if (only === POI_SERVICE.BUY_PRODUCE) { setNpc("tin"); return; }
      if (only === POI_SERVICE.MARKET) { setMarketOpen(true); return; }
      if (only === POI_SERVICE.VET) { setVetOpen("clinic"); return; }
      if ((only === POI_SERVICE.MINIGAME || event.slot !== undefined || event.game) && isMinigameVenue(event.code)) {
        setMgGame(event.game);
        setMgSpot(event.slot !== undefined ? { room: interiorRoom, slot: event.slot } : undefined);
        setMgVenue(event.code);
        return;
      }
      if (services.length || jobAt(event.code)) { setCityPoi(event.code); return; }
      const poi = POIS.find((p) => p.code === event.code);
      if (poi) setToast(`${poi.name} — sắp mở (cần Lv ${poi.minLevel})`);
      return;
    }
    if (event.type === "openPlot") { closeModals(); setPlotAt(event.at); setSelectedPlot(event.plotIndex); }
    if (event.type === "openTree") {
      if (visitingRef.current) return setToast("Đang thăm vườn bạn bè");
      closeModals(); setSelectedTree(event.code);
    }
    if (event.type === "buyPlot") {
      if (visitingRef.current) return setToast("Đang thăm vườn bạn bè");
      closeModals(); setBuyPlot(event.plotIndex);
    }
    if (event.type === "openWell") {
      if (visitingRef.current) return setToast("Giếng nhà bạn bè, về vườn mình rồi tắm nhé");
      const spot = event.spot ?? "well";
      void api("v1/characters/me/wash", { method: "POST", body: JSON.stringify({ spot }) })
        .then(() => { setToast(spot === "bath" ? "Dội mấy gáo nước chum mát lạnh, khoan khoái hẳn! 🛁" : "Múc gầu nước giếng mát rượi, sạch sẽ thơm tho rồi! 🧼"); return refreshAll(); })
        .catch((e: unknown) => setToast(e instanceof Error ? e.message : "Chưa tắm được, thử lại nhé"));
      return;
    }
    if (event.type === "openBarn") {
      if (visitingRef.current) return setToast("Đang thăm vườn bạn bè");
      closeModals(); setBarnOpen(event.barn);
    }
    if (event.type === "openKennel" && !visitingRef.current) {
      closeModals();
      setVetOpen("farm");
    }
    if (event.type === "openGarage") {
      if (visitingRef.current) return setToast("Lán xe nhà bạn bè");
      closeModals();
      setGarageOpen(true);
    }
    if (event.type === "openNpc") {
      if (visitingRef.current) return setToast("Đang thăm vườn bạn bè");
      setSelectedPlot(null); setSelectedTree(null); setBuyPlot(null);
      setInventory(false); setGiftOpen(false); setQuestOpen(false);
      setFriendsOpen(false); setOrdersOpen(false); setMailOpen(false); setBarnOpen(null);
      setKitchenOpen(false); setMarketOpen(false);
      const nudge = needLine(NPC_NAME[{ sau: "chu_sau", tin: "anh_tin", tu: "ba_tu" }[event.npc]]!, profile);
      if (nudge) setToast(nudge);
      // đang giao dịch với 1 NPC thì bỏ qua lệnh mở NPC khác (tránh mất form đang nhập)
      // Bà Tư: thoại dẫn dắt (chưa có bảng) — tạm mở Nhiệm vụ
      if (event.npc === "tu") { setNpc(null); if (activeTutorial) { reopenTutorial(); } else setQuestOpen(true); return; }
      setNpc((prev) => prev ?? (event.npc as "sau" | "tin"));
    }
  }), [bridge, profile, resendScene, visitingRef, closeModals, activeTutorial, leaveCity, joinCity, sendMove, refreshBadges, refreshAll, interior, interiorRoom, enterInterior, leaveInterior]);

  const dogOwned = hasDog || !!dog?.owned;
  const dogLocked = !dogOwned && (level ?? 0) < DEFAULT_GAMEPLAY_CONFIG.steal.dog.unlockLevel;
  const fedUntil = dog?.fedUntil ?? null;
  const clockOffset = farm?.offset ?? 0;
  const visitDog = visiting?.guardDog;
  const guardDog = useMemo(() => visiting
    // vườn bạn: chỉ có cũi khi chủ đã nuôi chó; chó no thì chạy ra sủa khách
    ? visitDog ? { owned: true, fedUntil: visitDog.fedUntil, clockOffset, guardVisitor: true } : undefined
    : level !== undefined ? { owned: dogOwned, locked: dogLocked, fedUntil, clockOffset } : undefined,
    [visiting, visitDog, level, dogOwned, dogLocked, fedUntil, clockOffset]);

  // Chỉ mount GameCanvas lần đầu sau khi biết đang ở vườn hay ở phố (tránh dựng thừa Nông trại rồi mới nhảy ra Phố);
  // đã mount rồi thì giữ nguyên để không khởi tạo lại WebGPURenderer khi đi qua lại vườn ↔ phố.
  const canvasMountedRef = useRef(false);
  if (guest || (placeKnown && place !== "toCity")) canvasMountedRef.current = true;

  return (
    <main
      style={{
        position: "fixed",
        inset: 0,
        overflow: "hidden",
        touchAction: "none",
      }}
    >
      <div className={`scene-fade${sceneFade ? " is-on" : ""}`} aria-hidden={!sceneFade}>
        <span>{sceneFade}</span>
      </div>
      {canvasMountedRef.current && (
        <GameCanvas
          bridge={bridge}
          initialQuality={initialSettings.quality}
          initialLimitFps={initialSettings.limitFps}
          place={place === "city" ? (interior ? "interior" : "city") : "farm"}
          interior={interior}
          interiorRoom={interiorRoom}
          citySpawn={citySpawn}
          // Xe đang cắm sạc: coi như chưa có xe để nhân vật tự xuống xe
          vehicle={activeCharging > 0 ? null : vehicleState.active}
          hasCar={vehicleState.vehicles.some((v) => VEHICLES[v.kind]?.kind === "car")}
          fuelM={activeVehicle?.fuelM}
          autoRide={autoRideCity}
          guardDog={guardDog}
          dirty={!!profile?.dirty}
          character={look ?? undefined}
          houseLevel={(visiting ? Math.min(3, Math.max(1, visiting.houseLevel)) : houseLevel) as 1 | 2 | 3}
          selfPlayerId={profile?.id}
          paused={paused3d}
        />
      )}
      {place === "city" && (
        <VehicleGauge
          speed={rideSpeed}
          pushing={ridePushing}
          riding={riding}
          state={vehicleState}
          onToast={setToast}
          onToggleRide={() => bridge.send({ type: "toggleRide" })}
          onCycleView={() => bridge.send({ type: "cycleRideView" })}
          onCharged={(kind) => {
            setVehicleState((prev) => ({
              ...prev,
              vehicles: prev.vehicles.map((v) => (v.kind === kind ? { ...v, chargeUntil: null } : v)),
            }));
            void refreshAll().catch(() => undefined);
          }}
          onSelect={async (kind) => {
            try {
              setVehicleState(await api<VehicleState>("v1/city/vehicles/active", {
                method: "POST",
                body: JSON.stringify({ kind }),
              }));
              bridge.send({ type: "toggleRide", on: kind !== null });
            } catch (e) {
              setToast(e instanceof ApiError ? e.message : "Chưa đổi được xe");
            }
          }}
        />
      )}
      {profile && (
        <Hud
          profile={profile}
          bridge={bridge}
          guide={unlockGuide ?? tutorialHudGuide ?? guide.hud}
          onGuided={() => setUnlockGuide(undefined)}
          pinned={
            !visiting && activeTutorial ? (
              <TutorialPin
                quest={activeTutorial}
                step={tutorialStep}
                total={tutorialTotal}
                hint={tutorialHint}
                onOpen={() => { closeModals(); reopenTutorial(); }}
              />
            ) : story && !activeTutorial && !visiting ? (
              <StoryPin story={story} onOpen={() => { closeModals(); setStoryOpen(true); }} />
            ) : null
          }
          chat={{
            active: place === "city",
            ...chat,
            onSend: sendChat,
            onEmote: (code) => {
              realtimeRef.current?.sendEmote(code);
            },
            onReport: setReportMsg,
          }}
          questBadge={badges.quest}
          giftBadge={badges.gift}
          friendBadge={badges.friend}
          orderBadge={badges.order}
          mailBadge={badges.mail}
          locationName={interior === HANG_HANH ? INTERIORS[interior]?.name : undefined}
          outdoorPosition={place === "city" && !interior ? citySpawn : undefined}
          visiting={visiting?.owner ?? null}
          onGoHome={goHome}
          onInventory={() => { closeModals(); setInventory(true); }}
          onShop={() => { closeModals(); setNpc("sau"); }}
          onSell={() => { closeModals(); setNpc("tin"); }}
          onGifts={() => { closeModals(); setGiftOpen(true); }}
          onQuests={() => { closeModals(); setQuestOpen(true); }}
          onFriends={() => { closeModals(); setFriendsOpen(true); }}
          onOrders={() => { closeModals(); setOrdersOpen(true); }}
          onMail={() => { closeModals(); setMailOpen(true); }}
          onKitchen={() => { closeModals(); setKitchenOpen(true); }}
          onMarket={() => { closeModals(); setMarketOpen(true); }}
          onPhone={() => { closeModals(); setPhoneOpen(true); }}
          onLogout={async () => {
            await logout();
            router.replace("/login");
          }}
        />
      )}
      {/* Trong Cung Giải Trí: nút cố định mở lại bảng chọn bàn bất cứ lúc nào (khách cũng có thể tự đi tới bàn bấm E) */}
      {place === "city" && interior && INTERIORS[interior]?.kind === "game_hall" && isMinigameVenue(interior) && !mgVenue && (
        <button type="button" className="hall-pick" onClick={() => { setMgGame(undefined); setMgSpot(undefined); setMgVenue(interior); }}>
          🎲 Chọn bàn
        </button>
      )}
      {place === "farm" && !visiting && farm && profile && (
        <BatchBar plots={farm.plots} level={profile.level} items={farm.items} offset={farm.offset} onPatch={patchPlots} onDone={() => void refreshAll().catch(() => undefined)} onToast={setToast} />
      )}
      {place === "farm" && !visiting && farm && profile && (
        <DecorBar bridge={bridge} items={farm.items} onChanged={refreshAll} onToast={setToast} />
      )}
      {place === "city" && interior !== HANG_HANH && (
        <CityPoiNav
          bridge={bridge}
          inCity={place === "city"}
          level={profile?.level}
          initialPos={citySpawn}
          mapOpen={mapOpen}
          onMapOpenChange={setMapOpen}
          targetCode={navTarget}
          onTargetCodeChange={setNavTarget}
          onReturnFarm={leaveCity}
          onNotice={setToast}
          marks={mapMarks}
        />
      )}
      {/* Đưa bảng ra ngoài canvas để touch-action của cảnh không chặn cuộn trên mobile. */}
      {inventory && createPortal(
        <InventoryPanel
          onClose={closeInventory}
          onSell={() => { setInventory(false); setNpc("tin"); }}
          onPlantSeed={(item) => { setInventory(false); setToast(`Bấm vào ô đất trống để gieo ${item.name}`); }}
          onUseFertilizer={(item) => { setInventory(false); setToast(`Bấm vào ô đất đang lớn để bón ${item.name}`); }}
          onChanged={() => void refreshAll().catch(() => undefined)}
          onToast={setToast}
        />,
        document.body,
      )}
      {npc && createPortal(
        <NpcShopPanel
          key={npc}
          npc={npc}
          level={profile?.level ?? 1}
          gold={profile?.gold ?? null}
          gems={profile?.gems ?? 0}
          onClose={closeNpc}
          onChanged={() => void refreshAll().catch(() => undefined)}
          onBalancePatch={patchBalance}
          onToast={setToast}
        />,
        document.body,
      )}
      {giftOpen && createPortal(
        <GiftPanel
          onClose={closeGift}
          onChanged={() => void refreshAll().catch(() => undefined)}
          onBalancePatch={(d) => patchBalance(d)}
          onToast={setToast}
        />,
        document.body,
      )}
      {questOpen && createPortal(
        <QuestPanel
          onClose={closeQuest}
          onChanged={() => void refreshAll().catch(() => undefined)}
          onToast={setToast}
        />,
        document.body,
      )}
      {tutorialOpen && activeTutorial && profile && createPortal(
        <TutorialOverlay key={`${activeTutorial.code}:${activeTutorial.claimable}:${tutorialIntro}`} quest={activeTutorial} intro={tutorialIntro} level={profile.level} harvestReady={farm?.plots.some((p) => p.status === "READY") ?? false} onClose={() => setTutorialOpen(false)} onIntroDone={markIntroSeen} onChanged={refreshAll} />,
        document.body,
      )}
      {place === "city" && cityIntroOpen && !tutorialOpen && createPortal(
        <CityIntroOverlay onClose={closeCityIntro} onOpenMap={() => { closeCityIntro(); setMapOpen(true); }} />,
        document.body,
      )}
      {unlock && !tutorialOpen && createPortal(<UnlockCard level={unlock.level} items={unlock.items} onClose={closeUnlock} />, document.body)}
      {storyOpen && story && !activeTutorial && !unlock && createPortal(
        <StoryDialog key={`${story.code}:${story.status}`} story={story} onClose={() => setStoryOpen(false)} onChanged={refreshAll} />,
        document.body,
      )}
      {(() => {
        const q = sideOpen && sideQuests.find((x) => x.code === sideOpen);
        return q && createPortal(<StoryDialog key={`${q.code}:${q.status}`} story={q} onClose={() => setSideOpen(null)} onChanged={refreshAll} />, document.body);
      })()}
      {friendsOpen && profile && createPortal(
        <FriendsPanel
          level={profile.level}
          onClose={closeFriends}
          onVisit={enterVisit}
          onChanged={() => void refreshAll().catch(() => undefined)}
          onToast={setToast}
        />,
        document.body,
      )}
      {ordersOpen && profile && createPortal(
        <OrdersPanel
          level={profile.level}
          onClose={closeOrders}
          onChanged={() => void refreshAll().catch(() => undefined)}
          onBalancePatch={(d) => patchBalance(d)}
          onToast={setToast}
        />,
        document.body,
      )}
      {barnOpen && createPortal(
        <BarnPanel key={barnOpen} type={barnOpen} level={profile?.level ?? 1} offset={farm?.offset ?? 0} onClose={() => setBarnOpen(null)}
          onChanged={() => void refreshAll().catch(() => undefined)} onError={setToast} />,
        document.body,
      )}
      {garageOpen && createPortal(
        <GaragePanel
          state={vehicleState}
          inCity={place === "city"}
          onChanged={setVehicleState}
          onDriveToCity={() => {
            if (!profile) return setToast("Đăng nhập để ra phố gặp mọi người");
            setAutoRideCity(true);
            joinCity();
          }}
          onClose={() => setGarageOpen(false)}
          onToast={setToast}
        />,
        document.body,
      )}
      {kitchenOpen && createPortal(<KitchenPanel onClose={() => setKitchenOpen(false)} onChanged={() => void refreshAll().catch(() => undefined)} />, document.body)}
      {marketOpen && createPortal(<MarketPanel onClose={() => setMarketOpen(false)} onChanged={() => void refreshAll().catch(() => undefined)} />, document.body)}
      {vetOpen && createPortal(
        <VetPanel atClinic={vetOpen === "clinic"} onClose={() => setVetOpen(null)}
          onDogLoaded={setDog} onChanged={() => void refreshAll().catch(() => undefined)} />, document.body)}
      {phoneOpen && createPortal(
        <PhonePanel
          onClose={() => setPhoneOpen(false)}
          onOpenApp={(app: PhoneApp) => {
            setPhoneOpen(false);
            if (app === "home") setHomeOpen(true);
            else if (app === "garage") setGarageOpen(true);
            else if (app === "seeds") setNpc("sau");
            else if (app === "sell") setNpc("tin");
            else if (app === "orders") setOrdersOpen(true);
            else if (app === "friends") setFriendsOpen(true);
            else if (app === "mail") setMailOpen(true);
            else if (app === "map") {
              if (interior === HANG_HANH) setToast("Qua vòng Quay lại phố Hà Nội để mở bản đồ thành phố");
              else if (place === "city") setToast("Bấm nút Chỉ đường phố ở góc phải để chọn điểm đến");
              else setToast("Hãy đi vào luồng sáng ngoài cổng để ra phố");
            }
          }}
        />,
        document.body,
      )}
      {mgVenue && realtimeRef.current && createPortal(
        <MinigamePanel
          venue={mgVenue}
          game={mgGame}
          spot={mgSpot}
          room={interior === mgVenue ? interiorRoom : undefined}
          onRoom={(n) => { setMgVenue(null); enterInterior(mgVenue, n); }}
          rt={realtimeRef.current}
          table={mgTable?.venue === mgVenue ? mgTable : null}
          onClose={() => setMgVenue(null)}
          onLeft={() => setMgTable(null)}
          onToast={setToast}
        />,
        document.body,
      )}
      {cityPoi && createPortal(
        <CityPoiSheet
          poi={cityPoi}
          level={profile?.level}
          side={sideQuests}
          vehicleState={vehicleState}
          onVehicleState={setVehicleState}
          onClose={() => setCityPoi(null)}
          onOpenMinigame={() => { if (isMinigameVenue(cityPoi)) { setMgGame(undefined); setMgVenue(cityPoi); } setCityPoi(null); }}
          onOpenSide={(code) => { setCityPoi(null); setSideOpen(code); }}
          onTalkBaTu={() => {
            setCityPoi(null);
            if (activeTutorial) { reopenTutorial(); }
            else setQuestOpen(true);
          }}
          onChanged={refreshAll}
          onToast={setToast}
          rt={realtimeRef.current}
        />,
        document.body,
      )}
      {place === "city" && <JobTracker rt={realtimeRef.current} />}
      {mailOpen && createPortal(
        <MailPanel
          onClose={closeMail}
          onChanged={() => void refreshAll().catch(() => undefined)}
          onBalancePatch={(d) => patchBalance(d)}
          onToast={setToast}
        />,
        document.body,
      )}
      {selectedPlot !== null && (visiting?.plots ?? farm?.plots)?.find((p) => p.plotIndex === selectedPlot) && createPortal(
        <PlotPanel
          onWalk={(clip, plotIndex, run) => walkThen(run, { clip, plotIndex })}
          key={`${visiting?.owner.username ?? "home"}-${selectedPlot}`}
          at={plotAt}
          plot={(visiting?.plots ?? farm?.plots)!.find((p) => p.plotIndex === selectedPlot)!}
          items={farm?.items ?? []}
          offset={farm?.offset ?? 0}
          visitUsername={visiting?.owner.username}
          onClose={() => setSelectedPlot(null)}
          onChanged={refreshAll}
          onPatch={(patch) => patchPlot(selectedPlot, patch)}
          onError={setToast}
        />,
        document.body,
      )}
      {farm && selectedTree && farm.trees.find((t) => t.code === selectedTree) && createPortal(
        <TreePanel onWalk={(run) => walkThen(run, { clip: "hai_khe", tree: selectedTree ?? true })} key={selectedTree} tree={farm.trees.find((t) => t.code === selectedTree)!} offset={farm.offset} onClose={() => setSelectedTree(null)} onChanged={refreshAll} onError={setToast}
          canDig={selectedTree === "tree_starfruit" && DIG_CONFIG.pages.every((c) => farm.items.some((i) => i.code === c && i.quantity > 0))} />, document.body,
      )}
      {homeOpen && profile && createPortal(
        <HomeSheet level={profile.level} offset={farm?.offset ?? 0} onClose={() => setHomeOpen(false)} onChanged={refreshAll}
          onHouseLevel={(l) => setHouseLevel(Math.min(3, Math.max(1, l)) as 1 | 2 | 3)} />, document.body,
      )}
      {buyPlot !== null && createPortal(
        <ExpandPlotSheet key={buyPlot} plotIndex={buyPlot} onClose={() => setBuyPlot(null)} onDone={refreshAll} />,
        document.body,
      )}
      {reportMsg && createPortal(
        <ChatReportSheet key={reportMsg.id} msg={reportMsg} onClose={() => setReportMsg(null)} onToast={setToast} />,
        document.body,
      )}
      {toast && (
        <div key={toast} className="gt" role="alert">
          <span className="gt-ic">{toast.startsWith("✓") ? "✅" : "⚠️"}</span>
          {toast.replace(/^✓ /, "")}
        </div>
      )}
      {(reconnecting || cityReconnecting) && <div className="guest-bar" role="status"><span className="guest-ic" aria-hidden>📡</span><div className="guest-txt"><b>Đang kết nối lại máy chủ…</b></div></div>}
      {/* xem dạng khách (chưa có phiên hoặc API tắt lúc mở trang): chừa lối đăng nhập để chơi thật */}
      {guest && (
        <div className="guest-bar" role="status">
          <span className="guest-ic" aria-hidden>👀</span>
          <div className="guest-txt">
            <b>Đang xem vườn mẫu</b>
            <small>Đăng nhập để có vườn riêng, gieo trồng và nhận quà tân thủ</small>
          </div>
          <button type="button" className="gpn-btn" onClick={() => router.push("/login")}>Đăng nhập để chơi</button>
        </div>
      )}
      <PlayLoading
        place={place}
        destinationKnown={guest || placeKnown}
        interiorName={interior ? INTERIORS[interior]?.name : undefined}
        interiorBg={interior ? INTERIORS[interior]?.loadingBg : undefined}
        profilePending={!profile && !guest}
        farmPending={!!profile && !guest && placeKnown && place === "farm" && !farm}
        scenePending={!sceneReady || (!!profile && !guest && !placeKnown)}
        sceneLoading={sceneLoading}
        error={error}
        cityError={cityErr}
        onRetry={load}
        onJoinCity={joinCity}
        onLeaveCity={leaveCity}
      />
    </main>
  );
}

