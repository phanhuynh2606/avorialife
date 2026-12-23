import { useMemo, useRef, useSyncExternalStore } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import type { Point } from "@avoria/game-config";
import { citySurfaceHeight } from "./city-surface";
import { useDispose } from "./hooks/use-dispose";

type Mark = "!" | "?";
interface CityDiscoveryMarkers {
  jobs: readonly Point[];
  npcs: Readonly<Record<string, Mark>>;
  venues: readonly { at: Point; mark: Mark }[];
}

const EMPTY_MARKERS: CityDiscoveryMarkers = { jobs: [], npcs: {}, venues: [] };
let markers = EMPTY_MARKERS;
const listeners = new Set<() => void>();

export function setCityDiscoveryMarkers(next: CityDiscoveryMarkers | null) {
  markers = next ?? EMPTY_MARKERS;
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export const useCityDiscoveryMarkers = () =>
  useSyncExternalStore(
    subscribe,
    () => markers,
    () => EMPTY_MARKERS,
  );

interface MarkerBatchProps {
  points: readonly Point[];
  mark: Mark;
  height: number;
}

function MarkerBatch({ points, mark, height }: MarkerBatchProps) {
  const batch = useRef<THREE.InstancedMesh>(null);
  const transform = useMemo(() => new THREE.Object3D(), []);
  const positions = useMemo(
    () =>
      points.map(
        ({ x, y }) => new THREE.Vector3(x, citySurfaceHeight(x, y) + height, y),
      ),
    [points, height],
  );
  const texture = useMemo(() => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 96;
    const ctx = canvas.getContext("2d")!;
    ctx.beginPath();
    ctx.roundRect(13, 5, 70, 82, 18);
    ctx.fillStyle = mark === "!" ? "#784319" : "#315d37";
    ctx.fill();
    ctx.strokeStyle = "#ffe5a3";
    ctx.lineWidth = 5;
    ctx.stroke();
    ctx.fillStyle = "#fff5d9";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = "bold 60px sans-serif";
    ctx.fillText(mark, 48, 48);
    const result = new THREE.CanvasTexture(canvas);
    result.colorSpace = THREE.SRGBColorSpace;
    return result;
  }, [mark]);
  useDispose(texture, (map) => map.dispose());

  // Mọi biển cùng loại dùng một draw call và quay về phía camera.
  useFrame(({ camera }) => {
    const mesh = batch.current;
    if (!mesh) return;
    transform.quaternion.copy(camera.quaternion);
    for (const [index, position] of positions.entries()) {
      transform.position.copy(position);
      // Thu nhỏ dần rồi ẩn khi camera tới gần, nếu không biển che cả màn hình.
      transform.scale.setScalar(THREE.MathUtils.clamp((camera.position.distanceTo(position) - 3) / 5, 0, 1));
      transform.updateMatrix();
      mesh.setMatrixAt(index, transform.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  });

  return (
    <instancedMesh
      ref={batch}
      args={[undefined, undefined, positions.length]}
      frustumCulled={false}
    >
      <planeGeometry args={[1.35, 1.35]} />
      <meshBasicMaterial map={texture} alphaTest={0.5} toneMapped={false} />
    </instancedMesh>
  );
}

export function CityWorkMarkers() {
  const { jobs, venues } = useCityDiscoveryMarkers();
  const available = useMemo(
    () => venues.filter((venue) => venue.mark === "!").map((venue) => venue.at),
    [venues],
  );
  const complete = useMemo(
    () => venues.filter((venue) => venue.mark === "?").map((venue) => venue.at),
    [venues],
  );
  return (
    <>
      {jobs.length > 0 && <MarkerBatch points={jobs} mark="!" height={4.3} />}
      {available.length > 0 && (
        <MarkerBatch points={available} mark="!" height={2.8} />
      )}
      {complete.length > 0 && (
        <MarkerBatch points={complete} mark="?" height={2.8} />
      )}
    </>
  );
}
