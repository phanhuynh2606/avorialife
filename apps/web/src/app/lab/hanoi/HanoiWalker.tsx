import { Character, SAMPLE_LOOKS } from "@avoria/game-client";
import { OrbitControls } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef, useState, type ComponentRef } from "react";
import * as THREE from "three/webgpu";
import { hanoiFootHeight } from "./hanoi-layout";
import type { Point } from "./hanoi-walk";

const keys = new Set([
  "KeyW",
  "KeyA",
  "KeyS",
  "KeyD",
  "ArrowUp",
  "ArrowDown",
  "ArrowLeft",
  "ArrowRight",
]);

export function HanoiWalker({
  start,
  walkable,
  onMove,
}: {
  start: Point;
  walkable: (point: Point) => boolean;
  onMove: (point: Point, heading: number) => void;
}) {
  const held = useRef(new Set<string>());
  const body = useRef<THREE.Group>(null);
  const controls = useRef<ComponentRef<typeof OrbitControls>>(null);
  const direction = useMemo(() => new THREE.Vector3(), []);
  const cameraRay = useMemo(() => new THREE.Raycaster(), []);
  const cameraDirection = useMemo(() => new THREE.Vector3(), []);
  const position = useRef({ ...start });
  const elapsed = useRef(0);
  const [moving, setMoving] = useState(false);
  const active = useRef(false);

  useEffect(() => {
    const input = held.current;
    const press = (event: KeyboardEvent) => {
      if (
        !keys.has(event.code) ||
        event.altKey ||
        event.ctrlKey ||
        event.metaKey
      )
        return;
      if (
        event.target instanceof HTMLElement &&
        event.target.closest("input, select, textarea, [contenteditable]")
      )
        return;
      event.preventDefault();
      input.add(event.code);
    };
    const release = (event: KeyboardEvent) => input.delete(event.code);
    const blur = () => input.clear();
    window.addEventListener("keydown", press);
    window.addEventListener("keyup", release);
    window.addEventListener("blur", blur);
    return () => {
      window.removeEventListener("keydown", press);
      window.removeEventListener("keyup", release);
      window.removeEventListener("blur", blur);
    };
  }, []);

  useFrame(({ camera, scene }, delta) => {
    const input = held.current;
    const has = (primary: string, alternative: string) =>
      Number(input.has(primary) || input.has(alternative));
    const forward = has("KeyW", "ArrowUp") - has("KeyS", "ArrowDown");
    const right = has("KeyD", "ArrowRight") - has("KeyA", "ArrowLeft");
    const p = position.current;
    const previousX = p.x;
    const previousY = p.y;
    camera.getWorldDirection(direction);
    direction.y = 0;
    direction.normalize();
    if (forward || right) {
      const distance = (4 * Math.min(delta, 0.05)) / Math.hypot(forward, right);
      const x = (direction.x * forward - direction.z * right) * distance;
      const y = (direction.z * forward + direction.x * right) * distance;
      if (walkable({ x: p.x + x, y: p.y })) p.x += x;
      if (walkable({ x: p.x, y: p.y + y })) p.y += y;
    }

    const dx = p.x - previousX;
    const dy = p.y - previousY;
    const nextMoving = dx !== 0 || dy !== 0;
    if (nextMoving !== active.current) {
      active.current = nextMoving;
      setMoving(nextMoving);
    }
    if (nextMoving && body.current) {
      body.current.position.x = p.x;
      body.current.position.z = p.y;
      body.current.rotation.y = Math.atan2(dx, dy);
      camera.position.x += dx;
      camera.position.z += dy;
      controls.current?.target.set(p.x, 1.3, p.y);
      controls.current?.update();
    }
    if (body.current) {
      const previousHeight = body.current.position.y;
      body.current.position.y = THREE.MathUtils.damp(
        previousHeight,
        hanoiFootHeight(p),
        16,
        delta,
      );
      camera.position.y += body.current.position.y - previousHeight;
      controls.current?.target.set(p.x, body.current.position.y + 1.3, p.y);
      controls.current?.update();
    }
    const gate = scene.getObjectByName("hanoi:dac_nguyet_lau");
    const target = controls.current?.target;
    if (gate && target) {
      const distance = cameraDirection
        .subVectors(camera.position, target)
        .length();
      cameraRay.set(target, cameraDirection.normalize());
      cameraRay.near = 0.15;
      cameraRay.far = distance;
      const hit = cameraRay.intersectObject(gate, true)[0];
      if (hit)
        camera.position
          .copy(target)
          .addScaledVector(cameraDirection, Math.max(0.5, hit.distance - 0.65));
    }
    elapsed.current += delta;
    if (elapsed.current >= 0.1) {
      elapsed.current = 0;
      onMove({ ...p }, Math.atan2(direction.x, -direction.z));
    }
  });

  return (
    <>
      <group ref={body} position={[start.x, hanoiFootHeight(start), start.y]}>
        <Character
          {...SAMPLE_LOOKS[0]!}
          action={moving ? "walk" : "idle"}
          speed={4}
        />
      </group>
      <OrbitControls
        ref={controls}
        target={[start.x, 1.3, start.y]}
        enablePan={false}
        enableDamping={false}
        minDistance={3.2}
        maxDistance={12}
        maxPolarAngle={Math.PI / 2.12}
      />
    </>
  );
}
