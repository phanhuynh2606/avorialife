"use client";

import { useEffect, useState } from "react";
import {
  ApiRoutes,
  CareerBoardSchema,
  type CareerBoard,
} from "@avoria/contracts";
import { JOBS_CONFIG, SHIPPER_REGISTER_POI } from "@avoria/game-config";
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
  const [applying, setApplying] = useState(false);
  const shop = JOBS_CONFIG.pour.poi;
  useEffect(() => {
    rt?.jobInfo();
  }, [rt]);
  useEffect(() => {
    if (!applying) return;
    if (v?.applied) {
      navigate(shop);
      return;
    }
    const timer = setTimeout(() => setApplying(false), 4000);
    return () => clearTimeout(timer);
  }, [applying, v?.applied, navigate, shop]);
  const s = board?.shipper;
  return (
    <section className={styles.list}>
      <p>
        <b>Chị Thu</b> · Em có thể theo nhiều nghề. Mỗi nghề giữ điểm riêng nhé!
      </p>
      <article>
        <header>
          <img src={mapIcon(shop)} alt="" />
          Pha chế <strong>{v?.title}</strong>
        </header>
        <p>
          Trà Đá Bà Tư · Không cần xe. Pha đúng một ly trong ca thử để nhận Thẻ
          nhân viên.
        </p>
        {v && (
          <b>
            ≈ {v.hourly.toLocaleString("vi-VN")} Xu/giờ · {v.pay} Xu/ly gốc
          </b>
        )}
        <button
          className="gpn-btn"
          disabled={!v || !rt || applying || !!session || !!v.shift}
          onClick={() => {
            if (v?.applied) return navigate(shop);
            setApplying(true);
            rt?.careerAct({ action: "apply", request: crypto.randomUUID() });
          }}
        >
          {applying
            ? "Đang gửi…"
            : session || v?.shift
              ? "Hãy kết thúc ca trước"
              : v?.trained
                ? "Chỉ đường tới quán"
                : v?.applied
                  ? "Tới quán làm ca thử"
                  : "Ứng tuyển và chỉ đường"}
        </button>
      </article>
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
      <article>
        <header>
          Bán hàng · Tiệm tiện lợi<strong>Sắp mở</strong>
        </header>
        <p>Nhận hàng, xếp kệ và thanh toán. Chưa mở ứng tuyển.</p>
        <header>
          Nhà hàng · Quán Dì Út<strong>Sắp mở</strong>
        </header>
        <p>Phục vụ hoặc đứng bếp. Chưa mở ứng tuyển.</p>
        {v && (
          <b>
            Dự kiến mỗi nghề ≈ {v.hourly.toLocaleString("vi-VN")} Xu/giờ nếu
            cùng bậc Pha chế.
          </b>
        )}
      </article>
      <small>
        Ước tính giờ đầu ngày khi hoàn thành đủ phiếu hoặc 24 chuyến Shipper (xe
        đạp tính cước tối đa, xe khác 600 m/chuyến), chưa tính boa và chi phí
        xe.
      </small>
    </section>
  );
}
