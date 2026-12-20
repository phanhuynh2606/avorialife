"use client";

import { useCallback, useEffect, useState } from "react";
import { ApiRoutes } from "@avoria/contracts";
import { api, idempotentApi, ApiError } from "../lib/api";

interface TicketShopData {
  tickets: number;
  earnedToday: number;
  dailyCap: number;
  activeTitle: string | null;
  items: {
    code: string;
    name: string;
    priceTickets: number;
    kind: "decor" | "title" | "emote";
    titleCode?: string;
    owned: boolean;
  }[];
  cleanStreet: {
    weekKey: string;
    serverPoints: number;
    myPoints: number;
    goal: number;
    rewardTickets: number;
    claimed: boolean;
    claimable: boolean;
  };
}

/** Quầy Đổi Quà bằng Phiếu Giải Trí tại Khu Trò Chơi Anh Phúc + tiến độ tuần "Phố Sạch". */
export function TicketShopPanel({
  onChanged,
  onToast,
  cleanStreetOnly = false,
}: {
  onChanged(): Promise<void>;
  onToast(msg: string): void;
  cleanStreetOnly?: boolean;
}) {
  const [data, setData] = useState<TicketShopData | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [loadError, setLoadError] = useState(false);

  const load = useCallback(async () => {
    try {
      setData(await api<TicketShopData>("v1/city/ticket-shop"));
      setLoadError(false);
    } catch {
      setLoadError(true);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const redeem = async (code: string) => {
    setBusy(code);
    try {
      const res = await idempotentApi<{ name: string; tickets: number }>("v1/city/ticket-shop/redeem", {
        method: "POST", body: JSON.stringify({ code }),
      });
      onToast(`✓ Đổi thành công: ${res.name} (còn ${res.tickets} Phiếu)`);
      await Promise.all([load(), onChanged()]);
    } catch (e) {
      onToast(e instanceof ApiError ? e.message : "Chưa đổi được quà");
    } finally {
      setBusy(null);
    }
  };

  const claimCleanStreet = async () => {
    setBusy("clean_street");
    try {
      const res = await idempotentApi<{ rewardTickets: number }>("v1/city/clean-street/claim", {
        method: "POST", });
      onToast(`✓ Nhận thưởng Phố Sạch tuần: +${res.rewardTickets} Phiếu`);
      await Promise.all([load(), onChanged()]);
    } catch (e) {
      onToast(e instanceof ApiError ? e.message : "Chưa nhận được thưởng Phố Sạch");
    } finally {
      setBusy(null);
    }
  };

  const setTitle = async (code: string | null) => {
    setBusy("title");
    try {
      await api(ApiRoutes.RETENTION.TITLE_ACTIVE, { method: "POST", body: JSON.stringify({ code }) });
      onToast(code ? "Đã dùng danh hiệu" : "Đã ẩn danh hiệu");
      await Promise.all([load(), onChanged()]);
    } catch (e) {
      onToast(e instanceof ApiError ? e.message : "Chưa cập nhật được danh hiệu");
    } finally {
      setBusy(null);
    }
  };

  if (cleanStreetOnly) {
    const cs = data?.cleanStreet;
    return (
      <section className="gpn-section">
        <h3>Mục tiêu tuần Phố Sạch</h3>
        {cs ? <p>{cs.serverPoints}/{cs.goal} điểm toàn phố · Bạn góp {cs.myPoints} điểm</p>
          : loadError ? <button type="button" className="gpn-btn sm alt" onClick={() => void load()}>Thử tải lại tiến độ Phố Sạch</button>
          : <p>Đang tải tiến độ Phố Sạch…</p>}
      </section>
    );
  }

  if (!data && loadError) return (
    <p role="alert">Không mở được Quầy Đổi Quà.{" "}
      <button type="button" className="gpn-btn sm alt" onClick={() => void load()}>Thử lại</button>
    </p>
  );
  if (!data) return <p>Đang mở Quầy Đổi Quà…</p>;
  const cs = data.cleanStreet;
  return (
    <div className="gpn-qlist">
      <p>
        <b>Quầy Đổi Quà</b> — Đang có <b>{data.tickets}</b> Phiếu Giải Trí (hôm nay nhận {data.earnedToday}/{data.dailyCap} phiếu từ làm thêm &amp; mini-game PvP).
      </p>
      <div className="ticket-cs-box">
        <span>
          <b>Phố Sạch ({cs.weekKey})</b>: {cs.serverPoints}/{cs.goal} điểm toàn phố · Bạn góp: {cs.myPoints}
        </span>
        {cs.claimable ? (
          <button
            type="button"
            className="btn btn-primary"
            disabled={busy !== null}
            onClick={() => void claimCleanStreet()}
          >
            Nhận +{cs.rewardTickets} Phiếu
          </button>
        ) : cs.claimed ? (
          <small>✓ Đã nhận thưởng tuần này</small>
        ) : (
          <small>Đạt {cs.goal} điểm &amp; góp ≥1 ca Dọn rác → +{cs.rewardTickets} Phiếu</small>
        )}
      </div>
      <div className="ticket-shop-list">
        {data.items.map((it) => {
          const disabled = busy !== null || it.owned || data.tickets < it.priceTickets;
          const titleCode = it.owned ? it.titleCode : undefined;
          const active = titleCode !== undefined && data.activeTitle === titleCode;
          return (
            <div key={it.code} className="ticket-shop-row">
              <span>
                <b>{it.name}</b> <small>({it.kind === "decor" ? "Trang trí vườn" : it.kind === "title" ? "Danh hiệu" : "Biểu cảm"})</small>
              </span>
              <button
                type="button"
                className="btn btn-primary"
                disabled={titleCode ? busy !== null : disabled}
                onClick={() => void (titleCode ? setTitle(active ? null : titleCode) : redeem(it.code))}
              >
                {titleCode ? (active ? "Ẩn danh hiệu" : "Dùng danh hiệu") : it.owned ? "Đã có" : `${it.priceTickets} Phiếu`}
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
