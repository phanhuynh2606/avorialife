"use client";

import type { PlayerVehicleView } from "@avoria/contracts";
import type { VehicleState } from "./VehiclePanel";
import { idempotentApi, ApiError } from "../lib/api";
import {
  FACTORY_PAINT,
  VEHICLES,
  PAINT_NAMES,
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
  const [open, setOpen] = useState(false);
  const current = owned?.customization ?? FACTORY_PAINT;
  const [draft, setDraft] = useState(current);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  const [upgrading, setUpgrading] = useState(false);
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
  return (
    <>
      <button
        type="button"
        className={styles.trigger}
        aria-label={`Xem 360° ${name}`}
        aria-haspopup="dialog"
        onClick={() => {
          setUpgrading(false);
          setDraft(current);
          setMessage("");
          setOpen(true);
        }}
      >
        360°
      </button>
      {open &&
        createPortal(
          <dialog
            ref={showPreview}
            className={styles.panel}
            data-upgrading={!!canUpgrade && upgrading}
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
            {canUpgrade && (
              <div className={styles.tabs}>
                {["Sơn và mâm", "Nâng cấp"].map((label, i) => (
                  <button
                    key={label}
                    type="button"
                    disabled={pending}
                    aria-pressed={upgrading === (i === 1)}
                    onClick={() => {
                      setUpgrading(i === 1);
                      setMessage("");
                    }}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}
            <div className={styles.preview}>
              <img src={`/images/vehicles/${kind}.webp`} alt={name} />
              <PreviewBoundary>
                <VehicleScene
                  kind={kind}
                  customization={draft}
                  upgrades={owned?.upgrades}
                />
              </PreviewBoundary>
            </div>
            {canUpgrade && upgrading && owned && def ? (
              <VehicleUpgrades
                def={def}
                owned={owned}
                pending={pending}
                onSelect={() => setMessage("")}
                onBuy={apply}
              />
            ) : (
              <>
                <div className={styles.paint}>
                  {options
                    .slice(0, car ? options.length : 2)
                    .map(([key, label, values]) => (
                      <label key={key}>
                        {label}
                        <select
                          value={draft[key]}
                          disabled={pending}
                          onChange={(e) => {
                            setMessage("");
                            setDraft({
                              ...draft,
                              [key]: Number(e.target.value),
                            });
                          }}
                        >
                          {values.map((name, index) => (
                            <option value={index} key={name}>
                              {name}
                            </option>
                          ))}
                        </select>
                      </label>
                    ))}
                </div>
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
              </>
            )}
            {message && <p role="status">{message}</p>}
          </dialog>,
          document.body,
        )}
    </>
  );
}
