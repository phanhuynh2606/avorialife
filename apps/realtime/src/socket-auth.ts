import jwt, { type JwtPayload } from "jsonwebtoken";
import type { Socket } from "socket.io";
import type { RealtimeLook, RealtimeMarriage } from "@avoria/contracts";
import type { Position } from "@avoria/domain";
import type { VehicleCode } from "@avoria/game-config";
import type { ChatStore } from "./chat-store";
import type { InteriorSocketData } from "./interior/gateway";

export interface WalkingPet {
  id?: string;
  species: string;
  name: string;
  fedUntil: Date | null;
  walkSpeedBonus: number;
  scale?: number;
  bestie?: boolean;
  accessory?: string | null;
}

export interface SocketData {
  passengerVehicle?: string;
  npcRideYaw?: number;
  walkingPet?: WalkingPet | null;
  petLoadVersion?: number;
  accountId: string;
  playerId: string;
  username: string;
  sid?: string;
  activeTitleName?: string | null;
  guildTag?: string | null;
  guildBadge?: string | null;
  // vùng phố ZoneId hoặc phòng trong nhà "in:<mã>"
  zoneId?: string;
  resumeKey?: string;
  pos?: Position;
  /** Đang trong phòng nào; door = chỗ cửa ngoài phố (presence/checkpoint dùng chỗ này). */
  interior?: InteriorSocketData["interior"];
  cell?: string;
  batchMoves?: boolean;
  vehiclePaint?: import("@avoria/game-config").VehiclePaint;
  vehicleUpgrades?: import("@avoria/game-config").VehicleUpgradeLevels;
  vehiclePlate?: string;
  vehicle?: VehicleCode | null;
  fuelM: number;
  // Epoch ms; tới giờ này xe mới sạc xong (0 = không sạc)
  chargeUntil: number;
  // Quãng đã chạy chưa ghi DB (gom theo FUEL_CONFIG.flushEveryM)
  fuelUsed: number;
  vehicleLoading?: Promise<void>;
  riding?: boolean;
  cityVisit?: string;
  shipperMeters?: number;
  vehicleYaw?: number;
  lookVersion?: number;
  look?: RealtimeLook | null;
  marriage?: RealtimeMarriage | null;
  lastMoveAt: number;
  rideSpeed?: number;
  // Giây chưa dùng của các gói trước (≤ MOVE_CREDIT_MAX_S): gói đến dồn do mạng giật vẫn hợp lệ
  moveCredit?: number;
  presenceAt: number;
  checkpointAt: number;
  modCheckedAt: number;
  chatIngress?: number[];
  lifecycle: number;
  joining: boolean;
  eventVisitChecks?: Map<string, number>;
  discoveries?: Set<string>;
}
export type GameSocket = Socket<any, any, any, SocketData>;

type SessionOf = (accountId: string) => Promise<string | null>;

export async function isCurrentSession(
  accountId: string,
  sid: string | undefined,
  sessionOf: SessionOf,
) {
  return !!sid && (await sessionOf(accountId)) === sid;
}

interface SocketAuthOptions {
  jwtSecret: string;
  sessionOf?: SessionOf;
  chat: Pick<ChatStore, "getModerationState">;
}

export async function authenticateSocket(
  token: unknown,
  opts: SocketAuthOptions,
) {
  if (typeof token !== "string" || !token)
    throw new Error("Authentication token required");
  let payload: string | JwtPayload;
  try {
    payload = jwt.verify(token, opts.jwtSecret);
  } catch {
    throw new Error("Invalid or expired token");
  }
  if (
    typeof payload === "string" ||
    !payload.sub ||
    typeof payload.playerId !== "string" ||
    typeof payload.username !== "string"
  ) {
    throw new Error("Invalid token payload");
  }
  const sid = typeof payload.sid === "string" ? payload.sid : undefined;
  if (opts.sessionOf) {
    const current = await isCurrentSession(
      payload.sub,
      sid,
      opts.sessionOf,
    ).catch(() => {
      throw new Error("Session service unavailable");
    });
    if (!current) throw new Error("SESSION_REPLACED");
  }
  const mod = await opts.chat.getModerationState(payload.playerId).catch(() => {
    throw new Error("Moderation service unavailable");
  });
  if (!mod || mod.accountStatus !== "ACTIVE")
    throw new Error("Account banned or unavailable");
  return {
    sub: payload.sub,
    playerId: payload.playerId,
    username: payload.username,
    sid,
  };
}
