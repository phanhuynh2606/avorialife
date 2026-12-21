"use client";

import React, { useEffect, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Copy,
  Wallet,
} from "lucide-react";
import { currencyLabel, ledgerLabel } from "../../constants/ledger-labels";
import { AdminShell } from "../../components/AdminShell";
import { useAdminStore, useCan } from "../../lib/admin-store";
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
  Label,
  PageHeader,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  SortableTableHead,
  Table,
  TableBody,
  TableCell,
  TableHeader,
  TableRow,
  Textarea,
  useTableSort,
} from "../../components/ui";
import { cn } from "../../lib/utils";

export default function EconomyPage() {
  const {
    ledger,
    showNotification,
    players,
    playerQuery,
    searchPlayers,
    addAdminAdjust,
    prepareAdminAdjust,
    loadLedger,
  } = useAdminStore();
  const canAdjust = useCan("players.adjust");
  const [playerSearch, setPlayerSearch] = useState("");
  const [picked, setPicked] = useState<(typeof players)[number] | null>(null);
  const [busy, setBusy] = useState(false);
  const [ledgerError, setLedgerError] = useState("");
  const [goldBefore, setGoldBefore] = useState("0");
  const term = playerSearch.trim();
  useEffect(() => {
    if (term.length < 2 || term === playerQuery) return;
    const timer = setTimeout(() => void searchPlayers(term), 300);
    return () => clearTimeout(timer);
  }, [term, playerQuery, searchPlayers]);

  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("playerId");
    if (!id) return;
    let active = true;
    setBusy(true);
    void searchPlayers(id).then(() => {
      if (!active) return;
      setBusy(false);
      const player = useAdminStore.getState().players.find((p) => p.id === id);
      if (player) setPicked(player);
      else showNotification("Không tìm thấy người chơi.", "error");
    });
    return () => {
      active = false;
    };
  }, [searchPlayers, showNotification]);

  async function copyId(value: string) {
    try {
      await navigator.clipboard.writeText(value);
      showNotification("Đã sao chép mã.");
    } catch {
      showNotification(
        "Không thể sao chép mã. Kiểm tra quyền trình duyệt.",
        "error",
      );
    }
  }

  const [currencyFilter, setCurrencyFilter] = useState("All");
  const [typeFilter, setTypeFilter] = useState("All");

  // Form state for ADMIN_ADJUST
  const [adjustDirection, setAdjustDirection] = useState<"+" | "-">("+");
  const [adjustAmount, setAdjustAmount] = useState<number>(500);
  const [reasonCategory, setReasonCategory] = useState("Bù lỗi hệ thống");
  const [reasonNote, setReasonNote] = useState("");

  // 2-step verification review state
  const [step, setStep] = useState<"form" | "confirm" | "done">("form");
  const [validationError, setValidationError] = useState<string>("");

  const targetPlayer =
    picked && (players.find((p) => p.id === picked.id) ?? picked);
  const currentBalance = targetPlayer?.xu ?? 0;
  const delta = adjustDirection === "+" ? adjustAmount : -adjustAmount;
  const playerLedger = ledgerError
    ? []
    : ledger.filter((tx) => tx.playerId === targetPlayer?.id);
  const filteredLedger = playerLedger.filter((item) => {
    const matchCur =
      currencyFilter === "All" ||
      currencyLabel(item.currency) === currencyFilter;
    const matchType = typeFilter === "All" || item.type === typeFilter;
    return matchCur && matchType;
  });

  const { sortKey, sortDir, toggleSort, sortRows } = useTableSort<
    "id" | "type" | "amount" | "balanceAfter" | "time"
  >();
  const sortedLedger = sortRows(filteredLedger, {
    id: (tx) => tx.id,
    type: (tx) => ledgerLabel(tx.type),
    amount: (tx) => tx.amount,
    balanceAfter: (tx) => tx.balanceAfter,
    time: (tx) => tx.time,
  });

  useEffect(() => {
    setLedgerError("");
    let active = true;
    if (targetPlayer)
      void loadLedger(targetPlayer.id).catch((error: Error) => {
        if (active) setLedgerError(error.message);
      });
    return () => {
      active = false;
    };
  }, [targetPlayer?.id, loadLedger]);

  const handleToReview = async () => {
    setValidationError("");
    if (!reasonNote.trim()) {
      setValidationError("Bắt buộc nhập mô tả lý do điều chỉnh cụ thể.");
      return;
    }
    if (!Number.isSafeInteger(adjustAmount) || adjustAmount <= 0) {
      setValidationError("Số lượng điều chỉnh phải lớn hơn 0.");
      return;
    }
    if (!targetPlayer) {
      setValidationError("Chọn người chơi nhận điều chỉnh trong danh sách.");
      return;
    }
    setBusy(true);
    const balance = await prepareAdminAdjust(
      targetPlayer.id,
      delta,
      `[${reasonCategory}] ${reasonNote}`,
    );
    setBusy(false);
    if (balance !== null) {
      if (BigInt(balance) + BigInt(delta) < 0n) {
        setValidationError("Số Xu cần trừ vượt quá số dư.");
        return;
      }
      setGoldBefore(balance);
      setStep("confirm");
    }
  };

  const handleCommitAdjust = async () => {
    if (!targetPlayer) return;
    const fullReason = `[${reasonCategory}] ${reasonNote}`;
    setBusy(true);
    const result = await addAdminAdjust(
      targetPlayer.id,
      "Xu",
      delta,
      fullReason,
    );
    setBusy(false);
    if (!result.success) return;
    setStep("done");
  };

  const handleResetForm = () => {
    setStep("form");
    setReasonNote("");
    setAdjustAmount(500);
    setAdjustDirection("+");
    setValidationError("");
  };

  const steps = [
    { id: "form", label: "1. Nhập thông tin" },
    { id: "confirm", label: "2. Xem lại" },
    { id: "done", label: "3. Hoàn tất" },
  ] as const;

  return (
    <AdminShell>
      <div className="space-y-6">
        <PageHeader
          title="Ví, Ledger & Điều chỉnh"
          description="Chọn người chơi để xem lịch sử giao dịch. Mọi điều chỉnh đều cần lý do và xác nhận."
        />

        <Card>
          <CardContent className="p-4 space-y-3">
            {targetPlayer ? (
              <>
                <div className="flex flex-wrap items-center gap-4">
                  <strong>
                    {targetPlayer.name} · Cấp {targetPlayer.level}
                  </strong>
                  <span className="text-sm">{targetPlayer.email}</span>
                  <span className="ml-auto font-semibold">
                    {currentBalance.toLocaleString("vi-VN")} Xu ·{" "}
                    {targetPlayer.gems ?? 0} Lượng
                  </span>
                  <Button
                    variant="outline"
                    disabled={busy || step === "confirm"}
                    onClick={() => {
                      setPicked(null);
                      handleResetForm();
                      setTypeFilter("All");
                      setCurrencyFilter("All");
                    }}
                  >
                    Đổi người chơi
                  </Button>
                </div>
                <details className="text-xs text-muted-foreground">
                  <summary className="cursor-pointer">
                    Chi tiết người chơi
                  </summary>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => copyId(targetPlayer.id)}
                  >
                    {targetPlayer.id}
                    <Copy className="size-3" /> Sao chép
                  </Button>
                </details>
              </>
            ) : (
              <>
                <Label htmlFor="wallet-player">Tìm người chơi</Label>
                <Input
                  id="wallet-player"
                  disabled={busy}
                  type="search"
                  className="mt-2"
                  value={playerSearch}
                  placeholder="Nhập ít nhất 2 ký tự tên hoặc email"
                  onChange={(e) => setPlayerSearch(e.target.value)}
                />
                {term.length >= 2 && term === playerQuery && (
                  <div className="max-h-72 overflow-y-auto divide-y">
                    {players.length === 0 && (
                      <p role="status">Không tìm thấy người chơi.</p>
                    )}
                    {players.slice(0, 10).map((player) => (
                      <button
                        type="button"
                        key={player.id}
                        className="flex flex-wrap w-full items-center gap-3 p-3 text-left text-sm hover:bg-muted"
                        onClick={() => {
                          setPicked(player);
                          setPlayerSearch("");
                        }}
                      >
                        <strong>{player.name}</strong>
                        <span>Cấp {player.level}</span>
                        <span className="text-muted-foreground">
                          {player.email}
                        </span>
                        <span className="ml-auto">
                          {player.xu.toLocaleString("vi-VN")} Xu ·{" "}
                          {player.gems ?? 0} Lượng
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </>
            )}
          </CardContent>
        </Card>
        {targetPlayer && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* Cột trái: Bảng giao dịch Ledger */}
            <Card
              className={cn(
                "overflow-hidden",
                canAdjust ? "lg:col-span-7 xl:col-span-8" : "lg:col-span-12",
              )}
            >
              <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 border-b border-border py-4">
                <div className="flex items-center gap-2">
                  <Wallet className="h-4 w-4 text-primary" />
                  <CardTitle>Lịch sử giao dịch</CardTitle>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Select
                    value={currencyFilter}
                    onValueChange={setCurrencyFilter}
                  >
                    <SelectTrigger className="h-9 w-[140px] text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="All">Mọi loại tiền</SelectItem>
                      <SelectItem value="Xu">Xu</SelectItem>
                      <SelectItem value="Lượng">Lượng</SelectItem>
                      <SelectItem value="Phiếu">Phiếu</SelectItem>
                    </SelectContent>
                  </Select>

                  <Select value={typeFilter} onValueChange={setTypeFilter}>
                    <SelectTrigger className="h-9 w-[200px] text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="All">Mọi loại giao dịch</SelectItem>
                      {[...new Set(playerLedger.map((tx) => tx.type))].map(
                        (type) => (
                          <SelectItem key={type} value={type}>
                            {ledgerLabel(type)}
                          </SelectItem>
                        ),
                      )}
                    </SelectContent>
                  </Select>
                </div>
              </CardHeader>

              <Table className="table-fixed text-[13px] [&_th]:px-2 [&_td]:px-2 [&_td]:break-words">
                <TableHeader>
                  <TableRow>
                    <SortableTableHead
                      sortKey="id"
                      activeKey={sortKey}
                      direction={sortDir}
                      onSort={() => toggleSort("id")}
                    >
                      Mã GD
                    </SortableTableHead>
                    <SortableTableHead
                      sortKey="type"
                      activeKey={sortKey}
                      direction={sortDir}
                      onSort={() => toggleSort("type")}
                    >
                      Loại GD
                    </SortableTableHead>
                    <SortableTableHead
                      sortKey="amount"
                      activeKey={sortKey}
                      direction={sortDir}
                      onSort={() => toggleSort("amount")}
                      align="right"
                    >
                      Biến động
                    </SortableTableHead>
                    <SortableTableHead
                      sortKey="balanceAfter"
                      activeKey={sortKey}
                      direction={sortDir}
                      onSort={() => toggleSort("balanceAfter")}
                      align="right"
                    >
                      Số dư sau
                    </SortableTableHead>
                    <SortableTableHead
                      sortKey="time"
                      activeKey={sortKey}
                      direction={sortDir}
                      onSort={() => toggleSort("time")}
                    >
                      Thời gian
                    </SortableTableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {sortedLedger.length === 0 ? (
                    <TableRow>
                      <TableCell
                        colSpan={5}
                        className="py-10 text-center text-muted-foreground"
                      >
                        {ledgerError || "Chưa có giao dịch phù hợp bộ lọc."}
                      </TableCell>
                    </TableRow>
                  ) : (
                    sortedLedger.map((tx, index) => (
                      <TableRow key={tx.id + index}>
                        <TableCell className="font-mono text-xs text-foreground">
                          <button
                            type="button"
                            className="inline-flex items-center gap-1 hover:text-primary"
                            aria-label={`Sao chép mã giao dịch ${tx.id.slice(0, 8)}`}
                            onClick={() => copyId(tx.id)}
                          >
                            {tx.id.slice(0, 8)}
                            <Copy className="size-3" />
                          </button>
                        </TableCell>
                        <TableCell>
                          <details>
                            <summary className="cursor-pointer">
                              {ledgerLabel(tx.type)}
                            </summary>
                            <button
                              type="button"
                              onClick={() => copyId(tx.type)}
                              aria-label="Sao chép mã loại giao dịch"
                              className="break-all text-xs text-muted-foreground"
                            >
                              {tx.type} <Copy className="inline size-3" />
                            </button>
                          </details>
                          {tx.reason !== tx.type && (
                            <p className="text-muted-foreground">
                              {ledgerLabel(tx.reason)}
                            </p>
                          )}
                        </TableCell>
                        <TableCell
                          className={cn(
                            "text-right font-mono font-bold tabular-nums",
                            tx.amount > 0
                              ? "text-emerald-600 dark:text-emerald-400"
                              : "text-rose-600 dark:text-rose-400",
                          )}
                        >
                          {tx.amount > 0
                            ? `+${tx.amount.toLocaleString()}`
                            : tx.amount.toLocaleString()}{" "}
                          {currencyLabel(tx.currency)}
                        </TableCell>
                        <TableCell className="text-right font-mono text-muted-foreground tabular-nums">
                          {tx.balanceAfter.toLocaleString()}{" "}
                          {currencyLabel(tx.currency)}
                        </TableCell>
                        <TableCell className="font-mono text-xs text-muted-foreground tabular-nums">
                          {tx.time}
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border px-5 py-3 text-xs text-muted-foreground">
              <span className="tabular-nums">
                {filteredLedger.length} giao dịch hiển thị
              </span>
            </div>
          </Card>

          {/* Cột phải: Form điều chỉnh ADMIN_ADJUST 2 bước */}
          <Card className="lg:col-span-5 xl:col-span-4">
            <CardHeader className="border-b border-border pb-4">
              <CardTitle>Điều chỉnh ví (ADMIN_ADJUST)</CardTitle>
              <CardDescription>
                Bắt buộc nhập lý do + xác nhận 2 bước theo yêu cầu Task 42.
              </CardDescription>

              {/* Stepper */}
              <div className="flex flex-wrap items-center gap-1.5 pt-2">
                {steps.map((s) => {
                  const isCurrent = step === s.id;
                  const isPast =
                    (s.id === "form" && step !== "form") ||
                    (s.id === "confirm" && step === "done");
                  return (
                    <span
                      key={s.id}
                      className={cn(
                        "rounded-full border px-2.5 py-0.5 text-[11px] font-semibold transition-colors",
                        isCurrent
                          ? "border-primary bg-primary text-primary-foreground"
                          : isPast
                            ? "border-emerald-500/30 bg-emerald-500/12 text-emerald-600 dark:text-emerald-400"
                            : "border-border bg-muted/50 text-muted-foreground",
                      )}
                    >
                      {s.label}
                    </span>
                  );
                })}
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border px-5 py-3 text-xs text-muted-foreground">
                <span className="tabular-nums">
                  {filteredLedger.length} giao dịch hiển thị
                </span>
              </div>
            </Card>

            {/* Cột phải: Form điều chỉnh ADMIN_ADJUST 2 bước */}
            {canAdjust && (
              <Card className="lg:col-span-5 xl:col-span-4">
                <CardHeader className="border-b border-border pb-4">
                  <CardTitle>Cộng/Trừ Xu cho người chơi</CardTitle>
                  <CardDescription>
                    Xu cộng được gửi qua thư. Xu trừ được khấu trừ trực tiếp.
                  </CardDescription>

                  {/* Stepper */}
                  <div className="flex flex-wrap items-center gap-1.5 pt-2">
                    {steps.map((s) => {
                      const isCurrent = step === s.id;
                      const isPast =
                        (s.id === "form" && step !== "form") ||
                        (s.id === "confirm" && step === "done");
                      return (
                        <span
                          key={s.id}
                          className={cn(
                            "rounded-full border px-2.5 py-0.5 text-[11px] font-semibold transition-colors",
                            isCurrent
                              ? "border-primary bg-primary text-primary-foreground"
                              : isPast
                                ? "border-emerald-500/30 bg-emerald-500/12 text-emerald-600 dark:text-emerald-400"
                                : "border-border bg-muted/50 text-muted-foreground",
                          )}
                        >
                          {s.label}
                        </span>
                      );
                    })}
                  </div>
                </CardHeader>

                <CardContent className="p-5">
                  {step === "form" && (
                    <fieldset disabled={busy} className="space-y-4">
                      {validationError && (
                        <div
                          role="alert"
                          className="rounded-lg border border-rose-500/35 bg-rose-500/10 px-3 py-2.5 text-xs font-medium text-rose-500"
                        >
                          {validationError}
                        </div>
                      )}

                      <div>
                        <div className="space-y-1.5">
                          <Label>Thao tác</Label>
                          <div className="grid grid-cols-2 gap-1.5">
                            <button
                              type="button"
                              onClick={() => setAdjustDirection("+")}
                              className={cn(
                                "h-10 rounded-lg border text-xs font-semibold transition-all cursor-pointer",
                                adjustDirection === "+"
                                  ? "border-emerald-500/60 bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
                                  : "border-border bg-muted/30 text-muted-foreground hover:text-foreground",
                              )}
                            >
                              + Cộng
                            </button>
                            <button
                              type="button"
                              onClick={() => setAdjustDirection("-")}
                              className={cn(
                                "h-10 rounded-lg border text-xs font-semibold transition-all cursor-pointer",
                                adjustDirection === "-"
                                  ? "border-rose-500/60 bg-rose-500/15 text-rose-500"
                                  : "border-border bg-muted/30 text-muted-foreground hover:text-foreground",
                              )}
                            >
                              - Trừ
                            </button>
                          </div>
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        <Label htmlFor="amt-input">Số lượng Xu</Label>
                        <Input
                          id="amt-input"
                          type="number"
                          min="1"
                          value={adjustAmount}
                          onChange={(e) =>
                            setAdjustAmount(
                              Math.max(1, parseInt(e.target.value, 10) || 0),
                            )
                          }
                          className="h-10 font-mono text-base font-bold tabular-nums"
                        />
                        <p className="text-xs text-muted-foreground tabular-nums">
                          Số dư hiện tại:{" "}
                          <strong className="font-mono text-foreground">
                            {currentBalance.toLocaleString()} Xu
                          </strong>
                        </p>
                      </div>

                      <div className="space-y-1.5">
                        <Label>Nhóm lý do</Label>
                        <Select
                          value={reasonCategory}
                          onValueChange={setReasonCategory}
                        >
                          <SelectTrigger className="h-10">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="Bù lỗi hệ thống">
                              Bù lỗi hệ thống
                            </SelectItem>
                            <SelectItem value="Hoàn tiền giao dịch lỗi">
                              Hoàn tiền giao dịch lỗi
                            </SelectItem>
                            <SelectItem value="Thu hồi do khai thác lỗi">
                              Thu hồi do khai thác lỗi
                            </SelectItem>
                            <SelectItem value="Trao thưởng sự kiện thủ công">
                              Trao thưởng sự kiện thủ công
                            </SelectItem>
                            <SelectItem value="Khác">
                              Khác (Yêu cầu giải trình chi tiết)
                            </SelectItem>
                          </SelectContent>
                        </Select>
                      </div>

                      <div className="space-y-1.5">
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
                        disabled={busy}
                        onClick={handleToReview}
                        className="w-full font-semibold"
                      >
                        Xem lại
                        <ArrowRight className="h-4 w-4" />
                      </Button>
                    </fieldset>
                  )}

                  {step === "confirm" && targetPlayer && (
                    <div className="space-y-4">
                      <div className="rounded-xl border border-border/80 bg-muted/40 p-4 grid grid-cols-[max-content_1fr] gap-x-4 gap-y-2.5 text-xs">
                        <span className="text-muted-foreground">
                          Người chơi
                        </span>
                        <span className="font-semibold text-foreground">
                          {targetPlayer.name}
                        </span>
                        <div className="col-span-2 text-base font-bold tabular-nums">
                          Số dư {BigInt(goldBefore).toLocaleString("vi-VN")} →{" "}
                          {(BigInt(goldBefore) + BigInt(delta)).toLocaleString(
                            "vi-VN",
                          )}{" "}
                          Xu
                        </div>
                        <p className="col-span-2">
                          {delta > 0
                            ? `Cộng ${delta.toLocaleString("vi-VN")} Xu khi người chơi nhận thư.`
                            : `Trừ ${(-delta).toLocaleString("vi-VN")} Xu ngay khi xác nhận.`}
                        </p>
                        <span className="text-muted-foreground">
                          Lý do điều chỉnh
                        </span>
                        <span className="text-foreground/90">
                          [{reasonCategory}] {reasonNote}
                        </span>
                      </div>

                      <div className="flex items-start gap-2.5 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3.5 text-xs text-amber-800 dark:text-amber-300 leading-relaxed">
                        <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-amber-500" />
                        <span>
                          <strong>Lưu ý quan trọng:</strong> Lịch sử giao dịch
                          là bất biến và không thể sửa hoặc xóa. Mọi thay đổi
                          được ghi ngay vào Audit Log với định danh của bạn.
                        </span>
                      </div>

                      <div className="flex gap-2.5">
                        <Button
                          type="button"
                          variant="outline"
                          disabled={busy}
                          onClick={() => setStep("form")}
                          className="flex-1"
                        >
                          Quay lại
                        </Button>
                        <Button
                          type="button"
                          disabled={busy}
                          onClick={handleCommitAdjust}
                          className="flex-[2] font-semibold"
                        >
                          Xác nhận điều chỉnh ví
                        </Button>
                      </div>
                    </div>
                  )}

                  {step === "done" && targetPlayer && (
                    <div className="space-y-4">
                      <div className="flex items-start gap-3 rounded-xl border border-emerald-500/30 bg-emerald-500/12 p-4">
                        <CheckCircle2 className="h-5 w-5 shrink-0 mt-0.5 text-emerald-500" />
                        <div className="space-y-1 text-sm">
                          <div className="font-bold text-emerald-700 dark:text-emerald-400">
                            {delta > 0
                              ? "Đã gửi Xu vào Hộp thư"
                              : "Đã trừ Xu khỏi ví"}
                          </div>
                          <p className="text-xs leading-relaxed text-foreground/90">
                            {targetPlayer.name} ·{" "}
                            {Math.abs(delta).toLocaleString("vi-VN")} Xu
                          </p>
                        </div>
                      </div>

                      <Button
                        type="button"
                        variant="outline"
                        onClick={handleResetForm}
                        className="w-full"
                      >
                        Tạo lệnh điều chỉnh khác
                      </Button>
                    </div>
                  )}
                </CardContent>
              </Card>
            )}
          </div>
        )}
      </div>
    </AdminShell>
  );
}
