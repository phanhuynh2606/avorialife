import { useState, type FormEvent } from "react";
import {
  ADMIN_OPS,
  OPS_EVENT_STATUS,
  OpsEventCreateSchema,
  type OpsEvent,
} from "@avoria/contracts";
import { useOpsList } from "../../hooks/use-ops-list";
import { adminApi } from "../../lib/admin-api";
import { Button, Input, Switch } from "../ui";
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

interface OverrideFormState {
  enabled: boolean;
  name: string;
  minimumLevel: string;
  goalName: string;
  goalMetricCode: string;
  goalMaxPerDay: string;
  goalMinContribution: string;
  milestone3TitleCode: string;
  milestone3TitleName: string;
}

function readOverrideState(raw: Record<string, unknown> | null): OverrideFormState {
  if (!raw) {
    return {
      enabled: false,
      name: "",
      minimumLevel: "",
      goalName: "",
      goalMetricCode: "",
      goalMaxPerDay: "",
      goalMinContribution: "",
      milestone3TitleCode: "",
      milestone3TitleName: "",
    };
  }
  const goal = (raw.communityGoal ?? {}) as Record<string, unknown>;
  const milestones = Array.isArray(goal.milestones)
    ? (goal.milestones as Record<string, unknown>[])
    : [];
  const lastReward = (milestones[2]?.reward ?? {}) as Record<string, unknown>;
  return {
    enabled: true,
    name: typeof raw.name === "string" ? raw.name : "",
    minimumLevel:
      typeof raw.minimumLevel === "number" ? String(raw.minimumLevel) : "",
    goalName: typeof goal.name === "string" ? goal.name : "",
    goalMetricCode: typeof goal.metricCode === "string" ? goal.metricCode : "",
    goalMaxPerDay:
      typeof goal.maxPerDay === "number" ? String(goal.maxPerDay) : "",
    goalMinContribution:
      typeof goal.minContribution === "number"
        ? String(goal.minContribution)
        : "",
    milestone3TitleCode:
      lastReward.kind === "title" && typeof lastReward.code === "string"
        ? lastReward.code
        : "",
    milestone3TitleName:
      lastReward.kind === "title" && typeof lastReward.name === "string"
        ? lastReward.name
        : "",
  };
}

function buildConfigOverride(
  state: OverrideFormState,
  existing: Record<string, unknown> | null,
): Record<string, unknown> | null {
  if (!state.enabled) return null;
  const next: Record<string, unknown> = existing ? { ...existing } : {};

  if (state.name.trim()) next.name = state.name.trim();
  else delete next.name;

  const minLv = Number(state.minimumLevel);
  if (state.minimumLevel.trim() && Number.isInteger(minLv) && minLv > 0) {
    next.minimumLevel = minLv;
  } else {
    delete next.minimumLevel;
  }

  const prevGoal = (next.communityGoal ?? null) as Record<string, unknown> | null;
  if (
    prevGoal ||
    state.goalName.trim() ||
    state.goalMetricCode.trim() ||
    state.goalMaxPerDay.trim() ||
    state.milestone3TitleCode.trim()
  ) {
    const goal: Record<string, unknown> = prevGoal ? { ...prevGoal } : {};
    if (state.goalName.trim()) goal.name = state.goalName.trim();
    if (state.goalMetricCode.trim()) {
      goal.metricCode = state.goalMetricCode.trim();
    }
    const maxDay = Number(state.goalMaxPerDay);
    if (state.goalMaxPerDay.trim() && maxDay > 0) goal.maxPerDay = maxDay;
    const minContrib = Number(state.goalMinContribution);
    if (state.goalMinContribution.trim() && minContrib > 0) {
      goal.minContribution = minContrib;
    }
    if (
      Array.isArray(goal.milestones) &&
      goal.milestones.length === 3 &&
      state.milestone3TitleCode.trim() &&
      state.milestone3TitleName.trim()
    ) {
      const m = [...(goal.milestones as Record<string, unknown>[])];
      m[2] = {
        ...m[2],
        reward: {
          kind: "title",
          code: state.milestone3TitleCode.trim(),
          name: state.milestone3TitleName.trim(),
        },
      };
      goal.milestones = m;
    }
    if (Object.keys(goal).length > 0) next.communityGoal = goal;
  }

  return Object.keys(next).length > 0 ? next : null;
}

export function EventSchedulePanel() {
  const state = useOpsList<OpsEvent>(ADMIN_OPS.EVENTS);
  const [selected, setSelected] = useState<OpsEvent | null>(null);
  const [version, setVersion] = useState(0);
  const [overrideState, setOverrideState] = useState<OverrideFormState>(() =>
    readOverrideState(null),
  );
  const locked =
    selected?.status === OPS_EVENT_STATUS.LIVE ||
    selected?.status === OPS_EVENT_STATUS.ENDED;
  const draft = selected?.status === OPS_EVENT_STATUS.DRAFT;

  function edit(row: OpsEvent | null) {
    setSelected(row);
    setOverrideState(readOverrideState(row?.configOverride ?? null));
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
        configOverride: buildConfigOverride(
          overrideState,
          selected?.configOverride ?? null,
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

            <div className="rounded-xl border border-border bg-muted/25 p-4 space-y-3">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <div className="text-sm font-semibold text-foreground">
                    Ghi đè thông số sự kiện (tùy chọn)
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Để tắt nếu dùng nguyên cấu hình mặc định của mã sự kiện.
                  </p>
                </div>
                <Switch
                  checked={overrideState.enabled}
                  aria-label="Bật ghi đè cấu hình sự kiện"
                  onCheckedChange={(checked) =>
                    setOverrideState((prev) => ({ ...prev, enabled: checked }))
                  }
                />
              </div>

              {overrideState.enabled && (
                <div className="grid gap-3 sm:grid-cols-2 pt-2 border-t border-border/70">
                  <Field label="Tên sự kiện hiển thị">
                    <Input
                      value={overrideState.name}
                      placeholder="Để trống để giữ tên mặc định"
                      onChange={(e) =>
                        setOverrideState((prev) => ({
                          ...prev,
                          name: e.target.value,
                        }))
                      }
                    />
                  </Field>
                  <Field label="Cấp độ tối thiểu">
                    <Input
                      type="number"
                      min={1}
                      value={overrideState.minimumLevel}
                      placeholder="Ví dụ: 3"
                      onChange={(e) =>
                        setOverrideState((prev) => ({
                          ...prev,
                          minimumLevel: e.target.value,
                        }))
                      }
                    />
                  </Field>
                  <Field label="Tên mục tiêu cộng đồng">
                    <Input
                      value={overrideState.goalName}
                      placeholder="Tùy chọn"
                      onChange={(e) =>
                        setOverrideState((prev) => ({
                          ...prev,
                          goalName: e.target.value,
                        }))
                      }
                    />
                  </Field>
                  <Field label="Giới hạn đóng góp / ngày">
                    <Input
                      type="number"
                      min={1}
                      value={overrideState.goalMaxPerDay}
                      placeholder="Tùy chọn"
                      onChange={(e) =>
                        setOverrideState((prev) => ({
                          ...prev,
                          goalMaxPerDay: e.target.value,
                        }))
                      }
                    />
                  </Field>
                  <Field label="Mã danh hiệu mốc 3 (nếu ghi đè)">
                    <Input
                      value={overrideState.milestone3TitleCode}
                      placeholder="Ví dụ: mua_he_ruc_ro"
                      onChange={(e) =>
                        setOverrideState((prev) => ({
                          ...prev,
                          milestone3TitleCode: e.target.value,
                        }))
                      }
                    />
                  </Field>
                  <Field label="Tên danh hiệu mốc 3 (nếu ghi đè)">
                    <Input
                      value={overrideState.milestone3TitleName}
                      placeholder="Ví dụ: Cư Dân Mùa Hạ"
                      onChange={(e) =>
                        setOverrideState((prev) => ({
                          ...prev,
                          milestone3TitleName: e.target.value,
                        }))
                      }
                    />
                  </Field>
                </div>
              )}
            </div>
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
