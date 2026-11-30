import { useState, type FormEvent } from "react";
import {
  ADMIN_OPS,
  OPS_EVENT_STATUS,
  OpsEventCreateSchema,
  type OpsEvent,
} from "@avoria/contracts";
import { useOpsList } from "../../hooks/use-ops-list";
import { adminApi } from "../../lib/admin-api";
import { Button, Input, Textarea } from "../ui";
import {
  DateField,
  Field,
  ListFeedback,
  ReasonField,
  field,
  fieldGrid,
  formLayout,
  formatVn,
  listLayout,
  listRow,
  utcField,
} from "./OpsForm";

const COMPONENT_LABELS = {
  quests: "Nhiệm vụ",
  shop: "Cửa hàng",
  communityGoal: "Mục tiêu cộng đồng",
  minigame: "Trò chơi nhỏ",
  cityDecor: "Trang trí thành phố",
  loginBonus: "Thưởng đăng nhập",
} as const;
const STATUS_LABELS: Record<OpsEvent["status"], string> = {
  DRAFT: "Bản nháp",
  SCHEDULED: "Đã lên lịch",
  LIVE: "Đang diễn ra",
  ENDED: "Đã kết thúc",
  CLOSED: "Đã đóng",
};

export function EventSchedulePanel() {
  const state = useOpsList<OpsEvent>(ADMIN_OPS.EVENTS);
  const [selected, setSelected] = useState<OpsEvent | null>(null);
  const [version, setVersion] = useState(0);
  const locked =
    selected?.status === OPS_EVENT_STATUS.LIVE ||
    selected?.status === OPS_EVENT_STATUS.ENDED;
  const draft = selected?.status === OPS_EVENT_STATUS.DRAFT;

  function edit(row: OpsEvent | null) {
    setSelected(row);
    setVersion((value) => value + 1);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const submitter = (event.nativeEvent as SubmitEvent).submitter;
    const action = submitter?.getAttribute("value");
    const reason = field(form, "reason");
    const enabledComponents = Object.fromEntries(
      Object.keys(COMPONENT_LABELS).map((key) => [key, form.has(key)]),
    );
    const saved = await state.save(async () => {
      const path = selected
        ? `${ADMIN_OPS.EVENTS}/${selected.id}`
        : ADMIN_OPS.EVENTS;
      if (selected && action === "schedule") {
        return adminApi(`${path}/schedule`, { body: { reason } });
      }
      if (selected && action === "toggle") {
        return adminApi(`${path}/toggle`, {
          body: { enabledComponents, reason },
        });
      }
      const data = {
        reason,
        enabledComponents,
        endsAt: utcField(form, "endsAt"),
        claimEndsAt: utcField(form, "claimEndsAt"),
      };
      if (locked) return adminApi(path, { method: "PATCH", body: data });
      const body = OpsEventCreateSchema.parse({
        ...data,
        eventCode: field(form, "eventCode"),
        startsAt: utcField(form, "startsAt"),
        communityGoalTargets: ["target1", "target2", "target3"].map((key) =>
          Number(field(form, key)),
        ),
        configOverride: JSON.parse(
          field(form, "configOverride").trim() || "null",
        ),
      });
      return adminApi(path, { method: selected ? "PATCH" : "POST", body });
    });
    if (saved) edit(null);
  }

  return (
    <div className="grid gap-4">
      <ListFeedback state={state} />
      <ul className={listLayout}>
        {!state.rows.length && (
          <li className={listRow}>Chưa có lịch sự kiện.</li>
        )}
        {state.rows.map((row) => (
          <li className={listRow} key={row.id}>
            <div>
              <p className="font-medium">
                {row.eventCode} · {STATUS_LABELS[row.status]}
              </p>
              <p className="text-sm text-muted-foreground">
                {formatVn(row.startsAt)} → {formatVn(row.endsAt)} · Nhận thưởng
                đến {formatVn(row.claimEndsAt)}
              </p>
            </div>
            {row.status !== OPS_EVENT_STATUS.CLOSED && (
              <Button variant="outline" size="sm" onClick={() => edit(row)}>
                Mở lịch
              </Button>
            )}
          </li>
        ))}
      </ul>
      <form key={version} onSubmit={submit} className={formLayout}>
        <h2 className="font-semibold">
          {selected ? `Sửa lịch ${selected.eventCode}` : "Tạo lịch nháp"}
        </h2>
        <div className={fieldGrid}>
          <Field label="Mã sự kiện">
            <Input
              name="eventCode"
              defaultValue={selected?.eventCode}
              pattern="[a-z0-9_]{1,64}"
              required
              disabled={locked}
            />
          </Field>
          {locked && selected ? (
            <p className="text-sm">
              Bắt đầu (UTC+7) · {formatVn(selected.startsAt)}
            </p>
          ) : (
            <DateField
              name="startsAt"
              label="Bắt đầu"
              value={selected?.startsAt}
            />
          )}
          <DateField name="endsAt" label="Kết thúc" value={selected?.endsAt} />
          <DateField
            name="claimEndsAt"
            label="Hết hạn nhận thưởng"
            value={selected?.claimEndsAt}
          />
        </div>
        <fieldset className="grid gap-2 sm:grid-cols-3">
          <legend className="mb-2 text-sm font-medium">Thành phần bật</legend>
          {Object.entries(COMPONENT_LABELS).map(([key, label]) => (
            <label key={key} className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                name={key}
                defaultChecked={selected?.enabledComponents[key] ?? false}
              />
              {label}
            </label>
          ))}
        </fieldset>
        {!locked && (
          <>
            <div className="grid gap-3 sm:grid-cols-3">
              {["target1", "target2", "target3"].map((key, index) => (
                <Field key={key} label={`Mục tiêu cộng đồng ${index + 1}`}>
                  <Input
                    type="number"
                    name={key}
                    min={1}
                    max={2_147_483_647}
                    required
                    defaultValue={selected?.communityGoalTargets[index]}
                  />
                </Field>
              ))}
            </div>
            <Field label="Config override (JSON, tùy chọn)">
              <Textarea
                className="font-mono"
                name="configOverride"
                defaultValue={
                  selected?.configOverride
                    ? JSON.stringify(selected.configOverride, null, 2)
                    : ""
                }
              />
            </Field>
          </>
        )}
        <ReasonField />
        <div className="flex flex-wrap gap-2">
          <Button type="submit" disabled={state.saving}>
            {selected ? "Lưu lịch" : "Tạo bản nháp"}
          </Button>
          {selected && (
            <Button
              type="submit"
              variant="outline"
              value="toggle"
              disabled={state.saving}
            >
              Lưu bật/tắt thành phần
            </Button>
          )}
          {draft && (
            <Button
              type="submit"
              variant="outline"
              value="schedule"
              disabled={state.saving}
            >
              Lên lịch theo bản đã lưu
            </Button>
          )}
          {selected && (
            <Button type="button" variant="ghost" onClick={() => edit(null)}>
              Đóng chỉnh sửa
            </Button>
          )}
        </div>
      </form>
    </div>
  );
}
