"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { Achievements } from "./Achievements";
import { LuckySpin } from "./LuckySpin";
import { GiStarMedal, GiCalendar, GiCheckMark, GiPlantSeed, GiTicket } from "./icons";
import { api, ApiError } from "../lib/api";
import { Icon } from "./icons";
import { ItemIcon } from "./ItemIcon";
import { GamePanel } from "./ui";

export type LoginRewardDef = {
  xu: number;
  bestSeeds: number;
  items: { code: string; quantity: number }[];
};

export type RetentionData = {
  login: {
    dayIndex: number;
    claimable: boolean;
    rewards: LoginRewardDef[];
  };
};

interface GiftPanelProps {
  embedded?: boolean;
  onClose: () => void;
  onChanged: () => void;
  onBalancePatch?: (deltaGold: number) => void;
  onToast?: (text: string) => void;
  mockData?: RetentionData;
}

type RedeemedInfo = {
  code: string;
  rewards: { xu?: number; items?: { code: string; name?: string; quantity: number }[] };
};

/** Bảng Quà theo khung GamePanel: Điểm danh 7 ngày, Vòng quay, Thành tựu và Đổi Giftcode. */
export function GiftPanel({ embedded = false, onClose, onChanged, onBalancePatch, onToast, mockData }: GiftPanelProps) {
  const [tab, setTab] = useState<"checkin" | "spin" | "achievements" | "giftcode">("checkin");
  const [data, setData] = useState<RetentionData | null>(mockData ?? null);
  const [code, setCode] = useState("");
  const [redeemed, setRedeemed] = useState<RedeemedInfo | null>(null);
  const [loading, setLoading] = useState(!mockData);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const busyRef = useRef(false);

  const load = useCallback(async () => {
    if (mockData) return;
    const res = await api<RetentionData>("v1/retention");
    setData(res);
  }, [mockData]);

  useEffect(() => {
    if (mockData) return;
    setLoading(true);
    load()
      .catch((e) => setError(e instanceof ApiError ? e.message : "Không tải được quà điểm danh."))
      .finally(() => setLoading(false));
  }, [load, mockData]);

  async function claimCheckin() {
    if (!data?.login.claimable || busyRef.current) return;
    if (mockData) {
      const reward = data.login.rewards[data.login.dayIndex];
      const nextIdx = (data.login.dayIndex + 1) % data.login.rewards.length;
      setData({ login: { ...data.login, dayIndex: nextIdx, claimable: false } });
      if (reward?.xu) onBalancePatch?.(reward.xu);
      onToast?.(`✓ Điểm danh Ngày ${data.login.dayIndex + 1}`);
      return;
    }
    busyRef.current = true;
    setBusy(true);
    setError(null);
    try {
      const res = await api<{ day: number; xu: number; items: { name: string; quantity: number }[] }>(
        "v1/login-reward/claim",
        { method: "POST" },
      );
      if (res.xu > 0) onBalancePatch?.(res.xu);
      const nextIdx = res.day % Math.max(1, data.login.rewards.length);
      setData((prev) => (prev ? { login: { ...prev.login, dayIndex: nextIdx, claimable: false } } : prev));
      onToast?.(`✓ Đã nhận quà Ngày ${res.day}`);
      onChanged();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Không nhận được quà hôm nay.");
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  async function redeemGiftcode(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = code.trim();
    if (!trimmed || busyRef.current) return;
    if (mockData) {
      setRedeemed({
        code: trimmed.toUpperCase(),
        rewards: { xu: 200, items: [{ code: "seed_carrot", name: "Hạt Cà Rốt", quantity: 5 }] },
      });
      setCode("");
      onToast?.(`✓ Đã đổi mã ${trimmed.toUpperCase()}`);
      return;
    }
    busyRef.current = true;
    setBusy(true);
    setError(null);
    try {
      const res = await api<RedeemedInfo>("v1/giftcodes/redeem", {
        method: "POST",
        body: JSON.stringify({ code: trimmed }),
      });
      setRedeemed(res);
      setCode("");
      onToast?.(`✓ Đổi mã ${res.code} thành công — quà đã gửi vào Hộp thư`);
      onChanged();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Không đổi được mã quà tặng.");
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  const login = data?.login;
  const totalDays = login?.rewards.length ?? 0;
  const claimedCount = login
    ? login.claimable
      ? login.dayIndex
      : login.dayIndex === 0
        ? totalDays
        : login.dayIndex
    : 0;

  return (
    <GamePanel embedded={embedded}
      title="Quà tặng"
      icon={<Icon.gifts />}
      onClose={onClose}
      tabs={[
        { id: "checkin", label: "Điểm danh", icon: <GiCalendar />, badge: login?.claimable ? 1 : undefined },
        { id: "spin", label: "Vòng quay", icon: <GiStarMedal /> },
        { id: "achievements", label: "Thành tựu", icon: <GiCheckMark /> },
        { id: "giftcode", label: "Giftcode", icon: <GiTicket /> },
      ]}
      tab={tab}
      onTab={(t) => {
        setTab(t as "checkin" | "spin" | "achievements" | "giftcode");
        setError(null);
      }}
      footer={
        tab === "checkin" && login ? (
          <div className="gpn-detail">
            <div className="gpn-foot-hint num">
              Chuỗi tích luỹ: <b>{claimedCount}/{totalDays}</b> ngày · Không đứt chuỗi khi nghỉ ngày
            </div>
            <button
              type="button"
              className="gpn-btn"
              disabled={!login.claimable || busy}
              onClick={() => void claimCheckin()}
            >
              {busy ? "Đang nhận…" : login.claimable ? `Nhận Ngày ${login.dayIndex + 1}` : "Hôm nay đã nhận"}
            </button>
          </div>
        ) : undefined
      }
    >
      {error && (
        <div className="gpn-alert" role="alert">
          {error}
        </div>
      )}

      {tab === "achievements" ? <Achievements onChanged={onChanged} /> : tab === "spin" ? <LuckySpin onChanged={onChanged} /> : tab === "checkin" ? (
        loading ? (
          <div className="gpn-empty">Đang kiểm tra quà điểm danh…</div>
        ) : !login ? (
          <div className="gpn-empty">Chưa có lịch điểm danh.</div>
        ) : (
          <div className="gpn-checkin">
            {login.rewards.map((r, idx) => {
              const isClaimed = idx < claimedCount;
              const isToday = login.claimable && idx === login.dayIndex;
              return (
                <div
                  key={idx}
                  className={`gpn-day${isClaimed ? " done" : ""}${isToday ? " today" : ""}`}
                >
                  <div className="gpn-day-head">
                    <span className="num">Ngày {idx + 1}</span>
                    {isClaimed && (
                      <i className="gpn-day-tick" aria-label="Đã nhận">
                        <GiCheckMark />
                      </i>
                    )}
                    {isToday && <b className="gpn-day-now">Hôm nay</b>}
                  </div>
                  <div className="gpn-day-rewards">
                    {r.xu > 0 && (
                      <span className="gpn-rw num">
                        <Icon.coin /> +{r.xu.toLocaleString("vi-VN")}
                      </span>
                    )}
                    {r.items.map((it) => (
                      <span key={it.code} className="gpn-rw num" title={it.code}>
                        <ItemIcon code={it.code} size={26} /> ×{it.quantity}
                      </span>
                    ))}
                    {r.bestSeeds > 0 && (
                      <span className="gpn-rw num" title="Hạt giống cao nhất đã mở">
                        <GiPlantSeed /> ×{r.bestSeeds} Hạt tốt
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )
      ) : (
        <div className="gpn-giftcode">
          <p className="gpn-gc-note">
            Nhập mã quà tặng để nhận quà vào <b>Hộp thư</b> (túi đầy vẫn không mất quà).
          </p>
          <form className="gpn-gc-form" onSubmit={(e) => void redeemGiftcode(e)}>
            <input
              type="text"
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              placeholder="NHẬP MÃ QUÀ TẶNG…"
              aria-label="Mã quà tặng"
              disabled={busy}
            />
            <button type="submit" className="gpn-btn" disabled={busy || !code.trim()}>
              {busy ? "Đang đổi…" : "Đổi"}
            </button>
          </form>

          {redeemed && (
            <div className="gpn-gc-res" role="status">
              <div className="gpn-gc-title">
                <GiCheckMark /> Đã gửi quà từ mã <b>{redeemed.code}</b> vào Hộp thư:
              </div>
              <div className="gpn-gc-items">
                {redeemed.rewards.xu ? (
                  <span className="gpn-rw num">
                    <Icon.coin /> +{redeemed.rewards.xu.toLocaleString("vi-VN")} Xu
                  </span>
                ) : null}
                {redeemed.rewards.items?.map((it, idx) => (
                  <span key={`${it.code}-${idx}`} className="gpn-rw num">
                    <ItemIcon code={it.code} size={26} /> {it.name ?? it.code} ×{it.quantity}
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </GamePanel>
  );
}
