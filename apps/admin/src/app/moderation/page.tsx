"use client";

import { EmptyList } from "../../components/EmptyList";
import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import type {
  AdminBannedWordItem,
  AdminChatReportItem,
  AdminReportsListResponse,
} from "@avoria/contracts";
import { AlertCircle, ArrowUpRight, Check, Trash2 } from "lucide-react";
import { AdminShell } from "../../components/AdminShell";
import { adminApi } from "../../lib/admin-api";
import {
  Button,
  Card,
  CardContent,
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
  Tabs,
  Textarea,
  useTableSort,
} from "../../components/ui";
import { cn } from "../../lib/utils";

const MUTE_OPTIONS = [
  { value: "10", label: "10 phút" },
  { value: "60", label: "1 giờ" },
  { value: "1440", label: "24 giờ (1 ngày)" },
  { value: "10080", label: "7 ngày" },
  { value: "43200", label: "30 ngày" },
] as const;

const reportStatus = {
  PENDING: "Chờ xử lý",
  REVIEWING: "Đang xem xét",
  RESOLVED: "Đã xử lý",
  DISMISSED: "Đã bác",
} as const;

const PENALTY_ACTIONS = [
  {
    id: "MUTE",
    label: "Cấm chat (Mute)",
    desc: "Chặn chat khu vực trong thời hạn chọn.",
  },
  {
    id: "BAN",
    label: "Khóa tài khoản (Ban)",
    desc: "Thu hồi phiên và ngắt kết nối ngay.",
  },
  {
    id: "WARN",
    label: "Ghi nhận cảnh cáo",
    desc: "Lưu hồ sơ vi phạm, chưa khóa chat.",
  },
  {
    id: "DISMISS",
    label: "Bác báo cáo",
    desc: "Không đủ căn cứ xử phạt.",
  },
] as const;

const PAGE_SIZE = 50;

export default function ModerationPage() {
  const [queueTab, setQueueTab] = useState<
    "ALL" | "PENDING" | "RESOLVED" | "DISMISSED" | "BANNED_WORDS"
  >("PENDING");
  const [reports, setReports] = useState<AdminChatReportItem[]>([]);
  const [total, setTotal] = useState(0);
  const [offset, setOffset] = useState(0);
  const [selectedReportId, setSelectedReportId] = useState<string>("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [penaltyAction, setPenaltyAction] = useState<
    "MUTE" | "BAN" | "WARN" | "DISMISS"
  >("MUTE");
  const [muteMinutes, setMuteMinutes] = useState("60");
  const [reason, setReason] = useState("Vi phạm quy tắc chat khu vực");
  const [busy, setBusy] = useState(false);

  const [bannedWords, setBannedWords] = useState<AdminBannedWordItem[]>([]);
  const [newWord, setNewWord] = useState("");
  const [wordReason, setWordReason] = useState("Cập nhật bộ lọc từ cấm chat");

  const latestRequest = useRef(0);
  const loadReports = useCallback(
    async (
      state: "ALL" | "PENDING" | "RESOLVED" | "DISMISSED",
      pageOffset: number,
    ) => {
      const request = ++latestRequest.current;
      setLoading(true);
      setError(null);
      try {
        const res = await adminApi<AdminReportsListResponse>(
          `reports?state=${state}&limit=${PAGE_SIZE}&offset=${pageOffset}`,
        );
        if (request !== latestRequest.current) return;
        setReports(res.items);
        setTotal(res.total);
        setSelectedReportId((prev) =>
          res.items.some((i) => i.id === prev)
            ? prev
            : (res.items[0]?.id ?? ""),
        );
      } catch (err) {
        if (request === latestRequest.current)
          setError("Lỗi tải báo cáo. " + (err as Error).message);
      } finally {
        if (request === latestRequest.current) setLoading(false);
      }
    },
    [],
  );

  const loadBannedWords = useCallback(async () => {
    const request = ++latestRequest.current;
    setLoading(true);
    setError(null);
    try {
      const list = await adminApi<AdminBannedWordItem[]>("chat/banned-words");
      if (request === latestRequest.current) setBannedWords(list);
    } catch (err) {
      if (request === latestRequest.current)
        setError("Lỗi tải từ cấm. " + (err as Error).message);
    } finally {
      if (request === latestRequest.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    setNotice(null);
    if (queueTab === "BANNED_WORDS") {
      void loadBannedWords();
    } else {
      void loadReports(queueTab, offset);
    }
  }, [queueTab, offset, loadReports, loadBannedWords]);

  const { sortKey, sortDir, toggleSort, sortRows } = useTableSort<
    "createdAt" | "target" | "count" | "state"
  >();
  const sortedReports = sortRows(reports, {
    createdAt: (r) => r.createdAt,
    target: (r) => r.target.displayName || r.target.username,
    count: (r) => r.recentReportCount,
    state: (r) => r.state,
  });

  const selected =
    reports.find((r) => r.id === selectedReportId) ?? reports[0] ?? null;

  const handleApplyAction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected || busy) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const payload =
        penaltyAction === "MUTE"
          ? {
              action: "MUTE" as const,
              minutes: Number(muteMinutes),
              reason: reason.trim(),
            }
          : { action: penaltyAction, reason: reason.trim() };
      await adminApi(`reports/${selected.id}/resolve`, {
        method: "POST",
        body: payload,
      });
      setNotice("Đã xử lý báo cáo và ghi nhật ký.");
      if (queueTab !== "BANNED_WORDS") {
        await loadReports(queueTab, offset);
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleAddWord = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newWord.trim() || busy) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await adminApi("chat/banned-words", {
        body: { word: newWord.trim(), reason: wordReason.trim() },
      });
      setNewWord("");
      setNotice("Đã thêm từ cấm mới.");
      await loadBannedWords();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteWord = async (word: string) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await adminApi(`chat/banned-words/${encodeURIComponent(word)}`, {
        method: "DELETE",
        body: {
          reason: wordReason.trim() || "Gỡ từ cấm qua trang kiểm duyệt",
        },
      });
      setNotice(`Đã xóa "${word}".`);
      await loadBannedWords();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <AdminShell>
      <div className="space-y-6">
        <PageHeader
          title="Kiểm duyệt & Báo cáo vi phạm"
          description="Xử lý báo cáo chat khu vực và quản lý bộ lọc từ cấm theo thời gian thực."
        >
          <Tabs
            items={[
              { id: "ALL", label: "Tất cả báo cáo" },
              {
                id: "PENDING",
                label:
                  queueTab === "PENDING" ? `Chờ xử lý · ${total}` : "Chờ xử lý",
              },
              { id: "RESOLVED", label: "Đã xử lý" },
              { id: "DISMISSED", label: "Đã bác" },
              { id: "BANNED_WORDS", label: "Từ cấm chat" },
            ]}
            activeId={queueTab}
            onChange={(id) => {
              if (id === queueTab) return;
              setOffset(0);
              setReports([]);
              setSelectedReportId("");
              setQueueTab(id as typeof queueTab);
            }}
          />
        </PageHeader>

        {error && (
          <div
            role="alert"
            className="flex items-center gap-2 rounded-xl border border-rose-500/35 bg-rose-500/10 px-4 py-3 text-sm text-rose-500"
          >
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}
        {notice && (
          <div
            role="status"
            className="flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/12 px-4 py-3 text-sm text-emerald-600 dark:text-emerald-400"
          >
            <Check className="h-4 w-4 shrink-0" />
            <span>{notice}</span>
          </div>
        )}

        {queueTab === "BANNED_WORDS" ? (
          <Card>
            <CardHeader className="border-b border-border py-4">
              <CardTitle>
                Danh sách từ cấm chat ({bannedWords.length})
              </CardTitle>
            </CardHeader>
            <CardContent className="p-5 space-y-5">
              <form
                onSubmit={handleAddWord}
                className="flex flex-wrap items-end gap-3"
              >
                <div className="min-w-[200px] flex-1 space-y-1.5">
                  <Label>Từ / cụm từ cấm</Label>
                  <Input
                    value={newWord}
                    onChange={(e) => setNewWord(e.target.value)}
                    placeholder="Nhập từ cấm (≥ 2 ký tự)…"
                  />
                </div>
                <div className="min-w-[240px] flex-[2] space-y-1.5">
                  <Label>Lý do ghi nhật ký</Label>
                  <Input
                    value={wordReason}
                    onChange={(e) => setWordReason(e.target.value)}
                  />
                </div>
                <Button
                  type="submit"
                  disabled={busy || newWord.trim().length < 2}
                >
                  Thêm từ cấm
                </Button>
              </form>

              <div className="rounded-xl border border-border overflow-hidden">
                <Table className="text-[13px]">
                  <TableHeader>
                    <TableRow>
                      <TableHead>Từ cấm</TableHead>
                      <TableHead>Ngày thêm</TableHead>
                      <TableHead className="text-right">Thao tác</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {bannedWords.length === 0 ? (
                      <TableRow>
                        <TableCell
                          colSpan={3}
                          className="py-8 text-center text-muted-foreground"
                        >
                          {loading
                            ? "Đang tải…"
                            : error
                              ? "Lỗi tải từ cấm."
                              : "Chưa có dữ liệu."}
                        </TableCell>
                      </TableRow>
                    ) : (
                      bannedWords.map((w) => (
                        <TableRow key={w.word}>
                          <TableCell className="font-mono font-semibold text-foreground">
                            {w.word}
                          </TableCell>
                          <TableCell className="font-mono text-xs text-muted-foreground tabular-nums">
                            {new Date(w.createdAt).toLocaleString("vi-VN")}
                          </TableCell>
                          <TableCell className="text-right">
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              disabled={busy}
                              onClick={() => void handleDeleteWord(w.word)}
                              className="text-rose-500 hover:bg-rose-500/10 hover:text-rose-500"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              Xóa
                            </Button>
                          </TableCell>
                        </TableRow>
                      ))
                    )}
                  </TableBody>
                </Table>
              </div>
            </CardContent>
          </Card>
        ) : (
          <>
            <Card className="overflow-hidden">
              <Table className="min-w-[760px] text-[13px]">
                <TableHeader>
                  <TableRow>
                    <SortableTableHead
                      sortKey="createdAt"
                      activeKey={sortKey}
                      direction={sortDir}
                      onSort={() => toggleSort("createdAt")}
                    >
                      Thời gian
                    </SortableTableHead>
                    <SortableTableHead
                      sortKey="target"
                      activeKey={sortKey}
                      direction={sortDir}
                      onSort={() => toggleSort("target")}
                    >
                      Người bị báo cáo
                    </SortableTableHead>
                    <TableHead>Lý do</TableHead>
                    <TableHead>Người báo cáo</TableHead>
                    <SortableTableHead
                      sortKey="count"
                      activeKey={sortKey}
                      direction={sortDir}
                      onSort={() => toggleSort("count")}
                    >
                      Trong 10 phút
                    </SortableTableHead>
                    <SortableTableHead
                      sortKey="state"
                      activeKey={sortKey}
                      direction={sortDir}
                      onSort={() => toggleSort("state")}
                    >
                      Trạng thái
                    </SortableTableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {loading && reports.length === 0 ? (
                    <TableRow>
                      <TableCell
                        colSpan={6}
                        className="py-10 text-center text-muted-foreground"
                      >
                        Đang tải danh sách báo cáo…
                      </TableCell>
                    </TableRow>
                  ) : sortedReports.length === 0 ? (
                    <TableRow>
                      <TableCell
                        colSpan={6}
                        className="py-10 text-center text-muted-foreground"
                      >
                        {!error && (
                          <EmptyList
                            filters={
                              queueTab === "ALL"
                                ? undefined
                                : reportStatus[queueTab]
                            }
                            clear={() => {
                              setOffset(0);
                              setQueueTab("ALL");
                            }}
                          />
                        )}
                      </TableCell>
                    </TableRow>
                  ) : (
                    sortedReports.map((r) => {
                      const isSelected = r.id === selected?.id;
                      return (
                        <TableRow
                          key={r.id}
                          onClick={() => setSelectedReportId(r.id)}
                          className={cn(
                            "cursor-pointer",
                            isSelected && "bg-primary/10 hover:bg-primary/15",
                          )}
                        >
                          <TableCell className="font-mono text-xs text-muted-foreground tabular-nums">
                            {new Date(r.createdAt).toLocaleString("vi-VN")}
                          </TableCell>
                          <TableCell>
                            <div className="font-semibold text-foreground">
                              {r.target.displayName || r.target.username}
                            </div>
                            <div className="font-mono text-[11px] text-muted-foreground">
                              @{r.target.username}
                            </div>
                          </TableCell>
                          <TableCell className="text-foreground">
                            {r.reason}
                          </TableCell>
                          <TableCell className="font-mono text-xs text-muted-foreground">
                            @{r.reporter.username}
                          </TableCell>
                          <TableCell className="font-semibold tabular-nums">
                            {r.recentReportCount} người
                          </TableCell>
                          <TableCell>
                            <span
                              className={cn(
                                "inline-flex rounded-full border px-2.5 py-0.5 text-[11px] font-semibold",
                                r.state === "PENDING"
                                  ? "border-amber-500/30 bg-amber-500/12 text-amber-700 dark:text-amber-400"
                                  : r.state === "RESOLVED"
                                    ? "border-emerald-500/25 bg-emerald-500/12 text-emerald-600 dark:text-emerald-400"
                                    : "border-border bg-muted text-muted-foreground",
                              )}
                            >
                              {reportStatus[r.state]}
                            </span>
                          </TableCell>
                        </TableRow>
                      );
                    })
                  )}
                </TableBody>
              </Table>

              {total > PAGE_SIZE && (
                <div className="flex items-center justify-between border-t border-border px-4 py-3 text-xs text-muted-foreground">
                  <span className="tabular-nums">
                    Hiển thị {offset + 1}–{Math.min(offset + PAGE_SIZE, total)}{" "}
                    / {total} báo cáo
                  </span>
                  <div className="flex gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={loading || offset === 0}
                      onClick={() =>
                        setOffset((prev) => Math.max(0, prev - PAGE_SIZE))
                      }
                    >
                      Trang trước
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={loading || offset + PAGE_SIZE >= total}
                      onClick={() => setOffset((prev) => prev + PAGE_SIZE)}
                    >
                      Trang sau
                    </Button>
                  </div>
                </div>
              )}
            </Card>

            {selected && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                <Card className="lg:col-span-7">
                  <CardHeader className="flex flex-row items-start justify-between gap-3 border-b border-border pb-4">
                    <div>
                      <div className="font-mono text-xs text-muted-foreground tabular-nums">
                        {selected.id.slice(0, 8)} · {selected.recentReportCount}{" "}
                        người báo cáo / 10 phút
                      </div>
                      <CardTitle className="mt-1 text-lg">
                        {selected.reason}
                      </CardTitle>
                    </div>
                    <Link
                      href={`/players?q=${encodeURIComponent(selected.target.username)}`}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline shrink-0"
                    >
                      Hồ sơ {selected.target.username}
                      <ArrowUpRight className="h-3.5 w-3.5" />
                    </Link>
                  </CardHeader>

                  <CardContent className="p-5 space-y-3">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      Ngữ cảnh chat{" "}
                      {selected.chatLog ? `· ${selected.chatLog.zoneId}` : ""}
                    </h3>

                    {selected.evidenceExpired ? (
                      <div className="rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
                        Bằng chứng chat đã hết hạn và bị xóa sau 30 ngày.
                      </div>
                    ) : (
                      <ol className="divide-y divide-border/70 rounded-xl border border-border overflow-hidden text-[13px]">
                        {selected.contextLogs.map((c) => (
                          <li
                            key={c.id}
                            className={cn(
                              "flex gap-3 px-4 py-2.5",
                              c.isReported ? "bg-rose-500/12" : "bg-card",
                            )}
                          >
                            <span className="w-14 shrink-0 font-mono text-xs text-muted-foreground tabular-nums">
                              {new Date(c.createdAt).toLocaleTimeString(
                                "vi-VN",
                                { hour: "2-digit", minute: "2-digit" },
                              )}
                            </span>
                            <span
                              className={cn(
                                "w-28 shrink-0 font-semibold truncate",
                                c.isReported
                                  ? "text-rose-500"
                                  : "text-foreground",
                              )}
                            >
                              {c.username}:
                            </span>
                            <span
                              className={cn(
                                "break-words",
                                c.isReported
                                  ? "text-rose-600 dark:text-rose-300 font-medium"
                                  : "text-muted-foreground",
                              )}
                            >
                              {c.message}
                            </span>
                          </li>
                        ))}
                      </ol>
                    )}
                  </CardContent>
                </Card>

                <Card className="lg:col-span-5">
                  <CardHeader className="border-b border-border pb-4">
                    <CardTitle>Xử lý báo cáo</CardTitle>
                  </CardHeader>
                  <CardContent className="p-5">
                    {selected.state !== "PENDING" &&
                    selected.state !== "REVIEWING" ? (
                      <div className="rounded-lg border border-border/80 bg-muted/40 p-4 text-sm text-muted-foreground">
                        Đã xử lý (
                        <strong className="text-foreground">
                          {reportStatus[selected.state]}
                        </strong>
                        ): {selected.resolutionNote ?? "—"}
                      </div>
                    ) : (
                      <form onSubmit={handleApplyAction} className="space-y-4">
                        <div className="space-y-2">
                          <Label>Hình thức kỷ luật</Label>
                          <div className="grid gap-2">
                            {PENALTY_ACTIONS.map((act) => {
                              const active = penaltyAction === act.id;
                              return (
                                <button
                                  key={act.id}
                                  type="button"
                                  onClick={() => setPenaltyAction(act.id)}
                                  className={cn(
                                    "rounded-xl border px-3.5 py-2.5 text-left transition-all cursor-pointer",
                                    active
                                      ? "border-primary bg-primary/10 shadow-sm"
                                      : "border-border bg-muted/25 hover:bg-muted/50",
                                  )}
                                >
                                  <div className="text-[13px] font-semibold text-foreground">
                                    {act.label}
                                  </div>
                                  <div className="mt-0.5 text-xs text-muted-foreground">
                                    {act.desc}
                                  </div>
                                </button>
                              );
                            })}
                          </div>
                        </div>

                        {penaltyAction === "MUTE" && (
                          <div className="space-y-1.5">
                            <Label>Thời hạn cấm chat</Label>
                            <Select
                              value={muteMinutes}
                              onValueChange={setMuteMinutes}
                            >
                              <SelectTrigger>
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                {MUTE_OPTIONS.map((opt) => (
                                  <SelectItem key={opt.value} value={opt.value}>
                                    {opt.label}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </div>
                        )}

                        <div className="space-y-1.5">
                          <Label>Lý do lưu vết</Label>
                          <Textarea
                            rows={2}
                            value={reason}
                            onChange={(e) => setReason(e.target.value)}
                          />
                        </div>

                        <Button
                          type="submit"
                          size="lg"
                          disabled={busy || reason.trim().length < 5}
                          variant={
                            penaltyAction === "BAN" ? "destructive" : "default"
                          }
                          className="w-full font-semibold"
                        >
                          {busy ? "Đang xử lý…" : "Áp dụng hình thức xử lý"}
                        </Button>
                      </form>
                    )}
                  </CardContent>
                </Card>
              </div>
            )}
          </>
        )}
      </div>
    </AdminShell>
  );
}
