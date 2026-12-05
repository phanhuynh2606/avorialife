"use client";

import { useEffect, useState } from "react";
import {
  ApiRoutes,
  type ShipperBoard,
  type ShipperOfferEvent,
} from "@avoria/contracts";
import {
  LIVESTOCK_CONFIG,
  FUEL_STATIONS,
  POIS,
  POI_SERVICE,
  SHIPPER_KIND,
  SHIPPER_GEAR_POI,
  SHIPPER_REGISTER_POI,
  VEHICLES,
  type PoiDef,
} from "@avoria/game-config";
import type { FarmPlotView } from "@avoria/game-client/bridge";
import { api } from "../../lib/api";
import type { BarnView } from "../BarnPanel";
import { formatKm } from "../CityPoiNav";
import type { Profile } from "../Hud";
import { remaining } from "../PlotPanel";
import type { DailyQuestResponse } from "../QuestPanel";
import { storyStepList } from "../StoryDialog";
import type { VehicleState } from "../VehiclePanel";
import { shipperStageLabel } from "./ShipperHud";

export type PhoneOverviewApp =
  "shipper" | "market" | "home" | "quest" | "garage";

interface PhoneAppOverviewProps {
  app: PhoneOverviewApp;
  profile: Pick<Profile, "gold" | "gems"> | null;
  daily: DailyQuestResponse | null;
  vehicleState: VehicleState;
  pets: readonly { id: string; name: string }[];
  shipper: {
    board: ShipperBoard | null;
    error: string;
    target: string | null;
    clockOffset: number;
    refresh: () => Promise<void>;
  };
  shipperOffer?: ShipperOfferEvent | null;
  nearestPois: PoiDef[];
  onNavigate: (code: string) => void;
}

const formatNumber = (value: number | bigint) => value.toLocaleString("vi-VN");
const poiName = (code: string) =>
  POIS.find((poi) => poi.code === code)?.name ?? "Điểm hẹn";
const SHIPPER_SERVICE = {
  [SHIPPER_KIND.AGRI]: "Giao nông sản",
  [SHIPPER_KIND.FOOD]: "Giao đồ ăn",
  [SHIPPER_KIND.PASSENGER]: "Chở khách",
};

export function PhoneAppOverview({
  app,
  profile,
  daily,
  vehicleState,
  pets,
  shipper,
  shipperOffer,
  nearestPois,
  onNavigate,
}: PhoneAppOverviewProps) {
  const market = nearestPois.find((poi) =>
    poi.services?.includes(POI_SERVICE.MARKET),
  );
  const vet = nearestPois.find((poi) =>
    poi.services?.includes(POI_SERVICE.VET),
  );
  const vehicleShop = nearestPois.find((poi) =>
    poi.services?.includes(POI_SERVICE.VEHICLE_SHOP),
  );
  const active = vehicleState.active && VEHICLES[vehicleState.active];
  const fuel =
    active &&
    nearestPois.find((poi) => FUEL_STATIONS[poi.code] === active.energy);
  const refreshShipper = shipper.refresh;
  const signedIn = !!profile;

  useEffect(() => {
    if (app === "shipper" && signedIn)
      void refreshShipper().catch(() => undefined);
  }, [app, signedIn, refreshShipper]);

  const direction = (code: string) => (
    <button
      type="button"
      className="gpn-btn sm alt"
      onClick={() => onNavigate(code)}
    >
      Chỉ đường tới {poiName(code)}
    </button>
  );

  if (!profile) return <p>Đăng nhập để xem thông tin của bạn.</p>;

  switch (app) {
    case "shipper": {
      const { board, error, target, clockOffset } = shipper;
      if (!board) return <p>{error || "Đang tải bảng đơn Shipper…"}</p>;
      if (!board.unlocked)
        return <p>Nghề Shipper mở từ cấp {board.unlockLevel}.</p>;
      const offer =
        shipperOffer &&
        Date.parse(shipperOffer.expiresAt) > Date.now() + clockOffset
          ? shipperOffer.offer
          : null;
      const offers = offer
        ? [offer, ...board.offers.filter((row) => row.id !== offer.id)]
        : board.offers;
      return (
        <>
          {error && <p role="status">{error}</p>}
          <p>
            {board.shift && !board.shift.endedAt
              ? "Đang trong ca"
              : "Chưa vào ca"}{" "}
            · {board.completedToday} chuyến hôm nay
          </p>
          {board.licenses.length > 0 && (
            <p>Bằng lái: {board.licenses.join(", ")}</p>
          )}
          {board.active && target ? (
            <article>
              <strong>
                {SHIPPER_SERVICE[board.active.kind]} ·{" "}
                {shipperStageLabel(board.active)}
              </strong>
              <p>
                {board.active.item?.name ?? "Chở khách"} · {poiName(target)}
              </p>
              <PhoneDeliveryTime
                deadline={board.active.deadlineAt}
                offset={clockOffset}
              />
              {direction(target)}
            </article>
          ) : !board.registered ? (
            <>{direction(SHIPPER_REGISTER_POI)}</>
          ) : !board.gearIssued || !board.hasVehicle ? (
            <>{direction(SHIPPER_GEAR_POI)}</>
          ) : offers.length ? (
            offers.map((offer) => (
              <article key={offer.id}>
                <strong>{SHIPPER_SERVICE[offer.kind]}</strong>
                <p>
                  {poiName(offer.pickupPoi)} → {poiName(offer.dropoffPoi)}
                </p>
                <p>{formatKm(offer.distanceM)}</p>
                {direction(offer.pickupPoi)}
              </article>
            ))
          ) : (
            <p>Chưa có đơn để tra cứu.</p>
          )}
        </>
      );
    }
    case "market":
      return (
        <>
          <article>
            <strong>Số dư</strong>
            <p>
              {formatNumber(BigInt(profile.gold))} Xu ·{" "}
              {formatNumber(profile.gems)} Kim Cương
            </p>
          </article>
          {market && direction(market.code)}
          <PhoneMarketPrices />
        </>
      );
    case "home":
      return (
        <>
          {vet && direction(vet.code)}
          <PhoneFarmSummary />
          {pets.length > 0 && (
            <article>
              <strong>Thú cưng</strong>
              <p>{pets.map((pet) => pet.name).join(", ")}</p>
            </article>
          )}
        </>
      );
    case "quest": {
      if (!daily) return <p>Chưa tải được nhiệm vụ.</p>;
      const quests = [
        ...daily.tutorial.filter((quest) => !quest.claimed),
        ...daily.daily.quests,
      ];
      return (
        <>
          {daily.story && (
            <article>
              <strong>{daily.story.name}</strong>
              {storyStepList(daily.story).map((step, index) => (
                <p key={index}>{step.done ? <s>{step.text}</s> : step.text}</p>
              ))}
            </article>
          )}
          {quests.map((quest) => (
            <article key={quest.code}>
              <strong>{quest.name}</strong>
              <p>
                {quest.progress}/{quest.target} ·{" "}
                {quest.claimed
                  ? "Đã nhận"
                  : quest.claimable
                    ? "Có thể nhận thưởng"
                    : "Đang làm"}
              </p>
            </article>
          ))}
          {quests.length === 0 && !daily.story && (
            <p>Chưa có nhiệm vụ để theo dõi.</p>
          )}
        </>
      );
    }
    case "garage":
      return (
        <>
          {vehicleState.vehicles.length === 0 && <p>Bạn chưa sở hữu xe nào.</p>}
          {vehicleState.vehicles.map((vehicle) => {
            const def = VEHICLES[vehicle.kind];
            if (!def) return null;
            return (
              <article key={vehicle.kind}>
                <strong>{def.name}</strong>
                <p>
                  {vehicle.kind === vehicleState.active ? "Đang chọn · " : ""}
                  {def.energy === "none"
                    ? "Đạp chân"
                    : vehicle.chargeUntil &&
                        Date.parse(vehicle.chargeUntil) > Date.now()
                      ? "Đang sạc"
                      : `Còn ${formatKm(vehicle.fuelM)}`}
                </p>
              </article>
            );
          })}
          {fuel && direction(fuel.code)}
          {vehicleShop && direction(vehicleShop.code)}
        </>
      );
  }
}

function PhoneDeliveryTime({
  deadline,
  offset,
}: {
  deadline: string;
  offset: number;
}) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  return <p>Còn {remaining(deadline, offset, now)}</p>;
}

interface MarketListing {
  id: string;
  itemName: string;
  quantity: number;
  unitPrice: number;
}

function PhoneMarketPrices() {
  const [listings, setListings] = useState<MarketListing[] | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    let active = true;
    void api<MarketListing[]>(ApiRoutes.MARKET.BASE)
      .then((rows) => {
        if (active) setListings(rows);
      })
      .catch(() => {
        if (active) setError(true);
      });
    return () => {
      active = false;
    };
  }, []);

  if (error) return <p role="status">Không tải được giá Chợ Trời.</p>;
  if (!listings) return <p>Đang tải giá Chợ Trời…</p>;
  if (listings.length === 0) return <p>Chợ Trời chưa có hàng.</p>;
  return listings.map((item) => (
    <article key={item.id}>
      <strong>{item.itemName}</strong>
      <p>
        {formatNumber(item.quantity)} món · {formatNumber(item.unitPrice)}{" "}
        Xu/món
      </p>
    </article>
  ));
}

function PhoneFarmSummary() {
  const [summary, setSummary] = useState<{
    plots: FarmPlotView[];
    barns: BarnView[];
  } | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    let active = true;
    void Promise.all([
      api<{ plots: FarmPlotView[] }>("v1/farming/plots"),
      api<BarnView[]>("v1/livestock/barns"),
    ])
      .then(([{ plots }, barns]) => {
        if (active) setSummary({ plots, barns });
      })
      .catch(() => {
        if (active) setError(true);
      });
    return () => {
      active = false;
    };
  }, []);

  if (error)
    return <p role="status">Không tải được thông tin vườn và chuồng.</p>;
  if (!summary) return <p>Đang tải vườn và chuồng…</p>;
  return (
    <>
      <article>
        <strong>Ô đất trong vườn</strong>
        <p>
          {summary.plots.filter((plot) => plot.status === "GROWING").length}{" "}
          đang trồng ·{" "}
          {summary.plots.filter((plot) => plot.status === "READY").length} sẵn
          sàng thu hoạch
        </p>
      </article>
      {summary.barns
        .filter((barn) => barn.tier > 0)
        .map((barn) => (
          <article key={barn.type}>
            <strong>{LIVESTOCK_CONFIG[barn.type].name}</strong>
            <p>
              {barn.animals.length}/{barn.capacity} vật nuôi
            </p>
            <p>
              Thức ăn trong máng: {barn.feedPortions}/{barn.troughCapacity}
            </p>
          </article>
        ))}
    </>
  );
}
