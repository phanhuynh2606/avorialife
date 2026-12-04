"use client";

import { useId, useState, type FormEvent } from "react";
import { AdminResetPasswordRequestSchema } from "@avoria/contracts";
import { Button, Label, Modal, Textarea } from "../../../components/ui";
import { adminApi } from "../../../lib/admin-api";

interface PlayerResetPasswordModalProps {
  player: { id: string; name: string };
  onClose: () => void;
}

export function PlayerResetPasswordModal({
  player,
  onClose,
}: PlayerResetPasswordModalProps) {
  const reasonId = useId();
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [tempPassword, setTempPassword] = useState("");
  const [copied, setCopied] = useState(false);
  const [sessionsRevoked, setSessionsRevoked] = useState(true);

  async function resetPassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || tempPassword) return;
    const parsed = AdminResetPasswordRequestSchema.safeParse({ reason });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Lý do không hợp lệ");
      return;
    }
    setError("");
    setBusy(true);
    try {
      const result = await adminApi<{ tempPassword: string; sessionsRevoked: boolean }>(
        `players/${player.id}/reset-password`,
        { body: parsed.data },
      );
      setTempPassword(result.tempPassword);
      setSessionsRevoked(result.sessionsRevoked);
    } catch (error) {
      setError(
        error instanceof Error ? error.message : "Không đặt lại được mật khẩu",
      );
    } finally {
      setBusy(false);
    }
  }

  async function copyPassword() {
    try {
      await navigator.clipboard.writeText(tempPassword);
      setCopied(true);
      setError("");
    } catch {
      setError("Không sao chép được. Hãy chọn và sao chép mật khẩu tạm.");
    }
  }

  return (
    <Modal
      isOpen
      title="Đặt lại mật khẩu"
      description={`Người chơi: ${player.name} (${player.id})`}
      onClose={() => {
        if (!busy) onClose();
      }}
    >
      {tempPassword ? (
        <div className="flex flex-col gap-4">
          <p>Chỉ hiện 1 lần, gửi cho người chơi qua kênh hỗ trợ</p>
          {!sessionsRevoked && (
            <p role="alert" className="text-destructive">
              Mật khẩu đã đổi nhưng chưa đăng xuất được các thiết bị cũ (Redis lỗi). Đặt lại lần nữa sau ít phút để đá phiên cũ.
            </p>
          )}
          <code aria-label="Mật khẩu tạm" className="select-all font-mono">
            {tempPassword}
          </code>
          {error && (
            <p role="alert" className="text-destructive">
              {error}
            </p>
          )}
          <div className="flex flex-wrap justify-end gap-2">
            <Button type="button" variant="outline" onClick={onClose}>
              Đóng
            </Button>
            <Button type="button" onClick={copyPassword}>
              {copied ? "Đã sao chép" : "Sao chép"}
            </Button>
          </div>
        </div>
      ) : (
        <form onSubmit={resetPassword} className="flex flex-col gap-4">
          <p>Thao tác này sẽ đăng xuất người chơi trên mọi thiết bị.</p>
          <Label htmlFor={reasonId}>Lý do đặt lại mật khẩu</Label>
          <Textarea
            id={reasonId}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            required
            minLength={3}
            maxLength={500}
            disabled={busy}
          />
          {error && (
            <p role="alert" className="text-destructive">
              {error}
            </p>
          )}
          <div className="flex flex-wrap justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={onClose}
              disabled={busy}
            >
              Hủy
            </Button>
            <Button type="submit" variant="destructive" disabled={busy}>
              {busy ? "Đang đặt lại…" : "Xác nhận đặt lại"}
            </Button>
          </div>
        </form>
      )}
    </Modal>
  );
}
