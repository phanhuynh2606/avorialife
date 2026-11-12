"use client";

import React, { useState } from "react";
import Link from "next/link";
import { AdminShell } from "../../components/AdminShell";
import { useAdminStore } from "../../lib/admin-store";
import { PageHeader, Tabs, StatusBadge } from "../../components/ui";
import { PlayerStatsGrid } from "./components/PlayerStatsGrid";
import { PlayerInventoryGrid, InventoryItem } from "./components/PlayerInventoryGrid";
import { PlayerPenaltyModal } from "./components/PlayerPenaltyModal";

// 35 ô túi đồ mẫu theo Board 03
const INVENTORY_MOCK: InventoryItem[] = [
  { name: "Lúa Mì", qty: 99, icon: "🌾" },
  { name: "Lúa Mì", qty: 42, icon: "🌾" },
  { name: "Bắp Ngô", qty: 37, icon: "🌽" },
  { name: "Cà Rốt", qty: 24, icon: "🥕" },
  { name: "Cà Chua", qty: 18, icon: "🍅" },
  { name: "Dâu Tây", qty: 9, icon: "🍓" },
  { name: "Trứng gà", qty: 14, icon: "🥚" },
  { name: "Sữa tươi", qty: 6, icon: "🥛" },
  { name: "Thịt Ba Chỉ", qty: 3, icon: "🥓" },
  { name: "Cám gà", qty: 20, icon: "🌾" },
  { name: "Cỏ khô", qty: 10, icon: "🌿" },
  { name: "Hạt Dâu Tây", qty: 6, icon: "🌱" },
  { name: "Hạt Cà Chua", qty: 12, icon: "🌱" },
  { name: "Vắc-xin Cúm", qty: 2, icon: "💉" },
];

const ACTIVITY_MOCK = [
  { time: "Hôm nay 11:20", text: "Thu hoạch 6 bình sữa tươi từ chuồng bò cấp 1" },
  { time: "Hôm nay 09:30", text: "Hoàn thành nhiệm vụ hằng ngày: Trồng 10 cây rau" },
  { time: "Hôm nay 08:15", text: "Di chuyển vào Quảng trường trung tâm (Kênh 1)" },
  { time: "Hôm qua 21:00", text: "Đăng nhập từ trình duyệt Chrome (macOS, IP 14.241.12.89)" },
  { time: "Hôm qua 18:00", text: "Nâng cấp nhà chính lên Cấp 2 (-2.500 Xu)" },
];

export default function PlayersPage() {
  const { players, updatePlayerStatus } = useAdminStore();
  const [selectedPlayerId, setSelectedPlayerId] = useState<string>("P-10231");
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
            <div style={{ padding: "16px", borderBottom: "1px solid #E3E6E1", display: "flex", flexDirection: "column", gap: "10px" }}>
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Tên, Player ID, email…"
                style={{
                  height: "44px",
                  border: "1px solid #D3D8D1",
                  borderRadius: "8px",
                  padding: "0 12px",
                  fontSize: "14px",
                  width: "100%",
                }}
              />
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                style={{
                  height: "38px",
                  border: "1px solid #D3D8D1",
                  borderRadius: "8px",
                  padding: "0 10px",
                  fontSize: "13px",
                  backgroundColor: "#FFFFFF",
                }}
              >
                <option value="all">Mọi trạng thái ({players.length})</option>
                <option value="active">Đang hoạt động</option>
                <option value="muted">Đang cấm chat (Mute)</option>
                <option value="banned">Bị khóa (Banned)</option>
              </select>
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
                    <button
                      type="button"
                      onClick={() => setModalMode("unban")}
                      style={{
                        height: "38px",
                        padding: "0 14px",
                        borderRadius: "8px",
                        fontSize: "13px",
                        fontWeight: 600,
                        color: "#14502F",
                        backgroundColor: "#E5F1EA",
                        border: "none",
                        cursor: "pointer",
                      }}
                    >
                      Mở khóa
                    </button>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => setModalMode("mute")}
                        style={{
                          height: "38px",
                          padding: "0 14px",
                          border: "1px solid #D3D8D1",
                          borderRadius: "8px",
                          fontSize: "13px",
                          fontWeight: 600,
                          color: "#8A4200",
                          backgroundColor: "#FDF1E2",
                          cursor: "pointer",
                        }}
                      >
                        Cấm chat
                      </button>
                      <button
                        type="button"
                        onClick={() => setModalMode("ban")}
                        style={{
                          height: "38px",
                          padding: "0 14px",
                          borderRadius: "8px",
                          fontSize: "13px",
                          fontWeight: 600,
                          color: "#B42318",
                          backgroundColor: "#FDECEA",
                          border: "none",
                          cursor: "pointer",
                        }}
                      >
                        Ban
                      </button>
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
                    { id: "inventory", label: "Túi đồ (14/35)" },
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

                {activeTab === "inventory" && <PlayerInventoryGrid items={INVENTORY_MOCK} />}

                {activeTab === "ledger" && (
                  <div>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "16px" }}>
                      <h3 style={{ margin: 0, fontSize: "16px", fontWeight: 600 }}>Sổ cái giao dịch của {selectedPlayer.name}</h3>
                      <Link href={`/economy?playerId=${selectedPlayer.id}`} style={{ fontSize: "13px", color: "#1E6B47", fontWeight: 600, textDecoration: "none" }}>
                        Mở trong Ví &amp; Ledger →
                      </Link>
                    </div>

                    <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "13px" }}>
                      <thead>
                        <tr style={{ borderBottom: "1px solid #E3E6E1", color: "#59615A", textAlign: "left" }}>
                          <th style={{ padding: "8px 0" }}>Thời gian</th>
                          <th style={{ padding: "8px 0" }}>Loại giao dịch</th>
                          <th style={{ padding: "8px 0" }}>Biến động</th>
                          <th style={{ padding: "8px 0" }}>Số dư sau</th>
                          <th style={{ padding: "8px 0" }}>Diễn giải</th>
                        </tr>
                      </thead>
                      <tbody>
                        <tr style={{ borderBottom: "1px solid #EEF1EC" }}>
                          <td style={{ padding: "10px 0", color: "#59615A" }}>12/11 11:20</td>
                          <td style={{ padding: "10px 0", fontWeight: 600 }}>LIVESTOCK_HARVEST</td>
                          <td style={{ padding: "10px 0", color: "#14502F", fontWeight: 700 }}>+180 Xu</td>
                          <td style={{ padding: "10px 0", fontFamily: "'JetBrains Mono', monospace" }}>{selectedPlayer.xu.toLocaleString()}</td>
                          <td style={{ padding: "10px 0", color: "#59615A" }}>Thu hoạch 6 bình sữa bò</td>
                        </tr>
                        <tr style={{ borderBottom: "1px solid #EEF1EC" }}>
                          <td style={{ padding: "10px 0", color: "#59615A" }}>12/11 09:30</td>
                          <td style={{ padding: "10px 0", fontWeight: 600 }}>QUEST_REWARD</td>
                          <td style={{ padding: "10px 0", color: "#14502F", fontWeight: 700 }}>+200 Xu</td>
                          <td style={{ padding: "10px 0", fontFamily: "'JetBrains Mono', monospace" }}>{(selectedPlayer.xu - 180).toLocaleString()}</td>
                          <td style={{ padding: "10px 0", color: "#59615A" }}>Nhiệm vụ ngày</td>
                        </tr>
                        <tr>
                          <td style={{ padding: "10px 0", color: "#59615A" }}>11/11 18:00</td>
                          <td style={{ padding: "10px 0", fontWeight: 600 }}>HOUSE_UPGRADE</td>
                          <td style={{ padding: "10px 0", color: "#B42318", fontWeight: 700 }}>-2.500 Xu</td>
                          <td style={{ padding: "10px 0", fontFamily: "'JetBrains Mono', monospace" }}>{(selectedPlayer.xu - 380).toLocaleString()}</td>
                          <td style={{ padding: "10px 0", color: "#59615A" }}>Nâng cấp nhà Cấp 2</td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                )}

                {activeTab === "activity" && (
                  <div style={{ display: "flex", flexDirection: "column", gap: "20px" }}>
                    <div>
                      <h3 style={{ margin: "0 0 12px", fontSize: "15px", fontWeight: 600 }}>Lịch sử hoạt động gần đây</h3>
                      <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
                        {ACTIVITY_MOCK.map((act, i) => (
                          <div
                            key={i}
                            style={{
                              padding: "12px 14px",
                              backgroundColor: "#F6F7F5",
                              borderRadius: "8px",
                              display: "flex",
                              justifyContent: "space-between",
                              alignItems: "center",
                              fontSize: "13px",
                            }}
                          >
                            <span style={{ color: "#161A17" }}>{act.text}</span>
                            <span style={{ color: "#8A9A8F", fontSize: "12px" }}>{act.time}</span>
                          </div>
                        ))}
                      </div>
                    </div>

                    <div>
                      <h3 style={{ margin: "0 0 12px", fontSize: "15px", fontWeight: 600 }}>Lịch sử xử phạt ({selectedPlayer.penalties.length})</h3>
                      {selectedPlayer.penalties.length === 0 ? (
                        <div style={{ color: "#59615A", fontSize: "13px", padding: "16px 0", textAlign: "center", backgroundColor: "#F6F7F5", borderRadius: "8px" }}>
                          Người chơi chưa có vi phạm hoặc án phạt nào.
                        </div>
                      ) : (
                        <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
                          {selectedPlayer.penalties.map((pen, idx) => (
                            <div
                              key={idx}
                              style={{
                                padding: "14px",
                                backgroundColor: "#FDECEA",
                                borderRadius: "8px",
                                borderLeft: "4px solid #B42318",
                              }}
                            >
                              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                                <span style={{ fontWeight: 600, fontSize: "14px", color: "#B42318" }}>{pen.type}</span>
                                <span style={{ fontSize: "12px", color: "#59615A" }}>{pen.time}</span>
                              </div>
                              <div style={{ fontSize: "13px", color: "#3F4741", marginTop: "4px" }}>
                                Lý do: {pen.reason}
                              </div>
                              <div style={{ fontSize: "12px", color: "#8A9A8F", marginTop: "6px" }}>
                                Thời hạn: {pen.duration} · Người xử lý: {pen.actor}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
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
