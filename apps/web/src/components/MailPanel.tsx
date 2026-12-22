"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { GiCheckMark, GiEnvelope, GiMailbox, GiPresent } from "./icons";
import { api, ApiError } from "../lib/api";
import { Icon } from "./icons";
import { ItemIcon } from "./ItemIcon";
import { GamePanel } from "./ui";

export type MailItemAttachment = {
  code: string;
  name?: string;
  type?: string;
  quantity: number;
};

export type MailView = {
  id: string;
  kind: string;
  title: string;
  body: string;
  attachments: {
    xu?: number;
    items?: MailItemAttachment[];
  };
  expiresAt: string;
  claimed: boolean;
  createdAt: string;
};

interface MailClaimReceipt {
  id: string;
  xu: number;
  /** Phiếu Giải Trí cũ trong thư được đổi thẳng vào ví (không nằm trong `items`). */
  tickets?: number;
  complete: boolean;
  remaining: MailItemAttachment[];
}

const ticketNote = (tickets: number) => (tickets > 0 ? ` · +${tickets} Phiếu` : "");

// Thư chưa có trạng thái "đã đọc" trên server: lọc theo quà chưa nhận và thư hệ thống/quản trị (cảnh báo, bảo trì)
const MAIL_FILTERS = {
  all: { label: "Tất cả", match: () => true },
  gift: { label: "Có quà", match: (m: MailView) => !m.claimed && hasGift(m) },
  system: { label: "Hệ thống", match: (m: MailView) => m.kind === "SYSTEM" || m.kind === "ADMIN" },
} as const;
type MailFilter = keyof typeof MAIL_FILTERS;

/** Thư hiện theo tab lọc. */
export function filterMail(mails: MailView[], filter: MailFilter): MailView[] {
  return mails.filter(MAIL_FILTERS[filter].match);
}

export function countUnclaimedMail(mails: MailView[] | null): number {
  return mails ? mails.filter((m) => !m.claimed).length : 0;
}

export function applyMailClaims(mails: MailView[], receipts: MailClaimReceipt[]): MailView[] {
  const byId = new Map(receipts.map((receipt) => [receipt.id, receipt]));
  return mails.map((mail) => {
    const receipt = byId.get(mail.id);
    return receipt ? { ...mail, claimed: receipt.complete, attachments: { items: receipt.remaining } } : mail;
  });
}

const KIND_LABELS: Record<string, string> = {
  SYSTEM: "Hệ thống",
  ADMIN: "Quản trị viên",
  GIFTCODE: "Giftcode",
  MARKET: "Chợ Trời",
  GUILD: "Hợp tác xã",
  EVENT: "Sự kiện",
  GIFT: "Quà bạn bè",
  COMEBACK: "Hồi hương",
};

function hasGift(m: MailView): boolean {
  return (m.attachments.xu ?? 0) > 0 || (m.attachments.items?.length ?? 0) > 0;
}

function formatExpiry(expiresAt: string): string {
  const ms = Date.parse(expiresAt) - Date.now();
  if (!Number.isFinite(ms)) return "—";
  if (ms > 365 * 86_400_000) return "Không hết hạn";
  if (ms <= 0) return "Đã hết hạn";
  const days = Math.floor(ms / 86_400_000);
  if (days >= 1) return `Còn ${days} ngày`;
  const hours = Math.max(1, Math.floor(ms / 3_600_000));
  return `Còn ${hours} giờ`;
}

function formatDate(iso: string): string {
  const t = Date.parse(iso);
  return Number.isFinite(t)
    ? new Date(t).toLocaleString("vi-VN", { dateStyle: "short", timeStyle: "short" })
    : "";
}

interface MailPanelProps {
  embedded?: boolean;
  onClose: () => void;
  onChanged: (unclaimedCount: number) => void;
  onBalancePatch?: (deltaGold: number) => void;
  onToast?: (text: string) => void;
  mockData?: MailView[];
}

/** Bảng Hộp thư theo khung GamePanel: thư mới nhất trước, icon quà cho thư đính kèm, xem chi tiết, Nhận & Nhận tất cả, hiển thị hạn. */
export function MailPanel({ embedded = false, onClose, onChanged, onBalancePatch, onToast, mockData }: MailPanelProps) {
  const [mails, setMails] = useState<MailView[]>(() =>
    mockData ? [...mockData].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)) : [],
  );
  const [selectedId, setSelectedId] = useState<string | null>(mockData?.[0]?.id ?? null);
  const [filter, setFilter] = useState<MailFilter>("all");
  const [loading, setLoading] = useState(!mockData);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const busyRef = useRef(false);

  const load = useCallback(async () => {
    if (mockData) return;
    const list = await api<MailView[]>("v1/mail");
    const sorted = [...list].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
    setMails(sorted);
    setSelectedId((prev) => (prev && sorted.some((m) => m.id === prev) ? prev : sorted[0]?.id ?? null));
  }, [mockData]);

  useEffect(() => {
    if (mockData) return;
    setLoading(true);
    load()
      .catch((e) => setError(e instanceof ApiError ? e.message : "Không tải được hộp thư."))
      .finally(() => setLoading(false));
  }, [load, mockData]);

  function applyClaims(receipts: MailClaimReceipt[]) {
    const updated = applyMailClaims(mails, receipts);
    setMails(updated);
    onChanged(countUnclaimedMail(updated));
  }

  async function claimOne(mail: MailView) {
    if (mail.claimed || busyRef.current) return;
    if (mockData) {
      setMails((prev) => prev.map((m) => (m.id === mail.id ? { ...m, claimed: true } : m)));
      if (mail.attachments.xu) onBalancePatch?.(mail.attachments.xu);
      onToast?.(`✓ Đã nhận quà từ thư "${mail.title}"`);
      return;
    }
    busyRef.current = true;
    setBusy(true);
    setError(null);
    try {
      const res = await api<MailClaimReceipt>(`v1/mail/${encodeURIComponent(mail.id)}/claim`, {
        method: "POST",
      });
      if (res.xu > 0) onBalancePatch?.(res.xu);
      applyClaims([res]);
      const note = ticketNote(res.tickets ?? 0);
      onToast?.(
        res.complete
          ? `✓ Đã nhận đính kèm từ thư${note}`
          : `Túi đã đầy một phần — đồ dư vẫn giữ lại trong thư${note}`,
      );
      await load().catch(() => setError("Đã nhận đính kèm nhưng chưa tải lại được hộp thư."));
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Không nhận được đính kèm.");
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  async function claimAll() {
    const unclaimed = countUnclaimedMail(mails);
    if (unclaimed === 0 || busyRef.current) return;
    if (mockData) {
      const totalXu = mails.reduce((s, m) => s + (m.claimed ? 0 : m.attachments.xu ?? 0), 0);
      setMails((prev) => prev.map((m) => ({ ...m, claimed: true })));
      if (totalXu > 0) onBalancePatch?.(totalXu);
      onToast?.(`✓ Đã nhận ${unclaimed} thư`);
      return;
    }
    busyRef.current = true;
    setBusy(true);
    setError(null);
    try {
      const res = await api<{ mails: MailClaimReceipt[] }>("v1/mail/claim-all", { method: "POST" });
      const totalXu = res.mails.reduce((s, r) => s + r.xu, 0);
      if (totalXu > 0) onBalancePatch?.(totalXu);
      applyClaims(res.mails);
      const partial = res.mails.some((r) => !r.complete);
      const note = ticketNote(res.mails.reduce((s, r) => s + (r.tickets ?? 0), 0));
      onToast?.(
        partial
          ? `✓ Đã nhận thư — một số món còn nằm lại vì túi đầy${note}`
          : `✓ Đã nhận xong ${res.mails.length} thư${note}`,
      );
      await load().catch(() => setError("Đã nhận thư nhưng chưa tải lại được hộp thư."));
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Không nhận được tất cả thư.");
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  const unclaimedCount = countUnclaimedMail(mails);
  const shown = filterMail(mails, filter);
  const selected = shown.find((m) => m.id === selectedId) ?? shown[0] ?? null;

  return (
    <GamePanel embedded={embedded}
      title={unclaimedCount ? `Hộp thư (${unclaimedCount})` : "Hộp thư"}
      icon={<Icon.mail />}
      onClose={onClose}
      tabs={(Object.keys(MAIL_FILTERS) as MailFilter[]).map((id) => ({
        id,
        label: MAIL_FILTERS[id].label,
        badge: id === "all" ? undefined : filterMail(mails, id).length || undefined,
      }))}
      tab={filter}
      onTab={(id) => setFilter(id as MailFilter)}
      footer={
        mails.length > 0 ? (
          <div className="gpn-obar num">
            <span>
              Chưa nhận: <b>{unclaimedCount}</b> / {mails.length} thư
            </span>
            <button type="button" className="gpn-btn sm" disabled={busy || unclaimedCount === 0} onClick={claimAll}>
              <GiPresent aria-hidden /> Nhận tất cả
            </button>
          </div>
        ) : undefined
      }
    >
      {error && (
        <div className="gpn-err" role="alert">
          {error}
        </div>
      )}
      {loading && <div className="gpn-empty">Đang mở hộp thư…</div>}
      {!loading && mails.length === 0 && (
        <div className="gpn-empty">
          <div style={{ fontSize: 34, marginBottom: 6 }}>
            <GiMailbox aria-hidden />
          </div>
          Hộp thư hiện đang trống.
        </div>
      )}
      {!loading && mails.length > 0 && (
        <div className="gpn-mwrap">
          <div className="gpn-mlist" role="listbox" aria-label="Danh sách thư">
            {shown.length === 0 && <div className="gpn-empty">Không có thư nào trong mục này.</div>}
            {shown.map((m) => {
              const active = selected?.id === m.id;
              const gift = hasGift(m);
              return (
                <button
                  type="button"
                  key={m.id}
                  className={`gpn-mrow${active ? " on" : ""}${m.claimed ? " claimed" : ""}`}
                  onClick={() => setSelectedId(m.id)}
                  aria-selected={active}
                >
                  <span className={`gpn-mic${!m.claimed && gift ? " gift" : ""}`} aria-hidden>
                    {m.claimed ? <GiCheckMark /> : gift ? <GiPresent /> : <GiEnvelope />}
                  </span>
                  <span className="gpn-mmeta">
                    <strong>{m.title}</strong>
                    <small className="num">
                      {KIND_LABELS[m.kind] ?? m.kind} · {formatExpiry(m.expiresAt)}
                    </small>
                  </span>
                </button>
              );
            })}
          </div>

          {selected && (
            <div className="gpn-mdetail">
              <div className="gpn-md-head">
                <div>
                  <span className="gpn-qbadge lock">{KIND_LABELS[selected.kind] ?? selected.kind}</span>
                  <h3>{selected.title}</h3>
                  <div className="gpn-md-time num">
                    Gửi: {formatDate(selected.createdAt)} · Hạn: {formatExpiry(selected.expiresAt)}
                  </div>
                </div>
              </div>
              <p className="gpn-md-body">{selected.body || "Không có nội dung kèm theo."}</p>
              {hasGift(selected) && (
                <div className="gpn-md-att">
                  <div className="gpn-hint">Đính kèm trong thư:</div>
                  <div className="gpn-qrewards">
                    {(selected.attachments.xu ?? 0) > 0 && (
                      <span className="gpn-rw coin num">
                        <Icon.coin /> +{(selected.attachments.xu ?? 0).toLocaleString("vi-VN")} Xu
                      </span>
                    )}
                    {selected.attachments.items?.map((it) => (
                      <span key={it.code} className="gpn-rw item num">
                        <ItemIcon code={it.code} type={it.type} size={18} />
                        {it.name ?? it.code} ×{it.quantity}
                      </span>
                    ))}
                  </div>
                </div>
              )}
              <div className="gpn-md-act">
                {selected.claimed ? (
                  <span className="gpn-qbadge claimed">
                    <GiCheckMark aria-hidden /> Đã nhận
                  </span>
                ) : (
                  <button type="button" className="gpn-btn" disabled={busy} onClick={() => claimOne(selected)}>
                    <GiPresent aria-hidden /> Nhận
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </GamePanel>
  );
}
