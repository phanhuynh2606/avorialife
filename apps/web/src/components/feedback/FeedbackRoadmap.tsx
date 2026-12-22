"use client";

import { FEEDBACK_ROUTES, type FeedbackListResponse, type FeedbackView } from "@avoria/contracts";
import { useEffect, useState } from "react";
import { api } from "../../lib/api";
import { FEEDBACK_CATEGORY_LABELS, FEEDBACK_STATUS_LABELS } from "./constants";
import styles from "./feedback.module.css";

/** Trạng thái Admin đặt sau khi duyệt góp ý; Lộ trình chỉ gom các góp ý này. */
export const ROADMAP_STATUSES = ["PLANNED", "IN_PROGRESS", "DONE"] as const satisfies readonly FeedbackView["status"][];

export function groupRoadmap(items: readonly FeedbackView[]) {
  return ROADMAP_STATUSES.map((status) => ({
    status,
    items: items.filter((item) => item.status === status),
  }));
}

/** Lộ trình góp ý: đọc danh sách công khai theo từng trạng thái rồi nhóm, mỗi trạng thái tối đa một trang. */
export function FeedbackRoadmap() {
  const [groups, setGroups] = useState<ReturnType<typeof groupRoadmap> | null>(null);
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    let active = true;
    Promise.all(
      ROADMAP_STATUSES.map((status) =>
        api<FeedbackListResponse>(`${FEEDBACK_ROUTES.BASE}?status=${status}&sort=new`),
      ),
    ).then(
      (pages) => {
        if (active) setGroups(groupRoadmap(pages.flatMap((page) => page.items)));
      },
      (err: Error) => {
        if (active) setError(err.message);
      },
    );
    return () => {
      active = false;
    };
  }, [revision]);

  if (error)
    return (
      <p role="alert" className={styles.error}>
        {error}{" "}
        <button type="button" onClick={() => { setError(""); setRevision((v) => v + 1); }}>
          Thử lại
        </button>
      </p>
    );
  if (!groups) return <p role="status">Đang tải lộ trình…</p>;
  const filled = groups.filter(({ items }) => items.length > 0);
  if (!filled.length) return <p>Chưa có góp ý nào được lên kế hoạch.</p>;
  return (
    <div className={styles.roadmap}>
      {filled.map(({ status, items }) => (
        <section key={status}>
          <h3>
            {FEEDBACK_STATUS_LABELS[status]} <small>{items.length} góp ý</small>
          </h3>
          <ul className={styles.roadmapList}>
            {items.map((item) => (
              <li key={item.id}>
                <strong>{item.title}</strong>
                <small>{FEEDBACK_CATEGORY_LABELS[item.category]} · {item.votes} lượt bình chọn</small>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
