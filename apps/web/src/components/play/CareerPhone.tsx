"use client";

import type { CareerBoard } from "@avoria/contracts";
import {
  RETAIL_POI,
  JOB_CENTER,
  JOBS_CONFIG,
  SHIPPER_REGISTER_POI,
} from "@avoria/game-config";
import { mapIcon } from "../city-map-view";
import { useCareerBoard } from "./CareerCenter";
import { useJobPins } from "../../hooks/use-job-pins";
import type { DailyQuestResponse } from "../QuestPanel";
import { JobButton } from "./JobBoard";
import styles from "./Careers.module.css";

const when = new Intl.DateTimeFormat("vi-VN", {
  day: "2-digit",
  month: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Asia/Ho_Chi_Minh",
});

function Progress({
  card,
  unit,
  item = "đơn",
}: {
  card: NonNullable<CareerBoard["driver"]>;
  unit: string;
  item?: string;
}) {
  return (
    <>
      <p>
        {card.points} {unit} ·{" "}
        {card.remaining === null
          ? "Đã đạt bậc cao nhất"
          : `Còn ${card.remaining} ${unit}${card.nextLevel ? `, cần cấp ${card.nextLevel}` : ""}`}
      </p>
      <details>
        <summary>Ca gần nhất ({card.history.length}/10)</summary>
        {!card.history.length && <p>Chưa có ca đã kết thúc.</p>}
        {card.history.map((shift, i) => (
          <div className={styles.row} key={shift.at + i}>
            <time dateTime={shift.at}>{when.format(new Date(shift.at))}</time>
            <span>{shift.quit ? "Bỏ ca" : shift.completed + " " + item}</span>
            <b>{shift.net.toLocaleString("vi-VN")} Xu</b>
          </div>
        ))}
      </details>
    </>
  );
}

export function CareerPhone({
  navigate,
  level,
  daily,
  inCity,
}: {
  navigate: (code: string) => void;
  level: number;
  daily: DailyQuestResponse | null;
  inCity: boolean;
}) {
  const { board, failed, retry } = useCareerBoard();
  const jobs = useJobPins(level, daily).filter((job) => !job.locked);
  if (failed)
    return (
      <button className="gpn-btn" onClick={retry}>
        Tải lại thẻ nghề
      </button>
    );
  if (!board) return <p role="status">Đang tải thẻ nghề…</p>;
  const { barista, retail, restaurant, driver, shipper } = board;
  const shop = JOBS_CONFIG.pour.poi;
  return (
    <section className={styles.list + " " + styles.phone}>
      {!restaurant && !barista && !retail && !driver && (
        <p>
          Bạn chưa theo nghề nào. Gặp chị Thu ở phố Hàng Trống để chọn nghề và
          làm ca thử.
        </p>
      )}
      {[
        {
          card: barista,
          poi: shop,
          name: "Pha chế",
          item: "ly",
          place: "Trà Đá Bà Tư",
        },
        {
          card: restaurant,
          poi: JOBS_CONFIG.stall.poi,
          name: "Nhà hàng",
          item: "phiếu",
          place: "Quán Dì Út",
        },
        {
          card: retail,
          poi: RETAIL_POI,
          name: "Bán hàng",
          item: "giỏ",
          place: "Tiệm tiện lợi Cô Mai",
        },
      ].map(
        ({ card, poi, name, item, place }) =>
          card && (
            <article key={poi}>
              <header>
                <img src={mapIcon(poi)} alt="" />
                {name}
                <strong>
                  {card.trained ? "Bậc " + card.rank : "Đã ứng tuyển"}
                </strong>
              </header>
              {card.trained ? (
                <>
                  <b>Thẻ nhân viên · {card.title}</b>
                  <p>
                    {card.pay} Xu gốc/{item} · giảm dần theo tổng phiếu các nghề
                    trong ngày
                  </p>
                  <Progress card={card} unit="điểm" item={item} />
                </>
              ) : (
                <p>Hoàn thành một {item} trong ca thử để nhận thẻ.</p>
              )}
              <button className="gpn-btn" onClick={() => navigate(poi)}>
                Tới {place}
              </button>
            </article>
          ),
      )}
      {driver && (
        <article>
          <header>
            <img src={mapIcon(SHIPPER_REGISTER_POI)} alt="" />
            Shipper
            <strong>
              {driver.rank ? "Bậc " + driver.rank : shipper.className}
            </strong>
          </header>
          <b>{driver.title}</b>
          <p>{shipper.className} · Cước từng đơn hiển thị trên Crab</p>
          <Progress card={driver} unit="đơn" />
          <button
            className="gpn-btn"
            onClick={() => navigate(SHIPPER_REGISTER_POI)}
          >
            Tới Văn phòng Phường
          </button>
        </article>
      )}
      {jobs.length > 0 && (
        <div className="gpn-qlist">
          <b>{inCity ? "Chọn nơi làm thêm để chỉ đường" : "Chọn nơi làm thêm để ra phố và chỉ đường"}</b>
          {jobs.map((job) => (
            <JobButton key={job.poi.code} job={job} onPin={(poi) => navigate(poi.code)} />
          ))}
        </div>
      )}
      <button className="gpn-btn alt" onClick={() => navigate(JOB_CENTER)}>
        Tới Trung tâm Việc làm
      </button>
    </section>
  );
}
