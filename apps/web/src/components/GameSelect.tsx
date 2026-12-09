"use client";

import {
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";

interface GameSelectProps<T extends string | number> {
  label: string;
  value: T;
  options: readonly { value: T; label: string }[];
  onValueChange: (value: T) => void;
  className?: string;
  disabled?: boolean;
  name?: string;
  required?: boolean;
}

const VIEWPORT_GUTTER = 12;
const POPUP_GAP = 4;
const POPUP_MAX_HEIGHT = 320;
const POPUP_MIN_WIDTH = 208;

export function GameSelect<T extends string | number>({
  label,
  value,
  options,
  onValueChange,
  className,
  disabled = false,
  name,
  required = false,
}: GameSelectProps<T>) {
  const id = useId();
  const root = useRef<HTMLSpanElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const popup = useRef<HTMLSpanElement>(null);
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const selectedIndex = options.findIndex((option) => option.value === value);
  const active =
    activeIndex === null ? 0 : Math.min(activeIndex, options.length - 1);
  const open = activeIndex !== null && !disabled && options.length > 0;

  function select(index: number) {
    setActiveIndex(null);
    trigger.current?.focus();
    const option = options[index];
    if (option && option.value !== value) onValueChange(option.value);
  }

  function onKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    if (event.key === "Tab") {
      setActiveIndex(null);
      return;
    }
    if (
      !["ArrowDown", "ArrowUp", "Home", "End", "Enter", " ", "Escape"].includes(
        event.key,
      )
    )
      return;
    if (event.key === "Escape" && !open) return;
    event.preventDefault();
    event.stopPropagation();

    switch (event.key) {
      case "Escape":
        setActiveIndex(null);
        break;
      case "Home":
        setActiveIndex(0);
        break;
      case "End":
        setActiveIndex(options.length - 1);
        break;
      case "ArrowDown":
        setActiveIndex(
          open
            ? Math.min(active + 1, options.length - 1)
            : Math.max(selectedIndex, 0),
        );
        break;
      case "ArrowUp":
        setActiveIndex(
          open
            ? Math.max(active - 1, 0)
            : selectedIndex < 0
              ? options.length - 1
              : selectedIndex,
        );
        break;
      default:
        if (open) select(active);
        else setActiveIndex(Math.max(selectedIndex, 0));
    }
  }

  useLayoutEffect(() => {
    const button = trigger.current;
    const list = popup.current;
    if (!open || !button || !list) return;

    // Top layer giữ nguyên CSS theme từ panel và tránh bị cắt bởi vùng cuộn.
    list.showPopover?.();
    function position() {
      if (!button || !list) return;
      const rect = button.getBoundingClientRect();
      const viewport = document.documentElement;
      const width = Math.min(
        Math.max(rect.width, POPUP_MIN_WIDTH),
        viewport.clientWidth - 2 * VIEWPORT_GUTTER,
      );
      const left = Math.max(
        VIEWPORT_GUTTER,
        Math.min(rect.left, viewport.clientWidth - VIEWPORT_GUTTER - width),
      );
      const below =
        viewport.clientHeight - rect.bottom - VIEWPORT_GUTTER - POPUP_GAP;
      const above = rect.top - VIEWPORT_GUTTER - POPUP_GAP;
      list.style.width = `${width}px`;
      const desired = Math.min(POPUP_MAX_HEIGHT, list.scrollHeight);
      const flip = below < desired && above > below;
      list.style.left = `${left}px`;
      list.style.maxHeight = `${Math.min(POPUP_MAX_HEIGHT, Math.max(0, flip ? above : below))}px`;
      list.style.top = `${flip ? rect.top - POPUP_GAP - list.offsetHeight : rect.bottom + POPUP_GAP}px`;
    }

    function closeOutside(event: Event) {
      if (
        !(event.target instanceof Node) ||
        !root.current?.contains(event.target)
      )
        setActiveIndex(null);
    }

    position();
    window.addEventListener("resize", position);
    window.addEventListener("scroll", closeOutside, true);
    document.addEventListener("pointerdown", closeOutside, true);
    document.addEventListener("focusin", closeOutside);
    return () => {
      list.hidePopover?.();
      window.removeEventListener("resize", position);
      window.removeEventListener("scroll", closeOutside, true);
      document.removeEventListener("pointerdown", closeOutside, true);
      document.removeEventListener("focusin", closeOutside);
    };
  }, [open]);

  useLayoutEffect(() => {
    const list = popup.current;
    const option = list?.children.item(active);
    if (!list || !(option instanceof HTMLElement)) return;
    // Chỉ cuộn listbox để khung chứa không nhảy theo khi di chuyển bằng phím.
    const top = option.offsetTop;
    const bottom = top + option.offsetHeight;
    if (top < list.scrollTop) list.scrollTop = top;
    else if (bottom > list.scrollTop + list.clientHeight)
      list.scrollTop = bottom - list.clientHeight;
  }, [active, open]);

  return (
    <span
      className={className ? `game-select ${className}` : "game-select"}
      ref={root}
    >
      <button
        type="button"
        className="game-select-trigger"
        ref={trigger}
        role="combobox"
        aria-label={label}
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        aria-activedescendant={open ? `${id}-${active}` : undefined}
        aria-required={required || undefined}
        disabled={disabled || options.length === 0}
        onClick={() => setActiveIndex(open ? null : Math.max(selectedIndex, 0))}
        onKeyDown={onKeyDown}
      >
        {options[selectedIndex]?.label ?? options[0]?.label}
      </button>
      {name && (
        <input type="hidden" name={name} value={value} disabled={disabled} />
      )}
      {open && (
        <span
          className="game-select-list"
          id={id}
          ref={popup}
          popover="manual"
          role="listbox"
          aria-label={label}
        >
          {options.map((option, index) => (
            <span
              key={option.value}
              id={`${id}-${index}`}
              role="option"
              aria-selected={selectedIndex === index}
              data-active={active === index || undefined}
              onMouseDown={(event) => event.preventDefault()}
              onClick={(event) => {
                event.preventDefault();
                select(index);
              }}
            >
              {option.label}
            </span>
          ))}
        </span>
      )}
    </span>
  );
}
