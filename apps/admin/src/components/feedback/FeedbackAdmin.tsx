"use client";

import { EmptyList } from "../EmptyList";
import {
  ADMIN_FEEDBACK,
  FEEDBACK_ROUTES,
  FEEDBACK_STATUSES,
  FeedbackAdminUpdateSchema,
  type FeedbackView,
} from "@avoria/contracts";
import { useEffect, useState, type FormEvent } from "react";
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
import { adminApi } from "../../lib/admin-api";

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";
const STATUS_LABELS: Record<FeedbackView["status"], string> = {
  NEW: "Mới",
  PLANNED: "Đã lên kế hoạch",
  IN_PROGRESS: "Đang làm",
  DONE: "Đã xong",
  REJECTED: "Không làm",
};
const CATEGORY_LABELS: Record<FeedbackView["category"], string> = {
  bug: "Lỗi",
  idea: "Ý tưởng",
  other: "Khác",
};

interface AdminFeedbackItem extends FeedbackView {
  playerId: string;
}

const SELECT_CLASS =
  "min-h-9 rounded-md border border-input bg-background px-3 text-sm";

export function FeedbackAdmin() {
  const [filter, setFilter] = useState("");
  return (
    <AdminShell>
      <div className="space-y-4">
        <PageHeader
          title="Góp ý"
          description="Duyệt phản hồi của người chơi và gửi thưởng Xu qua Hộp thư."
        />
        <label className="flex flex-wrap items-center gap-2">
          Lọc theo trạng thái
          <select
            className={SELECT_CLASS}
            value={filter}
            onChange={(event) => setFilter(event.target.value)}
          >
            <option value="">Tất cả</option>
            <StatusOptions />
          </select>
        </label>
        <FeedbackQueue
          key={filter}
          filter={filter}
          clear={() => setFilter("")}
        />
      </div>
    </AdminShell>
  );
}

function StatusOptions() {
  return FEEDBACK_STATUSES.map((status) => (
    <option key={status} value={status}>
      {STATUS_LABELS[status]}
    </option>
  ));
}

function FeedbackQueue({
  filter,
  clear,
}: {
  filter: string;
  clear: () => void;
}) {
  const [items, setItems] = useState<AdminFeedbackItem[] | null>(null);
  const [selectedId, setSelectedId] = useState("");
  const [loadError, setLoadError] = useState("");
  const [saved, setSaved] = useState("");
  const [attempt, setAttempt] = useState(0);
  const selected = items?.find(({ id }) => id === selectedId);

  useEffect(() => {
    let active = true;
    adminApi<AdminFeedbackItem[]>(
      filter
        ? `${ADMIN_FEEDBACK}?status=${encodeURIComponent(filter)}`
        : ADMIN_FEEDBACK,
    )
      .then((result) => {
        if (active) setItems(result);
      })
      .catch((err: Error) => {
        if (active) setLoadError(err.message);
      });
    return () => {
      active = false;
    };
  }, [filter, attempt]);

  function applyUpdate(updated: FeedbackView) {
    setSaved(`Đã lưu góp ý “${updated.title}”.`);
    setItems(
      (previous) =>
        previous?.flatMap((item) => {
          if (item.id !== updated.id) return [item];
          return !filter || updated.status === filter
            ? [{ ...item, ...updated }]
            : [];
        }) ?? null,
    );
  }

  return (
    <>
      {loadError && (
        <div role="alert" className="space-y-2 text-destructive">
          <p>Lỗi tải góp ý. {loadError}</p>
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              setLoadError("");
              setAttempt((value) => value + 1);
            }}
          >
            Thử lại
          </Button>
        </div>
      )}
      {saved && <p role="status">{saved}</p>}
      {!items && !loadError && <p role="status">Đang tải góp ý…</p>}
      {!loadError && items?.length === 0 && (
        <EmptyList
          filters={STATUS_LABELS[filter as FeedbackView["status"]]}
          clear={clear}
        />
      )}
      {items && items.length > 0 && (
        <div className="grid items-start gap-4 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle>Danh sách góp ý</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              {items.map((item) => (
                <Button
                  key={item.id}
                  type="button"
                  variant={selectedId === item.id ? "secondary" : "outline"}
                  className="h-auto w-full flex-col items-start whitespace-normal break-words text-left"
                  aria-pressed={selectedId === item.id}
                  onClick={() => {
                    setSaved("");
                    setSelectedId(item.id);
                  }}
                >
                  <span className="max-w-full [overflow-wrap:anywhere]">
                    {item.title}
                  </span>
                  <small className="max-w-full text-muted-foreground [overflow-wrap:anywhere]">
                    {item.author} · {CATEGORY_LABELS[item.category]} ·{" "}
                    {STATUS_LABELS[item.status]} · {item.votes} lượt bình chọn
                  </small>
                </Button>
              ))}
            </CardContent>
          </Card>
          {selected && (
            <FeedbackEditor
              key={selected.id}
              item={selected}
              onSave={applyUpdate}
            />
          )}
        </div>
      )}
    </>
  );
}

interface FeedbackEditorProps {
  item: AdminFeedbackItem;
  onSave: (item: FeedbackView) => void;
}

function FeedbackEditor({ item, onSave }: FeedbackEditorProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    const reply = String(data.get("adminReply") ?? "").trim();
    const parsed = FeedbackAdminUpdateSchema.safeParse({
      status: data.get("status"),
      adminReply: reply || null,
      rewardXu: Number(data.get("rewardXu") ?? 0),
      reason: data.get("reason"),
    });
    if (!parsed.success) {
      setError("Kiểm tra số Xu, phản hồi và lý do từ 3–200 ký tự.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const updated = await adminApi<FeedbackView>(
        `${ADMIN_FEEDBACK}/${encodeURIComponent(item.id)}`,
        { method: "PATCH", body: parsed.data },
      );
      // Xóa lý do sau khi lưu để mỗi lần chỉnh sửa có lý do riêng trong Audit Log.
      const reason = form.elements.namedItem("reason");
      if (reason instanceof HTMLInputElement) reason.value = "";
      onSave(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Chưa lưu được góp ý.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="[overflow-wrap:anywhere]">{item.title}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <p className="text-sm text-muted-foreground [overflow-wrap:anywhere]">
          {item.author} · ID người chơi {item.playerId} ·{" "}
          {new Date(item.createdAt).toLocaleString("vi-VN")}
        </p>
        <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">
          {item.body}
        </p>
        {item.imageCount > 0 && (
          <div className="flex flex-wrap gap-2">
            {Array.from({ length: item.imageCount }, (_, index) => {
              const path = FEEDBACK_ROUTES.IMAGE.replace(
                ":id",
                encodeURIComponent(item.id),
              ).replace(":index", String(index));
              const src = `${API_URL}/${FEEDBACK_ROUTES.BASE}/${path}`;
              return (
                <a key={src} href={src} target="_blank" rel="noreferrer">
                  <img
                    className="h-24 w-28 rounded-md object-cover"
                    src={src}
                    alt={`Ảnh đính kèm ${index + 1}`}
                    loading="lazy"
                  />
                </a>
              );
            })}
          </div>
        )}
        <form onSubmit={submit}>
          <fieldset disabled={busy} className="space-y-4">
            <label className="grid gap-1">
              Trạng thái
              <select
                name="status"
                className={SELECT_CLASS}
                defaultValue={item.status}
              >
                <StatusOptions />
              </select>
            </label>
            <label className="grid gap-1">
              Phản hồi công khai
              <Textarea
                name="adminReply"
                defaultValue={item.adminReply ?? ""}
                maxLength={1000}
                rows={4}
              />
            </label>
            {item.rewardXu > 0 ? (
              <p>
                Đã thưởng {item.rewardXu.toLocaleString("vi-VN")} Xu qua Hộp
                thư.
              </p>
            ) : (
              <label className="grid gap-1">
                Thưởng Xu qua Hộp thư (mỗi góp ý một lần)
                <Input
                  type="number"
                  name="rewardXu"
                  min={0}
                  max={5000}
                  step={1}
                  defaultValue={0}
                  required
                />
              </label>
            )}
            <label className="grid gap-1">
              Lý do cập nhật (bắt buộc)
              <Input name="reason" required minLength={3} maxLength={200} />
            </label>
            {error && (
              <p role="alert" className="text-destructive">
                {error}
              </p>
            )}
            <Button type="submit">{busy ? "Đang lưu…" : "Lưu góp ý"}</Button>
          </fieldset>
        </form>
      </CardContent>
    </Card>
  );
}
