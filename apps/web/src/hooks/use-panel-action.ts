"use client";

import { useRef, useState } from "react";
import { idempotentApi } from "../lib/api";
import { playSound } from "@avoria/game-client/audio";

export function usePanelAction(load: () => Promise<void>, onChanged: () => void, onResult?: (result: unknown, path: string) => void) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const locked = useRef(false);
  async function act(path: string, body?: object, method = "POST") {
    if (locked.current) return false;
    locked.current = true;
    setBusy(true);
    setError("");
    try {
      const result = await idempotentApi(path, { method, ...(body ? { body: JSON.stringify(body) } : {}) });
      onResult?.(result, path);
      return true;
    } catch (e) {
      playSound("ui_error");
      setError(e instanceof Error ? e.message : "Không thực hiện được thao tác.");
      return false;
    } finally {
      try { await load(); } catch {
        // Giữ lý do thao tác thất bại nếu lần tải lại cũng lỗi.
        setError((current) => current || "Không tải lại được dữ liệu; hãy thử lại.");
      }
      onChanged();
      locked.current = false;
      setBusy(false);
    }
  }
  return { busy, error, act };
}
