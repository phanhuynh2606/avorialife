import { perimeterWalls, type HanoiMap } from "@avoria/game-config";
import { Suspense, useLayoutEffect, useMemo, useRef } from "react";
import { type InstancedMesh, Matrix4, Path, Shape } from "three/webgpu";
import { StreetTrees } from "../trees";
import { perimeterTreeInstances } from "./perimeter-trees";
export { perimeterTreeInstances } from "./perimeter-trees";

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
  const trees = useMemo(() => perimeterTreeInstances(wall.length), [wall.length]);
  const posts = useRef<InstancedMesh>(null);
  useLayoutEffect(() => {
    const mesh = posts.current;
    if (!mesh) return;
    // Trụ cố định trong hệ tọa độ của tường, không cần một Object3D cho mỗi trụ.
    const matrix = new Matrix4();
    trees.forEach(({ position: [x] }, i) => mesh.setMatrixAt(i, matrix.makeTranslation(x, 1.15, 0)));
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [trees]);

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
      {trees.length > 0 && <instancedMesh ref={posts} args={[undefined, undefined, trees.length]}>
        <boxGeometry args={[0.64, 2.32, 0.71]} />
        <meshStandardMaterial color="#95907e" roughness={0.93} />
      </instancedMesh>}
      <Suspense fallback={null}>
        <StreetTrees instances={trees} occludeCanopy />
      </Suspense>
    </group>
  );
}
