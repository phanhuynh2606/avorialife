import { useEffect, useRef, useState } from "react";
import type { VaultPlan } from "@avoria/game-config";
import { MathUtils, Vector3 } from "three/webgpu";
import { FOOT_CLIP } from "../avatar/constants";

// Spread the crossing across the airborne motion and ease out the landing.
const TAKEOFF_PHASE = 0.12;
const CLEAR_PHASE = 0.60;
const LANDING_SETTLE_METERS = 0.08;
export const VAULT_PLAYBACK_RATE = 0.85;
const REFERENCE_OBSTACLE_HEIGHT = 0.9;
const REFERENCE_VAULT_DISTANCE = 1.85;
const VAULT_CLEARANCE = 0.24;

export function vaultPlantWeight(phase: number) {
  return MathUtils.smoothstep(phase, 0.27, 0.325) *
    (1 - MathUtils.smoothstep(phase, 0.355, 0.40));
}

export function sampleVaultMotion(phase: number, crossing: number, height: number, distance: number, supportHeight?: number) {
  const t = MathUtils.smoothstep(phase, TAKEOFF_PHASE, CLEAR_PHASE);
  const settle = Math.min(LANDING_SETTLE_METERS / distance, (1 - crossing) * 0.2);
  const travel = t <= 0.5
    ? 2 * t * crossing
    : crossing + (2 * t - 1) * (1 - crossing - settle) +
      settle * MathUtils.smoothstep(phase, 0.52, 0.78);
  const arc = Math.sin(Math.PI * phase);
  const heightOffset = Math.max(0, height - REFERENCE_OBSTACLE_HEIGHT);
  const shortVaultOffset = Math.max(0, REFERENCE_VAULT_DISTANCE - distance) * 0.36;
  // Let the shoulder reach the rail, then restore clearance as the torso goes over.
  const plant = supportHeight === undefined ? 0 : vaultPlantWeight(phase);
  const lift = (heightOffset + shortVaultOffset) * arc +
    VAULT_CLEARANCE * Math.min(1, height) * arc ** 2 * (1 - plant) -
    Math.max(0, height - (supportHeight ?? height)) * plant;
  return { travel, lift };
}

type FootVault = VaultPlan & { serverVault?: boolean };
type AirAction = { vault: FootVault | null; direction: Vector3 | null; running: boolean; x: number; z: number };

export function useFootAnimation(scene: string) {
  const requested = useRef(false);
  const progress = useRef(0);
  const [action, setAction] = useState<AirAction | null>(null);
  const [slowing, setSlowing] = useState(false);
  const wasRunning = useRef(false);
  const lastDirection = useRef(new Vector3());

  useEffect(() => {
    requested.current = false;
    wasRunning.current = false;
    lastDirection.current.set(0, 0, 0);
    setAction(null);
    setSlowing(false);
  }, [scene]);

  function start(pos: Vector3, vault: FootVault | null, running: boolean) {
    const direction = lastDirection.current;
    const next = { vault, direction: !vault && direction.lengthSq() > 0 ? direction.clone().normalize() : null, running, x: pos.x, z: pos.z };
    progress.current = 0;
    setSlowing(false);
    setAction(next);
    return next;
  }

  function updatePace(moving: boolean, running: boolean, pos: Vector3 | null, previousX: number, previousZ: number) {
    // Remember walking as well as running; an airborne action keeps its takeoff direction.
    if (pos) lastDirection.current.set(moving ? pos.x - previousX : 0, 0, moving ? pos.z - previousZ : 0);
    if (moving && !running && wasRunning.current) setSlowing(true);
    else if (slowing && (!moving || running)) setSlowing(false);
    wasRunning.current = moving && running;
  }

  function pose(render: Vector3) {
    if (!action?.vault) return 0;
    const { landing, crossing, height, support } = action.vault;
    const dx = landing.x - action.x;
    const dz = landing.y - action.z;
    const { travel, lift } = sampleVaultMotion(progress.current, crossing, height, Math.hypot(dx, dz), support?.height);
    render.x = action.x + dx * travel;
    render.z = action.z + dz * travel;
    return lift;
  }

  function finish(pos: Vector3, walkable: (x: number, z: number) => boolean) {
    setSlowing(false);
    setAction(null);
    const landing = action?.vault?.landing;
    // A realtime correction may have moved the start during the animation.
    if (!action || !landing || pos.x !== action.x || pos.z !== action.z || !walkable(landing.x, landing.y))
      return false;
    pos.set(landing.x, 0, landing.y);
    return true;
  }

  const clip = action
    ? action.vault ? FOOT_CLIP.VAULT : action.direction ? FOOT_CLIP.RUN_JUMP : FOOT_CLIP.JUMP
    : slowing ? FOOT_CLIP.SLOW : null;
  return { requested, progress, action, clip, start, updatePace, pose, finish };
}
