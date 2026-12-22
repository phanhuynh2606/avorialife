"use client";

import { EmptyList } from "../../components/EmptyList";
import { CodeDetails } from "../../components/CodeDetails";
import { ledgerLabel } from "../../constants/ledger-labels";
import React, { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, MapPin, Search, ShieldOff, Unlock, VolumeX, Wallet } from "lucide-react";
import { AdminShell } from "../../components/AdminShell";
import { useAdminStore, useCan } from "../../lib/admin-store";
import {
  Button,
  Card,
  Input,
  PageHeader,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  StatusBadge,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Tabs,
} from "../../components/ui";
import { PlayerStatsGrid } from "./components/PlayerStatsGrid";
import {
  PlayerInventoryGrid,
  type InventoryItem,
} from "./components/PlayerInventoryGrid";
import { adminApi } from "../../lib/admin-api";
import { PlayerPenaltyModal } from "./components/PlayerPenaltyModal";
import { PlayerResetPasswordModal } from "./components/PlayerResetPasswordModal";
import { cn } from "../../lib/utils";

export interface PlayerDetail {
  id: string;
  xpToNextLevel: number;
  presence: { zoneId: string | null; indoors: boolean } | null;
  home: {
    barns: {
      type: "CHICKEN" | "COW" | "PIG" | "FISH";
      tier: number;
      feedPortions: number;
      _count: { animals: number };
    }[];
  } | null;
  moderationActions: {
    kind: string;
    reason: string;
    until: string | null;
    createdAt: string;
    admin: { email: string } | null;
  }[];
  inventoryItems: {
    storageType: string;
    slotIndex: number;
    quantity: number;
    itemDefinition: { name: string };
  }[];
}

const statusLabels: Record<string, string> = {
  active: "Đang hoạt động",
  muted: "Đang cấm chat",
  banned: "Bị khóa",
};

const MODERATION_LABELS: Record<string, string> = {
  AUTO_MUTE: "Tự động cấm chat",
  MUTE: "Cấm chat",
  UNMUTE: "Gỡ cấm chat",
  BAN: "Khoá tài khoản",
  UNBAN: "Mở khoá tài khoản",
  WARN: "Cảnh cáo",
  DISMISS: "Bỏ qua báo cáo",
};

export default function PlayersPage() {
  const {
    players,
    playersHasMore, loading, accessDenied, loadErrors, playerSearchError,
    playerQuery,
    searchPlayers,
    ledger,
    loadLedger,
    updatePlayerStatus,
  } = useAdminStore();
  const [detail, setDetail] = useState<PlayerDetail | null>(null);
  const [ledgerStatus, setLedgerStatus] = useState("Đang tải…");
  const [detailError, setDetailError] = useState("");
  const [selectedPlayerId, setSelectedPlayerId] = useState<string>("");
  const [searchQuery, setSearchQuery] = useState(playerQuery);
  const [statusFilter, setStatusFilter] = useState("all");
  const [activeTab, setActiveTab] = useState<
    "overview" | "inventory" | "ledger" | "activity"
  >("overview");

  // State Modal kỷ luật
  const [modalMode, setModalMode] = useState<"mute" | "ban" | "unban" | null>(
    null,
  );
  const [penaltyDuration, setPenaltyDuration] = useState("24 giờ");
  const [penaltyReason, setPenaltyReason] = useState("");
  const [resetTarget, setResetTarget] = useState<{ id: string; name: string } | null>(null);
  const canResetPassword = useCan("players.reset_password");
  const canModerate = useCan("players.moderate");
  const canAdjust = useCan("players.adjust");

  // Đồng bộ tham số ?q= từ thanh tìm kiếm toàn cục
  useEffect(() => {
    if (typeof window === "undefined") return;
    const q = new URLSearchParams(window.location.search).get("q");
    if (q) setSearchQuery(q);
  }, []);

  // Tìm phía server (debounce 300 ms) để ra cả người chơi cũ ngoài 50 người mới nhất
  useEffect(() => {
    if (searchQuery === playerQuery) return;
    const t = setTimeout(() => void searchPlayers(searchQuery), 300);
    return () => clearTimeout(t);
  }, [searchQuery, playerQuery, searchPlayers]);

  const filteredPlayers = players.filter(
    (p) => statusFilter === "all" || p.status === statusFilter,
  );

  const selectedPlayer = playerSearchError
    ? undefined
    : (filteredPlayers.find((p) => p.id === selectedPlayerId) ??
      filteredPlayers[0]);

  useEffect(() => {
    if (!selectedPlayer?.id) return;
    let active = true;
    setDetail(null);
    setDetailError("");
    useAdminStore.setState({ ledger: [] });
    adminApi<PlayerDetail>(`players/${selectedPlayer.id}`)
      .then((value) => {
        if (active) setDetail(value);
      })
      .catch((error: Error) => {
        if (active) setDetailError(error.message);
      });
    setLedgerStatus("Đang tải…");
    loadLedger(selectedPlayer.id)
      .then(() => {
        if (active) setLedgerStatus("");
      })
      .catch((error: Error) => {
        if (active) setLedgerStatus("Lỗi tải giao dịch. " + error.message);
      });
    return () => {
      active = false;
    };
  }, [selectedPlayer?.id, loadLedger]);

  const inventory: InventoryItem[] =
    detail && detail.id === selectedPlayer?.id
      ? detail.inventoryItems
          .filter((item) => item.storageType === "INVENTORY")
          .map((item) => ({
            name: item.itemDefinition.name,
            qty: item.quantity,
            slotIndex: item.slotIndex,
          }))
      : [];

  const handlePenaltySubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPlayer) return;
    if (modalMode === "unban") {
      updatePlayerStatus(
        selectedPlayer.id,
        "active",
        penaltyReason || "Mở khóa trước hạn",
      );
    } else if (modalMode === "mute") {
      updatePlayerStatus(
        selectedPlayer.id,
        "muted",
        penaltyReason || "Vi phạm quy tắc chat",
        penaltyDuration,
      );
    } else if (modalMode === "ban") {
      updatePlayerStatus(
        selectedPlayer.id,
        "banned",
        penaltyReason || "Vi phạm điều khoản",
        penaltyDuration,
      );
    }
    setModalMode(null);
    setPenaltyReason("");
  };

  const playerLedger = selectedPlayer
    ? ledger.filter((entry) => entry.playerId === selectedPlayer.id)
    : [];

  return (
    <AdminShell>
      <div className="flex flex-1 flex-col gap-6">
        <PageHeader
          title="Người chơi"
          description="Tra cứu hồ sơ tài khoản, tiến trình nông trại, ví tiền và lịch sử sổ cái."
        />

        <div className="grid flex-1 grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
          {/* Cột trái: Bộ lọc & Danh sách người chơi */}
          <Card className="lg:col-span-4 flex flex-col overflow-hidden lg:sticky lg:top-[5.5rem] lg:max-h-[calc(100dvh-7.5rem)]">
            <div className="p-4 shrink-0 border-b border-border space-y-2.5 bg-muted/20">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Tên, mã người chơi, email…"
                  className="h-9 pl-9"
                />
              </div>
              <Select value={statusFilter} onValueChange={setStatusFilter}>
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">
                    Mọi trạng thái ({players.length}
                    {playersHasMore ? "+" : ""})
                  </SelectItem>
                  {Object.entries(statusLabels).map(([status, label]) => (
                    <SelectItem key={status} value={status}>{label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <ul className="flex-1 divide-y divide-border/70 overflow-y-auto">
              {filteredPlayers.length === 0 || playerSearchError ? (
                <li className="p-8 text-center text-sm text-muted-foreground">
                  <EmptyList
                    denied={accessDenied.includes("Người chơi")}
                    loading={loading || (!playerSearchError && searchQuery !== playerQuery)}
                    error={playerSearchError || (loadErrors.includes("Người chơi") ? "Không tải được người chơi." : undefined)}
                    filters={[searchQuery, statusLabels[statusFilter]].filter(Boolean).join(" · ")}
                    clear={() => {
                      setStatusFilter("all");
                      setSearchQuery("");
                      if (!playerQuery) void searchPlayers("");
                    }}
                  />
                </li>
              ) : (
                filteredPlayers.map((p) => {
                  const isSelected = p.id === selectedPlayer?.id;
                  return (
                    <li
                      key={p.id}
                      onClick={() => setSelectedPlayerId(p.id)}
                      className={cn(
                        "flex items-center gap-3 px-4 py-3.5 cursor-pointer transition-colors border-l-2",
                        isSelected
                          ? "bg-primary/10 border-l-primary"
                          : "border-l-transparent hover:bg-muted/40",
                      )}
                    >
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary/15 border border-primary/25 text-sm font-bold text-primary">
                        {p.avatar}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-baseline justify-between gap-2">
                          <span className="truncate text-sm font-semibold text-foreground">
                            {p.name}
                          </span>
                          <span className="shrink-0 font-mono text-xs font-semibold text-primary tabular-nums">
                            Lv {p.level}
                          </span>
                        </div>
                        <div className="mt-1 flex items-center justify-between gap-2">
                          <span className="truncate font-mono text-xs text-muted-foreground">
                            {p.id.slice(0, 8)}…
                          </span>
                          <StatusBadge variant={p.status} />
                        </div>
                      </div>
                    </li>
                  );
                })
              )}
              {!playerSearchError && playersHasMore && (
                <li className="p-3 text-center">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => void searchPlayers(playerQuery, true)}
                  >
                    Tải thêm
                  </Button>
                </li>
              )}
            </ul>
          </Card>

          {/* Cột phải: Chi tiết người chơi & Tabs */}
          {selectedPlayer && (
            <Card className="lg:col-span-8 flex flex-col overflow-hidden">
              {/* Header chi tiết */}
              <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border p-5 sm:p-6">
                <div className="flex items-center gap-4 min-w-0">
                  <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-primary/15 border border-primary/25 text-lg font-bold text-primary">
                    {selectedPlayer.avatar}
                  </div>
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-xl font-bold tracking-tight text-foreground">
                        {selectedPlayer.name}
                      </h2>
                      <StatusBadge variant={selectedPlayer.status} />
                      <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-2 py-0.5 text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                        <MapPin className="h-3 w-3" />
                        {detail?.id !== selectedPlayer.id
                          ? detailError
                            ? "Không tải được vị trí"
                            : "…"
                          : detail.presence
                            ? `Trực tuyến · ${detail.presence.indoors ? "trong nhà" : (detail.presence.zoneId ?? "ngoài phố")}`
                            : "Không ở ngoài phố hoặc đã ngoại tuyến"}
                      </span>
                    </div>
                    <CodeDetails title="Mã người chơi" code={selectedPlayer.id} />
                    <p className="text-xs text-muted-foreground truncate">
                      {selectedPlayer.email} · Đăng ký{" "}
                      {selectedPlayer.registeredAt}
                    </p>
                  </div>
                </div>

                {/* Nút hành động */}
                <div className="flex flex-wrap items-center gap-2">
                  {canResetPassword && (
                    <Button type="button" variant="outline" size="sm" onClick={() => setResetTarget(selectedPlayer)}>
                      Đặt lại mật khẩu
                    </Button>
                  )}
                  {canAdjust && (
                    <Button asChild variant="outline" size="sm">
                      <Link href={`/economy?playerId=${selectedPlayer.id}`}>
                        <Wallet className="h-3.5 w-3.5" />
                        Điều chỉnh ví
                      </Link>
                    </Button>
                  )}

                  {!canModerate ? null : selectedPlayer.status !== "active" ? (
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => setModalMode("unban")}
                    >
                      <Unlock className="h-3.5 w-3.5" />
                      Mở khóa
                    </Button>
                  ) : (
                    <>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => setModalMode("mute")}
                        className="border-amber-500/35 bg-amber-500/10 text-amber-700 dark:text-amber-400 hover:bg-amber-500/20"
                      >
                        <VolumeX className="h-3.5 w-3.5" />
                        Cấm chat
                      </Button>
                      <Button
                        type="button"
                        variant="destructive"
                        size="sm"
                        onClick={() => setModalMode("ban")}
                      >
                        <ShieldOff className="h-3.5 w-3.5" />
                        Ban
                      </Button>
                    </>
                  )}
                </div>
              </div>

              {/* Tabs chuyển đổi phân vùng */}
              <div className="px-5 border-b border-border/60">
                <Tabs
                  variant="underline"
                  items={[
                    { id: "overview", label: "Tổng quan" },
                    { id: "inventory", label: "Túi đồ" },
                    { id: "ledger", label: "Sổ giao dịch" },
                    {
                      id: "activity",
                      label: "Hoạt động & Vi phạm",
                      count:
                        detail?.id === selectedPlayer.id
                          ? detail.moderationActions.length
                          : 0,
                    },
                  ]}
                  activeId={activeTab}
                  onChange={(id) =>
                    setActiveTab(
                      id as "overview" | "inventory" | "ledger" | "activity",
                    )
                  }
                />
              </div>

              {/* Tab Content */}
              <div className="p-5 sm:p-6">
                {activeTab === "overview" && (
                  <PlayerStatsGrid
                    player={selectedPlayer}
                    detail={detail?.id === selectedPlayer.id ? detail : null}
                    error={detailError}
                  />
                )}

                {activeTab === "inventory" &&
                  (detailError ? (
                    <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-4 text-sm text-rose-500">
                      {detailError}
                    </div>
                  ) : detail ? (
                    <PlayerInventoryGrid items={inventory} />
                  ) : (
                    <p className="text-sm text-muted-foreground py-6 text-center">
                      Đang tải túi đồ…
                    </p>
                  ))}

                {activeTab === "ledger" && (
                  <div className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="text-sm font-semibold text-foreground">
                        Sổ cái giao dịch của {selectedPlayer.name}
                      </h3>
                      <Link
                        href={`/economy?playerId=${selectedPlayer.id}`}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
                      >
                        Mở trong Ví và sổ giao dịch
                        <ArrowUpRight className="h-3.5 w-3.5" />
                      </Link>
                    </div>

                    <div className="rounded-lg border border-border overflow-hidden">
                      <Table className="text-[13px]">
                        <TableHeader>
                          <TableRow>
                            <TableHead>Thời gian</TableHead>
                            <TableHead>Loại giao dịch</TableHead>
                            <TableHead>Biến động</TableHead>
                            <TableHead>Số dư sau</TableHead>
                            <TableHead>Chi tiết</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {playerLedger.length === 0 ? (
                            <TableRow>
                              <TableCell
                                colSpan={5}
                                className="py-8 text-center text-muted-foreground"
                              >
                                {ledgerStatus || "Chưa có dữ liệu."}
                              </TableCell>
                            </TableRow>
                          ) : (
                            playerLedger.map((entry, index) => (
                              <TableRow
                                key={`${entry.id}-${entry.currency}-${index}`}
                              >
                                <TableCell className="font-mono text-xs text-muted-foreground tabular-nums">
                                  {entry.time}
                                </TableCell>
                                <TableCell>
                                  <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-[11px] font-medium">
                                    {ledgerLabel(entry.type)}
                                  </span>
                                </TableCell>
                                <TableCell
                                  className={cn(
                                    "font-mono font-semibold tabular-nums",
                                    entry.amount >= 0
                                      ? "text-emerald-600 dark:text-emerald-400"
                                      : "text-rose-600 dark:text-rose-400",
                                  )}
                                >
                                  {entry.amount >= 0 ? "+" : ""}
                                  {entry.amount.toLocaleString()}{" "}
                                  {entry.currency}
                                </TableCell>
                                <TableCell className="font-mono tabular-nums">
                                  {entry.balanceAfter.toLocaleString()}
                                </TableCell>
                                <TableCell className="text-muted-foreground">
                                  <CodeDetails title="Mã giao dịch" code={entry.id} /><CodeDetails title="Mã loại" code={entry.type} />
                                </TableCell>
                              </TableRow>
                            ))
                          )}
                        </TableBody>
                      </Table>
                    </div>
                  </div>
                )}

                {activeTab === "activity" &&
                  (detail?.id !== selectedPlayer.id ? (
                    <p
                      role={detailError ? "alert" : "status"}
                      className={cn(
                        "p-8 text-center text-sm",
                        detailError ? "text-rose-500" : "text-muted-foreground",
                      )}
                    >
                      {detailError
                        ? `Không tải được lịch sử xử phạt: ${detailError}`
                        : "Đang tải lịch sử xử phạt…"}
                    </p>
                  ) : detail.moderationActions.length === 0 ? (
                    <p className="rounded-xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
                      Người chơi chưa bị xử phạt lần nào.
                    </p>
                  ) : (
                    <ul className="divide-y divide-border rounded-xl border border-border">
                      {detail.moderationActions.map((a) => (
                        <li key={a.createdAt + a.kind} className="space-y-0.5 px-4 py-3 text-sm">
                          <div className="font-semibold text-foreground">
                            {MODERATION_LABELS[a.kind] ?? a.kind}
                            {a.until &&
                              ` · tới ${new Date(a.until).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })}`}
                          </div>
                          <div className="text-muted-foreground">{a.reason}</div>
                          <div className="text-xs text-muted-foreground">
                            {new Date(a.createdAt).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })}{" "}
                            · {a.admin?.email ?? "Hệ thống"}
                          </div>
                        </li>
                      ))}
                    </ul>
                  ))}
              </div>
            </Card>
          )}
        </div>
      </div>

      <PlayerPenaltyModal
        isOpen={!!modalMode}
        onClose={() => setModalMode(null)}
        player={selectedPlayer || null}
        mode={modalMode}
        duration={penaltyDuration}
        onDurationChange={setPenaltyDuration}
        reason={penaltyReason}
        onReasonChange={setPenaltyReason}
        onSubmit={handlePenaltySubmit}
      />
      {canResetPassword && resetTarget && (
        <PlayerResetPasswordModal
          player={resetTarget}
          onClose={() => setResetTarget(null)}
        />
      )}
    </AdminShell>
  );
}
