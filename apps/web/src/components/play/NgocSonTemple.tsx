"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  ApiRoutes,
  type TempleBlessingClaim,
  type TempleBlessingStatus,
} from "@avoria/contracts";
import { NGOC_SON_PLAQUE, NGOC_SON_TEMPLE } from "@avoria/game-config";
import { playSound } from "@avoria/game-client/audio";
import { ApiError, api, idempotentApi } from "../../lib/api";
import { Sheet } from "../ui";
import styles from "./NgocSonTemple.module.css";

type Panel =
  | { kind: "plaque" }
  | { kind: "blessing"; text: string; fresh: boolean }
  | null;

interface Props {
  /** Khách chỉ đọc bia, vái lễ, thỉnh chuông; không có nút xin lời chúc. */
  guest: boolean;
  onToast(message: string): void;
  onChanged(): Promise<void>;
}

const BLESSING_PATH = `${ApiRoutes.CITY.BASE}/${ApiRoutes.CITY.TEMPLE_BLESSING}`;

/** Số giây (làm tròn lên) còn phải chờ trước khi thỉnh chuông lại. */
export function bellCooldownLeft(rungAt: number | null, now: number) {
  return rungAt === null
    ? 0
    : Math.max(
        0,
        Math.ceil(
          (rungAt + NGOC_SON_TEMPLE.bellCooldownSeconds * 1000 - now) / 1000,
        ),
      );
}

/** Đếm ngược hồi chuông ở client; người khác gần đó không nghe (không gửi realtime). */
function useBellCooldown() {
  const [left, setLeft] = useState(0);
  const rungAt = useRef<number | null>(null);
  useEffect(() => {
    if (left <= 0 || rungAt.current === null) return;
    // Tính lại theo mốc thời gian để tab chạy nền (timer bị giãn) vẫn hết hồi đúng lúc
    const remaining =
      rungAt.current + NGOC_SON_TEMPLE.bellCooldownSeconds * 1000 - Date.now();
    const timer = setTimeout(
      () => setLeft(bellCooldownLeft(rungAt.current, Date.now())),
      Math.max(100, Math.min(1000, remaining)),
    );
    return () => clearTimeout(timer);
  }, [left]);
  return {
    left,
    ring() {
      playSound("temple_bell");
      rungAt.current = Date.now();
      setLeft(NGOC_SON_TEMPLE.bellCooldownSeconds);
    },
  };
}

/** 4 việc ở sân Đền Ngọc Sơn (UPG-09): đọc bia, vái lễ, thỉnh chuông và xin lời chúc 1 lần/ngày. */
export function NgocSonTemple({ guest, onToast, onChanged }: Props) {
  const [panel, setPanel] = useState<Panel>(null);
  const [blessing, setBlessing] = useState<TempleBlessingStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const { left, ring } = useBellCooldown();
  const close = () => setPanel(null);

  // Hỏi trạng thái một lần khi tới sân đền để nút ghi đúng "đã nhận hôm nay"
  useEffect(() => {
    if (guest) return;
    let alive = true;
    api<TempleBlessingStatus>(BLESSING_PATH)
      .then((status) => {
        if (alive) setBlessing(status);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [guest]);
  const claimed = blessing?.claimedToday ? blessing.blessing : null;

  async function askBlessing() {
    if (claimed)
      return setPanel({ kind: "blessing", text: claimed, fresh: false });
    setBusy(true);
    try {
      const result = await idempotentApi<TempleBlessingClaim>(
        `${BLESSING_PATH}/claim`,
        { method: "POST" },
      );
      setBlessing({
        claimedToday: true,
        dayKey: result.dayKey,
        blessing: result.blessing,
      });
      setPanel({ kind: "blessing", text: result.blessing, fresh: true });
      playSound("ui_reward");
      void onChanged().catch(() => undefined);
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) {
        // Đã nhận ở lượt hoặc tab khác: hiện lại câu đã nhận thay vì báo lỗi
        api<TempleBlessingStatus>(BLESSING_PATH)
          .then((status) => {
            setBlessing(status);
            if (status.blessing)
              setPanel({
                kind: "blessing",
                text: status.blessing,
                fresh: false,
              });
          })
          .catch(() => undefined);
      } else {
        onToast(
          error instanceof ApiError
            ? error.message
            : "Chưa nhận được lời chúc, thử lại nhé.",
        );
      }
    } finally {
      setBusy(false);
    }
  }

  if (panel?.kind === "plaque") {
    return createPortal(
      <Sheet title="Bia Đền Ngọc Sơn" onClose={close}>
        <div className={styles.plaque}>
          <div className={styles.tablet}>
            <div className={styles.heading}>Đền Ngọc Sơn</div>
            {NGOC_SON_PLAQUE.map((line) => (
              <div key={line}>{line}</div>
            ))}
          </div>
          <button type="button" className="gpn-btn alt" onClick={close}>
            Đóng
          </button>
        </div>
      </Sheet>,
      document.body,
    );
  }
  if (panel?.kind === "blessing") {
    return createPortal(
      <Sheet title="Lời chúc hôm nay" onClose={close}>
        <div className={styles.blessing}>
          <div className={styles.tablet}>
            <div className={styles.quote}>“{panel.text}”</div>
          </div>
          <p>
            {panel.fresh
              ? `Bạn nhận thêm ${NGOC_SON_TEMPLE.blessingEnergy} Thể lực.`
              : "Bạn đã nhận lời chúc này hôm nay."}
          </p>
          <p className="gpn-hint">
            Mỗi ngày xin được lời chúc 1 lần tại Đền Ngọc Sơn.
          </p>
          <button type="button" className="gpn-btn" onClick={close}>
            Cảm ơn
          </button>
        </div>
      </Sheet>,
      document.body,
    );
  }
  return (
    <div className="poi-prompt-temple" role="group" aria-label="Đền Ngọc Sơn">
      <button
        type="button"
        className="poi-prompt"
        onClick={() => setPanel({ kind: "plaque" })}
      >
        <span>
          Đọc bia · <b>Đền Ngọc Sơn</b>
        </span>
      </button>
      <button
        type="button"
        className="poi-prompt"
        onClick={() => onToast("✓ Bạn kính cẩn vái lễ")}
      >
        <span>Vái lễ</span>
      </button>
      <button
        type="button"
        className="poi-prompt"
        disabled={left > 0}
        onClick={ring}
      >
        <span>
          {left > 0 ? `Thỉnh chuông · còn ${left} giây` : "Thỉnh chuông"}
        </span>
      </button>
      {!guest && (
        <button
          type="button"
          className="poi-prompt"
          disabled={busy}
          onClick={askBlessing}
        >
          <span>{claimed ? "Đã nhận lời chúc hôm nay" : "Xin lời chúc"}</span>
        </button>
      )}
    </div>
  );
}
