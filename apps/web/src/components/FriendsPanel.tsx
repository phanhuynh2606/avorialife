"use client";

import { DEFAULT_GAMEPLAY_CONFIG, MARRIAGE_CONFIG, NPCS, type GameplayConfig } from "@avoria/game-config";
import type { FarmPlotView } from "@avoria/game-client/bridge";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { GiCheckMark, GiFarmer, GiHearts, GiHouse, GiMagnifyingGlass, GiPerson, GiPresent } from "./icons";
import { api, ApiError, idempotentApi } from "../lib/api";
import { playSound } from "@avoria/game-client/audio";
import { Icon } from "./icons";
import { ItemIcon } from "./ItemIcon";
import { GamePanel } from "./ui";
import { FarmSocial } from "./FarmSocial";
import { FriendChat } from "./FriendChat";
import { MarriagePanel } from "./MarriagePanel";
import { ReferralPanel } from "./ReferralPanel";
import type { TreeView } from "./PlotPanel";
import styles from "./FriendsPanel.module.css";

export type FriendPlayer = {
  id: string;
  username: string;
  displayName: string;
  level: number;
  /** Chỉ có ở danh sách bạn: độ thân mật (mốc cầu hôn MARRIAGE_CONFIG.minIntimacy) và đã thả tim hôm nay. */
  intimacy?: number;
  heartedToday?: boolean;
  /** Số tin nhắn riêng chưa đọc. */
  unread?: number;
  /** Tai tiếng (UPG-06): điểm và bậc lấy từ config Published, hiện trên thẻ bạn. */
  notoriety?: number;
  notorietyTier?: { index: number; name: string };
};

export type FriendsData = {
  friends: FriendPlayer[];
  incoming: FriendPlayer[];
  outgoing: FriendPlayer[];
};

export type VisitFarmData = {
  owner: { username: string; displayName: string; level: number };
  houseLevel: number;
  inscription?: string | null;
  canRescueTrees?: boolean;
  canCarePets?: boolean;
  plots: FarmPlotView[];
  trees?: TreeView[];
  steal?: Pick<GameplayConfig["steal"], "unlockLevel" | "energyCost">;
  decor?: { id: string; itemCode: string; x: number; z: number; rot: number }[];
  barns?: import("./BarnPanel").BarnView[];
  pets?: { id: string; name: string; species: string; fedUntil?: string | null; scale?: number; bestie?: boolean; accessory?: string | null }[];
  guardDog?: { id?: string; tier: number; fedUntil: string | null; name: string; species: string; scale?: number; bestie?: boolean; accessory?: string | null } | null;
};

export type RawCropItem = { code: string; name: string; type?: string; quantity: number };

export function countFriendInvites(d: FriendsData | null): number {
  return d?.incoming.length ?? 0;
}

export const countUnreadMessages = (d: FriendsData | null) =>
  d?.friends.reduce((sum, f) => sum + (f.unread ?? 0), 0) ?? 0;

interface FriendsPanelProps {
  gardenTask?: { filter?: string; progress: number; target: number };
  embedded?: boolean;
  level: number;
  onClose: () => void;
  onVisit: (data: VisitFarmData) => void;
  onMarriageVisit?: (data: VisitFarmData) => void;
  onChanged: () => void;
  onToast?: (text: string) => void;
  mockData?: { friends: FriendsData; rawCrops?: RawCropItem[] };
  /** Bảng Nhật ký vườn ngoài vườn mở thẳng tab Vườn. */
  initialTab?: string;
}

const SOCIAL = DEFAULT_GAMEPLAY_CONFIG.social;

/** Bảng Bạn bè theo khung GamePanel: danh sách bạn (Thăm vườn / Thả tim / Tặng quà), Lời mời & Tìm theo ID. */
export function FriendsPanel({ embedded = false, level, gardenTask, onClose, onVisit, onMarriageVisit, onChanged, onToast, mockData, initialTab = "friends" }: FriendsPanelProps) {
  const neighbor = NPCS.find(npc => npc.code === gardenTask?.filter);
  const [tab, setTab] = useState(initialTab);
  const [data, setData] = useState<FriendsData | null>(mockData?.friends ?? null);
  const [crops, setCrops] = useState<RawCropItem[]>(mockData?.rawCrops ?? []);
  const [searchId, setSearchId] = useState("");
  const [chatWith, setChatWith] = useState<FriendPlayer | null>(null);
  const [giftTarget, setGiftTarget] = useState<FriendPlayer | null>(null);
  const [giftCode, setGiftCode] = useState("");
  const [giftQty, setGiftQty] = useState(1);
  const [hearted, setHearted] = useState<Record<string, boolean>>({});
  // Huỷ kết bạn bấm 2 lần: lần đầu hỏi lại để khỏi mất bạn vì bấm nhầm
  const [confirmUnfriend, setConfirmUnfriend] = useState<string | null>(null);
  const [loading, setLoading] = useState(!mockData);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const busyRef = useRef(false);

  const unlocked = level >= SOCIAL.unlockLevel;

  const load = useCallback(async () => {
    if (mockData) return;
    const [friendsRes, invRes] = await Promise.all([
      api<FriendsData>("v1/friends"),
      api<{ bag: { items: RawCropItem[] } }>("v1/inventory").catch(() => null),
    ]);
    setData(friendsRes);
    if (invRes) {
      setCrops(invRes.bag.items.filter((it) => it.type === "CROP" && it.quantity > 0));
    }
  }, [mockData]);

  useEffect(() => {
    if (mockData) return;
    setLoading(true);
    load()
      .catch((e) => setError(e instanceof ApiError ? e.message : "Không tải được danh sách bạn bè."))
      .finally(() => setLoading(false));
  }, [load, mockData]);

  function openGift(friend: FriendPlayer) {
    if (giftTarget?.id === friend.id) {
      setGiftTarget(null);
      return;
    }
    setGiftTarget(friend);
    setGiftCode(crops[0]?.code ?? "");
    setGiftQty(1);
    setError(null);
  }

  async function withLock(fn: () => Promise<void>) {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Không thực hiện được thao tác.");
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  async function visitFarm(username: string) {
    const clean = username.trim();
    if (!clean) return;
    if (mockData) {
      const target = data?.friends.find((f) => f.username === clean);
      onVisit({
        owner: { username: clean, displayName: target?.displayName ?? clean, level: target?.level ?? 5 },
        houseLevel: 1,
        plots: [],
      });
      onClose();
      return;
    }
    await withLock(async () => {
      const farm = await api<VisitFarmData>(`v1/farms/${encodeURIComponent(clean)}`);
      onVisit(farm);
      onClose();
    });
  }

  async function sendHeart(friend: FriendPlayer) {
    if (mockData) {
      setHearted((p) => ({ ...p, [friend.username]: true }));
      onToast?.(`✓ Đã thả tim vườn ${friend.displayName}`);
      return;
    }
    await withLock(async () => {
      await api(`v1/farms/${encodeURIComponent(friend.username)}/heart`, { method: "POST" });
      playSound("social_heart");
      setHearted((p) => ({ ...p, [friend.username]: true }));
      onToast?.(`✓ Đã thả tim vườn ${friend.displayName} · +${MARRIAGE_CONFIG.intimacy.HEART} thân mật`);
      await load();
      onChanged();
    });
  }

  async function sendGift(e: React.FormEvent) {
    e.preventDefault();
    if (!giftTarget || !giftCode) return;
    const item = crops.find((c) => c.code === giftCode);
    const maxAllowed = Math.min(SOCIAL.giftMaxQuantity, item?.quantity ?? 0);
    const qty = Math.max(1, Math.min(maxAllowed, Math.floor(giftQty)));
    if (!item || qty < 1) {
      setError("Túi không có nông sản thô để tặng.");
      return;
    }
    if (mockData) {
      onToast?.(`✓ Đã gửi ${qty} ${item.name} cho ${giftTarget.displayName}`);
      setGiftTarget(null);
      return;
    }
    await withLock(async () => {
      await idempotentApi("v1/gifts", {
        method: "POST",
        body: JSON.stringify({ username: giftTarget.username, itemCode: giftCode, quantity: qty }),
      });
      onToast?.(`✓ Đã gửi ${qty} ${item.name} vào Hộp thư của ${giftTarget.displayName}`);
      setGiftTarget(null);
      onChanged();
      await load().catch(() => setError("Đã gửi quà, nhưng chưa tải lại được danh sách."));
    });
  }

  async function respondInvite(player: FriendPlayer, accept: boolean) {
    if (mockData) {
      setData((prev) =>
        prev
          ? {
              ...prev,
              incoming: prev.incoming.filter((p) => p.id !== player.id),
              friends: accept ? [...prev.friends, player] : prev.friends,
            }
          : prev,
      );
      onToast?.(accept ? `✓ Đã kết bạn với ${player.displayName}` : `Đã từ chối ${player.displayName}`);
      return;
    }
    await withLock(async () => {
      await api("v1/friends/respond", {
        method: "POST",
        body: JSON.stringify({ playerId: player.id, accept }),
      });
      onToast?.(accept ? `✓ Đã kết bạn với ${player.displayName}` : `Đã từ chối ${player.displayName}`);
      await load();
      onChanged();
    });
  }

  async function sendFriendRequest(username: string) {
    const clean = username.trim();
    if (clean.length < 3) {
      setError("ID người chơi cần ít nhất 3 ký tự.");
      return;
    }
    if (mockData) {
      onToast?.(`✓ Đã gửi lời mời kết bạn tới @${clean}`);
      setSearchId("");
      return;
    }
    await withLock(async () => {
      const res = await api<{ state: "PENDING" | "ACCEPTED" }>("v1/friends/request", {
        method: "POST",
        body: JSON.stringify({ username: clean }),
      });
      onToast?.(res.state === "ACCEPTED" ? `✓ Đã trở thành bạn bè với @${clean}` : `✓ Đã gửi lời mời tới @${clean}`);
      setSearchId("");
      await load();
      onChanged();
    });
  }

  async function unfriend(friend: FriendPlayer) {
    if (confirmUnfriend !== friend.id) {
      setConfirmUnfriend(friend.id);
      return;
    }
    setConfirmUnfriend(null);
    if (mockData) {
      setData((prev) => (prev ? { ...prev, friends: prev.friends.filter((p) => p.id !== friend.id) } : prev));
      return;
    }
    await withLock(async () => {
      await api(`v1/friends/${encodeURIComponent(friend.id)}`, { method: "DELETE" });
      onToast?.(data?.friends.some((f) => f.id === friend.id) ? `Đã xóa ${friend.displayName} khỏi danh sách bạn` : `Đã huỷ lời mời gửi ${friend.displayName}`);
      if (giftTarget?.id === friend.id) setGiftTarget(null);
      await load();
      onChanged();
    });
  }

  const incomingCount = countFriendInvites(data);
  const selectedCrop = crops.find((c) => c.code === giftCode);
  const maxGift = Math.min(SOCIAL.giftMaxQuantity, selectedCrop?.quantity ?? 1);
  const showFriendsStatus = tab !== "marriage" && tab !== "referral";

  return (
    <GamePanel embedded={embedded}
      title="Bạn bè"
      icon={<Icon.friends />}
      onClose={onClose}
      tabs={[
        { id: "friends", label: "Bạn bè", icon: <GiFarmer />, badge: data?.friends.length || undefined },
        { id: "incoming", label: "Lời mời", icon: <GiPerson />, badge: incomingCount || undefined },
        { id: "search", label: "Tìm", icon: <GiMagnifyingGlass /> },
        { id: "farm", label: "Vườn" },
        ...(mockData ? [] : [{ id: "referral", label: "Mời bạn" }]),
        ...(mockData ? [] : [{ id: "marriage", label: "Kết Hôn", icon: <GiHearts /> }]),
      ]}
      tab={tab}
      onTab={(id) => {
        setTab(id);
        setChatWith(null);
        setError(null);
      }}
      footer={showFriendsStatus && !chatWith && (
        <div className="gpn-rules num">
          Giới hạn ngày: {SOCIAL.heartsPerDay} tim (1/vườn) · {SOCIAL.helpsPerDay} giúp ({SOCIAL.helpsPerFarmPerDay}/vườn) ·{" "}
          {SOCIAL.giftSendPerDay} quà gửi (tối đa {SOCIAL.giftMaxQuantity} nông sản thô/lần) · Tối đa {SOCIAL.maxFriends} bạn
        </div>
      )}
    >
      {showFriendsStatus && error && (
        <div className="gpn-err" role="alert">
          {error}
        </div>
      )}
      {showFriendsStatus && !unlocked && (
        <div className="gpn-err">
          Tính năng Bạn bè mở khóa từ Cấp {SOCIAL.unlockLevel} (hiện tại: Cấp {level}).
        </div>
      )}
      {showFriendsStatus && loading && <div className="gpn-empty">Đang tải danh sách bạn bè…</div>}
      {showFriendsStatus && !loading && error && !data && <button className="gpn-btn sm" onClick={() => { setLoading(true); setError(null); void load().catch(() => setError("Không tải được danh sách bạn bè.")).finally(() => setLoading(false)); }}>Thử lại</button>}
      {tab === "referral" && <ReferralPanel onChanged={onChanged} />}
      {tab === "farm" && <FarmSocial onChanged={onChanged} />}
      {tab === "marriage" && <MarriagePanel onChanged={onChanged} onVisit={(farm) => {
        (onMarriageVisit ?? onVisit)(farm);
        onClose();
      }} />}

      {tab === "friends" && chatWith && (
        <FriendChat key={chatWith.id} friend={chatWith} onToast={onToast} onBack={() => {
          setChatWith(null);
          void load().catch(() => setError("Không tải được danh sách bạn bè."));
          onChanged();
        }} />
      )}
      {!loading && tab === "friends" && !chatWith && (
        <div className="gpn-qlist">
          {unlocked && gardenTask && neighbor && (
            <button type="button" className="gpn-btn" disabled={busy} onClick={() => void withLock(async () => {
              await api(`v1/farms/${encodeURIComponent(neighbor.code)}/help`, { method: "POST", body: JSON.stringify({ action: "WATER" }) });
              await onChanged();
              onToast?.(`Đã tưới giúp vườn ${neighbor.name}`);
            })}>
              Tưới giúp vườn {neighbor.name} · {gardenTask.progress}/{gardenTask.target}
            </button>
          )}
          {data?.friends.length ? (
            data.friends.map((f) => (
              <div key={f.id} className="gpn-fcard-wrap">
                <div className="gpn-fcard">
                  <div className="gpn-qic" aria-hidden>
                    <GiFarmer />
                  </div>
                  <div className="gpn-finfo">
                    <div className="gpn-qtitle">
                      <strong>{f.displayName}</strong>
                      <span className="gpn-qbadge lock num">Lv {f.level}</span>
                      {f.notorietyTier && (
                        <span
                          className={`gpn-qbadge ${styles.tier}`}
                          data-tier={f.notorietyTier.index}
                          title={`Tai tiếng: ${f.notoriety ?? 0} điểm`}
                        >
                          {f.notorietyTier.name}
                        </span>
                      )}
                    </div>
                    <small className="num">ID: {f.username}</small>
                    <div
                      className="gpn-qbar gpn-fbond"
                      title={`Thăm vườn +${MARRIAGE_CONFIG.intimacy.VISIT}, thả tim +${MARRIAGE_CONFIG.intimacy.HEART}, giúp vườn +${MARRIAGE_CONFIG.intimacy.HELP}, tặng quà +${MARRIAGE_CONFIG.intimacy.GIFT} · tối đa ${MARRIAGE_CONFIG.intimacyDailyCap}/ngày · đủ ${MARRIAGE_CONFIG.minIntimacy} mở cầu hôn`}
                    >
                      <i style={{ width: `${Math.min(100, ((f.intimacy ?? 0) / MARRIAGE_CONFIG.minIntimacy) * 100)}%` }} />
                      <span className="num">Thân mật {f.intimacy ?? 0}/{MARRIAGE_CONFIG.minIntimacy}</span>
                    </div>
                  </div>
                  <div className="gpn-factions">
                    {!mockData && (
                      <button
                        type="button"
                        className={`gpn-btn sm ${styles.message}`}
                        disabled={busy || !unlocked}
                        onClick={() => setChatWith(f)}
                        aria-label={f.unread ? `Nhắn tin với ${f.displayName}, ${f.unread} tin chưa đọc` : `Nhắn tin với ${f.displayName}`}
                      >
                        <Icon.chat /> Nhắn tin{f.unread ? <b className={styles.unread}>{f.unread}</b> : null}
                      </button>
                    )}
                    <button
                      type="button"
                      className="gpn-btn sm"
                      disabled={busy || !unlocked}
                      onClick={() => visitFarm(f.username)}
                    >
                      <GiHouse aria-hidden /> Thăm vườn
                    </button>
                    <button
                      type="button"
                      className="gpn-btn sm alt"
                      disabled={busy || !unlocked || hearted[f.username] || f.heartedToday}
                      onClick={() => sendHeart(f)}
                    >
                      <GiHearts aria-hidden /> {hearted[f.username] || f.heartedToday ? "Đã tim" : "Thả tim"}
                    </button>
                    <button
                      type="button"
                      className="gpn-btn sm alt"
                      disabled={busy || !unlocked}
                      onClick={() => openGift(f)}
                    >
                      <GiPresent aria-hidden /> Tặng quà
                    </button>
                    <button
                      type="button"
                      className="gpn-btn sm danger"
                      disabled={busy}
                      onClick={() => unfriend(f)}
                      title="Hủy kết bạn"
                      aria-label={`Hủy kết bạn với ${f.displayName}`}
                    >
                      {confirmUnfriend === f.id ? "Chắc chắn huỷ?" : "×"}
                    </button>
                  </div>
                </div>
                {giftTarget?.id === f.id && (
                  <form className="gpn-giftbox" onSubmit={sendGift}>
                    {crops.length ? (
                      <>
                        <div className="gpn-gift-crops">
                          {crops.map((c) => (
                            <button
                              type="button"
                              key={c.code}
                              className={`gpn-gift-chip${giftCode === c.code ? " on" : ""}`}
                              onClick={() => {
                                setGiftCode(c.code);
                                setGiftQty((q) => Math.min(q, Math.min(SOCIAL.giftMaxQuantity, c.quantity)));
                              }}
                            >
                              <ItemIcon code={c.code} type="CROP" size={24} />
                              <span>{c.name}</span>
                              <b className="num">×{c.quantity}</b>
                            </button>
                          ))}
                        </div>
                        <div className="gpn-gift-send">
                          <label className="num">
                            Số lượng (1–{maxGift}):
                            <input
                              type="number"
                              min={1}
                              max={maxGift}
                              value={giftQty}
                              onChange={(e) => setGiftQty(Math.max(1, Math.min(maxGift, Number(e.target.value) || 1)))}
                            />
                          </label>
                          <button type="submit" className="gpn-btn sm" disabled={busy || !giftCode}>
                            <GiPresent aria-hidden /> Gửi vào Hộp thư
                          </button>
                        </div>
                      </>
                    ) : (
                      <span className="gpn-hint">Túi chưa có nông sản thô để tặng (chỉ tặng nông sản thu hoạch).</span>
                    )}
                  </form>
                )}
              </div>
            ))
          ) : (
            <div className="gpn-empty">Chưa có bạn nào. Qua tab Tìm để kết bạn theo ID nhé!</div>
          )}
        </div>
      )}

      {!loading && tab === "incoming" && (
        <div className="gpn-qlist">
          {data?.incoming.length ? (
            data.incoming.map((p) => (
              <div key={p.id} className="gpn-fcard">
                <div className="gpn-qic" aria-hidden>
                  <GiPerson />
                </div>
                <div className="gpn-finfo">
                  <div className="gpn-qtitle">
                    <strong>{p.displayName}</strong>
                    <span className="gpn-qbadge lock num">Lv {p.level}</span>
                  </div>
                  <small className="num">ID: {p.username}</small>
                </div>
                <div className="gpn-factions">
                  <button type="button" className="gpn-btn sm" disabled={busy} onClick={() => respondInvite(p, true)}>
                    <GiCheckMark aria-hidden /> Đồng ý
                  </button>
                  <button type="button" className="gpn-btn sm alt" disabled={busy} onClick={() => respondInvite(p, false)}>
                    Từ chối
                  </button>
                </div>
              </div>
            ))
          ) : (
            <div className="gpn-empty">Không có lời mời kết bạn nào đang chờ.</div>
          )}
          {data?.outgoing.length ? (
            <div className="gpn-outgoing">
              <div className="gpn-hint">Đã gửi lời mời ({data.outgoing.length}):</div>
              <div className="gpn-gc-items">
                {data.outgoing.map((o) => (
                  <span key={o.id} className="gpn-rw num">
                    {o.displayName} ({o.username}){" "}
                    <button type="button" className="gpn-btn sm alt" disabled={busy} onClick={() => unfriend(o)}>
                      {confirmUnfriend === o.id ? "Chắc chắn huỷ?" : "Huỷ lời mời"}
                    </button>
                  </span>
                ))}
              </div>
            </div>
          ) : null}
        </div>
      )}

      {!loading && tab === "search" && (
        <div className="gpn-giftcode">
          <div className="gpn-gc-note">
            Nhập chính xác ID người chơi (<code>username</code> hiển thị dưới tên ở hồ sơ) để kết bạn hoặc ghé thăm vườn.
          </div>
          <form
            className="gpn-gc-form"
            onSubmit={(e) => {
              e.preventDefault();
              void sendFriendRequest(searchId);
            }}
          >
            <input
              type="text"
              value={searchId}
              onChange={(e) => setSearchId(e.target.value)}
              placeholder="Ví dụ: minh_1234"
              maxLength={24}
              aria-label="ID người chơi"
            />
            <button type="submit" className="gpn-btn" disabled={busy || !unlocked || searchId.trim().length < 3}>
              Kết bạn
            </button>
            <button
              type="button"
              className="gpn-btn alt"
              disabled={busy || !unlocked || searchId.trim().length < 3}
              onClick={() => visitFarm(searchId)}
            >
              <GiHouse aria-hidden /> Thăm vườn
            </button>
          </form>
        </div>
      )}
    </GamePanel>
  );
}
