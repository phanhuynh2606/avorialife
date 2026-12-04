"use client";

import {
  SupportCompensateSchema,
  type SupportCompensate,
  type SupportCompensatePreview,
} from "@avoria/contracts";
import { useRef, useState, type FormEvent } from "react";
import { AdminApiError } from "../../lib/admin-api";
import { Button, Input, Modal } from "../ui";

const MAX_COMPENSATION_ITEMS = 10;

interface CompensationFormProps {
  busy: boolean;
  onPreview: (body: SupportCompensate) => Promise<SupportCompensatePreview>;
  onConfirm: (body: SupportCompensate) => Promise<void>;
}

export function CompensationForm({
  busy,
  onPreview,
  onConfirm,
}: CompensationFormProps) {
  const [itemRows, setItemRows] = useState<number[]>([]);
  const nextRow = useRef(0);
  const [pending, setPending] = useState<
    (SupportCompensatePreview & { body: SupportCompensate }) | null
  >(null);
  const [error, setError] = useState("");
  const reviewed = pending?.preview;

  async function preview(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || pending) return;
    setError("");
    const data = new FormData(event.currentTarget);
    const parsed = SupportCompensateSchema.safeParse({
      xu: Number(data.get("xu")),
      items: itemRows.map((row) => ({
        code: String(data.get(`code-${row}`) ?? "").trim(),
        quantity: Number(data.get(`quantity-${row}`)),
      })),
      reason: data.get("reason"),
    });
    if (!parsed.success) {
      setError(
        "Kiểm tra số Xu, mã và số lượng vật phẩm, cùng lý do từ 3–200 ký tự.",
      );
      return;
    }
    try {
      const result = await onPreview(parsed.data);
      setPending({ ...result, body: parsed.data });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Chưa xem được đền bù.");
    }
  }

  async function confirm() {
    if (!pending || busy) return;
    setError("");
    try {
      await onConfirm({ ...pending.body, confirmToken: pending.confirmToken });
      setPending(null);
    } catch (err) {
      if (err instanceof AdminApiError && err.status === 400) {
        setPending(null);
        setError("Hết hạn hoặc nội dung đã đổi, xem lại lần nữa");
      } else {
        setError(err instanceof Error ? err.message : "Chưa gửi được đền bù.");
      }
    }
  }

  return (
    <>
      <form onSubmit={preview}>
        <fieldset disabled={busy || pending !== null} className="space-y-3">
          <label className="grid gap-1 text-sm">
            Xu
            <Input
              type="number"
              name="xu"
              min={0}
              step={1}
              defaultValue={0}
              required
            />
          </label>
          {itemRows.map((row, index) => (
            <div
              key={row}
              className="grid items-end gap-2 sm:grid-cols-[minmax(0,1fr)_7rem_auto]"
            >
              <label className="grid gap-1 text-sm">
                Mã vật phẩm {index + 1}
                <Input name={`code-${row}`} maxLength={64} required />
              </label>
              <label className="grid gap-1 text-sm">
                Số lượng
                <Input
                  name={`quantity-${row}`}
                  type="number"
                  min={1}
                  step={1}
                  defaultValue={1}
                  required
                />
              </label>
              <Button
                type="button"
                variant="outline"
                aria-label={`Xóa vật phẩm ${index + 1}`}
                onClick={() =>
                  setItemRows(itemRows.filter((value) => value !== row))
                }
              >
                Xóa
              </Button>
            </div>
          ))}
          <Button
            type="button"
            variant="outline"
            disabled={itemRows.length >= MAX_COMPENSATION_ITEMS}
            onClick={() => setItemRows([...itemRows, nextRow.current++])}
          >
            Thêm vật phẩm
          </Button>
          <label className="grid gap-1 text-sm">
            Lý do đền bù (bắt buộc)
            <Input name="reason" required minLength={3} maxLength={200} />
          </label>
          {!pending && error && (
            <p role="alert" className="text-destructive">
              {error}
            </p>
          )}
          <Button type="submit">Xem lại đền bù</Button>
        </fieldset>
      </form>
      {reviewed && (
        <Modal
          isOpen
          onClose={() => {
            if (!busy) setPending(null);
          }}
          title="Xác nhận đền bù"
          description="Phần đền bù sẽ được gửi qua Hộp thư. Mỗi phiếu chỉ đền bù một lần."
        >
          <div className="space-y-3 [overflow-wrap:anywhere]">
            <p>
              Người nhận · {reviewed.playerName} ({reviewed.playerId})
            </p>
            {reviewed.xu > 0 && <p>{reviewed.xu.toLocaleString("vi-VN")} Xu</p>}
            {reviewed.items.length > 0 && (
              <ul className="list-disc pl-5">
                {reviewed.items.map(({ name, quantity }, index) => (
                  <li key={index}>
                    {quantity.toLocaleString("vi-VN")} × {name}
                  </li>
                ))}
              </ul>
            )}
            <p>Lý do · {reviewed.reason}</p>
            {error && (
              <p role="alert" className="text-destructive">
                {error}
              </p>
            )}
            <div className="flex flex-wrap justify-end gap-2">
              <Button
                variant="outline"
                disabled={busy}
                onClick={() => setPending(null)}
              >
                Quay lại
              </Button>
              <Button disabled={busy} onClick={confirm}>
                {busy ? "Đang gửi…" : "Xác nhận gửi"}
              </Button>
            </div>
          </div>
        </Modal>
      )}
    </>
  );
}
