import { HANOI_SURFACE, type HanoiMap } from "@avoria/game-config";
import { StreetTrees, type StreetTreeInstance } from "@avoria/game-client";
import { Instance, Instances } from "@react-three/drei";
import { Suspense, useMemo } from "react";
import { Path, Shape } from "three/webgpu";
import { perimeterWalls } from "./hanoi-planning";

interface HanoiPerimeterProps {
  bounds: HanoiMap["bounds"];
}

export function HanoiPerimeter({ bounds }: HanoiPerimeterProps) {
  const walls = useMemo(() => perimeterWalls(bounds), [bounds]);
  // Cut out the city so this continuous exterior never overlaps its foreground terrain.
  const terrain = useMemo(() => {
    const [north, east, south, west] = walls;
    const land = new Shape();
    land.moveTo(-3000, -3000);
    land.lineTo(3000, -3000);
    land.lineTo(3000, 3000);
    land.lineTo(-3000, 3000);
    land.closePath();
    const left = west!.center.x + 4;
    const right = east!.center.x - 4;
    const top = -north!.center.y - 4;
    const bottom = -south!.center.y + 4;
    const city = new Path();
    city.moveTo(left, bottom);
    city.lineTo(left, top);
    city.lineTo(right, top);
    city.lineTo(right, bottom);
    city.closePath();
    land.holes.push(city);
    return land;
  }, [walls]);

  return (
    <group name="hanoi:perimeter-scenery">
      <mesh rotation-x={-Math.PI / 2} position={[0, 0.16, 0]}>
        <shapeGeometry args={[terrain]} />
        <meshStandardMaterial color="#75845d" roughness={1} />
      </mesh>
      {walls.map((wall) => (
        <PerimeterSide key={wall.obstacle.id} wall={wall} />
      ))}
    </group>
  );
}

interface PerimeterSideProps {
  wall: ReturnType<typeof perimeterWalls>[number];
}

function PerimeterSide({ wall }: PerimeterSideProps) {
  const sections = useMemo(
    () =>
      Array.from(
        { length: Math.floor(wall.length / 14) },
        (_, i) => 7 + i * 14 - wall.length / 2,
      ),
    [wall.length],
  );
  const trees = useMemo(
    () =>
      sections.map((x, i): StreetTreeInstance => ({
        position: [x, HANOI_SURFACE.greenery, -3.6 - (i % 3) * 1.1],
        scale: 0.66 + (i % 5) * 0.055,
        rotationY: i * 2.4,
      })),
    [sections],
  );

  return (
    <group position={[wall.center.x, 0, wall.center.y]} rotation-y={wall.yaw}>
      <mesh position={[0, 1.04, 0]} receiveShadow>
        <boxGeometry args={[wall.length, 2.1, wall.width]} />
        <meshStandardMaterial color="#b5ab95" roughness={0.96} />
      </mesh>
      <mesh position={[0, 2.15, 0]}>
        <boxGeometry args={[wall.length, 0.16, wall.width + 0.2]} />
        <meshStandardMaterial color="#6c6559" roughness={0.9} />
      </mesh>
      <Instances limit={sections.length}>
        <boxGeometry args={[0.64, 2.32, 0.71]} />
        <meshStandardMaterial color="#95907e" roughness={0.93} />
        {sections.map((x) => (
          <Instance key={x} position={[x, 1.15, 0]} />
        ))}
      </Instances>
      <Suspense fallback={null}>
        <StreetTrees instances={trees} />
      </Suspense>
    </group>
  );
}
