import { useDispose } from "./hooks/use-dispose";
import { useMemo } from "react";
import type { Point } from "@avoria/game-config";
import type { GameBridge } from "./bridge";
import { Character, SAMPLE_LOOKS } from "./character";
import { CITY_LAYOUT_PREVIEW } from "./city-layout-preview";
import { citySurfaceHeight } from "./city-surface";
import { GatePortal } from "./gatePortal";
import { namePlate } from "./npcs";

function PreviewStand({ at, seeds }: { at: Point; seeds: boolean }) {
  const label = seeds ? "Quầy hạt giống" : "Thu mua nông sản";
  const plate = useMemo(() => namePlate(label, "Cấp 1"), [label]);
  useDispose(plate, () => {
      plate.material.map?.dispose();
      plate.material.dispose();
    });
  const look = SAMPLE_LOOKS[seeds ? 1 : 0]!;
  return (
    <group position={[at.x, citySurfaceHeight(at.x, at.y), at.y]}>
      <Character {...look} />
      <primitive object={plate} position={[0, 2, 0]} />
    </group>
  );
}

export function CityLayoutPreview({ bridge }: { bridge: GameBridge }) {
  return CITY_LAYOUT_PREVIEW.map(
    ({ name, gate, seedShop, produceStand }, index) => (
      <group key={name}>
        {index !== 1 && (
          <GatePortal bridge={bridge} at={[gate.x, gate.y]} to="farm" />
        )}
        <PreviewStand at={seedShop} seeds />
        {index !== 1 && <PreviewStand at={produceStand} seeds={false} />}
      </group>
    ),
  );
}
