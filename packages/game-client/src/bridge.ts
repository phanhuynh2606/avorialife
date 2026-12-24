import type { BarnType, ShipperConfig, DrivingCourse, MinigameCode, VehicleCode } from "@avoria/game-config";
import type { EmoteCode } from "@avoria/game-config";
import type { Quality } from "./world";
import type { SupportDiagnostics, RealtimeLook, MovementCorrectionEvent, RealtimeMarriage, RideDriver, RideState, TableSummary, VehicleTransitionEvent, VehicleTransitionIntent, WeeklyNameBadge } from "@avoria/contracts";

/** Một ô đất như cảnh cần vẽ (lấy thẳng từ GET v1/farming/plots, FarmPlotDto). */
export interface FarmPlotView {
  lastFamily?: string | null;
  plotIndex: number;
  status: "EMPTY" | "GROWING" | "READY" | "WITHERED";
  cropKey: string | null;
  plantedAt: string | null;
  harvestDueAt: string | null;
  hasBug: boolean;
  hasWeed: boolean;
  hasWater: boolean;
  fertilized: boolean;
}
/** Cây ăn quả (GET v1/trees): readyAt = lúc lứa quả chín; cycleSeconds để tính quả đang lớn tới đâu. */
export interface FarmTreeView {
  wilted?: boolean;
  ancient?: boolean;
  code: string;
  owned: boolean;
  readyAt: string | null;
  cycleSeconds: number;
}

/** Món trang trí đã đặt: x, z là góc ô lưới (m), rot 0–3 mỗi bậc 90°. */
export interface DecorView {
  id: string;
  itemCode: string;
  x: number;
  z: number;
  rot: number;
}

/** Lệnh HUD gửi xuống cảnh 3D. */
/** Chuồng đã dựng (GET v1/livestock/barns rút gọn): bậc + loài từng con đang nuôi + tỉ lệ lớn + độ đầy máng. */
export interface BarnStateView {
  type: string;
  tier: number;
  animals: string[];
  scales?: number[];
  feedRatio?: number;
}

export const FPS_LIMITS = [0, 30, 60, 90, 120, 144, 165, 240] as const;
export type FpsLimit = (typeof FPS_LIMITS)[number];
export const COLOR_PRESETS = ["default", "sunny", "film"] as const;
export type ColorPreset = (typeof COLOR_PRESETS)[number];
export type QualityPreference = "auto" | Quality;
export type WalkView = "standard" | "close";
export const CAMERA_FOV = { min: 70, max: 95, default: 75 } as const;

export function clampCameraFov(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value)
    ? Math.min(CAMERA_FOV.max, Math.max(CAMERA_FOV.min, value))
    : CAMERA_FOV.default;
}

export { FISHING_MODELS } from "@avoria/assets-manifest";

export const FISHING_PHASE = {
  IDLE: "idle", WAITING: "waiting", BITE: "bite", HOOKING: "hooking",
  FIGHT: "fight", REELING: "reeling", BUSY: "busy",
} as const;

/** Local presentation only. Both sides read the same object between animation frames. */
export interface FishingView {
  poi: string;
  phase: (typeof FISHING_PHASE)[keyof typeof FISHING_PHASE];
  power: number;
  tension: number;
  progress: number;
  caught: { code: string; weightKg: number; rare: boolean } | null;
}

export type CapturedFrame = {
  blob: Blob;
  diagnostics: Omit<SupportDiagnostics, "build">;
};

export interface MarketGood {
  code: string;
  quantity: number;
  name: string;
  icon?: string;
}

// The API sorts by price. Keep the first listing as the sign and E target.
export function selectMarketStalls<T extends {
  seller: { username: string };
  itemCode: string;
  itemName: string;
  quantity: number;
}>(rows: readonly T[]) {
  const sellers = new Map<string, { listing: T; goods: MarketGood[] }>();
  for (const listing of rows) {
    if (listing.quantity <= 0) continue;
    const { username } = listing.seller;
    let stall = sellers.get(username);
    if (!stall) {
      if (sellers.size >= 8) continue;
      stall = { listing, goods: [] };
      sellers.set(username, stall);
    }
    const item = stall.goods.find((good) => good.code === listing.itemCode);
    if (item) item.quantity += listing.quantity;
    else if (stall.goods.length < 4) {
      stall.goods.push({ code: listing.itemCode, name: listing.itemName, quantity: listing.quantity });
    }
  }
  return [...sellers.values()];
}

export type GameCommand =
  | {
      type: "marketStalls";
      stalls: { id: string; label: React.ReactNode; goods: MarketGood[] }[];
      counter: React.ReactNode;
      counterGoods: MarketGood[];
    }
  | { type: "kioskNames"; names: {slot:number;name:string}[] }
  | { type: "captureFrame"; done: (frame: CapturedFrame | null) => void }
  | { type: "setPhoto"; session: PhotoSession | null }
  | { type: "fishing"; view: FishingView | null }
  | { type: "setColorPreset"; preset: ColorPreset }
  | { type: "setQuality"; quality: QualityPreference }
  | { type: "setFpsLimit"; limit: FpsLimit }
  | { type: "setEnvironmentEffects"; enabled: boolean }
  | { type: "setCropLabels"; show: boolean }
  // Cung Giải Trí: bàn đang mở ở sảnh (HUD tải lại 5 giây/lần khi đứng trong phòng) để biển trên bàn 3D hiện số người/mức cược
  | { type: "hallTables"; tables: TableSummary[] }
  // Cài đặt camera: tốc độ xoay (1 = mặc định), đảo trục dọc khi kéo chuột
  | { type: "setCamera"; speed: number; invertY: boolean; fovDeg?: number; walkView?: WalkView }
  | { type: "resetCamera" }
  | { type: "setPetNames"; show: boolean }
  | { type: "petReaction"; petId: string; fed: boolean; trick?: string }
  | { type: "remotePetReaction"; petId: string; fed: boolean; trick?: string }
  // Điều khiển cảm ứng (nút/vô lăng/joystick): trục analog −1…1, ga tiến +, rẽ trái +; thả tay gửi 0, 0
  | { type: "drivePad"; throttle: number; turn: number; drift?: boolean }
  | { type: "walkPad"; x: number; z: number; running: boolean }
  | { type: "touchCamera"; dx: number; dy: number; zoom: number }
  | { type: "holdGround"; pointerId: number }
  // Nút còi trên cụm lái cảm ứng (giống phím H)
  | { type: "honk" }
  // Tân thủ: mũi tên + vòng sáng chỉ ô đất hoặc NPC cần tới; không truyền gì = tắt
  | { type: "highlight"; plotIndex?: number; npc?: "sau" | "tin" | "tu" }
  // HUD báo vừa thao tác (gieo/tưới/thu/hái…): nhân vật diễn động tác 1 lần rồi về đứng yên
  // Đi tới sát ô đất / cây khế rồi diễn động tác; tới nơi báo "walkDone" để HUD mới gửi thao tác lên server
  | {
      type: "walkTo";
      id: number;
      // Chỉ đường từ điện thoại không diễn động tác thu hoạch.
      clip?:
        | "digging"
        | "planting"
        | "watering"
        | "pick_fruit"
        | "nho_co"
        | "hai_khe";
      plotIndex?: number;
      /** true = cây khế; mã cây (tree_apple…) = cây ăn quả đó */
      tree?: boolean | string;
    }
  // plotIndex: quay mặt về ô đó; tree: quay về cây khế
  | {
      type: "playClip";
      clip:
        | "digging"
        | "planting"
        | "watering"
        | "pick_fruit"
        | "nho_co"
        | "hai_khe";
      plotIndex?: number;
      /** true = cây khế; mã cây (tree_apple…) = cây ăn quả đó */
      tree?: boolean | string;
    }
  // Trạng thái vườn từ server; gửi lại toàn bộ mỗi lần tải/sau mỗi thao tác. unlocked = số ô đã khai hoang.
  // serverNow để cảnh tính tiến độ lớn theo giờ server, không theo đồng hồ máy người chơi.
  // Chuồng theo dữ liệu thật; level để biết chuồng chưa dựng là khoá hay dựng được; visit = đang thăm vườn bạn
  | { type: "setBarns"; level: number; barns: BarnStateView[]; visit: boolean }
  | {
      type: "setFarm";
      plots: FarmPlotView[];
      unlocked: number;
      trees: FarmTreeView[];
      serverNow: string;
    }
  // Đồ trang trí đã đặt (GET v1/home/decor); edit != null = đang chọn món để đặt/dời: hiện lưới ô đặt được + bóng món
  | {
      type: "setDecor";
      items: DecorView[];
      edit: { itemCode: string; rot: number; id?: string } | null;
    }
  // Ngoài phố (toạ độ bản đồ world.ts, mét): server chỉnh lại vị trí (movement:correction / đổi zone)
  | { type: "citySync"; x: number; y: number; vehicleYaw?: number; riding?: boolean }
  | ({ type: "cityCorrection" } & MovementCorrectionEvent)
  | { type: "npcRide"; ride: RideState | null }
  | { type: "npcRideDriver"; driver: RideDriver }
  // Người chơi khác trong zone: snapshot thay cả danh sách, spawn/moved/despawn cập nhật từng người
  | { type: "remotes"; players: RemotePlayerView[]; selfMarriage?: RealtimeMarriage }
  | { type: "remoteMoved"; player: RemotePlayerView }
  | { type: "remoteVehicleTransition"; transition: VehicleTransitionEvent }
  | { type: "remoteMarriage"; playerId: string; marriage: RealtimeMarriage | null }
  | { type: "remoteDespawn"; playerId: string }
  // Bong bóng chat & emote trên đầu nhân vật (Task 54 + Task 23)
  | { type: "chatBubble"; playerId: string; text: string; durationMs?: number }
  | {
      type: "playEmote";
      playerId: string;
      code: EmoteCode;
      durationMs?: number;
    }
  | { type: "clearChatVisuals" }
  // Đường dẫn 3D trên mặt phố từ CityPoiNav; mảng rỗng = tắt dẫn đường
  | { type: "trafficSignals"; config: ShipperConfig["trafficSignals"]; offset: number }
  | { type: "setNavRoute"; points: { x: number; y: number }[]; targetCode?: string | null; shipperCode?: string | null }
  | { type: "shipperPassenger"; carrying: boolean; bulky?: boolean }
  | { type: "shipperDuty"; active: boolean; cargoBoxSkin: string | null; careerTier: number }
  | { type: "shipperSpeed"; limit: number | null }
  | { type: "shipperPractice"; key: string | null; holdSeconds: number; maxSpeed: number }
  | { type: "shipperArrival"; target: { key: string; x: number; y: number; radius: number; holdSeconds: number; maxSpeed: number } | null }
  | { type: "shipperHandoff"; active: boolean; host?: { orderId: string; poi: string; line: string; passenger?: boolean }; boarding?: { orderId: string; count: number; seconds: number; localReadyAt: number } }
  | {
      type: "drivingCourse";
      course?: DrivingCourse;
      theoryX?: number;
      target?: { x: number; y: number };
      /** Cọc kế tiếp; bỏ trống khi không còn bài để không vẽ vòng đích cũ. */
      checkpoint?: number;
      // Mốc chu kỳ đèn theo giờ máy người chơi (hạn thi đã trừ lệch giờ server).
      signalEpoch?: number;
    }
  // Nút HUD bật/tắt lái xe (B) và đổi góc nhìn khi lái (V)
  | { type: "toggleRide"; on?: boolean }
  | { type: "drivingTheorySeat"; seat?: { x: number; z: number; yaw: number } }
  | { type: "sitBench"; seat: { x: number; z: number; yaw: number } }
  | { type: "driverLook"; direction: "left" | "right" | "rear" | null }
  | { type: "cycleRideView" };

/** Người chơi khác ngoài phố như server gửi (RealtimePlayerState, đã bỏ người chưa có vị trí). */
export interface RemotePlayerView {
  passengerVehicle?: string;
  npcRideYaw?: number;
  shipperOnDuty?: boolean;
  shipperPassenger?: true;
  shipperCareerTier?: number;
  shipperWeeklyRank?: number | null;
  activeTitleName?: string | null;
  weeklyBadge?: WeeklyNameBadge | null;
  shipperCargoBoxSkin?: string | null;
  petSpecies?: string | null;
  petName?: string | null;
  petScale?: number | null;
  petBestie?: boolean | null;
  petAccessory?: string | null;
  petId?: string | null;
  playerId: string;
  username: string;
  guildTag?: string | null;
  guildBadge?: string | null;
  x: number;
  y: number;
  riding?: boolean;
  vehicleYaw?: number;
  vehiclePaint?: import("@avoria/game-config").VehiclePaint;
  vehicleUpgrades?: import("@avoria/game-config").VehicleUpgradeLevels;
  vehiclePlate?: string;
  vehicle?: VehicleCode | null;
  /** Ngoại hình thật (server gửi ở snapshot/spawn); thiếu thì vẽ mẫu theo mã người chơi. */
  look?: RealtimeLook;
  marriage?: RealtimeMarriage | null;
}

/** Sự kiện cảnh 3D báo lên HUD. */
/** Vật thể vườn bấm được ngoài ô đất/chuồng: nhà chính, rương Nhà kho, bếp lò, bảng Nhật ký vườn. */
export type FarmProp = "home" | "chest" | "kitchen" | "farmLog" | "pets";

export const CONTEXT_ACTION = {
  MOUNT: "mount",
  TALK: "talk",
  HARVEST: "harvest",
  TEND: "tend",
  SOW: "sow",
  HOME: "home",
  ENTER: "enter",
  LEAVE: "leave",
  SIT: "sit",
  SHOWROOM: "showroom",
  PLAY: "play",
  OPEN: "open",
} as const;

type ContextActionKind = (typeof CONTEXT_ACTION)[keyof typeof CONTEXT_ACTION];

export interface ContextAction {
  id: string;
  kind: ContextActionKind;
}

export interface NearbyInteraction extends ContextAction {
  distance: number;
  activate: () => void;
}

export type GameEvent =
  | { type: "driverView"; active: boolean }
  | { type: "rideControls"; riding: boolean; car?: boolean }
  | { type: "requestEmote"; code: EmoteCode }
  // Thông báo ngắn cho người chơi (vd. tự hạ đồ họa sau khi game bị tắt đột ngột)
  | { type: "movementIme" }
  | { type: "notice"; message: string }
  | { type: "walkViewChanged"; walkView: WalkView }
  | { type: "horn" }
  | { type: "colorGrading"; available: boolean }
  | { type: "ready"; backend: "WebGPU" | "WebGL2"; gpu: string }
  // Cảnh 3D đang nạp/biên dịch shader (lúc mới vào, đổi mức đồ họa, chuyển cảnh…): HUD hiện LoadingScreen
  | { type: "sceneLoading"; active: boolean; label?: string; description?: string; progress?: number }
  | { type: "shipperHandoffAnchor"; x: number; y: number }
  | { type: "shipperArrivalProgress"; key: string; distance: number; progress: number }
  | {
      type: "fps";
      fps: number;
      drawCalls?: number;
      triangles?: number;
      frameP95Ms: number;
      stutterCount: number;
      effectiveDpr: number;
      dynamicScale: number;
      quality: Quality;
    }
  // Người chơi bấm vào NPC vườn (hoặc đứng gần bấm E): HUD mở bảng mua bán của NPC đó; id = khoá trong FARM_NPCS
  // tu = Bà Tư: HUD mở thoại dẫn dắt/nhiệm vụ của bà thay vì bảng mua bán
  | { type: "openNpc"; npc: "sau" | "tin" | "tu" }
  // Bấm vào ô đất đã mở (hoặc đứng gần bấm E): HUD mở bảng thao tác ô đó (gieo/tưới/bắt sâu/làm cỏ/bón/thu/dọn)
  // at = toạ độ màn hình (px, theo viewport) phía trên ô để HUD đặt bảng nổi ngay cạnh ô
  | { type: "openPlot"; plotIndex: number; at: [number, number] }
  // Bấm biển "mua đất" ở ô kế tiếp: HUD mở xác nhận khai hoang (POST v1/farming/expand)
  | { type: "buyPlot"; plotIndex: number }
  // Chế độ trang trí: bấm ô lưới (góc ô x, z) để đặt; bấm món đã đặt để chọn dời/cất
  | { type: "decorPick"; x: number; z: number }
  | { type: "decorSelect"; id: string }
  // Bấm vào cây ăn quả (vd. khế): HUD mở bảng hái quả (POST v1/trees/harvest)
  | { type: "openTree"; code: string }
  // Kết quả walkTo: ok = đã tới nơi; false = người chơi tự đi chỗ khác/kẹt giữa đường (huỷ thao tác)
  | { type: "walkDone"; id: number; ok: boolean }
  // Bấm vào chuồng gà/bò/lợn: HUD mở bảng chuồng (v1/livestock)
  | { type: "openBarn"; barn: BarnType }
  | { type: "openKennel" }
  | { type: "petCare"; action: "pet" | "feed" | "street" | "open"; petId: string }
  | { type: "openFarmProp"; prop: FarmProp }
  // Bấm vào Lán xe ngoài ngõ vườn: HUD mở bảng Tủ xe / đổi xe
  | { type: "openGarage" }
  // Bấm vào giếng góc sân / nhà tắm: HUD gọi tắm (POST v1/characters/me/wash); nhà tắm thêm Tâm trạng
  | { type: "openWell"; spot?: "well" | "bath" }
  // Bước vào luồng sáng: ở vườn → ra phố, ở phố → về vườn
  | { type: "enterCity" }
  | { type: "returnFarm" }
  // Trong showroom bước ra cửa: HUD báo server ra lại phố
  | { type: "leaveInterior" }
  | { type: "vehicleTransition"; transition: VehicleTransitionIntent }
  // Ngoài phố: vị trí mình (toạ độ bản đồ) + hướng camera (rad, 0 = nhìn về -y) ~7 lần/giây khi đang đi
  | {
      type: "cityMove";
      x: number;
      y: number;
      heading: number;
      vehicleYaw?: number;
      riding?: boolean;
      vault?: true;
      /** m/s thật của xe đang lái (bảng đồng hồ HUD) */
      speed?: number;
    }
  // Bấm NPC/POI ngoài phố (hoặc đứng trong vùng POI bấm E); game: bàn trong Cung Giải Trí chọn sẵn trò
  /** Bấm vào người chơi khác ngoài phố: HUD mở thẻ người chơi (kết bạn, thăm vườn, chặn). */
  | { type: "openPlayer"; playerId: string; username: string; guildTag?: string | null; spouse?: string | null }
  | { type: "openCityPoi"; code: string; marketTarget?: string; minigame?: true; game?: MinigameCode; /** chỉ số bàn 3D trong Cung Giải Trí */ slot?: number }
  /** Đi hết cầu thang Cung Giải Trí: dir 1 = lên tầng trên, -1 = xuống tầng dưới. */
  | { type: "changeFloor"; dir: 1 | -1 }
  /** Tắt góc nhìn từ trên xuống: tâm camera lúc đó (toạ độ cảnh) để trang lab đưa nhân vật tới đúng chỗ đang nhìn. */
  | { type: "topDownLook"; x: number; z: number };

type Listener<T> = (msg: T) => void;

export interface PhotoSession {
  angle: number;
  elevation: number;
  radius: number;
  hideNames: boolean;
  capture?: (blob: Blob | null) => void;
  cancel: (message: string) => void;
}

/** Kênh 2 chiều giữa HUD (React) và cảnh 3D: HUD không đụng vào object Three.js, cảnh không đụng vào state React. */
export function createGameBridge() {
  let photo: PhotoSession | null = null;
  const toGame = new Set<Listener<GameCommand>>();
  const toHud = new Set<Listener<GameEvent>>();
  const sub = <T>(set: Set<Listener<T>>, fn: Listener<T>) => {
    set.add(fn);
    return () => void set.delete(fn);
  };
  // HUD có thể gắn sau khi cảnh đã báo "ready": nhớ sự kiện mới nhất mỗi loại để gửi lại cho người đến sau
  const last = new Map<GameEvent["type"], GameEvent>();
  // Lệnh trạng thái (vườn, mũi tên tân thủ) nhớ bản mới nhất: cảnh vườn dựng lại sau khi về từ phố vẫn có ngay dữ liệu
  const state = new Map<GameCommand["type"], GameCommand>();
  const interactions = new Set<() => NearbyInteraction | null>();

  function nearestInteraction() {
    const loading = last.get("sceneLoading");
    const ride = last.get("rideControls");
    if ((loading?.type === "sceneLoading" && loading.active) ||
      (ride?.type === "rideControls" && ride.riding)) return null;
    let nearest: NearbyInteraction | null = null;
    for (const read of interactions) {
      const candidate = read();
      if (candidate && Number.isFinite(candidate.distance) &&
        (!nearest || candidate.distance < nearest.distance)) nearest = candidate;
    }
    return nearest;
  }

  return {
    get photo() { return photo; },
    get frameStats() {
      const ready = last.get("ready");
      const stats = last.get("fps");
      if (ready?.type === "ready" && stats?.type === "fps") {
        const { fps, frameP95Ms, stutterCount, quality } = stats;
        return { fps, frameP95Ms, stutterCount, quality, backend: ready.backend, gpu: ready.gpu.slice(0, 256) };
      }
      return undefined;
    },
    registerInteraction: (read: () => NearbyInteraction | null) => {
      interactions.add(read);
      return () => void interactions.delete(read);
    },
    readContextAction: (): ContextAction | null => {
      const nearest = nearestInteraction();
      return nearest && { id: nearest.id, kind: nearest.kind };
    },
    activateContextAction: ({ id, kind }: ContextAction) => {
      // Kiểm tra lại cùng mục tiêu vì nhân vật có thể di chuyển giữa hai lần cập nhật HUD.
      const nearest = nearestInteraction();
      if (nearest?.id === id && nearest.kind === kind) nearest.activate();
    },
    send: (cmd: GameCommand) => {
      if (cmd.type === "setPhoto") photo = cmd.session;
      if (
        cmd.type === "kioskNames" ||
        cmd.type === "marketStalls" ||
        cmd.type === "setColorPreset" ||
        cmd.type === "setFarm" ||
        cmd.type === "fishing" ||
        cmd.type === "setBarns" ||
        cmd.type === "setDecor" ||
        cmd.type === "highlight" ||
        cmd.type === "trafficSignals" ||
        cmd.type === "setNavRoute" ||
        cmd.type === "shipperPassenger" ||
        cmd.type === "npcRide" ||
        cmd.type === "shipperDuty" ||
        cmd.type === "shipperSpeed" ||
        cmd.type === "shipperPractice" ||
        cmd.type === "shipperArrival" ||
        cmd.type === "shipperHandoff" ||
        cmd.type === "drivingCourse" ||
        cmd.type === "hallTables" ||
        cmd.type === "remotes"
      )
        state.set(cmd.type, cmd);
      if (cmd.type === "remoteMarriage") {
        const snapshot = state.get("remotes");
        if (snapshot?.type === "remotes") {
          state.set("remotes", cmd.playerId === "self"
            ? { ...snapshot, selfMarriage: cmd.marriage ?? undefined }
            : { ...snapshot, players: snapshot.players.map((p) =>
              p.playerId === cmd.playerId ? { ...p, marriage: cmd.marriage } : p) });
        }
      }
      toGame.forEach((fn) => fn(cmd));
    },
    emit: (ev: GameEvent) => {
      // HUD đăng ký lại khi đổi tầng, nên cần đọc được trạng thái tải đang diễn ra.
      if (ev.type === "colorGrading" || ev.type === "ready" || ev.type === "fps" || ev.type === "sceneLoading" || ev.type === "driverView" || ev.type === "rideControls") last.set(ev.type, ev);
      toHud.forEach((fn) => fn(ev));
    },
    onCommand: (fn: Listener<GameCommand>) => {
      state.forEach(fn);
      return sub(toGame, fn);
    },
    onEvent: (fn: Listener<GameEvent>) => {
      last.forEach(fn);
      return sub(toHud, fn);
    },
  };
}
export type GameBridge = ReturnType<typeof createGameBridge>;
