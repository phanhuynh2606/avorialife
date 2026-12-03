import { useCallback, useEffect, useRef, useState } from "react";

/**
 * Một tài khoản chỉ chơi ở 1 tab: tab mở sau "nhận quyền", tab cũ bị khoá lại để không ghi đè state lẫn nhau.
 * Server vẫn đá socket cũ (SESSION_REPLACED) cho trường hợp khác máy/khác trình duyệt.
 */
export function useSingleTab() {
  const [inactive, setInactive] = useState(false);
  const channel = useRef<BroadcastChannel | null>(null);
  useEffect(() => {
    if (typeof BroadcastChannel === "undefined") return;
    const c = new BroadcastChannel("avoria-play");
    channel.current = c;
    c.onmessage = (e) => {
      if (e.data === "claim") setInactive(true);
    };
    c.postMessage("claim");
    return () => c.close();
  }, []);
  // Tải lại để lấy state mới nhất mà tab kia vừa ghi
  const takeOver = useCallback(() => {
    channel.current?.postMessage("claim");
    window.location.reload();
  }, []);
  return { inactive, takeOver };
}
