"use client";

import { ApiRoutes } from "@avoria/contracts";
import {
  formatGuideCell,
  guideTables,
  type GameplayConfigSnapshot,
} from "@avoria/game-config";
import { useEffect, useId, useRef, useState } from "react";
import { api } from "../../lib/api";
import styles from "./guide-tables.module.css";

/** Bảng số liệu sống tải từ /v1/config, trình bày dạng accordion <details> + bảng đáp ứng container query. */
export function GuideTables() {
  const [snapshot, setSnapshot] = useState<GameplayConfigSnapshot | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [allExpanded, setAllExpanded] = useState(false);
  const groupRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const controller = new AbortController();
    api<GameplayConfigSnapshot>(ApiRoutes.CONFIG.BASE, {
      signal: controller.signal,
    })
      .then((result) => {
        if (!controller.signal.aborted) setSnapshot(result);
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => controller.abort();
  }, [attempt]);

  const syncAllExpanded = () => {
    const items =
      groupRef.current?.querySelectorAll<HTMLDetailsElement>(
        ":scope > details",
      );
    if (!items || items.length === 0) return;
    setAllExpanded(Array.from(items).every((d) => d.open));
  };

  const toggleAll = () => {
    const next = !allExpanded;
    const items =
      groupRef.current?.querySelectorAll<HTMLDetailsElement>(
        ":scope > details",
      );
    items?.forEach((d) => {
      d.open = next;
    });
    setAllExpanded(next);
  };

  if (failed)
    return (
      <div className={styles.statusBox} role="status">
        <p>
          Chưa tải được số liệu trực tiếp từ máy chủ game. Bạn vẫn có thể đọc
          toàn bộ hướng dẫn ở trên.
        </p>
        <button
          className={styles.retry}
          type="button"
          onClick={() => {
            setFailed(false);
            setAttempt((previous) => previous + 1);
          }}
        >
          Tải lại số liệu
        </button>
      </div>
    );

  if (!snapshot)
    return (
      <div
        className={styles.skeletonStack}
        role="status"
        aria-label="Đang tải số liệu trong game"
      >
        <div className={styles.skeletonRow} />
        <div className={styles.skeletonRow} />
        <div className={styles.skeletonRow} />
        <div className={styles.skeletonRow} />
      </div>
    );

  return (
    <div className={styles.accordionWrap}>
      <div className={styles.accordionBar}>
        <span className={styles.accordionHint}>
          Phiên bản cấu hình đang áp dụng:{" "}
          <code className={styles.configVersion}>{snapshot.configVersion}</code>
        </span>
        <button
          type="button"
          className={styles.toggleAllBtn}
          aria-expanded={allExpanded}
          onClick={toggleAll}
        >
          {allExpanded ? "Thu gọn tất cả" : "Mở tất cả"}
        </button>
      </div>
      <div className={styles.accordionGroup} ref={groupRef}>
        {guideTables(snapshot.config).map((table, index) => (
          <details
            key={table.label}
            open={index === 0 || undefined}
            onToggle={syncAllExpanded}
          >
            <summary>
              <span>{table.label}</span>
            </summary>
            <GuideTable {...table} />
          </details>
        ))}
      </div>
    </div>
  );
}

function GuideTable({
  label,
  columns,
  rows,
}: {
  label: string;
  columns: string[];
  rows: (string | number)[][];
}) {
  const captionId = useId();
  return (
    <div
      className={styles.tableScroll}
      role="region"
      aria-labelledby={captionId}
      tabIndex={0}
    >
      <table>
        <caption id={captionId} className={styles.srOnly}>
          {label}
        </caption>
        <thead>
          <tr>
            {columns.map((column) => (
              <th key={column} scope="col">
                {column}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map(([name, ...cells], index) => (
            <tr key={index}>
              <th scope="row">
                {name === undefined ? null : formatGuideCell(name)}
              </th>
              {cells.map((cell, i) => (
                <td key={columns[i + 1]} data-label={columns[i + 1]}>
                  {formatGuideCell(cell)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
