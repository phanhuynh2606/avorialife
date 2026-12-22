"use client";

import { CodeDetails } from "../CodeDetails";
import {
  ADMIN_OPS,
  OPS_QUEUE_JOB_STATES,
  OPS_WORKER_QUEUE,
  OpsReasonSchema,
  type OpsWorkerQueue,
} from "@avoria/contracts";
import { useState, type FormEvent } from "react";
import { useOpsList } from "../../hooks/use-ops-list";
import { adminApi } from "../../lib/admin-api";
import {
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Modal,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "../ui";
import {
  ListFeedback,
  ReasonField,
  field,
  listLayout,
  listRow,
} from "./OpsForm";

const queueLabels: Record<OpsWorkerQueue["name"], string> = {
  [OPS_WORKER_QUEUE.ANALYTICS_RETENTION]: "Dọn dữ liệu phân tích",
  [OPS_WORKER_QUEUE.CHAT_RETENTION]: "Dọn lịch sử trò chuyện",
  [OPS_WORKER_QUEUE.EVENT_CLOSE]: "Đóng sự kiện",
  [OPS_WORKER_QUEUE.NOTIFICATION]: "Thông báo đẩy",
  [OPS_WORKER_QUEUE.MAIL_BROADCAST]: "Gửi thư hàng loạt",
  [OPS_WORKER_QUEUE.SHIPPER_PARCELS]: "Giao bưu kiện",
};

const STATE_LABELS: Record<(typeof OPS_QUEUE_JOB_STATES)[number], string> = {
  waiting: "Đang chờ",
  active: "Đang chạy",
  delayed: "Hẹn giờ",
  failed: "Lỗi",
  completed: "Hoàn tất",
};

export function WorkerQueuesPanel() {
  const state = useOpsList<OpsWorkerQueue>(ADMIN_OPS.QUEUES);
  const [selected, setSelected] = useState<{
    queue: OpsWorkerQueue["name"];
    id: string;
  } | null>(null);

  async function retry(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected || state.saving) return;
    const form = new FormData(event.currentTarget);
    const path = `${ADMIN_OPS.QUEUES}/${encodeURIComponent(selected.queue)}/jobs/${encodeURIComponent(selected.id)}/retry`;
    const saved = await state.save(() =>
      adminApi(path, {
        body: OpsReasonSchema.parse({ reason: field(form, "reason") }),
      }),
    );
    if (saved) setSelected(null);
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Hàng đợi tác vụ</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <ListFeedback state={state} />
        {!state.error && !state.loading && !state.rows.length && (
          <p role="status">Chưa có dữ liệu.</p>
        )}
        {state.rows.some((queue) => queue.workers === 0) && (
          <p
            role="alert"
            className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 text-sm text-rose-500"
          >
            Có hàng đợi chưa có tiến trình xử lý. Báo đội vận hành kiểm tra dịch
            vụ chạy nền.
          </p>
        )}
        {state.rows.length > 0 && (
          <Table aria-label="Số tác vụ theo hàng đợi">
            <TableHeader>
              <TableRow>
                <TableHead scope="col">Hàng đợi</TableHead>
                <TableHead scope="col">Tiến trình</TableHead>
                {OPS_QUEUE_JOB_STATES.map((status) => (
                  <TableHead key={status} scope="col">
                    {STATE_LABELS[status]}
                  </TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {state.rows.map(({ name, counts, workers }) => (
                <TableRow key={name}>
                  <TableHead scope="row" className="normal-case">
                    {queueLabels[name]}
                    <CodeDetails code={name} />
                  </TableHead>
                  <TableCell
                    className={
                      workers ? undefined : "font-semibold text-rose-500"
                    }
                  >
                    {workers || "Không chạy"}
                  </TableCell>
                  {OPS_QUEUE_JOB_STATES.map((status) => (
                    <TableCell key={status}>{counts[status]}</TableCell>
                  ))}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
        {state.rows.length > 0 &&
          !state.rows.some((queue) => queue.failedJobs.length) && (
            <p className="text-sm text-muted-foreground">
              Không có tác vụ lỗi.
            </p>
          )}
        {state.rows
          .filter((queue) => queue.failedJobs.length > 0)
          .map(({ name, failedJobs }) => (
            <section key={name} className="space-y-2">
              <h3 className="text-sm font-semibold">
                Tác vụ lỗi gần nhất · {queueLabels[name]}
              </h3>
              <ul className={listLayout}>
                {failedJobs.map((job) => (
                  <li className={listRow} key={job.id}>
                    <div className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                      <CodeDetails
                        code={job.name + " · #" + job.id}
                        title="Mã tác vụ"
                      />
                      <p className="text-sm">{job.failedReason}</p>
                      <p className="text-sm text-muted-foreground">
                        {job.attemptsMade} lần chạy · Tạo lúc{" "}
                        {new Date(job.timestamp).toLocaleString("vi-VN", {
                          timeZone: "Asia/Ho_Chi_Minh",
                        })}
                      </p>
                    </div>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={state.saving || state.loading}
                      onClick={() => setSelected({ queue: name, id: job.id })}
                    >
                      Chạy lại
                    </Button>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        {selected && (
          <Modal
            isOpen
            onClose={() => {
              if (!state.saving) setSelected(null);
            }}
            title="Chạy lại tác vụ lỗi"
            description={`${queueLabels[selected.queue]} · #${selected.id}`}
          >
            <form className="space-y-4" onSubmit={retry}>
              <fieldset className="space-y-4" disabled={state.saving}>
                <ReasonField />
                {state.error && (
                  <p role="alert" className="text-sm text-destructive">
                    {state.error}
                  </p>
                )}
                <Button type="submit">
                  {state.saving ? "Đang xếp hàng…" : "Xác nhận chạy lại"}
                </Button>
              </fieldset>
            </form>
          </Modal>
        )}
      </CardContent>
    </Card>
  );
}
