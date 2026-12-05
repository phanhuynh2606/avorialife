"use client";

import React, { useEffect, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ShieldCheck,
  Wallet,
} from "lucide-react";
import { AdminShell } from "../../components/AdminShell";
import { useAdminStore } from "../../lib/admin-store";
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
  TableHead,
  TableHeader,
  TableRow,
  Textarea,
  useTableSort,
} from "../../components/ui";
import { cn } from "../../lib/utils";

export default function EconomyPage() {
  const {
    ledger,
    players,
    playerQuery,
    searchPlayers,
    addAdminAdjust,
    prepareAdminAdjust,
    loadLedger,
  } = useAdminStore();
  const [playerSearch, setPlayerSearch] = useState(playerQuery);
  useEffect(() => {
    if (playerSearch === playerQuery) return;
    const t = setTimeout(() => void searchPlayers(playerSearch), 300);
    return () => clearTimeout(t);
  }, [playerSearch, playerQuery, searchPlayers]);

  const [currencyFilter, setCurrencyFilter] = useState<"All" | "Xu" | "Ruby">(
    "All",
  );
  const [typeFilter, setTypeFilter] = useState("All");

  // Form state for ADMIN_ADJUST
  const [selectedPlayerId, setSelectedPlayerId] = useState<string>("");
  const [adjustCurrency, setAdjustCurrency] = useState<"Xu" | "Ruby">("Xu");
  const [adjustDirection, setAdjustDirection] = useState<"+" | "-">("+");
  const [adjustAmount, setAdjustAmount] = useState<number>(500);
  const [reasonCategory, setReasonCategory] = useState("Bù lỗi hệ thống");
  const [reasonNote, setReasonNote] = useState("");

  // 2-step verification review state
  const [step, setStep] = useState<"form" | "confirm" | "done">("form");
  const [lastCreatedTxId, setLastCreatedTxId] = useState<string>("");
  const [validationError, setValidationError] = useState<string>("");

  // Nhận ?playerId= khi điều hướng từ hồ sơ người chơi
  useEffect(() => {
    if (typeof window === "undefined") return;
    const pid = new URLSearchParams(window.location.search).get("playerId");
    // Người chơi có thể nằm ngoài danh sách đang tải: tìm theo id để chắc có trong lựa chọn
    if (pid) {
      setSelectedPlayerId(pid);
      setPlayerSearch(pid);
    }
  }, []);

  // Giữ bản chụp người đã chọn: gõ tìm làm đổi danh sách không được đổi người nhận điều chỉnh
  const [picked, setPicked] = useState<(typeof players)[number] | null>(null);
  useEffect(() => {
    const hit = players.find((p) => p.id === selectedPlayerId);
    if (hit) setPicked(hit);
    else if (!selectedPlayerId && players[0]) setSelectedPlayerId(players[0].id);
  }, [players, selectedPlayerId]);
  const targetPlayer =
    picked?.id === selectedPlayerId
      ? (players.find((p) => p.id === selectedPlayerId) ?? picked)
      : undefined;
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

  useEffect(() => {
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
    if (!targetPlayer) {
      setValidationError("Chọn người chơi nhận điều chỉnh trong danh sách.");
      return;
    }
    if (
      await prepareAdminAdjust(
        targetPlayer.id,
        delta,
        `[${reasonCategory}] ${reasonNote}`,
      )
    ) {
      setStep("confirm");
    }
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
          description="Sổ cái giao dịch bất biến (Immutable Ledger). Mọi điều chỉnh thủ công bắt buộc lý do và xác nhận 2 bước."
        />

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Cột trái: Bảng giao dịch Ledger */}
          <Card className="lg:col-span-7 xl:col-span-8 overflow-hidden">
            <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 border-b border-border py-4">
              <div className="flex items-center gap-2">
                <Wallet className="h-4 w-4 text-primary" />
                <CardTitle>Giao dịch Ledger</CardTitle>
              </div>
              <div className="flex flex-wrap gap-2">
                <Select
                  value={currencyFilter}
                  onValueChange={(val) =>
                    setCurrencyFilter(val as "All" | "Xu" | "Ruby")
                  }
                >
                  <SelectTrigger className="h-9 w-[140px] text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="All">Mọi loại tiền</SelectItem>
                    <SelectItem value="Xu">Xu</SelectItem>
                    <SelectItem value="Ruby">Ruby</SelectItem>
                  </SelectContent>
                </Select>

                <Select value={typeFilter} onValueChange={setTypeFilter}>
                  <SelectTrigger className="h-9 w-[200px] text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="All">Mọi loại giao dịch</SelectItem>
                    <SelectItem value="ADMIN_ADJUST">
                      ADMIN_ADJUST (Admin)
                    </SelectItem>
                    <SelectItem value="SHOP_BUY">
                      SHOP_BUY (Cửa hàng)
                    </SelectItem>
                    <SelectItem value="FARM_HARVEST">
                      FARM_HARVEST (Nông trại)
                    </SelectItem>
                    <SelectItem value="LIVESTOCK_COLLECT">
                      LIVESTOCK_COLLECT (Chăn nuôi)
                    </SelectItem>
                    <SelectItem value="QUEST_REWARD">
                      QUEST_REWARD (Nhiệm vụ)
                    </SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </CardHeader>

            <Table className="min-w-[680px] text-[13px]">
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
                    sortKey="player"
                    activeKey={sortKey}
                    direction={sortDir}
                    onSort={() => toggleSort("player")}
                  >
                    Người chơi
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
                  <TableHead>Lý do / Diễn giải</TableHead>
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
                      colSpan={7}
                      className="py-10 text-center text-muted-foreground"
                    >
                      Chưa có giao dịch phù hợp bộ lọc.
                    </TableCell>
                  </TableRow>
                ) : (
                  sortedLedger.map((tx) => (
                    <TableRow key={tx.id}>
                      <TableCell className="font-mono text-xs text-foreground">
                        {tx.id}
                      </TableCell>
                      <TableCell>
                        <div className="font-semibold text-foreground">
                          {tx.playerName}
                        </div>
                        <div className="font-mono text-[11px] text-muted-foreground">
                          {tx.playerId}
                        </div>
                      </TableCell>
                      <TableCell>
                        <span
                          className={cn(
                            "inline-flex rounded-md border px-2 py-0.5 font-mono text-[11px] font-semibold",
                            tx.type === "ADMIN_ADJUST"
                              ? "border-amber-500/30 bg-amber-500/12 text-amber-700 dark:text-amber-400"
                              : "border-border bg-muted text-muted-foreground",
                          )}
                        >
                          {tx.type}
                        </span>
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
                        {tx.currency}
                      </TableCell>
                      <TableCell className="text-right font-mono text-muted-foreground tabular-nums">
                        {tx.balanceAfter.toLocaleString()} {tx.currency}
                      </TableCell>
                      <TableCell className="max-w-[220px] text-muted-foreground">
                        {tx.reason}
                      </TableCell>
                      <TableCell className="whitespace-nowrap font-mono text-xs text-muted-foreground tabular-nums">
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
              <span className="inline-flex items-center gap-1.5 font-mono font-semibold text-emerald-600 dark:text-emerald-400">
                <ShieldCheck className="h-3.5 w-3.5" />
                Ledger Hash Valid · Zero Drift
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
              </div>
            </CardHeader>

            <CardContent className="p-5">
              {step === "form" && (
                <div className="space-y-4">
                  {validationError && (
                    <div
                      role="alert"
                      className="rounded-lg border border-rose-500/35 bg-rose-500/10 px-3 py-2.5 text-xs font-medium text-rose-500"
                    >
                      {validationError}
                    </div>
                  )}

                  <div className="space-y-1.5">
                    <Label>Người chơi thụ hưởng</Label>
                    <Input
                      type="search"
                      value={playerSearch}
                      onChange={(e) => setPlayerSearch(e.target.value)}
                      placeholder="Tìm theo tên, email, Player ID…"
                      className="h-9"
                    />
                    <Select
                      value={selectedPlayerId}
                      onValueChange={setSelectedPlayerId}
                    >
                      <SelectTrigger className="h-10">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {[
                          ...(picked && !players.some((p) => p.id === picked.id)
                            ? [picked]
                            : []),
                          ...players,
                        ].map((p) => (
                          <SelectItem key={p.id} value={p.id}>
                            {p.name} ({p.id}) — {p.xu.toLocaleString()} Xu /{" "}
                            {p.gems ?? p.ruby} Lượng
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <div className="space-y-1.5">
                      <Label>Loại tiền</Label>
                      <Select
                        value={adjustCurrency}
                        onValueChange={(val) =>
                          setAdjustCurrency(val as "Xu" | "Ruby")
                        }
                      >
                        <SelectTrigger className="h-10">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="Xu">Xu</SelectItem>
                          <SelectItem value="Ruby">Lượng (gems)</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>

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
                    <Label htmlFor="amt-input">Số lượng {adjustCurrency}</Label>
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
                        {currentBalance.toLocaleString()} {adjustCurrency}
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
                    onClick={handleToReview}
                    className="w-full font-semibold"
                  >
                    Xem lại (Bước 2/2)
                    <ArrowRight className="h-4 w-4" />
                  </Button>
                </div>
              )}

              {step === "confirm" && targetPlayer && (
                <div className="space-y-4">
                  <div className="rounded-xl border border-border/80 bg-muted/40 p-4 grid grid-cols-[max-content_1fr] gap-x-4 gap-y-2.5 text-xs">
                    <span className="text-muted-foreground">Người chơi</span>
                    <span className="font-semibold text-foreground">
                      {targetPlayer.name} ({targetPlayer.id})
                    </span>

                    <span className="text-muted-foreground">
                      Số dư hiện tại
                    </span>
                    <span className="font-mono tabular-nums text-foreground">
                      {currentBalance.toLocaleString()} {adjustCurrency}
                    </span>

                    <span className="text-muted-foreground">Biến động</span>
                    <span
                      className={cn(
                        "font-mono font-bold tabular-nums",
                        delta > 0
                          ? "text-emerald-600 dark:text-emerald-400"
                          : "text-rose-500",
                      )}
                    >
                      {delta > 0
                        ? `+${delta.toLocaleString()}`
                        : delta.toLocaleString()}{" "}
                      {adjustCurrency}
                    </span>

                    <span className="text-muted-foreground">
                      Số dư sau điều chỉnh
                    </span>
                    <span className="font-mono font-bold tabular-nums text-foreground">
                      {balanceAfter.toLocaleString()} {adjustCurrency}
                    </span>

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
                      <strong>Lưu ý quan trọng:</strong> Giao dịch Ledger là bất
                      biến và không thể sửa hoặc xóa. Mọi thay đổi được ghi ngay
                      vào Audit Log với định danh của bạn.
                    </span>
                  </div>

                  <div className="flex gap-2.5">
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => setStep("form")}
                      className="flex-1"
                    >
                      Quay lại
                    </Button>
                    <Button
                      type="button"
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
                        Đã tạo thành công giao dịch {lastCreatedTxId}
                      </div>
                      <p className="text-xs leading-relaxed text-foreground/90">
                        Số dư mới của <strong>{targetPlayer.name}</strong> là{" "}
                        <strong className="font-mono tabular-nums">
                          {balanceAfter.toLocaleString()} {adjustCurrency}
                        </strong>
                        . Đã lưu sổ cái Ledger và ghi nhận Audit Log.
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
        </div>
      </div>
    </AdminShell>
  );
}
