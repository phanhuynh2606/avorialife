"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ApiRoutes,
  PET_SPOUSE_CARE,
  STEAL_RESPONSE,
  type FarmHelpQueue,
  type PetsView,
} from "@avoria/contracts";
import { DAY_MS } from "@avoria/game-config";
import { api } from "../lib/api";
import { usePanelAction } from "../hooks/use-panel-action";
import { PET_ROLE } from "@avoria/game-config";
import { ItemIcon } from "./ItemIcon";
import { AlertDialog } from "./ui";
import type { FriendPlayer } from "./FriendsPanel";
import styles from "./FarmSocial.module.css";

interface FarmSocialProps { onChanged: () => void }
interface FarmLog {
  id: string; kind: string; actor: { username: string; displayName: string }; at: string; detail: Record<string, unknown> | null
  /** Đã chọn Tha thứ / Trả đũa hay chưa; `respond` chỉ có khi dòng trộm còn hạn chọn (UPG-06). */
  response?: string | null; respondedAt?: string | null
  respond?: { until: string; forgiveXp: number; retaliateFineMultiplier: number } | null
}
type HelpFriend = FarmHelpQueue["friends"][number];
type HelpTask = HelpFriend["tasks"][number];
type ActResult = { respondedAt?: string; xpGained?: number; retaliateUntil?: string };

const CARE: Record<string, string> = { WATER: "tưới nước", CURE_BUG: "bắt sâu", WEED: "nhổ cỏ" };
const NEED: Record<string, string> = { WATER: "ô cần tưới", CURE_BUG: "ô có sâu", WEED: "ô có cỏ" };
const RESPONSE_TEXT: Record<string, string> = {
  [STEAL_RESPONSE.FORGIVE]: "Đã tha thứ",
  [STEAL_RESPONSE.RETALIATE]: "Đã trả đũa",
};
// Tab Vườn chủ yếu là nhật ký, nên chỉ hiện 5 bạn đầu; người còn lại giúp qua Thăm vườn
const QUICK_HELP_SHOWN = 5;

/** Câu nhật ký cho chủ vườn đọc (thay mã kỹ thuật HELP/STEAL…). */
function logLine({ kind, detail }: FarmLog): { text: string; item?: string } {
  const d = detail ?? {};
  const plot = typeof d.plotIndex === "number" ? ` ô ${d.plotIndex + 1}` : "";
  switch (kind) {
    case "TREE_WILT": return { text: String(d.name) + " đã héo sau khi hái" };
    case "TREE_RESCUE": return { text: "đã cứu " + d.name };
    case "TREE_REVIVE": return { text: "đã tự hồi " + d.name };
    case "VISIT": return { text: "ghé thăm vườn" };
    case "HEART": return { text: "thả tim vườn của bạn" };
    case "HELP":
    case "COUPLE_HELP": return { text: `${CARE[String(d.action)] ?? "chăm"} giúp${plot}` };
    case PET_SPOUSE_CARE.PET: return { text: `vuốt ve ${d.petName ?? "thú cưng"} giúp bạn` };
    case PET_SPOUSE_CARE.FEED: return { text: `cho ${d.petName ?? "thú cưng"} ăn giúp bạn` };
    case "GIFT": return { text: `tặng ${d.quantity ?? ""} món qua Hộp thư`, item: String(d.itemCode ?? "") || undefined };
    case "STEAL": return { text: `vặt trộm ${d.quantity ?? 1}`, item: String(d.itemCode ?? "") || undefined };
    case "STEAL_CAUGHT": {
      const hit = d.retaliated ? ` (trả đũa ×${d.retaliated})` : "";
      return { text: `bị chó canh bắt quả tang, nộp phạt ${d.fine ?? ""} Xu${hit}` };
    }
    default: return { text: "có hoạt động trong vườn" };
  }
}

/** "Còn 2 ô cần tưới, 1 ô có sâu": gom theo việc, không liệt kê từng ô. */
function needSummary(tasks: HelpTask[]) {
  const count = new Map<string, number>();
  for (const t of tasks) count.set(t.action, (count.get(t.action) ?? 0) + 1);
  return `Còn ${[...count].map(([action, n]) => `${n} ${NEED[action]}`).join(", ")}`;
}

/** Tab Vườn trong Bạn bè: nhật ký vườn, chó canh, Giúp nhanh và danh sách người đã chặn. */
export function FarmSocial({ onChanged }: FarmSocialProps) {
  const [pets, setPets] = useState<PetsView | null>(null);
  const [logs, setLogs] = useState<FarmLog[]>([]);
  const [queue, setQueue] = useState<FarmHelpQueue>({ seconds: 8, friends: [] });
  const [blocked, setBlocked] = useState<FriendPlayer[]>([]);
  const [loadError, setLoadError] = useState(false);
  const [notice, setNotice] = useState("");
  const [helping, setHelping] = useState<HelpFriend | null>(null);
  const [confirming, setConfirming] = useState<{ entry: FarmLog; response: string } | null>(null);
  const helpTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  // Kết quả của thao tác vừa bấm, để viết đúng câu báo sau khi act() tải lại xong
  const last = useRef<ActResult | undefined>(undefined);
  const load = useCallback(async () => {
    try {
      const [d, l, q, b] = await Promise.all([
        api<PetsView>(ApiRoutes.PETS),
        api<FarmLog[]>(ApiRoutes.SOCIAL.FARM_LOG),
        api<FarmHelpQueue>(ApiRoutes.SOCIAL.FARM_HELP),
        api<FriendPlayer[]>(ApiRoutes.SOCIAL.BLOCKS),
      ]);
      setPets(d); setLogs(l); setQueue(q); setBlocked(b); setLoadError(false);
    } catch (e) { setLoadError(true); throw e; }
  }, []);
  useEffect(() => { void load().catch(() => undefined); }, [load]);
  // Đóng bảng giữa chừng thì huỷ nhịp Giúp nhanh, không gọi API giúp
  useEffect(() => () => clearTimeout(helpTimer.current), []);
  const { busy, error, act } = usePanelAction(load, onChanged, (result) => { last.current = result as ActResult; });
  const dog = pets?.pets.find((pet) => pet.role === PET_ROLE.GUARD);
  const foodPrice = dog && pets?.config.species[dog.species]?.foodPriceXu;

  // Tha thứ / Trả đũa chọn 1 lần nên hỏi lại trước; server trả 409 nếu đã chọn hoặc quá hạn
  async function respond({ entry, response }: { entry: FarmLog; response: string }) {
    setConfirming(null);
    if (!entry.respond) return;
    const name = entry.actor.displayName;
    setNotice("");
    const ok = await act(`${ApiRoutes.SOCIAL.FARM_LOG}/${entry.id}/respond`, { response });
    const r = last.current;
    if (!ok || !r) return;
    if (response === STEAL_RESPONSE.FORGIVE) setNotice(`✓ Bạn đã tha thứ ${name} · +${r.xpGained ?? 0} EXP`);
    else {
      const days = Math.round((Date.parse(r.retaliateUntil ?? "") - Date.parse(r.respondedAt ?? "")) / DAY_MS);
      setNotice(`✓ Bạn đã trả đũa ${name}: ${days} ngày tới nếu ${name} trộm vườn bạn mà bị chó canh bắt thì nộp phạt ×${entry.respond.retaliateFineMultiplier}`);
    }
  }

  // Giúp nhanh: thanh tiến trình chạy đủ `seconds` ở client rồi mới gọi API giúp sẵn có
  function startHelp(friend: HelpFriend) {
    if (helping) return;
    setNotice("");
    setHelping(friend);
    helpTimer.current = setTimeout(() => void help(friend), queue.seconds * 1000);
  }
  async function help(friend: HelpFriend) {
    const task = friend.tasks[0]!;
    const name = friend.player.displayName;
    setHelping(null);
    const ok = await act(`${ApiRoutes.SOCIAL.FARMS}/${encodeURIComponent(friend.player.username)}/help`, task);
    if (ok) setNotice(`✓ Đã ${CARE[task.action]} giúp ${name} · +${last.current?.xpGained ?? 0} EXP`);
  }

  const confirmDialog = confirming && (() => {
    const { entry, response } = confirming;
    const name = entry.actor.displayName;
    const forgive = response === STEAL_RESPONSE.FORGIVE;
    return <AlertDialog
      title={forgive ? `Tha thứ ${name}?` : `Trả đũa ${name}?`}
      message={forgive
        ? `Bạn nhận thêm ${entry.respond!.forgiveXp} EXP và ${name} nhận được thư báo. Chỉ chọn được 1 lần.`
        : `Nếu ${name} lại trộm vườn bạn mà bị chó canh bắt thì tiền phạt ×${entry.respond!.retaliateFineMultiplier}. Chỉ chọn được 1 lần.`}
      cancel="Thôi"
      action={forgive ? "Tha thứ" : "Trả đũa"}
      destructive={!forgive}
      onCancel={() => setConfirming(null)}
      onAction={() => void respond(confirming)}
    />;
  })();
  return <div className="gpn-qlist">
    {loadError && <div className="gpn-err">Không tải được dữ liệu vườn. <button className="gpn-btn sm" onClick={() => void load().catch(() => undefined)}>Thử lại</button></div>}
    {error && <div className="gpn-err">{error}</div>}
    {notice && <div className="gpn-hint" role="status">{notice}</div>}
    {dog && <div className="gpn-fcard"><div className="gpn-finfo"><strong>{dog.name} · Chó canh bậc {dog.tier}</strong></div><button className="gpn-btn sm" disabled={busy} onClick={() => void act(`${ApiRoutes.PETS}/${dog.id}/feed`, {})}>Cho ăn ({foodPrice} Xu)</button></div>}
    {queue.friends.length > 0 && <>
      <strong className="gpn-label">Giúp nhanh</strong>
      {queue.friends.slice(0, QUICK_HELP_SHOWN).map((friend) => {
        const task = friend.tasks[0]!;
        return <div className="gpn-fcard" key={friend.player.id}>
          <div className="gpn-finfo">
            <strong>{friend.player.displayName}</strong>
            <small>{needSummary(friend.tasks)}</small>
          </div>
          <div className="gpn-factions">
            <button className="gpn-btn sm" disabled={busy || !!helping} title={`Giúp ${CARE[task.action]} ô ${task.plotIndex + 1}`}
              onClick={() => startHelp(friend)}>{helping?.player.id === friend.player.id ? "Đang giúp…" : "Giúp nhanh"}</button>
          </div>
          {helping?.player.id === friend.player.id && <div className={styles.progress} role="progressbar" aria-label="Đang đi giúp" aria-valuemin={0} aria-valuemax={100}>
            <i style={{ animationDuration: `${queue.seconds}s` }} />
          </div>}
        </div>;
      })}
      {queue.friends.length > QUICK_HELP_SHOWN && <div className="gpn-hint">Còn {queue.friends.length - QUICK_HELP_SHOWN} bạn khác cần giúp: bấm Thăm vườn ở tab Bạn bè.</div>}
    </>}
    <strong className="gpn-label">Nhật ký vườn</strong>
    {logs.length ? logs.map((entry) => {
      const line = logLine(entry);
      return <div className="gpn-fcard" key={entry.id}>
        <div className="gpn-finfo">
          <strong>{entry.kind !== "TREE_WILT" && entry.actor.displayName} {line.text} {line.item && <ItemIcon code={line.item} size={18} />}</strong>
          <small>{new Date(entry.at).toLocaleString("vi-VN")}{entry.response ? ` · ${RESPONSE_TEXT[entry.response] ?? "Đã xử lý"}` : ""}</small>
        </div>
        {entry.respond && <div className="gpn-factions">
          <button className="gpn-btn sm" disabled={busy} onClick={() => setConfirming({ entry, response: STEAL_RESPONSE.FORGIVE })}>Tha thứ (+{entry.respond.forgiveXp} EXP)</button>
          <button className="gpn-btn sm alt" disabled={busy} onClick={() => setConfirming({ entry, response: STEAL_RESPONSE.RETALIATE })}>Trả đũa</button>
        </div>}
      </div>;
    }) : <div className="gpn-empty">Chưa có hoạt động.</div>}
    <strong className="gpn-label">Đã chặn</strong>
    {blocked.length ? blocked.map((p) => <div className="gpn-fcard" key={p.id}>
      <div className="gpn-finfo"><strong>{p.displayName}</strong><small className="num">ID: {p.username}</small></div>
      <button className="gpn-btn sm alt" disabled={busy} onClick={() => void act(`${ApiRoutes.SOCIAL.BLOCKS}/${encodeURIComponent(p.id)}`, undefined, "DELETE")}>Bỏ chặn</button>
    </div>) : <div className="gpn-empty">Bạn chưa chặn ai. Muốn chặn thì bấm vào nhân vật ngoài phố → Chặn.</div>}
    {confirmDialog}
  </div>;
}
