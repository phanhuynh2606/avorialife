"use client";

import { BusinessPanel } from "./BusinessPanel";
import { useEffect, useState } from "react";
import {
  ApiRoutes,
  CareerBoardSchema,
  type CareerBoard,
} from "@avoria/contracts";
import {
  RETAIL_POI,
  JOBS_CONFIG,
  SHIPPER_REGISTER_POI,
} from "@avoria/game-config";
import { api } from "../../lib/api";
import { useJobState } from "../../lib/job-state";
import type { JobPanel } from "../JobPanel";
import { mapIcon } from "../city-map-view";
import styles from "./Careers.module.css";

export function useCareerBoard() {
  const [board, setBoard] = useState<CareerBoard>();
  const [failed, setFailed] = useState(false);
  const [attempt, retry] = useState(0);
  useEffect(() => {
    let live = true;
    setFailed(false);
    api(`${ApiRoutes.QUESTS.BASE}/${ApiRoutes.QUESTS.CAREERS}`)
      .then((data) => CareerBoardSchema.parse(data))
      .then((data) => {
        if (live) setBoard(data);
      })
      .catch(() => {
        if (live) setFailed(true);
      });
    return () => {
      live = false;
    };
  }, [attempt]);
  return { board, failed, retry: () => retry((n) => n + 1) };
}

export function CareerCenter({
  rt,
  navigate,
}: {
  rt: Parameters<typeof JobPanel>[0]["rt"];
  navigate: (code: string) => void;
}) {
  const { board, failed, retry } = useCareerBoard();
  const { career: v, session } = useJobState() ?? {};
  const [business, showBusiness] = useState(false);
  const [applying, setApplying] = useState("");
  const shop = JOBS_CONFIG.pour.poi;
  useEffect(() => {
    rt?.jobInfo();
  }, [rt]);
  useEffect(() => {
    if (!applying) return;
    if (
      applying === shop
        ? v?.applied
        : applying === RETAIL_POI
          ? v?.retail.applied
          : v?.restaurant.applied
    ) {
      navigate(applying);
      return;
    }
    const timer = setTimeout(() => setApplying(""), 4000);
    return () => clearTimeout(timer);
  }, [
    applying,
    v?.restaurant.applied,
    v?.retail.applied,
    v?.applied,
    navigate,
    shop,
  ]);
  if (business) {
    return (
      <section className={styles.list}>
        <button className="gpn-btn alt" onClick={() => showBusiness(false)}>
          Trở về bảng nghề
        </button>
        <BusinessPanel rt={rt} navigate={navigate} />
      </section>
    );
  }
  const s = board?.shipper;
  return (
    <section className={styles.list}>
      <button className="gpn-btn" onClick={() => showBusiness(true)}>
        Đăng ký kinh doanh · Tìm quán tuyển
      </button>
      <p>
        <b>Chị Thu</b> · Em có thể theo nhiều nghề. Mỗi nghề giữ điểm riêng nhé!
      </p>
      {[shop, RETAIL_POI, JOBS_CONFIG.stall.poi].map((poi) => {
        const retail = poi === RETAIL_POI;
        const dining = poi === JOBS_CONFIG.stall.poi;
        const card = dining ? v?.restaurant : retail ? v?.retail : v;
        return (
          <article key={poi}>
            <header>
              <img src={mapIcon(poi)} alt="" />
              {dining ? "Nhà hàng" : retail ? "Bán hàng" : "Pha chế"}
              <strong>{card?.title}</strong>
            </header>
            <p>
              {dining
                ? "Quán Dì Út · Chọn phục vụ bàn hoặc đứng bếp khi nhận ca."
                : retail
                  ? "Tiệm tiện lợi Cô Mai · Xếp kệ, quét hàng và trả tiền thừa."
                  : "Trà Đá Bà Tư · Pha đúng một ly theo phiếu."}{" "}
              Không cần xe. Hoàn thành ca thử để nhận thẻ.
            </p>
            {card && (
              <b>
                ≈ {card.hourly.toLocaleString("vi-VN")} Xu/giờ · {card.pay} Xu/
                {dining ? "phiếu" : retail ? "giỏ" : "ly"} gốc
              </b>
            )}
            <button
              className="gpn-btn"
              disabled={!card || !rt || !!applying || !!session || !!v?.shift}
              onClick={() => {
                if (card?.applied) return navigate(poi);
                setApplying(poi);
                rt?.careerAct({
                  action: "apply",
                  request: crypto.randomUUID(),
                  ...(dining
                    ? { restaurant: true as const }
                    : retail
                      ? { retail: true as const }
                      : {}),
                });
              }}
            >
              {applying === poi
                ? "Đang gửi…"
                : session || v?.shift
                  ? "Hãy kết thúc ca trước"
                  : card?.trained
                    ? "Chỉ đường tới nơi làm"
                    : card?.applied
                      ? "Tới nơi làm ca thử"
                      : "Ứng tuyển và chỉ đường"}
            </button>
          </article>
        );
      })}
      <article>
        <header>
          <img src={mapIcon(SHIPPER_REGISTER_POI)} alt="" />
          Shipper <strong>{s?.className}</strong>
        </header>
        {s ? (
          <>
            <p>
              Văn phòng Phường · Cấp {s.level}, cần xe. Phí đăng ký {s.fee} Xu.
            </p>
            <b>≈ {s.hourly.toLocaleString("vi-VN")} Xu/giờ</b>
          </>
        ) : failed ? (
          <button className="gpn-btn alt" onClick={retry}>
            Tải lại thông tin Shipper
          </button>
        ) : (
          <p>Đang tải…</p>
        )}
        <button
          className="gpn-btn alt"
          onClick={() => navigate(SHIPPER_REGISTER_POI)}
        >
          Chỉ đường tới Phường
        </button>
      </article>
      <small>
        Ước tính giờ đầu ngày khi hoàn thành đủ phiếu hoặc 24 chuyến Shipper (xe
        đạp tính cước tối đa, xe khác 600 m/chuyến), chưa tính boa và chi phí
        xe.
      </small>
    </section>
  );
}
