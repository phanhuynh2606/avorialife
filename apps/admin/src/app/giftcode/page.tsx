"use client";

import React, { useState } from "react";
import { AdminShell } from "../../components/AdminShell";
import { useAdminStore } from "../../lib/admin-store";
import { GiftcodeItem } from "../../lib/admin-mock-data";
import {
  Button,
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
  Tabs,
  useTableSort,
} from "../../components/ui";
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

              <div className="overflow-x-auto">
                <Table className="text-[13px]">
                  <TableHeader>
                    <TableRow className="bg-[#F6F7F5] hover:bg-[#F6F7F5]">
                      <SortableTableHead sortKey="code" activeKey={sortKey} direction={sortDir} onSort={() => toggleSort("code")} className="px-4 h-10">Mã Code</SortableTableHead>
                      <SortableTableHead sortKey="kind" activeKey={sortKey} direction={sortDir} onSort={() => toggleSort("kind")} className="px-4 h-10">Loại</SortableTableHead>
                      <SortableTableHead sortKey="reward" activeKey={sortKey} direction={sortDir} onSort={() => toggleSort("reward")} className="px-4 h-10">Phần thưởng</SortableTableHead>
                      <SortableTableHead sortKey="used" activeKey={sortKey} direction={sortDir} onSort={() => toggleSort("used")} className="px-4 h-10">
                        Đã nhập / Hạn mức
                      </SortableTableHead>
                      <SortableTableHead sortKey="expiresAt" activeKey={sortKey} direction={sortDir} onSort={() => toggleSort("expiresAt")} className="px-4 h-10">Hạn dùng</SortableTableHead>
                      <SortableTableHead sortKey="status" activeKey={sortKey} direction={sortDir} onSort={() => toggleSort("status")} className="px-4 h-10">Trạng thái</SortableTableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {sortedCodes.map((c) => (
                      <TableRow key={c.code}>
                        <TableCell className="px-4 py-3">
                          <div className="flex items-center gap-1.5">
                            <span className="font-mono font-bold text-sm text-[#1E6B47]">
                              {c.code}
                            </span>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              onClick={() => handleCopy(c.code)}
                              title="Sao chép mã"
                              className="h-6 w-6 text-[#8A9A8F]"
                            >
                              {copiedCode === c.code ? (
                                <Check className="w-3.5 h-3.5 text-[#14502F]" />
                              ) : (
                                <Copy className="w-3.5 h-3.5" />
                              )}
                            </Button>
                          </div>
                        </TableCell>
                        <TableCell className="px-4 py-3">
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
                        </TableCell>
                        <TableCell className="px-4 py-3">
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
                        </TableCell>
                        <TableCell className="px-4 py-3">
                          <div className="font-mono font-semibold">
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
                        </TableCell>
                        <TableCell className="px-4 py-3 text-[#59615A]">
                          {c.expiresAt}
                        </TableCell>
                        <TableCell className="px-4 py-3">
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
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() =>
                                handleToggle(c.id!, c.status === "disabled")
                              }
                              className="ml-2 h-6 px-2 text-[11px] font-semibold"
                            >
                              {c.status === "disabled" ? "Bật lại" : "Tắt"}
                            </Button>
                          )}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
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

            <form onSubmit={handleCreateSubmit} className="flex flex-col gap-3.5">
              <div className="flex flex-col gap-1.5">
                <Label>Mã code (Viết hoa):</Label>
                <Input
                  type="text"
                  required
                  placeholder="VD: TET2027, TRIAN100K"
                  value={newCode}
                  onChange={(e) => setNewCode(e.target.value.toUpperCase())}
                  className="font-mono text-sm font-bold"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <Label>Mục đích phát hành:</Label>
                <Select
                  value={newKind}
                  onValueChange={(val) => setNewKind(val as any)}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="event">Sự kiện cộng đồng</SelectItem>
                    <SelectItem value="newbie">Chào đón Tân thủ</SelectItem>
                    <SelectItem value="compensation">Đền bù bảo trì / lỗi</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div className="flex flex-col gap-1.5">
                  <Label>Thưởng Xu:</Label>
                  <Input
                    type="number"
                    min={0}
                    value={newXu}
                    onChange={(e) => setNewXu(Number(e.target.value))}
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label>Hạn mức nhập:</Label>
                  <Input
                    type="number"
                    min={1}
                    value={newLimit}
                    onChange={(e) => setNewLimit(Number(e.target.value))}
                  />
                </div>
              </div>

              <div className="flex flex-col gap-1.5">
                <Label>Ngày hết hạn:</Label>
                <Input
                  type="text"
                  placeholder="DD/MM/YYYY"
                  value={newExpiry}
                  onChange={(e) => setNewExpiry(e.target.value)}
                />
              </div>

              {/* Items Attached */}
              <div className="flex flex-col gap-2">
                <div className="flex justify-between items-center">
                  <Label>Vật phẩm đính kèm:</Label>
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
                  <div key={idx} className="flex gap-2 items-center">
                    <Input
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
                      className="flex-[2] h-9 text-xs"
                    />
                    <Input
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
                      className="w-[60px] h-9 text-xs px-2"
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      onClick={() => handleRemoveItem(idx)}
                      className="h-8 w-8 text-destructive hover:text-destructive"
                    >
                      ×
                    </Button>
                  </div>
                ))}
              </div>

              <Button type="submit" size="lg" className="h-11 font-semibold mt-2">
                <Plus className="w-4 h-4" />
                Tạo mã Giftcode
              </Button>
            </form>
          </section>
        </div>
      </div>
    </AdminShell>
  );
}
