"use client";

import { useEffect, useState } from "react";
import styles from "./tryout.module.css";

export interface DayStop {
  id: string;
  hour: string;
  name: string;
}

/** Thanh giờ nổi: cho biết đang đọc tới giờ nào trong ngày và nhảy nhanh sang giờ khác. */
export function DayDock({ stops }: { stops: readonly DayStop[] }) {
  const [active, setActive] = useState("");
  useEffect(() => {
    // Vạch dò nằm giữa màn hình nên mỗi lúc chỉ một mục chạm vào.
    const observer = new IntersectionObserver(
      (entries) => {
        for (const { target, isIntersecting } of entries)
          setActive((now) => (isIntersecting ? target.id : now === target.id ? "" : now));
      },
      { rootMargin: "-50% 0px -50% 0px" },
    );
    for (const { id } of stops) {
      const section = document.getElementById(id);
      if (section) observer.observe(section);
    }
    return () => observer.disconnect();
  }, [stops]);
  return (
    <nav className={styles.dock} data-shown={active !== ""} aria-label="Các giờ trong ngày">
      {stops.map(({ id, hour, name }) => (
        <a key={id} href={`#${id}`} aria-current={active === id ? "location" : undefined}>
          <strong>{hour}</strong>
          <span>{name}</span>
        </a>
      ))}
    </nav>
  );
}
