import { useSyncExternalStore } from "react";
import type { PoiDef } from "@avoria/game-config";
import type { DailyQuestResponse } from "../components/QuestPanel";

interface CityPin {
  poi: PoiDef;
}

let pin: CityPin | null = null;
let shownPin: CityPin | null = null;
let discovery: {
  daily: DailyQuestResponse;
  marks: Record<string, string>;
  openStory(open: boolean): void;
} | null = null;
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function pinCityPoi(poi: PoiDef) {
  pin = { poi };
  listeners.forEach((listener) => listener());
}

export function clearCityPin() {
  pin = null;
  shownPin = null;
  listeners.forEach((listener) => listener());
}

export function showCityPinOnce(next: CityPin) {
  if (next === shownPin) return false;
  shownPin = next;
  return true;
}

export function useCityPin() {
  return useSyncExternalStore(
    subscribe,
    () => pin,
    () => null,
  );
}

export function setCityDiscovery(next: typeof discovery) {
  discovery = next;
  listeners.forEach((listener) => listener());
}

export const useCityDiscovery = () =>
  useSyncExternalStore(
    subscribe,
    () => discovery,
    () => null,
  );
