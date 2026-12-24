"use client";

import { playSfx, playSound } from "@avoria/game-client/audio";
import { loadSettings } from "../lib/settings";
import { HANOI_DISCOVERIES, HANOI_EXPLORER_TITLE, INTERIORS, JOBS_CONFIG, getGameDayKey, interiorOfZone } from "@avoria/game-config";
import { useCallback, useEffect, useRef, useState, type MutableRefObject } from "react";
import type { createGameBridge } from "@avoria/game-client/bridge";
import type { ChatMessageEvent, MinigameInvite, RealtimePlayerState, ShipperOfferEvent, TableView, ZoneSnapshotEvent } from "@avoria/contracts";
import { RealtimeEvents, RIDE_PHASE, type RideState, type ConvoyState, type PillionInvite } from "@avoria/contracts";
import { createRealtimeClient } from "../lib/realtime";
import { leaveReplacedSession } from "../lib/api";
import { getJobState, setJobState } from "../lib/job-state";
import type { Profile } from "../components/Hud";

/** Chuyến Crab phía client: kèm mốc giờ máy lúc tài xế tới để đếm ngược. */
export type NpcRideView = RideState & { pickupAt?: number };

const JOB_DAY_CHECK_MS = 30_000;

function marriageOf(p: RealtimePlayerState) {
  if (!p.spouseId || !p.spouseDisplayName || !p.ringCode || !p.ringTitle || !p.heartRangeM) return null;
  return { spouseId: p.spouseId, spouseDisplayName: p.spouseDisplayName,
    ringCode: p.ringCode, ringTitle: p.ringTitle, heartRangeM: p.heartRangeM };
}

type Bridge = ReturnType<typeof createGameBridge>;
type VehicleFuel = { kind: string; fuelM: number; chargeUntil: string | null };
export type Place = "farm" | "toCity" | "city";

// Nhớ "đang ở phố" theo tab để F5 vào lại phố thay vì về vườn
const PLACE_KEY = "avoria.play.place";
const SCENE_FADE_DURATION_MS = 350;
const INTERIOR_REQUEST_TIMEOUT_MS = 4_000;
const rememberCity = (inCity: boolean) => {
  try {
    if (inCity) sessionStorage.setItem(PLACE_KEY, "city");
    else sessionStorage.removeItem(PLACE_KEY);
  } catch { /* storage bị chặn: bỏ qua */ }
};

type Input = {
  bridge: Bridge;
  profile: Profile | null;
  guest: boolean;
  /** Server báo người chơi đang ở phố (lấy từ v1/characters/me). */
  serverInCityRef: MutableRefObject<boolean>;
  closeModals(): void;
  onToast(msg: string): void;
  onVehicleFuel(ev: VehicleFuel): void;
  onMinigameBalance?(): void;
  onMinigameState(t: TableView | null): void;
  onJobFinished?(): void;
  onRideBalance?(gold: number): void;
  onOwnPetCare?(): void;
};

/**
 * Ra phố: kết nối realtime, đồng bộ người chơi khác/chat/biểu cảm lên cảnh 3D, vào lại phố sau F5.
 * Client realtime tạo 1 lần cho cả trang; callback của trang đọc qua ref nên không phải tạo lại kết nối.
 */
export function useCity(input: Input) {
  const { bridge, profile, guest, serverInCityRef } = input;
  const cb = useRef(input);
  cb.current = input;

  const [place, setPlace] = useState<Place>("farm");
  const placeRef = useRef(place);
  placeRef.current = place;
  const [citySpawn, setCitySpawn] = useState<ZoneSnapshotEvent["self"]>();
  const [cityErr, setCityErr] = useState<string | null>(null);
  const [pendingCityExit, setPendingCityExit] = useState<(() => void) | null>(null);
  const [cityReconnecting, setCityReconnecting] = useState(false);
  const [incomingChatId, setIncomingChatId] = useState<string>();
  const [chatMessages, setChatMessages] = useState<ChatMessageEvent[]>([]);
  const [shipperShiftVersion, setShipperShiftVersion] = useState(0);
  const [shipperOffer, setShipperOffer] = useState<ShipperOfferEvent | null>(null);
  const [driver, setDriver] = useState<string | null>(null);
  const [convoy, setConvoy] = useState<ConvoyState>(null);
  const [convoyInvite, setConvoyInvite] = useState<PillionInvite | null>(null);
  useEffect(() => {
    if (!convoyInvite) return;
    const timer = setTimeout(() => setConvoyInvite(null), Math.max(0, convoyInvite.expiresAt - Date.now()));
    return () => clearTimeout(timer);
  }, [convoyInvite]);
  const [rideInvite, setRideInvite] = useState<PillionInvite | null>(null);
  useEffect(() => {
    if (!rideInvite) return;
    const timer = setTimeout(() => setRideInvite(null), Math.max(0, rideInvite.expiresAt - Date.now()));
    return () => clearTimeout(timer);
  }, [rideInvite]);
  const [npcRide, setNpcRide] = useState<NpcRideView | null>(null);
  const rideId = useRef<string | null>(null);
  const [minigameInvite, setMinigameInvite] = useState<MinigameInvite | null>(null);
  const [chatPending, setChatPending] = useState(false);
  const [chatErr, setChatErr] = useState<string | null>(null);
  const [reportMsg, setReportMsg] = useState<ChatMessageEvent | null>(null);
  const lastCityPosRef = useRef<{ x: number; y: number; riding?: boolean; vehicleYaw?: number } | null>(null);
  const realtimeRef = useRef<ReturnType<typeof createRealtimeClient> | null>(null);
  // Giữ màn chờ tới khi biết vào vườn hay ra phố: không lộ cảnh vườn rồi mới nhảy ra phố
  const [placeKnown, setPlaceKnown] = useState(false);
  // Đang trong phòng nào (showroom…); null = ngoài phố
  const [interior, setInterior] = useState<string | null>(null);
  // Cung Giải Trí có nhiều tầng giống nhau; showroom luôn tầng 1
  const [interiorRoom, setInteriorRoom] = useState(1);
  // đọc trong callback cố định để chữ màn chuyển biết đang lên hay xuống
  const interiorRef = useRef(interior);
  interiorRef.current = interior;
  const roomRef = useRef(interiorRoom);
  roomRef.current = interiorRoom;
  // Màn tối chuyển cảnh vào/ra phòng: che lúc đổi cảnh để không tưởng bị giật
  const [sceneFade, setSceneFade] = useState<string | null>(null);
  const [sceneFadePending, setSceneFadePending] = useState(false);
  const sceneFadeTimers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const clearSceneFadeTimers = useCallback(() => {
    sceneFadeTimers.current.forEach(clearTimeout);
    sceneFadeTimers.current = [];
  }, []);
  useEffect(() => clearSceneFadeTimers, [clearSceneFadeTimers]);
  const fadeTo = useCallback((text: string, go: () => void) => {
    if (sceneFadeTimers.current.length) return;
    setSceneFadePending(true);
    setSceneFade(text);
    sceneFadeTimers.current = [
      setTimeout(go, SCENE_FADE_DURATION_MS),
      setTimeout(() => {
        clearSceneFadeTimers();
        setSceneFade(null);
      }, INTERIOR_REQUEST_TIMEOUT_MS),
    ];
  }, [clearSceneFadeTimers]);
  const enterInterior = useCallback(
    (code: string, room?: number) =>
      fadeTo(room && interiorRef.current === code ? `Đang ${room > roomRef.current ? "lên" : "xuống"} Tầng ${room}…` : `Đang vào ${INTERIORS[code]?.name ?? "trong nhà"}${room ? ` · Tầng ${room}` : ""}…`, () => realtimeRef.current?.enterInterior(code, room)),
    [fadeTo],
  );
  const leaveInterior = useCallback(() => fadeTo("Đang ra phố…", () => realtimeRef.current?.leaveInterior()), [fadeTo]);
  useEffect(() => {
    if (sceneFade || !sceneFadePending) return;
    // Chờ lớp tối mờ hết theo transition CSS trước khi NPC nói tiếp.
    const t = setTimeout(() => setSceneFadePending(false), SCENE_FADE_DURATION_MS);
    return () => clearTimeout(t);
  }, [sceneFade, sceneFadePending]);

  const resetCityView = useCallback(() => {
    setCityErr(null);
    setCityReconnecting(false);
    setChatMessages([]);
    setIncomingChatId(undefined);
    setChatErr(null);
    setReportMsg(null);
    bridge.send({ type: "clearChatVisuals" });
  }, [bridge]);

  // Về vườn (tự bấm, bị đá, mất kết nối hẳn)
  const backToFarm = useCallback(() => {
    setPendingCityExit(null);
    cb.current.closeModals();
    clearSceneFadeTimers();
    setSceneFade(null);
    setShipperOffer(null);
    setDriver(null);
    setRideInvite(null);
    setNpcRide(null);
    rideId.current = null;
    bridge.send({ type: "npcRide", ride: null });
    setMinigameInvite(null);
    setConvoy(null);
    setConvoyInvite(null);
    lastCityPosRef.current = null;
    resetCityView();
    serverInCityRef.current = false;
    rememberCity(false);
    setPlace("farm");
    setInterior(null);
  }, [bridge, clearSceneFadeTimers, resetCityView, serverInCityRef]);

  const leaveCityNow = useCallback(() => {
    setJobState(null);
    realtimeRef.current?.leaveZone();
    setChatPending(false);
    backToFarm();
  }, [backToFarm]);

  const leaveCity = useCallback((afterExit?: () => void) => {
    if (rideId.current) return;
    const exit = () => {
      leaveCityNow();
      afterExit?.();
    };
    if (getJobState()?.session) setPendingCityExit((pending) => pending ?? exit);
    else exit();
  }, [leaveCityNow]);

  const joinCity = useCallback(() => {
    setCityErr(null);
    setPlace("toCity");
    void import("@avoria/game-client").then((m) => m.preloadCityGeometry()).catch(() => undefined);
    realtimeRef.current?.joinZone();
  }, []);

  // Deadline riêng cho pha chờ snapshot ở mốc 8%: quá 12 giây hiện lỗi kèm nút Thử lại / Về vườn.
  useEffect(() => {
    if (place !== "toCity" || cityErr) return;
    const timer = setTimeout(() => {
      setCityErr("Kết nối khu phố chung quá lâu. Bạn hãy thử lại hoặc quay về vườn.");
    }, 12_000);
    return () => clearTimeout(timer);
  }, [place, cityErr]);

  // Tự động vào lại phố sau khi F5/reload hoặc đổi máy nếu người chơi đang ở phố (không chờ cảnh vườn dựng xong).
  const restoredRef = useRef(false);
  useEffect(() => {
    if (restoredRef.current || !profile || guest) return;
    restoredRef.current = true;
    let tabCity = false;
    try { tabCity = sessionStorage.getItem(PLACE_KEY) === "city"; } catch { /* storage bị chặn: bỏ qua */ }
    if ((tabCity || serverInCityRef.current) && placeRef.current === "farm") {
      setPlace("toCity");
      void import("@avoria/game-client").then((m) => m.preloadCityGeometry()).catch(() => undefined);
      realtimeRef.current?.joinZone();
    }
    setPlaceKnown(true);
  }, [profile, guest, serverInCityRef]);

  useEffect(() => {
    const celebrations: string[] = [];
    let jobConnectionLost = false;
    let cityConnectionLost = false;
    const isSelf = (id: string, name?: string) => {
      const me = cb.current.profile;
      return (!!me?.id && id === me.id) || (name !== undefined && name === me?.username);
    };
    const rt = createRealtimeClient({
      // Đang ngồi bàn mà tải lại trang/nối lại: hub gửi lại bàn, mở panel đúng chỗ
      onMinigameBalance: () => cb.current.onMinigameBalance?.(),
      onMinigameState: (t) => cb.current.onMinigameState(t),
      onMinigameInvite: setMinigameInvite,
      onShipperOffer: setShipperOffer,
      onShipperShiftEnd: () => {
        setShipperOffer(null);
        setShipperShiftVersion((version) => version + 1);
      },
      onDiscovery: ({ code, completed }) => {
        const stop = HANOI_DISCOVERIES.find((item) => item.code === code);
        if (!stop) return;
        cb.current.onToast(completed
          ? `✓ Đã khám phá ${stop.name}! Mở danh hiệu ${HANOI_EXPLORER_TITLE.name}.`
          : `✓ Đã ghi dấu ${stop.name} vào Sổ khám phá Hà Nội.`);
        window.dispatchEvent(new Event(RealtimeEvents.LANDMARK_DISCOVERED));
      },
      onJobState: (e) => {
        const lost = getJobState()?.session;
        setJobState(e);
        const current = e.session;
        if (current && (current.job === "paper" || current.job === "cleanup") &&
            lost?.job === current.job && lost.startedAt === current.startedAt &&
            current.done.some((done, i) => done && lost.done[i] === false)) {
          playSfx("bell");
          const count = current.done.filter(Boolean).length;
          cb.current.onToast(current.job === "cleanup"
            ? `✓ Đã nhặt ${count}/${current.points.length} · Còn ${current.points.length - count} món nữa!`
            : ["✓ Cảm ơn nhé, đang đợi báo đây!", "✓ Có báo rồi, cảm ơn bạn!", "✓ Mai lại ghé nhé!"][(count - 1) % 3]!);
        }
        if (e.career?.result?.paid || e.career?.business || (e.career?.shift?.slot && !e.career.shift.version)) cb.current.onJobFinished?.();
        if (jobConnectionLost && lost && !e.session && !e.finished)
          cb.current.onToast(`Mất kết nối nên ca ${JOBS_CONFIG[lost.job].name} đã dừng, nhận ca mới nhé`);
        jobConnectionLost = false;
        if (e.finished) {
          const f = e.finished;
          // Ca xong đã có bảng WorkResult của JobTracker.
          if (f.reason === "done") cb.current.onJobFinished?.();
          else cb.current.onToast(f.reason === "timeout" ? `Hết giờ ca ${JOBS_CONFIG[f.job].name}` : "Đã bỏ ca");
        }
      },
      onSnapshot: (snap) => {
        const inside = interiorOfZone(snap.zoneId);
        const nextInterior = inside?.code ?? null;
        const nextRoom = inside?.room ?? 1;
        const sameScene = placeRef.current === "city" && interiorRef.current === nextInterior;
        if (!sameScene || roomRef.current !== nextRoom) {
          // Snapshot kết thúc bước chờ realtime. GameCanvas tự che màn trong lúc dựng cảnh.
          clearSceneFadeTimers();
          setSceneFade(null);
        }
        if (inside) setShipperOffer(null);
        setInterior(nextInterior);
        setInteriorRoom(nextRoom);
        setCitySpawn(snap.self);
        lastCityPosRef.current = { x: snap.self.x, y: snap.self.y, riding: snap.self.riding, vehicleYaw: snap.self.vehicleYaw };
        if (!cityConnectionLost || !sameScene || roomRef.current !== nextRoom) resetCityView();
        else setCityErr(null);
        rememberCity(true);
        setPlace("city");
        // Đổi khu sẽ dựng PlayerController mới từ citySpawn. Chỉ dịch chuyển controller đang ở cùng hệ tọa độ.
        if (sameScene) bridge.send({
          type: "citySync", x: snap.self.x, y: snap.self.y,
          ...(cityConnectionLost ? { riding: !!snap.self.riding, vehicleYaw: snap.self.vehicleYaw } : {}),
        });
        bridge.send({
          type: "remotes",
          selfMarriage: snap.self.marriage,
          players: snap.players
            .filter((p) => p.x !== null && p.y !== null)
            .map((p) => ({ playerId: p.playerId, username: p.username, x: p.x!, y: p.y!,
              riding: !!p.riding, vehicleYaw: p.vehicleYaw, npcRideYaw: p.npcRideYaw, passengerVehicle: p.passengerVehicle, look: p.outfit && { outfit: p.outfit }, vehicle: p.vehicle, vehiclePaint: p.vehiclePaint, vehicleUpgrades: p.vehicleUpgrades, vehiclePlate: p.vehiclePlate, shipperOnDuty: p.shipperOnDuty, shipperPassenger: p.shipperPassenger, shipperCareerTier: p.shipperCareerTier, shipperWeeklyRank: p.shipperWeeklyRank, weeklyBadge: p.weeklyBadge, activeTitleName: p.activeTitleName, shipperCargoBoxSkin: p.shipperCargoBoxSkin, marriage: marriageOf(p), guildTag: p.guildTag, guildBadge: p.guildBadge, petSpecies: p.petSpecies, petName: p.petName, petScale: p.petScale, petBestie: p.petBestie, petAccessory: p.petAccessory, petId: p.petId })),
        });
      },
      onSpawn: (p) => {
        if (p.x !== null && p.y !== null)
          bridge.send({ type: "remoteMoved", player: { playerId: p.playerId, username: p.username, x: p.x, y: p.y,
            riding: !!p.riding, vehicleYaw: p.vehicleYaw, npcRideYaw: p.npcRideYaw, passengerVehicle: p.passengerVehicle, look: p.outfit && { outfit: p.outfit }, vehicle: p.vehicle, vehiclePaint: p.vehiclePaint, vehicleUpgrades: p.vehicleUpgrades, vehiclePlate: p.vehiclePlate, shipperOnDuty: p.shipperOnDuty, shipperPassenger: p.shipperPassenger, shipperCareerTier: p.shipperCareerTier, shipperWeeklyRank: p.shipperWeeklyRank, weeklyBadge: p.weeklyBadge, activeTitleName: p.activeTitleName, shipperCargoBoxSkin: p.shipperCargoBoxSkin, marriage: marriageOf(p), guildTag: p.guildTag, guildBadge: p.guildBadge, petSpecies: p.petSpecies, petName: p.petName, petScale: p.petScale, petBestie: p.petBestie, petAccessory: p.petAccessory, petId: p.petId } });
      },
      onMoved: (p) => {
        if (p.x !== null && p.y !== null)
          bridge.send({ type: "remoteMoved", player: { playerId: p.playerId, username: p.username, x: p.x, y: p.y, riding: !!p.riding, vehicleYaw: p.vehicleYaw, npcRideYaw: p.npcRideYaw, passengerVehicle: p.passengerVehicle, vehicle: p.vehicle, vehiclePaint: p.vehiclePaint, vehicleUpgrades: p.vehicleUpgrades, vehiclePlate: p.vehiclePlate, shipperOnDuty: p.shipperOnDuty, shipperPassenger: p.shipperPassenger, shipperCareerTier: p.shipperCareerTier, shipperWeeklyRank: p.shipperWeeklyRank, weeklyBadge: p.weeklyBadge, activeTitleName: p.activeTitleName, shipperCargoBoxSkin: p.shipperCargoBoxSkin, petSpecies: p.petSpecies, petName: p.petName, petScale: p.petScale, petBestie: p.petBestie, petAccessory: p.petAccessory, petId: p.petId } });
      },
      onMarriage: (event) => bridge.send({ type: "remoteMarriage",
        playerId: isSelf(event.playerId) ? "self" : event.playerId, marriage: event.marriage }),
      onPetReaction: (event) => {
        const own = isSelf(event.playerId);
        bridge.send({ ...event, type: own ? "petReaction" : "remotePetReaction" });
        if (own && !event.trick) cb.current.onOwnPetCare?.();
      },
      onMarriageCelebration: (event) => {
        if (celebrations.includes(event.marriageId)) return;
        celebrations.push(event.marriageId);
        if (celebrations.length > 32) celebrations.shift();
        cb.current.onToast(`✓ Chúc mừng ${event.nameA} và ${event.nameB} vừa kết hôn tại Công viên!`);
      },
      onDespawn: (ev) => bridge.send({ type: "remoteDespawn", playerId: ev.playerId }),
      onVehicleTransition: (transition) => bridge.send({ type: "remoteVehicleTransition", transition }),
      onConvoy: setConvoy,
      onConvoyInvite: setConvoyInvite,
      onPillionInvite: setRideInvite,
      onPillion: ({ driver, vehicle, pose }) => {
        setDriver(driver);
        setRideInvite(null);
        lastCityPosRef.current = { x: pose.x, y: pose.y };
        bridge.send({ type: "npcRide", ride: { id: "pillion", passengerVehicle: vehicle,
          phase: driver ? RIDE_PHASE.RIDING : RIDE_PHASE.DONE, pose } });
      },
      onRideDriver: (driver) => bridge.send({ type: "npcRideDriver", driver }),
      onRide: (ride) => {
        const inTrip = ride.phase === RIDE_PHASE.PICKUP || ride.phase === RIDE_PHASE.RIDING;
        if (inTrip) rideId.current = ride.id;
        if (ride.pose) {
          const { x, y, yaw } = ride.pose;
          lastCityPosRef.current = { x, y };
          bridge.emit({ type: "cityMove", x, y, heading: yaw });
        }
        bridge.send({ type: "npcRide", ride });
        rideId.current = inTrip ? ride.id : null;
        setNpcRide((current) => {
          if (!inTrip) return null;
          // Đổi thời gian còn lại thành mốc giờ máy để panel mở muộn vẫn đếm đúng.
          if (current?.id !== ride.id)
            return ride.pickupInMs === undefined ? ride : { ...ride, pickupAt: Date.now() + ride.pickupInMs };
          if (current.phase === ride.phase) return current;
          return { ...ride, route: ride.route ?? current.route, pickupAt: current.pickupAt };
        });
        if (ride.balanceXu !== undefined) cb.current.onRideBalance?.(ride.balanceXu);
        if (ride.refund && "freeTrip" in ride.refund) cb.current.onToast("Chuyến Crab bị gián đoạn; lượt miễn phí đã được hoàn.");
        else if (ride.refund && "xu" in ride.refund) cb.current.onToast(`${ride.refund.xu} Xu đã được hoàn do chuyến Crab bị gián đoạn.`);
        else if (!inTrip) cb.current.onToast(ride.phase === RIDE_PHASE.DONE ? "Crab đã đưa bạn tới nơi." : "Đã hủy chuyến Crab.");
        if (ride.home) leaveCityNow();
      },
      onCorrection: (c) => {
        lastCityPosRef.current = { x: c.x, y: c.y, riding: c.riding, vehicleYaw: c.vehicleYaw };
        bridge.send({ ...c, type: "cityCorrection" });
      },
      onChatMessage: (ev) => {
        const ownMessage = isSelf(ev.senderId, ev.senderName);
        setChatMessages((prev) => [...prev.slice(-49), ev]);
        if (!ownMessage) {
          setIncomingChatId(ev.id);
          if (loadSettings().chatSound) playSound("ui_notify", { bus: "chat" });
        }
        bridge.send({ type: "chatBubble", playerId: ownMessage ? "self" : ev.senderId, text: ev.message, durationMs: 5000 });
      },
      onVehicleFuel: (ev) => {
        if (ev.kind) cb.current.onVehicleFuel({ kind: ev.kind, fuelM: ev.fuelM, chargeUntil: ev.chargeUntil ?? null });
      },
      onPlayerEmote: (ev) => {
        bridge.send({ type: "playEmote", playerId: isSelf(ev.playerId) ? "self" : ev.playerId, code: ev.code, durationMs: 3000 });
      },
      // Đăng nhập ở máy khác: phiên này hết, về trang đăng nhập (tab khác cùng máy đã có use-single-tab chặn)
      onReplaced: () => leaveReplacedSession(),
      onReconnecting: (reconnecting) => {
        if (reconnecting) {
          setConvoy(null);
          setConvoyInvite(null);
          setDriver(null);
          setRideInvite(null);
          bridge.send({ type: "npcRide", ride: null });
          jobConnectionLost = true;
          if (rideId.current) {
            rideId.current = null;
            setNpcRide(null);
            bridge.send({ type: "npcRide", ride: null });
            cb.current.onToast("Chuyến Crab đã kết thúc khi mất kết nối.");
          }
        }
        cityConnectionLost = reconnecting;
        setCityReconnecting(reconnecting);
      },
      onError: (msg, fatal) => {
        clearSceneFadeTimers();
        setSceneFade(null);
        if (placeRef.current === "toCity") setCityErr(msg);
        else if (placeRef.current === "city") {
          if (fatal) leaveCityNow();
          cb.current.onToast(msg);
        }
      },
    });
    realtimeRef.current = rt;
    const offBridge = bridge.onEvent((event) => {
      if (event.type === "vehicleTransition") rt.vehicleTransition(event.transition);
    });
    return () => {
      offBridge();
      rt.dispose();
      realtimeRef.current = null;
      setJobState(null);
    };
  }, [bridge, clearSceneFadeTimers, resetCityView, backToFarm, leaveCityNow]);

  useEffect(() => {
    if (place !== "city") return;
    let day = getGameDayKey();
    const timer = setInterval(() => {
      const next = getGameDayKey();
      if (next === day) return;
      day = next;
      realtimeRef.current?.jobInfo();
    }, JOB_DAY_CHECK_MS);
    return () => clearInterval(timer);
  }, [place]);

  // Gửi vị trí mình lên server khi đổi chỗ hoặc lên/xuống xe
  const sendMove = useCallback((x: number, y: number, riding?: boolean, vehicleYaw?: number, vault?: true) => {
    if (rideId.current) return;
    const prev = lastCityPosRef.current;
    if (!vault && prev && x === prev.x && y === prev.y && !!riding === !!prev.riding && vehicleYaw === prev.vehicleYaw) return;
    lastCityPosRef.current = { x, y, riding, vehicleYaw };
    realtimeRef.current?.move(x, y, riding, vehicleYaw, vault);
  }, []);

  const sendChat = useCallback(async (text: string) => {
    const rt = realtimeRef.current;
    if (!rt) return;
    setChatErr(null);
    setChatPending(true);
    const ack = await rt.sendChat(text);
    setChatPending(false);
    if (!ack.ok) setChatErr(ack.error);
  }, []);

  return {
    shipperOffer,
    convoy, convoyInvite, setConvoyInvite, lastCityPosRef,
    npcRide, driver, rideInvite, setRideInvite,
    minigameInvite,
    shipperShiftVersion,
    onShipperOfferAnswered: (orderId: string) =>
      setShipperOffer((offer) => offer?.offer.id === orderId ? null : offer),
    place, placeKnown, interior, interiorRoom, sceneFade, sceneFadePending, enterInterior, leaveInterior, citySpawn, cityErr, cityReconnecting, realtimeRef,
    chat: { messages: chatMessages, incomingId: incomingChatId, pending: chatPending, error: chatErr },
    reportMsg, setReportMsg,
    joinCity, leaveCity, pendingCityExit, cancelCityExit: () => setPendingCityExit(null), sendMove, sendChat,
  };
}
