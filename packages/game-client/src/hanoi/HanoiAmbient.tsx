import { useFrame } from "@react-three/fiber";
import { StoppedAxes } from "./TrafficSignals";
import { useContext, useEffect, useMemo } from "react";
import * as THREE from "three/webgpu";
import { AMBIENT_VEHICLE_MODELS } from "@avoria/assets-manifest";
import {
  HANOI_SURFACE,
  HANOI_VEHICLE_FOOTPRINTS,
  HANOI_WALK,
  type HanoiAmbientPaths,
  hanoiFootHeight,
} from "@avoria/game-config";
import { setDynamicGroup, type DynamicCollider } from "../dynamic-colliders";
import { useDispose } from "../hooks/use-dispose";
import { usePrecompiled } from "../hooks/use-precompiled";
import { usePlayerPos, usePlayerVehicle } from "../hooks/use-player-pos";
import { useAmbientVehicleModels } from "../hooks/use-ambient-vehicle-models";
import { vnHour } from "../world";
import {
  createAmbientFleet,
  createWalker,
  disposeAmbientFleet,
  PANTS_COLORS,
  SHIRT_COLORS,
  STREET_RIDERS,
  WALKER_URLS,
} from "./ambient-vehicles";
import { AMBIENT_COLORS, type AmbientKind } from "./ambient-models";
import {
  ambientDensity,
  spawnRoadUser,
  stepRoadUser,
  streetPlayers,
  type RoadUser,
} from "./ambient-traffic";
import { bodyHitsProp } from "./prop-colliders";
import { bodyHitsStreetTree } from "./street-tree-trunks";
import { hitsBench } from "./hanoi-benches";
import { playVehicleImpact } from "./vehicle-impact-audio";
import { beginImpactShot } from "./impact-camera";
import { useTirePool } from "../vehicles/TireTrails";
import {
  applyRock,
  brakeEffects,
  impactRock,
  impactSmoke,
  INITIAL_VISUALS,
  brakeLight,
  signalImpact,
} from "./ambient-effects";
import { hornMix, playSfx } from "../audio/sfx";

const TIERS = {
  Trung: { radius: 245, car: 7, motorbike: 12, walker: 18 },
  Cao: { radius: 385, car: 13, motorbike: 22, walker: 32 },
};
const VEHICLE_URLS = [
  ...AMBIENT_VEHICLE_MODELS.car,
  ...AMBIENT_VEHICLE_MODELS.motorbike,
  STREET_RIDERS,
];
const WHITE = new THREE.Color("white");
// Tải chung một lượt: danh sách mẫu đổi giữa chừng sẽ dựng lại cả phố trước mắt người chơi.
const STREET_URLS = [...VEHICLE_URLS, ...WALKER_URLS];
const WALKER_FAR = 35;
// Ba màu áo trên mỗi dáng lái, dùng lại attribute màu của từng instance.
const RIDER_COLORS = ["#76d4f1", "#f36f99", "#6cac97"].map((color) => new THREE.Color(color));
type Tier = keyof typeof TIERS;
type Actor = RoadUser &
  typeof INITIAL_VISUALS & {
    color: THREE.Color;
    pants: number;
    /** Cỡ người và nhịp chân lệch nhau để phố không đi đều bước. */
    size: number;
    step: number;
    variant: number;
  };
const KINDS = ["car", "motorbike", "walker"] as const;
const SPAWN_DISTANCE = 32;
const SPAWN_INTERVAL = 0.25;

function createBatch(
  kind: AmbientKind,
  tier: Tier,
  paths: HanoiAmbientPaths,
  models: (THREE.Group | undefined)[],
  riders?: THREE.Group,
) {
  const walking = kind === "walker";
  const tracks = walking ? paths.walkers : paths.vehicles;
  return {
    kind,
    variants:
      kind === "walker"
        ? models.map((model) => createWalker(model!, TIERS[tier].walker))
        : createAmbientFleet(kind, TIERS[tier][kind], models, riders),
    capacity: TIERS[tier][kind],
    tracks,
    spawns: tracks.filter(
      (path) =>
        path.length >= (walking ? 3 : 6) && (walking || path.links.length > 0),
    ),
    actors: [] as Actor[],

    height: walking ? HANOI_SURFACE.sidewalk : HANOI_SURFACE.road,
  };
}

// Chỉ sáng đèn phanh khi giảm tốc rõ, tránh nhấp nháy theo dao động nhỏ khi bám đuôi.
const BRAKE_LIGHT_DECEL = 1.5;
const NPC_HORN_RANGE = 20;
const NPC_HORN_COOLDOWN = 4;
let hornReady = 0;

interface HanoiAmbientProps {
  paths: HanoiAmbientPaths;
  tier: import("../world").Quality;
}

export function HanoiAmbient({ paths, tier: quality }: HanoiAmbientProps) {
  const tier = quality === "Thấp" ? "Trung" : quality;
  const stopped = useContext(StoppedAxes);
  const player = usePlayerPos();
  const vehicle = usePlayerVehicle();
  const pool = useTirePool();
  const models = useAmbientVehicleModels(quality === "Thấp" ? VEHICLE_URLS : STREET_URLS);
  // Adding a mesh to a second Group removes it from its original parent.
  // Build both in one memo so StrictMode cannot steal the first group's meshes.
  const { batches, group } = useMemo(() => {
    const vehicles = models.slice(0, VEHICLE_URLS.length);
    const walkers = models.slice(VEHICLE_URLS.length);
    // Mẫu chưa về hoặc tải lỗi thì để vỉa hè trống, không dựng người khối hộp.
    const crowd = walkers.length > 0 && walkers.every(Boolean);
    const batches = KINDS.filter((kind) => crowd || kind !== "walker").map((kind) =>
      createBatch(
        kind,
        tier,
        paths,
        kind === "car"
          ? vehicles.slice(0, AMBIENT_VEHICLE_MODELS.car.length)
          : kind === "motorbike"
            ? vehicles.slice(AMBIENT_VEHICLE_MODELS.car.length, -1)
            : walkers,
        kind === "motorbike" ? vehicles.at(-1) : undefined,
      ),
    );
    const root = new THREE.Group();
    root.name = "hanoi-ambient";
    root.add(
      ...batches.flatMap(({ variants }) => variants.map(({ mesh }) => mesh)),
    );
    return { batches, group: root };
  }, [tier, paths, models]);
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

  useFrame(({ camera, clock }, dt) => {
    if (!ready) return;
    const { origin, eye, pose, frustum, clip, spawnBounds } = world;
    group.getWorldPosition(origin);
    camera.updateWorldMatrix(true, false);
    camera.getWorldPosition(eye).sub(origin);
    const radius = TIERS[tier].radius;
    const spawn = (world.since += dt) >= SPAWN_INTERVAL;
    const density = spawn ? ambientDensity(vnHour()) : 1;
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
    const traffic = batches.flatMap((batch) => batch.actors);
    const pedestrianBlocked = (x: number, z: number) => {
      const wx = x + origin.x,
        wz = z + origin.z;
      return (
        !HANOI_WALK.walkable({ x, y: z }) ||
        bodyHitsStreetTree(wx, wz, 0.3) ||
        bodyHitsProp(wx, wz, 0.3) ||
        hitsBench(wx, wz)
      );
    };
    const footprint = vehicle.code
      ? HANOI_VEHICLE_FOOTPRINTS[vehicle.code]
      : undefined;
    const [halfWidth, rear, front] = footprint ?? [0.36, 0.36, 0.36];
    const center = (front - rear) / 2;
    const playerBody = {
      x: player.x - origin.x + Math.sin(vehicle.yaw) * center,
      z: player.z - origin.z + Math.cos(vehicle.yaw) * center,
      halfWidth,
      halfLength: (rear + front) / 2,
      yaw: vehicle.code ? vehicle.yaw : 0,
      speed: vehicle.code ? vehicle.speed : 0,
    };
    const delta = Math.min(dt, 0.05);
    for (const {
      kind,
      actors,
      tracks,
      spawns,
      height,
      variants,
      capacity,
    } of batches) {
      variants.forEach(({ mesh }) => {
        mesh.count = 0;
      });
      const target = Math.max(0, Math.round(capacity * density) - streetPlayers[kind]);
      if (spawn && actors.length < target) {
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
            traffic.some((a) => (a.x - x) ** 2 + (a.z - z) ** 2 < 49) ||
            (kind === "walker" && pedestrianBlocked(x, z))
          )
            continue;
          const lods = kind === "walker" ? 2 : 1;
          const variant = Math.floor((Math.random() * variants.length) / lods) * lods;
          const colors =
            kind === "walker"
              ? SHIRT_COLORS
              : kind === "motorbike" && variants[variant]?.paint
                ? RIDER_COLORS
                : AMBIENT_COLORS;
          const actor = {
            ...spawnRoadUser(kind, track, t, kind === "walker" ? null : variants[variant]!.geometry.boundingBox),
            ...INITIAL_VISUALS,
            color: colors[Math.floor(Math.random() * colors.length)]!,
            pants: Math.floor(Math.random() * PANTS_COLORS.length),
            size: 0.93 + Math.random() * 0.1,
            step: Math.random(),
            variant,
          };
          actors.push(actor);
          traffic.push(actor);
          break;
        }
      }
      let count = 0;
      let surplus = actors.length - target;
      for (const actor of actors) {
        const previousSpeed = actor.speed;
        stepRoadUser(
          actor,
          tracks,
          traffic,
          playerBody,
          delta,
          pedestrianBlocked,
          stopped,
        );
        const { x, z } = actor;
        if (actor.impact > 0) {
          playVehicleImpact();
          actor.rate = vehicle.rate = beginImpactShot(
            vehicle,
            player,
            actor.yaw,
            x + origin.x,
            z + origin.z,
            actor.impact,
            clock.elapsedTime,
          );
          impactRock(actor, actor, playerBody, actor.impact, clock.elapsedTime);
          impactRock(
            vehicle,
            playerBody,
            actor,
            actor.impact,
            clock.elapsedTime,
          );
          signalImpact(vehicle, actor.impact, clock.elapsedTime);
          if (pool) impactSmoke(pool, actor, playerBody, origin);
        } else if (actor.hold <= 0) {
          actor.rockStart = -Infinity;
        }
        // Một còi mỗi lần, chỉ xe ở gần người chơi mới nghe được.
        if (
          actor.honk &&
          clock.elapsedTime >= hornReady &&
          Math.hypot(x - playerBody.x, z - playerBody.z) < NPC_HORN_RANGE
        ) {
          hornReady = clock.elapsedTime + NPC_HORN_COOLDOWN;
          const basis = camera.matrixWorld.elements;
          playSfx("horn", hornMix(x - eye.x, z - eye.z, basis[0], basis[2]));
        }
        const range = Math.hypot(x - eye.x, z - eye.z);
        if (range > radius) {
          surplus--;
          continue;
        }
        // Khi qua giờ cao điểm chỉ rút người và xe ở xa, ngoài khung hình.
        if (
          spawn &&
          (surplus > 0 || actor.waiting > 8) &&
          range > SPAWN_DISTANCE &&
          Math.hypot(x - playerBody.x, z - playerBody.z) > SPAWN_DISTANCE
        ) {
          spawnBounds.center.set(
            x + origin.x,
            height + origin.y + 0.8,
            z + origin.z,
          );
          if (!frustum.intersectsSphere(spawnBounds)) {
            surplus--;
            continue;
          }
        }
        pose.position.set(
          x,
          actor.leg.crossing ? hanoiFootHeight({ x, y: z }) : height,
          z,
        );
        if (kind !== "walker") brakeEffects(actor, pool, origin, delta);
        applyRock(
          pose.rotation,
          actor.yaw,
          actor.dip,
          actor,
          clock.elapsedTime,
        );
        const walking = kind === "walker";
        pose.scale.setScalar(walking ? actor.size : 1);
        pose.updateMatrix();
        const { mesh, motion, paint, textured } =
          variants[actor.variant + Number(walking && range > WALKER_FAR)]!;
        const index = mesh.count++;
        mesh.setMatrixAt(index, pose.matrix);
        if (paint)
          paint.setXYZ(index, actor.color.r, actor.color.g, actor.color.b);
        else mesh.setColorAt(index, textured ? WHITE : actor.color);
        motion.setXYZ(
          index,
          walking ? actor.traveled / actor.size + actor.step : actor.traveled,
          walking ? actor.pants : actor.steering,
          Number(
            brakeLight(
              actor,
              previousSpeed - actor.speed > BRAKE_LIGHT_DECEL * delta,
              clock.elapsedTime,
            ),
          ),
        );
        // Ghi các actor trong bán kính 25 m quanh người chơi vào bảng va chạm động (toạ độ thế giới)
        const wx = x + origin.x,
          wz = z + origin.z;
        if ((wx - player.x) ** 2 + (wz - player.z) ** 2 <= 625) {
          if (kind === "walker")
            nearby.push({
              kind: "circle",
              x: wx,
              z: wz,
              r: 0.28,
              height: 1.65,
            });
          else
            nearby.push({
              kind: "box",
              x: wx,
              z: wz,
              halfL: actor.halfWidth,
              halfD: actor.halfLength,
              yaw: actor.yaw,
              height: kind === "car" ? 1.65 : 1.35,
            });
        }
        actors[count++] = actor;
      }
      actors.length = count;
      for (const { mesh, motion, paint } of variants)
        if (mesh.count > 0) {
          mesh.instanceMatrix.needsUpdate = true;
          (paint ?? mesh.instanceColor!).needsUpdate = true;
          motion.needsUpdate = true;
        }
    }
    setDynamicGroup("ambient", nearby);
  });

  return <primitive object={group} visible={ready} dispose={null} />;
}
