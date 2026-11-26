import { useId, useMemo } from "react";
import type { HanoiMap } from "@avoria/game-config";
import {
  planHanoiStreetLabels,
  type HanoiMapLabelBounds,
} from "../lib/hanoi-map-labels";

export function HanoiStreetLabels({
  roads,
  left,
  right,
  top,
  bottom,
  font,
}: HanoiMapLabelBounds & { roads: HanoiMap["roads"]; font: number }) {
  const mapId = useId();
  const labels = useMemo(
    () => planHanoiStreetLabels(roads, { left, right, top, bottom }, font),
    [roads, left, right, top, bottom, font],
  );
  return (
    <g pointerEvents="none">
      <defs>
        {labels.map((l, i) => (
          <path key={i} id={`${mapId}-${i}`} d={l.path} />
        ))}
      </defs>
      {labels.map((l, i) => (
        <text
          key={`${l.id}:${l.x}:${l.y}`}
          dy={l.font * 0.35}
          fontSize={l.font}
          fontWeight={l.alley ? 600 : 700}
          fill={l.alley ? "#786653" : "#4a3a28"}
          stroke="#fffaf0"
          strokeWidth={l.font * 0.28}
          paintOrder="stroke"
        >
          <textPath
            href={`#${mapId}-${i}`}
            startOffset="50%"
            textAnchor="middle"
          >
            {l.name}
          </textPath>
        </text>
      ))}
    </g>
  );
}
