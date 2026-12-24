import { Html } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  NPC_SHOP_FIXTURE,
  PET_SPECIES,
  POI_SERVICE,
  type NpcShopDef,
} from "@avoria/game-config";
import { CONTEXT_ACTION, type GameCommand, type GameBridge } from "../bridge";
import { useContextInteraction } from "../hooks/use-context-interaction";
import { HomePets } from "../PetCompanion";
import { MarketDisplay } from "./MarketDisplay";
import { ShopFurniture } from "./ShopFurniture";
import { TailorDecor } from "./TailorDecor";
import {
  Plant,
  RoomShell,
  ZoneSign,
  useKeyE,
  useRoomDoor,
} from "./shell";

const SHOP_STYLE = {
  [POI_SERVICE.VET]: {
    wall: "#ffeccf",
    side: "#fff0d4",
    floor: "#e7d3b6",
    action: "Mở dịch vụ thú y",
  },
  [POI_SERVICE.TAILOR]: {
    wall: "#e5c7b9",
    side: "#f8f0df",
    floor: "#cfad87",
    action: "Xem trang phục",
  },
  [POI_SERVICE.SALON]: {
    wall: "#ffe4bb",
    side: "#ffedcc",
    floor: "#d4b8a6",
    action: "Mở dịch vụ gội đầu",
  },
  [POI_SERVICE.MARKET]: {
    wall: "#e4bd89",
    side: "#e8ce9e",
    floor: "#bc8a6a",
    action: "Xem hàng của Bác Ba",
  },
};

const SIGN_HEIGHT = 2.54;
const COUNTER_RANGE = 2.1;
const PLAYGROUND_HEIGHT = 0.29;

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
  const inMarket = def.service === POI_SERVICE.MARKET;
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
  const signs = useRef<({ button: HTMLButtonElement; height: number } | null)[]>([]);
  useFrame(({ camera, size }) => {
    // Keep the hanging signs in perspective and cap their size on short screens.
    stalls.forEach(({ x, z }, index) => {
      const sign = signs.current[index];
      if (!sign) return;
      const eye = camera.position;
      const distance = Math.hypot(eye.x - x, eye.y - SIGN_HEIGHT, eye.z - z);
      const scale = Math.min(1, (size.height * 0.118) / sign.height, 4.1 / distance, (size.width * 0.009) / distance);
      const value = scale.toFixed(2);
      if (sign.button.style.scale !== value) sign.button.style.scale = value;
    });
    const i = closest();
    if (i !== nearStall) setNearStall(i);
    const near = isNearCounter();
    if (near !== nearCounter) setNearCounter(near);
  });

  return (
    <>
      <hemisphereLight args={["#fff4dc", "#f4c4a3", lowQuality ? 2.95 : 2.31]} />
      {!lowQuality && (
        <directionalLight
          position={[def.w * 0.7, 7, def.d]}
          color="#fff3e4"
          intensity={inMarket ? 1.55 : 1.25}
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
      {inMarket && (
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
      {inMarket ? (
        <>
          <MarketDisplay def={def} market={market} low={lowQuality} />
          <group position={[def.desk.x + 0.4, 1.15, def.counter.y]} scale={0.29}>
            <Plant x={0} y={0} />
          </group>
        </>
      ) : (
        <ShopFurniture def={def} low={lowQuality} />
      )}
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
        <Html key={i} center position={[x, SIGN_HEIGHT, z]} zIndexRange={[15, 0]}
          style={{ pointerEvents: "none", width: "max-content" }}>
          <button
            ref={(button) => {
              signs.current[i] = button ? { button, height: button.offsetHeight } : null;
            }}
            type="button" className="sr-prompt" disabled={i !== nearStall}
            style={{ animation: "none", pointerEvents: i === nearStall ? "auto" : "none" }} onClick={openService}>
            {i === nearStall && <kbd>E</kbd>}
            {market.stalls[i]?.label ?? "Treo bán ở đây"}
          </button>
        </Html>
      ))}
      {market && <Html center position={[def.counter.x, 0.72, def.desk.y + def.desk.h]} distanceFactor={5}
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
