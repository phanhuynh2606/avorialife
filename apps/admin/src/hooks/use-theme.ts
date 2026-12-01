"use client";

import { useCallback, useEffect, useState } from "react";

export type AdminTheme = "dark" | "light";

const STORAGE_KEY = "avoria_admin_theme";

function applyThemeClass(theme: AdminTheme) {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  root.classList.toggle("dark", theme === "dark");
  root.style.colorScheme = theme;
}

// Đồng bộ trạng thái Dark/Light mode giữa các component và localStorage
export function useAdminTheme() {
  const [theme, setThemeState] = useState<AdminTheme>("dark");

  useEffect(() => {
    const stored =
      typeof window !== "undefined"
        ? (window.localStorage.getItem(STORAGE_KEY) as AdminTheme | null)
        : null;
    const initial: AdminTheme = stored === "light" ? "light" : "dark";
    setThemeState(initial);
    applyThemeClass(initial);

    const handleStorage = (event: StorageEvent) => {
      if (event.key !== STORAGE_KEY) return;
      const next: AdminTheme = event.newValue === "light" ? "light" : "dark";
      setThemeState(next);
      applyThemeClass(next);
    };
    const handleCustom = (event: Event) => {
      const next = (event as CustomEvent<AdminTheme>).detail;
      if (next === "dark" || next === "light") {
        setThemeState(next);
        applyThemeClass(next);
      }
    };

    window.addEventListener("storage", handleStorage);
    window.addEventListener("avoria-admin-theme", handleCustom);
    return () => {
      window.removeEventListener("storage", handleStorage);
      window.removeEventListener("avoria-admin-theme", handleCustom);
    };
  }, []);

  const setTheme = useCallback((next: AdminTheme) => {
    setThemeState(next);
    applyThemeClass(next);
    if (typeof window !== "undefined") {
      window.localStorage.setItem(STORAGE_KEY, next);
      window.dispatchEvent(new CustomEvent("avoria-admin-theme", { detail: next }));
    }
  }, []);

  const toggleTheme = useCallback(() => {
    setTheme(theme === "dark" ? "light" : "dark");
  }, [theme, setTheme]);

  return { theme, setTheme, toggleTheme };
}
