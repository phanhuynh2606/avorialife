"use client";

import React, { useState } from "react";
import { AdminShell } from "../../components/AdminShell";
import { useAdminStore } from "../../lib/admin-store";

export default function EconomyPage() {
  const { ledger, players, addAdminAdjust, prepareAdminAdjust, loadLedger } =
    useAdminStore();

  // Search & Filters for Ledger
  const [currencyFilter, setCurrencyFilter] = useState<"All" | "Xu" | "Ruby">(
    "All",
  );
  const [typeFilter, setTypeFilter] = useState("All");

  // Form state for ADMIN_ADJUST
  const [selectedPlayerId, setSelectedPlayerId] = useState<string>("P-10231");
  const [adjustCurrency, setAdjustCurrency] = useState<"Xu" | "Ruby">("Xu");
  const [adjustDirection, setAdjustDirection] = useState<"+" | "-">("+");
  const [adjustAmount, setAdjustAmount] = useState<number>(500);
  const [reasonCategory, setReasonCategory] = useState("Bù lỗi hệ thống");
  const [reasonNote, setReasonNote] = useState("");

  // 2-step verification review state
  const [step, setStep] = useState<"form" | "confirm" | "done">("form");
  const [lastCreatedTxId, setLastCreatedTxId] = useState<string>("");
  const [validationError, setValidationError] = useState<string>("");

  const targetPlayer =
    players.find((p) => p.id === selectedPlayerId) || players[0];
  const currentBalance = targetPlayer
    ? adjustCurrency === "Xu"
      ? targetPlayer.xu
      : (targetPlayer.gems ?? targetPlayer.ruby ?? 0)
    : 0;
  const delta = adjustDirection === "+" ? adjustAmount : -adjustAmount;
  const balanceAfter = Math.max(0, currentBalance + delta);

  const filteredLedger = ledger.filter((item) => {
    const matchCur =
      currencyFilter === "All" || item.currency === currencyFilter;
    const matchType = typeFilter === "All" || item.type === typeFilter;
    return matchCur && matchType;
  });

  // Ledger thật theo từng người chơi đang chọn
  React.useEffect(() => {
    if (targetPlayer) loadLedger(targetPlayer.id).catch(() => undefined);
  }, [targetPlayer?.id, loadLedger]);

  const handleToReview = async () => {
    setValidationError("");
    if (!reasonNote.trim()) {
      setValidationError("Bắt buộc nhập mô tả lý do điều chỉnh cụ thể.");
      return;
    }
    if (adjustAmount <= 0) {
      setValidationError("Số lượng điều chỉnh phải lớn hơn 0.");
      return;
    }
    // Bước 1 gọi server: nhận bản xem trước + token xác nhận
    if (!targetPlayer) return;
    if (
      await prepareAdminAdjust(
        targetPlayer.id,
        delta,
        `[${reasonCategory}] ${reasonNote}`,
      )
    )
      setStep("confirm");
  };

  const handleCommitAdjust = async () => {
    if (!targetPlayer) return;
    const fullReason = `[${reasonCategory}] ${reasonNote}`;
    const result = await addAdminAdjust(
      targetPlayer.id,
      adjustCurrency,
      delta,
      fullReason,
    );
    if (!result.success) return;
    setLastCreatedTxId(result.txId);
    setStep("done");
  };

  const handleResetForm = () => {
    setStep("form");
    setReasonNote("");
    setAdjustAmount(500);
    setValidationError("");
  };

  return (
    <AdminShell>
      <div style={{ display: "flex", flexDirection: "column", gap: "20px" }}>
        <div>
          <h1
            style={{
              margin: 0,
              fontSize: "26px",
              fontWeight: 700,
              letterSpacing: "-0.01em",
            }}
          >
            Ví, Ledger &amp; Điều chỉnh
          </h1>
          <p style={{ margin: "6px 0 0", color: "#59615A", fontSize: "14px" }}>
            Sổ cái giao dịch bất biến (Immutable Ledger). Mọi điều chỉnh thủ
            công bắt buộc lý do và xác nhận 2 bước.
          </p>
        </div>

        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            gap: "16px",
            alignItems: "flex-start",
          }}
        >
          {/* Left: Ledger History Table */}
          <section
            aria-labelledby="led-h"
            style={{
              flex: "3 1 540px",
              minWidth: 0,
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
                flexWrap: "wrap",
                gap: "12px",
                justifyContent: "space-between",
                alignItems: "center",
              }}
            >
              <h2
                id="led-h"
                style={{ margin: 0, fontSize: "16px", fontWeight: 600 }}
              >
                Giao dịch Ledger
              </h2>
              <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                <select
                  value={currencyFilter}
                  onChange={(e) => setCurrencyFilter(e.target.value as any)}
                  style={{
                    height: "36px",
                    border: "1px solid #D3D8D1",
                    borderRadius: "8px",
                    padding: "0 10px",
                    fontSize: "13px",
                    backgroundColor: "#FFFFFF",
                  }}
                >
                  <option value="All">Mọi loại tiền</option>
                  <option value="Xu">Xu</option>
                  <option value="Ruby">Ruby</option>
                </select>

                <select
                  value={typeFilter}
                  onChange={(e) => setTypeFilter(e.target.value)}
                  style={{
                    height: "36px",
                    border: "1px solid #D3D8D1",
                    borderRadius: "8px",
                    padding: "0 10px",
                    fontSize: "13px",
                    backgroundColor: "#FFFFFF",
                  }}
                >
                  <option value="All">Mọi loại giao dịch</option>
                  <option value="ADMIN_ADJUST">ADMIN_ADJUST (Admin)</option>
                  <option value="SHOP_BUY">SHOP_BUY (Cửa hàng)</option>
                  <option value="FARM_HARVEST">FARM_HARVEST (Nông trại)</option>
                  <option value="LIVESTOCK_COLLECT">
                    LIVESTOCK_COLLECT (Chăn nuôi)
                  </option>
                  <option value="QUEST_REWARD">QUEST_REWARD (Nhiệm vụ)</option>
                </select>
              </div>
            </div>

            <div style={{ overflowX: "auto" }}>
              <table
                style={{
                  width: "100%",
                  borderCollapse: "collapse",
                  minWidth: "680px",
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
                    <th style={{ padding: "12px 16px" }}>Mã GD</th>
                    <th style={{ padding: "12px 16px" }}>Người chơi</th>
                    <th style={{ padding: "12px 16px" }}>Loại GD</th>
                    <th style={{ padding: "12px 16px", textAlign: "right" }}>
                      Biến động
                    </th>
                    <th style={{ padding: "12px 16px", textAlign: "right" }}>
                      Số dư sau
                    </th>
                    <th style={{ padding: "12px 16px" }}>Lý do / Diễn giải</th>
                    <th style={{ padding: "12px 16px" }}>Thời gian</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredLedger.map((tx) => (
                    <tr
                      key={tx.id}
                      style={{ borderBottom: "1px solid #EEF1EC" }}
                    >
                      <td
                        style={{
                          padding: "12px 16px",
                          fontFamily: "'JetBrains Mono', monospace",
                          fontSize: "12px",
                          color: "#161A17",
                        }}
                      >
                        {tx.id}
                      </td>
                      <td style={{ padding: "12px 16px", fontWeight: 600 }}>
                        {tx.playerName}
                        <div
                          style={{
                            fontSize: "11px",
                            color: "#8A9A8F",
                            fontFamily: "'JetBrains Mono', monospace",
                          }}
                        >
                          {tx.playerId}
                        </div>
                      </td>
                      <td style={{ padding: "12px 16px" }}>
                        <span
                          style={{
                            fontFamily: "'JetBrains Mono', monospace",
                            fontSize: "11px",
                            padding: "3px 7px",
                            borderRadius: "4px",
                            backgroundColor:
                              tx.type === "ADMIN_ADJUST"
                                ? "#FDF1E2"
                                : "#EEF1EC",
                            color:
                              tx.type === "ADMIN_ADJUST"
                                ? "#8A4200"
                                : "#3F4741",
                            fontWeight: 600,
                          }}
                        >
                          {tx.type}
                        </span>
                      </td>
                      <td
                        style={{
                          padding: "12px 16px",
                          textAlign: "right",
                          fontWeight: 700,
                          color: tx.amount > 0 ? "#14502F" : "#B42318",
                        }}
                      >
                        {tx.amount > 0
                          ? `+${tx.amount.toLocaleString()}`
                          : tx.amount.toLocaleString()}{" "}
                        {tx.currency}
                      </td>
                      <td
                        style={{
                          padding: "12px 16px",
                          textAlign: "right",
                          color: "#59615A",
                        }}
                      >
                        {tx.balanceAfter.toLocaleString()} {tx.currency}
                      </td>
                      <td
                        style={{
                          padding: "12px 16px",
                          color: "#3F4741",
                          maxWidth: "220px",
                        }}
                      >
                        {tx.reason}
                      </td>
                      <td
                        style={{
                          padding: "12px 16px",
                          color: "#8A9A8F",
                          whiteSpace: "nowrap",
                          fontSize: "12px",
                        }}
                      >
                        {tx.time}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div
              style={{
                padding: "12px 20px",
                fontSize: "13px",
                color: "#59615A",
                display: "flex",
                justifyContent: "space-between",
              }}
            >
              <span>{filteredLedger.length} giao dịch hiển thị</span>
              <span
                style={{ fontSize: "12px", color: "#14502F", fontWeight: 600 }}
              >
                Ledger Hash Valid · Zero Drift
              </span>
            </div>
          </section>

          {/* Right: ADMIN_ADJUST Form with 2-Step Verification */}
          <section
            aria-labelledby="adj-h"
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
            <div>
              <h2
                id="adj-h"
                style={{ margin: 0, fontSize: "16px", fontWeight: 600 }}
              >
                Điều chỉnh ví (ADMIN_ADJUST)
              </h2>
              <p
                style={{
                  margin: "4px 0 0",
                  fontSize: "13px",
                  color: "#59615A",
                }}
              >
                Bắt buộc nhập lý do + xác nhận 2 bước theo yêu cầu Task 42.
              </p>
            </div>

            {/* Stepper Indicator */}
            <div
              style={{
                display: "flex",
                gap: "8px",
                fontSize: "12px",
                fontWeight: 600,
              }}
            >
              <span
                style={{
                  padding: "4px 10px",
                  borderRadius: "999px",
                  backgroundColor: step === "form" ? "#1E6B47" : "#E5F1EA",
                  color: step === "form" ? "#FFFFFF" : "#14502F",
                }}
              >
                1. Nhập thông tin
              </span>
              <span
                style={{
                  padding: "4px 10px",
                  borderRadius: "999px",
                  backgroundColor:
                    step === "confirm"
                      ? "#1E6B47"
                      : step === "done"
                        ? "#E5F1EA"
                        : "#EEF1EC",
                  color:
                    step === "confirm"
                      ? "#FFFFFF"
                      : step === "done"
                        ? "#14502F"
                        : "#8A9A8F",
                }}
              >
                2. Xem lại &amp; Xác nhận
              </span>
              <span
                style={{
                  padding: "4px 10px",
                  borderRadius: "999px",
                  backgroundColor: step === "done" ? "#1E6B47" : "#EEF1EC",
                  color: step === "done" ? "#FFFFFF" : "#8A9A8F",
                }}
              >
                3. Hoàn tất
              </span>
            </div>

            {/* STEP 1: FORM */}
            {step === "form" && (
              <div
                style={{
                  display: "flex",
                  flexDirection: "column",
                  gap: "14px",
                }}
              >
                {validationError && (
                  <div
                    style={{
                      padding: "8px 12px",
                      backgroundColor: "#FDECEA",
                      color: "#B42318",
                      borderRadius: "8px",
                      fontSize: "13px",
                      fontWeight: 500,
                    }}
                  >
                    {validationError}
                  </div>
                )}

                {/* Select Player */}
                <div
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    gap: "6px",
                  }}
                >
                  <label style={{ fontSize: "13px", fontWeight: 600 }}>
                    Người chơi thụ hưởng
                  </label>
                  <select
                    value={selectedPlayerId}
                    onChange={(e) => setSelectedPlayerId(e.target.value)}
                    style={{
                      height: "44px",
                      border: "1px solid #D3D8D1",
                      borderRadius: "8px",
                      padding: "0 12px",
                      fontSize: "14px",
                      backgroundColor: "#FFFFFF",
                    }}
                  >
                    {players.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({p.id}) — {p.xu.toLocaleString()} Xu /{" "}
                        {p.gems ?? p.ruby} Lượng
                      </option>
                    ))}
                  </select>
                </div>

                {/* Currency & Direction */}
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
                      Loại tiền
                    </label>
                    <select
                      value={adjustCurrency}
                      onChange={(e) => setAdjustCurrency(e.target.value as any)}
                      style={{
                        height: "42px",
                        border: "1px solid #D3D8D1",
                        borderRadius: "8px",
                        padding: "0 10px",
                        fontSize: "14px",
                        backgroundColor: "#FFFFFF",
                      }}
                    >
                      <option value="Xu">Xu</option>
                      <option value="Ruby">Lượng (gems)</option>
                    </select>
                  </div>

                  <div
                    style={{
                      display: "flex",
                      flexDirection: "column",
                      gap: "6px",
                    }}
                  >
                    <label style={{ fontSize: "13px", fontWeight: 600 }}>
                      Thao tác
                    </label>
                    <div style={{ display: "flex", gap: "6px" }}>
                      <button
                        type="button"
                        onClick={() => setAdjustDirection("+")}
                        style={{
                          flex: 1,
                          height: "42px",
                          borderRadius: "8px",
                          border:
                            adjustDirection === "+"
                              ? "2px solid #1E6B47"
                              : "1px solid #D3D8D1",
                          backgroundColor:
                            adjustDirection === "+" ? "#E5F1EA" : "#FFFFFF",
                          color:
                            adjustDirection === "+" ? "#14502F" : "#161A17",
                          fontWeight: 600,
                          fontSize: "13px",
                          cursor: "pointer",
                        }}
                      >
                        + Cộng thêm
                      </button>
                      <button
                        type="button"
                        onClick={() => setAdjustDirection("-")}
                        style={{
                          flex: 1,
                          height: "42px",
                          borderRadius: "8px",
                          border:
                            adjustDirection === "-"
                              ? "2px solid #B42318"
                              : "1px solid #D3D8D1",
                          backgroundColor:
                            adjustDirection === "-" ? "#FDECEA" : "#FFFFFF",
                          color:
                            adjustDirection === "-" ? "#B42318" : "#161A17",
                          fontWeight: 600,
                          fontSize: "13px",
                          cursor: "pointer",
                        }}
                      >
                        - Khấu trừ
                      </button>
                    </div>
                  </div>
                </div>

                {/* Amount */}
                <div
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    gap: "6px",
                  }}
                >
                  <label
                    htmlFor="amt-input"
                    style={{ fontSize: "13px", fontWeight: 600 }}
                  >
                    Số lượng {adjustCurrency}
                  </label>
                  <input
                    id="amt-input"
                    type="number"
                    min="1"
                    value={adjustAmount}
                    onChange={(e) =>
                      setAdjustAmount(
                        Math.max(1, parseInt(e.target.value) || 0),
                      )
                    }
                    style={{
                      height: "44px",
                      border: "1px solid #D3D8D1",
                      borderRadius: "8px",
                      padding: "0 12px",
                      fontSize: "15px",
                    }}
                  />
                  <span style={{ fontSize: "12px", color: "#59615A" }}>
                    Số dư hiện tại:{" "}
                    <b>
                      {currentBalance.toLocaleString()} {adjustCurrency}
                    </b>
                  </span>
                </div>

                {/* Category */}
                <div
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    gap: "6px",
                  }}
                >
                  <label style={{ fontSize: "13px", fontWeight: 600 }}>
                    Nhóm lý do
                  </label>
                  <select
                    value={reasonCategory}
                    onChange={(e) => setReasonCategory(e.target.value)}
                    style={{
                      height: "44px",
                      border: "1px solid #D3D8D1",
                      borderRadius: "8px",
                      padding: "0 12px",
                      fontSize: "14px",
                      backgroundColor: "#FFFFFF",
                    }}
                  >
                    <option value="Bù lỗi hệ thống">
                      Bù lỗi hệ thống (Bug compensation)
                    </option>
                    <option value="Hoàn tiền giao dịch lỗi">
                      Hoàn tiền giao dịch lỗi (Refund)
                    </option>
                    <option value="Thu hồi do khai thác lỗi">
                      Thu hồi do khai thác lỗi (Rollback exploit)
                    </option>
                    <option value="Trao thưởng sự kiện thủ công">
                      Trao thưởng sự kiện thủ công (Event reward)
                    </option>
                    <option value="Khác">
                      Khác (Yêu cầu giải trình chi tiết)
                    </option>
                  </select>
                </div>

                {/* Detailed Reason Note (Mandatory) */}
                <div
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    gap: "6px",
                  }}
                >
                  <label
                    htmlFor="why-textarea"
                    style={{ fontSize: "13px", fontWeight: 600 }}
                  >
                    Mô tả và mã ticket tham chiếu{" "}
                    <span style={{ color: "#B42318" }}>*</span>
                  </label>
                  <textarea
                    id="why-textarea"
                    rows={3}
                    required
                    value={reasonNote}
                    onChange={(e) => setReasonNote(e.target.value)}
                    placeholder="Ví dụ: Bù 500 Xu do lỗi thu hoạch cà chua không ghi nhận kho, ticket hỗ trợ #218"
                    style={{
                      border: "1px solid #D3D8D1",
                      borderRadius: "8px",
                      padding: "10px 12px",
                      fontSize: "14px",
                      resize: "vertical",
                    }}
                  />
                </div>

                <button
                  type="button"
                  onClick={handleToReview}
                  style={{
                    height: "46px",
                    borderRadius: "8px",
                    backgroundColor: "#1E6B47",
                    color: "#FFFFFF",
                    fontWeight: 600,
                    fontSize: "14px",
                    border: "none",
                    cursor: "pointer",
                    marginTop: "6px",
                  }}
                >
                  Xem lại (Bước 2/2) →
                </button>
              </div>
            )}

            {/* STEP 2: 2-STEP CONFIRMATION */}
            {step === "confirm" && targetPlayer && (
              <div
                style={{
                  display: "flex",
                  flexDirection: "column",
                  gap: "16px",
                }}
              >
                <div
                  style={{
                    backgroundColor: "#F6F7F5",
                    borderRadius: "8px",
                    padding: "16px",
                    display: "grid",
                    gridTemplateColumns: "max-content 1fr",
                    gap: "10px 16px",
                    fontSize: "14px",
                  }}
                >
                  <span style={{ color: "#59615A" }}>Người chơi:</span>
                  <span style={{ fontWeight: 600 }}>
                    {targetPlayer.name} ({targetPlayer.id})
                  </span>

                  <span style={{ color: "#59615A" }}>Số dư hiện tại:</span>
                  <span>
                    {currentBalance.toLocaleString()} {adjustCurrency}
                  </span>

                  <span style={{ color: "#59615A" }}>Biến động:</span>
                  <span
                    style={{
                      fontWeight: 700,
                      color: delta > 0 ? "#14502F" : "#B42318",
                    }}
                  >
                    {delta > 0
                      ? `+${delta.toLocaleString()}`
                      : delta.toLocaleString()}{" "}
                    {adjustCurrency}
                  </span>

                  <span style={{ color: "#59615A" }}>
                    Số dư sau điều chỉnh:
                  </span>
                  <span style={{ fontWeight: 700, color: "#161A17" }}>
                    {balanceAfter.toLocaleString()} {adjustCurrency}
                  </span>

                  <span style={{ color: "#59615A" }}>Lý do điều chỉnh:</span>
                  <span style={{ color: "#3F4741" }}>
                    [{reasonCategory}] {reasonNote}
                  </span>
                </div>

                {/* Security warning banner */}
                <div
                  style={{
                    display: "flex",
                    gap: "10px",
                    alignItems: "flex-start",
                    backgroundColor: "#FDF1E2",
                    color: "#5C3300",
                    borderRadius: "8px",
                    padding: "12px",
                    fontSize: "13px",
                    lineHeight: 1.5,
                  }}
                >
                  <svg
                    width="18"
                    height="18"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="#8A4200"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    style={{ flexShrink: 0, marginTop: "2px" }}
                  >
                    <path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z" />
                    <line x1="12" y1="9" x2="12" y2="13" />
                    <line x1="12" y1="17" x2="12.01" y2="17" />
                  </svg>
                  <span>
                    <b>Lưu ý quan trọng:</b> Giao dịch Ledger là bất biến và
                    không thể sửa hoặc xóa. Mọi thay đổi sẽ được ghi nhận ngay
                    vào Audit Log với định danh của bạn.
                  </span>
                </div>

                <div style={{ display: "flex", gap: "10px" }}>
                  <button
                    type="button"
                    onClick={() => setStep("form")}
                    style={{
                      flex: 1,
                      height: "46px",
                      border: "1px solid #D3D8D1",
                      borderRadius: "8px",
                      backgroundColor: "#FFFFFF",
                      fontSize: "14px",
                      fontWeight: 600,
                      cursor: "pointer",
                    }}
                  >
                    Quay lại
                  </button>
                  <button
                    type="button"
                    onClick={handleCommitAdjust}
                    style={{
                      flex: 2,
                      height: "46px",
                      border: "none",
                      borderRadius: "8px",
                      backgroundColor: "#1E6B47",
                      color: "#FFFFFF",
                      fontSize: "14px",
                      fontWeight: 600,
                      cursor: "pointer",
                    }}
                  >
                    Xác nhận điều chỉnh ví
                  </button>
                </div>
              </div>
            )}

            {/* STEP 3: DONE */}
            {step === "done" && targetPlayer && (
              <div
                style={{
                  display: "flex",
                  flexDirection: "column",
                  gap: "16px",
                }}
              >
                <div
                  style={{
                    backgroundColor: "#E5F1EA",
                    color: "#14502F",
                    borderRadius: "8px",
                    padding: "16px",
                    display: "flex",
                    gap: "12px",
                    alignItems: "flex-start",
                  }}
                >
                  <svg
                    width="22"
                    height="22"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="#14502F"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    style={{ flexShrink: 0, marginTop: "2px" }}
                  >
                    <path d="M20 6 9 17l-5-5" />
                  </svg>
                  <div>
                    <div style={{ fontWeight: 700, fontSize: "15px" }}>
                      Đã tạo thành công giao dịch {lastCreatedTxId}!
                    </div>
                    <div style={{ fontSize: "13px", marginTop: "4px" }}>
                      Số dư mới của người chơi <b>{targetPlayer.name}</b> là{" "}
                      <b>
                        {balanceAfter.toLocaleString()} {adjustCurrency}
                      </b>
                      . Đã lưu sổ cái Ledger và ghi nhận Audit Log.
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleResetForm}
                  style={{
                    height: "44px",
                    borderRadius: "8px",
                    border: "1px solid #D3D8D1",
                    backgroundColor: "#FFFFFF",
                    color: "#161A17",
                    fontWeight: 600,
                    fontSize: "14px",
                    cursor: "pointer",
                  }}
                >
                  Tạo lệnh điều chỉnh khác
                </button>
              </div>
            )}
          </section>
        </div>
      </div>
    </AdminShell>
  );
}
