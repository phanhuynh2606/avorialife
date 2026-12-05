"use client";

import { useCallback, useEffect, useState } from "react";
import { OPS_CACHE_TTL_SECONDS, OPS_STATUS, OpsStatusSchema, type OpsStatus } from "@avoria/contracts";
import { api } from "../lib/api";

type Announcement = OpsStatus["announcements"][number];
const READ_KEY = "avoria.ops.read";

function loadRead(): Set<string> {
  try {
    return new Set(JSON.parse(localStorage.getItem(READ_KEY) ?? "[]") as string[]);
  } catch {
    return new Set();
  }
}

export function rememberOpsRead(ids: Iterable<string>) {
  try {
    localStorage.setItem(READ_KEY, JSON.stringify([...ids]));
  } catch {
    // Trình duyệt chặn lưu trữ thì vẫn giữ trạng thái đã xem trong phiên hiện tại.
  }
}

/**
 * Thông báo vận hành (Admin tạo) đang hiệu lực. Poll theo TTL cache của API để người đang online
 * thấy trong ≤1 phút mà không cần kênh realtime riêng; "đã đọc" nhớ theo id trên máy.
 */
export function useOpsAnnouncements(enabled: boolean) {
  // undefined = đang tải, null = lỗi
  const [list, setList] = useState<Announcement[] | null>();
  const [read, setRead] = useState<Set<string>>(() => new Set());

  useEffect(() => {
    if (!enabled) return;
    setRead(loadRead());
    let alive = true;
    const load = () =>
      api(OPS_STATUS)
        .then((r) => alive && setList(OpsStatusSchema.parse(r).announcements))
        .catch(() => alive && setList((prev) => (prev === undefined ? null : prev)));
    void load();
    const t = setInterval(load, OPS_CACHE_TTL_SECONDS * 1000);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, [enabled]);

  const markRead = useCallback((ids: string[]) => {
    setRead((prev) => {
      const next = new Set(prev);
      ids.forEach((id) => next.add(id));
      // Chỉ giữ id còn hiệu lực để localStorage không phình mãi; chưa có danh sách (đang tải/lỗi) thì giữ nguyên
      const live = list ? new Set(list.map((a) => a.id)) : null;
      rememberOpsRead(live ? [...next].filter((id) => live.has(id)) : next);
      return next;
    });
  }, [list]);

  const unread = list?.filter((a) => !read.has(a.id)) ?? [];
  return { announcements: list, unread, markRead };
}
