import { Suspense, useMemo } from "react";
import * as THREE from "three/webgpu";
import {
  NPC_SHOP_FIXTURE,
  POI_SERVICE,
  type NpcShopDef,
} from "@avoria/game-config";
import { ModelBatch } from "./ModelBatch";

export function arrangeShopFurniture(def: NpcShopDef, low: boolean) {
  const batches = new Map<string, THREE.Matrix4[]>();
  function place(
    model: string,
    x: number,
    z: number,
    yaw = 0,
    sx = 1,
    sz = 1,
    y = 0,
  ) {
    const pose = new THREE.Matrix4().makeRotationY(yaw);
    pose.scale(new THREE.Vector3(sx, 1, sz));
    pose.setPosition(x, y, z);
    const batch = batches.get(model);
    if (batch) batch.push(pose);
    else batches.set(model, [pose]);
    return pose;
  }
  const { w, d, counter, desk } = def;
  place("panels", 0, 0, 0, w / 16, d / 12);
  const vet = def.service === POI_SERVICE.VET;
  const tailor = def.service === POI_SERVICE.TAILOR;
  const reception = vet ? "vet_desk" : tailor ? "tailor_desk" : "reception";
  place(reception, counter.x, counter.y, 0, desk.w / 3.6);
  for (const side of [-1, 1]) {
    const x = side === 1 ? 0.12 : w - 0.12;
    for (const z of [d * 0.27, d * 0.71])
      place("garden_window", x, z, (side * Math.PI) / 2);
    if (!tailor)
      place("lantern", w / 2 + side * w * 0.24, d * 0.43, 0, 1, 1, 4.05);
  }
  if (vet) {
    for (const x of [8.61, 13.18, 17.73]) place("garden_window", x, 0.13);
  } else if (tailor) {
    // The existing shop sign sits above the mannequin arches at 3.45 m.
    for (const x of [8.22, 12.19]) {
      place("garden_window", x, 0.13).scale(new THREE.Vector3(1, 0.802, 1));
    }
  } else {
    place("garden_window", 9.35, 0.13, 0, 0.35);
  }
  for (const f of def.fixtures) {
    const x = f.x + f.w / 2;
    const z = f.y + f.h / 2;
    switch (f.kind) {
      case NPC_SHOP_FIXTURE.PET_PLAYGROUND:
        place("play_yard", x, z);
        if (!low) place("toys", x, z);
        break;
      case NPC_SHOP_FIXTURE.EXAM_TABLE:
        place("exam", x, z);
        break;
      case NPC_SHOP_FIXTURE.PET_FOOD:
        place("cabinet", x, z);
        break;
      case NPC_SHOP_FIXTURE.FABRIC:
        place("bolts", x, z);
        if (!low) place("fabric_detail", x, z);
        break;
      case NPC_SHOP_FIXTURE.FITTING_MIRROR:
        place("fitting", x, z);
        break;
      case NPC_SHOP_FIXTURE.SOFA:
        place("sofa", x, z, Math.PI, f.w / 3.5);
        break;
      case NPC_SHOP_FIXTURE.STYLING_STATION:
        place("vanity", x, z);
        if (!low) place("tools", x, z);
        break;
      case NPC_SHOP_FIXTURE.WASH_STATION:
        place("wash", x, z);
        break;
      case NPC_SHOP_FIXTURE.COSMETICS:
        place("linen", x, z);
        break;
    }
  }
  return [...batches];
}

export function ShopFurniture({ def, low }: { def: NpcShopDef; low: boolean }) {
  const batches = useMemo(() => arrangeShopFurniture(def, low), [def, low]);
  return batches.map(([model, poses]) => (
    <Suspense key={model} fallback={null}>
      <ModelBatch url={`/models/props/tiem/${model}.glb`} poses={poses} />
    </Suspense>
  ));
}
