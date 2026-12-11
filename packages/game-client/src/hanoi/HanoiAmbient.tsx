import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo } from "react";
import * as THREE from "three/webgpu";
import { AMBIENT_VEHICLE_MODELS } from "@avoria/assets-manifest";
import {
  HANOI_SURFACE,
  type HanoiAmbientPaths,
  type HanoiAmbientTrack,
} from "@avoria/game-config";
import { setDynamicGroup, type DynamicCollider } from "../dynamic-colliders";
import { useDispose } from "../hooks/use-dispose";
import { usePrecompiled } from "../hooks/use-precompiled";
import { usePlayerPos } from "../hooks/use-player-pos";
import { useAmbientVehicleModels } from "../hooks/use-ambient-vehicle-models";
import { createAmbientFleet, disposeAmbientFleet } from "./ambient-vehicles";
import { AMBIENT_COLORS, type AmbientKind } from "./ambient-models";

const TIERS = {
  Trung: { radius: 245, car: 7, motorbike: 12, walker: 18 },
  Cao: { radius: 385, car: 13, motorbike: 22, walker: 32 },
};
const VEHICLE_URLS = [
  ...AMBIENT_VEHICLE_MODELS.car,
  ...AMBIENT_VEHICLE_MODELS.motorbike,
];
const WHITE = new THREE.Color("white");
type Tier = keyof typeof TIERS;
type Step = Pick<HanoiAmbientTrack, "a" | "b" | "length" | "yaw">;
interface Actor {
  track: HanoiAmbientTrack;
  leg: Step;
  offset: number;
  direction: 1 | -1;
  yaw: number;
  traveled: number;
  color: THREE.Color;
  variant: number;
}
const SPEED = { car: 9, motorbike: 10, walker: 1.35 };
const KINDS = ["car", "motorbike", "walker"] as const;
const SPAWN_DISTANCE = 32;
const SPAWN_INTERVAL = 0.25;
const TAU = Math.PI * 2;

function advance(actor: Actor, paths: HanoiAmbientTrack[], distance: number) {
  actor.traveled += distance;
  while (distance > 0) {
    const left =
      actor.direction > 0 ? actor.leg.length - actor.offset : actor.offset;
    if (distance < left) {
      actor.offset += distance * actor.direction;
      return;
    }
    distance -= left;
    if (actor.leg !== actor.track) {
      actor.leg = actor.track;
      actor.offset = 0;
    } else if (actor.direction > 0 && actor.track.links.length) {
      const link =
        actor.track.links[
          Math.floor(Math.random() * actor.track.links.length)
        ]!;
      actor.track = paths[link.to]!;
      actor.leg = link.turn ?? actor.track;
      actor.offset = 0;
    } else {
      // Người đi bộ quay lại khi vỉa hè ngắt ở ngã tư.
      actor.offset = actor.direction > 0 ? actor.leg.length : 0;
      actor.direction = actor.direction > 0 ? -1 : 1;
    }
  }
}

function createBatch(
  kind: AmbientKind,
  tier: Tier,
  paths: HanoiAmbientPaths,
  models: (THREE.Group | undefined)[],
) {
  const walking = kind === "walker";
  const tracks = walking ? paths.walkers : paths.vehicles;
  return {
    kind,
    variants: createAmbientFleet(kind, TIERS[tier][kind], models),
    capacity: TIERS[tier][kind],
    tracks,
    spawns: tracks.filter(
      (path) =>
        path.length >= (walking ? 3 : 6) && (walking || path.links.length > 0),
    ),
    actors: [] as Actor[],
    speed: SPEED[kind],
    height: walking ? HANOI_SURFACE.sidewalk : HANOI_SURFACE.road,
  };
}

interface HanoiAmbientProps {
  paths: HanoiAmbientPaths;
  tier: Tier;
}

export function HanoiAmbient({ paths, tier }: HanoiAmbientProps) {
  const player = usePlayerPos();
  const models = useAmbientVehicleModels(VEHICLE_URLS);
  const batches = useMemo(
    () =>
      KINDS.map((kind) =>
        createBatch(
          kind,
          tier,
          paths,
          kind === "car"
            ? models.slice(0, AMBIENT_VEHICLE_MODELS.car.length)
            : kind === "motorbike"
              ? models.slice(AMBIENT_VEHICLE_MODELS.car.length)
              : [],
        ),
      ),
    [tier, paths, models],
  );
  const group = useMemo(() => {
    const root = new THREE.Group();
    root.name = "hanoi-ambient";
    root.add(
      ...batches.flatMap(({ variants }) => variants.map(({ mesh }) => mesh)),
    );
    return root;
  }, [batches]);
  const ready = usePrecompiled(group);
  const world = useMemo(
    () => ({
      origin: new THREE.Vector3(),
      eye: new THREE.Vector3(),
      clip: new THREE.Matrix4(),
      frustum: new THREE.Frustum(),
      spawnBounds: new THREE.Sphere(new THREE.Vector3(), 2.8),
      pose: new THREE.Object3D(),
      since: SPAWN_INTERVAL,
    }),
    [],
  );
  useDispose(batches, (items) =>
    items.forEach(({ variants }) => disposeAmbientFleet(variants)),
  );
  useEffect(() => () => setDynamicGroup("ambient", []), []);

  useFrame(({ camera }, dt) => {
    if (!ready) return;
    const { origin, eye, pose, frustum, clip, spawnBounds } = world;
    group.getWorldPosition(origin);
    camera.updateWorldMatrix(true, false);
    camera.getWorldPosition(eye).sub(origin);
    const radius = TIERS[tier].radius;
    const spawn = (world.since += dt) >= SPAWN_INTERVAL;
    if (spawn) {
      world.since = 0;
      frustum.setFromProjectionMatrix(
        clip.multiplyMatrices(
          camera.projectionMatrix,
          camera.matrixWorldInverse,
        ),
        camera.coordinateSystem,
        camera.reversedDepth,
      );
    }
    const nearby: DynamicCollider[] = [];
    for (const {
      kind,
      actors,
      tracks,
      spawns,
      height,
      variants,
      capacity,
      speed,
    } of batches) {
      variants.forEach(({ mesh }) => {
        mesh.count = 0;
      });
      if (spawn && actors.length < capacity) {
        for (let attempt = 0; attempt < 42 && spawns.length; attempt++) {
          const track = spawns[Math.floor(Math.random() * spawns.length)]!;
          const t = 0.2 + Math.random() * 0.6;
          const x = THREE.MathUtils.lerp(track.a.x, track.b.x, t);
          const z = THREE.MathUtils.lerp(track.a.y, track.b.y, t);
          const range = Math.hypot(x - eye.x, z - eye.z);
          if (range < SPAWN_DISTANCE || range > radius * 0.65) continue;
          spawnBounds.center.set(
            x + origin.x,
            height + origin.y + 0.8,
            z + origin.z,
          );
          if (
            Math.hypot(
              spawnBounds.center.x - player.x,
              spawnBounds.center.z - player.z,
            ) < SPAWN_DISTANCE ||
            frustum.intersectsSphere(spawnBounds)
          )
            continue;
          if (
            actors.some(({ leg, offset }) => {
              const t = offset / leg.length;
              return (
                Math.hypot(
                  x - THREE.MathUtils.lerp(leg.a.x, leg.b.x, t),
                  z - THREE.MathUtils.lerp(leg.a.y, leg.b.y, t),
                ) < 5
              );
            })
          )
            continue;
          const color =
            AMBIENT_COLORS[Math.floor(Math.random() * AMBIENT_COLORS.length)]!;
          actors.push({
            track,
            leg: track,
            offset: track.length * t,
            direction: 1,
            yaw: track.yaw,
            traveled: t,
            color,
            variant: Math.floor(Math.random() * variants.length),
          });
          break;
        }
      }
      const delta = Math.min(dt, 0.05);
      const stopDist = kind === "car" ? 3.4 : kind === "motorbike" ? 2.1 : 1.1;
      const laneHalf = kind === "car" ? 1.15 : kind === "motorbike" ? 0.68 : 0.55;
      let count = 0;
      for (const actor of actors) {
        // Nhường đường nếu người chơi đang chắn ngay trước mũi trong làn để xe/người NPC không lao xuyên qua người chơi
        const prevT = actor.offset / actor.leg.length;
        const curX = THREE.MathUtils.lerp(actor.leg.a.x, actor.leg.b.x, prevT) + origin.x;
        const curZ = THREE.MathUtils.lerp(actor.leg.a.y, actor.leg.b.y, prevT) + origin.z;
        const headYaw = actor.leg.yaw + (actor.direction < 0 ? Math.PI : 0);
        const fx = Math.sin(headYaw), fz = Math.cos(headYaw);
        const pdx = player.x - curX, pdz = player.z - curZ;
        const ahead = pdx * fx + pdz * fz;
        const blockedByPlayer = ahead > 0 && ahead < stopDist && Math.abs(pdx * fz - pdz * fx) < laneHalf;
        if (!blockedByPlayer) advance(actor, tracks, speed * delta);
        const { leg, offset, direction } = actor;
        const t = offset / leg.length;
        const x = THREE.MathUtils.lerp(leg.a.x, leg.b.x, t);
        const z = THREE.MathUtils.lerp(leg.a.y, leg.b.y, t);
        if (Math.hypot(x - eye.x, z - eye.z) > radius) continue;
        const yaw = leg.yaw + (direction < 0 ? Math.PI : 0);
        const turn =
          THREE.MathUtils.euclideanModulo(yaw - actor.yaw + Math.PI, TAU) -
          Math.PI;
        actor.yaw = THREE.MathUtils.euclideanModulo(
          actor.yaw + turn * Math.min(1, delta * 10),
          TAU,
        );
        pose.position.set(x, height, z);
        pose.rotation.y = actor.yaw;
        pose.updateMatrix();
        const { mesh, motion, textured } = variants[actor.variant]!;
        const index = mesh.count++;
        mesh.setMatrixAt(index, pose.matrix);
        mesh.setColorAt(index, textured ? WHITE : actor.color);
        motion.setX(index, actor.traveled);
        // Ghi các actor trong bán kính 25 m quanh người chơi vào bảng va chạm động (toạ độ thế giới)
        const wx = x + origin.x, wz = z + origin.z;
        if ((wx - player.x) ** 2 + (wz - player.z) ** 2 <= 625) {
          if (kind === "walker") nearby.push({ kind: "circle", x: wx, z: wz, r: 0.28, height: 1.65 });
          else if (kind === "car") nearby.push({ kind: "box", x: wx, z: wz, halfL: 0.9, halfD: 2.1, yaw: actor.yaw, height: 1.65 });
          else nearby.push({ kind: "box", x: wx, z: wz, halfL: 0.36, halfD: 0.92, yaw: actor.yaw, height: 1.35 });
        }
        actors[count++] = actor;
      }
      actors.length = count;
      for (const { mesh, motion } of variants)
        if (mesh.count > 0) {
          mesh.instanceMatrix.needsUpdate = true;
          mesh.instanceColor!.needsUpdate = true;
          motion.needsUpdate = true;
        }
    }
    setDynamicGroup("ambient", nearby);
  });

  return <primitive object={group} visible={ready} dispose={null} />;
}
