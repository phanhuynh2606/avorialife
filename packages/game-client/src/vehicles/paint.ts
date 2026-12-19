import * as T from "three/webgpu";
import {
  color,
  float,
  mix,
  positionLocal,
  smoothstep,
  texture,
  vertexColor,
} from "three/tsl";
import {
  PAINT_COLORS,
  RIM_COLORS,
  type VehiclePaint,
} from "@avoria/game-config";

const cache = new WeakMap<T.Material, Map<string, WeakRef<T.Material>>>();
const users = new WeakMap<T.Material, number>();

export function retainPaint(materials: Set<T.Material>) {
  for (const m of materials) users.set(m, (users.get(m) ?? 0) + 1);
  let released = false;
  return () => {
    if (released) return;
    released = true;
    for (const m of materials) {
      const left = (users.get(m) ?? 1) - 1;
      users.set(m, left);
      if (!left) m.dispose();
    }
  };
}

export function paintMaterial(
  source: T.MeshStandardMaterial,
  style: VehiclePaint,
  wheel: boolean,
  shared: Set<T.Material>,
) {
  if (wheel ? !style.rim : !(style.paint || style.stripe || style.finish))
    return source;
  if (
    (source.name === "Body_Paint" && wheel) ||
    (source.name === "Rim" && !wheel) ||
    /^(Trim|Interior)$/.test(source.name) ||
    (!wheel && /Trim|Accent/i.test(source.name)) ||
    /Glass|Chrome|Light|Rubber|Tire|Brake|Signal|DRL|Optics|Door seal/i.test(
      source.name,
    )
  )
    return source;
  const key = wheel
    ? "rim" + style.rim
    : [style.paint, style.finish, style.stripe].join("/");
  const variants = cache.get(source) ?? new Map<string, WeakRef<T.Material>>();
  const cached = variants.get(key)?.deref();
  if (cached) {
    shared.add(cached);
    return cached;
  }
  const m = new T.MeshStandardNodeMaterial();
  T.MeshStandardMaterial.prototype.copy.call(m, source);
  const tex = source.map ? texture(source.map).rgb : color(source.color).rgb;
  const base = source.vertexColors ? tex.mul(vertexColor().rgb) : tex;
  m.vertexColors = false;
  if (source.name === "Body_Paint" || source.name === "Rim") {
    m.metalnessMap = m.roughnessMap = null;
    if (style.paint || wheel) m.emissiveIntensity = 0;
  }
  const bright = base.r.max(base.g).max(base.b);
  // Atlas ô tô lưu mask ở alpha. Xe hai bánh cũ vẫn suy ra vùng sơn từ màu.
  const mask =
    source.userData.paintMask && source.map
      ? texture(source.map).a
      : !wheel && source.name === "BakedMaterial"
        ? smoothstep(0.025, 0.12, bright.sub(base.r.min(base.g).min(base.b)))
        : /^(Body_Paint|Rim|ScooterAlloy)$/.test(source.name)
          ? float(1)
          : smoothstep(wheel ? 0.018 : 0.025, wheel ? 0.09 : 0.14, bright);
  const tint = wheel ? RIM_COLORS[style.rim] : PAINT_COLORS[style.paint];
  const shade =
    source.name === "Rim"
      ? bright.mul(1.55).add(0.14)
      : bright.mul(0.45).add(0.65);
  let enamel = tint ? color(tint).rgb.mul(shade) : base;
  if (!wheel && style.stripe) {
    const x = positionLocal.x;
    const targa = style.stripe === 2;
    const tri = style.stripe === 3;
    const dist = targa
      ? positionLocal.z.abs()
      : tri
        ? x.abs()
        : x.abs().sub(0.16).abs();
    const width = targa ? 0.23 : tri ? 0.18 : 0.085;
    const ink = tri
      ? mix(
          mix(color("#188951"), color("#fffaf0"), float(x.greaterThan(-0.06))),
          color("#c52036"),
          float(x.greaterThan(0.06)),
        )
      : color(targa ? "#242530" : "#fffaf0");
    enamel = mix(
      enamel,
      ink,
      smoothstep(width - 0.004, width, dist).oneMinus(),
    );
  }
  m.colorNode = mix(base, enamel, mask);
  m.roughnessNode = mix(
    float(source.roughness),
    float(!wheel && style.finish === 1 ? 0.64 : 0.26),
    mask,
  );
  m.metalnessNode = mix(
    float(source.metalness),
    float(wheel ? 0.76 : style.finish === 2 ? 0.56 : 0.18),
    mask,
  );
  variants.set(key, new WeakRef(m));
  m.addEventListener("dispose", () => {
    if (variants.get(key)?.deref() === m) variants.delete(key);
  });
  cache.set(source, variants);
  shared.add(m);
  return m;
}
