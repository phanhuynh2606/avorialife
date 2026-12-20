"use client";

import {
  ApiRoutes,
  EventContributeRequestSchema,
  type ActiveEventsResponse,
  type EventContributeRequest,
} from "@avoria/contracts";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { api, idempotentApi, ApiError } from "../lib/api";
import { loadPlayBag } from "../lib/play-inventory";
import type { FarmItem } from "./PlotPanel";
import { Icon } from "./icons";
import { GameSelect } from "./GameSelect";

type Schedule = ActiveEventsResponse["schedules"][number];
const base = (id: string) => `${ApiRoutes.EVENTS.BASE}/${id}`;
const day = (iso: string) =>
  new Date(iso).toLocaleDateString("vi-VN", {
    day: "2-digit",
    month: "2-digit",
  });

/** Thẻ Sự kiện trong điện thoại: đọc lịch sự kiện đang chạy, nhận vé nhiệm vụ và đổi quà trong tiệm sự kiện. */
export function PhoneEventsCard({ onChanged, rainbowEndsAt }: { rainbowEndsAt?: string; onChanged?: () => void }) {
  const [events, setEvents] = useState<Schedule[] | null>(null);
  const [bag, setBag] = useState<FarmItem[] | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [stale, setStale] = useState(false);
  const locked = useRef(false);
  const [notice, setNotice] = useState("");
  const load = useCallback(async () => {
    try {
      const [board, items] = await Promise.all([
        api<ActiveEventsResponse>(
          `${ApiRoutes.EVENTS.BASE}/${ApiRoutes.EVENTS.ACTIVE}`,
        ),
        loadPlayBag().catch(() => null),
      ]);
      setEvents(board.schedules);
      setBag(items);
      setStale(false);
      setError("");
    } catch (e) {
      setStale(true);
      setError(e instanceof ApiError ? e.message : "Không tải được sự kiện.");
    }
  }, []);
  useEffect(() => void load(), [load]);

  async function run(path: string, body: object, ok: string) {
    if (locked.current || stale) return;
    locked.current = true;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await idempotentApi(path, { method: "POST", body: JSON.stringify(body) });
      setNotice(ok);
      onChanged?.();
      await load();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Không thực hiện được.");
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }

  const live =
    events?.filter(
      (s) => s.status === "LIVE" || Date.parse(s.claimEndsAt) > Date.now(),
    ) ?? [];
  return (
    <div className="ph-event-card">
      <span className="ph-tile ph-t-purple">
        <Icon.appEvents />
      </span>
      <strong>Sự kiện Xóm Vườn</strong>
      {rainbowEndsAt && <p role="status">Cầu vồng sau mưa! Đến lối lên cầu gỗ bên Hồ Gươm trước {new Date(rainbowEndsAt).toLocaleTimeString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", hour: "2-digit", minute: "2-digit" })} để nhận bưu thiếp.</p>}
      {error && (
        <p role="alert">
          {error}{" "}
          <button
            type="button"
            className="gpn-btn sm alt"
            onClick={() => void load()}
          >
            Tải lại
          </button>
        </p>
      )}
      {notice && <p role="status">{notice}</p>}
      {!events && !error && <p>Đang tải…</p>}
      {events && !live.length && (
        <p>
          Hiện chưa có sự kiện nào đang diễn ra. Theo dõi Hộp thư để biết sự
          kiện mới.
        </p>
      )}
      {live.map((s) => {
        const belowLevel = s.canParticipate === false;
        const disabled = busy || stale || belowLevel;
        return (
          <div key={s.id} className="ph-event-body">
            <p>
              <b>{s.name}</b> · {day(s.startsAt)}–{day(s.endsAt)}
              {s.status === "ENDED"
                ? ` · đổi quà tới ${day(s.claimEndsAt)}`
                : ""}
            </p>
            {belowLevel && <p>Mở từ Cấp {s.minimumLevel}.</p>}
            <p>
              {s.currency.name}: <b className="num">{s.currency.balance}</b>
            </p>
            {s.quests.map((q) => (
              <p key={q.code}>
                {q.name}{" "}
                <span className="num">
                  {Math.min(q.progress, q.target)}/{q.target}
                </span>{" "}
                · +{q.tickets}{" "}
                {q.claimable && (
                  <button
                    type="button"
                    className="gpn-btn sm"
                    disabled={disabled}
                    onClick={() =>
                      void run(
                        `${base(s.id)}/quests/claim`,
                        { questCode: q.code },
                        `✓ +${q.tickets} ${s.currency.name}`,
                      )
                    }
                  >
                    Nhận
                  </button>
                )}
                {q.claimed && "✓"}
              </p>
            ))}
            {s.communityGoal && (
              <>
                <p>
                  {s.communityGoal.name}:{" "}
                  <b className="num">{s.communityGoal.currentValue}</b> (mốc{" "}
                  {s.communityGoal.milestones.filter((m) => m.reached).length}/
                  {s.communityGoal.milestones.length})
                </p>
                {s.status === "LIVE" && !belowLevel && (
                  <EventContributionForm
                    goal={s.communityGoal}
                    bag={bag}
                    disabled={disabled}
                    onReload={() => void load()}
                    onSubmit={(body) =>
                      void run(
                        `${base(s.id)}/community/contribute`,
                        body,
                        `✓ Đã góp ${body.quantity} nông sản`,
                      )
                    }
                  />
                )}
              </>
            )}
            {s.offers.map((o) => {
              const soldOut =
                o.perPlayerLimit !== null && o.bought >= o.perPlayerLimit;
              return (
                <p key={o.id}>
                  {o.quantity} × {o.name} · {o.price} {s.currency.name}{" "}
                  <button
                    type="button"
                    className="gpn-btn sm alt"
                    disabled={
                      disabled || soldOut || s.currency.balance < o.price
                    }
                    onClick={() =>
                      void run(
                        `${base(s.id)}/shop/redeem`,
                        { offerId: o.id },
                        `✓ Đã đổi ${o.quantity} × ${o.name}`,
                      )
                    }
                  >
                    {soldOut ? "Hết lượt" : "Đổi"}
                  </button>
                </p>
              );
            })}
          </div>
        );
      })}
    </div>
  );
}

export function EventContributionForm({
  goal,
  bag,
  disabled,
  onReload,
  onSubmit,
}: {
  goal: NonNullable<Schedule["communityGoal"]>;
  bag: FarmItem[] | null;
  disabled: boolean;
  onReload: () => void;
  onSubmit: (body: EventContributeRequest) => void;
}) {
  const [selected, setSelected] = useState("");
  const [quantity, setQuantity] = useState(1);
  const crops = new Map<string, FarmItem>();
  for (const item of bag ?? []) {
    if (item.type === "CROP" && item.quantity > 0)
      crops.set(item.code, {
        ...item,
        quantity: (crops.get(item.code)?.quantity ?? 0) + item.quantity,
      });
  }
  const remaining = Math.max(0, goal.maxPerDay - goal.contributedToday);
  const item = crops.get(selected) ?? crops.values().next().value;
  const max = Math.min(remaining, item?.quantity ?? 0);
  if (!remaining) return <p>Đã góp đủ {goal.maxPerDay} nông sản hôm nay.</p>;
  if (!bag)
    return (
      <p>
        Chưa tải được túi đồ.{" "}
        <button
          type="button"
          className="gpn-btn sm alt"
          onClick={onReload}
          disabled={disabled}
        >
          Thử lại
        </button>
      </p>
    );
  if (!item) return <p>Túi không có nông sản để đóng góp.</p>;
  const amount = Number.isSafeInteger(quantity) ? Math.min(quantity, max) : 0;
  return (
    <form
      className="gpn-row-wrap"
      onSubmit={(event) => {
        event.preventDefault();
        const body = EventContributeRequestSchema.safeParse({
          itemCode: item.code,
          quantity: amount,
        });
        if (!disabled && body.success) onSubmit(body.data);
      }}
    >
      <label>
        Nông sản{" "}
        <GameSelect
          label="Nông sản"
          value={item.code}
          disabled={disabled}
          onValueChange={setSelected}
          options={[...crops.values()].map((crop) => ({ value: crop.code, label: crop.name }))}
        />
      </label>
      <label>
        Số lượng{" "}
        <input
          type="number"
          min={1}
          max={max}
          value={amount || ""}
          disabled={disabled}
          onChange={(event) => setQuantity(event.target.valueAsNumber)}
        />
      </label>
      <button
        type="submit"
        className="gpn-btn sm"
        disabled={disabled || amount < 1}
      >
        Đóng góp
      </button>
      <small>Còn góp được {remaining} nông sản hôm nay.</small>
    </form>
  );
}
