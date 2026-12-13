import type { PlayerVehicleView } from "@avoria/contracts";
import { describePlate } from "@avoria/game-config";

interface PlateDetailsProps {
  vehicle: PlayerVehicleView;
  expanded?: boolean;
}

export function PlateDetails({ vehicle, expanded = false }: PlateDetailsProps) {
  if (!vehicle.plate) return null;
  const { rarity, tags, points } = describePlate(vehicle.plate);
  return (
    <details className="vh-registration" open={expanded}>
      <summary>
        <b>{vehicle.plate}</b>
        {rarity} · {points} nút
      </summary>
      {tags.length > 0 && <div>{tags.join(" · ")}</div>}
      {vehicle.registeredAt && (
        <small>
          Ngày cấp {new Date(vehicle.registeredAt).toLocaleDateString("vi-VN")}
        </small>
      )}
    </details>
  );
}
