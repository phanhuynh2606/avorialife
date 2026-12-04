"use client";

import { useRef, useState } from "react";
import { api, ApiError } from "../lib/api";
import { playSound } from "@avoria/game-client/audio";

export function usePanelAction(load: () => Promise<void>, onChanged: () => void, onResult?: (result: unknown) => void) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const locked = useRef(false);
  const pending = useRef(new Map<string, string>());
  async function act(path: string, body?: object, method = "POST") {
    if (locked.current) return false;
    locked.current = true;
    setBusy(true);
    setError("");
    const signature = `${method}:${path}:${JSON.stringify(body)}`;
    const key = pending.current.get(signature) ?? crypto.randomUUID();
    pending.current.set(signature, key);
    try {
      const result = await api(path, { method, headers: { "Idempotency-Key": key }, ...(body ? { body: JSON.stringify(body) } : {}) });
      pending.current.delete(signature);
      onResult?.(result);
      return true;
    } catch (e) {
      // Lỗi mạng được api bọc thành ApiError status 0; giữ key để thử lại.
      if (e instanceof ApiError && e.status !== 0) pending.current.delete(signature);
      playSound("ui_error");
      setError(e instanceof Error ? e.message : "Không thực hiện được thao tác.");
      return false;
    } finally {
      try { await load(); } catch { setError("Không tải lại được dữ liệu; hãy thử lại."); }
      onChanged();
      locked.current = false;
      setBusy(false);
    }
  }
  return { busy, error, act };
}
