// @ts-nocheck -- file sinh bởi img2threejs (generate_threejs_factory.py), không theo noUncheckedIndexedAccess của dự án
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { BokehPass } from 'three/examples/jsm/postprocessing/BokehPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';

export type ProceduralModelOptions = {
  wireframe?: boolean;
  castShadow?: boolean;
  receiveShadow?: boolean;
  textureSize?: number;
  textureAnisotropy?: number;
  qualityPriority?: 'reference-fidelity' | 'balanced';
};

export type ProceduralModelRuntime = {
  nodes: Record<string, THREE.Object3D>;
  meshes: Record<string, THREE.Mesh>;
  sockets: Record<string, THREE.Object3D>;
  colliders: Record<string, unknown>;
  destructionGroups: Record<string, THREE.Object3D[]>;
};

type SculptMaterialSpec = Record<string, any>;

function hashString(value: string): number {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function readLayerNumber(value: unknown, keys: string[], fallback: number): number {
  if (typeof value === 'number') return value;
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    for (const key of keys) {
      if (typeof record[key] === 'number') return record[key] as number;
    }
  }
  return fallback;
}

function hexToRgb(hex: string): [number, number, number] {
  const normalized = /^#[0-9a-f]{3}$/i.test(hex)
    ? '#' + hex.slice(1).split('').map((part) => part + part).join('')
    : hex;
  const value = /^#[0-9a-f]{6}$/i.test(normalized) ? Number.parseInt(normalized.slice(1), 16) : 0x8a7a5f;
  return [clampAlbedoChannel((value >> 16) & 255), clampAlbedoChannel((value >> 8) & 255), clampAlbedoChannel(value & 255)];
}

function materialPalette(spec: SculptMaterialSpec): string[] {
  const palette = spec.colorVariation?.palette;
  if (Array.isArray(palette) && palette.length > 0) return palette.filter((value) => typeof value === 'string');
  const secondary = spec.albedo?.secondary;
  const colors = [spec.baseColor ?? spec.color ?? spec.albedo?.dominant, ...(Array.isArray(secondary) ? secondary : [])];
  return colors.filter((value): value is string => typeof value === 'string' && value.startsWith('#'));
}

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

function clampAlbedoChannel(value: number): number {
  return Math.max(30, Math.min(240, Math.round(value)));
}

function clampPbrF0(value: number): number {
  return Math.max(0.02, Math.min(1, value));
}

function clampPbrIor(value: number): number {
  return Math.max(1, Math.min(2.5, value));
}

function clampPbrMetalness(value: number): number {
  return value >= 0.5 ? 1 : 0;
}

function clampedAlbedoColor(spec: SculptMaterialSpec): THREE.Color {
  const source = typeof spec.baseColor === 'string' ? spec.baseColor : '#8A7A5F';
  // setStyle with an explicit SRGBColorSpace, NOT the numeric constructor.
  //
  // `new THREE.Color(r, g, b)` treats its arguments as LINEAR working-space components,
  // while an authored `baseColor` hex is sRGB. Feeding one to the other skipped the
  // transfer function and lifted every dark albedo: #2e2a28, authored as a near-black
  // vinyl, rendered at roughly sRGB 0.46 — a mid grey. The error is largest exactly where
  // it matters most, because the transfer curve is steepest near black.
  return new THREE.Color().setStyle(source, THREE.SRGBColorSpace);
}

function smoothCurve(value: number): number {
  return value * value * (3 - 2 * value);
}

function periodicHash(x: number, y: number, seed: number, periodX: number, periodY: number): number {
  const wrappedX = ((x % periodX) + periodX) % periodX;
  const wrappedY = ((y % periodY) + periodY) % periodY;
  let value = Math.imul(wrappedX + seed * 17, 374761393) ^ Math.imul(wrappedY + seed * 31, 668265263);
  value = Math.imul(value ^ (value >>> 13), 1274126177);
  return ((value ^ (value >>> 16)) >>> 0) / 4294967295;
}

function periodicValueNoise(u: number, v: number, seed: number, periodX: number, periodY: number): number {
  const x = u * periodX;
  const y = v * periodY;
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const tx = smoothCurve(x - x0);
  const ty = smoothCurve(y - y0);
  const a = periodicHash(x0, y0, seed, periodX, periodY);
  const b = periodicHash(x0 + 1, y0, seed, periodX, periodY);
  const c = periodicHash(x0, y0 + 1, seed, periodX, periodY);
  const d = periodicHash(x0 + 1, y0 + 1, seed, periodX, periodY);
  return THREE.MathUtils.lerp(THREE.MathUtils.lerp(a, b, tx), THREE.MathUtils.lerp(c, d, tx), ty);
}

type SurfaceBand = {
  frequency: number;
  amplitude: number;
  stretchX: number;
  stretchY: number;
  ridge: boolean;
};

function surfaceBands(spec: SculptMaterialSpec): SurfaceBand[] {
  const source = Array.isArray(spec.surfaceFrequencyBands) ? spec.surfaceFrequencyBands : [];
  const parsed = source.flatMap((item: unknown) => {
    if (!item || typeof item !== 'object') return [];
    const band = item as Record<string, unknown>;
    const frequency = typeof band.frequency === 'number' ? band.frequency : 0;
    const amplitude = typeof band.amplitude === 'number' ? band.amplitude : 0;
    if (frequency <= 0 || amplitude <= 0) return [];
    const stretch = Array.isArray(band.stretch) ? band.stretch : [1, 1];
    const description = `${String(band.pattern ?? '')} ${String(band.role ?? '')}`.toLowerCase();
    return [{
      frequency,
      amplitude,
      stretchX: typeof stretch[0] === 'number' ? Math.max(0.1, stretch[0]) : 1,
      stretchY: typeof stretch[1] === 'number' ? Math.max(0.1, stretch[1]) : 1,
      ridge: /(ridge|groove|grain|fiber|striated|crack)/.test(description),
    }];
  });
  return parsed.length > 0 ? parsed : [
    { frequency: 2, amplitude: 0.42, stretchX: 1, stretchY: 1, ridge: false },
    { frequency: 12, amplitude: 0.22, stretchX: 1, stretchY: 1, ridge: false },
    { frequency: 56, amplitude: 0.08, stretchX: 1, stretchY: 1, ridge: false },
  ];
}

function sampleSurface(u: number, v: number, bands: SurfaceBand[], seed: number): number {
  let value = 0;
  let weight = 0;
  for (let index = 0; index < bands.length; index += 1) {
    const band = bands[index];
    const periodX = Math.max(1, Math.round(band.frequency * band.stretchX));
    const periodY = Math.max(1, Math.round(band.frequency * band.stretchY));
    let sample = periodicValueNoise(u, v, seed + index * 1013, periodX, periodY);
    if (band.ridge) sample = 1 - Math.abs(sample * 2 - 1);
    value += sample * band.amplitude;
    weight += band.amplitude;
  }
  return weight > 0 ? clamp01(value / weight) : 0.5;
}

function mixPalette(colors: [number, number, number][], value: number): [number, number, number] {
  if (colors.length === 1) return colors[0];
  const scaled = clamp01(value) * (colors.length - 1);
  const index = Math.min(colors.length - 2, Math.floor(scaled));
  const mix = scaled - index;
  const a = colors[index];
  const b = colors[index + 1];
  return [
    Math.round(THREE.MathUtils.lerp(a[0], b[0], mix)),
    Math.round(THREE.MathUtils.lerp(a[1], b[1], mix)),
    Math.round(THREE.MathUtils.lerp(a[2], b[2], mix)),
  ];
}

type ColorGradientStop = { offset: number; color: string };
type ColorGradientSpec = {
  type: 'linear' | 'radial';
  axis: [number, number];
  stops: ColorGradientStop[];
};

function parseRgba(value: string): [number, number, number] {
  const match = /rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/.exec(value);
  if (!match) return [138, 122, 95];
  return [clampAlbedoChannel(Number(match[1])), clampAlbedoChannel(Number(match[2])), clampAlbedoChannel(Number(match[3]))];
}

// Analytical per-pixel gradient sample. The extraction schema's colorGradient carries
// exact rgba(...) stop colors (see extract_part_color_recipe.py), so this samples the
// same trend directly in JS math rather than round-tripping through a Canvas 2D
// createLinearGradient/createRadialGradient object — same visual result, and it composes
// directly with the existing noise/height-correlated colorVariation blend below.
function sampleColorGradient(gradient: ColorGradientSpec, u: number, v: number): [number, number, number] {
  const stops = gradient.stops.length >= 2 ? gradient.stops : [{ offset: 0, color: 'rgba(138,122,95,1)' }, { offset: 1, color: 'rgba(138,122,95,1)' }];
  let t: number;
  if (gradient.type === 'radial') {
    const [cx, cy] = gradient.axis;
    const dx = u - cx;
    const dy = v - cy;
    const maxRadius = Math.max(0.001, Math.hypot(Math.max(cx, 1 - cx), Math.max(cy, 1 - cy)));
    t = clamp01(Math.hypot(dx, dy) / maxRadius);
  } else {
    const [ax, ay] = gradient.axis;
    const projection = (u - 0.5) * ax + (v - 0.5) * ay;
    const maxProjection = 0.5 * (Math.abs(ax) + Math.abs(ay)) || 0.5;
    t = clamp01(projection / maxProjection + 0.5);
  }
  const scaled = t * (stops.length - 1);
  const index = Math.min(stops.length - 2, Math.max(0, Math.floor(scaled)));
  const mix = scaled - index;
  const a = parseRgba(stops[index].color);
  const b = parseRgba(stops[index + 1].color);
  return [
    THREE.MathUtils.lerp(a[0], b[0], mix),
    THREE.MathUtils.lerp(a[1], b[1], mix),
    THREE.MathUtils.lerp(a[2], b[2], mix),
  ];
}

function writePixel(data: Uint8ClampedArray, offset: number, red: number, green: number, blue: number): void {
  data[offset] = Math.max(0, Math.min(255, Math.round(red)));
  data[offset + 1] = Math.max(0, Math.min(255, Math.round(green)));
  data[offset + 2] = Math.max(0, Math.min(255, Math.round(blue)));
  data[offset + 3] = 255;
}

function makeCanvas(size: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  return canvas;
}

function createMapTexture(
  canvas: HTMLCanvasElement,
  colorSpace: THREE.ColorSpace,
  spec: SculptMaterialSpec,
  options: ProceduralModelOptions,
): THREE.CanvasTexture {
  const texture = new THREE.CanvasTexture(canvas);
  const projection = spec.textureProjection && typeof spec.textureProjection === 'object' ? spec.textureProjection : {};
  const repeat = Array.isArray(projection.repeat) ? projection.repeat : [2, 2];
  texture.colorSpace = colorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(
    typeof repeat[0] === 'number' ? repeat[0] : 2,
    typeof repeat[1] === 'number' ? repeat[1] : 2,
  );
  texture.anisotropy = Math.max(1, Math.round(options.textureAnisotropy ?? projection.anisotropy ?? 8));
  texture.needsUpdate = true;
  return texture;
}

type ProceduralTextureSet = {
  albedo: THREE.Texture;
  roughness: THREE.Texture;
  height: THREE.Texture;
  normal: THREE.Texture;
  ao: THREE.Texture;
  source: 'reference-pixel-extraction' | 'procedural';
};

function referenceMapUrl(spec: SculptMaterialSpec, channel: string): string | null {
  const reference = spec.referencePbr;
  if (!reference || typeof reference !== 'object') return null;
  if (reference.usable === false) return null;
  const confidence = typeof reference.confidence === 'number'
    ? reference.confidence
    : (typeof reference.estimatedFidelity === 'number' ? reference.estimatedFidelity : 0);
  const threshold = typeof reference.targetThreshold === 'number' ? reference.targetThreshold : 0.7;
  if (confidence < threshold) return null;
  const maps = reference.maps;
  if (!maps || typeof maps !== 'object') return null;
  const map = (maps as Record<string, unknown>)[channel];
  if (!map || typeof map !== 'object') return null;
  const record = map as Record<string, unknown>;
  const url = typeof record.url === 'string' && record.url.trim() ? record.url : record.path;
  return typeof url === 'string' && url.trim() ? url : null;
}

function createLoadedMapTexture(
  url: string,
  colorSpace: THREE.ColorSpace,
  spec: SculptMaterialSpec,
  options: ProceduralModelOptions,
): THREE.Texture {
  const texture = new THREE.TextureLoader().load(url);
  const projection = spec.textureProjection && typeof spec.textureProjection === 'object' ? spec.textureProjection : {};
  const repeat = Array.isArray(projection.repeat) ? projection.repeat : [1, 1];
  texture.colorSpace = colorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(
    typeof repeat[0] === 'number' ? repeat[0] : 1,
    typeof repeat[1] === 'number' ? repeat[1] : 1,
  );
  texture.anisotropy = Math.max(1, Math.round(options.textureAnisotropy ?? projection.anisotropy ?? 8));
  texture.needsUpdate = true;
  return texture;
}

function makeReferenceTextureSet(spec: SculptMaterialSpec, options: ProceduralModelOptions): ProceduralTextureSet | null {
  const albedo = referenceMapUrl(spec, 'albedo');
  const roughness = referenceMapUrl(spec, 'roughness');
  const height = referenceMapUrl(spec, 'height');
  const normal = referenceMapUrl(spec, 'normal');
  const ao = referenceMapUrl(spec, 'ao');
  if (!albedo || !roughness || !height || !normal || !ao) return null;
  return {
    albedo: createLoadedMapTexture(albedo, THREE.SRGBColorSpace, spec, options),
    roughness: createLoadedMapTexture(roughness, THREE.NoColorSpace, spec, options),
    height: createLoadedMapTexture(height, THREE.NoColorSpace, spec, options),
    normal: createLoadedMapTexture(normal, THREE.NoColorSpace, spec, options),
    ao: createLoadedMapTexture(ao, THREE.NoColorSpace, spec, options),
    source: 'reference-pixel-extraction',
  };
}

function makeProceduralTextureSet(
  id: string,
  spec: SculptMaterialSpec,
  options: ProceduralModelOptions,
): ProceduralTextureSet | null {
  if (typeof document === 'undefined') return null;
  const qualityFirst = (options.qualityPriority ?? 'reference-fidelity') === 'reference-fidelity';
  const requested = options.textureSize ?? spec.textureResolution;
  const requestedSize = typeof requested === 'number' && Number.isFinite(requested)
    ? requested
    : (qualityFirst ? 1024 : 512);
  const size = Math.max(256, Math.min(2048, 2 ** Math.round(Math.log2(requestedSize))));
  const canvases = {
    albedo: makeCanvas(size),
    roughness: makeCanvas(size),
    height: makeCanvas(size),
    normal: makeCanvas(size),
    ao: makeCanvas(size),
  };
  const contexts = {
    albedo: canvases.albedo.getContext('2d'),
    roughness: canvases.roughness.getContext('2d'),
    height: canvases.height.getContext('2d'),
    normal: canvases.normal.getContext('2d'),
    ao: canvases.ao.getContext('2d'),
  };
  if (!contexts.albedo || !contexts.roughness || !contexts.height || !contexts.normal || !contexts.ao) return null;
  const images = {
    albedo: contexts.albedo.createImageData(size, size),
    roughness: contexts.roughness.createImageData(size, size),
    height: contexts.height.createImageData(size, size),
    normal: contexts.normal.createImageData(size, size),
    ao: contexts.ao.createImageData(size, size),
  };
  const seed = hashString(id);
  const bands = surfaceBands(spec);
  const heightField = new Float32Array(size * size);
  const roughnessField = new Float32Array(size * size);
  const palette = materialPalette(spec);
  const fallback = typeof spec.baseColor === 'string' ? spec.baseColor : '#8A7A5F';
  const colors = (palette.length >= 2 ? palette : [fallback, '#6E614B', '#A08F70']).map(hexToRgb);
  const baseRoughness = clamp01(readLayerNumber(spec.roughness, ['base'], 0.76));
  const roughnessVariation = clamp01(readLayerNumber(spec.roughness, ['variation'], 0.18));
  const colorAmplitude = clamp01(readLayerNumber(spec.colorVariation, ['amplitude', 'variation'], 0.18));
  const heightCorrelation = clamp01(readLayerNumber(spec.colorVariation, ['heightCorrelation'], 0.3));
  const colorGradient: ColorGradientSpec | undefined = spec.colorGradient;
  for (let y = 0; y < size; y += 1) {
    const v = y / size;
    for (let x = 0; x < size; x += 1) {
      const u = x / size;
      const index = y * size + x;
      const height = sampleSurface(u, v, bands, seed + 101);
      const roughNoise = sampleSurface(u, v, bands, seed + 7001);
      const colorNoise = sampleSurface(u, v, bands, seed + 15013);
      heightField[index] = height;
      roughnessField[index] = clamp01(baseRoughness + (roughNoise - 0.5) * roughnessVariation * 2);
      let color: [number, number, number];
      if (colorGradient) {
        // Evidence-derived spatial gradient (Plan 1.3 Workstream C) takes priority
        // over the noise-based palette blend below — it is a measured trend, not a guess.
        color = sampleColorGradient(colorGradient, u, v);
      } else {
        const paletteValue = clamp01(
          0.5 + (colorNoise - 0.5) * colorAmplitude * 2 + (height - 0.5) * heightCorrelation
        );
        color = mixPalette(colors, paletteValue);
      }
      writePixel(images.albedo.data, index * 4, color[0], color[1], color[2]);
    }
  }
  const normalStrength = Math.max(0.05, readLayerNumber(spec.normal, ['strength', 'amplitude'], 0.35));
  const aoStrength = clamp01(readLayerNumber(spec.ambientOcclusion, ['cavityStrength', 'strength'], 0.35));
  for (let y = 0; y < size; y += 1) {
    const up = ((y - 1 + size) % size) * size;
    const down = ((y + 1) % size) * size;
    for (let x = 0; x < size; x += 1) {
      const left = (x - 1 + size) % size;
      const right = (x + 1) % size;
      const index = y * size + x;
      const center = heightField[index];
      const dx = (heightField[y * size + right] - heightField[y * size + left]) * normalStrength * 6;
      const dy = (heightField[down + x] - heightField[up + x]) * normalStrength * 6;
      const inverseLength = 1 / Math.sqrt(dx * dx + dy * dy + 1);
      const normalX = -dx * inverseLength;
      const normalY = -dy * inverseLength;
      const normalZ = inverseLength;
      const neighborAverage = (
        heightField[y * size + left] + heightField[y * size + right]
        + heightField[up + x] + heightField[down + x]
      ) * 0.25;
      const cavity = Math.max(0, neighborAverage - center);
      const ao = clamp01(1 - aoStrength * (cavity * 12 + (1 - center) * 0.16));
      const offset = index * 4;
      const heightByte = center * 255;
      const roughnessByte = roughnessField[index] * 255;
      writePixel(images.height.data, offset, heightByte, heightByte, heightByte);
      writePixel(images.roughness.data, offset, roughnessByte, roughnessByte, roughnessByte);
      writePixel(
        images.normal.data, offset,
        (normalX * 0.5 + 0.5) * 255,
        (normalY * 0.5 + 0.5) * 255,
        (normalZ * 0.5 + 0.5) * 255,
      );
      writePixel(images.ao.data, offset, ao * 255, ao * 255, ao * 255);
    }
  }
  contexts.albedo.putImageData(images.albedo, 0, 0);
  contexts.roughness.putImageData(images.roughness, 0, 0);
  contexts.height.putImageData(images.height, 0, 0);
  contexts.normal.putImageData(images.normal, 0, 0);
  contexts.ao.putImageData(images.ao, 0, 0);
  return {
    albedo: createMapTexture(canvases.albedo, THREE.SRGBColorSpace, spec, options),
    roughness: createMapTexture(canvases.roughness, THREE.NoColorSpace, spec, options),
    height: createMapTexture(canvases.height, THREE.NoColorSpace, spec, options),
    normal: createMapTexture(canvases.normal, THREE.NoColorSpace, spec, options),
    ao: createMapTexture(canvases.ao, THREE.NoColorSpace, spec, options),
    source: 'procedural',
  };
}

function createSculptMaterial(id: string, spec: SculptMaterialSpec, options: ProceduralModelOptions, denseComponent = false): THREE.MeshPhysicalMaterial {
  // A material that declares -- with evidence -- that its subject carries no texture
  // detail gets NO texture set. Synthesising one anyway is not a harmless default: the
  // branch below then forces color to white and roughness to 1 and reads both from the
  // generated maps, so the authored albedo and the reference-derived roughness are both
  // discarded, and the model gains mottling the reference does not have. Measured on the
  // tuxedo cat, whose black fur rendered as speckled grey-and-white from a palette that
  // only ever described two flat regions.
  const textureless = (spec.textureless as { declared?: boolean } | undefined)?.declared === true;
  const textures = textureless
    ? null
    : makeReferenceTextureSet(spec, options) ?? makeProceduralTextureSet(id, spec, options);
  const material = new THREE.MeshPhysicalMaterial({
    color: textures ? 0xffffff : clampedAlbedoColor(spec),
    roughness: textures ? 1 : clamp01(readLayerNumber(spec.roughness, ['base'], 0.76)),
    metalness: clampPbrMetalness(readLayerNumber(spec.metalness, ['base'], 0.0)),
    clearcoat: clamp01(readLayerNumber(spec.clearcoat, ['base', 'amount'], 0)),
    clearcoatRoughness: clamp01(readLayerNumber(spec.clearcoatRoughness, ['base'], 0.25)),
    transmission: clamp01(readLayerNumber(spec.transmission, ['base', 'amount'], 0)),
    ior: clampPbrIor(readLayerNumber(spec.ior, ['base', 'value'], 1.5)),
    thickness: Math.max(0, readLayerNumber(spec.thickness, ['base', 'amount'], 0)),
    attenuationDistance: Math.max(0.001, readLayerNumber(spec.attenuationDistance, ['base', 'value'], Infinity)),
    attenuationColor: new THREE.Color(typeof spec.attenuationColor === 'string' ? spec.attenuationColor : '#ffffff'),
    sheen: clamp01(readLayerNumber(spec.sheen, ['base', 'amount'], 0)),
    sheenColor: new THREE.Color(typeof spec.sheenColor === 'string' ? spec.sheenColor : '#ffffff'),
    sheenRoughness: clamp01(readLayerNumber(spec.sheenRoughness, ['base'], 1.0)),
    iridescence: clamp01(readLayerNumber(spec.iridescence, ['base', 'amount'], 0)),
    iridescenceIOR: clampPbrIor(readLayerNumber(spec.iridescenceIOR, ['base', 'value'], 1.3)),
    anisotropy: clamp01(readLayerNumber(spec.anisotropy, ['base', 'amount'], 0)),
    anisotropyRotation: readLayerNumber(spec.anisotropy, ['rotation'], 0),
    specularIntensity: clampPbrF0(readLayerNumber(spec.specularF0 ?? spec.f0 ?? spec.specularIntensity, ['base', 'value'], 1.0)),
    specularColor: new THREE.Color(typeof spec.specularColor === 'string' ? spec.specularColor : '#ffffff'),
    emissive: new THREE.Color(typeof spec.emissive === 'string' ? spec.emissive : '#000000'),
    emissiveIntensity: Math.max(0, readLayerNumber(spec.emissiveIntensity, ['base'], 1.0)),
    opacity: clamp01(readLayerNumber(spec.opacity, ['base'], 1)),
    transparent: readLayerNumber(spec.transmission, ['base', 'amount'], 0) > 0 || readLayerNumber(spec.opacity, ['base'], 1) < 1,
    alphaTest: Math.max(0, readLayerNumber(spec.alpha, ['cutoff', 'alphaTest'], 0)),
    wireframe: options.wireframe ?? false,
    side: spec.doubleSided === true ? THREE.DoubleSide : THREE.FrontSide,
    flatShading: spec.flatShading === true,
  });
  if (textures) {
    material.map = textures.albedo;
    material.roughnessMap = textures.roughness;
    material.normalMap = textures.normal;
    material.normalScale.setScalar(Math.max(0.05, readLayerNumber(spec.normal, ['strength', 'amplitude'], 0.35)));
    material.aoMap = textures.ao;
    material.aoMap.channel = 0;
    material.aoMapIntensity = readLayerNumber(spec.ambientOcclusion, ['cavityStrength', 'strength'], 0.35);
    const denseMesh = denseComponent || spec.denseMesh === true || spec.geometryDensity === 'dense' || spec.topologyClass === 'dense';
    const bumpScale = Math.max(0, readLayerNumber(spec.bump, ['amplitude', 'strength'], 0));
    const effectiveBumpScale = denseMesh ? Math.max(0.05, bumpScale) : bumpScale;
    if (effectiveBumpScale > 0) {
      material.bumpMap = textures.height;
      material.bumpScale = effectiveBumpScale;
    }
    const displacementScale = Math.max(0, readLayerNumber(spec.displacement, ['amplitude', 'strength'], 0));
    const effectiveDisplacementScale = denseMesh ? Math.max(0.005, displacementScale) : displacementScale;
    if (effectiveDisplacementScale > 0) {
      material.displacementMap = textures.height;
      material.displacementScale = effectiveDisplacementScale;
      material.displacementBias = -effectiveDisplacementScale * 0.5;
    }
  }
  material.envMapIntensity = readLayerNumber(spec, ['envMapIntensity'], 0.8);
  material.userData.sculptMaterial = spec;
  material.userData.proceduralMapsIndependent = true;
  material.userData.pbrConstraints = { albedoRange: [30, 240], binaryMetalness: true, f0Range: [0.02, 1], iorRange: [1, 2.5] };
  material.userData.pbrTextureSource = textures?.source ?? 'flat-fallback';
  material.userData.referencePbr = spec.referencePbr ?? null;
  material.userData.referenceMaterialId = spec.referenceMaterialId ?? spec.materialReference?.profileId ?? null;
  material.userData.materialEvidence = spec.materialEvidence ?? null;
  material.userData.validationViews = spec.materialReference?.validationViews ?? [];
  material.needsUpdate = true;
  return material;
}

type AttachmentEndpoint = {
  start: THREE.Vector3;
  midpoint: THREE.Vector3;
  quaternion: THREE.Quaternion;
  length: number;
  baseRadius: number;
  endRadius: number;
};

function readVector3(value: unknown, fallback: [number, number, number]): THREE.Vector3 {
  if (Array.isArray(value) && value.length === 3 && value.every((item) => typeof item === 'number')) {
    return new THREE.Vector3(value[0], value[1], value[2]);
  }
  return new THREE.Vector3(fallback[0], fallback[1], fallback[2]);
}

function readNumber(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function makeAttachmentEndpoint(attachment: unknown): AttachmentEndpoint | null {
  if (!attachment || typeof attachment !== 'object') return null;
  const record = attachment as Record<string, unknown>;
  const start = readVector3(record.localStart, [0, 0, 0]);
  const end = readVector3(record.localEnd, [0, 1, 0]);
  const delta = end.clone().sub(start);
  const length = delta.length();
  if (length <= 0.0001) return null;
  const direction = delta.clone().normalize();
  const quaternion = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction);
  const baseRadius = Math.max(0.005, readNumber(record.baseRadius, 0.06));
  const endRadius = Math.max(0.003, readNumber(record.endRadius, baseRadius * 0.55));
  return {
    start,
    midpoint: delta.multiplyScalar(0.5),
    quaternion,
    length,
    baseRadius,
    endRadius,
  };
}

// Generated from ObjectSculptSpec target: Nha-go-xanh
// Sculpt build pass: optimization-pass
// This factory is intentionally pass-gated. Finish browser screenshot review before unlocking deeper passes.
export function createNhaGoXanhModel(options: ProceduralModelOptions = {}): THREE.Group {
  const root = new THREE.Group();
  root.name = "Nha-go-xanh";
  root.userData.reconstructionEvidence = {"itemFamily": null, "subtype": null, "componentAdapter": null, "route": null, "exactnessTier": null, "referenceCamera": {"solved": false, "fovDegrees": 40.0, "aspect": 1.0, "orientation": {"yaw": 0.0, "pitch": 0.0, "roll": 0.0}, "positionHint": [0.0, 0.0, 3.0], "note": "For likeness work, solve the reference camera (forge/stage1_intake/solve_camera_pose.py) so the review render aligns with the photo and the reference can be projected. Confirm by overlay review."}, "approximationNotes": []};
  root.userData.materialPipeline = {"schemaVersion": 1, "status": "proceed", "registry": "C:\\Users\\HuynhPhan\\.img2threejs\\releases\\0c0c49bc168e648dbaf9c8c080474de0b3a941b6\\img2threejs\\docs\\materials\\material-reference.json", "analysisArtifact": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-go-xanh\\material-analysis.json", "targetThreshold": 0.7, "unresolvedNotObservedMaterials": [], "regions": [{"componentId": "side_0", "regionId": "wall", "specMaterialId": "wall", "profileId": "stone.natural", "status": "proceed"}, {"componentId": "slab_0", "regionId": "ledge", "specMaterialId": "ledge", "profileId": "stone.natural", "status": "proceed"}, {"componentId": "plinth", "regionId": "plinth", "specMaterialId": "plinth", "profileId": "stone.natural", "status": "proceed"}, {"componentId": "door_0", "regionId": "shutter", "specMaterialId": "shutter", "profileId": "wood.unfinished", "status": "proceed"}, {"componentId": "bar_0_0", "regionId": "iron", "specMaterialId": "iron", "profileId": "metal.steel-brushed", "status": "proceed"}, {"componentId": "awning", "regionId": "tin", "specMaterialId": "tin", "profileId": "metal.steel-brushed", "status": "proceed"}, {"componentId": "sign", "regionId": "sign", "specMaterialId": "sign", "profileId": "plastic.matte", "status": "proceed"}, {"componentId": "sign_text", "regionId": "signred", "specMaterialId": "signred", "profileId": "plastic.matte", "status": "proceed"}, {"componentId": "shop_back", "regionId": "interior", "specMaterialId": "interior", "profileId": "stone.natural", "status": "proceed"}, {"componentId": "table_0", "regionId": "wood", "specMaterialId": "wood", "profileId": "wood.unfinished", "status": "proceed"}, {"componentId": "stool_0_0", "regionId": "stool", "specMaterialId": "stool", "profileId": "plastic.matte", "status": "proceed"}, {"componentId": "tank", "regionId": "steel", "specMaterialId": "steel", "profileId": "metal.steel-brushed", "status": "proceed"}, {"componentId": "bowls_0", "regionId": "bowl", "specMaterialId": "bowl", "profileId": "stone.natural", "status": "proceed"}, {"componentId": "plant_0_0", "regionId": "leaf", "specMaterialId": "leaf", "profileId": "fabric.woven-matte", "status": "proceed"}, {"componentId": "pot_0_0", "regionId": "pot", "specMaterialId": "pot", "profileId": "stone.natural", "status": "proceed"}], "controlledViewsRequired": ["albedo-unlit", "environment-reflection", "grazing", "neutral-studio", "reference-beauty"]};
  root.userData.materialReferenceRegistry = "C:\\Users\\HuynhPhan\\.img2threejs\\releases\\0c0c49bc168e648dbaf9c8c080474de0b3a941b6\\img2threejs\\docs\\materials\\material-reference.json";

  const materialMap: Record<string, THREE.Material> = {};
  materialMap["wall"] = createSculptMaterial(
    "wall",
    {"id": "wall", "name": "Moss green weathered paint", "type": "standard", "shaderModel": "MeshStandardMaterial / PBR approximation", "baseColor": "#8aa86a", "color": "#8aa86a", "albedo": {"dominant": "#8aa86a", "secondary": ["#a7a58a"], "samplingNotes": "sampled from reference front view"}, "colorVariation": {"palette": ["#8aa86a", "#a7a58a"], "pattern": "mottled", "amplitude": 0.15, "heightCorrelation": 0.3}, "textureResolution": 1024, "textureProjection": {"mode": "uv", "repeat": [2.0, 2.0], "anisotropy": 8, "texelDensityIntent": "Preserve stable world/object-scale detail; do not stretch micro detail with component scale."}, "surfaceFrequencyBands": [{"id": "macro", "frequency": 2.0, "amplitude": 0.42, "role": "broad color and height breakup"}, {"id": "meso", "frequency": 12.0, "amplitude": 0.22, "role": "ridges, pores, grain, dents, or equivalent visible relief"}, {"id": "micro", "frequency": 56.0, "amplitude": 0.08, "role": "highlight breakup visible under grazing light"}], "roughness": {"base": 0.78, "variation": 0.15, "map": "independent-procedural-field", "localResponse": "higher roughness in cavities, lower roughness on worn edges"}, "metalness": {"base": 0.0, "variation": 0.0}, "normal": {"pattern": "derived-from-independent-height-field", "strength": 0.35, "scale": 24.0, "space": "tangent"}, "bump": {"pattern": "none", "amplitude": 0.0, "scale": 1.0}, "displacement": {"pattern": "none", "amplitude": 0.0, "scale": 1.0, "silhouetteAffects": false}, "ambientOcclusion": {"cavityStrength": 0.25, "contactShadowBias": 0.35, "notes": "Darken creases, seams, intersections, and recessed local features."}, "wear": {"edgeWear": 0.0, "scratches": [], "chips": []}, "dirt": {"amount": 0.0, "cavityBias": 0.0, "color": "#2F2A22"}, "localOverrides": [{"id": "foot-grime", "kind": "stain", "region": "grime band at wall foot", "color": "#6f8a52", "roughnessDelta": 0.03}, {"id": "drip-stains", "kind": "stain", "region": "rain streaks under ledges", "color": "#6f8a52", "roughnessDelta": 0.02}], "shaderNotes": ["Prefer MeshPhysicalMaterial when clearcoat, sheen, transmission, or thin-surface response is observed; otherwise use MeshStandardMaterial-compatible PBR channels.", "Generate albedo, roughness, height/normal, and AO independently; never alias albedo into roughness.", "Use normal/bump/displacement only when they map to observed surface relief.", "Use displacement geometry when the observed relief changes the close-up silhouette; texture-only relief is insufficient there."], "notes": "Replace with image-derived color, roughness, noise, and edge-wear notes.", "referenceMaterialId": "stone.natural", "materialFamily": "stone", "materialSubtype": "natural", "materialFinish": "rough-or-polished", "materialReference": {"registry": "C:\\Users\\HuynhPhan\\.img2threejs\\releases\\0c0c49bc168e648dbaf9c8c080474de0b3a941b6\\img2threejs\\docs\\materials\\material-reference.json", "profileId": "stone.natural", "method": "family-subtype-finish", "confidence": 0.782, "sourceRefs": ["three.mesh-standard", "three.mesh-physical", "adobe.pbr-guide-1", "mit.material-recognition"], "requiredMaps": ["map", "roughnessMap", "normalMap"], "optionalMaps": ["aoMap", "displacementMap", "clearcoatMap"], "validationViews": ["albedo-unlit", "neutral-studio", "grazing", "reference-beauty"]}, "clearcoat": {"base": 0.0, "variation": 0.0}, "referencePbr": {"version": "1.0", "sourceImage": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-go-xanh\\/lab-i2t/nhagoxanh/material-evidence/00-wall.png", "extractor": "stage1_intake/extract_pbr_evidence.py", "method": "single-image pixel evidence with de-lighting estimate; not photogrammetry", "usable": true, "verdict": "pass", "confidence": 0.782, "estimatedFidelity": 0.782, "targetThreshold": 0.7, "hardLimit": "A single image cannot uniquely recover true albedo/roughness/normal/AO; maps are reference-derived estimates.", "maps": {"albedo": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-go-xanh\\/lab-i2t/nhagoxanh/material-evidence/pbr-00-wall/wall_albedo.png", "url": "wall_albedo.png", "channel": "albedo", "source": "reference-pixel-extraction"}, "roughness": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-go-xanh\\/lab-i2t/nhagoxanh/material-evidence/pbr-00-wall/wall_roughness.png", "url": "wall_roughness.png", "channel": "roughness", "source": "reference-pixel-extraction"}, "height": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-go-xanh\\/lab-i2t/nhagoxanh/material-evidence/pbr-00-wall/wall_height.png", "url": "wall_height.png", "channel": "height", "source": "reference-pixel-extraction"}, "normal": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-go-xanh\\/lab-i2t/nhagoxanh/material-evidence/pbr-00-wall/wall_normal.png", "url": "wall_normal.png", "channel": "normal", "source": "reference-pixel-extraction"}, "ao": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-go-xanh\\/lab-i2t/nhagoxanh/material-evidence/pbr-00-wall/wall_ao.png", "url": "wall_ao.png", "channel": "ao", "source": "reference-pixel-extraction"}}, "diagnostics": {"sourceWidth": 25, "sourceHeight": 60, "mapSize": 512, "cropBBoxPixels": {"x": 0, "y": 0, "width": 25, "height": 60}, "mask": {"backgroundColor": "#747A54", "backgroundNoise": 145.472, "transparentPixelFraction": 0.0, "foregroundCoverage": 0.922}, "mapStats": {"valueRange": 0.2921, "heightP90Gradient": 0.0425, "roughnessBase": 0.705, "roughnessVariation": 0.077, "normalStrength": 0.206, "blurRadius": 10}, "palette": ["#636A46", "#747653", "#472A16", "#575937", "#454427"]}, "warnings": ["image is not clearly isolated from background; using most pixels as material evidence", "object/background separation is weak", "single-image inverse rendering cannot prove true physical PBR; confidence is capped"]}, "textureAnalysis": {"finishClass": "painted-metal", "recipe": {"metalness": 0.0, "roughness": 0.5, "clearcoat": 1.0, "clearcoatRoughness": 0.05, "transmission": 0.0, "ior": 1.5, "envMapIntensity": 1.0, "anisotropy": 0.0, "procedural": "flat-clearcoat"}, "palette": ["#9B9D8E", "#5F6747", "#553B22", "#575838", "#585938"], "paletteHueRisk": [], "gradientAxis": "horizontal", "stats": {"meanLum": 87.0, "meanSaturation": 0.42, "gradientStrength": 0.358, "mottle": 0.012, "streakRatio": 0.94, "hueSpread": 0.077, "specularFraction": 0.0}}, "materialEvidence": {"componentId": "side_0", "regionId": "wall", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-go-xanh\\/lab-i2t/nhagoxanh/material-evidence/00-wall.png", "bbox": {"x": 205, "y": 450, "width": 25, "height": 60}, "sourceWidth": 627, "sourceHeight": 627, "loaderWarnings": [], "coverage": 0.0038}, "observations": ["chromatic base-colour response", "strong image-space gradient; verify it is material pattern, not lighting", "single-image PBR inference requires controlled render validation"], "hypothesis": {"componentId": "side_0", "regionId": "wall", "materialId": null, "family": "stone", "subtype": "natural", "finish": "rough-or-polished", "aliases": [], "confidence": 0.782, "source": "vision"}, "alternatives": []}},
    options
  );
  materialMap["ledge"] = createSculptMaterial(
    "ledge",
    {"id": "ledge", "name": "Grey concrete ledge", "type": "standard", "shaderModel": "MeshStandardMaterial / PBR approximation", "baseColor": "#a9a79c", "color": "#a9a79c", "albedo": {"dominant": "#a9a79c", "secondary": ["#a9a79c"], "samplingNotes": "sampled from reference front view"}, "colorVariation": {"palette": ["#a9a79c"], "pattern": "mottled", "amplitude": 0.15, "heightCorrelation": 0.3}, "textureResolution": 1024, "textureProjection": {"mode": "uv", "repeat": [2.0, 2.0], "anisotropy": 8, "texelDensityIntent": "Preserve stable world/object-scale detail; do not stretch micro detail with component scale."}, "surfaceFrequencyBands": [{"id": "macro", "frequency": 2.0, "amplitude": 0.42, "role": "broad color and height breakup"}, {"id": "meso", "frequency": 12.0, "amplitude": 0.22, "role": "ridges, pores, grain, dents, or equivalent visible relief"}, {"id": "micro", "frequency": 56.0, "amplitude": 0.08, "role": "highlight breakup visible under grazing light"}], "roughness": {"base": 0.78, "variation": 0.15, "map": "independent-procedural-field", "localResponse": "higher roughness in cavities, lower roughness on worn edges"}, "metalness": {"base": 0.0, "variation": 0.0}, "normal": {"pattern": "derived-from-independent-height-field", "strength": 0.35, "scale": 24.0, "space": "tangent"}, "bump": {"pattern": "none", "amplitude": 0.0, "scale": 1.0}, "displacement": {"pattern": "none", "amplitude": 0.0, "scale": 1.0, "silhouetteAffects": false}, "ambientOcclusion": {"cavityStrength": 0.25, "contactShadowBias": 0.35, "notes": "Darken creases, seams, intersections, and recessed local features."}, "wear": {"edgeWear": 0.0, "scratches": [], "chips": []}, "dirt": {"amount": 0.0, "cavityBias": 0.0, "color": "#2F2A22"}, "localOverrides": [], "shaderNotes": ["Prefer MeshPhysicalMaterial when clearcoat, sheen, transmission, or thin-surface response is observed; otherwise use MeshStandardMaterial-compatible PBR channels.", "Generate albedo, roughness, height/normal, and AO independently; never alias albedo into roughness.", "Use normal/bump/displacement only when they map to observed surface relief.", "Use displacement geometry when the observed relief changes the close-up silhouette; texture-only relief is insufficient there."], "notes": "Replace with image-derived color, roughness, noise, and edge-wear notes.", "referenceMaterialId": "stone.natural", "materialFamily": "stone", "materialSubtype": "natural", "materialFinish": "rough-or-polished", "materialReference": {"registry": "C:\\Users\\HuynhPhan\\.img2threejs\\releases\\0c0c49bc168e648dbaf9c8c080474de0b3a941b6\\img2threejs\\docs\\materials\\material-reference.json", "profileId": "stone.natural", "method": "family-subtype-finish", "confidence": 0.773, "sourceRefs": ["three.mesh-standard", "three.mesh-physical", "adobe.pbr-guide-1", "mit.material-recognition"], "requiredMaps": ["map", "roughnessMap", "normalMap"], "optionalMaps": ["aoMap", "displacementMap", "clearcoatMap"], "validationViews": ["albedo-unlit", "neutral-studio", "grazing", "reference-beauty"]}, "clearcoat": {"base": 0.0, "variation": 0.0}, "referencePbr": {"version": "1.0", "sourceImage": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-go-xanh\\/lab-i2t/nhagoxanh/material-evidence/01-ledge.png", "extractor": "stage1_intake/extract_pbr_evidence.py", "method": "single-image pixel evidence with de-lighting estimate; not photogrammetry", "usable": true, "verdict": "pass", "confidence": 0.773, "estimatedFidelity": 0.773, "targetThreshold": 0.7, "hardLimit": "A single image cannot uniquely recover true albedo/roughness/normal/AO; maps are reference-derived estimates.", "maps": {"albedo": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-go-xanh\\/lab-i2t/nhagoxanh/material-evidence/pbr-01-ledge/ledge_albedo.png", "url": "ledge_albedo.png", "channel": "albedo", "source": "reference-pixel-extraction"}, "roughness": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-go-xanh\\/lab-i2t/nhagoxanh/material-evidence/pbr-01-ledge/ledge_roughness.png", "url": "ledge_roughness.png", "channel": "roughness", "source": "reference-pixel-extraction"}, "height": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-go-xanh\\/lab-i2t/nhagoxanh/material-evidence/pbr-01-ledge/ledge_height.png", "url": "ledge_height.png", "channel": "height", "source": "reference-pixel-extraction"}, "normal": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-go-xanh\\/lab-i2t/nhagoxanh/material-evidence/pbr-01-ledge/ledge_normal.png", "url": "ledge_normal.png", "channel": "normal", "source": "reference-pixel-extraction"}, "ao": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-go-xanh\\/lab-i2t/nhagoxanh/material-evidence/pbr-01-ledge/ledge_ao.png", "url": "ledge_ao.png", "channel": "ao", "source": "reference-pixel-extraction"}}, "diagnostics": {"sourceWidth": 150, "sourceHeight": 10, "mapSize": 512, "cropBBoxPixels": {"x": 0, "y": 0, "width": 150, "height": 10}, "mask": {"backgroundColor": "#7B6F5B", "backgroundNoise": 68.942, "transparentPixelFraction": 0.0, "foregroundCoverage": 1.0}, "mapStats": {"valueRange": 0.2537, "heightP90Gradient": 0.07089, "roughnessBase": 0.738, "roughnessVariation": 0.135, "normalStrength": 0.239, "blurRadius": 10}, "palette": ["#786A58", "#695D4A", "#877866", "#59503E", "#9B8B78"]}, "warnings": ["image is not clearly isolated from background; using most pixels as material evidence", "object/background separation is weak", "single-image inverse rendering cannot prove true physical PBR; confidence is capped"]}, "textureAnalysis": {"finishClass": "painted-metal", "recipe": {"metalness": 0.0, "roughness": 0.5, "clearcoat": 1.0, "clearcoatRoughness": 0.05, "transmission": 0.0, "ior": 1.5, "envMapIntensity": 1.0, "anisotropy": 0.0, "procedural": "flat-clearcoat"}, "palette": ["#645745", "#6B604D", "#756755", "#8B7B69", "#59523F"], "paletteHueRisk": [], "gradientAxis": "vertical", "stats": {"meanLum": 107.5, "meanSaturation": 0.272, "gradientStrength": 0.232, "mottle": 0.023, "streakRatio": 3.1, "hueSpread": 0.004, "specularFraction": 0.0}}, "materialEvidence": {"componentId": "slab_0", "regionId": "ledge", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-go-xanh\\/lab-i2t/nhagoxanh/material-evidence/01-ledge.png", "bbox": {"x": 220, "y": 395, "width": 150, "height": 10}, "sourceWidth": 627, "sourceHeight": 627, "loaderWarnings": [], "coverage": 0.0038}, "observations": ["chromatic base-colour response", "directional surface frequency", "strong image-space gradient; verify it is material pattern, not lighting", "single-image PBR inference requires controlled render validation"], "hypothesis": {"componentId": "slab_0", "regionId": "ledge", "materialId": null, "family": "stone", "subtype": "natural", "finish": "rough-or-polished", "aliases": [], "confidence": 0.773, "source": "vision"}, "alternatives": []}},
    options
  );
  materialMap["plinth"] = createSculptMaterial(
    "plinth",
    {"id": "plinth", "name": "Grey plinth", "type": "standard", "shaderModel": "MeshStandardMaterial / PBR approximation", "baseColor": "#9d9a90", "color": "#9d9a90", "albedo": {"dominant": "#9d9a90", "secondary": ["#9d9a90"], "samplingNotes": "sampled from reference front view"}, "colorVariation": {"palette": ["#9d9a90"], "pattern": "mottled", "amplitude": 0.15, "heightCorrelation": 0.3}, "textureResolution": 1024, "textureProjection": {"mode": "uv", "repeat": [2.0, 2.0], "anisotropy": 8, "texelDensityIntent": "Preserve stable world/object-scale detail; do not stretch micro detail with component scale."}, "surfaceFrequencyBands": [{"id": "macro", "frequency": 2.0, "amplitude": 0.42, "role": "broad color and height breakup"}, {"id": "meso", "frequency": 12.0, "amplitude": 0.22, "role": "ridges, pores, grain, dents, or equivalent visible relief"}, {"id": "micro", "frequency": 56.0, "amplitude": 0.08, "role": "highlight breakup visible under grazing light"}], "roughness": {"base": 0.78, "variation": 0.15, "map": "independent-procedural-field", "localResponse": "higher roughness in cavities, lower roughness on worn edges"}, "metalness": {"base": 0.0, "variation": 0.0}, "normal": {"pattern": "derived-from-independent-height-field", "strength": 0.35, "scale": 24.0, "space": "tangent"}, "bump": {"pattern": "none", "amplitude": 0.0, "scale": 1.0}, "displacement": {"pattern": "none", "amplitude": 0.0, "scale": 1.0, "silhouetteAffects": false}, "ambientOcclusion": {"cavityStrength": 0.25, "contactShadowBias": 0.35, "notes": "Darken creases, seams, intersections, and recessed local features."}, "wear": {"edgeWear": 0.0, "scratches": [], "chips": []}, "dirt": {"amount": 0.0, "cavityBias": 0.0, "color": "#2F2A22"}, "localOverrides": [], "shaderNotes": ["Prefer MeshPhysicalMaterial when clearcoat, sheen, transmission, or thin-surface response is observed; otherwise use MeshStandardMaterial-compatible PBR channels.", "Generate albedo, roughness, height/normal, and AO independently; never alias albedo into roughness.", "Use normal/bump/displacement only when they map to observed surface relief.", "Use displacement geometry when the observed relief changes the close-up silhouette; texture-only relief is insufficient there."], "notes": "Replace with image-derived color, roughness, noise, and edge-wear notes.", "referenceMaterialId": "stone.natural", "materialFamily": "stone", "materialSubtype": "natural", "materialFinish": "rough-or-polished", "materialReference": {"registry": "C:\\Users\\HuynhPhan\\.img2threejs\\releases\\0c0c49bc168e648dbaf9c8c080474de0b3a941b6\\img2threejs\\docs\\materials\\material-reference.json", "profileId": "stone.natural", "method": "family-subtype-finish", "confidence": 0.762, "sourceRefs": ["three.mesh-standard", "three.mesh-physical", "adobe.pbr-guide-1", "mit.material-recognition"], "requiredMaps": ["map", "roughnessMap", "normalMap"], "optionalMaps": ["aoMap", "displacementMap", "clearcoatMap"], "validationViews": ["albedo-unlit", "neutral-studio", "grazing", "reference-beauty"]}, "clearcoat": {"base": 0.0, "variation": 0.0}, "referencePbr": {"version": "1.0", "sourceImage": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-go-xanh\\/lab-i2t/nhagoxanh/material-evidence/02-plinth.png", "extractor": "stage1_intake/extract_pbr_evidence.py", "method": "single-image pixel evidence with de-lighting estimate; not photogrammetry", "usable": true, "verdict": "pass", "confidence": 0.762, "estimatedFidelity": 0.762, "targetThreshold": 0.7, "hardLimit": "A single image cannot uniquely recover true albedo/roughness/normal/AO; maps are reference-derived estimates.", "maps": {"albedo": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-go-xanh\\/lab-i2t/nhagoxanh/material-evidence/pbr-02-plinth/plinth_albedo.png", "url": "plinth_albedo.png", "channel": "albedo", "source": "reference-pixel-extraction"}, "roughness": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-go-xanh\\/lab-i2t/nhagoxanh/material-evidence/pbr-02-plinth/plinth_roughness.png", "url": "plinth_roughness.png", "channel": "roughness", "source": "reference-pixel-extraction"}, "height": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-go-xanh\\/lab-i2t/nhagoxanh/material-evidence/pbr-02-plinth/plinth_height.png", "url": "plinth_height.png", "channel": "height", "source": "reference-pixel-extraction"}, "normal": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-go-xanh\\/lab-i2t/nhagoxanh/material-evidence/pbr-02-plinth/plinth_normal.png", "url": "plinth_normal.png", "channel": "normal", "source": "reference-pixel-extraction"}, "ao": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-go-xanh\\/lab-i2t/nhagoxanh/material-evidence/pbr-02-plinth/plinth_ao.png", "url": "plinth_ao.png", "channel": "ao", "source": "reference-pixel-extraction"}}, "diagnostics": {"sourceWidth": 200, "sourceHeight": 12, "mapSize": 512, "cropBBoxPixels": {"x": 0, "y": 0, "width": 200, "height": 12}, "mask": {"backgroundColor": "#86796A", "backgroundNoise": 34.132, "transparentPixelFraction": 0.0, "foregroundCoverage": 0.9504}, "mapStats": {"valueRange": 0.2117, "heightP90Gradient": 0.09893, "roughnessBase": 0.752, "roughnessVariation": 0.171, "normalStrength": 0.272, "blurRadius": 10}, "palette": ["#7F7163", "#998B7C", "#897B6C", "#76685A", "#AC9F8F"]}, "warnings": ["image is not clearly isolated from background; using most pixels as material evidence", "object/background separation is weak", "single-image inverse rendering cannot prove true physical PBR; confidence is capped", "low value range weakens height/roughness inference"]}, "textureAnalysis": {"finishClass": "painted-metal", "recipe": {"metalness": 0.0, "roughness": 0.5, "clearcoat": 1.0, "clearcoatRoughness": 0.05, "transmission": 0.0, "ior": 1.5, "envMapIntensity": 1.0, "anisotropy": 0.0, "procedural": "flat-clearcoat"}, "palette": ["#908373", "#998B7C", "#7A6C5E", "#7F7163", "#807264"], "paletteHueRisk": [], "gradientAxis": "vertical", "stats": {"meanLum": 128.7, "meanSaturation": 0.206, "gradientStrength": 0.193, "mottle": 0.021, "streakRatio": 3.11, "hueSpread": 0.001, "specularFraction": 0.0}}, "materialEvidence": {"componentId": "plinth", "regionId": "plinth", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-go-xanh\\/lab-i2t/nhagoxanh/material-evidence/02-plinth.png", "bbox": {"x": 210, "y": 590, "width": 200, "height": 12}, "sourceWidth": 627, "sourceHeight": 627, "loaderWarnings": [], "coverage": 0.0061}, "observations": ["chromatic base-colour response", "directional surface frequency", "strong image-space gradient; verify it is material pattern, not lighting", "single-image PBR inference requires controlled render validation"], "hypothesis": {"componentId": "plinth", "regionId": "plinth", "materialId": null, "family": "stone", "subtype": "natural", "finish": "rough-or-polished", "aliases": [], "confidence": 0.762, "source": "vision"}, "alternatives": []}},
    options
  );
  materialMap["shutter"] = createSculptMaterial(
    "shutter",
    {"id": "shutter", "name": "Brown louvred wood shutter", "type": "standard", "shaderModel": "MeshStandardMaterial / PBR approximation", "baseColor": "#7a4a2c", "color": "#7a4a2c", "albedo": {"dominant": "#7a4a2c", "secondary": ["#7a4a2c"], "samplingNotes": "sampled from reference front view"}, "colorVariation": {"palette": ["#7a4a2c"], "pattern": "mottled", "amplitude": 0.15, "heightCorrelation": 0.3}, "textureResolution": 1024, "textureProjection": {"mode": "uv", "repeat": [2.0, 2.0], "anisotropy": 8, "texelDensityIntent": "Preserve stable world/object-scale detail; do not stretch micro detail with component scale."}, "surfaceFrequencyBands": [{"id": "macro", "frequency": 2.0, "amplitude": 0.42, "role": "broad color and height breakup"}, {"id": "meso", "frequency": 12.0, "amplitude": 0.22, "role": "ridges, pores, grain, dents, or equivalent visible relief"}, {"id": "micro", "frequency": 56.0, "amplitude": 0.08, "role": "highlight breakup visible under grazing light"}], "roughness": {"base": 0.72, "variation": 0.15, "map": "independent-procedural-field", "localResponse": "higher roughness in cavities, lower roughness on worn edges"}, "metalness": {"base": 0.0, "variation": 0.0}, "normal": {"pattern": "derived-from-independent-height-field", "strength": 0.35, "scale": 24.0, "space": "tangent"}, "bump": {"pattern": "none", "amplitude": 0.0, "scale": 1.0}, "displacement": {"pattern": "none", "amplitude": 0.0, "scale": 1.0, "silhouetteAffects": false}, "ambientOcclusion": {"cavityStrength": 0.25, "contactShadowBias": 0.35, "notes": "Darken creases, seams, intersections, and recessed local features."}, "wear": {"edgeWear": 0.0, "scratches": [], "chips": []}, "dirt": {"amount": 0.0, "cavityBias": 0.0, "color": "#2F2A22"}, "localOverrides": [], "shaderNotes": ["Prefer MeshPhysicalMaterial when clearcoat, sheen, transmission, or thin-surface response is observed; otherwise use MeshStandardMaterial-compatible PBR channels.", "Generate albedo, roughness, height/normal, and AO independently; never alias albedo into roughness.", "Use normal/bump/displacement only when they map to observed surface relief.", "Use displacement geometry when the observed relief changes the close-up silhouette; texture-only relief is insufficient there."], "notes": "Replace with image-derived color, roughness, noise, and edge-wear notes.", "referenceMaterialId": "wood.unfinished", "materialFamily": "wood", "materialSubtype": "generic", "materialFinish": "unfinished", "materialReference": {"registry": "C:\\Users\\HuynhPhan\\.img2threejs\\releases\\0c0c49bc168e648dbaf9c8c080474de0b3a941b6\\img2threejs\\docs\\materials\\material-reference.json", "profileId": "wood.unfinished", "method": "family-subtype-finish", "confidence": 0.813, "sourceRefs": ["three.mesh-standard", "three.texture", "adobe.pbr-guide-1", "mit.material-recognition"], "requiredMaps": ["map", "roughnessMap", "normalMap"], "optionalMaps": ["aoMap", "anisotropyMap"], "validationViews": ["albedo-unlit", "neutral-studio", "grazing"]}, "anisotropy": {"base": 0.12, "variation": 0.0}, "referencePbr": {"version": "1.0", "sourceImage": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-go-xanh\\/lab-i2t/nhagoxanh/material-evidence/03-shutter.png", "extractor": "stage1_intake/extract_pbr_evidence.py", "method": "single-image pixel evidence with de-lighting estimate; not photogrammetry", "usable": true, "verdict": "pass", "confidence": 0.813, "estimatedFidelity": 0.813, "targetThreshold": 0.7, "hardLimit": "A single image cannot uniquely recover true albedo/roughness/normal/AO; maps are reference-derived estimates.", "maps": {"albedo": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-go-xanh\\/lab-i2t/nhagoxanh/material-evidence/pbr-03-shutter/shutter_albedo.png", "url": "shutter_albedo.png", "channel": "albedo", "source": "reference-pixel-extraction"}, "roughness": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-go-xanh\\/lab-i2t/nhagoxanh/material-evidence/pbr-03-shutter/shutter_roughness.png", "url": "shutter_roughness.png", "channel": "roughness", "source": "reference-pixel-extraction"}, "height": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-go-xanh\\/lab-i2t/nhagoxanh/material-evidence/pbr-03-shutter/shutter_height.png", "url": "shutter_height.png", "channel": "height", "source": "reference-pixel-extraction"}, "normal": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-go-xanh\\/lab-i2t/nhagoxanh/material-evidence/pbr-03-shutter/shutter_normal.png", "url": "shutter_normal.png", "channel": "normal", "source": "reference-pixel-extraction"}, "ao": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-go-xanh\\/lab-i2t/nhagoxanh/material-evidence/pbr-03-shutter/shutter_ao.png", "url": "shutter_ao.png", "channel": "ao", "source": "reference-pixel-extraction"}}, "diagnostics": {"sourceWidth": 30, "sourceHeight": 40, "mapSize": 512, "cropBBoxPixels": {"x": 0, "y": 0, "width": 30, "height": 40}, "mask": {"backgroundColor": "#3D4024", "backgroundNoise": 88.165, "transparentPixelFraction": 0.0, "foregroundCoverage": 0.9633}, "mapStats": {"valueRange": 0.416, "heightP90Gradient": 0.09309, "roughnessBase": 0.748, "roughnessVariation": 0.18, "normalStrength": 0.265, "blurRadius": 10}, "palette": ["#4A3A22", "#0D0C08", "#674631", "#856B56", "#342515"]}, "warnings": ["image is not clearly isolated from background; using most pixels as material evidence", "object/background separation is weak", "single-image inverse rendering cannot prove true physical PBR; confidence is capped"]}, "textureAnalysis": {"finishClass": "painted-metal", "recipe": {"metalness": 0.0, "roughness": 0.5, "clearcoat": 1.0, "clearcoatRoughness": 0.05, "transmission": 0.0, "ior": 1.5, "envMapIntensity": 1.0, "anisotropy": 0.0, "procedural": "flat-clearcoat"}, "palette": ["#1F1C12", "#222116", "#372E22", "#503620", "#4C331E"], "paletteHueRisk": [], "gradientAxis": "horizontal", "stats": {"meanLum": 55.9, "meanSaturation": 0.471, "gradientStrength": 0.386, "mottle": 0.037, "streakRatio": 1.52, "hueSpread": 0.09, "specularFraction": 0.0}}, "materialEvidence": {"componentId": "door_0", "regionId": "shutter", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-go-xanh\\/lab-i2t/nhagoxanh/material-evidence/03-shutter.png", "bbox": {"x": 300, "y": 130, "width": 30, "height": 40}, "sourceWidth": 627, "sourceHeight": 627, "loaderWarnings": [], "coverage": 0.0031}, "observations": ["chromatic base-colour response", "strong image-space gradient; verify it is material pattern, not lighting", "single-image PBR inference requires controlled render validation"], "hypothesis": {"componentId": "door_0", "regionId": "shutter", "materialId": null, "family": "wood", "subtype": "generic", "finish": "unfinished", "aliases": [], "confidence": 0.813, "source": "vision"}, "alternatives": []}},
    options
  );
  materialMap["iron"] = createSculptMaterial(
    "iron",
    {"id": "iron", "name": "Rusty iron cage bars", "type": "standard", "shaderModel": "MeshStandardMaterial / PBR approximation", "baseColor": "#4a4038", "color": "#4a4038", "albedo": {"dominant": "#4a4038", "secondary": ["#4a4038"], "samplingNotes": "sampled from reference front view"}, "colorVariation": {"palette": ["#4a4038"], "pattern": "mottled", "amplitude": 0.15, "heightCorrelation": 0.3}, "textureResolution": 1024, "textureProjection": {"mode": "uv", "repeat": [2.0, 2.0], "anisotropy": 8, "texelDensityIntent": "Preserve stable world/object-scale detail; do not stretch micro detail with component scale."}, "surfaceFrequencyBands": [{"id": "macro", "frequency": 2.0, "amplitude": 0.42, "role": "broad color and height breakup"}, {"id": "meso", "frequency": 12.0, "amplitude": 0.22, "role": "ridges, pores, grain, dents, or equivalent visible relief"}, {"id": "micro", "frequency": 56.0, "amplitude": 0.08, "role": "highlight breakup visible under grazing light"}], "roughness": {"base": 0.35, "variation": 0.15, "map": "independent-procedural-field", "localResponse": "higher roughness in cavities, lower roughness on worn edges"}, "metalness": {"base": 1.0, "variation": 0.0}, "normal": {"pattern": "derived-from-independent-height-field", "strength": 0.35, "scale": 24.0, "space": "tangent"}, "bump": {"pattern": "none", "amplitude": 0.0, "scale": 1.0}, "displacement": {"pattern": "none", "amplitude": 0.0, "scale": 1.0, "silhouetteAffects": false}, "ambientOcclusion": {"cavityStrength": 0.25, "contactShadowBias": 0.35, "notes": "Darken creases, seams, intersections, and recessed local features."}, "wear": {"edgeWear": 0.0, "scratches": [], "chips": []}, "dirt": {"amount": 0.0, "cavityBias": 0.0, "color": "#2F2A22"}, "localOverrides": [], "shaderNotes": ["Prefer MeshPhysicalMaterial when clearcoat, sheen, transmission, or thin-surface response is observed; otherwise use MeshStandardMaterial-compatible PBR channels.", "Generate albedo, roughness, height/normal, and AO independently; never alias albedo into roughness.", "Use normal/bump/displacement only when they map to observed surface relief.", "Use displacement geometry when the observed relief changes the close-up silhouette; texture-only relief is insufficient there."], "notes": "Replace with image-derived color, roughness, noise, and edge-wear notes.", "referenceMaterialId": "metal.steel-brushed", "materialFamily": "metal", "materialSubtype": "steel", "materialFinish": "brushed", "materialReference": {"registry": "C:\\Users\\HuynhPhan\\.img2threejs\\releases\\0c0c49bc168e648dbaf9c8c080474de0b3a941b6\\img2threejs\\docs\\materials\\material-reference.json", "profileId": "metal.steel-brushed", "method": "family-subtype-finish", "confidence": 0.778, "sourceRefs": ["three.mesh-physical", "three.pmrem", "gltf.2", "khronos.gltf-pbr", "adobe.pbr-guide-2", "google.filament-pbr"], "requiredMaps": ["map", "roughnessMap", "normalMap", "anisotropyMap"], "optionalMaps": ["metalnessMap"], "validationViews": ["neutral-studio", "grazing", "environment-reflection", "reference-beauty"]}, "anisotropy": {"base": 0.85, "variation": 0.0}, "referencePbr": {"version": "1.0", "sourceImage": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-go-xanh\\/lab-i2t/nhagoxanh/material-evidence/04-iron.png", "extractor": "stage1_intake/extract_pbr_evidence.py", "method": "single-image pixel evidence with de-lighting estimate; not photogrammetry", "usable": true, "verdict": "pass", "confidence": 0.778, "estimatedFidelity": 0.778, "targetThreshold": 0.7, "hardLimit": "A single image cannot uniquely recover true albedo/roughness/normal/AO; maps are reference-derived estimates.", "maps": {"albedo": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-go-xanh\\/lab-i2t/nhagoxanh/material-evidence/pbr-04-iron/iron_albedo.png", "url": "iron_albedo.png", "channel": "albedo", "source": "reference-pixel-extraction"}, "roughness": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-go-xanh\\/lab-i2t/nhagoxanh/material-evidence/pbr-04-iron/iron_roughness.png", "url": "iron_roughness.png", "channel": "roughness", "source": "reference-pixel-extraction"}, "height": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-go-xanh\\/lab-i2t/nhagoxanh/material-evidence/pbr-04-iron/iron_height.png", "url": "iron_height.png", "channel": "height", "source": "reference-pixel-extraction"}, "normal": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-go-xanh\\/lab-i2t/nhagoxanh/material-evidence/pbr-04-iron/iron_normal.png", "url": "iron_normal.png", "channel": "normal", "source": "reference-pixel-extraction"}, "ao": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-go-xanh\\/lab-i2t/nhagoxanh/material-evidence/pbr-04-iron/iron_ao.png", "url": "iron_ao.png", "channel": "ao", "source": "reference-pixel-extraction"}}, "diagnostics": {"sourceWidth": 8, "sourceHeight": 60, "mapSize": 512, "cropBBoxPixels": {"x": 0, "y": 0, "width": 8, "height": 60}, "mask": {"backgroundColor": "#49452C", "backgroundNoise": 57.306, "transparentPixelFraction": 0.0, "foregroundCoverage": 1.0}, "mapStats": {"valueRange": 0.2749, "heightP90Gradient": 0.07287, "roughnessBase": 0.697, "roughnessVariation": 0.11, "normalStrength": 0.242, "blurRadius": 10}, "palette": ["#635C41", "#3A4124", "#524E33", "#262E15", "#8F6F5D"]}, "warnings": ["image is not clearly isolated from background; using most pixels as material evidence", "object/background separation is weak", "single-image inverse rendering cannot prove true physical PBR; confidence is capped"]}, "textureAnalysis": {"finishClass": "painted-metal", "recipe": {"metalness": 0.0, "roughness": 0.5, "clearcoat": 1.0, "clearcoatRoughness": 0.05, "transmission": 0.0, "ior": 1.5, "envMapIntensity": 1.0, "anisotropy": 0.0, "procedural": "flat-clearcoat"}, "palette": ["#3B3921", "#44442A", "#504E31", "#565739", "#5A5B3B"], "paletteHueRisk": [], "gradientAxis": "vertical", "stats": {"meanLum": 74.5, "meanSaturation": 0.423, "gradientStrength": 0.283, "mottle": 0.006, "streakRatio": 0.29, "hueSpread": 0.077, "specularFraction": 0.0}}, "materialEvidence": {"componentId": "bar_0_0", "regionId": "iron", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-go-xanh\\/lab-i2t/nhagoxanh/material-evidence/04-iron.png", "bbox": {"x": 225, "y": 130, "width": 8, "height": 60}, "sourceWidth": 627, "sourceHeight": 627, "loaderWarnings": [], "coverage": 0.0012}, "observations": ["chromatic base-colour response", "directional surface frequency", "strong image-space gradient; verify it is material pattern, not lighting", "single-image PBR inference requires controlled render validation"], "hypothesis": {"componentId": "bar_0_0", "regionId": "iron", "materialId": null, "family": "metal", "subtype": "steel", "finish": "brushed", "aliases": [], "confidence": 0.778, "source": "vision"}, "alternatives": []}, "needsEnvironment": true},
    options
  );
  materialMap["tin"] = createSculptMaterial(
    "tin",
    {"id": "tin", "name": "Rusty corrugated tin awning", "type": "standard", "shaderModel": "MeshStandardMaterial / PBR approximation", "baseColor": "#9a7a62", "color": "#9a7a62", "albedo": {"dominant": "#9a7a62", "secondary": ["#9a7a62"], "samplingNotes": "sampled from reference front view"}, "colorVariation": {"palette": ["#9a7a62"], "pattern": "mottled", "amplitude": 0.15, "heightCorrelation": 0.3}, "textureResolution": 1024, "textureProjection": {"mode": "uv", "repeat": [2.0, 2.0], "anisotropy": 8, "texelDensityIntent": "Preserve stable world/object-scale detail; do not stretch micro detail with component scale."}, "surfaceFrequencyBands": [{"id": "macro", "frequency": 2.0, "amplitude": 0.42, "role": "broad color and height breakup"}, {"id": "meso", "frequency": 12.0, "amplitude": 0.22, "role": "ridges, pores, grain, dents, or equivalent visible relief"}, {"id": "micro", "frequency": 56.0, "amplitude": 0.08, "role": "highlight breakup visible under grazing light"}], "roughness": {"base": 0.35, "variation": 0.15, "map": "independent-procedural-field", "localResponse": "higher roughness in cavities, lower roughness on worn edges"}, "metalness": {"base": 1.0, "variation": 0.0}, "normal": {"pattern": "derived-from-independent-height-field", "strength": 0.35, "scale": 24.0, "space": "tangent"}, "bump": {"pattern": "none", "amplitude": 0.0, "scale": 1.0}, "displacement": {"pattern": "none", "amplitude": 0.0, "scale": 1.0, "silhouetteAffects": false}, "ambientOcclusion": {"cavityStrength": 0.25, "contactShadowBias": 0.35, "notes": "Darken creases, seams, intersections, and recessed local features."}, "wear": {"edgeWear": 0.0, "scratches": [], "chips": []}, "dirt": {"amount": 0.0, "cavityBias": 0.0, "color": "#2F2A22"}, "localOverrides": [], "shaderNotes": ["Prefer MeshPhysicalMaterial when clearcoat, sheen, transmission, or thin-surface response is observed; otherwise use MeshStandardMaterial-compatible PBR channels.", "Generate albedo, roughness, height/normal, and AO independently; never alias albedo into roughness.", "Use normal/bump/displacement only when they map to observed surface relief.", "Use displacement geometry when the observed relief changes the close-up silhouette; texture-only relief is insufficient there."], "notes": "Replace with image-derived color, roughness, noise, and edge-wear notes.", "referenceMaterialId": "metal.steel-brushed", "materialFamily": "metal", "materialSubtype": "steel", "materialFinish": "brushed", "materialReference": {"registry": "C:\\Users\\HuynhPhan\\.img2threejs\\releases\\0c0c49bc168e648dbaf9c8c080474de0b3a941b6\\img2threejs\\docs\\materials\\material-reference.json", "profileId": "metal.steel-brushed", "method": "family-subtype-finish", "confidence": 0.837, "sourceRefs": ["three.mesh-physical", "three.pmrem", "gltf.2", "khronos.gltf-pbr", "adobe.pbr-guide-2", "google.filament-pbr"], "requiredMaps": ["map", "roughnessMap", "normalMap", "anisotropyMap"], "optionalMaps": ["metalnessMap"], "validationViews": ["neutral-studio", "grazing", "environment-reflection", "reference-beauty"]}, "anisotropy": {"base": 0.85, "variation": 0.0}, "referencePbr": {"version": "1.0", "sourceImage": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-go-xanh\\/lab-i2t/nhagoxanh/material-evidence/05-tin.png", "extractor": "stage1_intake/extract_pbr_evidence.py", "method": "single-image pixel evidence with de-lighting estimate; not photogrammetry", "usable": true, "verdict": "pass", "confidence": 0.837, "estimatedFidelity": 0.837, "targetThreshold": 0.7, "hardLimit": "A single image cannot uniquely recover true albedo/roughness/normal/AO; maps are reference-derived estimates.", "maps": {"albedo": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-go-xanh\\/lab-i2t/nhagoxanh/material-evidence/pbr-05-tin/tin_albedo.png", "url": "tin_albedo.png", "channel": "albedo", "source": "reference-pixel-extraction"}, "roughness": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-go-xanh\\/lab-i2t/nhagoxanh/material-evidence/pbr-05-tin/tin_roughness.png", "url": "tin_roughness.png", "channel": "roughness", "source": "reference-pixel-extraction"}, "height": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-go-xanh\\/lab-i2t/nhagoxanh/material-evidence/pbr-05-tin/tin_height.png", "url": "tin_height.png", "channel": "height", "source": "reference-pixel-extraction"}, "normal": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-go-xanh\\/lab-i2t/nhagoxanh/material-evidence/pbr-05-tin/tin_normal.png", "url": "tin_normal.png", "channel": "normal", "source": "reference-pixel-extraction"}, "ao": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-go-xanh\\/lab-i2t/nhagoxanh/material-evidence/pbr-05-tin/tin_ao.png", "url": "tin_ao.png", "channel": "ao", "source": "reference-pixel-extraction"}}, "diagnostics": {"sourceWidth": 150, "sourceHeight": 20, "mapSize": 512, "cropBBoxPixels": {"x": 0, "y": 0, "width": 150, "height": 20}, "mask": {"backgroundColor": "#9D7760", "backgroundNoise": 80.156, "transparentPixelFraction": 0.0, "foregroundCoverage": 0.479}, "mapStats": {"valueRange": 0.191, "heightP90Gradient": 0.13247, "roughnessBase": 0.745, "roughnessVariation": 0.214, "normalStrength": 0.311, "blurRadius": 10}, "palette": ["#9E8371", "#9B6F57", "#8A7767", "#A49182", "#7B634E"]}, "warnings": ["single-image inverse rendering cannot prove true physical PBR; confidence is capped", "low value range weakens height/roughness inference"]}, "textureAnalysis": {"finishClass": "painted-metal", "recipe": {"metalness": 0.0, "roughness": 0.5, "clearcoat": 1.0, "clearcoatRoughness": 0.05, "transmission": 0.0, "ior": 1.5, "envMapIntensity": 1.0, "anisotropy": 0.0, "procedural": "flat-clearcoat"}, "palette": ["#8C796D", "#917B6C", "#978E88", "#9F8677", "#867B6D"], "paletteHueRisk": [], "gradientAxis": "horizontal", "stats": {"meanLum": 136.2, "meanSaturation": 0.182, "gradientStrength": 0.135, "mottle": 0.047, "streakRatio": 7.79, "hueSpread": 0.007, "specularFraction": 0.0}}, "materialEvidence": {"componentId": "awning", "regionId": "tin", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-go-xanh\\/lab-i2t/nhagoxanh/material-evidence/05-tin.png", "bbox": {"x": 230, "y": 420, "width": 150, "height": 20}, "sourceWidth": 627, "sourceHeight": 627, "loaderWarnings": [], "coverage": 0.0076}, "observations": ["chromatic base-colour response", "directional surface frequency", "visible meso/micro variation", "single-image PBR inference requires controlled render validation"], "hypothesis": {"componentId": "awning", "regionId": "tin", "materialId": null, "family": "metal", "subtype": "steel", "finish": "brushed", "aliases": [], "confidence": 0.837, "source": "vision"}, "alternatives": []}, "needsEnvironment": true},
    options
  );
  materialMap["sign"] = createSculptMaterial(
    "sign",
    {"id": "sign", "name": "Cream sign board", "type": "standard", "shaderModel": "MeshStandardMaterial / PBR approximation", "baseColor": "#efe3c8", "color": "#efe3c8", "albedo": {"dominant": "#efe3c8", "secondary": ["#efe3c8"], "samplingNotes": "sampled from reference front view"}, "colorVariation": {"palette": ["#efe3c8"], "pattern": "mottled", "amplitude": 0.15, "heightCorrelation": 0.3}, "textureResolution": 1024, "textureProjection": {"mode": "uv", "repeat": [2.0, 2.0], "anisotropy": 8, "texelDensityIntent": "Preserve stable world/object-scale detail; do not stretch micro detail with component scale."}, "surfaceFrequencyBands": [{"id": "macro", "frequency": 2.0, "amplitude": 0.42, "role": "broad color and height breakup"}, {"id": "meso", "frequency": 12.0, "amplitude": 0.22, "role": "ridges, pores, grain, dents, or equivalent visible relief"}, {"id": "micro", "frequency": 56.0, "amplitude": 0.08, "role": "highlight breakup visible under grazing light"}], "roughness": {"base": 0.68, "variation": 0.15, "map": "independent-procedural-field", "localResponse": "higher roughness in cavities, lower roughness on worn edges"}, "metalness": {"base": 0.0, "variation": 0.0}, "normal": {"pattern": "derived-from-independent-height-field", "strength": 0.35, "scale": 24.0, "space": "tangent"}, "bump": {"pattern": "none", "amplitude": 0.0, "scale": 1.0}, "displacement": {"pattern": "none", "amplitude": 0.0, "scale": 1.0, "silhouetteAffects": false}, "ambientOcclusion": {"cavityStrength": 0.25, "contactShadowBias": 0.35, "notes": "Darken creases, seams, intersections, and recessed local features."}, "wear": {"edgeWear": 0.0, "scratches": [], "chips": []}, "dirt": {"amount": 0.0, "cavityBias": 0.0, "color": "#2F2A22"}, "localOverrides": [], "shaderNotes": ["Prefer MeshPhysicalMaterial when clearcoat, sheen, transmission, or thin-surface response is observed; otherwise use MeshStandardMaterial-compatible PBR channels.", "Generate albedo, roughness, height/normal, and AO independently; never alias albedo into roughness.", "Use normal/bump/displacement only when they map to observed surface relief.", "Use displacement geometry when the observed relief changes the close-up silhouette; texture-only relief is insufficient there."], "notes": "Replace with image-derived color, roughness, noise, and edge-wear notes.", "referenceMaterialId": "plastic.matte", "materialFamily": "plastic", "materialSubtype": "generic-polymer", "materialFinish": "matte", "materialReference": {"registry": "C:\\Users\\HuynhPhan\\.img2threejs\\releases\\0c0c49bc168e648dbaf9c8c080474de0b3a941b6\\img2threejs\\docs\\materials\\material-reference.json", "profileId": "plastic.matte", "method": "family-subtype-finish", "confidence": 0.829, "sourceRefs": ["three.mesh-standard", "adobe.pbr-guide-1", "google.filament-pbr", "mit.material-recognition"], "requiredMaps": ["map", "roughnessMap"], "optionalMaps": ["normalMap", "aoMap"], "validationViews": ["albedo-unlit", "neutral-studio", "grazing"]}, "ior": {"base": 1.5, "variation": 0.0}, "referencePbr": {"version": "1.0", "sourceImage": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-go-xanh\\/lab-i2t/nhagoxanh/material-evidence/06-sign.png", "extractor": "stage1_intake/extract_pbr_evidence.py", "method": "single-image pixel evidence with de-lighting estimate; not photogrammetry", "usable": true, "verdict": "pass", "confidence": 0.829, "estimatedFidelity": 0.829, "targetThreshold": 0.7, "hardLimit": "A single image cannot uniquely recover true albedo/roughness/normal/AO; maps are reference-derived estimates.", "maps": {"albedo": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-go-xanh\\/lab-i2t/nhagoxanh/material-evidence/pbr-06-sign/sign_albedo.png", "url": "sign_albedo.png", "channel": "albedo", "source": "reference-pixel-extraction"}, "roughness": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-go-xanh\\/lab-i2t/nhagoxanh/material-evidence/pbr-06-sign/sign_roughness.png", "url": "sign_roughness.png", "channel": "roughness", "source": "reference-pixel-extraction"}, "height": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-go-xanh\\/lab-i2t/nhagoxanh/material-evidence/pbr-06-sign/sign_height.png", "url": "sign_height.png", "channel": "height", "source": "reference-pixel-extraction"}, "normal": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-go-xanh\\/lab-i2t/nhagoxanh/material-evidence/pbr-06-sign/sign_normal.png", "url": "sign_normal.png", "channel": "normal", "source": "reference-pixel-extraction"}, "ao": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-go-xanh\\/lab-i2t/nhagoxanh/material-evidence/pbr-06-sign/sign_ao.png", "url": "sign_ao.png", "channel": "ao", "source": "reference-pixel-extraction"}}, "diagnostics": {"sourceWidth": 15, "sourceHeight": 20, "mapSize": 512, "cropBBoxPixels": {"x": 0, "y": 0, "width": 15, "height": 20}, "mask": {"backgroundColor": "#B1845B", "backgroundNoise": 28.018, "transparentPixelFraction": 0.0, "foregroundCoverage": 1.0}, "mapStats": {"valueRange": 0.4899, "heightP90Gradient": 0.04758, "roughnessBase": 0.69, "roughnessVariation": 0.068, "normalStrength": 0.212, "blurRadius": 10}, "palette": ["#B89365", "#89311D", "#AA8053", "#6D1F0F", "#C6A677"]}, "warnings": ["image is not clearly isolated from background; using most pixels as material evidence", "object/background separation is weak", "single-image inverse rendering cannot prove true physical PBR; confidence is capped"]}, "textureAnalysis": {"finishClass": "painted-metal", "recipe": {"metalness": 0.0, "roughness": 0.5, "clearcoat": 1.0, "clearcoatRoughness": 0.05, "transmission": 0.0, "ior": 1.5, "envMapIntensity": 1.0, "anisotropy": 0.0, "procedural": "flat-clearcoat"}, "palette": ["#B48E61", "#B79162", "#82432B", "#8E3822", "#A57351"], "paletteHueRisk": [], "gradientAxis": "horizontal", "stats": {"meanLum": 117.0, "meanSaturation": 0.602, "gradientStrength": 0.367, "mottle": 0.013, "streakRatio": 1.26, "hueSpread": 0.02, "specularFraction": 0.0}}, "materialEvidence": {"componentId": "sign", "regionId": "sign", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-go-xanh\\/lab-i2t/nhagoxanh/material-evidence/06-sign.png", "bbox": {"x": 275, "y": 458, "width": 15, "height": 20}, "sourceWidth": 627, "sourceHeight": 627, "loaderWarnings": [], "coverage": 0.0008}, "observations": ["chromatic base-colour response", "strong image-space gradient; verify it is material pattern, not lighting", "single-image PBR inference requires controlled render validation"], "hypothesis": {"componentId": "sign", "regionId": "sign", "materialId": null, "family": "plastic", "subtype": "generic-polymer", "finish": "matte", "aliases": [], "confidence": 0.829, "source": "vision"}, "alternatives": []}},
    options
  );
  materialMap["signred"] = createSculptMaterial(
    "signred",
    {"id": "signred", "name": "Red sign lettering", "type": "standard", "shaderModel": "MeshStandardMaterial / PBR approximation", "baseColor": "#b8322a", "color": "#b8322a", "albedo": {"dominant": "#b8322a", "secondary": ["#b8322a"], "samplingNotes": "sampled from reference front view"}, "colorVariation": {"palette": ["#b8322a"], "pattern": "mottled", "amplitude": 0.15, "heightCorrelation": 0.3}, "textureResolution": 1024, "textureProjection": {"mode": "uv", "repeat": [2.0, 2.0], "anisotropy": 8, "texelDensityIntent": "Preserve stable world/object-scale detail; do not stretch micro detail with component scale."}, "surfaceFrequencyBands": [{"id": "macro", "frequency": 2.0, "amplitude": 0.42, "role": "broad color and height breakup"}, {"id": "meso", "frequency": 12.0, "amplitude": 0.22, "role": "ridges, pores, grain, dents, or equivalent visible relief"}, {"id": "micro", "frequency": 56.0, "amplitude": 0.08, "role": "highlight breakup visible under grazing light"}], "roughness": {"base": 0.68, "variation": 0.15, "map": "independent-procedural-field", "localResponse": "higher roughness in cavities, lower roughness on worn edges"}, "metalness": {"base": 0.0, "variation": 0.0}, "normal": {"pattern": "derived-from-independent-height-field", "strength": 0.35, "scale": 24.0, "space": "tangent"}, "bump": {"pattern": "none", "amplitude": 0.0, "scale": 1.0}, "displacement": {"pattern": "none", "amplitude": 0.0, "scale": 1.0, "silhouetteAffects": false}, "ambientOcclusion": {"cavityStrength": 0.25, "contactShadowBias": 0.35, "notes": "Darken creases, seams, intersections, and recessed local features."}, "wear": {"edgeWear": 0.0, "scratches": [], "chips": []}, "dirt": {"amount": 0.0, "cavityBias": 0.0, "color": "#2F2A22"}, "localOverrides": [], "shaderNotes": ["Prefer MeshPhysicalMaterial when clearcoat, sheen, transmission, or thin-surface response is observed; otherwise use MeshStandardMaterial-compatible PBR channels.", "Generate albedo, roughness, height/normal, and AO independently; never alias albedo into roughness.", "Use normal/bump/displacement only when they map to observed surface relief.", "Use displacement geometry when the observed relief changes the close-up silhouette; texture-only relief is insufficient there."], "notes": "Replace with image-derived color, roughness, noise, and edge-wear notes.", "referenceMaterialId": "plastic.matte", "materialFamily": "plastic", "materialSubtype": "generic-polymer", "materialFinish": "matte", "materialReference": {"registry": "C:\\Users\\HuynhPhan\\.img2threejs\\releases\\0c0c49bc168e648dbaf9c8c080474de0b3a941b6\\img2threejs\\docs\\materials\\material-reference.json", "profileId": "plastic.matte", "method": "family-subtype-finish", "confidence": 0.829, "sourceRefs": ["three.mesh-standard", "adobe.pbr-guide-1", "google.filament-pbr", "mit.material-recognition"], "requiredMaps": ["map", "roughnessMap"], "optionalMaps": ["normalMap", "aoMap"], "validationViews": ["albedo-unlit", "neutral-studio", "grazing"]}, "ior": {"base": 1.5, "variation": 0.0}, "referencePbr": {"version": "1.0", "sourceImage": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-go-xanh\\/lab-i2t/nhagoxanh/material-evidence/07-signred.png", "extractor": "stage1_intake/extract_pbr_evidence.py", "method": "single-image pixel evidence with de-lighting estimate; not photogrammetry", "usable": true, "verdict": "pass", "confidence": 0.829, "estimatedFidelity": 0.829, "targetThreshold": 0.7, "hardLimit": "A single image cannot uniquely recover true albedo/roughness/normal/AO; maps are reference-derived estimates.", "maps": {"albedo": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-go-xanh\\/lab-i2t/nhagoxanh/material-evidence/pbr-07-signred/signred_albedo.png", "url": "signred_albedo.png", "channel": "albedo", "source": "reference-pixel-extraction"}, "roughness": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-go-xanh\\/lab-i2t/nhagoxanh/material-evidence/pbr-07-signred/signred_roughness.png", "url": "signred_roughness.png", "channel": "roughness", "source": "reference-pixel-extraction"}, "height": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-go-xanh\\/lab-i2t/nhagoxanh/material-evidence/pbr-07-signred/signred_height.png", "url": "signred_height.png", "channel": "height", "source": "reference-pixel-extraction"}, "normal": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-go-xanh\\/lab-i2t/nhagoxanh/material-evidence/pbr-07-signred/signred_normal.png", "url": "signred_normal.png", "channel": "normal", "source": "reference-pixel-extraction"}, "ao": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-go-xanh\\/lab-i2t/nhagoxanh/material-evidence/pbr-07-signred/signred_ao.png", "url": "signred_ao.png", "channel": "ao", "source": "reference-pixel-extraction"}}, "diagnostics": {"sourceWidth": 10, "sourceHeight": 12, "mapSize": 512, "cropBBoxPixels": {"x": 0, "y": 0, "width": 10, "height": 12}, "mask": {"backgroundColor": "#802A19", "backgroundNoise": 25.179, "transparentPixelFraction": 0.0, "foregroundCoverage": 1.0}, "mapStats": {"valueRange": 0.5389, "heightP90Gradient": 0.03911, "roughnessBase": 0.687, "roughnessVariation": 0.064, "normalStrength": 0.202, "blurRadius": 10}, "palette": ["#7E2A17", "#90311E", "#691F0F", "#C3A77B", "#A07150"]}, "warnings": ["image is not clearly isolated from background; using most pixels as material evidence", "object/background separation is weak", "single-image inverse rendering cannot prove true physical PBR; confidence is capped"]}, "textureAnalysis": {"finishClass": "painted-metal", "recipe": {"metalness": 0.0, "roughness": 0.5, "clearcoat": 1.0, "clearcoatRoughness": 0.05, "transmission": 0.0, "ior": 1.5, "envMapIntensity": 1.0, "anisotropy": 0.0, "procedural": "flat-clearcoat"}, "palette": ["#641E11", "#742916", "#A3704E", "#832E19", "#872C17"], "paletteHueRisk": [], "gradientAxis": "vertical", "stats": {"meanLum": 88.5, "meanSaturation": 0.713, "gradientStrength": 0.33, "mottle": 0.009, "streakRatio": 0.67, "hueSpread": 0.011, "specularFraction": 0.0}}, "materialEvidence": {"componentId": "sign_text", "regionId": "signred", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-go-xanh\\/lab-i2t/nhagoxanh/material-evidence/07-signred.png", "bbox": {"x": 285, "y": 462, "width": 10, "height": 12}, "sourceWidth": 627, "sourceHeight": 627, "loaderWarnings": [], "coverage": 0.0003}, "observations": ["chromatic base-colour response", "strong image-space gradient; verify it is material pattern, not lighting", "single-image PBR inference requires controlled render validation"], "hypothesis": {"componentId": "sign_text", "regionId": "signred", "materialId": null, "family": "plastic", "subtype": "generic-polymer", "finish": "matte", "aliases": [], "confidence": 0.829, "source": "vision"}, "alternatives": []}},
    options
  );
  materialMap["interior"] = createSculptMaterial(
    "interior",
    {"id": "interior", "name": "Dim warm shop interior", "type": "standard", "shaderModel": "MeshStandardMaterial / PBR approximation", "baseColor": "#6a5240", "color": "#6a5240", "albedo": {"dominant": "#6a5240", "secondary": ["#6a5240"], "samplingNotes": "sampled from reference front view"}, "colorVariation": {"palette": ["#6a5240"], "pattern": "mottled", "amplitude": 0.15, "heightCorrelation": 0.3}, "textureResolution": 1024, "textureProjection": {"mode": "uv", "repeat": [2.0, 2.0], "anisotropy": 8, "texelDensityIntent": "Preserve stable world/object-scale detail; do not stretch micro detail with component scale."}, "surfaceFrequencyBands": [{"id": "macro", "frequency": 2.0, "amplitude": 0.42, "role": "broad color and height breakup"}, {"id": "meso", "frequency": 12.0, "amplitude": 0.22, "role": "ridges, pores, grain, dents, or equivalent visible relief"}, {"id": "micro", "frequency": 56.0, "amplitude": 0.08, "role": "highlight breakup visible under grazing light"}], "roughness": {"base": 0.78, "variation": 0.15, "map": "independent-procedural-field", "localResponse": "higher roughness in cavities, lower roughness on worn edges"}, "metalness": {"base": 0.0, "variation": 0.0}, "normal": {"pattern": "derived-from-independent-height-field", "strength": 0.35, "scale": 24.0, "space": "tangent"}, "bump": {"pattern": "none", "amplitude": 0.0, "scale": 1.0}, "displacement": {"pattern": "none", "amplitude": 0.0, "scale": 1.0, "silhouetteAffects": false}, "ambientOcclusion": {"cavityStrength": 0.25, "contactShadowBias": 0.35, "notes": "Darken creases, seams, intersections, and recessed local features."}, "wear": {"edgeWear": 0.0, "scratches": [], "chips": []}, "dirt": {"amount": 0.0, "cavityBias": 0.0, "color": "#2F2A22"}, "localOverrides": [], "shaderNotes": ["Prefer MeshPhysicalMaterial when clearcoat, sheen, transmission, or thin-surface response is observed; otherwise use MeshStandardMaterial-compatible PBR channels.", "Generate albedo, roughness, height/normal, and AO independently; never alias albedo into roughness.", "Use normal/bump/displacement only when they map to observed surface relief.", "Use displacement geometry when the observed relief changes the close-up silhouette; texture-only relief is insufficient there."], "notes": "Replace with image-derived color, roughness, noise, and edge-wear notes.", "referenceMaterialId": "stone.natural", "materialFamily": "stone", "materialSubtype": "natural", "materialFinish": "rough-or-polished", "materialReference": {"registry": "C:\\Users\\HuynhPhan\\.img2threejs\\releases\\0c0c49bc168e648dbaf9c8c080474de0b3a941b6\\img2threejs\\docs\\materials\\material-reference.json", "profileId": "stone.natural", "method": "family-subtype-finish", "confidence": 0.8, "sourceRefs": ["three.mesh-standard", "three.mesh-physical", "adobe.pbr-guide-1", "mit.material-recognition"], "requiredMaps": ["map", "roughnessMap", "normalMap"], "optionalMaps": ["aoMap", "displacementMap", "clearcoatMap"], "validationViews": ["albedo-unlit", "neutral-studio", "grazing", "reference-beauty"]}, "clearcoat": {"base": 0.0, "variation": 0.0}, "referencePbr": {"version": "1.0", "sourceImage": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-go-xanh\\/lab-i2t/nhagoxanh/material-evidence/08-interior.png", "extractor": "stage1_intake/extract_pbr_evidence.py", "method": "single-image pixel evidence with de-lighting estimate; not photogrammetry", "usable": true, "verdict": "pass", "confidence": 0.8, "estimatedFidelity": 0.8, "targetThreshold": 0.7, "hardLimit": "A single image cannot uniquely recover true albedo/roughness/normal/AO; maps are reference-derived estimates.", "maps": {"albedo": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-go-xanh\\/lab-i2t/nhagoxanh/material-evidence/pbr-08-interior/interior_albedo.png", "url": "interior_albedo.png", "channel": "albedo", "source": "reference-pixel-extraction"}, "roughness": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-go-xanh\\/lab-i2t/nhagoxanh/material-evidence/pbr-08-interior/interior_roughness.png", "url": "interior_roughness.png", "channel": "roughness", "source": "reference-pixel-extraction"}, "height": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-go-xanh\\/lab-i2t/nhagoxanh/material-evidence/pbr-08-interior/interior_height.png", "url": "interior_height.png", "channel": "height", "source": "reference-pixel-extraction"}, "normal": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-go-xanh\\/lab-i2t/nhagoxanh/material-evidence/pbr-08-interior/interior_normal.png", "url": "interior_normal.png", "channel": "normal", "source": "reference-pixel-extraction"}, "ao": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-go-xanh\\/lab-i2t/nhagoxanh/material-evidence/pbr-08-interior/interior_ao.png", "url": "interior_ao.png", "channel": "ao", "source": "reference-pixel-extraction"}}, "diagnostics": {"sourceWidth": 20, "sourceHeight": 20, "mapSize": 512, "cropBBoxPixels": {"x": 0, "y": 0, "width": 20, "height": 20}, "mask": {"backgroundColor": "#322E24", "backgroundNoise": 69.029, "transparentPixelFraction": 0.0, "foregroundCoverage": 0.9025}, "mapStats": {"valueRange": 0.3616, "heightP90Gradient": 0.04207, "roughnessBase": 0.703, "roughnessVariation": 0.076, "normalStrength": 0.206, "blurRadius": 10}, "palette": ["#5B5044", "#70675A", "#3B352B", "#27241B", "#887E71"]}, "warnings": ["image is not clearly isolated from background; using most pixels as material evidence", "object/background separation is weak", "single-image inverse rendering cannot prove true physical PBR; confidence is capped"]}, "textureAnalysis": {"finishClass": "painted-metal", "recipe": {"metalness": 0.0, "roughness": 0.5, "clearcoat": 1.0, "clearcoatRoughness": 0.05, "transmission": 0.0, "ior": 1.5, "envMapIntensity": 1.0, "anisotropy": 0.0, "procedural": "flat-clearcoat"}, "palette": ["#5F5446", "#6E665A", "#696155", "#54483C", "#232017"], "paletteHueRisk": [], "gradientAxis": "horizontal", "stats": {"meanLum": 84.6, "meanSaturation": 0.234, "gradientStrength": 0.355, "mottle": 0.01, "streakRatio": 1.55, "hueSpread": 0.006, "specularFraction": 0.0}}, "materialEvidence": {"componentId": "shop_back", "regionId": "interior", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-go-xanh\\/lab-i2t/nhagoxanh/material-evidence/08-interior.png", "bbox": {"x": 300, "y": 520, "width": 20, "height": 20}, "sourceWidth": 627, "sourceHeight": 627, "loaderWarnings": [], "coverage": 0.001}, "observations": ["chromatic base-colour response", "strong image-space gradient; verify it is material pattern, not lighting", "single-image PBR inference requires controlled render validation"], "hypothesis": {"componentId": "shop_back", "regionId": "interior", "materialId": null, "family": "stone", "subtype": "natural", "finish": "rough-or-polished", "aliases": [], "confidence": 0.8, "source": "vision"}, "alternatives": []}},
    options
  );
  materialMap["wood"] = createSculptMaterial(
    "wood",
    {"id": "wood", "name": "Wooden table", "type": "standard", "shaderModel": "MeshStandardMaterial / PBR approximation", "baseColor": "#8a5a34", "color": "#8a5a34", "albedo": {"dominant": "#8a5a34", "secondary": ["#8a5a34"], "samplingNotes": "sampled from reference front view"}, "colorVariation": {"palette": ["#8a5a34"], "pattern": "mottled", "amplitude": 0.15, "heightCorrelation": 0.3}, "textureResolution": 1024, "textureProjection": {"mode": "uv", "repeat": [2.0, 2.0], "anisotropy": 8, "texelDensityIntent": "Preserve stable world/object-scale detail; do not stretch micro detail with component scale."}, "surfaceFrequencyBands": [{"id": "macro", "frequency": 2.0, "amplitude": 0.42, "role": "broad color and height breakup"}, {"id": "meso", "frequency": 12.0, "amplitude": 0.22, "role": "ridges, pores, grain, dents, or equivalent visible relief"}, {"id": "micro", "frequency": 56.0, "amplitude": 0.08, "role": "highlight breakup visible under grazing light"}], "roughness": {"base": 0.72, "variation": 0.15, "map": "independent-procedural-field", "localResponse": "higher roughness in cavities, lower roughness on worn edges"}, "metalness": {"base": 0.0, "variation": 0.0}, "normal": {"pattern": "derived-from-independent-height-field", "strength": 0.35, "scale": 24.0, "space": "tangent"}, "bump": {"pattern": "none", "amplitude": 0.0, "scale": 1.0}, "displacement": {"pattern": "none", "amplitude": 0.0, "scale": 1.0, "silhouetteAffects": false}, "ambientOcclusion": {"cavityStrength": 0.25, "contactShadowBias": 0.35, "notes": "Darken creases, seams, intersections, and recessed local features."}, "wear": {"edgeWear": 0.0, "scratches": [], "chips": []}, "dirt": {"amount": 0.0, "cavityBias": 0.0, "color": "#2F2A22"}, "localOverrides": [], "shaderNotes": ["Prefer MeshPhysicalMaterial when clearcoat, sheen, transmission, or thin-surface response is observed; otherwise use MeshStandardMaterial-compatible PBR channels.", "Generate albedo, roughness, height/normal, and AO independently; never alias albedo into roughness.", "Use normal/bump/displacement only when they map to observed surface relief.", "Use displacement geometry when the observed relief changes the close-up silhouette; texture-only relief is insufficient there."], "notes": "Replace with image-derived color, roughness, noise, and edge-wear notes.", "referenceMaterialId": "wood.unfinished", "materialFamily": "wood", "materialSubtype": "generic", "materialFinish": "unfinished", "materialReference": {"registry": "C:\\Users\\HuynhPhan\\.img2threejs\\releases\\0c0c49bc168e648dbaf9c8c080474de0b3a941b6\\img2threejs\\docs\\materials\\material-reference.json", "profileId": "wood.unfinished", "method": "family-subtype-finish", "confidence": 0.786, "sourceRefs": ["three.mesh-standard", "three.texture", "adobe.pbr-guide-1", "mit.material-recognition"], "requiredMaps": ["map", "roughnessMap", "normalMap"], "optionalMaps": ["aoMap", "anisotropyMap"], "validationViews": ["albedo-unlit", "neutral-studio", "grazing"]}, "anisotropy": {"base": 0.12, "variation": 0.0}, "referencePbr": {"version": "1.0", "sourceImage": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-go-xanh\\/lab-i2t/nhagoxanh/material-evidence/09-wood.png", "extractor": "stage1_intake/extract_pbr_evidence.py", "method": "single-image pixel evidence with de-lighting estimate; not photogrammetry", "usable": true, "verdict": "pass", "confidence": 0.786, "estimatedFidelity": 0.786, "targetThreshold": 0.7, "hardLimit": "A single image cannot uniquely recover true albedo/roughness/normal/AO; maps are reference-derived estimates.", "maps": {"albedo": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-go-xanh\\/lab-i2t/nhagoxanh/material-evidence/pbr-09-wood/wood_albedo.png", "url": "wood_albedo.png", "channel": "albedo", "source": "reference-pixel-extraction"}, "roughness": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-go-xanh\\/lab-i2t/nhagoxanh/material-evidence/pbr-09-wood/wood_roughness.png", "url": "wood_roughness.png", "channel": "roughness", "source": "reference-pixel-extraction"}, "height": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-go-xanh\\/lab-i2t/nhagoxanh/material-evidence/pbr-09-wood/wood_height.png", "url": "wood_height.png", "channel": "height", "source": "reference-pixel-extraction"}, "normal": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-go-xanh\\/lab-i2t/nhagoxanh/material-evidence/pbr-09-wood/wood_normal.png", "url": "wood_normal.png", "channel": "normal", "source": "reference-pixel-extraction"}, "ao": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-go-xanh\\/lab-i2t/nhagoxanh/material-evidence/pbr-09-wood/wood_ao.png", "url": "wood_ao.png", "channel": "ao", "source": "reference-pixel-extraction"}}, "diagnostics": {"sourceWidth": 30, "sourceHeight": 10, "mapSize": 512, "cropBBoxPixels": {"x": 0, "y": 0, "width": 30, "height": 10}, "mask": {"backgroundColor": "#584839", "backgroundNoise": 50.892, "transparentPixelFraction": 0.0, "foregroundCoverage": 0.9967}, "mapStats": {"valueRange": 0.3064, "heightP90Gradient": 0.03366, "roughnessBase": 0.693, "roughnessVariation": 0.063, "normalStrength": 0.196, "blurRadius": 10}, "palette": ["#423324", "#8A5C3C", "#66462E", "#302115", "#585446"]}, "warnings": ["image is not clearly isolated from background; using most pixels as material evidence", "object/background separation is weak", "single-image inverse rendering cannot prove true physical PBR; confidence is capped"]}, "textureAnalysis": {"finishClass": "painted-metal", "recipe": {"metalness": 0.0, "roughness": 0.5, "clearcoat": 1.0, "clearcoatRoughness": 0.05, "transmission": 0.0, "ior": 1.5, "envMapIntensity": 1.0, "anisotropy": 0.0, "procedural": "flat-clearcoat"}, "palette": ["#3E3326", "#3C3223", "#4E3826", "#8B5D3D", "#3A2415"], "paletteHueRisk": [], "gradientAxis": "vertical", "stats": {"meanLum": 70.0, "meanSaturation": 0.508, "gradientStrength": 0.253, "mottle": 0.005, "streakRatio": 0.57, "hueSpread": 0.003, "specularFraction": 0.0}}, "materialEvidence": {"componentId": "table_0", "regionId": "wood", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-go-xanh\\/lab-i2t/nhagoxanh/material-evidence/09-wood.png", "bbox": {"x": 240, "y": 545, "width": 30, "height": 10}, "sourceWidth": 627, "sourceHeight": 627, "loaderWarnings": [], "coverage": 0.0008}, "observations": ["chromatic base-colour response", "strong image-space gradient; verify it is material pattern, not lighting", "single-image PBR inference requires controlled render validation"], "hypothesis": {"componentId": "table_0", "regionId": "wood", "materialId": null, "family": "wood", "subtype": "generic", "finish": "unfinished", "aliases": [], "confidence": 0.786, "source": "vision"}, "alternatives": []}},
    options
  );
  materialMap["stool"] = createSculptMaterial(
    "stool",
    {"id": "stool", "name": "Red plastic stool", "type": "standard", "shaderModel": "MeshStandardMaterial / PBR approximation", "baseColor": "#d8302a", "color": "#d8302a", "albedo": {"dominant": "#d8302a", "secondary": ["#d8302a"], "samplingNotes": "sampled from reference front view"}, "colorVariation": {"palette": ["#d8302a"], "pattern": "mottled", "amplitude": 0.15, "heightCorrelation": 0.3}, "textureResolution": 1024, "textureProjection": {"mode": "uv", "repeat": [2.0, 2.0], "anisotropy": 8, "texelDensityIntent": "Preserve stable world/object-scale detail; do not stretch micro detail with component scale."}, "surfaceFrequencyBands": [{"id": "macro", "frequency": 2.0, "amplitude": 0.42, "role": "broad color and height breakup"}, {"id": "meso", "frequency": 12.0, "amplitude": 0.22, "role": "ridges, pores, grain, dents, or equivalent visible relief"}, {"id": "micro", "frequency": 56.0, "amplitude": 0.08, "role": "highlight breakup visible under grazing light"}], "roughness": {"base": 0.68, "variation": 0.15, "map": "independent-procedural-field", "localResponse": "higher roughness in cavities, lower roughness on worn edges"}, "metalness": {"base": 0.0, "variation": 0.0}, "normal": {"pattern": "derived-from-independent-height-field", "strength": 0.35, "scale": 24.0, "space": "tangent"}, "bump": {"pattern": "none", "amplitude": 0.0, "scale": 1.0}, "displacement": {"pattern": "none", "amplitude": 0.0, "scale": 1.0, "silhouetteAffects": false}, "ambientOcclusion": {"cavityStrength": 0.25, "contactShadowBias": 0.35, "notes": "Darken creases, seams, intersections, and recessed local features."}, "wear": {"edgeWear": 0.0, "scratches": [], "chips": []}, "dirt": {"amount": 0.0, "cavityBias": 0.0, "color": "#2F2A22"}, "localOverrides": [], "shaderNotes": ["Prefer MeshPhysicalMaterial when clearcoat, sheen, transmission, or thin-surface response is observed; otherwise use MeshStandardMaterial-compatible PBR channels.", "Generate albedo, roughness, height/normal, and AO independently; never alias albedo into roughness.", "Use normal/bump/displacement only when they map to observed surface relief.", "Use displacement geometry when the observed relief changes the close-up silhouette; texture-only relief is insufficient there."], "notes": "Replace with image-derived color, roughness, noise, and edge-wear notes.", "referenceMaterialId": "plastic.matte", "materialFamily": "plastic", "materialSubtype": "generic-polymer", "materialFinish": "matte", "materialReference": {"registry": "C:\\Users\\HuynhPhan\\.img2threejs\\releases\\0c0c49bc168e648dbaf9c8c080474de0b3a941b6\\img2threejs\\docs\\materials\\material-reference.json", "profileId": "plastic.matte", "method": "family-subtype-finish", "confidence": 0.775, "sourceRefs": ["three.mesh-standard", "adobe.pbr-guide-1", "google.filament-pbr", "mit.material-recognition"], "requiredMaps": ["map", "roughnessMap"], "optionalMaps": ["normalMap", "aoMap"], "validationViews": ["albedo-unlit", "neutral-studio", "grazing"]}, "ior": {"base": 1.5, "variation": 0.0}, "referencePbr": {"version": "1.0", "sourceImage": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-go-xanh\\/lab-i2t/nhagoxanh/material-evidence/10-stool.png", "extractor": "stage1_intake/extract_pbr_evidence.py", "method": "single-image pixel evidence with de-lighting estimate; not photogrammetry", "usable": true, "verdict": "pass", "confidence": 0.775, "estimatedFidelity": 0.775, "targetThreshold": 0.7, "hardLimit": "A single image cannot uniquely recover true albedo/roughness/normal/AO; maps are reference-derived estimates.", "maps": {"albedo": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-go-xanh\\/lab-i2t/nhagoxanh/material-evidence/pbr-10-stool/stool_albedo.png", "url": "stool_albedo.png", "channel": "albedo", "source": "reference-pixel-extraction"}, "roughness": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-go-xanh\\/lab-i2t/nhagoxanh/material-evidence/pbr-10-stool/stool_roughness.png", "url": "stool_roughness.png", "channel": "roughness", "source": "reference-pixel-extraction"}, "height": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-go-xanh\\/lab-i2t/nhagoxanh/material-evidence/pbr-10-stool/stool_height.png", "url": "stool_height.png", "channel": "height", "source": "reference-pixel-extraction"}, "normal": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-go-xanh\\/lab-i2t/nhagoxanh/material-evidence/pbr-10-stool/stool_normal.png", "url": "stool_normal.png", "channel": "normal", "source": "reference-pixel-extraction"}, "ao": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-go-xanh\\/lab-i2t/nhagoxanh/material-evidence/pbr-10-stool/stool_ao.png", "url": "stool_ao.png", "channel": "ao", "source": "reference-pixel-extraction"}}, "diagnostics": {"sourceWidth": 10, "sourceHeight": 10, "mapSize": 512, "cropBBoxPixels": {"x": 0, "y": 0, "width": 10, "height": 10}, "mask": {"backgroundColor": "#7B2F24", "backgroundNoise": 98.939, "transparentPixelFraction": 0.0, "foregroundCoverage": 0.96}, "mapStats": {"valueRange": 0.2651, "heightP90Gradient": 0.03744, "roughnessBase": 0.687, "roughnessVariation": 0.065, "normalStrength": 0.2, "blurRadius": 10}, "palette": ["#1B110D", "#A73A2E", "#3F2018", "#65281E", "#2C1B15"]}, "warnings": ["image is not clearly isolated from background; using most pixels as material evidence", "object/background separation is weak", "single-image inverse rendering cannot prove true physical PBR; confidence is capped"]}, "textureAnalysis": {"finishClass": "painted-metal", "recipe": {"metalness": 0.0, "roughness": 0.5, "clearcoat": 1.0, "clearcoatRoughness": 0.05, "transmission": 0.0, "ior": 1.5, "envMapIntensity": 1.0, "anisotropy": 0.0, "procedural": "flat-clearcoat"}, "palette": ["#A23930", "#65251C", "#3D1E17", "#2E1511", "#301811"], "paletteHueRisk": [], "gradientAxis": "horizontal", "stats": {"meanLum": 47.7, "meanSaturation": 0.584, "gradientStrength": 0.237, "mottle": 0.006, "streakRatio": 1.14, "hueSpread": 0.013, "specularFraction": 0.0}}, "materialEvidence": {"componentId": "stool_0_0", "regionId": "stool", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-go-xanh\\/lab-i2t/nhagoxanh/material-evidence/10-stool.png", "bbox": {"x": 243, "y": 568, "width": 10, "height": 10}, "sourceWidth": 627, "sourceHeight": 627, "loaderWarnings": [], "coverage": 0.0003}, "observations": ["chromatic base-colour response", "strong image-space gradient; verify it is material pattern, not lighting", "single-image PBR inference requires controlled render validation"], "hypothesis": {"componentId": "stool_0_0", "regionId": "stool", "materialId": null, "family": "plastic", "subtype": "generic-polymer", "finish": "matte", "aliases": [], "confidence": 0.775, "source": "vision"}, "alternatives": []}},
    options
  );
  materialMap["steel"] = createSculptMaterial(
    "steel",
    {"id": "steel", "name": "Steel pot and water tank", "type": "standard", "shaderModel": "MeshStandardMaterial / PBR approximation", "baseColor": "#b9bcbe", "color": "#b9bcbe", "albedo": {"dominant": "#b9bcbe", "secondary": ["#b9bcbe"], "samplingNotes": "sampled from reference front view"}, "colorVariation": {"palette": ["#b9bcbe"], "pattern": "mottled", "amplitude": 0.15, "heightCorrelation": 0.3}, "textureResolution": 1024, "textureProjection": {"mode": "uv", "repeat": [2.0, 2.0], "anisotropy": 8, "texelDensityIntent": "Preserve stable world/object-scale detail; do not stretch micro detail with component scale."}, "surfaceFrequencyBands": [{"id": "macro", "frequency": 2.0, "amplitude": 0.42, "role": "broad color and height breakup"}, {"id": "meso", "frequency": 12.0, "amplitude": 0.22, "role": "ridges, pores, grain, dents, or equivalent visible relief"}, {"id": "micro", "frequency": 56.0, "amplitude": 0.08, "role": "highlight breakup visible under grazing light"}], "roughness": {"base": 0.35, "variation": 0.15, "map": "independent-procedural-field", "localResponse": "higher roughness in cavities, lower roughness on worn edges"}, "metalness": {"base": 1.0, "variation": 0.0}, "normal": {"pattern": "derived-from-independent-height-field", "strength": 0.35, "scale": 24.0, "space": "tangent"}, "bump": {"pattern": "none", "amplitude": 0.0, "scale": 1.0}, "displacement": {"pattern": "none", "amplitude": 0.0, "scale": 1.0, "silhouetteAffects": false}, "ambientOcclusion": {"cavityStrength": 0.25, "contactShadowBias": 0.35, "notes": "Darken creases, seams, intersections, and recessed local features."}, "wear": {"edgeWear": 0.0, "scratches": [], "chips": []}, "dirt": {"amount": 0.0, "cavityBias": 0.0, "color": "#2F2A22"}, "localOverrides": [], "shaderNotes": ["Prefer MeshPhysicalMaterial when clearcoat, sheen, transmission, or thin-surface response is observed; otherwise use MeshStandardMaterial-compatible PBR channels.", "Generate albedo, roughness, height/normal, and AO independently; never alias albedo into roughness.", "Use normal/bump/displacement only when they map to observed surface relief.", "Use displacement geometry when the observed relief changes the close-up silhouette; texture-only relief is insufficient there."], "notes": "Replace with image-derived color, roughness, noise, and edge-wear notes.", "referenceMaterialId": "metal.steel-brushed", "materialFamily": "metal", "materialSubtype": "steel", "materialFinish": "brushed", "materialReference": {"registry": "C:\\Users\\HuynhPhan\\.img2threejs\\releases\\0c0c49bc168e648dbaf9c8c080474de0b3a941b6\\img2threejs\\docs\\materials\\material-reference.json", "profileId": "metal.steel-brushed", "method": "family-subtype-finish", "confidence": 0.86, "sourceRefs": ["three.mesh-physical", "three.pmrem", "gltf.2", "khronos.gltf-pbr", "adobe.pbr-guide-2", "google.filament-pbr"], "requiredMaps": ["map", "roughnessMap", "normalMap", "anisotropyMap"], "optionalMaps": ["metalnessMap"], "validationViews": ["neutral-studio", "grazing", "environment-reflection", "reference-beauty"]}, "anisotropy": {"base": 0.85, "variation": 0.0}, "referencePbr": {"version": "1.0", "sourceImage": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-go-xanh\\/lab-i2t/nhagoxanh/material-evidence/11-steel.png", "extractor": "stage1_intake/extract_pbr_evidence.py", "method": "single-image pixel evidence with de-lighting estimate; not photogrammetry", "usable": true, "verdict": "pass", "confidence": 0.86, "estimatedFidelity": 0.86, "targetThreshold": 0.7, "hardLimit": "A single image cannot uniquely recover true albedo/roughness/normal/AO; maps are reference-derived estimates.", "maps": {"albedo": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-go-xanh\\/lab-i2t/nhagoxanh/material-evidence/pbr-11-steel/steel_albedo.png", "url": "steel_albedo.png", "channel": "albedo", "source": "reference-pixel-extraction"}, "roughness": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-go-xanh\\/lab-i2t/nhagoxanh/material-evidence/pbr-11-steel/steel_roughness.png", "url": "steel_roughness.png", "channel": "roughness", "source": "reference-pixel-extraction"}, "height": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-go-xanh\\/lab-i2t/nhagoxanh/material-evidence/pbr-11-steel/steel_height.png", "url": "steel_height.png", "channel": "height", "source": "reference-pixel-extraction"}, "normal": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-go-xanh\\/lab-i2t/nhagoxanh/material-evidence/pbr-11-steel/steel_normal.png", "url": "steel_normal.png", "channel": "normal", "source": "reference-pixel-extraction"}, "ao": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-go-xanh\\/lab-i2t/nhagoxanh/material-evidence/pbr-11-steel/steel_ao.png", "url": "steel_ao.png", "channel": "ao", "source": "reference-pixel-extraction"}}, "diagnostics": {"sourceWidth": 35, "sourceHeight": 25, "mapSize": 512, "cropBBoxPixels": {"x": 0, "y": 0, "width": 35, "height": 25}, "mask": {"backgroundColor": "#999798", "backgroundNoise": 12.45, "transparentPixelFraction": 0.0, "foregroundCoverage": 0.4617}, "mapStats": {"valueRange": 0.4311, "heightP90Gradient": 0.06975, "roughnessBase": 0.687, "roughnessVariation": 0.126, "normalStrength": 0.238, "blurRadius": 10}, "palette": ["#B3ABA5", "#6B6663", "#BFB7AF", "#B8B0A9", "#CBC4BE"]}, "warnings": ["single-image inverse rendering cannot prove true physical PBR; confidence is capped"]}, "textureAnalysis": {"finishClass": "brushed-steel", "recipe": {"metalness": 1.0, "roughness": 0.35, "clearcoat": 0.0, "clearcoatRoughness": 0.0, "transmission": 0.0, "ior": 1.5, "envMapIntensity": 1.0, "anisotropy": 1.0, "procedural": "brushed"}, "palette": ["#AAA6A3", "#686360", "#A7A29E", "#7F7A76", "#A49D99"], "paletteHueRisk": [], "gradientAxis": "vertical", "stats": {"meanLum": 159.4, "meanSaturation": 0.058, "gradientStrength": 0.338, "mottle": 0.007, "streakRatio": 0.26, "hueSpread": 0.0, "specularFraction": 0.0}}, "materialEvidence": {"componentId": "tank", "regionId": "steel", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-go-xanh\\/lab-i2t/nhagoxanh/material-evidence/11-steel.png", "bbox": {"x": 300, "y": 28, "width": 35, "height": 25}, "sourceWidth": 627, "sourceHeight": 627, "loaderWarnings": [], "coverage": 0.0022}, "observations": ["near-neutral colour response", "directional surface frequency", "strong image-space gradient; verify it is material pattern, not lighting", "single-image PBR inference requires controlled render validation"], "hypothesis": {"componentId": "tank", "regionId": "steel", "materialId": null, "family": "metal", "subtype": "steel", "finish": "brushed", "aliases": [], "confidence": 0.86, "source": "vision"}, "alternatives": []}, "needsEnvironment": true},
    options
  );
  materialMap["bowl"] = createSculptMaterial(
    "bowl",
    {"id": "bowl", "name": "White bowls", "type": "standard", "shaderModel": "MeshStandardMaterial / PBR approximation", "baseColor": "#f2f0ea", "color": "#f2f0ea", "albedo": {"dominant": "#f2f0ea", "secondary": ["#f2f0ea"], "samplingNotes": "sampled from reference front view"}, "colorVariation": {"palette": ["#f2f0ea"], "pattern": "mottled", "amplitude": 0.15, "heightCorrelation": 0.3}, "textureResolution": 1024, "textureProjection": {"mode": "uv", "repeat": [2.0, 2.0], "anisotropy": 8, "texelDensityIntent": "Preserve stable world/object-scale detail; do not stretch micro detail with component scale."}, "surfaceFrequencyBands": [{"id": "macro", "frequency": 2.0, "amplitude": 0.42, "role": "broad color and height breakup"}, {"id": "meso", "frequency": 12.0, "amplitude": 0.22, "role": "ridges, pores, grain, dents, or equivalent visible relief"}, {"id": "micro", "frequency": 56.0, "amplitude": 0.08, "role": "highlight breakup visible under grazing light"}], "roughness": {"base": 0.78, "variation": 0.15, "map": "independent-procedural-field", "localResponse": "higher roughness in cavities, lower roughness on worn edges"}, "metalness": {"base": 0.0, "variation": 0.0}, "normal": {"pattern": "derived-from-independent-height-field", "strength": 0.35, "scale": 24.0, "space": "tangent"}, "bump": {"pattern": "none", "amplitude": 0.0, "scale": 1.0}, "displacement": {"pattern": "none", "amplitude": 0.0, "scale": 1.0, "silhouetteAffects": false}, "ambientOcclusion": {"cavityStrength": 0.25, "contactShadowBias": 0.35, "notes": "Darken creases, seams, intersections, and recessed local features."}, "wear": {"edgeWear": 0.0, "scratches": [], "chips": []}, "dirt": {"amount": 0.0, "cavityBias": 0.0, "color": "#2F2A22"}, "localOverrides": [], "shaderNotes": ["Prefer MeshPhysicalMaterial when clearcoat, sheen, transmission, or thin-surface response is observed; otherwise use MeshStandardMaterial-compatible PBR channels.", "Generate albedo, roughness, height/normal, and AO independently; never alias albedo into roughness.", "Use normal/bump/displacement only when they map to observed surface relief.", "Use displacement geometry when the observed relief changes the close-up silhouette; texture-only relief is insufficient there."], "notes": "Replace with image-derived color, roughness, noise, and edge-wear notes.", "referenceMaterialId": "stone.natural", "materialFamily": "stone", "materialSubtype": "natural", "materialFinish": "rough-or-polished", "materialReference": {"registry": "C:\\Users\\HuynhPhan\\.img2threejs\\releases\\0c0c49bc168e648dbaf9c8c080474de0b3a941b6\\img2threejs\\docs\\materials\\material-reference.json", "profileId": "stone.natural", "method": "family-subtype-finish", "confidence": 0.829, "sourceRefs": ["three.mesh-standard", "three.mesh-physical", "adobe.pbr-guide-1", "mit.material-recognition"], "requiredMaps": ["map", "roughnessMap", "normalMap"], "optionalMaps": ["aoMap", "displacementMap", "clearcoatMap"], "validationViews": ["albedo-unlit", "neutral-studio", "grazing", "reference-beauty"]}, "clearcoat": {"base": 0.0, "variation": 0.0}, "referencePbr": {"version": "1.0", "sourceImage": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-go-xanh\\/lab-i2t/nhagoxanh/material-evidence/12-bowl.png", "extractor": "stage1_intake/extract_pbr_evidence.py", "method": "single-image pixel evidence with de-lighting estimate; not photogrammetry", "usable": true, "verdict": "pass", "confidence": 0.829, "estimatedFidelity": 0.829, "targetThreshold": 0.7, "hardLimit": "A single image cannot uniquely recover true albedo/roughness/normal/AO; maps are reference-derived estimates.", "maps": {"albedo": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-go-xanh\\/lab-i2t/nhagoxanh/material-evidence/pbr-12-bowl/bowl_albedo.png", "url": "bowl_albedo.png", "channel": "albedo", "source": "reference-pixel-extraction"}, "roughness": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-go-xanh\\/lab-i2t/nhagoxanh/material-evidence/pbr-12-bowl/bowl_roughness.png", "url": "bowl_roughness.png", "channel": "roughness", "source": "reference-pixel-extraction"}, "height": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-go-xanh\\/lab-i2t/nhagoxanh/material-evidence/pbr-12-bowl/bowl_height.png", "url": "bowl_height.png", "channel": "height", "source": "reference-pixel-extraction"}, "normal": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-go-xanh\\/lab-i2t/nhagoxanh/material-evidence/pbr-12-bowl/bowl_normal.png", "url": "bowl_normal.png", "channel": "normal", "source": "reference-pixel-extraction"}, "ao": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-go-xanh\\/lab-i2t/nhagoxanh/material-evidence/pbr-12-bowl/bowl_ao.png", "url": "bowl_ao.png", "channel": "ao", "source": "reference-pixel-extraction"}}, "diagnostics": {"sourceWidth": 15, "sourceHeight": 10, "mapSize": 512, "cropBBoxPixels": {"x": 0, "y": 0, "width": 15, "height": 10}, "mask": {"backgroundColor": "#686358", "backgroundNoise": 108.798, "transparentPixelFraction": 0.0, "foregroundCoverage": 0.9267}, "mapStats": {"valueRange": 0.499, "heightP90Gradient": 0.02731, "roughnessBase": 0.693, "roughnessVariation": 0.05, "normalStrength": 0.188, "blurRadius": 10}, "palette": ["#948572", "#28271D", "#796C5B", "#554D3D", "#AB9B86"]}, "warnings": ["image is not clearly isolated from background; using most pixels as material evidence", "object/background separation is weak", "single-image inverse rendering cannot prove true physical PBR; confidence is capped"]}, "textureAnalysis": {"finishClass": "painted-metal", "recipe": {"metalness": 0.0, "roughness": 0.5, "clearcoat": 1.0, "clearcoatRoughness": 0.05, "transmission": 0.0, "ior": 1.5, "envMapIntensity": 1.0, "anisotropy": 0.0, "procedural": "flat-clearcoat"}, "palette": ["#23241B", "#4F493A", "#7F7361", "#9C8D7B", "#8A7E6C"], "paletteHueRisk": [], "gradientAxis": "horizontal", "stats": {"meanLum": 104.3, "meanSaturation": 0.246, "gradientStrength": 0.426, "mottle": 0.008, "streakRatio": 0.98, "hueSpread": 0.022, "specularFraction": 0.0}}, "materialEvidence": {"componentId": "bowls_0", "regionId": "bowl", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-go-xanh\\/lab-i2t/nhagoxanh/material-evidence/12-bowl.png", "bbox": {"x": 345, "y": 515, "width": 15, "height": 10}, "sourceWidth": 627, "sourceHeight": 627, "loaderWarnings": [], "coverage": 0.0004}, "observations": ["chromatic base-colour response", "strong image-space gradient; verify it is material pattern, not lighting", "single-image PBR inference requires controlled render validation"], "hypothesis": {"componentId": "bowls_0", "regionId": "bowl", "materialId": null, "family": "stone", "subtype": "natural", "finish": "rough-or-polished", "aliases": [], "confidence": 0.829, "source": "vision"}, "alternatives": []}},
    options
  );
  materialMap["leaf"] = createSculptMaterial(
    "leaf",
    {"id": "leaf", "name": "Potted plant leaves", "type": "standard", "shaderModel": "MeshStandardMaterial / PBR approximation", "baseColor": "#5f9a3a", "color": "#5f9a3a", "albedo": {"dominant": "#5f9a3a", "secondary": ["#5f9a3a"], "samplingNotes": "sampled from reference front view"}, "colorVariation": {"palette": ["#5f9a3a"], "pattern": "mottled", "amplitude": 0.15, "heightCorrelation": 0.3}, "textureResolution": 1024, "textureProjection": {"mode": "uv", "repeat": [2.0, 2.0], "anisotropy": 8, "texelDensityIntent": "Preserve stable world/object-scale detail; do not stretch micro detail with component scale."}, "surfaceFrequencyBands": [{"id": "macro", "frequency": 2.0, "amplitude": 0.42, "role": "broad color and height breakup"}, {"id": "meso", "frequency": 12.0, "amplitude": 0.22, "role": "ridges, pores, grain, dents, or equivalent visible relief"}, {"id": "micro", "frequency": 56.0, "amplitude": 0.08, "role": "highlight breakup visible under grazing light"}], "roughness": {"base": 0.85, "variation": 0.15, "map": "independent-procedural-field", "localResponse": "higher roughness in cavities, lower roughness on worn edges"}, "metalness": {"base": 0.0, "variation": 0.0}, "normal": {"pattern": "derived-from-independent-height-field", "strength": 0.35, "scale": 24.0, "space": "tangent"}, "bump": {"pattern": "none", "amplitude": 0.0, "scale": 1.0}, "displacement": {"pattern": "none", "amplitude": 0.0, "scale": 1.0, "silhouetteAffects": false}, "ambientOcclusion": {"cavityStrength": 0.25, "contactShadowBias": 0.35, "notes": "Darken creases, seams, intersections, and recessed local features."}, "wear": {"edgeWear": 0.0, "scratches": [], "chips": []}, "dirt": {"amount": 0.0, "cavityBias": 0.0, "color": "#2F2A22"}, "localOverrides": [], "shaderNotes": ["Prefer MeshPhysicalMaterial when clearcoat, sheen, transmission, or thin-surface response is observed; otherwise use MeshStandardMaterial-compatible PBR channels.", "Generate albedo, roughness, height/normal, and AO independently; never alias albedo into roughness.", "Use normal/bump/displacement only when they map to observed surface relief.", "Use displacement geometry when the observed relief changes the close-up silhouette; texture-only relief is insufficient there."], "notes": "Replace with image-derived color, roughness, noise, and edge-wear notes.", "referenceMaterialId": "fabric.woven-matte", "materialFamily": "fabric", "materialSubtype": "woven", "materialFinish": "matte", "materialReference": {"registry": "C:\\Users\\HuynhPhan\\.img2threejs\\releases\\0c0c49bc168e648dbaf9c8c080474de0b3a941b6\\img2threejs\\docs\\materials\\material-reference.json", "profileId": "fabric.woven-matte", "method": "family-subtype-finish", "confidence": 0.829, "sourceRefs": ["three.mesh-physical", "three.texture", "khronos.sheen", "mit.material-recognition"], "requiredMaps": ["map", "roughnessMap", "normalMap"], "optionalMaps": ["sheenColorMap", "sheenRoughnessMap", "aoMap"], "validationViews": ["albedo-unlit", "neutral-studio", "grazing", "reference-beauty"]}, "sheen": {"base": 0.65, "variation": 0.0}, "sheenRoughness": {"base": 0.75, "variation": 0.0}, "referencePbr": {"version": "1.0", "sourceImage": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-go-xanh\\/lab-i2t/nhagoxanh/material-evidence/13-leaf.png", "extractor": "stage1_intake/extract_pbr_evidence.py", "method": "single-image pixel evidence with de-lighting estimate; not photogrammetry", "usable": true, "verdict": "pass", "confidence": 0.829, "estimatedFidelity": 0.829, "targetThreshold": 0.7, "hardLimit": "A single image cannot uniquely recover true albedo/roughness/normal/AO; maps are reference-derived estimates.", "maps": {"albedo": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-go-xanh\\/lab-i2t/nhagoxanh/material-evidence/pbr-13-leaf/leaf_albedo.png", "url": "leaf_albedo.png", "channel": "albedo", "source": "reference-pixel-extraction"}, "roughness": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-go-xanh\\/lab-i2t/nhagoxanh/material-evidence/pbr-13-leaf/leaf_roughness.png", "url": "leaf_roughness.png", "channel": "roughness", "source": "reference-pixel-extraction"}, "height": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-go-xanh\\/lab-i2t/nhagoxanh/material-evidence/pbr-13-leaf/leaf_height.png", "url": "leaf_height.png", "channel": "height", "source": "reference-pixel-extraction"}, "normal": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-go-xanh\\/lab-i2t/nhagoxanh/material-evidence/pbr-13-leaf/leaf_normal.png", "url": "leaf_normal.png", "channel": "normal", "source": "reference-pixel-extraction"}, "ao": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-go-xanh\\/lab-i2t/nhagoxanh/material-evidence/pbr-13-leaf/leaf_ao.png", "url": "leaf_ao.png", "channel": "ao", "source": "reference-pixel-extraction"}}, "diagnostics": {"sourceWidth": 30, "sourceHeight": 25, "mapSize": 512, "cropBBoxPixels": {"x": 0, "y": 0, "width": 30, "height": 25}, "mask": {"backgroundColor": "#4E4724", "backgroundNoise": 59.135, "transparentPixelFraction": 0.0, "foregroundCoverage": 0.9933}, "mapStats": {"valueRange": 0.5344, "heightP90Gradient": 0.08864, "roughnessBase": 0.759, "roughnessVariation": 0.149, "normalStrength": 0.26, "blurRadius": 10}, "palette": ["#5F5E25", "#7E812D", "#403C1A", "#221E11", "#9EAC31"]}, "warnings": ["image is not clearly isolated from background; using most pixels as material evidence", "object/background separation is weak", "single-image inverse rendering cannot prove true physical PBR; confidence is capped"]}, "textureAnalysis": {"finishClass": "candy-coat", "recipe": {"metalness": 0.35, "roughness": 0.18, "clearcoat": 0.6, "clearcoatRoughness": 0.15, "transmission": 0.0, "ior": 1.5, "envMapIntensity": 0.7, "anisotropy": 0.0, "procedural": "gradient-smoke"}, "palette": ["#84852B", "#6C6F28", "#50521A", "#3B3915", "#3E3A1F"], "paletteHueRisk": [], "gradientAxis": "vertical", "stats": {"meanLum": 85.4, "meanSaturation": 0.614, "gradientStrength": 0.327, "mottle": 0.043, "streakRatio": 1.21, "hueSpread": 0.032, "specularFraction": 0.0}}, "materialEvidence": {"componentId": "plant_0_0", "regionId": "leaf", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-go-xanh\\/lab-i2t/nhagoxanh/material-evidence/13-leaf.png", "bbox": {"x": 235, "y": 180, "width": 30, "height": 25}, "sourceWidth": 627, "sourceHeight": 627, "loaderWarnings": [], "coverage": 0.0019}, "observations": ["chromatic base-colour response", "visible meso/micro variation", "strong image-space gradient; verify it is material pattern, not lighting", "single-image PBR inference requires controlled render validation"], "hypothesis": {"componentId": "plant_0_0", "regionId": "leaf", "materialId": null, "family": "fabric", "subtype": "woven", "finish": "matte", "aliases": [], "confidence": 0.829, "source": "vision"}, "alternatives": []}},
    options
  );
  materialMap["pot"] = createSculptMaterial(
    "pot",
    {"id": "pot", "name": "Terracotta pot", "type": "standard", "shaderModel": "MeshStandardMaterial / PBR approximation", "baseColor": "#b8643a", "color": "#b8643a", "albedo": {"dominant": "#b8643a", "secondary": ["#b8643a"], "samplingNotes": "sampled from reference front view"}, "colorVariation": {"palette": ["#b8643a"], "pattern": "mottled", "amplitude": 0.15, "heightCorrelation": 0.3}, "textureResolution": 1024, "textureProjection": {"mode": "uv", "repeat": [2.0, 2.0], "anisotropy": 8, "texelDensityIntent": "Preserve stable world/object-scale detail; do not stretch micro detail with component scale."}, "surfaceFrequencyBands": [{"id": "macro", "frequency": 2.0, "amplitude": 0.42, "role": "broad color and height breakup"}, {"id": "meso", "frequency": 12.0, "amplitude": 0.22, "role": "ridges, pores, grain, dents, or equivalent visible relief"}, {"id": "micro", "frequency": 56.0, "amplitude": 0.08, "role": "highlight breakup visible under grazing light"}], "roughness": {"base": 0.78, "variation": 0.15, "map": "independent-procedural-field", "localResponse": "higher roughness in cavities, lower roughness on worn edges"}, "metalness": {"base": 0.0, "variation": 0.0}, "normal": {"pattern": "derived-from-independent-height-field", "strength": 0.35, "scale": 24.0, "space": "tangent"}, "bump": {"pattern": "none", "amplitude": 0.0, "scale": 1.0}, "displacement": {"pattern": "none", "amplitude": 0.0, "scale": 1.0, "silhouetteAffects": false}, "ambientOcclusion": {"cavityStrength": 0.25, "contactShadowBias": 0.35, "notes": "Darken creases, seams, intersections, and recessed local features."}, "wear": {"edgeWear": 0.0, "scratches": [], "chips": []}, "dirt": {"amount": 0.0, "cavityBias": 0.0, "color": "#2F2A22"}, "localOverrides": [], "shaderNotes": ["Prefer MeshPhysicalMaterial when clearcoat, sheen, transmission, or thin-surface response is observed; otherwise use MeshStandardMaterial-compatible PBR channels.", "Generate albedo, roughness, height/normal, and AO independently; never alias albedo into roughness.", "Use normal/bump/displacement only when they map to observed surface relief.", "Use displacement geometry when the observed relief changes the close-up silhouette; texture-only relief is insufficient there."], "notes": "Replace with image-derived color, roughness, noise, and edge-wear notes.", "referenceMaterialId": "stone.natural", "materialFamily": "stone", "materialSubtype": "natural", "materialFinish": "rough-or-polished", "materialReference": {"registry": "C:\\Users\\HuynhPhan\\.img2threejs\\releases\\0c0c49bc168e648dbaf9c8c080474de0b3a941b6\\img2threejs\\docs\\materials\\material-reference.json", "profileId": "stone.natural", "method": "family-subtype-finish", "confidence": 0.829, "sourceRefs": ["three.mesh-standard", "three.mesh-physical", "adobe.pbr-guide-1", "mit.material-recognition"], "requiredMaps": ["map", "roughnessMap", "normalMap"], "optionalMaps": ["aoMap", "displacementMap", "clearcoatMap"], "validationViews": ["albedo-unlit", "neutral-studio", "grazing", "reference-beauty"]}, "clearcoat": {"base": 0.0, "variation": 0.0}, "referencePbr": {"version": "1.0", "sourceImage": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-go-xanh\\/lab-i2t/nhagoxanh/material-evidence/14-pot.png", "extractor": "stage1_intake/extract_pbr_evidence.py", "method": "single-image pixel evidence with de-lighting estimate; not photogrammetry", "usable": true, "verdict": "pass", "confidence": 0.829, "estimatedFidelity": 0.829, "targetThreshold": 0.7, "hardLimit": "A single image cannot uniquely recover true albedo/roughness/normal/AO; maps are reference-derived estimates.", "maps": {"albedo": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-go-xanh\\/lab-i2t/nhagoxanh/material-evidence/pbr-14-pot/pot_albedo.png", "url": "pot_albedo.png", "channel": "albedo", "source": "reference-pixel-extraction"}, "roughness": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-go-xanh\\/lab-i2t/nhagoxanh/material-evidence/pbr-14-pot/pot_roughness.png", "url": "pot_roughness.png", "channel": "roughness", "source": "reference-pixel-extraction"}, "height": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-go-xanh\\/lab-i2t/nhagoxanh/material-evidence/pbr-14-pot/pot_height.png", "url": "pot_height.png", "channel": "height", "source": "reference-pixel-extraction"}, "normal": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-go-xanh\\/lab-i2t/nhagoxanh/material-evidence/pbr-14-pot/pot_normal.png", "url": "pot_normal.png", "channel": "normal", "source": "reference-pixel-extraction"}, "ao": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-go-xanh\\/lab-i2t/nhagoxanh/material-evidence/pbr-14-pot/pot_ao.png", "url": "pot_ao.png", "channel": "ao", "source": "reference-pixel-extraction"}}, "diagnostics": {"sourceWidth": 12, "sourceHeight": 10, "mapSize": 512, "cropBBoxPixels": {"x": 0, "y": 0, "width": 12, "height": 10}, "mask": {"backgroundColor": "#6E542D", "backgroundNoise": 61.855, "transparentPixelFraction": 0.0, "foregroundCoverage": 1.0}, "mapStats": {"valueRange": 0.5177, "heightP90Gradient": 0.05471, "roughnessBase": 0.703, "roughnessVariation": 0.108, "normalStrength": 0.22, "blurRadius": 10}, "palette": ["#715A2C", "#524622", "#957D2F", "#B5A733", "#36271A"]}, "warnings": ["image is not clearly isolated from background; using most pixels as material evidence", "object/background separation is weak", "single-image inverse rendering cannot prove true physical PBR; confidence is capped"]}, "textureAnalysis": {"finishClass": "painted-metal", "recipe": {"metalness": 0.0, "roughness": 0.5, "clearcoat": 1.0, "clearcoatRoughness": 0.05, "transmission": 0.0, "ior": 1.5, "envMapIntensity": 1.0, "anisotropy": 0.0, "procedural": "flat-clearcoat"}, "palette": ["#826C2A", "#5D4423", "#836829", "#494223", "#8B852E"], "paletteHueRisk": [], "gradientAxis": "vertical", "stats": {"meanLum": 95.2, "meanSaturation": 0.62, "gradientStrength": 0.236, "mottle": 0.016, "streakRatio": 0.94, "hueSpread": 0.024, "specularFraction": 0.0}}, "materialEvidence": {"componentId": "pot_0_0", "regionId": "pot", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-go-xanh\\/lab-i2t/nhagoxanh/material-evidence/14-pot.png", "bbox": {"x": 245, "y": 210, "width": 12, "height": 10}, "sourceWidth": 627, "sourceHeight": 627, "loaderWarnings": [], "coverage": 0.0003}, "observations": ["chromatic base-colour response", "strong image-space gradient; verify it is material pattern, not lighting", "single-image PBR inference requires controlled render validation"], "hypothesis": {"componentId": "pot_0_0", "regionId": "pot", "materialId": null, "family": "stone", "subtype": "natural", "finish": "rough-or-polished", "aliases": [], "confidence": 0.829, "source": "vision"}, "alternatives": []}},
    options
  );

  const nodes: Record<string, THREE.Object3D> = { root };
  const meshes: Record<string, THREE.Mesh> = {};
  const sockets: Record<string, THREE.Object3D> = {};
  const colliders: Record<string, unknown> = {};
  const destructionGroups: Record<string, THREE.Object3D[]> = {};

  const endpoint_shell_0 = makeAttachmentEndpoint(null);
  const node_shell_0 = new THREE.Group();
  node_shell_0.name = "House volume core__pivot";
  node_shell_0.scale.set(1, 1, 1);
  if (endpoint_shell_0) {
    node_shell_0.position.copy(endpoint_shell_0.start);
    node_shell_0.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_shell_0.position.set(0.0, 5.949999999999999, -4.8);
    node_shell_0.rotation.set(0.0, 0.0, 0.0);
  }
  node_shell_0.userData.sculptComponent = {"id": "shell", "name": "House volume core", "level": "macro", "role": "body", "importance": 1.0, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": null, "attachment": null, "dimensions": {"width": 3.5, "height": 5.499999999999999, "depth": 8.4, "units": "m", "confidence": 0.8}, "transform": {"position": [0, 5.949999999999999, -4.8], "rotation": [0, 0, 0], "scale": [3.5, 5.499999999999999, 8.4]}, "actionProfile": {"animationRole": "root", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "shell", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wall"}}, "material": "wall", "materialLayers": ["wall"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(138, 168, 106, 1.0)", "secondaryAlbedo": "rgba(167, 165, 138, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_shell_0.userData.actionProfile = {"animationRole": "root", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "shell", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wall"}};
  (nodes["root"] ?? root).add(node_shell_0);
  nodes["shell"] = node_shell_0;
  const mesh_shell_0Geometry = endpoint_shell_0
    ? new THREE.CylinderGeometry(endpoint_shell_0.endRadius, endpoint_shell_0.baseRadius, endpoint_shell_0.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_shell_0) {
    mesh_shell_0Geometry.scale(3.5, 5.499999999999999, 8.4);
  }
  const mesh_shell_0 = new THREE.Mesh(
    mesh_shell_0Geometry,
    materialMap["wall"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_shell_0.name = "House volume core";
  if (endpoint_shell_0) {
    mesh_shell_0.position.copy(endpoint_shell_0.midpoint);
    mesh_shell_0.quaternion.copy(endpoint_shell_0.quaternion);
  }
  mesh_shell_0.castShadow = options.castShadow ?? true;
  mesh_shell_0.receiveShadow = options.receiveShadow ?? true;
  mesh_shell_0.userData.sculptComponent = {"id": "shell", "name": "House volume core", "level": "macro", "role": "body", "importance": 1.0, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": null, "attachment": null, "dimensions": {"width": 3.5, "height": 5.499999999999999, "depth": 8.4, "units": "m", "confidence": 0.8}, "transform": {"position": [0, 5.949999999999999, -4.8], "rotation": [0, 0, 0], "scale": [3.5, 5.499999999999999, 8.4]}, "actionProfile": {"animationRole": "root", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "shell", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wall"}}, "material": "wall", "materialLayers": ["wall"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(138, 168, 106, 1.0)", "secondaryAlbedo": "rgba(167, 165, 138, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_shell_0.add(mesh_shell_0);
  meshes["shell"] = mesh_shell_0;
  colliders["shell"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["shell"] ??= [];
  destructionGroups["shell"].push(node_shell_0);

  const endpoint_side_0_1 = makeAttachmentEndpoint(null);
  const node_side_0_1 = new THREE.Group();
  node_side_0_1.name = "Side wall__pivot";
  node_side_0_1.scale.set(1, 1, 1);
  if (endpoint_side_0_1) {
    node_side_0_1.position.copy(endpoint_side_0_1.start);
    node_side_0_1.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_side_0_1.position.set(-1.875, -1.5999999999999996, 0.2999999999999998);
    node_side_0_1.rotation.set(-0.0, 0.0, -0.0);
  }
  node_side_0_1.userData.sculptComponent = {"id": "side_0", "name": "Side wall", "level": "macro", "role": "body", "importance": 0.9, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shell", "attachment": null, "dimensions": {"width": 0.25, "height": 8.7, "depth": 9.0, "units": "m", "confidence": 0.8}, "transform": {"position": [-1.875, -1.5999999999999996, 0.2999999999999998], "rotation": [-0.0, 0.0, -0.0], "scale": [0.25, 8.7, 9.0]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "side_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wall"}}, "material": "wall", "materialLayers": ["wall"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(138, 168, 106, 1.0)", "secondaryAlbedo": "rgba(167, 165, 138, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}, "uvContract": {"status": "unwrapped", "strategy": "generated procedural coordinates", "materialId": "wall"}, "materialRegions": [{"regionId": "wall", "materialId": "wall", "profileId": "stone.natural", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-go-xanh\\/lab-i2t/nhagoxanh/material-evidence/00-wall.png", "bbox": {"x": 205, "y": 450, "width": 25, "height": 60}, "sourceWidth": 627, "sourceHeight": 627, "loaderWarnings": [], "coverage": 0.0038}}]};
  node_side_0_1.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "side_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wall"}};
  (nodes["shell"] ?? root).add(node_side_0_1);
  nodes["side_0"] = node_side_0_1;
  const mesh_side_0_1Geometry = endpoint_side_0_1
    ? new THREE.CylinderGeometry(endpoint_side_0_1.endRadius, endpoint_side_0_1.baseRadius, endpoint_side_0_1.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_side_0_1) {
    mesh_side_0_1Geometry.scale(0.25, 8.7, 9.0);
  }
  const mesh_side_0_1 = new THREE.Mesh(
    mesh_side_0_1Geometry,
    materialMap["wall"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_side_0_1.name = "Side wall";
  if (endpoint_side_0_1) {
    mesh_side_0_1.position.copy(endpoint_side_0_1.midpoint);
    mesh_side_0_1.quaternion.copy(endpoint_side_0_1.quaternion);
  }
  mesh_side_0_1.castShadow = options.castShadow ?? true;
  mesh_side_0_1.receiveShadow = options.receiveShadow ?? true;
  mesh_side_0_1.userData.sculptComponent = {"id": "side_0", "name": "Side wall", "level": "macro", "role": "body", "importance": 0.9, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shell", "attachment": null, "dimensions": {"width": 0.25, "height": 8.7, "depth": 9.0, "units": "m", "confidence": 0.8}, "transform": {"position": [-1.875, -1.5999999999999996, 0.2999999999999998], "rotation": [-0.0, 0.0, -0.0], "scale": [0.25, 8.7, 9.0]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "side_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wall"}}, "material": "wall", "materialLayers": ["wall"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(138, 168, 106, 1.0)", "secondaryAlbedo": "rgba(167, 165, 138, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}, "uvContract": {"status": "unwrapped", "strategy": "generated procedural coordinates", "materialId": "wall"}, "materialRegions": [{"regionId": "wall", "materialId": "wall", "profileId": "stone.natural", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-go-xanh\\/lab-i2t/nhagoxanh/material-evidence/00-wall.png", "bbox": {"x": 205, "y": 450, "width": 25, "height": 60}, "sourceWidth": 627, "sourceHeight": 627, "loaderWarnings": [], "coverage": 0.0038}}]};
  node_side_0_1.add(mesh_side_0_1);
  meshes["side_0"] = mesh_side_0_1;
  colliders["side_0"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["side_0"] ??= [];
  destructionGroups["side_0"].push(node_side_0_1);

  const endpoint_side_1_2 = makeAttachmentEndpoint(null);
  const node_side_1_2 = new THREE.Group();
  node_side_1_2.name = "Side wall__pivot";
  node_side_1_2.scale.set(1, 1, 1);
  if (endpoint_side_1_2) {
    node_side_1_2.position.copy(endpoint_side_1_2.start);
    node_side_1_2.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_side_1_2.position.set(1.875, -1.5999999999999996, 0.2999999999999998);
    node_side_1_2.rotation.set(-0.0, 0.0, -0.0);
  }
  node_side_1_2.userData.sculptComponent = {"id": "side_1", "name": "Side wall", "level": "macro", "role": "body", "importance": 0.9, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shell", "attachment": null, "dimensions": {"width": 0.25, "height": 8.7, "depth": 9.0, "units": "m", "confidence": 0.8}, "transform": {"position": [1.875, -1.5999999999999996, 0.2999999999999998], "rotation": [-0.0, 0.0, -0.0], "scale": [0.25, 8.7, 9.0]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "side_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wall"}}, "material": "wall", "materialLayers": ["wall"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(138, 168, 106, 1.0)", "secondaryAlbedo": "rgba(167, 165, 138, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_side_1_2.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "side_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wall"}};
  (nodes["shell"] ?? root).add(node_side_1_2);
  nodes["side_1"] = node_side_1_2;
  const mesh_side_1_2Geometry = endpoint_side_1_2
    ? new THREE.CylinderGeometry(endpoint_side_1_2.endRadius, endpoint_side_1_2.baseRadius, endpoint_side_1_2.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_side_1_2) {
    mesh_side_1_2Geometry.scale(0.25, 8.7, 9.0);
  }
  const mesh_side_1_2 = new THREE.Mesh(
    mesh_side_1_2Geometry,
    materialMap["wall"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_side_1_2.name = "Side wall";
  if (endpoint_side_1_2) {
    mesh_side_1_2.position.copy(endpoint_side_1_2.midpoint);
    mesh_side_1_2.quaternion.copy(endpoint_side_1_2.quaternion);
  }
  mesh_side_1_2.castShadow = options.castShadow ?? true;
  mesh_side_1_2.receiveShadow = options.receiveShadow ?? true;
  mesh_side_1_2.userData.sculptComponent = {"id": "side_1", "name": "Side wall", "level": "macro", "role": "body", "importance": 0.9, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shell", "attachment": null, "dimensions": {"width": 0.25, "height": 8.7, "depth": 9.0, "units": "m", "confidence": 0.8}, "transform": {"position": [1.875, -1.5999999999999996, 0.2999999999999998], "rotation": [-0.0, 0.0, -0.0], "scale": [0.25, 8.7, 9.0]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "side_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wall"}}, "material": "wall", "materialLayers": ["wall"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(138, 168, 106, 1.0)", "secondaryAlbedo": "rgba(167, 165, 138, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_side_1_2.add(mesh_side_1_2);
  meshes["side_1"] = mesh_side_1_2;
  colliders["side_1"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["side_1"] ??= [];
  destructionGroups["side_1"].push(node_side_1_2);

  const endpoint_back_3 = makeAttachmentEndpoint(null);
  const node_back_3 = new THREE.Group();
  node_back_3.name = "Back wall__pivot";
  node_back_3.scale.set(1, 1, 1);
  if (endpoint_back_3) {
    node_back_3.position.copy(endpoint_back_3.start);
    node_back_3.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_back_3.position.set(0.0, -1.5999999999999996, -4.075);
    node_back_3.rotation.set(-0.0, 0.0, -0.0);
  }
  node_back_3.userData.sculptComponent = {"id": "back", "name": "Back wall", "level": "macro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shell", "attachment": null, "dimensions": {"width": 4.0, "height": 8.7, "depth": 0.25, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, -1.5999999999999996, -4.075], "rotation": [-0.0, 0.0, -0.0], "scale": [4.0, 8.7, 0.25]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "back", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wall"}}, "material": "wall", "materialLayers": ["wall"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(138, 168, 106, 1.0)", "secondaryAlbedo": "rgba(167, 165, 138, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_back_3.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "back", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wall"}};
  (nodes["shell"] ?? root).add(node_back_3);
  nodes["back"] = node_back_3;
  const mesh_back_3Geometry = endpoint_back_3
    ? new THREE.CylinderGeometry(endpoint_back_3.endRadius, endpoint_back_3.baseRadius, endpoint_back_3.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_back_3) {
    mesh_back_3Geometry.scale(4.0, 8.7, 0.25);
  }
  const mesh_back_3 = new THREE.Mesh(
    mesh_back_3Geometry,
    materialMap["wall"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_back_3.name = "Back wall";
  if (endpoint_back_3) {
    mesh_back_3.position.copy(endpoint_back_3.midpoint);
    mesh_back_3.quaternion.copy(endpoint_back_3.quaternion);
  }
  mesh_back_3.castShadow = options.castShadow ?? true;
  mesh_back_3.receiveShadow = options.receiveShadow ?? true;
  mesh_back_3.userData.sculptComponent = {"id": "back", "name": "Back wall", "level": "macro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shell", "attachment": null, "dimensions": {"width": 4.0, "height": 8.7, "depth": 0.25, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, -1.5999999999999996, -4.075], "rotation": [-0.0, 0.0, -0.0], "scale": [4.0, 8.7, 0.25]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "back", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wall"}}, "material": "wall", "materialLayers": ["wall"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(138, 168, 106, 1.0)", "secondaryAlbedo": "rgba(167, 165, 138, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_back_3.add(mesh_back_3);
  meshes["back"] = mesh_back_3;
  colliders["back"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["back"] ??= [];
  destructionGroups["back"].push(node_back_3);

  const endpoint_plinth_4 = makeAttachmentEndpoint(null);
  const node_plinth_4 = new THREE.Group();
  node_plinth_4.name = "Concrete plinth__pivot";
  node_plinth_4.scale.set(1, 1, 1);
  if (endpoint_plinth_4) {
    node_plinth_4.position.copy(endpoint_plinth_4.start);
    node_plinth_4.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_plinth_4.position.set(0.0, -5.799999999999999, 0.2999999999999998);
    node_plinth_4.rotation.set(-0.0, 0.0, -0.0);
  }
  node_plinth_4.userData.sculptComponent = {"id": "plinth", "name": "Concrete plinth", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shell", "attachment": null, "dimensions": {"width": 4.1, "height": 0.3, "depth": 9.0, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, -5.799999999999999, 0.2999999999999998], "rotation": [-0.0, 0.0, -0.0], "scale": [4.1, 0.3, 9.0]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "plinth", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "plinth"}}, "material": "plinth", "materialLayers": ["plinth"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(157, 154, 144, 1.0)", "secondaryAlbedo": "rgba(157, 154, 144, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}, "uvContract": {"status": "unwrapped", "strategy": "generated procedural coordinates", "materialId": "plinth"}, "materialRegions": [{"regionId": "plinth", "materialId": "plinth", "profileId": "stone.natural", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-go-xanh\\/lab-i2t/nhagoxanh/material-evidence/02-plinth.png", "bbox": {"x": 210, "y": 590, "width": 200, "height": 12}, "sourceWidth": 627, "sourceHeight": 627, "loaderWarnings": [], "coverage": 0.0061}}]};
  node_plinth_4.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "plinth", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "plinth"}};
  (nodes["shell"] ?? root).add(node_plinth_4);
  nodes["plinth"] = node_plinth_4;
  const mesh_plinth_4Geometry = endpoint_plinth_4
    ? new THREE.CylinderGeometry(endpoint_plinth_4.endRadius, endpoint_plinth_4.baseRadius, endpoint_plinth_4.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_plinth_4) {
    mesh_plinth_4Geometry.scale(4.1, 0.3, 9.0);
  }
  const mesh_plinth_4 = new THREE.Mesh(
    mesh_plinth_4Geometry,
    materialMap["plinth"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_plinth_4.name = "Concrete plinth";
  if (endpoint_plinth_4) {
    mesh_plinth_4.position.copy(endpoint_plinth_4.midpoint);
    mesh_plinth_4.quaternion.copy(endpoint_plinth_4.quaternion);
  }
  mesh_plinth_4.castShadow = options.castShadow ?? true;
  mesh_plinth_4.receiveShadow = options.receiveShadow ?? true;
  mesh_plinth_4.userData.sculptComponent = {"id": "plinth", "name": "Concrete plinth", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shell", "attachment": null, "dimensions": {"width": 4.1, "height": 0.3, "depth": 9.0, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, -5.799999999999999, 0.2999999999999998], "rotation": [-0.0, 0.0, -0.0], "scale": [4.1, 0.3, 9.0]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "plinth", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "plinth"}}, "material": "plinth", "materialLayers": ["plinth"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(157, 154, 144, 1.0)", "secondaryAlbedo": "rgba(157, 154, 144, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}, "uvContract": {"status": "unwrapped", "strategy": "generated procedural coordinates", "materialId": "plinth"}, "materialRegions": [{"regionId": "plinth", "materialId": "plinth", "profileId": "stone.natural", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-go-xanh\\/lab-i2t/nhagoxanh/material-evidence/02-plinth.png", "bbox": {"x": 210, "y": 590, "width": 200, "height": 12}, "sourceWidth": 627, "sourceHeight": 627, "loaderWarnings": [], "coverage": 0.0061}}]};
  node_plinth_4.add(mesh_plinth_4);
  meshes["plinth"] = mesh_plinth_4;
  colliders["plinth"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["plinth"] ??= [];
  destructionGroups["plinth"].push(node_plinth_4);

  const endpoint_slab_0_5 = makeAttachmentEndpoint(null);
  const node_slab_0_5 = new THREE.Group();
  node_slab_0_5.name = "Floor slab ledge__pivot";
  node_slab_0_5.scale.set(1, 1, 1);
  if (endpoint_slab_0_5) {
    node_slab_0_5.position.copy(endpoint_slab_0_5.start);
    node_slab_0_5.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_slab_0_5.position.set(0.0, -2.9499999999999993, 4.88);
    node_slab_0_5.rotation.set(-0.0, 0.0, -0.0);
  }
  node_slab_0_5.userData.sculptComponent = {"id": "slab_0", "name": "Floor slab ledge", "level": "meso", "role": "body", "importance": 0.7, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shell", "attachment": null, "dimensions": {"width": 4.1, "height": 0.18, "depth": 0.3, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, -2.9499999999999993, 4.88], "rotation": [-0.0, 0.0, -0.0], "scale": [4.1, 0.18, 0.3]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "slab_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "ledge"}}, "material": "ledge", "materialLayers": ["ledge"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(169, 167, 156, 1.0)", "secondaryAlbedo": "rgba(169, 167, 156, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}, "uvContract": {"status": "unwrapped", "strategy": "generated procedural coordinates", "materialId": "ledge"}, "materialRegions": [{"regionId": "ledge", "materialId": "ledge", "profileId": "stone.natural", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-go-xanh\\/lab-i2t/nhagoxanh/material-evidence/01-ledge.png", "bbox": {"x": 220, "y": 395, "width": 150, "height": 10}, "sourceWidth": 627, "sourceHeight": 627, "loaderWarnings": [], "coverage": 0.0038}}]};
  node_slab_0_5.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "slab_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "ledge"}};
  (nodes["shell"] ?? root).add(node_slab_0_5);
  nodes["slab_0"] = node_slab_0_5;
  const mesh_slab_0_5Geometry = endpoint_slab_0_5
    ? new THREE.CylinderGeometry(endpoint_slab_0_5.endRadius, endpoint_slab_0_5.baseRadius, endpoint_slab_0_5.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_slab_0_5) {
    mesh_slab_0_5Geometry.scale(4.1, 0.18, 0.3);
  }
  const mesh_slab_0_5 = new THREE.Mesh(
    mesh_slab_0_5Geometry,
    materialMap["ledge"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_slab_0_5.name = "Floor slab ledge";
  if (endpoint_slab_0_5) {
    mesh_slab_0_5.position.copy(endpoint_slab_0_5.midpoint);
    mesh_slab_0_5.quaternion.copy(endpoint_slab_0_5.quaternion);
  }
  mesh_slab_0_5.castShadow = options.castShadow ?? true;
  mesh_slab_0_5.receiveShadow = options.receiveShadow ?? true;
  mesh_slab_0_5.userData.sculptComponent = {"id": "slab_0", "name": "Floor slab ledge", "level": "meso", "role": "body", "importance": 0.7, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shell", "attachment": null, "dimensions": {"width": 4.1, "height": 0.18, "depth": 0.3, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, -2.9499999999999993, 4.88], "rotation": [-0.0, 0.0, -0.0], "scale": [4.1, 0.18, 0.3]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "slab_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "ledge"}}, "material": "ledge", "materialLayers": ["ledge"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(169, 167, 156, 1.0)", "secondaryAlbedo": "rgba(169, 167, 156, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}, "uvContract": {"status": "unwrapped", "strategy": "generated procedural coordinates", "materialId": "ledge"}, "materialRegions": [{"regionId": "ledge", "materialId": "ledge", "profileId": "stone.natural", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-go-xanh\\/lab-i2t/nhagoxanh/material-evidence/01-ledge.png", "bbox": {"x": 220, "y": 395, "width": 150, "height": 10}, "sourceWidth": 627, "sourceHeight": 627, "loaderWarnings": [], "coverage": 0.0038}}]};
  node_slab_0_5.add(mesh_slab_0_5);
  meshes["slab_0"] = mesh_slab_0_5;
  colliders["slab_0"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["slab_0"] ??= [];
  destructionGroups["slab_0"].push(node_slab_0_5);

  const endpoint_slab_1_6 = makeAttachmentEndpoint(null);
  const node_slab_1_6 = new THREE.Group();
  node_slab_1_6.name = "Floor slab ledge__pivot";
  node_slab_1_6.scale.set(1, 1, 1);
  if (endpoint_slab_1_6) {
    node_slab_1_6.position.copy(endpoint_slab_1_6.start);
    node_slab_1_6.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_slab_1_6.position.set(0.0, -0.09999999999999964, 4.88);
    node_slab_1_6.rotation.set(-0.0, 0.0, -0.0);
  }
  node_slab_1_6.userData.sculptComponent = {"id": "slab_1", "name": "Floor slab ledge", "level": "meso", "role": "body", "importance": 0.7, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shell", "attachment": null, "dimensions": {"width": 4.1, "height": 0.18, "depth": 0.3, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, -0.09999999999999964, 4.88], "rotation": [-0.0, 0.0, -0.0], "scale": [4.1, 0.18, 0.3]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "slab_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "ledge"}}, "material": "ledge", "materialLayers": ["ledge"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(169, 167, 156, 1.0)", "secondaryAlbedo": "rgba(169, 167, 156, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_slab_1_6.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "slab_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "ledge"}};
  (nodes["shell"] ?? root).add(node_slab_1_6);
  nodes["slab_1"] = node_slab_1_6;
  const mesh_slab_1_6Geometry = endpoint_slab_1_6
    ? new THREE.CylinderGeometry(endpoint_slab_1_6.endRadius, endpoint_slab_1_6.baseRadius, endpoint_slab_1_6.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_slab_1_6) {
    mesh_slab_1_6Geometry.scale(4.1, 0.18, 0.3);
  }
  const mesh_slab_1_6 = new THREE.Mesh(
    mesh_slab_1_6Geometry,
    materialMap["ledge"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_slab_1_6.name = "Floor slab ledge";
  if (endpoint_slab_1_6) {
    mesh_slab_1_6.position.copy(endpoint_slab_1_6.midpoint);
    mesh_slab_1_6.quaternion.copy(endpoint_slab_1_6.quaternion);
  }
  mesh_slab_1_6.castShadow = options.castShadow ?? true;
  mesh_slab_1_6.receiveShadow = options.receiveShadow ?? true;
  mesh_slab_1_6.userData.sculptComponent = {"id": "slab_1", "name": "Floor slab ledge", "level": "meso", "role": "body", "importance": 0.7, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shell", "attachment": null, "dimensions": {"width": 4.1, "height": 0.18, "depth": 0.3, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, -0.09999999999999964, 4.88], "rotation": [-0.0, 0.0, -0.0], "scale": [4.1, 0.18, 0.3]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "slab_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "ledge"}}, "material": "ledge", "materialLayers": ["ledge"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(169, 167, 156, 1.0)", "secondaryAlbedo": "rgba(169, 167, 156, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_slab_1_6.add(mesh_slab_1_6);
  meshes["slab_1"] = mesh_slab_1_6;
  colliders["slab_1"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["slab_1"] ??= [];
  destructionGroups["slab_1"].push(node_slab_1_6);

  const endpoint_parapet_7 = makeAttachmentEndpoint(null);
  const node_parapet_7 = new THREE.Group();
  node_parapet_7.name = "Roof parapet coping__pivot";
  node_parapet_7.scale.set(1, 1, 1);
  if (endpoint_parapet_7) {
    node_parapet_7.position.copy(endpoint_parapet_7.start);
    node_parapet_7.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_parapet_7.position.set(0.0, 2.75, 4.85);
    node_parapet_7.rotation.set(-0.0, 0.0, -0.0);
  }
  node_parapet_7.userData.sculptComponent = {"id": "parapet", "name": "Roof parapet coping", "level": "meso", "role": "body", "importance": 0.7, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shell", "attachment": null, "dimensions": {"width": 4.15, "height": 0.2, "depth": 0.35, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, 2.75, 4.85], "rotation": [-0.0, 0.0, -0.0], "scale": [4.15, 0.2, 0.35]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "parapet", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "ledge"}}, "material": "ledge", "materialLayers": ["ledge"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(169, 167, 156, 1.0)", "secondaryAlbedo": "rgba(169, 167, 156, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_parapet_7.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "parapet", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "ledge"}};
  (nodes["shell"] ?? root).add(node_parapet_7);
  nodes["parapet"] = node_parapet_7;
  const mesh_parapet_7Geometry = endpoint_parapet_7
    ? new THREE.CylinderGeometry(endpoint_parapet_7.endRadius, endpoint_parapet_7.baseRadius, endpoint_parapet_7.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_parapet_7) {
    mesh_parapet_7Geometry.scale(4.15, 0.2, 0.35);
  }
  const mesh_parapet_7 = new THREE.Mesh(
    mesh_parapet_7Geometry,
    materialMap["ledge"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_parapet_7.name = "Roof parapet coping";
  if (endpoint_parapet_7) {
    mesh_parapet_7.position.copy(endpoint_parapet_7.midpoint);
    mesh_parapet_7.quaternion.copy(endpoint_parapet_7.quaternion);
  }
  mesh_parapet_7.castShadow = options.castShadow ?? true;
  mesh_parapet_7.receiveShadow = options.receiveShadow ?? true;
  mesh_parapet_7.userData.sculptComponent = {"id": "parapet", "name": "Roof parapet coping", "level": "meso", "role": "body", "importance": 0.7, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shell", "attachment": null, "dimensions": {"width": 4.15, "height": 0.2, "depth": 0.35, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, 2.75, 4.85], "rotation": [-0.0, 0.0, -0.0], "scale": [4.15, 0.2, 0.35]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "parapet", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "ledge"}}, "material": "ledge", "materialLayers": ["ledge"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(169, 167, 156, 1.0)", "secondaryAlbedo": "rgba(169, 167, 156, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_parapet_7.add(mesh_parapet_7);
  meshes["parapet"] = mesh_parapet_7;
  colliders["parapet"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["parapet"] ??= [];
  destructionGroups["parapet"].push(node_parapet_7);

  const endpoint_roof_deck_8 = makeAttachmentEndpoint(null);
  const node_roof_deck_8 = new THREE.Group();
  node_roof_deck_8.name = "Flat roof deck__pivot";
  node_roof_deck_8.scale.set(1, 1, 1);
  if (endpoint_roof_deck_8) {
    node_roof_deck_8.position.copy(endpoint_roof_deck_8.start);
    node_roof_deck_8.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_roof_deck_8.position.set(0.0, -0.5, -4.55);
    node_roof_deck_8.rotation.set(-0.0, 0.0, -0.0);
  }
  node_roof_deck_8.userData.sculptComponent = {"id": "roof_deck", "name": "Flat roof deck", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "parapet", "attachment": null, "dimensions": {"width": 3.7, "height": 0.1, "depth": 8.6, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, -0.5, -4.55], "rotation": [-0.0, 0.0, -0.0], "scale": [3.7, 0.1, 8.6]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "roof_deck", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "ledge"}}, "material": "ledge", "materialLayers": ["ledge"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(169, 167, 156, 1.0)", "secondaryAlbedo": "rgba(169, 167, 156, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_roof_deck_8.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "roof_deck", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "ledge"}};
  (nodes["parapet"] ?? root).add(node_roof_deck_8);
  nodes["roof_deck"] = node_roof_deck_8;
  const mesh_roof_deck_8Geometry = endpoint_roof_deck_8
    ? new THREE.CylinderGeometry(endpoint_roof_deck_8.endRadius, endpoint_roof_deck_8.baseRadius, endpoint_roof_deck_8.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_roof_deck_8) {
    mesh_roof_deck_8Geometry.scale(3.7, 0.1, 8.6);
  }
  const mesh_roof_deck_8 = new THREE.Mesh(
    mesh_roof_deck_8Geometry,
    materialMap["ledge"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_roof_deck_8.name = "Flat roof deck";
  if (endpoint_roof_deck_8) {
    mesh_roof_deck_8.position.copy(endpoint_roof_deck_8.midpoint);
    mesh_roof_deck_8.quaternion.copy(endpoint_roof_deck_8.quaternion);
  }
  mesh_roof_deck_8.castShadow = options.castShadow ?? true;
  mesh_roof_deck_8.receiveShadow = options.receiveShadow ?? true;
  mesh_roof_deck_8.userData.sculptComponent = {"id": "roof_deck", "name": "Flat roof deck", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "parapet", "attachment": null, "dimensions": {"width": 3.7, "height": 0.1, "depth": 8.6, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, -0.5, -4.55], "rotation": [-0.0, 0.0, -0.0], "scale": [3.7, 0.1, 8.6]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "roof_deck", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "ledge"}}, "material": "ledge", "materialLayers": ["ledge"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(169, 167, 156, 1.0)", "secondaryAlbedo": "rgba(169, 167, 156, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_roof_deck_8.add(mesh_roof_deck_8);
  meshes["roof_deck"] = mesh_roof_deck_8;
  colliders["roof_deck"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["roof_deck"] ??= [];
  destructionGroups["roof_deck"].push(node_roof_deck_8);

  const endpoint_shop_back_9 = makeAttachmentEndpoint(null);
  const node_shop_back_9 = new THREE.Group();
  node_shop_back_9.name = "Shop interior__pivot";
  node_shop_back_9.scale.set(1, 1, 1);
  if (endpoint_shop_back_9) {
    node_shop_back_9.position.copy(endpoint_shop_back_9.start);
    node_shop_back_9.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_shop_back_9.position.set(0.0, -4.299999999999999, 1.7999999999999998);
    node_shop_back_9.rotation.set(-0.0, 0.0, -0.0);
  }
  node_shop_back_9.userData.sculptComponent = {"id": "shop_back", "name": "Shop interior", "level": "meso", "role": "body", "importance": 0.85, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shell", "attachment": null, "dimensions": {"width": 3.3, "height": 2.7, "depth": 0.05, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, -4.299999999999999, 1.7999999999999998], "rotation": [-0.0, 0.0, -0.0], "scale": [3.3, 2.7, 0.05]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "shop_back", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "interior"}}, "material": "interior", "materialLayers": ["interior"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(106, 82, 64, 1.0)", "secondaryAlbedo": "rgba(106, 82, 64, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}, "uvContract": {"status": "unwrapped", "strategy": "generated procedural coordinates", "materialId": "interior"}, "materialRegions": [{"regionId": "interior", "materialId": "interior", "profileId": "stone.natural", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-go-xanh\\/lab-i2t/nhagoxanh/material-evidence/08-interior.png", "bbox": {"x": 300, "y": 520, "width": 20, "height": 20}, "sourceWidth": 627, "sourceHeight": 627, "loaderWarnings": [], "coverage": 0.001}}]};
  node_shop_back_9.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "shop_back", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "interior"}};
  (nodes["shell"] ?? root).add(node_shop_back_9);
  nodes["shop_back"] = node_shop_back_9;
  const mesh_shop_back_9Geometry = endpoint_shop_back_9
    ? new THREE.CylinderGeometry(endpoint_shop_back_9.endRadius, endpoint_shop_back_9.baseRadius, endpoint_shop_back_9.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_shop_back_9) {
    mesh_shop_back_9Geometry.scale(3.3, 2.7, 0.05);
  }
  const mesh_shop_back_9 = new THREE.Mesh(
    mesh_shop_back_9Geometry,
    materialMap["interior"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_shop_back_9.name = "Shop interior";
  if (endpoint_shop_back_9) {
    mesh_shop_back_9.position.copy(endpoint_shop_back_9.midpoint);
    mesh_shop_back_9.quaternion.copy(endpoint_shop_back_9.quaternion);
  }
  mesh_shop_back_9.castShadow = options.castShadow ?? true;
  mesh_shop_back_9.receiveShadow = options.receiveShadow ?? true;
  mesh_shop_back_9.userData.sculptComponent = {"id": "shop_back", "name": "Shop interior", "level": "meso", "role": "body", "importance": 0.85, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shell", "attachment": null, "dimensions": {"width": 3.3, "height": 2.7, "depth": 0.05, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, -4.299999999999999, 1.7999999999999998], "rotation": [-0.0, 0.0, -0.0], "scale": [3.3, 2.7, 0.05]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "shop_back", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "interior"}}, "material": "interior", "materialLayers": ["interior"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(106, 82, 64, 1.0)", "secondaryAlbedo": "rgba(106, 82, 64, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}, "uvContract": {"status": "unwrapped", "strategy": "generated procedural coordinates", "materialId": "interior"}, "materialRegions": [{"regionId": "interior", "materialId": "interior", "profileId": "stone.natural", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-go-xanh\\/lab-i2t/nhagoxanh/material-evidence/08-interior.png", "bbox": {"x": 300, "y": 520, "width": 20, "height": 20}, "sourceWidth": 627, "sourceHeight": 627, "loaderWarnings": [], "coverage": 0.001}}]};
  node_shop_back_9.add(mesh_shop_back_9);
  meshes["shop_back"] = mesh_shop_back_9;
  colliders["shop_back"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["shop_back"] ??= [];
  destructionGroups["shop_back"].push(node_shop_back_9);

  const endpoint_shop_ceiling_10 = makeAttachmentEndpoint(null);
  const node_shop_ceiling_10 = new THREE.Group();
  node_shop_ceiling_10.name = "Shop ceiling__pivot";
  node_shop_ceiling_10.scale.set(1, 1, 1);
  if (endpoint_shop_ceiling_10) {
    node_shop_ceiling_10.position.copy(endpoint_shop_ceiling_10.start);
    node_shop_ceiling_10.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_shop_ceiling_10.position.set(0.0, -2.999999999999999, 3.3);
    node_shop_ceiling_10.rotation.set(-0.0, 0.0, -0.0);
  }
  node_shop_ceiling_10.userData.sculptComponent = {"id": "shop_ceiling", "name": "Shop ceiling", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shell", "attachment": null, "dimensions": {"width": 3.3, "height": 0.05, "depth": 3.0, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, -2.999999999999999, 3.3], "rotation": [-0.0, 0.0, -0.0], "scale": [3.3, 0.05, 3.0]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "shop_ceiling", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "interior"}}, "material": "interior", "materialLayers": ["interior"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "f-shop_ceiling", "kind": "contour", "description": "shop ceiling outline"}], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(106, 82, 64, 1.0)", "secondaryAlbedo": "rgba(106, 82, 64, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_shop_ceiling_10.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "shop_ceiling", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "interior"}};
  (nodes["shell"] ?? root).add(node_shop_ceiling_10);
  nodes["shop_ceiling"] = node_shop_ceiling_10;
  const mesh_shop_ceiling_10Geometry = endpoint_shop_ceiling_10
    ? new THREE.CylinderGeometry(endpoint_shop_ceiling_10.endRadius, endpoint_shop_ceiling_10.baseRadius, endpoint_shop_ceiling_10.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_shop_ceiling_10) {
    mesh_shop_ceiling_10Geometry.scale(3.3, 0.05, 3.0);
  }
  const mesh_shop_ceiling_10 = new THREE.Mesh(
    mesh_shop_ceiling_10Geometry,
    materialMap["interior"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_shop_ceiling_10.name = "Shop ceiling";
  if (endpoint_shop_ceiling_10) {
    mesh_shop_ceiling_10.position.copy(endpoint_shop_ceiling_10.midpoint);
    mesh_shop_ceiling_10.quaternion.copy(endpoint_shop_ceiling_10.quaternion);
  }
  mesh_shop_ceiling_10.castShadow = options.castShadow ?? true;
  mesh_shop_ceiling_10.receiveShadow = options.receiveShadow ?? true;
  mesh_shop_ceiling_10.userData.sculptComponent = {"id": "shop_ceiling", "name": "Shop ceiling", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shell", "attachment": null, "dimensions": {"width": 3.3, "height": 0.05, "depth": 3.0, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, -2.999999999999999, 3.3], "rotation": [-0.0, 0.0, -0.0], "scale": [3.3, 0.05, 3.0]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "shop_ceiling", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "interior"}}, "material": "interior", "materialLayers": ["interior"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "f-shop_ceiling", "kind": "contour", "description": "shop ceiling outline"}], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(106, 82, 64, 1.0)", "secondaryAlbedo": "rgba(106, 82, 64, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_shop_ceiling_10.add(mesh_shop_ceiling_10);
  meshes["shop_ceiling"] = mesh_shop_ceiling_10;
  colliders["shop_ceiling"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["shop_ceiling"] ??= [];
  destructionGroups["shop_ceiling"].push(node_shop_ceiling_10);

  const endpoint_lintel_11 = makeAttachmentEndpoint(null);
  const node_lintel_11 = new THREE.Group();
  node_lintel_11.name = "Shop lintel__pivot";
  node_lintel_11.scale.set(1, 1, 1);
  if (endpoint_lintel_11) {
    node_lintel_11.position.copy(endpoint_lintel_11.start);
    node_lintel_11.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_lintel_11.position.set(0.0, -3.1499999999999995, 4.75);
    node_lintel_11.rotation.set(-0.0, 0.0, -0.0);
  }
  node_lintel_11.userData.sculptComponent = {"id": "lintel", "name": "Shop lintel", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shell", "attachment": null, "dimensions": {"width": 3.5, "height": 0.4, "depth": 0.2, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, -3.1499999999999995, 4.75], "rotation": [-0.0, 0.0, -0.0], "scale": [3.5, 0.4, 0.2]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "lintel", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wall"}}, "material": "wall", "materialLayers": ["wall"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(138, 168, 106, 1.0)", "secondaryAlbedo": "rgba(167, 165, 138, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_lintel_11.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "lintel", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wall"}};
  (nodes["shell"] ?? root).add(node_lintel_11);
  nodes["lintel"] = node_lintel_11;
  const mesh_lintel_11Geometry = endpoint_lintel_11
    ? new THREE.CylinderGeometry(endpoint_lintel_11.endRadius, endpoint_lintel_11.baseRadius, endpoint_lintel_11.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_lintel_11) {
    mesh_lintel_11Geometry.scale(3.5, 0.4, 0.2);
  }
  const mesh_lintel_11 = new THREE.Mesh(
    mesh_lintel_11Geometry,
    materialMap["wall"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_lintel_11.name = "Shop lintel";
  if (endpoint_lintel_11) {
    mesh_lintel_11.position.copy(endpoint_lintel_11.midpoint);
    mesh_lintel_11.quaternion.copy(endpoint_lintel_11.quaternion);
  }
  mesh_lintel_11.castShadow = options.castShadow ?? true;
  mesh_lintel_11.receiveShadow = options.receiveShadow ?? true;
  mesh_lintel_11.userData.sculptComponent = {"id": "lintel", "name": "Shop lintel", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shell", "attachment": null, "dimensions": {"width": 3.5, "height": 0.4, "depth": 0.2, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, -3.1499999999999995, 4.75], "rotation": [-0.0, 0.0, -0.0], "scale": [3.5, 0.4, 0.2]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "lintel", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wall"}}, "material": "wall", "materialLayers": ["wall"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(138, 168, 106, 1.0)", "secondaryAlbedo": "rgba(167, 165, 138, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_lintel_11.add(mesh_lintel_11);
  meshes["lintel"] = mesh_lintel_11;
  colliders["lintel"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["lintel"] ??= [];
  destructionGroups["lintel"].push(node_lintel_11);

  const endpoint_pier_0_12 = makeAttachmentEndpoint(null);
  const node_pier_0_12 = new THREE.Group();
  node_pier_0_12.name = "Shop side pier__pivot";
  node_pier_0_12.scale.set(1, 1, 1);
  if (endpoint_pier_0_12) {
    node_pier_0_12.position.copy(endpoint_pier_0_12.start);
    node_pier_0_12.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_pier_0_12.position.set(-1.6, -4.299999999999999, 4.75);
    node_pier_0_12.rotation.set(-0.0, 0.0, -0.0);
  }
  node_pier_0_12.userData.sculptComponent = {"id": "pier_0", "name": "Shop side pier", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shell", "attachment": null, "dimensions": {"width": 0.3, "height": 2.7, "depth": 0.2, "units": "m", "confidence": 0.8}, "transform": {"position": [-1.6, -4.299999999999999, 4.75], "rotation": [-0.0, 0.0, -0.0], "scale": [0.3, 2.7, 0.2]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "pier_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wall"}}, "material": "wall", "materialLayers": ["wall"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(138, 168, 106, 1.0)", "secondaryAlbedo": "rgba(167, 165, 138, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_pier_0_12.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "pier_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wall"}};
  (nodes["shell"] ?? root).add(node_pier_0_12);
  nodes["pier_0"] = node_pier_0_12;
  const mesh_pier_0_12Geometry = endpoint_pier_0_12
    ? new THREE.CylinderGeometry(endpoint_pier_0_12.endRadius, endpoint_pier_0_12.baseRadius, endpoint_pier_0_12.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_pier_0_12) {
    mesh_pier_0_12Geometry.scale(0.3, 2.7, 0.2);
  }
  const mesh_pier_0_12 = new THREE.Mesh(
    mesh_pier_0_12Geometry,
    materialMap["wall"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_pier_0_12.name = "Shop side pier";
  if (endpoint_pier_0_12) {
    mesh_pier_0_12.position.copy(endpoint_pier_0_12.midpoint);
    mesh_pier_0_12.quaternion.copy(endpoint_pier_0_12.quaternion);
  }
  mesh_pier_0_12.castShadow = options.castShadow ?? true;
  mesh_pier_0_12.receiveShadow = options.receiveShadow ?? true;
  mesh_pier_0_12.userData.sculptComponent = {"id": "pier_0", "name": "Shop side pier", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shell", "attachment": null, "dimensions": {"width": 0.3, "height": 2.7, "depth": 0.2, "units": "m", "confidence": 0.8}, "transform": {"position": [-1.6, -4.299999999999999, 4.75], "rotation": [-0.0, 0.0, -0.0], "scale": [0.3, 2.7, 0.2]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "pier_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wall"}}, "material": "wall", "materialLayers": ["wall"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(138, 168, 106, 1.0)", "secondaryAlbedo": "rgba(167, 165, 138, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_pier_0_12.add(mesh_pier_0_12);
  meshes["pier_0"] = mesh_pier_0_12;
  colliders["pier_0"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["pier_0"] ??= [];
  destructionGroups["pier_0"].push(node_pier_0_12);

  const endpoint_pier_1_13 = makeAttachmentEndpoint(null);
  const node_pier_1_13 = new THREE.Group();
  node_pier_1_13.name = "Shop side pier__pivot";
  node_pier_1_13.scale.set(1, 1, 1);
  if (endpoint_pier_1_13) {
    node_pier_1_13.position.copy(endpoint_pier_1_13.start);
    node_pier_1_13.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_pier_1_13.position.set(1.6, -4.299999999999999, 4.75);
    node_pier_1_13.rotation.set(-0.0, 0.0, -0.0);
  }
  node_pier_1_13.userData.sculptComponent = {"id": "pier_1", "name": "Shop side pier", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shell", "attachment": null, "dimensions": {"width": 0.3, "height": 2.7, "depth": 0.2, "units": "m", "confidence": 0.8}, "transform": {"position": [1.6, -4.299999999999999, 4.75], "rotation": [-0.0, 0.0, -0.0], "scale": [0.3, 2.7, 0.2]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "pier_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wall"}}, "material": "wall", "materialLayers": ["wall"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(138, 168, 106, 1.0)", "secondaryAlbedo": "rgba(167, 165, 138, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_pier_1_13.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "pier_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wall"}};
  (nodes["shell"] ?? root).add(node_pier_1_13);
  nodes["pier_1"] = node_pier_1_13;
  const mesh_pier_1_13Geometry = endpoint_pier_1_13
    ? new THREE.CylinderGeometry(endpoint_pier_1_13.endRadius, endpoint_pier_1_13.baseRadius, endpoint_pier_1_13.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_pier_1_13) {
    mesh_pier_1_13Geometry.scale(0.3, 2.7, 0.2);
  }
  const mesh_pier_1_13 = new THREE.Mesh(
    mesh_pier_1_13Geometry,
    materialMap["wall"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_pier_1_13.name = "Shop side pier";
  if (endpoint_pier_1_13) {
    mesh_pier_1_13.position.copy(endpoint_pier_1_13.midpoint);
    mesh_pier_1_13.quaternion.copy(endpoint_pier_1_13.quaternion);
  }
  mesh_pier_1_13.castShadow = options.castShadow ?? true;
  mesh_pier_1_13.receiveShadow = options.receiveShadow ?? true;
  mesh_pier_1_13.userData.sculptComponent = {"id": "pier_1", "name": "Shop side pier", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shell", "attachment": null, "dimensions": {"width": 0.3, "height": 2.7, "depth": 0.2, "units": "m", "confidence": 0.8}, "transform": {"position": [1.6, -4.299999999999999, 4.75], "rotation": [-0.0, 0.0, -0.0], "scale": [0.3, 2.7, 0.2]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "pier_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wall"}}, "material": "wall", "materialLayers": ["wall"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(138, 168, 106, 1.0)", "secondaryAlbedo": "rgba(167, 165, 138, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_pier_1_13.add(mesh_pier_1_13);
  meshes["pier_1"] = mesh_pier_1_13;
  colliders["pier_1"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["pier_1"] ??= [];
  destructionGroups["pier_1"].push(node_pier_1_13);

  const endpoint_sign_14 = makeAttachmentEndpoint(null);
  const node_sign_14 = new THREE.Group();
  node_sign_14.name = "PHO sign board__pivot";
  node_sign_14.scale.set(1, 1, 1);
  if (endpoint_sign_14) {
    node_sign_14.position.copy(endpoint_sign_14.start);
    node_sign_14.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_sign_14.position.set(0.0, -0.19999999999999973, 0.13);
    node_sign_14.rotation.set(-0.0, 0.0, -0.0);
  }
  node_sign_14.userData.sculptComponent = {"id": "sign", "name": "PHO sign board", "level": "meso", "role": "body", "importance": 0.85, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "lintel", "attachment": null, "dimensions": {"width": 1.6, "height": 0.5, "depth": 0.06, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, -0.19999999999999973, 0.13], "rotation": [-0.0, 0.0, -0.0], "scale": [1.6, 0.5, 0.06]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "sign", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "sign"}}, "material": "sign", "materialLayers": ["sign"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "pho-text", "kind": "linework", "description": "red letters PHO"}], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.002, "normalPattern": "moulded plastic", "displacementPattern": "", "occlusionPattern": "contact shadow", "edgeWearPattern": "scuffs", "notes": "plastic surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(239, 227, 200, 1.0)", "secondaryAlbedo": "rgba(239, 227, 200, 1.0)", "materialClass": "plastic", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}, "uvContract": {"status": "unwrapped", "strategy": "generated procedural coordinates", "materialId": "sign"}, "materialRegions": [{"regionId": "sign", "materialId": "sign", "profileId": "plastic.matte", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-go-xanh\\/lab-i2t/nhagoxanh/material-evidence/06-sign.png", "bbox": {"x": 275, "y": 458, "width": 15, "height": 20}, "sourceWidth": 627, "sourceHeight": 627, "loaderWarnings": [], "coverage": 0.0008}}]};
  node_sign_14.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "sign", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "sign"}};
  (nodes["lintel"] ?? root).add(node_sign_14);
  nodes["sign"] = node_sign_14;
  const mesh_sign_14Geometry = endpoint_sign_14
    ? new THREE.CylinderGeometry(endpoint_sign_14.endRadius, endpoint_sign_14.baseRadius, endpoint_sign_14.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_sign_14) {
    mesh_sign_14Geometry.scale(1.6, 0.5, 0.06);
  }
  const mesh_sign_14 = new THREE.Mesh(
    mesh_sign_14Geometry,
    materialMap["sign"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_sign_14.name = "PHO sign board";
  if (endpoint_sign_14) {
    mesh_sign_14.position.copy(endpoint_sign_14.midpoint);
    mesh_sign_14.quaternion.copy(endpoint_sign_14.quaternion);
  }
  mesh_sign_14.castShadow = options.castShadow ?? true;
  mesh_sign_14.receiveShadow = options.receiveShadow ?? true;
  mesh_sign_14.userData.sculptComponent = {"id": "sign", "name": "PHO sign board", "level": "meso", "role": "body", "importance": 0.85, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "lintel", "attachment": null, "dimensions": {"width": 1.6, "height": 0.5, "depth": 0.06, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, -0.19999999999999973, 0.13], "rotation": [-0.0, 0.0, -0.0], "scale": [1.6, 0.5, 0.06]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "sign", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "sign"}}, "material": "sign", "materialLayers": ["sign"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "pho-text", "kind": "linework", "description": "red letters PHO"}], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.002, "normalPattern": "moulded plastic", "displacementPattern": "", "occlusionPattern": "contact shadow", "edgeWearPattern": "scuffs", "notes": "plastic surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(239, 227, 200, 1.0)", "secondaryAlbedo": "rgba(239, 227, 200, 1.0)", "materialClass": "plastic", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}, "uvContract": {"status": "unwrapped", "strategy": "generated procedural coordinates", "materialId": "sign"}, "materialRegions": [{"regionId": "sign", "materialId": "sign", "profileId": "plastic.matte", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-go-xanh\\/lab-i2t/nhagoxanh/material-evidence/06-sign.png", "bbox": {"x": 275, "y": 458, "width": 15, "height": 20}, "sourceWidth": 627, "sourceHeight": 627, "loaderWarnings": [], "coverage": 0.0008}}]};
  node_sign_14.add(mesh_sign_14);
  meshes["sign"] = mesh_sign_14;
  colliders["sign"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["sign"] ??= [];
  destructionGroups["sign"].push(node_sign_14);

  const endpoint_sign_text_15 = makeAttachmentEndpoint(null);
  const node_sign_text_15 = new THREE.Group();
  node_sign_text_15.name = "Sign lettering block__pivot";
  node_sign_text_15.scale.set(1, 1, 1);
  if (endpoint_sign_text_15) {
    node_sign_text_15.position.copy(endpoint_sign_text_15.start);
    node_sign_text_15.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_sign_text_15.position.set(0.0, 0.0, 0.039999999999999994);
    node_sign_text_15.rotation.set(-0.0, 0.0, -0.0);
  }
  node_sign_text_15.userData.sculptComponent = {"id": "sign_text", "name": "Sign lettering block", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "sign", "attachment": null, "dimensions": {"width": 1.0, "height": 0.25, "depth": 0.02, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, 0.0, 0.039999999999999994], "rotation": [-0.0, 0.0, -0.0], "scale": [1.0, 0.25, 0.02]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "sign_text", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "signred"}}, "material": "signred", "materialLayers": ["signred"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "f-sign_text", "kind": "contour", "description": "sign lettering block outline"}], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.002, "normalPattern": "moulded plastic", "displacementPattern": "", "occlusionPattern": "contact shadow", "edgeWearPattern": "scuffs", "notes": "plastic surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(184, 50, 42, 1.0)", "secondaryAlbedo": "rgba(184, 50, 42, 1.0)", "materialClass": "plastic", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}, "uvContract": {"status": "unwrapped", "strategy": "generated procedural coordinates", "materialId": "signred"}, "materialRegions": [{"regionId": "signred", "materialId": "signred", "profileId": "plastic.matte", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-go-xanh\\/lab-i2t/nhagoxanh/material-evidence/07-signred.png", "bbox": {"x": 285, "y": 462, "width": 10, "height": 12}, "sourceWidth": 627, "sourceHeight": 627, "loaderWarnings": [], "coverage": 0.0003}}]};
  node_sign_text_15.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "sign_text", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "signred"}};
  (nodes["sign"] ?? root).add(node_sign_text_15);
  nodes["sign_text"] = node_sign_text_15;
  const mesh_sign_text_15Geometry = endpoint_sign_text_15
    ? new THREE.CylinderGeometry(endpoint_sign_text_15.endRadius, endpoint_sign_text_15.baseRadius, endpoint_sign_text_15.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_sign_text_15) {
    mesh_sign_text_15Geometry.scale(1.0, 0.25, 0.02);
  }
  const mesh_sign_text_15 = new THREE.Mesh(
    mesh_sign_text_15Geometry,
    materialMap["signred"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_sign_text_15.name = "Sign lettering block";
  if (endpoint_sign_text_15) {
    mesh_sign_text_15.position.copy(endpoint_sign_text_15.midpoint);
    mesh_sign_text_15.quaternion.copy(endpoint_sign_text_15.quaternion);
  }
  mesh_sign_text_15.castShadow = options.castShadow ?? true;
  mesh_sign_text_15.receiveShadow = options.receiveShadow ?? true;
  mesh_sign_text_15.userData.sculptComponent = {"id": "sign_text", "name": "Sign lettering block", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "sign", "attachment": null, "dimensions": {"width": 1.0, "height": 0.25, "depth": 0.02, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, 0.0, 0.039999999999999994], "rotation": [-0.0, 0.0, -0.0], "scale": [1.0, 0.25, 0.02]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "sign_text", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "signred"}}, "material": "signred", "materialLayers": ["signred"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "f-sign_text", "kind": "contour", "description": "sign lettering block outline"}], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.002, "normalPattern": "moulded plastic", "displacementPattern": "", "occlusionPattern": "contact shadow", "edgeWearPattern": "scuffs", "notes": "plastic surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(184, 50, 42, 1.0)", "secondaryAlbedo": "rgba(184, 50, 42, 1.0)", "materialClass": "plastic", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}, "uvContract": {"status": "unwrapped", "strategy": "generated procedural coordinates", "materialId": "signred"}, "materialRegions": [{"regionId": "signred", "materialId": "signred", "profileId": "plastic.matte", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-go-xanh\\/lab-i2t/nhagoxanh/material-evidence/07-signred.png", "bbox": {"x": 285, "y": 462, "width": 10, "height": 12}, "sourceWidth": 627, "sourceHeight": 627, "loaderWarnings": [], "coverage": 0.0003}}]};
  node_sign_text_15.add(mesh_sign_text_15);
  meshes["sign_text"] = mesh_sign_text_15;
  colliders["sign_text"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["sign_text"] ??= [];
  destructionGroups["sign_text"].push(node_sign_text_15);

  const endpoint_awning_16 = makeAttachmentEndpoint(null);
  const node_awning_16 = new THREE.Group();
  node_awning_16.name = "Corrugated tin awning__pivot";
  node_awning_16.scale.set(1, 1, 1);
  if (endpoint_awning_16) {
    node_awning_16.position.copy(endpoint_awning_16.start);
    node_awning_16.rotation.set(0.3, 0.0, -0.0);
  } else {
    node_awning_16.position.set(0.0, -2.7999999999999994, 5.3);
    node_awning_16.rotation.set(0.3, 0.0, -0.0);
  }
  node_awning_16.userData.sculptComponent = {"id": "awning", "name": "Corrugated tin awning", "level": "meso", "role": "body", "importance": 0.8, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shell", "attachment": null, "dimensions": {"width": 4.1, "height": 0.05, "depth": 1.0, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, -2.7999999999999994, 5.3], "rotation": [0.3, 0.0, -0.0], "scale": [4.1, 0.05, 1.0]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "awning", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "tin"}}, "material": "tin", "materialLayers": ["tin"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "tin-ribs", "kind": "ridge", "description": "corrugation ribs"}], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(154, 122, 98, 1.0)", "secondaryAlbedo": "rgba(154, 122, 98, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}, "uvContract": {"status": "unwrapped", "strategy": "generated procedural coordinates", "materialId": "tin"}, "materialRegions": [{"regionId": "tin", "materialId": "tin", "profileId": "metal.steel-brushed", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-go-xanh\\/lab-i2t/nhagoxanh/material-evidence/05-tin.png", "bbox": {"x": 230, "y": 420, "width": 150, "height": 20}, "sourceWidth": 627, "sourceHeight": 627, "loaderWarnings": [], "coverage": 0.0076}}]};
  node_awning_16.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "awning", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "tin"}};
  (nodes["shell"] ?? root).add(node_awning_16);
  nodes["awning"] = node_awning_16;
  const mesh_awning_16Geometry = endpoint_awning_16
    ? new THREE.CylinderGeometry(endpoint_awning_16.endRadius, endpoint_awning_16.baseRadius, endpoint_awning_16.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_awning_16) {
    mesh_awning_16Geometry.scale(4.1, 0.05, 1.0);
  }
  const mesh_awning_16 = new THREE.Mesh(
    mesh_awning_16Geometry,
    materialMap["tin"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_awning_16.name = "Corrugated tin awning";
  if (endpoint_awning_16) {
    mesh_awning_16.position.copy(endpoint_awning_16.midpoint);
    mesh_awning_16.quaternion.copy(endpoint_awning_16.quaternion);
  }
  mesh_awning_16.castShadow = options.castShadow ?? true;
  mesh_awning_16.receiveShadow = options.receiveShadow ?? true;
  mesh_awning_16.userData.sculptComponent = {"id": "awning", "name": "Corrugated tin awning", "level": "meso", "role": "body", "importance": 0.8, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shell", "attachment": null, "dimensions": {"width": 4.1, "height": 0.05, "depth": 1.0, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, -2.7999999999999994, 5.3], "rotation": [0.3, 0.0, -0.0], "scale": [4.1, 0.05, 1.0]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "awning", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "tin"}}, "material": "tin", "materialLayers": ["tin"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "tin-ribs", "kind": "ridge", "description": "corrugation ribs"}], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(154, 122, 98, 1.0)", "secondaryAlbedo": "rgba(154, 122, 98, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}, "uvContract": {"status": "unwrapped", "strategy": "generated procedural coordinates", "materialId": "tin"}, "materialRegions": [{"regionId": "tin", "materialId": "tin", "profileId": "metal.steel-brushed", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-go-xanh\\/lab-i2t/nhagoxanh/material-evidence/05-tin.png", "bbox": {"x": 230, "y": 420, "width": 150, "height": 20}, "sourceWidth": 627, "sourceHeight": 627, "loaderWarnings": [], "coverage": 0.0076}}]};
  node_awning_16.add(mesh_awning_16);
  meshes["awning"] = mesh_awning_16;
  colliders["awning"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["awning"] ??= [];
  destructionGroups["awning"].push(node_awning_16);

  const endpoint_bracket_0_17 = makeAttachmentEndpoint(null);
  const node_bracket_0_17 = new THREE.Group();
  node_bracket_0_17.name = "Wood awning bracket__pivot";
  node_bracket_0_17.scale.set(1, 1, 1);
  if (endpoint_bracket_0_17) {
    node_bracket_0_17.position.copy(endpoint_bracket_0_17.start);
    node_bracket_0_17.rotation.set(0.3999999999999999, 0.0, -0.0);
  } else {
    node_bracket_0_17.position.set(-1.6, -0.34914378152702913, 0.055665247875188575);
    node_bracket_0_17.rotation.set(0.3999999999999999, 0.0, -0.0);
  }
  node_bracket_0_17.userData.sculptComponent = {"id": "bracket_0", "name": "Wood awning bracket", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "awning", "attachment": null, "dimensions": {"width": 0.06, "height": 0.6, "depth": 0.06, "units": "m", "confidence": 0.8}, "transform": {"position": [-1.6, -0.34914378152702913, 0.055665247875188575], "rotation": [0.3999999999999999, 0.0, -0.0], "scale": [0.06, 0.6, 0.06]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "bracket_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wood"}}, "material": "wood", "materialLayers": ["wood"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "f-bracket_0", "kind": "contour", "description": "wood awning bracket outline"}], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(138, 90, 52, 1.0)", "secondaryAlbedo": "rgba(138, 90, 52, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_bracket_0_17.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "bracket_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wood"}};
  (nodes["awning"] ?? root).add(node_bracket_0_17);
  nodes["bracket_0"] = node_bracket_0_17;
  const mesh_bracket_0_17Geometry = endpoint_bracket_0_17
    ? new THREE.CylinderGeometry(endpoint_bracket_0_17.endRadius, endpoint_bracket_0_17.baseRadius, endpoint_bracket_0_17.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_bracket_0_17) {
    mesh_bracket_0_17Geometry.scale(0.06, 0.6, 0.06);
  }
  const mesh_bracket_0_17 = new THREE.Mesh(
    mesh_bracket_0_17Geometry,
    materialMap["wood"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_bracket_0_17.name = "Wood awning bracket";
  if (endpoint_bracket_0_17) {
    mesh_bracket_0_17.position.copy(endpoint_bracket_0_17.midpoint);
    mesh_bracket_0_17.quaternion.copy(endpoint_bracket_0_17.quaternion);
  }
  mesh_bracket_0_17.castShadow = options.castShadow ?? true;
  mesh_bracket_0_17.receiveShadow = options.receiveShadow ?? true;
  mesh_bracket_0_17.userData.sculptComponent = {"id": "bracket_0", "name": "Wood awning bracket", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "awning", "attachment": null, "dimensions": {"width": 0.06, "height": 0.6, "depth": 0.06, "units": "m", "confidence": 0.8}, "transform": {"position": [-1.6, -0.34914378152702913, 0.055665247875188575], "rotation": [0.3999999999999999, 0.0, -0.0], "scale": [0.06, 0.6, 0.06]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "bracket_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wood"}}, "material": "wood", "materialLayers": ["wood"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "f-bracket_0", "kind": "contour", "description": "wood awning bracket outline"}], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(138, 90, 52, 1.0)", "secondaryAlbedo": "rgba(138, 90, 52, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_bracket_0_17.add(mesh_bracket_0_17);
  meshes["bracket_0"] = mesh_bracket_0_17;
  colliders["bracket_0"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["bracket_0"] ??= [];
  destructionGroups["bracket_0"].push(node_bracket_0_17);

  const endpoint_bracket_1_18 = makeAttachmentEndpoint(null);
  const node_bracket_1_18 = new THREE.Group();
  node_bracket_1_18.name = "Wood awning bracket__pivot";
  node_bracket_1_18.scale.set(1, 1, 1);
  if (endpoint_bracket_1_18) {
    node_bracket_1_18.position.copy(endpoint_bracket_1_18.start);
    node_bracket_1_18.rotation.set(0.3999999999999999, 0.0, -0.0);
  } else {
    node_bracket_1_18.position.set(1.6, -0.34914378152702913, 0.055665247875188575);
    node_bracket_1_18.rotation.set(0.3999999999999999, 0.0, -0.0);
  }
  node_bracket_1_18.userData.sculptComponent = {"id": "bracket_1", "name": "Wood awning bracket", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "awning", "attachment": null, "dimensions": {"width": 0.06, "height": 0.6, "depth": 0.06, "units": "m", "confidence": 0.8}, "transform": {"position": [1.6, -0.34914378152702913, 0.055665247875188575], "rotation": [0.3999999999999999, 0.0, -0.0], "scale": [0.06, 0.6, 0.06]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "bracket_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wood"}}, "material": "wood", "materialLayers": ["wood"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(138, 90, 52, 1.0)", "secondaryAlbedo": "rgba(138, 90, 52, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_bracket_1_18.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "bracket_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wood"}};
  (nodes["awning"] ?? root).add(node_bracket_1_18);
  nodes["bracket_1"] = node_bracket_1_18;
  const mesh_bracket_1_18Geometry = endpoint_bracket_1_18
    ? new THREE.CylinderGeometry(endpoint_bracket_1_18.endRadius, endpoint_bracket_1_18.baseRadius, endpoint_bracket_1_18.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_bracket_1_18) {
    mesh_bracket_1_18Geometry.scale(0.06, 0.6, 0.06);
  }
  const mesh_bracket_1_18 = new THREE.Mesh(
    mesh_bracket_1_18Geometry,
    materialMap["wood"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_bracket_1_18.name = "Wood awning bracket";
  if (endpoint_bracket_1_18) {
    mesh_bracket_1_18.position.copy(endpoint_bracket_1_18.midpoint);
    mesh_bracket_1_18.quaternion.copy(endpoint_bracket_1_18.quaternion);
  }
  mesh_bracket_1_18.castShadow = options.castShadow ?? true;
  mesh_bracket_1_18.receiveShadow = options.receiveShadow ?? true;
  mesh_bracket_1_18.userData.sculptComponent = {"id": "bracket_1", "name": "Wood awning bracket", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "awning", "attachment": null, "dimensions": {"width": 0.06, "height": 0.6, "depth": 0.06, "units": "m", "confidence": 0.8}, "transform": {"position": [1.6, -0.34914378152702913, 0.055665247875188575], "rotation": [0.3999999999999999, 0.0, -0.0], "scale": [0.06, 0.6, 0.06]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "bracket_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wood"}}, "material": "wood", "materialLayers": ["wood"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(138, 90, 52, 1.0)", "secondaryAlbedo": "rgba(138, 90, 52, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_bracket_1_18.add(mesh_bracket_1_18);
  meshes["bracket_1"] = mesh_bracket_1_18;
  colliders["bracket_1"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["bracket_1"] ??= [];
  destructionGroups["bracket_1"].push(node_bracket_1_18);

  const endpoint_table_0_19 = makeAttachmentEndpoint(null);
  const node_table_0_19 = new THREE.Group();
  node_table_0_19.name = "Low wooden table__pivot";
  node_table_0_19.scale.set(1, 1, 1);
  if (endpoint_table_0_19) {
    node_table_0_19.position.copy(endpoint_table_0_19.start);
    node_table_0_19.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_table_0_19.position.set(-1.0, -1.0999999999999999, 1.8);
    node_table_0_19.rotation.set(-0.0, 0.0, -0.0);
  }
  node_table_0_19.userData.sculptComponent = {"id": "table_0", "name": "Low wooden table", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shop_back", "attachment": null, "dimensions": {"width": 0.8, "height": 0.5, "depth": 0.5, "units": "m", "confidence": 0.8}, "transform": {"position": [-1.0, -1.0999999999999999, 1.8], "rotation": [-0.0, 0.0, -0.0], "scale": [0.8, 0.5, 0.5]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "table_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wood"}}, "material": "wood", "materialLayers": ["wood"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "f-table_0", "kind": "contour", "description": "low wooden table outline"}], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(138, 90, 52, 1.0)", "secondaryAlbedo": "rgba(138, 90, 52, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}, "uvContract": {"status": "unwrapped", "strategy": "generated procedural coordinates", "materialId": "wood"}, "materialRegions": [{"regionId": "wood", "materialId": "wood", "profileId": "wood.unfinished", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-go-xanh\\/lab-i2t/nhagoxanh/material-evidence/09-wood.png", "bbox": {"x": 240, "y": 545, "width": 30, "height": 10}, "sourceWidth": 627, "sourceHeight": 627, "loaderWarnings": [], "coverage": 0.0008}}]};
  node_table_0_19.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "table_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wood"}};
  (nodes["shop_back"] ?? root).add(node_table_0_19);
  nodes["table_0"] = node_table_0_19;
  const mesh_table_0_19Geometry = endpoint_table_0_19
    ? new THREE.CylinderGeometry(endpoint_table_0_19.endRadius, endpoint_table_0_19.baseRadius, endpoint_table_0_19.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_table_0_19) {
    mesh_table_0_19Geometry.scale(0.8, 0.5, 0.5);
  }
  const mesh_table_0_19 = new THREE.Mesh(
    mesh_table_0_19Geometry,
    materialMap["wood"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_table_0_19.name = "Low wooden table";
  if (endpoint_table_0_19) {
    mesh_table_0_19.position.copy(endpoint_table_0_19.midpoint);
    mesh_table_0_19.quaternion.copy(endpoint_table_0_19.quaternion);
  }
  mesh_table_0_19.castShadow = options.castShadow ?? true;
  mesh_table_0_19.receiveShadow = options.receiveShadow ?? true;
  mesh_table_0_19.userData.sculptComponent = {"id": "table_0", "name": "Low wooden table", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shop_back", "attachment": null, "dimensions": {"width": 0.8, "height": 0.5, "depth": 0.5, "units": "m", "confidence": 0.8}, "transform": {"position": [-1.0, -1.0999999999999999, 1.8], "rotation": [-0.0, 0.0, -0.0], "scale": [0.8, 0.5, 0.5]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "table_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wood"}}, "material": "wood", "materialLayers": ["wood"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "f-table_0", "kind": "contour", "description": "low wooden table outline"}], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(138, 90, 52, 1.0)", "secondaryAlbedo": "rgba(138, 90, 52, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}, "uvContract": {"status": "unwrapped", "strategy": "generated procedural coordinates", "materialId": "wood"}, "materialRegions": [{"regionId": "wood", "materialId": "wood", "profileId": "wood.unfinished", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-go-xanh\\/lab-i2t/nhagoxanh/material-evidence/09-wood.png", "bbox": {"x": 240, "y": 545, "width": 30, "height": 10}, "sourceWidth": 627, "sourceHeight": 627, "loaderWarnings": [], "coverage": 0.0008}}]};
  node_table_0_19.add(mesh_table_0_19);
  meshes["table_0"] = mesh_table_0_19;
  colliders["table_0"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["table_0"] ??= [];
  destructionGroups["table_0"].push(node_table_0_19);

  const endpoint_stool_0_0_20 = makeAttachmentEndpoint(null);
  const node_stool_0_0_20 = new THREE.Group();
  node_stool_0_0_20.name = "Red plastic stool__pivot";
  node_stool_0_0_20.scale.set(1, 1, 1);
  if (endpoint_stool_0_0_20) {
    node_stool_0_0_20.position.copy(endpoint_stool_0_0_20.start);
    node_stool_0_0_20.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_stool_0_0_20.position.set(-1.45, -1.2, 2.3);
    node_stool_0_0_20.rotation.set(-0.0, 0.0, -0.0);
  }
  node_stool_0_0_20.userData.sculptComponent = {"id": "stool_0_0", "name": "Red plastic stool", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shop_back", "attachment": null, "dimensions": {"width": 0.3, "height": 0.3, "depth": 0.3, "units": "m", "confidence": 0.8}, "transform": {"position": [-1.45, -1.2, 2.3], "rotation": [-0.0, 0.0, -0.0], "scale": [0.3, 0.3, 0.3]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "stool_0_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "stool"}}, "material": "stool", "materialLayers": ["stool"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "f-stool_0_0", "kind": "contour", "description": "red plastic stool outline"}], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.002, "normalPattern": "moulded plastic", "displacementPattern": "", "occlusionPattern": "contact shadow", "edgeWearPattern": "scuffs", "notes": "plastic surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(216, 48, 42, 1.0)", "secondaryAlbedo": "rgba(216, 48, 42, 1.0)", "materialClass": "plastic", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}, "uvContract": {"status": "unwrapped", "strategy": "generated procedural coordinates", "materialId": "stool"}, "materialRegions": [{"regionId": "stool", "materialId": "stool", "profileId": "plastic.matte", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-go-xanh\\/lab-i2t/nhagoxanh/material-evidence/10-stool.png", "bbox": {"x": 243, "y": 568, "width": 10, "height": 10}, "sourceWidth": 627, "sourceHeight": 627, "loaderWarnings": [], "coverage": 0.0003}}]};
  node_stool_0_0_20.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "stool_0_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "stool"}};
  (nodes["shop_back"] ?? root).add(node_stool_0_0_20);
  nodes["stool_0_0"] = node_stool_0_0_20;
  const mesh_stool_0_0_20Geometry = endpoint_stool_0_0_20
    ? new THREE.CylinderGeometry(endpoint_stool_0_0_20.endRadius, endpoint_stool_0_0_20.baseRadius, endpoint_stool_0_0_20.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_stool_0_0_20) {
    mesh_stool_0_0_20Geometry.scale(0.3, 0.3, 0.3);
  }
  const mesh_stool_0_0_20 = new THREE.Mesh(
    mesh_stool_0_0_20Geometry,
    materialMap["stool"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_stool_0_0_20.name = "Red plastic stool";
  if (endpoint_stool_0_0_20) {
    mesh_stool_0_0_20.position.copy(endpoint_stool_0_0_20.midpoint);
    mesh_stool_0_0_20.quaternion.copy(endpoint_stool_0_0_20.quaternion);
  }
  mesh_stool_0_0_20.castShadow = options.castShadow ?? true;
  mesh_stool_0_0_20.receiveShadow = options.receiveShadow ?? true;
  mesh_stool_0_0_20.userData.sculptComponent = {"id": "stool_0_0", "name": "Red plastic stool", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shop_back", "attachment": null, "dimensions": {"width": 0.3, "height": 0.3, "depth": 0.3, "units": "m", "confidence": 0.8}, "transform": {"position": [-1.45, -1.2, 2.3], "rotation": [-0.0, 0.0, -0.0], "scale": [0.3, 0.3, 0.3]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "stool_0_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "stool"}}, "material": "stool", "materialLayers": ["stool"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "f-stool_0_0", "kind": "contour", "description": "red plastic stool outline"}], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.002, "normalPattern": "moulded plastic", "displacementPattern": "", "occlusionPattern": "contact shadow", "edgeWearPattern": "scuffs", "notes": "plastic surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(216, 48, 42, 1.0)", "secondaryAlbedo": "rgba(216, 48, 42, 1.0)", "materialClass": "plastic", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}, "uvContract": {"status": "unwrapped", "strategy": "generated procedural coordinates", "materialId": "stool"}, "materialRegions": [{"regionId": "stool", "materialId": "stool", "profileId": "plastic.matte", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-go-xanh\\/lab-i2t/nhagoxanh/material-evidence/10-stool.png", "bbox": {"x": 243, "y": 568, "width": 10, "height": 10}, "sourceWidth": 627, "sourceHeight": 627, "loaderWarnings": [], "coverage": 0.0003}}]};
  node_stool_0_0_20.add(mesh_stool_0_0_20);
  meshes["stool_0_0"] = mesh_stool_0_0_20;
  colliders["stool_0_0"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["stool_0_0"] ??= [];
  destructionGroups["stool_0_0"].push(node_stool_0_0_20);

  const endpoint_stool_0_1_21 = makeAttachmentEndpoint(null);
  const node_stool_0_1_21 = new THREE.Group();
  node_stool_0_1_21.name = "Red plastic stool__pivot";
  node_stool_0_1_21.scale.set(1, 1, 1);
  if (endpoint_stool_0_1_21) {
    node_stool_0_1_21.position.copy(endpoint_stool_0_1_21.start);
    node_stool_0_1_21.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_stool_0_1_21.position.set(-0.55, -1.2, 2.3);
    node_stool_0_1_21.rotation.set(-0.0, 0.0, -0.0);
  }
  node_stool_0_1_21.userData.sculptComponent = {"id": "stool_0_1", "name": "Red plastic stool", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shop_back", "attachment": null, "dimensions": {"width": 0.3, "height": 0.3, "depth": 0.3, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.55, -1.2, 2.3], "rotation": [-0.0, 0.0, -0.0], "scale": [0.3, 0.3, 0.3]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "stool_0_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "stool"}}, "material": "stool", "materialLayers": ["stool"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.002, "normalPattern": "moulded plastic", "displacementPattern": "", "occlusionPattern": "contact shadow", "edgeWearPattern": "scuffs", "notes": "plastic surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(216, 48, 42, 1.0)", "secondaryAlbedo": "rgba(216, 48, 42, 1.0)", "materialClass": "plastic", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_stool_0_1_21.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "stool_0_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "stool"}};
  (nodes["shop_back"] ?? root).add(node_stool_0_1_21);
  nodes["stool_0_1"] = node_stool_0_1_21;
  const mesh_stool_0_1_21Geometry = endpoint_stool_0_1_21
    ? new THREE.CylinderGeometry(endpoint_stool_0_1_21.endRadius, endpoint_stool_0_1_21.baseRadius, endpoint_stool_0_1_21.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_stool_0_1_21) {
    mesh_stool_0_1_21Geometry.scale(0.3, 0.3, 0.3);
  }
  const mesh_stool_0_1_21 = new THREE.Mesh(
    mesh_stool_0_1_21Geometry,
    materialMap["stool"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_stool_0_1_21.name = "Red plastic stool";
  if (endpoint_stool_0_1_21) {
    mesh_stool_0_1_21.position.copy(endpoint_stool_0_1_21.midpoint);
    mesh_stool_0_1_21.quaternion.copy(endpoint_stool_0_1_21.quaternion);
  }
  mesh_stool_0_1_21.castShadow = options.castShadow ?? true;
  mesh_stool_0_1_21.receiveShadow = options.receiveShadow ?? true;
  mesh_stool_0_1_21.userData.sculptComponent = {"id": "stool_0_1", "name": "Red plastic stool", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shop_back", "attachment": null, "dimensions": {"width": 0.3, "height": 0.3, "depth": 0.3, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.55, -1.2, 2.3], "rotation": [-0.0, 0.0, -0.0], "scale": [0.3, 0.3, 0.3]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "stool_0_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "stool"}}, "material": "stool", "materialLayers": ["stool"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.002, "normalPattern": "moulded plastic", "displacementPattern": "", "occlusionPattern": "contact shadow", "edgeWearPattern": "scuffs", "notes": "plastic surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(216, 48, 42, 1.0)", "secondaryAlbedo": "rgba(216, 48, 42, 1.0)", "materialClass": "plastic", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_stool_0_1_21.add(mesh_stool_0_1_21);
  meshes["stool_0_1"] = mesh_stool_0_1_21;
  colliders["stool_0_1"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["stool_0_1"] ??= [];
  destructionGroups["stool_0_1"].push(node_stool_0_1_21);

  const endpoint_table_1_22 = makeAttachmentEndpoint(null);
  const node_table_1_22 = new THREE.Group();
  node_table_1_22.name = "Low wooden table__pivot";
  node_table_1_22.scale.set(1, 1, 1);
  if (endpoint_table_1_22) {
    node_table_1_22.position.copy(endpoint_table_1_22.start);
    node_table_1_22.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_table_1_22.position.set(0.9, -1.0999999999999999, 1.8);
    node_table_1_22.rotation.set(-0.0, 0.0, -0.0);
  }
  node_table_1_22.userData.sculptComponent = {"id": "table_1", "name": "Low wooden table", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shop_back", "attachment": null, "dimensions": {"width": 0.8, "height": 0.5, "depth": 0.5, "units": "m", "confidence": 0.8}, "transform": {"position": [0.9, -1.0999999999999999, 1.8], "rotation": [-0.0, 0.0, -0.0], "scale": [0.8, 0.5, 0.5]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "table_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wood"}}, "material": "wood", "materialLayers": ["wood"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(138, 90, 52, 1.0)", "secondaryAlbedo": "rgba(138, 90, 52, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_table_1_22.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "table_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wood"}};
  (nodes["shop_back"] ?? root).add(node_table_1_22);
  nodes["table_1"] = node_table_1_22;
  const mesh_table_1_22Geometry = endpoint_table_1_22
    ? new THREE.CylinderGeometry(endpoint_table_1_22.endRadius, endpoint_table_1_22.baseRadius, endpoint_table_1_22.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_table_1_22) {
    mesh_table_1_22Geometry.scale(0.8, 0.5, 0.5);
  }
  const mesh_table_1_22 = new THREE.Mesh(
    mesh_table_1_22Geometry,
    materialMap["wood"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_table_1_22.name = "Low wooden table";
  if (endpoint_table_1_22) {
    mesh_table_1_22.position.copy(endpoint_table_1_22.midpoint);
    mesh_table_1_22.quaternion.copy(endpoint_table_1_22.quaternion);
  }
  mesh_table_1_22.castShadow = options.castShadow ?? true;
  mesh_table_1_22.receiveShadow = options.receiveShadow ?? true;
  mesh_table_1_22.userData.sculptComponent = {"id": "table_1", "name": "Low wooden table", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shop_back", "attachment": null, "dimensions": {"width": 0.8, "height": 0.5, "depth": 0.5, "units": "m", "confidence": 0.8}, "transform": {"position": [0.9, -1.0999999999999999, 1.8], "rotation": [-0.0, 0.0, -0.0], "scale": [0.8, 0.5, 0.5]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "table_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wood"}}, "material": "wood", "materialLayers": ["wood"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(138, 90, 52, 1.0)", "secondaryAlbedo": "rgba(138, 90, 52, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_table_1_22.add(mesh_table_1_22);
  meshes["table_1"] = mesh_table_1_22;
  colliders["table_1"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["table_1"] ??= [];
  destructionGroups["table_1"].push(node_table_1_22);

  const endpoint_stool_1_0_23 = makeAttachmentEndpoint(null);
  const node_stool_1_0_23 = new THREE.Group();
  node_stool_1_0_23.name = "Red plastic stool__pivot";
  node_stool_1_0_23.scale.set(1, 1, 1);
  if (endpoint_stool_1_0_23) {
    node_stool_1_0_23.position.copy(endpoint_stool_1_0_23.start);
    node_stool_1_0_23.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_stool_1_0_23.position.set(0.45, -1.2, 2.3);
    node_stool_1_0_23.rotation.set(-0.0, 0.0, -0.0);
  }
  node_stool_1_0_23.userData.sculptComponent = {"id": "stool_1_0", "name": "Red plastic stool", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shop_back", "attachment": null, "dimensions": {"width": 0.3, "height": 0.3, "depth": 0.3, "units": "m", "confidence": 0.8}, "transform": {"position": [0.45, -1.2, 2.3], "rotation": [-0.0, 0.0, -0.0], "scale": [0.3, 0.3, 0.3]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "stool_1_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "stool"}}, "material": "stool", "materialLayers": ["stool"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.002, "normalPattern": "moulded plastic", "displacementPattern": "", "occlusionPattern": "contact shadow", "edgeWearPattern": "scuffs", "notes": "plastic surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(216, 48, 42, 1.0)", "secondaryAlbedo": "rgba(216, 48, 42, 1.0)", "materialClass": "plastic", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_stool_1_0_23.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "stool_1_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "stool"}};
  (nodes["shop_back"] ?? root).add(node_stool_1_0_23);
  nodes["stool_1_0"] = node_stool_1_0_23;
  const mesh_stool_1_0_23Geometry = endpoint_stool_1_0_23
    ? new THREE.CylinderGeometry(endpoint_stool_1_0_23.endRadius, endpoint_stool_1_0_23.baseRadius, endpoint_stool_1_0_23.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_stool_1_0_23) {
    mesh_stool_1_0_23Geometry.scale(0.3, 0.3, 0.3);
  }
  const mesh_stool_1_0_23 = new THREE.Mesh(
    mesh_stool_1_0_23Geometry,
    materialMap["stool"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_stool_1_0_23.name = "Red plastic stool";
  if (endpoint_stool_1_0_23) {
    mesh_stool_1_0_23.position.copy(endpoint_stool_1_0_23.midpoint);
    mesh_stool_1_0_23.quaternion.copy(endpoint_stool_1_0_23.quaternion);
  }
  mesh_stool_1_0_23.castShadow = options.castShadow ?? true;
  mesh_stool_1_0_23.receiveShadow = options.receiveShadow ?? true;
  mesh_stool_1_0_23.userData.sculptComponent = {"id": "stool_1_0", "name": "Red plastic stool", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shop_back", "attachment": null, "dimensions": {"width": 0.3, "height": 0.3, "depth": 0.3, "units": "m", "confidence": 0.8}, "transform": {"position": [0.45, -1.2, 2.3], "rotation": [-0.0, 0.0, -0.0], "scale": [0.3, 0.3, 0.3]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "stool_1_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "stool"}}, "material": "stool", "materialLayers": ["stool"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.002, "normalPattern": "moulded plastic", "displacementPattern": "", "occlusionPattern": "contact shadow", "edgeWearPattern": "scuffs", "notes": "plastic surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(216, 48, 42, 1.0)", "secondaryAlbedo": "rgba(216, 48, 42, 1.0)", "materialClass": "plastic", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_stool_1_0_23.add(mesh_stool_1_0_23);
  meshes["stool_1_0"] = mesh_stool_1_0_23;
  colliders["stool_1_0"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["stool_1_0"] ??= [];
  destructionGroups["stool_1_0"].push(node_stool_1_0_23);

  const endpoint_stool_1_1_24 = makeAttachmentEndpoint(null);
  const node_stool_1_1_24 = new THREE.Group();
  node_stool_1_1_24.name = "Red plastic stool__pivot";
  node_stool_1_1_24.scale.set(1, 1, 1);
  if (endpoint_stool_1_1_24) {
    node_stool_1_1_24.position.copy(endpoint_stool_1_1_24.start);
    node_stool_1_1_24.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_stool_1_1_24.position.set(1.35, -1.2, 2.3);
    node_stool_1_1_24.rotation.set(-0.0, 0.0, -0.0);
  }
  node_stool_1_1_24.userData.sculptComponent = {"id": "stool_1_1", "name": "Red plastic stool", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shop_back", "attachment": null, "dimensions": {"width": 0.3, "height": 0.3, "depth": 0.3, "units": "m", "confidence": 0.8}, "transform": {"position": [1.35, -1.2, 2.3], "rotation": [-0.0, 0.0, -0.0], "scale": [0.3, 0.3, 0.3]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "stool_1_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "stool"}}, "material": "stool", "materialLayers": ["stool"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.002, "normalPattern": "moulded plastic", "displacementPattern": "", "occlusionPattern": "contact shadow", "edgeWearPattern": "scuffs", "notes": "plastic surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(216, 48, 42, 1.0)", "secondaryAlbedo": "rgba(216, 48, 42, 1.0)", "materialClass": "plastic", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_stool_1_1_24.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "stool_1_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "stool"}};
  (nodes["shop_back"] ?? root).add(node_stool_1_1_24);
  nodes["stool_1_1"] = node_stool_1_1_24;
  const mesh_stool_1_1_24Geometry = endpoint_stool_1_1_24
    ? new THREE.CylinderGeometry(endpoint_stool_1_1_24.endRadius, endpoint_stool_1_1_24.baseRadius, endpoint_stool_1_1_24.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_stool_1_1_24) {
    mesh_stool_1_1_24Geometry.scale(0.3, 0.3, 0.3);
  }
  const mesh_stool_1_1_24 = new THREE.Mesh(
    mesh_stool_1_1_24Geometry,
    materialMap["stool"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_stool_1_1_24.name = "Red plastic stool";
  if (endpoint_stool_1_1_24) {
    mesh_stool_1_1_24.position.copy(endpoint_stool_1_1_24.midpoint);
    mesh_stool_1_1_24.quaternion.copy(endpoint_stool_1_1_24.quaternion);
  }
  mesh_stool_1_1_24.castShadow = options.castShadow ?? true;
  mesh_stool_1_1_24.receiveShadow = options.receiveShadow ?? true;
  mesh_stool_1_1_24.userData.sculptComponent = {"id": "stool_1_1", "name": "Red plastic stool", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shop_back", "attachment": null, "dimensions": {"width": 0.3, "height": 0.3, "depth": 0.3, "units": "m", "confidence": 0.8}, "transform": {"position": [1.35, -1.2, 2.3], "rotation": [-0.0, 0.0, -0.0], "scale": [0.3, 0.3, 0.3]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "stool_1_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "stool"}}, "material": "stool", "materialLayers": ["stool"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.002, "normalPattern": "moulded plastic", "displacementPattern": "", "occlusionPattern": "contact shadow", "edgeWearPattern": "scuffs", "notes": "plastic surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(216, 48, 42, 1.0)", "secondaryAlbedo": "rgba(216, 48, 42, 1.0)", "materialClass": "plastic", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_stool_1_1_24.add(mesh_stool_1_1_24);
  meshes["stool_1_1"] = mesh_stool_1_1_24;
  colliders["stool_1_1"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["stool_1_1"] ??= [];
  destructionGroups["stool_1_1"].push(node_stool_1_1_24);

  const attachment_pot_big_25 = {"parentId": "shop_back", "parentSocket": "shop_back-surface", "localStart": [-0.2, -0.5999999999999999, 0.7999999999999998], "localEnd": [-0.2, -0.09999999999999987, 0.7999999999999998], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.225, "endRadius": 0.225, "evidenceRefs": ["full-object"]};
  const endpoint_pot_big_25 = makeAttachmentEndpoint(attachment_pot_big_25);
  const node_pot_big_25 = new THREE.Group();
  node_pot_big_25.name = "Steel broth pot__pivot";
  node_pot_big_25.scale.set(1, 1, 1);
  if (endpoint_pot_big_25) {
    node_pot_big_25.position.copy(endpoint_pot_big_25.start);
    node_pot_big_25.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_pot_big_25.position.set(-0.2, -0.34999999999999987, 0.7999999999999998);
    node_pot_big_25.rotation.set(0.0, 0.0, 0.0);
  }
  node_pot_big_25.userData.sculptComponent = {"id": "pot_big", "name": "Steel broth pot", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shop_back", "attachment": {"parentId": "shop_back", "parentSocket": "shop_back-surface", "localStart": [-0.2, -0.5999999999999999, 0.7999999999999998], "localEnd": [-0.2, -0.09999999999999987, 0.7999999999999998], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.225, "endRadius": 0.225, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.45, "height": 0.5, "depth": 0.45, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.2, -0.34999999999999987, 0.7999999999999998], "rotation": [0, 0, 0], "scale": [0.45, 0.5, 0.45]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "pot_big", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "steel"}}, "material": "steel", "materialLayers": ["steel"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "f-pot_big", "kind": "contour", "description": "steel broth pot outline"}], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(185, 188, 190, 1.0)", "secondaryAlbedo": "rgba(185, 188, 190, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_pot_big_25.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "pot_big", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "steel"}};
  (nodes["shop_back"] ?? root).add(node_pot_big_25);
  nodes["pot_big"] = node_pot_big_25;
  const mesh_pot_big_25Geometry = endpoint_pot_big_25
    ? new THREE.CylinderGeometry(endpoint_pot_big_25.endRadius, endpoint_pot_big_25.baseRadius, endpoint_pot_big_25.length, 16, 6)
    : new THREE.CylinderGeometry(0.5, 0.5, 1, 24, 8);
  if (!endpoint_pot_big_25) {
    mesh_pot_big_25Geometry.scale(0.45, 0.5, 0.45);
  }
  const mesh_pot_big_25 = new THREE.Mesh(
    mesh_pot_big_25Geometry,
    materialMap["steel"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_pot_big_25.name = "Steel broth pot";
  if (endpoint_pot_big_25) {
    mesh_pot_big_25.position.copy(endpoint_pot_big_25.midpoint);
    mesh_pot_big_25.quaternion.copy(endpoint_pot_big_25.quaternion);
  }
  mesh_pot_big_25.castShadow = options.castShadow ?? true;
  mesh_pot_big_25.receiveShadow = options.receiveShadow ?? true;
  mesh_pot_big_25.userData.sculptComponent = {"id": "pot_big", "name": "Steel broth pot", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shop_back", "attachment": {"parentId": "shop_back", "parentSocket": "shop_back-surface", "localStart": [-0.2, -0.5999999999999999, 0.7999999999999998], "localEnd": [-0.2, -0.09999999999999987, 0.7999999999999998], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.225, "endRadius": 0.225, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.45, "height": 0.5, "depth": 0.45, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.2, -0.34999999999999987, 0.7999999999999998], "rotation": [0, 0, 0], "scale": [0.45, 0.5, 0.45]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "pot_big", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "steel"}}, "material": "steel", "materialLayers": ["steel"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "f-pot_big", "kind": "contour", "description": "steel broth pot outline"}], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(185, 188, 190, 1.0)", "secondaryAlbedo": "rgba(185, 188, 190, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_pot_big_25.add(mesh_pot_big_25);
  meshes["pot_big"] = mesh_pot_big_25;
  colliders["pot_big"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["pot_big"] ??= [];
  destructionGroups["pot_big"].push(node_pot_big_25);

  const endpoint_bowl_shelf_26 = makeAttachmentEndpoint(null);
  const node_bowl_shelf_26 = new THREE.Group();
  node_bowl_shelf_26.name = "Bowl shelf__pivot";
  node_bowl_shelf_26.scale.set(1, 1, 1);
  if (endpoint_bowl_shelf_26) {
    node_bowl_shelf_26.position.copy(endpoint_bowl_shelf_26.start);
    node_bowl_shelf_26.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_bowl_shelf_26.position.set(1.0, -0.25, 0.3999999999999999);
    node_bowl_shelf_26.rotation.set(-0.0, 0.0, -0.0);
  }
  node_bowl_shelf_26.userData.sculptComponent = {"id": "bowl_shelf", "name": "Bowl shelf", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shop_back", "attachment": null, "dimensions": {"width": 0.6, "height": 0.8, "depth": 0.35, "units": "m", "confidence": 0.8}, "transform": {"position": [1.0, -0.25, 0.3999999999999999], "rotation": [-0.0, 0.0, -0.0], "scale": [0.6, 0.8, 0.35]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "bowl_shelf", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "steel"}}, "material": "steel", "materialLayers": ["steel"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "f-bowl_shelf", "kind": "contour", "description": "bowl shelf outline"}], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(185, 188, 190, 1.0)", "secondaryAlbedo": "rgba(185, 188, 190, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_bowl_shelf_26.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "bowl_shelf", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "steel"}};
  (nodes["shop_back"] ?? root).add(node_bowl_shelf_26);
  nodes["bowl_shelf"] = node_bowl_shelf_26;
  const mesh_bowl_shelf_26Geometry = endpoint_bowl_shelf_26
    ? new THREE.CylinderGeometry(endpoint_bowl_shelf_26.endRadius, endpoint_bowl_shelf_26.baseRadius, endpoint_bowl_shelf_26.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_bowl_shelf_26) {
    mesh_bowl_shelf_26Geometry.scale(0.6, 0.8, 0.35);
  }
  const mesh_bowl_shelf_26 = new THREE.Mesh(
    mesh_bowl_shelf_26Geometry,
    materialMap["steel"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_bowl_shelf_26.name = "Bowl shelf";
  if (endpoint_bowl_shelf_26) {
    mesh_bowl_shelf_26.position.copy(endpoint_bowl_shelf_26.midpoint);
    mesh_bowl_shelf_26.quaternion.copy(endpoint_bowl_shelf_26.quaternion);
  }
  mesh_bowl_shelf_26.castShadow = options.castShadow ?? true;
  mesh_bowl_shelf_26.receiveShadow = options.receiveShadow ?? true;
  mesh_bowl_shelf_26.userData.sculptComponent = {"id": "bowl_shelf", "name": "Bowl shelf", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shop_back", "attachment": null, "dimensions": {"width": 0.6, "height": 0.8, "depth": 0.35, "units": "m", "confidence": 0.8}, "transform": {"position": [1.0, -0.25, 0.3999999999999999], "rotation": [-0.0, 0.0, -0.0], "scale": [0.6, 0.8, 0.35]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "bowl_shelf", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "steel"}}, "material": "steel", "materialLayers": ["steel"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "f-bowl_shelf", "kind": "contour", "description": "bowl shelf outline"}], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(185, 188, 190, 1.0)", "secondaryAlbedo": "rgba(185, 188, 190, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_bowl_shelf_26.add(mesh_bowl_shelf_26);
  meshes["bowl_shelf"] = mesh_bowl_shelf_26;
  colliders["bowl_shelf"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["bowl_shelf"] ??= [];
  destructionGroups["bowl_shelf"].push(node_bowl_shelf_26);

  const attachment_bowls_0_27 = {"parentId": "shop_back", "parentSocket": "shop_back-surface", "localStart": [0.85, 0.14000000000000018, 0.5], "localEnd": [0.85, 0.2600000000000002, 0.5], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.11, "endRadius": 0.11, "evidenceRefs": ["full-object"]};
  const endpoint_bowls_0_27 = makeAttachmentEndpoint(attachment_bowls_0_27);
  const node_bowls_0_27 = new THREE.Group();
  node_bowls_0_27.name = "Stack of bowls__pivot";
  node_bowls_0_27.scale.set(1, 1, 1);
  if (endpoint_bowls_0_27) {
    node_bowls_0_27.position.copy(endpoint_bowls_0_27.start);
    node_bowls_0_27.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_bowls_0_27.position.set(0.85, 0.20000000000000018, 0.5);
    node_bowls_0_27.rotation.set(0.0, 0.0, 0.0);
  }
  node_bowls_0_27.userData.sculptComponent = {"id": "bowls_0", "name": "Stack of bowls", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shop_back", "attachment": {"parentId": "shop_back", "parentSocket": "shop_back-surface", "localStart": [0.85, 0.14000000000000018, 0.5], "localEnd": [0.85, 0.2600000000000002, 0.5], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.11, "endRadius": 0.11, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.22, "height": 0.12, "depth": 0.22, "units": "m", "confidence": 0.8}, "transform": {"position": [0.85, 0.20000000000000018, 0.5], "rotation": [0, 0, 0], "scale": [0.22, 0.12, 0.22]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "bowls_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "bowl"}}, "material": "bowl", "materialLayers": ["bowl"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "f-bowls_0", "kind": "contour", "description": "stack of bowls outline"}], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.01, "normalPattern": "glazed tile with grout grooves", "displacementPattern": "", "occlusionPattern": "grout-line occlusion", "edgeWearPattern": "worn tile edges", "notes": "ceramic surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(242, 240, 234, 1.0)", "secondaryAlbedo": "rgba(242, 240, 234, 1.0)", "materialClass": "ceramic", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}, "uvContract": {"status": "unwrapped", "strategy": "generated procedural coordinates", "materialId": "bowl"}, "materialRegions": [{"regionId": "bowl", "materialId": "bowl", "profileId": "stone.natural", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-go-xanh\\/lab-i2t/nhagoxanh/material-evidence/12-bowl.png", "bbox": {"x": 345, "y": 515, "width": 15, "height": 10}, "sourceWidth": 627, "sourceHeight": 627, "loaderWarnings": [], "coverage": 0.0004}}]};
  node_bowls_0_27.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "bowls_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "bowl"}};
  (nodes["shop_back"] ?? root).add(node_bowls_0_27);
  nodes["bowls_0"] = node_bowls_0_27;
  const mesh_bowls_0_27Geometry = endpoint_bowls_0_27
    ? new THREE.CylinderGeometry(endpoint_bowls_0_27.endRadius, endpoint_bowls_0_27.baseRadius, endpoint_bowls_0_27.length, 16, 6)
    : new THREE.CylinderGeometry(0.5, 0.5, 1, 24, 8);
  if (!endpoint_bowls_0_27) {
    mesh_bowls_0_27Geometry.scale(0.22, 0.12, 0.22);
  }
  const mesh_bowls_0_27 = new THREE.Mesh(
    mesh_bowls_0_27Geometry,
    materialMap["bowl"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_bowls_0_27.name = "Stack of bowls";
  if (endpoint_bowls_0_27) {
    mesh_bowls_0_27.position.copy(endpoint_bowls_0_27.midpoint);
    mesh_bowls_0_27.quaternion.copy(endpoint_bowls_0_27.quaternion);
  }
  mesh_bowls_0_27.castShadow = options.castShadow ?? true;
  mesh_bowls_0_27.receiveShadow = options.receiveShadow ?? true;
  mesh_bowls_0_27.userData.sculptComponent = {"id": "bowls_0", "name": "Stack of bowls", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shop_back", "attachment": {"parentId": "shop_back", "parentSocket": "shop_back-surface", "localStart": [0.85, 0.14000000000000018, 0.5], "localEnd": [0.85, 0.2600000000000002, 0.5], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.11, "endRadius": 0.11, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.22, "height": 0.12, "depth": 0.22, "units": "m", "confidence": 0.8}, "transform": {"position": [0.85, 0.20000000000000018, 0.5], "rotation": [0, 0, 0], "scale": [0.22, 0.12, 0.22]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "bowls_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "bowl"}}, "material": "bowl", "materialLayers": ["bowl"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "f-bowls_0", "kind": "contour", "description": "stack of bowls outline"}], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.01, "normalPattern": "glazed tile with grout grooves", "displacementPattern": "", "occlusionPattern": "grout-line occlusion", "edgeWearPattern": "worn tile edges", "notes": "ceramic surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(242, 240, 234, 1.0)", "secondaryAlbedo": "rgba(242, 240, 234, 1.0)", "materialClass": "ceramic", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}, "uvContract": {"status": "unwrapped", "strategy": "generated procedural coordinates", "materialId": "bowl"}, "materialRegions": [{"regionId": "bowl", "materialId": "bowl", "profileId": "stone.natural", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-go-xanh\\/lab-i2t/nhagoxanh/material-evidence/12-bowl.png", "bbox": {"x": 345, "y": 515, "width": 15, "height": 10}, "sourceWidth": 627, "sourceHeight": 627, "loaderWarnings": [], "coverage": 0.0004}}]};
  node_bowls_0_27.add(mesh_bowls_0_27);
  meshes["bowls_0"] = mesh_bowls_0_27;
  colliders["bowls_0"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["bowls_0"] ??= [];
  destructionGroups["bowls_0"].push(node_bowls_0_27);

  const attachment_bowls_1_28 = {"parentId": "shop_back", "parentSocket": "shop_back-surface", "localStart": [1.0, 0.14000000000000018, 0.5], "localEnd": [1.0, 0.2600000000000002, 0.5], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.11, "endRadius": 0.11, "evidenceRefs": ["full-object"]};
  const endpoint_bowls_1_28 = makeAttachmentEndpoint(attachment_bowls_1_28);
  const node_bowls_1_28 = new THREE.Group();
  node_bowls_1_28.name = "Stack of bowls__pivot";
  node_bowls_1_28.scale.set(1, 1, 1);
  if (endpoint_bowls_1_28) {
    node_bowls_1_28.position.copy(endpoint_bowls_1_28.start);
    node_bowls_1_28.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_bowls_1_28.position.set(1.0, 0.20000000000000018, 0.5);
    node_bowls_1_28.rotation.set(0.0, 0.0, 0.0);
  }
  node_bowls_1_28.userData.sculptComponent = {"id": "bowls_1", "name": "Stack of bowls", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shop_back", "attachment": {"parentId": "shop_back", "parentSocket": "shop_back-surface", "localStart": [1.0, 0.14000000000000018, 0.5], "localEnd": [1.0, 0.2600000000000002, 0.5], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.11, "endRadius": 0.11, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.22, "height": 0.12, "depth": 0.22, "units": "m", "confidence": 0.8}, "transform": {"position": [1.0, 0.20000000000000018, 0.5], "rotation": [0, 0, 0], "scale": [0.22, 0.12, 0.22]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "bowls_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "bowl"}}, "material": "bowl", "materialLayers": ["bowl"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.01, "normalPattern": "glazed tile with grout grooves", "displacementPattern": "", "occlusionPattern": "grout-line occlusion", "edgeWearPattern": "worn tile edges", "notes": "ceramic surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(242, 240, 234, 1.0)", "secondaryAlbedo": "rgba(242, 240, 234, 1.0)", "materialClass": "ceramic", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_bowls_1_28.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "bowls_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "bowl"}};
  (nodes["shop_back"] ?? root).add(node_bowls_1_28);
  nodes["bowls_1"] = node_bowls_1_28;
  const mesh_bowls_1_28Geometry = endpoint_bowls_1_28
    ? new THREE.CylinderGeometry(endpoint_bowls_1_28.endRadius, endpoint_bowls_1_28.baseRadius, endpoint_bowls_1_28.length, 16, 6)
    : new THREE.CylinderGeometry(0.5, 0.5, 1, 24, 8);
  if (!endpoint_bowls_1_28) {
    mesh_bowls_1_28Geometry.scale(0.22, 0.12, 0.22);
  }
  const mesh_bowls_1_28 = new THREE.Mesh(
    mesh_bowls_1_28Geometry,
    materialMap["bowl"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_bowls_1_28.name = "Stack of bowls";
  if (endpoint_bowls_1_28) {
    mesh_bowls_1_28.position.copy(endpoint_bowls_1_28.midpoint);
    mesh_bowls_1_28.quaternion.copy(endpoint_bowls_1_28.quaternion);
  }
  mesh_bowls_1_28.castShadow = options.castShadow ?? true;
  mesh_bowls_1_28.receiveShadow = options.receiveShadow ?? true;
  mesh_bowls_1_28.userData.sculptComponent = {"id": "bowls_1", "name": "Stack of bowls", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shop_back", "attachment": {"parentId": "shop_back", "parentSocket": "shop_back-surface", "localStart": [1.0, 0.14000000000000018, 0.5], "localEnd": [1.0, 0.2600000000000002, 0.5], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.11, "endRadius": 0.11, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.22, "height": 0.12, "depth": 0.22, "units": "m", "confidence": 0.8}, "transform": {"position": [1.0, 0.20000000000000018, 0.5], "rotation": [0, 0, 0], "scale": [0.22, 0.12, 0.22]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "bowls_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "bowl"}}, "material": "bowl", "materialLayers": ["bowl"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.01, "normalPattern": "glazed tile with grout grooves", "displacementPattern": "", "occlusionPattern": "grout-line occlusion", "edgeWearPattern": "worn tile edges", "notes": "ceramic surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(242, 240, 234, 1.0)", "secondaryAlbedo": "rgba(242, 240, 234, 1.0)", "materialClass": "ceramic", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_bowls_1_28.add(mesh_bowls_1_28);
  meshes["bowls_1"] = mesh_bowls_1_28;
  colliders["bowls_1"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["bowls_1"] ??= [];
  destructionGroups["bowls_1"].push(node_bowls_1_28);

  const attachment_bowls_2_29 = {"parentId": "shop_back", "parentSocket": "shop_back-surface", "localStart": [1.15, 0.14000000000000018, 0.5], "localEnd": [1.15, 0.2600000000000002, 0.5], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.11, "endRadius": 0.11, "evidenceRefs": ["full-object"]};
  const endpoint_bowls_2_29 = makeAttachmentEndpoint(attachment_bowls_2_29);
  const node_bowls_2_29 = new THREE.Group();
  node_bowls_2_29.name = "Stack of bowls__pivot";
  node_bowls_2_29.scale.set(1, 1, 1);
  if (endpoint_bowls_2_29) {
    node_bowls_2_29.position.copy(endpoint_bowls_2_29.start);
    node_bowls_2_29.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_bowls_2_29.position.set(1.15, 0.20000000000000018, 0.5);
    node_bowls_2_29.rotation.set(0.0, 0.0, 0.0);
  }
  node_bowls_2_29.userData.sculptComponent = {"id": "bowls_2", "name": "Stack of bowls", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shop_back", "attachment": {"parentId": "shop_back", "parentSocket": "shop_back-surface", "localStart": [1.15, 0.14000000000000018, 0.5], "localEnd": [1.15, 0.2600000000000002, 0.5], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.11, "endRadius": 0.11, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.22, "height": 0.12, "depth": 0.22, "units": "m", "confidence": 0.8}, "transform": {"position": [1.15, 0.20000000000000018, 0.5], "rotation": [0, 0, 0], "scale": [0.22, 0.12, 0.22]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "bowls_2", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "bowl"}}, "material": "bowl", "materialLayers": ["bowl"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.01, "normalPattern": "glazed tile with grout grooves", "displacementPattern": "", "occlusionPattern": "grout-line occlusion", "edgeWearPattern": "worn tile edges", "notes": "ceramic surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(242, 240, 234, 1.0)", "secondaryAlbedo": "rgba(242, 240, 234, 1.0)", "materialClass": "ceramic", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_bowls_2_29.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "bowls_2", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "bowl"}};
  (nodes["shop_back"] ?? root).add(node_bowls_2_29);
  nodes["bowls_2"] = node_bowls_2_29;
  const mesh_bowls_2_29Geometry = endpoint_bowls_2_29
    ? new THREE.CylinderGeometry(endpoint_bowls_2_29.endRadius, endpoint_bowls_2_29.baseRadius, endpoint_bowls_2_29.length, 16, 6)
    : new THREE.CylinderGeometry(0.5, 0.5, 1, 24, 8);
  if (!endpoint_bowls_2_29) {
    mesh_bowls_2_29Geometry.scale(0.22, 0.12, 0.22);
  }
  const mesh_bowls_2_29 = new THREE.Mesh(
    mesh_bowls_2_29Geometry,
    materialMap["bowl"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_bowls_2_29.name = "Stack of bowls";
  if (endpoint_bowls_2_29) {
    mesh_bowls_2_29.position.copy(endpoint_bowls_2_29.midpoint);
    mesh_bowls_2_29.quaternion.copy(endpoint_bowls_2_29.quaternion);
  }
  mesh_bowls_2_29.castShadow = options.castShadow ?? true;
  mesh_bowls_2_29.receiveShadow = options.receiveShadow ?? true;
  mesh_bowls_2_29.userData.sculptComponent = {"id": "bowls_2", "name": "Stack of bowls", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shop_back", "attachment": {"parentId": "shop_back", "parentSocket": "shop_back-surface", "localStart": [1.15, 0.14000000000000018, 0.5], "localEnd": [1.15, 0.2600000000000002, 0.5], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.11, "endRadius": 0.11, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.22, "height": 0.12, "depth": 0.22, "units": "m", "confidence": 0.8}, "transform": {"position": [1.15, 0.20000000000000018, 0.5], "rotation": [0, 0, 0], "scale": [0.22, 0.12, 0.22]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "bowls_2", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "bowl"}}, "material": "bowl", "materialLayers": ["bowl"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.01, "normalPattern": "glazed tile with grout grooves", "displacementPattern": "", "occlusionPattern": "grout-line occlusion", "edgeWearPattern": "worn tile edges", "notes": "ceramic surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(242, 240, 234, 1.0)", "secondaryAlbedo": "rgba(242, 240, 234, 1.0)", "materialClass": "ceramic", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_bowls_2_29.add(mesh_bowls_2_29);
  meshes["bowls_2"] = mesh_bowls_2_29;
  colliders["bowls_2"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["bowls_2"] ??= [];
  destructionGroups["bowls_2"].push(node_bowls_2_29);

  const endpoint_facade_0_30 = makeAttachmentEndpoint(null);
  const node_facade_0_30 = new THREE.Group();
  node_facade_0_30.name = "Upper floor front wall__pivot";
  node_facade_0_30.scale.set(1, 1, 1);
  if (endpoint_facade_0_30) {
    node_facade_0_30.position.copy(endpoint_facade_0_30.start);
    node_facade_0_30.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_facade_0_30.position.set(0.0, -1.4799999999999986, 4.5);
    node_facade_0_30.rotation.set(-0.0, 0.0, -0.0);
  }
  node_facade_0_30.userData.sculptComponent = {"id": "facade_0", "name": "Upper floor front wall", "level": "macro", "role": "body", "importance": 0.8, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shell", "attachment": null, "dimensions": {"width": 3.5, "height": 2.75, "depth": 0.1, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, -1.4799999999999986, 4.5], "rotation": [-0.0, 0.0, -0.0], "scale": [3.5, 2.75, 0.1]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "facade_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wall"}}, "material": "wall", "materialLayers": ["wall"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(138, 168, 106, 1.0)", "secondaryAlbedo": "rgba(167, 165, 138, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_facade_0_30.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "facade_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wall"}};
  (nodes["shell"] ?? root).add(node_facade_0_30);
  nodes["facade_0"] = node_facade_0_30;
  const mesh_facade_0_30Geometry = endpoint_facade_0_30
    ? new THREE.CylinderGeometry(endpoint_facade_0_30.endRadius, endpoint_facade_0_30.baseRadius, endpoint_facade_0_30.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_facade_0_30) {
    mesh_facade_0_30Geometry.scale(3.5, 2.75, 0.1);
  }
  const mesh_facade_0_30 = new THREE.Mesh(
    mesh_facade_0_30Geometry,
    materialMap["wall"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_facade_0_30.name = "Upper floor front wall";
  if (endpoint_facade_0_30) {
    mesh_facade_0_30.position.copy(endpoint_facade_0_30.midpoint);
    mesh_facade_0_30.quaternion.copy(endpoint_facade_0_30.quaternion);
  }
  mesh_facade_0_30.castShadow = options.castShadow ?? true;
  mesh_facade_0_30.receiveShadow = options.receiveShadow ?? true;
  mesh_facade_0_30.userData.sculptComponent = {"id": "facade_0", "name": "Upper floor front wall", "level": "macro", "role": "body", "importance": 0.8, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shell", "attachment": null, "dimensions": {"width": 3.5, "height": 2.75, "depth": 0.1, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, -1.4799999999999986, 4.5], "rotation": [-0.0, 0.0, -0.0], "scale": [3.5, 2.75, 0.1]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "facade_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wall"}}, "material": "wall", "materialLayers": ["wall"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(138, 168, 106, 1.0)", "secondaryAlbedo": "rgba(167, 165, 138, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_facade_0_30.add(mesh_facade_0_30);
  meshes["facade_0"] = mesh_facade_0_30;
  colliders["facade_0"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["facade_0"] ??= [];
  destructionGroups["facade_0"].push(node_facade_0_30);

  const endpoint_door_0_31 = makeAttachmentEndpoint(null);
  const node_door_0_31 = new THREE.Group();
  node_door_0_31.name = "Open louvred shutters__pivot";
  node_door_0_31.scale.set(1, 1, 1);
  if (endpoint_door_0_31) {
    node_door_0_31.position.copy(endpoint_door_0_31.start);
    node_door_0_31.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_door_0_31.position.set(0.0, -1.7499999999999991, 4.56);
    node_door_0_31.rotation.set(-0.0, 0.0, -0.0);
  }
  node_door_0_31.userData.sculptComponent = {"id": "door_0", "name": "Open louvred shutters", "level": "meso", "role": "body", "importance": 0.8, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shell", "attachment": null, "dimensions": {"width": 1.8, "height": 2.0, "depth": 0.05, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, -1.7499999999999991, 4.56], "rotation": [-0.0, 0.0, -0.0], "scale": [1.8, 2.0, 0.05]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "door_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "shutter"}}, "material": "shutter", "materialLayers": ["shutter"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "louvre-0", "kind": "ridge", "description": "horizontal louvres"}], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(122, 74, 44, 1.0)", "secondaryAlbedo": "rgba(122, 74, 44, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}, "uvContract": {"status": "unwrapped", "strategy": "generated procedural coordinates", "materialId": "shutter"}, "materialRegions": [{"regionId": "shutter", "materialId": "shutter", "profileId": "wood.unfinished", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-go-xanh\\/lab-i2t/nhagoxanh/material-evidence/03-shutter.png", "bbox": {"x": 300, "y": 130, "width": 30, "height": 40}, "sourceWidth": 627, "sourceHeight": 627, "loaderWarnings": [], "coverage": 0.0031}}]};
  node_door_0_31.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "door_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "shutter"}};
  (nodes["shell"] ?? root).add(node_door_0_31);
  nodes["door_0"] = node_door_0_31;
  const mesh_door_0_31Geometry = endpoint_door_0_31
    ? new THREE.CylinderGeometry(endpoint_door_0_31.endRadius, endpoint_door_0_31.baseRadius, endpoint_door_0_31.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_door_0_31) {
    mesh_door_0_31Geometry.scale(1.8, 2.0, 0.05);
  }
  const mesh_door_0_31 = new THREE.Mesh(
    mesh_door_0_31Geometry,
    materialMap["shutter"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_door_0_31.name = "Open louvred shutters";
  if (endpoint_door_0_31) {
    mesh_door_0_31.position.copy(endpoint_door_0_31.midpoint);
    mesh_door_0_31.quaternion.copy(endpoint_door_0_31.quaternion);
  }
  mesh_door_0_31.castShadow = options.castShadow ?? true;
  mesh_door_0_31.receiveShadow = options.receiveShadow ?? true;
  mesh_door_0_31.userData.sculptComponent = {"id": "door_0", "name": "Open louvred shutters", "level": "meso", "role": "body", "importance": 0.8, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shell", "attachment": null, "dimensions": {"width": 1.8, "height": 2.0, "depth": 0.05, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, -1.7499999999999991, 4.56], "rotation": [-0.0, 0.0, -0.0], "scale": [1.8, 2.0, 0.05]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "door_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "shutter"}}, "material": "shutter", "materialLayers": ["shutter"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "louvre-0", "kind": "ridge", "description": "horizontal louvres"}], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(122, 74, 44, 1.0)", "secondaryAlbedo": "rgba(122, 74, 44, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}, "uvContract": {"status": "unwrapped", "strategy": "generated procedural coordinates", "materialId": "shutter"}, "materialRegions": [{"regionId": "shutter", "materialId": "shutter", "profileId": "wood.unfinished", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-go-xanh\\/lab-i2t/nhagoxanh/material-evidence/03-shutter.png", "bbox": {"x": 300, "y": 130, "width": 30, "height": 40}, "sourceWidth": 627, "sourceHeight": 627, "loaderWarnings": [], "coverage": 0.0031}}]};
  node_door_0_31.add(mesh_door_0_31);
  meshes["door_0"] = mesh_door_0_31;
  colliders["door_0"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["door_0"] ??= [];
  destructionGroups["door_0"].push(node_door_0_31);

  const endpoint_dark_0_32 = makeAttachmentEndpoint(null);
  const node_dark_0_32 = new THREE.Group();
  node_dark_0_32.name = "Dark doorway gap__pivot";
  node_dark_0_32.scale.set(1, 1, 1);
  if (endpoint_dark_0_32) {
    node_dark_0_32.position.copy(endpoint_dark_0_32.start);
    node_dark_0_32.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_dark_0_32.position.set(0.3, -0.10000000000000053, 0.03999999999999998);
    node_dark_0_32.rotation.set(-0.0, 0.0, -0.0);
  }
  node_dark_0_32.userData.sculptComponent = {"id": "dark_0", "name": "Dark doorway gap", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "door_0", "attachment": null, "dimensions": {"width": 0.4, "height": 1.8, "depth": 0.02, "units": "m", "confidence": 0.8}, "transform": {"position": [0.3, -0.10000000000000053, 0.03999999999999998], "rotation": [-0.0, 0.0, -0.0], "scale": [0.4, 1.8, 0.02]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "dark_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "interior"}}, "material": "interior", "materialLayers": ["interior"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "f-dark_0", "kind": "contour", "description": "dark doorway gap outline"}], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(106, 82, 64, 1.0)", "secondaryAlbedo": "rgba(106, 82, 64, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_dark_0_32.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "dark_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "interior"}};
  (nodes["door_0"] ?? root).add(node_dark_0_32);
  nodes["dark_0"] = node_dark_0_32;
  const mesh_dark_0_32Geometry = endpoint_dark_0_32
    ? new THREE.CylinderGeometry(endpoint_dark_0_32.endRadius, endpoint_dark_0_32.baseRadius, endpoint_dark_0_32.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_dark_0_32) {
    mesh_dark_0_32Geometry.scale(0.4, 1.8, 0.02);
  }
  const mesh_dark_0_32 = new THREE.Mesh(
    mesh_dark_0_32Geometry,
    materialMap["interior"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_dark_0_32.name = "Dark doorway gap";
  if (endpoint_dark_0_32) {
    mesh_dark_0_32.position.copy(endpoint_dark_0_32.midpoint);
    mesh_dark_0_32.quaternion.copy(endpoint_dark_0_32.quaternion);
  }
  mesh_dark_0_32.castShadow = options.castShadow ?? true;
  mesh_dark_0_32.receiveShadow = options.receiveShadow ?? true;
  mesh_dark_0_32.userData.sculptComponent = {"id": "dark_0", "name": "Dark doorway gap", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "door_0", "attachment": null, "dimensions": {"width": 0.4, "height": 1.8, "depth": 0.02, "units": "m", "confidence": 0.8}, "transform": {"position": [0.3, -0.10000000000000053, 0.03999999999999998], "rotation": [-0.0, 0.0, -0.0], "scale": [0.4, 1.8, 0.02]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "dark_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "interior"}}, "material": "interior", "materialLayers": ["interior"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "f-dark_0", "kind": "contour", "description": "dark doorway gap outline"}], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(106, 82, 64, 1.0)", "secondaryAlbedo": "rgba(106, 82, 64, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_dark_0_32.add(mesh_dark_0_32);
  meshes["dark_0"] = mesh_dark_0_32;
  colliders["dark_0"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["dark_0"] ??= [];
  destructionGroups["dark_0"].push(node_dark_0_32);

  const endpoint_cage_floor_0_33 = makeAttachmentEndpoint(null);
  const node_cage_floor_0_33 = new THREE.Group();
  node_cage_floor_0_33.name = "Cage balcony floor__pivot";
  node_cage_floor_0_33.scale.set(1, 1, 1);
  if (endpoint_cage_floor_0_33) {
    node_cage_floor_0_33.position.copy(endpoint_cage_floor_0_33.start);
    node_cage_floor_0_33.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_cage_floor_0_33.position.set(0.0, -2.769999999999999, 4.8999999999999995);
    node_cage_floor_0_33.rotation.set(-0.0, 0.0, -0.0);
  }
  node_cage_floor_0_33.userData.sculptComponent = {"id": "cage_floor_0", "name": "Cage balcony floor", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shell", "attachment": null, "dimensions": {"width": 3.4, "height": 0.08, "depth": 0.7, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, -2.769999999999999, 4.8999999999999995], "rotation": [-0.0, 0.0, -0.0], "scale": [3.4, 0.08, 0.7]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "cage_floor_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "iron"}}, "material": "iron", "materialLayers": ["iron"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "f-cage_floor_0", "kind": "contour", "description": "cage balcony floor outline"}], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(74, 64, 56, 1.0)", "secondaryAlbedo": "rgba(74, 64, 56, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_cage_floor_0_33.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "cage_floor_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "iron"}};
  (nodes["shell"] ?? root).add(node_cage_floor_0_33);
  nodes["cage_floor_0"] = node_cage_floor_0_33;
  const mesh_cage_floor_0_33Geometry = endpoint_cage_floor_0_33
    ? new THREE.CylinderGeometry(endpoint_cage_floor_0_33.endRadius, endpoint_cage_floor_0_33.baseRadius, endpoint_cage_floor_0_33.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_cage_floor_0_33) {
    mesh_cage_floor_0_33Geometry.scale(3.4, 0.08, 0.7);
  }
  const mesh_cage_floor_0_33 = new THREE.Mesh(
    mesh_cage_floor_0_33Geometry,
    materialMap["iron"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_cage_floor_0_33.name = "Cage balcony floor";
  if (endpoint_cage_floor_0_33) {
    mesh_cage_floor_0_33.position.copy(endpoint_cage_floor_0_33.midpoint);
    mesh_cage_floor_0_33.quaternion.copy(endpoint_cage_floor_0_33.quaternion);
  }
  mesh_cage_floor_0_33.castShadow = options.castShadow ?? true;
  mesh_cage_floor_0_33.receiveShadow = options.receiveShadow ?? true;
  mesh_cage_floor_0_33.userData.sculptComponent = {"id": "cage_floor_0", "name": "Cage balcony floor", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shell", "attachment": null, "dimensions": {"width": 3.4, "height": 0.08, "depth": 0.7, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, -2.769999999999999, 4.8999999999999995], "rotation": [-0.0, 0.0, -0.0], "scale": [3.4, 0.08, 0.7]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "cage_floor_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "iron"}}, "material": "iron", "materialLayers": ["iron"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "f-cage_floor_0", "kind": "contour", "description": "cage balcony floor outline"}], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(74, 64, 56, 1.0)", "secondaryAlbedo": "rgba(74, 64, 56, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_cage_floor_0_33.add(mesh_cage_floor_0_33);
  meshes["cage_floor_0"] = mesh_cage_floor_0_33;
  colliders["cage_floor_0"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["cage_floor_0"] ??= [];
  destructionGroups["cage_floor_0"].push(node_cage_floor_0_33);

  const endpoint_cage_top_0_34 = makeAttachmentEndpoint(null);
  const node_cage_top_0_34 = new THREE.Group();
  node_cage_top_0_34.name = "Cage top rail__pivot";
  node_cage_top_0_34.scale.set(1, 1, 1);
  if (endpoint_cage_top_0_34) {
    node_cage_top_0_34.position.copy(endpoint_cage_top_0_34.start);
    node_cage_top_0_34.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_cage_top_0_34.position.set(0.0, 2.47, 0.0);
    node_cage_top_0_34.rotation.set(-0.0, 0.0, -0.0);
  }
  node_cage_top_0_34.userData.sculptComponent = {"id": "cage_top_0", "name": "Cage top rail", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "cage_floor_0", "attachment": null, "dimensions": {"width": 3.4, "height": 0.06, "depth": 0.7, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, 2.47, 0.0], "rotation": [-0.0, 0.0, -0.0], "scale": [3.4, 0.06, 0.7]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "cage_top_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "iron"}}, "material": "iron", "materialLayers": ["iron"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "f-cage_top_0", "kind": "contour", "description": "cage top rail outline"}], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(74, 64, 56, 1.0)", "secondaryAlbedo": "rgba(74, 64, 56, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_cage_top_0_34.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "cage_top_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "iron"}};
  (nodes["cage_floor_0"] ?? root).add(node_cage_top_0_34);
  nodes["cage_top_0"] = node_cage_top_0_34;
  const mesh_cage_top_0_34Geometry = endpoint_cage_top_0_34
    ? new THREE.CylinderGeometry(endpoint_cage_top_0_34.endRadius, endpoint_cage_top_0_34.baseRadius, endpoint_cage_top_0_34.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_cage_top_0_34) {
    mesh_cage_top_0_34Geometry.scale(3.4, 0.06, 0.7);
  }
  const mesh_cage_top_0_34 = new THREE.Mesh(
    mesh_cage_top_0_34Geometry,
    materialMap["iron"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_cage_top_0_34.name = "Cage top rail";
  if (endpoint_cage_top_0_34) {
    mesh_cage_top_0_34.position.copy(endpoint_cage_top_0_34.midpoint);
    mesh_cage_top_0_34.quaternion.copy(endpoint_cage_top_0_34.quaternion);
  }
  mesh_cage_top_0_34.castShadow = options.castShadow ?? true;
  mesh_cage_top_0_34.receiveShadow = options.receiveShadow ?? true;
  mesh_cage_top_0_34.userData.sculptComponent = {"id": "cage_top_0", "name": "Cage top rail", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "cage_floor_0", "attachment": null, "dimensions": {"width": 3.4, "height": 0.06, "depth": 0.7, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, 2.47, 0.0], "rotation": [-0.0, 0.0, -0.0], "scale": [3.4, 0.06, 0.7]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "cage_top_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "iron"}}, "material": "iron", "materialLayers": ["iron"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "f-cage_top_0", "kind": "contour", "description": "cage top rail outline"}], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(74, 64, 56, 1.0)", "secondaryAlbedo": "rgba(74, 64, 56, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_cage_top_0_34.add(mesh_cage_top_0_34);
  meshes["cage_top_0"] = mesh_cage_top_0_34;
  colliders["cage_top_0"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["cage_top_0"] ??= [];
  destructionGroups["cage_top_0"].push(node_cage_top_0_34);

  const attachment_bar_0_0_35 = {"parentId": "cage_floor_0", "parentSocket": "cage_floor_0-surface", "localStart": [-1.65, -0.004999999999999893, 0.33999999999999997], "localEnd": [-1.65, 2.4450000000000003, 0.33999999999999997], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.015, "endRadius": 0.015, "evidenceRefs": ["full-object"]};
  const endpoint_bar_0_0_35 = makeAttachmentEndpoint(attachment_bar_0_0_35);
  const node_bar_0_0_35 = new THREE.Group();
  node_bar_0_0_35.name = "Iron cage vertical bar__pivot";
  node_bar_0_0_35.scale.set(1, 1, 1);
  if (endpoint_bar_0_0_35) {
    node_bar_0_0_35.position.copy(endpoint_bar_0_0_35.start);
    node_bar_0_0_35.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_bar_0_0_35.position.set(-1.65, 1.2200000000000002, 0.33999999999999997);
    node_bar_0_0_35.rotation.set(0.0, 0.0, 0.0);
  }
  node_bar_0_0_35.userData.sculptComponent = {"id": "bar_0_0", "name": "Iron cage vertical bar", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "cage_floor_0", "attachment": {"parentId": "cage_floor_0", "parentSocket": "cage_floor_0-surface", "localStart": [-1.65, -0.004999999999999893, 0.33999999999999997], "localEnd": [-1.65, 2.4450000000000003, 0.33999999999999997], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.015, "endRadius": 0.015, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.03, "height": 2.45, "depth": 0.03, "units": "m", "confidence": 0.8}, "transform": {"position": [-1.65, 1.2200000000000002, 0.33999999999999997], "rotation": [0, 0, 0], "scale": [0.03, 2.45, 0.03]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "bar_0_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "iron"}}, "material": "iron", "materialLayers": ["iron"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "f-bar_0_0", "kind": "contour", "description": "iron cage vertical bar outline"}], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(74, 64, 56, 1.0)", "secondaryAlbedo": "rgba(74, 64, 56, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}, "uvContract": {"status": "unwrapped", "strategy": "generated procedural coordinates", "materialId": "iron"}, "materialRegions": [{"regionId": "iron", "materialId": "iron", "profileId": "metal.steel-brushed", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-go-xanh\\/lab-i2t/nhagoxanh/material-evidence/04-iron.png", "bbox": {"x": 225, "y": 130, "width": 8, "height": 60}, "sourceWidth": 627, "sourceHeight": 627, "loaderWarnings": [], "coverage": 0.0012}}]};
  node_bar_0_0_35.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "bar_0_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "iron"}};
  (nodes["cage_floor_0"] ?? root).add(node_bar_0_0_35);
  nodes["bar_0_0"] = node_bar_0_0_35;
  const mesh_bar_0_0_35Geometry = endpoint_bar_0_0_35
    ? new THREE.CylinderGeometry(endpoint_bar_0_0_35.endRadius, endpoint_bar_0_0_35.baseRadius, endpoint_bar_0_0_35.length, 16, 6)
    : new THREE.CylinderGeometry(0.5, 0.5, 1, 24, 8);
  if (!endpoint_bar_0_0_35) {
    mesh_bar_0_0_35Geometry.scale(0.03, 2.45, 0.03);
  }
  const mesh_bar_0_0_35 = new THREE.Mesh(
    mesh_bar_0_0_35Geometry,
    materialMap["iron"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_bar_0_0_35.name = "Iron cage vertical bar";
  if (endpoint_bar_0_0_35) {
    mesh_bar_0_0_35.position.copy(endpoint_bar_0_0_35.midpoint);
    mesh_bar_0_0_35.quaternion.copy(endpoint_bar_0_0_35.quaternion);
  }
  mesh_bar_0_0_35.castShadow = options.castShadow ?? true;
  mesh_bar_0_0_35.receiveShadow = options.receiveShadow ?? true;
  mesh_bar_0_0_35.userData.sculptComponent = {"id": "bar_0_0", "name": "Iron cage vertical bar", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "cage_floor_0", "attachment": {"parentId": "cage_floor_0", "parentSocket": "cage_floor_0-surface", "localStart": [-1.65, -0.004999999999999893, 0.33999999999999997], "localEnd": [-1.65, 2.4450000000000003, 0.33999999999999997], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.015, "endRadius": 0.015, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.03, "height": 2.45, "depth": 0.03, "units": "m", "confidence": 0.8}, "transform": {"position": [-1.65, 1.2200000000000002, 0.33999999999999997], "rotation": [0, 0, 0], "scale": [0.03, 2.45, 0.03]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "bar_0_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "iron"}}, "material": "iron", "materialLayers": ["iron"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "f-bar_0_0", "kind": "contour", "description": "iron cage vertical bar outline"}], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(74, 64, 56, 1.0)", "secondaryAlbedo": "rgba(74, 64, 56, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}, "uvContract": {"status": "unwrapped", "strategy": "generated procedural coordinates", "materialId": "iron"}, "materialRegions": [{"regionId": "iron", "materialId": "iron", "profileId": "metal.steel-brushed", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-go-xanh\\/lab-i2t/nhagoxanh/material-evidence/04-iron.png", "bbox": {"x": 225, "y": 130, "width": 8, "height": 60}, "sourceWidth": 627, "sourceHeight": 627, "loaderWarnings": [], "coverage": 0.0012}}]};
  node_bar_0_0_35.add(mesh_bar_0_0_35);
  meshes["bar_0_0"] = mesh_bar_0_0_35;
  colliders["bar_0_0"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["bar_0_0"] ??= [];
  destructionGroups["bar_0_0"].push(node_bar_0_0_35);

  const attachment_bar_0_1_36 = {"parentId": "cage_floor_0", "parentSocket": "cage_floor_0-surface", "localStart": [-1.4142857142857141, -0.004999999999999893, 0.33999999999999997], "localEnd": [-1.4142857142857141, 2.4450000000000003, 0.33999999999999997], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.015, "endRadius": 0.015, "evidenceRefs": ["full-object"]};
  const endpoint_bar_0_1_36 = makeAttachmentEndpoint(attachment_bar_0_1_36);
  const node_bar_0_1_36 = new THREE.Group();
  node_bar_0_1_36.name = "Iron cage vertical bar__pivot";
  node_bar_0_1_36.scale.set(1, 1, 1);
  if (endpoint_bar_0_1_36) {
    node_bar_0_1_36.position.copy(endpoint_bar_0_1_36.start);
    node_bar_0_1_36.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_bar_0_1_36.position.set(-1.4142857142857141, 1.2200000000000002, 0.33999999999999997);
    node_bar_0_1_36.rotation.set(0.0, 0.0, 0.0);
  }
  node_bar_0_1_36.userData.sculptComponent = {"id": "bar_0_1", "name": "Iron cage vertical bar", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "cage_floor_0", "attachment": {"parentId": "cage_floor_0", "parentSocket": "cage_floor_0-surface", "localStart": [-1.4142857142857141, -0.004999999999999893, 0.33999999999999997], "localEnd": [-1.4142857142857141, 2.4450000000000003, 0.33999999999999997], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.015, "endRadius": 0.015, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.03, "height": 2.45, "depth": 0.03, "units": "m", "confidence": 0.8}, "transform": {"position": [-1.4142857142857141, 1.2200000000000002, 0.33999999999999997], "rotation": [0, 0, 0], "scale": [0.03, 2.45, 0.03]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "bar_0_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "iron"}}, "material": "iron", "materialLayers": ["iron"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(74, 64, 56, 1.0)", "secondaryAlbedo": "rgba(74, 64, 56, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_bar_0_1_36.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "bar_0_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "iron"}};
  (nodes["cage_floor_0"] ?? root).add(node_bar_0_1_36);
  nodes["bar_0_1"] = node_bar_0_1_36;
  const mesh_bar_0_1_36Geometry = endpoint_bar_0_1_36
    ? new THREE.CylinderGeometry(endpoint_bar_0_1_36.endRadius, endpoint_bar_0_1_36.baseRadius, endpoint_bar_0_1_36.length, 16, 6)
    : new THREE.CylinderGeometry(0.5, 0.5, 1, 24, 8);
  if (!endpoint_bar_0_1_36) {
    mesh_bar_0_1_36Geometry.scale(0.03, 2.45, 0.03);
  }
  const mesh_bar_0_1_36 = new THREE.Mesh(
    mesh_bar_0_1_36Geometry,
    materialMap["iron"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_bar_0_1_36.name = "Iron cage vertical bar";
  if (endpoint_bar_0_1_36) {
    mesh_bar_0_1_36.position.copy(endpoint_bar_0_1_36.midpoint);
    mesh_bar_0_1_36.quaternion.copy(endpoint_bar_0_1_36.quaternion);
  }
  mesh_bar_0_1_36.castShadow = options.castShadow ?? true;
  mesh_bar_0_1_36.receiveShadow = options.receiveShadow ?? true;
  mesh_bar_0_1_36.userData.sculptComponent = {"id": "bar_0_1", "name": "Iron cage vertical bar", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "cage_floor_0", "attachment": {"parentId": "cage_floor_0", "parentSocket": "cage_floor_0-surface", "localStart": [-1.4142857142857141, -0.004999999999999893, 0.33999999999999997], "localEnd": [-1.4142857142857141, 2.4450000000000003, 0.33999999999999997], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.015, "endRadius": 0.015, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.03, "height": 2.45, "depth": 0.03, "units": "m", "confidence": 0.8}, "transform": {"position": [-1.4142857142857141, 1.2200000000000002, 0.33999999999999997], "rotation": [0, 0, 0], "scale": [0.03, 2.45, 0.03]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "bar_0_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "iron"}}, "material": "iron", "materialLayers": ["iron"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(74, 64, 56, 1.0)", "secondaryAlbedo": "rgba(74, 64, 56, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_bar_0_1_36.add(mesh_bar_0_1_36);
  meshes["bar_0_1"] = mesh_bar_0_1_36;
  colliders["bar_0_1"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["bar_0_1"] ??= [];
  destructionGroups["bar_0_1"].push(node_bar_0_1_36);

  const attachment_bar_0_2_37 = {"parentId": "cage_floor_0", "parentSocket": "cage_floor_0-surface", "localStart": [-1.1785714285714284, -0.004999999999999893, 0.33999999999999997], "localEnd": [-1.1785714285714284, 2.4450000000000003, 0.33999999999999997], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.015, "endRadius": 0.015, "evidenceRefs": ["full-object"]};
  const endpoint_bar_0_2_37 = makeAttachmentEndpoint(attachment_bar_0_2_37);
  const node_bar_0_2_37 = new THREE.Group();
  node_bar_0_2_37.name = "Iron cage vertical bar__pivot";
  node_bar_0_2_37.scale.set(1, 1, 1);
  if (endpoint_bar_0_2_37) {
    node_bar_0_2_37.position.copy(endpoint_bar_0_2_37.start);
    node_bar_0_2_37.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_bar_0_2_37.position.set(-1.1785714285714284, 1.2200000000000002, 0.33999999999999997);
    node_bar_0_2_37.rotation.set(0.0, 0.0, 0.0);
  }
  node_bar_0_2_37.userData.sculptComponent = {"id": "bar_0_2", "name": "Iron cage vertical bar", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "cage_floor_0", "attachment": {"parentId": "cage_floor_0", "parentSocket": "cage_floor_0-surface", "localStart": [-1.1785714285714284, -0.004999999999999893, 0.33999999999999997], "localEnd": [-1.1785714285714284, 2.4450000000000003, 0.33999999999999997], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.015, "endRadius": 0.015, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.03, "height": 2.45, "depth": 0.03, "units": "m", "confidence": 0.8}, "transform": {"position": [-1.1785714285714284, 1.2200000000000002, 0.33999999999999997], "rotation": [0, 0, 0], "scale": [0.03, 2.45, 0.03]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "bar_0_2", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "iron"}}, "material": "iron", "materialLayers": ["iron"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(74, 64, 56, 1.0)", "secondaryAlbedo": "rgba(74, 64, 56, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_bar_0_2_37.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "bar_0_2", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "iron"}};
  (nodes["cage_floor_0"] ?? root).add(node_bar_0_2_37);
  nodes["bar_0_2"] = node_bar_0_2_37;
  const mesh_bar_0_2_37Geometry = endpoint_bar_0_2_37
    ? new THREE.CylinderGeometry(endpoint_bar_0_2_37.endRadius, endpoint_bar_0_2_37.baseRadius, endpoint_bar_0_2_37.length, 16, 6)
    : new THREE.CylinderGeometry(0.5, 0.5, 1, 24, 8);
  if (!endpoint_bar_0_2_37) {
    mesh_bar_0_2_37Geometry.scale(0.03, 2.45, 0.03);
  }
  const mesh_bar_0_2_37 = new THREE.Mesh(
    mesh_bar_0_2_37Geometry,
    materialMap["iron"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_bar_0_2_37.name = "Iron cage vertical bar";
  if (endpoint_bar_0_2_37) {
    mesh_bar_0_2_37.position.copy(endpoint_bar_0_2_37.midpoint);
    mesh_bar_0_2_37.quaternion.copy(endpoint_bar_0_2_37.quaternion);
  }
  mesh_bar_0_2_37.castShadow = options.castShadow ?? true;
  mesh_bar_0_2_37.receiveShadow = options.receiveShadow ?? true;
  mesh_bar_0_2_37.userData.sculptComponent = {"id": "bar_0_2", "name": "Iron cage vertical bar", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "cage_floor_0", "attachment": {"parentId": "cage_floor_0", "parentSocket": "cage_floor_0-surface", "localStart": [-1.1785714285714284, -0.004999999999999893, 0.33999999999999997], "localEnd": [-1.1785714285714284, 2.4450000000000003, 0.33999999999999997], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.015, "endRadius": 0.015, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.03, "height": 2.45, "depth": 0.03, "units": "m", "confidence": 0.8}, "transform": {"position": [-1.1785714285714284, 1.2200000000000002, 0.33999999999999997], "rotation": [0, 0, 0], "scale": [0.03, 2.45, 0.03]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "bar_0_2", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "iron"}}, "material": "iron", "materialLayers": ["iron"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(74, 64, 56, 1.0)", "secondaryAlbedo": "rgba(74, 64, 56, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_bar_0_2_37.add(mesh_bar_0_2_37);
  meshes["bar_0_2"] = mesh_bar_0_2_37;
  colliders["bar_0_2"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["bar_0_2"] ??= [];
  destructionGroups["bar_0_2"].push(node_bar_0_2_37);

  const attachment_bar_0_3_38 = {"parentId": "cage_floor_0", "parentSocket": "cage_floor_0-surface", "localStart": [-0.9428571428571428, -0.004999999999999893, 0.33999999999999997], "localEnd": [-0.9428571428571428, 2.4450000000000003, 0.33999999999999997], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.015, "endRadius": 0.015, "evidenceRefs": ["full-object"]};
  const endpoint_bar_0_3_38 = makeAttachmentEndpoint(attachment_bar_0_3_38);
  const node_bar_0_3_38 = new THREE.Group();
  node_bar_0_3_38.name = "Iron cage vertical bar__pivot";
  node_bar_0_3_38.scale.set(1, 1, 1);
  if (endpoint_bar_0_3_38) {
    node_bar_0_3_38.position.copy(endpoint_bar_0_3_38.start);
    node_bar_0_3_38.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_bar_0_3_38.position.set(-0.9428571428571428, 1.2200000000000002, 0.33999999999999997);
    node_bar_0_3_38.rotation.set(0.0, 0.0, 0.0);
  }
  node_bar_0_3_38.userData.sculptComponent = {"id": "bar_0_3", "name": "Iron cage vertical bar", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "cage_floor_0", "attachment": {"parentId": "cage_floor_0", "parentSocket": "cage_floor_0-surface", "localStart": [-0.9428571428571428, -0.004999999999999893, 0.33999999999999997], "localEnd": [-0.9428571428571428, 2.4450000000000003, 0.33999999999999997], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.015, "endRadius": 0.015, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.03, "height": 2.45, "depth": 0.03, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.9428571428571428, 1.2200000000000002, 0.33999999999999997], "rotation": [0, 0, 0], "scale": [0.03, 2.45, 0.03]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "bar_0_3", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "iron"}}, "material": "iron", "materialLayers": ["iron"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(74, 64, 56, 1.0)", "secondaryAlbedo": "rgba(74, 64, 56, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_bar_0_3_38.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "bar_0_3", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "iron"}};
  (nodes["cage_floor_0"] ?? root).add(node_bar_0_3_38);
  nodes["bar_0_3"] = node_bar_0_3_38;
  const mesh_bar_0_3_38Geometry = endpoint_bar_0_3_38
    ? new THREE.CylinderGeometry(endpoint_bar_0_3_38.endRadius, endpoint_bar_0_3_38.baseRadius, endpoint_bar_0_3_38.length, 16, 6)
    : new THREE.CylinderGeometry(0.5, 0.5, 1, 24, 8);
  if (!endpoint_bar_0_3_38) {
    mesh_bar_0_3_38Geometry.scale(0.03, 2.45, 0.03);
  }
  const mesh_bar_0_3_38 = new THREE.Mesh(
    mesh_bar_0_3_38Geometry,
    materialMap["iron"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_bar_0_3_38.name = "Iron cage vertical bar";
  if (endpoint_bar_0_3_38) {
    mesh_bar_0_3_38.position.copy(endpoint_bar_0_3_38.midpoint);
    mesh_bar_0_3_38.quaternion.copy(endpoint_bar_0_3_38.quaternion);
  }
  mesh_bar_0_3_38.castShadow = options.castShadow ?? true;
  mesh_bar_0_3_38.receiveShadow = options.receiveShadow ?? true;
  mesh_bar_0_3_38.userData.sculptComponent = {"id": "bar_0_3", "name": "Iron cage vertical bar", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "cage_floor_0", "attachment": {"parentId": "cage_floor_0", "parentSocket": "cage_floor_0-surface", "localStart": [-0.9428571428571428, -0.004999999999999893, 0.33999999999999997], "localEnd": [-0.9428571428571428, 2.4450000000000003, 0.33999999999999997], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.015, "endRadius": 0.015, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.03, "height": 2.45, "depth": 0.03, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.9428571428571428, 1.2200000000000002, 0.33999999999999997], "rotation": [0, 0, 0], "scale": [0.03, 2.45, 0.03]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "bar_0_3", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "iron"}}, "material": "iron", "materialLayers": ["iron"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(74, 64, 56, 1.0)", "secondaryAlbedo": "rgba(74, 64, 56, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_bar_0_3_38.add(mesh_bar_0_3_38);
  meshes["bar_0_3"] = mesh_bar_0_3_38;
  colliders["bar_0_3"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["bar_0_3"] ??= [];
  destructionGroups["bar_0_3"].push(node_bar_0_3_38);

  const attachment_bar_0_4_39 = {"parentId": "cage_floor_0", "parentSocket": "cage_floor_0-surface", "localStart": [-0.7071428571428571, -0.004999999999999893, 0.33999999999999997], "localEnd": [-0.7071428571428571, 2.4450000000000003, 0.33999999999999997], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.015, "endRadius": 0.015, "evidenceRefs": ["full-object"]};
  const endpoint_bar_0_4_39 = makeAttachmentEndpoint(attachment_bar_0_4_39);
  const node_bar_0_4_39 = new THREE.Group();
  node_bar_0_4_39.name = "Iron cage vertical bar__pivot";
  node_bar_0_4_39.scale.set(1, 1, 1);
  if (endpoint_bar_0_4_39) {
    node_bar_0_4_39.position.copy(endpoint_bar_0_4_39.start);
    node_bar_0_4_39.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_bar_0_4_39.position.set(-0.7071428571428571, 1.2200000000000002, 0.33999999999999997);
    node_bar_0_4_39.rotation.set(0.0, 0.0, 0.0);
  }
  node_bar_0_4_39.userData.sculptComponent = {"id": "bar_0_4", "name": "Iron cage vertical bar", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "cage_floor_0", "attachment": {"parentId": "cage_floor_0", "parentSocket": "cage_floor_0-surface", "localStart": [-0.7071428571428571, -0.004999999999999893, 0.33999999999999997], "localEnd": [-0.7071428571428571, 2.4450000000000003, 0.33999999999999997], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.015, "endRadius": 0.015, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.03, "height": 2.45, "depth": 0.03, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.7071428571428571, 1.2200000000000002, 0.33999999999999997], "rotation": [0, 0, 0], "scale": [0.03, 2.45, 0.03]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "bar_0_4", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "iron"}}, "material": "iron", "materialLayers": ["iron"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(74, 64, 56, 1.0)", "secondaryAlbedo": "rgba(74, 64, 56, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_bar_0_4_39.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "bar_0_4", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "iron"}};
  (nodes["cage_floor_0"] ?? root).add(node_bar_0_4_39);
  nodes["bar_0_4"] = node_bar_0_4_39;
  const mesh_bar_0_4_39Geometry = endpoint_bar_0_4_39
    ? new THREE.CylinderGeometry(endpoint_bar_0_4_39.endRadius, endpoint_bar_0_4_39.baseRadius, endpoint_bar_0_4_39.length, 16, 6)
    : new THREE.CylinderGeometry(0.5, 0.5, 1, 24, 8);
  if (!endpoint_bar_0_4_39) {
    mesh_bar_0_4_39Geometry.scale(0.03, 2.45, 0.03);
  }
  const mesh_bar_0_4_39 = new THREE.Mesh(
    mesh_bar_0_4_39Geometry,
    materialMap["iron"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_bar_0_4_39.name = "Iron cage vertical bar";
  if (endpoint_bar_0_4_39) {
    mesh_bar_0_4_39.position.copy(endpoint_bar_0_4_39.midpoint);
    mesh_bar_0_4_39.quaternion.copy(endpoint_bar_0_4_39.quaternion);
  }
  mesh_bar_0_4_39.castShadow = options.castShadow ?? true;
  mesh_bar_0_4_39.receiveShadow = options.receiveShadow ?? true;
  mesh_bar_0_4_39.userData.sculptComponent = {"id": "bar_0_4", "name": "Iron cage vertical bar", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "cage_floor_0", "attachment": {"parentId": "cage_floor_0", "parentSocket": "cage_floor_0-surface", "localStart": [-0.7071428571428571, -0.004999999999999893, 0.33999999999999997], "localEnd": [-0.7071428571428571, 2.4450000000000003, 0.33999999999999997], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.015, "endRadius": 0.015, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.03, "height": 2.45, "depth": 0.03, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.7071428571428571, 1.2200000000000002, 0.33999999999999997], "rotation": [0, 0, 0], "scale": [0.03, 2.45, 0.03]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "bar_0_4", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "iron"}}, "material": "iron", "materialLayers": ["iron"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(74, 64, 56, 1.0)", "secondaryAlbedo": "rgba(74, 64, 56, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_bar_0_4_39.add(mesh_bar_0_4_39);
  meshes["bar_0_4"] = mesh_bar_0_4_39;
  colliders["bar_0_4"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["bar_0_4"] ??= [];
  destructionGroups["bar_0_4"].push(node_bar_0_4_39);

  const attachment_bar_0_5_40 = {"parentId": "cage_floor_0", "parentSocket": "cage_floor_0-surface", "localStart": [-0.4714285714285713, -0.004999999999999893, 0.33999999999999997], "localEnd": [-0.4714285714285713, 2.4450000000000003, 0.33999999999999997], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.015, "endRadius": 0.015, "evidenceRefs": ["full-object"]};
  const endpoint_bar_0_5_40 = makeAttachmentEndpoint(attachment_bar_0_5_40);
  const node_bar_0_5_40 = new THREE.Group();
  node_bar_0_5_40.name = "Iron cage vertical bar__pivot";
  node_bar_0_5_40.scale.set(1, 1, 1);
  if (endpoint_bar_0_5_40) {
    node_bar_0_5_40.position.copy(endpoint_bar_0_5_40.start);
    node_bar_0_5_40.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_bar_0_5_40.position.set(-0.4714285714285713, 1.2200000000000002, 0.33999999999999997);
    node_bar_0_5_40.rotation.set(0.0, 0.0, 0.0);
  }
  node_bar_0_5_40.userData.sculptComponent = {"id": "bar_0_5", "name": "Iron cage vertical bar", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "cage_floor_0", "attachment": {"parentId": "cage_floor_0", "parentSocket": "cage_floor_0-surface", "localStart": [-0.4714285714285713, -0.004999999999999893, 0.33999999999999997], "localEnd": [-0.4714285714285713, 2.4450000000000003, 0.33999999999999997], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.015, "endRadius": 0.015, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.03, "height": 2.45, "depth": 0.03, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.4714285714285713, 1.2200000000000002, 0.33999999999999997], "rotation": [0, 0, 0], "scale": [0.03, 2.45, 0.03]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "bar_0_5", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "iron"}}, "material": "iron", "materialLayers": ["iron"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(74, 64, 56, 1.0)", "secondaryAlbedo": "rgba(74, 64, 56, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_bar_0_5_40.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "bar_0_5", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "iron"}};
  (nodes["cage_floor_0"] ?? root).add(node_bar_0_5_40);
  nodes["bar_0_5"] = node_bar_0_5_40;
  const mesh_bar_0_5_40Geometry = endpoint_bar_0_5_40
    ? new THREE.CylinderGeometry(endpoint_bar_0_5_40.endRadius, endpoint_bar_0_5_40.baseRadius, endpoint_bar_0_5_40.length, 16, 6)
    : new THREE.CylinderGeometry(0.5, 0.5, 1, 24, 8);
  if (!endpoint_bar_0_5_40) {
    mesh_bar_0_5_40Geometry.scale(0.03, 2.45, 0.03);
  }
  const mesh_bar_0_5_40 = new THREE.Mesh(
    mesh_bar_0_5_40Geometry,
    materialMap["iron"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_bar_0_5_40.name = "Iron cage vertical bar";
  if (endpoint_bar_0_5_40) {
    mesh_bar_0_5_40.position.copy(endpoint_bar_0_5_40.midpoint);
    mesh_bar_0_5_40.quaternion.copy(endpoint_bar_0_5_40.quaternion);
  }
  mesh_bar_0_5_40.castShadow = options.castShadow ?? true;
  mesh_bar_0_5_40.receiveShadow = options.receiveShadow ?? true;
  mesh_bar_0_5_40.userData.sculptComponent = {"id": "bar_0_5", "name": "Iron cage vertical bar", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "cage_floor_0", "attachment": {"parentId": "cage_floor_0", "parentSocket": "cage_floor_0-surface", "localStart": [-0.4714285714285713, -0.004999999999999893, 0.33999999999999997], "localEnd": [-0.4714285714285713, 2.4450000000000003, 0.33999999999999997], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.015, "endRadius": 0.015, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.03, "height": 2.45, "depth": 0.03, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.4714285714285713, 1.2200000000000002, 0.33999999999999997], "rotation": [0, 0, 0], "scale": [0.03, 2.45, 0.03]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "bar_0_5", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "iron"}}, "material": "iron", "materialLayers": ["iron"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(74, 64, 56, 1.0)", "secondaryAlbedo": "rgba(74, 64, 56, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_bar_0_5_40.add(mesh_bar_0_5_40);
  meshes["bar_0_5"] = mesh_bar_0_5_40;
  colliders["bar_0_5"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["bar_0_5"] ??= [];
  destructionGroups["bar_0_5"].push(node_bar_0_5_40);

  const attachment_bar_0_6_41 = {"parentId": "cage_floor_0", "parentSocket": "cage_floor_0-surface", "localStart": [-0.23571428571428577, -0.004999999999999893, 0.33999999999999997], "localEnd": [-0.23571428571428577, 2.4450000000000003, 0.33999999999999997], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.015, "endRadius": 0.015, "evidenceRefs": ["full-object"]};
  const endpoint_bar_0_6_41 = makeAttachmentEndpoint(attachment_bar_0_6_41);
  const node_bar_0_6_41 = new THREE.Group();
  node_bar_0_6_41.name = "Iron cage vertical bar__pivot";
  node_bar_0_6_41.scale.set(1, 1, 1);
  if (endpoint_bar_0_6_41) {
    node_bar_0_6_41.position.copy(endpoint_bar_0_6_41.start);
    node_bar_0_6_41.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_bar_0_6_41.position.set(-0.23571428571428577, 1.2200000000000002, 0.33999999999999997);
    node_bar_0_6_41.rotation.set(0.0, 0.0, 0.0);
  }
  node_bar_0_6_41.userData.sculptComponent = {"id": "bar_0_6", "name": "Iron cage vertical bar", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "cage_floor_0", "attachment": {"parentId": "cage_floor_0", "parentSocket": "cage_floor_0-surface", "localStart": [-0.23571428571428577, -0.004999999999999893, 0.33999999999999997], "localEnd": [-0.23571428571428577, 2.4450000000000003, 0.33999999999999997], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.015, "endRadius": 0.015, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.03, "height": 2.45, "depth": 0.03, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.23571428571428577, 1.2200000000000002, 0.33999999999999997], "rotation": [0, 0, 0], "scale": [0.03, 2.45, 0.03]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "bar_0_6", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "iron"}}, "material": "iron", "materialLayers": ["iron"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(74, 64, 56, 1.0)", "secondaryAlbedo": "rgba(74, 64, 56, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_bar_0_6_41.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "bar_0_6", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "iron"}};
  (nodes["cage_floor_0"] ?? root).add(node_bar_0_6_41);
  nodes["bar_0_6"] = node_bar_0_6_41;
  const mesh_bar_0_6_41Geometry = endpoint_bar_0_6_41
    ? new THREE.CylinderGeometry(endpoint_bar_0_6_41.endRadius, endpoint_bar_0_6_41.baseRadius, endpoint_bar_0_6_41.length, 16, 6)
    : new THREE.CylinderGeometry(0.5, 0.5, 1, 24, 8);
  if (!endpoint_bar_0_6_41) {
    mesh_bar_0_6_41Geometry.scale(0.03, 2.45, 0.03);
  }
  const mesh_bar_0_6_41 = new THREE.Mesh(
    mesh_bar_0_6_41Geometry,
    materialMap["iron"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_bar_0_6_41.name = "Iron cage vertical bar";
  if (endpoint_bar_0_6_41) {
    mesh_bar_0_6_41.position.copy(endpoint_bar_0_6_41.midpoint);
    mesh_bar_0_6_41.quaternion.copy(endpoint_bar_0_6_41.quaternion);
  }
  mesh_bar_0_6_41.castShadow = options.castShadow ?? true;
  mesh_bar_0_6_41.receiveShadow = options.receiveShadow ?? true;
  mesh_bar_0_6_41.userData.sculptComponent = {"id": "bar_0_6", "name": "Iron cage vertical bar", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "cage_floor_0", "attachment": {"parentId": "cage_floor_0", "parentSocket": "cage_floor_0-surface", "localStart": [-0.23571428571428577, -0.004999999999999893, 0.33999999999999997], "localEnd": [-0.23571428571428577, 2.4450000000000003, 0.33999999999999997], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.015, "endRadius": 0.015, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.03, "height": 2.45, "depth": 0.03, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.23571428571428577, 1.2200000000000002, 0.33999999999999997], "rotation": [0, 0, 0], "scale": [0.03, 2.45, 0.03]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "bar_0_6", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "iron"}}, "material": "iron", "materialLayers": ["iron"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(74, 64, 56, 1.0)", "secondaryAlbedo": "rgba(74, 64, 56, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_bar_0_6_41.add(mesh_bar_0_6_41);
  meshes["bar_0_6"] = mesh_bar_0_6_41;
  colliders["bar_0_6"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["bar_0_6"] ??= [];
  destructionGroups["bar_0_6"].push(node_bar_0_6_41);

  const attachment_bar_0_7_42 = {"parentId": "cage_floor_0", "parentSocket": "cage_floor_0-surface", "localStart": [0.0, -0.004999999999999893, 0.33999999999999997], "localEnd": [0.0, 2.4450000000000003, 0.33999999999999997], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.015, "endRadius": 0.015, "evidenceRefs": ["full-object"]};
  const endpoint_bar_0_7_42 = makeAttachmentEndpoint(attachment_bar_0_7_42);
  const node_bar_0_7_42 = new THREE.Group();
  node_bar_0_7_42.name = "Iron cage vertical bar__pivot";
  node_bar_0_7_42.scale.set(1, 1, 1);
  if (endpoint_bar_0_7_42) {
    node_bar_0_7_42.position.copy(endpoint_bar_0_7_42.start);
    node_bar_0_7_42.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_bar_0_7_42.position.set(0.0, 1.2200000000000002, 0.33999999999999997);
    node_bar_0_7_42.rotation.set(0.0, 0.0, 0.0);
  }
  node_bar_0_7_42.userData.sculptComponent = {"id": "bar_0_7", "name": "Iron cage vertical bar", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "cage_floor_0", "attachment": {"parentId": "cage_floor_0", "parentSocket": "cage_floor_0-surface", "localStart": [0.0, -0.004999999999999893, 0.33999999999999997], "localEnd": [0.0, 2.4450000000000003, 0.33999999999999997], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.015, "endRadius": 0.015, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.03, "height": 2.45, "depth": 0.03, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, 1.2200000000000002, 0.33999999999999997], "rotation": [0, 0, 0], "scale": [0.03, 2.45, 0.03]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "bar_0_7", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "iron"}}, "material": "iron", "materialLayers": ["iron"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(74, 64, 56, 1.0)", "secondaryAlbedo": "rgba(74, 64, 56, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_bar_0_7_42.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "bar_0_7", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "iron"}};
  (nodes["cage_floor_0"] ?? root).add(node_bar_0_7_42);
  nodes["bar_0_7"] = node_bar_0_7_42;
  const mesh_bar_0_7_42Geometry = endpoint_bar_0_7_42
    ? new THREE.CylinderGeometry(endpoint_bar_0_7_42.endRadius, endpoint_bar_0_7_42.baseRadius, endpoint_bar_0_7_42.length, 16, 6)
    : new THREE.CylinderGeometry(0.5, 0.5, 1, 24, 8);
  if (!endpoint_bar_0_7_42) {
    mesh_bar_0_7_42Geometry.scale(0.03, 2.45, 0.03);
  }
  const mesh_bar_0_7_42 = new THREE.Mesh(
    mesh_bar_0_7_42Geometry,
    materialMap["iron"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_bar_0_7_42.name = "Iron cage vertical bar";
  if (endpoint_bar_0_7_42) {
    mesh_bar_0_7_42.position.copy(endpoint_bar_0_7_42.midpoint);
    mesh_bar_0_7_42.quaternion.copy(endpoint_bar_0_7_42.quaternion);
  }
  mesh_bar_0_7_42.castShadow = options.castShadow ?? true;
  mesh_bar_0_7_42.receiveShadow = options.receiveShadow ?? true;
  mesh_bar_0_7_42.userData.sculptComponent = {"id": "bar_0_7", "name": "Iron cage vertical bar", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "cage_floor_0", "attachment": {"parentId": "cage_floor_0", "parentSocket": "cage_floor_0-surface", "localStart": [0.0, -0.004999999999999893, 0.33999999999999997], "localEnd": [0.0, 2.4450000000000003, 0.33999999999999997], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.015, "endRadius": 0.015, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.03, "height": 2.45, "depth": 0.03, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, 1.2200000000000002, 0.33999999999999997], "rotation": [0, 0, 0], "scale": [0.03, 2.45, 0.03]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "bar_0_7", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "iron"}}, "material": "iron", "materialLayers": ["iron"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(74, 64, 56, 1.0)", "secondaryAlbedo": "rgba(74, 64, 56, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_bar_0_7_42.add(mesh_bar_0_7_42);
  meshes["bar_0_7"] = mesh_bar_0_7_42;
  colliders["bar_0_7"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["bar_0_7"] ??= [];
  destructionGroups["bar_0_7"].push(node_bar_0_7_42);

  const attachment_bar_0_8_43 = {"parentId": "cage_floor_0", "parentSocket": "cage_floor_0-surface", "localStart": [0.23571428571428577, -0.004999999999999893, 0.33999999999999997], "localEnd": [0.23571428571428577, 2.4450000000000003, 0.33999999999999997], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.015, "endRadius": 0.015, "evidenceRefs": ["full-object"]};
  const endpoint_bar_0_8_43 = makeAttachmentEndpoint(attachment_bar_0_8_43);
  const node_bar_0_8_43 = new THREE.Group();
  node_bar_0_8_43.name = "Iron cage vertical bar__pivot";
  node_bar_0_8_43.scale.set(1, 1, 1);
  if (endpoint_bar_0_8_43) {
    node_bar_0_8_43.position.copy(endpoint_bar_0_8_43.start);
    node_bar_0_8_43.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_bar_0_8_43.position.set(0.23571428571428577, 1.2200000000000002, 0.33999999999999997);
    node_bar_0_8_43.rotation.set(0.0, 0.0, 0.0);
  }
  node_bar_0_8_43.userData.sculptComponent = {"id": "bar_0_8", "name": "Iron cage vertical bar", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "cage_floor_0", "attachment": {"parentId": "cage_floor_0", "parentSocket": "cage_floor_0-surface", "localStart": [0.23571428571428577, -0.004999999999999893, 0.33999999999999997], "localEnd": [0.23571428571428577, 2.4450000000000003, 0.33999999999999997], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.015, "endRadius": 0.015, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.03, "height": 2.45, "depth": 0.03, "units": "m", "confidence": 0.8}, "transform": {"position": [0.23571428571428577, 1.2200000000000002, 0.33999999999999997], "rotation": [0, 0, 0], "scale": [0.03, 2.45, 0.03]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "bar_0_8", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "iron"}}, "material": "iron", "materialLayers": ["iron"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(74, 64, 56, 1.0)", "secondaryAlbedo": "rgba(74, 64, 56, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_bar_0_8_43.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "bar_0_8", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "iron"}};
  (nodes["cage_floor_0"] ?? root).add(node_bar_0_8_43);
  nodes["bar_0_8"] = node_bar_0_8_43;
  const mesh_bar_0_8_43Geometry = endpoint_bar_0_8_43
    ? new THREE.CylinderGeometry(endpoint_bar_0_8_43.endRadius, endpoint_bar_0_8_43.baseRadius, endpoint_bar_0_8_43.length, 16, 6)
    : new THREE.CylinderGeometry(0.5, 0.5, 1, 24, 8);
  if (!endpoint_bar_0_8_43) {
    mesh_bar_0_8_43Geometry.scale(0.03, 2.45, 0.03);
  }
  const mesh_bar_0_8_43 = new THREE.Mesh(
    mesh_bar_0_8_43Geometry,
    materialMap["iron"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_bar_0_8_43.name = "Iron cage vertical bar";
  if (endpoint_bar_0_8_43) {
    mesh_bar_0_8_43.position.copy(endpoint_bar_0_8_43.midpoint);
    mesh_bar_0_8_43.quaternion.copy(endpoint_bar_0_8_43.quaternion);
  }
  mesh_bar_0_8_43.castShadow = options.castShadow ?? true;
  mesh_bar_0_8_43.receiveShadow = options.receiveShadow ?? true;
  mesh_bar_0_8_43.userData.sculptComponent = {"id": "bar_0_8", "name": "Iron cage vertical bar", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "cage_floor_0", "attachment": {"parentId": "cage_floor_0", "parentSocket": "cage_floor_0-surface", "localStart": [0.23571428571428577, -0.004999999999999893, 0.33999999999999997], "localEnd": [0.23571428571428577, 2.4450000000000003, 0.33999999999999997], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.015, "endRadius": 0.015, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.03, "height": 2.45, "depth": 0.03, "units": "m", "confidence": 0.8}, "transform": {"position": [0.23571428571428577, 1.2200000000000002, 0.33999999999999997], "rotation": [0, 0, 0], "scale": [0.03, 2.45, 0.03]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "bar_0_8", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "iron"}}, "material": "iron", "materialLayers": ["iron"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(74, 64, 56, 1.0)", "secondaryAlbedo": "rgba(74, 64, 56, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_bar_0_8_43.add(mesh_bar_0_8_43);
  meshes["bar_0_8"] = mesh_bar_0_8_43;
  colliders["bar_0_8"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["bar_0_8"] ??= [];
  destructionGroups["bar_0_8"].push(node_bar_0_8_43);

  const attachment_bar_0_9_44 = {"parentId": "cage_floor_0", "parentSocket": "cage_floor_0-surface", "localStart": [0.47142857142857153, -0.004999999999999893, 0.33999999999999997], "localEnd": [0.47142857142857153, 2.4450000000000003, 0.33999999999999997], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.015, "endRadius": 0.015, "evidenceRefs": ["full-object"]};
  const endpoint_bar_0_9_44 = makeAttachmentEndpoint(attachment_bar_0_9_44);
  const node_bar_0_9_44 = new THREE.Group();
  node_bar_0_9_44.name = "Iron cage vertical bar__pivot";
  node_bar_0_9_44.scale.set(1, 1, 1);
  if (endpoint_bar_0_9_44) {
    node_bar_0_9_44.position.copy(endpoint_bar_0_9_44.start);
    node_bar_0_9_44.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_bar_0_9_44.position.set(0.47142857142857153, 1.2200000000000002, 0.33999999999999997);
    node_bar_0_9_44.rotation.set(0.0, 0.0, 0.0);
  }
  node_bar_0_9_44.userData.sculptComponent = {"id": "bar_0_9", "name": "Iron cage vertical bar", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "cage_floor_0", "attachment": {"parentId": "cage_floor_0", "parentSocket": "cage_floor_0-surface", "localStart": [0.47142857142857153, -0.004999999999999893, 0.33999999999999997], "localEnd": [0.47142857142857153, 2.4450000000000003, 0.33999999999999997], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.015, "endRadius": 0.015, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.03, "height": 2.45, "depth": 0.03, "units": "m", "confidence": 0.8}, "transform": {"position": [0.47142857142857153, 1.2200000000000002, 0.33999999999999997], "rotation": [0, 0, 0], "scale": [0.03, 2.45, 0.03]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "bar_0_9", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "iron"}}, "material": "iron", "materialLayers": ["iron"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(74, 64, 56, 1.0)", "secondaryAlbedo": "rgba(74, 64, 56, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_bar_0_9_44.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "bar_0_9", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "iron"}};
  (nodes["cage_floor_0"] ?? root).add(node_bar_0_9_44);
  nodes["bar_0_9"] = node_bar_0_9_44;
  const mesh_bar_0_9_44Geometry = endpoint_bar_0_9_44
    ? new THREE.CylinderGeometry(endpoint_bar_0_9_44.endRadius, endpoint_bar_0_9_44.baseRadius, endpoint_bar_0_9_44.length, 16, 6)
    : new THREE.CylinderGeometry(0.5, 0.5, 1, 24, 8);
  if (!endpoint_bar_0_9_44) {
    mesh_bar_0_9_44Geometry.scale(0.03, 2.45, 0.03);
  }
  const mesh_bar_0_9_44 = new THREE.Mesh(
    mesh_bar_0_9_44Geometry,
    materialMap["iron"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_bar_0_9_44.name = "Iron cage vertical bar";
  if (endpoint_bar_0_9_44) {
    mesh_bar_0_9_44.position.copy(endpoint_bar_0_9_44.midpoint);
    mesh_bar_0_9_44.quaternion.copy(endpoint_bar_0_9_44.quaternion);
  }
  mesh_bar_0_9_44.castShadow = options.castShadow ?? true;
  mesh_bar_0_9_44.receiveShadow = options.receiveShadow ?? true;
  mesh_bar_0_9_44.userData.sculptComponent = {"id": "bar_0_9", "name": "Iron cage vertical bar", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "cage_floor_0", "attachment": {"parentId": "cage_floor_0", "parentSocket": "cage_floor_0-surface", "localStart": [0.47142857142857153, -0.004999999999999893, 0.33999999999999997], "localEnd": [0.47142857142857153, 2.4450000000000003, 0.33999999999999997], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.015, "endRadius": 0.015, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.03, "height": 2.45, "depth": 0.03, "units": "m", "confidence": 0.8}, "transform": {"position": [0.47142857142857153, 1.2200000000000002, 0.33999999999999997], "rotation": [0, 0, 0], "scale": [0.03, 2.45, 0.03]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "bar_0_9", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "iron"}}, "material": "iron", "materialLayers": ["iron"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(74, 64, 56, 1.0)", "secondaryAlbedo": "rgba(74, 64, 56, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_bar_0_9_44.add(mesh_bar_0_9_44);
  meshes["bar_0_9"] = mesh_bar_0_9_44;
  colliders["bar_0_9"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["bar_0_9"] ??= [];
  destructionGroups["bar_0_9"].push(node_bar_0_9_44);

  const attachment_bar_0_10_45 = {"parentId": "cage_floor_0", "parentSocket": "cage_floor_0-surface", "localStart": [0.7071428571428573, -0.004999999999999893, 0.33999999999999997], "localEnd": [0.7071428571428573, 2.4450000000000003, 0.33999999999999997], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.015, "endRadius": 0.015, "evidenceRefs": ["full-object"]};
  const endpoint_bar_0_10_45 = makeAttachmentEndpoint(attachment_bar_0_10_45);
  const node_bar_0_10_45 = new THREE.Group();
  node_bar_0_10_45.name = "Iron cage vertical bar__pivot";
  node_bar_0_10_45.scale.set(1, 1, 1);
  if (endpoint_bar_0_10_45) {
    node_bar_0_10_45.position.copy(endpoint_bar_0_10_45.start);
    node_bar_0_10_45.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_bar_0_10_45.position.set(0.7071428571428573, 1.2200000000000002, 0.33999999999999997);
    node_bar_0_10_45.rotation.set(0.0, 0.0, 0.0);
  }
  node_bar_0_10_45.userData.sculptComponent = {"id": "bar_0_10", "name": "Iron cage vertical bar", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "cage_floor_0", "attachment": {"parentId": "cage_floor_0", "parentSocket": "cage_floor_0-surface", "localStart": [0.7071428571428573, -0.004999999999999893, 0.33999999999999997], "localEnd": [0.7071428571428573, 2.4450000000000003, 0.33999999999999997], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.015, "endRadius": 0.015, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.03, "height": 2.45, "depth": 0.03, "units": "m", "confidence": 0.8}, "transform": {"position": [0.7071428571428573, 1.2200000000000002, 0.33999999999999997], "rotation": [0, 0, 0], "scale": [0.03, 2.45, 0.03]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "bar_0_10", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "iron"}}, "material": "iron", "materialLayers": ["iron"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(74, 64, 56, 1.0)", "secondaryAlbedo": "rgba(74, 64, 56, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_bar_0_10_45.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "bar_0_10", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "iron"}};
  (nodes["cage_floor_0"] ?? root).add(node_bar_0_10_45);
  nodes["bar_0_10"] = node_bar_0_10_45;
  const mesh_bar_0_10_45Geometry = endpoint_bar_0_10_45
    ? new THREE.CylinderGeometry(endpoint_bar_0_10_45.endRadius, endpoint_bar_0_10_45.baseRadius, endpoint_bar_0_10_45.length, 16, 6)
    : new THREE.CylinderGeometry(0.5, 0.5, 1, 24, 8);
  if (!endpoint_bar_0_10_45) {
    mesh_bar_0_10_45Geometry.scale(0.03, 2.45, 0.03);
  }
  const mesh_bar_0_10_45 = new THREE.Mesh(
    mesh_bar_0_10_45Geometry,
    materialMap["iron"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_bar_0_10_45.name = "Iron cage vertical bar";
  if (endpoint_bar_0_10_45) {
    mesh_bar_0_10_45.position.copy(endpoint_bar_0_10_45.midpoint);
    mesh_bar_0_10_45.quaternion.copy(endpoint_bar_0_10_45.quaternion);
  }
  mesh_bar_0_10_45.castShadow = options.castShadow ?? true;
  mesh_bar_0_10_45.receiveShadow = options.receiveShadow ?? true;
  mesh_bar_0_10_45.userData.sculptComponent = {"id": "bar_0_10", "name": "Iron cage vertical bar", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "cage_floor_0", "attachment": {"parentId": "cage_floor_0", "parentSocket": "cage_floor_0-surface", "localStart": [0.7071428571428573, -0.004999999999999893, 0.33999999999999997], "localEnd": [0.7071428571428573, 2.4450000000000003, 0.33999999999999997], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.015, "endRadius": 0.015, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.03, "height": 2.45, "depth": 0.03, "units": "m", "confidence": 0.8}, "transform": {"position": [0.7071428571428573, 1.2200000000000002, 0.33999999999999997], "rotation": [0, 0, 0], "scale": [0.03, 2.45, 0.03]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "bar_0_10", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "iron"}}, "material": "iron", "materialLayers": ["iron"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(74, 64, 56, 1.0)", "secondaryAlbedo": "rgba(74, 64, 56, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_bar_0_10_45.add(mesh_bar_0_10_45);
  meshes["bar_0_10"] = mesh_bar_0_10_45;
  colliders["bar_0_10"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["bar_0_10"] ??= [];
  destructionGroups["bar_0_10"].push(node_bar_0_10_45);

  const attachment_bar_0_11_46 = {"parentId": "cage_floor_0", "parentSocket": "cage_floor_0-surface", "localStart": [0.9428571428571426, -0.004999999999999893, 0.33999999999999997], "localEnd": [0.9428571428571426, 2.4450000000000003, 0.33999999999999997], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.015, "endRadius": 0.015, "evidenceRefs": ["full-object"]};
  const endpoint_bar_0_11_46 = makeAttachmentEndpoint(attachment_bar_0_11_46);
  const node_bar_0_11_46 = new THREE.Group();
  node_bar_0_11_46.name = "Iron cage vertical bar__pivot";
  node_bar_0_11_46.scale.set(1, 1, 1);
  if (endpoint_bar_0_11_46) {
    node_bar_0_11_46.position.copy(endpoint_bar_0_11_46.start);
    node_bar_0_11_46.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_bar_0_11_46.position.set(0.9428571428571426, 1.2200000000000002, 0.33999999999999997);
    node_bar_0_11_46.rotation.set(0.0, 0.0, 0.0);
  }
  node_bar_0_11_46.userData.sculptComponent = {"id": "bar_0_11", "name": "Iron cage vertical bar", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "cage_floor_0", "attachment": {"parentId": "cage_floor_0", "parentSocket": "cage_floor_0-surface", "localStart": [0.9428571428571426, -0.004999999999999893, 0.33999999999999997], "localEnd": [0.9428571428571426, 2.4450000000000003, 0.33999999999999997], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.015, "endRadius": 0.015, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.03, "height": 2.45, "depth": 0.03, "units": "m", "confidence": 0.8}, "transform": {"position": [0.9428571428571426, 1.2200000000000002, 0.33999999999999997], "rotation": [0, 0, 0], "scale": [0.03, 2.45, 0.03]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "bar_0_11", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "iron"}}, "material": "iron", "materialLayers": ["iron"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(74, 64, 56, 1.0)", "secondaryAlbedo": "rgba(74, 64, 56, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_bar_0_11_46.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "bar_0_11", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "iron"}};
  (nodes["cage_floor_0"] ?? root).add(node_bar_0_11_46);
  nodes["bar_0_11"] = node_bar_0_11_46;
  const mesh_bar_0_11_46Geometry = endpoint_bar_0_11_46
    ? new THREE.CylinderGeometry(endpoint_bar_0_11_46.endRadius, endpoint_bar_0_11_46.baseRadius, endpoint_bar_0_11_46.length, 16, 6)
    : new THREE.CylinderGeometry(0.5, 0.5, 1, 24, 8);
  if (!endpoint_bar_0_11_46) {
    mesh_bar_0_11_46Geometry.scale(0.03, 2.45, 0.03);
  }
  const mesh_bar_0_11_46 = new THREE.Mesh(
    mesh_bar_0_11_46Geometry,
    materialMap["iron"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_bar_0_11_46.name = "Iron cage vertical bar";
  if (endpoint_bar_0_11_46) {
    mesh_bar_0_11_46.position.copy(endpoint_bar_0_11_46.midpoint);
    mesh_bar_0_11_46.quaternion.copy(endpoint_bar_0_11_46.quaternion);
  }
  mesh_bar_0_11_46.castShadow = options.castShadow ?? true;
  mesh_bar_0_11_46.receiveShadow = options.receiveShadow ?? true;
  mesh_bar_0_11_46.userData.sculptComponent = {"id": "bar_0_11", "name": "Iron cage vertical bar", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "cage_floor_0", "attachment": {"parentId": "cage_floor_0", "parentSocket": "cage_floor_0-surface", "localStart": [0.9428571428571426, -0.004999999999999893, 0.33999999999999997], "localEnd": [0.9428571428571426, 2.4450000000000003, 0.33999999999999997], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.015, "endRadius": 0.015, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.03, "height": 2.45, "depth": 0.03, "units": "m", "confidence": 0.8}, "transform": {"position": [0.9428571428571426, 1.2200000000000002, 0.33999999999999997], "rotation": [0, 0, 0], "scale": [0.03, 2.45, 0.03]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "bar_0_11", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "iron"}}, "material": "iron", "materialLayers": ["iron"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(74, 64, 56, 1.0)", "secondaryAlbedo": "rgba(74, 64, 56, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_bar_0_11_46.add(mesh_bar_0_11_46);
  meshes["bar_0_11"] = mesh_bar_0_11_46;
  colliders["bar_0_11"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["bar_0_11"] ??= [];
  destructionGroups["bar_0_11"].push(node_bar_0_11_46);

  const attachment_bar_0_12_47 = {"parentId": "cage_floor_0", "parentSocket": "cage_floor_0-surface", "localStart": [1.1785714285714284, -0.004999999999999893, 0.33999999999999997], "localEnd": [1.1785714285714284, 2.4450000000000003, 0.33999999999999997], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.015, "endRadius": 0.015, "evidenceRefs": ["full-object"]};
  const endpoint_bar_0_12_47 = makeAttachmentEndpoint(attachment_bar_0_12_47);
  const node_bar_0_12_47 = new THREE.Group();
  node_bar_0_12_47.name = "Iron cage vertical bar__pivot";
  node_bar_0_12_47.scale.set(1, 1, 1);
  if (endpoint_bar_0_12_47) {
    node_bar_0_12_47.position.copy(endpoint_bar_0_12_47.start);
    node_bar_0_12_47.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_bar_0_12_47.position.set(1.1785714285714284, 1.2200000000000002, 0.33999999999999997);
    node_bar_0_12_47.rotation.set(0.0, 0.0, 0.0);
  }
  node_bar_0_12_47.userData.sculptComponent = {"id": "bar_0_12", "name": "Iron cage vertical bar", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "cage_floor_0", "attachment": {"parentId": "cage_floor_0", "parentSocket": "cage_floor_0-surface", "localStart": [1.1785714285714284, -0.004999999999999893, 0.33999999999999997], "localEnd": [1.1785714285714284, 2.4450000000000003, 0.33999999999999997], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.015, "endRadius": 0.015, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.03, "height": 2.45, "depth": 0.03, "units": "m", "confidence": 0.8}, "transform": {"position": [1.1785714285714284, 1.2200000000000002, 0.33999999999999997], "rotation": [0, 0, 0], "scale": [0.03, 2.45, 0.03]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "bar_0_12", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "iron"}}, "material": "iron", "materialLayers": ["iron"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(74, 64, 56, 1.0)", "secondaryAlbedo": "rgba(74, 64, 56, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_bar_0_12_47.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "bar_0_12", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "iron"}};
  (nodes["cage_floor_0"] ?? root).add(node_bar_0_12_47);
  nodes["bar_0_12"] = node_bar_0_12_47;
  const mesh_bar_0_12_47Geometry = endpoint_bar_0_12_47
    ? new THREE.CylinderGeometry(endpoint_bar_0_12_47.endRadius, endpoint_bar_0_12_47.baseRadius, endpoint_bar_0_12_47.length, 16, 6)
    : new THREE.CylinderGeometry(0.5, 0.5, 1, 24, 8);
  if (!endpoint_bar_0_12_47) {
    mesh_bar_0_12_47Geometry.scale(0.03, 2.45, 0.03);
  }
  const mesh_bar_0_12_47 = new THREE.Mesh(
    mesh_bar_0_12_47Geometry,
    materialMap["iron"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_bar_0_12_47.name = "Iron cage vertical bar";
  if (endpoint_bar_0_12_47) {
    mesh_bar_0_12_47.position.copy(endpoint_bar_0_12_47.midpoint);
    mesh_bar_0_12_47.quaternion.copy(endpoint_bar_0_12_47.quaternion);
  }
  mesh_bar_0_12_47.castShadow = options.castShadow ?? true;
  mesh_bar_0_12_47.receiveShadow = options.receiveShadow ?? true;
  mesh_bar_0_12_47.userData.sculptComponent = {"id": "bar_0_12", "name": "Iron cage vertical bar", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "cage_floor_0", "attachment": {"parentId": "cage_floor_0", "parentSocket": "cage_floor_0-surface", "localStart": [1.1785714285714284, -0.004999999999999893, 0.33999999999999997], "localEnd": [1.1785714285714284, 2.4450000000000003, 0.33999999999999997], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.015, "endRadius": 0.015, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.03, "height": 2.45, "depth": 0.03, "units": "m", "confidence": 0.8}, "transform": {"position": [1.1785714285714284, 1.2200000000000002, 0.33999999999999997], "rotation": [0, 0, 0], "scale": [0.03, 2.45, 0.03]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "bar_0_12", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "iron"}}, "material": "iron", "materialLayers": ["iron"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(74, 64, 56, 1.0)", "secondaryAlbedo": "rgba(74, 64, 56, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_bar_0_12_47.add(mesh_bar_0_12_47);
  meshes["bar_0_12"] = mesh_bar_0_12_47;
  colliders["bar_0_12"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["bar_0_12"] ??= [];
  destructionGroups["bar_0_12"].push(node_bar_0_12_47);

  const attachment_bar_0_13_48 = {"parentId": "cage_floor_0", "parentSocket": "cage_floor_0-surface", "localStart": [1.4142857142857141, -0.004999999999999893, 0.33999999999999997], "localEnd": [1.4142857142857141, 2.4450000000000003, 0.33999999999999997], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.015, "endRadius": 0.015, "evidenceRefs": ["full-object"]};
  const endpoint_bar_0_13_48 = makeAttachmentEndpoint(attachment_bar_0_13_48);
  const node_bar_0_13_48 = new THREE.Group();
  node_bar_0_13_48.name = "Iron cage vertical bar__pivot";
  node_bar_0_13_48.scale.set(1, 1, 1);
  if (endpoint_bar_0_13_48) {
    node_bar_0_13_48.position.copy(endpoint_bar_0_13_48.start);
    node_bar_0_13_48.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_bar_0_13_48.position.set(1.4142857142857141, 1.2200000000000002, 0.33999999999999997);
    node_bar_0_13_48.rotation.set(0.0, 0.0, 0.0);
  }
  node_bar_0_13_48.userData.sculptComponent = {"id": "bar_0_13", "name": "Iron cage vertical bar", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "cage_floor_0", "attachment": {"parentId": "cage_floor_0", "parentSocket": "cage_floor_0-surface", "localStart": [1.4142857142857141, -0.004999999999999893, 0.33999999999999997], "localEnd": [1.4142857142857141, 2.4450000000000003, 0.33999999999999997], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.015, "endRadius": 0.015, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.03, "height": 2.45, "depth": 0.03, "units": "m", "confidence": 0.8}, "transform": {"position": [1.4142857142857141, 1.2200000000000002, 0.33999999999999997], "rotation": [0, 0, 0], "scale": [0.03, 2.45, 0.03]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "bar_0_13", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "iron"}}, "material": "iron", "materialLayers": ["iron"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(74, 64, 56, 1.0)", "secondaryAlbedo": "rgba(74, 64, 56, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_bar_0_13_48.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "bar_0_13", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "iron"}};
  (nodes["cage_floor_0"] ?? root).add(node_bar_0_13_48);
  nodes["bar_0_13"] = node_bar_0_13_48;
  const mesh_bar_0_13_48Geometry = endpoint_bar_0_13_48
    ? new THREE.CylinderGeometry(endpoint_bar_0_13_48.endRadius, endpoint_bar_0_13_48.baseRadius, endpoint_bar_0_13_48.length, 16, 6)
    : new THREE.CylinderGeometry(0.5, 0.5, 1, 24, 8);
  if (!endpoint_bar_0_13_48) {
    mesh_bar_0_13_48Geometry.scale(0.03, 2.45, 0.03);
  }
  const mesh_bar_0_13_48 = new THREE.Mesh(
    mesh_bar_0_13_48Geometry,
    materialMap["iron"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_bar_0_13_48.name = "Iron cage vertical bar";
  if (endpoint_bar_0_13_48) {
    mesh_bar_0_13_48.position.copy(endpoint_bar_0_13_48.midpoint);
    mesh_bar_0_13_48.quaternion.copy(endpoint_bar_0_13_48.quaternion);
  }
  mesh_bar_0_13_48.castShadow = options.castShadow ?? true;
  mesh_bar_0_13_48.receiveShadow = options.receiveShadow ?? true;
  mesh_bar_0_13_48.userData.sculptComponent = {"id": "bar_0_13", "name": "Iron cage vertical bar", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "cage_floor_0", "attachment": {"parentId": "cage_floor_0", "parentSocket": "cage_floor_0-surface", "localStart": [1.4142857142857141, -0.004999999999999893, 0.33999999999999997], "localEnd": [1.4142857142857141, 2.4450000000000003, 0.33999999999999997], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.015, "endRadius": 0.015, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.03, "height": 2.45, "depth": 0.03, "units": "m", "confidence": 0.8}, "transform": {"position": [1.4142857142857141, 1.2200000000000002, 0.33999999999999997], "rotation": [0, 0, 0], "scale": [0.03, 2.45, 0.03]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "bar_0_13", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "iron"}}, "material": "iron", "materialLayers": ["iron"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(74, 64, 56, 1.0)", "secondaryAlbedo": "rgba(74, 64, 56, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_bar_0_13_48.add(mesh_bar_0_13_48);
  meshes["bar_0_13"] = mesh_bar_0_13_48;
  colliders["bar_0_13"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["bar_0_13"] ??= [];
  destructionGroups["bar_0_13"].push(node_bar_0_13_48);

  const attachment_bar_0_14_49 = {"parentId": "cage_floor_0", "parentSocket": "cage_floor_0-surface", "localStart": [1.65, -0.004999999999999893, 0.33999999999999997], "localEnd": [1.65, 2.4450000000000003, 0.33999999999999997], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.015, "endRadius": 0.015, "evidenceRefs": ["full-object"]};
  const endpoint_bar_0_14_49 = makeAttachmentEndpoint(attachment_bar_0_14_49);
  const node_bar_0_14_49 = new THREE.Group();
  node_bar_0_14_49.name = "Iron cage vertical bar__pivot";
  node_bar_0_14_49.scale.set(1, 1, 1);
  if (endpoint_bar_0_14_49) {
    node_bar_0_14_49.position.copy(endpoint_bar_0_14_49.start);
    node_bar_0_14_49.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_bar_0_14_49.position.set(1.65, 1.2200000000000002, 0.33999999999999997);
    node_bar_0_14_49.rotation.set(0.0, 0.0, 0.0);
  }
  node_bar_0_14_49.userData.sculptComponent = {"id": "bar_0_14", "name": "Iron cage vertical bar", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "cage_floor_0", "attachment": {"parentId": "cage_floor_0", "parentSocket": "cage_floor_0-surface", "localStart": [1.65, -0.004999999999999893, 0.33999999999999997], "localEnd": [1.65, 2.4450000000000003, 0.33999999999999997], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.015, "endRadius": 0.015, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.03, "height": 2.45, "depth": 0.03, "units": "m", "confidence": 0.8}, "transform": {"position": [1.65, 1.2200000000000002, 0.33999999999999997], "rotation": [0, 0, 0], "scale": [0.03, 2.45, 0.03]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "bar_0_14", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "iron"}}, "material": "iron", "materialLayers": ["iron"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(74, 64, 56, 1.0)", "secondaryAlbedo": "rgba(74, 64, 56, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_bar_0_14_49.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "bar_0_14", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "iron"}};
  (nodes["cage_floor_0"] ?? root).add(node_bar_0_14_49);
  nodes["bar_0_14"] = node_bar_0_14_49;
  const mesh_bar_0_14_49Geometry = endpoint_bar_0_14_49
    ? new THREE.CylinderGeometry(endpoint_bar_0_14_49.endRadius, endpoint_bar_0_14_49.baseRadius, endpoint_bar_0_14_49.length, 16, 6)
    : new THREE.CylinderGeometry(0.5, 0.5, 1, 24, 8);
  if (!endpoint_bar_0_14_49) {
    mesh_bar_0_14_49Geometry.scale(0.03, 2.45, 0.03);
  }
  const mesh_bar_0_14_49 = new THREE.Mesh(
    mesh_bar_0_14_49Geometry,
    materialMap["iron"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_bar_0_14_49.name = "Iron cage vertical bar";
  if (endpoint_bar_0_14_49) {
    mesh_bar_0_14_49.position.copy(endpoint_bar_0_14_49.midpoint);
    mesh_bar_0_14_49.quaternion.copy(endpoint_bar_0_14_49.quaternion);
  }
  mesh_bar_0_14_49.castShadow = options.castShadow ?? true;
  mesh_bar_0_14_49.receiveShadow = options.receiveShadow ?? true;
  mesh_bar_0_14_49.userData.sculptComponent = {"id": "bar_0_14", "name": "Iron cage vertical bar", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "cage_floor_0", "attachment": {"parentId": "cage_floor_0", "parentSocket": "cage_floor_0-surface", "localStart": [1.65, -0.004999999999999893, 0.33999999999999997], "localEnd": [1.65, 2.4450000000000003, 0.33999999999999997], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.015, "endRadius": 0.015, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.03, "height": 2.45, "depth": 0.03, "units": "m", "confidence": 0.8}, "transform": {"position": [1.65, 1.2200000000000002, 0.33999999999999997], "rotation": [0, 0, 0], "scale": [0.03, 2.45, 0.03]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "bar_0_14", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "iron"}}, "material": "iron", "materialLayers": ["iron"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(74, 64, 56, 1.0)", "secondaryAlbedo": "rgba(74, 64, 56, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_bar_0_14_49.add(mesh_bar_0_14_49);
  meshes["bar_0_14"] = mesh_bar_0_14_49;
  colliders["bar_0_14"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["bar_0_14"] ??= [];
  destructionGroups["bar_0_14"].push(node_bar_0_14_49);

  const endpoint_hbar_0_0_50 = makeAttachmentEndpoint(null);
  const node_hbar_0_0_50 = new THREE.Group();
  node_hbar_0_0_50.name = "Iron cage horizontal bar__pivot";
  node_hbar_0_0_50.scale.set(1, 1, 1);
  if (endpoint_hbar_0_0_50) {
    node_hbar_0_0_50.position.copy(endpoint_hbar_0_0_50.start);
    node_hbar_0_0_50.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_hbar_0_0_50.position.set(0.0, 0.41999999999999993, 0.33999999999999997);
    node_hbar_0_0_50.rotation.set(-0.0, 0.0, -0.0);
  }
  node_hbar_0_0_50.userData.sculptComponent = {"id": "hbar_0_0", "name": "Iron cage horizontal bar", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "cage_floor_0", "attachment": null, "dimensions": {"width": 3.4, "height": 0.03, "depth": 0.03, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, 0.41999999999999993, 0.33999999999999997], "rotation": [-0.0, 0.0, -0.0], "scale": [3.4, 0.03, 0.03]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "hbar_0_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "iron"}}, "material": "iron", "materialLayers": ["iron"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "f-hbar_0_0", "kind": "contour", "description": "iron cage horizontal bar outline"}], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(74, 64, 56, 1.0)", "secondaryAlbedo": "rgba(74, 64, 56, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_hbar_0_0_50.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "hbar_0_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "iron"}};
  (nodes["cage_floor_0"] ?? root).add(node_hbar_0_0_50);
  nodes["hbar_0_0"] = node_hbar_0_0_50;
  const mesh_hbar_0_0_50Geometry = endpoint_hbar_0_0_50
    ? new THREE.CylinderGeometry(endpoint_hbar_0_0_50.endRadius, endpoint_hbar_0_0_50.baseRadius, endpoint_hbar_0_0_50.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_hbar_0_0_50) {
    mesh_hbar_0_0_50Geometry.scale(3.4, 0.03, 0.03);
  }
  const mesh_hbar_0_0_50 = new THREE.Mesh(
    mesh_hbar_0_0_50Geometry,
    materialMap["iron"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_hbar_0_0_50.name = "Iron cage horizontal bar";
  if (endpoint_hbar_0_0_50) {
    mesh_hbar_0_0_50.position.copy(endpoint_hbar_0_0_50.midpoint);
    mesh_hbar_0_0_50.quaternion.copy(endpoint_hbar_0_0_50.quaternion);
  }
  mesh_hbar_0_0_50.castShadow = options.castShadow ?? true;
  mesh_hbar_0_0_50.receiveShadow = options.receiveShadow ?? true;
  mesh_hbar_0_0_50.userData.sculptComponent = {"id": "hbar_0_0", "name": "Iron cage horizontal bar", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "cage_floor_0", "attachment": null, "dimensions": {"width": 3.4, "height": 0.03, "depth": 0.03, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, 0.41999999999999993, 0.33999999999999997], "rotation": [-0.0, 0.0, -0.0], "scale": [3.4, 0.03, 0.03]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "hbar_0_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "iron"}}, "material": "iron", "materialLayers": ["iron"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "f-hbar_0_0", "kind": "contour", "description": "iron cage horizontal bar outline"}], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(74, 64, 56, 1.0)", "secondaryAlbedo": "rgba(74, 64, 56, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_hbar_0_0_50.add(mesh_hbar_0_0_50);
  meshes["hbar_0_0"] = mesh_hbar_0_0_50;
  colliders["hbar_0_0"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["hbar_0_0"] ??= [];
  destructionGroups["hbar_0_0"].push(node_hbar_0_0_50);

  const endpoint_hbar_0_1_51 = makeAttachmentEndpoint(null);
  const node_hbar_0_1_51 = new THREE.Group();
  node_hbar_0_1_51.name = "Iron cage horizontal bar__pivot";
  node_hbar_0_1_51.scale.set(1, 1, 1);
  if (endpoint_hbar_0_1_51) {
    node_hbar_0_1_51.position.copy(endpoint_hbar_0_1_51.start);
    node_hbar_0_1_51.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_hbar_0_1_51.position.set(0.0, 1.02, 0.33999999999999997);
    node_hbar_0_1_51.rotation.set(-0.0, 0.0, -0.0);
  }
  node_hbar_0_1_51.userData.sculptComponent = {"id": "hbar_0_1", "name": "Iron cage horizontal bar", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "cage_floor_0", "attachment": null, "dimensions": {"width": 3.4, "height": 0.03, "depth": 0.03, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, 1.02, 0.33999999999999997], "rotation": [-0.0, 0.0, -0.0], "scale": [3.4, 0.03, 0.03]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "hbar_0_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "iron"}}, "material": "iron", "materialLayers": ["iron"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(74, 64, 56, 1.0)", "secondaryAlbedo": "rgba(74, 64, 56, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_hbar_0_1_51.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "hbar_0_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "iron"}};
  (nodes["cage_floor_0"] ?? root).add(node_hbar_0_1_51);
  nodes["hbar_0_1"] = node_hbar_0_1_51;
  const mesh_hbar_0_1_51Geometry = endpoint_hbar_0_1_51
    ? new THREE.CylinderGeometry(endpoint_hbar_0_1_51.endRadius, endpoint_hbar_0_1_51.baseRadius, endpoint_hbar_0_1_51.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_hbar_0_1_51) {
    mesh_hbar_0_1_51Geometry.scale(3.4, 0.03, 0.03);
  }
  const mesh_hbar_0_1_51 = new THREE.Mesh(
    mesh_hbar_0_1_51Geometry,
    materialMap["iron"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_hbar_0_1_51.name = "Iron cage horizontal bar";
  if (endpoint_hbar_0_1_51) {
    mesh_hbar_0_1_51.position.copy(endpoint_hbar_0_1_51.midpoint);
    mesh_hbar_0_1_51.quaternion.copy(endpoint_hbar_0_1_51.quaternion);
  }
  mesh_hbar_0_1_51.castShadow = options.castShadow ?? true;
  mesh_hbar_0_1_51.receiveShadow = options.receiveShadow ?? true;
  mesh_hbar_0_1_51.userData.sculptComponent = {"id": "hbar_0_1", "name": "Iron cage horizontal bar", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "cage_floor_0", "attachment": null, "dimensions": {"width": 3.4, "height": 0.03, "depth": 0.03, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, 1.02, 0.33999999999999997], "rotation": [-0.0, 0.0, -0.0], "scale": [3.4, 0.03, 0.03]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "hbar_0_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "iron"}}, "material": "iron", "materialLayers": ["iron"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(74, 64, 56, 1.0)", "secondaryAlbedo": "rgba(74, 64, 56, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_hbar_0_1_51.add(mesh_hbar_0_1_51);
  meshes["hbar_0_1"] = mesh_hbar_0_1_51;
  colliders["hbar_0_1"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["hbar_0_1"] ??= [];
  destructionGroups["hbar_0_1"].push(node_hbar_0_1_51);

  const endpoint_hbar_0_2_52 = makeAttachmentEndpoint(null);
  const node_hbar_0_2_52 = new THREE.Group();
  node_hbar_0_2_52.name = "Iron cage horizontal bar__pivot";
  node_hbar_0_2_52.scale.set(1, 1, 1);
  if (endpoint_hbar_0_2_52) {
    node_hbar_0_2_52.position.copy(endpoint_hbar_0_2_52.start);
    node_hbar_0_2_52.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_hbar_0_2_52.position.set(0.0, 1.6199999999999997, 0.33999999999999997);
    node_hbar_0_2_52.rotation.set(-0.0, 0.0, -0.0);
  }
  node_hbar_0_2_52.userData.sculptComponent = {"id": "hbar_0_2", "name": "Iron cage horizontal bar", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "cage_floor_0", "attachment": null, "dimensions": {"width": 3.4, "height": 0.03, "depth": 0.03, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, 1.6199999999999997, 0.33999999999999997], "rotation": [-0.0, 0.0, -0.0], "scale": [3.4, 0.03, 0.03]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "hbar_0_2", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "iron"}}, "material": "iron", "materialLayers": ["iron"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(74, 64, 56, 1.0)", "secondaryAlbedo": "rgba(74, 64, 56, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_hbar_0_2_52.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "hbar_0_2", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "iron"}};
  (nodes["cage_floor_0"] ?? root).add(node_hbar_0_2_52);
  nodes["hbar_0_2"] = node_hbar_0_2_52;
  const mesh_hbar_0_2_52Geometry = endpoint_hbar_0_2_52
    ? new THREE.CylinderGeometry(endpoint_hbar_0_2_52.endRadius, endpoint_hbar_0_2_52.baseRadius, endpoint_hbar_0_2_52.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_hbar_0_2_52) {
    mesh_hbar_0_2_52Geometry.scale(3.4, 0.03, 0.03);
  }
  const mesh_hbar_0_2_52 = new THREE.Mesh(
    mesh_hbar_0_2_52Geometry,
    materialMap["iron"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_hbar_0_2_52.name = "Iron cage horizontal bar";
  if (endpoint_hbar_0_2_52) {
    mesh_hbar_0_2_52.position.copy(endpoint_hbar_0_2_52.midpoint);
    mesh_hbar_0_2_52.quaternion.copy(endpoint_hbar_0_2_52.quaternion);
  }
  mesh_hbar_0_2_52.castShadow = options.castShadow ?? true;
  mesh_hbar_0_2_52.receiveShadow = options.receiveShadow ?? true;
  mesh_hbar_0_2_52.userData.sculptComponent = {"id": "hbar_0_2", "name": "Iron cage horizontal bar", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "cage_floor_0", "attachment": null, "dimensions": {"width": 3.4, "height": 0.03, "depth": 0.03, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, 1.6199999999999997, 0.33999999999999997], "rotation": [-0.0, 0.0, -0.0], "scale": [3.4, 0.03, 0.03]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "hbar_0_2", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "iron"}}, "material": "iron", "materialLayers": ["iron"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(74, 64, 56, 1.0)", "secondaryAlbedo": "rgba(74, 64, 56, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_hbar_0_2_52.add(mesh_hbar_0_2_52);
  meshes["hbar_0_2"] = mesh_hbar_0_2_52;
  colliders["hbar_0_2"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["hbar_0_2"] ??= [];
  destructionGroups["hbar_0_2"].push(node_hbar_0_2_52);

  const endpoint_hbar_0_3_53 = makeAttachmentEndpoint(null);
  const node_hbar_0_3_53 = new THREE.Group();
  node_hbar_0_3_53.name = "Iron cage horizontal bar__pivot";
  node_hbar_0_3_53.scale.set(1, 1, 1);
  if (endpoint_hbar_0_3_53) {
    node_hbar_0_3_53.position.copy(endpoint_hbar_0_3_53.start);
    node_hbar_0_3_53.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_hbar_0_3_53.position.set(0.0, 2.22, 0.33999999999999997);
    node_hbar_0_3_53.rotation.set(-0.0, 0.0, -0.0);
  }
  node_hbar_0_3_53.userData.sculptComponent = {"id": "hbar_0_3", "name": "Iron cage horizontal bar", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "cage_floor_0", "attachment": null, "dimensions": {"width": 3.4, "height": 0.03, "depth": 0.03, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, 2.22, 0.33999999999999997], "rotation": [-0.0, 0.0, -0.0], "scale": [3.4, 0.03, 0.03]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "hbar_0_3", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "iron"}}, "material": "iron", "materialLayers": ["iron"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(74, 64, 56, 1.0)", "secondaryAlbedo": "rgba(74, 64, 56, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_hbar_0_3_53.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "hbar_0_3", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "iron"}};
  (nodes["cage_floor_0"] ?? root).add(node_hbar_0_3_53);
  nodes["hbar_0_3"] = node_hbar_0_3_53;
  const mesh_hbar_0_3_53Geometry = endpoint_hbar_0_3_53
    ? new THREE.CylinderGeometry(endpoint_hbar_0_3_53.endRadius, endpoint_hbar_0_3_53.baseRadius, endpoint_hbar_0_3_53.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_hbar_0_3_53) {
    mesh_hbar_0_3_53Geometry.scale(3.4, 0.03, 0.03);
  }
  const mesh_hbar_0_3_53 = new THREE.Mesh(
    mesh_hbar_0_3_53Geometry,
    materialMap["iron"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_hbar_0_3_53.name = "Iron cage horizontal bar";
  if (endpoint_hbar_0_3_53) {
    mesh_hbar_0_3_53.position.copy(endpoint_hbar_0_3_53.midpoint);
    mesh_hbar_0_3_53.quaternion.copy(endpoint_hbar_0_3_53.quaternion);
  }
  mesh_hbar_0_3_53.castShadow = options.castShadow ?? true;
  mesh_hbar_0_3_53.receiveShadow = options.receiveShadow ?? true;
  mesh_hbar_0_3_53.userData.sculptComponent = {"id": "hbar_0_3", "name": "Iron cage horizontal bar", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "cage_floor_0", "attachment": null, "dimensions": {"width": 3.4, "height": 0.03, "depth": 0.03, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, 2.22, 0.33999999999999997], "rotation": [-0.0, 0.0, -0.0], "scale": [3.4, 0.03, 0.03]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "hbar_0_3", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "iron"}}, "material": "iron", "materialLayers": ["iron"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(74, 64, 56, 1.0)", "secondaryAlbedo": "rgba(74, 64, 56, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_hbar_0_3_53.add(mesh_hbar_0_3_53);
  meshes["hbar_0_3"] = mesh_hbar_0_3_53;
  colliders["hbar_0_3"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["hbar_0_3"] ??= [];
  destructionGroups["hbar_0_3"].push(node_hbar_0_3_53);

  const attachment_pot_0_0_54 = {"parentId": "cage_floor_0", "parentSocket": "cage_floor_0-surface", "localStart": [-1.2, 0.03999999999999995, 0.04999999999999999], "localEnd": [-1.2, 0.33999999999999997, 0.04999999999999999], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.15, "endRadius": 0.15, "evidenceRefs": ["full-object"]};
  const endpoint_pot_0_0_54 = makeAttachmentEndpoint(attachment_pot_0_0_54);
  const node_pot_0_0_54 = new THREE.Group();
  node_pot_0_0_54.name = "Terracotta pot__pivot";
  node_pot_0_0_54.scale.set(1, 1, 1);
  if (endpoint_pot_0_0_54) {
    node_pot_0_0_54.position.copy(endpoint_pot_0_0_54.start);
    node_pot_0_0_54.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_pot_0_0_54.position.set(-1.2, 0.18999999999999995, 0.04999999999999999);
    node_pot_0_0_54.rotation.set(0.0, 0.0, 0.0);
  }
  node_pot_0_0_54.userData.sculptComponent = {"id": "pot_0_0", "name": "Terracotta pot", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "cage_floor_0", "attachment": {"parentId": "cage_floor_0", "parentSocket": "cage_floor_0-surface", "localStart": [-1.2, 0.03999999999999995, 0.04999999999999999], "localEnd": [-1.2, 0.33999999999999997, 0.04999999999999999], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.15, "endRadius": 0.15, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.3, "height": 0.3, "depth": 0.3, "units": "m", "confidence": 0.8}, "transform": {"position": [-1.2, 0.18999999999999995, 0.04999999999999999], "rotation": [0, 0, 0], "scale": [0.3, 0.3, 0.3]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "pot_0_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "pot"}}, "material": "pot", "materialLayers": ["pot"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "f-pot_0_0", "kind": "contour", "description": "terracotta pot outline"}], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.01, "normalPattern": "glazed tile with grout grooves", "displacementPattern": "", "occlusionPattern": "grout-line occlusion", "edgeWearPattern": "worn tile edges", "notes": "ceramic surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(184, 100, 58, 1.0)", "secondaryAlbedo": "rgba(184, 100, 58, 1.0)", "materialClass": "ceramic", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}, "uvContract": {"status": "unwrapped", "strategy": "generated procedural coordinates", "materialId": "pot"}, "materialRegions": [{"regionId": "pot", "materialId": "pot", "profileId": "stone.natural", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-go-xanh\\/lab-i2t/nhagoxanh/material-evidence/14-pot.png", "bbox": {"x": 245, "y": 210, "width": 12, "height": 10}, "sourceWidth": 627, "sourceHeight": 627, "loaderWarnings": [], "coverage": 0.0003}}]};
  node_pot_0_0_54.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "pot_0_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "pot"}};
  (nodes["cage_floor_0"] ?? root).add(node_pot_0_0_54);
  nodes["pot_0_0"] = node_pot_0_0_54;
  const mesh_pot_0_0_54Geometry = endpoint_pot_0_0_54
    ? new THREE.CylinderGeometry(endpoint_pot_0_0_54.endRadius, endpoint_pot_0_0_54.baseRadius, endpoint_pot_0_0_54.length, 16, 6)
    : new THREE.CylinderGeometry(0.5, 0.5, 1, 24, 8);
  if (!endpoint_pot_0_0_54) {
    mesh_pot_0_0_54Geometry.scale(0.3, 0.3, 0.3);
  }
  const mesh_pot_0_0_54 = new THREE.Mesh(
    mesh_pot_0_0_54Geometry,
    materialMap["pot"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_pot_0_0_54.name = "Terracotta pot";
  if (endpoint_pot_0_0_54) {
    mesh_pot_0_0_54.position.copy(endpoint_pot_0_0_54.midpoint);
    mesh_pot_0_0_54.quaternion.copy(endpoint_pot_0_0_54.quaternion);
  }
  mesh_pot_0_0_54.castShadow = options.castShadow ?? true;
  mesh_pot_0_0_54.receiveShadow = options.receiveShadow ?? true;
  mesh_pot_0_0_54.userData.sculptComponent = {"id": "pot_0_0", "name": "Terracotta pot", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "cage_floor_0", "attachment": {"parentId": "cage_floor_0", "parentSocket": "cage_floor_0-surface", "localStart": [-1.2, 0.03999999999999995, 0.04999999999999999], "localEnd": [-1.2, 0.33999999999999997, 0.04999999999999999], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.15, "endRadius": 0.15, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.3, "height": 0.3, "depth": 0.3, "units": "m", "confidence": 0.8}, "transform": {"position": [-1.2, 0.18999999999999995, 0.04999999999999999], "rotation": [0, 0, 0], "scale": [0.3, 0.3, 0.3]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "pot_0_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "pot"}}, "material": "pot", "materialLayers": ["pot"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "f-pot_0_0", "kind": "contour", "description": "terracotta pot outline"}], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.01, "normalPattern": "glazed tile with grout grooves", "displacementPattern": "", "occlusionPattern": "grout-line occlusion", "edgeWearPattern": "worn tile edges", "notes": "ceramic surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(184, 100, 58, 1.0)", "secondaryAlbedo": "rgba(184, 100, 58, 1.0)", "materialClass": "ceramic", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}, "uvContract": {"status": "unwrapped", "strategy": "generated procedural coordinates", "materialId": "pot"}, "materialRegions": [{"regionId": "pot", "materialId": "pot", "profileId": "stone.natural", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-go-xanh\\/lab-i2t/nhagoxanh/material-evidence/14-pot.png", "bbox": {"x": 245, "y": 210, "width": 12, "height": 10}, "sourceWidth": 627, "sourceHeight": 627, "loaderWarnings": [], "coverage": 0.0003}}]};
  node_pot_0_0_54.add(mesh_pot_0_0_54);
  meshes["pot_0_0"] = mesh_pot_0_0_54;
  colliders["pot_0_0"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["pot_0_0"] ??= [];
  destructionGroups["pot_0_0"].push(node_pot_0_0_54);

  const endpoint_plant_0_0_55 = makeAttachmentEndpoint(null);
  const node_plant_0_0_55 = new THREE.Group();
  node_plant_0_0_55.name = "Potted fern__pivot";
  node_plant_0_0_55.scale.set(1, 1, 1);
  if (endpoint_plant_0_0_55) {
    node_plant_0_0_55.position.copy(endpoint_plant_0_0_55.start);
    node_plant_0_0_55.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_plant_0_0_55.position.set(-1.2, 0.6199999999999997, 0.04999999999999999);
    node_plant_0_0_55.rotation.set(-0.0, 0.0, -0.0);
  }
  node_plant_0_0_55.userData.sculptComponent = {"id": "plant_0_0", "name": "Potted fern", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "sphere", "topologyClass": "continuous-sculpt", "topologyRationale": "foliage clump", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "cage_floor_0", "attachment": null, "dimensions": {"width": 0.6, "height": 0.6, "depth": 0.45, "units": "m", "confidence": 0.8}, "transform": {"position": [-1.2, 0.6199999999999997, 0.04999999999999999], "rotation": [-0.0, 0.0, -0.0], "scale": [0.6, 0.6, 0.45]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "plant_0_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "leaf"}}, "material": "leaf", "materialLayers": ["leaf"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "f-plant_0_0", "kind": "contour", "description": "potted fern outline"}], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.005, "normalPattern": "woven canvas weave", "displacementPattern": "", "occlusionPattern": "fold occlusion", "edgeWearPattern": "frayed hem", "notes": "fabric surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(95, 154, 58, 1.0)", "secondaryAlbedo": "rgba(95, 154, 58, 1.0)", "materialClass": "fabric", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}, "uvContract": {"status": "unwrapped", "strategy": "generated procedural coordinates", "materialId": "leaf"}, "materialRegions": [{"regionId": "leaf", "materialId": "leaf", "profileId": "fabric.woven-matte", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-go-xanh\\/lab-i2t/nhagoxanh/material-evidence/13-leaf.png", "bbox": {"x": 235, "y": 180, "width": 30, "height": 25}, "sourceWidth": 627, "sourceHeight": 627, "loaderWarnings": [], "coverage": 0.0019}}]};
  node_plant_0_0_55.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "plant_0_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "leaf"}};
  (nodes["cage_floor_0"] ?? root).add(node_plant_0_0_55);
  nodes["plant_0_0"] = node_plant_0_0_55;
  const mesh_plant_0_0_55Geometry = endpoint_plant_0_0_55
    ? new THREE.CylinderGeometry(endpoint_plant_0_0_55.endRadius, endpoint_plant_0_0_55.baseRadius, endpoint_plant_0_0_55.length, 16, 6)
    : new THREE.SphereGeometry(0.5, 32, 20);
  if (!endpoint_plant_0_0_55) {
    mesh_plant_0_0_55Geometry.scale(0.6, 0.6, 0.45);
  }
  const mesh_plant_0_0_55 = new THREE.Mesh(
    mesh_plant_0_0_55Geometry,
    materialMap["leaf"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_plant_0_0_55.name = "Potted fern";
  if (endpoint_plant_0_0_55) {
    mesh_plant_0_0_55.position.copy(endpoint_plant_0_0_55.midpoint);
    mesh_plant_0_0_55.quaternion.copy(endpoint_plant_0_0_55.quaternion);
  }
  mesh_plant_0_0_55.castShadow = options.castShadow ?? true;
  mesh_plant_0_0_55.receiveShadow = options.receiveShadow ?? true;
  mesh_plant_0_0_55.userData.sculptComponent = {"id": "plant_0_0", "name": "Potted fern", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "sphere", "topologyClass": "continuous-sculpt", "topologyRationale": "foliage clump", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "cage_floor_0", "attachment": null, "dimensions": {"width": 0.6, "height": 0.6, "depth": 0.45, "units": "m", "confidence": 0.8}, "transform": {"position": [-1.2, 0.6199999999999997, 0.04999999999999999], "rotation": [-0.0, 0.0, -0.0], "scale": [0.6, 0.6, 0.45]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "plant_0_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "leaf"}}, "material": "leaf", "materialLayers": ["leaf"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "f-plant_0_0", "kind": "contour", "description": "potted fern outline"}], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.005, "normalPattern": "woven canvas weave", "displacementPattern": "", "occlusionPattern": "fold occlusion", "edgeWearPattern": "frayed hem", "notes": "fabric surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(95, 154, 58, 1.0)", "secondaryAlbedo": "rgba(95, 154, 58, 1.0)", "materialClass": "fabric", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}, "uvContract": {"status": "unwrapped", "strategy": "generated procedural coordinates", "materialId": "leaf"}, "materialRegions": [{"regionId": "leaf", "materialId": "leaf", "profileId": "fabric.woven-matte", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-go-xanh\\/lab-i2t/nhagoxanh/material-evidence/13-leaf.png", "bbox": {"x": 235, "y": 180, "width": 30, "height": 25}, "sourceWidth": 627, "sourceHeight": 627, "loaderWarnings": [], "coverage": 0.0019}}]};
  node_plant_0_0_55.add(mesh_plant_0_0_55);
  meshes["plant_0_0"] = mesh_plant_0_0_55;
  colliders["plant_0_0"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["plant_0_0"] ??= [];
  destructionGroups["plant_0_0"].push(node_plant_0_0_55);

  const attachment_pot_0_1_56 = {"parentId": "cage_floor_0", "parentSocket": "cage_floor_0-surface", "localStart": [1.1, 0.03999999999999995, 0.04999999999999999], "localEnd": [1.1, 0.33999999999999997, 0.04999999999999999], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.15, "endRadius": 0.15, "evidenceRefs": ["full-object"]};
  const endpoint_pot_0_1_56 = makeAttachmentEndpoint(attachment_pot_0_1_56);
  const node_pot_0_1_56 = new THREE.Group();
  node_pot_0_1_56.name = "Terracotta pot__pivot";
  node_pot_0_1_56.scale.set(1, 1, 1);
  if (endpoint_pot_0_1_56) {
    node_pot_0_1_56.position.copy(endpoint_pot_0_1_56.start);
    node_pot_0_1_56.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_pot_0_1_56.position.set(1.1, 0.18999999999999995, 0.04999999999999999);
    node_pot_0_1_56.rotation.set(0.0, 0.0, 0.0);
  }
  node_pot_0_1_56.userData.sculptComponent = {"id": "pot_0_1", "name": "Terracotta pot", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "cage_floor_0", "attachment": {"parentId": "cage_floor_0", "parentSocket": "cage_floor_0-surface", "localStart": [1.1, 0.03999999999999995, 0.04999999999999999], "localEnd": [1.1, 0.33999999999999997, 0.04999999999999999], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.15, "endRadius": 0.15, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.3, "height": 0.3, "depth": 0.3, "units": "m", "confidence": 0.8}, "transform": {"position": [1.1, 0.18999999999999995, 0.04999999999999999], "rotation": [0, 0, 0], "scale": [0.3, 0.3, 0.3]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "pot_0_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "pot"}}, "material": "pot", "materialLayers": ["pot"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.01, "normalPattern": "glazed tile with grout grooves", "displacementPattern": "", "occlusionPattern": "grout-line occlusion", "edgeWearPattern": "worn tile edges", "notes": "ceramic surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(184, 100, 58, 1.0)", "secondaryAlbedo": "rgba(184, 100, 58, 1.0)", "materialClass": "ceramic", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_pot_0_1_56.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "pot_0_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "pot"}};
  (nodes["cage_floor_0"] ?? root).add(node_pot_0_1_56);
  nodes["pot_0_1"] = node_pot_0_1_56;
  const mesh_pot_0_1_56Geometry = endpoint_pot_0_1_56
    ? new THREE.CylinderGeometry(endpoint_pot_0_1_56.endRadius, endpoint_pot_0_1_56.baseRadius, endpoint_pot_0_1_56.length, 16, 6)
    : new THREE.CylinderGeometry(0.5, 0.5, 1, 24, 8);
  if (!endpoint_pot_0_1_56) {
    mesh_pot_0_1_56Geometry.scale(0.3, 0.3, 0.3);
  }
  const mesh_pot_0_1_56 = new THREE.Mesh(
    mesh_pot_0_1_56Geometry,
    materialMap["pot"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_pot_0_1_56.name = "Terracotta pot";
  if (endpoint_pot_0_1_56) {
    mesh_pot_0_1_56.position.copy(endpoint_pot_0_1_56.midpoint);
    mesh_pot_0_1_56.quaternion.copy(endpoint_pot_0_1_56.quaternion);
  }
  mesh_pot_0_1_56.castShadow = options.castShadow ?? true;
  mesh_pot_0_1_56.receiveShadow = options.receiveShadow ?? true;
  mesh_pot_0_1_56.userData.sculptComponent = {"id": "pot_0_1", "name": "Terracotta pot", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "cage_floor_0", "attachment": {"parentId": "cage_floor_0", "parentSocket": "cage_floor_0-surface", "localStart": [1.1, 0.03999999999999995, 0.04999999999999999], "localEnd": [1.1, 0.33999999999999997, 0.04999999999999999], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.15, "endRadius": 0.15, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.3, "height": 0.3, "depth": 0.3, "units": "m", "confidence": 0.8}, "transform": {"position": [1.1, 0.18999999999999995, 0.04999999999999999], "rotation": [0, 0, 0], "scale": [0.3, 0.3, 0.3]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "pot_0_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "pot"}}, "material": "pot", "materialLayers": ["pot"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.01, "normalPattern": "glazed tile with grout grooves", "displacementPattern": "", "occlusionPattern": "grout-line occlusion", "edgeWearPattern": "worn tile edges", "notes": "ceramic surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(184, 100, 58, 1.0)", "secondaryAlbedo": "rgba(184, 100, 58, 1.0)", "materialClass": "ceramic", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_pot_0_1_56.add(mesh_pot_0_1_56);
  meshes["pot_0_1"] = mesh_pot_0_1_56;
  colliders["pot_0_1"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["pot_0_1"] ??= [];
  destructionGroups["pot_0_1"].push(node_pot_0_1_56);

  const endpoint_plant_0_1_57 = makeAttachmentEndpoint(null);
  const node_plant_0_1_57 = new THREE.Group();
  node_plant_0_1_57.name = "Potted fern__pivot";
  node_plant_0_1_57.scale.set(1, 1, 1);
  if (endpoint_plant_0_1_57) {
    node_plant_0_1_57.position.copy(endpoint_plant_0_1_57.start);
    node_plant_0_1_57.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_plant_0_1_57.position.set(1.1, 0.6199999999999997, 0.04999999999999999);
    node_plant_0_1_57.rotation.set(-0.0, 0.0, -0.0);
  }
  node_plant_0_1_57.userData.sculptComponent = {"id": "plant_0_1", "name": "Potted fern", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "sphere", "topologyClass": "continuous-sculpt", "topologyRationale": "foliage clump", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "cage_floor_0", "attachment": null, "dimensions": {"width": 0.6, "height": 0.6, "depth": 0.45, "units": "m", "confidence": 0.8}, "transform": {"position": [1.1, 0.6199999999999997, 0.04999999999999999], "rotation": [-0.0, 0.0, -0.0], "scale": [0.6, 0.6, 0.45]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "plant_0_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "leaf"}}, "material": "leaf", "materialLayers": ["leaf"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.005, "normalPattern": "woven canvas weave", "displacementPattern": "", "occlusionPattern": "fold occlusion", "edgeWearPattern": "frayed hem", "notes": "fabric surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(95, 154, 58, 1.0)", "secondaryAlbedo": "rgba(95, 154, 58, 1.0)", "materialClass": "fabric", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_plant_0_1_57.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "plant_0_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "leaf"}};
  (nodes["cage_floor_0"] ?? root).add(node_plant_0_1_57);
  nodes["plant_0_1"] = node_plant_0_1_57;
  const mesh_plant_0_1_57Geometry = endpoint_plant_0_1_57
    ? new THREE.CylinderGeometry(endpoint_plant_0_1_57.endRadius, endpoint_plant_0_1_57.baseRadius, endpoint_plant_0_1_57.length, 16, 6)
    : new THREE.SphereGeometry(0.5, 32, 20);
  if (!endpoint_plant_0_1_57) {
    mesh_plant_0_1_57Geometry.scale(0.6, 0.6, 0.45);
  }
  const mesh_plant_0_1_57 = new THREE.Mesh(
    mesh_plant_0_1_57Geometry,
    materialMap["leaf"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_plant_0_1_57.name = "Potted fern";
  if (endpoint_plant_0_1_57) {
    mesh_plant_0_1_57.position.copy(endpoint_plant_0_1_57.midpoint);
    mesh_plant_0_1_57.quaternion.copy(endpoint_plant_0_1_57.quaternion);
  }
  mesh_plant_0_1_57.castShadow = options.castShadow ?? true;
  mesh_plant_0_1_57.receiveShadow = options.receiveShadow ?? true;
  mesh_plant_0_1_57.userData.sculptComponent = {"id": "plant_0_1", "name": "Potted fern", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "sphere", "topologyClass": "continuous-sculpt", "topologyRationale": "foliage clump", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "cage_floor_0", "attachment": null, "dimensions": {"width": 0.6, "height": 0.6, "depth": 0.45, "units": "m", "confidence": 0.8}, "transform": {"position": [1.1, 0.6199999999999997, 0.04999999999999999], "rotation": [-0.0, 0.0, -0.0], "scale": [0.6, 0.6, 0.45]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "plant_0_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "leaf"}}, "material": "leaf", "materialLayers": ["leaf"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.005, "normalPattern": "woven canvas weave", "displacementPattern": "", "occlusionPattern": "fold occlusion", "edgeWearPattern": "frayed hem", "notes": "fabric surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(95, 154, 58, 1.0)", "secondaryAlbedo": "rgba(95, 154, 58, 1.0)", "materialClass": "fabric", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_plant_0_1_57.add(mesh_plant_0_1_57);
  meshes["plant_0_1"] = mesh_plant_0_1_57;
  colliders["plant_0_1"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["plant_0_1"] ??= [];
  destructionGroups["plant_0_1"].push(node_plant_0_1_57);

  const endpoint_vine_0_58 = makeAttachmentEndpoint(null);
  const node_vine_0_58 = new THREE.Group();
  node_vine_0_58.name = "Trailing vine__pivot";
  node_vine_0_58.scale.set(1, 1, 1);
  if (endpoint_vine_0_58) {
    node_vine_0_58.position.copy(endpoint_vine_0_58.start);
    node_vine_0_58.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_vine_0_58.position.set(-1.2, -0.28000000000000025, 0.31999999999999995);
    node_vine_0_58.rotation.set(-0.0, 0.0, -0.0);
  }
  node_vine_0_58.userData.sculptComponent = {"id": "vine_0", "name": "Trailing vine", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "cage_floor_0", "attachment": null, "dimensions": {"width": 0.2, "height": 0.9, "depth": 0.1, "units": "m", "confidence": 0.8}, "transform": {"position": [-1.2, -0.28000000000000025, 0.31999999999999995], "rotation": [-0.0, 0.0, -0.0], "scale": [0.2, 0.9, 0.1]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "vine_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "leaf"}}, "material": "leaf", "materialLayers": ["leaf"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "f-vine_0", "kind": "contour", "description": "trailing vine outline"}], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.005, "normalPattern": "woven canvas weave", "displacementPattern": "", "occlusionPattern": "fold occlusion", "edgeWearPattern": "frayed hem", "notes": "fabric surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(95, 154, 58, 1.0)", "secondaryAlbedo": "rgba(95, 154, 58, 1.0)", "materialClass": "fabric", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_vine_0_58.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "vine_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "leaf"}};
  (nodes["cage_floor_0"] ?? root).add(node_vine_0_58);
  nodes["vine_0"] = node_vine_0_58;
  const mesh_vine_0_58Geometry = endpoint_vine_0_58
    ? new THREE.CylinderGeometry(endpoint_vine_0_58.endRadius, endpoint_vine_0_58.baseRadius, endpoint_vine_0_58.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_vine_0_58) {
    mesh_vine_0_58Geometry.scale(0.2, 0.9, 0.1);
  }
  const mesh_vine_0_58 = new THREE.Mesh(
    mesh_vine_0_58Geometry,
    materialMap["leaf"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_vine_0_58.name = "Trailing vine";
  if (endpoint_vine_0_58) {
    mesh_vine_0_58.position.copy(endpoint_vine_0_58.midpoint);
    mesh_vine_0_58.quaternion.copy(endpoint_vine_0_58.quaternion);
  }
  mesh_vine_0_58.castShadow = options.castShadow ?? true;
  mesh_vine_0_58.receiveShadow = options.receiveShadow ?? true;
  mesh_vine_0_58.userData.sculptComponent = {"id": "vine_0", "name": "Trailing vine", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "cage_floor_0", "attachment": null, "dimensions": {"width": 0.2, "height": 0.9, "depth": 0.1, "units": "m", "confidence": 0.8}, "transform": {"position": [-1.2, -0.28000000000000025, 0.31999999999999995], "rotation": [-0.0, 0.0, -0.0], "scale": [0.2, 0.9, 0.1]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "vine_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "leaf"}}, "material": "leaf", "materialLayers": ["leaf"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "f-vine_0", "kind": "contour", "description": "trailing vine outline"}], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.005, "normalPattern": "woven canvas weave", "displacementPattern": "", "occlusionPattern": "fold occlusion", "edgeWearPattern": "frayed hem", "notes": "fabric surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(95, 154, 58, 1.0)", "secondaryAlbedo": "rgba(95, 154, 58, 1.0)", "materialClass": "fabric", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_vine_0_58.add(mesh_vine_0_58);
  meshes["vine_0"] = mesh_vine_0_58;
  colliders["vine_0"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["vine_0"] ??= [];
  destructionGroups["vine_0"].push(node_vine_0_58);

  const endpoint_facade_1_59 = makeAttachmentEndpoint(null);
  const node_facade_1_59 = new THREE.Group();
  node_facade_1_59.name = "Upper floor front wall__pivot";
  node_facade_1_59.scale.set(1, 1, 1);
  if (endpoint_facade_1_59) {
    node_facade_1_59.position.copy(endpoint_facade_1_59.start);
    node_facade_1_59.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_facade_1_59.position.set(0.0, 1.370000000000001, 4.5);
    node_facade_1_59.rotation.set(-0.0, 0.0, -0.0);
  }
  node_facade_1_59.userData.sculptComponent = {"id": "facade_1", "name": "Upper floor front wall", "level": "macro", "role": "body", "importance": 0.8, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shell", "attachment": null, "dimensions": {"width": 3.5, "height": 2.75, "depth": 0.1, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, 1.370000000000001, 4.5], "rotation": [-0.0, 0.0, -0.0], "scale": [3.5, 2.75, 0.1]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "facade_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wall"}}, "material": "wall", "materialLayers": ["wall"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(138, 168, 106, 1.0)", "secondaryAlbedo": "rgba(167, 165, 138, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_facade_1_59.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "facade_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wall"}};
  (nodes["shell"] ?? root).add(node_facade_1_59);
  nodes["facade_1"] = node_facade_1_59;
  const mesh_facade_1_59Geometry = endpoint_facade_1_59
    ? new THREE.CylinderGeometry(endpoint_facade_1_59.endRadius, endpoint_facade_1_59.baseRadius, endpoint_facade_1_59.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_facade_1_59) {
    mesh_facade_1_59Geometry.scale(3.5, 2.75, 0.1);
  }
  const mesh_facade_1_59 = new THREE.Mesh(
    mesh_facade_1_59Geometry,
    materialMap["wall"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_facade_1_59.name = "Upper floor front wall";
  if (endpoint_facade_1_59) {
    mesh_facade_1_59.position.copy(endpoint_facade_1_59.midpoint);
    mesh_facade_1_59.quaternion.copy(endpoint_facade_1_59.quaternion);
  }
  mesh_facade_1_59.castShadow = options.castShadow ?? true;
  mesh_facade_1_59.receiveShadow = options.receiveShadow ?? true;
  mesh_facade_1_59.userData.sculptComponent = {"id": "facade_1", "name": "Upper floor front wall", "level": "macro", "role": "body", "importance": 0.8, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shell", "attachment": null, "dimensions": {"width": 3.5, "height": 2.75, "depth": 0.1, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, 1.370000000000001, 4.5], "rotation": [-0.0, 0.0, -0.0], "scale": [3.5, 2.75, 0.1]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "facade_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wall"}}, "material": "wall", "materialLayers": ["wall"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(138, 168, 106, 1.0)", "secondaryAlbedo": "rgba(167, 165, 138, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_facade_1_59.add(mesh_facade_1_59);
  meshes["facade_1"] = mesh_facade_1_59;
  colliders["facade_1"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["facade_1"] ??= [];
  destructionGroups["facade_1"].push(node_facade_1_59);

  const endpoint_door_1_60 = makeAttachmentEndpoint(null);
  const node_door_1_60 = new THREE.Group();
  node_door_1_60.name = "Open louvred shutters__pivot";
  node_door_1_60.scale.set(1, 1, 1);
  if (endpoint_door_1_60) {
    node_door_1_60.position.copy(endpoint_door_1_60.start);
    node_door_1_60.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_door_1_60.position.set(0.0, 1.1000000000000014, 4.56);
    node_door_1_60.rotation.set(-0.0, 0.0, -0.0);
  }
  node_door_1_60.userData.sculptComponent = {"id": "door_1", "name": "Open louvred shutters", "level": "meso", "role": "body", "importance": 0.8, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shell", "attachment": null, "dimensions": {"width": 1.8, "height": 2.0, "depth": 0.05, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, 1.1000000000000014, 4.56], "rotation": [-0.0, 0.0, -0.0], "scale": [1.8, 2.0, 0.05]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "door_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "shutter"}}, "material": "shutter", "materialLayers": ["shutter"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "louvre-1", "kind": "ridge", "description": "horizontal louvres"}], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(122, 74, 44, 1.0)", "secondaryAlbedo": "rgba(122, 74, 44, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_door_1_60.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "door_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "shutter"}};
  (nodes["shell"] ?? root).add(node_door_1_60);
  nodes["door_1"] = node_door_1_60;
  const mesh_door_1_60Geometry = endpoint_door_1_60
    ? new THREE.CylinderGeometry(endpoint_door_1_60.endRadius, endpoint_door_1_60.baseRadius, endpoint_door_1_60.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_door_1_60) {
    mesh_door_1_60Geometry.scale(1.8, 2.0, 0.05);
  }
  const mesh_door_1_60 = new THREE.Mesh(
    mesh_door_1_60Geometry,
    materialMap["shutter"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_door_1_60.name = "Open louvred shutters";
  if (endpoint_door_1_60) {
    mesh_door_1_60.position.copy(endpoint_door_1_60.midpoint);
    mesh_door_1_60.quaternion.copy(endpoint_door_1_60.quaternion);
  }
  mesh_door_1_60.castShadow = options.castShadow ?? true;
  mesh_door_1_60.receiveShadow = options.receiveShadow ?? true;
  mesh_door_1_60.userData.sculptComponent = {"id": "door_1", "name": "Open louvred shutters", "level": "meso", "role": "body", "importance": 0.8, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shell", "attachment": null, "dimensions": {"width": 1.8, "height": 2.0, "depth": 0.05, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, 1.1000000000000014, 4.56], "rotation": [-0.0, 0.0, -0.0], "scale": [1.8, 2.0, 0.05]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "door_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "shutter"}}, "material": "shutter", "materialLayers": ["shutter"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "louvre-1", "kind": "ridge", "description": "horizontal louvres"}], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(122, 74, 44, 1.0)", "secondaryAlbedo": "rgba(122, 74, 44, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_door_1_60.add(mesh_door_1_60);
  meshes["door_1"] = mesh_door_1_60;
  colliders["door_1"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["door_1"] ??= [];
  destructionGroups["door_1"].push(node_door_1_60);

  const endpoint_dark_1_61 = makeAttachmentEndpoint(null);
  const node_dark_1_61 = new THREE.Group();
  node_dark_1_61.name = "Dark doorway gap__pivot";
  node_dark_1_61.scale.set(1, 1, 1);
  if (endpoint_dark_1_61) {
    node_dark_1_61.position.copy(endpoint_dark_1_61.start);
    node_dark_1_61.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_dark_1_61.position.set(0.3, -0.10000000000000053, 0.03999999999999998);
    node_dark_1_61.rotation.set(-0.0, 0.0, -0.0);
  }
  node_dark_1_61.userData.sculptComponent = {"id": "dark_1", "name": "Dark doorway gap", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "door_1", "attachment": null, "dimensions": {"width": 0.4, "height": 1.8, "depth": 0.02, "units": "m", "confidence": 0.8}, "transform": {"position": [0.3, -0.10000000000000053, 0.03999999999999998], "rotation": [-0.0, 0.0, -0.0], "scale": [0.4, 1.8, 0.02]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "dark_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "interior"}}, "material": "interior", "materialLayers": ["interior"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(106, 82, 64, 1.0)", "secondaryAlbedo": "rgba(106, 82, 64, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_dark_1_61.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "dark_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "interior"}};
  (nodes["door_1"] ?? root).add(node_dark_1_61);
  nodes["dark_1"] = node_dark_1_61;
  const mesh_dark_1_61Geometry = endpoint_dark_1_61
    ? new THREE.CylinderGeometry(endpoint_dark_1_61.endRadius, endpoint_dark_1_61.baseRadius, endpoint_dark_1_61.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_dark_1_61) {
    mesh_dark_1_61Geometry.scale(0.4, 1.8, 0.02);
  }
  const mesh_dark_1_61 = new THREE.Mesh(
    mesh_dark_1_61Geometry,
    materialMap["interior"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_dark_1_61.name = "Dark doorway gap";
  if (endpoint_dark_1_61) {
    mesh_dark_1_61.position.copy(endpoint_dark_1_61.midpoint);
    mesh_dark_1_61.quaternion.copy(endpoint_dark_1_61.quaternion);
  }
  mesh_dark_1_61.castShadow = options.castShadow ?? true;
  mesh_dark_1_61.receiveShadow = options.receiveShadow ?? true;
  mesh_dark_1_61.userData.sculptComponent = {"id": "dark_1", "name": "Dark doorway gap", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "door_1", "attachment": null, "dimensions": {"width": 0.4, "height": 1.8, "depth": 0.02, "units": "m", "confidence": 0.8}, "transform": {"position": [0.3, -0.10000000000000053, 0.03999999999999998], "rotation": [-0.0, 0.0, -0.0], "scale": [0.4, 1.8, 0.02]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "dark_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "interior"}}, "material": "interior", "materialLayers": ["interior"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(106, 82, 64, 1.0)", "secondaryAlbedo": "rgba(106, 82, 64, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_dark_1_61.add(mesh_dark_1_61);
  meshes["dark_1"] = mesh_dark_1_61;
  colliders["dark_1"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["dark_1"] ??= [];
  destructionGroups["dark_1"].push(node_dark_1_61);

  const endpoint_cage_floor_1_62 = makeAttachmentEndpoint(null);
  const node_cage_floor_1_62 = new THREE.Group();
  node_cage_floor_1_62.name = "Cage balcony floor__pivot";
  node_cage_floor_1_62.scale.set(1, 1, 1);
  if (endpoint_cage_floor_1_62) {
    node_cage_floor_1_62.position.copy(endpoint_cage_floor_1_62.start);
    node_cage_floor_1_62.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_cage_floor_1_62.position.set(0.0, 0.08000000000000096, 4.8999999999999995);
    node_cage_floor_1_62.rotation.set(-0.0, 0.0, -0.0);
  }
  node_cage_floor_1_62.userData.sculptComponent = {"id": "cage_floor_1", "name": "Cage balcony floor", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shell", "attachment": null, "dimensions": {"width": 3.4, "height": 0.08, "depth": 0.7, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, 0.08000000000000096, 4.8999999999999995], "rotation": [-0.0, 0.0, -0.0], "scale": [3.4, 0.08, 0.7]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "cage_floor_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "iron"}}, "material": "iron", "materialLayers": ["iron"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(74, 64, 56, 1.0)", "secondaryAlbedo": "rgba(74, 64, 56, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_cage_floor_1_62.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "cage_floor_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "iron"}};
  (nodes["shell"] ?? root).add(node_cage_floor_1_62);
  nodes["cage_floor_1"] = node_cage_floor_1_62;
  const mesh_cage_floor_1_62Geometry = endpoint_cage_floor_1_62
    ? new THREE.CylinderGeometry(endpoint_cage_floor_1_62.endRadius, endpoint_cage_floor_1_62.baseRadius, endpoint_cage_floor_1_62.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_cage_floor_1_62) {
    mesh_cage_floor_1_62Geometry.scale(3.4, 0.08, 0.7);
  }
  const mesh_cage_floor_1_62 = new THREE.Mesh(
    mesh_cage_floor_1_62Geometry,
    materialMap["iron"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_cage_floor_1_62.name = "Cage balcony floor";
  if (endpoint_cage_floor_1_62) {
    mesh_cage_floor_1_62.position.copy(endpoint_cage_floor_1_62.midpoint);
    mesh_cage_floor_1_62.quaternion.copy(endpoint_cage_floor_1_62.quaternion);
  }
  mesh_cage_floor_1_62.castShadow = options.castShadow ?? true;
  mesh_cage_floor_1_62.receiveShadow = options.receiveShadow ?? true;
  mesh_cage_floor_1_62.userData.sculptComponent = {"id": "cage_floor_1", "name": "Cage balcony floor", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shell", "attachment": null, "dimensions": {"width": 3.4, "height": 0.08, "depth": 0.7, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, 0.08000000000000096, 4.8999999999999995], "rotation": [-0.0, 0.0, -0.0], "scale": [3.4, 0.08, 0.7]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "cage_floor_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "iron"}}, "material": "iron", "materialLayers": ["iron"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(74, 64, 56, 1.0)", "secondaryAlbedo": "rgba(74, 64, 56, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_cage_floor_1_62.add(mesh_cage_floor_1_62);
  meshes["cage_floor_1"] = mesh_cage_floor_1_62;
  colliders["cage_floor_1"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["cage_floor_1"] ??= [];
  destructionGroups["cage_floor_1"].push(node_cage_floor_1_62);

  const endpoint_cage_top_1_63 = makeAttachmentEndpoint(null);
  const node_cage_top_1_63 = new THREE.Group();
  node_cage_top_1_63.name = "Cage top rail__pivot";
  node_cage_top_1_63.scale.set(1, 1, 1);
  if (endpoint_cage_top_1_63) {
    node_cage_top_1_63.position.copy(endpoint_cage_top_1_63.start);
    node_cage_top_1_63.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_cage_top_1_63.position.set(0.0, 2.4699999999999998, 0.0);
    node_cage_top_1_63.rotation.set(-0.0, 0.0, -0.0);
  }
  node_cage_top_1_63.userData.sculptComponent = {"id": "cage_top_1", "name": "Cage top rail", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "cage_floor_1", "attachment": null, "dimensions": {"width": 3.4, "height": 0.06, "depth": 0.7, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, 2.4699999999999998, 0.0], "rotation": [-0.0, 0.0, -0.0], "scale": [3.4, 0.06, 0.7]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "cage_top_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "iron"}}, "material": "iron", "materialLayers": ["iron"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(74, 64, 56, 1.0)", "secondaryAlbedo": "rgba(74, 64, 56, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_cage_top_1_63.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "cage_top_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "iron"}};
  (nodes["cage_floor_1"] ?? root).add(node_cage_top_1_63);
  nodes["cage_top_1"] = node_cage_top_1_63;
  const mesh_cage_top_1_63Geometry = endpoint_cage_top_1_63
    ? new THREE.CylinderGeometry(endpoint_cage_top_1_63.endRadius, endpoint_cage_top_1_63.baseRadius, endpoint_cage_top_1_63.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_cage_top_1_63) {
    mesh_cage_top_1_63Geometry.scale(3.4, 0.06, 0.7);
  }
  const mesh_cage_top_1_63 = new THREE.Mesh(
    mesh_cage_top_1_63Geometry,
    materialMap["iron"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_cage_top_1_63.name = "Cage top rail";
  if (endpoint_cage_top_1_63) {
    mesh_cage_top_1_63.position.copy(endpoint_cage_top_1_63.midpoint);
    mesh_cage_top_1_63.quaternion.copy(endpoint_cage_top_1_63.quaternion);
  }
  mesh_cage_top_1_63.castShadow = options.castShadow ?? true;
  mesh_cage_top_1_63.receiveShadow = options.receiveShadow ?? true;
  mesh_cage_top_1_63.userData.sculptComponent = {"id": "cage_top_1", "name": "Cage top rail", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "cage_floor_1", "attachment": null, "dimensions": {"width": 3.4, "height": 0.06, "depth": 0.7, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, 2.4699999999999998, 0.0], "rotation": [-0.0, 0.0, -0.0], "scale": [3.4, 0.06, 0.7]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "cage_top_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "iron"}}, "material": "iron", "materialLayers": ["iron"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(74, 64, 56, 1.0)", "secondaryAlbedo": "rgba(74, 64, 56, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_cage_top_1_63.add(mesh_cage_top_1_63);
  meshes["cage_top_1"] = mesh_cage_top_1_63;
  colliders["cage_top_1"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["cage_top_1"] ??= [];
  destructionGroups["cage_top_1"].push(node_cage_top_1_63);

  const attachment_bar_1_0_64 = {"parentId": "cage_floor_1", "parentSocket": "cage_floor_1-surface", "localStart": [-1.65, -0.0050000000000003375, 0.33999999999999997], "localEnd": [-1.65, 2.445, 0.33999999999999997], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.015, "endRadius": 0.015, "evidenceRefs": ["full-object"]};
  const endpoint_bar_1_0_64 = makeAttachmentEndpoint(attachment_bar_1_0_64);
  const node_bar_1_0_64 = new THREE.Group();
  node_bar_1_0_64.name = "Iron cage vertical bar__pivot";
  node_bar_1_0_64.scale.set(1, 1, 1);
  if (endpoint_bar_1_0_64) {
    node_bar_1_0_64.position.copy(endpoint_bar_1_0_64.start);
    node_bar_1_0_64.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_bar_1_0_64.position.set(-1.65, 1.2199999999999998, 0.33999999999999997);
    node_bar_1_0_64.rotation.set(0.0, 0.0, 0.0);
  }
  node_bar_1_0_64.userData.sculptComponent = {"id": "bar_1_0", "name": "Iron cage vertical bar", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "cage_floor_1", "attachment": {"parentId": "cage_floor_1", "parentSocket": "cage_floor_1-surface", "localStart": [-1.65, -0.0050000000000003375, 0.33999999999999997], "localEnd": [-1.65, 2.445, 0.33999999999999997], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.015, "endRadius": 0.015, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.03, "height": 2.45, "depth": 0.03, "units": "m", "confidence": 0.8}, "transform": {"position": [-1.65, 1.2199999999999998, 0.33999999999999997], "rotation": [0, 0, 0], "scale": [0.03, 2.45, 0.03]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "bar_1_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "iron"}}, "material": "iron", "materialLayers": ["iron"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(74, 64, 56, 1.0)", "secondaryAlbedo": "rgba(74, 64, 56, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_bar_1_0_64.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "bar_1_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "iron"}};
  (nodes["cage_floor_1"] ?? root).add(node_bar_1_0_64);
  nodes["bar_1_0"] = node_bar_1_0_64;
  const mesh_bar_1_0_64Geometry = endpoint_bar_1_0_64
    ? new THREE.CylinderGeometry(endpoint_bar_1_0_64.endRadius, endpoint_bar_1_0_64.baseRadius, endpoint_bar_1_0_64.length, 16, 6)
    : new THREE.CylinderGeometry(0.5, 0.5, 1, 24, 8);
  if (!endpoint_bar_1_0_64) {
    mesh_bar_1_0_64Geometry.scale(0.03, 2.45, 0.03);
  }
  const mesh_bar_1_0_64 = new THREE.Mesh(
    mesh_bar_1_0_64Geometry,
    materialMap["iron"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_bar_1_0_64.name = "Iron cage vertical bar";
  if (endpoint_bar_1_0_64) {
    mesh_bar_1_0_64.position.copy(endpoint_bar_1_0_64.midpoint);
    mesh_bar_1_0_64.quaternion.copy(endpoint_bar_1_0_64.quaternion);
  }
  mesh_bar_1_0_64.castShadow = options.castShadow ?? true;
  mesh_bar_1_0_64.receiveShadow = options.receiveShadow ?? true;
  mesh_bar_1_0_64.userData.sculptComponent = {"id": "bar_1_0", "name": "Iron cage vertical bar", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "cage_floor_1", "attachment": {"parentId": "cage_floor_1", "parentSocket": "cage_floor_1-surface", "localStart": [-1.65, -0.0050000000000003375, 0.33999999999999997], "localEnd": [-1.65, 2.445, 0.33999999999999997], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.015, "endRadius": 0.015, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.03, "height": 2.45, "depth": 0.03, "units": "m", "confidence": 0.8}, "transform": {"position": [-1.65, 1.2199999999999998, 0.33999999999999997], "rotation": [0, 0, 0], "scale": [0.03, 2.45, 0.03]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "bar_1_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "iron"}}, "material": "iron", "materialLayers": ["iron"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(74, 64, 56, 1.0)", "secondaryAlbedo": "rgba(74, 64, 56, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_bar_1_0_64.add(mesh_bar_1_0_64);
  meshes["bar_1_0"] = mesh_bar_1_0_64;
  colliders["bar_1_0"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["bar_1_0"] ??= [];
  destructionGroups["bar_1_0"].push(node_bar_1_0_64);

  const attachment_bar_1_1_65 = {"parentId": "cage_floor_1", "parentSocket": "cage_floor_1-surface", "localStart": [-1.4142857142857141, -0.0050000000000003375, 0.33999999999999997], "localEnd": [-1.4142857142857141, 2.445, 0.33999999999999997], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.015, "endRadius": 0.015, "evidenceRefs": ["full-object"]};
  const endpoint_bar_1_1_65 = makeAttachmentEndpoint(attachment_bar_1_1_65);
  const node_bar_1_1_65 = new THREE.Group();
  node_bar_1_1_65.name = "Iron cage vertical bar__pivot";
  node_bar_1_1_65.scale.set(1, 1, 1);
  if (endpoint_bar_1_1_65) {
    node_bar_1_1_65.position.copy(endpoint_bar_1_1_65.start);
    node_bar_1_1_65.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_bar_1_1_65.position.set(-1.4142857142857141, 1.2199999999999998, 0.33999999999999997);
    node_bar_1_1_65.rotation.set(0.0, 0.0, 0.0);
  }
  node_bar_1_1_65.userData.sculptComponent = {"id": "bar_1_1", "name": "Iron cage vertical bar", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "cage_floor_1", "attachment": {"parentId": "cage_floor_1", "parentSocket": "cage_floor_1-surface", "localStart": [-1.4142857142857141, -0.0050000000000003375, 0.33999999999999997], "localEnd": [-1.4142857142857141, 2.445, 0.33999999999999997], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.015, "endRadius": 0.015, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.03, "height": 2.45, "depth": 0.03, "units": "m", "confidence": 0.8}, "transform": {"position": [-1.4142857142857141, 1.2199999999999998, 0.33999999999999997], "rotation": [0, 0, 0], "scale": [0.03, 2.45, 0.03]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "bar_1_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "iron"}}, "material": "iron", "materialLayers": ["iron"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(74, 64, 56, 1.0)", "secondaryAlbedo": "rgba(74, 64, 56, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_bar_1_1_65.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "bar_1_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "iron"}};
  (nodes["cage_floor_1"] ?? root).add(node_bar_1_1_65);
  nodes["bar_1_1"] = node_bar_1_1_65;
  const mesh_bar_1_1_65Geometry = endpoint_bar_1_1_65
    ? new THREE.CylinderGeometry(endpoint_bar_1_1_65.endRadius, endpoint_bar_1_1_65.baseRadius, endpoint_bar_1_1_65.length, 16, 6)
    : new THREE.CylinderGeometry(0.5, 0.5, 1, 24, 8);
  if (!endpoint_bar_1_1_65) {
    mesh_bar_1_1_65Geometry.scale(0.03, 2.45, 0.03);
  }
  const mesh_bar_1_1_65 = new THREE.Mesh(
    mesh_bar_1_1_65Geometry,
    materialMap["iron"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_bar_1_1_65.name = "Iron cage vertical bar";
  if (endpoint_bar_1_1_65) {
    mesh_bar_1_1_65.position.copy(endpoint_bar_1_1_65.midpoint);
    mesh_bar_1_1_65.quaternion.copy(endpoint_bar_1_1_65.quaternion);
  }
  mesh_bar_1_1_65.castShadow = options.castShadow ?? true;
  mesh_bar_1_1_65.receiveShadow = options.receiveShadow ?? true;
  mesh_bar_1_1_65.userData.sculptComponent = {"id": "bar_1_1", "name": "Iron cage vertical bar", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "cage_floor_1", "attachment": {"parentId": "cage_floor_1", "parentSocket": "cage_floor_1-surface", "localStart": [-1.4142857142857141, -0.0050000000000003375, 0.33999999999999997], "localEnd": [-1.4142857142857141, 2.445, 0.33999999999999997], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.015, "endRadius": 0.015, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.03, "height": 2.45, "depth": 0.03, "units": "m", "confidence": 0.8}, "transform": {"position": [-1.4142857142857141, 1.2199999999999998, 0.33999999999999997], "rotation": [0, 0, 0], "scale": [0.03, 2.45, 0.03]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "bar_1_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "iron"}}, "material": "iron", "materialLayers": ["iron"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(74, 64, 56, 1.0)", "secondaryAlbedo": "rgba(74, 64, 56, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_bar_1_1_65.add(mesh_bar_1_1_65);
  meshes["bar_1_1"] = mesh_bar_1_1_65;
  colliders["bar_1_1"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["bar_1_1"] ??= [];
  destructionGroups["bar_1_1"].push(node_bar_1_1_65);

  const attachment_bar_1_2_66 = {"parentId": "cage_floor_1", "parentSocket": "cage_floor_1-surface", "localStart": [-1.1785714285714284, -0.0050000000000003375, 0.33999999999999997], "localEnd": [-1.1785714285714284, 2.445, 0.33999999999999997], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.015, "endRadius": 0.015, "evidenceRefs": ["full-object"]};
  const endpoint_bar_1_2_66 = makeAttachmentEndpoint(attachment_bar_1_2_66);
  const node_bar_1_2_66 = new THREE.Group();
  node_bar_1_2_66.name = "Iron cage vertical bar__pivot";
  node_bar_1_2_66.scale.set(1, 1, 1);
  if (endpoint_bar_1_2_66) {
    node_bar_1_2_66.position.copy(endpoint_bar_1_2_66.start);
    node_bar_1_2_66.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_bar_1_2_66.position.set(-1.1785714285714284, 1.2199999999999998, 0.33999999999999997);
    node_bar_1_2_66.rotation.set(0.0, 0.0, 0.0);
  }
  node_bar_1_2_66.userData.sculptComponent = {"id": "bar_1_2", "name": "Iron cage vertical bar", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "cage_floor_1", "attachment": {"parentId": "cage_floor_1", "parentSocket": "cage_floor_1-surface", "localStart": [-1.1785714285714284, -0.0050000000000003375, 0.33999999999999997], "localEnd": [-1.1785714285714284, 2.445, 0.33999999999999997], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.015, "endRadius": 0.015, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.03, "height": 2.45, "depth": 0.03, "units": "m", "confidence": 0.8}, "transform": {"position": [-1.1785714285714284, 1.2199999999999998, 0.33999999999999997], "rotation": [0, 0, 0], "scale": [0.03, 2.45, 0.03]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "bar_1_2", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "iron"}}, "material": "iron", "materialLayers": ["iron"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(74, 64, 56, 1.0)", "secondaryAlbedo": "rgba(74, 64, 56, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_bar_1_2_66.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "bar_1_2", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "iron"}};
  (nodes["cage_floor_1"] ?? root).add(node_bar_1_2_66);
  nodes["bar_1_2"] = node_bar_1_2_66;
  const mesh_bar_1_2_66Geometry = endpoint_bar_1_2_66
    ? new THREE.CylinderGeometry(endpoint_bar_1_2_66.endRadius, endpoint_bar_1_2_66.baseRadius, endpoint_bar_1_2_66.length, 16, 6)
    : new THREE.CylinderGeometry(0.5, 0.5, 1, 24, 8);
  if (!endpoint_bar_1_2_66) {
    mesh_bar_1_2_66Geometry.scale(0.03, 2.45, 0.03);
  }
  const mesh_bar_1_2_66 = new THREE.Mesh(
    mesh_bar_1_2_66Geometry,
    materialMap["iron"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_bar_1_2_66.name = "Iron cage vertical bar";
  if (endpoint_bar_1_2_66) {
    mesh_bar_1_2_66.position.copy(endpoint_bar_1_2_66.midpoint);
    mesh_bar_1_2_66.quaternion.copy(endpoint_bar_1_2_66.quaternion);
  }
  mesh_bar_1_2_66.castShadow = options.castShadow ?? true;
  mesh_bar_1_2_66.receiveShadow = options.receiveShadow ?? true;
  mesh_bar_1_2_66.userData.sculptComponent = {"id": "bar_1_2", "name": "Iron cage vertical bar", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "cage_floor_1", "attachment": {"parentId": "cage_floor_1", "parentSocket": "cage_floor_1-surface", "localStart": [-1.1785714285714284, -0.0050000000000003375, 0.33999999999999997], "localEnd": [-1.1785714285714284, 2.445, 0.33999999999999997], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.015, "endRadius": 0.015, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.03, "height": 2.45, "depth": 0.03, "units": "m", "confidence": 0.8}, "transform": {"position": [-1.1785714285714284, 1.2199999999999998, 0.33999999999999997], "rotation": [0, 0, 0], "scale": [0.03, 2.45, 0.03]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "bar_1_2", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "iron"}}, "material": "iron", "materialLayers": ["iron"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(74, 64, 56, 1.0)", "secondaryAlbedo": "rgba(74, 64, 56, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_bar_1_2_66.add(mesh_bar_1_2_66);
  meshes["bar_1_2"] = mesh_bar_1_2_66;
  colliders["bar_1_2"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["bar_1_2"] ??= [];
  destructionGroups["bar_1_2"].push(node_bar_1_2_66);

  const attachment_bar_1_3_67 = {"parentId": "cage_floor_1", "parentSocket": "cage_floor_1-surface", "localStart": [-0.9428571428571428, -0.0050000000000003375, 0.33999999999999997], "localEnd": [-0.9428571428571428, 2.445, 0.33999999999999997], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.015, "endRadius": 0.015, "evidenceRefs": ["full-object"]};
  const endpoint_bar_1_3_67 = makeAttachmentEndpoint(attachment_bar_1_3_67);
  const node_bar_1_3_67 = new THREE.Group();
  node_bar_1_3_67.name = "Iron cage vertical bar__pivot";
  node_bar_1_3_67.scale.set(1, 1, 1);
  if (endpoint_bar_1_3_67) {
    node_bar_1_3_67.position.copy(endpoint_bar_1_3_67.start);
    node_bar_1_3_67.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_bar_1_3_67.position.set(-0.9428571428571428, 1.2199999999999998, 0.33999999999999997);
    node_bar_1_3_67.rotation.set(0.0, 0.0, 0.0);
  }
  node_bar_1_3_67.userData.sculptComponent = {"id": "bar_1_3", "name": "Iron cage vertical bar", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "cage_floor_1", "attachment": {"parentId": "cage_floor_1", "parentSocket": "cage_floor_1-surface", "localStart": [-0.9428571428571428, -0.0050000000000003375, 0.33999999999999997], "localEnd": [-0.9428571428571428, 2.445, 0.33999999999999997], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.015, "endRadius": 0.015, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.03, "height": 2.45, "depth": 0.03, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.9428571428571428, 1.2199999999999998, 0.33999999999999997], "rotation": [0, 0, 0], "scale": [0.03, 2.45, 0.03]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "bar_1_3", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "iron"}}, "material": "iron", "materialLayers": ["iron"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(74, 64, 56, 1.0)", "secondaryAlbedo": "rgba(74, 64, 56, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_bar_1_3_67.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "bar_1_3", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "iron"}};
  (nodes["cage_floor_1"] ?? root).add(node_bar_1_3_67);
  nodes["bar_1_3"] = node_bar_1_3_67;
  const mesh_bar_1_3_67Geometry = endpoint_bar_1_3_67
    ? new THREE.CylinderGeometry(endpoint_bar_1_3_67.endRadius, endpoint_bar_1_3_67.baseRadius, endpoint_bar_1_3_67.length, 16, 6)
    : new THREE.CylinderGeometry(0.5, 0.5, 1, 24, 8);
  if (!endpoint_bar_1_3_67) {
    mesh_bar_1_3_67Geometry.scale(0.03, 2.45, 0.03);
  }
  const mesh_bar_1_3_67 = new THREE.Mesh(
    mesh_bar_1_3_67Geometry,
    materialMap["iron"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_bar_1_3_67.name = "Iron cage vertical bar";
  if (endpoint_bar_1_3_67) {
    mesh_bar_1_3_67.position.copy(endpoint_bar_1_3_67.midpoint);
    mesh_bar_1_3_67.quaternion.copy(endpoint_bar_1_3_67.quaternion);
  }
  mesh_bar_1_3_67.castShadow = options.castShadow ?? true;
  mesh_bar_1_3_67.receiveShadow = options.receiveShadow ?? true;
  mesh_bar_1_3_67.userData.sculptComponent = {"id": "bar_1_3", "name": "Iron cage vertical bar", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "cage_floor_1", "attachment": {"parentId": "cage_floor_1", "parentSocket": "cage_floor_1-surface", "localStart": [-0.9428571428571428, -0.0050000000000003375, 0.33999999999999997], "localEnd": [-0.9428571428571428, 2.445, 0.33999999999999997], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.015, "endRadius": 0.015, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.03, "height": 2.45, "depth": 0.03, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.9428571428571428, 1.2199999999999998, 0.33999999999999997], "rotation": [0, 0, 0], "scale": [0.03, 2.45, 0.03]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "bar_1_3", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "iron"}}, "material": "iron", "materialLayers": ["iron"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(74, 64, 56, 1.0)", "secondaryAlbedo": "rgba(74, 64, 56, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_bar_1_3_67.add(mesh_bar_1_3_67);
  meshes["bar_1_3"] = mesh_bar_1_3_67;
  colliders["bar_1_3"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["bar_1_3"] ??= [];
  destructionGroups["bar_1_3"].push(node_bar_1_3_67);

  const attachment_bar_1_4_68 = {"parentId": "cage_floor_1", "parentSocket": "cage_floor_1-surface", "localStart": [-0.7071428571428571, -0.0050000000000003375, 0.33999999999999997], "localEnd": [-0.7071428571428571, 2.445, 0.33999999999999997], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.015, "endRadius": 0.015, "evidenceRefs": ["full-object"]};
  const endpoint_bar_1_4_68 = makeAttachmentEndpoint(attachment_bar_1_4_68);
  const node_bar_1_4_68 = new THREE.Group();
  node_bar_1_4_68.name = "Iron cage vertical bar__pivot";
  node_bar_1_4_68.scale.set(1, 1, 1);
  if (endpoint_bar_1_4_68) {
    node_bar_1_4_68.position.copy(endpoint_bar_1_4_68.start);
    node_bar_1_4_68.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_bar_1_4_68.position.set(-0.7071428571428571, 1.2199999999999998, 0.33999999999999997);
    node_bar_1_4_68.rotation.set(0.0, 0.0, 0.0);
  }
  node_bar_1_4_68.userData.sculptComponent = {"id": "bar_1_4", "name": "Iron cage vertical bar", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "cage_floor_1", "attachment": {"parentId": "cage_floor_1", "parentSocket": "cage_floor_1-surface", "localStart": [-0.7071428571428571, -0.0050000000000003375, 0.33999999999999997], "localEnd": [-0.7071428571428571, 2.445, 0.33999999999999997], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.015, "endRadius": 0.015, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.03, "height": 2.45, "depth": 0.03, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.7071428571428571, 1.2199999999999998, 0.33999999999999997], "rotation": [0, 0, 0], "scale": [0.03, 2.45, 0.03]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "bar_1_4", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "iron"}}, "material": "iron", "materialLayers": ["iron"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(74, 64, 56, 1.0)", "secondaryAlbedo": "rgba(74, 64, 56, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_bar_1_4_68.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "bar_1_4", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "iron"}};
  (nodes["cage_floor_1"] ?? root).add(node_bar_1_4_68);
  nodes["bar_1_4"] = node_bar_1_4_68;
  const mesh_bar_1_4_68Geometry = endpoint_bar_1_4_68
    ? new THREE.CylinderGeometry(endpoint_bar_1_4_68.endRadius, endpoint_bar_1_4_68.baseRadius, endpoint_bar_1_4_68.length, 16, 6)
    : new THREE.CylinderGeometry(0.5, 0.5, 1, 24, 8);
  if (!endpoint_bar_1_4_68) {
    mesh_bar_1_4_68Geometry.scale(0.03, 2.45, 0.03);
  }
  const mesh_bar_1_4_68 = new THREE.Mesh(
    mesh_bar_1_4_68Geometry,
    materialMap["iron"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_bar_1_4_68.name = "Iron cage vertical bar";
  if (endpoint_bar_1_4_68) {
    mesh_bar_1_4_68.position.copy(endpoint_bar_1_4_68.midpoint);
    mesh_bar_1_4_68.quaternion.copy(endpoint_bar_1_4_68.quaternion);
  }
  mesh_bar_1_4_68.castShadow = options.castShadow ?? true;
  mesh_bar_1_4_68.receiveShadow = options.receiveShadow ?? true;
  mesh_bar_1_4_68.userData.sculptComponent = {"id": "bar_1_4", "name": "Iron cage vertical bar", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "cage_floor_1", "attachment": {"parentId": "cage_floor_1", "parentSocket": "cage_floor_1-surface", "localStart": [-0.7071428571428571, -0.0050000000000003375, 0.33999999999999997], "localEnd": [-0.7071428571428571, 2.445, 0.33999999999999997], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.015, "endRadius": 0.015, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.03, "height": 2.45, "depth": 0.03, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.7071428571428571, 1.2199999999999998, 0.33999999999999997], "rotation": [0, 0, 0], "scale": [0.03, 2.45, 0.03]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "bar_1_4", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "iron"}}, "material": "iron", "materialLayers": ["iron"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(74, 64, 56, 1.0)", "secondaryAlbedo": "rgba(74, 64, 56, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_bar_1_4_68.add(mesh_bar_1_4_68);
  meshes["bar_1_4"] = mesh_bar_1_4_68;
  colliders["bar_1_4"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["bar_1_4"] ??= [];
  destructionGroups["bar_1_4"].push(node_bar_1_4_68);

  const attachment_bar_1_5_69 = {"parentId": "cage_floor_1", "parentSocket": "cage_floor_1-surface", "localStart": [-0.4714285714285713, -0.0050000000000003375, 0.33999999999999997], "localEnd": [-0.4714285714285713, 2.445, 0.33999999999999997], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.015, "endRadius": 0.015, "evidenceRefs": ["full-object"]};
  const endpoint_bar_1_5_69 = makeAttachmentEndpoint(attachment_bar_1_5_69);
  const node_bar_1_5_69 = new THREE.Group();
  node_bar_1_5_69.name = "Iron cage vertical bar__pivot";
  node_bar_1_5_69.scale.set(1, 1, 1);
  if (endpoint_bar_1_5_69) {
    node_bar_1_5_69.position.copy(endpoint_bar_1_5_69.start);
    node_bar_1_5_69.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_bar_1_5_69.position.set(-0.4714285714285713, 1.2199999999999998, 0.33999999999999997);
    node_bar_1_5_69.rotation.set(0.0, 0.0, 0.0);
  }
  node_bar_1_5_69.userData.sculptComponent = {"id": "bar_1_5", "name": "Iron cage vertical bar", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "cage_floor_1", "attachment": {"parentId": "cage_floor_1", "parentSocket": "cage_floor_1-surface", "localStart": [-0.4714285714285713, -0.0050000000000003375, 0.33999999999999997], "localEnd": [-0.4714285714285713, 2.445, 0.33999999999999997], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.015, "endRadius": 0.015, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.03, "height": 2.45, "depth": 0.03, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.4714285714285713, 1.2199999999999998, 0.33999999999999997], "rotation": [0, 0, 0], "scale": [0.03, 2.45, 0.03]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "bar_1_5", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "iron"}}, "material": "iron", "materialLayers": ["iron"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(74, 64, 56, 1.0)", "secondaryAlbedo": "rgba(74, 64, 56, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_bar_1_5_69.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "bar_1_5", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "iron"}};
  (nodes["cage_floor_1"] ?? root).add(node_bar_1_5_69);
  nodes["bar_1_5"] = node_bar_1_5_69;
  const mesh_bar_1_5_69Geometry = endpoint_bar_1_5_69
    ? new THREE.CylinderGeometry(endpoint_bar_1_5_69.endRadius, endpoint_bar_1_5_69.baseRadius, endpoint_bar_1_5_69.length, 16, 6)
    : new THREE.CylinderGeometry(0.5, 0.5, 1, 24, 8);
  if (!endpoint_bar_1_5_69) {
    mesh_bar_1_5_69Geometry.scale(0.03, 2.45, 0.03);
  }
  const mesh_bar_1_5_69 = new THREE.Mesh(
    mesh_bar_1_5_69Geometry,
    materialMap["iron"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_bar_1_5_69.name = "Iron cage vertical bar";
  if (endpoint_bar_1_5_69) {
    mesh_bar_1_5_69.position.copy(endpoint_bar_1_5_69.midpoint);
    mesh_bar_1_5_69.quaternion.copy(endpoint_bar_1_5_69.quaternion);
  }
  mesh_bar_1_5_69.castShadow = options.castShadow ?? true;
  mesh_bar_1_5_69.receiveShadow = options.receiveShadow ?? true;
  mesh_bar_1_5_69.userData.sculptComponent = {"id": "bar_1_5", "name": "Iron cage vertical bar", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "cage_floor_1", "attachment": {"parentId": "cage_floor_1", "parentSocket": "cage_floor_1-surface", "localStart": [-0.4714285714285713, -0.0050000000000003375, 0.33999999999999997], "localEnd": [-0.4714285714285713, 2.445, 0.33999999999999997], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.015, "endRadius": 0.015, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.03, "height": 2.45, "depth": 0.03, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.4714285714285713, 1.2199999999999998, 0.33999999999999997], "rotation": [0, 0, 0], "scale": [0.03, 2.45, 0.03]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "bar_1_5", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "iron"}}, "material": "iron", "materialLayers": ["iron"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(74, 64, 56, 1.0)", "secondaryAlbedo": "rgba(74, 64, 56, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_bar_1_5_69.add(mesh_bar_1_5_69);
  meshes["bar_1_5"] = mesh_bar_1_5_69;
  colliders["bar_1_5"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["bar_1_5"] ??= [];
  destructionGroups["bar_1_5"].push(node_bar_1_5_69);

  const attachment_bar_1_6_70 = {"parentId": "cage_floor_1", "parentSocket": "cage_floor_1-surface", "localStart": [-0.23571428571428577, -0.0050000000000003375, 0.33999999999999997], "localEnd": [-0.23571428571428577, 2.445, 0.33999999999999997], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.015, "endRadius": 0.015, "evidenceRefs": ["full-object"]};
  const endpoint_bar_1_6_70 = makeAttachmentEndpoint(attachment_bar_1_6_70);
  const node_bar_1_6_70 = new THREE.Group();
  node_bar_1_6_70.name = "Iron cage vertical bar__pivot";
  node_bar_1_6_70.scale.set(1, 1, 1);
  if (endpoint_bar_1_6_70) {
    node_bar_1_6_70.position.copy(endpoint_bar_1_6_70.start);
    node_bar_1_6_70.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_bar_1_6_70.position.set(-0.23571428571428577, 1.2199999999999998, 0.33999999999999997);
    node_bar_1_6_70.rotation.set(0.0, 0.0, 0.0);
  }
  node_bar_1_6_70.userData.sculptComponent = {"id": "bar_1_6", "name": "Iron cage vertical bar", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "cage_floor_1", "attachment": {"parentId": "cage_floor_1", "parentSocket": "cage_floor_1-surface", "localStart": [-0.23571428571428577, -0.0050000000000003375, 0.33999999999999997], "localEnd": [-0.23571428571428577, 2.445, 0.33999999999999997], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.015, "endRadius": 0.015, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.03, "height": 2.45, "depth": 0.03, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.23571428571428577, 1.2199999999999998, 0.33999999999999997], "rotation": [0, 0, 0], "scale": [0.03, 2.45, 0.03]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "bar_1_6", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "iron"}}, "material": "iron", "materialLayers": ["iron"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(74, 64, 56, 1.0)", "secondaryAlbedo": "rgba(74, 64, 56, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_bar_1_6_70.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "bar_1_6", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "iron"}};
  (nodes["cage_floor_1"] ?? root).add(node_bar_1_6_70);
  nodes["bar_1_6"] = node_bar_1_6_70;
  const mesh_bar_1_6_70Geometry = endpoint_bar_1_6_70
    ? new THREE.CylinderGeometry(endpoint_bar_1_6_70.endRadius, endpoint_bar_1_6_70.baseRadius, endpoint_bar_1_6_70.length, 16, 6)
    : new THREE.CylinderGeometry(0.5, 0.5, 1, 24, 8);
  if (!endpoint_bar_1_6_70) {
    mesh_bar_1_6_70Geometry.scale(0.03, 2.45, 0.03);
  }
  const mesh_bar_1_6_70 = new THREE.Mesh(
    mesh_bar_1_6_70Geometry,
    materialMap["iron"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_bar_1_6_70.name = "Iron cage vertical bar";
  if (endpoint_bar_1_6_70) {
    mesh_bar_1_6_70.position.copy(endpoint_bar_1_6_70.midpoint);
    mesh_bar_1_6_70.quaternion.copy(endpoint_bar_1_6_70.quaternion);
  }
  mesh_bar_1_6_70.castShadow = options.castShadow ?? true;
  mesh_bar_1_6_70.receiveShadow = options.receiveShadow ?? true;
  mesh_bar_1_6_70.userData.sculptComponent = {"id": "bar_1_6", "name": "Iron cage vertical bar", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "cage_floor_1", "attachment": {"parentId": "cage_floor_1", "parentSocket": "cage_floor_1-surface", "localStart": [-0.23571428571428577, -0.0050000000000003375, 0.33999999999999997], "localEnd": [-0.23571428571428577, 2.445, 0.33999999999999997], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.015, "endRadius": 0.015, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.03, "height": 2.45, "depth": 0.03, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.23571428571428577, 1.2199999999999998, 0.33999999999999997], "rotation": [0, 0, 0], "scale": [0.03, 2.45, 0.03]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "bar_1_6", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "iron"}}, "material": "iron", "materialLayers": ["iron"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(74, 64, 56, 1.0)", "secondaryAlbedo": "rgba(74, 64, 56, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_bar_1_6_70.add(mesh_bar_1_6_70);
  meshes["bar_1_6"] = mesh_bar_1_6_70;
  colliders["bar_1_6"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["bar_1_6"] ??= [];
  destructionGroups["bar_1_6"].push(node_bar_1_6_70);

  const attachment_bar_1_7_71 = {"parentId": "cage_floor_1", "parentSocket": "cage_floor_1-surface", "localStart": [0.0, -0.0050000000000003375, 0.33999999999999997], "localEnd": [0.0, 2.445, 0.33999999999999997], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.015, "endRadius": 0.015, "evidenceRefs": ["full-object"]};
  const endpoint_bar_1_7_71 = makeAttachmentEndpoint(attachment_bar_1_7_71);
  const node_bar_1_7_71 = new THREE.Group();
  node_bar_1_7_71.name = "Iron cage vertical bar__pivot";
  node_bar_1_7_71.scale.set(1, 1, 1);
  if (endpoint_bar_1_7_71) {
    node_bar_1_7_71.position.copy(endpoint_bar_1_7_71.start);
    node_bar_1_7_71.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_bar_1_7_71.position.set(0.0, 1.2199999999999998, 0.33999999999999997);
    node_bar_1_7_71.rotation.set(0.0, 0.0, 0.0);
  }
  node_bar_1_7_71.userData.sculptComponent = {"id": "bar_1_7", "name": "Iron cage vertical bar", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "cage_floor_1", "attachment": {"parentId": "cage_floor_1", "parentSocket": "cage_floor_1-surface", "localStart": [0.0, -0.0050000000000003375, 0.33999999999999997], "localEnd": [0.0, 2.445, 0.33999999999999997], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.015, "endRadius": 0.015, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.03, "height": 2.45, "depth": 0.03, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, 1.2199999999999998, 0.33999999999999997], "rotation": [0, 0, 0], "scale": [0.03, 2.45, 0.03]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "bar_1_7", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "iron"}}, "material": "iron", "materialLayers": ["iron"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(74, 64, 56, 1.0)", "secondaryAlbedo": "rgba(74, 64, 56, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_bar_1_7_71.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "bar_1_7", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "iron"}};
  (nodes["cage_floor_1"] ?? root).add(node_bar_1_7_71);
  nodes["bar_1_7"] = node_bar_1_7_71;
  const mesh_bar_1_7_71Geometry = endpoint_bar_1_7_71
    ? new THREE.CylinderGeometry(endpoint_bar_1_7_71.endRadius, endpoint_bar_1_7_71.baseRadius, endpoint_bar_1_7_71.length, 16, 6)
    : new THREE.CylinderGeometry(0.5, 0.5, 1, 24, 8);
  if (!endpoint_bar_1_7_71) {
    mesh_bar_1_7_71Geometry.scale(0.03, 2.45, 0.03);
  }
  const mesh_bar_1_7_71 = new THREE.Mesh(
    mesh_bar_1_7_71Geometry,
    materialMap["iron"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_bar_1_7_71.name = "Iron cage vertical bar";
  if (endpoint_bar_1_7_71) {
    mesh_bar_1_7_71.position.copy(endpoint_bar_1_7_71.midpoint);
    mesh_bar_1_7_71.quaternion.copy(endpoint_bar_1_7_71.quaternion);
  }
  mesh_bar_1_7_71.castShadow = options.castShadow ?? true;
  mesh_bar_1_7_71.receiveShadow = options.receiveShadow ?? true;
  mesh_bar_1_7_71.userData.sculptComponent = {"id": "bar_1_7", "name": "Iron cage vertical bar", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "cage_floor_1", "attachment": {"parentId": "cage_floor_1", "parentSocket": "cage_floor_1-surface", "localStart": [0.0, -0.0050000000000003375, 0.33999999999999997], "localEnd": [0.0, 2.445, 0.33999999999999997], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.015, "endRadius": 0.015, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.03, "height": 2.45, "depth": 0.03, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, 1.2199999999999998, 0.33999999999999997], "rotation": [0, 0, 0], "scale": [0.03, 2.45, 0.03]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "bar_1_7", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "iron"}}, "material": "iron", "materialLayers": ["iron"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(74, 64, 56, 1.0)", "secondaryAlbedo": "rgba(74, 64, 56, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_bar_1_7_71.add(mesh_bar_1_7_71);
  meshes["bar_1_7"] = mesh_bar_1_7_71;
  colliders["bar_1_7"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["bar_1_7"] ??= [];
  destructionGroups["bar_1_7"].push(node_bar_1_7_71);

  const attachment_bar_1_8_72 = {"parentId": "cage_floor_1", "parentSocket": "cage_floor_1-surface", "localStart": [0.23571428571428577, -0.0050000000000003375, 0.33999999999999997], "localEnd": [0.23571428571428577, 2.445, 0.33999999999999997], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.015, "endRadius": 0.015, "evidenceRefs": ["full-object"]};
  const endpoint_bar_1_8_72 = makeAttachmentEndpoint(attachment_bar_1_8_72);
  const node_bar_1_8_72 = new THREE.Group();
  node_bar_1_8_72.name = "Iron cage vertical bar__pivot";
  node_bar_1_8_72.scale.set(1, 1, 1);
  if (endpoint_bar_1_8_72) {
    node_bar_1_8_72.position.copy(endpoint_bar_1_8_72.start);
    node_bar_1_8_72.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_bar_1_8_72.position.set(0.23571428571428577, 1.2199999999999998, 0.33999999999999997);
    node_bar_1_8_72.rotation.set(0.0, 0.0, 0.0);
  }
  node_bar_1_8_72.userData.sculptComponent = {"id": "bar_1_8", "name": "Iron cage vertical bar", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "cage_floor_1", "attachment": {"parentId": "cage_floor_1", "parentSocket": "cage_floor_1-surface", "localStart": [0.23571428571428577, -0.0050000000000003375, 0.33999999999999997], "localEnd": [0.23571428571428577, 2.445, 0.33999999999999997], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.015, "endRadius": 0.015, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.03, "height": 2.45, "depth": 0.03, "units": "m", "confidence": 0.8}, "transform": {"position": [0.23571428571428577, 1.2199999999999998, 0.33999999999999997], "rotation": [0, 0, 0], "scale": [0.03, 2.45, 0.03]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "bar_1_8", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "iron"}}, "material": "iron", "materialLayers": ["iron"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(74, 64, 56, 1.0)", "secondaryAlbedo": "rgba(74, 64, 56, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_bar_1_8_72.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "bar_1_8", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "iron"}};
  (nodes["cage_floor_1"] ?? root).add(node_bar_1_8_72);
  nodes["bar_1_8"] = node_bar_1_8_72;
  const mesh_bar_1_8_72Geometry = endpoint_bar_1_8_72
    ? new THREE.CylinderGeometry(endpoint_bar_1_8_72.endRadius, endpoint_bar_1_8_72.baseRadius, endpoint_bar_1_8_72.length, 16, 6)
    : new THREE.CylinderGeometry(0.5, 0.5, 1, 24, 8);
  if (!endpoint_bar_1_8_72) {
    mesh_bar_1_8_72Geometry.scale(0.03, 2.45, 0.03);
  }
  const mesh_bar_1_8_72 = new THREE.Mesh(
    mesh_bar_1_8_72Geometry,
    materialMap["iron"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_bar_1_8_72.name = "Iron cage vertical bar";
  if (endpoint_bar_1_8_72) {
    mesh_bar_1_8_72.position.copy(endpoint_bar_1_8_72.midpoint);
    mesh_bar_1_8_72.quaternion.copy(endpoint_bar_1_8_72.quaternion);
  }
  mesh_bar_1_8_72.castShadow = options.castShadow ?? true;
  mesh_bar_1_8_72.receiveShadow = options.receiveShadow ?? true;
  mesh_bar_1_8_72.userData.sculptComponent = {"id": "bar_1_8", "name": "Iron cage vertical bar", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "cage_floor_1", "attachment": {"parentId": "cage_floor_1", "parentSocket": "cage_floor_1-surface", "localStart": [0.23571428571428577, -0.0050000000000003375, 0.33999999999999997], "localEnd": [0.23571428571428577, 2.445, 0.33999999999999997], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.015, "endRadius": 0.015, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.03, "height": 2.45, "depth": 0.03, "units": "m", "confidence": 0.8}, "transform": {"position": [0.23571428571428577, 1.2199999999999998, 0.33999999999999997], "rotation": [0, 0, 0], "scale": [0.03, 2.45, 0.03]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "bar_1_8", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "iron"}}, "material": "iron", "materialLayers": ["iron"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(74, 64, 56, 1.0)", "secondaryAlbedo": "rgba(74, 64, 56, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_bar_1_8_72.add(mesh_bar_1_8_72);
  meshes["bar_1_8"] = mesh_bar_1_8_72;
  colliders["bar_1_8"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["bar_1_8"] ??= [];
  destructionGroups["bar_1_8"].push(node_bar_1_8_72);

  const attachment_bar_1_9_73 = {"parentId": "cage_floor_1", "parentSocket": "cage_floor_1-surface", "localStart": [0.47142857142857153, -0.0050000000000003375, 0.33999999999999997], "localEnd": [0.47142857142857153, 2.445, 0.33999999999999997], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.015, "endRadius": 0.015, "evidenceRefs": ["full-object"]};
  const endpoint_bar_1_9_73 = makeAttachmentEndpoint(attachment_bar_1_9_73);
  const node_bar_1_9_73 = new THREE.Group();
  node_bar_1_9_73.name = "Iron cage vertical bar__pivot";
  node_bar_1_9_73.scale.set(1, 1, 1);
  if (endpoint_bar_1_9_73) {
    node_bar_1_9_73.position.copy(endpoint_bar_1_9_73.start);
    node_bar_1_9_73.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_bar_1_9_73.position.set(0.47142857142857153, 1.2199999999999998, 0.33999999999999997);
    node_bar_1_9_73.rotation.set(0.0, 0.0, 0.0);
  }
  node_bar_1_9_73.userData.sculptComponent = {"id": "bar_1_9", "name": "Iron cage vertical bar", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "cage_floor_1", "attachment": {"parentId": "cage_floor_1", "parentSocket": "cage_floor_1-surface", "localStart": [0.47142857142857153, -0.0050000000000003375, 0.33999999999999997], "localEnd": [0.47142857142857153, 2.445, 0.33999999999999997], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.015, "endRadius": 0.015, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.03, "height": 2.45, "depth": 0.03, "units": "m", "confidence": 0.8}, "transform": {"position": [0.47142857142857153, 1.2199999999999998, 0.33999999999999997], "rotation": [0, 0, 0], "scale": [0.03, 2.45, 0.03]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "bar_1_9", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "iron"}}, "material": "iron", "materialLayers": ["iron"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(74, 64, 56, 1.0)", "secondaryAlbedo": "rgba(74, 64, 56, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_bar_1_9_73.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "bar_1_9", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "iron"}};
  (nodes["cage_floor_1"] ?? root).add(node_bar_1_9_73);
  nodes["bar_1_9"] = node_bar_1_9_73;
  const mesh_bar_1_9_73Geometry = endpoint_bar_1_9_73
    ? new THREE.CylinderGeometry(endpoint_bar_1_9_73.endRadius, endpoint_bar_1_9_73.baseRadius, endpoint_bar_1_9_73.length, 16, 6)
    : new THREE.CylinderGeometry(0.5, 0.5, 1, 24, 8);
  if (!endpoint_bar_1_9_73) {
    mesh_bar_1_9_73Geometry.scale(0.03, 2.45, 0.03);
  }
  const mesh_bar_1_9_73 = new THREE.Mesh(
    mesh_bar_1_9_73Geometry,
    materialMap["iron"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_bar_1_9_73.name = "Iron cage vertical bar";
  if (endpoint_bar_1_9_73) {
    mesh_bar_1_9_73.position.copy(endpoint_bar_1_9_73.midpoint);
    mesh_bar_1_9_73.quaternion.copy(endpoint_bar_1_9_73.quaternion);
  }
  mesh_bar_1_9_73.castShadow = options.castShadow ?? true;
  mesh_bar_1_9_73.receiveShadow = options.receiveShadow ?? true;
  mesh_bar_1_9_73.userData.sculptComponent = {"id": "bar_1_9", "name": "Iron cage vertical bar", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "cage_floor_1", "attachment": {"parentId": "cage_floor_1", "parentSocket": "cage_floor_1-surface", "localStart": [0.47142857142857153, -0.0050000000000003375, 0.33999999999999997], "localEnd": [0.47142857142857153, 2.445, 0.33999999999999997], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.015, "endRadius": 0.015, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.03, "height": 2.45, "depth": 0.03, "units": "m", "confidence": 0.8}, "transform": {"position": [0.47142857142857153, 1.2199999999999998, 0.33999999999999997], "rotation": [0, 0, 0], "scale": [0.03, 2.45, 0.03]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "bar_1_9", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "iron"}}, "material": "iron", "materialLayers": ["iron"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(74, 64, 56, 1.0)", "secondaryAlbedo": "rgba(74, 64, 56, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_bar_1_9_73.add(mesh_bar_1_9_73);
  meshes["bar_1_9"] = mesh_bar_1_9_73;
  colliders["bar_1_9"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["bar_1_9"] ??= [];
  destructionGroups["bar_1_9"].push(node_bar_1_9_73);

  const attachment_bar_1_10_74 = {"parentId": "cage_floor_1", "parentSocket": "cage_floor_1-surface", "localStart": [0.7071428571428573, -0.0050000000000003375, 0.33999999999999997], "localEnd": [0.7071428571428573, 2.445, 0.33999999999999997], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.015, "endRadius": 0.015, "evidenceRefs": ["full-object"]};
  const endpoint_bar_1_10_74 = makeAttachmentEndpoint(attachment_bar_1_10_74);
  const node_bar_1_10_74 = new THREE.Group();
  node_bar_1_10_74.name = "Iron cage vertical bar__pivot";
  node_bar_1_10_74.scale.set(1, 1, 1);
  if (endpoint_bar_1_10_74) {
    node_bar_1_10_74.position.copy(endpoint_bar_1_10_74.start);
    node_bar_1_10_74.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_bar_1_10_74.position.set(0.7071428571428573, 1.2199999999999998, 0.33999999999999997);
    node_bar_1_10_74.rotation.set(0.0, 0.0, 0.0);
  }
  node_bar_1_10_74.userData.sculptComponent = {"id": "bar_1_10", "name": "Iron cage vertical bar", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "cage_floor_1", "attachment": {"parentId": "cage_floor_1", "parentSocket": "cage_floor_1-surface", "localStart": [0.7071428571428573, -0.0050000000000003375, 0.33999999999999997], "localEnd": [0.7071428571428573, 2.445, 0.33999999999999997], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.015, "endRadius": 0.015, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.03, "height": 2.45, "depth": 0.03, "units": "m", "confidence": 0.8}, "transform": {"position": [0.7071428571428573, 1.2199999999999998, 0.33999999999999997], "rotation": [0, 0, 0], "scale": [0.03, 2.45, 0.03]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "bar_1_10", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "iron"}}, "material": "iron", "materialLayers": ["iron"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(74, 64, 56, 1.0)", "secondaryAlbedo": "rgba(74, 64, 56, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_bar_1_10_74.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "bar_1_10", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "iron"}};
  (nodes["cage_floor_1"] ?? root).add(node_bar_1_10_74);
  nodes["bar_1_10"] = node_bar_1_10_74;
  const mesh_bar_1_10_74Geometry = endpoint_bar_1_10_74
    ? new THREE.CylinderGeometry(endpoint_bar_1_10_74.endRadius, endpoint_bar_1_10_74.baseRadius, endpoint_bar_1_10_74.length, 16, 6)
    : new THREE.CylinderGeometry(0.5, 0.5, 1, 24, 8);
  if (!endpoint_bar_1_10_74) {
    mesh_bar_1_10_74Geometry.scale(0.03, 2.45, 0.03);
  }
  const mesh_bar_1_10_74 = new THREE.Mesh(
    mesh_bar_1_10_74Geometry,
    materialMap["iron"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_bar_1_10_74.name = "Iron cage vertical bar";
  if (endpoint_bar_1_10_74) {
    mesh_bar_1_10_74.position.copy(endpoint_bar_1_10_74.midpoint);
    mesh_bar_1_10_74.quaternion.copy(endpoint_bar_1_10_74.quaternion);
  }
  mesh_bar_1_10_74.castShadow = options.castShadow ?? true;
  mesh_bar_1_10_74.receiveShadow = options.receiveShadow ?? true;
  mesh_bar_1_10_74.userData.sculptComponent = {"id": "bar_1_10", "name": "Iron cage vertical bar", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "cage_floor_1", "attachment": {"parentId": "cage_floor_1", "parentSocket": "cage_floor_1-surface", "localStart": [0.7071428571428573, -0.0050000000000003375, 0.33999999999999997], "localEnd": [0.7071428571428573, 2.445, 0.33999999999999997], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.015, "endRadius": 0.015, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.03, "height": 2.45, "depth": 0.03, "units": "m", "confidence": 0.8}, "transform": {"position": [0.7071428571428573, 1.2199999999999998, 0.33999999999999997], "rotation": [0, 0, 0], "scale": [0.03, 2.45, 0.03]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "bar_1_10", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "iron"}}, "material": "iron", "materialLayers": ["iron"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(74, 64, 56, 1.0)", "secondaryAlbedo": "rgba(74, 64, 56, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_bar_1_10_74.add(mesh_bar_1_10_74);
  meshes["bar_1_10"] = mesh_bar_1_10_74;
  colliders["bar_1_10"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["bar_1_10"] ??= [];
  destructionGroups["bar_1_10"].push(node_bar_1_10_74);

  const attachment_bar_1_11_75 = {"parentId": "cage_floor_1", "parentSocket": "cage_floor_1-surface", "localStart": [0.9428571428571426, -0.0050000000000003375, 0.33999999999999997], "localEnd": [0.9428571428571426, 2.445, 0.33999999999999997], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.015, "endRadius": 0.015, "evidenceRefs": ["full-object"]};
  const endpoint_bar_1_11_75 = makeAttachmentEndpoint(attachment_bar_1_11_75);
  const node_bar_1_11_75 = new THREE.Group();
  node_bar_1_11_75.name = "Iron cage vertical bar__pivot";
  node_bar_1_11_75.scale.set(1, 1, 1);
  if (endpoint_bar_1_11_75) {
    node_bar_1_11_75.position.copy(endpoint_bar_1_11_75.start);
    node_bar_1_11_75.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_bar_1_11_75.position.set(0.9428571428571426, 1.2199999999999998, 0.33999999999999997);
    node_bar_1_11_75.rotation.set(0.0, 0.0, 0.0);
  }
  node_bar_1_11_75.userData.sculptComponent = {"id": "bar_1_11", "name": "Iron cage vertical bar", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "cage_floor_1", "attachment": {"parentId": "cage_floor_1", "parentSocket": "cage_floor_1-surface", "localStart": [0.9428571428571426, -0.0050000000000003375, 0.33999999999999997], "localEnd": [0.9428571428571426, 2.445, 0.33999999999999997], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.015, "endRadius": 0.015, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.03, "height": 2.45, "depth": 0.03, "units": "m", "confidence": 0.8}, "transform": {"position": [0.9428571428571426, 1.2199999999999998, 0.33999999999999997], "rotation": [0, 0, 0], "scale": [0.03, 2.45, 0.03]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "bar_1_11", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "iron"}}, "material": "iron", "materialLayers": ["iron"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(74, 64, 56, 1.0)", "secondaryAlbedo": "rgba(74, 64, 56, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_bar_1_11_75.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "bar_1_11", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "iron"}};
  (nodes["cage_floor_1"] ?? root).add(node_bar_1_11_75);
  nodes["bar_1_11"] = node_bar_1_11_75;
  const mesh_bar_1_11_75Geometry = endpoint_bar_1_11_75
    ? new THREE.CylinderGeometry(endpoint_bar_1_11_75.endRadius, endpoint_bar_1_11_75.baseRadius, endpoint_bar_1_11_75.length, 16, 6)
    : new THREE.CylinderGeometry(0.5, 0.5, 1, 24, 8);
  if (!endpoint_bar_1_11_75) {
    mesh_bar_1_11_75Geometry.scale(0.03, 2.45, 0.03);
  }
  const mesh_bar_1_11_75 = new THREE.Mesh(
    mesh_bar_1_11_75Geometry,
    materialMap["iron"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_bar_1_11_75.name = "Iron cage vertical bar";
  if (endpoint_bar_1_11_75) {
    mesh_bar_1_11_75.position.copy(endpoint_bar_1_11_75.midpoint);
    mesh_bar_1_11_75.quaternion.copy(endpoint_bar_1_11_75.quaternion);
  }
  mesh_bar_1_11_75.castShadow = options.castShadow ?? true;
  mesh_bar_1_11_75.receiveShadow = options.receiveShadow ?? true;
  mesh_bar_1_11_75.userData.sculptComponent = {"id": "bar_1_11", "name": "Iron cage vertical bar", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "cage_floor_1", "attachment": {"parentId": "cage_floor_1", "parentSocket": "cage_floor_1-surface", "localStart": [0.9428571428571426, -0.0050000000000003375, 0.33999999999999997], "localEnd": [0.9428571428571426, 2.445, 0.33999999999999997], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.015, "endRadius": 0.015, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.03, "height": 2.45, "depth": 0.03, "units": "m", "confidence": 0.8}, "transform": {"position": [0.9428571428571426, 1.2199999999999998, 0.33999999999999997], "rotation": [0, 0, 0], "scale": [0.03, 2.45, 0.03]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "bar_1_11", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "iron"}}, "material": "iron", "materialLayers": ["iron"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(74, 64, 56, 1.0)", "secondaryAlbedo": "rgba(74, 64, 56, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_bar_1_11_75.add(mesh_bar_1_11_75);
  meshes["bar_1_11"] = mesh_bar_1_11_75;
  colliders["bar_1_11"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["bar_1_11"] ??= [];
  destructionGroups["bar_1_11"].push(node_bar_1_11_75);

  const attachment_bar_1_12_76 = {"parentId": "cage_floor_1", "parentSocket": "cage_floor_1-surface", "localStart": [1.1785714285714284, -0.0050000000000003375, 0.33999999999999997], "localEnd": [1.1785714285714284, 2.445, 0.33999999999999997], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.015, "endRadius": 0.015, "evidenceRefs": ["full-object"]};
  const endpoint_bar_1_12_76 = makeAttachmentEndpoint(attachment_bar_1_12_76);
  const node_bar_1_12_76 = new THREE.Group();
  node_bar_1_12_76.name = "Iron cage vertical bar__pivot";
  node_bar_1_12_76.scale.set(1, 1, 1);
  if (endpoint_bar_1_12_76) {
    node_bar_1_12_76.position.copy(endpoint_bar_1_12_76.start);
    node_bar_1_12_76.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_bar_1_12_76.position.set(1.1785714285714284, 1.2199999999999998, 0.33999999999999997);
    node_bar_1_12_76.rotation.set(0.0, 0.0, 0.0);
  }
  node_bar_1_12_76.userData.sculptComponent = {"id": "bar_1_12", "name": "Iron cage vertical bar", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "cage_floor_1", "attachment": {"parentId": "cage_floor_1", "parentSocket": "cage_floor_1-surface", "localStart": [1.1785714285714284, -0.0050000000000003375, 0.33999999999999997], "localEnd": [1.1785714285714284, 2.445, 0.33999999999999997], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.015, "endRadius": 0.015, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.03, "height": 2.45, "depth": 0.03, "units": "m", "confidence": 0.8}, "transform": {"position": [1.1785714285714284, 1.2199999999999998, 0.33999999999999997], "rotation": [0, 0, 0], "scale": [0.03, 2.45, 0.03]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "bar_1_12", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "iron"}}, "material": "iron", "materialLayers": ["iron"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(74, 64, 56, 1.0)", "secondaryAlbedo": "rgba(74, 64, 56, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_bar_1_12_76.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "bar_1_12", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "iron"}};
  (nodes["cage_floor_1"] ?? root).add(node_bar_1_12_76);
  nodes["bar_1_12"] = node_bar_1_12_76;
  const mesh_bar_1_12_76Geometry = endpoint_bar_1_12_76
    ? new THREE.CylinderGeometry(endpoint_bar_1_12_76.endRadius, endpoint_bar_1_12_76.baseRadius, endpoint_bar_1_12_76.length, 16, 6)
    : new THREE.CylinderGeometry(0.5, 0.5, 1, 24, 8);
  if (!endpoint_bar_1_12_76) {
    mesh_bar_1_12_76Geometry.scale(0.03, 2.45, 0.03);
  }
  const mesh_bar_1_12_76 = new THREE.Mesh(
    mesh_bar_1_12_76Geometry,
    materialMap["iron"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_bar_1_12_76.name = "Iron cage vertical bar";
  if (endpoint_bar_1_12_76) {
    mesh_bar_1_12_76.position.copy(endpoint_bar_1_12_76.midpoint);
    mesh_bar_1_12_76.quaternion.copy(endpoint_bar_1_12_76.quaternion);
  }
  mesh_bar_1_12_76.castShadow = options.castShadow ?? true;
  mesh_bar_1_12_76.receiveShadow = options.receiveShadow ?? true;
  mesh_bar_1_12_76.userData.sculptComponent = {"id": "bar_1_12", "name": "Iron cage vertical bar", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "cage_floor_1", "attachment": {"parentId": "cage_floor_1", "parentSocket": "cage_floor_1-surface", "localStart": [1.1785714285714284, -0.0050000000000003375, 0.33999999999999997], "localEnd": [1.1785714285714284, 2.445, 0.33999999999999997], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.015, "endRadius": 0.015, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.03, "height": 2.45, "depth": 0.03, "units": "m", "confidence": 0.8}, "transform": {"position": [1.1785714285714284, 1.2199999999999998, 0.33999999999999997], "rotation": [0, 0, 0], "scale": [0.03, 2.45, 0.03]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "bar_1_12", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "iron"}}, "material": "iron", "materialLayers": ["iron"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(74, 64, 56, 1.0)", "secondaryAlbedo": "rgba(74, 64, 56, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_bar_1_12_76.add(mesh_bar_1_12_76);
  meshes["bar_1_12"] = mesh_bar_1_12_76;
  colliders["bar_1_12"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["bar_1_12"] ??= [];
  destructionGroups["bar_1_12"].push(node_bar_1_12_76);

  const attachment_bar_1_13_77 = {"parentId": "cage_floor_1", "parentSocket": "cage_floor_1-surface", "localStart": [1.4142857142857141, -0.0050000000000003375, 0.33999999999999997], "localEnd": [1.4142857142857141, 2.445, 0.33999999999999997], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.015, "endRadius": 0.015, "evidenceRefs": ["full-object"]};
  const endpoint_bar_1_13_77 = makeAttachmentEndpoint(attachment_bar_1_13_77);
  const node_bar_1_13_77 = new THREE.Group();
  node_bar_1_13_77.name = "Iron cage vertical bar__pivot";
  node_bar_1_13_77.scale.set(1, 1, 1);
  if (endpoint_bar_1_13_77) {
    node_bar_1_13_77.position.copy(endpoint_bar_1_13_77.start);
    node_bar_1_13_77.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_bar_1_13_77.position.set(1.4142857142857141, 1.2199999999999998, 0.33999999999999997);
    node_bar_1_13_77.rotation.set(0.0, 0.0, 0.0);
  }
  node_bar_1_13_77.userData.sculptComponent = {"id": "bar_1_13", "name": "Iron cage vertical bar", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "cage_floor_1", "attachment": {"parentId": "cage_floor_1", "parentSocket": "cage_floor_1-surface", "localStart": [1.4142857142857141, -0.0050000000000003375, 0.33999999999999997], "localEnd": [1.4142857142857141, 2.445, 0.33999999999999997], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.015, "endRadius": 0.015, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.03, "height": 2.45, "depth": 0.03, "units": "m", "confidence": 0.8}, "transform": {"position": [1.4142857142857141, 1.2199999999999998, 0.33999999999999997], "rotation": [0, 0, 0], "scale": [0.03, 2.45, 0.03]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "bar_1_13", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "iron"}}, "material": "iron", "materialLayers": ["iron"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(74, 64, 56, 1.0)", "secondaryAlbedo": "rgba(74, 64, 56, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_bar_1_13_77.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "bar_1_13", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "iron"}};
  (nodes["cage_floor_1"] ?? root).add(node_bar_1_13_77);
  nodes["bar_1_13"] = node_bar_1_13_77;
  const mesh_bar_1_13_77Geometry = endpoint_bar_1_13_77
    ? new THREE.CylinderGeometry(endpoint_bar_1_13_77.endRadius, endpoint_bar_1_13_77.baseRadius, endpoint_bar_1_13_77.length, 16, 6)
    : new THREE.CylinderGeometry(0.5, 0.5, 1, 24, 8);
  if (!endpoint_bar_1_13_77) {
    mesh_bar_1_13_77Geometry.scale(0.03, 2.45, 0.03);
  }
  const mesh_bar_1_13_77 = new THREE.Mesh(
    mesh_bar_1_13_77Geometry,
    materialMap["iron"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_bar_1_13_77.name = "Iron cage vertical bar";
  if (endpoint_bar_1_13_77) {
    mesh_bar_1_13_77.position.copy(endpoint_bar_1_13_77.midpoint);
    mesh_bar_1_13_77.quaternion.copy(endpoint_bar_1_13_77.quaternion);
  }
  mesh_bar_1_13_77.castShadow = options.castShadow ?? true;
  mesh_bar_1_13_77.receiveShadow = options.receiveShadow ?? true;
  mesh_bar_1_13_77.userData.sculptComponent = {"id": "bar_1_13", "name": "Iron cage vertical bar", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "cage_floor_1", "attachment": {"parentId": "cage_floor_1", "parentSocket": "cage_floor_1-surface", "localStart": [1.4142857142857141, -0.0050000000000003375, 0.33999999999999997], "localEnd": [1.4142857142857141, 2.445, 0.33999999999999997], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.015, "endRadius": 0.015, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.03, "height": 2.45, "depth": 0.03, "units": "m", "confidence": 0.8}, "transform": {"position": [1.4142857142857141, 1.2199999999999998, 0.33999999999999997], "rotation": [0, 0, 0], "scale": [0.03, 2.45, 0.03]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "bar_1_13", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "iron"}}, "material": "iron", "materialLayers": ["iron"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(74, 64, 56, 1.0)", "secondaryAlbedo": "rgba(74, 64, 56, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_bar_1_13_77.add(mesh_bar_1_13_77);
  meshes["bar_1_13"] = mesh_bar_1_13_77;
  colliders["bar_1_13"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["bar_1_13"] ??= [];
  destructionGroups["bar_1_13"].push(node_bar_1_13_77);

  const attachment_bar_1_14_78 = {"parentId": "cage_floor_1", "parentSocket": "cage_floor_1-surface", "localStart": [1.65, -0.0050000000000003375, 0.33999999999999997], "localEnd": [1.65, 2.445, 0.33999999999999997], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.015, "endRadius": 0.015, "evidenceRefs": ["full-object"]};
  const endpoint_bar_1_14_78 = makeAttachmentEndpoint(attachment_bar_1_14_78);
  const node_bar_1_14_78 = new THREE.Group();
  node_bar_1_14_78.name = "Iron cage vertical bar__pivot";
  node_bar_1_14_78.scale.set(1, 1, 1);
  if (endpoint_bar_1_14_78) {
    node_bar_1_14_78.position.copy(endpoint_bar_1_14_78.start);
    node_bar_1_14_78.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_bar_1_14_78.position.set(1.65, 1.2199999999999998, 0.33999999999999997);
    node_bar_1_14_78.rotation.set(0.0, 0.0, 0.0);
  }
  node_bar_1_14_78.userData.sculptComponent = {"id": "bar_1_14", "name": "Iron cage vertical bar", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "cage_floor_1", "attachment": {"parentId": "cage_floor_1", "parentSocket": "cage_floor_1-surface", "localStart": [1.65, -0.0050000000000003375, 0.33999999999999997], "localEnd": [1.65, 2.445, 0.33999999999999997], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.015, "endRadius": 0.015, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.03, "height": 2.45, "depth": 0.03, "units": "m", "confidence": 0.8}, "transform": {"position": [1.65, 1.2199999999999998, 0.33999999999999997], "rotation": [0, 0, 0], "scale": [0.03, 2.45, 0.03]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "bar_1_14", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "iron"}}, "material": "iron", "materialLayers": ["iron"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(74, 64, 56, 1.0)", "secondaryAlbedo": "rgba(74, 64, 56, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_bar_1_14_78.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "bar_1_14", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "iron"}};
  (nodes["cage_floor_1"] ?? root).add(node_bar_1_14_78);
  nodes["bar_1_14"] = node_bar_1_14_78;
  const mesh_bar_1_14_78Geometry = endpoint_bar_1_14_78
    ? new THREE.CylinderGeometry(endpoint_bar_1_14_78.endRadius, endpoint_bar_1_14_78.baseRadius, endpoint_bar_1_14_78.length, 16, 6)
    : new THREE.CylinderGeometry(0.5, 0.5, 1, 24, 8);
  if (!endpoint_bar_1_14_78) {
    mesh_bar_1_14_78Geometry.scale(0.03, 2.45, 0.03);
  }
  const mesh_bar_1_14_78 = new THREE.Mesh(
    mesh_bar_1_14_78Geometry,
    materialMap["iron"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_bar_1_14_78.name = "Iron cage vertical bar";
  if (endpoint_bar_1_14_78) {
    mesh_bar_1_14_78.position.copy(endpoint_bar_1_14_78.midpoint);
    mesh_bar_1_14_78.quaternion.copy(endpoint_bar_1_14_78.quaternion);
  }
  mesh_bar_1_14_78.castShadow = options.castShadow ?? true;
  mesh_bar_1_14_78.receiveShadow = options.receiveShadow ?? true;
  mesh_bar_1_14_78.userData.sculptComponent = {"id": "bar_1_14", "name": "Iron cage vertical bar", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "cage_floor_1", "attachment": {"parentId": "cage_floor_1", "parentSocket": "cage_floor_1-surface", "localStart": [1.65, -0.0050000000000003375, 0.33999999999999997], "localEnd": [1.65, 2.445, 0.33999999999999997], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.015, "endRadius": 0.015, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.03, "height": 2.45, "depth": 0.03, "units": "m", "confidence": 0.8}, "transform": {"position": [1.65, 1.2199999999999998, 0.33999999999999997], "rotation": [0, 0, 0], "scale": [0.03, 2.45, 0.03]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "bar_1_14", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "iron"}}, "material": "iron", "materialLayers": ["iron"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(74, 64, 56, 1.0)", "secondaryAlbedo": "rgba(74, 64, 56, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_bar_1_14_78.add(mesh_bar_1_14_78);
  meshes["bar_1_14"] = mesh_bar_1_14_78;
  colliders["bar_1_14"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["bar_1_14"] ??= [];
  destructionGroups["bar_1_14"].push(node_bar_1_14_78);

  const endpoint_hbar_1_0_79 = makeAttachmentEndpoint(null);
  const node_hbar_1_0_79 = new THREE.Group();
  node_hbar_1_0_79.name = "Iron cage horizontal bar__pivot";
  node_hbar_1_0_79.scale.set(1, 1, 1);
  if (endpoint_hbar_1_0_79) {
    node_hbar_1_0_79.position.copy(endpoint_hbar_1_0_79.start);
    node_hbar_1_0_79.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_hbar_1_0_79.position.set(0.0, 0.41999999999999993, 0.33999999999999997);
    node_hbar_1_0_79.rotation.set(-0.0, 0.0, -0.0);
  }
  node_hbar_1_0_79.userData.sculptComponent = {"id": "hbar_1_0", "name": "Iron cage horizontal bar", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "cage_floor_1", "attachment": null, "dimensions": {"width": 3.4, "height": 0.03, "depth": 0.03, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, 0.41999999999999993, 0.33999999999999997], "rotation": [-0.0, 0.0, -0.0], "scale": [3.4, 0.03, 0.03]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "hbar_1_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "iron"}}, "material": "iron", "materialLayers": ["iron"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(74, 64, 56, 1.0)", "secondaryAlbedo": "rgba(74, 64, 56, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_hbar_1_0_79.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "hbar_1_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "iron"}};
  (nodes["cage_floor_1"] ?? root).add(node_hbar_1_0_79);
  nodes["hbar_1_0"] = node_hbar_1_0_79;
  const mesh_hbar_1_0_79Geometry = endpoint_hbar_1_0_79
    ? new THREE.CylinderGeometry(endpoint_hbar_1_0_79.endRadius, endpoint_hbar_1_0_79.baseRadius, endpoint_hbar_1_0_79.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_hbar_1_0_79) {
    mesh_hbar_1_0_79Geometry.scale(3.4, 0.03, 0.03);
  }
  const mesh_hbar_1_0_79 = new THREE.Mesh(
    mesh_hbar_1_0_79Geometry,
    materialMap["iron"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_hbar_1_0_79.name = "Iron cage horizontal bar";
  if (endpoint_hbar_1_0_79) {
    mesh_hbar_1_0_79.position.copy(endpoint_hbar_1_0_79.midpoint);
    mesh_hbar_1_0_79.quaternion.copy(endpoint_hbar_1_0_79.quaternion);
  }
  mesh_hbar_1_0_79.castShadow = options.castShadow ?? true;
  mesh_hbar_1_0_79.receiveShadow = options.receiveShadow ?? true;
  mesh_hbar_1_0_79.userData.sculptComponent = {"id": "hbar_1_0", "name": "Iron cage horizontal bar", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "cage_floor_1", "attachment": null, "dimensions": {"width": 3.4, "height": 0.03, "depth": 0.03, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, 0.41999999999999993, 0.33999999999999997], "rotation": [-0.0, 0.0, -0.0], "scale": [3.4, 0.03, 0.03]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "hbar_1_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "iron"}}, "material": "iron", "materialLayers": ["iron"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(74, 64, 56, 1.0)", "secondaryAlbedo": "rgba(74, 64, 56, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_hbar_1_0_79.add(mesh_hbar_1_0_79);
  meshes["hbar_1_0"] = mesh_hbar_1_0_79;
  colliders["hbar_1_0"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["hbar_1_0"] ??= [];
  destructionGroups["hbar_1_0"].push(node_hbar_1_0_79);

  const endpoint_hbar_1_1_80 = makeAttachmentEndpoint(null);
  const node_hbar_1_1_80 = new THREE.Group();
  node_hbar_1_1_80.name = "Iron cage horizontal bar__pivot";
  node_hbar_1_1_80.scale.set(1, 1, 1);
  if (endpoint_hbar_1_1_80) {
    node_hbar_1_1_80.position.copy(endpoint_hbar_1_1_80.start);
    node_hbar_1_1_80.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_hbar_1_1_80.position.set(0.0, 1.0199999999999996, 0.33999999999999997);
    node_hbar_1_1_80.rotation.set(-0.0, 0.0, -0.0);
  }
  node_hbar_1_1_80.userData.sculptComponent = {"id": "hbar_1_1", "name": "Iron cage horizontal bar", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "cage_floor_1", "attachment": null, "dimensions": {"width": 3.4, "height": 0.03, "depth": 0.03, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, 1.0199999999999996, 0.33999999999999997], "rotation": [-0.0, 0.0, -0.0], "scale": [3.4, 0.03, 0.03]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "hbar_1_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "iron"}}, "material": "iron", "materialLayers": ["iron"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(74, 64, 56, 1.0)", "secondaryAlbedo": "rgba(74, 64, 56, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_hbar_1_1_80.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "hbar_1_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "iron"}};
  (nodes["cage_floor_1"] ?? root).add(node_hbar_1_1_80);
  nodes["hbar_1_1"] = node_hbar_1_1_80;
  const mesh_hbar_1_1_80Geometry = endpoint_hbar_1_1_80
    ? new THREE.CylinderGeometry(endpoint_hbar_1_1_80.endRadius, endpoint_hbar_1_1_80.baseRadius, endpoint_hbar_1_1_80.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_hbar_1_1_80) {
    mesh_hbar_1_1_80Geometry.scale(3.4, 0.03, 0.03);
  }
  const mesh_hbar_1_1_80 = new THREE.Mesh(
    mesh_hbar_1_1_80Geometry,
    materialMap["iron"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_hbar_1_1_80.name = "Iron cage horizontal bar";
  if (endpoint_hbar_1_1_80) {
    mesh_hbar_1_1_80.position.copy(endpoint_hbar_1_1_80.midpoint);
    mesh_hbar_1_1_80.quaternion.copy(endpoint_hbar_1_1_80.quaternion);
  }
  mesh_hbar_1_1_80.castShadow = options.castShadow ?? true;
  mesh_hbar_1_1_80.receiveShadow = options.receiveShadow ?? true;
  mesh_hbar_1_1_80.userData.sculptComponent = {"id": "hbar_1_1", "name": "Iron cage horizontal bar", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "cage_floor_1", "attachment": null, "dimensions": {"width": 3.4, "height": 0.03, "depth": 0.03, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, 1.0199999999999996, 0.33999999999999997], "rotation": [-0.0, 0.0, -0.0], "scale": [3.4, 0.03, 0.03]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "hbar_1_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "iron"}}, "material": "iron", "materialLayers": ["iron"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(74, 64, 56, 1.0)", "secondaryAlbedo": "rgba(74, 64, 56, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_hbar_1_1_80.add(mesh_hbar_1_1_80);
  meshes["hbar_1_1"] = mesh_hbar_1_1_80;
  colliders["hbar_1_1"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["hbar_1_1"] ??= [];
  destructionGroups["hbar_1_1"].push(node_hbar_1_1_80);

  const endpoint_hbar_1_2_81 = makeAttachmentEndpoint(null);
  const node_hbar_1_2_81 = new THREE.Group();
  node_hbar_1_2_81.name = "Iron cage horizontal bar__pivot";
  node_hbar_1_2_81.scale.set(1, 1, 1);
  if (endpoint_hbar_1_2_81) {
    node_hbar_1_2_81.position.copy(endpoint_hbar_1_2_81.start);
    node_hbar_1_2_81.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_hbar_1_2_81.position.set(0.0, 1.62, 0.33999999999999997);
    node_hbar_1_2_81.rotation.set(-0.0, 0.0, -0.0);
  }
  node_hbar_1_2_81.userData.sculptComponent = {"id": "hbar_1_2", "name": "Iron cage horizontal bar", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "cage_floor_1", "attachment": null, "dimensions": {"width": 3.4, "height": 0.03, "depth": 0.03, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, 1.62, 0.33999999999999997], "rotation": [-0.0, 0.0, -0.0], "scale": [3.4, 0.03, 0.03]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "hbar_1_2", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "iron"}}, "material": "iron", "materialLayers": ["iron"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(74, 64, 56, 1.0)", "secondaryAlbedo": "rgba(74, 64, 56, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_hbar_1_2_81.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "hbar_1_2", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "iron"}};
  (nodes["cage_floor_1"] ?? root).add(node_hbar_1_2_81);
  nodes["hbar_1_2"] = node_hbar_1_2_81;
  const mesh_hbar_1_2_81Geometry = endpoint_hbar_1_2_81
    ? new THREE.CylinderGeometry(endpoint_hbar_1_2_81.endRadius, endpoint_hbar_1_2_81.baseRadius, endpoint_hbar_1_2_81.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_hbar_1_2_81) {
    mesh_hbar_1_2_81Geometry.scale(3.4, 0.03, 0.03);
  }
  const mesh_hbar_1_2_81 = new THREE.Mesh(
    mesh_hbar_1_2_81Geometry,
    materialMap["iron"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_hbar_1_2_81.name = "Iron cage horizontal bar";
  if (endpoint_hbar_1_2_81) {
    mesh_hbar_1_2_81.position.copy(endpoint_hbar_1_2_81.midpoint);
    mesh_hbar_1_2_81.quaternion.copy(endpoint_hbar_1_2_81.quaternion);
  }
  mesh_hbar_1_2_81.castShadow = options.castShadow ?? true;
  mesh_hbar_1_2_81.receiveShadow = options.receiveShadow ?? true;
  mesh_hbar_1_2_81.userData.sculptComponent = {"id": "hbar_1_2", "name": "Iron cage horizontal bar", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "cage_floor_1", "attachment": null, "dimensions": {"width": 3.4, "height": 0.03, "depth": 0.03, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, 1.62, 0.33999999999999997], "rotation": [-0.0, 0.0, -0.0], "scale": [3.4, 0.03, 0.03]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "hbar_1_2", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "iron"}}, "material": "iron", "materialLayers": ["iron"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(74, 64, 56, 1.0)", "secondaryAlbedo": "rgba(74, 64, 56, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_hbar_1_2_81.add(mesh_hbar_1_2_81);
  meshes["hbar_1_2"] = mesh_hbar_1_2_81;
  colliders["hbar_1_2"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["hbar_1_2"] ??= [];
  destructionGroups["hbar_1_2"].push(node_hbar_1_2_81);

  const endpoint_hbar_1_3_82 = makeAttachmentEndpoint(null);
  const node_hbar_1_3_82 = new THREE.Group();
  node_hbar_1_3_82.name = "Iron cage horizontal bar__pivot";
  node_hbar_1_3_82.scale.set(1, 1, 1);
  if (endpoint_hbar_1_3_82) {
    node_hbar_1_3_82.position.copy(endpoint_hbar_1_3_82.start);
    node_hbar_1_3_82.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_hbar_1_3_82.position.set(0.0, 2.2199999999999998, 0.33999999999999997);
    node_hbar_1_3_82.rotation.set(-0.0, 0.0, -0.0);
  }
  node_hbar_1_3_82.userData.sculptComponent = {"id": "hbar_1_3", "name": "Iron cage horizontal bar", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "cage_floor_1", "attachment": null, "dimensions": {"width": 3.4, "height": 0.03, "depth": 0.03, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, 2.2199999999999998, 0.33999999999999997], "rotation": [-0.0, 0.0, -0.0], "scale": [3.4, 0.03, 0.03]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "hbar_1_3", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "iron"}}, "material": "iron", "materialLayers": ["iron"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(74, 64, 56, 1.0)", "secondaryAlbedo": "rgba(74, 64, 56, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_hbar_1_3_82.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "hbar_1_3", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "iron"}};
  (nodes["cage_floor_1"] ?? root).add(node_hbar_1_3_82);
  nodes["hbar_1_3"] = node_hbar_1_3_82;
  const mesh_hbar_1_3_82Geometry = endpoint_hbar_1_3_82
    ? new THREE.CylinderGeometry(endpoint_hbar_1_3_82.endRadius, endpoint_hbar_1_3_82.baseRadius, endpoint_hbar_1_3_82.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_hbar_1_3_82) {
    mesh_hbar_1_3_82Geometry.scale(3.4, 0.03, 0.03);
  }
  const mesh_hbar_1_3_82 = new THREE.Mesh(
    mesh_hbar_1_3_82Geometry,
    materialMap["iron"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_hbar_1_3_82.name = "Iron cage horizontal bar";
  if (endpoint_hbar_1_3_82) {
    mesh_hbar_1_3_82.position.copy(endpoint_hbar_1_3_82.midpoint);
    mesh_hbar_1_3_82.quaternion.copy(endpoint_hbar_1_3_82.quaternion);
  }
  mesh_hbar_1_3_82.castShadow = options.castShadow ?? true;
  mesh_hbar_1_3_82.receiveShadow = options.receiveShadow ?? true;
  mesh_hbar_1_3_82.userData.sculptComponent = {"id": "hbar_1_3", "name": "Iron cage horizontal bar", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "cage_floor_1", "attachment": null, "dimensions": {"width": 3.4, "height": 0.03, "depth": 0.03, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, 2.2199999999999998, 0.33999999999999997], "rotation": [-0.0, 0.0, -0.0], "scale": [3.4, 0.03, 0.03]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "hbar_1_3", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "iron"}}, "material": "iron", "materialLayers": ["iron"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(74, 64, 56, 1.0)", "secondaryAlbedo": "rgba(74, 64, 56, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_hbar_1_3_82.add(mesh_hbar_1_3_82);
  meshes["hbar_1_3"] = mesh_hbar_1_3_82;
  colliders["hbar_1_3"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["hbar_1_3"] ??= [];
  destructionGroups["hbar_1_3"].push(node_hbar_1_3_82);

  const attachment_pot_1_0_83 = {"parentId": "cage_floor_1", "parentSocket": "cage_floor_1-surface", "localStart": [-1.2, 0.040000000000000396, 0.04999999999999999], "localEnd": [-1.2, 0.3400000000000004, 0.04999999999999999], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.15, "endRadius": 0.15, "evidenceRefs": ["full-object"]};
  const endpoint_pot_1_0_83 = makeAttachmentEndpoint(attachment_pot_1_0_83);
  const node_pot_1_0_83 = new THREE.Group();
  node_pot_1_0_83.name = "Terracotta pot__pivot";
  node_pot_1_0_83.scale.set(1, 1, 1);
  if (endpoint_pot_1_0_83) {
    node_pot_1_0_83.position.copy(endpoint_pot_1_0_83.start);
    node_pot_1_0_83.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_pot_1_0_83.position.set(-1.2, 0.1900000000000004, 0.04999999999999999);
    node_pot_1_0_83.rotation.set(0.0, 0.0, 0.0);
  }
  node_pot_1_0_83.userData.sculptComponent = {"id": "pot_1_0", "name": "Terracotta pot", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "cage_floor_1", "attachment": {"parentId": "cage_floor_1", "parentSocket": "cage_floor_1-surface", "localStart": [-1.2, 0.040000000000000396, 0.04999999999999999], "localEnd": [-1.2, 0.3400000000000004, 0.04999999999999999], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.15, "endRadius": 0.15, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.3, "height": 0.3, "depth": 0.3, "units": "m", "confidence": 0.8}, "transform": {"position": [-1.2, 0.1900000000000004, 0.04999999999999999], "rotation": [0, 0, 0], "scale": [0.3, 0.3, 0.3]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "pot_1_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "pot"}}, "material": "pot", "materialLayers": ["pot"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.01, "normalPattern": "glazed tile with grout grooves", "displacementPattern": "", "occlusionPattern": "grout-line occlusion", "edgeWearPattern": "worn tile edges", "notes": "ceramic surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(184, 100, 58, 1.0)", "secondaryAlbedo": "rgba(184, 100, 58, 1.0)", "materialClass": "ceramic", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_pot_1_0_83.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "pot_1_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "pot"}};
  (nodes["cage_floor_1"] ?? root).add(node_pot_1_0_83);
  nodes["pot_1_0"] = node_pot_1_0_83;
  const mesh_pot_1_0_83Geometry = endpoint_pot_1_0_83
    ? new THREE.CylinderGeometry(endpoint_pot_1_0_83.endRadius, endpoint_pot_1_0_83.baseRadius, endpoint_pot_1_0_83.length, 16, 6)
    : new THREE.CylinderGeometry(0.5, 0.5, 1, 24, 8);
  if (!endpoint_pot_1_0_83) {
    mesh_pot_1_0_83Geometry.scale(0.3, 0.3, 0.3);
  }
  const mesh_pot_1_0_83 = new THREE.Mesh(
    mesh_pot_1_0_83Geometry,
    materialMap["pot"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_pot_1_0_83.name = "Terracotta pot";
  if (endpoint_pot_1_0_83) {
    mesh_pot_1_0_83.position.copy(endpoint_pot_1_0_83.midpoint);
    mesh_pot_1_0_83.quaternion.copy(endpoint_pot_1_0_83.quaternion);
  }
  mesh_pot_1_0_83.castShadow = options.castShadow ?? true;
  mesh_pot_1_0_83.receiveShadow = options.receiveShadow ?? true;
  mesh_pot_1_0_83.userData.sculptComponent = {"id": "pot_1_0", "name": "Terracotta pot", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "cage_floor_1", "attachment": {"parentId": "cage_floor_1", "parentSocket": "cage_floor_1-surface", "localStart": [-1.2, 0.040000000000000396, 0.04999999999999999], "localEnd": [-1.2, 0.3400000000000004, 0.04999999999999999], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.15, "endRadius": 0.15, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.3, "height": 0.3, "depth": 0.3, "units": "m", "confidence": 0.8}, "transform": {"position": [-1.2, 0.1900000000000004, 0.04999999999999999], "rotation": [0, 0, 0], "scale": [0.3, 0.3, 0.3]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "pot_1_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "pot"}}, "material": "pot", "materialLayers": ["pot"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.01, "normalPattern": "glazed tile with grout grooves", "displacementPattern": "", "occlusionPattern": "grout-line occlusion", "edgeWearPattern": "worn tile edges", "notes": "ceramic surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(184, 100, 58, 1.0)", "secondaryAlbedo": "rgba(184, 100, 58, 1.0)", "materialClass": "ceramic", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_pot_1_0_83.add(mesh_pot_1_0_83);
  meshes["pot_1_0"] = mesh_pot_1_0_83;
  colliders["pot_1_0"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["pot_1_0"] ??= [];
  destructionGroups["pot_1_0"].push(node_pot_1_0_83);

  const endpoint_plant_1_0_84 = makeAttachmentEndpoint(null);
  const node_plant_1_0_84 = new THREE.Group();
  node_plant_1_0_84.name = "Potted fern__pivot";
  node_plant_1_0_84.scale.set(1, 1, 1);
  if (endpoint_plant_1_0_84) {
    node_plant_1_0_84.position.copy(endpoint_plant_1_0_84.start);
    node_plant_1_0_84.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_plant_1_0_84.position.set(-1.2, 0.6200000000000001, 0.04999999999999999);
    node_plant_1_0_84.rotation.set(-0.0, 0.0, -0.0);
  }
  node_plant_1_0_84.userData.sculptComponent = {"id": "plant_1_0", "name": "Potted fern", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "sphere", "topologyClass": "continuous-sculpt", "topologyRationale": "foliage clump", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "cage_floor_1", "attachment": null, "dimensions": {"width": 0.6, "height": 0.6, "depth": 0.45, "units": "m", "confidence": 0.8}, "transform": {"position": [-1.2, 0.6200000000000001, 0.04999999999999999], "rotation": [-0.0, 0.0, -0.0], "scale": [0.6, 0.6, 0.45]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "plant_1_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "leaf"}}, "material": "leaf", "materialLayers": ["leaf"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.005, "normalPattern": "woven canvas weave", "displacementPattern": "", "occlusionPattern": "fold occlusion", "edgeWearPattern": "frayed hem", "notes": "fabric surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(95, 154, 58, 1.0)", "secondaryAlbedo": "rgba(95, 154, 58, 1.0)", "materialClass": "fabric", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_plant_1_0_84.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "plant_1_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "leaf"}};
  (nodes["cage_floor_1"] ?? root).add(node_plant_1_0_84);
  nodes["plant_1_0"] = node_plant_1_0_84;
  const mesh_plant_1_0_84Geometry = endpoint_plant_1_0_84
    ? new THREE.CylinderGeometry(endpoint_plant_1_0_84.endRadius, endpoint_plant_1_0_84.baseRadius, endpoint_plant_1_0_84.length, 16, 6)
    : new THREE.SphereGeometry(0.5, 32, 20);
  if (!endpoint_plant_1_0_84) {
    mesh_plant_1_0_84Geometry.scale(0.6, 0.6, 0.45);
  }
  const mesh_plant_1_0_84 = new THREE.Mesh(
    mesh_plant_1_0_84Geometry,
    materialMap["leaf"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_plant_1_0_84.name = "Potted fern";
  if (endpoint_plant_1_0_84) {
    mesh_plant_1_0_84.position.copy(endpoint_plant_1_0_84.midpoint);
    mesh_plant_1_0_84.quaternion.copy(endpoint_plant_1_0_84.quaternion);
  }
  mesh_plant_1_0_84.castShadow = options.castShadow ?? true;
  mesh_plant_1_0_84.receiveShadow = options.receiveShadow ?? true;
  mesh_plant_1_0_84.userData.sculptComponent = {"id": "plant_1_0", "name": "Potted fern", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "sphere", "topologyClass": "continuous-sculpt", "topologyRationale": "foliage clump", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "cage_floor_1", "attachment": null, "dimensions": {"width": 0.6, "height": 0.6, "depth": 0.45, "units": "m", "confidence": 0.8}, "transform": {"position": [-1.2, 0.6200000000000001, 0.04999999999999999], "rotation": [-0.0, 0.0, -0.0], "scale": [0.6, 0.6, 0.45]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "plant_1_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "leaf"}}, "material": "leaf", "materialLayers": ["leaf"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.005, "normalPattern": "woven canvas weave", "displacementPattern": "", "occlusionPattern": "fold occlusion", "edgeWearPattern": "frayed hem", "notes": "fabric surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(95, 154, 58, 1.0)", "secondaryAlbedo": "rgba(95, 154, 58, 1.0)", "materialClass": "fabric", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_plant_1_0_84.add(mesh_plant_1_0_84);
  meshes["plant_1_0"] = mesh_plant_1_0_84;
  colliders["plant_1_0"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["plant_1_0"] ??= [];
  destructionGroups["plant_1_0"].push(node_plant_1_0_84);

  const attachment_pot_1_1_85 = {"parentId": "cage_floor_1", "parentSocket": "cage_floor_1-surface", "localStart": [1.1, 0.040000000000000396, 0.04999999999999999], "localEnd": [1.1, 0.3400000000000004, 0.04999999999999999], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.15, "endRadius": 0.15, "evidenceRefs": ["full-object"]};
  const endpoint_pot_1_1_85 = makeAttachmentEndpoint(attachment_pot_1_1_85);
  const node_pot_1_1_85 = new THREE.Group();
  node_pot_1_1_85.name = "Terracotta pot__pivot";
  node_pot_1_1_85.scale.set(1, 1, 1);
  if (endpoint_pot_1_1_85) {
    node_pot_1_1_85.position.copy(endpoint_pot_1_1_85.start);
    node_pot_1_1_85.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_pot_1_1_85.position.set(1.1, 0.1900000000000004, 0.04999999999999999);
    node_pot_1_1_85.rotation.set(0.0, 0.0, 0.0);
  }
  node_pot_1_1_85.userData.sculptComponent = {"id": "pot_1_1", "name": "Terracotta pot", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "cage_floor_1", "attachment": {"parentId": "cage_floor_1", "parentSocket": "cage_floor_1-surface", "localStart": [1.1, 0.040000000000000396, 0.04999999999999999], "localEnd": [1.1, 0.3400000000000004, 0.04999999999999999], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.15, "endRadius": 0.15, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.3, "height": 0.3, "depth": 0.3, "units": "m", "confidence": 0.8}, "transform": {"position": [1.1, 0.1900000000000004, 0.04999999999999999], "rotation": [0, 0, 0], "scale": [0.3, 0.3, 0.3]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "pot_1_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "pot"}}, "material": "pot", "materialLayers": ["pot"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.01, "normalPattern": "glazed tile with grout grooves", "displacementPattern": "", "occlusionPattern": "grout-line occlusion", "edgeWearPattern": "worn tile edges", "notes": "ceramic surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(184, 100, 58, 1.0)", "secondaryAlbedo": "rgba(184, 100, 58, 1.0)", "materialClass": "ceramic", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_pot_1_1_85.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "pot_1_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "pot"}};
  (nodes["cage_floor_1"] ?? root).add(node_pot_1_1_85);
  nodes["pot_1_1"] = node_pot_1_1_85;
  const mesh_pot_1_1_85Geometry = endpoint_pot_1_1_85
    ? new THREE.CylinderGeometry(endpoint_pot_1_1_85.endRadius, endpoint_pot_1_1_85.baseRadius, endpoint_pot_1_1_85.length, 16, 6)
    : new THREE.CylinderGeometry(0.5, 0.5, 1, 24, 8);
  if (!endpoint_pot_1_1_85) {
    mesh_pot_1_1_85Geometry.scale(0.3, 0.3, 0.3);
  }
  const mesh_pot_1_1_85 = new THREE.Mesh(
    mesh_pot_1_1_85Geometry,
    materialMap["pot"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_pot_1_1_85.name = "Terracotta pot";
  if (endpoint_pot_1_1_85) {
    mesh_pot_1_1_85.position.copy(endpoint_pot_1_1_85.midpoint);
    mesh_pot_1_1_85.quaternion.copy(endpoint_pot_1_1_85.quaternion);
  }
  mesh_pot_1_1_85.castShadow = options.castShadow ?? true;
  mesh_pot_1_1_85.receiveShadow = options.receiveShadow ?? true;
  mesh_pot_1_1_85.userData.sculptComponent = {"id": "pot_1_1", "name": "Terracotta pot", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "cage_floor_1", "attachment": {"parentId": "cage_floor_1", "parentSocket": "cage_floor_1-surface", "localStart": [1.1, 0.040000000000000396, 0.04999999999999999], "localEnd": [1.1, 0.3400000000000004, 0.04999999999999999], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.15, "endRadius": 0.15, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.3, "height": 0.3, "depth": 0.3, "units": "m", "confidence": 0.8}, "transform": {"position": [1.1, 0.1900000000000004, 0.04999999999999999], "rotation": [0, 0, 0], "scale": [0.3, 0.3, 0.3]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "pot_1_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "pot"}}, "material": "pot", "materialLayers": ["pot"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.01, "normalPattern": "glazed tile with grout grooves", "displacementPattern": "", "occlusionPattern": "grout-line occlusion", "edgeWearPattern": "worn tile edges", "notes": "ceramic surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(184, 100, 58, 1.0)", "secondaryAlbedo": "rgba(184, 100, 58, 1.0)", "materialClass": "ceramic", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_pot_1_1_85.add(mesh_pot_1_1_85);
  meshes["pot_1_1"] = mesh_pot_1_1_85;
  colliders["pot_1_1"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["pot_1_1"] ??= [];
  destructionGroups["pot_1_1"].push(node_pot_1_1_85);

  const endpoint_plant_1_1_86 = makeAttachmentEndpoint(null);
  const node_plant_1_1_86 = new THREE.Group();
  node_plant_1_1_86.name = "Potted fern__pivot";
  node_plant_1_1_86.scale.set(1, 1, 1);
  if (endpoint_plant_1_1_86) {
    node_plant_1_1_86.position.copy(endpoint_plant_1_1_86.start);
    node_plant_1_1_86.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_plant_1_1_86.position.set(1.1, 0.6200000000000001, 0.04999999999999999);
    node_plant_1_1_86.rotation.set(-0.0, 0.0, -0.0);
  }
  node_plant_1_1_86.userData.sculptComponent = {"id": "plant_1_1", "name": "Potted fern", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "sphere", "topologyClass": "continuous-sculpt", "topologyRationale": "foliage clump", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "cage_floor_1", "attachment": null, "dimensions": {"width": 0.6, "height": 0.6, "depth": 0.45, "units": "m", "confidence": 0.8}, "transform": {"position": [1.1, 0.6200000000000001, 0.04999999999999999], "rotation": [-0.0, 0.0, -0.0], "scale": [0.6, 0.6, 0.45]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "plant_1_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "leaf"}}, "material": "leaf", "materialLayers": ["leaf"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.005, "normalPattern": "woven canvas weave", "displacementPattern": "", "occlusionPattern": "fold occlusion", "edgeWearPattern": "frayed hem", "notes": "fabric surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(95, 154, 58, 1.0)", "secondaryAlbedo": "rgba(95, 154, 58, 1.0)", "materialClass": "fabric", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_plant_1_1_86.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "plant_1_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "leaf"}};
  (nodes["cage_floor_1"] ?? root).add(node_plant_1_1_86);
  nodes["plant_1_1"] = node_plant_1_1_86;
  const mesh_plant_1_1_86Geometry = endpoint_plant_1_1_86
    ? new THREE.CylinderGeometry(endpoint_plant_1_1_86.endRadius, endpoint_plant_1_1_86.baseRadius, endpoint_plant_1_1_86.length, 16, 6)
    : new THREE.SphereGeometry(0.5, 32, 20);
  if (!endpoint_plant_1_1_86) {
    mesh_plant_1_1_86Geometry.scale(0.6, 0.6, 0.45);
  }
  const mesh_plant_1_1_86 = new THREE.Mesh(
    mesh_plant_1_1_86Geometry,
    materialMap["leaf"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_plant_1_1_86.name = "Potted fern";
  if (endpoint_plant_1_1_86) {
    mesh_plant_1_1_86.position.copy(endpoint_plant_1_1_86.midpoint);
    mesh_plant_1_1_86.quaternion.copy(endpoint_plant_1_1_86.quaternion);
  }
  mesh_plant_1_1_86.castShadow = options.castShadow ?? true;
  mesh_plant_1_1_86.receiveShadow = options.receiveShadow ?? true;
  mesh_plant_1_1_86.userData.sculptComponent = {"id": "plant_1_1", "name": "Potted fern", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "sphere", "topologyClass": "continuous-sculpt", "topologyRationale": "foliage clump", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "cage_floor_1", "attachment": null, "dimensions": {"width": 0.6, "height": 0.6, "depth": 0.45, "units": "m", "confidence": 0.8}, "transform": {"position": [1.1, 0.6200000000000001, 0.04999999999999999], "rotation": [-0.0, 0.0, -0.0], "scale": [0.6, 0.6, 0.45]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "plant_1_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "leaf"}}, "material": "leaf", "materialLayers": ["leaf"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.005, "normalPattern": "woven canvas weave", "displacementPattern": "", "occlusionPattern": "fold occlusion", "edgeWearPattern": "frayed hem", "notes": "fabric surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(95, 154, 58, 1.0)", "secondaryAlbedo": "rgba(95, 154, 58, 1.0)", "materialClass": "fabric", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_plant_1_1_86.add(mesh_plant_1_1_86);
  meshes["plant_1_1"] = mesh_plant_1_1_86;
  colliders["plant_1_1"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["plant_1_1"] ??= [];
  destructionGroups["plant_1_1"].push(node_plant_1_1_86);

  const endpoint_vine_1_87 = makeAttachmentEndpoint(null);
  const node_vine_1_87 = new THREE.Group();
  node_vine_1_87.name = "Trailing vine__pivot";
  node_vine_1_87.scale.set(1, 1, 1);
  if (endpoint_vine_1_87) {
    node_vine_1_87.position.copy(endpoint_vine_1_87.start);
    node_vine_1_87.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_vine_1_87.position.set(-1.2, -0.28000000000000025, 0.31999999999999995);
    node_vine_1_87.rotation.set(-0.0, 0.0, -0.0);
  }
  node_vine_1_87.userData.sculptComponent = {"id": "vine_1", "name": "Trailing vine", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "cage_floor_1", "attachment": null, "dimensions": {"width": 0.2, "height": 0.9, "depth": 0.1, "units": "m", "confidence": 0.8}, "transform": {"position": [-1.2, -0.28000000000000025, 0.31999999999999995], "rotation": [-0.0, 0.0, -0.0], "scale": [0.2, 0.9, 0.1]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "vine_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "leaf"}}, "material": "leaf", "materialLayers": ["leaf"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.005, "normalPattern": "woven canvas weave", "displacementPattern": "", "occlusionPattern": "fold occlusion", "edgeWearPattern": "frayed hem", "notes": "fabric surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(95, 154, 58, 1.0)", "secondaryAlbedo": "rgba(95, 154, 58, 1.0)", "materialClass": "fabric", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_vine_1_87.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "vine_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "leaf"}};
  (nodes["cage_floor_1"] ?? root).add(node_vine_1_87);
  nodes["vine_1"] = node_vine_1_87;
  const mesh_vine_1_87Geometry = endpoint_vine_1_87
    ? new THREE.CylinderGeometry(endpoint_vine_1_87.endRadius, endpoint_vine_1_87.baseRadius, endpoint_vine_1_87.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_vine_1_87) {
    mesh_vine_1_87Geometry.scale(0.2, 0.9, 0.1);
  }
  const mesh_vine_1_87 = new THREE.Mesh(
    mesh_vine_1_87Geometry,
    materialMap["leaf"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_vine_1_87.name = "Trailing vine";
  if (endpoint_vine_1_87) {
    mesh_vine_1_87.position.copy(endpoint_vine_1_87.midpoint);
    mesh_vine_1_87.quaternion.copy(endpoint_vine_1_87.quaternion);
  }
  mesh_vine_1_87.castShadow = options.castShadow ?? true;
  mesh_vine_1_87.receiveShadow = options.receiveShadow ?? true;
  mesh_vine_1_87.userData.sculptComponent = {"id": "vine_1", "name": "Trailing vine", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "cage_floor_1", "attachment": null, "dimensions": {"width": 0.2, "height": 0.9, "depth": 0.1, "units": "m", "confidence": 0.8}, "transform": {"position": [-1.2, -0.28000000000000025, 0.31999999999999995], "rotation": [-0.0, 0.0, -0.0], "scale": [0.2, 0.9, 0.1]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "vine_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "leaf"}}, "material": "leaf", "materialLayers": ["leaf"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.005, "normalPattern": "woven canvas weave", "displacementPattern": "", "occlusionPattern": "fold occlusion", "edgeWearPattern": "frayed hem", "notes": "fabric surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(95, 154, 58, 1.0)", "secondaryAlbedo": "rgba(95, 154, 58, 1.0)", "materialClass": "fabric", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_vine_1_87.add(mesh_vine_1_87);
  meshes["vine_1"] = mesh_vine_1_87;
  colliders["vine_1"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["vine_1"] ??= [];
  destructionGroups["vine_1"].push(node_vine_1_87);

  const endpoint_vent_0_88 = makeAttachmentEndpoint(null);
  const node_vent_0_88 = new THREE.Group();
  node_vent_0_88.name = "Side louvre vent__pivot";
  node_vent_0_88.scale.set(1, 1, 1);
  if (endpoint_vent_0_88) {
    node_vent_0_88.position.copy(endpoint_vent_0_88.start);
    node_vent_0_88.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_vent_0_88.position.set(0.14500000000000002, -2.3499999999999996, 0.0);
    node_vent_0_88.rotation.set(-0.0, 0.0, -0.0);
  }
  node_vent_0_88.userData.sculptComponent = {"id": "vent_0", "name": "Side louvre vent", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "side_1", "attachment": null, "dimensions": {"width": 0.06, "height": 0.6, "depth": 0.5, "units": "m", "confidence": 0.8}, "transform": {"position": [0.14500000000000002, -2.3499999999999996, 0.0], "rotation": [-0.0, 0.0, -0.0], "scale": [0.06, 0.6, 0.5]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "vent_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "shutter"}}, "material": "shutter", "materialLayers": ["shutter"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "f-vent_0", "kind": "contour", "description": "side louvre vent outline"}], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(122, 74, 44, 1.0)", "secondaryAlbedo": "rgba(122, 74, 44, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_vent_0_88.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "vent_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "shutter"}};
  (nodes["side_1"] ?? root).add(node_vent_0_88);
  nodes["vent_0"] = node_vent_0_88;
  const mesh_vent_0_88Geometry = endpoint_vent_0_88
    ? new THREE.CylinderGeometry(endpoint_vent_0_88.endRadius, endpoint_vent_0_88.baseRadius, endpoint_vent_0_88.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_vent_0_88) {
    mesh_vent_0_88Geometry.scale(0.06, 0.6, 0.5);
  }
  const mesh_vent_0_88 = new THREE.Mesh(
    mesh_vent_0_88Geometry,
    materialMap["shutter"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_vent_0_88.name = "Side louvre vent";
  if (endpoint_vent_0_88) {
    mesh_vent_0_88.position.copy(endpoint_vent_0_88.midpoint);
    mesh_vent_0_88.quaternion.copy(endpoint_vent_0_88.quaternion);
  }
  mesh_vent_0_88.castShadow = options.castShadow ?? true;
  mesh_vent_0_88.receiveShadow = options.receiveShadow ?? true;
  mesh_vent_0_88.userData.sculptComponent = {"id": "vent_0", "name": "Side louvre vent", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "side_1", "attachment": null, "dimensions": {"width": 0.06, "height": 0.6, "depth": 0.5, "units": "m", "confidence": 0.8}, "transform": {"position": [0.14500000000000002, -2.3499999999999996, 0.0], "rotation": [-0.0, 0.0, -0.0], "scale": [0.06, 0.6, 0.5]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "vent_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "shutter"}}, "material": "shutter", "materialLayers": ["shutter"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "f-vent_0", "kind": "contour", "description": "side louvre vent outline"}], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(122, 74, 44, 1.0)", "secondaryAlbedo": "rgba(122, 74, 44, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_vent_0_88.add(mesh_vent_0_88);
  meshes["vent_0"] = mesh_vent_0_88;
  colliders["vent_0"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["vent_0"] ??= [];
  destructionGroups["vent_0"].push(node_vent_0_88);

  const endpoint_vent_1_89 = makeAttachmentEndpoint(null);
  const node_vent_1_89 = new THREE.Group();
  node_vent_1_89.name = "Side louvre vent__pivot";
  node_vent_1_89.scale.set(1, 1, 1);
  if (endpoint_vent_1_89) {
    node_vent_1_89.position.copy(endpoint_vent_1_89.start);
    node_vent_1_89.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_vent_1_89.position.set(0.14500000000000002, 0.4500000000000002, 0.0);
    node_vent_1_89.rotation.set(-0.0, 0.0, -0.0);
  }
  node_vent_1_89.userData.sculptComponent = {"id": "vent_1", "name": "Side louvre vent", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "side_1", "attachment": null, "dimensions": {"width": 0.06, "height": 0.6, "depth": 0.5, "units": "m", "confidence": 0.8}, "transform": {"position": [0.14500000000000002, 0.4500000000000002, 0.0], "rotation": [-0.0, 0.0, -0.0], "scale": [0.06, 0.6, 0.5]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "vent_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "shutter"}}, "material": "shutter", "materialLayers": ["shutter"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(122, 74, 44, 1.0)", "secondaryAlbedo": "rgba(122, 74, 44, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_vent_1_89.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "vent_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "shutter"}};
  (nodes["side_1"] ?? root).add(node_vent_1_89);
  nodes["vent_1"] = node_vent_1_89;
  const mesh_vent_1_89Geometry = endpoint_vent_1_89
    ? new THREE.CylinderGeometry(endpoint_vent_1_89.endRadius, endpoint_vent_1_89.baseRadius, endpoint_vent_1_89.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_vent_1_89) {
    mesh_vent_1_89Geometry.scale(0.06, 0.6, 0.5);
  }
  const mesh_vent_1_89 = new THREE.Mesh(
    mesh_vent_1_89Geometry,
    materialMap["shutter"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_vent_1_89.name = "Side louvre vent";
  if (endpoint_vent_1_89) {
    mesh_vent_1_89.position.copy(endpoint_vent_1_89.midpoint);
    mesh_vent_1_89.quaternion.copy(endpoint_vent_1_89.quaternion);
  }
  mesh_vent_1_89.castShadow = options.castShadow ?? true;
  mesh_vent_1_89.receiveShadow = options.receiveShadow ?? true;
  mesh_vent_1_89.userData.sculptComponent = {"id": "vent_1", "name": "Side louvre vent", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "side_1", "attachment": null, "dimensions": {"width": 0.06, "height": 0.6, "depth": 0.5, "units": "m", "confidence": 0.8}, "transform": {"position": [0.14500000000000002, 0.4500000000000002, 0.0], "rotation": [-0.0, 0.0, -0.0], "scale": [0.06, 0.6, 0.5]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "vent_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "shutter"}}, "material": "shutter", "materialLayers": ["shutter"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(122, 74, 44, 1.0)", "secondaryAlbedo": "rgba(122, 74, 44, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_vent_1_89.add(mesh_vent_1_89);
  meshes["vent_1"] = mesh_vent_1_89;
  colliders["vent_1"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["vent_1"] ??= [];
  destructionGroups["vent_1"].push(node_vent_1_89);

  const endpoint_vent_2_90 = makeAttachmentEndpoint(null);
  const node_vent_2_90 = new THREE.Group();
  node_vent_2_90.name = "Side louvre vent__pivot";
  node_vent_2_90.scale.set(1, 1, 1);
  if (endpoint_vent_2_90) {
    node_vent_2_90.position.copy(endpoint_vent_2_90.start);
    node_vent_2_90.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_vent_2_90.position.set(0.14500000000000002, 3.25, 0.0);
    node_vent_2_90.rotation.set(-0.0, 0.0, -0.0);
  }
  node_vent_2_90.userData.sculptComponent = {"id": "vent_2", "name": "Side louvre vent", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "side_1", "attachment": null, "dimensions": {"width": 0.06, "height": 0.6, "depth": 0.5, "units": "m", "confidence": 0.8}, "transform": {"position": [0.14500000000000002, 3.25, 0.0], "rotation": [-0.0, 0.0, -0.0], "scale": [0.06, 0.6, 0.5]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "vent_2", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "shutter"}}, "material": "shutter", "materialLayers": ["shutter"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(122, 74, 44, 1.0)", "secondaryAlbedo": "rgba(122, 74, 44, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_vent_2_90.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "vent_2", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "shutter"}};
  (nodes["side_1"] ?? root).add(node_vent_2_90);
  nodes["vent_2"] = node_vent_2_90;
  const mesh_vent_2_90Geometry = endpoint_vent_2_90
    ? new THREE.CylinderGeometry(endpoint_vent_2_90.endRadius, endpoint_vent_2_90.baseRadius, endpoint_vent_2_90.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_vent_2_90) {
    mesh_vent_2_90Geometry.scale(0.06, 0.6, 0.5);
  }
  const mesh_vent_2_90 = new THREE.Mesh(
    mesh_vent_2_90Geometry,
    materialMap["shutter"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_vent_2_90.name = "Side louvre vent";
  if (endpoint_vent_2_90) {
    mesh_vent_2_90.position.copy(endpoint_vent_2_90.midpoint);
    mesh_vent_2_90.quaternion.copy(endpoint_vent_2_90.quaternion);
  }
  mesh_vent_2_90.castShadow = options.castShadow ?? true;
  mesh_vent_2_90.receiveShadow = options.receiveShadow ?? true;
  mesh_vent_2_90.userData.sculptComponent = {"id": "vent_2", "name": "Side louvre vent", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "side_1", "attachment": null, "dimensions": {"width": 0.06, "height": 0.6, "depth": 0.5, "units": "m", "confidence": 0.8}, "transform": {"position": [0.14500000000000002, 3.25, 0.0], "rotation": [-0.0, 0.0, -0.0], "scale": [0.06, 0.6, 0.5]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "vent_2", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "shutter"}}, "material": "shutter", "materialLayers": ["shutter"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(122, 74, 44, 1.0)", "secondaryAlbedo": "rgba(122, 74, 44, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_vent_2_90.add(mesh_vent_2_90);
  meshes["vent_2"] = mesh_vent_2_90;
  colliders["vent_2"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["vent_2"] ??= [];
  destructionGroups["vent_2"].push(node_vent_2_90);

  const attachment_tank_91 = {"parentId": "parapet", "parentSocket": "parapet-surface", "localStart": [0.0, 0.4999999999999993, -1.55], "localEnd": [0.0, 1.3999999999999992, -1.55], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.55, "endRadius": 0.55, "evidenceRefs": ["full-object"]};
  const endpoint_tank_91 = makeAttachmentEndpoint(attachment_tank_91);
  const node_tank_91 = new THREE.Group();
  node_tank_91.name = "Stainless water tank__pivot";
  node_tank_91.scale.set(1, 1, 1);
  if (endpoint_tank_91) {
    node_tank_91.position.copy(endpoint_tank_91.start);
    node_tank_91.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_tank_91.position.set(0.0, 0.9499999999999993, -1.55);
    node_tank_91.rotation.set(0.0, 0.0, 0.0);
  }
  node_tank_91.userData.sculptComponent = {"id": "tank", "name": "Stainless water tank", "level": "meso", "role": "body", "importance": 0.7, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "parapet", "attachment": {"parentId": "parapet", "parentSocket": "parapet-surface", "localStart": [0.0, 0.4999999999999993, -1.55], "localEnd": [0.0, 1.3999999999999992, -1.55], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.55, "endRadius": 0.55, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 1.1, "height": 0.9, "depth": 1.1, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, 0.9499999999999993, -1.55], "rotation": [0, 0, 0], "scale": [1.1, 0.9, 1.1]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "tank", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "steel"}}, "material": "steel", "materialLayers": ["steel"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(185, 188, 190, 1.0)", "secondaryAlbedo": "rgba(185, 188, 190, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}, "uvContract": {"status": "unwrapped", "strategy": "generated procedural coordinates", "materialId": "steel"}, "materialRegions": [{"regionId": "steel", "materialId": "steel", "profileId": "metal.steel-brushed", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-go-xanh\\/lab-i2t/nhagoxanh/material-evidence/11-steel.png", "bbox": {"x": 300, "y": 28, "width": 35, "height": 25}, "sourceWidth": 627, "sourceHeight": 627, "loaderWarnings": [], "coverage": 0.0022}}]};
  node_tank_91.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "tank", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "steel"}};
  (nodes["parapet"] ?? root).add(node_tank_91);
  nodes["tank"] = node_tank_91;
  const mesh_tank_91Geometry = endpoint_tank_91
    ? new THREE.CylinderGeometry(endpoint_tank_91.endRadius, endpoint_tank_91.baseRadius, endpoint_tank_91.length, 16, 6)
    : new THREE.CylinderGeometry(0.5, 0.5, 1, 24, 8);
  if (!endpoint_tank_91) {
    mesh_tank_91Geometry.scale(1.1, 0.9, 1.1);
  }
  const mesh_tank_91 = new THREE.Mesh(
    mesh_tank_91Geometry,
    materialMap["steel"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_tank_91.name = "Stainless water tank";
  if (endpoint_tank_91) {
    mesh_tank_91.position.copy(endpoint_tank_91.midpoint);
    mesh_tank_91.quaternion.copy(endpoint_tank_91.quaternion);
  }
  mesh_tank_91.castShadow = options.castShadow ?? true;
  mesh_tank_91.receiveShadow = options.receiveShadow ?? true;
  mesh_tank_91.userData.sculptComponent = {"id": "tank", "name": "Stainless water tank", "level": "meso", "role": "body", "importance": 0.7, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "parapet", "attachment": {"parentId": "parapet", "parentSocket": "parapet-surface", "localStart": [0.0, 0.4999999999999993, -1.55], "localEnd": [0.0, 1.3999999999999992, -1.55], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.55, "endRadius": 0.55, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 1.1, "height": 0.9, "depth": 1.1, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, 0.9499999999999993, -1.55], "rotation": [0, 0, 0], "scale": [1.1, 0.9, 1.1]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "tank", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "steel"}}, "material": "steel", "materialLayers": ["steel"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(185, 188, 190, 1.0)", "secondaryAlbedo": "rgba(185, 188, 190, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}, "uvContract": {"status": "unwrapped", "strategy": "generated procedural coordinates", "materialId": "steel"}, "materialRegions": [{"regionId": "steel", "materialId": "steel", "profileId": "metal.steel-brushed", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-go-xanh\\/lab-i2t/nhagoxanh/material-evidence/11-steel.png", "bbox": {"x": 300, "y": 28, "width": 35, "height": 25}, "sourceWidth": 627, "sourceHeight": 627, "loaderWarnings": [], "coverage": 0.0022}}]};
  node_tank_91.add(mesh_tank_91);
  meshes["tank"] = mesh_tank_91;
  colliders["tank"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["tank"] ??= [];
  destructionGroups["tank"].push(node_tank_91);

  const endpoint_tank_stand_92 = makeAttachmentEndpoint(null);
  const node_tank_stand_92 = new THREE.Group();
  node_tank_stand_92.name = "Tank iron stand__pivot";
  node_tank_stand_92.scale.set(1, 1, 1);
  if (endpoint_tank_stand_92) {
    node_tank_stand_92.position.copy(endpoint_tank_stand_92.start);
    node_tank_stand_92.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_tank_stand_92.position.set(0.0, 0.3000000000000007, -1.55);
    node_tank_stand_92.rotation.set(-0.0, 0.0, -0.0);
  }
  node_tank_stand_92.userData.sculptComponent = {"id": "tank_stand", "name": "Tank iron stand", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "parapet", "attachment": null, "dimensions": {"width": 0.9, "height": 0.4, "depth": 0.9, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, 0.3000000000000007, -1.55], "rotation": [-0.0, 0.0, -0.0], "scale": [0.9, 0.4, 0.9]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "tank_stand", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "iron"}}, "material": "iron", "materialLayers": ["iron"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "f-tank_stand", "kind": "contour", "description": "tank iron stand outline"}], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(74, 64, 56, 1.0)", "secondaryAlbedo": "rgba(74, 64, 56, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_tank_stand_92.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "tank_stand", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "iron"}};
  (nodes["parapet"] ?? root).add(node_tank_stand_92);
  nodes["tank_stand"] = node_tank_stand_92;
  const mesh_tank_stand_92Geometry = endpoint_tank_stand_92
    ? new THREE.CylinderGeometry(endpoint_tank_stand_92.endRadius, endpoint_tank_stand_92.baseRadius, endpoint_tank_stand_92.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_tank_stand_92) {
    mesh_tank_stand_92Geometry.scale(0.9, 0.4, 0.9);
  }
  const mesh_tank_stand_92 = new THREE.Mesh(
    mesh_tank_stand_92Geometry,
    materialMap["iron"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_tank_stand_92.name = "Tank iron stand";
  if (endpoint_tank_stand_92) {
    mesh_tank_stand_92.position.copy(endpoint_tank_stand_92.midpoint);
    mesh_tank_stand_92.quaternion.copy(endpoint_tank_stand_92.quaternion);
  }
  mesh_tank_stand_92.castShadow = options.castShadow ?? true;
  mesh_tank_stand_92.receiveShadow = options.receiveShadow ?? true;
  mesh_tank_stand_92.userData.sculptComponent = {"id": "tank_stand", "name": "Tank iron stand", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "parapet", "attachment": null, "dimensions": {"width": 0.9, "height": 0.4, "depth": 0.9, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, 0.3000000000000007, -1.55], "rotation": [-0.0, 0.0, -0.0], "scale": [0.9, 0.4, 0.9]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "tank_stand", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "iron"}}, "material": "iron", "materialLayers": ["iron"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "f-tank_stand", "kind": "contour", "description": "tank iron stand outline"}], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(74, 64, 56, 1.0)", "secondaryAlbedo": "rgba(74, 64, 56, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_tank_stand_92.add(mesh_tank_stand_92);
  meshes["tank_stand"] = mesh_tank_stand_92;
  colliders["tank_stand"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["tank_stand"] ??= [];
  destructionGroups["tank_stand"].push(node_tank_stand_92);

  // repetition system: floors (InstancedMesh, radial, count=2, level=meso)
  {
    const parent = nodes["root"] ?? root;
    const geo = new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
    const mat = materialMap["wall"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 });
    // Contract (PLAN_1.5 WS-E): instanceScale is ABSOLUTE, in the parent pivot's
    // local units -- it is never multiplied by the parent component's own declared
    // dimensional scale. This falls out of the same fix as componentTree: the pivot
    // Group this cluster is parented to always carries identity scale (dimensions are
    // baked into that component's OWN geometry, not exposed on the Group), so an
    // instanced fastener/tooth/spoke sized [0.05, 0.05, 0.05] renders at exactly that
    // size regardless of how non-uniformly its host component is shaped, and a
    // `radial` ring's placement stays circular instead of being squashed into an
    // ellipse by a non-uniform host.
    const scl = [0.1, 0.1, 0.1];
    const axis = new THREE.Vector3(0.0, 0.0, 1.0).normalize();
    const radius = 0.0;
    const seed = Math.abs(axis.z) < 0.9 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(1, 0, 0);
    const perp = new THREE.Vector3().crossVectors(axis, seed).normalize();
    // One InstancedMesh = one draw call for all repeated parts (teeth/fasteners/spokes),
    // replacing the former per-instance Mesh clone loop (real-time perf principle).
    const cluster = new THREE.InstancedMesh(geo, mat, 2);
    const _m = new THREE.Matrix4();
    const _p = new THREE.Vector3();
    const _q = new THREE.Quaternion();
    const _s = new THREE.Vector3(scl[0], scl[1], scl[2]);
    for (let i = 0; i < 2; i++) {
      const ang = ((0.0) + (i * 360) / 2) * Math.PI / 180;
      const dir = perp.clone().applyQuaternion(new THREE.Quaternion().setFromAxisAngle(axis, ang));
      _p.copy(radius > 0 ? dir.clone().multiplyScalar(radius * 0.5) : new THREE.Vector3());
      _q.setFromUnitVectors(new THREE.Vector3(1, 0, 0), dir);
      _m.compose(_p, _q, _s);
      cluster.setMatrixAt(i, _m);
    }
    cluster.instanceMatrix.needsUpdate = true;
    cluster.castShadow = options.castShadow ?? true;
    cluster.receiveShadow = options.receiveShadow ?? true;
    cluster.name = "floors";
    parent.add(cluster);
  }

  root.userData.sculptRuntime = { nodes, meshes, sockets, colliders, destructionGroups } satisfies ProceduralModelRuntime;
  root.userData.lookDevTargets = {"qualityPriority": "reference-fidelity", "materialPass": {"albedoPaletteRequired": true, "roughnessVariationRequired": true, "normalOrBumpRequired": true, "localOverridesRequired": true, "minimumTextureResolution": 1024, "preferredTextureResolution": 2048, "independentMapChannels": ["albedo", "roughness", "height", "normal", "ambient-occlusion"], "requiredSurfaceFrequencyBands": ["macro", "meso", "micro"], "geometryReliefRequiredWhenSilhouetteAffected": true, "referencePbrExtraction": {"requiredWhenSourceImagePresent": true, "targetThreshold": 0.7, "stopOnLowConfidence": true, "script": "forge/stage1_intake/extract_pbr_evidence.py", "acceptedLimitation": "single-image extraction is reference-derived inference, not exact photogrammetry"}, "mustAvoid": ["single flat albedo per material", "uniform roughness", "albedo texture reused as roughness/height/normal/AO", "single-frequency random noise", "plastic-looking smooth bark, stone, cloth, foliage, or aged material", "local color/detail described only in prose without material masks", "claiming exact PBR recovery when confidence is below the target threshold"]}, "lightingPass": {"requiredTerms": ["key light", "fill light", "rim or environment light", "exposure", "tone mapping", "background", "contact shadow"], "mustAvoid": ["ambient-only lighting", "flat value range", "missing contact shadow", "reference lighting copied without separating material readability"]}, "screenshotReview": ["Compare albedo palette and local color zones.", "Compare roughness/normal/bump response under light.", "Compare cavity dirt, edge wear, stains, moss, scratches, or other local masks.", "Compare key/fill/rim structure, exposure, tone mapping, background, and contact shadows.", "Capture a neutral-light render to verify material readability without reference lighting.", "Capture a grazing-light close-up to expose flat normals, uniform roughness, tiling, and plastic highlights.", "Capture a reference-matched render from the same camera framing as the source."]};
  root.userData.actionReadiness = {
    note: 'Use root.userData.sculptRuntime.nodes for transforms, sockets for attachments, colliders for physics proxies, and destructionGroups for breakable sets.',
  };
  return root;
}

export function createNhaGoXanhLookDevLights(
  mode: 'neutral' | 'grazing' | 'reference' = 'neutral',
): THREE.Group {
  const lights = new THREE.Group();
  lights.name = "Nha-go-xanh look-dev lights";
  const hemi = new THREE.HemisphereLight(
    mode === 'reference' ? 0xfff0d6 : 0xf2f4ff,
    0x363b42,
    mode === 'grazing' ? 0.28 : mode === 'reference' ? 0.72 : 0.85,
  );
  lights.add(hemi);
  const key = new THREE.DirectionalLight(
    mode === 'reference' ? 0xffcf8a : 0xfff4e8,
    mode === 'grazing' ? 4.2 : mode === 'reference' ? 2.6 : 2.15,
  );
  if (mode === 'grazing') key.position.set(7.5, 1.1, 4.0);
  else if (mode === 'reference') key.position.set(-4.5, 7.5, 5.0);
  else key.position.set(-4.0, 6.0, 5.5);
  key.castShadow = true;
  key.shadow.mapSize.set(4096, 4096);
  key.shadow.bias = -0.00025;
  key.shadow.normalBias = 0.018;
  key.shadow.radius = 7;
  key.shadow.blurSamples = 24;
  key.shadow.camera.near = 0.5;
  key.shadow.camera.far = 30;
  key.shadow.camera.left = -2.6;
  key.shadow.camera.right = 2.6;
  key.shadow.camera.top = 2.6;
  key.shadow.camera.bottom = -2.6;
  key.shadow.camera.updateProjectionMatrix();
  lights.add(key);
  const fill = new THREE.DirectionalLight(0xa8c4ff, mode === 'grazing' ? 0.12 : 0.42);
  fill.position.set(4.0, 3.0, 3.5);
  lights.add(fill);
  const rim = new THREE.DirectionalLight(0xfff1c4, mode === 'grazing' ? 0.28 : 0.85);
  rim.position.set(0.5, 4.5, -6.0);
  lights.add(rim);
  lights.userData.reviewMode = mode;
  lights.userData.lightingFromPhoto = [{"role": "key", "type": "directional", "direction": "upper-left front", "color": "#fff4e0", "intensity": 2.2, "castShadow": true, "notes": "soft daylight key from upper left as in all 4 views"}, {"role": "fill", "type": "hemisphere", "skyColor": "#ffffff", "groundColor": "#c9c4b8", "intensity": 1.4, "notes": "neutral studio fill, low contrast"}, {"role": "environment", "type": "rim/environment", "intensity": 0.4, "notes": "light grey studio background #e8e8e8; exposure 1.0 with ACES filmic tone mapping"}, {"role": "contact", "type": "contact shadow", "notes": "soft ground shadow under plinth toward lower right (contact shadow on floor plane)"}];
  lights.userData.lookDevTargets = {"qualityPriority": "reference-fidelity", "materialPass": {"albedoPaletteRequired": true, "roughnessVariationRequired": true, "normalOrBumpRequired": true, "localOverridesRequired": true, "minimumTextureResolution": 1024, "preferredTextureResolution": 2048, "independentMapChannels": ["albedo", "roughness", "height", "normal", "ambient-occlusion"], "requiredSurfaceFrequencyBands": ["macro", "meso", "micro"], "geometryReliefRequiredWhenSilhouetteAffected": true, "referencePbrExtraction": {"requiredWhenSourceImagePresent": true, "targetThreshold": 0.7, "stopOnLowConfidence": true, "script": "forge/stage1_intake/extract_pbr_evidence.py", "acceptedLimitation": "single-image extraction is reference-derived inference, not exact photogrammetry"}, "mustAvoid": ["single flat albedo per material", "uniform roughness", "albedo texture reused as roughness/height/normal/AO", "single-frequency random noise", "plastic-looking smooth bark, stone, cloth, foliage, or aged material", "local color/detail described only in prose without material masks", "claiming exact PBR recovery when confidence is below the target threshold"]}, "lightingPass": {"requiredTerms": ["key light", "fill light", "rim or environment light", "exposure", "tone mapping", "background", "contact shadow"], "mustAvoid": ["ambient-only lighting", "flat value range", "missing contact shadow", "reference lighting copied without separating material readability"]}, "screenshotReview": ["Compare albedo palette and local color zones.", "Compare roughness/normal/bump response under light.", "Compare cavity dirt, edge wear, stains, moss, scratches, or other local masks.", "Compare key/fill/rim structure, exposure, tone mapping, background, and contact shadows.", "Capture a neutral-light render to verify material readability without reference lighting.", "Capture a grazing-light close-up to expose flat normals, uniform roughness, tiling, and plastic highlights.", "Capture a reference-matched render from the same camera framing as the source."]};
  return lights;
}

// PBR materials (clearcoat/iridescence/transmission/anisotropy) need an environment
// map to visually behave as intended — call this once per renderer and assign the
// result to scene.environment before rendering. No external HDR asset required.
export function createNhaGoXanhEnvironment(renderer: THREE.WebGLRenderer): THREE.Texture {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const texture = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  pmrem.dispose();
  return texture;
}

// Plan 1.3 §3.2 — auto-framing by bounding box. The Divine Eye can only compare a
// render to the reference if the object is FRAMED consistently (an object framed
// differently scores as wrong even when its shape is right). This positions the camera
// deterministically from the object's bounding box so it fills the frame at a stable
// margin, and sets near/far to the object scale. Call after adding the model to the
// scene, and again on resize (after updating camera.aspect).
export function frameNhaGoXanhCamera(
  camera: THREE.PerspectiveCamera,
  object: THREE.Object3D,
  options: { margin?: number; azimuthDeg?: number; elevationDeg?: number } = {},
): void {
  const box = new THREE.Box3().setFromObject(object);
  if (box.isEmpty()) return;
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  const margin = options.margin ?? 1.15;
  const maxDim = Math.max(size.x, size.y, size.z) * margin;
  const fov = (camera.fov * Math.PI) / 180;
  // distance so the largest object dimension fits vertically in the frame
  const distance = (maxDim / 2) / Math.tan(fov / 2);
  const az = ((options.azimuthDeg ?? 0) * Math.PI) / 180;
  const el = ((options.elevationDeg ?? 0) * Math.PI) / 180;
  const dir = new THREE.Vector3(
    Math.sin(az) * Math.cos(el),
    Math.sin(el),
    Math.cos(az) * Math.cos(el),
  );
  camera.position.copy(center).addScaledVector(dir, distance);
  camera.near = Math.max(0.01, distance - maxDim);
  camera.far = distance + maxDim * 2;
  camera.lookAt(center);
  camera.updateProjectionMatrix();
}

// Plan 1.3 §3.2c — PRESENTATION composer (DOF + bloom). CRITICAL (R-POSTFX): this is
// for the showcase/hero render ONLY. The Divine Eye's EVALUATION render MUST use a
// plain renderer with NO composer — bloom blows highlights and DOF blurs edges, which
// would corrupt the deterministic IoU/DCD/edge/blowout signals. Enable dof/bloom ONLY
// when the reference photo actually exhibits them (detect_reference_effects.py authorizes).
export function createNhaGoXanhPresentationComposer(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  camera: THREE.Camera,
  options: { dof?: boolean; bloom?: boolean; bloomStrength?: number; dofFocus?: number; dofAperture?: number } = {},
): EffectComposer {
  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  if (options.dof) {
    composer.addPass(new BokehPass(scene, camera, {
      focus: options.dofFocus ?? 10.0,
      aperture: options.dofAperture ?? 0.0002,
      maxblur: 0.01,
    }));
  }
  if (options.bloom) {
    const size = new THREE.Vector2();
    renderer.getSize(size);
    composer.addPass(new UnrealBloomPass(size, options.bloomStrength ?? 0.4, 0.4, 0.85));
  }
  return composer;
}

export function configureNhaGoXanhRenderer(renderer: THREE.WebGLRenderer): void {
  // Load-bearing for view-dependent finishes (anodized / Doppler): without ACES + sRGB
  // the environment reflection reads flat/washed instead of a believable metal response.
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
}

export function createNhaGoXanhInspectControls(
  camera: THREE.Camera,
  domElement: HTMLElement,
): OrbitControls {
  // View-dependent finishes only read correctly once the user orbits — their color
  // comes from the environment reflection, not albedo, so free rotation matters here.
  const controls = new OrbitControls(camera, domElement);
  controls.enableDamping = true;
  controls.minDistance = 1.0;
  controls.maxDistance = 8.0;
  controls.autoRotate = false;
  return controls;
}
