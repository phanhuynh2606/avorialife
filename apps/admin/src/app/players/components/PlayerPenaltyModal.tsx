"use client";

import React from "react";
import {
  Button,
  Label,
  Modal,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Textarea,
} from "../../../components/ui";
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
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={title}
      description={description}
    >
      <form onSubmit={onSubmit} className="flex flex-col gap-4">
        {mode !== "unban" && (
          <div className="flex flex-col gap-1.5">
            <Label>Thời hạn kỷ luật</Label>
            <Select value={duration} onValueChange={onDurationChange}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="1 giờ">1 giờ</SelectItem>
                <SelectItem value="6 giờ">6 giờ</SelectItem>
                <SelectItem value="24 giờ">24 giờ (1 ngày)</SelectItem>
                <SelectItem value="7 ngày">7 ngày</SelectItem>
                <SelectItem value="30 ngày">30 ngày</SelectItem>
                <SelectItem value="Vĩnh viễn">Vĩnh viễn (Permanent)</SelectItem>
              </SelectContent>
            </Select>
          </div>
        )}

        <div className="flex flex-col gap-1.5">
          <Label>
            Lý do xử lý <span className="text-destructive">*</span>
          </Label>
          <Textarea
            required
            rows={3}
            placeholder="Ghi rõ hành vi vi phạm và ngữ cảnh để lưu vết Audit Log…"
            value={reason}
            onChange={(e) => onReasonChange(e.target.value)}
          />
        </div>

        <div className="flex justify-end gap-2.5 pt-2">
          <Button type="button" variant="outline" onClick={onClose}>
            Hủy bỏ
          </Button>
          <Button
            type="submit"
            variant={mode === "ban" ? "destructive" : "default"}
            className={
              mode === "mute"
                ? "bg-amber-600 text-white hover:bg-amber-700"
                : ""
            }
          >
            {mode === "ban"
              ? "Xác nhận Ban"
              : mode === "mute"
                ? "Xác nhận Mute"
                : "Mở khóa"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
