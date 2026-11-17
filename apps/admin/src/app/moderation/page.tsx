"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import type {
  AdminBannedWordItem,
  AdminChatReportItem,
  AdminReportsListResponse,
} from "@avoria/contracts";
import { AdminShell } from "../../components/AdminShell";
import { adminApi } from "../../lib/admin-api";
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
  TableHead,
  TableHeader,
  TableRow,
  Tabs,
  Textarea,
  useTableSort,
} from "../../components/ui";
import { Check, Trash2 } from "lucide-react";

const MUTE_OPTIONS = [
  { value: "10", label: "10 phút" },
  { value: "60", label: "1 giờ" },
  { value: "1440", label: "24 giờ (1 ngày)" },
  { value: "10080", label: "7 ngày" },
  { value: "43200", label: "30 ngày" },
] as const;

const PAGE_SIZE = 50;

export default function ModerationPage() {
  const [queueTab, setQueueTab] = useState<
    "PENDING" | "RESOLVED" | "DISMISSED" | "BANNED_WORDS"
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

  const loadReports = useCallback(
    async (state: "PENDING" | "RESOLVED" | "DISMISSED", pageOffset: number) => {
      setLoading(true);
      setError(null);
      try {
        const res = await adminApi<AdminReportsListResponse>(
          `reports?state=${state}&limit=${PAGE_SIZE}&offset=${pageOffset}`,
        );
        setReports(res.items);
        setTotal(res.total);
        setSelectedReportId((prev) =>
          res.items.some((i) => i.id === prev)
            ? prev
            : (res.items[0]?.id ?? ""),
        );
      } catch (err) {
        setError((err as Error).message);
      } finally {
        setLoading(false);
      }
    },
    [],
  );

  const loadBannedWords = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await adminApi<AdminBannedWordItem[]>("chat/banned-words");
      setBannedWords(list);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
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
      setNotice("Đã xử lý báo cáo và ghi Audit Log.");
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
        body: { reason: wordReason.trim() || "Gỡ từ cấm qua trang kiểm duyệt" },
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
      <div style={{ display: "flex", flexDirection: "column", gap: "20px" }}>
        <PageHeader
          title="Kiểm duyệt & Báo cáo vi phạm"
          description="Xử lý báo cáo chat khu vực và quản lý danh sách từ cấm theo thời gian thực."
        >
          <Tabs
            items={[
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
              setOffset(0);
              setQueueTab(id as typeof queueTab);
            }}
          />
        </PageHeader>

        {error && (
          <div
            style={{
              backgroundColor: "#FDECEA",
              color: "#B42318",
              borderRadius: "8px",
              padding: "12px 14px",
              fontSize: "13px",
            }}
          >
            {error}
          </div>
        )}
        {notice && (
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
            <span>{notice}</span>
          </div>
        )}

        {queueTab === "BANNED_WORDS" ? (
          <section
            style={{
              backgroundColor: "#FFFFFF",
              border: "1px solid #E3E6E1",
              borderRadius: "12px",
              padding: "24px",
              display: "grid",
              gap: "16px",
            }}
          >
            <h2 style={{ margin: 0, fontSize: "16px", fontWeight: 600 }}>
              Danh sách từ cấm chat ({bannedWords.length})
            </h2>
            <form
              onSubmit={handleAddWord}
              style={{
                display: "flex",
                flexWrap: "wrap",
                gap: "10px",
                alignItems: "flex-end",
              }}
            >
              <div style={{ minWidth: "200px", flex: "1 1 200px" }}>
                <Label>Từ / cụm từ cấm</Label>
                <Input
                  value={newWord}
                  onChange={(e) => setNewWord(e.target.value)}
                  placeholder="Nhập từ cấm (≥ 2 ký tự)…"
                />
              </div>
              <div style={{ minWidth: "240px", flex: "2 1 240px" }}>
                <Label>Lý do lưu Audit</Label>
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

            <div className="overflow-x-auto">
              <Table className="text-[13px]">
                <TableHeader>
                  <TableRow className="bg-[#F6F7F5]">
                    <TableHead className="px-4 h-10">Từ cấm</TableHead>
                    <TableHead className="px-4 h-10">Ngày thêm</TableHead>
                    <TableHead className="px-4 h-10 text-right">
                      Thao tác
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {bannedWords.length === 0 ? (
                    <TableRow>
                      <TableCell
                        colSpan={3}
                        className="px-4 py-6 text-center text-[#59615A]"
                      >
                        Danh sách từ cấm đang trống.
                      </TableCell>
                    </TableRow>
                  ) : (
                    bannedWords.map((w) => (
                      <TableRow key={w.word}>
                        <TableCell className="px-4 py-2.5 font-mono font-semibold">
                          {w.word}
                        </TableCell>
                        <TableCell className="px-4 py-2.5 text-[#59615A]">
                          {new Date(w.createdAt).toLocaleString("vi-VN")}
                        </TableCell>
                        <TableCell className="px-4 py-2.5 text-right">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={busy}
                            onClick={() => void handleDeleteWord(w.word)}
                          >
                            <Trash2 width={14} height={14} /> Xóa
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </div>
          </section>
        ) : (
          <>
            <section
              style={{
                backgroundColor: "#FFFFFF",
                border: "1px solid #E3E6E1",
                borderRadius: "12px",
                overflow: "hidden",
              }}
            >
              <div className="overflow-x-auto">
                <Table className="min-w-[750px] text-[13px]">
                  <TableHeader>
                    <TableRow className="bg-[#F6F7F5] hover:bg-[#F6F7F5]">
                      <SortableTableHead
                        sortKey="createdAt"
                        activeKey={sortKey}
                        direction={sortDir}
                        onSort={() => toggleSort("createdAt")}
                        className="px-4 h-11"
                      >
                        Thời gian
                      </SortableTableHead>
                      <SortableTableHead
                        sortKey="target"
                        activeKey={sortKey}
                        direction={sortDir}
                        onSort={() => toggleSort("target")}
                        className="px-4 h-11"
                      >
                        Người bị báo cáo
                      </SortableTableHead>
                      <TableHead className="px-4 h-11">Lý do</TableHead>
                      <TableHead className="px-4 h-11">Người báo cáo</TableHead>
                      <SortableTableHead
                        sortKey="count"
                        activeKey={sortKey}
                        direction={sortDir}
                        onSort={() => toggleSort("count")}
                        className="px-4 h-11"
                      >
                        Trong 10 phút
                      </SortableTableHead>
                      <SortableTableHead
                        sortKey="state"
                        activeKey={sortKey}
                        direction={sortDir}
                        onSort={() => toggleSort("state")}
                        className="px-4 h-11"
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
                          className="px-4 py-8 text-center text-[#59615A]"
                        >
                          Đang tải danh sách báo cáo…
                        </TableCell>
                      </TableRow>
                    ) : sortedReports.length === 0 ? (
                      <TableRow>
                        <TableCell
                          colSpan={6}
                          className="px-4 py-8 text-center text-[#59615A]"
                        >
                          Không có báo cáo nào ở trạng thái này.
                        </TableCell>
                      </TableRow>
                    ) : (
                      sortedReports.map((r) => {
                        const isSelected = r.id === selected?.id;
                        return (
                          <TableRow
                            key={r.id}
                            onClick={() => setSelectedReportId(r.id)}
                            className={
                              isSelected
                                ? "bg-[#F0F6F2] hover:bg-[#F0F6F2] cursor-pointer"
                                : "cursor-pointer"
                            }
                          >
                            <TableCell className="px-4 py-3 font-mono text-[12px]">
                              {new Date(r.createdAt).toLocaleString("vi-VN")}
                            </TableCell>
                            <TableCell className="px-4 py-3">
                              <div
                                style={{ fontWeight: 600, color: "#161A17" }}
                              >
                                {r.target.displayName || r.target.username}
                              </div>
                              <div
                                style={{
                                  fontSize: "11px",
                                  color: "#59615A",
                                  fontFamily: "'JetBrains Mono', monospace",
                                }}
                              >
                                @{r.target.username}
                              </div>
                            </TableCell>
                            <TableCell className="px-4 py-3 text-[#161A17]">
                              {r.reason}
                            </TableCell>
                            <TableCell className="px-4 py-3 text-[#59615A]">
                              @{r.reporter.username}
                            </TableCell>
                            <TableCell className="px-4 py-3 font-semibold">
                              {r.recentReportCount} người
                            </TableCell>
                            <TableCell className="px-4 py-3">
                              <span
                                style={{
                                  fontSize: "11px",
                                  fontWeight: 600,
                                  padding: "3px 8px",
                                  borderRadius: "999px",
                                  backgroundColor:
                                    r.state === "PENDING"
                                      ? "#FDF1E2"
                                      : r.state === "RESOLVED"
                                        ? "#E5F1EA"
                                        : "#EEF1EC",
                                  color:
                                    r.state === "PENDING"
                                      ? "#8A4200"
                                      : r.state === "RESOLVED"
                                        ? "#14502F"
                                        : "#59615A",
                                }}
                              >
                                {r.state}
                              </span>
                            </TableCell>
                          </TableRow>
                        );
                      })
                    )}
                  </TableBody>
                </Table>
              </div>
              {total > PAGE_SIZE && (
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    padding: "10px 16px",
                    borderTop: "1px solid #E3E6E1",
                    fontSize: "13px",
                    color: "#59615A",
                  }}
                >
                  <span>
                    Hiển thị {offset + 1}–{Math.min(offset + PAGE_SIZE, total)}{" "}
                    / {total} báo cáo
                  </span>
                  <div style={{ display: "flex", gap: "8px" }}>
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
            </section>

            {selected && (
              <div
                style={{
                  display: "flex",
                  flexWrap: "wrap",
                  gap: "16px",
                  alignItems: "flex-start",
                }}
              >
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
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "flex-start",
                      gap: "12px",
                    }}
                  >
                    <div>
                      <div
                        style={{
                          fontSize: "12px",
                          color: "#59615A",
                          fontFamily: "'JetBrains Mono', monospace",
                        }}
                      >
                        {selected.id.slice(0, 8)} · {selected.recentReportCount}{" "}
                        người báo cáo / 10 phút
                      </div>
                      <h2
                        style={{
                          margin: "4px 0 0",
                          fontSize: "18px",
                          fontWeight: 700,
                        }}
                      >
                        {selected.reason}
                      </h2>
                    </div>
                    <Link
                      href={`/players?q=${encodeURIComponent(selected.target.username)}`}
                      style={{
                        fontSize: "13px",
                        fontWeight: 600,
                        color: "#1E6B47",
                      }}
                    >
                      Hồ sơ {selected.target.username} →
                    </Link>
                  </div>

                  <div>
                    <h3
                      style={{
                        margin: "0 0 10px",
                        fontSize: "14px",
                        fontWeight: 600,
                      }}
                    >
                      Ngữ cảnh chat{" "}
                      {selected.chatLog ? `· ${selected.chatLog.zoneId}` : ""}
                    </h3>
                    {selected.evidenceExpired ? (
                      <div
                        style={{
                          border: "1px dashed #D3D8D1",
                          borderRadius: "8px",
                          padding: "14px",
                          fontSize: "13px",
                          color: "#59615A",
                        }}
                      >
                        Bằng chứng chat đã hết hạn và bị xóa sau 30 ngày.
                      </div>
                    ) : (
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
                        {selected.contextLogs.map((c, idx) => (
                          <li
                            key={c.id}
                            style={{
                              display: "flex",
                              gap: "12px",
                              padding: "10px 14px",
                              borderBottom:
                                idx < selected.contextLogs.length - 1
                                  ? "1px solid #EEF1EC"
                                  : "none",
                              backgroundColor: c.isReported
                                ? "#FDECEA"
                                : "#FFFFFF",
                            }}
                          >
                            <span
                              style={{
                                color: "#8A9A8F",
                                fontFamily: "'JetBrains Mono', monospace",
                                width: "62px",
                                flexShrink: 0,
                              }}
                            >
                              {new Date(c.createdAt).toLocaleTimeString(
                                "vi-VN",
                                { hour: "2-digit", minute: "2-digit" },
                              )}
                            </span>
                            <span
                              style={{
                                fontWeight: 600,
                                color: c.isReported ? "#B42318" : "#161A17",
                                width: "110px",
                                flexShrink: 0,
                              }}
                            >
                              {c.username}:
                            </span>
                            <span
                              style={{
                                color: c.isReported ? "#B42318" : "#3F4741",
                                overflowWrap: "anywhere",
                              }}
                            >
                              {c.message}
                            </span>
                          </li>
                        ))}
                      </ol>
                    )}
                  </div>
                </section>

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
                  <h2 style={{ margin: 0, fontSize: "16px", fontWeight: 600 }}>
                    Xử lý báo cáo
                  </h2>
                  {selected.state !== "PENDING" &&
                  selected.state !== "REVIEWING" ? (
                    <div style={{ fontSize: "13px", color: "#59615A" }}>
                      Đã xử lý ({selected.state}):{" "}
                      {selected.resolutionNote ?? "—"}
                    </div>
                  ) : (
                    <form
                      onSubmit={handleApplyAction}
                      className="flex flex-col gap-3.5"
                    >
                      <div className="flex flex-col gap-2">
                        <Label>Hình thức kỷ luật</Label>
                        {[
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
                        ].map((act) => (
                          <Button
                            key={act.id}
                            type="button"
                            variant="outline"
                            onClick={() =>
                              setPenaltyAction(act.id as typeof penaltyAction)
                            }
                            className={`h-auto flex-col items-start justify-start px-3.5 py-2.5 text-left whitespace-normal ${
                              penaltyAction === act.id
                                ? "border-2 border-[#1E6B47] bg-[#F0F6F2] hover:bg-[#F0F6F2]"
                                : "border-[#D3D8D1] bg-white"
                            }`}
                          >
                            <div className="font-semibold text-[13px] text-[#161A17]">
                              {act.label}
                            </div>
                            <div className="font-normal text-xs text-[#59615A] mt-0.5">
                              {act.desc}
                            </div>
                          </Button>
                        ))}
                      </div>

                      {penaltyAction === "MUTE" && (
                        <div className="flex flex-col gap-1.5">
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

                      <div className="flex flex-col gap-1.5">
                        <Label>Lý do lưu vết</Label>
                        <Textarea
                          rows={2}
                          value={reason}
                          onChange={(e) => setReason(e.target.value)}
                          className="text-[13px]"
                        />
                      </div>

                      <Button
                        type="submit"
                        size="lg"
                        disabled={busy || reason.trim().length < 5}
                        variant={
                          penaltyAction === "BAN" ? "destructive" : "default"
                        }
                        className="h-11 font-semibold"
                      >
                        {busy ? "Đang xử lý…" : "Áp dụng hình thức xử lý"}
                      </Button>
                    </form>
                  )}
                </section>
              </div>
            )}
          </>
        )}
      </div>
    </AdminShell>
  );
}
