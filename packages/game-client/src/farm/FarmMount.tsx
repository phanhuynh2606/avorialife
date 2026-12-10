import { useEffect, useState, type ReactNode } from "react";

/** Tách dựng nhà, NPC và người chơi để một lần mount không dồn vào một task. */
export function FarmMount({ children }: { children: ReactNode[] }) {
  const [count, setCount] = useState(1);
  useEffect(() => {
    let next = 1;
    let request = requestAnimationFrame(advance);
    function advance() {
      setCount(++next);
      if (next < children.length) request = requestAnimationFrame(advance);
    }
    return () => cancelAnimationFrame(request);
  }, [children.length]);
  return children.slice(0, count);
}
