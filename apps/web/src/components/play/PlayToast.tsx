import type { GameBridge } from "@avoria/game-client/bridge";
import { useEffect, useState } from "react";
import { useCompactHud } from "../../hooks/use-compact-hud";
import { StatusIcon } from "../icons";

interface PlayToastProps {
  movementBridge?: GameBridge;
  message: string | null;
  onDismiss: (message: null) => void;
}

const imeKey = "avoria.movementImeShown";
let shown = false;

export function PlayToast({
  message,
  onDismiss,
  movementBridge,
}: PlayToastProps) {
  const compact = useCompactHud();
  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => onDismiss(null), compact ? 3000 : 3500);
    return () => clearTimeout(timer);
  }, [compact, message, onDismiss]);
  if (!message)
    return movementBridge ? (
      <MovementHint movementBridge={movementBridge} />
    ) : null;

  return (
    <div key={message} className="gt play-toast" role="alert">
      <span className="gt-ic">
        {message.startsWith("✓") ? (
          <StatusIcon.success />
        ) : (
          <StatusIcon.warning />
        )}
      </span>
      {message.replace(/^✓ /, "")}
    </div>
  );
}

function MovementHint({ movementBridge }: { movementBridge: GameBridge }) {
  const [hint, setHint] = useState(false);
  useEffect(() => {
    if (shown) return;
    return movementBridge.onEvent((event) => {
      if (event.type !== "movementIme" || shown) return;
      shown = true;
      try {
        if (sessionStorage.getItem(imeKey)) return;
        sessionStorage.setItem(imeKey, "1");
      } catch {
        // Khi trình duyệt chặn lưu trữ, chỉ nhắc một lần trong trang hiện tại.
      }
      setHint(true);
    });
  }, [movementBridge]);
  if (!hint) return null;
  return (
    <div className="gt play-toast movement-hint" role="status">
      <span className="gt-ic">
        <StatusIcon.warning />
      </span>
      <span>
        Phím di chuyển không ăn? Nhấn <strong>Ctrl + Shift</strong> hoặc chuyển
        UniKey/EVKey từ <strong>V</strong> sang <strong>E</strong>.
      </span>
      <button
        type="button"
        className="gpn-btn sm"
        onClick={() => setHint(false)}
      >
        Đã hiểu
      </button>
    </div>
  );
}
