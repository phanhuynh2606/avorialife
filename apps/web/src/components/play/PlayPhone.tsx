"use client";

import { useState, type ComponentProps } from "react";
import { SHIPPER_STATUS } from "@avoria/contracts";
import { CITY_MAP_POIS, distance, FUEL_STATIONS, SPAWN_POINT, VEHICLES } from "@avoria/game-config";
import type { useBadges } from "../../hooks/use-badges";
import { GaragePanel } from "../GaragePanel";
import { GuildPanel } from "../GuildPanel";
import type { Profile } from "../Hud";
import { MarketPanel } from "../MarketPanel";
import { PHONE_APP, PhonePanel } from "../PhonePanel";
import { ShipperPanel } from "../ShipperPanel";
import { PhoneFarmSummary } from "./PhoneFarmSummary";
import { PhoneWallet } from "./PhoneWallet";
import { PhoneToday } from "./PhoneToday";
import { NpcRidePanel } from "./NpcRidePanel";
import { ShipperParcelPanel } from "./ShipperParcelPanel";
import { Segmented } from "../ui";

const CRAB_SCREEN = { RIDE: "Gọi xe", PARCEL: "Gửi quà", DRIVER: "Tài xế" } as const;
const WALLET_SCREEN = { LEDGER: "Ví", MARKET: "Chợ trời" } as const;

interface PlayPhoneProps extends Omit<
  ComponentProps<typeof PhonePanel>,
  "apps" | "badges" | "crabLocked"
> {
  badges: Pick<ReturnType<typeof useBadges>["badges"], "events" | "farm" | "order">;
  hudBadges?: ComponentProps<typeof PhonePanel>["badges"];
  onUpgrade?: ComponentProps<typeof PhoneWallet>["onUpgrade"];
  today?: Omit<ComponentProps<typeof PhoneToday>, "daily">;
  profile: Pick<Profile, "id" | "level" | "gold" | "gems" | "tickets"> | null;
  pets: ComponentProps<typeof PhoneFarmSummary>["pets"];
  crab: Omit<ComponentProps<typeof ShipperPanel>, "onClose" | "embedded" | "onNavigate">;
  ride?: Omit<ComponentProps<typeof NpcRidePanel>, "onPickMap">;
  garage: Omit<ComponentProps<typeof GaragePanel>, "onClose" | "embedded">;
  onChanged: () => void;
}

export function PlayPhone({
  badges,
  hudBadges,
  onUpgrade,
  today,
  profile,
  pets,
  crab,
  ride,
  garage,
  onLeaveGarden,
  onChanged,
  ...phone
}: PlayPhoneProps) {
  const signIn = <p>Đăng nhập để sử dụng ứng dụng này.</p>;
  const active = crab.board?.active;
  const delivery = !active ? undefined : active.status === SHIPPER_STATUS.RETURNING ? "Trả hàng"
    : active.pickedUp ? (active.item ? "Giao hàng" : "Trả khách") : (active.item ? "Lấy hàng" : "Đón khách");
  const [crabScreen, setCrabScreen] = useState<typeof CRAB_SCREEN[keyof typeof CRAB_SCREEN]>(active ? CRAB_SCREEN.DRIVER : ride ? CRAB_SCREEN.RIDE : CRAB_SCREEN.PARCEL);
  const [walletScreen, setWalletScreen] = useState<typeof WALLET_SCREEN[keyof typeof WALLET_SCREEN]>(WALLET_SCREEN.LEDGER);
  const energy = garage.state.active ? VEHICLES[garage.state.active]?.energy : undefined;
  const pos = phone.initialPos ?? SPAWN_POINT;
  const servicePoi = garage.state.vehicles.length === 0
    ? CITY_MAP_POIS.find((poi) => poi.code === VEHICLES.bicycle?.soldAt)
    : CITY_MAP_POIS.filter((poi) => energy && FUEL_STATIONS[poi.code] === energy)
        .sort((a, b) => distance(pos, a.at) - distance(pos, b.at))[0];
  const navigateToPoi = (code: string) => {
    if (!phone.inCity) return phone.onNotice("Ra ngoài phố để bật chỉ đường.");
    phone.onTargetCodeChange(code);
    phone.onClose();
  };
  return (
    <PhonePanel
      {...phone}
      onLeaveGarden={onLeaveGarden}
      delivery={delivery}
      hudApps={{ ...phone.hudApps, [PHONE_APP.FRIENDS]: phone.hudApps?.friends ?? signIn, [PHONE_APP.MAIL]: phone.hudApps?.mail ?? signIn }}
      onAppOpen={(app) => {
        if (app === PHONE_APP.CRAB && active) setCrabScreen(CRAB_SCREEN.DRIVER);
        phone.onAppOpen?.(app);
      }}
      badges={{
        [PHONE_APP.TODAY]: profile && today
          ? badges.events + badges.farm + badges.order + (phone.daily?.daily.quests.filter((q) => q.claimable).length ?? 0)
          : 0,
        ...(profile && { [PHONE_APP.EVENTS]: badges.events, [PHONE_APP.FARM]: badges.farm }),
        ...hudBadges,
      }}
      apps={{
        [PHONE_APP.TODAY]: profile && today ? <PhoneToday {...today} daily={phone.daily} /> : signIn,
        [PHONE_APP.CRAB]: (onPickMap) => profile ? (
          <>
            <Segmented value={crabScreen} options={ride ? Object.values(CRAB_SCREEN) : [CRAB_SCREEN.PARCEL, CRAB_SCREEN.DRIVER]}
              onChange={setCrabScreen} label="Dịch vụ Crab" />
            {ride && crabScreen === CRAB_SCREEN.RIDE ? (
              <>
                <NpcRidePanel {...ride} onPickMap={onPickMap} />
                {onLeaveGarden && (
                  <button className="gpn-btn" type="button" onClick={() => { phone.onClose(); onLeaveGarden(); }}>Ra phố</button>
                )}
              </>
            )
              : crabScreen === CRAB_SCREEN.PARCEL ? <ShipperParcelPanel inCity={crab.inCity} onChanged={crab.onChanged} />
              : <ShipperPanel {...crab} onClose={phone.onClose} onNavigate={navigateToPoi} embedded />}
          </>
        ) : (
          signIn
        ),
        [PHONE_APP.FARM]: profile ? <PhoneFarmSummary pets={pets} /> : signIn,
        [PHONE_APP.GARAGE]: profile ? (
          <>
            <GaragePanel {...garage} onClose={phone.onClose} embedded />
            {servicePoi && (
              <article>
                <strong>{servicePoi.name}</strong>
                <p>{garage.state.vehicles.length === 0 ? "Nhận xe tại cửa hàng." : "Nạp nhiên liệu tại trạm."}</p>
                <button className="gpn-btn sm" type="button" onClick={() => {
                  if (!onLeaveGarden) return navigateToPoi(servicePoi.code);
                  phone.onTargetCodeChange(servicePoi.code);
                  phone.onClose();
                  onLeaveGarden();
                }}>
                  {onLeaveGarden ? "Ra phố và chỉ đường" : "Chỉ đường"}
                </button>
              </article>
            )}
          </>
        ) : (
          signIn
        ),
        [PHONE_APP.GUILD]: profile ? (
          <GuildPanel
            playerId={profile.id}
            level={profile.level}
            onClose={phone.onClose}
            onChanged={onChanged}
            embedded
          />
        ) : (
          signIn
        ),
        [PHONE_APP.WALLET]: profile ? (
          <>
            <Segmented label="Ví và Chợ trời" value={walletScreen} options={Object.values(WALLET_SCREEN)} onChange={setWalletScreen} />
            {walletScreen === WALLET_SCREEN.LEDGER
              ? <PhoneWallet profile={profile} onNavigate={navigateToPoi}
                  owned={garage.state.vehicles} onUpgrade={onUpgrade} />
              : <MarketPanel onClose={phone.onClose} onChanged={onChanged} embedded />}
          </>
        ) : (
          signIn
        ),
      }}
    />
  );
}
