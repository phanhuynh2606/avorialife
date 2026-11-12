"use client";

import React from "react";
import { Modal } from "../../../components/ui/Modal";
import { PlayerData } from "../../../lib/admin-mock-data";

interface PlayerPenaltyModalProps {
  isOpen: boolean;
  onClose: () => void;
  player: PlayerData | null;
  mode: "mute" | "ban" | "unban" | null;
  duration: string;
  onDurationChange: (dur: string) => void;
  reason: string;
  onReasonChange: (r: string) => void;
  onSubmit: (e: React.FormEvent) => void;
}

// Modal kỷ luật người chơi (Mute / Ban / Unban) bắt buộc lý do và thời hạn
export function PlayerPenaltyModal({
  isOpen,
  onClose,
  player,
  mode,
  duration,
  onDurationChange,
  reason,
  onReasonChange,
  onSubmit,
}: PlayerPenaltyModalProps) {
  if (!isOpen || !mode || !player) return null;

  const title =
    mode === "mute"
      ? "Cấm chat người chơi (Mute)"
      : mode === "ban"
      ? "Khóa tài khoản (Ban)"
      : "Mở khóa tài khoản";

  const description = `Người chơi: ${player.name} (${player.id})`;

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={title} description={description}>
      <form onSubmit={onSubmit} style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
        {mode !== "unban" && (
          <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
            <label style={{ fontSize: "13px", fontWeight: 600 }}>Thời hạn kỷ luật:</label>
            <select
              value={duration}
              onChange={(e) => onDurationChange(e.target.value)}
              style={{
                height: "40px",
                border: "1px solid #D3D8D1",
                borderRadius: "8px",
                padding: "0 10px",
                fontSize: "13px",
                backgroundColor: "#FFFFFF",
              }}
            >
              <option value="1 giờ">1 giờ</option>
              <option value="6 giờ">6 giờ</option>
              <option value="24 giờ">24 giờ (1 ngày)</option>
              <option value="7 ngày">7 ngày</option>
              <option value="30 ngày">30 ngày</option>
              <option value="Vĩnh viễn">Vĩnh viễn (Permanent)</option>
            </select>
          </div>
        )}

        <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
          <label style={{ fontSize: "13px", fontWeight: 600 }}>
            Lý do xử lý <span style={{ color: "#B42318" }}>*</span>:
          </label>
          <textarea
            required
            rows={3}
            placeholder="Ghi rõ hành vi vi phạm và ngữ cảnh để lưu vết Audit Log…"
            value={reason}
            onChange={(e) => onReasonChange(e.target.value)}
            style={{
              border: "1px solid #D3D8D1",
              borderRadius: "8px",
              padding: "10px",
              fontSize: "13px",
              resize: "vertical",
            }}
          />
        </div>

        <div style={{ display: "flex", justifyContent: "flex-end", gap: "10px", marginTop: "8px" }}>
          <button
            type="button"
            onClick={onClose}
            style={{
              height: "40px",
              padding: "0 16px",
              border: "1px solid #D3D8D1",
              borderRadius: "8px",
              backgroundColor: "#FFFFFF",
              color: "#59615A",
              fontSize: "13px",
              fontWeight: 600,
              cursor: "pointer",
            }}
          >
            Hủy bỏ
          </button>
          <button
            type="submit"
            style={{
              height: "40px",
              padding: "0 20px",
              borderRadius: "8px",
              border: "none",
              backgroundColor: mode === "ban" ? "#B42318" : mode === "mute" ? "#B45309" : "#1E6B47",
              color: "#FFFFFF",
              fontSize: "13px",
              fontWeight: 600,
              cursor: "pointer",
            }}
          >
            {mode === "ban" ? "Xác nhận Ban" : mode === "mute" ? "Xác nhận Mute" : "Mở khóa"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
