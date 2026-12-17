import * as T from "three/webgpu";
import {
  attribute,
  color,
  float,
  frontFacing,
  mix,
  vertexColor,
} from "three/tsl";

import { FACTORY_PAINT } from "@avoria/game-config";
import { paintMaterial, retainPaint } from "@avoria/game-client/vehicles";

export const finishSamples = {
  falco: "Falco R",
  car_hatchback: "Hatchback",
  sedan_ev: "Sedan EV",
  suv: "SUV",
  "fullsize-suv": "SUV lớn",
  jeep: "Jeep",
  coupe: "Coupe",
  classic: "Xe cổ",
  muscle: "Muscle",
  sport: "Thể thao",
  supercar: "Siêu xe",
  supercar_ev: "Siêu xe điện",
};

const glass = "#253d4b";
const paintRoughness = 0.36;
const paintMetalness = 0.18;

function falcoFinish(source: T.MeshStandardMaterial, body: boolean) {
  const m = new T.MeshStandardNodeMaterial({ side: source.side });
  const rgb = vertexColor().rgb;
  if (!body) {
    // Keep rubber dark and take the glare off the light wheel faces.
    m.colorNode = rgb.mul(0.55);
    m.roughness = 0.55;
    m.metalness = 0.25;
    return m;
  }
  const kind = attribute<"float">("_finish", "float");
  const window = float(kind.equal(1));
  m.colorNode = frontFacing.select(
    mix(mix(rgb, rgb.mul(0.72), float(kind.equal(0))), color(glass), window),
    color("#202832").rgb,
  );
  m.roughnessNode = frontFacing.select(
    mix(float(paintRoughness), float(0.2), window),
    float(0.86),
  );
  m.metalnessNode = mix(
    float(paintMetalness),
    float(0.6),
    float(kind.equal(4)),
  );
  return m;
}

export function previewFinishes(scene: T.Group, id: string) {
  const originals = new Map<T.Mesh, T.MeshStandardMaterial>();
  const variants = new Map<T.Material | "shell", T.Material>();
  const shared = new Set<T.Material>();
  scene.traverse((o) => {
    if (
      !(o instanceof T.Mesh) ||
      !(o.material instanceof T.MeshStandardMaterial)
    )
      return;
    const source = o.material;
    const body = o.geometry.hasAttribute("_finish");
    const key = body ? "shell" : source;
    let variant = variants.get(key);
    if (!variant) {
      if (id === "falco") variant = falcoFinish(source, body);
      else if (source.name === "Body_Paint") {
        variant = paintMaterial(
          source,
          { ...FACTORY_PAINT, paint: 5, finish: 2 },
          false,
          shared,
        );
      } else if (source.name === "Glass") {
        const pane = source.clone();
        if (!pane.map) pane.color.set(glass);
        pane.emissiveIntensity = 0;
        pane.vertexColors = false;
        pane.roughness = 0.2;
        variant = pane;
      } else return;
      variants.set(key, variant);
    }
    originals.set(o, source);
    o.material = variant;
  });
  const release = retainPaint(shared);
  return () => {
    originals.forEach((source, mesh) => {
      mesh.material = source;
    });
    release();
    variants.forEach((m) => {
      if (!shared.has(m)) m.dispose();
    });
  };
}
