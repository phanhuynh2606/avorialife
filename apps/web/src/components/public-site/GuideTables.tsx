"use client";

import {
  DEFAULT_GAMEPLAY_CONFIG,
  LEVEL_MILESTONES,
  POIS,
  formatGuideCell,
  guideTables,
} from "@avoria/game-config";
import { useEffect, useState } from "react";
import { foldVi } from "../city-map-view";
import { api } from "../../lib/api";
import { GuideTableAccordion } from "./GuideTableAccordion";
import styles from "./guide-tables.module.css";

export function GuideTables() {
  // Build tĩnh (output: export) in số mặc định cho SEO; mở trang thì thay bằng số Admin đã publish
  const [config, setConfig] = useState(DEFAULT_GAMEPLAY_CONFIG);
  useEffect(() => {
    api<{ config: Partial<typeof DEFAULT_GAMEPLAY_CONFIG> }>("v1/config")
      .then(({ config: published }) =>
        setConfig({
          ...DEFAULT_GAMEPLAY_CONFIG,
          ...published,
          // Web tĩnh có thể lên trước API, nên giữ giá trị mặc định của trường Shipper mới.
          shipper: { ...DEFAULT_GAMEPLAY_CONFIG.shipper, ...published.shipper },
        }),
      )
      .catch(() => undefined);
  }, []);
  const milestones: [number, string][] = [
    ...LEVEL_MILESTONES.flatMap(
      ({ level, unlockedPlotCount }, index, levels): [number, string][] =>
        unlockedPlotCount === levels[index - 1]?.unlockedPlotCount
          ? []
          : [[level, `Sức chứa ${unlockedPlotCount} ô đất`]],
    ),
    ...POIS.filter(({ minLevel }) => minLevel > 1).map(
      ({ minLevel, name }): [number, string] => [minLevel, name],
    ),
    [config.care.batchUnlockLevel, "Chăm vườn hàng loạt"],
    [config.shipper.unlockLevel, "Giao hàng"],
    [config.guild.unlockLevel, "Lập Hợp tác xã"],
    [config.marriage.unlockLevel, "Kết hôn"],
  ];
  // Dùng cùng bảng trình bày với wiki để HTML lúc build có sẵn số liệu mặc định.
  const tables: ReturnType<typeof guideTables> = [
    ...guideTables(config),
    {
      label: "Mốc cấp mở tính năng",
      columns: ["Tính năng", "Cấp mở"],
      rows: milestones
        .sort(([a], [b]) => a - b)
        .map(([level, label]) => [label, level]),
    },
  ];

  return (
    <GuideTableAccordion>
      {tables.map(({ id, ...table }, index) => (
        <details key={table.label} id={id} open={index === 0 || undefined}>
          <summary>
            <span>{table.label}</span>
          </summary>
          <GuideTable {...table} />
        </details>
      ))}
    </GuideTableAccordion>
  );
}

interface GuideTableProps {
  label: string;
  columns: string[];
  rows: (string | number)[][];
}

function GuideTable({ label, columns, rows }: GuideTableProps) {
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState({ index: -1, descending: false });
  const needle = foldVi(query.trim());
  const visible = rows.filter(
    (row) =>
      !needle ||
      row.some((cell) =>
        foldVi(String(formatGuideCell(cell))).includes(needle),
      ),
  );
  if (sort.index >= 0) {
    visible.sort((a, b) => {
      const x = a[sort.index],
        y = b[sort.index];
      const diff =
        typeof x === "number" && typeof y === "number"
          ? x - y
          : String(x).localeCompare(String(y), "vi", { numeric: true });
      return sort.descending ? -diff : diff;
    });
  }
  return (
    <>
      <input
        type="search"
        placeholder="Tìm trong bảng"
        aria-label={"Tìm trong bảng " + label}
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      {!visible.length && <p role="status">Không có dòng phù hợp.</p>}
      <div
        className={styles.tableScroll}
        role="region"
        aria-label={label}
        tabIndex={0}
      >
        <table>
          <caption className={styles.srOnly}>{label}</caption>
          <thead>
            <tr>
              {columns.map((column, index) => (
                <th
                  key={column}
                  scope="col"
                  aria-sort={
                    index === sort.index
                      ? sort.descending
                        ? "descending"
                        : "ascending"
                      : "none"
                  }
                >
                  <button
                    onClick={() =>
                      setSort({
                        index,
                        descending: sort.index === index && !sort.descending,
                      })
                    }
                  >
                    {column}{" "}
                    {index === sort.index ? (sort.descending ? "▼" : "▲") : "⇅"}
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {visible.map(([name, ...cells], index) => (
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
    </>
  );
}
