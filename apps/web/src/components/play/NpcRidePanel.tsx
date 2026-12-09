"use client";

import { useState } from "react";
import {
  RIDE_DESTINATION,
  RIDE_MODE,
  RIDE_PHASE,
  type RideDestination,
  type RideMode,
  type RideQuote,
  type RideState,
} from "@avoria/contracts";
import { CITY_MAP_POIS, formatDistance } from "@avoria/game-config";
import type { createRealtimeClient } from "../../lib/realtime";

type RideClient = Pick<
  ReturnType<typeof createRealtimeClient>,
  "rideQuote" | "rideBook" | "rideCancel"
>;
const formatXu = (xu: number) => `${xu.toLocaleString("vi-VN")} Xu`;

export function NpcRideStatus({
  ride,
  client,
}: {
  ride: RideState;
  client: RideClient | null;
}) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();
  return (
    <div className="gpn-section">
      <p role="status">
        {ride.phase === RIDE_PHASE.PICKUP
          ? "Crab đang tới đón bạn…"
          : "Crab đang đưa bạn tới nơi…"}
      </p>
      <button
        type="button"
        className="gpn-btn sm danger"
        disabled={!client || pending}
        onClick={async () => {
          if (!client) return;
          setPending(true);
          const result = await client.rideCancel(ride.id);
          if (!result.ok) setError(result.error);
          setPending(false);
        }}
      >
        Hủy chuyến
      </button>
      {error && (
        <p className="gpn-err" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

export function NpcRidePanel({
  client,
  ride,
  mapDestination,
  onPickMap,
  onBooked,
  blocked,
}: {
  client: RideClient | null;
  ride: RideState | null;
  mapDestination: RideDestination | null;
  onPickMap(): void;
  onBooked(): void;
  blocked?: string;
}) {
  const [choice, setChoice] = useState<string>(
    mapDestination ? RIDE_DESTINATION.PIN : RIDE_DESTINATION.HOME,
  );
  const [quote, setQuote] = useState<RideQuote>();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();
  if (ride) return <NpcRideStatus ride={ride} client={client} />;
  if (blocked || !client)
    return <p className="gpn-hint">{blocked ?? "Chưa kết nối khu phố."}</p>;
  const destination: RideDestination | null =
    choice === RIDE_DESTINATION.PIN
      ? mapDestination
      : choice === RIDE_DESTINATION.HOME
        ? { kind: RIDE_DESTINATION.HOME }
        : { kind: RIDE_DESTINATION.POI, code: choice };
  const book = async (mode: RideMode) => {
    if (!quote) return;
    setPending(true);
    setError(undefined);
    const result = await client.rideBook(quote.id, mode);
    setPending(false);
    if (result.ok) onBooked();
    else {
      setQuote(undefined);
      setError(result.error);
    }
  };
  return (
    <div className="gpn-section">
      <label className="gpn-row-wrap">
        Điểm đến
        <select
          value={choice}
          disabled={pending}
          onChange={(event) => {
            setChoice(event.target.value);
            setQuote(undefined);
            setError(undefined);
          }}
        >
          <option value={RIDE_DESTINATION.HOME}>Nhà Vườn</option>
          {mapDestination && (
            <option value={RIDE_DESTINATION.PIN}>
              {mapDestination.kind === RIDE_DESTINATION.POI
                ? (CITY_MAP_POIS.find((poi) => poi.code === mapDestination.code)
                    ?.name ?? "Ghim bản đồ")
                : "Ghim bản đồ"}
            </option>
          )}
          {CITY_MAP_POIS.map((poi) => (
            <option key={poi.code} value={poi.code}>
              {poi.name}
            </option>
          ))}
        </select>
      </label>
      <div className="gpn-row-wrap">
        <button
          type="button"
          className="gpn-btn sm alt"
          disabled={pending}
          onClick={onPickMap}
        >
          Chọn trên bản đồ
        </button>
        <button
          type="button"
          className="gpn-btn sm"
          disabled={pending || !destination}
          onClick={async () => {
            if (!destination) return;
            setPending(true);
            setError(undefined);
            setQuote(undefined);
            const result = await client.rideQuote(destination);
            setPending(false);
            if (result.ok) setQuote(result.value);
            else setError(result.error);
          }}
        >
          Xem cước
        </button>
      </div>
      {quote && (
        <>
          <p role="status">
            {formatDistance(quote.meters)}
            {quote.pickupSeconds !== null
              ? ` · Đón sau khoảng ${quote.pickupSeconds} giây`
              : " · Chưa có xe tới đón"}
            {quote.freeRemaining > 0 &&
              ` · Còn ${quote.freeRemaining} lượt miễn phí hôm nay`}
          </p>
          <div className="gpn-row-wrap">
            <button
              type="button"
              className="gpn-btn sm"
              disabled={pending || quote.pickupSeconds === null}
              onClick={() => void book(RIDE_MODE.DRIVER)}
            >
              {quote.driverXu === 0
                ? "Gọi xe miễn phí"
                : `Gọi xe · ${formatXu(quote.driverXu)}`}
            </button>
            <button
              type="button"
              className="gpn-btn sm alt"
              disabled={pending}
              onClick={() => void book(RIDE_MODE.INSTANT)}
            >
              Tới nơi ngay · {formatXu(quote.instantXu)}
            </button>
          </div>
        </>
      )}
      {error && (
        <p className="gpn-err" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
