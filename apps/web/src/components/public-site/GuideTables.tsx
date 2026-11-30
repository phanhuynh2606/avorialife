"use client";

import { useEffect, useId, useRef, useState, type CSSProperties } from "react";
import type { GameplayConfig } from "@avoria/game-config";
import { api } from "../../lib/api";
import styles from "./public-site.module.css";

type Cell = string | number;
const number = new Intl.NumberFormat("vi-VN");

function duration(seconds: number) {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor(seconds / 60) % 60;
  const parts = [
    hours && `${number.format(hours)} giờ`,
    minutes && `${minutes} phút`,
    seconds % 60 && `${seconds % 60} giây`,
  ];
  return parts.filter(Boolean).join(" ") || "0 giây";
}

/** Bảng số liệu sống tải từ /v1/config, trình bày dạng accordion <details> + bảng đáp ứng container query. */
export function GuideTables() {
  const [config, setConfig] = useState<GameplayConfig | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [allExpanded, setAllExpanded] = useState(false);
  const groupRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const controller = new AbortController();
    api<{ config: GameplayConfig }>("v1/config", { signal: controller.signal })
      .then(({ config }) => {
        if (!controller.signal.aborted) setConfig(config);
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => controller.abort();
  }, [attempt]);

  const syncAllExpanded = () => {
    const items = groupRef.current?.querySelectorAll<HTMLDetailsElement>(":scope > details");
    if (!items || items.length === 0) return;
    setAllExpanded(Array.from(items).every((d) => d.open));
  };

  const toggleAll = () => {
    const next = !allExpanded;
    const items = groupRef.current?.querySelectorAll<HTMLDetailsElement>(":scope > details");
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

  if (!config)
    return (
      <div className={styles.skeletonStack} role="status" aria-label="Đang tải số liệu trong game">
        <div className={styles.skeletonRow} />
        <div className={styles.skeletonRow} />
        <div className={styles.skeletonRow} />
        <div className={styles.skeletonRow} />
      </div>
    );

  const { characters, energy, food, minigame } = config;
  const cropRows = Object.values(config.crops).map((crop) => [
    crop.name,
    crop.unlockLevel,
    crop.seedCostXu,
    duration(crop.growSeconds),
    crop.harvestQuantity,
  ]);
  const animalRows = Object.values(config.livestock).flatMap((animal) =>
    animal
      ? [[animal.name, animal.unlockLevel, animal.animalCostXu, duration(animal.cycleMinutes * 60)]]
      : [],
  );
  const recipeRows = Object.values(config.cooking.recipes).map((recipe) => [
    recipe.name,
    recipe.unlockLevel,
    duration(recipe.cookSeconds),
    `+${recipe.energy}`,
  ]);
  const energyRows: Cell[][] = [
    ["Gieo hạt", `−${energy.PLANT_SEED_COST} Thể lực`],
    ["Tưới, bắt sâu hoặc nhổ cỏ", `−${energy.CARE_PLOT_COST} Thể lực`],
    ["Thu hoạch", `−${energy.HARVEST_COST} Thể lực`],
    ["Hồi tự nhiên 1 Thể lực", duration(energy.NATURAL_RECOVER_MINUTES * 60)],
    ["Trần hồi Thể lực từ ăn uống", `${food.dailyCap} mỗi ngày`],
  ];
  const outfitRows = Object.values(characters.presets).flatMap((preset) => {
    const base = preset.basePreset && characters.presets[preset.basePreset];
    return preset.enabled && base ? [[preset.name, base.name, preset.unlockLevel, preset.priceXu]] : [];
  });
  const ticket = minigame.economy.ticket;
  const ticketRows: Cell[][] = [
    ["Trần ngày từ làm thêm và mini-game", ticket.dailyCap],
    ["Ô Ăn Quan · Thắng / Hòa / Thua", `${ticket.oanquanWin} / ${ticket.draw} / ${ticket.oanquanLose}`],
    ["Cờ Caro · Thắng / Hòa / Thua", `${ticket.win} / ${ticket.draw} / ${ticket.lose}`],
    ...(minigame.mole?.enabled
      ? minigame.mole.rewards.map(({ minScore, tickets }) => [`Đuổi Chuột Đồng · Từ ${number.format(minScore)} điểm`, tickets])
      : []),
  ];

  return (
    <div className={styles.accordionWrap}>
      <div className={styles.accordionBar}>
        <span className={styles.accordionHint}>
          Số liệu đồng bộ trực tiếp từ cấu hình game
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
        <details open onToggle={syncAllExpanded}>
          <summary>
            <span>Cây trồng</span>
            <span className={styles.summaryMeta}>{cropRows.length} loại</span>
          </summary>
          <GuideTable
            label="Số liệu cây trồng"
            columns={["Cây", "Cấp mở", "Giá hạt (Xu)", "Thời gian", "Thu hoạch"]}
            rows={cropRows}
          />
        </details>
        <details onToggle={syncAllExpanded}>
          <summary>
            <span>Vật nuôi</span>
            <span className={styles.summaryMeta}>{animalRows.length} loài</span>
          </summary>
          <GuideTable
            label="Số liệu vật nuôi"
            columns={["Vật nuôi", "Cấp mở", "Giá mua (Xu)", "Chu kỳ"]}
            rows={animalRows}
          />
        </details>
        <details onToggle={syncAllExpanded}>
          <summary>
            <span>Món ăn</span>
            <span className={styles.summaryMeta}>{recipeRows.length} công thức</span>
          </summary>
          <GuideTable
            label="Số liệu món ăn"
            columns={["Món", "Cấp mở", "Thời gian nấu", "Hồi Thể lực"]}
            rows={recipeRows}
          />
        </details>
        <details onToggle={syncAllExpanded}>
          <summary>
            <span>Thể lực và hồi phục</span>
            <span className={styles.summaryMeta}>{energyRows.length} chỉ số</span>
          </summary>
          <GuideTable
            label="Số liệu Thể lực"
            columns={["Hoạt động", "Thể lực hoặc thời gian"]}
            rows={energyRows}
          />
        </details>
        {outfitRows.length > 0 && (
          <details onToggle={syncAllExpanded}>
            <summary><span>Trang phục Tiệm May</span></summary>
            <GuideTable
              label="Trang phục Tiệm May"
              columns={["Bộ đồ", "Nhân vật gốc", "Cấp mở", "Giá mua (Xu)"]}
              rows={outfitRows}
            />
          </details>
        )}
        <details onToggle={syncAllExpanded}>
          <summary><span>Phiếu Giải Trí</span></summary>
          <GuideTable label="Phiếu Giải Trí" columns={["Nguồn", "Số phiếu"]} rows={ticketRows} />
        </details>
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
  rows: Cell[][];
}) {
  const captionId = useId();
  const labelVars: Record<string, string> = {};
  columns.forEach((col, i) => {
    labelVars[`--label-${i + 1}`] = `"${col.replace(/"/g, '\\"')}"`;
  });

  return (
    <div
      className={styles.tableScroll}
      role="region"
      aria-labelledby={captionId}
      tabIndex={0}
    >
      <table style={labelVars as CSSProperties}>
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
          {rows.map(([name, ...cells]) => (
            <tr key={String(name)}>
              <th scope="row">{name}</th>
              {cells.map((cell, i) => (
                <td key={columns[i + 1]}>
                  {typeof cell === "number" ? number.format(cell) : cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
