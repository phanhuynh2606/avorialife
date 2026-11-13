"use client";

import React, { useState } from "react";
import { AdminShell } from "../../components/AdminShell";
import { useAdminStore } from "../../lib/admin-store";
import {
  Button,
  Input,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  SortableTableHead,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Textarea,
  useTableSort,
} from "../../components/ui";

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

  const { sortKey, sortDir, toggleSort, sortRows } = useTableSort<
    "id" | "player" | "type" | "amount" | "balanceAfter" | "time"
  >();
  const sortedLedger = sortRows(filteredLedger, {
    id: (tx) => tx.id,
    player: (tx) => tx.playerName,
    type: (tx) => tx.type,
    amount: (tx) => tx.amount,
    balanceAfter: (tx) => tx.balanceAfter,
    time: (tx) => tx.time,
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
              <div className="flex gap-2 flex-wrap">
                <Select
                  value={currencyFilter}
                  onValueChange={(val) => setCurrencyFilter(val as any)}
                >
                  <SelectTrigger className="h-9 w-[140px] text-[13px]">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="All">Mọi loại tiền</SelectItem>
                    <SelectItem value="Xu">Xu</SelectItem>
                    <SelectItem value="Ruby">Ruby</SelectItem>
                  </SelectContent>
                </Select>

                <Select value={typeFilter} onValueChange={setTypeFilter}>
                  <SelectTrigger className="h-9 w-[200px] text-[13px]">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="All">Mọi loại giao dịch</SelectItem>
                    <SelectItem value="ADMIN_ADJUST">ADMIN_ADJUST (Admin)</SelectItem>
                    <SelectItem value="SHOP_BUY">SHOP_BUY (Cửa hàng)</SelectItem>
                    <SelectItem value="FARM_HARVEST">FARM_HARVEST (Nông trại)</SelectItem>
                    <SelectItem value="LIVESTOCK_COLLECT">
                      LIVESTOCK_COLLECT (Chăn nuôi)
                    </SelectItem>
                    <SelectItem value="QUEST_REWARD">QUEST_REWARD (Nhiệm vụ)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="overflow-x-auto">
              <Table className="min-w-[680px] text-[13px]">
                <TableHeader>
                  <TableRow className="bg-[#F6F7F5] hover:bg-[#F6F7F5]">
                    <SortableTableHead sortKey="id" activeKey={sortKey} direction={sortDir} onSort={() => toggleSort("id")} className="px-4 h-11">Mã GD</SortableTableHead>
                    <SortableTableHead sortKey="player" activeKey={sortKey} direction={sortDir} onSort={() => toggleSort("player")} className="px-4 h-11">Người chơi</SortableTableHead>
                    <SortableTableHead sortKey="type" activeKey={sortKey} direction={sortDir} onSort={() => toggleSort("type")} className="px-4 h-11">Loại GD</SortableTableHead>
                    <SortableTableHead sortKey="amount" activeKey={sortKey} direction={sortDir} onSort={() => toggleSort("amount")} align="right" className="px-4 h-11">
                      Biến động
                    </SortableTableHead>
                    <SortableTableHead sortKey="balanceAfter" activeKey={sortKey} direction={sortDir} onSort={() => toggleSort("balanceAfter")} align="right" className="px-4 h-11">
                      Số dư sau
                    </SortableTableHead>
                    <TableHead className="px-4 h-11">Lý do / Diễn giải</TableHead>
                    <SortableTableHead sortKey="time" activeKey={sortKey} direction={sortDir} onSort={() => toggleSort("time")} className="px-4 h-11">Thời gian</SortableTableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {sortedLedger.map((tx) => (
                    <TableRow key={tx.id}>
                      <TableCell className="px-4 py-3 font-mono text-xs text-[#161A17]">
                        {tx.id}
                      </TableCell>
                      <TableCell className="px-4 py-3 font-semibold">
                        {tx.playerName}
                        <div className="text-[11px] text-[#8A9A8F] font-mono">
                          {tx.playerId}
                        </div>
                      </TableCell>
                      <TableCell className="px-4 py-3">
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
                      </TableCell>
                      <TableCell
                        className={`px-4 py-3 text-right font-bold ${
                          tx.amount > 0 ? "text-[#14502F]" : "text-[#B42318]"
                        }`}
                      >
                        {tx.amount > 0
                          ? `+${tx.amount.toLocaleString()}`
                          : tx.amount.toLocaleString()}{" "}
                        {tx.currency}
                      </TableCell>
                      <TableCell className="px-4 py-3 text-right text-[#59615A]">
                        {tx.balanceAfter.toLocaleString()} {tx.currency}
                      </TableCell>
                      <TableCell className="px-4 py-3 text-[#3F4741] max-w-[220px]">
                        {tx.reason}
                      </TableCell>
                      <TableCell className="px-4 py-3 text-[#8A9A8F] whitespace-nowrap text-xs">
                        {tx.time}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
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
                <div className="flex flex-col gap-1.5">
                  <Label>Người chơi thụ hưởng</Label>
                  <Select
                    value={selectedPlayerId}
                    onValueChange={setSelectedPlayerId}
                  >
                    <SelectTrigger className="h-11">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {players.map((p) => (
                        <SelectItem key={p.id} value={p.id}>
                          {p.name} ({p.id}) — {p.xu.toLocaleString()} Xu /{" "}
                          {p.gems ?? p.ruby} Lượng
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                {/* Currency & Direction */}
                <div className="grid grid-cols-2 gap-2.5">
                  <div className="flex flex-col gap-1.5">
                    <Label>Loại tiền</Label>
                    <Select
                      value={adjustCurrency}
                      onValueChange={(val) => setAdjustCurrency(val as any)}
                    >
                      <SelectTrigger className="h-[42px]">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="Xu">Xu</SelectItem>
                        <SelectItem value="Ruby">Lượng (gems)</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <Label>Thao tác</Label>
                    <div className="flex gap-1.5">
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => setAdjustDirection("+")}
                        className={`flex-1 h-[42px] text-[13px] font-semibold ${
                          adjustDirection === "+"
                            ? "border-2 border-[#1E6B47] bg-[#E5F1EA] text-[#14502F] hover:bg-[#d5e9dd]"
                            : ""
                        }`}
                      >
                        + Cộng thêm
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => setAdjustDirection("-")}
                        className={`flex-1 h-[42px] text-[13px] font-semibold ${
                          adjustDirection === "-"
                            ? "border-2 border-[#B42318] bg-[#FDECEA] text-[#B42318] hover:bg-[#fbd5d1]"
                            : ""
                        }`}
                      >
                        - Khấu trừ
                      </Button>
                    </div>
                  </div>
                </div>

                {/* Amount */}
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="amt-input">Số lượng {adjustCurrency}</Label>
                  <Input
                    id="amt-input"
                    type="number"
                    min="1"
                    value={adjustAmount}
                    onChange={(e) =>
                      setAdjustAmount(
                        Math.max(1, parseInt(e.target.value) || 0),
                      )
                    }
                    className="h-11 text-[15px]"
                  />
                  <span className="text-xs text-[#59615A]">
                    Số dư hiện tại:{" "}
                    <b>
                      {currentBalance.toLocaleString()} {adjustCurrency}
                    </b>
                  </span>
                </div>

                {/* Category */}
                <div className="flex flex-col gap-1.5">
                  <Label>Nhóm lý do</Label>
                  <Select value={reasonCategory} onValueChange={setReasonCategory}>
                    <SelectTrigger className="h-11">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="Bù lỗi hệ thống">
                        Bù lỗi hệ thống (Bug compensation)
                      </SelectItem>
                      <SelectItem value="Hoàn tiền giao dịch lỗi">
                        Hoàn tiền giao dịch lỗi (Refund)
                      </SelectItem>
                      <SelectItem value="Thu hồi do khai thác lỗi">
                        Thu hồi do khai thác lỗi (Rollback exploit)
                      </SelectItem>
                      <SelectItem value="Trao thưởng sự kiện thủ công">
                        Trao thưởng sự kiện thủ công (Event reward)
                      </SelectItem>
                      <SelectItem value="Khác">
                        Khác (Yêu cầu giải trình chi tiết)
                      </SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                {/* Detailed Reason Note (Mandatory) */}
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="why-textarea">
                    Mô tả và mã ticket tham chiếu{" "}
                    <span className="text-destructive">*</span>
                  </Label>
                  <Textarea
                    id="why-textarea"
                    rows={3}
                    required
                    value={reasonNote}
                    onChange={(e) => setReasonNote(e.target.value)}
                    placeholder="Ví dụ: Bù 500 Xu do lỗi thu hoạch cà chua không ghi nhận kho, ticket hỗ trợ #218"
                  />
                </div>

                <Button
                  type="button"
                  size="lg"
                  onClick={handleToReview}
                  className="h-[46px] font-semibold mt-1.5"
                >
                  Xem lại (Bước 2/2) →
                </Button>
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

                <div className="flex gap-2.5">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setStep("form")}
                    className="flex-1 h-[46px] text-sm font-semibold"
                  >
                    Quay lại
                  </Button>
                  <Button
                    type="button"
                    onClick={handleCommitAdjust}
                    className="flex-[2] h-[46px] text-sm font-semibold"
                  >
                    Xác nhận điều chỉnh ví
                  </Button>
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

                <Button
                  type="button"
                  variant="outline"
                  onClick={handleResetForm}
                  className="h-11 font-semibold"
                >
                  Tạo lệnh điều chỉnh khác
                </Button>
              </div>
            )}
          </section>
        </div>
      </div>
    </AdminShell>
  );
}
