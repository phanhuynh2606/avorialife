"use client";

// Thành phần Liquid Glass theo bộ Figma iOS 27. Kiểu .lg-* nằm trong app/styles/ui/.
import React, { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { GiPadlock } from "./icons";
import { useEscape } from "../hooks/use-escape";
import { playSound } from "@avoria/game-client/audio";

/** Công tắc bật/tắt (Toggle - Switch). */
export function Switch({
  checked,
  onChange,
  label,
  disabled = false,
}: {
  checked: boolean;
  disabled?: boolean;
  onChange: (v: boolean) => void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      disabled={disabled}
      aria-checked={checked}
      aria-label={label}
      className="lg-switch"
      onClick={() => onChange(!checked)}
    >
      <span />
    </button>
  );
}

/** Chọn một trong vài lựa chọn ngắn (Segmented Control). */
export function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
  labels,
}: {
  value: T;
  options: readonly T[];
  onChange: (v: T) => void;
  label: string;
  labels?: Record<T, string>;
}) {
  return (
    <div className="lg-seg" role="group" aria-label={label}>
      {options.map((o) => (
        <button
          key={o}
          type="button"
          aria-pressed={o === value}
          onClick={() => onChange(o)}
        >
          {labels?.[o] ?? o}
        </button>
      ))}
    </div>
  );
}

/** Thanh trượt ngang (Slider); `--p` tô phần đã đầy bằng Tint. */
export function Slider({
  value,
  min,
  max,
  step = 1,
  onChange,
  onCommit,
  label,
}: {
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (v: number) => void;
  onCommit?: () => void;
  label: string;
}) {
  const changed = useRef(false);
  function commit() {
    if (changed.current) onCommit?.();
    changed.current = false;
  }
  const p = ((value - min) / (max - min)) * 100;
  return (
    <input
      type="range"
      className="lg-slider"
      aria-label={label}
      min={min}
      max={max}
      step={step}
      value={value}
      onChange={(e) => {
        changed.current = true;
        onChange(Number(e.target.value));
      }}
      onPointerDown={(e) => {
        if (onCommit) e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerUp={commit}
      onPointerCancel={() => { changed.current = false; }}
      onKeyUp={commit}
      style={{ "--p": `${p}%` } as React.CSSProperties}
    />
  );
}

export type Tab = { id: string; symbol: string; label: string };

/** Thanh tab dạng viên kính (Tab Bar - iPhone). */
export function TabBar({
  tabs,
  current,
  onSelect,
}: {
  tabs: Tab[];
  current: string;
  onSelect: (id: string) => void;
}) {
  return (
    <nav className="lg-tabbar" aria-label="Điều hướng">
      {tabs.map((t) => (
        <button
          key={t.id}
          type="button"
          className="lg-tab"
          aria-current={t.id === current}
          onClick={() => onSelect(t.id)}
        >
          <b aria-hidden>{t.symbol}</b>
          <span>{t.label}</span>
        </button>
      ))}
    </nav>
  );
}

const SHEET_VIEWPORT = "(pointer: coarse) and (orientation: portrait) and (max-width: 599px)";

function useDialogMode() {
  return useSyncExternalStore(
    (notify) => {
      const media = window.matchMedia(SHEET_VIEWPORT);
      media.addEventListener("change", notify);
      return () => media.removeEventListener("change", notify);
    },
    () => window.matchMedia(SHEET_VIEWPORT).matches ? "sheet" : "modal",
    () => "modal",
  );
}

/** Tấm trượt từ đáy trên điện thoại, căn giữa trên màn hình lớn. */
export function Sheet({
  title,
  onClose,
  trailing,
  closeDisabled = false,
  icon,
  suspended = false,
  children,
}: {
  title: string;
  onClose: () => void;
  trailing?: React.ReactNode;
  closeDisabled?: boolean;
  icon?: React.ReactNode;
  suspended?: boolean;
  children: React.ReactNode;
}) {
  const mode = useDialogMode();
  useEscape(onClose, !suspended && !closeDisabled);
  usePanelSound();
  return (
    <div className="lg-overlay" onClick={closeDisabled ? undefined : onClose} inert={suspended}>
      <section
        className="lg-sheet lg-surface"
        data-mode={mode}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(e) => e.stopPropagation()}
      >
        {icon && <span className="gpn-icon" aria-hidden>{icon}</span>}
        <header className="gpn-head">
          <h2>{title}</h2>
          <span className="gpn-grabber" aria-hidden />
        </header>
        <button type="button" className="gpn-x" onClick={onClose} disabled={closeDisabled} aria-label="Đóng">
          ✕
          <kbd className="gpn-keycap" aria-hidden>Esc</kbd>
        </button>
        {trailing && <div className="lg-sheet-tools">{trailing}</div>}
        <div className="body">{children}</div>
      </section>
    </div>
  );
}

/**
 * Khung bảng kiểu web game dùng chung cho mọi bảng (cửa hàng, túi, quà, nhiệm vụ…): nền nâu sẫm, icon to đè góc trái trên,
 * nút ✕ tròn góc phải, tab dạng viên có chấm số, chân bảng (thanh chi tiết/hành động) tuỳ chọn.
 */
export function GamePanel({
  title,
  icon,
  onClose,
  tabs,
  tab,
  onTab,
  footer,
  size = "lg",
  embedded = false,
  suspended = false,
  children,
}: {
  title: string;
  icon: React.ReactNode;
  onClose: () => void;
  tabs?: { id: string; label: string; icon?: React.ReactNode; badge?: number }[];
  tab?: string;
  onTab?: (id: string) => void;
  footer?: React.ReactNode;
  size?: "sm" | "lg" | "wide";
  embedded?: boolean;
  suspended?: boolean;
  children: React.ReactNode;
}) {
  const mode = useDialogMode();
  useEscape(onClose, !embedded && !suspended);
  usePanelSound();
  const tabBar = tabs && (
    <nav className="gpn-tabs" role="tablist">
      {tabs.map((t) => (
        <button key={t.id} type="button" role="tab" aria-selected={t.id === tab} onClick={() => { if (t.id !== tab) playSound("ui_tab"); onTab?.(t.id); }}>
          {t.icon && <span aria-hidden>{t.icon}</span>}
          {t.label}
          {t.badge ? <b>{t.badge}</b> : null}
        </button>
      ))}
    </nav>
  );
  const content = (
    <>
      <div className="gpn-body">{children}</div>
      {footer && <footer className="gpn-foot">{footer}</footer>}
    </>
  );
  if (embedded) {
    return (
      <section className="gpn gpn-embedded" aria-label={title}>
        {tabBar}
        {content}
      </section>
    );
  }
  return (
    <div className="gpn-overlay" onClick={onClose} inert={suspended}>
      <section className={`gpn gpn-${size}`} data-mode={size === "wide" ? "modal" : mode} role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <span className="gpn-icon" aria-hidden>
          {icon}
        </span>
        <header className="gpn-head">
          <h2>{title}</h2>
          {size !== "wide" && <span className="gpn-grabber" aria-hidden />}
          {tabBar}
        </header>
        <button type="button" className="gpn-x" onClick={onClose} aria-label="Đóng">
          ✕
          <kbd className="gpn-keycap" aria-hidden>Esc</kbd>
        </button>
        {content}
      </section>
    </div>
  );
}

function usePanelSound() {
  useEffect(() => {
    playSound("ui_open");
    return () => playSound("ui_close");
  }, []);
}

export function PanelLoading({ label }: { label: string }) {
  return (
    <div role="status" className="gpn-empty">
      {label}
      <div className="gpn-skeleton" aria-hidden>
        {Array.from({ length: 6 }, (_, index) => <span key={index} />)}
      </div>
    </div>
  );
}

/** Hộp thoại xác nhận (Alert, nút cạnh nhau): nút Hủy bên trái, hành động chính bên phải. */
export function AlertDialog({
  title,
  message,
  cancel,
  action,
  destructive,
  embedded = false,
  onCancel,
  onAction,
}: {
  title: string;
  message: string;
  cancel: string;
  action: string;
  destructive?: boolean;
  embedded?: boolean;
  onCancel: () => void;
  onAction: () => void;
}) {
  useEscape(onCancel, !embedded);
  const cancelRef = useRef<HTMLButtonElement>(null);
  useEffect(() => cancelRef.current?.focus(), []);
  const content = (
      <section
        className="lg-alert lg-surface"
        role={embedded ? "group" : "alertdialog"}
        aria-modal={embedded ? undefined : true}
        aria-labelledby="lg-alert-title"
      >
        <h2 id="lg-alert-title">{title}</h2>
        <p>{message}</p>
        <div className="actions">
          <button ref={cancelRef} type="button" onClick={onCancel}>
            {cancel}
          </button>
          <button
            type="button"
            data-role={destructive ? "destructive" : "default"}
            onClick={onAction}
          >
            {action}
          </button>
        </div>
      </section>
  );
  return embedded ? content : <div className="lg-alert-overlay">{content}</div>;
}

/** Ô vật phẩm vuông bo góc dùng chung trong Cửa hàng và Túi đồ: icon to, tên, giá/nhãn phụ, số lượng góc, ổ khoá nếu chưa đủ cấp. */
export function ItemCard({
  icon,
  name,
  sub,
  count,
  owned,
  lockedLevel,
  selected,
  disabled,
  onClick,
}: {
  icon: React.ReactNode;
  name: string;
  sub?: React.ReactNode;
  count?: number;
  owned?: number;
  lockedLevel?: number;
  selected?: boolean;
  disabled?: boolean;
  onClick?: () => void;
}) {
  const cls = [
    "gpn-card",
    selected && "on",
    lockedLevel !== undefined && "locked",
    disabled && "dim",
  ]
    .filter(Boolean)
    .join(" ");
  return (
    <button type="button" className={cls} disabled={disabled} onClick={onClick} aria-pressed={selected}>
      <span className="gpn-card-ic">{icon}</span>
      <span className="gpn-card-name" title={name}>
        {name}
      </span>
      {sub && <span className="gpn-card-sub num">{sub}</span>}
      {owned !== undefined && owned > 0 && (
        <span className="gpn-card-own num" title={`Trong túi: ${owned}`}>
          {owned}
        </span>
      )}
      {count !== undefined && <span className="gpn-card-qty num">×{count}</span>}
      {lockedLevel !== undefined && (
        <span className="gpn-card-lock num">
          <GiPadlock aria-hidden /> Lv {lockedLevel}
        </span>
      )}
    </button>
  );
}

/** Thanh chi tiết ở đáy GamePanel: icon, tên, thông tin/giá, bộ chọn số lượng −/+ (tuỳ chọn) và nút hành động. */
export function DetailBar({
  icon,
  name,
  meta,
  qty,
  maxQty,
  onQty,
  total,
  actionLabel,
  actionDisabled,
  onAction,
  extraAction,
}: {
  icon: React.ReactNode;
  name: string;
  meta?: React.ReactNode;
  qty?: number;
  maxQty?: number | null;
  onQty?: (next: number) => void;
  total?: React.ReactNode;
  actionLabel: string;
  actionDisabled?: boolean;
  onAction: () => void;
  extraAction?: { label: string; disabled?: boolean; onClick: () => void };
}) {
  const [padOpen, setPadOpen] = useState(false);
  const clamp = (n: number) => {
    const clean = Math.max(1, Math.floor(Number.isFinite(n) ? n : 1));
    return maxQty ? Math.min(maxQty, clean) : clean;
  };
  return (
    <div className="gpn-detail">
      <div className="gpn-detail-info">
        <span className="gpn-detail-ic">{icon}</span>
        <div className="gpn-detail-txt">
          <strong>{name}</strong>
          {meta && <div className="num">{meta}</div>}
        </div>
      </div>
      <div className="gpn-detail-act">
        {qty !== undefined && onQty && (
          <div className="gpn-qty-wrap" onKeyDown={(event) => {
            if (padOpen && event.key === "Escape") {
              event.stopPropagation();
              setPadOpen(false);
            }
          }}>
            <div className="gpn-qty" aria-label="Số lượng">
              <button type="button" onClick={() => onQty(clamp(qty - 1))} disabled={qty <= 1} aria-label="Giảm">
                −
              </button>
              <button
                type="button"
                className="gpn-qty-val num"
                onClick={() => setPadOpen((o) => !o)}
                aria-label={`Nhập số lượng (hiện tại ${qty})`}
                aria-expanded={padOpen}
              >
                {qty}
              </button>
              <button
                type="button"
                onClick={() => onQty(clamp(qty + 1))}
                disabled={maxQty !== null && maxQty !== undefined && qty >= maxQty}
                aria-label="Tăng"
              >
                +
              </button>
            </div>
            {maxQty !== null && maxQty !== undefined && maxQty > 1 && (
              <button
                type="button"
                className="gpn-qty-max"
                disabled={qty >= maxQty}
                onClick={() => onQty(maxQty)}
                aria-label={`Chọn tối đa ${maxQty}`}
              >
                MAX
              </button>
            )}
            {padOpen && (
              <NumpadPopover
                value={qty}
                max={maxQty ?? undefined}
                onChange={(next) => onQty(clamp(next))}
                onClose={() => setPadOpen(false)}
              />
            )}
          </div>
        )}
        {total && <span className="gpn-detail-total num">{total}</span>}
        {extraAction && (
          <button type="button" className="gpn-btn alt" disabled={extraAction.disabled} onClick={extraAction.onClick}>
            {extraAction.label}
          </button>
        )}
        <button type="button" className="gpn-btn" disabled={actionDisabled} onClick={onAction}>
          {actionLabel}
        </button>
      </div>
    </div>
  );
}

/** Dùng lớp trên cùng để vùng cuộn của cửa hàng không cắt phím khi xoay máy. */
export function NumpadPopover({
  value,
  max,
  onChange,
  onClose,
}: {
  value: number;
  max?: number;
  onChange: (next: number) => void;
  onClose: () => void;
}) {
  const [buf, setBuf] = useState(String(value));
  const [fresh, setFresh] = useState(true);
  const rootRef = useRef<HTMLDialogElement>(null);

  useLayoutEffect(() => {
    const dialog = rootRef.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  const apply = (raw: string) => {
    const clean = raw.replace(/\D/g, "").slice(0, 5);
    setBuf(clean);
    const num = Number(clean);
    if (Number.isFinite(num) && num >= 1) onChange(max ? Math.min(max, num) : num);
  };

  const push = (d: string) => {
    const next = fresh ? d : `${buf}${d}`;
    setFresh(false);
    apply(next);
  };

  const back = () => {
    setFresh(false);
    apply(buf.slice(0, -1));
  };

  return (
    <dialog
      ref={rootRef}
      className="gpn-numpad"
      onCancel={onClose}
      onClick={(event) => {
        if (event.target !== event.currentTarget) return;
        const { left, right, top, bottom } = event.currentTarget.getBoundingClientRect();
        if (event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom)
          onClose();
      }}
      aria-label="Bàn phím nhập số lượng"
    >
      <div className="gpn-numpad-head">
        <span className="num">{buf || "0"}</span>
        {max ? <small className="num">Tối đa {max}</small> : null}
      </div>
      <div className="gpn-numpad-grid">
        {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((d) => (
          <button key={d} type="button" onClick={() => push(d)}>
            {d}
          </button>
        ))}
        <button type="button" className="alt" onClick={back} aria-label="Xóa một số">
          ⌫
        </button>
        <button type="button" onClick={() => push("0")}>
          0
        </button>
        <button
          type="button"
          className="ok"
          onClick={() => {
            if (!buf || Number(buf) < 1) onChange(1);
            onClose();
          }}
        >
          Xong
        </button>
      </div>
    </dialog>
  );
}
