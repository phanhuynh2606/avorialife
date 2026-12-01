import { create } from "zustand";
import { AdminPublishResponseSchema, type AdminPublishResponse } from "@avoria/contracts";
import {
  AdminUser,
  AuditLogEntry,
  PlayerData,
  LedgerEntry,
  SupportTicket,
  GiftcodeItem,
  ZoneData,
  SystemGameConfig,
  ConfigDomain,
  CropConfigItem,
  LivestockConfigItem,
  InventoryDomainConfig,
  EnergyDomainConfig,
  CareDomainConfig,
  HomeDomainConfig,
  INITIAL_DOMAIN_VERSIONS,
  REAL_CROPS_CONFIG,
  REAL_LIVESTOCK_CONFIG,
  REAL_INVENTORY_CONFIG,
  REAL_ENERGY_CONFIG,
  REAL_CARE_CONFIG,
  REAL_HOME_CONFIG,
  INITIAL_SUPPORT_TICKETS,
  INITIAL_SHOPS,
  INITIAL_ZONES,
  INITIAL_SYSTEM_CONFIGS,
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
  isAuthenticated: boolean;
  environment: "Production" | "Staging";
  players: PlayerData[];
  ledger: LedgerEntry[];
  auditLogs: AuditLogEntry[];
  activeDomain: ConfigDomain;
  domainVersions: Record<ConfigDomain, number>;
  cropsConfig: Record<string, CropConfigItem>;
  livestockMap: Record<string, LivestockConfigItem>;
  inventoryConfig: InventoryDomainConfig;
  energyConfig: EnergyDomainConfig;
  careConfig: CareDomainConfig;
  homeConfig: HomeDomainConfig;
  tickets: SupportTicket[];
  giftcodes: GiftcodeItem[];
  shops: typeof INITIAL_SHOPS;
  zones: ZoneData[];
  systemConfigs: SystemGameConfig[];
  notification: { message: string; type: "success" | "error" | "info" } | null;

  // Actions
  setEnvironment: (env: "Production" | "Staging") => void;
  setActiveDomain: (domain: ConfigDomain) => void;
  login: (
    email: string,
    pw: string,
    otp: string,
    env: "Production" | "Staging",
  ) => Promise<boolean>;
  /** Tải dữ liệu thật sau đăng nhập: người chơi, audit, giftcode, config. */
  loadAll: () => Promise<void>;
  loadLedger: (playerId: string) => Promise<void>;
  /** Bước 1 của ADMIN_ADJUST: server trả xem trước + confirmToken (giữ trong store cho bước 2). */
  prepareAdminAdjust: (
    playerId: string,
    amount: number,
    reason: string,
  ) => Promise<boolean>;
  rawConfig: Record<string, unknown>;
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
  publishDomainConfig: (
    domain: ConfigDomain,
    scope: string,
    reason: string,
    totpCode?: string,
  ) => Promise<AdminPublishResponse | null>;
  rollbackDomainConfig: (
    domain: ConfigDomain,
    version: number,
  ) => Promise<void>;
  /** Server kiểm bản nháp như lúc publish và trả khác biệt so với bản đang chạy. */
  validateDomainConfig: (
    domain: ConfigDomain,
  ) => Promise<{ changes: { path: string; from: unknown; to: unknown }[] }>;
  replyTicket: (id: string, reply: string) => void;
  resolveTicketWithCompensation: (
    ticketId: string,
    xuAmount: number,
  ) => Promise<void>;
  createGiftcode: (item: GiftcodeItem) => Promise<void>;
  /** Tắt mã, hoặc bật lại mã lỡ tắt nhầm (bắt buộc lý do, có audit). */
  setGiftcodeEnabled: (
    id: string,
    enabled: boolean,
    reason: string,
  ) => Promise<void>;
  updateShopOfferPrice: (
    shopKey: keyof typeof INITIAL_SHOPS,
    offerId: string,
    newPrice: number,
  ) => void;
  broadcastAnnouncement: (target: string, message: string) => void;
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
const draftPayload = (s: AdminState, domain: string) =>
  DOMAIN_FIELD[domain] ? s[DOMAIN_FIELD[domain]!] : s.rawConfig[domain];

let ledgerFor = "";

export const useAdminStore = create<AdminState>((set, get) => ({
  user: null,
  // false lúc khởi tạo để HTML server và client khớp nhau; AdminShell đọc token sau khi mount
  isAuthenticated: false,
  rawConfig: {},
  pendingAdjustToken: null,
  environment: "Production",
  players: [],
  ledger: [],
  auditLogs: [],
  activeDomain: "livestock",
  domainVersions: INITIAL_DOMAIN_VERSIONS,
  cropsConfig: REAL_CROPS_CONFIG,
  livestockMap: REAL_LIVESTOCK_CONFIG,
  inventoryConfig: REAL_INVENTORY_CONFIG,
  energyConfig: REAL_ENERGY_CONFIG,
  careConfig: REAL_CARE_CONFIG,
  homeConfig: REAL_HOME_CONFIG,
  tickets: INITIAL_SUPPORT_TICKETS,
  giftcodes: [],
  shops: INITIAL_SHOPS,
  zones: INITIAL_ZONES,
  systemConfigs: INITIAL_SYSTEM_CONFIGS,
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

  setEnvironment: (env) => set({ environment: env }),

  login: async (email, pw, otp, env) => {
    try {
      const res = await adminApi<{
        accessToken: string;
        admin: { id: string; email: string; role: string };
      }>("auth/login", { body: { email, password: pw, totp: otp } });
      adminToken.set(res.accessToken);
      set({
        environment: env,
        isAuthenticated: true,
        user: toAdminUser(res.admin),
      });
      get().showNotification(
        `Đăng nhập thành công (${res.admin.role})`,
        "success",
      );
      await get().loadAll();
      return true;
    } catch (e) {
      get().showNotification((e as Error).message, "error");
      return false;
    }
  },

  loadAll: async () => {
    try {
      const [players, audit, giftcodes, cfg] = await Promise.all([
        adminApi<ApiPlayer[]>("players"),
        adminApi<Parameters<typeof toAudit>[0][]>("audit").catch(() => []),
        adminApi<Parameters<typeof toGiftcode>[0][]>("giftcodes").catch(
          () => [],
        ),
        adminApi<{
          versions: Record<string, number>;
          config: Record<string, unknown>;
        }>("config"),
      ]);
      const c = cfg.config as Record<string, never>;
      // Mở lại tab chỉ còn token: lấy thông tin Admin từ payload JWT (đã được server ký)
      const claims = JSON.parse(
        atob(
          adminToken
            .get()!
            .split(".")[1]!
            .replace(/-/g, "+")
            .replace(/_/g, "/"),
        ),
      ) as {
        sub: string;
        email: string;
        role: string;
      };
      set({
        user:
          get().user ??
          toAdminUser({
            id: claims.sub,
            email: claims.email,
            role: claims.role,
          }),
        players: players.map(toPlayer),
        auditLogs: audit.map(toAudit),
        giftcodes: giftcodes.map(toGiftcode),
        rawConfig: cfg.config,
        domainVersions: cfg.versions as Record<ConfigDomain, number>,
        cropsConfig: c.crops,
        livestockMap: c.livestock,
        inventoryConfig: c.inventory,
        energyConfig: c.energy,
        careConfig: c.care,
        homeConfig: c.home,
      });
    } catch (e) {
      // Token hết hạn: adminApi đã xóa token, quay về màn đăng nhập
      if (!adminToken.get()) set({ isAuthenticated: false, user: null });
      get().showNotification(
        `Không tải được dữ liệu: ${(e as Error).message}`,
        "error",
      );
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
    adminToken.clear();
    set({
      user: null,
      isAuthenticated: false,
      players: [],
      auditLogs: [],
      ledger: [],
      giftcodes: [],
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
      get().showNotification(
        `Đã cập nhật trạng thái ${target?.name ?? playerId}: ${action}`,
        "success",
      );
    } catch (e) {
      get().showNotification((e as Error).message, "error");
    }
  },

  prepareAdminAdjust: async (playerId, amount, reason) => {
    try {
      const res = await adminApi<{ confirmToken: string }>(
        `players/${playerId}/adjust`,
        {
          body: { xu: amount, reason },
        },
      );
      set({ pendingAdjustToken: res.confirmToken });
      return true;
    } catch (e) {
      get().showNotification((e as Error).message, "error");
      return false;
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

  updateCareConfig: (patch) => {
    set((state) => ({
      careConfig: { ...state.careConfig, ...patch },
    }));
  },

  // ponytail: "phạm vi" (Staging/Canary) chưa có ở server; publish luôn áp cho hành động mới trên môi trường đang chạy
  validateDomainConfig: async (domain) =>
    adminApi<{ changes: { path: string; from: unknown; to: unknown }[] }>(
      `config/${domain}/validate`,
      {
        body: { payload: draftPayload(get(), domain) },
      },
    ),

  publishDomainConfig: async (domain, _scope, reason, totpCode) => {
    const payload = draftPayload(get(), domain);
    try {
      const res = AdminPublishResponseSchema.parse(await adminApi(
        `config/${domain}/publish`,
        {
          body: { payload, totp: totpCode ?? "", reason },
        },
      ));
      await get().loadAll();
      get().showNotification(
        `Đã xuất bản ${domain}@v${res.version}`,
        "success",
      );
      return res;
    } catch (e) {
      get().showNotification((e as Error).message, "error");
      return null;
    }
  },

  // Nạp payload bản trước vào bản nháp; Admin xem lại rồi publish (cần TOTP) để hoàn tất rollback
  // Nạp payload phiên bản Admin chọn vào bản nháp; xem khác biệt rồi publish (cần TOTP) để hoàn tất rollback
  rollbackDomainConfig: async (domain, version) => {
    try {
      const prev = await adminApi<{ data: unknown }>(
        `config/${domain}/versions/${version}`,
      );
      const field = DOMAIN_FIELD[domain];
      set(
        field
          ? ({ [field]: prev.data } as Partial<AdminState>)
          : { rawConfig: { ...get().rawConfig, [domain]: prev.data } },
      );
      get().showNotification(
        `Đã nạp ${domain}@v${version} vào bản nháp, kiểm tra rồi publish để áp dụng`,
        "info",
      );
    } catch (e) {
      get().showNotification((e as Error).message, "error");
    }
  },

  replyTicket: (id, reply) => {
    const { tickets, auditLogs, user, environment } = get();
    const updated = tickets.map((t) =>
      t.id === id ? { ...t, reply, status: "resolved" as const } : t,
    );
    const log: AuditLogEntry = {
      id: `aud-${Date.now()}`,
      time: "Vừa xong",
      actor: user?.name || "Admin",
      role: user?.role || "Support",
      module: "SUPPORT",
      action: "TICKET_REPLY",
      target: id,
      scope: environment,
      ip: "14.241.12.89",
      reason: "Phản hồi ticket người chơi",
      diff: `Nội dung phản hồi: ${reply}`,
    };
    set({ tickets: updated, auditLogs: [log, ...auditLogs] });
    get().showNotification(`Đã gửi phản hồi và đóng ticket ${id}`, "success");
  },

  resolveTicketWithCompensation: async (ticketId, xuAmount) => {
    const { tickets } = get();
    const t = tickets.find((x) => x.id === ticketId);
    if (!t) return;
    if (
      !(await get().prepareAdminAdjust(
        t.playerId,
        xuAmount,
        `Đền bù theo Ticket ${ticketId}: ${t.title}`,
      ))
    )
      return;
    const res = await get().addAdminAdjust(
      t.playerId,
      "Xu",
      xuAmount,
      `Đền bù / hoàn trả theo Ticket ${ticketId}: ${t.title}`,
    );
    if (res.success) {
      get().replyTicket(
        ticketId,
        `Hệ thống đã hoàn trả thành công ${xuAmount.toLocaleString()} Xu vào ví của bạn (Mã giao dịch: ${res.txId}). Chúc bạn chơi game vui vẻ!`,
      );
    }
  },

  // items[].name trên form là mã vật phẩm (vd. seed_carrot); server chỉ nhận đồ đã có trong item_definitions
  createGiftcode: async (item) => {
    const [d, m, y] = item.expiresAt.split("/").map(Number);
    // Hết hạn cuối ngày theo giờ Việt Nam (23:59:59 UTC+7)
    const endsAt =
      d && m && y
        ? new Date(Date.UTC(y, m - 1, d, 16, 59, 59)).toISOString()
        : null;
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
          endsAt,
          reason: `Tạo mã ${item.kindLabel}`,
        },
      });
      await get().loadAll();
      get().showNotification(`Đã tạo mã quà tặng ${item.code}`, "success");
    } catch (e) {
      get().showNotification((e as Error).message, "error");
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

  updateShopOfferPrice: (shopKey, offerId, newPrice) => {
    const { shops, auditLogs, user, environment } = get();
    const shop = shops[shopKey];
    if (!shop) return;
    const oldOffer = shop.offers.find((o) => o.id === offerId);
    const updatedOffers = shop.offers.map((o) =>
      o.id === offerId ? { ...o, priceXu: newPrice } : o,
    );
    const log: AuditLogEntry = {
      id: `aud-${Date.now()}`,
      time: "Vừa xong",
      actor: user?.name || "Admin",
      role: user?.role || "Content Admin",
      module: "SHOP_CONFIG",
      action: "OFFER_PRICE_UPDATE",
      target: `${shop.name} → ${oldOffer?.name}`,
      scope: environment,
      ip: "14.241.12.89",
      reason: "Cập nhật giá niêm yết vật phẩm trong shop",
      diff: `priceXu: ${oldOffer?.priceXu} → ${newPrice}`,
    };
    set({
      shops: {
        ...shops,
        [shopKey]: { ...shop, offers: updatedOffers },
      },
      auditLogs: [log, ...auditLogs],
    });
    get().showNotification(
      `Đã cập nhật giá bán ${oldOffer?.name} thành ${newPrice} Xu`,
      "success",
    );
  },

  broadcastAnnouncement: (target, message) => {
    const { auditLogs, user, environment } = get();
    const log: AuditLogEntry = {
      id: `aud-${Date.now()}`,
      time: "Vừa xong",
      actor: user?.name || "Admin",
      role: user?.role || "Owner",
      module: "WORLD_BROADCAST",
      action: "SERVER_ANNOUNCEMENT",
      target,
      scope: environment,
      ip: "14.241.12.89",
      reason: "Phát thanh thông báo toàn server",
      diff: message,
    };
    set({ auditLogs: [log, ...auditLogs] });
    get().showNotification(`Đã phát thanh thông báo tới: ${target}`, "success");
  },
}));
