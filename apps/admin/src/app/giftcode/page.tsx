"use client";

import React, { useState } from "react";
import { AdminShell } from "../../components/AdminShell";
import { useAdminStore } from "../../lib/admin-store";
import { GiftcodeItem } from "../../lib/admin-mock-data";
import { PageHeader, Tabs } from "../../components/ui";
import { Gift, Plus, Copy, Check, Users } from "lucide-react";

export default function GiftcodePage() {
  const { giftcodes, createGiftcode, setGiftcodeEnabled, showNotification } =
    useAdminStore();

  // Tắt / bật lại mã: hỏi lý do (≥ 5 ký tự, server ghi audit)
  const handleToggle = (id: string, enable: boolean) => {
    const reason = window
      .prompt(enable ? "Lý do bật lại mã?" : "Lý do tắt mã?")
      ?.trim();
    if (!reason || reason.length < 5) {
      if (reason !== undefined)
        showNotification("Lý do tối thiểu 5 ký tự", "error");
      return;
    }
    setGiftcodeEnabled(id, enable, reason);
  };
  const [kindFilter, setKindFilter] = useState<string>("all");
  const [copiedCode, setCopiedCode] = useState<string | null>(null);

  // Form state tạo code mới
  const [newCode, setNewCode] = useState("");
  const [newKind, setNewKind] = useState<"newbie" | "event" | "compensation">(
    "event",
  );
  const [newXu, setNewXu] = useState(500);
  const [newLimit, setNewLimit] = useState(1000);
  const [newExpiry, setNewExpiry] = useState("31/12/2026");
  const [items, setItems] = useState<{ name: string; quantity: number }[]>([
    { name: "seed_wheat", quantity: 5 },
  ]);

  const filteredCodes = giftcodes.filter((g) => {
    if (kindFilter === "all") return true;
    return g.kind === kindFilter;
  });

  const handleCopy = (code: string) => {
    navigator.clipboard?.writeText(code);
    setCopiedCode(code);
    showNotification(`Đã sao chép mã ${code}`, "info");
    setTimeout(() => setCopiedCode(null), 2000);
  };

  const handleAddItem = () => {
    setItems([...items, { name: "", quantity: 1 }]);
  };

  const handleRemoveItem = (idx: number) => {
    setItems(items.filter((_, i) => i !== idx));
  };

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCode.trim()) return;

    const kindMap: Record<string, string> = {
      newbie: "Tân thủ",
      event: "Sự kiện",
      compensation: "Đền bù",
    };

    const item: GiftcodeItem = {
      code: newCode.trim().toUpperCase(),
      kind: newKind,
      kindLabel: kindMap[newKind] || "Sự kiện",
      xuReward: newXu,
      items: items.filter((i) => i.name.trim() && i.quantity > 0),
      usedCount: 0,
      maxUses: newLimit,
      expiresAt: newExpiry,
      status: "active",
    };

    createGiftcode(item);
    setNewCode("");
  };

  // Mock lượt nhập gần đây của mã TANTHU2026
  const recentClaims = [
    {
      time: "11:42",
      player: "Minh Khang (P-10231)",
      status: "Thành công",
      reward: "+500 Xu, 10 Lúa Mì",
    },
    {
      time: "11:35",
      player: "Hải Đăng (P-10482)",
      status: "Thành công",
      reward: "+500 Xu, 10 Lúa Mì",
    },
    {
      time: "11:10",
      player: "Bảo Ngọc (P-10877)",
      status: "Thành công",
      reward: "+500 Xu, 10 Lúa Mì",
    },
    {
      time: "10:50",
      player: "Thu Trang (P-09311)",
      status: "Đã nhận trước đó",
      reward: "Lỗi: CodeSingleUse",
    },
  ];

  return (
    <AdminShell>
      <div style={{ display: "flex", flexDirection: "column", gap: "20px" }}>
        {/* Header & Tabs */}
        <PageHeader
          title="Quản lý Giftcode (Mã quà tặng)"
          description="Phát hành mã quà tặng tân thủ, sự kiện và đền bù lỗi game. Server-authoritative idempotency."
        >
          <Tabs
            items={[
              { id: "all", label: "Tất cả code" },
              { id: "newbie", label: "Tân thủ" },
              { id: "event", label: "Sự kiện" },
              { id: "compensation", label: "Đền bù" },
            ]}
            activeId={kindFilter}
            onChange={(id) => setKindFilter(id)}
          />
        </PageHeader>

        {/* 2-Column Layout */}
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            gap: "20px",
            alignItems: "flex-start",
          }}
        >
          {/* Left Column: Code List Table & Recent Claims */}
          <div
            style={{
              flex: "2 1 600px",
              minWidth: 0,
              display: "flex",
              flexDirection: "column",
              gap: "20px",
            }}
          >
            {/* Table */}
            <section
              style={{
                backgroundColor: "#FFFFFF",
                border: "1px solid #E3E6E1",
                borderRadius: "12px",
                overflow: "hidden",
              }}
            >
              <div
                style={{
                  padding: "16px 20px",
                  borderBottom: "1px solid #E3E6E1",
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                }}
              >
                <h2 style={{ margin: 0, fontSize: "15px", fontWeight: 600 }}>
                  Danh sách mã quà tặng ({filteredCodes.length})
                </h2>
                <span style={{ fontSize: "12px", color: "#59615A" }}>
                  Giới hạn 1 lần / Player ID
                </span>
              </div>

              <div style={{ overflowX: "auto" }}>
                <table
                  style={{
                    width: "100%",
                    borderCollapse: "collapse",
                    fontSize: "13px",
                  }}
                >
                  <thead>
                    <tr
                      style={{
                        backgroundColor: "#F6F7F5",
                        color: "#59615A",
                        textAlign: "left",
                        borderBottom: "1px solid #E3E6E1",
                      }}
                    >
                      <th style={{ padding: "10px 16px" }}>Mã Code</th>
                      <th style={{ padding: "10px 16px" }}>Loại</th>
                      <th style={{ padding: "10px 16px" }}>Phần thưởng</th>
                      <th style={{ padding: "10px 16px" }}>
                        Đã nhập / Hạn mức
                      </th>
                      <th style={{ padding: "10px 16px" }}>Hạn dùng</th>
                      <th style={{ padding: "10px 16px" }}>Trạng thái</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredCodes.map((c) => (
                      <tr
                        key={c.code}
                        style={{ borderBottom: "1px solid #EEF1EC" }}
                      >
                        <td style={{ padding: "12px 16px" }}>
                          <div
                            style={{
                              display: "flex",
                              alignItems: "center",
                              gap: "6px",
                            }}
                          >
                            <span
                              style={{
                                fontFamily: "'JetBrains Mono', monospace",
                                fontWeight: 700,
                                fontSize: "14px",
                                color: "#1E6B47",
                              }}
                            >
                              {c.code}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleCopy(c.code)}
                              title="Sao chép mã"
                              style={{
                                border: "none",
                                background: "none",
                                cursor: "pointer",
                                color: "#8A9A8F",
                                padding: "2px",
                              }}
                            >
                              {copiedCode === c.code ? (
                                <Check width={14} height={14} color="#14502F" />
                              ) : (
                                <Copy width={14} height={14} />
                              )}
                            </button>
                          </div>
                        </td>
                        <td style={{ padding: "12px 16px" }}>
                          <span
                            style={{
                              fontSize: "11px",
                              padding: "2px 8px",
                              borderRadius: "4px",
                              backgroundColor: "#F6F7F5",
                              color: "#59615A",
                            }}
                          >
                            {c.kindLabel}
                          </span>
                        </td>
                        <td style={{ padding: "12px 16px" }}>
                          <div style={{ fontWeight: 600, color: "#161A17" }}>
                            +{c.xuReward.toLocaleString()} Xu
                          </div>
                          {c.items.length > 0 && (
                            <div style={{ fontSize: "11px", color: "#59615A" }}>
                              {c.items
                                .map((it) => `${it.name} ×${it.quantity}`)
                                .join(", ")}
                            </div>
                          )}
                        </td>
                        <td style={{ padding: "12px 16px" }}>
                          <div
                            style={{
                              fontFamily: "'JetBrains Mono', monospace",
                              fontWeight: 600,
                            }}
                          >
                            {c.usedCount.toLocaleString()} /{" "}
                            {c.maxUses.toLocaleString()}
                          </div>
                          <div
                            style={{
                              height: "4px",
                              backgroundColor: "#E3E6E1",
                              borderRadius: "2px",
                              width: "100px",
                              marginTop: "4px",
                            }}
                          >
                            <div
                              style={{
                                height: "4px",
                                width: `${Math.min(100, Math.round((c.usedCount / c.maxUses) * 100))}%`,
                                backgroundColor:
                                  c.usedCount >= c.maxUses
                                    ? "#B42318"
                                    : "#2F8F5F",
                                borderRadius: "2px",
                              }}
                            />
                          </div>
                        </td>
                        <td style={{ padding: "12px 16px", color: "#59615A" }}>
                          {c.expiresAt}
                        </td>
                        <td style={{ padding: "12px 16px" }}>
                          <span
                            style={{
                              fontSize: "11px",
                              fontWeight: 600,
                              padding: "2px 8px",
                              borderRadius: "999px",
                              backgroundColor:
                                c.status === "active" ? "#E5F1EA" : "#FDECEA",
                              color:
                                c.status === "active" ? "#14502F" : "#B42318",
                            }}
                          >
                            {c.status === "active"
                              ? "Đang chạy"
                              : c.status === "disabled"
                                ? "Đã tắt"
                                : "Hết hạn"}
                          </span>
                          {c.id && c.status !== "expired" && (
                            <button
                              type="button"
                              onClick={() =>
                                handleToggle(c.id!, c.status === "disabled")
                              }
                              style={{
                                marginLeft: "8px",
                                padding: "2px 8px",
                                fontSize: "11px",
                                fontWeight: 600,
                                borderRadius: "6px",
                                border: "1px solid #D3D8D1",
                                backgroundColor: "#FFFFFF",
                                cursor: "pointer",
                              }}
                            >
                              {c.status === "disabled" ? "Bật lại" : "Tắt"}
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            {/* Recent Claims Section */}
            <section
              style={{
                backgroundColor: "#FFFFFF",
                border: "1px solid #E3E6E1",
                borderRadius: "12px",
                padding: "20px",
              }}
            >
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "8px",
                  marginBottom: "14px",
                }}
              >
                <Users width={18} height={18} color="#1E6B47" />
                <h2 style={{ margin: 0, fontSize: "15px", fontWeight: 600 }}>
                  Lượt nhập gần đây · TANTHU2026
                </h2>
              </div>

              <div
                style={{ display: "flex", flexDirection: "column", gap: "8px" }}
              >
                {recentClaims.map((r, i) => (
                  <div
                    key={i}
                    style={{
                      padding: "10px 14px",
                      backgroundColor: "#F6F7F5",
                      borderRadius: "6px",
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      fontSize: "13px",
                    }}
                  >
                    <div>
                      <span style={{ fontWeight: 600, color: "#161A17" }}>
                        {r.player}
                      </span>
                      <span
                        style={{
                          color: "#59615A",
                          marginLeft: "10px",
                          fontSize: "12px",
                        }}
                      >
                        {r.reward}
                      </span>
                    </div>
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: "10px",
                      }}
                    >
                      <span
                        style={{
                          fontSize: "11px",
                          fontWeight: 600,
                          color:
                            r.status === "Thành công" ? "#14502F" : "#B42318",
                        }}
                      >
                        {r.status}
                      </span>
                      <span style={{ fontSize: "12px", color: "#8A9A8F" }}>
                        {r.time}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          </div>

          {/* Right Column: Create Code Form */}
          <section
            style={{
              flex: "1 1 320px",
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
            <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
              <Gift width={20} height={20} color="#1E6B47" />
              <h2 style={{ margin: 0, fontSize: "17px", fontWeight: 700 }}>
                Tạo mã Giftcode mới
              </h2>
            </div>
            <p style={{ margin: 0, fontSize: "13px", color: "#59615A" }}>
              Mỗi mã tạo ra sẽ lập tức có hiệu lực và ghi Audit Log.
            </p>

            <form
              onSubmit={handleCreateSubmit}
              style={{ display: "flex", flexDirection: "column", gap: "14px" }}
            >
              <div
                style={{ display: "flex", flexDirection: "column", gap: "6px" }}
              >
                <label style={{ fontSize: "13px", fontWeight: 600 }}>
                  Mã code (Viết hoa):
                </label>
                <input
                  type="text"
                  required
                  placeholder="VD: TET2027, TRIAN100K"
                  value={newCode}
                  onChange={(e) => setNewCode(e.target.value.toUpperCase())}
                  style={{
                    height: "40px",
                    border: "1px solid #D3D8D1",
                    borderRadius: "8px",
                    padding: "0 12px",
                    fontFamily: "'JetBrains Mono', monospace",
                    fontSize: "14px",
                    fontWeight: 700,
                  }}
                />
              </div>

              <div
                style={{ display: "flex", flexDirection: "column", gap: "6px" }}
              >
                <label style={{ fontSize: "13px", fontWeight: 600 }}>
                  Mục đích phát hành:
                </label>
                <select
                  value={newKind}
                  onChange={(e) => setNewKind(e.target.value as any)}
                  style={{
                    height: "40px",
                    border: "1px solid #D3D8D1",
                    borderRadius: "8px",
                    padding: "0 10px",
                    fontSize: "13px",
                  }}
                >
                  <option value="event">Sự kiện cộng đồng</option>
                  <option value="newbie">Chào đón Tân thủ</option>
                  <option value="compensation">Đền bù bảo trì / lỗi</option>
                </select>
              </div>

              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "1fr 1fr",
                  gap: "10px",
                }}
              >
                <div
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    gap: "6px",
                  }}
                >
                  <label style={{ fontSize: "13px", fontWeight: 600 }}>
                    Thưởng Xu:
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={newXu}
                    onChange={(e) => setNewXu(Number(e.target.value))}
                    style={{
                      height: "40px",
                      border: "1px solid #D3D8D1",
                      borderRadius: "8px",
                      padding: "0 10px",
                      fontSize: "14px",
                    }}
                  />
                </div>
                <div
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    gap: "6px",
                  }}
                >
                  <label style={{ fontSize: "13px", fontWeight: 600 }}>
                    Hạn mức nhập:
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={newLimit}
                    onChange={(e) => setNewLimit(Number(e.target.value))}
                    style={{
                      height: "40px",
                      border: "1px solid #D3D8D1",
                      borderRadius: "8px",
                      padding: "0 10px",
                      fontSize: "14px",
                    }}
                  />
                </div>
              </div>

              <div
                style={{ display: "flex", flexDirection: "column", gap: "6px" }}
              >
                <label style={{ fontSize: "13px", fontWeight: 600 }}>
                  Ngày hết hạn:
                </label>
                <input
                  type="text"
                  placeholder="DD/MM/YYYY"
                  value={newExpiry}
                  onChange={(e) => setNewExpiry(e.target.value)}
                  style={{
                    height: "40px",
                    border: "1px solid #D3D8D1",
                    borderRadius: "8px",
                    padding: "0 12px",
                    fontSize: "13px",
                  }}
                />
              </div>

              {/* Items Attached */}
              <div
                style={{ display: "flex", flexDirection: "column", gap: "8px" }}
              >
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                  }}
                >
                  <label style={{ fontSize: "13px", fontWeight: 600 }}>
                    Vật phẩm đính kèm:
                  </label>
                  <button
                    type="button"
                    onClick={handleAddItem}
                    style={{
                      fontSize: "12px",
                      color: "#1E6B47",
                      background: "none",
                      border: "none",
                      cursor: "pointer",
                      fontWeight: 600,
                    }}
                  >
                    + Thêm vật phẩm
                  </button>
                </div>

                {items.map((it, idx) => (
                  <div
                    key={idx}
                    style={{
                      display: "flex",
                      gap: "8px",
                      alignItems: "center",
                    }}
                  >
                    <input
                      type="text"
                      value={it.name}
                      placeholder="Mã vật phẩm, VD: seed_carrot"
                      aria-label="Mã vật phẩm"
                      onChange={(e) => {
                        const copy = [...items];
                        if (copy[idx]) {
                          copy[idx] = { ...copy[idx], name: e.target.value };
                          setItems(copy);
                        }
                      }}
                      style={{
                        flex: 2,
                        height: "36px",
                        border: "1px solid #D3D8D1",
                        borderRadius: "6px",
                        padding: "0 10px",
                        fontSize: "12px",
                      }}
                    />
                    <input
                      type="number"
                      min={1}
                      value={it.quantity}
                      onChange={(e) => {
                        const copy = [...items];
                        if (copy[idx]) {
                          copy[idx] = {
                            ...copy[idx],
                            quantity: Number(e.target.value),
                          };
                          setItems(copy);
                        }
                      }}
                      style={{
                        width: "60px",
                        height: "36px",
                        border: "1px solid #D3D8D1",
                        borderRadius: "6px",
                        padding: "0 8px",
                        fontSize: "12px",
                      }}
                    />
                    <button
                      type="button"
                      onClick={() => handleRemoveItem(idx)}
                      style={{
                        border: "none",
                        background: "none",
                        color: "#B42318",
                        cursor: "pointer",
                        fontSize: "16px",
                      }}
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>

              <button
                type="submit"
                style={{
                  height: "44px",
                  backgroundColor: "#1E6B47",
                  color: "#FFFFFF",
                  border: "none",
                  borderRadius: "8px",
                  fontSize: "14px",
                  fontWeight: 600,
                  cursor: "pointer",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: "8px",
                  marginTop: "8px",
                }}
              >
                <Plus width={16} height={16} />
                Tạo mã Giftcode
              </button>
            </form>
          </section>
        </div>
      </div>
    </AdminShell>
  );
}
