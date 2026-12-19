import { RealtimeEvents, type VehicleFuelEvent } from "@avoria/contracts";
import type { VehicleCode } from "@avoria/game-config";
import type { GameSocket, SocketData } from "../socket-auth";

/** Xe đang chọn trong PostgreSQL; burn trừ quãng đã chạy, không âm. */
export interface VehicleStore {
  load(playerId: string): Promise<{
    kind: VehicleCode;
    fuelM: number;
    customization?: import("@avoria/game-config").VehiclePaint;
    upgrades?: import("@avoria/game-config").VehicleUpgradeLevels;
    plate?: string;
    chargeUntil?: Date | null;
  } | null>;
  burn(playerId: string, kind: VehicleCode, meters: number): Promise<unknown>;
}

const fuelEvent = (data: SocketData): VehicleFuelEvent => ({
  kind: data.vehicle ?? null,
  fuelM: data.fuelM,
  chargeUntil: data.chargeUntil
    ? new Date(data.chargeUntil).toISOString()
    : null,
});

export function createVehicleRuntime(
  vehicles: VehicleStore | undefined,
  onLoaded: (socket: GameSocket, broadcast: boolean) => void,
) {
  const fuelWrites = new Map<string, Promise<void>>();

  function flushFuel(socket: GameSocket) {
    const { playerId, vehicle, fuelUsed } = socket.data;
    const pending = fuelWrites.get(playerId) ?? Promise.resolve();
    if (!vehicle || fuelUsed <= 0 || !vehicles) return pending;

    socket.data.fuelUsed = 0;
    socket.emit(RealtimeEvents.VEHICLE_FUEL, fuelEvent(socket.data));
    // Lần đọc xe mới phải chờ cả lượt ghi còn chạy từ socket trước.
    const write = pending
      .then(() => vehicles.burn(playerId, vehicle, fuelUsed))
      .then(() => undefined)
      .catch((error) => console.error("[Realtime] fuel burn failed", error));
    fuelWrites.set(playerId, write);
    void write.then(() => {
      if (fuelWrites.get(playerId) === write) fuelWrites.delete(playerId);
    });
    return write;
  }

  async function loadVehicle(socket: GameSocket, announce = true) {
    if (!vehicles) return;
    const data = socket.data;
    const load = (data.vehicleLoading ?? Promise.resolve())
      .catch(() => undefined)
      .then(async () => {
        if (!socket.connected) return;
        await flushFuel(socket);
        const vehicle = await vehicles.load(data.playerId);
        if (!socket.connected) return;
        const chargeUntil = vehicle?.chargeUntil?.getTime() ?? 0;
        const changed = (data.vehicle ?? null) !== (vehicle?.kind ?? null);
        const dismounted =
          !!data.riding && !data.interior?.exam && (chargeUntil > Date.now() || changed);
        if (changed) void flushFuel(socket);
        if (dismounted) {
          data.riding = false;
          data.vehicleYaw = undefined;
        }
        const plateChanged = data.vehiclePlate !== vehicle?.plate || JSON.stringify([data.vehiclePaint, data.vehicleUpgrades]) !== JSON.stringify([vehicle?.customization, vehicle?.upgrades]);
        data.vehiclePaint = vehicle?.customization;
        data.vehicleUpgrades = vehicle?.upgrades;
        data.vehiclePlate = vehicle?.plate;
        data.vehicle = vehicle?.kind ?? null;
        data.fuelM = Math.max(0, (vehicle?.fuelM ?? 0) - data.fuelUsed);
        data.chargeUntil = chargeUntil;
        if (announce || changed)
          socket.emit(RealtimeEvents.VEHICLE_FUEL, fuelEvent(data));
        onLoaded(socket, dismounted || (!!data.riding && plateChanged));
      });
    data.vehicleLoading = load;
    try {
      await load;
    } finally {
      if (data.vehicleLoading === load) data.vehicleLoading = undefined;
    }
  }

  return {
    flushFuel,
    loadVehicle,
    drainFuel: () => Promise.all(fuelWrites.values()),
  };
}
