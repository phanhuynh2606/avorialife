import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  ADMIN_OPS,
  OPS_BROADCAST_STATUS,
  OPS_BROADCAST_MAX_STACKS,
  AdminBannedWordSchema,
  OpsBroadcastWriteSchema,
  OpsReasonSchema,
  type AdminBannedWordItem,
  type OpsBroadcast,
  type OpsBroadcastWrite,
} from "@avoria/contracts";
import { useRewardItems } from "../../hooks/use-reward-items";
import { useOpsList } from "../../hooks/use-ops-list";
import { adminApi } from "../../lib/admin-api";
import { Button, Input, Modal, Textarea } from "../ui";
import {
  Field,
  ListFeedback,
  ReasonField,
  field,
  fieldGrid,
  formLayout,
  listLayout,
  listRow,
} from "./OpsForm";

export function BannedWordsPanel() {
  const state = useOpsList<AdminBannedWordItem>(ADMIN_OPS.BANNED_WORDS);
  const [selected, setSelected] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const element = event.currentTarget;
    const form = new FormData(element);
    const reason = field(form, "reason");
    const saved = await state.save(() =>
      selected
        ? adminApi(
            `${ADMIN_OPS.BANNED_WORDS}/${encodeURIComponent(selected)}`,
            {
              method: "DELETE",
              body: OpsReasonSchema.parse({ reason }),
            },
          )
        : adminApi(ADMIN_OPS.BANNED_WORDS, {
            body: AdminBannedWordSchema.parse({
              word: field(form, "word"),
              reason,
            }),
          }),
    );
    if (saved) {
      element.reset();
      setSelected("");
    }
  }

  return (
    <div className="grid gap-4">
      <ListFeedback state={state} />
      <p className="text-sm text-muted-foreground">
        Danh sách này bổ sung bộ lọc mặc định của game.
      </p>
      <ul className={listLayout}>
        {!state.error && !state.loading && !state.rows.length && (
          <li className={listRow}>Chưa có từ cấm do Admin quản lý.</li>
        )}
        {state.rows.map(({ word }) => (
          <li className={listRow} key={word}>
            <span>{word}</span>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setSelected(word)}
            >
              Gỡ
            </Button>
          </li>
        ))}
      </ul>
      <form key={selected} className={formLayout} onSubmit={submit}>
        <h2 className="font-semibold">
          {selected ? `Gỡ từ “${selected}”` : "Thêm từ cấm"}
        </h2>
        {!selected && (
          <Field label="Từ hoặc cụm từ">
            <Input name="word" minLength={2} maxLength={64} required />
          </Field>
        )}
        <ReasonField />
        <div className="flex gap-2">
          <Button
            type="submit"
            variant={selected ? "destructive" : "default"}
            disabled={state.saving}
          >
            {selected ? "Xác nhận gỡ" : "Thêm từ cấm"}
          </Button>
          {selected && (
            <Button
              type="button"
              variant="ghost"
              onClick={() => setSelected("")}
            >
              Đóng
            </Button>
          )}
        </div>
      </form>
    </div>
  );
}

const BROADCAST_LABELS: Record<OpsBroadcast["status"], string> = {
  PENDING: "Chờ gửi",
  PROCESSING: "Đang gửi",
  COMPLETED: "Đã gửi",
  FAILED: "Gửi thất bại",
};
const ITEM_SLOTS = Array.from(
  { length: OPS_BROADCAST_MAX_STACKS },
  (_, index) => index + 1,
);

export function BroadcastPanel() {
  const state = useOpsList<OpsBroadcast>(ADMIN_OPS.BROADCASTS);
  const { reload } = state;
  const sending = state.rows.some(
    ({ status }) =>
      status === OPS_BROADCAST_STATUS.PENDING ||
      status === OPS_BROADCAST_STATUS.PROCESSING,
  );
  useEffect(() => {
    if (!sending) return;
    const timer = setInterval(() => void reload(), 15_000);
    return () => clearInterval(timer);
  }, [reload, sending]);

  const { findItem, suggestions } = useRewardItems();
  const formRef = useRef<HTMLFormElement>(null);
  const [audience, setAudience] = useState("");
  const [review, setReview] = useState<OpsBroadcastWrite | null>(null);
  const [problem, setProblem] = useState("");
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setProblem("");
    const optionalNumber = (key: string) => {
      const value = field(form, key);
      return value ? Number(value) : undefined;
    };
    const rewardItems: OpsBroadcastWrite["rewardItems"] = [];
    for (const slot of ITEM_SLOTS) {
      const input = field(form, `code${slot}`).trim();
      const quantity = optionalNumber(`quantity${slot}`);
      if (!input && quantity === undefined) continue;
      const item = findItem(input);
      if (!item || !quantity) {
        setProblem(
          `Dòng ${slot}: Chọn vật phẩm từ danh sách và nhập số lượng.`,
        );
        return;
      }
      rewardItems.push({ code: item.code, quantity });
    }
    const result = OpsBroadcastWriteSchema.safeParse({
      title: field(form, "title"),
      body: field(form, "body"),
      reason: field(form, "reason"),
      rewardXu: optionalNumber("rewardXu") ?? 0,
      rewardItems,
      targetFilter: {
        minLevel: optionalNumber("minLevel"),
        maxLevel: optionalNumber("maxLevel"),
        activeSinceDays: optionalNumber("activeSinceDays"),
      },
    });
    if (!result.success) {
      setProblem(result.error.issues[0]?.message ?? "Kiểm tra nội dung thư.");
      return;
    }
    if (
      !audience ||
      (audience === "filtered" &&
        !Object.values(result.data.targetFilter).some(Boolean))
    ) {
      setProblem("Chọn người nhận và nhập ít nhất một điều kiện nếu lọc.");
      return;
    }
    setReview(result.data);
  }

  async function send() {
    if (!review || state.saving) return;
    const saved = await state.save(() =>
      adminApi(ADMIN_OPS.BROADCASTS, { body: review }),
    );
    setReview(null);
    if (saved) {
      formRef.current?.reset();
      setAudience("");
    }
  }

  return (
    <div className="grid gap-4">
      <ListFeedback state={state} />
      <ul className={listLayout}>
        {!state.error && !state.loading && !state.rows.length && (
          <li className={listRow}>Chưa có đợt gửi thư.</li>
        )}
        {state.rows.map((row) => (
          <li className={listRow} key={row.id}>
            <div>
              <p className="font-medium">{row.title}</p>
              <p className="text-sm text-muted-foreground">
                {BROADCAST_LABELS[row.status]} · {row.sentCount}/
                {row.totalRecipients} người nhận
              </p>
              {row.status === OPS_BROADCAST_STATUS.PENDING &&
                Date.now() - new Date(row.createdAt).getTime() > 2 * 60_000 && (
                  <p role="alert" className="text-sm text-rose-500">
                    Đã chờ quá 2 phút — tác vụ có thể bị gián đoạn. Xem Giám sát →
                    Hàng đợi tác vụ.
                  </p>
                )}
            </div>
            <p className="text-sm">
              {row.rewardXu} Xu · {row.rewardItems.length} loại vật phẩm
            </p>
          </li>
        ))}
      </ul>
      <form ref={formRef} className={formLayout} onSubmit={submit}>
        <h2 className="font-semibold">Tạo đợt gửi thư</h2>
        <Field label="Tiêu đề">
          <Input name="title" maxLength={160} required />
        </Field>
        <Field label="Nội dung">
          <Textarea name="body" maxLength={4000} required />
        </Field>
        <Field label="Người nhận">
          <select
            required
            value={audience}
            onChange={(e) => setAudience(e.target.value)}
            className="h-10 rounded-md border border-input bg-background px-3"
          >
            <option value="" disabled>
              Chọn phạm vi gửi
            </option>
            <option value="filtered">Có điều kiện</option>
            <option value="all">Toàn bộ người chơi</option>
          </select>
        </Field>
        <fieldset
          hidden={audience !== "filtered"}
          disabled={audience !== "filtered"}
          className={
            audience === "filtered" ? "grid gap-3 sm:grid-cols-3" : "hidden"
          }
        >
          <legend className="mb-1 text-sm font-medium">Lọc người nhận</legend>
          <p className="text-sm text-muted-foreground sm:col-span-3">
            Nhập ít nhất một điều kiện. Người nhận phải thỏa tất cả điều kiện.
          </p>
          <Field label="Cấp tối thiểu">
            <Input type="number" min={1} name="minLevel" />
          </Field>
          <Field label="Cấp tối đa">
            <Input type="number" min={1} name="maxLevel" />
          </Field>
          <Field label="Hoạt động trong số ngày qua">
            <Input type="number" min={1} max={36500} name="activeSinceDays" />
          </Field>
        </fieldset>
        <Field label="Xu mỗi thư (tối đa 1.000)">
          <Input
            type="number"
            min={0}
            max={1000}
            name="rewardXu"
            defaultValue={0}
          />
        </Field>
        <details>
          <summary className="cursor-pointer text-sm font-medium">
            Đính kèm vật phẩm (tối đa 5)
          </summary>
          <div className="mt-2 grid gap-2">
            {suggestions}
            {ITEM_SLOTS.map((slot) => (
              <div key={slot} className={fieldGrid}>
                <Field label={`Vật phẩm ${slot}`}>
                  <Input
                    name={`code${slot}`}
                    list="reward-items"
                    placeholder="Gõ tên hoặc mã vật phẩm…"
                  />
                </Field>
                <Field label={`Số lượng ${slot}`}>
                  <Input type="number" min={1} name={`quantity${slot}`} />
                </Field>
              </div>
            ))}
          </div>
        </details>
        <ReasonField />
        {problem && (
          <p role="alert" className="text-destructive">
            {problem}
          </p>
        )}
        <Button
          type="submit"
          className="justify-self-start"
          disabled={state.saving}
        >
          Xem lại thư
        </Button>
      </form>
      <Modal
        title="Xem lại thư"
        isOpen={!!review}
        onClose={() => {
          if (!state.saving) setReview(null);
        }}
      >
        {review && (
          <div className="grid gap-3 text-sm break-words">
            <strong>{review.title}</strong>
            <p className="whitespace-pre-wrap">{review.body}</p>
            <p>
              {audience === "all"
                ? "Toàn bộ người chơi"
                : "Người chơi thỏa tất cả điều kiện"}
              {review.targetFilter.minLevel &&
                ` · Từ cấp ${review.targetFilter.minLevel}`}
              {review.targetFilter.maxLevel &&
                ` · Đến cấp ${review.targetFilter.maxLevel}`}
              {review.targetFilter.activeSinceDays &&
                ` · Hoạt động trong ${review.targetFilter.activeSinceDays} ngày qua`}
            </p>
            <p>
              Xếp hàng gửi ngay · Mỗi người nhận {review.rewardXu} Xu
              {review.rewardItems.map((item) => (
                <span key={item.code}>
                  {" "}
                  · {findItem(item.code)?.name ?? item.code} × {item.quantity}
                </span>
              ))}
            </p>
            <p>Lý do: {review.reason}</p>
            <div className="flex flex-wrap gap-2">
              <Button
                variant="outline"
                disabled={state.saving}
                onClick={() => setReview(null)}
              >
                Quay lại
              </Button>
              <Button disabled={state.saving} onClick={() => void send()}>
                {audience === "all"
                  ? "Gửi thư cho toàn bộ người chơi"
                  : "Gửi thư theo điều kiện"}
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
