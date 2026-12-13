import { useEffect } from "react";

export function useSitShortcut(onSit?: () => void) {
  useEffect(() => {
    if (!onSit) return;
    const sit = (event: KeyboardEvent) => {
      if (
        event.code !== "KeyE" ||
        event.repeat ||
        event.defaultPrevented ||
        event.ctrlKey ||
        event.altKey ||
        event.metaKey ||
        document.activeElement?.closest(
          "input, textarea, select, [contenteditable]",
        ) ||
        document.querySelector('[aria-modal="true"]')
      )
        return;
      event.preventDefault();
      // Tránh mở thêm POI khi ghế nằm trong vùng tương tác của cửa hàng.
      event.stopPropagation();
      onSit();
    };
    window.addEventListener("keydown", sit, true);
    return () => window.removeEventListener("keydown", sit, true);
  }, [onSit]);
}
