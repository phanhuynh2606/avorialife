import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three/webgpu";
import { useDispose } from "./hooks/use-dispose";
import { color, mix, positionLocal, smoothstep, uniform } from "three/tsl";

export function Rainbow({ sun, end, now }: { sun: [number, number, number]; end: string; now: string }) {
  const mesh = useRef<THREE.Mesh>(null);
  const expires = useMemo(() => performance.now() + Date.parse(end) - Date.parse(now), [end, now]);
  const { material, fade } = useMemo(() => {
    const t = positionLocal.xy.length().sub(29).div(4);
    const fade = uniform(1);
    const first = mix(color("#ae62ff"), color("#5255ff"), smoothstep(0, 1 / 6, t));
    const tint = ["#38dcff", "#56f087", "#ffef68", "#ff973d", "#ff5454"]
      .reduce((c, stop, i) => mix(c, color(stop), smoothstep((i + 1) / 6, (i + 2) / 6, t)), first);
    const alpha = smoothstep(0, 0.18, t).mul(smoothstep(0, 0.18, t.oneMinus())).mul(fade);
    const material = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false });
    material.colorNode = tint;
    material.opacityNode = alpha;
    return { material, fade };
  }, []);
  useDispose(material, (m) => m.dispose());
  const yaw = Math.atan2(sun[0], sun[2]);
  useFrame(({ camera }) => {
    fade.value = 0.55 * THREE.MathUtils.clamp((expires - performance.now()) / 120000, 0, 1);
    mesh.current!.position.copy(camera.position);
    mesh.current!.translateZ(-135);
  });
  return (
    <mesh ref={mesh} rotation-y={yaw}>
      <ringGeometry args={[29, 33, 128, 1, 0, Math.PI]} />
      <primitive object={material} attach="material" />
    </mesh>
  );
}
