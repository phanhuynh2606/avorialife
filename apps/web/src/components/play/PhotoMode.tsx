import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { GameBridge, PhotoSession } from "@avoria/game-client/bridge";
import styles from "./PhotoMode.module.css";

const PHOTO_VIEWS = [
  { label: "Selfie", angle: 0, elevation: 0.1, radius: 4.3 },
  { label: "Ngang vai", angle: Math.PI / 2, elevation: 0.06, radius: 5 },
  { label: "Trên cao", angle: Math.PI * 0.8, elevation: 1, radius: 8 },
] as const;

const CAPTURE_TIMEOUT_MS = 3000;

interface PhotoModeProps {
  bridge: GameBridge;
}

export function PhotoMode({ bridge }: PhotoModeProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [photo, setPhoto] = useState<PhotoSession | null>(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");

  function close(message = "") {
    bridge.send({ type: "setPhoto", session: null });
    setPhoto(null);
    if (message) bridge.emit({ type: "notice", message });
  }

  function open() {
    const session = { ...PHOTO_VIEWS[0], hideNames: true, cancel: close };
    setBusy(false);
    setStatus("");
    setPhoto(session);
  }

  function download(blob: Blob | null) {
    if (bridge.photo !== photo) return;
    setBusy(false);
    if (!blob) {
      setStatus("Không lưu được ảnh. Hãy thử lại.");
      return;
    }
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = `Avoria-${Date.now()}.png`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 30000);
    setStatus("Đã tạo ảnh PNG");
  }

  useEffect(() => {
    if (!photo) return;
    const panel = dialog.current!;
    panel.showModal();
    bridge.send({ type: "setPhoto", session: photo });
    const onKey = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.altKey || event.metaKey) return;
      event.stopImmediatePropagation();
      if (event.key === "ArrowLeft") photo.angle += 0.12;
      if (event.key === "ArrowRight") photo.angle -= 0.12;
      if (event.key === "ArrowUp")
        photo.elevation = Math.min(1.45, photo.elevation + 0.08);
      if (event.key === "ArrowDown")
        photo.elevation = Math.max(0, photo.elevation - 0.08);
      if (event.key === "Escape") {
        event.preventDefault();
        photo.cancel("");
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      panel.close();
      if (bridge.photo === photo)
        bridge.send({ type: "setPhoto", session: null });
    };
  }, [bridge, photo]);

  return (
    <>
      <button
        type="button"
        className="sq"
        aria-label="Chụp ảnh nhóm"
        title="Chụp ảnh nhóm"
        onClick={open}
      >
        <svg
          width="22"
          height="22"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          aria-hidden="true"
        >
          <path d="M3 6h4l2-3h6l2 3h4a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1Z" />
          <circle cx="12" cy="13" r="4" />
        </svg>
      </button>
      {photo &&
        createPortal(
          <dialog
            ref={dialog}
            className={styles.photo}
            aria-label="Chụp ảnh nhóm"
            onCancel={() => close()}
          >
            <div
              className={styles.orbit}
              onPointerDown={(e) =>
                e.currentTarget.setPointerCapture(e.pointerId)
              }
              onPointerMove={(e) => {
                if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
                photo.angle -= e.movementX * 0.008;
                photo.elevation = Math.max(
                  0,
                  Math.min(1.45, photo.elevation + e.movementY * 0.006),
                );
              }}
              onWheel={(e) => {
                photo.radius = Math.max(
                  1.6,
                  Math.min(10, photo.radius + e.deltaY * 0.005),
                );
              }}
            />
            <div className={styles.bar}>
              <label>
                <input
                  type="checkbox"
                  defaultChecked
                  onChange={(e) => {
                    photo.hideNames = e.target.checked;
                  }}
                />{" "}
                Ẩn tên người chơi
              </label>
              <button onClick={() => close()}>Thoát</button>
            </div>
            <div className={styles.dock}>
              <output>{status || "Kéo để xoay góc chụp"}</output>
              <div>
                {PHOTO_VIEWS.map((view) => (
                  <button
                    key={view.label}
                    onClick={() => Object.assign(photo, view)}
                  >
                    {view.label}
                  </button>
                ))}
              </div>
              <div>
                <button
                  aria-label="Thu nhỏ"
                  onClick={() => {
                    photo.radius = Math.min(10, photo.radius + 0.75);
                  }}
                >
                  −
                </button>
                <button
                  className={styles.shutter}
                  disabled={busy}
                  onClick={() => {
                    setBusy(true);
                    setStatus("Đang lưu…");
                    photo.capture = download;
                    // Tab bị ẩn hoặc cảnh tạm dừng vẽ thì không có khung để chụp.
                    setTimeout(() => {
                      if (photo.capture !== download) return;
                      delete photo.capture;
                      download(null);
                    }, CAPTURE_TIMEOUT_MS);
                  }}
                >
                  Chụp PNG
                </button>
                <button
                  aria-label="Phóng to"
                  onClick={() => {
                    photo.radius = Math.max(1.6, photo.radius - 0.75);
                  }}
                >
                  +
                </button>
              </div>
            </div>
          </dialog>,
          document.body,
        )}
    </>
  );
}
