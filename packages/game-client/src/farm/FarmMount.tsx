import { useEffect, useState, type ReactNode } from "react";
import { schedulePreparation } from "../preparation-frame";

/** Tách dựng nhà, NPC và người chơi để một lần mount không dồn vào một task. */
export function FarmMount({ children }: { children: ReactNode[] }) {
  const [count, setCount] = useState(1);
  useEffect(() => {
    let next = 1;
    let cancel = schedulePreparation(advance);
    function advance() {
      next = document.hidden ? children.length : next + 1;
      setCount(next);
      if (next < children.length) cancel = schedulePreparation(advance);
    }
    return () => cancel();
  }, [children.length]);
  return children.slice(0, count);
}
