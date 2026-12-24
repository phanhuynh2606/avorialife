"use client";

import { useFrame } from "@react-three/fiber";
import { useAnimations, useGLTF } from "@react-three/drei";
import { useEffect, useMemo } from "react";
import { clone } from "three/addons/utils/SkeletonUtils.js";
import * as THREE from "three/webgpu";
import { slotsOf, type Catalog } from "@avoria/game-config/wardrobe";
import { OutfitParts, relaxHands, retarget, wardrobeUrl } from "@avoria/game-client/outfit";

const MALE01 = "/models/characters/rest-skeleton.glb";
const ANIMS = "/models/characters/anims.glb?v=jog-20261210-2";
const pinned = Number(
  new URLSearchParams(window.location.search).get("t") ?? NaN,
);

interface AvatarProps {
  catalog: Catalog;
  files: string[];
  clip: string;
  colors: Record<string, string>;
  close: boolean;
}

export default function Avatar({
  catalog,
  files,
  clip,
  colors,
  close,
}: AvatarProps) {
  const { scene } = useGLTF(wardrobeUrl(catalog, "base"), true);
  const { animations } = useGLTF(ANIMS);
  const ref = useGLTF(MALE01, true).scene;
  const model = useMemo(() => {
    const copy = clone(scene);
    relaxHands(copy, ref);
    return copy;
  }, [scene, ref]);
  const clips = useMemo(
    () => retarget(animations, model, ref),
    [animations, model, ref],
  );
  const { actions } = useAnimations(clips, model);
  useEffect(() => {
    const a = actions[clip];
    a?.reset().fadeIn(0.2).play();
    if (a && Number.isFinite(pinned)) {
      a.time = a.getClip().duration * THREE.MathUtils.clamp(pinned, 0, 1);
      a.paused = true;
    }
    return () => {
      a?.stop();
    };
  }, [actions, clip]);

  const slots = useMemo(() => slotsOf(catalog, files), [catalog, files]);

  const head = useMemo(() => model.getObjectByName("mixamorigHead"), [model]);
  const center = useMemo(() => new THREE.Vector3(), []);
  useFrame(() => {
    model.position.set(0, catalog.rules.lift(slots), 0);
    if (close && head && clip !== "rest") {
      // Cận mặt khi đang diễn clip: giữ đầu đứng yên giữa khung.
      model.position.sub(head.getWorldPosition(center));
      model.position.y += 1.4;
    }
  });
  return (
    <primitive object={model} dispose={null}>
      <OutfitParts catalog={catalog} model={model} files={files} colors={colors} />
    </primitive>
  );
}
