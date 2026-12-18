import type { OpsEvent } from "@avoria/contracts";
import {
  EventOverrideSchema,
  EVENT_PERIOD,
  EVENT_REWARD_KIND,
  type EventDefinition,
} from "@avoria/game-config";
import { Input, Switch } from "../ui";
import { Field, fieldGrid, vnInput } from "./OpsForm";
export const COMPONENT_LABELS = {
  quests: "Nhiệm vụ",
  shop: "Cửa hàng",
  communityGoal: "Mục tiêu cộng đồng",
  minigame: "Trò chơi nhỏ",
  cityDecor: "Trang trí thành phố",
  loginBonus: "Thưởng đăng nhập",
} as const;
const count = (value: number) => value.toLocaleString("vi-VN");

export function PlayerPreview({
  definition,
  enabled,
  targets,
}: {
  definition: EventDefinition;
  enabled: Record<string, boolean>;
  targets: string[];
}) {
  const { name, minimumLevel, currency, quests, communityGoal, shop } =
    definition;
  return (
    <section
      className="space-y-3 rounded-xl border bg-muted/40 p-4 text-sm"
      aria-label="Xem trước cho người chơi"
    >
      <h3 className="text-base font-semibold">{name}</h3>
      <p>
        Từ cấp {minimumLevel} · {currency.name}
      </p>
      {enabled.quests && (
        <div>
          <h4 className="font-semibold">Nhiệm vụ</h4>
          {quests.map((q) => (
            <p
              className="flex justify-between gap-2 border-b py-2"
              key={q.code}
            >
              <span>
                {q.name} ·{" "}
                {q.period === EVENT_PERIOD.DAILY ? "Mỗi ngày" : "Một lần"}
              </span>
              <strong className="shrink-0">+{count(q.tickets)} phiếu</strong>
            </p>
          ))}
        </div>
      )}
      {enabled.communityGoal && (
        <div>
          <h4 className="font-semibold">{communityGoal.name}</h4>
          <p>
            Tối đa {count(communityGoal.maxPerDay)} mỗi ngày · Đóng góp ít nhất{" "}
            {count(communityGoal.minContribution)} để nhận thưởng.
          </p>
          {communityGoal.milestones.map(({ reward }, i) => (
            <p key={i} className="mt-1">
              Mốc {targets[i] ? count(Number(targets[i])) : "…"} ·{" "}
              {reward.kind === EVENT_REWARD_KIND.TITLE
                ? `Danh hiệu ${reward.name}`
                : `${reward.item.name} × ${reward.item.quantity}`}
            </p>
          ))}
        </div>
      )}
      {enabled.shop && (
        <div>
          <h4 className="font-semibold">Đổi quà</h4>
          {shop.map(({ code, item, price, perPlayerLimit }) => (
            <p key={code}>
              {item.name} × {item.quantity} · {count(price)} phiếu
              {perPlayerLimit && ` · Tối đa ${perPlayerLimit} lượt`}
            </p>
          ))}
        </div>
      )}
      {!enabled.shop && !enabled.quests && !enabled.communityGoal && (
        <p>Đang tắt cả nhiệm vụ, cửa hàng và mục tiêu cộng đồng.</p>
      )}
    </section>
  );
}

export function initialFields(row?: OpsEvent, copy = false) {
  const override = EventOverrideSchema.parse(row?.configOverride ?? {});
  const goal = override.communityGoal;
  const reward = goal?.milestones[2].reward;
  const title = reward?.kind === EVENT_REWARD_KIND.TITLE ? reward : undefined;
  return {
    code: row?.eventCode ?? "",
    startsAt: copy ? "" : vnInput(row?.startsAt),
    endsAt: copy ? "" : vnInput(row?.endsAt),
    claimEndsAt: copy ? "" : vnInput(row?.claimEndsAt),
    targets: row?.communityGoalTargets.map(String) ?? [],
    enabled:
      row?.enabledComponents ??
      ({
        quests: true,
        communityGoal: true,
        shop: true,
        minigame: false,
        cityDecor: false,
        loginBonus: false,
      } as Record<string, boolean>),
    override: !!row?.configOverride,
    name: override.name ?? "",
    level: String(override.minimumLevel ?? ""),
    goalName: goal?.name ?? "",
    limit: String(goal?.maxPerDay ?? ""),
    titleCode: title?.code ?? "",
    titleName: title?.name ?? "",
    original: override,
  };
}

export type Fields = ReturnType<typeof initialFields>;

export function readOverride(form: Fields, base: EventDefinition) {
  if (!form.override) return null;
  const goal = form.original.communityGoal ?? base.communityGoal;
  const titleCode = form.titleCode.trim();
  const titleName = form.titleName.trim();
  return EventOverrideSchema.safeParse({
    ...(form.original.quests && { quests: form.original.quests }),
    ...(form.name.trim() && { name: form.name.trim() }),
    ...(form.level && { minimumLevel: Number(form.level) }),
    ...((form.original.communityGoal ||
      form.goalName.trim() ||
      form.limit ||
      titleName ||
      titleCode) && {
      communityGoal: {
        ...goal,
        name: form.goalName.trim() || base.communityGoal.name,
        maxPerDay: Number(form.limit || base.communityGoal.maxPerDay),
        milestones: goal.milestones.map((m, i) =>
          i === 2 && (titleCode || titleName)
            ? {
                ...m,
                reward: {
                  kind: EVENT_REWARD_KIND.TITLE,
                  code: titleCode,
                  name: titleName,
                },
              }
            : i === 2 && m.reward.kind === EVENT_REWARD_KIND.TITLE
              ? { ...m, reward: base.communityGoal.milestones[2].reward }
              : m,
        ),
      },
    }),
  });
}

export function EventContent({
  form,
  base,
  locked,
  targets,
  change,
}: {
  form: Fields;
  base?: EventDefinition;
  locked: boolean;
  targets: string[];
  change: (patch: Partial<Fields>) => void;
}) {
  return (
    <>
      <fieldset className="grid gap-2 sm:grid-cols-3">
        <legend className="mb-1 text-sm font-medium">Thành phần bật</legend>
        {Object.entries(COMPONENT_LABELS).map(([key, label]) => (
          <label key={key} className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              name={key}
              checked={form.enabled[key] ?? false}
              onChange={(event) =>
                change({
                  enabled: { ...form.enabled, [key]: event.target.checked },
                })
              }
            />
            {label}
          </label>
        ))}
      </fieldset>
      <p className="text-sm text-muted-foreground">
        Bật các phần cần dùng. Trò chơi nhỏ, trang trí và thưởng đăng nhập cần
        có nội dung hỗ trợ riêng.
      </p>
      {!locked && base && (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            {targets.map((value, index) => (
              <Field key={index} label={`Mốc cộng đồng ${index + 1}`}>
                <Input
                  type="number"
                  name={`target${index + 1}`}
                  min={1}
                  max={2147483647}
                  required
                  value={value}
                  onChange={(e) =>
                    change({
                      targets: targets.map((v, i) =>
                        i === index ? e.target.value : v,
                      ),
                    })
                  }
                />
              </Field>
            ))}
          </div>
          <p className="text-sm text-muted-foreground">
            Tổng đóng góp của mọi người để mở từng phần thưởng. Điền đủ ba mốc
            tăng dần, kể cả khi đang tắt mục tiêu.
          </p>
          <label className="flex items-center gap-2 text-sm font-semibold">
            <Switch
              checked={form.override}
              aria-label="Bật ghi đè cấu hình sự kiện"
              onCheckedChange={(override) => change({ override })}
            />
            Ghi đè thông số riêng cho lịch này
          </label>
          {form.override && (
            <div className={fieldGrid}>
              <p className="col-span-full text-sm">
                Để trống để dùng mẫu. Tắt ghi đè sẽ xóa cả phần tùy chỉnh đã lưu
                khi bạn lưu lại lịch.
              </p>
              <Field label="Tên hiển thị">
                <Input
                  maxLength={120}
                  placeholder={base.name}
                  value={form.name}
                  onChange={(e) => change({ name: e.target.value })}
                />
              </Field>
              <Field label="Cấp tối thiểu để tham gia">
                <Input
                  type="number"
                  min={1}
                  placeholder={String(base.minimumLevel)}
                  value={form.level}
                  onChange={(e) => change({ level: e.target.value })}
                />
              </Field>
              <Field label="Tên mục tiêu cộng đồng">
                <Input
                  maxLength={120}
                  placeholder={base.communityGoal.name}
                  value={form.goalName}
                  onChange={(e) => change({ goalName: e.target.value })}
                />
              </Field>
              <Field label="Giới hạn đóng góp mỗi người mỗi ngày">
                <Input
                  type="number"
                  min={1}
                  placeholder={String(base.communityGoal.maxPerDay)}
                  value={form.limit}
                  onChange={(e) => change({ limit: e.target.value })}
                />
              </Field>
              {base.communityGoal.milestones[2].reward.kind ===
                EVENT_REWARD_KIND.TITLE && (
                <>
                  <Field label="Mã danh hiệu mốc 3 (chữ thường, số, _)">
                    <Input
                      maxLength={64}
                      pattern="[a-z0-9_]+"
                      value={form.titleCode}
                      onChange={(e) => change({ titleCode: e.target.value })}
                    />
                  </Field>
                  <Field label="Tên danh hiệu mốc 3">
                    <Input
                      maxLength={120}
                      value={form.titleName}
                      onChange={(e) => change({ titleName: e.target.value })}
                    />
                  </Field>
                </>
              )}
            </div>
          )}
        </>
      )}
    </>
  );
}
