// Gọi Admin API thật (task 42) và đổi dữ liệu server sang kiểu giao diện đang dùng
import { useEffect, useState } from "react";
import {
  ADMIN_ANALYTICS_OVERVIEW,
  type AdminAnalyticsOverview,
} from "@avoria/contracts";
import { currencyLabel } from "../constants/ledger-labels";
import { formatHumanValue } from "../constants/config-meta";
import type {
  AdminUser,
  AuditLogEntry,
  GiftcodeItem,
  LedgerEntry,
  PlayerData,
} from "./admin-mock-data";

const BASE = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";
// sessionStorage: đóng tab là mất phiên Admin; không để token Admin sống lâu trên máy
const TOKEN_KEY = "avoria.admin.token";

export const adminToken = {
  get: () =>
    typeof window === "undefined" ? null : sessionStorage.getItem(TOKEN_KEY),
  set: (t: string) => sessionStorage.setItem(TOKEN_KEY, t),
  clear: () => sessionStorage.removeItem(TOKEN_KEY),
};

export class AdminApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

export async function adminApi<T>(
  path: string,
  init: { method?: string; body?: unknown } = {},
): Promise<T> {
  const token = adminToken.get();
  const res = await fetch(`${BASE}/admin/v1/${path}`, {
    method: init.method ?? (init.body ? "POST" : "GET"),
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: init.body ? JSON.stringify(init.body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && token) adminToken.clear();
  if (!res.ok) {
    const msg = (data as { message?: unknown }).message;
    throw new AdminApiError(
      Array.isArray(msg) ? msg.join("; ") : String(msg ?? res.statusText),
      res.status,
    );
  }
  // API bọc mọi response thành { success, serverTime, data }
  return (data as { data: T }).data;
}

let totpRequired: Promise<boolean> | null = null;
/** Server có bắt nhập TOTP không; lỗi mạng thì coi như có để không giấu ô nhập. */
export function useTotpRequired(): boolean {
  const [required, setRequired] = useState(true);
  useEffect(() => {
    void (totpRequired ??= adminApi<{ totpRequired: boolean }>("auth/config")
      .then((r) => r.totpRequired)
      .catch(() => true)).then(setRequired);
  }, []);
  return required;
}

export const getAdminAnalytics = (days: number) =>
  adminApi<AdminAnalyticsOverview>(`${ADMIN_ANALYTICS_OVERVIEW}?days=${days}`);

const fmt = (iso: string) => new Date(iso).toLocaleString("vi-VN");

const ROLE_LABEL: Record<string, AdminUser["role"]> = {
  OWNER: "Owner",
  OPERATOR: "Operator",
  SUPPORT: "Support",
};

export function toAdminUser(a: {
  id: string;
  email: string;
  role: string;
}): AdminUser {
  return {
    id: a.id,
    name: a.email.split("@")[0] ?? a.email,
    email: a.email,
    role: ROLE_LABEL[a.role] ?? "Support",
    apiRole: a.role,
    avatar: (a.email[0] ?? "A").toUpperCase(),
    totpEnabled: true,
  };
}

export interface ApiPlayer {
  id: string;
  username: string;
  displayName: string;
  level: number;
  currentXp: string;
  energy: number;
  maxEnergy: number;
  createdAt: string;
  chatMutedUntil: string | null;
  account: { email: string; status: string };
  wallet: { gold: string; gems: number } | null;
  home: { houseLevel: number; _count: { plots: number } } | null;
}

export function toPlayer(p: ApiPlayer): PlayerData {
  const muted = !!p.chatMutedUntil && new Date(p.chatMutedUntil) > new Date();
  const status: PlayerData["status"] =
    p.account.status !== "ACTIVE" ? "banned" : muted ? "muted" : "active";
  return {
    id: p.id,
    name: p.displayName || p.username,
    email: p.account.email,
    avatar: (p.displayName || p.username)[0]?.toUpperCase() ?? "?",
    level: p.level,
    xp: Number(p.currentXp),
    xu: Number(p.wallet?.gold ?? 0),
    gems: p.wallet?.gems ?? 0,
    energy: p.energy,
    energyMax: p.maxEnergy,
    plots: String(p.home?._count.plots ?? 0),
    house: `Cấp ${p.home?.houseLevel ?? 1}`,
    status,
    statusLabel:
      status === "banned"
        ? "Bị khóa"
        : status === "muted"
          ? `Cấm chat tới ${fmt(p.chatMutedUntil!)}`
          : "Hoạt động",
    registeredAt: fmt(p.createdAt),
  };
}

export function toLedger(
  playerName: string,
  tx: {
    id: string;
    playerId: string;
    reason: string;
    createdAt: string;
    entries: {
      currency: string;
      direction: string;
      amount: string;
      balanceAfter: string;
    }[];
  },
): LedgerEntry[] {
  return tx.entries.map((e) => ({
    id: tx.id,
    playerId: tx.playerId,
    playerName,
    type: tx.reason,
    amount: Number(e.amount) * (e.direction === "DEBIT" ? -1 : 1),
    currency: currencyLabel(e.currency),
    balanceAfter: Number(e.balanceAfter),
    reason: tx.reason,
    time: fmt(tx.createdAt),
  }));
}

export function toAudit(l: {
  id: string;
  actorType: string;
  actorId: string | null;
  action: string;
  targetType: string | null;
  targetId: string | null;
  reason: string | null;
  before: unknown;
  after: unknown;
  createdAt: string;
}): AuditLogEntry {
  return {
    id: l.id,
    time: fmt(l.createdAt),
    actor: l.actorId ?? l.actorType,
    role: l.actorType,
    module: (l.action.split(".")[0] ?? "").toUpperCase(),
    action: l.action,
    target: [l.targetType, l.targetId].filter(Boolean).join(" "),
    scope: "Production",
    ip: "—",
    reason: l.reason ?? "",
    beforeData: l.before,
    afterData: l.after,
    diff: [
      l.before !== undefined && l.before !== null
        ? `Trước: ${formatHumanValue(l.before)}`
        : "",
      l.after !== undefined && l.after !== null
        ? `Sau: ${formatHumanValue(l.after)}`
        : "",
    ]
      .filter(Boolean)
      .join(" · "),
  };
}

export function toGiftcode(g: {
  id: string;
  code: string;
  rewards: {
    xu?: number;
    items?: { code: string; name: string; quantity: number }[];
  };
  maxUses: number | null;
  used: number;
  startsAt: string | null;
  endsAt: string | null;
  disabled: boolean;
}): GiftcodeItem {
  const expired = !!g.endsAt && new Date(g.endsAt) <= new Date();
  const scheduled = !!g.startsAt && new Date(g.startsAt) > new Date();
  return {
    id: g.id,
    code: g.code,
    kind: "event",
    kindLabel: "Sự kiện",
    xuReward: g.rewards.xu ?? 0,
    items: (g.rewards.items ?? []).map((i) => ({
      name: i.name,
      quantity: i.quantity,
    })),
    usedCount: g.used,
    maxUses: g.maxUses ?? 0,
    expiresAt: g.endsAt
      ? new Date(g.endsAt).toLocaleDateString("vi-VN")
      : "Không hạn",
    status: g.disabled
      ? "disabled"
      : expired
        ? "expired"
        : scheduled
          ? "scheduled"
          : "active",
  };
}
