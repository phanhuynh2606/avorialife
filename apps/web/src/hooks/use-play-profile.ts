"use client";

import { PLAY_PULSE_LIMIT_MS, ApiRoutes, type RealtimeLook, type PetsView } from "@avoria/contracts";
import { playSfx } from "@avoria/game-client/audio";
import {
  applyFarmConfig, applyVehiclesConfig, VEHICLE_UPGRADES_CONFIG, type VehicleUpgradesConfig,
  PETS_CONFIG,
  PET_ROLE,
  type IdleTipConfig, type GameplayConfig,
  type VehicleCode,
  type VehicleDef,
} from "@avoria/game-config";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Profile } from "../components/Hud";
import type { VehicleState } from "../components/VehiclePanel";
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
    inCity?: boolean;
    restUntil?: string | null;
    restMinutesToday?: number;
    unlockedEmotes?: string[];
  };
  wallet: { gold: string; gems: number; tickets?: number } | null;
  character:
    | (RealtimeLook & { appearanceSetAt: string | null; owned: string[] })
    | null;
  home: { houseLevel: number } | null;
}

export function usePlayProfile(onPetGrowth: (message: string) => void) {
  const router = useRouter();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [tipConfig, setTipConfig] = useState<IdleTipConfig & Pick<GameplayConfig, "food">>();
  const [error, setError] = useState<string | null>(null);
  const [reconnecting, setReconnecting] = useState(false);
  const [guest, setGuest] = useState(false);
  const [vehicleState, setVehicleState] = useState<VehicleState>({
    active: null,
    vehicles: [],
  });
  const [pets, updatePets] = useState<PetsView | null>(null);
  const previousPets = useRef<PetsView | null>(null);
  const setPets = useCallback((next: PetsView) => {
    updatePets((previous) => previous && previous.serverTime > next.serverTime ? previous : next);
  }, []);
  useEffect(() => {
    const previous = previousPets.current;
    previousPets.current = pets;
    if (!previous || !pets || previous === pets) return;
    const notices = pets.pets.flatMap((pet) => {
      const before = previous.pets.find(({ id }) => id === pet.id);
      if (!before) return [];
      if (pet.stage > before.stage)
        return [`${pet.name} đã lớn lên và đạt bậc thân ${pet.bond}!`];
      if (pet.bond > before.bond) return [`${pet.name} lên bậc thân ${pet.bond}!`];
      return [];
    });
    if (notices.length) onPetGrowth(notices.join(" "));
  }, [pets, onPetGrowth]);
  const [look, setLook] = useState<RealtimeLook | null>(null);
  const [houseLevel, setHouseLevel] = useState<1 | 2 | 3>(1);
  const serverInCityRef = useRef(false);
  const profileLoaded = useRef(false);
  const pulse = useRef<{ id: string; at: number } | null>(null);
  const previousGold = useRef<string | null>(null);

  const load = useCallback(async () => {
    try {
      // F5 và nút Thử lại đều phải khôi phục phiên trước khi tải hồ sơ.
      if (!hasSession() && !(await refreshSession())) {
        if (profileLoaded.current) return router.replace("/login");
        setGuest(true);
        setError(null);
        return;
      }
      const at = Date.now();
      if (!document.hidden && navigator.onLine) {
        const id = pulse.current && at - pulse.current.at <= PLAY_PULSE_LIMIT_MS
          ? pulse.current.id : crypto.randomUUID?.();
        pulse.current = id ? { id, at } : null;
      }
      const play = navigator.onLine && !document.hidden && pulse.current ? `?play=${pulse.current.id}` : "";
      const me = await api<Me>(`v1/characters/me${play}`);
      if (!me.character?.appearanceSetAt) return router.replace("/create");
      const next = { preset: me.character.preset, colors: me.character.colors, outfit: me.character.outfit };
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
      void api<PetsView>(ApiRoutes.PETS).then(setPets).catch(() => undefined);
      serverInCityRef.current = !!me.player.inCity;
      profileLoaded.current = true;
      setProfile({
        ...me.player,
        gold: me.wallet?.gold ?? "0",
        gems: me.wallet?.gems ?? 0,
        tickets: me.wallet?.tickets ?? 0,
      });
      setError(null);
    } catch (e) {
      pulse.current = null;
      if (e instanceof ApiError && e.status === 401)
        return router.replace("/login");
      setError(e instanceof ApiError ? e.message : "Không tải được nhân vật");
    }
  }, [router, setPets]);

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

  const gold = profile?.gold ?? null;
  useEffect(() => {
    // Dùng số dư đã hiển thị làm mốc để lần tải đầu và polling trùng không kêu.
    const previous = previousGold.current;
    previousGold.current = gold;
    if (gold !== null && previous !== null && BigInt(gold) > BigInt(previous)) playSfx("coin");
  }, [gold]);

  useEffect(() => {
    // Số Admin đã publish đè lên số mặc định trong code: bảng xe, ô đất, chuồng hiện đúng giá server tính
    api<{ config: IdleTipConfig & Pick<GameplayConfig, "food"> & { vehicles?: Record<string, VehicleDef>; vehicleUpgrades?: VehicleUpgradesConfig } & Parameters<typeof applyFarmConfig>[0] }>(ApiRoutes.CONFIG.BASE)
      .then((r) => {
        if (r.config.vehicles) applyVehiclesConfig(r.config.vehicles);
        if (r.config.vehicleUpgrades) Object.assign(VEHICLE_UPGRADES_CONFIG, r.config.vehicleUpgrades);
        applyFarmConfig(r.config);
        const { cooking, orders, shipper, food } = r.config;
        setTipConfig({ cooking, orders, shipper, food });
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    setReconnectListener(setReconnecting);
    void load();
    return () => setReconnectListener(null);
  }, [load]);

  // Thể lực hồi theo thời gian nên tải lại khi quay về tab và mỗi phút.
  const hasProfile = profile !== null;
  useEffect(() => {
    if (!hasProfile || guest) return;
    const closeWindow = () => {
      const previous = pulse.current;
      pulse.current = null;
      if (previous && navigator.onLine)
        void api(`v1/characters/me?play=${previous.id}`, { keepalive: true }).catch(() => undefined);
    };
    const visibility = () => document.hidden ? closeWindow() : void load();
    document.addEventListener("visibilitychange", visibility);
    window.addEventListener("offline", closeWindow);
    const id = setInterval(load, 60_000);
    window.addEventListener("focus", load);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", visibility);
      window.removeEventListener("offline", closeWindow);
      window.removeEventListener("focus", load);
    };
  }, [load, guest, hasProfile]);

  const guardPet = pets?.pets.find((pet) => pet.role === PET_ROLE.GUARD);
  const guardUnlockLevel = Object.values(pets?.config.species ?? PETS_CONFIG.species).find((species) => species.canGuard)?.unlockLevel;
  const petFoodHours = pets?.config.foodHours ?? PETS_CONFIG.foodHours;
  const homePets = useMemo(() => pets?.pets.filter((pet) => pet.role !== PET_ROLE.GUARD), [pets]);
  const walkingPet = useMemo(() => {
    const pet = pets?.pets.find(({ id }) => id === pets.walkingPetId);
    if (!pet || !pets) return undefined;
    return { ...pet, walkSpeedBonus: pets.walkingSpeedBonus, clockOffset: Date.parse(pets.serverTime) - Date.now(), ownerName: profile?.displayName };
  }, [pets, profile?.displayName]);

  return {
    profile,
    tipConfig,
    homePets,
    walkingPet,
    guardPet,
    guardUnlockLevel,
    petFoodHours,
    error,
    setError,
    reconnecting,
    guest,
    vehicleState,
    setVehicleState,
    setPets,
    look,
    houseLevel,
    setHouseLevel,
    serverInCityRef,
    load,
    patchBalance,
  };
}
