"use client";

import { useCallback, useEffect, useState } from "react";
import {
  ApiRoutes,
  type ShipperParcelBoard,
  type ShipperParcelQuote,
  type ShipperParcelView,
} from "@avoria/contracts";
import { formatDistance } from "@avoria/game-config";
import { usePanelAction } from "../../hooks/use-panel-action";
import { api } from "../../lib/api";
import { AlertDialog } from "../ui";

const { BASE, PARCELS, PARCEL_QUOTE, PARCEL_CANCEL } = ApiRoutes.SHIPPER;
const money = (xu: number) => xu.toLocaleString("vi-VN");

export function ShipperParcelPanel({
  inCity,
  onChanged,
}: {
  inCity: boolean;
  onChanged: () => void;
}) {
  const [board, setBoard] = useState<ShipperParcelBoard>();
  const [itemCode, setItem] = useState("");
  const [recipientId, setRecipient] = useState("");
  const [quote, setQuote] = useState<ShipperParcelQuote>();
  const [cancelledOrder, setCancelledOrder] = useState<ShipperParcelView>();
  const [pricing, setPricing] = useState(false);
  const [loadError, setLoadError] = useState("");
  const load = useCallback(async () => {
    try {
      setBoard(await api<ShipperParcelBoard>(`${BASE}/${PARCELS}`));
      setLoadError("");
    } catch (error) {
      setLoadError(
        error instanceof Error ? error.message : "Không tải được đơn gửi quà.",
      );
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);
  const { busy, error, act } = usePanelAction(load, onChanged);
  const pickedItem = board?.items.find(({ code }) => code === itemCode);
  const friend = board?.friends.find(({ id }) => id === recipientId);
  const locked = busy || pricing || !!quote;
  const request = { itemCode, recipientId };
  async function price() {
    setPricing(true);
    setLoadError("");
    try {
      setQuote(
        await api<ShipperParcelQuote>(`${BASE}/${PARCEL_QUOTE}`, {
          method: "POST",
          body: JSON.stringify(request),
        }),
      );
    } catch (error) {
      setLoadError(
        error instanceof Error ? error.message : "Không xem được cước.",
      );
    } finally {
      setPricing(false);
    }
  }
  const total = quote && quote.fareXu + quote.feeXu;
  return (
    <div className="gpn-qlist">
      {(loadError || error) && (
        <p className="gpn-err" role="alert">
          {loadError || error}
        </p>
      )}
      {!board && !loadError && (
        <p className="gpn-empty">Đang tải đơn gửi quà…</p>
      )}
      {board && !board.eligible && <p>Gửi quà mở ở cấp {board.unlockLevel}.</p>}
      {board?.eligible && (
        <section className="gpn-section">
          {!inCity && <p>Hãy ra ngoài phố để đặt đơn gửi quà.</p>}
          <label className="gpn-row-wrap">
            Món trong túi
            <select
              value={itemCode}
              disabled={locked}
              onChange={(event) => setItem(event.target.value)}
            >
              <option value="">Chọn nông sản hoặc món ăn</option>
              {board.items.map(({ code, name }) => (
                <option key={code} value={code}>
                  {name}
                </option>
              ))}
            </select>
          </label>
          <label className="gpn-row-wrap">
            Người nhận
            <select
              value={recipientId}
              disabled={locked}
              onChange={(event) => setRecipient(event.target.value)}
            >
              <option value="">Chọn bạn bè</option>
              {board.friends.map(({ id, name }) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </select>
          </label>
          <button
            className="gpn-btn"
            type="button"
            disabled={!inCity || !pickedItem || !friend || locked}
            onClick={() => void price()}
          >
            {pricing ? "Đang tính cước…" : "Xem cước"}
          </button>
        </section>
      )}
      {!!board?.sent.length && (
        <section className="gpn-section">
          <h3>Quà đã gửi</h3>
          <button
            className="gpn-btn sm alt"
            type="button"
            disabled={busy}
            onClick={() => void load()}
          >
            Cập nhật
          </button>
          <ul className="gpn-list-clean">
            {board.sent.map((row) => {
              const waiting = row.canCancel;
              return (
                <li key={row.id} className="gpn-fcard">
                  <div className="gpn-finfo">
                    <strong>
                      {row.itemName} gửi {row.recipientName}
                    </strong>
                    <div>
                      {row.cancelled
                        ? "Đã hủy"
                        : row.delivered
                          ? "Đã giao"
                          : waiting
                            ? "Đang tìm Shipper"
                            : "Crab đang giao"}
                    </div>
                  </div>
                  {waiting && (
                    <button
                      className="gpn-btn sm alt"
                      type="button"
                      disabled={busy}
                      onClick={() => setCancelledOrder(row)}
                    >
                      Hủy đơn
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}
      {quote && pickedItem && friend && total !== undefined && (
        <AlertDialog
          embedded
          title="Xác nhận gửi quà"
          message={`Gửi ${pickedItem.name} cho ${friend.name} · ${formatDistance(quote.distanceM)}. Cước ${money(quote.fareXu)} Xu và phí ${money(quote.feeXu)} Xu. Crab thu trước ${money(total)} Xu.`}
          cancel="Quay lại"
          action="Gửi quà"
          onCancel={() => setQuote(undefined)}
          onAction={() => {
            if (!busy)
              void act(`${BASE}/${PARCELS}`, {
                ...request,
                maxTotalXu: total,
              }).then(() => setQuote(undefined));
          }}
        />
      )}
      {cancelledOrder && (
        <AlertDialog
          embedded
          title="Hủy đơn gửi quà?"
          message={`Crab trả lại món và ${money(cancelledOrder.fareXu)} Xu tiền cước. Phí dịch vụ đã thu.`}
          cancel="Giữ đơn"
          action="Hủy đơn"
          destructive
          onCancel={() => setCancelledOrder(undefined)}
          onAction={() => {
            if (!busy)
              void act(
                `${BASE}/${PARCEL_CANCEL.replace(":id", cancelledOrder.id)}`,
                {},
              ).then(() => setCancelledOrder(undefined));
          }}
        />
      )}
    </div>
  );
}
