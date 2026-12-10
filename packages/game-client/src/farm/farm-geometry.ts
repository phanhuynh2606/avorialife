import { packGeometry } from "../geometry-transfer";
import { buildSurroundingsGeometry } from "./surroundings-geometry";
import { buildYardGeometry } from "./yard-geometry";

export type FarmGeometryRequest =
  | { kind: "yard"; unlocked: number; houseLevel: number }
  | { kind: "surroundings" };
type PackedParts<Parts extends readonly (readonly [string, unknown])[]> =
  [Parts[number][0], ReturnType<typeof packGeometry>][];
export type FarmGeometryResponse =
  | { kind: "yard"; geos: PackedParts<ReturnType<typeof buildYardGeometry>> }
  | {
    kind: "surroundings";
    plants: ReturnType<typeof buildSurroundingsGeometry>["plants"];
    geos: PackedParts<ReturnType<typeof buildSurroundingsGeometry>["geos"]>;
  };

export function buildFarmGeometry(data: FarmGeometryRequest): FarmGeometryResponse {
  if (data.kind === "yard") {
    const geos = buildYardGeometry(data.unlocked, data.houseLevel);
    return { kind: "yard", geos: geos.map(([part, geometry]) => [part, packGeometry(geometry)]) };
  }
  const { geos, plants } = buildSurroundingsGeometry();
  return { kind: "surroundings", plants, geos: geos.map(([part, geometry]) => [part, packGeometry(geometry)]) };
}
