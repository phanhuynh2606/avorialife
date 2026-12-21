"use client";

import { ApiRoutes, type ActiveEventsResponse } from "@avoria/contracts";
import { CROPS_CONFIG, LIVESTOCK_CONFIG, type BarnType } from "@avoria/game-config";
import { useEffect, useState } from "react";
import { api } from "../../lib/api";
import type { DailyQuestResponse } from "../QuestPanel";
import { isHungry, usePhoneFarmSummary } from "./PhoneFarmSummary";

const MINUTE = 60_000;
const SOON = 15 * MINUTE;
const EVENTS = `${ApiRoutes.EVENTS.BASE}/${ApiRoutes.EVENTS.ACTIVE}`;

interface Props {
  daily: DailyQuestResponse | null;
  ordersLeft?: number;
  serverOffset: number;
  onPlot: (index: number) => void;
  onTree: (code: string) => void;
  onBarn: (type: BarnType) => void;
  onOrders: () => void;
  onQuests: () => void;
  onEvents: () => void;
}

// Mốc sắp chín chỉ chọn việc để nhắc, không quyết định lúc được thu hoạch.
export function harvestHint(ripe: boolean, due: string | null, now: number) {
  if (ripe) return "Đã chín";
  if (!due) return;
  const left = Date.parse(due) - now;
  if (left <= 0) return "Đến giờ thu hoạch";
  return left <= SOON ? `Còn ${Math.ceil(left / MINUTE)} phút` : undefined;
}

export function PhoneToday(props: Props) {
  const { daily, ordersLeft, serverOffset } = props;
  const { summary, error } = usePhoneFarmSummary();
  const [events, setEvents] = useState<ActiveEventsResponse["schedules"] | null>();
  const [time, setTime] = useState(Date.now);
  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setInterval(() => setTime(Date.now()), MINUTE);
    void api<ActiveEventsResponse>(EVENTS, { signal: controller.signal })
      .then((board) => setEvents(board.schedules))
      .catch(() => setEvents(null));
    return () => {
      controller.abort();
      window.clearInterval(timer);
    };
  }, []);

  const now = time + serverOffset;
  const rows: { title: string; detail: string; go: () => void }[] = [];
  for (const plot of summary?.plots ?? []) {
    if (plot.status !== "GROWING" && plot.status !== "READY") continue;
    const detail = harvestHint(plot.status === "READY", plot.harvestDueAt, now);
    if (detail) rows.push({
      title: `Ô ${plot.plotIndex + 1} · ${CROPS_CONFIG[plot.cropKey ?? ""]?.name ?? "Cây trồng"}`,
      detail, go: () => props.onPlot(plot.plotIndex),
    });
  }
  for (const tree of summary?.trees ?? []) {
    const detail = tree.wilted ? "Đang héo · Cần cứu" : tree.owned && harvestHint(tree.ripe, tree.readyAt, now);
    if (detail) rows.push({ title: tree.name, detail, go: () => props.onTree(tree.code) });
  }
  for (const barn of summary?.barns ?? []) {
    const hungry = barn.animals.filter(isHungry).length;
    if (hungry) rows.push({
      title: LIVESTOCK_CONFIG[barn.type].name, detail: `${hungry} con đang đói`, go: () => props.onBarn(barn.type),
    });
  }
  if (ordersLeft) rows.push({ title: "Đơn hàng", detail: `Còn ${ordersLeft} đơn chưa giao`, go: props.onOrders });
  for (const q of daily?.daily.quests ?? []) {
    if (!q.claimed) rows.push({ title: q.name, detail: q.claimable ? "Nhận thưởng" : `Nhiệm vụ · ${q.progress}/${q.target}`, go: props.onQuests });
  }
  for (const event of events ?? []) {
    if (Date.parse(event.claimEndsAt) > now)
      rows.push({ title: event.name, detail: Date.parse(event.endsAt) > now ? "Sự kiện đang diễn ra" : "Đợt nhận thưởng", go: props.onEvents });
  }
  const pending = (!summary && !error) || events === undefined;
  const incomplete = error || events === null || !daily || ordersLeft === undefined;
  return (
    <>
      {pending && <p role="status">Đang cập nhật việc hôm nay…</p>}
      {incomplete && <p role="status">Một số việc chưa tải được. Mở lại Hôm nay để thử lại.</p>}
      {!pending && !incomplete && !rows.length && <p>Hiện chưa có việc cần làm.</p>}
      {rows.map(({ title, detail, go }, index) => (
        <article key={index} className="ph-today">
          <div><strong>{title}</strong><br />{detail}</div>
          <button type="button" className="gpn-btn sm" aria-label={`Đi tới ${title}`} onClick={go}>Đi tới</button>
        </article>
      ))}
    </>
  );
}
