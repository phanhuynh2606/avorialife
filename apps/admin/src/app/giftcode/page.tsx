"use client";

import { EmptyList } from "../../components/EmptyList";
import React, { useEffect, useState } from "react";
import { Check, Copy, Gift, Plus, Users, X } from "lucide-react";
import { AdminShell } from "../../components/AdminShell";
import { useAdminStore } from "../../lib/admin-store";
import { useRewardItems } from "../../hooks/use-reward-items";
import { adminApi } from "../../lib/admin-api";
import { GiftcodeItem } from "../../lib/admin-mock-data";
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
  Label,
  Modal,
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
  Tabs,
  useTableSort,
} from "../../components/ui";
import { cn } from "../../lib/utils";

export default function GiftcodePage() {
  const {
    loading,
    accessDenied,
    loadErrors,
    giftcodes,
    createGiftcode,
    setGiftcodeEnabled,
    showNotification,
  } = useAdminStore();
  const [claimsStatus, setClaimsStatus] = useState("Đang tải…");
  const [claims, setClaims] = useState<
    { code: string; playerId: string; player: string; redeemedAt: string }[]
  >([]);
  // Tải lại khi danh sách mã đổi (vừa tạo/bật/tắt) để số lượt nhập khớp
  useEffect(() => {
    let active = true;
    setClaimsStatus("Đang tải…");
    adminApi<typeof claims>("giftcodes/redemptions")
      .then((rows) => {
        if (active) {
          setClaims(rows);
          setClaimsStatus("");
        }
      })
      .catch(() => {
        if (active) {
          setClaims([]);
          setClaimsStatus("Lỗi tải lượt nhập mã.");
        }
      });
    return () => {
      active = false;
    };
  }, [giftcodes]);

  const handleToggle = (id: string, enable: boolean) => {
    const reason = window
      .prompt(enable ? "Lý do bật lại mã?" : "Lý do tắt mã?")
      ?.trim();
    if (!reason || reason.length < 5) {
      if (reason !== undefined) {
        showNotification("Lý do tối thiểu 5 ký tự", "error");
      }
      return;
    }
    setGiftcodeEnabled(id, enable, reason);
  };

  const [kindFilter, setKindFilter] = useState<string>("all");
  const [copiedCode, setCopiedCode] = useState<string | null>(null);

  const [newCode, setNewCode] = useState("");
  const [newKind, setNewKind] = useState<"newbie" | "event" | "compensation">(
    "event",
  );
  const [newXu, setNewXu] = useState("");
  const [newLimit, setNewLimit] = useState("");
  const [noExpiry, setNoExpiry] = useState(false);
  const [reason, setReason] = useState("");
  const [review, setReview] = useState<GiftcodeItem | null>(null);
  const [saving, setSaving] = useState(false);
  const [newStart, setNewStart] = useState("");
  const [newExpiry, setNewExpiry] = useState("");
  const { findItem, suggestions } = useRewardItems();
  const [items, setItems] = useState<{ name: string; quantity: number }[]>([]);

  const filteredCodes = giftcodes.filter((g) => {
    if (kindFilter === "all") return true;
    return g.kind === kindFilter;
  });

  const { sortKey, sortDir, toggleSort, sortRows } = useTableSort<
    "code" | "kind" | "reward" | "used" | "expiresAt" | "status"
  >();
  const sortedCodes = sortRows(filteredCodes, {
    code: (c) => c.code,
    kind: (c) => c.kindLabel,
    reward: (c) => c.xuReward,
    used: (c) => c.usedCount,
    expiresAt: (c) => c.expiresAt,
    status: (c) => c.status,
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

  const rewards = items.flatMap(({ name, quantity }) => {
    const item = findItem(name);
    return item ? [{ name: item.code, quantity }] : [];
  });
  const unknownItems = items.filter((i) => i.name.trim() && !findItem(i.name));

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (saving || unknownItems.length) return;
    if (rewards.length !== items.length)
      return showNotification("Chọn vật phẩm hoặc xóa dòng trống.", "error");
    if (reason.trim().length < 5)
      return showNotification("Lý do tối thiểu 5 ký tự", "error");
    if (!Number(newXu) && !items.length)
      return showNotification("Nhập Xu hoặc thêm vật phẩm để tặng.", "error");

    const kindMap: Record<string, string> = {
      newbie: "Tân thủ",
      event: "Sự kiện",
      compensation: "Đền bù",
    };

    const item: GiftcodeItem = {
      code: newCode.trim().toUpperCase(),
      kind: newKind,
      kindLabel: kindMap[newKind] || "Sự kiện",
      xuReward: Number(newXu),
      items: rewards,
      usedCount: 0,
      maxUses: Number(newLimit),
      expiresAt: noExpiry ? "" : newExpiry,
      status: "active",
    };

    setReview(item);
  };

  const confirmCreate = async () => {
    if (!review || saving) return;
    setSaving(true);
    const created = await createGiftcode({
      ...review,
      startsOn: newStart,
      endsOn: review.expiresAt,
      reason: reason.trim(),
    });
    setSaving(false);
    setReview(null);
    if (created) {
      setNewCode("");
      setNewXu("");
      setNewLimit("");
      setNewStart("");
      setNewExpiry("");
      setNoExpiry(false);
      setItems([]);
      setReason("");
    }
  };

  return (
    <AdminShell>
      <div className="space-y-6">
        <PageHeader
          title="Quản lý Giftcode"
          description="Tạo mã quà tặng và theo dõi lượt sử dụng."
        >
          <Tabs
            items={[
              { id: "all", label: "Tất cả mã" },
              { id: "newbie", label: "Tân thủ" },
              { id: "event", label: "Sự kiện" },
              { id: "compensation", label: "Đền bù" },
            ]}
            activeId={kindFilter}
            onChange={(id) => setKindFilter(id)}
          />
        </PageHeader>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Cột trái: Danh sách mã + Lượt nhập gần đây */}
          <div className="lg:col-span-8 space-y-5">
            <Card className="overflow-hidden">
              <CardHeader className="flex flex-row items-center justify-between gap-3 border-b border-border py-4">
                <CardTitle>
                  Danh sách mã quà tặng ({filteredCodes.length})
                </CardTitle>
                <span className="text-xs text-muted-foreground">
                  Mỗi người chỉ nhập một lần
                </span>
              </CardHeader>

              <Table className="text-[13px]">
                <TableHeader>
                  <TableRow>
                    <SortableTableHead
                      sortKey="code"
                      activeKey={sortKey}
                      direction={sortDir}
                      onSort={() => toggleSort("code")}
                    >
                      Mã quà tặng
                    </SortableTableHead>
                    <SortableTableHead
                      sortKey="kind"
                      activeKey={sortKey}
                      direction={sortDir}
                      onSort={() => toggleSort("kind")}
                    >
                      Loại
                    </SortableTableHead>
                    <SortableTableHead
                      sortKey="reward"
                      activeKey={sortKey}
                      direction={sortDir}
                      onSort={() => toggleSort("reward")}
                    >
                      Phần thưởng
                    </SortableTableHead>
                    <SortableTableHead
                      sortKey="used"
                      activeKey={sortKey}
                      direction={sortDir}
                      onSort={() => toggleSort("used")}
                    >
                      Đã nhập / Hạn mức
                    </SortableTableHead>
                    <SortableTableHead
                      sortKey="expiresAt"
                      activeKey={sortKey}
                      direction={sortDir}
                      onSort={() => toggleSort("expiresAt")}
                    >
                      Hạn dùng
                    </SortableTableHead>
                    <SortableTableHead
                      sortKey="status"
                      activeKey={sortKey}
                      direction={sortDir}
                      onSort={() => toggleSort("status")}
                    >
                      Trạng thái
                    </SortableTableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {!sortedCodes.length && (
                    <TableRow>
                      <TableCell colSpan={6}>
                        <EmptyList
                          denied={accessDenied.includes("Giftcode")}
                          loading={loading}
                          error={
                            loadErrors.includes("Giftcode")
                              ? "Không tải được mã quà tặng."
                              : undefined
                          }
                          filters={
                            {
                              newbie: "Tân thủ",
                              event: "Sự kiện",
                              compensation: "Đền bù",
                            }[kindFilter]
                          }
                          clear={() => setKindFilter("all")}
                        />
                      </TableCell>
                    </TableRow>
                  )}
                  {sortedCodes.map((c) => {
                    const usagePct = Math.min(
                      100,
                      Math.round((c.usedCount / Math.max(1, c.maxUses)) * 100),
                    );
                    // maxUses 0 = không giới hạn lượt
                    const full = c.maxUses > 0 && c.usedCount >= c.maxUses;
                    return (
                      <TableRow key={c.code}>
                        <TableCell>
                          <div className="flex items-center gap-1.5">
                            <span className="font-mono text-sm font-bold text-primary">
                              {c.code}
                            </span>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              onClick={() => handleCopy(c.code)}
                              title="Sao chép mã"
                              aria-label={`Sao chép mã ${c.code}`}
                              className="h-6 w-6 text-muted-foreground hover:text-foreground"
                            >
                              {copiedCode === c.code ? (
                                <Check className="h-3.5 w-3.5 text-emerald-500" />
                              ) : (
                                <Copy className="h-3.5 w-3.5" />
                              )}
                            </Button>
                          </div>
                        </TableCell>
                        <TableCell>
                          <span className="rounded-md bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                            {c.kindLabel}
                          </span>
                        </TableCell>
                        <TableCell>
                          <div className="font-mono font-semibold text-foreground tabular-nums">
                            +{c.xuReward.toLocaleString()} Xu
                          </div>
                          {c.items.length > 0 && (
                            <div className="text-[11px] text-muted-foreground">
                              {c.items
                                .map((it) => `${it.name} ×${it.quantity}`)
                                .join(", ")}
                            </div>
                          )}
                        </TableCell>
                        <TableCell>
                          <div className="font-mono text-xs font-semibold tabular-nums text-foreground">
                            {c.usedCount.toLocaleString()} /{" "}
                            {c.maxUses > 0
                              ? `${c.maxUses.toLocaleString()} (còn ${Math.max(0, c.maxUses - c.usedCount).toLocaleString()})`
                              : "không giới hạn"}
                          </div>
                          <div className="mt-1.5 h-1.5 w-24 overflow-hidden rounded-full bg-muted">
                            <div
                              style={{ width: `${usagePct}%` }}
                              className={cn(
                                "h-full rounded-full",
                                full ? "bg-rose-500" : "bg-primary",
                              )}
                            />
                          </div>
                        </TableCell>
                        <TableCell className="font-mono text-xs text-muted-foreground tabular-nums">
                          {c.expiresAt}
                        </TableCell>
                        <TableCell>
                          <div className="flex items-center gap-2">
                            <span
                              className={cn(
                                "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold",
                                c.status === "active"
                                  ? "border-emerald-500/25 bg-emerald-500/12 text-emerald-600 dark:text-emerald-400"
                                  : "border-rose-500/30 bg-rose-500/12 text-rose-500",
                              )}
                            >
                              {c.status === "active"
                                ? "Đang chạy"
                                : c.status === "scheduled"
                                  ? "Chưa tới ngày"
                                  : c.status === "disabled"
                                    ? "Đã tắt"
                                    : "Hết hạn"}
                            </span>
                            {c.id && c.status !== "expired" && (
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() =>
                                  handleToggle(c.id!, c.status === "disabled")
                                }
                                className="h-6 px-2 text-[11px]"
                              >
                                {c.status === "disabled" ? "Bật lại" : "Tắt"}
                              </Button>
                            )}
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </Card>

            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="flex items-center gap-2">
                  <Users className="h-4 w-4 text-primary" />
                  Lượt nhập gần đây
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2">
                {claims.length === 0 && (
                  <p className="text-xs text-muted-foreground">
                    {claimsStatus || "Chưa có dữ liệu."}
                  </p>
                )}
                {claims.map((r) => (
                  <div
                    key={`${r.code}-${r.playerId}`}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/70 bg-muted/35 px-3.5 py-2.5 text-xs"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-foreground">
                        {r.player}
                      </span>
                      <span className="font-mono text-muted-foreground">
                        {r.code}
                      </span>
                    </div>
                    <span className="font-mono text-muted-foreground tabular-nums">
                      {new Date(r.redeemedAt).toLocaleString("vi-VN")}
                    </span>
                  </div>
                ))}
              </CardContent>
            </Card>
          </div>

          {/* Cột phải: Form tạo mã mới */}
          <Card className="lg:col-span-4">
            <CardHeader className="border-b border-border pb-4">
              <CardTitle className="flex items-center gap-2">
                <Gift className="h-4 w-4 text-primary" />
                Tạo mã Giftcode mới
              </CardTitle>
              <CardDescription>
                Mọi người chơi có mã đều có thể nhận quà một lần trong thời hạn.
                Mục đích phát hành không giới hạn người nhận.
              </CardDescription>
            </CardHeader>

            <CardContent className="p-5">
              <form onSubmit={handleCreateSubmit} className="space-y-4">
                <div className="space-y-1.5">
                  <Label>Mã quà tặng (chữ hoa)</Label>
                  <Input
                    type="text"
                    required
                    pattern="[A-Za-z0-9_\-]{4,32}"
                    title="4–32 chữ cái Latin, chữ số, dấu gạch nối hoặc gạch dưới"
                    placeholder="VD: TET2027, TRIAN100K"
                    value={newCode}
                    onChange={(e) => setNewCode(e.target.value.toUpperCase())}
                    className="font-mono font-bold tracking-wider"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label>Mục đích phát hành</Label>
                  <Select
                    value={newKind}
                    onValueChange={(val) =>
                      setNewKind(val as "newbie" | "event" | "compensation")
                    }
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="event">Sự kiện cộng đồng</SelectItem>
                      <SelectItem value="newbie">Chào đón Tân thủ</SelectItem>
                      <SelectItem value="compensation">
                        Đền bù bảo trì / lỗi
                      </SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div className="space-y-1.5">
                    <Label>Thưởng Xu mỗi người</Label>
                    <Input
                      type="number"
                      min={0}
                      aria-label="Thưởng Xu mỗi người"
                      required
                      value={newXu}
                      onChange={(e) => setNewXu(e.target.value)}
                      className="font-mono tabular-nums"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label>Hạn mức nhập</Label>
                    <Input
                      type="number"
                      min={1}
                      aria-label="Hạn mức nhập"
                      required
                      value={newLimit}
                      onChange={(e) => setNewLimit(e.target.value)}
                      className="font-mono tabular-nums"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div className="space-y-1.5">
                    <Label>Bắt đầu (bỏ trống = ngay)</Label>
                    <Input
                      type="date"
                      value={newStart}
                      onChange={(e) => setNewStart(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label>Hết hạn</Label>
                    <Input
                      type="date"
                      min={newStart || undefined}
                      aria-label="Hết hạn"
                      required={!noExpiry}
                      disabled={noExpiry}
                      value={noExpiry ? "" : newExpiry}
                      onChange={(e) => setNewExpiry(e.target.value)}
                    />
                  </div>
                </div>
                <p className="text-[11px] text-muted-foreground">
                  Tính theo giờ Việt Nam (UTC+7): bắt đầu 00:00, hết hạn 23:59
                  của ngày chọn.
                </p>

                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={noExpiry}
                    onChange={(e) => setNoExpiry(e.target.checked)}
                  />
                  Không hết hạn
                </label>
                <label className="grid gap-1 text-sm">
                  Lý do phát hành
                  <Input
                    required
                    minLength={5}
                    maxLength={500}
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                  />
                </label>
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <Label>Vật phẩm đính kèm</Label>
                    <Button
                      type="button"
                      variant="link"
                      size="sm"
                      onClick={handleAddItem}
                      className="h-auto p-0 text-xs font-semibold"
                    >
                      + Thêm vật phẩm
                    </Button>
                  </div>

                  {items.map((it, idx) => (
                    <div key={idx} className="flex items-center gap-2">
                      <Input
                        type="text"
                        required
                        value={it.name}
                        list="reward-items"
                        placeholder="Gõ tên hoặc mã vật phẩm…"
                        aria-label="Tên hoặc mã vật phẩm"
                        title={findItem(it.name)?.name}
                        onChange={(e) => {
                          const copy = [...items];
                          if (copy[idx]) {
                            copy[idx] = { ...copy[idx], name: e.target.value };
                            setItems(copy);
                          }
                        }}
                        className={cn(
                          "flex-[2] font-mono text-xs",
                          unknownItems.includes(it) && "border-rose-500",
                        )}
                      />
                      <Input
                        type="number"
                        min={1}
                        aria-label="Số lượng vật phẩm"
                        required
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
                        className="w-16 font-mono text-xs tabular-nums px-2"
                      />
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        onClick={() => handleRemoveItem(idx)}
                        aria-label="Xóa vật phẩm"
                        className="h-8 w-8 text-muted-foreground hover:text-rose-500"
                      >
                        <X className="h-4 w-4" />
                      </Button>
                    </div>
                  ))}
                  {suggestions}
                  {unknownItems.length > 0 && (
                    <p role="alert" className="text-xs text-rose-500">
                      Chưa xác định được vật phẩm:{" "}
                      {unknownItems.map((i) => i.name).join(", ")}. Chọn từ danh
                      sách gợi ý.
                    </p>
                  )}
                </div>

                <Button
                  type="submit"
                  size="lg"
                  disabled={unknownItems.length > 0}
                  className="w-full font-semibold"
                >
                  <Plus className="h-4 w-4" />
                  Xem lại mã
                </Button>
              </form>
            </CardContent>
          </Card>
        </div>
      </div>
      <Modal
        title="Xem lại mã quà tặng"
        isOpen={!!review}
        onClose={() => {
          if (!saving) setReview(null);
        }}
      >
        {review && (
          <div className="grid gap-3 break-words text-sm">
            <strong>
              {review.code} · {review.kindLabel}
            </strong>
            <p>
              Mọi người chơi có mã · 1 lần mỗi người · Tổng cộng{" "}
              {review.maxUses} lượt
            </p>
            <p>
              Giờ Việt Nam (UTC+7) ·{" "}
              {newStart ? "Từ 00:00 ngày " + newStart : "Bắt đầu ngay"} ·{" "}
              {review.expiresAt
                ? "Đến 23:59 ngày " + review.expiresAt
                : "Không hết hạn"}
            </p>
            <p>
              Mỗi người nhận {review.xuReward} Xu
              {review.items.map((item, i) => (
                <span key={i}>
                  {" "}
                  · {findItem(item.name)?.name ?? item.name} × {item.quantity}
                </span>
              ))}
            </p>
            <p>Lý do: {reason.trim()}</p>
            <div className="flex flex-wrap gap-2">
              <Button
                variant="outline"
                disabled={saving}
                onClick={() => setReview(null)}
              >
                Quay lại
              </Button>
              <Button disabled={saving} onClick={() => void confirmCreate()}>
                Tạo mã {review.code}
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </AdminShell>
  );
}
