"use client";

import { useEffect, useState } from "react";
import type { AdminLive } from "@avoria/contracts";
import { adminApi } from "./admin-api";

/** Số liệu sống từ admin/v1/live, tự làm mới mỗi 15 giây. */
export function useLive() {
  const [live, setLive] = useState<AdminLive | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let alive = true;
    const load = () =>
      adminApi<AdminLive>("live")
        .then((v) => alive && (setLive(v), setError("")))
        .catch((e) => alive && setError(e instanceof Error ? e.message : "Không tải được"));
    load();
    const id = setInterval(load, 15_000);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, []);
  return { live, error };
}
