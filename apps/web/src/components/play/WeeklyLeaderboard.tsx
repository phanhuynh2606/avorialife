"use client";

import { useEffect, useState } from "react";
import {
  ApiRoutes,
  WeeklyLeaderboardSchema,
  type WeeklyLeaderboard as WeeklyLeaderboardData,
} from "@avoria/contracts";
import {
  WEEKLY_BOARD_PLACES,
  WEEKLY_BOARD_STYLES,
  type WeeklyBoard,
} from "@avoria/game-config";
import { api } from "../../lib/api";

const number = new Intl.NumberFormat("vi-VN");
const date = new Intl.DateTimeFormat("vi-VN", {
  timeZone: "Asia/Ho_Chi_Minh",
  day: "2-digit",
  month: "2-digit",
});

/** BXH tuần Nông dân chăm chỉ / Cao thủ Cung Giải Trí: Top 10 và hạng của chính mình, chỉ danh dự. */
export function WeeklyLeaderboard({ board }: { board: WeeklyBoard }) {
  const style = WEEKLY_BOARD_STYLES[board];
  const [data, setData] = useState<WeeklyLeaderboardData>();
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const request = new AbortController();
    setData(undefined);
    void api(`${ApiRoutes.LEADERBOARD.BASE}/${board}`, {
      signal: request.signal,
    })
      .then((result) => {
        if (!request.signal.aborted)
          setData(WeeklyLeaderboardSchema.parse(result));
      })
      .catch(() => {
        if (!request.signal.aborted) setError(true);
      });
    return () => request.abort();
  }, [board, attempt]);

  return (
    <section className="gpn-section">
      <h3>{style.name}</h3>
      {error ? (
        <div className="gpn-err" role="alert">
          Chưa tải được bảng xếp hạng.
          <button
            className="gpn-btn sm alt"
            type="button"
            onClick={() => {
              setError(false);
              setAttempt(attempt + 1);
            }}
          >
            Tải lại
          </button>
        </div>
      ) : data ? (
        <>
          <p>
            Từ 00:00 ngày {date.format(new Date(data.weekStart))} đến 00:00 ngày{" "}
            {date.format(new Date(data.weekEnd))} theo giờ Việt Nam.
          </p>
          <p>
            Điểm là số {style.score} trong tuần; hoà điểm thì ai đạt trước xếp
            trên.
          </p>
          <p>
            {data.me
              ? `Bạn đứng hạng ${data.me.rank} với ${number.format(data.me.score)} ${style.score}.`
              : `Bạn chưa xếp hạng: cần ít nhất ${data.minScore} ${style.score} trong tuần.`}
          </p>
          <p>
            Top {WEEKLY_BOARD_PLACES} nhận huy hiệu trên bảng tên ngoài phố cả
            tuần sau. Chỉ danh dự, không có thưởng.
          </p>
          {data.entries.length ? (
            <ol className="gpn-list-clean">
              {data.entries.map(({ rank, name, score }) => (
                <li key={rank} className="gpn-notif-card">
                  <strong>
                    Hạng {rank} · {name}
                  </strong>
                  <p>
                    {number.format(score)} {style.score}
                  </p>
                </li>
              ))}
            </ol>
          ) : (
            <p>Chưa có ai đạt điểm trong tuần này.</p>
          )}
        </>
      ) : (
        <p role="status">Đang tải bảng xếp hạng…</p>
      )}
    </section>
  );
}
