"use client";

import { useEffect, useState } from "react";
import { ApiRoutes, ShipperWeeklyLeaderboardSchema, type ShipperBoard, type ShipperWeeklyLeaderboard } from "@avoria/contracts";
import { SHIPPER_TIER_STYLES, SHIPPER_WEEKLY_PLACES } from "@avoria/game-config";
import { api } from "../../lib/api";

const number = new Intl.NumberFormat("vi-VN");
const date = new Intl.DateTimeFormat("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", day: "2-digit", month: "2-digit" });

export function ShipperCareer({ board }: { board: ShipperBoard | null }) {
  const career = board?.career;
  if (!board) return <div className="gpn-empty">Đang tải hồ sơ nghề…</div>;
  if (!career) return <div className="gpn-empty">Đăng ký nghề ở Văn phòng Phường để mở hồ sơ Crab.</div>;
  const next = career.tiers[career.tier];
  const current = SHIPPER_TIER_STYLES[career.tier - 1];
  return (
    <div className="gpn-qlist">
      <section className="gpn-section">
        <h3>{current ? current.label : "Chưa đạt bậc nghề"}</h3>
        <p>{number.format(career.completed)} đơn hoàn thành · {board.averageRating === null ? "Chưa có đánh giá" : `${number.format(board.averageRating)}/5 sao trung bình`}</p>
        {next !== undefined && <p>Còn {number.format(next - career.completed)} đơn để lên bậc {SHIPPER_TIER_STYLES[career.tier]?.label}.</p>}
        <ol className="gpn-list-clean">
          {SHIPPER_TIER_STYLES.map(({ title, label, palette }, index) => (
            <li key={title.code} className="gpn-notif-card">
              <strong>{label} · {number.format(career.tiers[index]!)} đơn</strong>
              <p>{palette} cho áo, thùng và viền bảng tên · Danh hiệu {title.name}</p>
            </li>
          ))}
        </ol>
      </section>
      <section className="gpn-section">
        <h3>Khách quen</h3>
        <p>Giao đủ {number.format(career.regularAfter)} đơn cho cùng một người để trở thành khách quen.</p>
        {career.customers.length === 0 ? <p>Chưa giao đơn cho NPC nào.</p> : (
          <ul className="gpn-list-clean">
            {career.customers.map(({ code, name, deliveries }) => (
              <li key={code} className="gpn-notif-card">
                <strong>{name}</strong> · {number.format(deliveries)} đơn
                {deliveries >= career.regularAfter && <span> · Khách quen</span>}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

export function ShipperLeaderboard() {
  const [data, setData] = useState<ShipperWeeklyLeaderboard>();
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const request = new AbortController();
    void api(`${ApiRoutes.SHIPPER.BASE}/${ApiRoutes.SHIPPER.LEADERBOARD}`, { signal: request.signal })
      .then((result) => {
        if (!request.signal.aborted) setData(ShipperWeeklyLeaderboardSchema.parse(result));
      })
      .catch(() => { if (!request.signal.aborted) setError(true); });
    return () => request.abort();
  }, [attempt]);

  return (
    <section className="gpn-section">
      <h3>Vua Shipper</h3>
      {error ? (
        <div className="gpn-err" role="alert">
          Chưa tải được bảng xếp hạng.
          <button className="gpn-btn sm alt" type="button" onClick={() => { setError(false); setAttempt(attempt + 1); }}>Tải lại</button>
        </div>
      ) : data ? (
        <>
          <p>Từ 00:00 ngày {date.format(new Date(data.weekStart))} đến 00:00 ngày {date.format(new Date(data.weekEnd))} theo giờ Việt Nam.</p>
          <p>Cần ít nhất {number.format(data.minTrips)} đơn từ {data.qualifyingStars} sao. Top {SHIPPER_WEEKLY_PLACES} nhận huy hiệu bảng tên 3D tuần sau.</p>
          {data.entries.length ? (
            <ol className="gpn-list-clean">
              {data.entries.map(({ rank, name, trips }) => (
                <li key={rank} className="gpn-notif-card"><strong>Hạng {rank} · {name}</strong><p>{number.format(trips)} đơn đạt chuẩn</p></li>
              ))}
            </ol>
          ) : <p>Chưa có Shipper đủ điều kiện trong tuần này.</p>}
        </>
      ) : <p role="status">Đang tải bảng xếp hạng…</p>}
    </section>
  );
}
