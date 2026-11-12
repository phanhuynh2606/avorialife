import { create } from "zustand";
import {
  AdminUser,
  AuditLogEntry,
  PlayerData,
  LedgerEntry,
  LivestockConfig,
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
  INITIAL_ADMIN_USER,
  INITIAL_AUDIT_LOGS,
  INITIAL_PLAYERS,
  INITIAL_LEDGER_TRANSACTIONS,
  INITIAL_LIVESTOCK_CONFIG,
  LIVE_V12_LIVESTOCK_CONFIG,
  INITIAL_DOMAIN_VERSIONS,
  REAL_CROPS_CONFIG,
  REAL_LIVESTOCK_CONFIG,
  REAL_INVENTORY_CONFIG,
  REAL_ENERGY_CONFIG,
  REAL_CARE_CONFIG,
  REAL_HOME_CONFIG,
  INITIAL_SUPPORT_TICKETS,
  INITIAL_GIFTCODES,
  INITIAL_SHOPS,
  INITIAL_ZONES,
  INITIAL_SYSTEM_CONFIGS,
} from "./admin-mock-data";

export interface AdminState {
  user: AdminUser | null;
  isAuthenticated: boolean;
  environment: "Production" | "Staging";
  players: PlayerData[];
  ledger: LedgerEntry[];
  auditLogs: AuditLogEntry[];
  config: LivestockConfig;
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
  login: (email: string, pw: string, otp: string, env: "Production" | "Staging") => boolean;
  logout: () => void;
  revokeSession: (sessionId: string) => void;
  updatePlayerStatus: (
    playerId: string,
    status: "active" | "muted" | "banned",
    reason: string,
    duration?: string
  ) => void;
  addAdminAdjust: (
    playerId: string,
    currency: "Xu" | "Ruby",
    amount: number,
    reason: string
  ) => { success: boolean; txId: string };
  updateDraftConfig: (partial: Partial<LivestockConfig>) => void;
  publishConfig: (scope: string, reason: string, totpCode?: string) => { success: boolean; error?: string };
  rollbackConfig: () => void;
  updateCropItem: (code: string, patch: Partial<CropConfigItem>) => void;
  updateLivestockItem: (type: string, patch: Partial<LivestockConfigItem>) => void;
  updateInventoryConfig: (patch: Partial<InventoryDomainConfig>) => void;
  updateEnergyConfig: (patch: Partial<EnergyDomainConfig>) => void;
  updateCareConfig: (patch: Partial<CareDomainConfig>) => void;
  publishDomainConfig: (domain: ConfigDomain, scope: string, reason: string, totpCode?: string) => { success: boolean; error?: string };
  rollbackDomainConfig: (domain: ConfigDomain) => void;
  replyTicket: (id: string, reply: string) => void;
  resolveTicketWithCompensation: (ticketId: string, xuAmount: number) => void;
  createGiftcode: (item: GiftcodeItem) => void;
  updateShopOfferPrice: (shopKey: keyof typeof INITIAL_SHOPS, offerId: string, newPrice: number) => void;
  broadcastAnnouncement: (target: string, message: string) => void;
  showNotification: (message: string, type?: "success" | "error" | "info") => void;
  clearNotification: () => void;
}

export const useAdminStore = create<AdminState>((set, get) => ({
  user: INITIAL_ADMIN_USER,
  isAuthenticated: true,
  environment: "Production",
  players: INITIAL_PLAYERS,
  ledger: INITIAL_LEDGER_TRANSACTIONS,
  auditLogs: INITIAL_AUDIT_LOGS,
  config: INITIAL_LIVESTOCK_CONFIG,
  activeDomain: "livestock",
  domainVersions: INITIAL_DOMAIN_VERSIONS,
  cropsConfig: REAL_CROPS_CONFIG,
  livestockMap: REAL_LIVESTOCK_CONFIG,
  inventoryConfig: REAL_INVENTORY_CONFIG,
  energyConfig: REAL_ENERGY_CONFIG,
  careConfig: REAL_CARE_CONFIG,
  homeConfig: REAL_HOME_CONFIG,
  tickets: INITIAL_SUPPORT_TICKETS,
  giftcodes: INITIAL_GIFTCODES,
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

  login: (email, _pw, otp, env) => {
    // TOTP validation mock
    if (!/^\d{6}$/.test(otp)) {
      get().showNotification("Mã MFA không đúng hoặc đã hết hạn (yêu cầu 6 chữ số)", "error");
      return false;
    }
    set({
      environment: env,
      isAuthenticated: true,
      user: { ...INITIAL_ADMIN_USER, email: email || INITIAL_ADMIN_USER.email },
    });
    get().showNotification(`Đăng nhập thành công với vai trò Chủ dự án (${env})`, "success");
    return true;
  },

  logout: () => {
    set({ user: null, isAuthenticated: false });
    get().showNotification("Đã đăng xuất khỏi phiên quản trị", "info");
  },

  revokeSession: (sessionId) => {
    const { user, auditLogs, environment } = get();
    if (!user) return;
    const target = user.sessions.find((s) => s.id === sessionId);
    const updatedSessions = user.sessions.filter((s) => s.id !== sessionId);

    const newLog: AuditLogEntry = {
      id: `aud-${Date.now()}`,
      time: "Vừa xong",
      actor: user.name,
      role: user.role,
      module: "AUTH_SESSION",
      action: "SESSION_REVOKE",
      target: target ? target.device : sessionId,
      scope: environment,
      ip: "14.241.12.89",
      reason: "Quản trị viên chủ động thu hồi phiên đăng nhập",
      diff: `session: ${sessionId} → REVOKED`,
    };

    set({
      user: { ...user, sessions: updatedSessions },
      auditLogs: [newLog, ...auditLogs],
    });
    get().showNotification(`Đã thu hồi phiên ${target?.device || sessionId}`, "success");
  },

  updatePlayerStatus: (playerId, status, reason, duration = "24 giờ") => {
    const { players, auditLogs, user, environment } = get();
    const targetPlayer = players.find((p) => p.id === playerId);
    if (!targetPlayer) return;

    const statusLabel =
      status === "active"
        ? "Hoạt động"
        : status === "muted"
        ? `Bị cấm chat (${duration})`
        : `Bị cấm (${duration})`;

    const penalty = {
      type: status === "active" ? "Mở khóa" : status === "muted" ? "Cấm chat" : "Khóa tài khoản",
      reason,
      actor: user?.name || "Admin",
      time: "Vừa xong",
      duration,
    };

    const updatedPlayers = players.map((p) =>
      p.id === playerId
        ? {
            ...p,
            status,
            statusLabel,
            penalties: [penalty, ...p.penalties],
          }
        : p
    );

    const action =
      status === "active"
        ? "PLAYER_UNBAN"
        : status === "muted"
        ? "PLAYER_MUTE"
        : "PLAYER_BAN";

    const newLog: AuditLogEntry = {
      id: `aud-${Date.now()}`,
      time: "Vừa xong",
      actor: user?.name || "Admin",
      role: user?.role || "Owner",
      module: "MODERATION",
      action,
      target: `${targetPlayer.name} (${playerId})`,
      scope: environment,
      ip: "14.241.12.89",
      reason,
      diff: `status: ${targetPlayer.status} → ${status} (${duration})`,
    };

    set({
      players: updatedPlayers,
      auditLogs: [newLog, ...auditLogs],
    });
    get().showNotification(
      `Đã cập nhật trạng thái người chơi ${targetPlayer.name} thành ${status}`,
      "success"
    );
  },

  addAdminAdjust: (playerId, currency, amount, reason) => {
    const { players, ledger, auditLogs, user, environment } = get();
    const player = players.find((p) => p.id === playerId);
    const prevBalance = currency === "Xu" ? player?.xu || 0 : player?.ruby || 0;
    const newBalance = Math.max(0, prevBalance + amount);
    const txId = `TX-${Math.random().toString(36).substring(2, 8).toUpperCase()}`;

    const updatedPlayers = players.map((p) =>
      p.id === playerId
        ? {
            ...p,
            xu: currency === "Xu" ? newBalance : p.xu,
            ruby: currency === "Ruby" ? newBalance : p.ruby,
          }
        : p
    );

    const newTx: LedgerEntry = {
      id: txId,
      playerId,
      playerName: player?.name || "Player",
      type: "ADMIN_ADJUST",
      amount,
      currency,
      balanceAfter: newBalance,
      reason,
      time: "Vừa xong",
      actor: user?.name || "Admin",
    };

    const newLog: AuditLogEntry = {
      id: `aud-${Date.now()}`,
      time: "Vừa xong",
      actor: user?.name || "Admin",
      role: user?.role || "Owner",
      module: "ECONOMY",
      action: "ADMIN_ADJUST",
      target: `${player?.name || playerId} (${playerId})`,
      scope: environment,
      ip: "14.241.12.89",
      reason,
      diff: `${currency.toLowerCase()}: ${prevBalance} → ${newBalance} (${amount > 0 ? `+${amount}` : amount})\ntxId: ${txId}`,
    };

    set({
      players: updatedPlayers,
      ledger: [newTx, ...ledger],
      auditLogs: [newLog, ...auditLogs],
    });

    get().showNotification(`Đã tạo giao dịch ${txId} (${amount > 0 ? `+${amount}` : amount} ${currency})`, "success");
    return { success: true, txId };
  },

  updateDraftConfig: (partial) => {
    set((state) => ({
      config: { ...state.config, ...partial, isPublished: false },
    }));
  },

  publishConfig: (scope, reason, totpCode) => {
    const { config, user, auditLogs, environment } = get();
    if (!reason || reason.trim().length < 5) {
      get().showNotification("Bắt buộc nhập lý do publish rõ ràng (tối thiểu 5 ký tự)", "error");
      return { success: false, error: "Thiếu lý do" };
    }

    // Yêu cầu MFA bắt buộc khi publish lên Production
    if (scope.includes("Production") || environment === "Production") {
      if (!totpCode || !/^\d{6}$/.test(totpCode)) {
        get().showNotification("Publish Production yêu cầu xác thực MFA (mã 6 chữ số)", "error");
        return { success: false, error: "MFA required" };
      }
    }

    const newLog: AuditLogEntry = {
      id: `aud-${Date.now()}`,
      time: "Vừa xong",
      actor: user?.name || "Admin",
      role: user?.role || "Owner",
      module: "LIVESTOCK_CONFIG",
      action: "CONFIG_PUBLISH",
      target: `v13 → ${scope}`,
      scope: scope.includes("Staging") ? "Staging" : "Production",
      ip: "14.241.12.89",
      reason,
      diff: `cycleMinutes: ${LIVE_V12_LIVESTOCK_CONFIG.cycleMinutes} → ${config.cycleMinutes}\nbuyPrice: ${LIVE_V12_LIVESTOCK_CONFIG.buyPrice} → ${config.buyPrice}\noutputAmount: ${LIVE_V12_LIVESTOCK_CONFIG.outputAmount} → ${config.outputAmount}\nxpReward: ${LIVE_V12_LIVESTOCK_CONFIG.xpReward} → ${config.xpReward}`,
    };

    set({
      config: {
        ...config,
        liveVersion: "v13",
        draftVersion: "v14-draft",
        isPublished: true,
      },
      auditLogs: [newLog, ...auditLogs],
    });

    get().showNotification(`Đã xuất bản cấu hình v13 lên ${scope}`, "success");
    return { success: true };
  },

  rollbackConfig: () => {
    const { user, auditLogs, environment } = get();
    const newLog: AuditLogEntry = {
      id: `aud-${Date.now()}`,
      time: "Vừa xong",
      actor: user?.name || "Admin",
      role: user?.role || "Owner",
      module: "LIVESTOCK_CONFIG",
      action: "CONFIG_ROLLBACK",
      target: "Rollback về v12",
      scope: environment,
      ip: "14.241.12.89",
      reason: "Quản trị viên khôi phục phiên bản v12 do phát hiện thông số chưa tối ưu.",
      diff: "Rolled back to v12 baseline parameters",
    };

    set({
      config: {
        ...INITIAL_LIVESTOCK_CONFIG,
        ...LIVE_V12_LIVESTOCK_CONFIG,
        liveVersion: "v12",
        draftVersion: "v13-draft",
        isPublished: false,
      },
      auditLogs: [newLog, ...auditLogs],
    });

    get().showNotification("Đã rollback cấu hình về phiên bản v12", "info");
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

  publishDomainConfig: (domain, scope, reason, totpCode) => {
    const { domainVersions, user, auditLogs, environment } = get();
    if (!reason || reason.trim().length < 5) {
      get().showNotification("Bắt buộc nhập lý do publish rõ ràng (tối thiểu 5 ký tự)", "error");
      return { success: false, error: "Thiếu lý do" };
    }

    if (scope.includes("Production") || environment === "Production") {
      if (!totpCode || !/^\d{6}$/.test(totpCode)) {
        get().showNotification("Publish Production yêu cầu xác thực MFA (mã 6 chữ số)", "error");
        return { success: false, error: "MFA required" };
      }
    }

    const currentVersion = domainVersions[domain] || 1;
    const nextVersion = currentVersion + 1;

    const newLog: AuditLogEntry = {
      id: `aud-${Date.now()}`,
      time: "Vừa xong",
      actor: user?.name || "Admin",
      role: user?.role || "Owner",
      module: `${domain.toUpperCase()}_CONFIG`,
      action: "CONFIG_PUBLISH",
      target: `${domain}@v${nextVersion} → ${scope}`,
      scope: scope.includes("Staging") ? "Staging" : "Production",
      ip: "14.241.12.89",
      reason,
      diff: `Published ${domain} v${currentVersion} → v${nextVersion} to ${scope}`,
    };

    set({
      domainVersions: {
        ...domainVersions,
        [domain]: nextVersion,
      },
      auditLogs: [newLog, ...auditLogs],
    });

    get().showNotification(`Đã xuất bản ${domain}@v${nextVersion} lên ${scope}`, "success");
    return { success: true };
  },

  rollbackDomainConfig: (domain) => {
    const { domainVersions, user, auditLogs, environment } = get();
    const currentVersion = domainVersions[domain] || 1;
    if (currentVersion <= 1) {
      get().showNotification(`Domain ${domain} đang ở phiên bản gốc v1, không thể rollback thêm`, "info");
      return;
    }
    const prevVersion = currentVersion - 1;

    const newLog: AuditLogEntry = {
      id: `aud-${Date.now()}`,
      time: "Vừa xong",
      actor: user?.name || "Admin",
      role: user?.role || "Owner",
      module: `${domain.toUpperCase()}_CONFIG`,
      action: "CONFIG_ROLLBACK",
      target: `${domain} rollback về v${prevVersion}`,
      scope: environment,
      ip: "14.241.12.89",
      reason: `Quản trị viên rollback domain ${domain} về v${prevVersion}`,
      diff: `Rollback ${domain}@v${currentVersion} → v${prevVersion}`,
    };

    set({
      domainVersions: {
        ...domainVersions,
        [domain]: prevVersion,
      },
      auditLogs: [newLog, ...auditLogs],
    });

    get().showNotification(`Đã rollback ${domain} về phiên bản v${prevVersion}`, "info");
  },

  replyTicket: (id, reply) => {
    const { tickets, auditLogs, user, environment } = get();
    const updated = tickets.map((t) =>
      t.id === id ? { ...t, reply, status: "resolved" as const } : t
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

  resolveTicketWithCompensation: (ticketId, xuAmount) => {
    const { tickets } = get();
    const t = tickets.find((x) => x.id === ticketId);
    if (!t) return;
    const res = get().addAdminAdjust(
      t.playerId,
      "Xu",
      xuAmount,
      `Đền bù / hoàn trả theo Ticket ${ticketId}: ${t.title}`
    );
    if (res.success) {
      get().replyTicket(
        ticketId,
        `Hệ thống đã hoàn trả thành công ${xuAmount.toLocaleString()} Xu vào ví của bạn (Mã giao dịch: ${res.txId}). Chúc bạn chơi game vui vẻ!`
      );
    }
  },

  createGiftcode: (item) => {
    const { giftcodes, auditLogs, user, environment } = get();
    const log: AuditLogEntry = {
      id: `aud-${Date.now()}`,
      time: "Vừa xong",
      actor: user?.name || "Admin",
      role: user?.role || "Owner",
      module: "GIFTCODE",
      action: "GIFTCODE_CREATE",
      target: item.code,
      scope: environment,
      ip: "14.241.12.89",
      reason: `Tạo mã giftcode ${item.kindLabel}`,
      diff: `Thưởng: ${item.xuReward} Xu, Vật phẩm: ${item.items.map((i) => `${i.name}x${i.quantity}`).join(", ")}, Hạn dùng: ${item.expiresAt}`,
    };
    set({ giftcodes: [item, ...giftcodes], auditLogs: [log, ...auditLogs] });
    get().showNotification(`Đã tạo mã quà tặng ${item.code} thành công`, "success");
  },

  updateShopOfferPrice: (shopKey, offerId, newPrice) => {
    const { shops, auditLogs, user, environment } = get();
    const shop = shops[shopKey];
    if (!shop) return;
    const oldOffer = shop.offers.find((o) => o.id === offerId);
    const updatedOffers = shop.offers.map((o) =>
      o.id === offerId ? { ...o, priceXu: newPrice } : o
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
    get().showNotification(`Đã cập nhật giá bán ${oldOffer?.name} thành ${newPrice} Xu`, "success");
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
