import { create } from "zustand";
import { AdminPublishResponseSchema, type AdminPublishResponse } from "@avoria/contracts";
import {
  AdminUser,
  AuditLogEntry,
  PlayerData,
  LedgerEntry,
  GiftcodeItem,
  ConfigDomain,
  CropConfigItem,
  LivestockConfigItem,
  InventoryDomainConfig,
  EnergyDomainConfig,
  CareDomainConfig,
  HomeDomainConfig,
} from "./admin-mock-data";
import {
  ApiPlayer,
  adminApi,
  adminToken,
  toAdminUser,
  toAudit,
  toGiftcode,
  toLedger,
  toPlayer,
} from "./admin-api";

export interface AdminState {
  user: AdminUser | null;
  /** Ma trận quyền thật của server (GET rbac): action → vai trò được phép */
  permissions: Record<string, readonly string[]>;
  isAuthenticated: boolean;
  players: PlayerData[];
  /** Từ khoá đang tìm: loadAll tải lại theo từ khoá này để danh sách không nhảy về 50 người mới nhất. */
  playerQuery: string;
  playerSearchError: string;
  playersHasMore: boolean;
  /** Tìm phía server (email/username/tên/id); append = trang tiếp theo. */
  searchPlayers: (q: string, append?: boolean) => Promise<void>;
  refreshPlayer: (playerId: string) => Promise<void>;
  ledger: LedgerEntry[];
  auditLogs: AuditLogEntry[];
  activeDomain: ConfigDomain;
  domainVersions: Record<ConfigDomain, number>;
  /** Config đã tải từ API; chưa tải thì không cho Validate/Publish để không đẩy dữ liệu rỗng lên. */
  configLoaded: boolean;
  configError: string | null;
  /** loadAll đang chạy, và tên các nguồn lỗi ở lần tải gần nhất (AdminShell báo + nút thử lại). */
  loading: boolean;
  loadErrors: string[];
  accessDenied: string[];
  cropsConfig: Record<string, CropConfigItem>;
  livestockMap: Record<string, LivestockConfigItem>;
  inventoryConfig: InventoryDomainConfig;
  energyConfig: EnergyDomainConfig;
  careConfig: CareDomainConfig;
  homeConfig: HomeDomainConfig;
  giftcodes: GiftcodeItem[];
  notification: { message: string; type: "success" | "error" | "info" } | null;

  // Actions
  setActiveDomain: (domain: ConfigDomain) => void;
  login: (email: string, pw: string, otp: string) => Promise<boolean>;
  /** Tải dữ liệu thật sau đăng nhập: người chơi, audit, giftcode, config. */
  loadAll: () => Promise<void>;
  loadLedger: (playerId: string) => Promise<void>;
  /** Bước 1 của ADMIN_ADJUST: server trả xem trước + confirmToken (giữ trong store cho bước 2). */
  prepareAdminAdjust: (
    playerId: string,
    amount: number,
    reason: string,
  ) => Promise<string | null>;
  rawConfig: Record<string, unknown>;
  /** Bản Published lúc tải (không sửa) để tô ô đã đổi và hoàn tác từng ô. */
  publishedConfig: Record<string, unknown>;
  pendingAdjustToken: string | null;
  logout: () => void;
  updatePlayerStatus: (
    playerId: string,
    status: "active" | "muted" | "banned",
    reason: string,
    duration?: string,
  ) => Promise<void>;
  addAdminAdjust: (
    playerId: string,
    currency: "Xu" | "Ruby",
    amount: number,
    reason: string,
  ) => Promise<{ success: boolean; txId: string }>;
  updateCropItem: (code: string, patch: Partial<CropConfigItem>) => void;
  updateLivestockItem: (
    type: string,
    patch: Partial<LivestockConfigItem>,
  ) => void;
  updateInventoryConfig: (patch: Partial<InventoryDomainConfig>) => void;
  updateEnergyConfig: (patch: Partial<EnergyDomainConfig>) => void;
  updateCareConfig: (patch: Partial<CareDomainConfig>) => void;
  updateHomeConfig: (patch: Partial<HomeDomainConfig>) => void;
  publishDomainConfig: (
    domain: ConfigDomain,
    reason: string,
    totpCode: string,
  ) => Promise<AdminPublishResponse | null>;
  loadDraft: (domain: ConfigDomain, data: unknown) => void;
  rollbackDomainConfig: (
    domain: ConfigDomain,
    version: number,
  ) => Promise<void>;
  /** Server kiểm bản nháp như lúc publish và trả khác biệt so với bản đang chạy. */
  validateDomainConfig: (
    domain: ConfigDomain,
  ) => Promise<{ changes: { path: string; from: unknown; to: unknown }[] }>;
  /** startsOn/endsOn dạng yyyy-mm-dd (ô chọn ngày), tính theo giờ Việt Nam; trả true khi tạo xong. */
  createGiftcode: (
    item: GiftcodeItem & { startsOn: string; endsOn: string; reason: string },
  ) => Promise<boolean>;
  /** Tắt mã, hoặc bật lại mã lỡ tắt nhầm (bắt buộc lý do, có audit). */
  setGiftcodeEnabled: (
    id: string,
    enabled: boolean,
    reason: string,
  ) => Promise<void>;
  showNotification: (
    message: string,
    type?: "success" | "error" | "info",
  ) => void;
  clearNotification: () => void;
}

// Domain có màn sửa riêng → field trong store; domain khác giữ nguyên trong rawConfig
const DOMAIN_FIELD: Record<string, keyof AdminState> = {
  crops: "cropsConfig",
  livestock: "livestockMap",
  inventory: "inventoryConfig",
  energy: "energyConfig",
  care: "careConfig",
  home: "homeConfig",
};
export const draftPayload = (s: AdminState, domain: string) =>
  DOMAIN_FIELD[domain] ? s[DOMAIN_FIELD[domain]!] : s.rawConfig[domain];

let ledgerFor = "";
let searchSeq = 0;
// Khớp PAGE trong admin.service searchPlayers
const PLAYER_PAGE = 50;
const mergePlayers = (fresh: PlayerData[], old: PlayerData[]) => {
  const ids = new Set(fresh.map((p) => p.id));
  return [...fresh, ...old.filter((p) => !ids.has(p.id))];
};
const playersPath = (q: string, skip: number) =>
  `players?q=${encodeURIComponent(q.trim())}&skip=${skip}`;

export const useAdminStore = create<AdminState>((set, get) => ({
  user: null,
  permissions: {},
  // false lúc khởi tạo để HTML server và client khớp nhau; AdminShell đọc token sau khi mount
  isAuthenticated: false,
  rawConfig: {},
  publishedConfig: {},
  pendingAdjustToken: null,
  players: [],
  playerQuery: "",
  playerSearchError: "",
  playersHasMore: false,
  ledger: [],
  auditLogs: [],
  activeDomain: "livestock",
  // Rỗng tới khi loadAll đọc bản Published; trang Cấu hình chặn hiển thị khi configLoaded = false
  domainVersions: {} as Record<ConfigDomain, number>,
  configLoaded: false,
  configError: null,
  loading: false,
  loadErrors: [],
  accessDenied: [],
  cropsConfig: {},
  livestockMap: {},
  inventoryConfig: {} as InventoryDomainConfig,
  energyConfig: {} as EnergyDomainConfig,
  careConfig: {} as CareDomainConfig,
  homeConfig: {} as HomeDomainConfig,
  giftcodes: [],
  notification: null,

  showNotification: (message, type = "success") => {
    set({ notification: { message, type } });
    setTimeout(() => {
      if (get().notification?.message === message) {
        set({ notification: null });
      }
    }, 4000);
  },

  clearNotification: () => set({ notification: null }),

  login: async (email, pw, otp) => {
    try {
      const res = await adminApi<{
        accessToken: string;
        admin: { id: string; email: string; role: string };
      }>("auth/login", { body: { email, password: pw, totp: otp || undefined } });
      adminToken.set(res.accessToken);
      set({
        isAuthenticated: true,
        user: toAdminUser(res.admin),
      });
      get().showNotification("Đăng nhập thành công", "success");
      await get().loadAll();
      return true;
    } catch (e) {
      get().showNotification((e as Error).message, "error");
      return false;
    }
  },

  loadAll: async () => {
    set({ loading: true });
    // Mỗi nguồn tải riêng: players lỗi không được làm mất config (và ngược lại)
    const [players, audit, giftcodes, cfg, rbac] = await Promise.allSettled([
      adminApi<ApiPlayer[]>(playersPath(get().playerQuery, 0)),
      adminApi<Parameters<typeof toAudit>[0][]>("audit"),
      adminApi<Parameters<typeof toGiftcode>[0][]>("giftcodes"),
      adminApi<{
        versions: Record<string, number>;
        config: Record<string, unknown>;
      }>("config"),
      adminApi<{ permissions: Record<string, readonly string[]> }>("rbac"),
    ]);
    const token = adminToken.get();
    // Token hết hạn: adminApi đã xóa token, quay về màn đăng nhập
    if (!token) {
      set({ isAuthenticated: false, user: null, configLoaded: false, loading: false });
      return;
    }
    const labels = ["Người chơi", "Nhật ký", "Giftcode", "Cấu hình", "Phân quyền"];
    set({
      loading: false,
      // 403 = vai trò không có quyền mục đó (vd. Support xem Giftcode), không phải lỗi tải
      accessDenied: [players, audit, giftcodes, cfg, rbac].flatMap((r, i) =>
        r.status === "rejected" && (r.reason as {status?:number}).status === 403 ? [labels[i]!] : []),
      loadErrors: [players, audit, giftcodes, cfg, rbac].flatMap((r, i) =>
        r.status === "rejected" &&
        (r.reason as { status?: number }).status !== 403
          ? [labels[i]!]
          : [],
      ),
    });
    // Mở lại tab chỉ còn token: lấy thông tin Admin từ payload JWT (đã được server ký)
    let claims: { sub: string; email: string; role: string };
    try {
      claims = JSON.parse(
        atob(token.split(".")[1]!.replace(/-/g, "+").replace(/_/g, "/")),
      );
    } catch {
      // Token hỏng: xoá và quay về đăng nhập thay vì kẹt ở màn đang tải
      adminToken.clear();
      set({ isAuthenticated: false, user: null, configLoaded: false, loading: false });
      get().showNotification("Phiên đăng nhập hỏng, đăng nhập lại", "error");
      return;
    }
    set({
      user:
        get().user ??
        toAdminUser({ id: claims.sub, email: claims.email, role: claims.role }),
      // Ghép theo id: trang 1 cập nhật số mới, các dòng đã "Tải thêm" vẫn giữ để Admin không bị đổi người đang chọn
      ...(players.status === "fulfilled" && {
        playerSearchError: "",
        players: mergePlayers(players.value.map(toPlayer), get().players),
        playersHasMore:
          players.value.length === PLAYER_PAGE || get().playersHasMore,
      }),
      ...(audit.status === "fulfilled" && {
        auditLogs: audit.value.map(toAudit),
      }),
      ...(giftcodes.status === "fulfilled" && {
        giftcodes: giftcodes.value.map(toGiftcode),
      }),
      ...(rbac.status === "fulfilled" && {
        permissions: rbac.value.permissions,
      }),
    });
    if (cfg.status === "fulfilled") {
      const c = cfg.value.config as Record<string, never>;
      set({
        configLoaded: true,
        configError: null,
        rawConfig: cfg.value.config,
        publishedConfig: cfg.value.config,
        domainVersions: cfg.value.versions as Record<ConfigDomain, number>,
        cropsConfig: c.crops,
        livestockMap: c.livestock,
        inventoryConfig: c.inventory,
        energyConfig: c.energy,
        careConfig: c.care,
        homeConfig: c.home,
      });
    } else {
      // Giữ bản đã tải trước đó (nếu có); lần đầu lỗi thì trang Cấu hình hiện lỗi + thử lại
      set({ configError: (cfg.reason as Error).message });
    }
    const failed = [players, cfg, rbac].find(
      (r): r is PromiseRejectedResult => r.status === "rejected",
    );
    if (failed)
      get().showNotification(
        `Không tải được dữ liệu: ${(failed.reason as Error).message}`,
        "error",
      );
  },

  // Đọc lại đúng 1 người (tìm theo id) để dòng ngoài trang 1 cũng có trạng thái mới
  refreshPlayer: async (playerId) => {
    const rows = await adminApi<ApiPlayer[]>(playersPath(playerId, 0)).catch(
      () => [],
    );
    const fresh = rows.filter((r) => r.id === playerId).map(toPlayer);
    if (fresh.length) set({ players: get().players.map((p) => (p.id === playerId ? fresh[0]! : p)) });
  },

  searchPlayers: async (q, append = false) => {
    const seq = ++searchSeq;
    const skip = append ? get().players.length : 0;
    try {
      const rows = await adminApi<ApiPlayer[]>(playersPath(q, skip));
      // Gõ nhanh: bỏ kết quả của lần tìm cũ về muộn
      if (seq !== searchSeq) return;
      const next = rows.map(toPlayer);
      set({
        playerQuery: q,
        loadErrors: get().loadErrors.filter((label) => label !== "Người chơi"),
        playerSearchError: "",
        players: append ? [...get().players, ...next] : next,
        playersHasMore: rows.length === PLAYER_PAGE,
      });
    } catch (e) {
      if (seq !== searchSeq) return;
      if (!append) set({ playerSearchError: (e as Error).message });
      get().showNotification((e as Error).message, "error");
    }
  },

  loadLedger: async (playerId) => {
    const player = get().players.find((p) => p.id === playerId);
    ledgerFor = playerId;
    const txs = await adminApi<Parameters<typeof toLedger>[1][]>(
      `players/${playerId}/ledger`,
    );
    // Đổi người chơi nhanh: bỏ kết quả của request cũ về muộn
    if (ledgerFor !== playerId) return;
    set({ ledger: txs.flatMap((t) => toLedger(player?.name ?? playerId, t)) });
  },

  logout: () => {
    searchSeq++;
    adminToken.clear();
    set({
      playerSearchError: "",
      playerQuery: "",
      accessDenied: [],
      loadErrors: [],
      user: null,
      isAuthenticated: false,
      players: [],
      auditLogs: [],
      ledger: [],
      giftcodes: [],
      configLoaded: false,
    });
    get().showNotification("Đã đăng xuất khỏi phiên quản trị", "info");
  },

  updatePlayerStatus: async (playerId, status, reason, duration = "24 giờ") => {
    const target = get().players.find((p) => p.id === playerId);
    const action =
      status === "muted"
        ? "MUTE"
        : status === "banned"
          ? "BAN"
          : target?.status === "muted"
            ? "UNMUTE"
            : "UNBAN";
    const n = parseInt(duration, 10) || 24;
    const minutes = (duration.includes("ngày") ? n * 24 : n) * 60;
    try {
      await adminApi(`players/${playerId}/moderate`, {
        body: { action, reason, ...(action === "MUTE" ? { minutes } : {}) },
      });
      await get().loadAll();
      await get().refreshPlayer(playerId);
      get().showNotification(
        `Đã cập nhật trạng thái ${target?.name ?? playerId}: ${action}`,
        "success",
      );
    } catch (e) {
      get().showNotification((e as Error).message, "error");
    }
  },

  prepareAdminAdjust: async (playerId, amount, reason) => {
    set({ pendingAdjustToken: null });
    try {
      const res = await adminApi<{
        confirmToken: string;
        preview: { goldBefore: string };
      }>(
        `players/${playerId}/adjust`,
        {
          body: { xu: amount, reason },
        },
      );
      if (!res.confirmToken || !/^\d+$/.test(res.preview?.goldBefore))
        throw new Error("Không thể xác minh số dư trước điều chỉnh.");
      set({ pendingAdjustToken: res.confirmToken });
      return res.preview.goldBefore;
    } catch (e) {
      get().showNotification((e as Error).message, "error");
      return null;
    }
  },

  // Bước 2: gửi lại đúng nội dung kèm confirmToken; cộng Xu đi qua Hộp thư, trừ Xu đi thẳng ledger
  addAdminAdjust: async (playerId, currency, amount, reason) => {
    const token = get().pendingAdjustToken;
    if (currency !== "Xu" || !token) {
      get().showNotification(
        currency !== "Xu"
          ? "Hiện chỉ điều chỉnh được Xu"
          : "Chưa có bước xem trước",
        "error",
      );
      return { success: false, txId: "" };
    }
    try {
      const res = await adminApi<{ mailId: string | null }>(
        `players/${playerId}/adjust`,
        {
          body: { xu: amount, reason, confirmToken: token },
        },
      );
      set({ pendingAdjustToken: null });
      await Promise.all([get().loadAll(), get().loadLedger(playerId)]);
      get().showNotification(
        amount > 0
          ? `Đã gửi ${amount} Xu vào Hộp thư người chơi`
          : `Đã trừ ${-amount} Xu`,
        "success",
      );
      return { success: true, txId: res.mailId ?? "ledger" };
    } catch (e) {
      get().showNotification((e as Error).message, "error");
      return { success: false, txId: "" };
    }
  },

  setActiveDomain: (domain) => set({ activeDomain: domain }),

  updateCropItem: (code, patch) => {
    const existing = get().cropsConfig[code];
    if (!existing) return;
    set((state) => ({
      cropsConfig: {
        ...state.cropsConfig,
        [code]: { ...existing, ...patch } as CropConfigItem,
      },
    }));
  },

  updateLivestockItem: (type, patch) => {
    const existing = get().livestockMap[type];
    if (!existing) return;
    set((state) => ({
      livestockMap: {
        ...state.livestockMap,
        [type]: { ...existing, ...patch } as LivestockConfigItem,
      },
    }));
  },

  updateInventoryConfig: (patch) => {
    set((state) => ({
      inventoryConfig: { ...state.inventoryConfig, ...patch },
    }));
  },

  updateEnergyConfig: (patch) => {
    set((state) => ({
      energyConfig: { ...state.energyConfig, ...patch },
    }));
  },

  updateCareConfig: (patch: Partial<CareDomainConfig>) => {
    set((state) => ({
      careConfig: { ...state.careConfig, ...patch },
    }));
  },

  updateHomeConfig: (patch) => {
    set((state) => ({
      homeConfig: { ...state.homeConfig, ...patch },
    }));
  },

  validateDomainConfig: async (domain) => {
    if (!get().configLoaded) throw new Error("Chưa tải xong cấu hình từ máy chủ");
    return adminApi<{ changes: { path: string; from: unknown; to: unknown }[] }>(
      `config/${domain}/validate`,
      {
        body: { payload: draftPayload(get(), domain) },
      },
    );
  },

  publishDomainConfig: async (domain, reason, totpCode) => {
    if (!get().configLoaded) {
      get().showNotification("Chưa tải xong cấu hình từ máy chủ", "error");
      return null;
    }
    const payload = draftPayload(get(), domain);
    try {
      const res = AdminPublishResponseSchema.parse(await adminApi(
        `config/${domain}/publish`,
        {
          body: { payload, totp: totpCode || undefined, reason },
        },
      ));
      await get().loadAll();
      get().showNotification(
        `Đã phát hành phiên bản ${res.version}. ${res.effectiveNote}`,
        "success",
      );
      return res;
    } catch (e) {
      get().showNotification((e as Error).message, "error");
      return null;
    }
  },

  loadDraft: (domain, data) => {
    const field = DOMAIN_FIELD[domain];
    set(
      field
        ? ({ [field]: data } as Partial<AdminState>)
        : { rawConfig: { ...get().rawConfig, [domain]: data } },
    );
  },
  // Nạp payload phiên bản Admin chọn vào bản nháp; xem khác biệt rồi publish (cần TOTP) để hoàn tất rollback
  rollbackDomainConfig: async (domain, version) => {
    try {
      const prev = await adminApi<{ data: unknown }>(
        `config/${domain}/versions/${version}`,
      );
      get().loadDraft(domain, prev.data);
      get().showNotification(
        `Đã nạp phiên bản ${version} vào bản nháp, kiểm tra rồi phát hành để áp dụng`,
        "info",
      );
    } catch (e) {
      get().showNotification((e as Error).message, "error");
    }
  },

  // items[].name trên form là mã vật phẩm (vd. seed_carrot); server chỉ nhận đồ đã có trong item_definitions
  createGiftcode: async (item) => {
    // Ngày theo giờ Việt Nam (UTC+7): bắt đầu 00:00, hết hạn 23:59:59
    const vnDate = (ymd: string, h: number, m: number, sec: number) => {
      const [y, mo, d] = ymd.split("-").map(Number);
      return y && mo && d
        ? new Date(Date.UTC(y, mo - 1, d, h - 7, m, sec)).toISOString()
        : null;
    };
    try {
      await adminApi("giftcodes", {
        body: {
          code: item.code,
          xu: item.xuReward,
          items: item.items.map((i) => ({
            code: i.name.trim(),
            quantity: i.quantity,
          })),
          maxUses: item.maxUses > 0 ? item.maxUses : null,
          startsAt: vnDate(item.startsOn, 0, 0, 0),
          endsAt: vnDate(item.endsOn, 23, 59, 59),
          reason: item.reason,
        },
      });
      await get().loadAll();
      get().showNotification(
        `Đã tạo mã ${item.code}. Người chơi nhập ở Quà tặng → Giftcode, quà vào Hộp thư`,
        "success",
      );
      return true;
    } catch (e) {
      get().showNotification((e as Error).message, "error");
      return false;
    }
  },

  setGiftcodeEnabled: async (id, enabled, reason) => {
    try {
      await adminApi(`giftcodes/${id}/${enabled ? "enable" : "disable"}`, {
        body: { reason },
      });
      await get().loadAll();
      get().showNotification(
        enabled ? "Đã bật lại mã" : "Đã tắt mã",
        "success",
      );
    } catch (e) {

      get().showNotification((e as Error).message, "error");
    }
  },
}));

/** Ẩn nút theo quyền thật của server thay vì để Admin bấm rồi nhận 403. */
export const useCan = (action: string) =>
  useAdminStore(
    (s) => !!s.user && !!s.permissions[action]?.includes(s.user.apiRole),
  );
