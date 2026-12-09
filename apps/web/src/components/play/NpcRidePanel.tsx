"use client";

import { useEffect, useState } from "react";
import {
  RIDE_DESTINATION,
  RIDE_MODE,
  RIDE_PHASE,
  type RideDestination,
  type RideMode,
  type RideQuote,
} from "@avoria/contracts";
import { CITY_MAP_POIS, formatDistance } from "@avoria/game-config";
import type { createRealtimeClient } from "../../lib/realtime";
import { GameSelect } from "../GameSelect";
import type { NpcRideView } from "../../hooks/use-city";

type RideClient = Pick<
  ReturnType<typeof createRealtimeClient>,
  "rideQuote" | "rideBook" | "rideCancel"
>;
const formatXu = (xu: number) => `${xu.toLocaleString("vi-VN")} Xu`;

export function NpcRideStatus({
  ride,
  client,
}: {
  ride: NpcRideView;
  client: RideClient | null;
}) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();
  const [now, setNow] = useState(Date.now);
  const waiting = ride.phase === RIDE_PHASE.PICKUP && ride.pickupAt !== undefined;
  useEffect(() => {
    if (!waiting) return;
    const timer = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(timer);
  }, [waiting]);
  const seconds = ride.pickupAt === undefined ? undefined : Math.ceil((ride.pickupAt - now) / 1000);
  return (
    <div className="gpn-section">
      <p role="status">
        {ride.phase !== RIDE_PHASE.PICKUP
          ? "Crab đang đưa bạn tới nơi…"
          : seconds === undefined
            ? "Crab đang tới đón bạn…"
            : seconds > 0
              ? `Tài xế Crab đang tới · còn khoảng ${seconds} giây`
              : "Tài xế đã tới, mời bạn lên xe…"}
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
  ride: NpcRideView | null;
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
        <GameSelect
          label="Điểm đến"
          value={choice}
          disabled={pending}
          onValueChange={(value) => {
            setChoice(value);
            setQuote(undefined);
            setError(undefined);
          }}
          options={[
            { value: RIDE_DESTINATION.HOME, label: "Nhà Vườn" },
            ...(mapDestination ? [{
              value: RIDE_DESTINATION.PIN,
              label: mapDestination.kind === RIDE_DESTINATION.POI
                ? (CITY_MAP_POIS.find((poi) => poi.code === mapDestination.code)?.name ?? "Ghim bản đồ")
                : "Ghim bản đồ",
            }] : []),
            ...CITY_MAP_POIS.map((poi) => ({ value: poi.code, label: poi.name })),
          ]}
        />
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
