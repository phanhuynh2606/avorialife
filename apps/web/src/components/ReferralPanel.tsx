"use client";

import {
  ApiRoutes,
  REFERRAL_MILESTONE_STATUS,
  REFERRAL_QUERY_PARAM,
  type ReferralOverview,
} from "@avoria/contracts";
import { useEffect, useState } from "react";
import { api, ApiError } from "../lib/api";

const PATH = ApiRoutes.SOCIAL.REFERRALS;
const MILESTONE_LABELS = {
  [REFERRAL_MILESTONE_STATUS.LOCKED]: "Chưa đạt",
  [REFERRAL_MILESTONE_STATUS.AVAILABLE]: "Đủ điều kiện",
  [REFERRAL_MILESTONE_STATUS.CLAIMED]: "Đã nhận",
};

export function ReferralPanel({ onChanged }: { onChanged: () => void }) {
  const [overview, setOverview] = useState<ReferralOverview | null>(null);
  const [origin, setOrigin] = useState("");
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function load() {
    setOverview(await api<ReferralOverview>(PATH));
  }

  async function refresh() {
    setBusy(true);
    setError("");
    try {
      await load();
    } catch {
      setError("Chưa tải được danh sách mời bạn.");
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    setOrigin(window.location.origin);
    void refresh();
  }, []);

  async function claim(id: string, milestoneLevel: number) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await api(`${PATH}/${id}/claim`, {
        method: "PUT",
        body: JSON.stringify({ milestoneLevel }),
      });
      onChanged();
      setNotice("Đã nhận thưởng mời bạn.");
      await load();
    } catch (e) {
      setError(
        e instanceof ApiError
          ? e.message
          : "Hãy cập nhật để kiểm tra phần thưởng.",
      );
    } finally {
      setBusy(false);
    }
  }

  const link =
    overview && origin
      ? `${origin}/register?${new URLSearchParams({ [REFERRAL_QUERY_PARAM]: overview.code })}`
      : "";
  const reward = overview?.reward;
  const remaining = reward
    ? Math.max(0, reward.dailyLimit - reward.claimedToday)
    : 0;

  return (
    <div className="gpn-qlist">
      {error && (
        <div className="gpn-err" role="alert">
          {error}
        </div>
      )}
      {notice && (
        <p className="gpn-hint" role="status">
          {notice}
        </p>
      )}
      {overview && (
        <>
          <div className="gpn-section">
            <h3>Mã mời của bạn · {overview.code}</h3>
            <div className="gpn-gc-form">
              <input
                aria-label="Liên kết đăng ký"
                value={link}
                readOnly
                onFocus={(e) => e.currentTarget.select()}
              />
              <button
                type="button"
                className="gpn-btn sm alt"
                disabled={!link}
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(link);
                    setNotice("Đã sao chép liên kết mời.");
                  } catch {
                    setNotice("Chọn ô liên kết để sao chép thủ công.");
                  }
                }}
              >
                Sao chép liên kết
              </button>
            </div>
          </div>
          <div className="gpn-section">
            <h3>Thưởng mời bạn</h3>
            {reward ? (
              <>
                <p>
                  Hôm nay còn {remaining}/{reward.dailyLimit} lượt (giờ Việt
                  Nam).
                </p>
                {remaining === 0 && (
                  <p>Bạn có thể nhận các lượt còn chờ từ ngày mai.</p>
                )}
              </>
            ) : (
              <p>
                Thưởng chưa mở. Bạn vẫn có thể mời bạn bè và theo dõi tiến độ.
              </p>
            )}
          </div>
          <h3>Bạn đã mời ({overview.invitees.length})</h3>
          {overview.invitees.length === 0 && (
            <p className="gpn-empty">Chưa có bạn đăng ký qua mã mời.</p>
          )}
          {overview.invitees.map((friend) => (
            <div key={friend.id} className="gpn-fcard">
              <div className="gpn-finfo">
                <strong>{friend.displayName}</strong>
                <small>Cấp {friend.level}</small>
                {friend.milestones.map(
                  ({ level, amount, currencyLabel, status }) => (
                    <div key={level} className="gpn-row-wrap">
                      <small>
                        Cấp {level} · {amount.toLocaleString("vi-VN")}{" "}
                        {currencyLabel} · {MILESTONE_LABELS[status]}
                      </small>
                      {reward &&
                        status === REFERRAL_MILESTONE_STATUS.AVAILABLE && (
                          <button
                            type="button"
                            className="gpn-btn sm"
                            disabled={busy || remaining === 0}
                            onClick={() => void claim(friend.id, level)}
                            aria-label={`Nhận thưởng Cấp ${level} của ${friend.displayName}`}
                          >
                            Nhận thưởng
                          </button>
                        )}
                    </div>
                  ),
                )}
              </div>
            </div>
          ))}
        </>
      )}
      <div className="gpn-row-wrap">
        <button
          type="button"
          className="gpn-btn sm alt"
          disabled={busy}
          onClick={() => void refresh()}
        >
          {busy ? "Đang cập nhật…" : "Cập nhật tiến độ"}
        </button>
      </div>
    </div>
  );
}
