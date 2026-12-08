"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import styles from "./guide-tables.module.css";

interface GuideTableAccordionProps {
  children: ReactNode;
}

export function GuideTableAccordion({ children }: GuideTableAccordionProps) {
  const id = useId();
  const group = useRef<HTMLDivElement>(null);
  const [allOpen, setAllOpen] = useState(false);

  useEffect(() => {
    const element = group.current;
    if (!element) return;
    const sync = () =>
      setAllOpen(
        Array.from(element.querySelectorAll("details")).every(
          (item) => item.open,
        ),
      );
    // Sự kiện toggle của details không bubble; dùng capture để theo dõi từng bảng.
    element.addEventListener("toggle", sync, true);
    const openLinkedTable = () => {
      const table = document.getElementById(window.location.hash.slice(1));
      if (table instanceof HTMLDetailsElement && element.contains(table)) table.open = true;
    };
    openLinkedTable();
    window.addEventListener("hashchange", openLinkedTable);
    return () => {
      element.removeEventListener("toggle", sync, true);
      window.removeEventListener("hashchange", openLinkedTable);
    };
  }, []);

  function toggleAll() {
    group.current?.querySelectorAll("details").forEach((item) => {
      item.open = !allOpen;
    });
  }

  return (
    <div className={styles.accordionWrap}>
      <div className={styles.accordionBar}>
        <span className={styles.accordionHint}>
          Số liệu theo cấu hình mặc định của bản web này. Cấu hình đang áp dụng
          có thể được cập nhật trong game.
        </span>
        <button
          type="button"
          className={styles.toggleAllBtn}
          aria-controls={id}
          aria-expanded={allOpen}
          onClick={toggleAll}
        >
          {allOpen ? "Thu gọn tất cả" : "Mở tất cả"}
        </button>
      </div>
      <div id={id} className={styles.accordionGroup} ref={group}>
        {children}
      </div>
    </div>
  );
}
