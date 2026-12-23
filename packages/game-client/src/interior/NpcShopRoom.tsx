import { Html, useGLTF } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { Suspense, useLayoutEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three/webgpu";
import {
  MARKET_STOCK,
  NPC_SHOP_FIXTURE,
  PET_SPECIES,
  POI_SERVICE,
  type NpcShopDef,
} from "@avoria/game-config";
import { CONTEXT_ACTION, type GameCommand, type GameBridge } from "../bridge";
import { useContextInteraction } from "../hooks/use-context-interaction";
import { HomePets } from "../PetCompanion";
import { TailorDecor } from "./TailorDecor";
import {
  MARKET_WALL_H,
  RoomShell,
  SHOP_WALL_H,
  ZoneSign,
  useKeyE,
  useRoomDoor,
} from "./shell";

const SHOP_STYLE = {
  [POI_SERVICE.VET]: {
    wall: "#aed3c2",
    side: "#fff0d4",
    floor: "#e7d3b6",
    runner: "#b5d6bb",
    wood: "#ac7549",
    accent: "#447e6e",
    cushion: "#78a99c",
    action: "Mở dịch vụ thú y",
  },
  [POI_SERVICE.TAILOR]: {
    wall: "#e5c7b9",
    side: "#f8f0df",
    floor: "#cfad87",
    runner: "#e8d7ba",
    wood: "#87664d",
    accent: "#a66a79",
    cushion: "#82988a",
    action: "Xem trang phục",
  },
  [POI_SERVICE.SALON]: {
    wall: "#acafc8",
    side: "#f2e4da",
    floor: "#d4b8a6",
    runner: "#c2b3cf",
    wood: "#92694f",
    accent: "#6e658c",
    cushion: "#8f80a5",
    action: "Mở dịch vụ gội đầu",
  },
  [POI_SERVICE.MARKET]: {
    wall: "#e4bd89",
    side: "#e8ce9e",
    floor: "#bc8a6a",
    runner: "#d4a775",
    wood: "#83593f",
    accent: "#706f54",
    cushion: "#c27d52",
    action: "Xem hàng của Bác Ba",
  },
};

const DISPLAY_COLORS = ["#b86662", "#669988", "#ebc277", "#8b7aa1"];
const IVORY = "#f5e6d0";
const METAL = "#c49a6a";
const MIRROR_COLOR = "#b6cdd2";
const COUNTER_RANGE = 2.1;
const PLAYGROUND_HEIGHT = 0.29;

type Vec3 = [number, number, number];
type Shape = "box" | "sphere" | "cylinder" | "cone" | "lamp";
interface Part {
  position: Vec3;
  size: Vec3;
  color: string;
  tilt: number;
}

interface NpcShopRoomProps {
  code: string;
  def: NpcShopDef;
  bridge: GameBridge;
  lowQuality: boolean;
}

export function NpcShopRoom({
  code,
  def,
  bridge,
  lowQuality,
}: NpcShopRoomProps) {
  const player = useRoomDoor(bridge, code);
  const [nearCounter, setNearCounter] = useState(false);
  const [market, setMarket] = useState<Extract<GameCommand, { type: "marketStalls" }>>();
  const [nearStall, setNearStall] = useState(-1);
  useLayoutEffect(() => {
    if (def.service !== POI_SERVICE.MARKET) return;
    return bridge.onCommand((cmd) => {
      if (cmd.type === "marketStalls") setMarket(cmd);
    });
  }, [bridge, def.service]);
  const stalls = useMemo(() => def.fixtures
    .filter((f) => f.kind === NPC_SHOP_FIXTURE.MARKET_STALL)
    .map((f) => ({ x: f.x < def.w / 2 ? f.x + f.w : f.x, z: f.y + f.h / 2 })), [def]);
  const distance = (s: { x: number; z: number }) => Math.hypot(player.x - s.x, player.z - s.z);
  const closest = () => {
    let index = -1;
    let range = COUNTER_RANGE;
    stalls.forEach((stall, i) => {
      const d = distance(stall);
      if (d < range) { range = d; index = i; }
    });
    return index;
  };
  const style = SHOP_STYLE[def.service];
  const furnishings = useMemo(() => buildFurnishings(def), [def]);
  const playground = def.fixtures.find(
    (fixture) => fixture.kind === NPC_SHOP_FIXTURE.PET_PLAYGROUND,
  );
  const isNearCounter = () =>
    player.z >= def.desk.y + def.desk.h &&
    Math.hypot(player.x - def.counter.x, player.z - def.counter.y) <=
      COUNTER_RANGE;
  const openService = () => {
    const i = closest();
    if (i >= 0 && market) {
      bridge.emit({ type: "openCityPoi", code: def.poi, marketTarget: market.stalls[i]?.id ?? "mine" });
    } else if (isNearCounter()) {
      bridge.emit({ type: "openCityPoi", code: def.poi, marketTarget: def.service === POI_SERVICE.MARKET ? "npc" : undefined });
    }
  };
  useKeyE(openService);
  useContextInteraction(bridge, () => {
    const i = closest();
    return market && i >= 0 ? {
      id: `stall:${i}`, kind: CONTEXT_ACTION.TALK,
      distance: distance(stalls[i]!), activate: openService,
    } : null;
  });
  useContextInteraction(bridge, () => isNearCounter() ? {
    id: `counter:${code}`, kind: CONTEXT_ACTION.TALK,
    distance: Math.hypot(player.x - def.counter.x, player.z - def.counter.y),
    activate: openService,
  } : null);
  useFrame(() => {
    const i = closest();
    if (i !== nearStall) setNearStall(i);
    const near = isNearCounter();
    if (near !== nearCounter) setNearCounter(near);
  });

  return (
    <>
      <hemisphereLight args={["#fff2df", "#a89caf", lowQuality ? 1.9 : 1.35]} />
      {!lowQuality && (
        <directionalLight
          position={[def.w * 0.7, 7, def.d]}
          color="#fff3e4"
          intensity={1.25}
        />
      )}
      <RoomShell
        code={code}
        npc={def.npc}
        counterLabel={def.counterLabel}
        backWall={style.wall}
        sideWall={style.side}
      />
      {def.service === POI_SERVICE.TAILOR && <TailorDecor def={def} />}
      {def.service === POI_SERVICE.MARKET && (
        <ZoneSign name={def.name} x={def.w / 2} y={0.3} h={3.15} size={4.9} />
      )}
      <mesh
        rotation-x={-Math.PI / 2}
        position={[def.w / 2, 0, def.d / 2]}
        receiveShadow
      >
        <planeGeometry args={[def.w, def.d]} />
        <meshStandardMaterial color={style.floor} roughness={0.83} />
      </mesh>
      {def.service === POI_SERVICE.MARKET && (
        <Suspense fallback={null}>
          {[MARKET_STOCK.PRODUCE, MARKET_STOCK.POTTERY].map((stock) => (
            <MarketStalls key={stock} def={def} stock={stock} lowQuality={lowQuality} />
          ))}
        </Suspense>
      )}
      {furnishings.box.length > 0 && (
        <InstanceBatch shape="box" parts={furnishings.box} />
      )}
      {furnishings.sphere.length > 0 && (
        <InstanceBatch shape="sphere" parts={furnishings.sphere} />
      )}
      {furnishings.cylinder.length > 0 && (
        <InstanceBatch shape="cylinder" parts={furnishings.cylinder} />
      )}
      {furnishings.cone.length > 0 && (
        <InstanceBatch shape="cone" parts={furnishings.cone} />
      )}
      <InstanceBatch shape="lamp" parts={furnishings.lamp} />
      {playground &&
        def.pets?.map((species, i, pets) => {
          const x = playground.x + (playground.w * (i + 0.5)) / pets.length;
          const y = playground.y + playground.h * 0.55;
          return (
            <group key={species} position={[x, PLAYGROUND_HEIGHT, y]}>
              <group scale={1.5} rotation-y={-0.7}>
                <HomePets pets={[{ id: species, species, name: PET_SPECIES[species].name }]} />
              </group>
              <ZoneSign
                name={PET_SPECIES[species].name.split(" (")[0]!}
                x={0}
                y={0.9}
                h={0.24}
                size={1.65}
              />
            </group>
          );
        })}
      {market && stalls.map(({ x, z }, i) => (
        <Html key={i} center position={[x, 1.52, z]} distanceFactor={8} zIndexRange={[15, 0]}
          style={{ pointerEvents: "none", width: "max-content" }}>
          <button type="button" className="sr-prompt" disabled={i !== nearStall}
            style={{ animation: "none", pointerEvents: i === nearStall ? "auto" : "none" }} onClick={openService}>
            {i === nearStall && <kbd>E</kbd>}
            {market.stalls[i]?.label ?? "Treo bán ở đây"}
          </button>
        </Html>
      ))}
      {market && <Html center position={[def.counter.x, 1.1, def.counter.y]} distanceFactor={5}
        style={{ pointerEvents: "none", width: "max-content" }} zIndexRange={[14, 0]}>{market.counter}</Html>}
      {nearCounter && (
        <Html
          center
          position={[def.counter.x, 1.65, def.desk.y + def.desk.h]}
          zIndexRange={[20, 0]}
        >
          <button type="button" className="sr-prompt" onClick={openService}>
            <kbd>E</kbd> {style.action}
          </button>
        </Html>
      )}
    </>
  );
}

function MarketStalls({
  def,
  stock,
  lowQuality,
}: Pick<NpcShopRoomProps, "def" | "lowQuality"> & { stock: string }) {
  const fixtures = useMemo(
    () => def.fixtures.filter((f) => f.stock === stock),
    [def, stock],
  );
  const url = "/models/props/cho/" + stock;
  return (
    <>
      <StallBatch fixtures={fixtures} width={def.w} url={url + ".glb"} />
      {!lowQuality && (
        <StallBatch fixtures={fixtures} width={def.w} url={url + "_extra.glb"} />
      )}
    </>
  );
}

function StallBatch({
  fixtures,
  width,
  url,
}: { fixtures: NpcShopDef["fixtures"]; width: number; url: string }) {
  const { scene } = useGLTF(url, false, true);
  const model = scene.children[0] as THREE.Mesh;
  const batch = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const mesh = batch.current!;
    const pose = new THREE.Matrix4();
    fixtures.forEach(({ x, y, w, h }, i) => {
      pose.makeRotationY(x < width / 2 ? Math.PI / 2 : -Math.PI / 2);
      pose.setPosition(x + w / 2, 0, y + h / 2);
      // gltfpack stores the position decode transform on the mesh.
      mesh.setMatrixAt(i, pose.multiply(model.matrix));
    });
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [fixtures, model, width]);
  return (
    <instancedMesh
      ref={batch}
      args={[model.geometry, model.material, fixtures.length]}
      dispose={null}
    />
  );
}

function InstanceBatch({ shape, parts }: { shape: Shape; parts: Part[] }) {
  const batch = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const mesh = batch.current!;
    const matrix = new THREE.Object3D();
    const color = new THREE.Color();
    parts.forEach((part, index) => {
      matrix.position.set(...part.position);
      matrix.scale.set(...part.size);
      matrix.rotation.z = part.tilt;
      matrix.updateMatrix();
      mesh.setMatrixAt(index, matrix.matrix);
      mesh.setColorAt(index, color.set(part.color));
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [parts]);
  return (
    <instancedMesh ref={batch} args={[undefined, undefined, parts.length]}>
      {shape === "sphere" && <sphereGeometry args={[0.5, 12, 8]} />}
      {shape === "cylinder" && <cylinderGeometry args={[0.5, 0.5, 1, 12]} />}
      {shape === "cone" && <cylinderGeometry args={[0.25, 0.5, 1, 12]} />}
      {(shape === "box" || shape === "lamp") && <boxGeometry />}
      {shape === "lamp" ? (
        <meshStandardMaterial
          emissive="#ffe4b5"
          emissiveIntensity={0.85}
          roughness={0.55}
        />
      ) : (
        <meshStandardMaterial roughness={0.66} />
      )}
    </instancedMesh>
  );
}

function buildFurnishings(def: NpcShopDef) {
  const parts: Record<Shape, Part[]> = {
    box: [],
    sphere: [],
    cylinder: [],
    cone: [],
    lamp: [],
  };
  const add = (
    shape: Shape,
    color: string,
    position: Vec3,
    size: Vec3,
    tilt = 0,
  ) => parts[shape].push({ position, size, color, tilt });
  const { w, d, desk, counter } = def;
  const { wood, accent, cushion, runner, floor } = SHOP_STYLE[def.service];
  const market = def.service === POI_SERVICE.MARKET;
  const ceiling = market ? MARKET_WALL_H : SHOP_WALL_H;
  const seam = `#${new THREE.Color(floor).multiplyScalar(0.85).getHexString()}`;
  const floorSpacing = def.service === POI_SERVICE.TAILOR ? 0.75 : 1.6;
  for (let x = floorSpacing; x < w; x += floorSpacing) {
    add("box", seam, [x, 0.001, d / 2], [0.022, 0.002, d]);
  }
  if (def.service !== POI_SERVICE.TAILOR) {
    for (let z = floorSpacing; z < d; z += floorSpacing) {
      add("box", seam, [w / 2, 0.001, z], [w, 0.002, 0.022]);
    }
  }
  if (!market) {
    add("box", runner, [w / 2, 0.008, d * 0.6], [2.6, 0.012, d * 0.6]);
    for (const offset of [-1.19, 1.19]) {
      add(
        "box",
        accent,
        [w / 2 + offset, 0.015, d * 0.6],
        [0.045, 0.003, d * 0.58],
      );
    }
  }
  for (const x of [w * 0.26, w * 0.74]) {
    add("box", wood, [x, 2.92, 0.045], [2.45, 1.53, 0.09]);
    add("box", "#bfcfc9", [x, 2.92, 0.093], [2.21, 1.3, 0.04]);
    add("box", "#e1e3d1", [x, 3.13, 0.118], [2.18, 0.85, 0.018]);
    add("box", wood, [x, 2.92, 0.136], [0.085, 1.3, 0.055]);
    add("box", wood, [x, 2.92, 0.136], [2.21, 0.085, 0.055]);
    add("box", wood, [x, 2.15, 0.14], [2.58, 0.12, 0.25]);
  }
  for (const x of [w * 0.29, w * 0.71]) {
    for (const z of [d * 0.25, d * 0.53, d * 0.8]) {
      add("box", wood, [x, ceiling - 0.045, z], [2.4, 0.09, 0.36]);
      add("lamp", IVORY, [x, ceiling - 0.105, z], [2.2, 0.04, 0.24]);
    }
  }
  if (market) {
    add("box", accent, [w / 2, 4.35, 0.07], [5.5, 0.95, 0.14]);
    for (let slat = -5; slat <= 5; slat += 1) {
      add("box", IVORY, [w / 2 + slat * 0.47, 4.35, 0.16], [0.08, 0.82, 0.07]);
    }
    for (const z of [0.16, 0.38, 0.6, 0.82].map((row) => d * row)) {
      add("box", accent, [w / 2, ceiling - 0.25, z], [w, 0.37, 0.24]);
      add("cylinder", accent, [w / 2, ceiling - 0.73, z], [0.075, 0.65, 0.075]);
      add("cone", accent, [w / 2, ceiling - 1.08, z], [0.76, 0.25, 0.76]);
      add("lamp", IVORY, [w / 2, ceiling - 1.21, z], [0.42, 0.045, 0.42]);
    }
  }
  for (const offset of [-0.32, 0, 0.32]) {
    add(
      "box",
      accent,
      [counter.x + desk.w * offset, 0.55, desk.y + desk.h - 0.024],
      [desk.w * 0.27, 0.72, 0.05],
    );
  }
  add("cylinder", IVORY, [desk.x + 0.4, 1.29, counter.y], [0.27, 0.28, 0.27]);
  for (const tilt of [-0.4, 0.1, 0.55]) {
    add(
      "sphere",
      "#5d906c",
      [desk.x + 0.4, 1.53, counter.y],
      [0.12, 0.32, 0.14],
      tilt,
    );
  }
  for (const fixture of def.fixtures) {
    const { w: width, h: depth, kind } = fixture;
    if (kind === NPC_SHOP_FIXTURE.MANNEQUINS) continue;
    const x = fixture.x + width / 2;
    const z = fixture.y + depth / 2;
    const base = (height: number, color = wood) =>
      add("box", color, [x, height / 2, z], [width, height, depth]);

    if (kind === NPC_SHOP_FIXTURE.MARKET_STALL) {
      if (
        fixture.stock === MARKET_STOCK.PRODUCE ||
        fixture.stock === MARKET_STOCK.POTTERY
      ) continue;
      const aisle = x < w / 2 ? 1 : -1;
      const sellerSide = x - aisle * width * 0.41;
      const counterX = x + aisle * width * 0.26;
      base(0.15, "#a77750");
      add("box", wood, [counterX, 0.51, z], [width * 0.37, 0.76, depth - 0.18]);
      add(
        "box",
        IVORY,
        [counterX, 0.92, z],
        [width * 0.41, 0.11, depth - 0.12],
      );
      add("box", wood, [sellerSide, 0.9, z], [0.16, 1.54, depth - 0.3]);
      for (const side of [-1, 1]) {
        for (const across of [-1, 1]) {
          add(
            "box",
            wood,
            [x + across * width * 0.43, 1.38, z + side * depth * 0.43],
            [0.12, 2.48, 0.12],
          );
        }
      }
      const canopy =
        fixture.stock === MARKET_STOCK.FABRIC ? "#727c9f" : "#a85549";
      for (let stripe = 0; stripe < 7; stripe += 1) {
        add(
          "box",
          stripe % 2 ? IVORY : canopy,
          [x, 2.64, fixture.y + ((stripe + 0.5) * depth) / 7],
          [width - 0.15, 0.09, depth / 7],
          -aisle * 0.06,
        );
      }
      for (let batch = 0; batch < 4; batch += 1) {
        const itemZ = z + (batch - 1.5) * 0.49;
        const color = DISPLAY_COLORS[batch]!;
        switch (fixture.stock) {
          case MARKET_STOCK.FABRIC:
            add("box", color, [counterX, 1.05, itemZ], [0.59, 0.14, 0.36]);
            add("box", runner, [counterX, 1.16, itemZ], [0.46, 0.1, 0.31]);
            break;
          case MARKET_STOCK.BASKETS:
            add(
              "cylinder",
              "#c49b62",
              [counterX, 1.1, itemZ],
              [0.39, 0.23, 0.36],
            );
            add("cylinder", wood, [counterX, 1.22, itemZ], [0.32, 0.04, 0.29]);
            break;
        }
      }
    } else if (kind === NPC_SHOP_FIXTURE.PET_PLAYGROUND) {
      base(0.2);
      add("box", "#8eaf76", [x, 0.245, z], [width, 0.09, depth]);
      add("box", IVORY, [x, 0.66, fixture.y + 0.12], [width, 0.13, 0.14]);
      for (let i = 0; i <= 12; i++) {
        add(
          "box",
          IVORY,
          [
            fixture.x + 0.09 + ((width - 0.18) * i) / 12,
            0.54,
            fixture.y + 0.12,
          ],
          [0.13, 0.5, 0.16],
        );
      }
      for (const side of [-1, 1]) {
        add(
          "box",
          IVORY,
          [x + side * (width / 2 - 0.08), 0.61, z - 0.48],
          [0.16, 0.2, depth - 0.96],
        );
        add(
          "cylinder",
          accent,
          [x + side * width * 0.33, 0.34, z + 0.8],
          [0.46, 0.1, 0.46],
        );
        add(
          "sphere",
          "#e1a66d",
          [x + side * width * 0.24, 0.41, z - 0.95],
          [0.24, 0.24, 0.24],
        );
      }
    } else if (kind === NPC_SHOP_FIXTURE.EXAM_TABLE) {
      base(0.16, accent);
      add("box", IVORY, [x, 0.48, z], [width * 0.65, 0.64, depth * 0.7]);
      add("box", wood, [x, 0.83, z], [width, 0.12, depth]);
      add("box", cushion, [x, 0.97, z], [width - 0.15, 0.21, depth - 0.15]);
      add("box", IVORY, [x - 0.8, 1.08, z], [0.72, 0.04, depth - 0.2]);
    } else if (
      kind === NPC_SHOP_FIXTURE.FITTING_MIRROR ||
      kind === NPC_SHOP_FIXTURE.STYLING_STATION
    ) {
      const fitting = kind === NPC_SHOP_FIXTURE.FITTING_MIRROR;
      const mirrorZ = fixture.y + 0.22;
      base(0.13);
      add("box", METAL, [x, 1.43, mirrorZ], [width - 0.38, 2.45, 0.17]);
      add(
        "box",
        MIRROR_COLOR,
        [x, 1.54, mirrorZ + 0.09],
        [width - 0.57, 2.05, 0.05],
      );
      add(
        "box",
        "#dce8e7",
        [x - 0.18, 1.59, mirrorZ + 0.12],
        [0.09, 1.13, 0.02],
        -0.4,
      );
      if (!fitting) {
        add(
          "box",
          IVORY,
          [x, 0.84, mirrorZ + 0.24],
          [width - 0.23, 0.12, 0.54],
        );
        add("cylinder", METAL, [x, 0.33, z + 0.54], [0.48, 0.44, 0.48]);
        add("sphere", cushion, [x, 0.62, z + 0.54], [0.92, 0.33, 0.82]);
        add("sphere", accent, [x, 0.98, z + 0.85], [0.85, 0.83, 0.29]);
      }
    } else if (kind === NPC_SHOP_FIXTURE.WASH_STATION) {
      base(0.13);
      add("box", wood, [x, 0.54, fixture.y + 0.48], [0.83, 0.82, 0.73]);
      add("sphere", IVORY, [x, 0.98, fixture.y + 0.5], [1.05, 0.55, 0.93]);
      add("sphere", "#82979e", [x, 1.21, fixture.y + 0.5], [0.79, 0.12, 0.64]);
      add("cylinder", METAL, [x, 1.26, fixture.y + 0.16], [0.1, 0.25, 0.1]);
      add("box", wood, [x, 0.37, z + 0.45], [0.83, 0.48, 1.02]);
      add("sphere", cushion, [x, 0.64, z + 0.54], [1.08, 0.28, 1.4]);
      add("sphere", accent, [x, 0.79, z - 0.06], [1.04, 0.49, 0.85]);
    } else if (kind === NPC_SHOP_FIXTURE.SOFA) {
      base(0.29, accent);
      add("box", accent, [x, 0.78, fixture.y + 0.2], [width, 0.82, 0.4]);
      for (const side of [-1, 1]) {
        add(
          "sphere",
          cushion,
          [x + side * width * 0.21, 0.45, z + 0.05],
          [width * 0.43, 0.32, depth * 0.8],
        );
        add(
          "sphere",
          accent,
          [x + side * (width / 2 - 0.17), 0.63, z],
          [0.34, 0.46, depth * 0.94],
        );
        add(
          "box",
          runner,
          [x + side * width * 0.27, 0.88, z - 0.18],
          [0.44, 0.44, 0.15],
          side * 0.15,
        );
      }
    } else {
      base(0.21);
      add("box", wood, [x, 1.19, fixture.y + 0.12], [width, 2, 0.24]);
      for (const tier of [0.45, 1.03, 1.61]) {
        add("box", wood, [x, tier, z], [width, 0.13, depth]);
        for (let i = 0; i < 8; i++) {
          const itemX = fixture.x + (width * (i + 0.5)) / 8;
          const color = DISPLAY_COLORS[i % DISPLAY_COLORS.length]!;
          if (kind === NPC_SHOP_FIXTURE.FABRIC) {
            add(
              "cylinder",
              color,
              [itemX, tier + 0.24, z],
              [0.35, 0.48, 0.35],
              Math.PI / 2,
            );
            add(
              "cylinder",
              IVORY,
              [itemX + 0.13, tier + 0.24, z],
              [0.11, 0.25, 0.11],
              Math.PI / 2,
            );
          } else {
            const bottle = kind === NPC_SHOP_FIXTURE.COSMETICS;
            add(
              bottle ? "cylinder" : "box",
              color,
              [itemX, tier + 0.24, z],
              [bottle ? 0.19 : 0.32, 0.35, 0.24],
            );
            add(
              bottle ? "cylinder" : "box",
              IVORY,
              [itemX, tier + (bottle ? 0.44 : 0.26), z + (bottle ? 0 : 0.126)],
              bottle ? [0.12, 0.07, 0.12] : [0.16, 0.12, 0.02],
            );
          }
        }
      }
    }
  }
  return parts;
}
