"use client";

import React, { useState } from "react";
import Link from "next/link";
import { AdminShell } from "../../components/AdminShell";
import { useAdminStore } from "../../lib/admin-store";
import { PageHeader, Tabs } from "../../components/ui";
import { Check } from "lucide-react";

export default function ModerationPage() {
  const { updatePlayerStatus } = useAdminStore();
  const [selectedReportId, setSelectedReportId] = useState("R-3391");
  const [penaltyAction, setPenaltyAction] = useState<"warn" | "mute" | "ban" | "dismiss">("mute");
  const [duration, setDuration] = useState("24 giờ");
  const [reason, setReason] = useState("Quấy rối và spam lặp đi lặp lại trong chat khu phố");
  const [isResolved, setIsResolved] = useState(false);
  const [queueTab, setQueueTab] = useState<"pending" | "viewing" | "resolved">("pending");

  const reports = [
    {
      id: "R-3391",
      name: "Tuấn Kiệt",
      pid: "P-10719",
      reason: "Quấy rối và spam liên tục trong chat",
      source: "Chat khu phố · Kênh 1",
      count: 4,
      wait: "32 phút",
      priority: "Cao",
      priorityColor: "#B42318",
      priorityBg: "#FDECEA",
    },
    {
      id: "R-3388",
      name: "Thế Phong",
      pid: "P-10842",
      reason: "Đặt tên nhân vật thô tục, xúc phạm",
      source: "Hồ sơ nhân vật",
      count: 2,
      wait: "1 giờ",
      priority: "Trung bình",
      priorityColor: "#8A4200",
      priorityBg: "#FDF1E2",
    },
    {
      id: "R-3382",
      name: "Văn Hùng",
      pid: "P-10651",
      reason: "Gian lận di chuyển nhanh bất thường",
      source: "Phát hiện hệ thống (Anti-cheat)",
      count: 1,
      wait: "2 giờ",
      priority: "Bình thường",
      priorityColor: "#14502F",
      priorityBg: "#E5F1EA",
    },
  ];

  const chatLogs = [
    { time: "01:54", who: "Minh Khang", msg: "Bác nào bán lúa mì rẻ không?", reported: false },
    { time: "01:55", who: "Tuấn Kiệt", msg: "Thằng lợn kia cút đi", reported: true },
    { time: "01:56", who: "Tuấn Kiệt", msg: "Cút cút cút spam 100 lần", reported: true },
    { time: "01:56", who: "Thảo Vy", msg: "Bạn này bị gì thế nhỉ?", reported: false },
    { time: "01:57", who: "Tuấn Kiệt", msg: "Cút hết tao hack nát server", reported: true },
  ];

  const handleApplyAction = (e: React.FormEvent) => {
    e.preventDefault();
    if (penaltyAction === "mute") {
      updatePlayerStatus("P-10719", "muted", reason, duration);
    } else if (penaltyAction === "ban") {
      updatePlayerStatus("P-10719", "banned", reason, duration);
    }
    setIsResolved(true);
  };

  return (
    <AdminShell>
      <div style={{ display: "flex", flexDirection: "column", gap: "20px" }}>
        {/* Header & Tabs */}
        <PageHeader
          title="Kiểm duyệt & Báo cáo vi phạm"
          description="Xử lý khiếu nại từ người chơi và cảnh báo vi phạm tự động của hệ thống."
        >
          <Tabs
            items={[
              { id: "pending", label: "Chờ xử lý · 12" },
              { id: "viewing", label: "Đang xem · 2" },
              { id: "resolved", label: "Đã xử lý (148)" },
            ]}
            activeId={queueTab}
            onChange={(id) => setQueueTab(id as any)}
          />
        </PageHeader>

        {/* Report Queue Table */}
        <section
          style={{
            backgroundColor: "#FFFFFF",
            border: "1px solid #E3E6E1",
            borderRadius: "12px",
            overflow: "hidden",
          }}
        >
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", minWidth: "750px", fontSize: "13px" }}>
              <thead>
                <tr style={{ backgroundColor: "#F6F7F5", color: "#59615A", textAlign: "left", borderBottom: "1px solid #E3E6E1" }}>
                  <th style={{ padding: "12px 16px" }}>Mã vụ việc</th>
                  <th style={{ padding: "12px 16px" }}>Người bị báo cáo</th>
                  <th style={{ padding: "12px 16px" }}>Lý do</th>
                  <th style={{ padding: "12px 16px" }}>Kênh nguồn</th>
                  <th style={{ padding: "12px 16px" }}>Lượt báo cáo</th>
                  <th style={{ padding: "12px 16px" }}>Thời gian chờ</th>
                  <th style={{ padding: "12px 16px" }}>Mức độ</th>
                </tr>
              </thead>
              <tbody>
                {reports.map((r) => {
                  const isSelected = r.id === selectedReportId;
                  return (
                    <tr
                      key={r.id}
                      onClick={() => setSelectedReportId(r.id)}
                      style={{
                        borderBottom: "1px solid #EEF1EC",
                        backgroundColor: isSelected ? "#F0F6F2" : "#FFFFFF",
                        cursor: "pointer",
                      }}
                    >
                      <td style={{ padding: "12px 16px", fontFamily: "'JetBrains Mono', monospace", fontWeight: 600 }}>
                        {r.id}
                      </td>
                      <td style={{ padding: "12px 16px" }}>
                        <div style={{ fontWeight: 600, color: "#161A17" }}>{r.name}</div>
                        <div style={{ fontSize: "11px", color: "#59615A", fontFamily: "'JetBrains Mono', monospace" }}>{r.pid}</div>
                      </td>
                      <td style={{ padding: "12px 16px", color: "#161A17" }}>{r.reason}</td>
                      <td style={{ padding: "12px 16px", color: "#59615A" }}>{r.source}</td>
                      <td style={{ padding: "12px 16px", fontWeight: 600 }}>{r.count} người</td>
                      <td style={{ padding: "12px 16px", color: "#59615A" }}>{r.wait}</td>
                      <td style={{ padding: "12px 16px" }}>
                        <span
                          style={{
                            fontSize: "11px",
                            fontWeight: 600,
                            padding: "3px 8px",
                            borderRadius: "999px",
                            backgroundColor: r.priorityBg,
                            color: r.priorityColor,
                          }}
                        >
                          {r.priority}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>

        {/* Evidence context and action */}
        <div style={{ display: "flex", flexWrap: "wrap", gap: "16px", alignItems: "flex-start" }}>
          {/* Chat evidence */}
          <section
            style={{
              flex: "3 1 480px",
              minWidth: 0,
              backgroundColor: "#FFFFFF",
              border: "1px solid #E3E6E1",
              borderRadius: "12px",
              padding: "24px",
              display: "flex",
              flexDirection: "column",
              gap: "18px",
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "12px" }}>
              <div>
                <div style={{ fontSize: "12px", color: "#59615A", fontFamily: "'JetBrains Mono', monospace" }}>
                  R-3391 · 4 báo cáo · từ 01:58
                </div>
                <h2 style={{ margin: "4px 0 0", fontSize: "18px", fontWeight: 700 }}>
                  Quấy rối và spam trong chat khu phố
                </h2>
              </div>
              <Link
                href="/players?q=P-10719"
                style={{
                  fontSize: "13px",
                  fontWeight: 600,
                  color: "#1E6B47",
                }}
              >
                Hồ sơ Tuấn Kiệt (P-10719) →
              </Link>
            </div>

            <div>
              <h3 style={{ margin: "0 0 10px", fontSize: "14px", fontWeight: 600 }}>
                Ngữ cảnh chat · Quảng trường kênh 1
              </h3>
              <ol
                style={{
                  listStyle: "none",
                  margin: 0,
                  padding: 0,
                  border: "1px solid #E3E6E1",
                  borderRadius: "8px",
                  overflow: "hidden",
                  fontSize: "13px",
                }}
              >
                {chatLogs.map((c, idx) => (
                  <li
                    key={idx}
                    style={{
                      display: "flex",
                      gap: "12px",
                      padding: "10px 14px",
                      borderBottom: idx < chatLogs.length - 1 ? "1px solid #EEF1EC" : "none",
                      backgroundColor: c.reported ? "#FDECEA" : "#FFFFFF",
                    }}
                  >
                    <span style={{ color: "#8A9A8F", fontFamily: "'JetBrains Mono', monospace", width: "42px", flexShrink: 0 }}>
                      {c.time}
                    </span>
                    <span style={{ fontWeight: 600, color: c.reported ? "#B42318" : "#161A17", width: "80px", flexShrink: 0 }}>
                      {c.who}:
                    </span>
                    <span style={{ color: c.reported ? "#B42318" : "#3F4741" }}>{c.msg}</span>
                  </li>
                ))}
              </ol>
              <p style={{ margin: "8px 0 0", fontSize: "12px", color: "#59615A" }}>
                Các dòng tô đỏ là tin nhắn bị người chơi xung quanh báo cáo quấy rối.
              </p>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: "10px" }}>
              <div style={{ backgroundColor: "#F6F7F5", borderRadius: "8px", padding: "12px" }}>
                <div style={{ fontSize: "11px", color: "#59615A" }}>Xử phạt trước đây</div>
                <div style={{ fontSize: "13px", fontWeight: 600, marginTop: "2px" }}>1 cảnh cáo</div>
              </div>
              <div style={{ backgroundColor: "#F6F7F5", borderRadius: "8px", padding: "12px" }}>
                <div style={{ fontSize: "11px", color: "#59615A" }}>Người báo cáo</div>
                <div style={{ fontSize: "13px", fontWeight: 600, marginTop: "2px" }}>4 tài khoản khác nhau</div>
              </div>
              <div style={{ backgroundColor: "#F6F7F5", borderRadius: "8px", padding: "12px" }}>
                <div style={{ fontSize: "11px", color: "#59615A" }}>Tài khoản</div>
                <div style={{ fontSize: "13px", fontWeight: 600, marginTop: "2px" }}>Lv 6 · Tạo 9 ngày</div>
              </div>
            </div>
          </section>

          {/* Action form */}
          <section
            style={{
              flex: "2 1 360px",
              minWidth: 0,
              backgroundColor: "#FFFFFF",
              border: "1px solid #E3E6E1",
              borderRadius: "12px",
              padding: "24px",
              display: "flex",
              flexDirection: "column",
              gap: "16px",
            }}
          >
            <h2 style={{ margin: 0, fontSize: "16px", fontWeight: 600 }}>Xử lý báo cáo</h2>

            {isResolved && (
              <div
                style={{
                  backgroundColor: "#E5F1EA",
                  color: "#14502F",
                  borderRadius: "8px",
                  padding: "12px 14px",
                  fontSize: "13px",
                  display: "flex",
                  alignItems: "center",
                  gap: "8px",
                }}
              >
                <Check width={18} height={18} />
                <span><b>Đã áp dụng biện pháp kỷ luật!</b> Đã lưu vào hồ sơ và ghi nhận Audit Log.</span>
              </div>
            )}

            <form onSubmit={handleApplyAction} style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
              {/* Penalty Action Radio */}
              <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                <label style={{ fontSize: "13px", fontWeight: 600 }}>Hình thức kỷ luật</label>
                {[
                  { id: "mute", label: "Cấm chat (Mute)", desc: "Không thể chat kênh thế giới và khu phố." },
                  { id: "ban", label: "Khóa tài khoản (Ban)", desc: "Chặn đăng nhập ngay lập tức." },
                  { id: "warn", label: "Gửi cảnh cáo trong game", desc: "Hiện popup cảnh báo vi phạm khi vào game." },
                  { id: "dismiss", label: "Bác báo cáo", desc: "Báo cáo sai lệch hoặc không đủ căn cứ." },
                ].map((act) => (
                  <button
                    key={act.id}
                    type="button"
                    onClick={() => setPenaltyAction(act.id as any)}
                    style={{
                      padding: "10px 14px",
                      borderRadius: "8px",
                      border: penaltyAction === act.id ? "2px solid #1E6B47" : "1px solid #D3D8D1",
                      backgroundColor: penaltyAction === act.id ? "#F0F6F2" : "#FFFFFF",
                      textAlign: "left",
                      cursor: "pointer",
                    }}
                  >
                    <div style={{ fontWeight: 600, fontSize: "13px", color: "#161A17" }}>{act.label}</div>
                    <div style={{ fontSize: "12px", color: "#59615A", marginTop: "2px" }}>{act.desc}</div>
                  </button>
                ))}
              </div>

              {/* Duration */}
              {(penaltyAction === "mute" || penaltyAction === "ban") && (
                <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                  <label style={{ fontSize: "13px", fontWeight: 600 }}>Thời hạn kỷ luật</label>
                  <select
                    value={duration}
                    onChange={(e) => setDuration(e.target.value)}
                    style={{
                      height: "40px",
                      border: "1px solid #D3D8D1",
                      borderRadius: "8px",
                      padding: "0 10px",
                      fontSize: "13px",
                    }}
                  >
                    <option value="1 giờ">1 giờ</option>
                    <option value="24 giờ">24 giờ (1 ngày)</option>
                    <option value="7 ngày">7 ngày</option>
                    <option value="30 ngày">30 ngày</option>
                    <option value="Vĩnh viễn">Vĩnh viễn</option>
                  </select>
                </div>
              )}

              {/* Reason */}
              <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                <label style={{ fontSize: "13px", fontWeight: 600 }}>Lý do lưu vết</label>
                <textarea
                  rows={2}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  style={{
                    border: "1px solid #D3D8D1",
                    borderRadius: "8px",
                    padding: "8px 10px",
                    fontSize: "13px",
                    resize: "vertical",
                  }}
                />
              </div>

              <button
                type="submit"
                style={{
                  height: "44px",
                  borderRadius: "8px",
                  backgroundColor: penaltyAction === "ban" ? "#B42318" : "#1E6B47",
                  color: "#FFFFFF",
                  fontWeight: 600,
                  fontSize: "14px",
                  border: "none",
                  cursor: "pointer",
                }}
              >
                Áp dụng hình thức xử lý
              </button>
            </form>
          </section>
        </div>
      </div>
    </AdminShell>
  );
}
