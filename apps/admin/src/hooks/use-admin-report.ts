"use client";

import { useEffect, useState } from "react";
import { adminApi, AdminApiError } from "../lib/admin-api";

export function useAdminReport<T>(path: string, intervalMs?: number) {
  const [state, setState] = useState<{
    path: string;
    data?: T;
    error?: string;
    denied?: boolean;
  }>();
  useEffect(() => {
    let current = true;
    const load = () =>
      adminApi<T>(path)
        .then((data) => {
          if (current) setState({ path, data });
        })
        .catch((error: unknown) => {
          if (current)
            setState({
              path,
              error:
                error instanceof Error
                  ? error.message
                  : "Không tải được dữ liệu.",
              denied: error instanceof AdminApiError && error.status === 403,
            });
        });
    void load();
    const timer = intervalMs ? setInterval(load, intervalMs) : undefined;
    return () => {
      current = false;
      clearInterval(timer);
    };
  }, [path, intervalMs]);
  return state?.path === path
    ? { ...state, loading: false }
    : { loading: true, data: undefined, error: undefined, denied: false };
}
