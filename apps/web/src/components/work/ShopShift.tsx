"use client";

import { useSetting } from "../../lib/settings";
import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import type { CareerIntent, CareerView, Register } from "@avoria/contracts";
import { playSound } from "@avoria/game-client/audio";
import type { ShopItem } from "@avoria/game-client/shop-counter";
import { useGuest } from "./DrinkShift";
import { WorkFrame } from "./WorkFrame";
import styles from "./WorkShift.module.css";

const ShopCounter = dynamic(() => import("@avoria/game-client/shop-counter"), { ssr: false });
const SHELF_MAX = 3;

interface ShopShiftProps {
  shift: NonNullable<CareerView["shift"]>;
  register: Register;
  total: number;
  left: number;
  now: number;
  send(intent: CareerIntent): void;
  onMinimize(): void;
  onFailed(): void;
}

/** Ca Bán hàng ở quầy 3D. Mỗi món bấm một lần để quét, bấm lần nữa để bỏ túi; máy chủ chấm. */
export function ShopShift({ shift, register: s, total, left, now, send, onMinimize, onFailed }: ShopShiftProps) {
  const low = useSetting("quality") === "Thấp";
  const [quitting, setQuitting] = useState(false);
  const { guest, mood } = useGuest(shift.completed);
  const key = { id: shift.id, version: shift.version };
  const act = (action: Extract<CareerIntent, { index: number }>["action"], index: number) => send({ ...key, action, index });
  const plain = (action: Extract<CareerIntent, { id: string; index?: never }>["action"]) => send({ ...key, action });
  // Quầy 3D gộp kệ và quầy vào một chỗ, nên luôn đứng ở quầy.
  const enter = useRef(() => {});
  enter.current = () => {
    if (!s.counter) plain("counter");
  };
  useEffect(() => enter.current(), [s.counter, shift.version]);

  const last = useRef({ faults: s.mistakes, scanned: s.scanned.length });
  const [alert, setAlert] = useState("");
  useEffect(() => {
    const before = last.current;
    last.current = { faults: s.mistakes, scanned: s.scanned.length };
    if (s.scanned.length > before.scanned) playSound("ui_notify");
    if (s.mistakes <= before.faults) return;
    playSound("ui_error");
    setAlert(shift.message);
    const timer = setTimeout(() => setAlert(""), 1800);
    return () => clearTimeout(timer);
  }, [s.mistakes, s.scanned.length, shift.message]);

  const name = (good: number) => s.goods[good]!.name;
  const cancelled = s.cancelled !== null && !s.returned ? s.cancelled : null;
  const wanted = s.basket.filter((_, i) => i !== s.cancelled);
  const need = (good: number) => wanted.filter((g) => g === good).length;
  const short = s.goods.findIndex((_, good) => s.shelf[good]! < need(good));
  const bill = s.scanned.reduce((sum, i) => sum + s.goods[s.basket[i]!]!.price, 0);
  const paid = s.change.reduce((sum, n) => sum + n, 0);
  const packed = cancelled === null && s.bag.length === wanted.length && s.scanned.length === wanted.length;
  const paying = packed && short < 0 && s.stocked;
  const transfer = s.transferAt !== null;
  const arrived = transfer && !!s.transferAt && now >= s.transferAt;

  const items = s.basket.map((good, i): ShopItem => {
    const line = s.scanned.indexOf(i);
    if (i === s.cancelled)
      return {
        good,
        state: s.returned ? "returned" : line >= 0 ? "scanned" : "waiting",
        label: line >= 0 ? "Hủy dòng" : "Trả lên kệ",
        tone: "bad",
        onPress: () => (line >= 0 ? act("void", line) : act("return", i)),
      };
    if (s.bag.includes(i)) return { good, state: "bagged", label: "", onPress: () => {} };
    return line >= 0
      ? { good, state: "scanned", label: "Bỏ túi", tone: "go", onPress: () => { playSound("ui_click"); act("bag", i); } }
      : { good, state: "waiting", label: `Quét · ${s.goods[good]!.price}`, onPress: () => act("scan", i) };
  });
  const hint = alert
    ? alert
    : mood
      ? "Đủ hàng, đúng tiền! Khách cảm ơn bạn."
      : cancelled !== null
        ? `Khách không lấy ${name(s.basket[cancelled]!)} nữa. Bấm món đó để trả lại.`
        : short >= 0 || !s.stocked
          ? `Kệ thiếu ${name(Math.max(0, short))}. Bấm thùng để xếp thêm.`
          : !packed
            ? "Bấm món để quét, bấm lần nữa để bỏ túi."
            : transfer
              ? s.verified ? "Đã nhận chuyển khoản. Giao túi cho khách nhé!" : arrived ? "Điện thoại báo có tiền, bấm để kiểm tra." : "Khách đang chuyển khoản…"
              : `Khách đưa ${s.cash} Xu. Đặt tiền thừa lên quầy rồi giao túi.`;
  return (
    <WorkFrame
      name="Bán hàng"
      progress={`Khách ${shift.completed + 1}/${total}`}
      left={left}
      compact
      tone={alert || cancelled !== null ? "bad" : mood ? "good" : undefined}
      onMinimize={onMinimize}
      onQuit={() => setQuitting(true)}
      tools={
        quitting ? (
          <>
            <button type="button" className="gpn-btn" onClick={() => setQuitting(false)}>Làm tiếp</button>
            <button type="button" className="gpn-btn alt" onClick={() => plain("quit")}>Bỏ ca, không nhận công</button>
          </>
        ) : s.change.length ? (
          <button type="button" className="gpn-btn alt" onClick={() => plain("undo")}>Rút lại một tờ</button>
        ) : null
      }
      stage={
        <ShopCounter
          low={low}
          goods={s.goods}
          shelf={s.shelf}
          guest={guest}
          mood={mood}
          items={items}
          crates={paying ? undefined : s.goods.map((g, good) => ({
            good,
            count: s.shelf[good]!,
            label: `${g.name} ${s.shelf[good]}/${SHELF_MAX}`,
            tone: good === short ? "go" : undefined,
            disabled: s.shelf[good]! >= SHELF_MAX,
            onPress: () => { playSound("piece_place"); act("stock", good); },
          }))}
          notes={paying && !transfer ? s.notes.map((value, i) => ({
            value,
            label: String(value),
            onPress: () => { playSound("ui_click"); act("note", i); },
          })) : undefined}
          change={s.change}
          phone={paying && transfer ? {
            label: s.verified ? "Đã nhận" : arrived ? "Kiểm tra" : "Đang chờ",
            tone: arrived ? "go" : undefined,
            active: s.verified,
            disabled: s.verified || !arrived,
            onPress: () => plain("verify"),
          } : undefined}
          bag={{
            label: paying ? "Giao túi" : `Túi ${s.bag.length}/${wanted.length}`,
            tone: paying && (!transfer || s.verified) ? "go" : undefined,
            disabled: !paying || (transfer && !s.verified),
            onPress: () => plain("checkout"),
          }}
          onFailed={onFailed}
        />
      }
    >
      <span className={styles.ticket}>
        <strong>{hint}</strong>
        {s.scanned.length > 0 && <span>Hóa đơn {bill} Xu</span>}
        {paying && !transfer && <span>Đã trả {paid} Xu</span>}
      </span>
    </WorkFrame>
  );
}
