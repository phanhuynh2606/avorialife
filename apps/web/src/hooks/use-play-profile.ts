"use client";

import { ApiRoutes, type CharacterLook } from "@avoria/contracts";
import {
  applyVehiclesConfig,
  type VehicleCode,
  type VehicleDef,
} from "@avoria/game-config";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Profile } from "../components/Hud";
import type { VehicleState } from "../components/VehiclePanel";
import type { DogView } from "../components/VetPanel";
import {
  api,
  ApiError,
  hasSession,
  refreshSession,
  setReconnectListener,
} from "../lib/api";

interface Me {
  player: Omit<Profile, "gold" | "gems"> & {
    activeVehicle?: VehicleCode | null;
    vehicles?: VehicleState["vehicles"];
    hasDog?: boolean;
    inCity?: boolean;
    restUntil?: string | null;
    restMinutesToday?: number;
    unlockedEmotes?: string[];
  };
  wallet: { gold: string; gems: number; tickets?: number } | null;
  character:
    | (CharacterLook & { appearanceSetAt: string | null; owned: string[] })
    | null;
  home: { houseLevel: number } | null;
}

export function usePlayProfile() {
  const router = useRouter();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reconnecting, setReconnecting] = useState(false);
  const [guest, setGuest] = useState(false);
  const [vehicleState, setVehicleState] = useState<VehicleState>({
    active: null,
    vehicles: [],
  });
  const [hasDog, setHasDog] = useState(false);
  const [dog, setDog] = useState<DogView | null>(null);
  const [look, setLook] = useState<CharacterLook | null>(null);
  const [houseLevel, setHouseLevel] = useState<1 | 2 | 3>(1);
  const serverInCityRef = useRef(false);

  const load = useCallback(async () => {
    try {
      const me = await api<Me>("v1/characters/me");
      if (!me.character?.appearanceSetAt) return router.replace("/create");
      const next = { preset: me.character.preset, colors: me.character.colors };
      // Giữ tham chiếu khi ngoại hình chưa đổi để cảnh không dựng lại mỗi phút.
      setLook((prev) =>
        JSON.stringify(prev) === JSON.stringify(next) ? prev : next,
      );
      setHouseLevel(
        Math.min(3, Math.max(1, me.home?.houseLevel ?? 1)) as 1 | 2 | 3,
      );
      setVehicleState({
        active: me.player.activeVehicle ?? null,
        vehicles: me.player.vehicles ?? [],
      });
      setHasDog(!!me.player.hasDog);
      serverInCityRef.current = !!me.player.inCity;
      setProfile({
        ...me.player,
        gold: me.wallet?.gold ?? "0",
        gems: me.wallet?.gems ?? 0,
        tickets: me.wallet?.tickets ?? 0,
      });
      setError(null);
    } catch (e) {
      if (e instanceof ApiError && e.status === 401)
        return router.replace("/login");
      setError(e instanceof ApiError ? e.message : "Không tải được nhân vật");
    }
  }, [router]);

  const patchBalance = useCallback((deltaGold: number, deltaGems = 0) => {
    setProfile((prev) => {
      if (!prev) return prev;
      const nextGold = BigInt(prev.gold) + BigInt(Math.trunc(deltaGold));
      return {
        ...prev,
        gold: (nextGold < 0n ? 0n : nextGold).toString(),
        gems: Math.max(0, prev.gems + deltaGems),
      };
    });
  }, []);

  useEffect(() => {
    api<{ config: { vehicles?: Record<string, VehicleDef> } }>("v1/config")
      .then((r) => r.config.vehicles && applyVehiclesConfig(r.config.vehicles))
      .catch(() => {});
  }, []);

  useEffect(() => {
    // Sau khi F5 hoặc mở tab mới, lấy lại access token bằng cookie refresh.
    setReconnectListener(setReconnecting);
    (hasSession() ? Promise.resolve(true) : refreshSession())
      .then((ok) => (ok ? load() : setGuest(true)))
      .catch((e) =>
        setError(
          e instanceof ApiError ? e.message : "Không kết nối được máy chủ.",
        ),
      );
    return () => setReconnectListener(null);
  }, [load]);

  // Thể lực hồi theo thời gian nên tải lại khi quay về tab và mỗi phút.
  useEffect(() => {
    if (guest) return;
    const id = setInterval(load, 60_000);
    window.addEventListener("focus", load);
    return () => {
      clearInterval(id);
      window.removeEventListener("focus", load);
    };
  }, [load, guest]);

  useEffect(() => {
    if (!hasDog) return;
    let active = true;
    api<DogView>(ApiRoutes.SOCIAL.DOG)
      .then((result) => {
        if (active) setDog((prev) => prev ?? result);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [hasDog]);

  return {
    profile,
    error,
    setError,
    reconnecting,
    guest,
    vehicleState,
    setVehicleState,
    hasDog,
    dog,
    setDog,
    look,
    houseLevel,
    setHouseLevel,
    serverInCityRef,
    load,
    patchBalance,
  };
}
