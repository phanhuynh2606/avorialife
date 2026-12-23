"use client";

import { useEffect, useState } from "react";
import { ApiRoutes } from "@avoria/contracts";
import { api, ApiError } from "../../lib/api";
import type { createRealtimeClient } from "../../lib/realtime";
import { MinigameInvitePicker } from "../minigame/MinigameInvite";
import { Icon } from "../icons";
import { AlertDialog, Sheet } from "../ui";
import type { FriendsData, VisitFarmData } from "../FriendsPanel";

export type PlayerCardTarget = { playerId: string; username: string; guildTag?: string | null; spouse?: string | null };

type Relation = "friend" | "incoming" | "outgoing" | "none";

interface PlayerCardSheetProps {
  canInviteConvoy?: boolean;
  canInvitePassenger?: boolean;
  target: PlayerCardTarget;
  rt: ReturnType<typeof createRealtimeClient> | null;
  onClose(): void;
  onToast(msg: string): void;
  onVisit(farm: VisitFarmData): void;
}

/** Bấm người chơi ngoài phố để xem thẻ và mở các tương tác trực tiếp. */
export function PlayerCardSheet({ canInviteConvoy, canInvitePassenger, target, rt, onClose, onToast, onVisit }: PlayerCardSheetProps) {
  const [relation, setRelation] = useState<Relation | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmBlock, setConfirmBlock] = useState(false);

  useEffect(() => {
    let alive = true;
    api<FriendsData>("v1/friends")
      .then((d) => {
        if (!alive) return;
        const has = (list: FriendsData["friends"]) => list.some((p) => p.id === target.playerId);
        setRelation(has(d.friends) ? "friend" : has(d.incoming) ? "incoming" : has(d.outgoing) ? "outgoing" : "none");
      })
      .catch(() => alive && setRelation("none"));
    return () => { alive = false; };
  }, [target.playerId]);

  async function run(work: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    try {
      await work();
    } catch (err) {
      onToast(err instanceof ApiError ? err.message : "Không thực hiện được, thử lại sau");
    } finally {
      setBusy(false);
    }
  }

  const addFriend = () => run(async () => {
    const res = await api<{ state: "PENDING" | "ACCEPTED" }>("v1/friends/request", {
      method: "POST",
      body: JSON.stringify({ username: target.username }),
    });
    setRelation(res.state === "ACCEPTED" ? "friend" : "outgoing");
    onToast(res.state === "ACCEPTED" ? `✓ Đã kết bạn với @${target.username}` : `✓ Đã gửi lời mời tới @${target.username}`);
  });
  const accept = () => run(async () => {
    await api("v1/friends/respond", { method: "POST", body: JSON.stringify({ playerId: target.playerId, accept: true }) });
    setRelation("friend");
    onToast(`✓ Đã kết bạn với @${target.username}`);
  });
  const visit = () => run(async () => {
    onVisit(await api<VisitFarmData>(`v1/farms/${encodeURIComponent(target.username)}`));
    onClose();
  });
  const block = () => run(async () => {
    await api(ApiRoutes.SOCIAL.BLOCKS, { method: "POST", body: JSON.stringify({ username: target.username }) });
    onToast(`✓ Đã chặn @${target.username}`);
    onClose();
  });

  return (
    <Sheet title={`@${target.username}`} icon={<Icon.friends />} onClose={onClose}>
      <div style={{ display: "grid", gap: 10 }}>
        {(target.guildTag || target.spouse) && (
          <div className="gpn-section" style={{ padding: "10px 12px", overflowWrap: "anywhere" }}>
            {target.guildTag && <div>Bang hội: <b style={{ color: "#ffd45a" }}>[{target.guildTag}]</b></div>}
            {target.spouse && <div>Phu thê cùng {target.spouse}</div>}
          </div>
        )}
        {relation === null && <p className="gpn-empty">Đang tải…</p>}
        {relation === "friend" && <p className="gpn-hint">✓ Hai bạn đã là bạn bè</p>}
        {relation === "outgoing" && <p className="gpn-hint">Đã gửi lời mời kết bạn, chờ người ấy đồng ý</p>}
        {relation === "none" && (
          <button type="button" className="gpn-btn" disabled={busy} onClick={addFriend}>Kết bạn</button>
        )}
        {relation === "incoming" && (
          <button type="button" className="gpn-btn" disabled={busy} onClick={accept}>Đồng ý kết bạn</button>
        )}
        <button type="button" className="gpn-btn alt" disabled={busy} onClick={visit}>Thăm vườn</button>
        {canInviteConvoy && relation === "friend" && rt && <button type="button" className="gpn-btn" onClick={() => {
          rt.inviteConvoy(target.playerId);
          onClose();
        }}>Mời đi theo đoàn</button>}
        {canInvitePassenger && rt && <button type="button" className="gpn-btn" onClick={() => {
          rt.invitePassenger(target.playerId);
          onClose();
        }}>Mời đi cùng xe</button>}
        <MinigameInvitePicker rt={rt} targetId={target.playerId} onToast={onToast} onSent={onClose} />
        <button type="button" className="gpn-btn danger sm" disabled={busy} onClick={() => setConfirmBlock(true)}>Chặn</button>
      </div>
      {confirmBlock && (
        <AlertDialog
          title={`Chặn @${target.username}?`}
          message="Hai bên sẽ không kết bạn, thăm vườn, giúp hay tặng quà cho nhau được nữa."
          cancel="Thôi"
          action="Chặn"
          destructive
          onCancel={() => setConfirmBlock(false)}
          onAction={() => { setConfirmBlock(false); void block(); }}
        />
      )}
    </Sheet>
  );
}
