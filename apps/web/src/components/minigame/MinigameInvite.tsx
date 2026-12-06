"use client";

import { useEffect, useState } from "react";
import {
  MinigameInviteOptionsAckSchema,
  type MinigameCode,
  type MinigameInvite,
  type MinigameInviteOptions,
} from "@avoria/contracts";
import type { createRealtimeClient } from "../../lib/realtime";

type Realtime = ReturnType<typeof createRealtimeClient>;
const LOCATION_HINT = "Ra công viên hoặc Cung Giải Trí để rủ chơi";
const OPTIONS_REFRESH_MS = 1_500;

interface MinigameInvitePickerProps {
  rt: Realtime | null;
  targetId: string;
  onToast(message: string): void;
  onSent(): void;
}

export function MinigameInvitePicker({
  rt,
  targetId,
  onToast,
  onSent,
}: MinigameInvitePickerProps) {
  const [options, setOptions] = useState<MinigameInviteOptions | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [sending, setSending] = useState(false);
  const games = options?.games ?? [];
  const canInvite = !!options?.venue && games.length > 0;
  const hint = options?.venue
    ? "Chưa có trò hai người đang mở ở đây"
    : LOCATION_HINT;

  async function send(game: MinigameCode) {
    if (!rt || sending) return;
    setSending(true);
    const result = await rt.minigame("MINIGAME_INVITE_SEND", {
      targetId,
      game,
    });
    setSending(false);
    onToast(result.ok ? "Đã gửi lời mời chơi" : result.error);
    if (result.ok) onSent();
  }

  useEffect(() => {
    if (!rt) return;
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    // Làm mới khi thẻ còn mở để nút theo kịp vị trí hai người.
    async function refresh(client: Realtime) {
      const raw = await client.minigame<unknown>("MINIGAME_INVITE_OPTIONS", {
        targetId,
      });
      if (!active) return;
      const parsed = MinigameInviteOptionsAckSchema.safeParse(raw);
      setOptions(parsed.success ? parsed.data : null);
      timer = setTimeout(() => void refresh(client), OPTIONS_REFRESH_MS);
    }
    void refresh(rt);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [rt, targetId]);

  return (
    <>
      <button
        type="button"
        className="gpn-btn alt"
        disabled={!canInvite || sending}
        aria-expanded={canInvite && expanded}
        onClick={() => setExpanded((open) => !open)}
      >
        Rủ chơi
      </button>
      {!canInvite && <p className="gpn-hint">{hint}</p>}
      {canInvite && expanded && (
        <div
          className="gpn-row-wrap"
          role="group"
          aria-label="Chọn trò hai người"
        >
          {games.map(({ code, name }) => (
            <button
              key={code}
              type="button"
              className="gpn-btn sm"
              disabled={sending}
              onClick={() => void send(code)}
            >
              {name}
            </button>
          ))}
        </div>
      )}
    </>
  );
}

interface MinigameInviteHudProps {
  rt: Realtime;
  invite: MinigameInvite;
  onToast(message: string): void;
}

export function MinigameInviteHud({
  rt,
  invite,
  onToast,
}: MinigameInviteHudProps) {
  const [answering, setAnswering] = useState(false);

  async function reply(accept: boolean) {
    if (answering) return;
    setAnswering(true);
    const result = await rt.minigame("MINIGAME_INVITE_REPLY", {
      id: invite.id,
      accept,
    });
    setAnswering(false);
    if (!result.ok) onToast(result.error);
  }

  return (
    <aside className="mg-invite-hud" aria-label="Lời mời chơi">
      <p role="status">
        <strong>@{invite.inviterName}</strong> rủ bạn chơi{" "}
        <strong>{invite.gameName}</strong>.
      </p>
      <div className="gpn-row-wrap">
        <button
          type="button"
          className="gpn-btn sm"
          disabled={answering}
          onClick={() => void reply(true)}
        >
          Đồng ý
        </button>
        <button
          type="button"
          className="gpn-btn sm alt"
          disabled={answering}
          onClick={() => void reply(false)}
        >
          Từ chối
        </button>
      </div>
    </aside>
  );
}
