"use client";

import { useEffect, useState } from "react";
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

export function GuideTables() {
  const [config, setConfig] = useState<GameplayConfig | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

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

  if (failed)
    return (
      <>
        <p role="status">
          Chưa tải được số liệu trong game. Bạn vẫn có thể đọc hướng dẫn ở trên.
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
      </>
    );
  if (!config) return <p role="status">Đang tải số liệu trong game…</p>;

  const { energy, food } = config;
  return (
    <>
      <details>
        <summary>Cây trồng</summary>
        <GuideTable
          label="Số liệu cây trồng"
          columns={["Cây", "Cấp mở", "Giá hạt (Xu)", "Thời gian", "Thu hoạch"]}
          rows={Object.values(config.crops).map((crop) => [
            crop.name,
            crop.unlockLevel,
            crop.seedCostXu,
            duration(crop.growSeconds),
            crop.harvestQuantity,
          ])}
        />
      </details>
      <details>
        <summary>Vật nuôi</summary>
        <GuideTable
          label="Số liệu vật nuôi"
          columns={["Vật nuôi", "Cấp mở", "Giá mua (Xu)", "Chu kỳ"]}
          rows={Object.values(config.livestock).flatMap((animal) =>
            animal
              ? [
                  [
                    animal.name,
                    animal.unlockLevel,
                    animal.animalCostXu,
                    duration(animal.cycleMinutes * 60),
                  ],
                ]
              : [],
          )}
        />
      </details>
      <details>
        <summary>Món ăn</summary>
        <GuideTable
          label="Số liệu món ăn"
          columns={["Món", "Cấp mở", "Thời gian nấu", "Hồi Thể lực"]}
          rows={Object.values(config.cooking.recipes).map((recipe) => [
            recipe.name,
            recipe.unlockLevel,
            duration(recipe.cookSeconds),
            recipe.energy,
          ])}
        />
      </details>
      <details>
        <summary>Thể lực và hồi phục</summary>
        <GuideTable
          label="Số liệu Thể lực"
          columns={["Hoạt động", "Thể lực hoặc thời gian"]}
          rows={[
            ["Gieo hạt", `−${energy.PLANT_SEED_COST} Thể lực`],
            ["Tưới, bắt sâu hoặc nhổ cỏ", `−${energy.CARE_PLOT_COST} Thể lực`],
            ["Thu hoạch", `−${energy.HARVEST_COST} Thể lực`],
            [
              "Hồi tự nhiên 1 Thể lực",
              duration(energy.NATURAL_RECOVER_MINUTES * 60),
            ],
            ["Trần hồi Thể lực từ ăn uống", `${food.dailyCap} mỗi ngày`],
          ]}
        />
      </details>
    </>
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
  return (
    <div
      className={styles.tableScroll}
      role="region"
      aria-label={label}
      tabIndex={0}
    >
      <table aria-label={label}>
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
            <tr key={name}>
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
