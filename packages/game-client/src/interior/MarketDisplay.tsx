import { useGLTF } from "@react-three/drei";
import { Suspense, useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three/webgpu";
import { NPC_SHOP_FIXTURE, type NpcShopDef } from "@avoria/game-config";
import type { GameCommand, MarketGood } from "../bridge";
import { displayCount, modelFor } from "./market-stock";

type Market = Extract<GameCommand, { type: "marketStalls" }>;
type Batch = { poses: THREE.Matrix4[]; card?: MarketGood };
const root = "/models/props/cho/";

function arrange(def: NpcShopDef, market: Market | undefined, low: boolean) {
  const batches = new Map<string, Batch>();
  function add(key: string, pose: THREE.Matrix4, card?: MarketGood) {
    let batch = batches.get(key);
    if (!batch) {
      batch = { poses: [], card };
      batches.set(key, batch);
    }
    batch.poses.push(pose);
  }
  function display(item: MarketGood, base: THREE.Matrix4) {
    const model = modelFor(item.code);
    const count = displayCount(item.quantity, low || !model);
    if (!count) return;
    add("tray", base);
    if (!model) {
      for (let i = 0; i < count; i++) {
        const x = (i - (count - 1) / 2) * 0.25;
        const pose = base
          .clone()
          .multiply(new THREE.Matrix4().makeTranslation(x, 0.033, 0));
        pose.scale(new THREE.Vector3(0.68, 0.68, 0.68));
        add("plaque", pose);
        add("icon:" + item.code, pose, item);
      }
      return;
    }
    for (let i = 0; i < count; i++) {
      const back = i >= 3;
      const x = back
        ? (i - 3.5) * 0.28
        : (i - (Math.min(count, 3) - 1) / 2) * 0.253;
      const pose = new THREE.Matrix4().makeRotationY(Math.sin(i * 4) * 0.36);
      pose.setPosition(x, back ? 0.172 : 0.105, back ? -0.121 : 0.068);
      add(model, base.clone().multiply(pose));
    }
  }
  add("hall", new THREE.Matrix4());
  def.fixtures
    .filter((f) => f.kind === NPC_SHOP_FIXTURE.MARKET_STALL)
    .forEach((f, i) => {
      const base = new THREE.Matrix4().makeRotationY(
        f.x < def.w / 2 ? Math.PI / 2 : -Math.PI / 2,
      );
      base.setPosition(f.x + f.w / 2, 0, f.y + f.h / 2);
      add(i % 4 === 0 || i % 4 === 3 ? "terracotta" : "indigo", base);
      const goods = market?.stalls[i]?.goods;
      if (!goods?.length) {
        add("closed", base);
        return;
      }
      goods.forEach((item, j) => {
        const back = j >= 2;
        const x =
          goods.length === 1 || (goods.length === 3 && back)
            ? 0
            : j % 2
              ? 0.5
              : -0.5;
        const shelf = new THREE.Matrix4().makeTranslation(
          x,
          back ? 1.245 : 0.885,
          back ? 1.37 : 2,
        );
        display(item, base.clone().multiply(shelf));
      });
    });
  const items = market?.counterGoods.filter((item) => item.quantity > 0) ?? [];
  // Reserve the centre for the vendor and the left corner for the desk plant.
  const left = Math.floor(items.length / 2);
  const spacing = Math.min(
    0.85,
    (def.desk.w / 2 - 0.45) / Math.max(1, items.length - left),
  );
  items.forEach((item, i) => {
    const x =
      def.counter.x + (i < left ? -0.36 : 0.36) + spacing * (i - left + 0.5);
    const scale = Math.min(1, spacing * 1.05);
    const pose = new THREE.Matrix4().makeScale(scale, scale, scale);
    display(item, pose.setPosition(x, 1.147, def.counter.y));
  });
  return [...batches];
}

function ModelBatch({
  model,
  poses,
}: {
  model: string;
  poses: THREE.Matrix4[];
}) {
  const { scene } = useGLTF(root + model + ".glb", false, true);
  const source = scene.children[0] as THREE.Mesh;
  const batch = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const mesh = batch.current!;
    const matrix = new THREE.Matrix4();
    poses.forEach((pose, i) =>
      mesh.setMatrixAt(i, matrix.multiplyMatrices(pose, source.matrix)),
    );
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [poses, source]);
  return (
    <instancedMesh
      ref={batch}
      args={[source.geometry, source.material, poses.length]}
      dispose={null}
    />
  );
}

function IconBatch({
  item,
  poses,
}: {
  item: MarketGood;
  poses: THREE.Matrix4[];
}) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const material = useRef<THREE.MeshBasicMaterial>(null);
  useLayoutEffect(() => {
    const offset = new THREE.Matrix4().makeTranslation(0, 0.309, 0.034);
    const mesh = ref.current!;
    poses.forEach((pose, i) =>
      mesh.setMatrixAt(i, offset.clone().premultiply(pose)),
    );
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [poses]);
  useLayoutEffect(() => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 256;
    const ctx = canvas.getContext("2d")!;
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    const mat = material.current!;
    mat.map = texture;
    mat.needsUpdate = true;
    ctx.fillStyle = "#fff2cf";
    ctx.font = "bold 34px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(item.name, 128, 140, 244);
    const img = new Image();
    if (item.icon) {
      img.onload = () => {
        ctx.clearRect(0, 0, 256, 256);
        ctx.drawImage(img, 0, 0, 256, 256);
        texture.needsUpdate = true;
      };
      img.src = item.icon;
    }
    return () => {
      img.onload = null;
      texture.dispose();
    };
  }, [item.icon, item.name]);
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, poses.length]}>
      <planeGeometry args={[0.313, 0.313]} />
      <meshBasicMaterial ref={material} transparent />
    </instancedMesh>
  );
}

export function MarketDisplay({
  def,
  market,
  low,
}: {
  def: NpcShopDef;
  market?: Market;
  low: boolean;
}) {
  const batches = useMemo(() => arrange(def, market, low), [def, market, low]);
  return batches.map(([key, { poses, card }]) => (
    <Suspense key={key} fallback={null}>
      {card ? (
        <IconBatch item={card} poses={poses} />
      ) : (
        <ModelBatch model={key} poses={poses} />
      )}
    </Suspense>
  ));
}
