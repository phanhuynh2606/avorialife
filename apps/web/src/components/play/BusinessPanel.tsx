"use client";

import { useEffect, useState } from "react";
import type { BusinessBoard, BusinessCommand } from "@avoria/contracts";
import {
  BARISTA,
  RESTAURANT,
  RETAIL,
  SHOP_SITES,
  JOB_CENTER,
  JOBS_CONFIG,
  RETAIL_POI,
} from "@avoria/game-config";
import { useJobState } from "../../lib/job-state";
import type { JobPanel } from "../JobPanel";
import styles from "./Careers.module.css";

type Shop = BusinessBoard["shops"][number];
const names: Record<string, string> = {
  [BARISTA]: "Pha chế",
  [RESTAURANT]: "Nhà hàng",
  [RETAIL]: "Bán hàng",
};
const xu = (n: number) => n.toLocaleString("vi-VN") + " Xu";
const site = (slot: number) => SHOP_SITES[slot - 1]!;
const clock = (h: number) => String(h).padStart(2, "0") + ":00";

function Manage({
  shop,
  board,
  send,
  cups,
}: {
  shop: Shop;
  board: BusinessBoard;
  send: (cmd: BusinessCommand) => void;
  cups: number;
}) {
  const a = shop.accounts!;
  const key = { leaseId: shop.id, slot: shop.slot, version: shop.version };
  const [openHour, open] = useState(shop.openHour);
  const [closeHour, close] = useState(shop.closeHour);
  const [stock, stockUp] = useState(String(shop.stock));
  const [hiring, hire] = useState(shop.hiring);
  const hours = Array.from({ length: 24 }, (_, i) => i);
  const net = a.gross - a.supplies - a.tax - a.salary - board.rent;
  return (
    <>
      <div className={styles.summary}>
        <span>
          Doanh thu <b>{xu(a.gross)}</b>
        </span>
        <span>
          Sau chi phí <b>{xu(net)}</b>
        </span>
      </div>
      <small>
        Nguyên liệu {xu(a.supplies)} · Thuế {xu(a.tax)} · Lương {xu(a.salary)} ·
        Thuê {xu(board.rent)} · Đang ký quỹ {xu(a.held)}
      </small>
      <fieldset className={styles.editor} disabled={!!shop.busyUntil}>
        <legend>Giờ bán · giờ Việt Nam</legend>
        <div className={styles.hours}>
          <label>
            Mở
            <select
              value={openHour}
              onChange={(e) => open(Number(e.target.value))}
            >
              {hours.map((h) => (
                <option key={h} value={h}>
                  {clock(h)}
                </option>
              ))}
            </select>
          </label>
          <label>
            Đóng
            <select
              value={closeHour}
              onChange={(e) => close(Number(e.target.value))}
            >
              {hours.map((h) => (
                <option key={h} value={h + 1}>
                  {clock(h + 1)}
                </option>
              ))}
            </select>
          </label>
        </div>
        <label>
          Nguyên liệu · số phần còn bán
          <input
            type="number"
            inputMode="numeric"
            value={stock}
            min={0}
            max={10000}
            onChange={(e) => stockUp(e.target.value)}
          />
        </label>
        <small>
          Mỗi ca cần {cups} phần. Đặt 0 để ngừng nhận ca. Trừ tiền theo số phiếu
          thành công.
        </small>
        <label className={styles.hire}>
          <input
            type="checkbox"
            checked={hiring}
            onChange={(e) => hire(e.target.checked)}
          />
          Tuyển người có thẻ nghề
        </label>
        <small>
          {shop.busyUntil
            ? "Ký quỹ đã tính theo bậc người đang đứng quầy."
            : `Ký quỹ tối đa ${xu(shop.deposit)} theo bậc người nhận ca.`}{" "}
          Phần dư trả về ví sau ca.
        </small>
        <button
          className="gpn-btn"
          disabled={
            openHour === closeHour ||
            !/^\d+$/.test(stock) ||
            Number(stock) > 10000
          }
          onClick={() =>
            send({
              ...key,
              op: "manage",
              openHour,
              closeHour,
              stock: Number(stock),
              hiring,
            })
          }
        >
          Lưu giờ và số phần
        </button>
      </fieldset>
      <details>
        <summary>
          Gia hạn · {Math.floor(a.workedSeconds / 60)}/
          {board.requiredSeconds / 60} phút bán hàng
        </summary>
        <p>
          Đủ giờ sẽ được ưu tiên. Chỉ tính ca có giao dịch. Khi có lô tuần sau,
          ví tự trả tối đa {xu(board.rent)}.
        </p>
        <button
          disabled={!!shop.busyUntil}
          className="gpn-btn alt"
          onClick={() => send({ ...key, op: "renew", renew: !a.renew })}
        >
          {a.renew ? "Hủy đăng ký gia hạn" : "Đăng ký tuần sau"}
        </button>
      </details>
    </>
  );
}

export function BusinessPanel({
  rt,
  navigate,
  poi,
}: {
  rt: Parameters<typeof JobPanel>[0]["rt"];
  navigate?: (code: string) => void;
  poi?: string;
}) {
  const state = useJobState();
  const v = state?.career;
  const board = v?.business;
  const [chef, chooseChef] = useState(false);
  const local = SHOP_SITES.find((s) => s.code === poi);
  useEffect(() => {
    rt?.careerAct({ action: "business", command: { op: "list" } });
  }, [rt, poi]);
  const send = (command: BusinessCommand) =>
    rt?.careerAct({ action: "business", command });
  const mine = board?.shops.find((s) => s.mine);
  const full = board && board.shops.length >= board.slots;
  const available = board?.shops
    .filter((s) => (local ? s.slot === local.slot : s.hiring || s.mine))
    .sort((a, b) => Number(b.mine) - Number(a.mine));
  return (
    <section className={styles.list} aria-label="Quán của cư dân">
      <div className={styles.businessTitle}>
        <b>{local ? "Quầy dịch vụ" : "Đăng ký kinh doanh"}</b>
        <button className="gpn-btn alt" onClick={() => send({ op: "list" })}>
          Tải lại
        </button>
      </div>
      {!v || !board ? (
        <p>Đang mở sổ quán… Nếu chưa thấy, hãy tải lại.</p>
      ) : (
        <>
          {board.notice && <p role="status">{board.notice}</p>}
          {!local && !mine && (
            <article>
              <header>
                Mặt bằng phố cổ
                <strong>
                  {board.slots - board.shops.length}/{board.slots} lô trống
                </strong>
              </header>
              <p>
                Thuê đến 0h thứ Hai · {xu(board.rent)}. Cần thẻ bậc{" "}
                {board.ownerRank} đúng nghề. Mỗi người một lô.
              </p>
              {board.queue ? (
                <b>Đang chờ tuần sau · số {board.queue}</b>
              ) : (
                board.eligible.length > 0 && (
                  <details>
                    <summary>
                      {full ? "Xếp hàng tuần tới" : "Chọn nghề để thuê"}
                    </summary>
                    <p>
                      {full
                        ? "Chủ đủ giờ được ưu tiên, sau đó đến lượt đăng ký trước. Ví tự trả khi có lô, tối đa bằng giá hiện tại."
                        : "Xác nhận bên dưới sẽ trừ tiền thuê ngay."}
                    </p>
                    {board.eligible.map((c) => (
                      <button
                        key={c}
                        className="gpn-btn"
                        onClick={() =>
                          send({
                            op: "rent",
                            career: c,
                            week: board.week,
                            rent: board.rent,
                          })
                        }
                      >
                        {full ? "Chờ" : "Thuê"} · {names[c]} · {xu(board.rent)}
                      </button>
                    ))}
                  </details>
                )
              )}
            </article>
          )}
          {!local && (
            <b>
              {mine ? "Quán của bạn và nơi tuyển người" : "Quán đang tuyển"}
            </b>
          )}
          {!available?.length && (
            <p>
              {local
                ? local.slot <= board.slots
                  ? "Mặt bằng cho thuê"
                  : "Mặt bằng chưa mở trong tuần này."
                : "Chưa có quán tuyển người."}
            </p>
          )}
          {available?.map((shop) => {
            const card =
              shop.career === RESTAURANT
                ? v.restaurant
                : shop.career === RETAIL
                  ? v.retail
                  : v;
            const ready =
              shop.open &&
              !shop.busyUntil &&
              shop.stock >= v.cups &&
              (shop.hiring || shop.mine);
            const wait = v.nextAt > (state?.serverNow ?? 0);
            return (
              <article key={shop.id}>
                <header>
                  <img
                    alt=""
                    src={
                      "/icons/map/" +
                      (shop.career === RESTAURANT
                        ? JOBS_CONFIG.stall.poi
                        : shop.career === RETAIL
                          ? RETAIL_POI
                          : JOBS_CONFIG.pour.poi) +
                      ".webp"
                    }
                  />
                  {names[shop.career]}
                  <strong>{shop.mine ? "Quán của bạn" : shop.owner}</strong>
                </header>
                <b>{site(shop.slot).name}</b>
                <p>
                  {clock(shop.openHour)} – {clock(shop.closeHour)} ·{" "}
                  {shop.stock} phần ·{" "}
                  {shop.busyUntil
                    ? "Có người đứng quầy"
                    : !shop.open
                      ? "Ngoài giờ"
                      : shop.stock < v.cups
                        ? "Thiếu nguyên liệu"
                        : shop.hiring
                          ? "Đang tuyển"
                          : "Chủ tự đứng"}
                </p>
                {!local && shop.mine && (
                  <Manage
                    key={shop.version}
                    shop={shop}
                    board={board}
                    send={send}
                    cups={v.cups}
                  />
                )}
                {!local ? (
                  <button
                    className="gpn-btn alt"
                    onClick={() => navigate?.(site(shop.slot).code)}
                  >
                    Chỉ đường đến lô {shop.slot}
                  </button>
                ) : (
                  <>
                    <p>
                      {v.cups} phiếu trong {v.seconds} giây · Lương{" "}
                      {shop.salaryPct}% mức {xu(card.pay)}/phiếu theo bậc của
                      bạn, giảm theo tổng phiếu ngày.
                    </p>
                    {shop.accounts && !shop.busyUntil && (
                      <p>
                        Tự đứng quầy ký quỹ{" "}
                        {xu(shop.accounts.selfDeposit ?? shop.deposit)}. Bạn
                        nhận cả lương và lãi.
                      </p>
                    )}
                    {shop.career === RESTAURANT && (
                      <div className={styles.hours}>
                        {["Phục vụ", "Đứng bếp"].map((label, i) => (
                          <button
                            key={label}
                            className={chef === !!i ? "gpn-btn" : "gpn-btn alt"}
                            aria-pressed={chef === !!i}
                            onClick={() => chooseChef(!!i)}
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                    )}
                    <button
                      className="gpn-btn"
                      disabled={
                        !card.trained ||
                        !ready ||
                        wait ||
                        !!v.shift ||
                        !!state?.session
                      }
                      onClick={() =>
                        rt?.careerAct({
                          action: "start",
                          request: crypto.randomUUID(),
                          shop: { slot: shop.slot, leaseId: shop.id },
                          ...(shop.career === RESTAURANT
                            ? {
                                restaurant: true,
                                ...(chef ? { chef: true } : {}),
                              }
                            : shop.career === RETAIL
                              ? { retail: true }
                              : {}),
                        })
                      }
                    >
                      {!card.trained
                        ? "Cần thẻ đúng nghề"
                        : wait
                          ? "Đang nghỉ · tải lại sau"
                          : !ready
                            ? "Chưa thể nhận ca"
                            : shop.mine
                              ? "Tự đứng quầy"
                              : "Nhận ca"}
                    </button>
                  </>
                )}
              </article>
            );
          })}
          {local && (
            <button
              className="gpn-btn alt"
              onClick={() => navigate?.(JOB_CENTER)}
            >
              Đến Trung tâm Việc làm
            </button>
          )}
        </>
      )}
    </section>
  );
}
