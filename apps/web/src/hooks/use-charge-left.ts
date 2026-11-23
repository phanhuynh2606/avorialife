"use client";

import { useEffect, useState } from "react";

/** Số giây còn phải chờ sạc (0 = không sạc); tự đếm lại mỗi giây khi đang sạc. */
export function useChargeLeft(chargeUntil?: string | null) {
  const end = chargeUntil ? Date.parse(chargeUntil) : 0;
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (end <= Date.now()) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [end]);
  return Math.max(0, Math.ceil((end - now) / 1000));
}
