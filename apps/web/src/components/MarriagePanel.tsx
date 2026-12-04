"use client";

import {
  ApiRoutes,
  MarriageStateSchema,
  type MarriageCommandResult,
  type MarriageState,
} from "@avoria/contracts";
import { barnConfig, DEFAULT_GAMEPLAY_CONFIG } from "@avoria/game-config";
import Image from "next/image";
import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../lib/api";
import type { VisitFarmData } from "./FriendsPanel";
import { AlertDialog } from "./ui";

interface MarriagePanelProps {
  onVisit: (visit: VisitFarmData) => void;
  onChanged: () => void;
}

interface TradeableItem {
  code: string;
  name: string;
  quantity: number;
  isTradeable: boolean;
}

const BASE = ApiRoutes.MARRIAGE.BASE;
const number = new Intl.NumberFormat("vi-VN");

export function MarriagePanel({ onVisit, onChanged }: MarriagePanelProps) {
  const [data, setData] = useState<MarriageState | null>(null);
  const [items, setItems] = useState<TradeableItem[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [inventoryError, setInventoryError] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [partnerId, setPartnerId] = useState("");
  const [ringCode, setRingCode] = useState("");
  const [itemCode, setItemCode] = useState("");
  const [quantity, setQuantity] = useState(1);
  const [withdraw, setWithdraw] = useState<{
    id: string;
    quantity: number;
  } | null>(null);
  const [confirmDivorce, setConfirmDivorce] = useState(false);
  const [useCrops, setUseCrops] = useState(false);
  const inFlight = useRef(false);
  const pending = useRef(new Map<string, string>());
  const loadSequence = useRef(0);
  const load = useCallback(async () => {
    const sequence = ++loadSequence.current;
    const state = MarriageStateSchema.parse(await api(BASE));
    if (sequence !== loadSequence.current) return;
    setData(state);
    const inventory = state.marriage
      ? await api<{ bag: { items: TradeableItem[] } }>(ApiRoutes.INVENTORY.BASE).catch(() => null)
      : null;
    if (sequence !== loadSequence.current) return;
    setInventoryError(!!state.marriage && !inventory);
    const grouped = new Map<string, TradeableItem>();
    for (const item of inventory?.bag.items ?? []) {
      if (!item.isTradeable || item.quantity <= 0) continue;
      const already = grouped.get(item.code);
      grouped.set(item.code, {
        ...item,
        quantity: item.quantity + (already?.quantity ?? 0),
      });
    }
    setItems([...grouped.values()]);
  }, []);

  useEffect(() => {
    function refresh() {
      if (inFlight.current) return;
      void load().catch((e: unknown) =>
        setError(
          e instanceof Error ? e.message : "Không tải được thông tin hôn nhân.",
        ),
      );
    }
    refresh();
    const timer = setInterval(refresh, 15_000);
    return () => clearInterval(timer);
  }, [load]);

  async function run(action: () => Promise<void>) {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await action();
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Không thực hiện được thao tác.",
      );
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  function submit(path: string, input?: object) {
    return run(async () => {
      const body = input && JSON.stringify(input);
      const request = `${path}:${body ?? ""}`;
      const key = pending.current.get(request) ?? crypto.randomUUID();
      pending.current.set(request, key);
      const result = await api<MarriageCommandResult | undefined>(`${BASE}/${path}`, {
        method: "POST",
        body,
        headers: { "Idempotency-Key": key },
      });
      pending.current.delete(request);
      if (result?.proposalExpired)
        setNotice("Lời cầu hôn đã hết hạn, phí nhẫn đã hoàn cho người gửi");
      setWithdraw(null);
      onChanged();
      await load();
    });
  }

  if (!data)
    return (
      <div className="gpn-empty">
        {error ? (
          <>
            <p role="alert">{error}</p>
            <button
              type="button"
              className="gpn-btn sm"
              onClick={() => void run(load)}
            >
              Thử lại
            </button>
          </>
        ) : (
          "Đang tải thông tin hôn nhân…"
        )}
      </div>
    );

  const { marriage, settings } = data;
  const proposals = new Set(data.proposals.map((p) => p.partner.id));
  const canPropose = data.level >= settings.unlockLevel;
  const eligible = data.pairs.filter(
    (p) =>
      p.available &&
      p.level >= settings.unlockLevel &&
      p.intimacy >= settings.minIntimacy &&
      !proposals.has(p.id),
  );
  const selection = items.find((it) => it.code === itemCode);

  return (
    <div className="gpn-qlist" aria-busy={busy}>
      {notice && <p className="gpn-hint" role="status">{notice}</p>}
      {error && (
        <p className="gpn-err" role="alert">
          {error}
        </p>
      )}
      {marriage ? (
        <>
          <section className="gpn-section">
            <h3>
              <Image
                src={`/icons/marriage/${marriage.ringCode}.webp`}
                alt=""
                width={36}
                height={36}
              />
              Phu thê cùng {marriage.partner.displayName}
            </h3>
            <p>
              {settings.rings[marriage.ringCode]?.title} ·{" "}
              {number.format(marriage.intimacy)} điểm tình cảm
            </p>
            <div className="gpn-row-wrap">
              <button
                type="button"
                className="gpn-btn sm"
                disabled={busy}
                onClick={() =>
                  void run(async () => {
                    onVisit(
                      await api<VisitFarmData>(
                        `${ApiRoutes.SOCIAL.FARMS}/${encodeURIComponent(marriage.partner.username)}`,
                      ),
                    );
                  })
                }
              >
                Đến vườn bạn đời
              </button>
            </div>
          </section>
          <section className="gpn-section">
            <h3>
              <Image
                src="/icons/marriage/couple_heart.webp"
                alt=""
                width={32}
                height={32}
              />
              Nhiệm vụ Đôi hôm nay
            </h3>
            <p>
              Mỗi người chăm ít nhất một lượt, tổng cộng {settings.dailyTarget}{" "}
              lượt.
            </p>
            <p>
              Chăm ô đất và đổ máng cho bạn đời{" "}
              {settings.coupleCareEnergy
                ? `tốn ${settings.coupleCareEnergy} Thể lực`
                : "miễn phí Thể lực"}
              .
            </p>
            <progress
              aria-label="Tiến độ Nhiệm vụ Đôi"
              max={settings.dailyTarget}
              value={marriage.daily.mine + marriage.daily.theirs}
            />
            <p>
              Bạn {marriage.daily.mine} · Bạn đời {marriage.daily.theirs}
              {marriage.daily.rewarded ? " · Đã nhận thưởng" : ""}
            </p>
            <p>
              Mỗi người nhận {settings.dailyReward.intimacy} điểm tình cảm,{" "}
              {settings.dailyReward.xu} Xu, {settings.dailyReward.tickets} Phiếu
              Giải Trí và {settings.dailyReward.xp} XP khi hoàn thành.
            </p>
            <p>
              Hạnh Phúc Đôi cộng {settings.coupleXpBonusPct}% XP khi chăm vườn
              cho bạn đời.
            </p>
          </section>
          {marriage.barnTypes.length > 0 && (
            <section className="gpn-section">
              <h3>Cho vật nuôi của bạn đời ăn</h3>
              <label className="gpn-check-row">
                <input
                  type="checkbox"
                  checked={useCrops}
                  onChange={(e) => setUseCrops(e.target.checked)}
                />
                <span>Dùng thêm nông sản từ túi của bạn</span>
              </label>
              <div className="gpn-row-wrap">
                {marriage.barnTypes.map((type) => (
                  <button
                    type="button"
                    className="gpn-btn sm"
                    key={type}
                    disabled={busy}
                    onClick={() => void submit("feed", { type, useCrops })}
                  >
                    Đổ máng ·{" "}
                    {barnConfig(DEFAULT_GAMEPLAY_CONFIG.livestock, type)
                      ?.name ?? type}
                  </button>
                ))}
              </div>
            </section>
          )}
          <section className="gpn-section">
            <h3>
              Rương Tân Hôn · {marriage.chest.length}/
              {settings.sharedChestSlots} ô
            </h3>
            {inventoryError && (
              <p className="gpn-err" role="alert">
                Không tải được túi đồ để gửi vật phẩm vào rương.{" "}
                <button type="button" className="gpn-btn sm" disabled={busy} onClick={() => void run(load)}>
                  Thử lại
                </button>
              </p>
            )}
            <form
              className="gpn-row-wrap"
              onSubmit={(e) => {
                e.preventDefault();
                if (selection)
                  void submit("chest/deposit", {
                    itemCode: selection.code,
                    quantity,
                  });
              }}
            >
              <label>
                Vật phẩm{" "}
                <select
                  value={itemCode}
                  onChange={(e) => {
                    setItemCode(e.target.value);
                    setQuantity(1);
                  }}
                >
                  <option value="">Chọn từ túi</option>
                  {items.map((item) => (
                    <option key={item.code} value={item.code}>
                      {item.name} ×{item.quantity}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Số lượng gửi{" "}
                <input
                  style={{ width: 76 }}
                  type="number"
                  min={1}
                  max={selection?.quantity ?? 1}
                  value={quantity}
                  onChange={(e) => setQuantity(Number(e.target.value))}
                  required
                />
              </label>
              <button className="gpn-btn sm" disabled={busy || !selection}>
                Gửi vào rương
              </button>
            </form>
            {marriage.chest.length === 0 && <p>Rương đang trống.</p>}
            <ul className="gpn-list-clean">
              {marriage.chest.map((slot) => (
                <li key={slot.id} className="gpn-fcard">
                  <div className="gpn-finfo">
                    <strong>
                      {slot.name} ×{slot.quantity}
                    </strong>
                    <small>
                      {slot.depositedBy === marriage.partner.id
                        ? marriage.partner.displayName
                        : "Bạn"}{" "}
                      gửi
                    </small>
                  </div>
                  {withdraw?.id === slot.id ? (
                    <form
                      className="gpn-row-wrap"
                      onSubmit={(e) => {
                        e.preventDefault();
                        void submit("chest/withdraw", {
                          slotId: slot.id,
                          quantity: withdraw.quantity,
                        });
                      }}
                    >
                      <input
                        aria-label="Số lượng lấy"
                        style={{ width: 72 }}
                        type="number"
                        min={1}
                        max={slot.quantity}
                        value={withdraw.quantity}
                        onChange={(e) =>
                          setWithdraw({
                            id: slot.id,
                            quantity: Number(e.target.value),
                          })
                        }
                        required
                      />
                      <button className="gpn-btn sm" disabled={busy}>
                        Xác nhận
                      </button>
                    </form>
                  ) : (
                    <button
                      type="button"
                      className="gpn-btn sm alt"
                      disabled={busy}
                      onClick={() => setWithdraw({ id: slot.id, quantity: 1 })}
                    >
                      Lấy
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </section>
          <div className="gpn-row-wrap">
            <button
              type="button"
              className="gpn-btn sm danger"
              disabled={busy}
              onClick={() => setConfirmDivorce(true)}
            >
              Ly hôn
            </button>
          </div>
          {confirmDivorce && (
            <AlertDialog
              title="Xác nhận ly hôn"
              action="Ly hôn"
              cancel="Quay lại"
              message="Toàn bộ vật phẩm còn lại trong Rương Tân Hôn sẽ được gửi về Hộp thư của người đã gửi."
              destructive
              onCancel={() => setConfirmDivorce(false)}
              onAction={() => {
                setConfirmDivorce(false);
                void submit("divorce");
              }}
            />
          )}
        </>
      ) : (
        <>
          <section className="gpn-section">
            <h3>Điểm thân thiết</h3>
            <p>
              Cả hai cần Cấp {settings.unlockLevel}, là bạn bè và có{" "}
              {settings.minIntimacy} điểm thân thiết.
            </p>
            {!data.pairs.length && (
              <p>Kết bạn để bắt đầu tích điểm thân thiết.</p>
            )}
            <ul className="gpn-list-clean">
              {data.pairs.map((p) => (
                <li key={p.id} className="gpn-fcard">
                  <div className="gpn-finfo">
                    <strong>{p.displayName}</strong>
                    <small className="num">
                      {p.intimacy}/{settings.minIntimacy} điểm thân thiết
                    </small>
                  </div>
                </li>
              ))}
            </ul>
          </section>
          {canPropose && eligible.length > 0 && (
            <form
              className="gpn-section"
              onSubmit={(e) => {
                e.preventDefault();
                if (partnerId && ringCode)
                  void submit("proposals", { partnerId, ringCode });
              }}
            >
              <div className="gpn-row-wrap">
                <label>
                  Cầu hôn{" "}
                  <select
                    value={partnerId}
                    onChange={(e) => setPartnerId(e.target.value)}
                    required
                  >
                    <option value="">Chọn người cầu hôn</option>
                    {eligible.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.displayName}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <fieldset>
                <legend>Chọn nhẫn cưới</legend>
                <div className="gpn-ring-grid">
                  {Object.entries(settings.rings).map(([code, ring]) => (
                    <label key={code} className="gpn-ring-opt">
                      <input
                        type="radio"
                        name="marriage-ring"
                        checked={ringCode === code}
                        onChange={() => setRingCode(code)}
                        required
                      />
                      <Image
                        src={`/icons/marriage/${code}.webp`}
                        alt=""
                        width={36}
                        height={36}
                      />
                      <span>
                        {ring.name} · {number.format(ring.priceXu)} Xu
                      </span>
                    </label>
                  ))}
                </div>
              </fieldset>
              <div className="gpn-row-wrap">
                <button
                  className="gpn-btn sm"
                  disabled={
                    busy || !eligible.some((p) => p.id === partnerId) || !ringCode
                  }
                >
                  Gửi lời cầu hôn
                </button>
              </div>
            </form>
          )}
        </>
      )}
      {data.proposals.map((p) => (
        <section className="gpn-section" key={p.id}>
          <h3>
            {p.incoming ? "Lời cầu hôn từ" : "Đã cầu hôn"}{" "}
            {p.partner.displayName} · {settings.rings[p.ringCode]?.name}
          </h3>
          <p>
            Hết hạn{" "}
            {new Date(p.expiresAt).toLocaleString("vi-VN", {
              timeZone: "Asia/Ho_Chi_Minh",
            })}
          </p>
          {p.accepted && <p>Cả hai đến Công viên rồi bấm Tổ chức lễ cưới.</p>}
          <div className="gpn-row-wrap">
            {!marriage && p.accepted && (
              <button
                className="gpn-btn sm"
                disabled={busy}
                onClick={() => void submit(`proposals/${p.id}/wed`)}
              >
                Tổ chức lễ cưới
              </button>
            )}
            {!marriage && !p.accepted && p.incoming && (
              <button
                className="gpn-btn sm"
                disabled={busy}
                onClick={() => void submit(`proposals/${p.id}/accept`)}
              >
                Nhận lời
              </button>
            )}
            <button
              className="gpn-btn sm alt"
              disabled={busy}
              onClick={() =>
                void submit(
                  `proposals/${p.id}/${p.incoming ? "reject" : "cancel"}`,
                )
              }
            >
              {p.incoming ? "Từ chối" : "Hủy lời cầu hôn"}
            </button>
          </div>
        </section>
      ))}
    </div>
  );
}
