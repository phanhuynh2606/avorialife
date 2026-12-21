import type { ReactNode } from "react";
import { Button, Input } from "../ui";
import type { useOpsList } from "../../hooks/use-ops-list";

const VN_OFFSET = 7 * 60 * 60 * 1000;
const formatter = new Intl.DateTimeFormat("vi-VN", {
  timeZone: "Asia/Ho_Chi_Minh",
  dateStyle: "short",
  timeStyle: "short",
});

export const formatVn = (value: string) => formatter.format(new Date(value));

export const vnInput = (value?: string) =>
  value
    ? new Date(Date.parse(value) + VN_OFFSET).toISOString().slice(0, 23)
    : "";

export function field(form: FormData, key: string) {
  return String(form.get(key) ?? "");
}

export function utcField(form: FormData, key: string) {
  return new Date(`${field(form, key)}+07:00`).toISOString();
}

export function Field({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <label className="grid gap-1 text-sm font-medium">
      {label}
      {children}
    </label>
  );
}

export function DateField({
  name,
  label,
  value,
}: {
  name: string;
  label: string;
  value?: string;
}) {
  return (
    <Field label={`${label} (UTC+7)`}>
      <Input
        type="datetime-local"
        step="0.001"
        name={name}
        defaultValue={vnInput(value)}
        required
      />
    </Field>
  );
}

export function ReasonField({ defaultValue }: { defaultValue?: string }) {
  return (
    <Field label="Lý do">
      <Input
        name="reason"
        defaultValue={defaultValue}
        minLength={5}
        maxLength={500}
        required
      />
    </Field>
  );
}

interface ListFeedbackProps {
  state: Pick<
    ReturnType<typeof useOpsList<unknown>>,
    "loading" | "error" | "notice" | "reload"
  >;
}

export function ListFeedback({ state }: ListFeedbackProps) {
  return (
    <div className="flex flex-wrap items-center gap-3 text-sm">
      <Button
        size="sm"
        variant="outline"
        onClick={() => void state.reload()}
        disabled={state.loading}
      >
        Làm mới danh sách
      </Button>
      {state.loading && <span role="status">Đang tải…</span>}
      {state.error && (
        <span role="alert" className="text-destructive">
          {state.error}
        </span>
      )}
      {state.notice && !state.error && (
        <span role="status">{state.notice}</span>
      )}
    </div>
  );
}

export const formLayout =
  "grid gap-4 rounded-xl border border-border bg-card p-5 shadow-card";
export const fieldGrid = "grid gap-3 md:grid-cols-2";
export const listLayout =
  "divide-y divide-border/70 rounded-xl border border-border bg-card shadow-card overflow-hidden";
export const listRow =
  "flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 hover:bg-muted/30 transition-colors";
