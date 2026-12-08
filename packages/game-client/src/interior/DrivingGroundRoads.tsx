import { useEffect, useMemo } from "react";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import {
  PlaneGeometry,
  Shape,
  ShapeGeometry,
  type BufferGeometry,
} from "three/webgpu";
import {
  DRIVING_GROUND,
  DRIVING_STAGE,
  DRIVING_LOBBY_EXIT,
  DRIVING_STATIONS,
  DRIVING_YARDS,
  type DrivingLicense,
  DRIVING_RECEPTION_PAVING,
  type DrivingCourse,
  type Point,
} from "@avoria/game-config";
import { surfaceTextures, surfaceUV } from "../hanoi/hanoi-surfaces";

interface DrivingGroundRoadsProps {
  courses: readonly DrivingCourse[];
  lowDetail: boolean;
  lobby?: boolean;
  yard?: DrivingLicense;
}

export function DrivingGroundRoads({
  courses,
  lowDetail,
  lobby,
  yard,
}: DrivingGroundRoadsProps) {
  const geometry = useMemo(() => {
    const signal =
      yard === "B" &&
      courses[0]?.stages?.find(({ kind }) => kind === DRIVING_STAGE.SIGNAL);
    const intersection = signal && courses[0]?.checkpoints[signal.at];
    const roads = [
      ...(intersection
        ? [
            {
              points: [
                { x: intersection.x - 7, y: intersection.y },
                intersection,
              ],
              radius: 3.35,
            },
            {
              points: [
                intersection,
                { x: intersection.x, y: intersection.y + 8 },
              ],
              radius: 3.35,
            },
          ]
        : []),
      ...(lobby
        ? [{ points: [DRIVING_GROUND.door, DRIVING_LOBBY_EXIT], radius: 3.5 }]
        : []),
      ...(yard
        ? [
            {
              points: [
                DRIVING_YARDS[yard].door,
                DRIVING_STATIONS[yard].pickup,
                courses[0]!.checkpoints[0]!,
              ],
              radius: 3.1,
            },
            {
              points: [
                courses[0]!.checkpoints.at(-1)!,
                DRIVING_STATIONS[yard].return,
              ],
              radius: 3.1,
            },
          ]
        : []),
      ...courses.map(({ checkpoints, laneRadiusM }) => ({
        points: checkpoints,
        radius: laneRadiusM + 0.55,
      })),
    ];
    const surfaces: BufferGeometry[] = roads.flatMap(({ points, radius }) =>
      points.slice(1).map((point, i) => roadSegment(points[i]!, point, radius)),
    );
    for (const rect of lobby ? DRIVING_RECEPTION_PAVING : []) {
      surfaces.push(
        new PlaneGeometry(rect.w, rect.h)
          .rotateX(-Math.PI / 2)
          .translate(rect.x + rect.w / 2, 0, rect.y + rect.h / 2),
      );
    }
    if (!surfaces.length) return null;
    const merged = mergeGeometries(surfaces);
    surfaces.forEach((surface) => surface.dispose());
    surfaceUV(merged);
    return merged;
  }, [courses, lobby, yard]);
  const maps = useMemo(() => {
    if (lowDetail) return null;
    const textures = surfaceTextures("asphalt");
    const pixels = textures.map.image.data;
    if (pixels instanceof Uint8Array) {
      for (let i = 0; i < pixels.length; i += 4) {
        for (let channel = 0; channel < 3; channel++)
          pixels[i + channel] = Math.min(255, pixels[i + channel]! + 24);
      }
    }
    return textures;
  }, [lowDetail]);
  useEffect(() => () => geometry?.dispose(), [geometry]);
  useEffect(
    () => () => {
      if (maps) Object.values(maps).forEach((map) => map.dispose());
    },
    [maps],
  );
  return (
    geometry && (
      <mesh geometry={geometry}>
        <meshStandardMaterial
          {...maps}
          color={maps ? "#f2f2f2" : "#666a6c"}
          roughness={0.94}
        />
      </mesh>
    )
  );
}

function roadSegment(from: Point, to: Point, radius: number) {
  const yaw = Math.atan2(from.y - to.y, to.x - from.x);
  const outline = new Shape();
  for (const [side, center] of [to, from].entries()) {
    for (let step = 0; step <= 10; step++) {
      const angle = yaw + (side + step / 10 - 0.5) * Math.PI;
      const x = center.x + radius * Math.cos(angle);
      const y = -center.y + radius * Math.sin(angle);
      if (side === 0 && step === 0) outline.moveTo(x, y);
      else outline.lineTo(x, y);
    }
  }
  outline.closePath();
  return new ShapeGeometry(outline).rotateX(-Math.PI / 2);
}
