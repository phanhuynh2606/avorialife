"use client";

// Trang so mô hình với bảng thiết kế: nền xám phẳng + đèn studio dịu như ảnh mẫu, 3 góc máy cố định để chụp tự động.
// /lab/asset?m=papaya&v=3q|front|side&h=4&f=1 — v bỏ trống thì xoay tự do; h: chiều cao cây để lùi máy; f: tiến độ quả (khế).
// m=character&o=0|1|2&a=idle|walk: nhân vật với bộ đồ mẫu thứ o; o=all đứng cả 3 bộ cạnh nhau để so thay đồ.
import React from "react";
import * as THREE from "three/webgpu";
import { type NhaOngVariant, buildSalonKiosk, buildStreetProp, PROPS_ATLAS_URL, type StreetPropId, buildNhaOngGeometry, createNhaOngMaterial, createFoliageMaterial, Barn, Kennel, Character, FarmAnimal, FarmKennel, isFarmAnimalSpecies, FarmCrops, FarmNpcs, PondWater, Shop, Yard, SAMPLE_LOOKS, Tree, ToolProp, TOOL_IDS, type ToolId, type TreeKind } from "@avoria/game-client";
import { createGameBridge } from "@avoria/game-client/bridge";
import { FARM, FarmHerd, GameCanvas, NPC_ACTION, NpcModel, rendererInfo, type NpcAction } from "@avoria/game-client";
import { FARM_NPCS, LIVESTOCK_CONFIG, NPCS } from "@avoria/game-config";
import { PlotPanel } from "../../../components/PlotPanel";
import { LoadingScreen } from "../../../components/LoadingScreen";
import { Hud } from "../../../components/Hud";
import { NpcShopPanel } from "../../../components/NpcShopPanel";
import { InventoryPanel } from "../../../components/InventoryPanel";
import { GiftPanel, type RetentionData } from "../../../components/GiftPanel";
import { QuestPanel, type DailyQuestResponse, type WeeklyQuestResponse } from "../../../components/QuestPanel";
import { FriendsPanel, type FriendsData } from "../../../components/FriendsPanel";
import { OrdersPanel, type OrdersBoardData } from "../../../components/OrdersPanel";
import { MailPanel, type MailView } from "../../../components/MailPanel";
import { addAfterEffect, Canvas, extend, useThree } from "@react-three/fiber";
import { CameraControls, useGLTF } from "@react-three/drei";
import styles from "./npc-preview.module.css";
import { DecorLab } from "./DecorLab";

extend(THREE as never);

const BG = "#e6e6ea";
const NPC_ACTION_LABELS: Record<NpcAction, string> = {
  [NPC_ACTION.IDLE]: "Đứng yên",
  [NPC_ACTION.WALK]: "Đi",
  [NPC_ACTION.GREET]: "Chào",
  [NPC_ACTION.NOD]: "Gật đầu",
  [NPC_ACTION.LOOK_AROUND]: "Nhìn quanh",
  [NPC_ACTION.SIT]: "Ngồi",
  [NPC_ACTION.STAND_UP]: "Đứng dậy",
};
const LAB_BARNS = (["CHICKEN", "COW", "PIG", "FISH"] as const).flatMap((type) => {
  const max = LIVESTOCK_CONFIG[type].tiers?.at(-1);
  if (!max) return [];
  return [{
    type,
    tier: max.tier,
    animals: Array.from({ length: max.capacity }, (_, i) => type === "CHICKEN" && i % 2 ? "DUCK" : type),
  }];
});
const LAB_LAND_BARNS = LAB_BARNS.filter((barn) => barn.type !== "FISH");

function HerdStats({ output }: { output: React.RefObject<HTMLOutputElement | null> }) {
  const renderer = useThree((state) => state.gl) as unknown as THREE.WebGPURenderer;
  React.useEffect(() => {
    let start = performance.now(), frames = 0, calls = 0, triangles = 0;
    return addAfterEffect(() => {
      const { drawCalls, triangles: drawn } = renderer.info.render;
      if (!drawCalls) return;
      frames++;
      calls += drawCalls;
      triangles += drawn;
      const now = performance.now();
      if (now - start < 1000 || !output.current) return;
      output.current.value = JSON.stringify({
        backend: rendererInfo(renderer).backend,
        fps: Math.round(frames * 1000 / (now - start)),
        drawCalls: Math.round(calls / frames),
        triangles: Math.round(triangles / frames),
      });
      start = now;
      frames = calls = triangles = 0;
    });
  }, [output, renderer]);
  return null;
}

function FarmNpcPreviewPlayer({ near }: { near: boolean }) {
  const scene = useThree((state) => state.scene);
  React.useLayoutEffect(() => {
    const pos = (scene.userData.playerPos ??= new THREE.Vector3()) as THREE.Vector3;
    const [x, y, z] = FARM_NPCS.tin.position;
    if (near) pos.set(x + 0.5, y, z - 1.4);
    else pos.set(...FARM.spawn);
  }, [near, scene]);
  return null;
}
// Góc máy theo bảng: 3/4 nhìn chếch từ trên trước-trái; trước/hông gần trực giao (ống kính hẹp, đứng xa)
const VIEWS: Record<string, { pos: [number, number, number]; fov: number }> = {
  "3q": { pos: [-7, 4.8, 8.5], fov: 30 },
  front: { pos: [0, 2.1, 20], fov: 14 },
  side: { pos: [20, 2.1, 0], fov: 14 },
  top: { pos: [0, 11, 1.8], fov: 51 },
};

const COZY = ["Props/Prop_Soil_Tile", "Props/Prop_Soil_Tile_Watered", "Crops/Tomato/Tomato_S1_Seed", "Crops/Tomato/Tomato_S2_Sprout", "Crops/Tomato/Tomato_S3_Young", "Crops/Tomato/Tomato_S4_Growing", "Crops/Tomato/Tomato_S5_Flowering", "Crops/Tomato/Tomato_S6_Harvest", "Crops/Tomato/Tomato_Withered"];
function CozyModel({ name, x }: { name: string; x: number }) {
  const { scene } = useGLTF(`/vendor/cozyfarm/${name}.glb`);
  return <primitive object={scene.clone()} position={[x, 0, 0]} />;
}

// đồ vật phố: /lab/asset?m=prop&p=ghe-da|ganh-hang|xe-dap-hoa|xe-banh-mi&h=1.6&v=front|3q|side
function StreetProp({ id }: { id: StreetPropId }) {
  const g = React.useMemo(() => buildStreetProp(id), [id]);
  const solid = React.useMemo(() => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 }), []);
  return (
    <group>
      <mesh geometry={g.solid} material={solid} castShadow receiveShadow />
      {g.glass && (
        <mesh geometry={g.glass}>
          <meshStandardMaterial color="#dfeef2" transparent opacity={0.2} roughness={0.05} />
        </mesh>
      )}
      <mesh geometry={g.cards} material={createFoliageMaterial(PROPS_ATLAS_URL)} castShadow />
    </group>
  );
}

function NhaOng({ variant }: { variant: NhaOngVariant }) {
  const g = React.useMemo(() => buildNhaOngGeometry(variant), [variant]);
  const mat = React.useMemo(() => createNhaOngMaterial(), []);
  return (
    <group>
      <mesh geometry={g.solid} material={mat} castShadow receiveShadow />
      <mesh geometry={g.foliage} material={createFoliageMaterial()} castShadow />
      <mesh geometry={g.glass}>
        <meshStandardMaterial color="#cfe6ee" transparent opacity={0.25} roughness={0.05} />
      </mesh>
      <mesh geometry={g.glow}>
        <meshStandardMaterial color="#ffffff" emissive="#fffaf0" emissiveIntensity={3} />
      </mesh>
      {/* tiệm gội: tầng trệt là kiosk img2threejs đặt cùng gốc, như HanoiPropsLayer */}
      {variant === "goi-dau" && <SalonKiosk />}
    </group>
  );
}

function SalonKiosk() {
  const k = React.useMemo(() => buildSalonKiosk(), []);
  return (
    <>
      <mesh geometry={k.solid} castShadow receiveShadow>
        <meshStandardMaterial vertexColors roughness={0.6} />
      </mesh>
      <mesh geometry={k.foliage} material={createFoliageMaterial()} castShadow />
    </>
  );
}

const LAB_NOW =Date.parse("2026-01-01T00:00:00Z");
// ?m=farm-full&nha=1|2|3: xem nhà từng cấp
const LAB_HOUSE_LEVEL = ([1, 2, 3] as const).find((level) => String(level) === new URLSearchParams(window.location.search).get("nha")) ?? 3;
const LAB_CROPS = ["wheat", "carrot", "corn", "tomato", "strawberry", "potato", "watermelon", "peanut", "sunflower", "onion", "aloe", "pumpkin", "chili", "sugarcane", "rose"];
// 48 ô: lần lượt các loại cây, giai đoạn xoay vòng; vài ô bật khô/sâu/cỏ để xem dấu hiệu
// 36 ô mở: trạng thái xoay vòng (trống / vừa gieo / mầm / đang lớn / chín / héo / gần chín đã bón), dấu hiệu bật xen kẽ;
// ô 36 mua được, ô 37+ bỏ hoang để xem đủ 13 trạng thái
const LAB_UNLOCKED = 36;
const labPlot = (i: number) => {
  const st = i % 7;
  const k = [0, 0.05, 0.3, 0.7, 1, 1, 0.88][st] ?? 0;
  return {
    plotIndex: i,
    status: st === 0 ? "EMPTY" : st === 4 ? "READY" : st === 5 ? "WITHERED" : "GROWING",
    cropKey: st === 0 ? null : `seed_${LAB_CROPS[Math.floor(i / 2) % LAB_CROPS.length]}`,
    plantedAt: new Date(LAB_NOW - k * 1000_000).toISOString(),
    harvestDueAt: new Date(LAB_NOW + (1 - k) * 1000_000).toISOString(),
    hasBug: i % 5 === 2,
    hasWeed: i % 6 === 3,
    hasWater: i % 3 === 0,
    fertilized: st === 6,
  } as const;
};
const LAB_PLOTS = Array.from({ length: LAB_UNLOCKED }, (_, i) => labPlot(i));
// &o=6: xem ruộng khi mới mở ít ô
const FULL_FARM_PLOTS = FARM.plots.slice(0, Number(new URLSearchParams(window.location.search).get("o")) || undefined).map((_, i) => labPlot(i));

function FullFarmLab({ empty, forceWebGL }: { empty: boolean; forceWebGL: boolean }) {
  const output = React.useRef<HTMLOutputElement>(null);
  const bridge = React.useMemo(() => {
    const scene = createGameBridge();
    scene.send({
      type: "setBarns",
      level: 50,
      visit: empty,
      barns: empty ? LAB_BARNS.map((barn) => ({ ...barn, animals: [] })) : LAB_BARNS,
    });
    scene.send({
      type: "setFarm",
      plots: FULL_FARM_PLOTS,
      unlocked: FULL_FARM_PLOTS.length,
      trees: [],
      serverNow: new Date(LAB_NOW).toISOString(),
    });
    return scene;
  }, [empty]);

  React.useEffect(() => {
    let backend = "";
    return bridge.onEvent((event) => {
      if (event.type === "ready") backend = event.backend;
      if (event.type === "openBarn" && output.current) output.current.dataset.barn = event.barn;
      if (event.type !== "fps" || !output.current) return;
      output.current.value = JSON.stringify({
        backend, fps: event.fps, drawCalls: event.drawCalls, triangles: event.triangles,
      });
    });
  }, [bridge]);

  const count = empty ? 0 : LAB_BARNS.reduce((sum, barn) => sum + barn.animals.length, 0);
  return (
    <main style={{ position: "fixed", inset: 0, touchAction: "none" }}>
      <GameCanvas bridge={bridge} houseLevel={LAB_HOUSE_LEVEL} forceWebGL={forceWebGL} />
      <div style={{ position: "absolute", left: 12, top: 12, padding: 8, background: "#151a11e8", color: "#fff", pointerEvents: "none" }}>
        <div>{count} con · {FULL_FARM_PLOTS.length} ô ruộng · mức Trung</div>
        <output ref={output} />
      </div>
    </main>
  );
}

export default function AssetLab() {
  const q = new URLSearchParams(window.location.search);
  const npcPreview = q.get("m") === "npc";
  const npcPilot = q.get("m") === "npcs" && q.get("pilot") === "1";
  const [pilotNear, setPilotNear] = React.useState(false);
  const [npcCode, setNpcCode] = React.useState(() => NPCS.find(({ code }) => code === q.get("npc"))?.code ?? NPCS[0]!.code);
  const [npcPose, setNpcPose] = React.useState<{ action: NpcAction; nonce: number }>({ action: NPC_ACTION.IDLE, nonce: 0 });
  const herd = q.get("m") === "herd";
  const fishBench = q.get("m") === "pond" && q.has("fish");
  const maxFish = LIVESTOCK_CONFIG.FISH.tiers?.at(-1)?.capacity ?? 0;
  const previewFish = Math.min(maxFish, Math.max(0, Number.parseInt(q.get("fish") ?? "", 10) || 0));
  const herdStats = React.useRef<HTMLOutputElement>(null);
  const kind = (q.get("m") ?? "papaya") as TreeKind;
  const animal = q.get("s")?.toUpperCase() ?? "DOG";
  const view = VIEWS[q.get("v") ?? ""];
  // h = chiều cao cây theo bảng (m): góc máy mặc định khung cho cây 4 m, cây to hơn thì lùi máy theo tỉ lệ
  const k = Number(q.get("h") ?? (npcPreview ? 1.8 : npcPilot ? 2.8 : q.get("m") === "animal" ? 0.9 : 4)) / 4;
  const centerNpc = React.useCallback((controls: React.ComponentRef<typeof CameraControls> | null) => {
    if (npcPilot) void controls?.setTarget(0, 0.9, 0.55, false);
    else if (npcPreview) void controls?.setTarget(0, 2 * k, 0, false);
  }, [npcPreview, npcPilot, k]);
  const base = view ?? VIEWS["3q"]!;
  const cam = npcPilot && !view
    ? { pos: [2.5, 2, -5] as [number, number, number], fov: 39 }
    : herd
    ? { pos: (q.get("v") === "far" ? [0, 10, 20] : [0, 5, 11]) as [number, number, number], fov: 45 }
    : { pos: base.pos.map((c) => c * k) as [number, number, number], fov: base.fov };
  if (q.get("m") === "loading") return <LoadingScreen />;
  if (q.get("m") === "decor") return <DecorLab query={q} />;
  if (q.get("m") === "farm-full") {
    return <FullFarmLab empty={q.get("empty") === "1"} forceWebGL={q.get("gl") === "webgl"} />;
  }
  if (q.get("m") === "hud") {
    // HUD với hồ sơ giả trên nền xanh cỏ để duyệt bố cục (không gọi API)
    const noop = () => undefined;
    const profile = { username: "test_6106", displayName: "test", level: 2, currentXp: "36", xpToNextLevel: 200, energy: 69, maxEnergy: 100, gold: "210", gems: 20 };
    return (
      <main style={{ position: "fixed", inset: 0, background: "#5f8f3a" }}>
        <Hud
          profile={profile}
          bridge={createGameBridge()}
          onInventory={noop}
          onLogout={noop}
          onShop={noop}
          onSell={noop}
          onQuests={noop}
          onGifts={noop}
          onFriends={noop}
          onOrders={noop}
          onMail={noop}
          questBadge={2}
          giftBadge={1}
          friendBadge={1}
          orderBadge={2}
          mailBadge={3}
        />
      </main>
    );
  }
  if (q.get("m") === "plotui") {
    // 4 trạng thái bảng ô đất cạnh nhau để duyệt giao diện (không gọi API)
    const base = { hasBug: true, hasWeed: false, hasWater: false, fertilized: false, plantedAt: new Date(Date.now() - 60e3).toISOString(), harvestDueAt: new Date(Date.now() + 120e3).toISOString() };
    const noop = () => undefined;
    const plots = [
      { ...base, plotIndex: 0, status: "EMPTY", cropKey: null },
      { ...base, plotIndex: 1, status: "GROWING", cropKey: "seed_carrot" },
      { ...base, plotIndex: 2, status: "READY", cropKey: "seed_tomato" },
      { ...base, plotIndex: 3, status: "WITHERED", cropKey: "seed_corn" },
    ] as const;
    const items = [
      { code: "seed_wheat", name: "Hạt giống Lúa Mì", type: "SEED", quantity: 6 },
      { code: "seed_carrot", name: "Hạt giống Cà Rốt", type: "SEED", quantity: 3 },
      { code: "seed_tomato", name: "Hạt giống Cà Chua", type: "SEED", quantity: 12 },
    ];
    return (
      <main style={{ position: "fixed", inset: 0, background: "#6f9a3a" }}>
        {plots.map((p, i) => (
          <PlotPanel key={i} plot={{ ...p }} at={[20 + i * 270 - 28, 110]} items={items} offset={0} onClose={noop} onChanged={async () => undefined} onPatch={noop} onError={noop} />
        ))}
      </main>
    );
  }
  if (q.get("m") === "shopui") return <ShopUiLab initial="sau" />;
  if (q.get("m") === "giftui") return <ShopUiLab initial="gift" />;
  if (q.get("m") === "questui") return <ShopUiLab initial="quest" />;
  if (q.get("m") === "friendsui") return <ShopUiLab initial="friends" />;
  if (q.get("m") === "ordersui") return <ShopUiLab initial="orders" />;
  if (q.get("m") === "mailui") return <ShopUiLab initial="mail" />;
  return (
    <main style={{ position: "fixed", inset: 0, background: BG }}>
      {npcPreview && (
        <div className={styles.controls}>
          <select aria-label="Nhân vật" value={npcCode} onChange={(event) => setNpcCode(event.target.value)}>
            {NPCS.map(({ code, name }) => <option key={code} value={code}>{name}</option>)}
          </select>
          {Object.values(NPC_ACTION).map((action) => (
            <button key={action} type="button" aria-pressed={npcPose.action === action}
              onClick={() => setNpcPose(({ nonce }) => ({ action, nonce: nonce + 1 }))}>
              {NPC_ACTION_LABELS[action]}
            </button>
          ))}
        </div>
      )}
      {npcPilot && (
        <div className={styles.controls}>
          <button type="button" aria-pressed={pilotNear} onClick={() => setPilotNear(true)}>Lại gần Anh Tín</button>
          <button type="button" aria-pressed={!pilotNear} onClick={() => setPilotNear(false)}>Rời đi</button>
          <output ref={herdStats} />
        </div>
      )}
      {(herd || fishBench) && <output ref={herdStats} style={{ position: "absolute", left: 12, top: 12, zIndex: 1, color: "#242424" }} />}
      <Canvas
        shadows
        camera={{ position: cam.pos, fov: cam.fov }}
        gl={async (props) => {
          const r = new THREE.WebGPURenderer({ ...(props as object), antialias: true, forceWebGL: q.get("gl") === "webgl" });
          await r.init();
          return r;
        }}
        onCreated={({ camera }) => camera.lookAt(0, npcPilot ? 0.9 : herd || fishBench ? 0 : 2 * k, npcPilot ? 0.55 : 0)}
      >
        <color attach="background" args={[kind === ("pond" as TreeKind) ? "#8fb8d8" : BG]} />
        <hemisphereLight args={["#ffffff", "#c9c4b8", 1.6]} />
        <directionalLight position={[-6, 10, 6]} intensity={2.2} castShadow shadow-mapSize={[2048, 2048]} />
        {/* Nền cùng màu phông, chỉ hứng bóng để thấy cây chạm đất như ảnh mẫu */}
        {kind !== ("pond" as TreeKind) && (
          <mesh rotation-x={-Math.PI / 2} receiveShadow>
            <planeGeometry args={[80, 80]} />
            <meshStandardMaterial color={BG} roughness={1} />
          </mesh>
        )}
        {/* f = tiến độ lứa quả 0–1 (chỉ cây khế) để xem từng giai đoạn: hoa / quả non / chín */}
        {npcPreview ? (
          <React.Suspense fallback={null}>
            <NpcModel code={npcCode} action={npcPose.action} actionNonce={npcPose.nonce} />
          </React.Suspense>
        ) : herd ? (
          <>
            {LAB_LAND_BARNS.map(({ type, animals }, i) => (
              <group key={type} position={[(i - 1) * 3.4, 0, 0]}>
                <FarmHerd species={animals} area={[-1.5, -3.2, 1.5, 3.2]} fullDetail={q.get("full") === "1"} />
              </group>
            ))}
            <HerdStats output={herdStats} />
          </>
        ) : kind === ("tomato" as TreeKind) ? (
          // 7 giai đoạn cà chua Cozy Farm + 2 ô đất (khô/ướt) xếp hàng ngang để duyệt mô hình gốc
          <React.Suspense fallback={null}>
            {COZY.map((n, i) => (
              <CozyModel key={n} name={n} x={(i - (COZY.length - 1) / 2) * 1.1} />
            ))}
          </React.Suspense>
        ) : kind === ("crops" as TreeKind) ? (
          // 15 loại cây × giai đoạn giả: hàng = loại, cột = hạt/mầm/lớn/chín/héo; dời ruộng về giữa khung
          <group position={[-11.75, 0, 9.75]}>
            <Yard unlocked={LAB_UNLOCKED} />
            <FarmCrops bridge={createGameBridge()} plots={LAB_PLOTS} unlocked={LAB_UNLOCKED} clock={() => LAB_NOW} />
          </group>
        ) : kind === ("pond" as TreeKind) ? (
          // ao thật trong vườn, dời tâm ao về gốc khung; r=0 xem mức không gương
          <group position={[10.5, 0, -8.5]}>
            <Yard />
            <PondWater reflect={q.get("r") !== "0"} night={Number(q.get("n") ?? 0)} previewFish={previewFish} />
            {fishBench && <HerdStats output={herdStats} />}
          </group>
        ) : kind === ("prop" as TreeKind) ? (
          <StreetProp id={(q.get("p") ?? "ghe-da") as StreetPropId} />
        ) : kind === ("nhaong" as TreeKind) ? (
          // nhà đinh phố cổ: /lab/asset?m=nhaong&h=11&v=front|3q|side
          <NhaOng variant={(q.get("t") ?? "pho-co") as NhaOngVariant} />
        ) : kind === ("shop" as TreeKind) ? (
          // s = sau | tin, n = độ tối 0–1 để xem bóng điện
          <Shop id={q.get("s") === "tin" ? "tin" : "sau"} night={Number(q.get("n") ?? 0)} />
        ) : kind === ("kennel" as TreeKind) ? (
          q.get("dog") === "1"
            ? <FarmKennel position={[0, 0, 0]} owned fedUntil={q.get("fed") === "0" ? null : new Date(Date.now() + 3600_000).toISOString()} />
            : <Kennel position={[0, 0, 0]} fed={q.get("fed") !== "0"} />
        ) : q.get("m") === "animal" ? (
          <React.Suspense fallback={null}>
            <FarmAnimal species={isFarmAnimalSpecies(animal) ? animal : "DOG"} at={[0, 0, 0]}
              action={(["idle", "walk", "eat", "sleep"] as const).find((action) => action === q.get("a")) ?? "idle"} />
          </React.Suspense>
        ) : kind === ("barn" as TreeKind) ? (
          // b = cow | pig, t = bậc 1–3
          <Barn kind={q.get("b") === "pig" ? "pig" : "cow"} tier={(Number(q.get("t") ?? 1) as 1 | 2 | 3) || 1} position={[0, 0, 0]} />
        ) : kind === ("npcs" as TreeKind) ? (
          // NPC đứng đúng toạ độ thế giới ngoài ngõ trước cổng: dời cả cụm về giữa khung
          <>
            {npcPilot && <FarmNpcPreviewPlayer near={pilotNear} />}
            <group position={npcPilot ? [-FARM_NPCS.tin.position[0], 0, -FARM_NPCS.tin.position[2]] : [3, 0, -23]}>
              <FarmNpcs bridge={createGameBridge()} night={Number(q.get("n") ?? 0)} />
            </group>
            {npcPilot && <HerdStats output={herdStats} />}
          </>
        ) : kind === ("character" as TreeKind) ? (
          q.get("o") === "all" ? (
            SAMPLE_LOOKS.map((l, i) => <Character key={i} {...l} action={(["walk", "run"] as const).find((a) => a === q.get("a")) ?? "idle"} position={[(i - 1) * 0.9, 0, 0]} />)
          ) : (
            <Character {...SAMPLE_LOOKS[Number(q.get("o") ?? 0)]!} action={(["walk", "run"] as const).find((a) => a === q.get("a")) ?? "idle"} />
          )
        ) : kind === ("tools" as TreeKind) ? (
          // Bộ 7 dụng cụ/đạo cụ procedural: ?m=tools để xem cả hàng, hoặc &t=tool_hoe để soi riêng 1 món
          TOOL_IDS.includes(q.get("t") as ToolId) ? (
            <ToolProp id={q.get("t") as ToolId} />
          ) : (
            TOOL_IDS.map((id, i) => (
              <ToolProp key={id} id={id} position={[(i - (TOOL_IDS.length - 1) / 2) * 0.75, 0, 0]} />
            ))
          )
        ) : (
          <Tree kind={kind} fruit={q.get("f") ? Number(q.get("f")) : undefined} />
        )}
        {!view && <CameraControls ref={centerNpc} makeDefault />}
      </Canvas>
    </main>
  );
}

const LAB_SHOP = {
  items: [
    { id: "seed_wheat", code: "seed_wheat", name: "Hạt Lúa Mì", type: "SEED", price: 10, currency: "GOLD" as const, unlockLevel: 1 },
    { id: "seed_carrot", code: "seed_carrot", name: "Hạt Cà Rốt", type: "SEED", price: 25, currency: "GOLD" as const, unlockLevel: 1 },
    { id: "seed_corn", code: "seed_corn", name: "Hạt Ngô", type: "SEED", price: 45, currency: "GOLD" as const, unlockLevel: 2 },
    { id: "seed_tomato", code: "seed_tomato", name: "Hạt Cà Chua", type: "SEED", price: 80, currency: "GOLD" as const, unlockLevel: 4 },
    { id: "seed_strawberry", code: "seed_strawberry", name: "Hạt Dâu Tây", type: "SEED", price: 140, currency: "GOLD" as const, unlockLevel: 6 },
    { id: "fert_basic", code: "fert_basic", name: "Phân chuồng", type: "MATERIAL", price: 30, currency: "GOLD" as const, unlockLevel: 1 },
    { id: "fert_premium", code: "fert_premium", name: "Phân bón xịn", type: "MATERIAL", price: 120, currency: "GOLD" as const, unlockLevel: 5 },
  ],
  feed: [
    { code: "feed_chicken", type: "CHICKEN" as const, name: "Cám gà", bagPriceXu: 40, portionsPerBag: 10, unlockLevel: 2 },
    { code: "feed_cow", type: "COW" as const, name: "Cám bò", bagPriceXu: 90, portionsPerBag: 10, unlockLevel: 5 },
  ],
  crops: [
    { id: "c1", code: "crop_wheat", name: "Lúa Mì", type: "CROP", quantity: 18, sellPriceGold: "15", isTradeable: true },
    { id: "c2", code: "crop_carrot", name: "Cà Rốt", type: "CROP", quantity: 7, sellPriceGold: "38", isTradeable: true },
    { id: "c3", code: "crop_corn", name: "Ngô", type: "CROP", quantity: 4, sellPriceGold: "65", isTradeable: true },
  ],
  bagCounts: { seed_wheat: 6, seed_carrot: 3, fert_basic: 2 },
};

const LAB_INV = {
  bag: {
    capacity: 30,
    items: [
      { id: "i1", slot: 0, code: "seed_wheat", name: "Hạt Lúa Mì", type: "SEED", quantity: 6 },
      { id: "i2", slot: 1, code: "seed_carrot", name: "Hạt Cà Rốt", type: "SEED", quantity: 3 },
      { id: "i3", slot: 2, code: "crop_carrot", name: "Cà Rốt", type: "CROP", quantity: 7 },
      { id: "i4", slot: 3, code: "crop_wheat", name: "Lúa Mì", type: "CROP", quantity: 18 },
      { id: "i5", slot: 4, code: "fert_basic", name: "Phân chuồng", type: "MATERIAL", quantity: 2 },
      { id: "i6", slot: 5, code: "feed_chicken", name: "Cám gà", type: "ANIMAL_FEED", quantity: 5 },
    ],
  },
};

const LAB_RETENTION: RetentionData = {
  login: {
    dayIndex: 2,
    claimable: true,
    rewards: [
      { xu: 50, bestSeeds: 0, items: [{ code: "seed_wheat", quantity: 3 }] },
      { xu: 80, bestSeeds: 0, items: [{ code: "fert_basic", quantity: 2 }] },
      { xu: 120, bestSeeds: 0, items: [{ code: "seed_carrot", quantity: 3 }] },
      { xu: 150, bestSeeds: 0, items: [{ code: "feed_chicken", quantity: 2 }] },
      { xu: 200, bestSeeds: 0, items: [{ code: "seed_corn", quantity: 3 }] },
      { xu: 250, bestSeeds: 0, items: [{ code: "fert_premium", quantity: 1 }] },
      { xu: 500, bestSeeds: 1, items: [{ code: "seed_tomato", quantity: 2 }] },
    ],
  },
};

const LAB_QUESTS: { daily: DailyQuestResponse; weekly: WeeklyQuestResponse } = {
  daily: {
    day: "2026-11-15",
    tutorial: [{ code: "tut_harvest_1", name: "Thu hoạch lần đầu", progress: 1, target: 1, rewardXu: 50, claimable: true, claimed: false }],
    daily: {
      quests: [
        { code: "dq_plant_5", name: "Gieo trồng 5 ô đất", progress: 5, target: 5, done: true, rewardXu: 60, claimable: true, claimed: false },
        { code: "dq_water_5", name: "Tưới nước 5 lần", progress: 2, target: 5, done: false, rewardXu: 45, claimable: false, claimed: false },
        { code: "dq_sell_200", name: "Bán nông sản cho Anh Tín", progress: 1, target: 1, done: true, rewardXu: 80, claimable: false, claimed: true },
      ],
      rerollsLeft: 2,
      code: "dq_bonus_all",
      rewardXu: 120,
      claimable: false,
      claimed: false,
    },
    story: {
      code: "story_npc_sau_1",
      name: "Vụ mùa đầu tiên",
      npc: "Chú Sáu",
      level: 2,
      status: "AVAILABLE",
      objectives: [{ event: "harvest", target: 6, progress: 0, label: "Thu hoạch 6 cây bất kỳ" }],
      deliver: [{ itemCode: "crop_wheat", quantity: 3 }],
      rewardXu: 150,
      rewardXp: 80,
      title: "Tân nông dân",
      tree: null,
      dialog: null,
    },
    plotMilestones: [{ code: "pm_6", plots: 6, rewardXu: 100, claimable: false, claimed: false }],
    plotCount: 4,
    side: [],
  },
  weekly: {
    week: "2026-W46",
    attendance: {
      points: 3,
      max: 7,
      days: [
        { day: "T2", done: true, rested: false },
        { day: "T3", done: true, rested: false },
        { day: "T4", done: false, rested: true },
        { day: "T5", done: false, rested: false },
        { day: "T6", done: false, rested: false },
        { day: "T7", done: false, rested: false },
        { day: "CN", done: false, rested: false },
      ],
      milestones: [
        { code: "wm_2", points: 2, items: [{ code: "fert_basic", name: "Phân chuồng", type: "MATERIAL", quantity: 2 }], claimable: false, claimed: true },
        { code: "wm_3", points: 3, items: [{ code: "seed_corn", name: "Hạt Ngô", type: "SEED", quantity: 4 }], claimable: true, claimed: false },
        { code: "wm_5", points: 5, items: [{ code: "fert_premium", name: "Phân bón xịn", type: "MATERIAL", quantity: 2 }], claimable: false, claimed: false },
      ],
    },
    restTickets: 1,
    quests: [
      { code: "wq_harvest_30", name: "Thu hoạch 30 nông sản", progress: 18, target: 30, items: [{ code: "fert_premium", name: "Phân bón xịn", type: "MATERIAL", quantity: 2 }], claimable: false, claimed: false },
      { code: "wq_order_5", name: "Giao 5 đơn hàng tuần", progress: 5, target: 5, items: [{ code: "seed_tomato", name: "Hạt Cà Chua", type: "SEED", quantity: 3 }], claimable: true, claimed: false },
    ],
  },
};

const LAB_FRIENDS: { friends: FriendsData; rawCrops: { code: string; name: string; type: string; quantity: number }[] } = {
  friends: {
    friends: [
      { id: "f1", username: "linh_102", displayName: "Bé Linh", level: 7 },
      { id: "f2", username: "minh_884", displayName: "Anh Minh", level: 5 },
    ],
    incoming: [{ id: "f3", username: "tuan_309", displayName: "Tuấn Kiệt", level: 4 }],
    outgoing: [{ id: "f4", username: "hoa_512", displayName: "Cô Hoa", level: 9 }],
  },
  rawCrops: [
    { code: "crop_wheat", name: "Lúa Mì", type: "CROP", quantity: 18 },
    { code: "crop_carrot", name: "Cà Rốt", type: "CROP", quantity: 7 },
  ],
};

const LAB_ORDERS: { board: OrdersBoardData; bagCounts: Record<string, number> } = {
  board: {
    unlocked: true,
    rerollsLeft: 2,
    orders: [
      { slot: 0, vip: false, items: [{ code: "crop_wheat", name: "Lúa Mì", quantity: 5 }], rewardXu: 120, xp: 25, delivered: false },
      { slot: 1, vip: false, items: [{ code: "crop_carrot", name: "Cà Rốt", quantity: 3 }, { code: "crop_corn", name: "Ngô", quantity: 4 }], rewardXu: 260, xp: 35, delivered: false },
      { slot: 2, vip: false, items: [{ code: "crop_corn", name: "Ngô", quantity: 2 }], rewardXu: 140, xp: 25, delivered: true },
      { slot: 6, vip: true, items: [{ code: "crop_carrot", name: "Cà Rốt", quantity: 6 }], rewardXu: 420, xp: 60, delivered: false },
    ],
  },
  bagCounts: { crop_wheat: 18, crop_carrot: 7, crop_corn: 2 },
};

const LAB_MAILS: MailView[] = [
  {
    id: "m1",
    kind: "GIFT",
    title: "Quà từ Bé Linh",
    body: "Tặng bạn ít lúa mì thu hoạch sáng nay!",
    attachments: { xu: 0, items: [{ code: "crop_wheat", name: "Lúa Mì", type: "CROP", quantity: 5 }] },
    expiresAt: new Date(Date.now() + 25 * 86_400_000).toISOString(),
    claimed: false,
    createdAt: new Date(Date.now() - 3600_000).toISOString(),
  },
  {
    id: "m2",
    kind: "GIFTCODE",
    title: "Thưởng Giftcode TANTHU2026",
    body: "Chúc mừng bạn đã nhập mã quà tặng thành công!",
    attachments: { xu: 250, items: [{ code: "seed_carrot", name: "Hạt Cà Rốt", type: "SEED", quantity: 4 }] },
    expiresAt: new Date(Date.now() + 12 * 86_400_000).toISOString(),
    claimed: false,
    createdAt: new Date(Date.now() - 7200_000).toISOString(),
  },
  {
    id: "m3",
    kind: "SYSTEM",
    title: "Chào mừng tới Avoria Life",
    body: "Cảm ơn bạn đã ghé thăm ngôi làng nông trại!",
    attachments: { xu: 50 },
    expiresAt: new Date(Date.now() + 29 * 86_400_000).toISOString(),
    claimed: true,
    createdAt: new Date(Date.now() - 86_400_000).toISOString(),
  },
];

type LabPanel = "sau" | "tin" | "bag" | "gift" | "quest" | "friends" | "orders" | "mail";

function ShopUiLab({ initial = "sau" }: { initial?: LabPanel }) {
  const [panel, setPanel] = React.useState<LabPanel>(initial);
  const [gold, setGold] = React.useState(1250);
  const [toast, setToast] = React.useState<string | null>(null);
  return (
    <main style={{ position: "fixed", inset: 0, background: "#5f8f3a" }}>
      <div style={{ position: "fixed", top: 12, left: 12, zIndex: 50, display: "flex", gap: 8, flexWrap: "wrap" }}>
        <button type="button" className="gpn-btn alt" onClick={() => setPanel("sau")}>Chú Sáu</button>
        <button type="button" className="gpn-btn alt" onClick={() => setPanel("tin")}>Anh Tín</button>
        <button type="button" className="gpn-btn alt" onClick={() => setPanel("bag")}>Túi đồ</button>
        <button type="button" className="gpn-btn alt" onClick={() => setPanel("gift")}>Quà</button>
        <button type="button" className="gpn-btn alt" onClick={() => setPanel("quest")}>Nhiệm vụ</button>
        <button type="button" className="gpn-btn alt" onClick={() => setPanel("friends")}>Bạn bè</button>
        <button type="button" className="gpn-btn alt" onClick={() => setPanel("orders")}>Đơn hàng</button>
        <button type="button" className="gpn-btn alt" onClick={() => setPanel("mail")}>Hộp thư</button>
      </div>
      {panel === "bag" && (
        <InventoryPanel
          mockData={LAB_INV}
          onClose={() => setPanel("sau")}
          onSell={() => setPanel("tin")}
          onPlantSeed={(it) => setToast(`Chọn ô đất để gieo ${it.name}`)}
          onUseFertilizer={(it) => setToast(`Chọn ô đất để bón ${it.name}`)}
          onToast={setToast}
        />
      )}
      {(panel === "sau" || panel === "tin") && (
        <NpcShopPanel
          key={panel}
          npc={panel}
          level={3}
          gold={String(gold)}
          gems={20}
          mockData={LAB_SHOP}
          onClose={() => setPanel("bag")}
          onChanged={() => undefined}
          onBalancePatch={(d) => setGold((g) => Math.max(0, g + d))}
          onToast={setToast}
        />
      )}
      {panel === "gift" && (
        <GiftPanel
          mockData={LAB_RETENTION}
          onClose={() => setPanel("sau")}
          onChanged={() => undefined}
          onBalancePatch={(d) => setGold((g) => Math.max(0, g + d))}
          onToast={setToast}
        />
      )}
      {panel === "quest" && (
        <QuestPanel
          mockData={LAB_QUESTS}
          onClose={() => setPanel("sau")}
          onChanged={() => undefined}
          onToast={setToast}
        />
      )}
      {panel === "friends" && (
        <FriendsPanel
          level={5}
          mockData={LAB_FRIENDS}
          onClose={() => setPanel("sau")}
          onVisit={(v) => setToast(`Đang thăm vườn ${v.owner.displayName}`)}
          onChanged={() => undefined}
          onToast={setToast}
        />
      )}
      {panel === "orders" && (
        <OrdersPanel
          level={5}
          mockData={LAB_ORDERS}
          onClose={() => setPanel("sau")}
          onChanged={() => undefined}
          onBalancePatch={(d) => setGold((g) => Math.max(0, g + d))}
          onToast={setToast}
        />
      )}
      {panel === "mail" && (
        <MailPanel
          mockData={LAB_MAILS}
          onClose={() => setPanel("sau")}
          onChanged={() => undefined}
          onBalancePatch={(d) => setGold((g) => Math.max(0, g + d))}
          onToast={setToast}
        />
      )}
      {toast && <div className="gt" style={{ zIndex: 60 }}>{toast.replace(/^✓ /, "")}</div>}
    </main>
  );
}
