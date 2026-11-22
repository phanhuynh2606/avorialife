"use client";

import { BatchBar } from "../../components/BatchBar";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
// Nhập riêng bridge để three.js không lọt vào bundle tải đầu (GameCanvas tải sau qua dynamic)
import { createGameBridge, type FarmPlotView } from "@avoria/game-client/bridge";
import { affinityKey, calculatePlotUnlockCost, DIG_CONFIG, FUEL_STATIONS, NEEDS_CONFIG, NPCS, POIS, REST_CONFIG, SHOP_MEALS, type VehicleKind } from "@avoria/game-config";
import { FuelStation, VehicleGauge, VehicleShop, useChargeLeft, type VehicleState } from "../../components/VehiclePanel";
import { CityPoiNav } from "../../components/CityPoiNav";
import { PhonePanel, type PhoneApp } from "../../components/PhonePanel";
import { VetPanel } from "../../components/VetPanel";
import { FishingPanel } from "../../components/FishingPanel";
import { DecorBar } from "../../components/DecorBar";
import { NpcAffinity } from "../../components/NpcAffinity";
import { SideQuestButton } from "../../components/SideQuestButton";
import { createRealtimeClient } from "../../lib/realtime";
import { MinigamePanel } from "../../components/minigame/MinigamePanel";
import type { MinigameVenue, TableView } from "@avoria/contracts";
import { PlotPanel, TreePanel, type FarmItem, type TreeView } from "../../components/PlotPanel";
import { Sheet } from "../../components/ui";
import { Hud, type Profile } from "../../components/Hud";
import { LoadingScreen } from "../../components/LoadingScreen";
import { InventoryPanel } from "../../components/InventoryPanel";
import { NpcShopPanel } from "../../components/NpcShopPanel";
import { GiftPanel, type RetentionData } from "../../components/GiftPanel";
import { QuestPanel, countDailyClaimable, countWeeklyClaimable, type DailyQuestResponse, type WeeklyQuestResponse } from "../../components/QuestPanel";
import { FriendsPanel, countFriendInvites, type FriendsData, type VisitFarmData } from "../../components/FriendsPanel";
import { OrdersPanel, countDeliverableOrders, type OrdersBoardData } from "../../components/OrdersPanel";
import { BarnPanel } from "../../components/BarnPanel";
import { KitchenPanel } from "../../components/KitchenPanel";
import { MarketPanel } from "../../components/MarketPanel";
import { TutorialOverlay } from "../../components/TutorialOverlay";
import { NPC_NAME, StoryDialog, StoryPin, needLine, storyGuide } from "../../components/StoryDialog";
import { UnlockCard, unlocksBetween } from "../../components/UnlockCard";
import type { IconName } from "../../components/icons";
import { MailPanel, countUnclaimedMail, type MailView } from "../../components/MailPanel";
import { api, ApiError, hasSession, logout, refreshSession, setReconnectListener } from "../../lib/api";
import type { Appearance, ChatMessageEvent, Outfit } from "@avoria/contracts";

// WebGL/WebGPU chỉ chạy trên trình duyệt
const GameCanvas = dynamic(
  () => import("@avoria/game-client").then((m) => m.GameCanvas),
  { ssr: false },
);

type Me = {
  player: Omit<Profile, "gold" | "gems"> & {
    activeVehicle?: VehicleKind | null;
    vehicles?: VehicleState["vehicles"];
    hasDog?: boolean;
    inCity?: boolean;
    restUntil?: string | null;
    restMinutesToday?: number;
  };
  wallet: { gold: string; gems: number } | null;
  character: { appearanceSetAt: string | null; appearance: Appearance | null; outfit: Outfit } | null;
  home: { houseLevel: number } | null;
};

export default function PlayPage() {
  const router = useRouter();
  const bridge = useMemo(createGameBridge, []);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reconnecting, setReconnecting] = useState(false);
  const [inventory, setInventory] = useState(false);
  const [npc, setNpc] = useState<"sau" | "tin" | null>(null);
  const [giftOpen, setGiftOpen] = useState(false);
  const [questOpen, setQuestOpen] = useState(false);
  const [tutorial, setTutorial] = useState<DailyQuestResponse["tutorial"] | null>(null);
  const [tutorialOpen, setTutorialOpen] = useState(false);
  const [tutorialIntro, setTutorialIntro] = useState(false);
  const tutorialSeen = useRef("");
  const [story, setStory] = useState<DailyQuestResponse["story"]>(null);
  const [storyOpen, setStoryOpen] = useState(false);
  const [sideQuests, setSideQuests] = useState<DailyQuestResponse["side"]>([]);
  // Dấu nhiệm vụ trên bản đồ theo POI có NPC: ✔ xong chờ báo, ★ cốt truyện đang theo, ❗ có việc nhờ
  const mapMarks = useMemo(() => {
    const m: Record<string, string> = {};
    for (const p of POIS) {
      if (!p.npc) continue;
      const k = affinityKey(p.npc);
      const side = sideQuests.find((q) => q.npc === k);
      const st = story?.npc === k ? story.status : null;
      if (side?.status === "CLAIMABLE" || st === "CLAIMABLE") m[p.code] = "✔";
      else if (st === "AVAILABLE" || st === "ACTIVE") m[p.code] = "★";
      else if (side?.status === "AVAILABLE") m[p.code] = "❗";
    }
    return m;
  }, [sideQuests, story]);
  const [sideOpen, setSideOpen] = useState<string | null>(null);
  const storySeen = useRef("");
  const [unlock, setUnlock] = useState<{ level: number; items: ReturnType<typeof unlocksBetween>["items"]; hud?: IconName } | null>(null);
  const [unlockGuide, setUnlockGuide] = useState<IconName | undefined>();
  const [friendsOpen, setFriendsOpen] = useState(false);
  const [kitchenOpen, setKitchenOpen] = useState(false);
  const [marketOpen, setMarketOpen] = useState(false);
  const [ordersOpen, setOrdersOpen] = useState(false);
  const [mailOpen, setMailOpen] = useState(false);
  const [barnOpen, setBarnOpen] = useState<"CHICKEN" | "COW" | "PIG" | null>(null);
  const [giftBadge, setGiftBadge] = useState(0);
  const [questBadge, setQuestBadge] = useState(0);
  const [friendBadge, setFriendBadge] = useState(0);
  const [orderBadge, setOrderBadge] = useState(0);
  const [mailBadge, setMailBadge] = useState(0);
  const [visiting, setVisiting] = useState<VisitFarmData | null>(null);
  const visitingRef = useRef<VisitFarmData | null>(null);
  const [guest, setGuest] = useState(false);
  const [farm, setFarm] = useState<{ plots: FarmPlotView[]; trees: TreeView[]; items: FarmItem[]; offset: number } | null>(null);
  const [selectedPlot, setSelectedPlot] = useState<number | null>(null);
  const [plotAt, setPlotAt] = useState<[number, number]>([0, 0]);
  const [toast, setToast] = useState<string | null>(null);
  const [sceneReady, setSceneReady] = useState(false);
  const [place, setPlace] = useState<"farm" | "toCity" | "city">("farm");
  const [citySpawn, setCitySpawn] = useState<{ x: number; y: number } | undefined>(undefined);
  const [cityErr, setCityErr] = useState<string | null>(null);
  const [cityReconnecting, setCityReconnecting] = useState(false);
  const [phoneOpen, setPhoneOpen] = useState(false);
  const [mapOpen, setMapOpen] = useState(false);
  const [navTarget, setNavTarget] = useState<string | null>(null);
  const [vetOpen, setVetOpen] = useState(false);
  // Ngoài 5 tiệm cố định còn các cây xăng / trạm sạc (mã trong FUEL_STATIONS)
  const [cityPoi, setCityPoi] = useState<string | null>(null);
  const [mgVenue, setMgVenue] = useState<MinigameVenue | null>(null);
  const [mgTable, setMgTable] = useState<TableView | null>(null);
  const [cityBusy, setCityBusy] = useState(false);
  const [vehicleState, setVehicleState] = useState<VehicleState>({ active: null, vehicles: [] });
  const [rideSpeed, setRideSpeed] = useState(0);
  const [ridePushing, setRidePushing] = useState(false);
  const activeVehicle = vehicleState.vehicles.find((v) => v.kind === vehicleState.active);
  const activeCharging = useChargeLeft(activeVehicle?.chargeUntil);
  const [hasDog, setHasDog] = useState(false);
  const [chatMessages, setChatMessages] = useState<ChatMessageEvent[]>([]);
  const [chatPending, setChatPending] = useState(false);
  const [chatErr, setChatErr] = useState<string | null>(null);
  const [reportMsg, setReportMsg] = useState<ChatMessageEvent | null>(null);
  const [reportReason, setReportReason] = useState("Quấy rối / ngôn từ không phù hợp");
  const [reportBusy, setReportBusy] = useState(false);
  const placeRef = useRef(place);
  placeRef.current = place;
  const profileRef = useRef(profile);
  profileRef.current = profile;
  const serverInCityRef = useRef(false);
  const lastCityPosRef = useRef<{ x: number; y: number; riding?: boolean } | null>(null);
  const realtimeRef = useRef<ReturnType<typeof createRealtimeClient> | null>(null);
  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(null), 3500);
    return () => clearTimeout(id);
  }, [toast]);
  const [selectedTree, setSelectedTree] = useState<string | null>(null);
  const [buyPlot, setBuyPlot] = useState<number | null>(null);
  const [buyError, setBuyError] = useState<string | null>(null);
  const [buyBusy, setBuyBusy] = useState(false);
  const buyBusyRef = useRef(false);
  const farmRef = useRef<typeof farm>(null);

  const sendFarm = useCallback((value: NonNullable<typeof farm>) => {
    bridge.send({ type: "setFarm", plots: value.plots, unlocked: value.plots.length, trees: value.trees, serverNow: new Date(Date.now() + value.offset).toISOString() });
  }, [bridge]);

  const sendVisitFarm = useCallback((visit: VisitFarmData) => {
    const offset = farmRef.current?.offset ?? 0;
    bridge.send({ type: "setFarm", plots: visit.plots, unlocked: visit.plots.length, trees: [], serverNow: new Date(Date.now() + offset).toISOString() });
    bridge.send({ type: "setDecor", items: visit.decor ?? [], edit: null });
  }, [bridge]);

  // vẽ trước kết quả thao tác lên ô (chờ server ~1 giây mới thấy là chậm); lần tải lại sau sẽ ghi đè bằng dữ liệu thật
  const patchPlot = useCallback((plotIndex: number, patch: Partial<FarmPlotView>) => {
    const curVisit = visitingRef.current;
    if (curVisit) {
      const nextVisit = { ...curVisit, plots: curVisit.plots.map((p) => (p.plotIndex === plotIndex ? { ...p, ...patch } : p)) };
      visitingRef.current = nextVisit;
      setVisiting(nextVisit);
      sendVisitFarm(nextVisit);
      return;
    }
    const cur = farmRef.current;
    if (!cur) return;
    const next = { ...cur, plots: cur.plots.map((p) => (p.plotIndex === plotIndex ? { ...p, ...patch } : p)) };
    farmRef.current = next;
    setFarm(next);
    sendFarm(next);
  }, [sendFarm, sendVisitFarm]);

  const patchPlots = useCallback((patches: Map<number, Partial<FarmPlotView>>) => {
    const cur = farmRef.current;
    if (!cur) return;
    const next = { ...cur, plots: cur.plots.map((p) => ({ ...p, ...patches.get(p.plotIndex) })) };
    farmRef.current = next;
    setFarm(next);
    sendFarm(next);
  }, [sendFarm]);

  const refreshFarm = useCallback(async () => {
    let serverDate: string | null = null;
    const [plots, trees, inventoryData] = await Promise.all([
      api<{ plots: FarmPlotView[] }>("v1/farming/plots", undefined, (date) => { serverDate = date; }),
      api<{ trees: TreeView[] }>("v1/trees"),
      api<{ bag: { items: FarmItem[] } }>("v1/inventory"),
    ]);
    const parsed = serverDate ? Date.parse(serverDate) : NaN;
    const value = { plots: plots.plots, trees: trees.trees, items: inventoryData.bag.items, offset: Number.isFinite(parsed) ? parsed - Date.now() : 0 };
    farmRef.current = value;
    setFarm(value);
    if (!visitingRef.current) sendFarm(value);
  }, [sendFarm]);

  // Ngoại hình + trang phục thật cho nhân vật trong cảnh; chỉ cập nhật khi đổi để không dựng lại nhân vật mỗi phút
  const [look, setLook] = useState<{ appearance: Appearance; outfit: Outfit } | null>(null);
  const [houseLevel, setHouseLevel] = useState<1 | 2 | 3>(1);

  const load = useCallback(async () => {
    try {
      const me = await api<Me>("v1/characters/me");
      if (!me.character?.appearanceSetAt) return router.replace("/create");
      const next = { appearance: me.character.appearance!, outfit: me.character.outfit };
      setLook((prev) => (JSON.stringify(prev) === JSON.stringify(next) ? prev : next));
      setHouseLevel(Math.min(3, Math.max(1, me.home?.houseLevel ?? 1)) as 1 | 2 | 3);
      setVehicleState({ active: me.player.activeVehicle ?? null, vehicles: me.player.vehicles ?? [] });
      setHasDog(!!me.player.hasDog);
      serverInCityRef.current = !!me.player.inCity;
      setProfile({ ...me.player, gold: me.wallet?.gold ?? "0", gems: me.wallet?.gems ?? 0 });
      setError(null);
    } catch (e) {
      if (e instanceof ApiError && e.status === 401)
        return router.replace("/login");
      setError(e instanceof ApiError ? e.message : "Không tải được nhân vật");
    }
  }, [router]);

  const refreshBadges = useCallback(async () => {
    const [ret, daily, weekly, friendsRes, ordersRes, mailRes, invRes] = await Promise.all([
      api<RetentionData>("v1/retention").catch(() => null),
      api<DailyQuestResponse>("v1/quests").catch(() => null),
      api<WeeklyQuestResponse>("v1/quests/weekly").catch(() => null),
      api<FriendsData>("v1/friends").catch(() => null),
      api<OrdersBoardData>("v1/orders").catch(() => null),
      api<MailView[]>("v1/mail").catch(() => null),
      api<{ bag: { items: FarmItem[] } }>("v1/inventory").catch(() => null),
    ]);
    if (ret) setGiftBadge(ret.login.claimable ? 1 : 0);
    if (daily) { setTutorial(daily.tutorial); setStory(daily.story); setSideQuests(daily.side ?? []); }
    if (daily || weekly) setQuestBadge(countDailyClaimable(daily) + countWeeklyClaimable(weekly));
    if (friendsRes) setFriendBadge(countFriendInvites(friendsRes));
    if (ordersRes) {
      const counts: Record<string, number> = {};
      for (const it of invRes?.bag.items ?? farmRef.current?.items ?? []) {
        counts[it.code] = (counts[it.code] ?? 0) + it.quantity;
      }
      setOrderBadge(countDeliverableOrders(ordersRes, counts));
    }
    if (mailRes) setMailBadge(countUnclaimedMail(mailRes));
  }, []);

  const enterVisit = useCallback((visit: VisitFarmData) => {
    visitingRef.current = visit;
    setVisiting(visit);
    setSelectedPlot(null); setSelectedTree(null); setBuyPlot(null);
    sendVisitFarm(visit);
  }, [sendVisitFarm]);

  const goHome = useCallback(() => {
    visitingRef.current = null;
    setVisiting(null);
    setSelectedPlot(null);
    if (farmRef.current) sendFarm(farmRef.current);
  }, [sendFarm]);

  // Mở trang (hoặc F5) thì access token trong bộ nhớ đã mất: lấy lại bằng cookie refresh.
  // shortcut: chưa có phiên thì vào xem cảnh 3D dạng khách (không HUD), bỏ khi mở chơi thật — trả lại router.replace("/login").
  const refreshAll = useCallback(async () => {
    const curVisit = visitingRef.current;
    await Promise.all([
      refreshFarm(),
      load(),
      refreshBadges(),
      curVisit
        ? api<VisitFarmData>(`v1/farms/${encodeURIComponent(curVisit.owner.username)}`)
            .then((next) => {
              if (visitingRef.current?.owner.username === curVisit.owner.username) {
                visitingRef.current = next;
                setVisiting(next);
                sendVisitFarm(next);
              }
            })
            .catch(() => undefined)
        : Promise.resolve(),
    ]);
  }, [refreshFarm, load, refreshBadges, sendVisitFarm]);

  const activeTutorial = tutorial?.find((q) => !q.claimed);
  // Tân thủ: chỉ mũi tên vào chỗ cần làm theo bước hiện tại; nhận thưởng xong/không còn bước thì tắt
  const tutCode = activeTutorial && !activeTutorial.claimable && !visiting ? activeTutorial.code : null;
  // cây chín theo thời gian, không có lần tải vườn mới: soát lại mỗi 5 giây để mũi tên kịp chuyển sang ô chín
  const [tutTick, setTutTick] = useState(0);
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
  // cảnh 3D dựng lại (ready lần nữa) thì phát lại chỉ dẫn cuối, lệnh cũ gửi lúc chưa có listener đã mất
  const lastHighlight = useRef<{ type: "highlight"; plotIndex?: number; npc?: "sau" | "tin" | "tu" }>({ type: "highlight" });
  // hết tân thủ thì cốt truyện chỉ dẫn tiếp (không chỉ khi đang thăm vườn người khác)
  const guide = !activeTutorial && !visiting ? storyGuide(story) : {};
  useEffect(() => {
    if (tutCode !== "tut_harvest") return;
    const id = setInterval(() => setTutTick((n) => n + 1), 5000);
    return () => clearInterval(id);
  }, [tutCode]);
  useEffect(() => {
    const plots = farm?.plots ?? [];
    const now = Date.now() + (farm?.offset ?? 0);
    // chỉ ô server đã báo chín (bảng ô mới có nút thu); tới hạn mà chưa READY thì tải lại vườn
    if (tutCode === "tut_harvest" && !plots.some((p) => p.status === "READY") && plots.some((p) => p.status === "GROWING" && !!p.harvestDueAt && Date.parse(p.harvestDueAt) <= now))
      void refreshFarm().catch(() => undefined);
    const ready = (p: FarmPlotView) => p.status === "READY";
    const pick =
      tutCode === "tut_plant" ? plots.find((p) => p.status === "EMPTY")
      : tutCode === "tut_care" ? plots.find((p) => p.status === "EMPTY")
      : tutCode === "tut_harvest" ? plots.find(ready)
      : undefined;
    lastHighlight.current = pick ? { type: "highlight", plotIndex: pick.plotIndex } : tutCode === "tut_sell" ? { type: "highlight", npc: "tin" } : guide.npc ? { type: "highlight", npc: guide.npc } : { type: "highlight" };
    bridge.send(lastHighlight.current);
  }, [bridge, farm, tutCode, sceneReady, tutTick, refreshFarm, guide.npc]);
  useEffect(() => {
    if (!profile || !tutorial || !activeTutorial) return;
    const signature = `${profile.username}:${activeTutorial.code}:${activeTutorial.claimable}`;
    if (tutorialSeen.current === signature) return;
    const first = !tutorial.some((q) => q.claimed || q.progress > 0);
    let seen = false;
    try { seen = localStorage.getItem(`avoria.tutorial.letter.${profile.username}`) === "1"; } catch { /* Trình duyệt có thể chặn storage. */ }
    setTutorialIntro(first && !seen);
    tutorialSeen.current = signature;
    setTutorialOpen(true);
  }, [profile, tutorial, activeTutorial]);

  // Cốt truyện: NPC tự lên tiếng khi có việc mới hoặc việc đã xong, mỗi trạng thái một lần/phiên; nhường tân thủ nói trước
  useEffect(() => {
    if (!profile || !tutorial || activeTutorial || !story || visiting) return;
    if (story.status !== "AVAILABLE" && story.status !== "CLAIMABLE") return;
    const signature = `${profile.username}:${story.code}:${story.status}`;
    if (storySeen.current === signature) return;
    storySeen.current = signature;
    setStoryOpen(true);
  }, [profile, tutorial, activeTutorial, story, visiting]);

  // Lên cấp: so với cấp đã báo lần trước (lưu trên máy); lần đầu chỉ ghi lại, không báo dồn lịch sử. Đợi tân thủ xong.
  const levelKey = profile ? `avoria.levelSeen.${profile.username}` : "";
  useEffect(() => {
    if (!profile || guest || activeTutorial || unlock) return;
    let seen = NaN;
    try { seen = Number(localStorage.getItem(levelKey) ?? NaN); } catch { /* storage bị chặn thì bỏ qua báo cấp */ return; }
    if (Number.isNaN(seen)) { try { localStorage.setItem(levelKey, String(profile.level)); } catch { /* bỏ qua */ } return; }
    if (seen >= profile.level) return;
    const { items, hud } = unlocksBetween(seen, profile.level);
    if (items.length) setUnlock({ level: profile.level, items, hud });
    else try { localStorage.setItem(levelKey, String(profile.level)); } catch { /* bỏ qua */ }
  }, [profile, guest, activeTutorial, unlock, levelKey]);
  const closeUnlock = () => {
    if (!unlock) return;
    try { localStorage.setItem(levelKey, String(unlock.level)); } catch { /* bỏ qua */ }
    setUnlockGuide(unlock.hud);
    setUnlock(null);
  };

  const markIntroSeen = useCallback(() => {
    if (!profile) return;
    try { localStorage.setItem(`avoria.tutorial.letter.${profile.username}`, "1"); } catch { /* Không chặn người chơi khi storage bị tắt. */ }
    setTutorialIntro(false);
  }, [profile]);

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

  async function expandPlot() {
    if (buyPlot === null || buyBusyRef.current) return;
    buyBusyRef.current = true; setBuyBusy(true); setBuyError(null);
    try {
      await api("v1/farming/expand", { method: "POST", body: JSON.stringify({ plotIndex: buyPlot }) });
      try { await refreshAll(); setBuyPlot(null); } catch { setBuyError("Đã khai hoang nhưng chưa tải lại được dữ liệu."); }
    } catch (e) { setBuyError(e instanceof ApiError ? e.message : "Không khai hoang được ô đất."); }
    finally { buyBusyRef.current = false; setBuyBusy(false); }
  }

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
    setKitchenOpen(false); setMarketOpen(false);
    setPhoneOpen(false); setMapOpen(false); setVetOpen(false); setCityPoi(null);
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

  const leaveCity = useCallback(() => {
    realtimeRef.current?.leaveZone();
    closeModals();
    lastCityPosRef.current = null;
    setCityErr(null);
    setCityReconnecting(false);
    setChatMessages([]);
    setChatErr(null);
    setChatPending(false);
    setReportMsg(null);
    bridge.send({ type: "clearChatVisuals" });
    serverInCityRef.current = false;
    try {
      sessionStorage.removeItem("avoria.play.place");
    } catch {
      /* Bỏ qua nếu storage bị chặn. */
    }
    setPlace("farm");
  }, [bridge, closeModals]);

  // Tự động vào lại phố sau khi F5/reload hoặc đổi máy nếu người chơi đang ở phố.
  const restoredCityRef = useRef(false);
  // Giữ màn chờ tới khi biết vào vườn hay ra phố: không lộ cảnh vườn rồi mới nhảy ra phố
  const [placeKnown, setPlaceKnown] = useState(false);
  useEffect(() => {
    if (restoredCityRef.current || !profile || guest || !sceneReady) return;
    restoredCityRef.current = true;
    let tabCity = false;
    try {
      tabCity = sessionStorage.getItem("avoria.play.place") === "city";
    } catch {
      /* Bỏ qua nếu storage bị chặn. */
    }
    if ((tabCity || serverInCityRef.current) && placeRef.current === "farm") {
      setPlace("toCity");
      realtimeRef.current?.joinZone();
    }
    setPlaceKnown(true);
  }, [profile, guest, sceneReady]);

  useEffect(() => {
    const rt = createRealtimeClient({
      // Đang ngồi bàn mà tải lại trang/nối lại: hub gửi lại bàn, mở panel đúng chỗ
      onMinigameState: (t) => {
        setMgTable(t);
        if (t) setMgVenue(t.venue);
      },
      onSnapshot: (snap) => {
        setCitySpawn(snap.self);
        lastCityPosRef.current = { x: snap.self.x, y: snap.self.y };
        setCityErr(null);
        setCityReconnecting(false);
        setChatMessages([]);
        setChatErr(null);
        setReportMsg(null);
        bridge.send({ type: "clearChatVisuals" });
        try {
          sessionStorage.setItem("avoria.play.place", "city");
        } catch {
          /* Bỏ qua nếu storage bị chặn. */
        }
        setPlace("city");
        bridge.send({ type: "citySync", x: snap.self.x, y: snap.self.y });
        bridge.send({
          type: "remotes",
          players: snap.players
            .filter((p) => p.x !== null && p.y !== null)
            .map((p) => ({ playerId: p.playerId, username: p.username, x: p.x!, y: p.y!, riding: !!p.riding, ...(p.look ? { look: p.look } : {}) })),
        });
      },
      onSpawn: (p) => {
        if (p.x !== null && p.y !== null)
          bridge.send({ type: "remoteMoved", player: { playerId: p.playerId, username: p.username, x: p.x, y: p.y, riding: !!p.riding, ...(p.look ? { look: p.look } : {}) } });
      },
      onMoved: (p) => {
        if (p.x !== null && p.y !== null)
          bridge.send({ type: "remoteMoved", player: { playerId: p.playerId, username: p.username, x: p.x, y: p.y, riding: !!p.riding } });
      },
      onDespawn: (ev) => bridge.send({ type: "remoteDespawn", playerId: ev.playerId }),
      onCorrection: (c) => {
        lastCityPosRef.current = { x: c.x, y: c.y };
        bridge.send({ type: "citySync", x: c.x, y: c.y });
      },
      onChatMessage: (ev) => {
        setChatMessages((prev) => [...prev.slice(-49), ev]);
        const me = profileRef.current;
        const isMe = (me?.id && ev.senderId === me.id) || ev.senderName === me?.username;
        bridge.send({
          type: "chatBubble",
          playerId: isMe ? "self" : ev.senderId,
          text: ev.message,
          durationMs: 5000,
        });
      },
      onVehicleFuel: (ev) => {
        if (!ev.kind) return;
        setVehicleState((prev) => ({
          ...prev,
          vehicles: prev.vehicles.map((v) =>
            v.kind === ev.kind ? { ...v, fuelM: ev.fuelM, chargeUntil: ev.chargeUntil ?? null } : v,
          ),
        }));
      },
      onPlayerEmote: (ev) => {
        const me = profileRef.current;
        const isMe = !!me?.id && ev.playerId === me.id;
        bridge.send({
          type: "playEmote",
          playerId: isMe ? "self" : ev.playerId,
          code: ev.code,
          durationMs: 3000,
        });
      },
      onReplaced: (msg) => {
        closeModals();
        lastCityPosRef.current = null;
        setCityErr(null);
        setCityReconnecting(false);
        setChatMessages([]);
        setChatErr(null);
        setReportMsg(null);
        bridge.send({ type: "clearChatVisuals" });
        serverInCityRef.current = false;
        try {
          sessionStorage.removeItem("avoria.play.place");
        } catch {
          /* Bỏ qua nếu storage bị chặn. */
        }
        setPlace("farm");
        setToast(msg);
      },
      onReconnecting: setCityReconnecting,
      onError: (msg, fatal) => {
        if (placeRef.current === "toCity") setCityErr(msg);
        else if (fatal && placeRef.current === "city") { leaveCity(); setToast(msg); }
        else if (!fatal && placeRef.current === "city") setToast(msg);
      },
    });
    realtimeRef.current = rt;
    return () => {
      rt.dispose();
      realtimeRef.current = null;
    };
  }, [bridge, closeModals, leaveCity]);

  useEffect(() => bridge.onEvent((event) => {
    if (event.type === "ready") { setSceneReady(true); bridge.send(lastHighlight.current); }
    if (event.type === "walkDone") {
      const run = walkRuns.current.get(event.id);
      walkRuns.current.delete(event.id);
      if (run && event.ok) run();
      else if (run) setToast("Đã huỷ thao tác vì bạn đi chỗ khác");
    }
    if (event.type === "ready" && (visitingRef.current || farmRef.current)) {
      if (visitingRef.current) sendVisitFarm(visitingRef.current);
      else if (farmRef.current) sendFarm(farmRef.current);
    }
    if (event.type === "cityMove") {
      const sp = event.riding ? (event.speed ?? 0) : 0;
      setRidePushing(!!event.pushing);
      setRideSpeed((prev) => (Math.abs(prev - sp) > 0.25 || (sp === 0 && prev !== 0) ? sp : prev));
      const prev = lastCityPosRef.current;
      if (!prev || event.x !== prev.x || event.y !== prev.y || !!event.riding !== !!prev.riding) {
        lastCityPosRef.current = { x: event.x, y: event.y, riding: event.riding };
        realtimeRef.current?.move(event.x, event.y, event.riding);
      }
      return;
    }
    if (event.type === "returnFarm") { leaveCity(); return; }
    if (event.type === "enterCity") {
      if (!profile) { setToast("Đăng nhập để ra phố gặp mọi người"); return; }
      if (visitingRef.current) { setToast("Hãy về vườn nhà trước khi ra phố"); return; }
      closeModals();
      setCityErr(null);
      setPlace("toCity");
      realtimeRef.current?.joinZone();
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
      if (event.code === "tiem_hat_giong") { setNpc("sau"); return; }
      if (event.code === "tram_thu_mua") { setNpc("tin"); return; }
      if (event.code === "cho_troi") { setMarketOpen(true); return; }
      if (event.code === "thu_y") { setVetOpen(true); return; }
      if (event.code === "khu_tro_choi") { setMgVenue("khu_tro_choi"); return; }
      if (
        event.code === "tiem_tien_loi" ||
        event.code === "tra_da_ba_tu" ||
        event.code === "cong_vien" ||
        event.code === "tiem_xe_dap" ||
        event.code === "showroom_oto" ||
        event.code === "tiem_may" ||
        event.code === "tiem_goi_dau" ||
        event.code === "khu_cau_ca" ||
        event.code in FUEL_STATIONS
      ) {
        setCityPoi(event.code);
        return;
      }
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
      closeModals(); setBuyError(null); setBuyPlot(event.plotIndex);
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
      if (event.npc === "tu") { setNpc(null); if (activeTutorial) { setTutorialIntro(false); setTutorialOpen(true); } else setQuestOpen(true); return; }
      setNpc((prev) => prev ?? (event.npc as "sau" | "tin"));
    }
  }), [bridge, profile, sendFarm, sendVisitFarm, closeModals, activeTutorial, leaveCity, refreshBadges, refreshAll]);

  return (
    <main
      style={{
        position: "fixed",
        inset: 0,
        overflow: "hidden",
        touchAction: "none",
      }}
    >
      <GameCanvas
        bridge={bridge}
        place={place === "city" ? "city" : "farm"}
        citySpawn={citySpawn}
        // Xe đang cắm sạc: coi như chưa có xe để nhân vật tự xuống xe
        vehicle={activeCharging > 0 ? null : vehicleState.active}
        fuelM={activeVehicle?.fuelM}
        hasDog={!visiting && hasDog}
        dirty={!!profile?.dirty}
        appearance={look?.appearance}
        outfit={look?.outfit}
        houseLevel={(visiting ? Math.min(3, Math.max(1, visiting.houseLevel)) : houseLevel) as 1 | 2 | 3}
        selfPlayerId={profile?.id}
      />
      {place === "city" && (
        <VehicleGauge
          speed={rideSpeed}
          pushing={ridePushing}
          state={vehicleState}
          onToast={setToast}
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
          guide={unlockGuide ?? guide.hud}
          onGuided={() => setUnlockGuide(undefined)}
          pinned={story && !activeTutorial && !visiting ? <StoryPin story={story} onOpen={() => { closeModals(); setStoryOpen(true); }} /> : null}
          chat={{
            active: place === "city",
            messages: chatMessages,
            pending: chatPending,
            error: chatErr,
            onSend: async (text) => {
              const rt = realtimeRef.current;
              if (!rt) return;
              setChatErr(null);
              setChatPending(true);
              const ack = await rt.sendChat(text);
              setChatPending(false);
              if (!ack.ok) setChatErr(ack.error);
            },
            onEmote: (code) => {
              realtimeRef.current?.sendEmote(code);
            },
            onReport: (msg) => {
              setReportMsg(msg);
              setReportReason("Quấy rối / ngôn từ không phù hợp");
            },
          }}
          questBadge={questBadge}
          giftBadge={giftBadge}
          friendBadge={friendBadge}
          orderBadge={orderBadge}
          mailBadge={mailBadge}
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
      {place === "farm" && !visiting && farm && profile && (
        <BatchBar plots={farm.plots} level={profile.level} items={farm.items} offset={farm.offset} onPatch={patchPlots} onDone={() => void refreshAll().catch(() => undefined)} onToast={setToast} />
      )}
      {place === "farm" && !visiting && farm && profile && (
        <DecorBar bridge={bridge} items={farm.items} onChanged={refreshAll} onToast={setToast} />
      )}
      {place === "city" && (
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
        <BarnPanel key={barnOpen} type={barnOpen} offset={farm?.offset ?? 0} onClose={() => setBarnOpen(null)}
          onChanged={() => void refreshAll().catch(() => undefined)} onError={setToast} />,
        document.body,
      )}
      {kitchenOpen && createPortal(<KitchenPanel onClose={() => setKitchenOpen(false)} onChanged={() => void refreshAll().catch(() => undefined)} />, document.body)}
      {marketOpen && createPortal(<MarketPanel onClose={() => setMarketOpen(false)} onChanged={() => void refreshAll().catch(() => undefined)} />, document.body)}
      {vetOpen && createPortal(<VetPanel onClose={() => setVetOpen(false)} onChanged={() => void refreshAll().catch(() => undefined)} />, document.body)}
      {phoneOpen && createPortal(
        <PhonePanel
          onClose={() => setPhoneOpen(false)}
          onOpenApp={(app: PhoneApp) => {
            setPhoneOpen(false);
            if (app === "seeds") setNpc("sau");
            else if (app === "sell") setNpc("tin");
            else if (app === "orders") setOrdersOpen(true);
            else if (app === "friends") setFriendsOpen(true);
            else if (app === "mail") setMailOpen(true);
            else if (app === "map") {
              if (place === "city") setToast("Bấm nút Chỉ đường phố ở góc phải để chọn điểm đến");
              else setToast("Hãy đi vào luồng sáng ngoài cổng để ra phố");
            }
          }}
        />,
        document.body,
      )}
      {mgVenue && realtimeRef.current && createPortal(
        <MinigamePanel
          venue={mgVenue}
          rt={realtimeRef.current}
          table={mgTable?.venue === mgVenue ? mgTable : null}
          onClose={() => setMgVenue(null)}
          onLeft={() => setMgTable(null)}
          onToast={setToast}
        />,
        document.body,
      )}
      {cityPoi && createPortal(
        <Sheet
          title={POIS.find((p) => p.code === cityPoi)?.name ?? "Ngoài phố"}
          onClose={() => setCityPoi(null)}
        >
          <NpcAffinity poiCode={cityPoi} />
          {cityPoi === "cong_vien" && (
            <button type="button" className="btn btn-primary" onClick={() => { setCityPoi(null); setMgVenue("cong_vien"); }}>
              🎲 Chơi cờ bàn đá
            </button>
          )}
          <SideQuestButton poiCode={cityPoi} side={sideQuests} onOpen={(code) => { setCityPoi(null); setSideOpen(code); }} />
          {cityPoi === "tiem_tien_loi" && (
            <div className="gpn-qlist">
              <p>Ăn ngay tại quầy (tối đa 3 bữa/ngày):</p>
              {Object.values(SHOP_MEALS).map((m) => (
                <button
                  key={m.code}
                  type="button"
                  className="btn btn-primary"
                  disabled={cityBusy}
                  onClick={async () => {
                    setCityBusy(true);
                    try {
                      const res = await api<{ recovered: number }>("v1/shop/eat", {
                        method: "POST",
                        headers: { "Idempotency-Key": crypto.randomUUID() },
                        body: JSON.stringify({ mealCode: m.code }),
                      });
                      setToast(`✓ Ăn ${m.name}: hồi +${res.recovered} Thể lực`);
                      await refreshAll();
                      setCityPoi(null);
                    } catch (e) {
                      setToast(e instanceof ApiError ? e.message : "Không mua được đồ ăn");
                    } finally {
                      setCityBusy(false);
                    }
                  }}
                >
                  {m.name} — {m.priceXu} Xu (+{m.energy} TL)
                </button>
              ))}
            </div>
          )}
          {(cityPoi === "tra_da_ba_tu" || cityPoi === "cong_vien") && (
            <div className="gpn-qlist">
              <p>
                Ngồi nghỉ 10 phút hồi Thể lực ×2 (tối đa {REST_CONFIG.maxMinutesPerDay} phút/ngày).
                {cityPoi === "cong_vien" && ` Mở từ Cấp ${REST_CONFIG.parkUnlockLevel}.`}
              </p>
              <button
                type="button"
                className="btn btn-primary"
                disabled={cityBusy}
                onClick={async () => {
                  setCityBusy(true);
                  try {
                    const res = await api<{ restMinutesToday: number }>("v1/city/rest/start", {
                      method: "POST",
                      headers: { "Idempotency-Key": crypto.randomUUID() },
                      body: JSON.stringify({ poiCode: cityPoi }),
                    });
                    setToast(`✓ Bắt đầu nghỉ 10 phút (đã nghỉ ${res.restMinutesToday}/${REST_CONFIG.maxMinutesPerDay} phút hôm nay)`);
                    await refreshAll();
                    setCityPoi(null);
                  } catch (e) {
                    setToast(e instanceof ApiError ? e.message : "Chưa thể ngồi nghỉ lúc này");
                  } finally {
                    setCityBusy(false);
                  }
                }}
              >
                {cityPoi === "tra_da_ba_tu"
                  ? `Uống trà đá (${REST_CONFIG.teaPriceXu} Xu · 10 phút ×2)`
                  : "Ngồi ghế đá (Miễn phí · 10 phút ×2)"}
              </button>
              {cityPoi === "tra_da_ba_tu" && (
                <button
                  type="button"
                  className="gpn-btn"
                  onClick={() => {
                    setCityPoi(null);
                    if (activeTutorial) { setTutorialIntro(false); setTutorialOpen(true); }
                    else setQuestOpen(true);
                  }}
                >
                  Nói chuyện với Bà Tư (Nhiệm vụ)
                </button>
              )}
            </div>
          )}
          {(cityPoi === "tiem_xe_dap" || cityPoi === "showroom_oto") && profile && (
            <VehicleShop
              shop={cityPoi}
              level={profile.level}
              state={vehicleState}
              onToast={setToast}
              onChanged={(next) => {
                setVehicleState(next);
                void refreshAll().catch(() => undefined);
              }}
            />
          )}
          {cityPoi in FUEL_STATIONS && (
            <FuelStation
              code={cityPoi}
              state={vehicleState}
              onToast={setToast}
              onRefueled={(kind, fuelM, chargeUntil) => {
                setVehicleState((prev) => ({
                  ...prev,
                  vehicles: prev.vehicles.map((v) => (v.kind === kind ? { ...v, fuelM, chargeUntil } : v)),
                }));
                void refreshAll().catch(() => undefined);
              }}
            />
          )}
          {cityPoi === "khu_cau_ca" && <FishingPanel onToast={setToast} onChanged={refreshAll} />}
          {cityPoi === "tiem_goi_dau" && (
            <div className="gpn-qlist">
              <p>Chị Ngân: &quot;Ngồi xuống đây em, gội cái đầu cho mát, sạch sẽ thì làm gì cũng vui!&quot;</p>
              <p>Gội đầu: Sạch sẽ về đầy, Tâm trạng +{NEEDS_CONFIG.mood.sources.hair_wash?.gain} (1 lần vui/ngày). Mở từ Cấp {NEEDS_CONFIG.clean.unlockLevel}.</p>
              <button
                type="button"
                className="btn btn-primary"
                disabled={cityBusy}
                onClick={async () => {
                  setCityBusy(true);
                  try {
                    await api("v1/city/salon/wash", { method: "POST", headers: { "Idempotency-Key": crypto.randomUUID() } });
                    setToast("✓ Gội đầu xong, thơm tho mát rượi! 🧴");
                    await refreshAll();
                    setCityPoi(null);
                  } catch (e) {
                    setToast(e instanceof ApiError ? e.message : "Chưa gội được, thử lại nhé");
                  } finally {
                    setCityBusy(false);
                  }
                }}
              >
                Gội đầu — {NEEDS_CONFIG.clean.salonPriceXu} Xu
              </button>
            </div>
          )}
          {cityPoi === "tiem_may" && (
            <div className="gpn-qlist">
              <p>Hàng thời trang mới sẽ mở ở Task 57.</p>
            </div>
          )}
        </Sheet>,
        document.body,
      )}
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
        <TreePanel onWalk={(run) => walkThen(run, { clip: "hai_khe", tree: true })} key={selectedTree} tree={farm.trees.find((t) => t.code === selectedTree)!} offset={farm.offset} onClose={() => setSelectedTree(null)} onChanged={refreshAll} onError={setToast}
          canDig={selectedTree === "tree_starfruit" && DIG_CONFIG.pages.every((c) => farm.items.some((i) => i.code === c && i.quantity > 0))} />, document.body,
      )}
      {buyPlot !== null && createPortal(
        <Sheet title="Khai hoang ô đất" onClose={() => setBuyPlot(null)}>
          <p>Chi phí: {calculatePlotUnlockCost(buyPlot).goldCost.toLocaleString("vi-VN")} Xu và {calculatePlotUnlockCost(buyPlot).energyCost} thể lực.</p>
          {buyError && <p className="alert" role="alert">{buyError}</p>}
          <button className="btn btn-primary" disabled={buyBusy} onClick={expandPlot}>Xác nhận khai hoang</button>
        </Sheet>, document.body,
      )}
      {reportMsg && createPortal(
        <Sheet title={`Báo cáo ${reportMsg.senderName}`} onClose={() => setReportMsg(null)}>
          <div style={{ display: "grid", gap: 10 }}>
            <div className="gpn-fcard" style={{ padding: "8px 10px" }}>
              <small>Nội dung tin nhắn:</small>
              <div style={{ marginTop: 4, overflowWrap: "anywhere" }}>{reportMsg.message}</div>
            </div>
            <label style={{ display: "grid", gap: 4, fontSize: 13 }}>
              <span>Lý do báo cáo</span>
              <input
                value={reportReason}
                maxLength={300}
                onChange={(e) => setReportReason(e.target.value)}
              />
            </label>
            <button
              type="button"
              className="gpn-btn danger"
              disabled={reportBusy || reportReason.trim().length < 3}
              onClick={async () => {
                setReportBusy(true);
                try {
                  const res = await api<{ autoMuted?: boolean }>("v1/chat/reports", {
                    method: "POST",
                    body: JSON.stringify({
                      targetId: reportMsg.senderId,
                      chatLogId: reportMsg.id,
                      reason: reportReason.trim(),
                    }),
                  });
                  setReportMsg(null);
                  setToast(
                    res.autoMuted
                      ? "✓ Đã báo cáo (người chơi đã bị tạm khóa chat 10 phút)"
                      : "✓ Đã gửi báo cáo tới quản trị viên",
                  );
                } catch (err) {
                  setToast(err instanceof ApiError ? err.message : "Không gửi được báo cáo");
                } finally {
                  setReportBusy(false);
                }
              }}
            >
              {reportBusy ? "Đang gửi…" : "Gửi báo cáo"}
            </button>
          </div>
        </Sheet>,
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
      {/* màn chờ tới khi có hồ sơ người chơi và cảnh 3D đã dựng xong (sự kiện ready), hoặc đang ra phố */}
      {place === "toCity" ? (
        <LoadingScreen
          label="Đang ra phố…"
          error={cityErr}
          onRetry={() => {
            setCityErr(null);
            realtimeRef.current?.joinZone();
          }}
          onBack={leaveCity}
        />
      ) : (
        (!sceneReady || (!profile && !guest) || (!!profile && !guest && !placeKnown)) && <LoadingScreen error={error} onRetry={load} />
      )}
    </main>
  );
}

