"use client";

import { useState, type ComponentProps } from "react";
import type { useBadges } from "../../hooks/use-badges";
import { GaragePanel } from "../GaragePanel";
import { GuildPanel } from "../GuildPanel";
import type { Profile } from "../Hud";
import { PHONE_APP, PhonePanel } from "../PhonePanel";
import { ShipperPanel } from "../ShipperPanel";
import { PhoneFarmSummary } from "./PhoneFarmSummary";
import { PhoneWallet } from "./PhoneWallet";
import { NpcRidePanel } from "./NpcRidePanel";
import { Segmented } from "../ui";

const CRAB_SCREEN = { RIDE: "Gọi xe", DRIVER: "Tài xế" } as const;

interface PlayPhoneProps extends Omit<
  ComponentProps<typeof PhonePanel>,
  "apps" | "badges" | "crabLocked"
> {
  badges: Pick<ReturnType<typeof useBadges>["badges"], "events" | "farm">;
  profile: Pick<Profile, "id" | "level" | "gold" | "gems" | "tickets"> | null;
  pets: ComponentProps<typeof PhoneFarmSummary>["pets"];
  crab: Omit<ComponentProps<typeof ShipperPanel>, "onClose" | "embedded">;
  ride?: ComponentProps<typeof NpcRidePanel>;
  garage: Omit<ComponentProps<typeof GaragePanel>, "onClose" | "embedded">;
  onGuildChanged: () => void;
}

export function PlayPhone({
  badges,
  profile,
  pets,
  crab,
  ride,
  garage,
  onGuildChanged,
  ...phone
}: PlayPhoneProps) {
  const signIn = <p>Đăng nhập để sử dụng ứng dụng này.</p>;
  const [crabScreen, setCrabScreen] = useState<typeof CRAB_SCREEN[keyof typeof CRAB_SCREEN]>(CRAB_SCREEN.RIDE);
  return (
    <PhonePanel
      {...phone}
      crabLocked={!ride && crab.board?.registered === false}
      badges={profile ? { [PHONE_APP.EVENTS]: badges.events, [PHONE_APP.FARM]: badges.farm } : undefined}
      apps={{
        [PHONE_APP.CRAB]: profile ? (
          <>
            {ride && <Segmented value={crabScreen} options={Object.values(CRAB_SCREEN)}
              onChange={setCrabScreen} label="Dịch vụ Crab" />}
            {ride && crabScreen === CRAB_SCREEN.RIDE ? <NpcRidePanel {...ride} /> : <ShipperPanel {...crab} onClose={phone.onClose} embedded />}
          </>
        ) : (
          signIn
        ),
        [PHONE_APP.FARM]: profile ? <PhoneFarmSummary pets={pets} /> : signIn,
        [PHONE_APP.GARAGE]: profile ? (
          <GaragePanel {...garage} onClose={phone.onClose} embedded />
        ) : (
          signIn
        ),
        [PHONE_APP.GUILD]: profile ? (
          <GuildPanel
            playerId={profile.id}
            level={profile.level}
            onClose={phone.onClose}
            onChanged={onGuildChanged}
            embedded
          />
        ) : (
          signIn
        ),
        [PHONE_APP.WALLET]: profile ? (
          <PhoneWallet profile={profile} />
        ) : (
          signIn
        ),
      }}
    />
  );
}
