import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import {
  ADMIN_OPS,
  OPS_EVENT_STATUS,
  OpsEventCreateSchema,
  type OpsEvent,
} from "@avoria/contracts";
import {
  DAY_MS,
  EventsSchema,
  EventTargetsSchema,
  type EventDefinition,
} from "@avoria/game-config";
import { useOpsList } from "../../hooks/use-ops-list";
import { adminApi } from "../../lib/admin-api";
import { Button, Input, Modal } from "../ui";
import {
  Field,
  ListFeedback,
  ReasonField,
  field,
  fieldGrid,
  formLayout,
  formatVn,
  listLayout,
  listRow,
  vnInput,
} from "./OpsForm";

import {
  COMPONENT_LABELS,
  EventContent,
  initialFields,
  readOverride,
  PlayerPreview,
  type Fields,
} from "./EventContent";
const STATUS_LABELS: Record<OpsEvent["status"], string> = {
  DRAFT: "Bản nháp",
  SCHEDULED: "Đã lên lịch",
  LIVE: "Đang diễn ra",
  ENDED: "Đã kết thúc",
  CLOSED: "Đã đóng",
};

const { DRAFT, LIVE, ENDED, CLOSED } = OPS_EVENT_STATUS;
const localTime = (value: string) => Date.parse(`${value}+07:00`);
export function EventSchedulePanel() {
  const state = useOpsList<OpsEvent>(ADMIN_OPS.EVENTS);
  const [selected, setSelected] = useState<OpsEvent>();
  const [source, setSource] = useState<OpsEvent>();
  const [form, setForm] = useState(initialFields);
  const [version, setVersion] = useState(0);
  const [dirty, setDirty] = useState(false);
  const [savedReason, setSavedReason] = useState("");
  const [confirmReason, setConfirmReason] = useState("");
  const [catalog, setCatalog] = useState<Record<string, EventDefinition>>({});
  const [templateError, setTemplateError] = useState("");
  const [retry, setRetry] = useState(0);
  const [loading, setLoading] = useState(true);
  const locked = selected?.status === LIVE || selected?.status === ENDED;
  const start = localTime(form.startsAt);
  const end = localTime(form.endsAt);
  const claim = localTime(form.claimEndsAt);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setTemplateError("");
    const query = Number.isFinite(start)
      ? `?startsAt=${encodeURIComponent(new Date(start).toISOString())}`
      : "";
    adminApi<unknown>(ADMIN_OPS.EVENT_TEMPLATES + query)
      .then((data) => {
        if (active) setCatalog(EventsSchema.parse(data));
      })
      .catch(() => {
        if (active)
          setTemplateError(
            "Không tải được mẫu sự kiện. Kiểm tra quyền vận hành hoặc thử lại.",
          );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [start, retry]);

  const base = Object.hasOwn(catalog, form.code)
    ? catalog[form.code]
    : undefined;
  const override = base && readOverride(form, base);
  const configOverride = override?.success ? override.data : null;
  const definition = base && { ...base, ...configOverride };
  const targets = form.targets.length
    ? form.targets
    : (base?.communityGoal.milestones.map((m) => String(m.target)) ?? [
        "",
        "",
        "",
      ]);
  const conflict = state.rows.find(
    (row) =>
      row.id !== selected?.id &&
      (!selected || row.status !== DRAFT) &&
      row.status !== CLOSED &&
      row.eventCode === form.code &&
      Date.parse(row.startsAt) <= claim &&
      Date.parse(row.claimEndsAt) >= start,
  );
  const problem = !base
    ? form.code
      ? "Không có mẫu này tại thời điểm bắt đầu."
      : "Chọn mẫu sự kiện để bắt đầu."
    : !(start < end && end <= claim)
      ? "Chọn giờ bắt đầu trước giờ kết thúc. Hạn nhận thưởng không được sớm hơn giờ kết thúc."
      : !EventTargetsSchema.safeParse(targets.map(Number)).success
        ? "Ba mốc phải là số nguyên dương tăng dần."
        : override && !override.success
          ? "Kiểm tra các trường ghi đè. Danh hiệu cần đủ mã và tên hợp lệ."
          : "";

  function edit(row?: OpsEvent, copy = false, reason = "") {
    setSavedReason(reason);
    setVersion((v) => v + 1);
    setSource(copy ? row : undefined);
    setSelected(copy ? undefined : row);
    setForm(initialFields(row, copy));
    setDirty(copy);
    setConfirmReason("");
  }

  function change(patch: Partial<Fields>) {
    setForm({ ...form, ...patch });
    setDirty(true);
  }

  function durations(value: string) {
    if (!base || !value) return {};
    const ends = localTime(value) + base.suggestedDays * DAY_MS;
    return {
      endsAt: vnInput(new Date(ends).toISOString()),
      claimEndsAt: vnInput(
        new Date(ends + base.claimDays * DAY_MS).toISOString(),
      ),
    };
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (loading || templateError || problem || state.saving) return;
    const data = new FormData(event.currentTarget);
    const reason = field(data, "reason");
    const action = (event.nativeEvent as SubmitEvent).submitter?.getAttribute(
      "value",
    );
    if (action === "schedule") {
      if (selected?.status === DRAFT && !dirty && !conflict)
        setConfirmReason(reason);
      return;
    }
    if (!selected && (conflict || state.loading)) return;
    let draft: OpsEvent | undefined;
    const saved = await state.save(async () => {
      const path = selected
        ? `${ADMIN_OPS.EVENTS}/${selected.id}`
        : ADMIN_OPS.EVENTS;
      const components = { enabledComponents: form.enabled, reason };
      if (selected && action === "toggle")
        return adminApi(`${path}/toggle`, { body: components });
      const dates = {
        ...components,
        endsAt: new Date(end).toISOString(),
        claimEndsAt: new Date(claim).toISOString(),
      };
      if (locked) return adminApi(path, { method: "PATCH", body: dates });
      const body = OpsEventCreateSchema.parse({
        ...dates,
        eventCode: form.code,
        startsAt: new Date(start).toISOString(),
        communityGoalTargets: targets.map(Number),
        configOverride,
      });
      draft = await adminApi<OpsEvent>(path, {
        method: selected ? "PATCH" : "POST",
        body,
      });
      return draft;
    });
    if (saved) {
      if (draft?.status === DRAFT) edit(draft, false, reason);
      else edit();
    }
  }

  async function schedule() {
    if (
      !selected ||
      selected.status !== DRAFT ||
      !confirmReason ||
      loading ||
      !!templateError ||
      dirty ||
      state.saving ||
      conflict ||
      problem
    )
      return;
    const saved = await state.save(() =>
      adminApi(`${ADMIN_OPS.EVENTS}/${selected.id}/schedule`, {
        body: { reason: confirmReason, updatedAt: selected.updatedAt },
      }),
    );
    setConfirmReason("");
    if (saved) edit();
  }
  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <ListFeedback state={state} />
        <Link
          href="/config?domain=events"
          className="text-sm text-primary underline"
        >
          Sửa mẫu sự kiện
        </Link>
      </div>
      <ul className={listLayout}>
        {!state.error && !state.loading && !state.rows.length && (
          <li className={listRow}>Chưa có lịch sự kiện.</li>
        )}
        {state.rows.map((row) => (
          <li
            className={listRow}
            aria-current={selected?.id === row.id}
            key={row.id}
          >
            <div>
              <p className="font-medium">
                {String(
                  row.configOverride?.name ??
                    catalog[row.eventCode]?.name ??
                    row.eventCode,
                )}{" "}
                · {STATUS_LABELS[row.status]}
                {selected?.id === row.id && (
                  <span className="ml-2 text-primary">
                    {savedReason ? "Vừa lưu" : "Đang mở"}
                  </span>
                )}
              </p>
              <p className="text-sm text-muted-foreground">
                {formatVn(row.startsAt)} → {formatVn(row.endsAt)} · Nhận thưởng
                đến {formatVn(row.claimEndsAt)}
              </p>
            </div>
            <div className="flex gap-2">
              {row.status !== CLOSED && (
                <Button
                  variant="outline"
                  size="sm"
                  disabled={state.saving}
                  onClick={() => edit(row)}
                >
                  Mở lịch
                </Button>
              )}
              <Button
                variant="outline"
                size="sm"
                disabled={state.saving}
                onClick={() => edit(row, true)}
              >
                Nhân bản
              </Button>
            </div>
          </li>
        ))}
      </ul>
      <form key={version} onSubmit={submit} className={formLayout}>
        <div>
          <h2 className="font-semibold">
            {selected
              ? "Sửa lịch đã lưu"
              : source
                ? "Nhân bản thành bản nháp"
                : "Tạo lịch nháp"}
          </h2>
          <p className="text-sm text-muted-foreground">
            {source
              ? "Đã sao chép thiết lập. Chọn giờ mới cho bản sao, lịch gốc được giữ nguyên."
              : "Dùng giờ Việt Nam (UTC+7). Bản nháp chưa hiển thị cho người chơi và không cấp thưởng."}
          </p>
        </div>
        {templateError && (
          <p role="alert">
            {templateError}{" "}
            <Button
              type="button"
              variant="outline"
              onClick={() => setRetry(retry + 1)}
            >
              Thử lại
            </Button>
          </p>
        )}
        <fieldset disabled={state.saving} className="grid min-w-0 gap-4">
          <div className={fieldGrid}>
            <Field label="Mẫu sự kiện">
              <select
                name="eventCode"
                required
                disabled={locked || loading}
                className="h-10 rounded-md border border-input bg-background px-3"
                value={form.code}
                onChange={(e) =>
                  change({
                    ...initialFields(),
                    code: e.target.value,
                    startsAt: form.startsAt,
                    endsAt: form.endsAt,
                    claimEndsAt: form.claimEndsAt,
                  })
                }
              >
                <option value="" disabled>
                  Chọn theo tên
                </option>
                {Object.entries(catalog).map(([code, item]) => (
                  <option key={code} value={code}>
                    {item.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Bắt đầu (UTC+7)">
              <Input
                type="datetime-local"
                step="0.001"
                name="startsAt"
                required
                disabled={locked}
                value={form.startsAt}
                onChange={(e) =>
                  change({
                    startsAt: e.target.value,
                    ...(!form.endsAt && !form.claimEndsAt
                      ? durations(e.target.value)
                      : {}),
                  })
                }
              />
            </Field>
            <Field label="Kết thúc hoạt động (UTC+7)">
              <Input
                type="datetime-local"
                step="0.001"
                name="endsAt"
                required
                disabled={selected?.status === ENDED}
                value={form.endsAt}
                onChange={(e) => change({ endsAt: e.target.value })}
              />
            </Field>
            <Field label="Hết hạn nhận thưởng (UTC+7)">
              <Input
                type="datetime-local"
                step="0.001"
                name="claimEndsAt"
                required
                value={form.claimEndsAt}
                onChange={(e) => change({ claimEndsAt: e.target.value })}
              />
            </Field>
          </div>
          {loading && <p role="status">Đang tải mẫu…</p>}
          {base && !locked && (
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={!form.startsAt || loading}
                onClick={() => change(durations(form.startsAt))}
              >
                Dùng thời lượng mẫu
              </Button>
              {base.suggestedDays} ngày hoạt động, thêm {base.claimDays} ngày
              nhận thưởng. Kiểm tra giờ trước khi lưu.
            </div>
          )}
          <EventContent
            form={form}
            base={base}
            locked={locked}
            targets={targets}
            change={change}
          />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-semibold">Xem trước cho người chơi</h3>
            {dirty && (
              <span role="status" className="text-sm font-medium">
                Có thay đổi chưa lưu
              </span>
            )}
          </div>
          {definition && !loading && !templateError && !override?.error && (
            <PlayerPreview
              definition={definition}
              enabled={form.enabled}
              targets={targets}
            />
          )}
          {form.code && problem && !loading && !templateError && (
            <p role="alert" className="text-sm text-destructive">
              {problem}
            </p>
          )}
          {conflict && (
            <p role="alert" className="text-sm text-destructive">
              Trùng lịch cùng mẫu từ {formatVn(conflict.startsAt)} đến hết hạn
              nhận thưởng {formatVn(conflict.claimEndsAt)}.{" "}
              {!selected
                ? "Mở lịch đã có hoặc chọn thời gian khác."
                : selected.status === DRAFT && "Vẫn có thể lưu nháp."}
            </p>
          )}
          <ReasonField defaultValue={savedReason} />
          {savedReason && !dirty && (
            <p role="status" className="font-semibold text-primary">
              Đã lưu nháp · Chưa chạy
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <Button
              type="submit"
              variant={
                selected?.status === DRAFT && !dirty ? "outline" : "default"
              }
              disabled={
                loading ||
                !!templateError ||
                !!problem ||
                (!selected && state.loading) ||
                (selected?.status !== DRAFT && !!conflict)
              }
            >
              {selected ? "Lưu lịch" : "Tạo bản nháp"}
            </Button>
            {selected && (
              <Button
                type="submit"
                variant="outline"
                value="toggle"
                disabled={loading || !!templateError || !!problem}
              >
                Chỉ lưu bật/tắt thành phần
              </Button>
            )}
            {selected?.status === DRAFT && (
              <Button
                type="submit"
                autoFocus={!!savedReason}
                value="schedule"
                disabled={
                  loading || !!templateError || !!problem || dirty || !!conflict
                }
              >
                Lên lịch ngay
              </Button>
            )}
            {(selected || source || dirty) && (
              <Button type="button" variant="ghost" onClick={() => edit()}>
                Đóng chỉnh sửa
              </Button>
            )}
          </div>
        </fieldset>
      </form>
      <Modal
        isOpen={!!confirmReason}
        onClose={() => setConfirmReason("")}
        title="Xác nhận lên lịch"
        description="Chỉ bản nháp đã lưu sẽ được lên lịch."
      >
        {selected && (
          <div className="grid gap-3 text-sm">
            <strong>{definition?.name}</strong>
            <p>Lý do: {confirmReason}</p>
            <p>
              {formatVn(selected.startsAt)} → {formatVn(selected.endsAt)}{" "}
              (UTC+7)
            </p>
            <p>Nhận thưởng đến {formatVn(selected.claimEndsAt)}</p>
            <p>
              {Object.entries(COMPONENT_LABELS)
                .filter(([key]) => selected.enabledComponents[key])
                .map(([, label]) => label)
                .join(" · ")}
            </p>
            <div className="flex gap-2">
              <Button variant="outline" onClick={() => setConfirmReason("")}>
                Hủy
              </Button>
              <Button disabled={state.saving} onClick={() => void schedule()}>
                Xác nhận lên lịch
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
