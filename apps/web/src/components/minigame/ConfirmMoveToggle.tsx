"use client";

/** Công tắc "chạm 2 lần để đi" dưới bàn cờ ô nhỏ. */
export function ConfirmMoveToggle({ on, onToggle }: { on: boolean; onToggle: () => void }) {
  return (
    <label className="mg-confirm-toggle">
      <input type="checkbox" checked={on} onChange={onToggle} /> Chạm 2 lần để đi
    </label>
  );
}
