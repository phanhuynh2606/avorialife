"use client";

import { useState } from "react";
import styles from "./tryout.module.css";

// x, y là tâm biểu tượng trên ảnh phone-home.webp, tính theo phần trăm.
const APPS = [
  { id: "today", name: "Hôm nay", text: "Chưa biết làm gì thì mở ra xem.", x: 81, y: 56.5 },
  { id: "map", name: "Avoria Maps", text: "Tìm quán, chạm để chỉ đường tới tận cửa.", x: 39.5, y: 88.6 },
  { id: "crab", name: "Crab", text: "Nhận đơn giao hàng, xem cước và sao của mình.", x: 19, y: 88.6 },
  { id: "careers", name: "Việc làm", text: "Xem nghề đang tuyển và hạng nghề của bạn.", x: 60, y: 56.5 },
  { id: "garage", name: "Lán Xe", text: "Xe của bạn còn bao nhiêu xăng, bao nhiêu pin.", x: 81, y: 68.3 },
  { id: "discovery", name: "Sổ khám phá", text: "Dấu Hà Nội và món ăn đã thử.", x: 39.5, y: 68.3 },
  { id: "farm", name: "Nhà Vườn", text: "Cây nào chín, con nào đói, xem từ xa.", x: 60, y: 68.3 },
] as const;

/** Điện thoại trong game bấm được: chạm biểu tượng để mở đúng màn hình thật. */
export function PhoneTry() {
  const [open, setOpen] = useState("home");
  const app = APPS.find(({ id }) => id === open);
  return (
    <div className={styles.phone}>
      <div className={styles.device}>
        <img
          key={open}
          src={`/images/landing/phone-${open}.webp`}
          width={720}
          height={1499}
          alt={`Màn hình ${app?.name ?? "chính"} của điện thoại trong game`}
          loading="lazy"
          decoding="async"
        />
        {app ? (
          <button type="button" className={styles.homeBar} aria-label="Về màn hình chính" onClick={() => setOpen("home")} />
        ) : (
          APPS.map(({ id, name, x, y }) => (
            <button key={id} type="button" className={styles.appSpot} style={{ left: `${x}%`, top: `${y}%` }} aria-label={`Mở ${name}`} onClick={() => setOpen(id)} />
          ))
        )}
      </div>
      <ul className={styles.apps}>
        <li>
          <button type="button" aria-pressed={!app} onClick={() => setOpen("home")}>
            <strong>Màn hình chính</strong>
            <span>Đổi hình nền, xếp lại ứng dụng theo ý mình.</span>
          </button>
        </li>
        {APPS.map(({ id, name, text }) => (
          <li key={id}>
            <button type="button" aria-pressed={id === open} onClick={() => setOpen(id)}>
              <strong>{name}</strong>
              <span>{text}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
