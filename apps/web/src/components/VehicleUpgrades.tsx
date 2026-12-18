import type { PlayerVehicleView } from "@avoria/contracts";
import {
  formatDistance,
  maxUpgradeLevel,
  upgradedVehicle,
  upgradeGroupsFor,
  type VehicleDef,
  type VehicleUpgradeGroup,
} from "@avoria/game-config";
import { useState } from "react";
import styles from "./VehiclePreview.module.css";

interface VehicleUpgradesProps {
  def: VehicleDef;
  owned: PlayerVehicleView;
  pending: boolean;
  onSelect: () => void;
  onBuy: (currency: "GOLD" | "GEMS", group: VehicleUpgradeGroup) => void;
}

const number = new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 0 });
function stats(v: ReturnType<typeof upgradedVehicle>) {
  const seconds = v.chargeSeconds;
  return [
    number.format(v.speed * 3.6) + " km/h",
    number.format(v.accelMul * 100) + "%",
    v.energy === "none" ? "—" : formatDistance(v.rangeM),
    seconds
      ? Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0")
      : "—",
    number.format(v.slipMul * 100) + "%",
    number.format(v.brakeDistanceMul * 100) + "%",
  ];
}
const labels = [
  "Tốc độ",
  "Tăng tốc",
  "Quãng đường",
  "Sạc (phút:giây)",
  "Độ trượt",
  "Quãng phanh",
];

export function VehicleUpgrades({
  def,
  owned,
  pending,
  onSelect,
  onBuy,
}: VehicleUpgradesProps) {
  const [selected, setSelected] = useState<VehicleUpgradeGroup>("engine");
  const available = upgradeGroupsFor(def);
  const groups = (
    ["engine", "brakes", "tires", "fuel", "charge"] as const
  ).filter(
    (g) => available.includes(g) && owned.upgradePrices?.[g] !== undefined,
  );
  const group = groups.includes(selected) ? selected : groups[0];
  if (!group) return null;
  const { upgrades, upgradePrices } = owned;
  const price = upgradePrices?.[group];
  const level = upgrades?.[group] ?? 0;
  const max = maxUpgradeLevel();
  const names = {
    engine: ["Động cơ", "Tăng tốc nhanh hơn và đạt tốc độ cao hơn."],
    fuel: [
      def.energy === "electric" ? "Pin" : "Bình xăng",
      "Đi xa hơn sau mỗi lần nạp đầy.",
    ],
    charge: ["Sạc nhanh", "Rút ngắn thời gian sạc đầy pin."],
    tires: ["Lốp bám", "Giảm trượt và bớt mất tốc độ khi leo lề."],
    brakes: ["Phanh", "Rút ngắn quãng đường từ lúc phanh đến khi dừng."],
  } as const;
  const current = stats(upgradedVehicle(def, upgrades));
  const next =
    price && stats(upgradedVehicle(def, { ...upgrades, [group]: level + 1 }));
  return (
    <section className={styles.upgrades} aria-label="Nâng cấp xe">
      <h3>Nâng cấp</h3>
      <div className={styles.groups}>
        {groups.map((g) => {
          const count = upgrades?.[g] ?? 0;
          const index = { engine: 0, brakes: 5, tires: 4, fuel: 2, charge: 3 }[
            g
          ];
          const after =
            upgradePrices?.[g] &&
            stats(upgradedVehicle(def, { ...upgrades, [g]: count + 1 }))[index];
          return (
            <button
              type="button"
              key={g}
              disabled={pending}
              aria-pressed={g === group}
              aria-label={names[g][0] + ", cấp " + count + " trên " + max}
              onClick={() => {
                setSelected(g);
                onSelect();
              }}
            >
              {names[g][0]}
              <span>
                {labels[index]} · Cấp {count}{" "}
                {after ? "→ " + (count + 1) : "· Tối đa"}
              </span>
              <strong>
                {current[index]} {after && "→ " + after}
              </strong>
              <progress
                value={after ? count + 1 : count}
                max={max}
                aria-label={names[g][0] + " sau nâng cấp"}
              />
            </button>
          );
        })}
      </div>
      <details>
        <summary>Xem chi phí nâng cấp · {names[group][0]}</summary>{" "}
        <p>{names[group][1]}</p>
        <table>
          <thead>
            <tr>
              <th>Chỉ số</th>
              <th>Hiện tại</th>
              <th>{next ? "Cấp " + (level + 1) : "Tối đa"}</th>
            </tr>
          </thead>
          <tbody>
            {labels.map((label, i) => (
              <tr key={label}>
                <th scope="row">{label}</th>
                <td>{current[i]}</td>
                <td>
                  {next && next[i] !== current[i] ? (
                    <strong>{next[i]}</strong>
                  ) : (
                    (next?.[i] ?? "—")
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <small>Tăng tốc và quãng phanh so với xe nguyên bản.</small>
        {price && (
          <div className={styles.actions}>
            {(["GOLD", "GEMS"] as const).map((currency) => {
              const cost = price[currency];
              return cost ? (
                <button
                  key={currency}
                  disabled={pending}
                  type="button"
                  className="gpn-btn sm"
                  onClick={() => onBuy(currency, group)}
                >
                  Nâng · {cost.toLocaleString("vi-VN")}{" "}
                  {currency === "GOLD" ? "Xu" : "KC"}
                </button>
              ) : null;
            })}
          </div>
        )}
      </details>
    </section>
  );
}
