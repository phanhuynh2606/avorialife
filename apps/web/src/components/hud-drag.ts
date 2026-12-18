const hudKeys = {
  minimap: "avoria.hud.minimap",
  chat: "avoria.hud.chat",
  street: "avoria.hud.street",
};

export function resetHudPositions() {
  try {
    for (const key of Object.values(hudKeys)) localStorage.removeItem(key);
  } catch {
    // Mounted widgets still reset when storage is unavailable.
  }
  window.dispatchEvent(new Event("avoria:hud-reset"));
}

// Each handle is a direct child of its widget. Keep pointer moves out of React.
function dragHandle(key: string) {
  return (handle: HTMLElement | null) => {
    const widget = handle?.parentElement;
    if (!handle || !widget) return;
    const controller = new AbortController();
    const { signal } = controller;
    const desktop = matchMedia("(width > 600px)");
    let x = 0,
      y = 0,
      dx = 0,
      dy = 0;
    let drag: { id: number; left: number; top: number } | undefined;
    try {
      const point = JSON.parse(localStorage.getItem(key) ?? "null");
      if (Number.isFinite(point?.x) && Number.isFinite(point?.y)) {
        x = point.x;
        y = point.y;
      }
    } catch {
      // Private browsing or invalid saved position.
    }

    const place = () => {
      if (!desktop.matches || (!x && !y) || !handle.getClientRects().length) {
        dx = dy = 0;
        widget.style.translate = "";
        return;
      }
      const box = widget.getBoundingClientRect();
      const left = box.left - dx;
      const top = box.top - dy;
      dx = Math.max(-left, Math.min(x, innerWidth - box.width - left));
      dy = Math.max(-top, Math.min(y, innerHeight - box.height - top));
      widget.style.translate = dx || dy ? dx + "px " + dy + "px" : "";
    };
    function save() {
      try {
        if (x || y) localStorage.setItem(key, JSON.stringify({ x, y }));
        else localStorage.removeItem(key);
      } catch {
        // Keep the position until unmount.
      }
    }
    const sync = () => {
      drag = undefined;
      handle.tabIndex = desktop.matches ? 0 : -1;
      handle.title = desktop.matches
        ? "Kéo hoặc dùng phím mũi tên để di chuyển. Nhấp đúp hoặc nhấn Home để đặt lại."
        : "";
      place();
    };
    sync();
    window.addEventListener("resize", sync, { signal });
    const observer = new ResizeObserver(place);
    observer.observe(widget);
    observer.observe(handle);
    handle.addEventListener(
      "pointerdown",
      (e) => {
        if (
          !desktop.matches ||
          e.button ||
          !e.isPrimary ||
          (e.target as Element).closest("button")
        )
          return;
        drag = { id: e.pointerId, left: e.clientX - dx, top: e.clientY - dy };
        handle.setPointerCapture(e.pointerId);
        e.stopPropagation();
      },
      { signal },
    );
    handle.addEventListener(
      "pointermove",
      (e) => {
        if (drag?.id !== e.pointerId) return;
        x = e.clientX - drag.left;
        y = e.clientY - drag.top;
        place();
      },
      { signal },
    );
    handle.addEventListener(
      "lostpointercapture",
      (e) => {
        if (drag?.id !== e.pointerId) return;
        drag = undefined;
        save();
      },
      { signal },
    );
    window.addEventListener("avoria:hud-reset", reset, { signal });
    function reset() {
      drag = undefined;
      x = y = 0;
      place();
      save();
    }
    handle.addEventListener(
      "dblclick",
      (e) => {
        if (desktop.matches && !(e.target as Element).closest("button"))
          reset();
      },
      { signal },
    );
    handle.addEventListener(
      "keydown",
      (e) => {
        if (!desktop.matches || e.target !== handle) return;
        const step = {
          ArrowLeft: [-10, 0],
          ArrowRight: [10, 0],
          ArrowUp: [0, -10],
          ArrowDown: [0, 10],
          Home: [-dx, -dy],
        } as const;
        if (!Object.hasOwn(step, e.key)) return;
        const [horizontal, vertical] = step[e.key as keyof typeof step];
        x = dx + horizontal;
        y = dy + vertical;
        e.preventDefault();
        e.stopPropagation();
        place();
        save();
      },
      { signal },
    );
    return () => {
      controller.abort();
      observer.disconnect();
      widget.style.translate = "";
    };
  };
}

export const minimapHandle = dragHandle(hudKeys.minimap);
export const chatHandle = dragHandle(hudKeys.chat);
export const streetHandle = dragHandle(hudKeys.street);
