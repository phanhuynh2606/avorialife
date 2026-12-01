"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  Check,
  Coins,
  ExternalLink,
  Send,
} from "lucide-react";
import { AdminShell } from "../../components/AdminShell";
import { useAdminStore } from "../../lib/admin-store";
import {
  Button,
  Card,
  Input,
  Label,
  Modal,
  PageHeader,
  StatusBadge,
  Tabs,
  Textarea,
} from "../../components/ui";
import { cn } from "../../lib/utils";

const QUICK_MACROS = [
  "Hệ thống đã kiểm tra và hoàn trả Xu vào ví của bạn. Vui lòng kiểm tra lại số dư.",
  "Lệnh mute chat của bạn được áp dụng tự động do gửi tin nhắn quá nhanh. Mong bạn chú ý quy định trò chuyện.",
  "Đội ngũ kỹ thuật đã xác nhận lỗi va chạm cổng chuyển cảnh và đưa bạn về điểm hồi sinh an toàn.",
  "Cảm ơn bạn đã đóng góp ý kiến để hoàn thiện thế giới Avoria Life!",
];

export default function SupportPage() {
  const { tickets, replyTicket, resolveTicketWithCompensation } =
    useAdminStore();
  const [selectedTicketId, setSelectedTicketId] = useState<string>("TK-8812");
  const [categoryFilter, setCategoryFilter] = useState<string>("all");
  const [replyText, setReplyText] = useState("");
  const [compensationAmount, setCompensationAmount] = useState<number>(1800);
  const [showCompModal, setShowCompModal] = useState(false);

  const filteredTickets = tickets.filter((t) => {
    if (categoryFilter === "all") return true;
    return t.category === categoryFilter;
  });

  const selectedTicket =
    tickets.find((t) => t.id === selectedTicketId) ||
    filteredTickets[0] ||
    tickets[0];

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
      <div className="space-y-6">
        <PageHeader
          title="Hỗ trợ người chơi (CSKH)"
          description="Tiếp nhận khiếu nại, đối soát dữ kiện hệ thống tự động và giải quyết bồi hoàn qua Ledger."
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

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Cột trái: Danh sách ticket */}
          <Card className="lg:col-span-4 overflow-hidden">
            <div className="flex items-center justify-between border-b border-border px-4 py-3.5 bg-muted/20">
              <h2 className="text-sm font-semibold text-foreground">
                Ticket mở ({filteredTickets.length})
              </h2>
              <span className="rounded-full border border-emerald-500/25 bg-emerald-500/12 px-2 py-0.5 font-mono text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                SLA &lt; 2h
              </span>
            </div>

            <ul className="divide-y divide-border/70 max-h-[620px] overflow-y-auto">
              {filteredTickets.map((t) => {
                const isSelected = t.id === selectedTicket?.id;
                return (
                  <li
                    key={t.id}
                    onClick={() => setSelectedTicketId(t.id)}
                    className={cn(
                      "px-4 py-3.5 cursor-pointer transition-colors border-l-2 space-y-1.5",
                      isSelected
                        ? "bg-primary/10 border-l-primary"
                        : "border-l-transparent hover:bg-muted/40",
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-xs font-semibold text-primary truncate">
                        {t.id} · {t.playerName}
                      </span>
                      <span className="shrink-0 font-mono text-[11px] text-muted-foreground">
                        {t.createdAt}
                      </span>
                    </div>
                    <div className="truncate text-sm font-semibold text-foreground">
                      {t.title}
                    </div>
                    <div className="flex items-center gap-2 pt-0.5">
                      <span className="rounded-md bg-muted px-2 py-0.5 text-[11px] text-muted-foreground">
                        {t.categoryLabel}
                      </span>
                      <StatusBadge variant={t.status} />
                    </div>
                  </li>
                );
              })}
            </ul>
          </Card>

          {/* Cột phải: Chi tiết ticket & phản hồi */}
          {selectedTicket && (
            <Card className="lg:col-span-8 overflow-hidden flex flex-col">
              {/* Ticket Header */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border p-5 sm:p-6">
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-bold text-primary">
                      {selectedTicket.id}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      · Gửi lúc {selectedTicket.createdAt}
                    </span>
                    <StatusBadge variant={selectedTicket.status} />
                  </div>
                  <h2 className="text-lg font-bold tracking-tight text-foreground">
                    {selectedTicket.title}
                  </h2>
                </div>

                <Button asChild variant="outline" size="sm">
                  <Link href={`/players?q=${selectedTicket.playerId}`}>
                    <span>
                      Hồ sơ {selectedTicket.playerName} ({selectedTicket.playerId})
                    </span>
                    <ExternalLink className="h-3.5 w-3.5" />
                  </Link>
                </Button>
              </div>

              {/* Nội dung người chơi phản ánh */}
              <div className="border-b border-border bg-muted/25 p-5 sm:px-6 space-y-2">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Nội dung phản ánh từ người chơi
                </div>
                <p className="text-sm leading-relaxed text-foreground">
                  {selectedTicket.content}
                </p>
              </div>

              {/* Dữ kiện hệ thống */}
              <div className="border-b border-border p-5 sm:px-6 space-y-3">
                <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-primary">
                  <AlertCircle className="h-4 w-4" />
                  Dữ kiện hệ thống (Telemetry &amp; Audit Logs)
                </div>

                <div className="space-y-2">
                  {selectedTicket.systemFacts.map((fact, idx) => (
                    <div
                      key={idx}
                      className="flex gap-3 rounded-lg border border-border/70 bg-muted/40 px-3.5 py-2.5 font-mono text-xs"
                    >
                      <span className="shrink-0 text-muted-foreground tabular-nums">
                        [{fact.time}]
                      </span>
                      <span className="text-foreground">{fact.text}</span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Khu vực phản hồi */}
              <div className="p-5 sm:p-6">
                {selectedTicket.reply ? (
                  <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4 space-y-1.5">
                    <div className="flex items-center gap-2 text-sm font-semibold text-emerald-700 dark:text-emerald-400">
                      <Check className="h-4 w-4" />
                      Đã giải quyết và đóng ticket
                    </div>
                    <p className="text-sm leading-relaxed text-foreground/90">
                      {selectedTicket.reply}
                    </p>
                  </div>
                ) : (
                  <form onSubmit={handleSendReply} className="space-y-4">
                    <div className="space-y-2">
                      <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                        Mẫu phản hồi nhanh (Macros)
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {QUICK_MACROS.map((macro, idx) => (
                          <Button
                            key={idx}
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => setReplyText(macro)}
                            className="h-auto px-2.5 py-1.5 text-xs font-normal text-muted-foreground hover:text-foreground text-left whitespace-normal"
                          >
                            {macro.slice(0, 48)}…
                          </Button>
                        ))}
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="reply-box">
                        Nội dung trả lời người chơi
                      </Label>
                      <Textarea
                        id="reply-box"
                        rows={3}
                        required
                        value={replyText}
                        onChange={(e) => setReplyText(e.target.value)}
                        placeholder="Nhập nội dung giải đáp hoặc thông báo hoàn trả…"
                      />
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                      {selectedTicket.category === "lost_item" && (
                        <Button
                          type="button"
                          variant="outline"
                          onClick={() => setShowCompModal(true)}
                          className="border-amber-500/35 bg-amber-500/10 text-amber-700 dark:text-amber-400 hover:bg-amber-500/20"
                        >
                          <Coins className="h-4 w-4" />
                          Bù Xu qua Ví &amp; Ledger
                        </Button>
                      )}

                      <div className="ml-auto">
                        <Button type="submit">
                          <Send className="h-3.5 w-3.5" />
                          Gửi và đóng ticket
                        </Button>
                      </div>
                    </div>
                  </form>
                )}
              </div>
            </Card>
          )}
        </div>
      </div>

      {/* Compensation Modal */}
      <Modal
        isOpen={showCompModal}
        onClose={() => setShowCompModal(false)}
        title="Xác nhận hoàn Xu cho người chơi"
        maxWidth="440px"
      >
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground leading-relaxed">
            Thao tác này sẽ ghi trực tiếp một bản ghi{" "}
            <strong className="font-mono text-foreground">ADMIN_ADJUST</strong>{" "}
            vào Sổ cái Ledger và tự động đóng ticket kèm mã giao dịch.
          </p>

          <div className="space-y-1.5">
            <Label>Số Xu hoàn trả</Label>
            <Input
              type="number"
              value={compensationAmount}
              onChange={(e) => setCompensationAmount(Number(e.target.value))}
              className="font-mono text-base font-bold tabular-nums"
            />
          </div>

          <div className="flex justify-end gap-2.5 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setShowCompModal(false)}
            >
              Hủy
            </Button>
            <Button type="button" onClick={handleConfirmCompensation}>
              Xác nhận hoàn trả
            </Button>
          </div>
        </div>
      </Modal>
    </AdminShell>
  );
}
