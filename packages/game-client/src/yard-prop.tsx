import { useMemo } from "react";
import * as THREE from "three/webgpu";
import { makeKit } from "./kit";
import { KitMeshes } from "./kit-meshes";
import type { Surface } from "./surface-textures";

const COLORS = {
  wood: "#9a6233",
  woodLight: "#c08a4e",
  stone: "#a49c8d",
  brick: "#b56a45",
  tile: "#b9542f",
  ridge: "#9a4427",
  iron: "#4a4743",
  brass: "#d4a72c",
  soot: "#29211c",
  fire: "#ff6a14",
  rope: "#cdb98c",
  water: "#2f5d66",
  paper: "#f3ead2",
  ink: "#6d5a45",
} as const;
type Part = keyof typeof COLORS;
const SURFACES: Partial<Record<Part, Surface>> = { wood: "wood", woodLight: "wood", stone: "stone", brick: "brick", tile: "plaster", ridge: "plaster" };

/** Bộ khối cho đồ dùng bằng gỗ, gạch, đá trong sân; cùng bảng màu và vân với nhà chính. */
export const propKit = (seed: number) => makeKit(COLORS, seed, SURFACES);

/** Vẽ một món đồ sân dựng bằng `propKit`; `build` phải là hàm cố định ngoài component. */
export function YardProp({ build, lit = true }: { build: () => ReturnType<ReturnType<typeof propKit>["finish"]>; lit?: boolean }) {
  const geos = useMemo(build, [build]);
  return (
    <KitMeshes geos={geos} surfaces={SURFACES} noShadow={["water", "fire"]} material={(p) => ({
      visible: p !== "fire" || lit,
      roughness: p === "water" ? 0.15 : p === "iron" || p === "brass" ? 0.45 : 0.88,
      metalness: p === "iron" || p === "brass" ? 0.45 : 0,
      flatShading: p === "tile",
      side: p === "tile" ? THREE.DoubleSide : THREE.FrontSide,
      emissive: p === "fire" ? COLORS.fire : "#000000",
      emissiveIntensity: p === "fire" ? 0.7 : 0,
    })} />
  );
}
