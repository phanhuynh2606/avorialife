"use client";

import { useEffect, useRef, useState } from "react";
import styles from "./embedded-browser-banner.module.css";

export function EmbeddedBrowserBanner() {
  const [url, setUrl] = useState("");
  const [copied, setCopied] = useState(false);
  const [manualCopy, setManualCopy] = useState(false);
  const copyInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (/FBAN|FBAV|Instagram|Zalo/i.test(navigator.userAgent)) {
      setUrl(window.location.href);
    }
  }, []);

  useEffect(() => {
    if (manualCopy) copyInput.current?.select();
  }, [manualCopy]);

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setManualCopy(false);
    } catch {
      // Trình duyệt nhúng có thể chặn Clipboard API; cho chọn link để sao chép thủ công.
      setManualCopy(true);
    }
  }

  if (!url) return null;
  return (
    <aside className={styles.banner} aria-label="Trình duyệt nhúng">
      <span>Mở bằng Chrome/Safari để chơi mượt và lưu đăng nhập</span>
      <button type="button" onClick={copyLink}>
        Sao chép link
      </button>
      {copied && <small role="status">Đã sao chép link</small>}
      {manualCopy && (
        <label>
          Nhấn giữ link để sao chép
          <input
            ref={copyInput}
            readOnly
            value={url}
            onFocus={(event) => event.currentTarget.select()}
          />
        </label>
      )}
    </aside>
  );
}
