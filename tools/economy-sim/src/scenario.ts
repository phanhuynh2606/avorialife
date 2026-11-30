import {
  DEFAULT_GAMEPLAY_CONFIG,
  HOUR_MS,
  JOBS_CONFIG,
  VEHICLES,
} from "@avoria/game-config";

export const CONFIG = DEFAULT_GAMEPLAY_CONFIG;
const bicycle = Object.values(CONFIG.vehicles).find(
  (vehicle) => vehicle.energy === "none",
);
if (!bicycle) throw new Error("SIM-003 cần config xe đạp.");
export const BICYCLE = bicycle;
// Giá thử theo PD-16 cho SIM-003. Config xe đang chạy lấy từ vehicles.
export const PD16_BICYCLE_PRICE_XU = 800;
export const SHOWROOM_VEHICLES = Object.entries(VEHICLES)
  .filter(([, vehicle]) => vehicle.priceXu > 0)
  .sort(([, a], [, b]) => a.priceXu - b.priceXu);
export const SIM_DAYS = 30;
export const SIM_SEED = "SIM-003-v3";
export const SECOND_MS = 1000;
// Thời gian cho một thao tác thường là giả định của mô hình phiên chơi.
export const ACTION_MS = 15 * SECOND_MS;
export const MINUTE_MS = HOUR_MS / 60;
export const TARGET = {
  level: 20,
  normalDays: [11, 16],
  hardcoreLeadDays: 2,
} as const;

interface Session {
  hour: number;
  minutes: number;
}

export interface Profile {
  name: string;
  sessions: Session[];
  farmTimeShare: number;
  helpsPerSession: number;
  jobShiftsPerSession: number;
  fishingCastsPerSession: number;
  expandPerDay: number;
  preferCooked: boolean;
  investInBarnTiers: boolean;
}

// Đây là lựa chọn hành vi của ba archetype, lấy theo giờ Việt Nam.
export const PROFILES: Profile[] = [
  {
    name: "Casual",
    sessions: [
      { hour: 8, minutes: 10 },
      { hour: 20, minutes: 15 },
    ],
    farmTimeShare: 0.35,
    helpsPerSession: 1,
    jobShiftsPerSession: 0,
    fishingCastsPerSession: 2,
    expandPerDay: 1,
    preferCooked: false,
    investInBarnTiers: false,
  },
  {
    name: "Normal",
    sessions: [
      { hour: 7, minutes: 20 },
      { hour: 12, minutes: 15 },
      { hour: 17, minutes: 15 },
      { hour: 21, minutes: 25 },
    ],
    farmTimeShare: 0.55,
    helpsPerSession: 2,
    jobShiftsPerSession: 1,
    fishingCastsPerSession: 4,
    expandPerDay: 2,
    preferCooked: true,
    investInBarnTiers: true,
  },
  {
    name: "Hardcore",
    sessions: [
      { hour: 6, minutes: 45 },
      { hour: 10, minutes: 30 },
      { hour: 14, minutes: 30 },
      { hour: 18, minutes: 45 },
      { hour: 22, minutes: 45 },
    ],
    farmTimeShare: 0.8,
    helpsPerSession: CONFIG.social.helpsPerDay,
    jobShiftsPerSession: JOBS_CONFIG.shiftsPerDay,
    fishingCastsPerSession: 8,
    expandPerDay: 4,
    preferCooked: true,
    investInBarnTiers: true,
  },
];
