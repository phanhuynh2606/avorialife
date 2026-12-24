"use client";

import { BatchBar } from "../../components/BatchBar";
import { useRouter } from "next/navigation";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { onPause3d } from "../../lib/pause-3d";
import { createPortal } from "react-dom";
// Nhập riêng bridge để three.js không lọt vào bundle tải đầu (GameCanvas tải sau qua dynamic)
import { createGameBridge, type GameEvent } from "@avoria/game-client/bridge";
import { WalkingStreet } from "../../components/minigame/WalkingStreet";
import type { Drill } from "../../components/play/drill-route";
import { DrivingDrill } from "../../components/play/DrivingDrill";
import { ConvoyStatus } from "../../components/play/ConvoyStatus";
import { TEA_SHOP_POI, walkingStopAt, RAINBOW, RAINBOW_TITLE, RAINBOW_CARD, LAKE_RAINBOW_SPOT, DRIVING_LICENSE, EXAM_VEHICLES, DRIVING_GROUND, isDrivingInterior, FUEL_STATIONS, INTERIORS, DIG_CONFIG, isCityPoiInteractive, isMinigameVenue, NPCS, HANG_HANH, POI_SERVICE, POIS, tutorialSpeaker, VEHICLES, WEATHER, type BarnType } from "@avoria/game-config";
import { VehicleGauge } from "../../components/VehiclePanel";
import { useChargeLeft } from "../../hooks/use-charge-left";
import { isHudPhoneApp, PHONE_APP, type PhoneApp } from "../../components/PhonePanel";
import { useCompactHud } from "../../hooks/use-compact-hud";
import { NpcRideStatus } from "../../components/play/NpcRidePanel";
import { GuildRoutes,type RideDestination } from "@avoria/contracts";
import { CityPoiNav } from "../../components/CityPoiNav";
import { DecorBar } from "../../components/DecorBar";
import { JobLeaveDialog, JobNavigation, JobTracker } from "../../components/JobPanel";
import { useWorldWeather } from "../../hooks/use-world-weather";
import { useBackgroundAudio } from "../../hooks/use-background-audio";
import { useFarm } from "../../hooks/use-farm";
import { useFarmKitchen } from "../../hooks/use-farm-kitchen";
import { useBadges } from "../../hooks/use-badges";
import { useOpsAnnouncements } from "../../hooks/use-ops-announcements";
import { useGuidance } from "../../hooks/use-guidance";
import { useCity } from "../../hooks/use-city";
import { usePlayProfile } from "../../hooks/use-play-profile";
import { usePlayPolling } from "../../hooks/use-play-polling";
import { ApiRoutes, DRIVING_EXAM_ACTION, DRIVING_EXAM_PHASE, type DrivingExamView, type LobbyAck, type MinigameCode, type MinigameVenue, type PetsView, type PetView, type TableSpot, type TableView } from "@avoria/contracts";
import { Icon } from "../../components/icons";
import { Hud } from "../../components/Hud";
import { NotificationFeedPanel } from "../../components/notifications/NotificationFeedPanel";
import { PlayLoading } from "../../components/play/PlayLoading";
import { getPlayLoadingState } from "../../lib/play-loading";
import { CITY_LOADING_BG, FARM_LOADING_BG, prefetchOtherLoadingBackground, prepareLoadingBackground, rememberedLoadingBackground, rememberLoadingArea } from "../../lib/loading-background";
import type { VisitFarmData } from "../../components/FriendsPanel";
import { useShipper, useShipperOfferBadge } from "../../hooks/use-shipper";
import { drivingExamVehicleBlock, useDrivingExam } from "../../hooks/use-driving-exam";
import { CityStatusSlot, DrivingExamHud, DrivingExamPanel, drivingExamOutcome } from "../../components/play/DrivingExam";
import drivingExamStyles from "../../components/play/DrivingExam.module.css";
import { CityIntroOverlay, TutorialOverlay, TutorialPin } from "../../components/TutorialOverlay";
import { NPC_NAME, StoryDialog, StoryPin, needLine } from "../../components/StoryDialog";
import type { RoomState } from "@avoria/contracts";
import { MobileWalkControls } from "../../components/play/MobileWalkControls";
import { RoomPanel } from "../../components/play/RoomPanel";
import type { RoomPiece } from "@avoria/game-config";
import homeStyles from "../../components/play/HomeRoom.module.css";
import { UnlockCard } from "../../components/UnlockCard";
import {
  GameCanvas, InventoryPanel, NpcShopPanel, GiftPanel, QuestPanel,
  FriendsPanel, OrdersPanel, ShipperPanel, BarnPanel,
  KitchenPanel, MarketPanel, MailPanel,
  MinigamePanel, CityPoiSheet, GaragePanel, VetPanel,
  PlayPhone, HomeSheet,
  ExpandPlotSheet, ChatReportSheet, PlayerCardSheet,
} from "../../components/play/PlayPanels";
import { PlayPlotOverlay } from "../../components/play/PlayPlotOverlay";
import { TreePanel } from "../../components/PlotPanel";
import { ShipperHud } from "../../components/play/ShipperHud";
import { CityPoiPrompt } from "../../components/play/CityPoiPrompt";
import type { PlayerCardTarget } from "../../components/play/PlayerCardSheet";
import { VoiceDock, InviteContext } from "../../components/play/VoiceDock";
import { MinigameInviteHud } from "../../components/minigame/MinigameInvite";
import { api, idempotentApi, logout } from "../../lib/api";
import { NPC_TALK_COMPLETED } from "../../components/NpcAffinity";
import { loadPlayBag } from "../../lib/play-inventory";
import { getJobState } from "../../lib/job-state";
import { loadSettings, playbackSettings } from "../../lib/settings";
import { useSingleTab } from "../../hooks/use-single-tab";
import { TailorPanel } from "../../components/TailorPanel";
import { AlertDialog, GamePanel } from "../../components/ui";

import { GiEnvelope } from "../../components/icons";
import { PlaySessionStatus } from "../../components/play/PlaySessionStatus";
import { PlayToast } from "../../components/play/PlayToast";

export default function PlayPage() {
  const router = useRouter();
  const bridge = useMemo(createGameBridge, []);
  const singleTab = useSingleTab();
  const [toast, setToast] = useState<string | null>(null);
  const showPetGrowth = useCallback((message: string) => setToast(`✓ ${message}`), []);
  const { profile, error, setError, reconnecting, guest, vehicleState, setVehicleState, setPets, homePets, walkingPet, guardPet, guardUnlockLevel, petFoodHours, look,
    houseLevel, setHouseLevel, serverInCityRef, load, patchBalance, tipConfig } = usePlayProfile(showPetGrowth);
  // Khách không có chuông/banner: không poll để chấm đỏ không hiện số không xoá được
  const ops = useOpsAnnouncements(!guest);
  // Bàn minigame 3D đang mở thì dừng vòng render cảnh phố (sự kiện từ lib/pause-3d)
  const [paused3d, setPaused3d] = useState(false);
  useEffect(() => onPause3d(setPaused3d), []);
  const [inventory, setInventory] = useState(false);
  const [npc, setNpc] = useState<"sau" | "tin" | null>(null);
  const [initialSale, setInitialSale] = useState<{ id: string; quantity: number }>();
  const [giftOpen, setGiftOpen] = useState(false);
  const [questOpen, setQuestOpen] = useState(false);
  const weather = useWorldWeather();
  const { farm, farmRef, visiting, visitingRef, setVisit, patchPlot, patchPlots, refreshFarm, refreshVisit, resendScene } = useFarm(bridge);
  const bagItems = useCallback(() => farmRef.current?.items, [farmRef]);
  const { badges, daily, ordersLeft, notifications, refreshBadges, patchMailBadge } = useBadges(bagItems, setToast);
  const [sideOpen, setSideOpen] = useState<string | null>(null);
  const [friendsOpen, setFriendsOpen] = useState(false);
  const [kitchenOpen, setKitchenOpen] = useState(false);
  // Tab mở sẵn khi bấm rương/bảng nhật ký ngoài vườn; đóng panel thì về mặc định
  const [propTab, setPropTab] = useState<string | undefined>();
  const [marketOpen, setMarketOpen] = useState(false);
  const [marketTarget, setMarketTarget] = useState<string>();
  const [ordersOpen, setOrdersOpen] = useState(false);
  const [shipperOpen, setShipperOpen] = useState(false);
  const [mailOpen, setMailOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [barnOpen, setBarnOpen] = useState<BarnType | null>(null);
  const [barnVersion, setBarnVersion] = useState(0);
  const [selectedPlot, setSelectedPlot] = useState<number | null>(null);
  const [plotAt, setPlotAt] = useState<[number, number]>([0, 0]);
  const [sceneReady, setSceneReady] = useState(false);
  const [sceneLoading, setSceneLoading] = useState<{ label?: string; description?: string; progress?: number } | null>(null);
  const initialSettings = useMemo(loadSettings, []);
  const compactHud = useCompactHud();
  const [phoneScreen, setPhoneScreen] = useState<PhoneApp | true | null>(null);
  const phoneOpen = phoneScreen !== null;
  const [rideDestination, setRideDestination] = useState<RideDestination | null>(null);
  const [mapOpen, setMapOpen] = useState(false);
  const [navTarget, setNavTarget] = useState<string | null>(null);
  const [vetOpen, setVetOpen] = useState<"clinic" | "farm" | null>(null);
  const [feedPetId, setFeedPetId] = useState<string>();
  const petting = useRef(false);
  const [cityPoi, setCityPoi] = useState<string | null>(null);
  const [drill, setDrill] = useState<Drill | null>(null);
  const [drivingExamOpen, setDrivingExamOpen] = useState(false);
  const [mgVenue, setMgVenue] = useState<MinigameVenue | null>(null);
  // bàn trong Cung Giải Trí: sảnh lọc theo trò của bàn
  const [mgGame, setMgGame] = useState<MinigameCode | undefined>();
  // Bấm E ở một bàn 3D: ngồi vào đúng bàn đó (phòng + chỉ số bàn)
  const [mgSpot, setMgSpot] = useState<TableSpot | undefined>();
  const [inviteOpen, setInviteOpen] = useState(false);
  const [mgTable, setMgTable] = useState<TableView | null>(null);
  const [tableVoiceHost, setTableVoiceHost] = useState<HTMLDivElement | null>(null);
  const [garageOpen, setGarageOpen] = useState(false);
  const [autoRideCity, setAutoRideCity] = useState(false);
  const activeVehicle = vehicleState.vehicles.find((v) => v.kind === vehicleState.active);
  const activeCharging = useChargeLeft(activeVehicle?.chargeUntil);
  const [selectedTree, setSelectedTree] = useState<string | null>(null);
  const tree = (visiting ? visiting.trees : farm?.trees)?.find((entry) => entry.code === selectedTree);
  const [buyPlot, setBuyPlot] = useState<number | null>(null);
  const [playerCard, setPlayerCard] = useState<PlayerCardTarget | null>(null);
  const [insideHome, setInsideHome] = useState<RoomState>();
  const [roomShop, setRoomShop] = useState(false);
  const [roomDraft, setRoomDraft] = useState<RoomPiece>();
  const [roomFloor, setRoomFloor] = useState(0);
  const leaveHome = useCallback(() => {
    setInsideHome(undefined);
    setRoomShop(false);
    setRoomDraft(undefined);
    setRoomFloor(0);
  }, []);
  async function enterHome() {
    try {
      const owner = visitingRef.current?.owner.username;
      const room = await api<RoomState>("v1/home/room" + (owner ? "?owner=" + encodeURIComponent(owner) : ""));
      if (owner !== visitingRef.current?.owner.username) return;
      setInsideHome(room);
      if (room.stored?.length) setToast(`${room.stored.length} món vướng vị trí mới đã được cất vào kho nội thất.`);
      setHomeOpen(false);
    } catch {
      setToast("Không tải được phòng");
    }
  }
  const [wardrobeOpen, setWardrobeOpen] = useState(false);
  const [homeOpen, setHomeOpen] = useState(false);

  const enterVisit = useCallback((visit: VisitFarmData) => {
    setSelectedPlot(null); setSelectedTree(null); setBuyPlot(null);
    setVisit(visit);
  }, [setVisit]);

  const goHome = useCallback(() => {
    setSelectedPlot(null);
    setVisit(null);
  }, [setVisit]);

  const level = profile?.level;
  // bridge.onEvent đăng ký 1 lần: đọc hồ sơ qua ref, kẻo cấp/NPC nhắc theo bản lúc mới vào game
  const profileRef = useRef(profile);
  profileRef.current = profile;

  const refreshAll = useCallback(async () => {
    const bag = loadPlayBag();
    await Promise.all([refreshFarm(bag), load(), refreshBadges(bag), refreshVisit()]);
  }, [refreshFarm, load, refreshBadges, refreshVisit]);
  const reactToPet = useCallback((petId: string, fedUntil: string | null) => {
    const now = Date.now() + (farmRef.current?.offset ?? 0);
    bridge.send({ type: "petReaction", petId, fed: fedUntil !== null && Date.parse(fedUntil) > now });
  }, [bridge, farmRef]);

  // Giàn giáo quanh nhà khi đang nâng cấp: đọc job xây mỗi lần đóng bảng Nhà & Vườn
  const [inscription, setInscription] = useState<string | null>(null);
  const [houseBuildAt, setHouseBuildAt] = useState<number | null>(null);
  const hasProfile = !!profile;
  useEffect(() => {
    if (homeOpen || !hasProfile) return;
    let alive = true;
    api<{ building: { finishAt: string } | null }>("v1/home/house")
      .then((h) => { if (alive) setHouseBuildAt(h.building ? Date.parse(h.building.finishAt) : null); })
      .catch(() => undefined);
    return () => { alive = false; };
  }, [homeOpen, hasProfile]);
  const serverOffset = farm?.offset ?? 0;
  useEffect(() => {
    if (houseBuildAt === null) return;
    // Xây xong thì gỡ giàn giáo; tải lại hồ sơ để server chốt job và trả cấp nhà mới
    const t = setTimeout(() => { setHouseBuildAt(null); void refreshAll().catch(() => undefined); },
      Math.min(2 ** 31 - 1, Math.max(0, houseBuildAt - Date.now() - serverOffset)));
    return () => clearTimeout(t);
  }, [houseBuildAt, serverOffset, refreshAll]);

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

  const closeInventory = useCallback(() => { setInventory(false); setPropTab(undefined); }, []);
  const closeNpc = useCallback(() => { setNpc(null); setInitialSale(undefined); }, []);
  const closeGift = useCallback(() => setGiftOpen(false), []);
  const closeQuest = useCallback(() => setQuestOpen(false), []);
  const closeFriends = useCallback(() => { setFriendsOpen(false); setPropTab(undefined); }, []);
  const closeOrders = useCallback(() => setOrdersOpen(false), []);
  const closeMail = useCallback(() => setMailOpen(false), []);
  const closeNotifications = useCallback(() => setNotificationsOpen(false), []);
  const closeModals = useCallback(() => {
    setWardrobeOpen(false);
    setInventory(false); setInitialSale(undefined); setNpc(null); setGiftOpen(false); setQuestOpen(false);
    setFriendsOpen(false); setOrdersOpen(false); setShipperOpen(false); setMailOpen(false); setNotificationsOpen(false); setBarnOpen(null);
    setKitchenOpen(false); setMarketOpen(false); setGarageOpen(false);
    setPhoneScreen(null); setMapOpen(false); setVetOpen(null); setFeedPetId(undefined); setCityPoi(null); setDrivingExamOpen(false);
    setSelectedPlot(null); setSelectedTree(null); setBuyPlot(null); setSideOpen(null);
    setMgVenue(null); setMgGame(undefined); setMgSpot(undefined); setMgTable(null);
  }, []);
  const closePhone = () => { setPhoneScreen(null); setInitialSale(undefined); };
  const openPhone = (app?: PhoneApp) => {
    closeModals();
    setPhoneScreen(app ?? true);
  };
  const {
    convoy, convoyInvite, setConvoyInvite, lastCityPosRef,
    minigameInvite, driver, rideInvite, setRideInvite,
    place, placeKnown, interior, interiorRoom, sceneFade, sceneFadePending, enterInterior, leaveInterior, citySpawn, cityErr, cityReconnecting, realtimeRef, npcRide, shipperOffer, shipperShiftVersion, onShipperOfferAnswered,
    chat, reportMsg, setReportMsg, joinCity, leaveCity, pendingCityExit, cancelCityExit, sendMove, sendChat,
  } = useCity({
    bridge, profile, guest, serverInCityRef, closeModals,
    onToast: setToast,
    onOwnPetCare: () => { void api<PetsView>(ApiRoutes.PETS).then(setPets).catch(() => undefined); },
    onVehicleFuel: (ev) => setVehicleState((prev) => ({
      ...prev,
      vehicles: prev.vehicles.map((v) => (v.kind === ev.kind ? { ...v, fuelM: ev.fuelM, chargeUntil: ev.chargeUntil } : v)),
    })),
    onMinigameBalance: () => void load().catch(() => undefined),
    onMinigameState: (t) => {
      setMgSpot(undefined);
      setMgTable(t);
      if (t) { setPlayerCard(null); setMgGame(undefined); setMgVenue(t.venue); }
    },
    onJobFinished: () => { void load(); void refreshBadges(); },
    onRideBalance: () => void load(),
  });
  const returnToFarm = () => leaveCity();
  const homeAction = useRef<(() => void) | null>(null);
  const openAtHome = (run: () => void) => {
    closePhone();
    homeAction.current = null;
    // Chỉ lưu sau khi đã rời phố hoặc kết thúc chuyến thăm.
    if (place === "city") return leaveCity(() => {
      // Chặn lệnh đi khi React đã đổi nơi nhưng canvas vẫn đang hiển thị phố.
      setSceneLoading({});
      homeAction.current = run;
    });
    if (place !== "farm") return;
    if (!visiting) return run();
    goHome();
    if (!visitingRef.current) homeAction.current = run;
  };
  const visitFarm = (visit: VisitFarmData) => {
    if (place === "farm") enterVisit(visit);
    else leaveCity(() => enterVisit(visit));
  };
  const destinationKnown = guest || placeKnown;
  const [rememberedBackground, setRememberedBackground] = useState<string>();
  useEffect(() => setRememberedBackground(rememberedLoadingBackground()), []);
  const backgroundImage = !destinationKnown ? rememberedBackground
    : place === "farm" ? FARM_LOADING_BG
    : (interior ? INTERIORS[interior]?.loadingBg : undefined) ?? CITY_LOADING_BG;
  const prepareSceneBackground = useCallback(() =>
    backgroundImage ? prepareLoadingBackground(backgroundImage) : Promise.resolve(),
  [backgroundImage]);
  const profilePending = !profile && !guest;
  const farmPending = !!profile && !guest && placeKnown && place === "farm" && !farm;
  const { showLoading, dialogSceneReady } = getPlayLoadingState({
    place, destinationKnown, profilePending, farmPending, sceneReady,
    sceneLoading: !!sceneLoading, sceneFade: sceneFadePending,
  });
  const wiltNotice = farm?.trees.filter(t => t.wilted).map(t =>
    t.name + " đang héo — nhờ bạn bè cứu hoặc tự hồi " + t.reviveXu + " Xu").join(". ");
  useEffect(() => {
    if (place === "farm" && !visiting && dialogSceneReady && wiltNotice) setToast(wiltNotice);
  }, [place, visiting, dialogSceneReady, wiltNotice]);

  // Khi đổi vườn, đợi lệnh đi cũ được xóa và cảnh nhà nhận điều khiển.
  useEffect(() => {
    const run = homeAction.current;
    if (!run) return;
    if (place !== "farm" || visiting) {
      homeAction.current = null;
      return;
    }
    if (!dialogSceneReady || !farm) return;
    homeAction.current = null;
    run();
  }, [place, visiting, dialogSceneReady, farm]);
  const {
    story, sideQuests, activeTutorial, tutorialStep, tutorialTotal, tutorialHint, tutorialHudGuide, tutorialLabel, action: tutorialAction, plotIndex: tutorialPlot,
    guide, mapMarks, lastHighlight,
    tutorialOpen, setTutorialOpen, tutorialIntro, markIntroSeen, reopenTutorial,
    cityIntroOpen, triggerCityIntro, closeCityIntro,
    storyOpen, setStoryOpen, unlock, closeUnlock, unlockGuide, setUnlockGuide,
  } = useGuidance({ inCity: place === "city", giftReady: badges.gift > 0, bridge, profile, guest, daily, farm, visiting: !!visiting, sceneReady, dialogSceneReady, refreshFarm });
  const [lakeStop, setLakeStop] = useState<ReturnType<typeof walkingStopAt>>();
  const [nearLake, setNearLake] = useState(false);
  const [claimedRainbow, setClaimedRainbow] = useState<string>();
  const [claimingRainbow, setClaimingRainbow] = useState(false);
  const cityPosition = useRef<{ spawn: typeof citySpawn; event: Extract<GameEvent, { type: "cityMove" }> } | null>(null);
  useEffect(() => {
    if (!driver) return;
    const leave = (event: KeyboardEvent) => {
      if (event.code !== "KeyB" || event.repeat || (event.target instanceof HTMLElement &&
        event.target.closest("input,textarea,[contenteditable=true]"))) return;
      event.stopImmediatePropagation();
      realtimeRef.current?.leavePassenger();
    };
    window.addEventListener("keydown", leave, true);
    return () => window.removeEventListener("keydown", leave, true);
  }, [driver, realtimeRef]);
  const [riding, setRiding] = useState(false);
  useEffect(() => {
    if (!interior || INTERIORS[interior]?.poi !== "cho_troi" || guest || marketOpen) return;
    const controller = new AbortController();
    void import("../../components/MarketPanel").then(({ watchMarket }) =>
      watchMarket(bridge, controller.signal));
    return () => controller.abort();
  }, [bridge, interior, guest, marketOpen]);
  const outdoors = place === "city" && !interior && !cityReconnecting;
  useEffect(() => {
    if (!outdoors || guest || phoneOpen) return;
    let active = true;
    const refresh = () => void api<{slot:number;name:string}[]>(GuildRoutes.BASE + "/" + GuildRoutes.KIOSKS + "/names")
      .then(names => { if (active) bridge.send({ type: "kioskNames", names }); })
      .catch(() => undefined);
    refresh();
    const timer = window.setInterval(refresh, 60000);
    return () => { active = false; window.clearInterval(timer); };
  }, [outdoors, guest, phoneOpen, bridge]);
  const audioPlace = place === "city" ? (interior ? "interior" : "city") : "farm";
  useBackgroundAudio(
    bridge,
    sceneReady && !singleTab.inactive && (guest || placeKnown) ? audioPlace : null,
    weather?.weather.code === WEATHER.RAINY,
    citySpawn,
  );
  const cooking = useFarmKitchen(hasProfile && !guest && placeKnown && place === "farm" && !visiting && !kitchenOpen, serverOffset);
  const shipper = useShipper({ bridge, enabled: !!profile && !guest, open: shipperOpen || phoneOpen, inCity: outdoors, shiftVersion: shipperShiftVersion, setNavTarget, onToast: setToast, onChanged: refreshAll });
  const signals = tipConfig?.shipper.trafficSignals;
  const signalOffset = weather?.clockOffset ?? (shipper.board ? shipper.clockOffset : serverOffset);
  useEffect(() => {
    if (signals) bridge.send({ type: "trafficSignals", config: signals, offset: signalOffset });
  }, [bridge, signals, signalOffset]);
  const phoneBadge = useShipperOfferBadge(outdoors && !guest && !shipper.board?.active ? shipperOffer : null, shipper.clockOffset);
  const inDrivingGround = isDrivingInterior(interior);
  const inDrivingLobby = interior === DRIVING_GROUND.code;
  const pendingExamOutcome = useRef<string | null>(null);
  const onDrivingExamChanged = useCallback((attempt: DrivingExamView) => {
    const outcome = drivingExamOutcome(attempt);
    if (attempt.phase === DRIVING_EXAM_PHASE.SAFETY) {
      setToast("✓ Đậu lý thuyết! Đi tới Lối ra sân để thi thực hành.");
    } else if (outcome) {
      const notice = attempt.phase === DRIVING_EXAM_PHASE.PASSED ? `✓ ${outcome}` : outcome;
      if (inDrivingGround && !inDrivingLobby) pendingExamOutcome.current = notice;
      else setToast(notice);
    }
    if (attempt.phase === DRIVING_EXAM_PHASE.PASSED || attempt.phase === DRIVING_EXAM_PHASE.THEORY)
      void refreshAll().catch(() => undefined);
    if (attempt.phase === DRIVING_EXAM_PHASE.PASSED)
      void shipper.refresh().catch(() => undefined);
  }, [inDrivingGround, inDrivingLobby, refreshAll, shipper.refresh]);
  const drivingExam = useDrivingExam(
    !!profile && !guest,
    place === "city",
    interior,
    inDrivingGround && sceneReady && !sceneFade && !sceneLoading,
    drivingExamOpen || garageOpen || phoneOpen,
    drivingExamOpen,
    bridge,
    onDrivingExamChanged,
  );
  const visibleExam = drivingExam.active ?? (inDrivingGround ? drivingExam.completed : undefined);
  const examRoom = interior ? INTERIORS[interior] : undefined;
  const examVehicle = examRoom?.kind === DRIVING_GROUND.kind && examRoom.yard
    ? EXAM_VEHICLES[examRoom.yard]
    : inDrivingGround && !inDrivingLobby && visibleExam ? EXAM_VEHICLES[visibleExam.license === DRIVING_LICENSE.A1 ? DRIVING_LICENSE.A1 : DRIVING_LICENSE.B] : undefined;
  const roadExam = place === "city" && (!interior || inDrivingGround) && !cityPoi && !drivingExamOpen && visibleExam &&
    (inDrivingLobby || drivingExam.precinct || visibleExam.phase === DRIVING_EXAM_PHASE.SAFETY || visibleExam.phase === DRIVING_EXAM_PHASE.PRACTICE)
    ? visibleExam : null;
  const examId = drivingExam.active?.id;
  const runExam = drivingExam.run;
  const abandonDrivingExam = useCallback(() => {
    if (examId) void runExam({ action: DRIVING_EXAM_ACTION.ABANDON, attemptId: examId });
  }, [examId, runExam]);
  useEffect(() => {
    if (!inDrivingGround && !sceneFade && !sceneLoading && pendingExamOutcome.current) {
      setToast(pendingExamOutcome.current);
      pendingExamOutcome.current = null;
    }
  }, [inDrivingGround, sceneFade, sceneLoading]);

  usePlayPolling({
    bridge, playerId: guest ? undefined : profile?.id, placeKnown,
    inFarm: placeKnown && place === "farm", level, farm, farmRef, visiting, barnVersion,
    refreshFarm, refreshBadges, setError,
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
    if (event.type === "notice") {
      setToast(event.message);
      return;
    }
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
      // Điện thoại mở sau lần di chuyển cuối vẫn cần vị trí thật ngay khi hiển thị.
      cityPosition.current = { spawn: citySpawn, event };
      setLakeStop(walkingStopAt(event));
      setNearLake(Math.hypot(event.x - LAKE_RAINBOW_SPOT.x, event.y - LAKE_RAINBOW_SPOT.y) <= RAINBOW.radius);
      setRiding(!!event.riding);
      sendMove(event.x, event.y, event.riding, event.vehicleYaw, event.vault);
      return;
    }
    if (event.type === "returnFarm") {
      // Tuyến phát báo đi sát cổng; đang làm ca thì chạm cổng không cắt ngang, muốn về bấm nút Về vườn.
      if (getJobState()?.session) setToast("Đang làm ca. Muốn về vườn thì bấm nút Về vườn nhé");
      else leaveCity();
      return;
    }
    if (event.type === "leaveInterior") {
      closeModals();
      const room = interior ? INTERIORS[interior] : undefined;
      const yard = room?.kind === DRIVING_GROUND.kind && room.yard;
      if (yard) enterInterior(DRIVING_GROUND.code);
      else leaveInterior();
      return;
    }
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
    if (event.type === "openPlayer") {
      if (visitingRef.current) return;
      const { type: _type, ...target } = event;
      setPlayerCard(target);
      return;
    }
    if (event.type === "openCityPoi") {
      const poi = POIS.find((p) => p.code === event.code);
      closeModals();
      // POI có NPC đứng: báo server "đã nói chuyện" (nhiệm vụ S13/S20); server tự kiểm khoảng cách và giờ đứng
      const poiNpc = NPCS.find((n) => n.schedule.some((s) => s.poi === event.code));
      const nudge = poiNpc && needLine(poiNpc.name, profileRef.current ?? {});
      if (nudge) setToast(nudge);
      if (poiNpc)
        void api("v1/city/npc/talk", { method: "POST", body: JSON.stringify({ poiCode: event.code }) })
          .then(() => {
            // bảng độ thân NPC tải lại điểm ngay khi server ghi xong lượt nói chuyện
            window.dispatchEvent(new CustomEvent(NPC_TALK_COMPLETED, { detail: event.code }));
            return refreshBadges();
          })
          .catch(() => undefined);
      // Showroom: ngoài phố bấm E là bước vào phòng; trong phòng bấm E mới mở bảng mua
      // POI có phòng trong nhà (INTERIORS): ngoài phố bước vào cửa là vào phòng; trong phòng bấm E mới mở bảng mua
      const room = !interior && Object.entries(INTERIORS).find(([, r]) => r.poi === event.code);
      if (room && room[1].kind !== DRIVING_GROUND.kind) { enterInterior(room[0]); return; }
      const services = poi?.services ?? [];
      // điểm chỉ có 1 dịch vụ dạng bảng riêng thì mở thẳng bảng đó; còn lại hiện bảng điểm phố
      const only = services.length === 1 ? services[0] : undefined;
      if (only === POI_SERVICE.SEED_SHOP) { setNpc("sau"); return; }
      if (only === POI_SERVICE.BUY_PRODUCE) { setNpc("tin"); return; }
      if (only === POI_SERVICE.MARKET) { setMarketTarget(event.marketTarget); setMarketOpen(true); return; }
      if (only === POI_SERVICE.VET) { setVetOpen("clinic"); return; }
      if ((only === POI_SERVICE.MINIGAME || event.minigame || event.slot !== undefined || event.game) && isMinigameVenue(event.code)) {
        setMgGame(event.game);
        setMgSpot(event.slot !== undefined ? { room: interiorRoom, slot: event.slot } : undefined);
        setMgVenue(event.code);
        return;
      }
      if (poi && isCityPoiInteractive(poi)) setCityPoi(event.code);
      return;
    }
    if (event.type === "openPlot") { closeModals(); setPlotAt(event.at); setSelectedPlot(event.plotIndex); }
    if (event.type === "openTree") { closeModals(); setSelectedTree(event.code); }
    if (event.type === "buyPlot") {
      if (visitingRef.current) return setToast("Đang thăm vườn bạn bè");
      closeModals(); setBuyPlot(event.plotIndex);
    }
    if (event.type === "openWell") {
      if (visitingRef.current) return setToast("Giếng nhà bạn bè, về vườn mình rồi tắm nhé");
      const spot = event.spot ?? "well";
      void api("v1/characters/me/wash", { method: "POST", body: JSON.stringify({ spot }) })
        .then(() => { setToast(spot === "bath" ? "✓ Dội mấy gáo nước chum mát lạnh, khoan khoái hẳn!" : "✓ Múc gầu nước giếng mát rượi, sạch sẽ thơm tho rồi!"); return refreshAll(); })
        .catch((e: unknown) => setToast(e instanceof Error ? e.message : "Chưa tắm được, thử lại nhé"));
      return;
    }
    if (event.type === "openBarn") {
      if (visitingRef.current) return setToast("Đang thăm vườn bạn bè");
      closeModals(); setBarnOpen(event.barn);
    }
    if (event.type === "openFarmProp") {
      if (event.prop === "home" && visitingRef.current) { closeModals(); void enterHome(); return; }
      if (visitingRef.current) return setToast("Đang thăm vườn bạn bè");
      closeModals();
      if (event.prop === "home") setHomeOpen(true);
      else if (event.prop === "kitchen") setKitchenOpen(true);
      else if (event.prop === "chest") { setPropTab("chest"); setInventory(true); }
      else if (event.prop === "pets") setVetOpen("farm");
      else { setPropTab("farm"); setFriendsOpen(true); }
      return;
    }
    if (event.type === "openKennel" && !visitingRef.current) {
      closeModals();
      setVetOpen("farm");
    }
    if (event.type === "petCare" && profileRef.current) {
      const visit = visitingRef.current;
      if (visit && !visit.canCarePets) return;
      if (event.action === "feed" || event.action === "open") {
        closeModals();
        if (event.action === "feed" || visit) setFeedPetId(event.petId);
        setVetOpen("farm");
      } else if (!petting.current) {
        petting.current = true;
        const action = event.action === "street" ? "street-care" : visit ? "spouse/pet" : "pet";
        void idempotentApi<Partial<Pick<PetView, "id" | "fedUntil">>>(`${ApiRoutes.PETS}/${event.petId}/${action}`, { method: "POST" })
          .then((pet) => {
            if (pet.id && pet.fedUntil !== undefined) reactToPet(pet.id, pet.fedUntil);
            if (action === "street-care") setToast("✓ Hai bé vừa giao lưu và thêm thân mật!");
            void refreshAll().catch(() => undefined);
          })
          .catch((error: unknown) => setToast(error instanceof Error ? error.message : "Chưa vuốt ve được thú cưng."))
          .finally(() => { petting.current = false; });
      }
      return;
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
      setFriendsOpen(false); setOrdersOpen(false); setShipperOpen(false); setMailOpen(false); setBarnOpen(null);
      setKitchenOpen(false); setMarketOpen(false);
      const nudge = needLine(NPC_NAME[{ sau: "chu_sau", tin: "anh_tin", tu: "ba_tu" }[event.npc]]!, profileRef.current ?? {});
      if (nudge) setToast(nudge);
      // đang giao dịch với 1 NPC thì bỏ qua lệnh mở NPC khác (tránh mất form đang nhập)
      // Bà Tư: thoại dẫn dắt (chưa có bảng) — tạm mở Nhiệm vụ
      if (event.npc === "tu") { setNpc(null); if (activeTutorial) { reopenTutorial(); } else setQuestOpen(true); return; }
      setNpc((prev) => prev ?? (event.npc as "sau" | "tin"));
    }
  }), [bridge, profile, resendScene, visitingRef, walkThen, closeModals, activeTutorial, leaveCity, joinCity, sendMove, refreshBadges, refreshAll, interior, interiorRoom, enterInterior, leaveInterior, citySpawn, reactToPet]);

  const clockOffset = farm?.offset ?? 0;
  const visitDog = visiting?.guardDog;
  const guardDog = useMemo(() => visiting
    // vườn bạn: chỉ có cũi khi chủ đã nuôi chó; chó no thì chạy ra sủa khách
    ? visitDog ? { owned: true, fedUntil: visitDog.fedUntil, clockOffset, guardVisitor: !visiting.canCarePets, pet: { ...visitDog, ownerName: visiting.owner.displayName } } : undefined
    : level !== undefined ? { owned: !!guardPet, locked: !guardPet && level < (guardUnlockLevel ?? Infinity), fedUntil: guardPet?.fedUntil ?? null, clockOffset, foodHours: petFoodHours, unlockLevel: guardUnlockLevel,
      pet: guardPet && { ...guardPet, ownerName: profile?.displayName } } : undefined,
    [visiting, visitDog, level, guardPet, clockOffset, petFoodHours, guardUnlockLevel, profile?.displayName]);

  // Chỉ mount GameCanvas lần đầu sau khi biết đang ở vườn hay ở phố (tránh dựng thừa Nông trại rồi mới nhảy ra Phố);
  // đã mount rồi thì giữ nguyên để không khởi tạo lại WebGPURenderer khi đi qua lại vườn ↔ phố.
  const canvasMountedRef = useRef(false);
  const spousePet = visiting?.canCarePets && feedPetId
    ? [...(visiting.pets ?? []), visiting.guardDog].find((pet) => pet?.id === feedPetId)
    : null;
  const [paintReady, setPaintReady] = useState(false);
  const [decodedBackground, setDecodedBackground] = useState<string>();
  useEffect(() => {
    if (!backgroundImage || !showLoading) return;
    let active = true;
    void prepareSceneBackground().then(() => { if (active) setDecodedBackground(backgroundImage); });
    return () => { active = false; };
  }, [backgroundImage, prepareSceneBackground, showLoading]);
  useEffect(() => {
    if (showLoading || place === "toCity" || interior) return;
    rememberLoadingArea(place);
    return prefetchOtherLoadingBackground(place);
  }, [showLoading, place, interior]);
  useEffect(() => {
    let secondFrame = 0;
    const reveal = () => {
      clearTimeout(fallback);
      cancelAnimationFrame(firstFrame);
      cancelAnimationFrame(secondFrame);
      setPaintReady(true);
    };
    const firstFrame = requestAnimationFrame(() => {
      secondFrame = requestAnimationFrame(reveal);
    });
    const fallback = setTimeout(reveal, 120);
    return () => {
      cancelAnimationFrame(firstFrame);
      cancelAnimationFrame(secondFrame);
      clearTimeout(fallback);
    };
  }, []);
  if (paintReady && backgroundImage === decodedBackground && (guest || (placeKnown && place !== "toCity"))) canvasMountedRef.current = true;

  const latestCityMove = cityPosition.current?.spawn === citySpawn ? cityPosition.current?.event : undefined;
  const phonePosition = place === "city" ? latestCityMove ?? citySpawn : undefined;
  const playPanelOpen = singleTab.inactive || visiting || roadExam || paused3d || cityPoi ||
    inventory || npc || giftOpen || questOpen || friendsOpen || kitchenOpen || marketOpen ||
    ordersOpen || shipperOpen || mailOpen || notificationsOpen || barnOpen || selectedPlot !== null ||
    phoneOpen || mapOpen || vetOpen || drivingExamOpen || mgVenue || garageOpen || selectedTree || buyPlot !== null ||
    sideOpen || !!insideHome || wardrobeOpen || homeOpen || reportMsg || playerCard;
  const cityIntroVisible = place === "city" && cityIntroOpen && !playPanelOpen &&
    !shipper.board?.active && !phoneBadge && !npcRide;
  const guidancePaused = playPanelOpen || cityIntroVisible;
  const onPhoneChanged = () => refreshAll().catch(() => undefined);
  const vehicleSelectionBlock = place === "city" && riding
    ? "Xuống xe trước khi đổi xe"
    : shipper.board?.active
      ? "Hoàn thành hoặc hủy đơn Crab trước khi đổi xe"
      : drivingExamVehicleBlock(drivingExam.active, vehicleState.active, inDrivingGround);
  const garage = {
    state: vehicleState,
    inCity: place === "city",
    selectionBlock: vehicleSelectionBlock,
    onChanged: (next: typeof vehicleState) => { setVehicleState(next); void load().catch(() => undefined); },
    onDriveToCity: () => {
      if (!profile) return setToast("Đăng nhập để ra phố gặp mọi người");
      setAutoRideCity(true);
      joinCity();
    },
    onToast: setToast,
  };
  const crab = {
    board: shipper.board,
    bag: farm?.items ?? [],
    clockOffset: shipper.clockOffset,
    loadError: shipper.error,
    offer: shipperOffer,
    onOfferAnswered: onShipperOfferAnswered,
    inCity: place === "city" && !interior,
    level: level ?? 1,
    onRefresh: shipper.refresh,
    onChanged: onPhoneChanged,
    onToast: setToast,
  };

  const hudGuide = unlockGuide ?? tutorialHudGuide ?? guide.hud;
  const openPlotAtHome = (plotIndex: number) => openAtHome(() => walkThen(() => {
    setPlotAt([window.innerWidth / 2, window.innerHeight / 2]);
    setSelectedPlot(plotIndex);
  }, { plotIndex }));
  const trackedQuest = !roadExam && !visiting
    ? activeTutorial?.name ?? (story?.status !== "LOCKED" ? story?.name : undefined)
    : undefined;
  const openTrackedQuest = () => {
    closeModals();
    if (!activeTutorial) return setStoryOpen(true);
    if (activeTutorial.claimable) return reopenTutorial();
    if (tutorialPlot !== undefined) return openPlotAtHome(tutorialPlot);
    if (tutorialAction === "city") {
      if (place === "city") return setNavTarget(TEA_SHOP_POI);
      return joinCity();
    }
    if (tutorialAction === "sell") return setNpc("tin");
    if (tutorialAction === "buy") return setNpc("sau");
    if (tutorialAction === "eat") return setInventory(true);
    if (tutorialAction === "gift") return setGiftOpen(true);
    reopenTutorial();
  };
  const goToStoryPlace = visiting || guest ? undefined : (code: string) => {
    closeModals();
    setStoryOpen(false);
    setSideOpen(null);
    setNavTarget(code);
    if (place !== "city") joinCity();
  };
  const hudAppBadges = {
    [PHONE_APP.QUESTS]: badges.quest,
    [PHONE_APP.GIFTS]: badges.gift,
    [PHONE_APP.FRIENDS]: badges.friend,
    [PHONE_APP.ORDERS]: badges.order,
    [PHONE_APP.MAIL]: badges.mail,
    [PHONE_APP.NOTIFICATIONS]: (notifications?.unreadCount ?? 0) + (guest ? 0 : ops.unread.length),
    [PHONE_APP.EVENTS]: guest ? 0 : badges.events,
    [PHONE_APP.FARM]: guest ? 0 : badges.farm,
  };
  const renderShop = (seller: "sau" | "tin", embedded = false) => (
    <NpcShopPanel
      key={seller} npc={seller} season={weather?.season}
      initialSale={seller === "tin" ? initialSale : undefined}
      level={profile?.level ?? 1} gold={profile?.gold ?? null} gems={profile?.gems ?? 0}
      onClose={embedded ? closePhone : closeNpc} onChanged={onPhoneChanged}
      onBalancePatch={patchBalance} onToast={setToast} embedded={embedded}
    />
  );
  const hudPanels = {
    [PHONE_APP.BAG]: (embedded = false) => (
      <InventoryPanel
        foodConfig={tipConfig}
        onClose={embedded ? closePhone : closeInventory}
        onSell={(item, quantity) => {
          if (embedded) openPhone(PHONE_APP.SELL);
          else { setInventory(false); setNpc("tin"); }
          setInitialSale({ id: item.id, quantity });
        }}
        onPlantSeed={(item) => {
          if (embedded) closePhone(); else setInventory(false);
          setToast(`Bấm vào ô đất trống để gieo ${item.name}`);
        }}
        onUseFertilizer={(item) => {
          if (embedded) closePhone(); else setInventory(false);
          setToast(`Bấm vào ô đất đang lớn để bón ${item.name}`);
        }}
        onChanged={onPhoneChanged} onToast={setToast}
        initialTab={!embedded && propTab === "chest" ? "chest" : "bag"} embedded={embedded}
      />
    ),
    [PHONE_APP.SHOP]: (embedded = false) => renderShop("sau", embedded),
    [PHONE_APP.SELL]: (embedded = false) => renderShop("tin", embedded),
    [PHONE_APP.GIFTS]: (embedded = false) => (
      <GiftPanel onClose={embedded ? closePhone : closeGift} onChanged={onPhoneChanged}
        onBalancePatch={patchBalance} onToast={setToast} embedded={embedded} />
    ),
    [PHONE_APP.QUESTS]: (embedded = false) => (
      <QuestPanel onClose={embedded ? closePhone : closeQuest} onPinned={() => setMapOpen(true)}
        onOpenTracked={embedded && trackedQuest ? openTrackedQuest : undefined}
        onChanged={onPhoneChanged} onToast={setToast} embedded={embedded} />
    ),
    [PHONE_APP.FRIENDS]: (embedded = false) => profile && (
      <FriendsPanel initialTab={embedded ? undefined : propTab} level={profile.level}
        gardenTask={story?.status === "ACTIVE" ? story.objectives.find(o => o.event === "farm_help" && o.filter && o.progress < o.target) : undefined}
        onClose={embedded ? closePhone : closeFriends} onVisit={visitFarm}
        onChanged={onPhoneChanged} onToast={setToast} embedded={embedded} />
    ),
    [PHONE_APP.ORDERS]: (embedded = false) => profile && (
      <OrdersPanel level={profile.level} onClose={embedded ? closePhone : closeOrders}
        onChanged={onPhoneChanged} onBalancePatch={patchBalance} onToast={setToast} embedded={embedded} />
    ),
    [PHONE_APP.KITCHEN]: (embedded = false) => (
      <KitchenPanel onClose={embedded ? closePhone : () => setKitchenOpen(false)}
        onChanged={onPhoneChanged} embedded={embedded} />
    ),
    [PHONE_APP.MARKET]: (embedded = false) => (
      <MarketPanel onClose={embedded ? closePhone : () => setMarketOpen(false)}
        target={embedded ? undefined : marketTarget}
        onChanged={onPhoneChanged} embedded={embedded} />
    ),
    [PHONE_APP.NOTIFICATIONS]: (embedded = false) => (
      <NotificationFeedPanel feed={notifications} announcements={ops.announcements}
        onClose={embedded ? closePhone : closeNotifications} onRead={refreshBadges} embedded={embedded} />
    ),
    [PHONE_APP.MAIL]: (embedded = false) => (
      <MailPanel onClose={embedded ? closePhone : closeMail} onChanged={(count) => {
        patchMailBadge(count);
        onPhoneChanged();
      }} onBalancePatch={patchBalance} onToast={setToast} embedded={embedded} />
    ),
  };

  const renderPhone = (chatApp: React.ReactNode, chatBadge: boolean) => phoneOpen && createPortal(
    <PlayPhone
      onLeaveGarden={place === "farm" && !visiting && profile && !guest ? joinCity : undefined}
      weather={weather}
      serverOffset={serverOffset}
      today={{
        ordersLeft, serverOffset,
        onOrders: () => { closeModals(); setOrdersOpen(true); },
        onQuests: () => { closeModals(); setQuestOpen(true); },
        onEvents: () => openPhone(PHONE_APP.EVENTS),
        onBarn: (type) => openAtHome(() => setBarnOpen(type)),
        onTree: (tree) => openAtHome(() => walkThen(() => setSelectedTree(tree), { tree })),
        onPlot: openPlotAtHome,
      }}
      onUpgrade={(barn) => openAtHome(() => barn ? setBarnOpen(barn) : setHomeOpen(true))}
      key={String(phoneScreen)}
      initialApp={typeof phoneScreen === "string" ? phoneScreen : undefined}
      suspended={!!reportMsg}
      guidedApp={compactHud && isHudPhoneApp(hudGuide) ? hudGuide : undefined}
      onAppOpen={compactHud ? (app) => {
        if (app === hudGuide) setUnlockGuide(undefined);
        if (app === PHONE_APP.SELL) setInitialSale(undefined);
        if (app === PHONE_APP.NOTIFICATIONS) ops.markRead(ops.unread.map((a) => a.id));
      } : undefined}
      hudBadges={{ ...hudAppBadges, [PHONE_APP.CHAT]: Number(chatBadge) }}
      hudApps={{
        [PHONE_APP.FRIENDS]: hudPanels[PHONE_APP.FRIENDS](true),
        [PHONE_APP.MAIL]: hudPanels[PHONE_APP.MAIL](true),
        ...(compactHud && {
        [PHONE_APP.BAG]: hudPanels[PHONE_APP.BAG](true),
        [PHONE_APP.QUESTS]: hudPanels[PHONE_APP.QUESTS](true),
        [PHONE_APP.CHAT]: chatApp,
        [PHONE_APP.KITCHEN]: hudPanels[PHONE_APP.KITCHEN](true),
        [PHONE_APP.MARKET]: hudPanels[PHONE_APP.MARKET](true),
        [PHONE_APP.ORDERS]: hudPanels[PHONE_APP.ORDERS](true),
        [PHONE_APP.GIFTS]: hudPanels[PHONE_APP.GIFTS](true),
        [PHONE_APP.SHOP]: hudPanels[PHONE_APP.SHOP](true),
        [PHONE_APP.SELL]: hudPanels[PHONE_APP.SELL](true),
        [PHONE_APP.NOTIFICATIONS]: hudPanels[PHONE_APP.NOTIFICATIONS](true),
        }),
      }}
      onClose={closePhone}
      ride={{
        client: cityReconnecting ? null : realtimeRef.current,
        ride: npcRide,
        mapDestination: rideDestination,
        blocked: !outdoors ? "Chỉ gọi xe khi đang ngoài phố."
          : riding ? "Hãy xuống xe trước khi gọi Crab."
          : shipper.board?.active || drivingExam.active ? "Hãy kết thúc đơn Crab hoặc bài thi trước khi gọi xe."
          : getJobState()?.session ? "Đang làm ca, hãy kết thúc ca trước khi gọi xe về nhà."
          : undefined,
        onBooked: closePhone,
      }}
      onRideDestination={setRideDestination}
      onEventsChanged={onPhoneChanged}
      onChanged={onPhoneChanged}
      crabBadge={phoneBadge}
      badges={badges}
      bridge={bridge}
      inCity={outdoors}
      level={level ?? 1}
      initialPos={phonePosition}
      targetCode={navTarget}
      onTargetCodeChange={setNavTarget}
      onNotice={setToast}
      daily={daily}
      profile={guest ? null : profile}
      pets={guardPet ? [guardPet, ...(homePets ?? [])] : homePets ?? []}
      garage={garage}
      crab={{ ...crab, inCity: outdoors }}
    />,
    document.body,
  );

  const examHud = roadExam && (
    <DrivingExamHud attempt={roadExam} exam={drivingExam} inGround={inDrivingGround}
      onEnter={() => enterInterior(DRIVING_GROUND.code)}
      onYard={() => { if (drivingExam.yardCode) enterInterior(drivingExam.yardCode); }}
      onAbandon={abandonDrivingExam} onTheory={() => setDrivingExamOpen(true)} />
  );
  useEffect(() => {
    if (!inDrivingLobby || !drivingExamOpen || drivingExam.active) setDrill(null);
  }, [inDrivingLobby, drivingExamOpen, drivingExam.active]);
  if (drill && inDrivingLobby && drivingExamOpen && !drivingExam.active)
    return <DrivingDrill drill={drill} onBack={() => setDrill(null)} />;
  return (
    <InviteContext.Provider value={!guest && place === "city" ? () => setInviteOpen(true) : null}>
    <main
      style={{
        position: "fixed",
        inset: 0,
        overflow: "hidden",
        touchAction: "none",
      }}
    >
      {outdoors && !guest && lakeStop && realtimeRef.current && (
        <WalkingStreet key={lakeStop.code} stop={lakeStop} rt={realtimeRef.current} onBalanceChanged={load}
          navigate={setNavTarget} />
      )}
      {outdoors && !guest && nearLake && weather?.rainbowEndsAt && claimedRainbow !== weather.rainbowEndsAt && (
        <button type="button" className="gpn-btn" disabled={claimingRainbow}
          style={{ position: "absolute", left: "50%", bottom: "22%", transform: "translateX(-50%)", zIndex: 5 }}
          onClick={async () => {
            setClaimingRainbow(true);
            try {
              const result = await idempotentApi<{ cards: number; unlocked: boolean }>(
                `${ApiRoutes.CITY.BASE}/${ApiRoutes.CITY.RAINBOW_CLAIM}`, { method: "POST" });
              setClaimedRainbow(weather.rainbowEndsAt);
              setToast(result.unlocked ? `Đã mở danh hiệu ${RAINBOW_TITLE.name}!` : `Đã nhận ${RAINBOW_CARD.name} · ${result.cards} tấm`);
              void refreshAll().catch(() => undefined);
            } catch (error) {
              setToast(error instanceof Error ? error.message : "Chưa nhận được bưu thiếp.");
            } finally {
              setClaimingRainbow(false);
            }
          }}>Ngắm cầu vồng</button>
      )}
      {singleTab.inactive && (
        <AlertDialog
          title="Tài khoản đang mở ở tab khác"
          message="Bạn vừa mở game ở tab khác nên tab này tạm dừng để không lệch dữ liệu."
          cancel="Về trang chủ"
          action="Chơi tại đây"
          onCancel={() => router.push("/")}
          onAction={singleTab.takeOver}
        />
      )}
      <div className={`scene-fade${sceneFade ? " is-on" : ""}`} aria-hidden={!sceneFade}>
        <span>{sceneFade}</span>
      </div>
      {canvasMountedRef.current && (
        <GameCanvas
          homeRoom={insideHome} onLeaveHome={leaveHome}
          homeFloor={roomFloor} onHomeFloor={setRoomFloor} roomShop={roomShop}
          roomDraft={roomDraft} onRoomDraft={setRoomDraft}
          bridge={bridge}
          prepareSceneBackground={prepareSceneBackground}
          weather={weather}
          initialQuality={initialSettings.quality}
          initialLimitFps={playbackSettings(initialSettings).limitFps}
          initialEnvEffects={playbackSettings(initialSettings).envEffects}
          initialFovDeg={initialSettings.fovDeg}
          initialWalkView={initialSettings.walkView}
          initialCropLabels={initialSettings.cropLabels}
          place={place === "city" ? (interior ? "interior" : "city") : "farm"}
          interior={interior}
          interiorRoom={interiorRoom}
          citySpawn={inDrivingLobby ? latestCityMove ?? citySpawn : citySpawn}
          // Xe đang cắm sạc: coi như chưa có xe để nhân vật tự xuống xe
          vehiclePaint={examVehicle ? undefined : activeVehicle?.customization}
          vehicleUpgrades={examVehicle ? undefined : activeVehicle?.upgrades}
          vehiclePlate={examVehicle ? undefined : activeVehicle?.plate}
          vehicle={examVehicle ?? (driver || activeCharging > 0 ? null : vehicleState.active)}
          hasCar={vehicleState.vehicles.some((v) => VEHICLES[v.kind]?.kind === "car")}
          fuelM={examVehicle ? undefined : activeVehicle?.fuelM}
          autoRide={autoRideCity}
          guardDog={guardDog}
          homePets={visiting ? visiting.pets : homePets}
          homePetsOwner={visiting ? visiting.owner.displayName : profile?.displayName}
          canCareVisitPets={visiting?.canCarePets}
          walkingPet={walkingPet}
          dirty={!!profile?.dirty}
          character={look ?? undefined}
          houseBuildAt={houseBuildAt === null ? null : houseBuildAt - serverOffset}
          cooking={cooking}
          visiting={!!visiting}
          inscription={visiting ? visiting.inscription : inscription}
          houseLevel={(visiting ? Math.min(3, Math.max(1, visiting.houseLevel)) : houseLevel) as 1 | 2 | 3}
          selfPlayerId={profile?.id}
          paused={paused3d || singleTab.inactive}
        />
      )}
      {place === "city" && !inDrivingGround && (
        <VehicleGauge
          bridge={bridge}
          state={vehicleState}
          selectionBlock={vehicleSelectionBlock}
          onChanged={setVehicleState}
          onToast={setToast}
          onToggleRide={() => bridge.send({ type: "toggleRide" })}
          onChat={compactHud ? () => openPhone(PHONE_APP.CHAT) : undefined}
          onCycleView={() => bridge.send({ type: "cycleRideView" })}
          onNearestStation={(position, energy) => {
            const nearest = POIS.filter((poi) => FUEL_STATIONS[poi.code] === energy)
              .sort((a, b) => Math.hypot(a.at.x - position.x, a.at.y - position.y) - Math.hypot(b.at.x - position.x, b.at.y - position.y))[0];
            if (nearest) setNavTarget(nearest.code);
          }}
          onCharged={(kind) => {
            setVehicleState((prev) => ({
              ...prev,
              vehicles: prev.vehicles.map((v) => (v.kind === kind ? { ...v, chargeUntil: null } : v)),
            }));
            void refreshAll().catch(() => undefined);
          }}
        />
      )}
      {profile && !insideHome && (
        <Hud
          weather={weather}
          profile={profile}
          onOpenWardrobe={() => { closeModals(); setWardrobeOpen(true); }}
          onProfileChanged={() => void refreshAll().catch(() => undefined)}
          bridge={bridge}
          guide={hudGuide}
          onGuided={() => setUnlockGuide(undefined)}
          pinned={
            roadExam ? null : !visiting && activeTutorial ? (
              <TutorialPin
                quest={activeTutorial}
                step={tutorialStep}
                total={tutorialTotal}
                hint={tutorialHint}
                onOpen={openTrackedQuest}
              />
            ) : story && !activeTutorial && !visiting ? (
              <StoryPin story={story} level={profile.level} tipConfig={tipConfig} onOpen={() => { closeModals(); setStoryOpen(true); }} />
            ) : null
          }
          chat={{
            active: place === "city" && !inDrivingGround,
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
          notificationBadge={hudAppBadges[PHONE_APP.NOTIFICATIONS]}
          tutorialFinished={!guest && !!daily?.tutorial.length && !activeTutorial}
          locationName={interior ? INTERIORS[interior]?.name : undefined}
          farmPhoto={place === "farm" && !interior}
          outdoorPosition={place === "city" && !interior ? citySpawn : undefined}
          visiting={visiting?.owner ?? null}
          onGoHome={goHome}
          onInventory={() => { closeModals(); setInventory(true); }}
          onShop={() => { closeModals(); setNpc("sau"); }}
          onSell={() => { if (compactHud) openPhone(PHONE_APP.SELL); else { closeModals(); setNpc("tin"); } }}
          onGifts={() => { closeModals(); setGiftOpen(true); }}
          onQuests={() => { closeModals(); setQuestOpen(true); }}
          onFriends={() => { closeModals(); setFriendsOpen(true); }}
          onOrders={() => { closeModals(); setOrdersOpen(true); }}
          onMail={() => { closeModals(); setMailOpen(true); }}
          onNotifications={() => {
            closeModals();
            setNotificationsOpen(true);
            ops.markRead(ops.unread.map((a) => a.id));
          }}
          onKitchen={() => { closeModals(); setKitchenOpen(true); }}
          onMarket={() => { closeModals(); setMarketTarget(undefined); setMarketOpen(true); }}
          onPhone={() => openPhone()}
          hideTips={!!activeTutorial || !!unlock || storyOpen || cityIntroOpen}
          trackedQuest={trackedQuest && (activeTutorial?.claimable ? "Nhận thưởng" : tutorialLabel ?? trackedQuest)}
          onMobileQuests={activeTutorial ? openTrackedQuest : () => openPhone(PHONE_APP.QUESTS)}
          renderPhone={renderPhone}
          guidedPhoneApp={hudGuide === "phone" || isHudPhoneApp(hudGuide)}
          mobilePhoneBadge={Object.values(hudAppBadges).some((count) => count > 0)}
          phoneBadge={phoneBadge}
          onLogout={async () => {
            await logout();
            router.replace("/login");
          }}
          onPasswordChanged={() => {
            setToast("✓ Đã đổi mật khẩu, các thiết bị khác đã được đăng xuất");
          }}
        />
      )}
      {/* Trong Cung Giải Trí: nút cố định mở lại bảng chọn bàn bất cứ lúc nào (khách cũng có thể tự đi tới bàn bấm E) */}
      {place === "city" && interior && INTERIORS[interior]?.kind === "game_hall" && isMinigameVenue(interior) && !mgVenue && (
        <button type="button" className="hall-pick" onClick={() => { setMgGame(undefined); setMgSpot(undefined); setMgVenue(interior); }}>
          Chọn bàn
        </button>
      )}
      {place === "farm" && !insideHome && !visiting && farm && profile && (
        <BatchBar season={weather?.season} plots={farm.plots} level={profile.level} items={farm.items} offset={farm.offset} onPatch={patchPlots} onDone={() => void refreshAll().catch(() => undefined)} onToast={setToast} />
      )}
      {place === "farm" && !insideHome && !visiting && farm && profile && (
        <DecorBar onInscription={setInscription} bridge={bridge} items={farm.items} onChanged={refreshAll} onToast={setToast} />
      )}
      {((place === "city" && interior !== HANG_HANH && !inDrivingGround) || (place === "farm" && mapOpen)) && (
        <CityPoiNav
          bridge={bridge}
          inCity={place === "city"}
          level={profile?.level}
          initialPos={citySpawn}
          mapOpen={mapOpen}
          onMapOpenChange={setMapOpen}
          targetCode={navTarget}
          onTargetCodeChange={setNavTarget}
          onReturnFarm={returnToFarm}
          onNotice={setToast}
          marks={mapMarks}
          shipperTarget={shipper.target}
          shipperDoorDropoff={shipper.doorDropoff}
          shipperStop={shipper.arrival}
          shipperParcelPoint={shipper.parcelPoint}
          npcRideRoute={npcRide?.route}
          indoorPoi={interior ? INTERIORS[interior]?.poi : undefined}
        />
      )}
      {place === "city" && !cityReconnecting && !shipperOpen && !mapOpen && !phoneOpen && (
        <>
          {/* Trong khu sát hạch, khung thi là thông tin chính nên nổi giữa trên màn hình. */}
          {roadExam && inDrivingGround && examHud}
          {(roadExam || npcRide || driver || convoy || inDrivingLobby) && (
            <CityStatusSlot>
              {inDrivingLobby && !visibleExam && !drivingExamOpen && (
                <button type="button" className="gpn-btn sm" disabled={!drivingExam.stations.checkIn}
                  onClick={() => setDrivingExamOpen(true)}>Check-in tại quầy</button>
              )}
              {roadExam && !inDrivingGround && examHud}
              {convoy && realtimeRef.current && <ConvoyStatus convoy={convoy} rt={realtimeRef.current} position={lastCityPosRef} />}
              {driver && <button type="button" className="gpn-btn sm" onClick={() => realtimeRef.current?.leavePassenger()}>
                Đang đi cùng {driver} · <span className="key-hint">[B] </span>Xuống xe
              </button>}
              {npcRide && <NpcRideStatus key={npcRide.id} ride={npcRide} client={realtimeRef.current} />}
            </CityStatusSlot>
          )}
          {!interior && !npcRide && !driver && (
            <div className={drivingExamStyles.cityStatus}>
              <ShipperHud
                bridge={bridge}
                arrivalKey={shipper.arrivalKey}
                board={shipper.board}
                bag={crab.bag}
                offer={shipperOffer}
                onOfferAnswered={onShipperOfferAnswered}
                clockOffset={shipper.clockOffset}
                onRefresh={shipper.refresh}
                onChanged={crab.onChanged}
                onToast={setToast}
                onOpen={() => setShipperOpen(true)}
              />
            </div>
          )}
        </>
      )}
      {place === "city" && !interior && (
        <CityPoiPrompt
          bridge={bridge}
          initialPos={citySpawn}
          hasVehicle={!driver && vehicleState.vehicles.length > 0}
          hidden={
            showLoading ||
            mapOpen ||
            phoneOpen ||
            !!cityPoi ||
            drivingExamOpen ||
            !!vetOpen ||
            !!npc ||
            marketOpen ||
            shipperOpen ||
            !!mgVenue ||
            paused3d
          }
          shipperTarget={shipper.target}
          onOpenShipper={() => setShipperOpen(true)}
          guest={guest}
          onToast={setToast}
          onChanged={refreshAll}
        />
      )}
      {/* Đưa bảng ra ngoài canvas để touch-action của cảnh không chặn cuộn trên mobile. */}
      {inventory && createPortal(hudPanels[PHONE_APP.BAG](), document.body)}
      {npc && createPortal(hudPanels[npc === "tin" ? PHONE_APP.SELL : PHONE_APP.SHOP](), document.body)}
      {giftOpen && createPortal(hudPanels[PHONE_APP.GIFTS](), document.body)}
      {questOpen && createPortal(hudPanels[PHONE_APP.QUESTS](), document.body)}
      {dialogSceneReady && !playPanelOpen && tutorialOpen && activeTutorial && profile && createPortal(
        <TutorialOverlay key={`${activeTutorial.code}:${activeTutorial.claimable}:${tutorialIntro}`} quest={activeTutorial} intro={tutorialIntro} level={profile.level} harvestReady={farm?.plots.some((p) => p.status === "READY") ?? false} onClose={() => setTutorialOpen(false)} onIntroDone={markIntroSeen} onChanged={async () => {
          setToast(`✓ +${activeTutorial.rewardXu} Xu${activeTutorial.rewardXp ? ` · +${activeTutorial.rewardXp} XP` : ""}`);
          await refreshAll();
        }} />,
        document.body,
      )}
      {dialogSceneReady && cityIntroVisible && !tutorialOpen && (
        <CityIntroOverlay onClose={closeCityIntro} onOpenMap={() => { closeCityIntro(); setMapOpen(true); }} />
      )}
      {dialogSceneReady && unlock && !activeTutorial && !guidancePaused && createPortal(
        <UnlockCard level={unlock.level} items={unlock.items} showMinigameIntro={unlock.showMinigameIntro} onClose={closeUnlock} />,
        document.body,
      )}
      {dialogSceneReady && storyOpen && story && !activeTutorial && !unlock && !guidancePaused && createPortal(
        <StoryDialog key={`${story.code}:${story.status}`} story={story} onClose={() => setStoryOpen(false)} onChanged={refreshAll} onNavigate={goToStoryPlace} />,
        document.body,
      )}
      {dialogSceneReady && (() => {
        const q = sideOpen && sideQuests.find((x) => x.code === sideOpen);
        return q && createPortal(<StoryDialog key={`${q.code}:${q.status}`} story={q} onClose={() => setSideOpen(null)} onChanged={refreshAll} onNavigate={goToStoryPlace} />, document.body);
      })()}
      {friendsOpen && profile && createPortal(hudPanels[PHONE_APP.FRIENDS](), document.body)}
      {ordersOpen && profile && createPortal(hudPanels[PHONE_APP.ORDERS](), document.body)}
      {barnOpen && createPortal(
        <BarnPanel key={barnOpen} type={barnOpen} level={profile?.level ?? 1} offset={farm?.offset ?? 0} onClose={() => setBarnOpen(null)}
          onChanged={() => { setBarnVersion((v) => v + 1); void refreshAll().catch(() => undefined); }} onToast={setToast} />,
        document.body,
      )}
      {garageOpen && createPortal(
        <GaragePanel {...garage} onClose={() => setGarageOpen(false)} />,
        document.body,
      )}
      {kitchenOpen && createPortal(hudPanels[PHONE_APP.KITCHEN](), document.body)}
      {marketOpen && createPortal(hudPanels[PHONE_APP.MARKET](), document.body)}
      {vetOpen && createPortal(
        <VetPanel key={feedPetId ?? vetOpen} atClinic={vetOpen === "clinic"} feedPetId={feedPetId} spousePet={spousePet && {
          id: feedPetId!, name: spousePet.name, species: spousePet.species, fedUntil: spousePet.fedUntil ?? null,
        }} onCare={reactToPet}
          onTrick={(event) => bridge.send({ ...event, type: "petReaction" })}
          onClose={() => { setVetOpen(null); setFeedPetId(undefined); }}
          level={level ?? 1} outside={place === "city" && !interior} onPetsLoaded={setPets} onChanged={() => void refreshAll().catch(() => undefined)} />, document.body)}
      {shipperOpen && profile && createPortal(
        <ShipperPanel {...crab} onClose={() => setShipperOpen(false)}
          onNavigate={(code) => { setNavTarget(code); setShipperOpen(false); }} />, document.body)}
      {mgVenue && realtimeRef.current && createPortal(
        <MinigamePanel
          voiceHostRef={setTableVoiceHost}
          venue={mgVenue}
          game={mgGame}
          spot={mgSpot}
          room={interior === mgVenue ? interiorRoom : undefined}
          onRoom={(n) => { closeModals(); enterInterior(mgVenue, n); }}
          rt={realtimeRef.current}
          table={mgTable?.venue === mgVenue ? mgTable : null}
          onBalanceChanged={load}
          onClose={() => {
            if (mgTable?.mySeat === null) void realtimeRef.current?.minigame("MINIGAME_LEAVE");
            setMgSpot(undefined);
            setMgVenue(null);
          }}
          onLeft={() => setMgTable(null)}
          onToast={setToast}
        />,
        document.body,
      )}
      {cityPoi && createPortal(
        <CityPoiSheet
          onNavigate={(code) => { setNavTarget(code); setCityPoi(null); }}
          bridge={bridge}
          onFoot={!riding && !npcRide && !driver}
          vehicleSelectionBlock={vehicleSelectionBlock}
          poi={cityPoi}
          level={profile?.level}
          gold={profile?.gold ?? null} gems={profile?.gems ?? 0} onBalancePatch={patchBalance}
          side={sideQuests}
          vehicleState={vehicleState}
          onVehicleState={setVehicleState}
          onClose={() => setCityPoi(null)}
          onOpenDrivingExam={() => { setCityPoi(null); setDrivingExamOpen(true); }}
          onOpenMinigame={() => { if (isMinigameVenue(cityPoi)) { setMgGame(undefined); setMgSpot(undefined); setMgVenue(cityPoi); } setCityPoi(null); }}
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
      {drivingExamOpen && createPortal(
        <DrivingExamPanel onDrill={inDrivingLobby ? setDrill : undefined} exam={drivingExam} inGround={inDrivingGround} onEnter={() => enterInterior(DRIVING_GROUND.code)} onClose={() => setDrivingExamOpen(false)} />,
        document.body,
      )}
      <JobNavigation setNavTarget={setNavTarget} />
      {place === "city" && <JobTracker rt={realtimeRef.current} />}
      {pendingCityExit && <JobLeaveDialog onCancel={cancelCityExit} onAction={pendingCityExit} />}
      {notificationsOpen && createPortal(hudPanels[PHONE_APP.NOTIFICATIONS](), document.body)}
      {mailOpen && createPortal(hudPanels[PHONE_APP.MAIL](), document.body)}
      {selectedPlot !== null && (visiting?.plots ?? farm?.plots)?.find((p) => p.plotIndex === selectedPlot) && createPortal(
        <PlayPlotOverlay
          season={weather?.season}
          onWalk={(clip, plotIndex, run) => walkThen(run, { clip, plotIndex })}
          key={`${visiting?.owner.username ?? "home"}-${selectedPlot}`}
          at={plotAt}
          mastery={farm?.mastery}
          plot={(visiting?.plots ?? farm?.plots)!.find((p) => p.plotIndex === selectedPlot)!}
          items={farm?.items ?? []}
          offset={farm?.offset ?? 0}
          visit={visiting}
          onClose={() => setSelectedPlot(null)}
          onChanged={refreshAll}
          onPatch={(patch) => patchPlot(selectedPlot, patch)}
          onError={setToast}
          onGuildXp={setToast}
          gold={profile?.gold ?? null}
          gems={profile?.gems}
          onBalancePatch={patchBalance}
          level={profile?.level}
        />,
        document.body,
      )}
      {tree && createPortal(
        <TreePanel onWalk={(run) => walkThen(run, { clip: "hai_khe", tree: tree.code })} key={`${visiting?.owner.username ?? "home"}-${tree.code}`} tree={tree} offset={serverOffset} visit={visiting} level={profile?.level}
          onClose={() => setSelectedTree(null)} onChanged={refreshAll} onError={setToast}
          canDig={!visiting && !!farm && tree.code === "tree_starfruit" && DIG_CONFIG.pages.every((c) => farm.items.some((i) => i.code === c && i.quantity > 0))} />, document.body,
      )}
      {insideHome && profile && (roomShop && !visiting ? createPortal(
        <RoomPanel room={insideHome} level={profile.level} gold={profile.gold} floor={roomFloor}
          draft={roomDraft} setDraft={setRoomDraft} update={setInsideHome} refresh={refreshAll}
          close={() => { setRoomShop(false); setRoomDraft(undefined); }} />, document.body
      ) : <>
        <MobileWalkControls bridge={bridge} prefs={initialSettings} outdoors={false}/>
        <div className={homeStyles.bar}>
          <button className="gpn-btn" onClick={leaveHome}>Ra vườn</button>
          <strong>{visiting ? "Nhà của " + visiting.owner.displayName : ["Nhà tranh", "Nhà ba gian", "Nhà hai tầng"][insideHome.level - 1]}</strong>
          {insideHome.level === 3 && <button className="gpn-btn alt" onClick={() => setRoomFloor(1 - roomFloor)}>{roomFloor ? "Xuống" : "Lên lầu"}</button>}
          {!visiting && <button className="gpn-btn" onClick={() => setRoomShop(true)}>Nội thất</button>}
        </div>
      </>)}
      {wardrobeOpen && profile && createPortal(
        <GamePanel size="lg" title="Tủ đồ" icon={<Icon.bag />} onClose={() => setWardrobeOpen(false)}>
          <TailorPanel mode="closet" onChanged={refreshAll} onToast={setToast} />
        </GamePanel>, document.body)}
      {homeOpen && profile && createPortal(
        <HomeSheet onEnter={enterHome} level={profile.level} offset={farm?.offset ?? 0} onClose={() => setHomeOpen(false)} onChanged={refreshAll}
          onHouseLevel={(l) => setHouseLevel(Math.min(3, Math.max(1, l)) as 1 | 2 | 3)} />, document.body,
      )}
      {buyPlot !== null && profile && createPortal(
        <ExpandPlotSheet key={buyPlot} plotIndex={buyPlot} level={profile.level} onClose={() => setBuyPlot(null)} onDone={refreshAll} />,
        document.body,
      )}
      {place === "city" && minigameInvite && realtimeRef.current && createPortal(
        <MinigameInviteHud key={minigameInvite.id} invite={minigameInvite} rt={realtimeRef.current} onToast={setToast} />, document.body)}
      {convoyInvite && !rideInvite && createPortal(
        <AlertDialog title={`Đi theo đoàn của ${convoyInvite.name}?`} message="Mỗi người tự lái xe của mình. Bạn có thể rời đoàn bất cứ lúc nào."
          action="Tham gia" cancel="Từ chối"
          onAction={() => { realtimeRef.current?.answerConvoy(convoyInvite.id, true); setConvoyInvite(null); }}
          onCancel={() => { realtimeRef.current?.answerConvoy(convoyInvite.id, false); setConvoyInvite(null); }} />,
        document.body)}
      {rideInvite && createPortal(
        <AlertDialog title={`Đi cùng ${rideInvite.name}?`} message="Chuyến đi miễn phí. Bạn có thể xuống xe bất cứ lúc nào."
          action="Lên xe" cancel="Từ chối"
          onAction={() => { realtimeRef.current?.answerPassenger(rideInvite.id, true); setRideInvite(null); }}
          onCancel={() => { realtimeRef.current?.answerPassenger(rideInvite.id, false); setRideInvite(null); }} />,
        document.body)}
      {playerCard && createPortal(
        <PlayerCardSheet
          key={playerCard.playerId}
          canInviteConvoy={riding && !interior && (!convoy || (convoy.leading && convoy.count < convoy.limit))}
          canInvitePassenger={riding && !interior && (VEHICLES[vehicleState.active ?? ""]?.seats ?? 1) > 1}
          target={playerCard}
          rt={realtimeRef.current}
          onClose={() => setPlayerCard(null)}
          onToast={setToast}
          onVisit={visitFarm}
        />,
        document.body,
      )}
      {reportMsg && createPortal(
        <ChatReportSheet key={reportMsg.id} msg={reportMsg} onClose={() => setReportMsg(null)} onToast={setToast} />,
        document.body,
      )}
      {/* Thông báo vận hành mới nhất chưa đọc: hiện tới khi người chơi đóng hoặc mở 🔔 */}
      {ops.unread[0] && !guest && (
        <div className="guest-bar ops-ann" role="status">
          <span className="guest-ic" aria-hidden><GiEnvelope /></span>
          <div className="guest-txt">
            <b>{ops.unread[0].title}</b>
            <small>{ops.unread[0].body}</small>
          </div>
          <button type="button" className="gpn-btn sm alt" onClick={() => ops.markRead([ops.unread[0]!.id])}>Đã xem</button>
        </div>
      )}
      <PlayToast
        message={toast}
        onDismiss={setToast}
        movementBridge={sceneReady && !sceneLoading && !sceneFade && !guidancePaused ? bridge : undefined}
      />
      <PlaySessionStatus reconnecting={reconnecting || cityReconnecting} guest={guest} onLogin={() => router.push("/login")} />
      <PlayLoading
        place={place}
        destinationKnown={destinationKnown}
        interiorName={interior ? INTERIORS[interior]?.name : undefined}
        backgroundImage={backgroundImage}
        profilePending={profilePending}
        farmPending={farmPending}
        showLoading={showLoading}
        sceneLoading={sceneLoading}
        level={level}
        tipConfig={tipConfig}
        task={profile && activeTutorial
          ? { name: activeTutorial.name, npc: tutorialSpeaker(activeTutorial.code) }
          : profile && story && story.status !== "LOCKED"
            ? { name: story.name, npc: NPC_NAME[story.npc] }
            : undefined}
        error={error}
        cityError={cityErr}
        onRetry={load}
        onJoinCity={joinCity}
        onLeaveCity={returnToFarm}
      />
      {!guest && place === "city" && !cityReconnecting && realtimeRef.current && createPortal(
        <VoiceDock
          tableHost={tableVoiceHost}
          socket={realtimeRef.current.voiceSocket()}
          channel={mgTable ? (mgTable.mySeat === null ? null : mgTable.id) : outdoors ? "street" : null}
          open={inviteOpen}
          setOpen={setInviteOpen}
          toast={setToast}
          navigate={(code) => { closeModals(); setNavTarget(code); }}
        />, document.body)}
    </main>
    </InviteContext.Provider>
  );
}

