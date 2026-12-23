"use client";

import { useRef, useState } from "react";
import { calculatePlotUnlockCost, LEVEL_MILESTONES } from "@avoria/game-config";
import { api, ApiError } from "../../lib/api";
import { Sheet } from "../ui";
import { Icon } from "../icons";

/** Xác nhận khai hoang 1 ô đất; xong thì tải lại vườn rồi đóng. */
export function ExpandPlotSheet({ plotIndex, level, onClose, onDone }: { plotIndex: number; level: number; onClose(): void; onDone(): Promise<void> }) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // chặn bấm đúp trước khi state kịp cập nhật
  const busyRef = useRef(false);
  const unlock = LEVEL_MILESTONES.find(m => m.unlockedPlotCount > plotIndex);
  const cost = calculatePlotUnlockCost(plotIndex);

  async function expand() {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setError(null);
    try {
      await api("v1/farming/expand", { method: "POST", body: JSON.stringify({ plotIndex }) });
      try {
        await onDone();
        onClose();
      } catch {
        setError("Đã khai hoang nhưng chưa tải lại được dữ liệu.");
      }
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Không khai hoang được ô đất.");
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  return (
    <Sheet title="Khai hoang ô đất" icon={<Icon.map />} onClose={onClose}>
      <p>Chi phí: {cost.goldCost.toLocaleString("vi-VN")} Xu và {cost.energyCost} thể lực.</p>
      {error && <p className="alert" role="alert">{error}</p>}
      {!unlock ? <p>Vườn đã đạt số ô tối đa.</p> : level < unlock.level ? (
        <p>Đạt cấp {unlock.level} để khai hoang ô thứ {plotIndex + 1}.</p>
      ) : (
        <button className="btn btn-primary" disabled={busy} onClick={expand}>Xác nhận khai hoang</button>
      )}
    </Sheet>
  );
}
