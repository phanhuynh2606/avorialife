"use client";

import { ApiRoutes, type ActiveEventsResponse } from "@avoria/contracts";
import React, { useCallback, useEffect, useState } from "react";
import { api, idempotentApi, ApiError } from "../lib/api";
import { Icon } from "./icons";

type Schedule = ActiveEventsResponse["schedules"][number];
const base = (id: string) => `${ApiRoutes.EVENTS.BASE}/${id}`;
const day = (iso: string) => new Date(iso).toLocaleDateString("vi-VN", { day: "2-digit", month: "2-digit" });

/** Thẻ Sự kiện trong điện thoại: đọc lịch sự kiện đang chạy, nhận vé nhiệm vụ và đổi quà trong tiệm sự kiện. */
export function PhoneEventsCard() {
  const [events, setEvents] = useState<Schedule[] | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const load = useCallback(() =>
    api<{ schedules: Schedule[] }>(`${ApiRoutes.EVENTS.BASE}/${ApiRoutes.EVENTS.ACTIVE}`)
      .then((r) => { setEvents(r.schedules); setError(""); })
      .catch((e) => setError(e instanceof ApiError ? e.message : "Không tải được sự kiện.")), []);
  useEffect(() => void load(), [load]);

  async function run(path: string, body: object, ok: string) {
    if (busy) return;
    setBusy(true); setError(""); setNotice("");
    try {
      await idempotentApi(path, { method: "POST", body: JSON.stringify(body) });
      setNotice(ok);
      await load();
    } catch (e) { setError(e instanceof ApiError ? e.message : "Không thực hiện được."); }
    finally { setBusy(false); }
  }

  const live = events?.filter((s) => s.status === "LIVE" || Date.parse(s.claimEndsAt) > Date.now()) ?? [];
  return <div className="ph-event-card">
    <span className="ph-tile ph-t-purple"><Icon.appEvents /></span>
    <strong>Sự kiện Xóm Vườn</strong>
    {error && <p role="alert">{error} <button type="button" className="gpn-btn sm alt" onClick={() => void load()}>Tải lại</button></p>}
    {notice && <p role="status">{notice}</p>}
    {!events && !error && <p>Đang tải…</p>}
    {events && !live.length && <p>Hiện chưa có sự kiện nào đang diễn ra. Theo dõi Hộp thư để biết sự kiện mới.</p>}
    {live.map((s) => <div key={s.id} className="ph-event-body">
      <p><b>{s.name}</b> · {day(s.startsAt)}–{day(s.endsAt)}{s.status === "ENDED" ? ` · đổi quà tới ${day(s.claimEndsAt)}` : ""}</p>
      <p>{s.currency.name}: <b className="num">{s.currency.balance}</b></p>
      {s.quests.map((q) => <p key={q.code}>
        {q.name} <span className="num">{Math.min(q.progress, q.target)}/{q.target}</span> · +{q.tickets}{" "}
        {q.claimable && <button type="button" className="gpn-btn sm" disabled={busy}
          onClick={() => void run(`${base(s.id)}/quests/claim`, { questCode: q.code }, `✓ +${q.tickets} ${s.currency.name}`)}>Nhận</button>}
        {q.claimed && "✓"}
      </p>)}
      {s.communityGoal && <p>{s.communityGoal.name}: <b className="num">{s.communityGoal.currentValue}</b>
        {" "}(mốc {s.communityGoal.milestones.filter((m) => m.reached).length}/{s.communityGoal.milestones.length})</p>}
      {s.offers.map((o) => {
        const soldOut = o.perPlayerLimit !== null && o.bought >= o.perPlayerLimit;
        return <p key={o.id}>
          {o.quantity} × {o.name} · {o.price} {s.currency.name}{" "}
          <button type="button" className="gpn-btn sm alt" disabled={busy || soldOut || s.currency.balance < o.price}
            onClick={() => void run(`${base(s.id)}/shop/redeem`, { offerId: o.id }, `✓ Đã đổi ${o.quantity} × ${o.name}`)}>
            {soldOut ? "Hết lượt" : "Đổi"}
          </button>
        </p>;
      })}
    </div>)}
  </div>;
}
