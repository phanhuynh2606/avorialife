"use client";

import type { PlayerVehicleView } from "@avoria/contracts";
import type { VehicleState } from "./VehiclePanel";
import { idempotentApi, ApiError } from "../lib/api";
import {
  FACTORY_PAINT,
  VEHICLES,
  PAINT_NAMES,
  PAINT_COLORS,
  RIM_COLORS,
  PAINT_FINISHES,
  PAINT_STRIPES,
  RIM_NAMES,
  RIM_STYLES,
  type VehicleCode,
  type VehicleUpgradeGroup,
} from "@avoria/game-config";
import dynamic from "next/dynamic";
import { Component, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useSetting } from "../lib/settings";
import { VehicleUpgrades } from "./VehicleUpgrades";
import styles from "./VehiclePreview.module.css";

const VehicleScene = dynamic(() => import("./VehicleScene"), { ssr: false });

interface VehiclePreviewProps {
  kind: VehicleCode;
  name: string;
  owned?: PlayerVehicleView;
  onChanged?: (state: VehicleState) => void;
  customization?: ReactNode;
}

class PreviewBoundary extends Component<{ children: ReactNode }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? (
      <p role="status">Không thể hiển thị xe 3D.</p>
    ) : (
      this.props.children
    );
  }
}

function showPreview(dialog: HTMLDialogElement | null) {
  dialog?.showModal();
}

export function VehiclePreview({
  kind,
  name,
  owned,
  onChanged,
  customization,
}: VehiclePreviewProps) {
  const low = useSetting("quality") === "Thấp";
  const [open, setOpen] = useState(false);
  const current = owned?.customization ?? FACTORY_PAINT;
  const [draft, setDraft] = useState(current);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");

  const def = VEHICLES[kind];
  const canUpgrade =
    def && owned?.upgradePrices && Object.keys(owned.upgradePrices).length > 0;
  const car = def?.kind === "car";
  const options = [
    ["paint", "Màu sơn", PAINT_NAMES],
    ["rim", "Màu mâm", RIM_NAMES],
    ["rimStyle", "Kiểu mâm", RIM_STYLES],
    ["finish", "Bề mặt", PAINT_FINISHES],
    ["stripe", "Sọc", PAINT_STRIPES],
  ] as const;
  const changed = options.some(([key]) => draft[key] !== current[key]);
  async function apply(currency: "GOLD" | "GEMS", group?: VehicleUpgradeGroup) {
    setMessage("");
    setPending(true);
    try {
      const next = await idempotentApi<VehicleState>(
        group ? "v1/city/vehicles/upgrade" : "v1/city/vehicles/paint",
        {
          method: "POST",
          body: JSON.stringify(
            group
              ? { kind, group, currency }
              : { kind, currency, customization: draft },
          ),
        },
      );
      onChanged?.(next);
      setMessage(group ? "Đã nâng cấp xe." : "Đã lưu sơn và mâm.");
    } catch (error) {
      setMessage(
        error instanceof ApiError
          ? group && error.code === "NOT_IN_RANGE"
            ? "Hãy đến Lán Xe hoặc cửa hàng bán mẫu xe này để nâng cấp."
            : error.message
          : group
            ? "Chưa nâng cấp được xe. Hãy thử lại."
            : "Chưa lưu được màu xe.",
      );
    } finally {
      setPending(false);
    }
  }
  const spokes = [5, 6, 12, 4, 8];
  const choices = options
    .slice(0, car ? options.length : 2)
    .sort(([a], [b]) => Number(a === "rim") - Number(b === "rim"))
    .map(([key, label, values]) => {
      const colors =
        key === "paint" ? PAINT_COLORS : key === "rim" ? RIM_COLORS : null;
      return (
        <div key={key} className={styles.choice}>
          <b>
            {label}
            <span>{values[draft[key]]}</span>
          </b>
          <div>
            {values.map((title, index) => (
              <button
                type="button"
                key={title}
                disabled={pending}
                aria-label={label + " · " + title}
                title={title}
                aria-pressed={draft[key] === index}
                onClick={() => {
                  setMessage("");
                  setDraft({ ...draft, [key]: index });
                }}
              >
                {colors ? (
                  <i style={{ backgroundColor: colors[index] }} />
                ) : key === "rimStyle" ? (
                  <>
                    <svg
                      width="38"
                      height="38"
                      viewBox="-24 -24 48 48"
                      aria-hidden="true"
                    >
                      <circle r="23" fill="#282d33" />
                      <circle
                        r="16"
                        stroke="#ddd6c7"
                        strokeWidth="3"
                        fill="#393d41"
                      />
                      {Array.from({ length: spokes[index] ?? 5 }, (_, i) => (
                        <path
                          key={i}
                          transform={`rotate(${(360 * i) / (spokes[index] ?? 5)})`}
                          d="M-2 0L-3 -16H2L2 0Z"
                          fill="#eee3cc"
                        />
                      ))}
                      <circle r="5" fill="#938573" stroke="white" />
                    </svg>
                    {title}
                  </>
                ) : (
                  title
                )}
              </button>
            ))}
          </div>
        </div>
      );
    });
  return (
    <>
      <button
        type="button"
        className={styles.trigger}
        aria-label={`Xem 360° ${name}`}
        aria-haspopup="dialog"
        onClick={() => {
          setDraft(current);
          setMessage("");
          setOpen(true);
        }}
      >
        <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M12 17C6.5 17 2 14.8 2 12s4.5-5 10-5 10 2.2 10 5c0 1.5-1.3 2.8-3.5 3.7M9 14l3 3-3 3" />
        </svg>
        <span>{owned ? "Xem 360° · Độ xe" : "Xem 360°"}</span>
      </button>
      {open &&
        createPortal(
          <dialog
            ref={showPreview}
            className={styles.panel}

            aria-label={name}
            onKeyDown={(event) => event.stopPropagation()}
            onClose={() => setOpen(false)}
          >
            <header>
              <strong>{name}</strong>
              <form method="dialog">
                <button className="gpn-btn alt sm">Đóng</button>
              </form>
            </header>
            <div className={styles.preview}>
              <img src={`/images/vehicles/${kind}.webp`} alt={name} />
              {low ? (
                <p>Ảnh mẫu ở mức Thấp. Chọn Trung hoặc Cao để xem xe 3D.</p>
              ) : (
                <PreviewBoundary>
                  <VehicleScene
                    kind={kind}
                    customization={draft}
                    upgrades={owned?.upgrades}
                  />
                </PreviewBoundary>
              )}
            </div>
            <section className={styles.tools}>
              <h2>
                Độ xe{" "}
                <small>
                  {low ? "Ảnh mẫu" : changed ? "Đang xem thử" : "Góc nhìn 360°"}
                </small>
              </h2>
              {choices.slice(0, 2)}
              {car && (
                <details className={styles.more}>
                  <summary>Bề mặt, sọc và màu mâm</summary>
                  {choices.slice(2)}
                </details>
              )}
              <div className={styles.actions}>
                {owned?.paintPrice ? (
                  (["GOLD", "GEMS"] as const).map((currency) => {
                    const price = owned.paintPrice?.[currency];
                    return price ? (
                      <button
                        key={currency}
                        type="button"
                        className="gpn-btn sm"
                        disabled={!changed || pending}
                        onClick={() => void apply(currency)}
                      >
                        Áp dụng · {price.toLocaleString("vi-VN")}{" "}
                        {currency === "GOLD" ? "Xu" : "KC"}
                      </button>
                    ) : null;
                  })
                ) : (
                  <small>Xem thử miễn phí · Mua xe để lưu</small>
                )}
              </div>
              {customization}
              {canUpgrade && owned && def && (
                <VehicleUpgrades
                  def={def}
                  owned={owned}
                  pending={pending}
                  onSelect={() => setMessage("")}
                  onBuy={apply}
                />
              )}
              {message && <p role="status">{message}</p>}
            </section>
          </dialog>,
          document.body,
        )}
    </>
  );
}
