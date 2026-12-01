import { useFrame } from "@react-three/fiber";
import { useMemo, useRef } from "react";
import * as THREE from "three/webgpu";
import { MARRIAGE_RING } from "@avoria/game-config";
import { useDispose } from "./hooks/use-dispose";

const MARRIAGE_COLORS: Readonly<Record<string, string>> = {
  [MARRIAGE_RING.SILVER]: "#e5efff",
  [MARRIAGE_RING.GOLD]: "#ffd479",
  [MARRIAGE_RING.DIAMOND]: "#a9e8ff",
};

interface MarriageHeartsProps {
  ringCode: string;
  inRange: () => boolean;
}

export function MarriageHearts({ ringCode, inRange }: MarriageHeartsProps) {
  const group = useRef<THREE.Group>(null);
  const geometry = useMemo(() => {
    const heart = new THREE.Shape();
    heart.moveTo(0, -0.7);
    heart.bezierCurveTo(-1.5, 0.25, -0.65, 1.15, 0, 0.55);
    heart.bezierCurveTo(0.65, 1.15, 1.5, 0.25, 0, -0.7);
    return new THREE.ShapeGeometry(heart, 6);
  }, []);
  const material = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        color: MARRIAGE_COLORS[ringCode] ?? "#f89bb0",
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.9,
        depthWrite: false,
      }),
    [ringCode],
  );
  useDispose(geometry, (g) => g.dispose());
  useDispose(material, (m) => m.dispose());
  useFrame(({ clock, camera }) => {
    const current = group.current;
    if (!current) return;
    current.visible = inRange();
    if (!current.visible) return;
    const time = clock.elapsedTime;
    current.children.forEach((heart, i) => {
      const progress = (time * 0.7 + i / current.children.length) % 1;
      const angle = i * 2.4 + time;
      heart.position.set(
        Math.cos(angle) * 0.6,
        1.45 + progress,
        Math.sin(angle) * 0.6,
      );
      heart.lookAt(camera.position);
      heart.scale.setScalar(0.12 * Math.sin(progress * Math.PI));
    });
  });
  return (
    <group ref={group} visible={false} dispose={null}>
      {[0, 1, 2].map((id) => (
        <mesh key={id} geometry={geometry} material={material} />
      ))}
    </group>
  );
}
