"use client";

import React, { useState } from "react";
import Link from "next/link";
import { AdminShell } from "../../components/AdminShell";
import { useAdminStore } from "../../lib/admin-store";
import { PageHeader, Tabs } from "../../components/ui";
import { Check, Send, AlertCircle, Coins, ExternalLink } from "lucide-react";

export default function SupportPage() {
  const { tickets, replyTicket, resolveTicketWithCompensation } = useAdminStore();
  const [selectedTicketId, setSelectedTicketId] = useState<string>("TK-8812");
  const [categoryFilter, setCategoryFilter] = useState<string>("all");
  const [replyText, setReplyText] = useState("");
  const [compensationAmount, setCompensationAmount] = useState<number>(1800);
  const [showCompModal, setShowCompModal] = useState(false);

  const filteredTickets = tickets.filter((t) => {
    if (categoryFilter === "all") return true;
    return t.category === categoryFilter;
  });

  const selectedTicket = tickets.find((t) => t.id === selectedTicketId) || tickets[0];

  const quickMacros = [
    "Hệ thống đã kiểm tra và hoàn trả Xu vào ví của bạn. Vui lòng kiểm tra lại số dư.",
    "Lệnh mute chat của bạn được áp dụng tự động do gửi tin nhắn quá nhanh. Mong bạn chú ý quy định trò chuyện.",
    "Đội ngũ kỹ thuật đã xác nhận lỗi va chạm cổng chuyển cảnh và đưa bạn về điểm hồi sinh an toàn.",
    "Cảm ơn bạn đã đóng góp ý kiến để hoàn thiện thế giới Avoria Life!",
  ];

  const handleSendReply = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTicket || !replyText.trim()) return;
    replyTicket(selectedTicket.id, replyText.trim());
    setReplyText("");
  };

  const handleConfirmCompensation = () => {
    if (!selectedTicket || compensationAmount <= 0) return;
    resolveTicketWithCompensation(selectedTicket.id, compensationAmount);
    setShowCompModal(false);
  };

  return (
    <AdminShell>
      <div style={{ display: "flex", flexDirection: "column", gap: "20px" }}>
        {/* Header & Tabs */}
        <PageHeader
          title="Hỗ trợ người chơi (CSKH)"
          description="Tiếp nhận khiếu nại, đối soát dữ kiện hệ thống tự động và giải quyết bồi hoàn."
        >
          <Tabs
            items={[
              { id: "all", label: "Tất cả loại" },
              { id: "lost_item", label: "Mất đồ / tiền" },
              { id: "bug", label: "Lỗi kỹ thuật" },
              { id: "account", label: "Tài khoản" },
              { id: "feedback", label: "Góp ý" },
            ]}
            activeId={categoryFilter}
            onChange={(id) => setCategoryFilter(id)}
          />
        </PageHeader>

        {/* 2-Column Support Layout */}
        <div style={{ display: "flex", flexWrap: "wrap", gap: "16px", alignItems: "flex-start" }}>
          {/* Left: Ticket List */}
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
            <div style={{ padding: "14px 16px", borderBottom: "1px solid #E3E6E1", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <h2 style={{ margin: 0, fontSize: "14px", fontWeight: 600 }}>Ticket mở ({filteredTickets.length})</h2>
              <span style={{ fontSize: "12px", color: "#14502F", backgroundColor: "#E5F1EA", padding: "2px 8px", borderRadius: "4px", fontWeight: 600 }}>
                SLA &lt; 2h
              </span>
            </div>

            <ul style={{ listStyle: "none", margin: 0, padding: 0 }}>
              {filteredTickets.map((t) => {
                const isSelected = t.id === selectedTicket?.id;
                return (
                  <li
                    key={t.id}
                    onClick={() => setSelectedTicketId(t.id)}
                    style={{
                      padding: "14px 16px",
                      borderBottom: "1px solid #EEF1EC",
                      backgroundColor: isSelected ? "#F0F6F2" : "#FFFFFF",
                      borderLeft: isSelected ? "3px solid #1E6B47" : "3px solid transparent",
                      cursor: "pointer",
                    }}
                  >
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                      <span style={{ fontSize: "12px", fontFamily: "'JetBrains Mono', monospace", fontWeight: 600, color: "#1E6B47" }}>
                        {t.id} · {t.playerName}
                      </span>
                      <span style={{ fontSize: "11px", color: "#8A9A8F" }}>{t.createdAt}</span>
                    </div>
                    <div style={{ fontSize: "14px", fontWeight: 600, color: "#161A17", margin: "4px 0", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {t.title}
                    </div>
                    <div style={{ display: "flex", gap: "6px", alignItems: "center", marginTop: "6px" }}>
                      <span style={{ fontSize: "11px", backgroundColor: "#F6F7F5", color: "#59615A", padding: "2px 6px", borderRadius: "4px" }}>
                        {t.categoryLabel}
                      </span>
                      <span
                        style={{
                          fontSize: "11px",
                          fontWeight: 600,
                          padding: "2px 6px",
                          borderRadius: "4px",
                          backgroundColor: t.status === "new" ? "#FDECEA" : t.status === "investigating" ? "#FDF1E2" : "#E5F1EA",
                          color: t.status === "new" ? "#B42318" : t.status === "investigating" ? "#8A4200" : "#14502F",
                        }}
                      >
                        {t.status === "new" ? "Mới gửi" : t.status === "investigating" ? "Đang điều tra" : "Đã xử lý"}
                      </span>
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>

          {/* Right: Ticket Detail and Resolution */}
          {selectedTicket && (
            <section
              style={{
                flex: "2 1 560px",
                minWidth: 0,
                backgroundColor: "#FFFFFF",
                border: "1px solid #E3E6E1",
                borderRadius: "12px",
                display: "flex",
                flexDirection: "column",
              }}
            >
              {/* Ticket Header */}
              <div style={{ padding: "20px 24px", borderBottom: "1px solid #E3E6E1", display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "12px" }}>
                <div>
                  <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                    <span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: "14px", fontWeight: 700, color: "#1E6B47" }}>
                      {selectedTicket.id}
                    </span>
                    <span style={{ fontSize: "12px", color: "#59615A" }}>· Gửi lúc {selectedTicket.createdAt}</span>
                  </div>
                  <h2 style={{ margin: "6px 0 0", fontSize: "18px", fontWeight: 700 }}>
                    {selectedTicket.title}
                  </h2>
                </div>

                <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                  <Link
                    href={`/players?q=${selectedTicket.playerId}`}
                    style={{
                      height: "36px",
                      padding: "0 12px",
                      border: "1px solid #D3D8D1",
                      borderRadius: "6px",
                      display: "flex",
                      alignItems: "center",
                      gap: "6px",
                      fontSize: "13px",
                      fontWeight: 600,
                      color: "#161A17",
                      textDecoration: "none",
                      backgroundColor: "#FFFFFF",
                    }}
                  >
                    <span>Hồ sơ {selectedTicket.playerName} ({selectedTicket.playerId})</span>
                    <ExternalLink width={13} height={13} />
                  </Link>
                </div>
              </div>

              {/* Player Complaint Content */}
              <div style={{ padding: "20px 24px", borderBottom: "1px solid #E3E6E1", backgroundColor: "#FAFAF9" }}>
                <div style={{ fontSize: "12px", fontWeight: 600, color: "#59615A", textTransform: "uppercase", letterSpacing: "0.05em", marginBottom: "8px" }}>
                  Nội dung phản ánh từ người chơi:
                </div>
                <div style={{ fontSize: "14px", lineHeight: "1.6", color: "#161A17" }}>
                  {selectedTicket.content}
                </div>
              </div>

              {/* Automated System Facts (Audit & Telemetry) */}
              <div style={{ padding: "20px 24px", borderBottom: "1px solid #E3E6E1" }}>
                <div style={{ display: "flex", alignItems: "center", gap: "6px", fontSize: "13px", fontWeight: 700, color: "#14502F", marginBottom: "12px" }}>
                  <AlertCircle width={16} height={16} />
                  Dữ kiện hệ thống tìm được (Telemetry &amp; Audit Logs):
                </div>

                <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                  {selectedTicket.systemFacts.map((fact, idx) => (
                    <div
                      key={idx}
                      style={{
                        padding: "10px 14px",
                        backgroundColor: "#F6F7F5",
                        borderRadius: "6px",
                        fontSize: "13px",
                        display: "flex",
                        gap: "12px",
                        fontFamily: "'JetBrains Mono', monospace",
                      }}
                    >
                      <span style={{ color: "#8A9A8F", flexShrink: 0 }}>[{fact.time}]</span>
                      <span style={{ color: "#161A17" }}>{fact.text}</span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Reply / Resolution Area */}
              <div style={{ padding: "24px", display: "flex", flexDirection: "column", gap: "16px" }}>
                {selectedTicket.reply ? (
                  <div style={{ backgroundColor: "#E5F1EA", border: "1px solid #C4E2D2", borderRadius: "8px", padding: "16px" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: "6px", color: "#14502F", fontWeight: 700, fontSize: "14px", marginBottom: "6px" }}>
                      <Check width={16} height={16} />
                      Đã giải quyết và đóng ticket:
                    </div>
                    <p style={{ margin: 0, fontSize: "13px", color: "#14502F", lineHeight: "1.5" }}>
                      {selectedTicket.reply}
                    </p>
                  </div>
                ) : (
                  <form onSubmit={handleSendReply} style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
                    <div>
                      <div style={{ fontSize: "13px", fontWeight: 600, marginBottom: "8px" }}>Mẫu phản hồi nhanh (Macros):</div>
                      <div style={{ display: "flex", flexWrap: "wrap", gap: "6px" }}>
                        {quickMacros.map((macro, idx) => (
                          <button
                            key={idx}
                            type="button"
                            onClick={() => setReplyText(macro)}
                            style={{
                              padding: "6px 10px",
                              backgroundColor: "#F6F7F5",
                              border: "1px solid #D3D8D1",
                              borderRadius: "6px",
                              fontSize: "12px",
                              color: "#3F4741",
                              cursor: "pointer",
                              textAlign: "left",
                            }}
                          >
                            {macro.slice(0, 45)}…
                          </button>
                        ))}
                      </div>
                    </div>

                    <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                      <label htmlFor="reply-box" style={{ fontSize: "13px", fontWeight: 600 }}>
                        Nội dung trả lời người chơi:
                      </label>
                      <textarea
                        id="reply-box"
                        rows={3}
                        required
                        value={replyText}
                        onChange={(e) => setReplyText(e.target.value)}
                        placeholder="Nhập nội dung giải đáp hoặc thông báo hoàn trả…"
                        style={{
                          border: "1px solid #D3D8D1",
                          borderRadius: "8px",
                          padding: "10px",
                          fontSize: "13px",
                          lineHeight: "1.5",
                        }}
                      />
                    </div>

                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "10px" }}>
                      {selectedTicket.category === "lost_item" && (
                        <button
                          type="button"
                          onClick={() => setShowCompModal(true)}
                          style={{
                            height: "40px",
                            padding: "0 16px",
                            borderRadius: "8px",
                            border: "1px solid #8A4200",
                            backgroundColor: "#FDF1E2",
                            color: "#8A4200",
                            fontSize: "13px",
                            fontWeight: 600,
                            display: "flex",
                            alignItems: "center",
                            gap: "6px",
                            cursor: "pointer",
                          }}
                        >
                          <Coins width={16} height={16} />
                          Bù Xu qua Ví &amp; Ledger
                        </button>
                      )}

                      <div style={{ marginLeft: "auto", display: "flex", gap: "10px" }}>
                        <button
                          type="submit"
                          style={{
                            height: "40px",
                            padding: "0 18px",
                            borderRadius: "8px",
                            backgroundColor: "#1E6B47",
                            color: "#FFFFFF",
                            fontSize: "13px",
                            fontWeight: 600,
                            border: "none",
                            display: "flex",
                            alignItems: "center",
                            gap: "6px",
                            cursor: "pointer",
                          }}
                        >
                          <Send width={14} height={14} />
                          Gửi và đóng ticket
                        </button>
                      </div>
                    </div>
                  </form>
                )}
              </div>
            </section>
          )}
        </div>
      </div>

      {/* Compensation Modal */}
      {showCompModal && (
        <div style={{ position: "fixed", inset: 0, backgroundColor: "rgba(0,0,0,0.5)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 10000, padding: "20px" }}>
          <div style={{ backgroundColor: "#FFFFFF", borderRadius: "14px", padding: "24px", maxWidth: "440px", width: "100%", display: "flex", flexDirection: "column", gap: "16px" }}>
            <h3 style={{ margin: 0, fontSize: "18px", fontWeight: 700 }}>Xác nhận hoàn Xu cho người chơi</h3>
            <p style={{ margin: 0, fontSize: "13px", color: "#59615A" }}>
              Thao tác này sẽ ghi trực tiếp một bản ghi <b>ADMIN_ADJUST</b> vào Sổ cái Ledger và tự động đóng ticket kèm mã giao dịch.
            </p>

            <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
              <label style={{ fontSize: "13px", fontWeight: 600 }}>Số Xu hoàn trả:</label>
              <input
                type="number"
                value={compensationAmount}
                onChange={(e) => setCompensationAmount(Number(e.target.value))}
                style={{ height: "40px", border: "1px solid #D3D8D1", borderRadius: "8px", padding: "0 12px", fontSize: "16px", fontWeight: 700 }}
              />
            </div>

            <div style={{ display: "flex", justifyContent: "flex-end", gap: "10px" }}>
              <button
                type="button"
                onClick={() => setShowCompModal(false)}
                style={{ height: "38px", padding: "0 16px", border: "1px solid #D3D8D1", borderRadius: "8px", backgroundColor: "#FFFFFF", cursor: "pointer", fontSize: "13px" }}
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={handleConfirmCompensation}
                style={{ height: "38px", padding: "0 18px", borderRadius: "8px", backgroundColor: "#1E6B47", color: "#FFFFFF", border: "none", cursor: "pointer", fontSize: "13px", fontWeight: 600 }}
              >
                Xác nhận hoàn trả
              </button>
            </div>
          </div>
        </div>
      )}
    </AdminShell>
  );
}
