import * as T from "three/webgpu";
import {
  attribute,
  color,
  float,
  frontFacing,
  mix,
  smoothstep,
  texture,
  uv,
  vertexColor,
} from "three/tsl";

export const finishSamples = {
  falco: "Falco R",
  car_hatchback: "Hatchback",
  sedan_ev: "Sedan EV",
  suv: "SUV",
};

const glass = "#253d4b";
const paintRoughness = 0.36;
const paintMetalness = 0.18;

// Coordinates in the original GLB atlases, measured on a 512 px preview.
function region(x: number, y: number, width: number, height: number) {
  const pixel = uv().mul(512);
  return float(
    pixel.x
      .greaterThanEqual(x)
      .and(pixel.x.lessThan(x + width))
      .and(pixel.y.greaterThanEqual(y))
      .and(pixel.y.lessThan(y + height)),
  );
}

// The door cuts preserve the original 1024 px atlas UVs on both sides.
// Trace the glazing and seals separately, including the fixed quarter lights.
function glassMask(sedan: boolean) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 512;
  const ctx = canvas.getContext("2d")!;
  ctx.scale(0.5, 0.5);
  ctx.lineWidth = 6;
  ctx.lineJoin = "round";
  ctx.fillStyle = "#00ff00";
  ctx.strokeStyle = "#ff0000";
  if (sedan) {
    // A continuous belt seal covers the stepped edge baked under the panes.
    ctx.stroke(new Path2D("M409 929 Q571 926 759 946"));
  }
  const panes = sedan
    ? [
        "M370 583 Q410 580 522 602 Q590 613 893 621 Q956 620 953 753 L337 753 Q335 654 370 583Z",
        "M410 932 Q490 929 584 936 L605 998 Q500 988 410 932Z",
        "M601 937 Q682 941 753 949 L730 992 Q700 1002 636 1001Z",
        "M762 948 Q804 952 819 966 Q793 982 741 989Z",
      ]
    : [
        "M137 267 Q137 255 148 255 H273 V279 H462 Q479 279 475 298 L466 369 Q465 384 453 384 H273 V373 H148 Q137 373 137 361Z",
        "M348 869 H501 Q515 869 515 885 V955 Q515 968 501 968 H403 Q391 968 386 957Z",
        "M556 878 Q556 868 570 868 H689 Q701 868 699 882 L696 955 Q696 968 682 968 H568 Q556 968 556 956Z",
        "M743 878 Q744 867 756 867 H896 Q907 867 905 879 L888 957 Q885 970 874 970 H741 Q730 970 732 956Z",
      ];
  for (const d of panes) {
    const path = new Path2D(d);
    ctx.stroke(path);
    ctx.fill(path);
  }
  const map = new T.CanvasTexture(canvas);
  map.flipY = false;
  return map;
}

function finish(id: string, source: T.MeshStandardMaterial, body: boolean) {
  if (id === "car_hatchback") {
    const tint = {
      Car_Paint: "#659e97",
      Glass: glass,
      Car_Roof: "#e2dac3",
      Car_Trim_Dark: "#25292c",
    }[source.name];
    if (!tint) return source;
    const m = source.clone();
    m.color.set(tint);
    m.roughness = source.name === "Glass" ? 0.2 : paintRoughness;
    m.metalness = paintMetalness;
    return m;
  }
  if (id !== "falco" && !source.map) return source;
  const m = new T.MeshStandardNodeMaterial({ side: source.side });
  if (id === "falco") {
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
  const rgb = texture(source.map!).rgb;
  const sedan = id === "sedan_ev";
  const mask = glassMask(sedan);
  m.addEventListener("dispose", () => mask.dispose());
  const panes = texture(mask);
  const window = panes.g;
  // shortcut: these masks fit only the current UVs. Re-author on any atlas change.
  const paint = sedan
    ? smoothstep(0.015, 0.13, rgb.r.sub(rgb.g.max(rgb.b))).mul(
        region(329, 0, 183, 174)
          .add(region(0, 95, 132, 40))
          .oneMinus(),
      )
    : region(0, 216, 512, 296)
        .add(region(0, 117, 262, 99))
        .mul(smoothstep(0.006, 0.035, rgb.g))
        .mul(smoothstep(0.12, 0.35, rgb.g).oneMinus());
  const shade = sedan ? rgb.r.mul(0.65).add(0.12) : rgb.g.mul(2.6).add(0.42);
  const enamel = color(sedan ? "#ae3b35" : "#455e72").mul(shade);
  m.colorNode = frontFacing.select(
    mix(
      mix(mix(rgb, enamel, paint), color("#191f25"), panes.r.mul(panes.a)),
      color(glass),
      window,
    ),
    color("#202832").rgb,
  );
  m.roughnessNode = frontFacing.select(
    mix(mix(float(0.65), float(paintRoughness), paint), float(0.2), window),
    float(0.86),
  );
  m.metalnessNode = paint.mul(paintMetalness).mul(panes.a.oneMinus());
  return m;
}

export function previewFinishes(scene: T.Group, id: string) {
  const originals = new Map<T.Mesh, T.MeshStandardMaterial>();
  const variants = new Map<T.Material | "shell" | "liner", T.Material>();
  scene.traverse((o) => {
    if (
      !(o instanceof T.Mesh) ||
      !(o.material instanceof T.MeshStandardMaterial)
    )
      return;
    const source = o.material;
    // Falco shares one material between the tagged body and the untagged wheels.
    const body = o.geometry.hasAttribute("_finish");
    // Hatchback uses the same material for its roof and the back of each window.
    const liner =
      id === "car_hatchback" &&
      source.name === "Car_Roof" &&
      o.parent?.name.startsWith("door_");
    const key = liner ? "liner" : body ? "shell" : source;
    const variant =
      variants.get(key) ??
      (liner
        ? new T.MeshBasicMaterial({ color: "#24303a", side: source.side })
        : finish(id, source, body));
    if (variant === source) return;
    variants.set(key, variant);
    originals.set(o, source);
    o.material = variant;
  });
  return () => {
    originals.forEach((source, mesh) => {
      mesh.material = source;
    });
    variants.forEach((m) => m.dispose());
  };
}
