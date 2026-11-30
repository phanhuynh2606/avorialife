"use client";

import { useCallback, useEffect, useState } from "react";
import { adminApi } from "../lib/admin-api";

export function useOpsList<T>(path: string) {
  const [rows, setRows] = useState<T[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const reload = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      setRows(await adminApi<T[]>(path));
    } catch (error) {
      setError(
        error instanceof Error ? error.message : "Không tải được dữ liệu.",
      );
    } finally {
      setLoading(false);
    }
  }, [path]);

  async function save(action: () => Promise<unknown>) {
    setSaving(true);
    setError("");
    setNotice("");
    try {
      await action();
      setNotice("Đã lưu thay đổi.");
      await reload();
      return true;
    } catch (error) {
      setError(
        error instanceof Error ? error.message : "Không lưu được thay đổi.",
      );
      return false;
    } finally {
      setSaving(false);
    }
  }

  useEffect(() => {
    void reload();
  }, [reload]);
  return { rows, loading, saving, error, notice, reload, save };
}
