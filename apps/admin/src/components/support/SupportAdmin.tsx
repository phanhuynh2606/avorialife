"use client";

import { EmptyList } from "../EmptyList";
import {
  ADMIN_SUPPORT,
  SUPPORT_CATEGORIES,
  SUPPORT_STATUSES,
  SupportAdminUpdateSchema,
  type AdminSupportListResponse,
  type AdminSupportTicket,
  type AdminSupportTicketDetail,
  type SupportCategory,
  type SupportCompensate,
  type SupportCompensatePreview,
  type SupportStatus,
} from "@avoria/contracts";
import { POIS, VEHICLES } from "@avoria/game-config";
import Image from "next/image";
import { useEffect, useState, type FormEvent } from "react";
import { adminApi } from "../../lib/admin-api";
import { useAdminStore } from "../../lib/admin-store";
import { AdminShell } from "../AdminShell";
import {
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Input,
  PageHeader,
  Textarea,
} from "../ui";
import { CompensationForm } from "./CompensationForm";

const STATUS_LABELS: Record<SupportStatus, string> = {
  NEW: "Mới",
  IN_PROGRESS: "Đang xử lý",
  DONE: "Đã xong",
};
const CATEGORY_LABELS: Record<SupportCategory, string> = {
  lost_item: "Mất đồ / tiền",
  bug: "Lỗi kỹ thuật",
  account: "Tài khoản",
  other: "Khác",
};
const SELECT_CLASS =
  "min-h-9 rounded-md border border-input bg-background px-3 text-sm";

interface TicketEditorProps {
  ticket: AdminSupportTicketDetail;
  path: string;
  busy: boolean;
  setBusy: (busy: boolean) => void;
  onSave: (ticket: AdminSupportTicket, message: string) => void;
}

export function SupportAdmin() {
  return (
    <AdminShell>
      <SupportQueue />
    </AdminShell>
  );
}

function SupportQueue() {
  const [status, setStatus] = useState("");
  const [category, setCategory] = useState("");
  const [tickets, setTickets] = useState<AdminSupportTicket[] | null>(null);
  const [requestedCursor, setRequestedCursor] = useState<string | null>(null);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState("");
  const [error, setError] = useState("");
  const [saved, setSaved] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState(false);

  function resetQueue() {
    setSelectedId("");
    setTickets(null);
    setRequestedCursor(null);
    setNextCursor(null);
    setError("");
    setSaved("");
  }

  function applyUpdate(updated: AdminSupportTicket, message: string) {
    setSaved(message);
    if (
      (status && updated.status !== status) ||
      (category && updated.category !== category)
    ) {
      setSelectedId("");
      setTickets(null);
      setRequestedCursor(null);
      setNextCursor(null);
      setError("");
      setAttempt((value) => value + 1);
      return;
    }
    setTickets(
      (previous) =>
        previous?.map((ticket) =>
          ticket.id === updated.id ? updated : ticket,
        ) ?? null,
    );
  }

  useEffect(() => {
    let active = true;
    const query = new URLSearchParams();
    if (status) query.set("status", status);
    if (category) query.set("category", category);
    if (requestedCursor) query.set("cursor", requestedCursor);
    const path = query.size ? `${ADMIN_SUPPORT}?${query}` : ADMIN_SUPPORT;
    adminApi<AdminSupportListResponse>(path)
      .then(({ items, nextCursor }) => {
        if (!active) return;
        setTickets((previous) =>
          requestedCursor ? [...(previous ?? []), ...items] : items,
        );
        setNextCursor(nextCursor);
      })
      .catch((err: Error) => {
        if (active) setError(err.message);
      });
    return () => {
      active = false;
    };
  }, [status, category, requestedCursor, attempt]);

  return (
    <div className="space-y-4">
      <PageHeader title="Hỗ trợ người chơi" />
      <fieldset disabled={busy} className="flex flex-wrap gap-3">
        <label className="grid gap-1 text-sm">
          Lọc theo trạng thái
          <select
            className={SELECT_CLASS}
            value={status}
            onChange={(event) => {
              setStatus(event.target.value);
              resetQueue();
            }}
          >
            <option value="">Tất cả trạng thái</option>
            <StatusOptions />
          </select>
        </label>
        <label className="grid gap-1 text-sm">
          Lọc theo loại
          <select
            className={SELECT_CLASS}
            value={category}
            onChange={(event) => {
              setCategory(event.target.value);
              resetQueue();
            }}
          >
            <option value="">Tất cả loại</option>
            {SUPPORT_CATEGORIES.map((value) => (
              <option key={value} value={value}>
                {CATEGORY_LABELS[value]}
              </option>
            ))}
          </select>
        </label>
      </fieldset>
      {error && (
        <div className="space-y-2">
          <p role="alert" className="text-destructive">
            Lỗi tải phiếu hỗ trợ. {error}
          </p>
          <Button
            variant="outline"
            onClick={() => {
              setError("");
              setAttempt((value) => value + 1);
            }}
          >
            Thử lại
          </Button>
        </div>
      )}
      {saved && <p role="status">{saved}</p>}
      {!tickets && !error && <p role="status">Đang tải phiếu hỗ trợ…</p>}
      {!error && tickets?.length === 0 && (
        <EmptyList
          disabled={busy}
          filters={[
            status && STATUS_LABELS[status as SupportStatus],
            category && CATEGORY_LABELS[category as SupportCategory],
          ]
            .filter(Boolean)
            .join(" · ")}
          clear={() => {
            setStatus("");
            setCategory("");
            resetQueue();
          }}
        />
      )}
      {tickets && tickets.length > 0 && (
        <div className="grid items-start gap-4 lg:grid-cols-2">
          <Card className="min-w-0">
            <CardHeader>
              <CardTitle>Danh sách phiếu</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              {tickets.map((ticket) => (
                <Button
                  key={ticket.id}
                  type="button"
                  variant={selectedId === ticket.id ? "secondary" : "outline"}
                  className="h-auto w-full flex-col items-start whitespace-normal text-left"
                  aria-pressed={selectedId === ticket.id}
                  disabled={busy}
                  onClick={() => {
                    setSaved("");
                    setSelectedId(ticket.id);
                  }}
                >
                  <span className="max-w-full [overflow-wrap:anywhere]">
                    {ticket.title}
                  </span>
                  <small className="max-w-full text-muted-foreground [overflow-wrap:anywhere]">
                    {ticket.playerName} · {CATEGORY_LABELS[ticket.category]} ·{" "}
                    {STATUS_LABELS[ticket.status]}
                  </small>
                </Button>
              ))}
              {nextCursor && (
                <Button
                  type="button"
                  variant="outline"
                  className="w-full"
                  disabled={busy || requestedCursor === nextCursor}
                  onClick={() => setRequestedCursor(nextCursor)}
                >
                  {requestedCursor === nextCursor && !error
                    ? "Đang tải…"
                    : "Tải thêm"}
                </Button>
              )}
            </CardContent>
          </Card>
          {selectedId && (
            <TicketDetail
              key={selectedId}
              path={`${ADMIN_SUPPORT}/${encodeURIComponent(selectedId)}`}
              busy={busy}
              setBusy={setBusy}
              onSave={applyUpdate}
            />
          )}
        </div>
      )}
    </div>
  );
}

function StatusOptions() {
  return SUPPORT_STATUSES.map((status) => (
    <option key={status} value={status}>
      {STATUS_LABELS[status]}
    </option>
  ));
}

function TicketDetail(props: Omit<TicketEditorProps, "ticket">) {
  const { path } = props;
  const [ticket, setTicket] = useState<AdminSupportTicketDetail | null>(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    adminApi<AdminSupportTicketDetail>(path)
      .then((result) => {
        if (active) setTicket(result);
      })
      .catch((err: Error) => {
        if (active) setError(err.message);
      });
    return () => {
      active = false;
    };
  }, [path, attempt]);

  if (error) {
    return (
      <Card>
        <CardContent className="space-y-2 pt-6">
          <p role="alert" className="text-destructive">
            {error}
          </p>
          <Button
            variant="outline"
            onClick={() => {
              setError("");
              setAttempt((value) => value + 1);
            }}
          >
            Thử lại
          </Button>
        </CardContent>
      </Card>
    );
  }
  if (!ticket) return <p role="status">Đang tải chi tiết phiếu…</p>;

  return (
    <TicketEditor
      {...props}
      ticket={ticket}
      onSave={(updated, message) => {
        setTicket({ ...ticket, ...updated });
        props.onSave(updated, message);
      }}
    />
  );
}

function TicketEditor({
  ticket,
  path,
  busy,
  setBusy,
  onSave,
}: TicketEditorProps) {
  const role = useAdminStore((state) => state.user?.role);
  const [updateError, setUpdateError] = useState("");
  const [savedUpdates, setSavedUpdates] = useState(0);
  const compensation = ticket.compensation;
  const scene = ticket.diagnostics;
  const poi =
    scene?.poi && (POIS.find((p) => p.code === scene.poi)?.name ?? scene.poi);
  const vehicle =
    scene?.vehicle &&
    (Object.hasOwn(VEHICLES, scene.vehicle)
      ? (VEHICLES[scene.vehicle]?.name ?? scene.vehicle)
      : scene.vehicle);

  async function submitUpdate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const data = new FormData(event.currentTarget);
    const reply = String(data.get("adminReply") ?? "").trim() || null;
    const parsed = SupportAdminUpdateSchema.safeParse({
      status: data.get("status"),
      adminReply: reply === ticket.adminReply ? undefined : reply,
      reason: data.get("reason"),
    });
    if (!parsed.success) {
      setUpdateError("Kiểm tra câu trả lời và nhập lý do từ 3–200 ký tự.");
      return;
    }
    setBusy(true);
    setUpdateError("");
    try {
      const updated = await adminApi<AdminSupportTicket>(path, {
        method: "PATCH",
        body: parsed.data,
      });
      setSavedUpdates((value) => value + 1);
      onSave(updated, "Đã cập nhật phiếu hỗ trợ.");
    } catch (err) {
      setUpdateError(
        err instanceof Error ? err.message : "Chưa lưu được phiếu hỗ trợ.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function previewCompensation(body: SupportCompensate) {
    setBusy(true);
    try {
      return await adminApi<SupportCompensatePreview>(`${path}/compensate`, {
        method: "POST",
        body,
      });
    } finally {
      setBusy(false);
    }
  }

  async function sendCompensation(body: SupportCompensate) {
    setBusy(true);
    try {
      const updated = await adminApi<AdminSupportTicket>(`${path}/compensate`, {
        method: "POST",
        body,
      });
      onSave(updated, "Đã gửi đền bù qua Hộp thư.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="min-w-0">
      <CardHeader>
        <CardTitle className="[overflow-wrap:anywhere]">
          {ticket.title}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <p className="text-sm text-muted-foreground [overflow-wrap:anywhere]">
          {ticket.playerName} · ID người chơi {ticket.playerId} ·{" "}
          {CATEGORY_LABELS[ticket.category]} ·{" "}
          {new Date(ticket.createdAt).toLocaleString("vi-VN")}
        </p>
        <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">
          {ticket.body}
        </p>
        {scene && (
          <section className="space-y-1 rounded-md border bg-muted p-3 text-sm [overflow-wrap:anywhere]">
            <h3 className="font-semibold">
              Thông tin cảnh từ thiết bị người chơi
            </h3>
            <p>
              {scene.zone} · ({scene.x.toFixed(2)}, {scene.y.toFixed(2)})
              {poi && ` · Gần ${poi}`}
              {vehicle && ` · ${vehicle}`}
            </p>
            <p>
              {scene.quality} · {scene.fps} FPS · P95{" "}
              {scene.frameP95Ms.toFixed(1)} ms · {scene.stutterCount} lần khựng
            </p>
            <p>
              {scene.backend} · {scene.gpu || "Không có tên GPU"}
            </p>
            <p className="text-muted-foreground">
              {scene.width} × {scene.height} px · DPR {scene.dpr} · Bản dựng{" "}
              {scene.build}
            </p>
          </section>
        )}
        {ticket.images.map((src, index) => (
          <Image
            key={index}
            src={src}
            alt={`Ảnh đính kèm ${index + 1}`}
            width={640}
            height={480}
            unoptimized
            className="h-auto max-w-full rounded-md"
          />
        ))}
        {/* Cập nhật cần reports.resolve (Owner/Operator); Support chỉ xem */}
        {role !== "Support" && (
          <form key={savedUpdates} onSubmit={submitUpdate}>
            <fieldset disabled={busy} className="space-y-3">
              <label className="grid gap-1 text-sm">
                Trạng thái
                <select
                  name="status"
                  className={SELECT_CLASS}
                  defaultValue={ticket.status}
                >
                  <StatusOptions />
                </select>
              </label>
              <label className="grid gap-1 text-sm">
                Trả lời người chơi
                <Textarea
                  name="adminReply"
                  defaultValue={ticket.adminReply ?? ""}
                  maxLength={2000}
                  rows={4}
                />
              </label>
              <label className="grid gap-1 text-sm">
                Lý do cập nhật (bắt buộc)
                <Input name="reason" required minLength={3} maxLength={200} />
              </label>
              {updateError && (
                <p role="alert" className="text-destructive">
                  {updateError}
                </p>
              )}
              <Button type="submit">Lưu cập nhật</Button>
            </fieldset>
          </form>
        )}
        <section className="space-y-3 border-t pt-4">
          <h3 className="text-sm font-semibold">Đền bù qua Hộp thư</h3>
          {compensation ? (
            <p className="[overflow-wrap:anywhere]">
              Đã đền bù{" "}
              {[
                ...(compensation.xu > 0
                  ? [`${compensation.xu.toLocaleString("vi-VN")} Xu`]
                  : []),
                ...compensation.items.map(
                  ({ name, quantity }) =>
                    `${quantity.toLocaleString("vi-VN")} × ${name}`,
                ),
              ].join(", ")}{" "}
              qua Hộp thư.
            </p>
          ) : role === "Owner" ? (
            <CompensationForm
              busy={busy}
              onPreview={previewCompensation}
              onConfirm={sendCompensation}
            />
          ) : (
            role && (
              <p className="text-sm text-muted-foreground">
                Chỉ chủ quản có quyền đền bù.
              </p>
            )
          )}
        </section>
      </CardContent>
    </Card>
  );
}
