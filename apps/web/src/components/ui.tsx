"use client";

// Thành phần Liquid Glass theo bộ Figma iOS 27; kiểu nằm ở globals.css (.lg-*), ở đây chỉ hành vi và trợ năng.
import React, { useEffect, useRef } from "react";

/** Công tắc bật/tắt (Toggle - Switch). */
export function Switch({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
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
}: {
  value: T;
  options: readonly T[];
  onChange: (v: T) => void;
  label: string;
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
          {o}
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
  label,
}: {
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (v: number) => void;
  label: string;
}) {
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
      onChange={(e) => onChange(Number(e.target.value))}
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

// Esc đóng lớp trên cùng; dùng chung cho Sheet và Alert
export function useEscape(onClose: () => void) {
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [onClose]);
}

/** Tấm trượt từ đáy (Sheet, detent Medium): bấm nền mờ hoặc nút ✕ để đóng. */
export function Sheet({
  title,
  onClose,
  trailing,
  children,
}: {
  title: string;
  onClose: () => void;
  trailing?: React.ReactNode;
  children: React.ReactNode;
}) {
  useEscape(onClose);
  return (
    <div className="lg-overlay" onClick={onClose}>
      <section
        className="lg-sheet lg-surface"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="grabber" aria-hidden />
        <header>
          <button
            type="button"
            className="btn btn-icon"
            onClick={onClose}
            aria-label="Đóng"
          >
            ✕
          </button>
          <h2>{title}</h2>
          <div>{trailing}</div>
        </header>
        <div className="body">{children}</div>
      </section>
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
  onCancel,
  onAction,
}: {
  title: string;
  message: string;
  cancel: string;
  action: string;
  destructive?: boolean;
  onCancel: () => void;
  onAction: () => void;
}) {
  useEscape(onCancel);
  const cancelRef = useRef<HTMLButtonElement>(null);
  useEffect(() => cancelRef.current?.focus(), []);
  return (
    <div className="lg-alert-overlay">
      <section
        className="lg-alert lg-surface"
        role="alertdialog"
        aria-modal="true"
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
    </div>
  );
}
