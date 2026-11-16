"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { AdminShell } from "../../components/AdminShell";
import { useAdminStore } from "../../lib/admin-store";
import {
  Button,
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
import { PlayerInventoryGrid, InventoryItem } from "./components/PlayerInventoryGrid";
import { adminApi } from "../../lib/admin-api";
import { PlayerPenaltyModal } from "./components/PlayerPenaltyModal";

interface PlayerDetail { id: string; inventoryItems: { storageType: string; slotIndex: number; quantity: number; itemDefinition: { name: string } }[] }

export default function PlayersPage() {
  const { players, ledger, loadLedger, updatePlayerStatus } = useAdminStore();
  const [detail, setDetail] = useState<PlayerDetail | null>(null);
  const [detailError, setDetailError] = useState("");
  const [selectedPlayerId, setSelectedPlayerId] = useState<string>("");
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [activeTab, setActiveTab] = useState<"overview" | "inventory" | "ledger" | "activity">("overview");

  // State Modal kỷ luật
  const [modalMode, setModalMode] = useState<"mute" | "ban" | "unban" | null>(null);
  const [penaltyDuration, setPenaltyDuration] = useState("24 giờ");
  const [penaltyReason, setPenaltyReason] = useState("");

  const filteredPlayers = players.filter((p) => {
    const q = searchQuery.toLowerCase();
    const matchesSearch = p.name.toLowerCase().includes(q) || p.id.toLowerCase().includes(q) || p.email.toLowerCase().includes(q);
    const matchesStatus = statusFilter === "all" || p.status === statusFilter;
    return matchesSearch && matchesStatus;
  });

  const selectedPlayer = players.find((p) => p.id === selectedPlayerId) || players[0];

  useEffect(() => {
    if (!selectedPlayer?.id) return;
    let active = true;
    setDetail(null);
    setDetailError("");
    useAdminStore.setState({ ledger: [] });
    adminApi<PlayerDetail>(`players/${selectedPlayer.id}`)
      .then((value) => { if (active) setDetail(value); })
      .catch((error: Error) => { if (active) setDetailError(error.message); });
    loadLedger(selectedPlayer.id).catch((error: Error) => { if (active) setDetailError(error.message); });
    return () => { active = false; };
  }, [selectedPlayer?.id, loadLedger]);

  const inventory: InventoryItem[] = detail && detail.id === selectedPlayer?.id
    ? detail.inventoryItems.filter((item) => item.storageType === "INVENTORY").map((item) => ({ name: item.itemDefinition.name, qty: item.quantity, icon: "📦", slotIndex: item.slotIndex }))
    : [];

  const handlePenaltySubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPlayer) return;
    if (modalMode === "unban") {
      updatePlayerStatus(selectedPlayer.id, "active", penaltyReason || "Mở khóa trước hạn");
    } else if (modalMode === "mute") {
      updatePlayerStatus(selectedPlayer.id, "muted", penaltyReason || "Vi phạm quy tắc chat", penaltyDuration);
    } else if (modalMode === "ban") {
      updatePlayerStatus(selectedPlayer.id, "banned", penaltyReason || "Vi phạm điều khoản", penaltyDuration);
    }
    setModalMode(null);
    setPenaltyReason("");
  };

  return (
    <AdminShell>
      <div style={{ display: "flex", flexDirection: "column", gap: "20px" }}>
        {/* Header chuẩn hóa */}
        <PageHeader
          title="Người chơi"
          description="Tra cứu account, tiến trình, ví và lịch sử. 1 Account : 1 Player : 1 Character (ADR-004 & ADR-005)."
        />

        <div style={{ display: "flex", flexWrap: "wrap", gap: "16px", alignItems: "flex-start" }}>
          {/* Cột trái: Bộ lọc & Danh sách người chơi */}
          <section
            style={{
              flex: "1 1 340px",
              minWidth: 0,
              backgroundColor: "#FFFFFF",
              border: "1px solid #E3E6E1",
              borderRadius: "12px",
              overflow: "hidden",
            }}
          >
            <div className="p-4 border-b border-[#E3E6E1] flex flex-col gap-2.5">
              <Input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Tên, Player ID, email…"
                className="h-11"
              />
              <Select value={statusFilter} onValueChange={setStatusFilter}>
                <SelectTrigger className="h-[38px] text-[13px]">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Mọi trạng thái ({players.length})</SelectItem>
                  <SelectItem value="active">Đang hoạt động</SelectItem>
                  <SelectItem value="muted">Đang cấm chat (Mute)</SelectItem>
                  <SelectItem value="banned">Bị khóa (Banned)</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <ul style={{ listStyle: "none", margin: 0, padding: 0, maxHeight: "560px", overflowY: "auto" }}>
              {filteredPlayers.map((p) => {
                const isSelected = p.id === selectedPlayer?.id;
                return (
                  <li
                    key={p.id}
                    onClick={() => setSelectedPlayerId(p.id)}
                    style={{
                      padding: "14px 16px",
                      borderBottom: "1px solid #EEF1EC",
                      backgroundColor: isSelected ? "#F0F6F2" : "#FFFFFF",
                      borderLeft: isSelected ? "3px solid #1E6B47" : "3px solid transparent",
                      cursor: "pointer",
                      display: "flex",
                      alignItems: "center",
                      gap: "12px",
                    }}
                  >
                    <div
                      style={{
                        width: "40px",
                        height: "40px",
                        borderRadius: "50%",
                        backgroundColor: "#E5F1EA",
                        color: "#14502F",
                        fontWeight: 700,
                        fontSize: "15px",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        flexShrink: 0,
                      }}
                    >
                      {p.avatar}
                    </div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
                        <span style={{ fontWeight: 600, fontSize: "14px", color: "#161A17" }}>{p.name}</span>
                        <span style={{ fontSize: "12px", color: "#1E6B47", fontWeight: 700 }}>Lv {p.level}</span>
                      </div>
                      <div style={{ fontSize: "12px", color: "#59615A", display: "flex", justifyContent: "space-between", marginTop: "2px" }}>
                        <span style={{ fontFamily: "'JetBrains Mono', monospace" }}>{p.id}</span>
                        <StatusBadge variant={p.status} />
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>

          {/* Cột phải: Chi tiết người chơi & Tabs */}
          {selectedPlayer && (
            <section
              style={{
                flex: "2 1 560px",
                minWidth: 0,
                backgroundColor: "#FFFFFF",
                border: "1px solid #E3E6E1",
                borderRadius: "12px",
              }}
            >
              {/* Header chi tiết */}
              <div
                style={{
                  padding: "20px 24px",
                  borderBottom: "1px solid #E3E6E1",
                  display: "flex",
                  flexWrap: "wrap",
                  gap: "16px",
                  alignItems: "center",
                }}
              >
                <div
                  style={{
                    width: "56px",
                    height: "56px",
                    borderRadius: "50%",
                    backgroundColor: "#E5F1EA",
                    color: "#14502F",
                    fontWeight: 700,
                    fontSize: "20px",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    flexShrink: 0,
                  }}
                >
                  {selectedPlayer.avatar}
                </div>
                <div style={{ flex: "1 1 240px", minWidth: 0 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
                    <h2 style={{ margin: 0, fontSize: "20px", fontWeight: 700 }}>{selectedPlayer.name}</h2>
                    <StatusBadge variant={selectedPlayer.status} />
                    <span style={{ fontSize: "12px", color: "#14502F", display: "inline-flex", alignItems: "center", gap: "5px" }}>
                      <span style={{ width: "8px", height: "8px", borderRadius: "50%", backgroundColor: "#2F8F5F" }} />
                      {selectedPlayer.location}
                    </span>
                  </div>
                  <div style={{ fontSize: "13px", color: "#59615A", marginTop: "4px" }}>
                    <span style={{ fontFamily: "'JetBrains Mono', monospace" }}>{selectedPlayer.id}</span> · {selectedPlayer.email} · Đăng ký {selectedPlayer.registeredAt}
                  </div>
                </div>

                {/* Nút hành động */}
                <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                  <Link
                    href={`/economy?playerId=${selectedPlayer.id}`}
                    style={{
                      height: "38px",
                      padding: "0 14px",
                      border: "1px solid #D3D8D1",
                      borderRadius: "8px",
                      display: "flex",
                      alignItems: "center",
                      fontSize: "13px",
                      fontWeight: 600,
                      color: "#161A17",
                      textDecoration: "none",
                      backgroundColor: "#FFFFFF",
                    }}
                  >
                    Điều chỉnh ví
                  </Link>

                  {selectedPlayer.status !== "active" ? (
                    <Button
                      type="button"
                      variant="secondary"
                      onClick={() => setModalMode("unban")}
                      className="h-[38px] bg-[#E5F1EA] text-[#14502F] hover:bg-[#d5e9dd]"
                    >
                      Mở khóa
                    </Button>
                  ) : (
                    <>
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => setModalMode("mute")}
                        className="h-[38px] bg-[#FDF1E2] text-[#8A4200] border-[#D3D8D1] hover:bg-[#fae5cc] hover:text-[#8A4200]"
                      >
                        Cấm chat
                      </Button>
                      <Button
                        type="button"
                        variant="secondary"
                        onClick={() => setModalMode("ban")}
                        className="h-[38px] bg-[#FDECEA] text-[#B42318] hover:bg-[#fbd5d1]"
                      >
                        Ban
                      </Button>
                    </>
                  )}
                </div>
              </div>

              {/* Tabs chuyển đổi phân vùng */}
              <div style={{ padding: "0 20px" }}>
                <Tabs
                  variant="underline"
                  items={[
                    { id: "overview", label: "Tổng quan" },
                    { id: "inventory", label: "Túi đồ" },
                    { id: "ledger", label: "Ledger" },
                    { id: "activity", label: "Hoạt động & Vi phạm", count: selectedPlayer.penalties.length },
                  ]}
                  activeId={activeTab}
                  onChange={(id) => setActiveTab(id as any)}
                />
              </div>

              {/* Tab Content */}
              <div style={{ padding: "24px" }}>
                {activeTab === "overview" && <PlayerStatsGrid player={selectedPlayer} />}

                {activeTab === "inventory" && (detailError ? <p>{detailError}</p> : detail ? <PlayerInventoryGrid items={inventory} /> : <p>Đang tải túi đồ…</p>)}

                {activeTab === "ledger" && (
                  <div>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "16px" }}>
                      <h3 style={{ margin: 0, fontSize: "16px", fontWeight: 600 }}>Sổ cái giao dịch của {selectedPlayer.name}</h3>
                      <Link href={`/economy?playerId=${selectedPlayer.id}`} style={{ fontSize: "13px", color: "#1E6B47", fontWeight: 600, textDecoration: "none" }}>
                        Mở trong Ví &amp; Ledger →
                      </Link>
                    </div>

                    <Table className="text-[13px]">
                      <TableHeader>
                        <TableRow>
                          <TableHead className="px-0 h-9">Thời gian</TableHead>
                          <TableHead className="px-0 h-9">Loại giao dịch</TableHead>
                          <TableHead className="px-0 h-9">Biến động</TableHead>
                          <TableHead className="px-0 h-9">Số dư sau</TableHead>
                          <TableHead className="px-0 h-9">Diễn giải</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {ledger.filter((entry) => entry.playerId === selectedPlayer.id).map((entry, index) => (
                          <TableRow key={`${entry.id}-${entry.currency}-${index}`}>
                            <TableCell>{entry.time}</TableCell><TableCell>{entry.type}</TableCell>
                            <TableCell>{entry.amount.toLocaleString()} {entry.currency}</TableCell>
                            <TableCell>{entry.balanceAfter.toLocaleString()}</TableCell><TableCell>{entry.reason}</TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                )}

                {activeTab === "activity" && (
                  <div style={{ display: "flex", flexDirection: "column", gap: "20px" }}>
                    <p>Chưa có API lịch sử hoạt động và xử phạt.</p>
                  </div>
                )}
              </div>
            </section>
          )}
        </div>
      </div>

      {/* Modal Kỷ luật tách riêng component */}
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
    </AdminShell>
  );
}
