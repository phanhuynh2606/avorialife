"use client";

import {
  ADMIN_OPS,
  OPS_MAINTENANCE_MODE,
  OpsAnnouncementWriteSchema,
  OpsMaintenanceWriteSchema,
  type OpsAnnouncement,
  type OpsMaintenance,
} from "@avoria/contracts";
import { useSearchParams } from "next/navigation";
import { useState, type FormEvent } from "react";
import { useOpsList } from "../../hooks/use-ops-list";
import { adminApi } from "../../lib/admin-api";
import {
  Button,
  Input,
  PageHeader,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  Textarea,
} from "../ui";
import { EventSchedulePanel } from "./EventSchedulePanel";
import { BannedWordsPanel, BroadcastPanel } from "./OpsDeliveryPanels";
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

const TABS = [
  { id: "announcements", label: "Thông báo", Panel: AnnouncementsPanel },
  { id: "events", label: "Mở đợt sự kiện", Panel: EventSchedulePanel },
  { id: "maintenance", label: "Bảo trì", Panel: MaintenancePanel },
  { id: "chat", label: "Từ cấm chat", Panel: BannedWordsPanel },
  { id: "broadcasts", label: "Thư hàng loạt", Panel: BroadcastPanel },
];

export function OpsDashboard() {
  const events = useSearchParams().get("tab") === "events";
  return (
    <section className="grid gap-5">
      <PageHeader title="Thông báo, thư & sự kiện" />
      <Tabs defaultValue={events ? "events" : "announcements"}>
        <TabsList
          aria-label="Phân hệ vận hành"
          className="max-w-full justify-start overflow-x-auto"
        >
          {TABS.map(({ id, label }) => (
            <TabsTrigger key={id} value={id}>
              {label}
            </TabsTrigger>
          ))}
        </TabsList>
        {TABS.map(({ id, Panel }) => (
          <TabsContent key={id} value={id}>
            <Panel />
          </TabsContent>
        ))}
      </Tabs>
    </section>
  );
}

// Người chơi chỉ thấy thông báo đang bật và nằm trong khung giờ; nói rõ để Admin khỏi tưởng lỗi
function announcementState(row: OpsAnnouncement, now = Date.now()) {
  if (!row.enabled) return "Đang tắt";
  if (now < new Date(row.startsAt).getTime()) return "Chưa tới giờ";
  if (now >= new Date(row.endsAt).getTime()) return "Đã hết hạn";
  return "Đang hiển thị trong game";
}

function AnnouncementsPanel() {
  const state = useOpsList<OpsAnnouncement>(ADMIN_OPS.ANNOUNCEMENTS);
  const [selected, setSelected] = useState<OpsAnnouncement | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const element = event.currentTarget;
    const form = new FormData(element);
    const saved = await state.save(() => {
      const body = OpsAnnouncementWriteSchema.parse({
        title: field(form, "title"),
        body: field(form, "body"),
        enabled: form.has("enabled"),
        startsAt: utcField(form, "startsAt"),
        endsAt: utcField(form, "endsAt"),
        reason: field(form, "reason"),
      });
      return selected
        ? adminApi(`${ADMIN_OPS.ANNOUNCEMENTS}/${selected.id}`, {
            method: "PATCH",
            body,
          })
        : adminApi(ADMIN_OPS.ANNOUNCEMENTS, { body });
    });
    if (saved) {
      element.reset();
      setSelected(null);
    }
  }

  return (
    <div className="grid gap-4">
      <ListFeedback state={state} />
      <ul className={listLayout}>
        {!state.error && !state.loading && !state.rows.length && (
          <li className={listRow}>Chưa có thông báo.</li>
        )}
        {state.rows.map((row) => (
          <li key={row.id} className={listRow}>
            <div>
              <p className="font-medium">
                {row.title} · {announcementState(row)}
              </p>
              <p className="text-sm text-muted-foreground">
                {formatVn(row.startsAt)} → {formatVn(row.endsAt)} (UTC+7)
              </p>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setSelected(row)}
            >
              Sửa
            </Button>
          </li>
        ))}
      </ul>
      <form key={selected?.id} className={formLayout} onSubmit={submit}>
        <h2 className="font-semibold">
          {selected ? "Sửa thông báo" : "Tạo thông báo"}
        </h2>
        <Field label="Tiêu đề">
          <Input
            name="title"
            defaultValue={selected?.title}
            maxLength={160}
            required
          />
        </Field>
        <Field label="Nội dung">
          <Textarea
            name="body"
            defaultValue={selected?.body}
            maxLength={4000}
            required
          />
        </Field>
        <div className={fieldGrid}>
          <DateField
            name="startsAt"
            label="Bắt đầu"
            value={selected?.startsAt}
          />
          <DateField name="endsAt" label="Kết thúc" value={selected?.endsAt} />
        </div>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            name="enabled"
            defaultChecked={selected?.enabled ?? true}
          />{" "}
          Bật thông báo
        </label>
        <p className="text-xs text-muted-foreground">
          Người chơi đang online thấy banner trên màn hình trong khoảng 1 phút
          sau khi tới giờ bắt đầu; chuông 🔔 có chấm đỏ tới khi họ mở xem.
        </p>
        <ReasonField />
        <div className="flex gap-2">
          <Button type="submit" disabled={state.saving}>
            Lưu thông báo
          </Button>
          {selected && (
            <Button
              type="button"
              variant="ghost"
              onClick={() => setSelected(null)}
            >
              Đóng chỉnh sửa
            </Button>
          )}
        </div>
      </form>
    </div>
  );
}

const MODE_LABELS = {
  WARN_ONLY: "Chỉ cảnh báo",
  BLOCK_LOGIN: "Chặn đăng nhập và đăng ký",
};

function MaintenancePanel() {
  const state = useOpsList<OpsMaintenance>(ADMIN_OPS.MAINTENANCE);
  const [selected, setSelected] = useState<OpsMaintenance | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const element = event.currentTarget;
    const form = new FormData(element);
    const requestedCancel =
      (event.nativeEvent as SubmitEvent).submitter?.getAttribute("value") ===
      "cancel";
    const reason = field(form, "reason");
    const saved = await state.save(() => {
      const path = selected
        ? `${ADMIN_OPS.MAINTENANCE}/${selected.id}`
        : ADMIN_OPS.MAINTENANCE;
      if (selected && requestedCancel)
        return adminApi(`${path}/cancel`, { body: { reason } });
      const body = OpsMaintenanceWriteSchema.parse({
        mode: field(form, "mode"),
        message: field(form, "message"),
        startsAt: utcField(form, "startsAt"),
        endsAt: utcField(form, "endsAt"),
        reason,
      });
      return adminApi(path, { method: selected ? "PATCH" : "POST", body });
    });
    if (saved) {
      element.reset();
      setSelected(null);
    }
  }

  return (
    <div className="grid gap-4">
      <ListFeedback state={state} />
      <ul className={listLayout}>
        {!state.error && !state.loading && !state.rows.length && (
          <li className={listRow}>Chưa có lịch bảo trì.</li>
        )}
        {state.rows.map((row) => (
          <li key={row.id} className={listRow}>
            <div>
              <p className="font-medium">
                {MODE_LABELS[row.mode]}
                {row.cancelledAt && " · Đã hủy"}
              </p>
              <p className="text-sm text-muted-foreground">
                {formatVn(row.startsAt)} → {formatVn(row.endsAt)} (UTC+7)
              </p>
              <p className="text-sm">{row.message}</p>
            </div>
            {!row.cancelledAt && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => setSelected(row)}
              >
                Mở lịch
              </Button>
            )}
          </li>
        ))}
      </ul>
      <form key={selected?.id} className={formLayout} onSubmit={submit}>
        <h2 className="font-semibold">
          {selected ? "Sửa lịch bảo trì" : "Tạo lịch bảo trì"}
        </h2>
        <Field label="Chế độ">
          <select
            name="mode"
            defaultValue={selected?.mode ?? OPS_MAINTENANCE_MODE.WARN_ONLY}
            className="h-9 rounded-md border bg-background px-3"
          >
            {Object.entries(MODE_LABELS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Thông điệp cho người chơi">
          <Textarea
            name="message"
            defaultValue={selected?.message}
            maxLength={4000}
            required
          />
        </Field>
        <div className={fieldGrid}>
          <DateField
            name="startsAt"
            label="Bắt đầu"
            value={selected?.startsAt}
          />
          <DateField name="endsAt" label="Kết thúc" value={selected?.endsAt} />
        </div>
        <ReasonField />
        <div className="flex flex-wrap gap-2">
          <Button type="submit" disabled={state.saving}>
            Lưu lịch bảo trì
          </Button>
          {selected && (
            <>
              <Button
                type="submit"
                variant="destructive"
                value="cancel"
                disabled={state.saving}
              >
                Hủy lịch bảo trì
              </Button>
              <Button
                type="button"
                variant="ghost"
                onClick={() => setSelected(null)}
              >
                Đóng chỉnh sửa
              </Button>
            </>
          )}
        </div>
      </form>
    </div>
  );
}
