"use client";

import type { VehicleCode } from "@avoria/game-config";
import dynamic from "next/dynamic";
import { Component, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import styles from "./VehiclePreview.module.css";

const VehicleScene = dynamic(() => import("./VehicleScene"), { ssr: false });

interface VehiclePreviewProps {
  kind: VehicleCode;
  name: string;
  customization?: ReactNode;
  upgrades?: ReactNode;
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
  customization,
  upgrades,
}: VehiclePreviewProps) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        className={styles.trigger}
        aria-label={`Xem 360° ${name}`}
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      >
        360°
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
              <PreviewBoundary>
                <VehicleScene kind={kind} />
              </PreviewBoundary>
            </div>
            {customization}
            {upgrades}
          </dialog>,
          document.body,
        )}
    </>
  );
}
