"use client";

import { useState } from "react";
import type { ChatMessageEvent } from "@avoria/contracts";
import { api, ApiError } from "../../lib/api";
import { Sheet } from "../ui";

const DEFAULT_REASON = "Quấy rối / ngôn từ không phù hợp";

/** Báo cáo 1 tin nhắn chat phố cho quản trị viên (server có thể tự tạm khoá chat người bị báo). */
export function ChatReportSheet({ msg, onClose, onToast }: { msg: ChatMessageEvent; onClose(): void; onToast(msg: string): void }) {
  const [reason, setReason] = useState(DEFAULT_REASON);
  const [busy, setBusy] = useState(false);

  async function send() {
    setBusy(true);
    try {
      const res = await api<{ autoMuted?: boolean }>("v1/chat/reports", {
        method: "POST",
        body: JSON.stringify({ targetId: msg.senderId, chatLogId: msg.id, reason: reason.trim() }),
      });
      onClose();
      onToast(res.autoMuted ? "✓ Đã báo cáo (người chơi đã bị tạm khóa chat 10 phút)" : "✓ Đã gửi báo cáo tới quản trị viên");
    } catch (err) {
      onToast(err instanceof ApiError ? err.message : "Không gửi được báo cáo");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet title={`Báo cáo ${msg.senderName}`} onClose={onClose}>
      <div style={{ display: "grid", gap: 10 }}>
        <div className="gpn-fcard" style={{ padding: "8px 10px" }}>
          <small>Nội dung tin nhắn:</small>
          <div style={{ marginTop: 4, overflowWrap: "anywhere" }}>{msg.message}</div>
        </div>
        <label style={{ display: "grid", gap: 4, fontSize: 13 }}>
          <span>Lý do báo cáo</span>
          <input value={reason} maxLength={300} onChange={(e) => setReason(e.target.value)} />
        </label>
        <button type="button" className="gpn-btn danger" disabled={busy || reason.trim().length < 3} onClick={send}>
          {busy ? "Đang gửi…" : "Gửi báo cáo"}
        </button>
      </div>
    </Sheet>
  );
}
