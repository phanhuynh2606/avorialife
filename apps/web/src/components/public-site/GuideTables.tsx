"use client";

import {
  DEFAULT_GAMEPLAY_CONFIG,
  LEVEL_MILESTONES,
  POIS,
  formatGuideCell,
  guideTables,
} from "@avoria/game-config";
import { useEffect, useState } from "react";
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
  return (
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
