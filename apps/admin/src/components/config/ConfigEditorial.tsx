"use client";

import {
  ADMIN_OPS,
  AdminWikiMarkdownSchema,
  OpsAnnouncementSchema,
  OpsAnnouncementWriteSchema,
  type AdminPublishResponse,
} from "@avoria/contracts";
import { useState, type FormEvent } from "react";
import { adminApi } from "../../lib/admin-api";
import {
  DateField,
  Field,
  ReasonField,
  field,
  fieldGrid,
  utcField,
} from "../ops/OpsForm";
import { Button, Input, Textarea } from "../ui";

interface ConfigEditorialProps {
  publication: AdminPublishResponse | null;
  canPublish: boolean;
}

interface PatchNotesEditorProps {
  publication: AdminPublishResponse;
  canPublish: boolean;
}

export function ConfigEditorial({
  publication,
  canPublish,
}: ConfigEditorialProps) {
  const [wiki, setWiki] = useState("");
  const [wikiError, setWikiError] = useState("");
  const [loading, setLoading] = useState(false);
  const [copied, setCopied] = useState(false);

  async function loadWiki() {
    setLoading(true);
    setCopied(false);
    setWikiError("");
    try {
      const result = AdminWikiMarkdownSchema.parse(
        await adminApi("config/wiki-markdown"),
      );
      setWiki(result.markdown);
    } catch (error) {
      setWikiError(
        error instanceof Error ? error.message : "Không tải được bảng số liệu.",
      );
    } finally {
      setLoading(false);
    }
  }

  async function copyWiki() {
    try {
      await navigator.clipboard.writeText(wiki);
      setCopied(true);
    } catch {
      setWikiError(
        "Không sao chép tự động được. Hãy chọn và sao chép từ ô Markdown.",
      );
    }
  }

  return (
    <div className="grid gap-4">
      {publication && (
        <PatchNotesEditor
          key={`${publication.domain}@${publication.version}`}
          publication={publication}
          canPublish={canPublish}
        />
      )}
      <section className="grid gap-3 rounded-xl border border-border bg-card p-5 shadow-card">
        <h2 className="text-sm font-semibold text-foreground">
          Bảng số liệu wiki từ cấu hình đã phát hành
        </h2>
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="outline"
            disabled={loading}
            onClick={loadWiki}
          >
            {loading ? "Đang tải…" : "Tải Markdown hiện hành"}
          </Button>
          {wiki && (
            <Button type="button" variant="outline" onClick={copyWiki}>
              {copied ? "Đã sao chép" : "Sao chép Markdown"}
            </Button>
          )}
        </div>
        {wikiError && <p role="alert">{wikiError}</p>}
        {wiki && (
          <Textarea
            aria-label="Markdown bảng số liệu wiki"
            rows={10}
            value={wiki}
            readOnly
          />
        )}
      </section>
    </div>
  );
}

function PatchNotesEditor({ publication, canPublish }: PatchNotesEditorProps) {
  const { version, patchNotes, effectiveAt, effectiveNote } =
    publication;
  // Thông báo mặc định chạy từ lúc số mới có hiệu lực, giữ 3 ngày
  const endsAt = new Date(
    new Date(effectiveAt).getTime() + 3 * 24 * 3600 * 1000,
  ).toISOString();
  const [body, setBody] = useState(patchNotes.body);
  const [pending, setPending] = useState(false);
  const [posted, setPosted] = useState(false);
  const [error, setError] = useState("");

  async function publish(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canPublish || pending || posted) return;
    const form = new FormData(event.currentTarget);
    setPending(true);
    setError("");
    try {
      const input = OpsAnnouncementWriteSchema.parse({
        title: field(form, "title"),
        body,
        startsAt: utcField(form, "startsAt"),
        endsAt: utcField(form, "endsAt"),
        enabled: true,
        reason: field(form, "reason"),
      });
      OpsAnnouncementSchema.parse(
        await adminApi(ADMIN_OPS.ANNOUNCEMENTS, { body: input }),
      );
      setPosted(true);
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Không đăng được thông báo.",
      );
    } finally {
      setPending(false);
    }
  }

  return (
    <section className="grid gap-3 rounded-xl border border-border bg-card p-5 shadow-card">
      <h2 className="text-sm font-semibold text-foreground">
        Nháp ghi chú cập nhật · phiên bản {version}
      </h2>
      <p className="text-sm text-muted-foreground">
        {patchNotes.previousVersion === null
          ? "Đây là lần phát hành đầu tiên."
          : `So sánh với bản đã phát hành v${patchNotes.previousVersion}.`}
      </p>
      <p
        role="status"
        className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-700 dark:text-amber-400"
      >
        {effectiveNote}
      </p>
      {posted ? (
        <p role="status">Đã lưu thông báo trong game theo lịch đã chọn.</p>
      ) : (
        <form className="grid gap-3" onSubmit={publish}>
          <Field label="Tiêu đề">
            <Input
              name="title"
              defaultValue={patchNotes.title}
              maxLength={160}
              required
            />
          </Field>
          <Field label="Nội dung">
            <Textarea
              rows={8}
              value={body}
              onChange={(event) => setBody(event.target.value)}
              required
            />
          </Field>
          {canPublish ? (
            <>
              <p className="text-xs text-muted-foreground">
                Đăng để người chơi thấy banner và chấm đỏ 🔔 khi tới giờ bắt
                đầu. Bỏ qua nếu thay đổi không cần báo.
              </p>
              <div className={fieldGrid}>
                <DateField
                  name="startsAt"
                  label="Bắt đầu"
                  value={effectiveAt}
                />
                <DateField name="endsAt" label="Kết thúc" value={endsAt} />
              </div>
              <ReasonField />
              {body.trim().length > 4000 && (
                <p role="alert">
                  Rút gọn nội dung còn tối đa 4.000 ký tự để đăng.
                </p>
              )}
              {error && <p role="alert">{error}</p>}
              <div>
                <Button
                  type="submit"
                  disabled={pending || body.trim().length > 4000}
                >
                  {pending ? "Đang đăng…" : "Đăng thành thông báo trong game"}
                </Button>
              </div>
            </>
          ) : (
            <p>Chỉ chủ quản có thể đăng nháp ghi chú cập nhật từ màn Cấu hình.</p>
          )}
        </form>
      )}
    </section>
  );
}
