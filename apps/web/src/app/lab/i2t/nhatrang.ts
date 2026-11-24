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

// Generated from ObjectSculptSpec target: Nha-trang-san-thuong
// Sculpt build pass: optimization-pass
// This factory is intentionally pass-gated. Finish browser screenshot review before unlocking deeper passes.
export function createNhaTrangSanThuongModel(options: ProceduralModelOptions = {}): THREE.Group {
  const root = new THREE.Group();
  root.name = "Nha-trang-san-thuong";
  root.userData.reconstructionEvidence = {"itemFamily": null, "subtype": null, "componentAdapter": null, "route": null, "exactnessTier": null, "referenceCamera": {"solved": false, "fovDegrees": 40.0, "aspect": 1.0, "orientation": {"yaw": 0.0, "pitch": 0.0, "roll": 0.0}, "positionHint": [0.0, 0.0, 3.0], "note": "For likeness work, solve the reference camera (forge/stage1_intake/solve_camera_pose.py) so the review render aligns with the photo and the reference can be projected. Confirm by overlay review."}, "approximationNotes": []};
  root.userData.materialPipeline = {"schemaVersion": 1, "status": "proceed", "registry": "C:\\Users\\HuynhPhan\\.img2threejs\\releases\\0c0c49bc168e648dbaf9c8c080474de0b3a941b6\\img2threejs\\docs\\materials\\material-reference.json", "analysisArtifact": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-trang-san-thuong\\material-analysis.json", "targetThreshold": 0.7, "unresolvedNotObservedMaterials": [], "regions": [{"componentId": "side_0", "regionId": "wall", "specMaterialId": "wall", "profileId": "stone.natural", "status": "proceed"}, {"componentId": "plinth", "regionId": "plinth", "specMaterialId": "plinth", "profileId": "stone.natural", "status": "proceed"}, {"componentId": "mullion_0_0", "regionId": "frame", "specMaterialId": "frame", "profileId": "metal.steel-brushed", "status": "proceed"}, {"componentId": "glaze_0", "regionId": "glass", "specMaterialId": "glass", "profileId": "plastic.glossy", "status": "proceed"}, {"componentId": "sign", "regionId": "sign", "specMaterialId": "sign", "profileId": "wood.unfinished", "status": "proceed"}, {"componentId": "sign_text", "regionId": "signtxt", "specMaterialId": "signtxt", "profileId": "plastic.matte", "status": "proceed"}, {"componentId": "wlamp_0", "regionId": "lamp", "specMaterialId": "lamp", "profileId": "plastic.matte", "status": "proceed"}, {"componentId": "stool_0", "regionId": "wood", "specMaterialId": "wood", "profileId": "wood.unfinished", "status": "proceed"}, {"componentId": "deck", "regionId": "deck", "specMaterialId": "deck", "profileId": "wood.unfinished", "status": "proceed"}, {"componentId": "umb_0", "regionId": "umbrella", "specMaterialId": "umbrella", "profileId": "fabric.woven-matte", "status": "proceed"}, {"componentId": "gplant_0", "regionId": "leaf", "specMaterialId": "leaf", "profileId": "fabric.woven-matte", "status": "proceed"}, {"componentId": "gpot_0", "regionId": "pot", "specMaterialId": "pot", "profileId": "stone.natural", "status": "proceed"}], "controlledViewsRequired": ["albedo-unlit", "environment-reflection", "grazing", "neutral-studio", "reference-beauty"]};
  root.userData.materialReferenceRegistry = "C:\\Users\\HuynhPhan\\.img2threejs\\releases\\0c0c49bc168e648dbaf9c8c080474de0b3a941b6\\img2threejs\\docs\\materials\\material-reference.json";

  const materialMap: Record<string, THREE.Material> = {};
  materialMap["wall"] = createSculptMaterial(
    "wall",
    {"id": "wall", "name": "White painted render", "type": "standard", "shaderModel": "MeshStandardMaterial / PBR approximation", "baseColor": "#e2dfd9", "color": "#e2dfd9", "albedo": {"dominant": "#e2dfd9", "secondary": ["#d8d4cc"], "samplingNotes": "sampled from reference front view"}, "colorVariation": {"palette": ["#e2dfd9", "#d8d4cc"], "pattern": "mottled", "amplitude": 0.15, "heightCorrelation": 0.3}, "textureResolution": 1024, "textureProjection": {"mode": "uv", "repeat": [2.0, 2.0], "anisotropy": 8, "texelDensityIntent": "Preserve stable world/object-scale detail; do not stretch micro detail with component scale."}, "surfaceFrequencyBands": [{"id": "macro", "frequency": 2.0, "amplitude": 0.42, "role": "broad color and height breakup"}, {"id": "meso", "frequency": 12.0, "amplitude": 0.22, "role": "ridges, pores, grain, dents, or equivalent visible relief"}, {"id": "micro", "frequency": 56.0, "amplitude": 0.08, "role": "highlight breakup visible under grazing light"}], "roughness": {"base": 0.78, "variation": 0.15, "map": "independent-procedural-field", "localResponse": "higher roughness in cavities, lower roughness on worn edges"}, "metalness": {"base": 0.0, "variation": 0.0}, "normal": {"pattern": "derived-from-independent-height-field", "strength": 0.35, "scale": 24.0, "space": "tangent"}, "bump": {"pattern": "none", "amplitude": 0.0, "scale": 1.0}, "displacement": {"pattern": "none", "amplitude": 0.0, "scale": 1.0, "silhouetteAffects": false}, "ambientOcclusion": {"cavityStrength": 0.25, "contactShadowBias": 0.35, "notes": "Darken creases, seams, intersections, and recessed local features."}, "wear": {"edgeWear": 0.0, "scratches": [], "chips": []}, "dirt": {"amount": 0.0, "cavityBias": 0.0, "color": "#2F2A22"}, "localOverrides": [{"id": "foot-grime", "kind": "stain", "region": "grime band at wall foot", "color": "#d8d4cc", "roughnessDelta": 0.03}, {"id": "drip-stains", "kind": "stain", "region": "rain streaks under ledges", "color": "#d8d4cc", "roughnessDelta": 0.02}], "shaderNotes": ["Prefer MeshPhysicalMaterial when clearcoat, sheen, transmission, or thin-surface response is observed; otherwise use MeshStandardMaterial-compatible PBR channels.", "Generate albedo, roughness, height/normal, and AO independently; never alias albedo into roughness.", "Use normal/bump/displacement only when they map to observed surface relief.", "Use displacement geometry when the observed relief changes the close-up silhouette; texture-only relief is insufficient there."], "notes": "Replace with image-derived color, roughness, noise, and edge-wear notes.", "referenceMaterialId": "stone.natural", "materialFamily": "stone", "materialSubtype": "natural", "materialFinish": "rough-or-polished", "materialReference": {"registry": "C:\\Users\\HuynhPhan\\.img2threejs\\releases\\0c0c49bc168e648dbaf9c8c080474de0b3a941b6\\img2threejs\\docs\\materials\\material-reference.json", "profileId": "stone.natural", "method": "family-subtype-finish", "confidence": 0.759, "sourceRefs": ["three.mesh-standard", "three.mesh-physical", "adobe.pbr-guide-1", "mit.material-recognition"], "requiredMaps": ["map", "roughnessMap", "normalMap"], "optionalMaps": ["aoMap", "displacementMap", "clearcoatMap"], "validationViews": ["albedo-unlit", "neutral-studio", "grazing", "reference-beauty"]}, "clearcoat": {"base": 0.0, "variation": 0.0}, "referencePbr": {"version": "1.0", "sourceImage": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-trang-san-thuong\\/lab-i2t/nhatrang/material-evidence/00-wall.png", "extractor": "stage1_intake/extract_pbr_evidence.py", "method": "single-image pixel evidence with de-lighting estimate; not photogrammetry", "usable": true, "verdict": "pass", "confidence": 0.759, "estimatedFidelity": 0.759, "targetThreshold": 0.7, "hardLimit": "A single image cannot uniquely recover true albedo/roughness/normal/AO; maps are reference-derived estimates.", "maps": {"albedo": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-trang-san-thuong\\/lab-i2t/nhatrang/material-evidence/pbr-00-wall/wall_albedo.png", "url": "wall_albedo.png", "channel": "albedo", "source": "reference-pixel-extraction"}, "roughness": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-trang-san-thuong\\/lab-i2t/nhatrang/material-evidence/pbr-00-wall/wall_roughness.png", "url": "wall_roughness.png", "channel": "roughness", "source": "reference-pixel-extraction"}, "height": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-trang-san-thuong\\/lab-i2t/nhatrang/material-evidence/pbr-00-wall/wall_height.png", "url": "wall_height.png", "channel": "height", "source": "reference-pixel-extraction"}, "normal": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-trang-san-thuong\\/lab-i2t/nhatrang/material-evidence/pbr-00-wall/wall_normal.png", "url": "wall_normal.png", "channel": "normal", "source": "reference-pixel-extraction"}, "ao": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-trang-san-thuong\\/lab-i2t/nhatrang/material-evidence/pbr-00-wall/wall_ao.png", "url": "wall_ao.png", "channel": "ao", "source": "reference-pixel-extraction"}}, "diagnostics": {"sourceWidth": 60, "sourceHeight": 12, "mapSize": 512, "cropBBoxPixels": {"x": 0, "y": 0, "width": 60, "height": 12}, "mask": {"backgroundColor": "#E3DDDB", "backgroundNoise": 219.458, "transparentPixelFraction": 0.0, "foregroundCoverage": 1.0}, "mapStats": {"valueRange": 0.6537, "heightP90Gradient": 0.01494, "roughnessBase": 0.682, "roughnessVariation": 0.05, "normalStrength": 0.174, "blurRadius": 10}, "palette": ["#E3DEDC", "#E5DFDD", "#525251", "#DBD7D5", "#EEE9E7"]}, "warnings": ["foreground mask is tiny; material extraction is likely unreliable", "image is not clearly isolated from background; using most pixels as material evidence", "object/background separation is weak", "single-image inverse rendering cannot prove true physical PBR; confidence is capped"]}, "textureAnalysis": {"finishClass": "brushed-steel", "recipe": {"metalness": 1.0, "roughness": 0.35, "clearcoat": 0.0, "clearcoatRoughness": 0.0, "transmission": 0.0, "ior": 1.5, "envMapIntensity": 1.0, "anisotropy": 1.0, "procedural": "brushed"}, "palette": ["#424242", "#D8D5D3", "#E4DFDD", "#E3DEDC", "#E4DEDC"], "paletteHueRisk": [], "gradientAxis": "vertical", "stats": {"meanLum": 199.1, "meanSaturation": 0.03, "gradientStrength": 0.658, "mottle": 0.002, "streakRatio": 0.16, "hueSpread": 0.0, "specularFraction": 0.045}}, "materialEvidence": {"componentId": "side_0", "regionId": "wall", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-trang-san-thuong\\/lab-i2t/nhatrang/material-evidence/00-wall.png", "bbox": {"x": 300, "y": 368, "width": 60, "height": 12}, "sourceWidth": 656, "sourceHeight": 599, "loaderWarnings": [], "coverage": 0.0018}, "observations": ["near-neutral colour response", "directional surface frequency", "strong image-space gradient; verify it is material pattern, not lighting", "single-image PBR inference requires controlled render validation"], "hypothesis": {"componentId": "side_0", "regionId": "wall", "materialId": null, "family": "stone", "subtype": "natural", "finish": "rough-or-polished", "aliases": [], "confidence": 0.759, "source": "vision"}, "alternatives": []}},
    options
  );
  materialMap["plinth"] = createSculptMaterial(
    "plinth",
    {"id": "plinth", "name": "Grey concrete step", "type": "standard", "shaderModel": "MeshStandardMaterial / PBR approximation", "baseColor": "#a9a7a2", "color": "#a9a7a2", "albedo": {"dominant": "#a9a7a2", "secondary": ["#a9a7a2"], "samplingNotes": "sampled from reference front view"}, "colorVariation": {"palette": ["#a9a7a2"], "pattern": "mottled", "amplitude": 0.15, "heightCorrelation": 0.3}, "textureResolution": 1024, "textureProjection": {"mode": "uv", "repeat": [2.0, 2.0], "anisotropy": 8, "texelDensityIntent": "Preserve stable world/object-scale detail; do not stretch micro detail with component scale."}, "surfaceFrequencyBands": [{"id": "macro", "frequency": 2.0, "amplitude": 0.42, "role": "broad color and height breakup"}, {"id": "meso", "frequency": 12.0, "amplitude": 0.22, "role": "ridges, pores, grain, dents, or equivalent visible relief"}, {"id": "micro", "frequency": 56.0, "amplitude": 0.08, "role": "highlight breakup visible under grazing light"}], "roughness": {"base": 0.78, "variation": 0.15, "map": "independent-procedural-field", "localResponse": "higher roughness in cavities, lower roughness on worn edges"}, "metalness": {"base": 0.0, "variation": 0.0}, "normal": {"pattern": "derived-from-independent-height-field", "strength": 0.35, "scale": 24.0, "space": "tangent"}, "bump": {"pattern": "none", "amplitude": 0.0, "scale": 1.0}, "displacement": {"pattern": "none", "amplitude": 0.0, "scale": 1.0, "silhouetteAffects": false}, "ambientOcclusion": {"cavityStrength": 0.25, "contactShadowBias": 0.35, "notes": "Darken creases, seams, intersections, and recessed local features."}, "wear": {"edgeWear": 0.0, "scratches": [], "chips": []}, "dirt": {"amount": 0.0, "cavityBias": 0.0, "color": "#2F2A22"}, "localOverrides": [], "shaderNotes": ["Prefer MeshPhysicalMaterial when clearcoat, sheen, transmission, or thin-surface response is observed; otherwise use MeshStandardMaterial-compatible PBR channels.", "Generate albedo, roughness, height/normal, and AO independently; never alias albedo into roughness.", "Use normal/bump/displacement only when they map to observed surface relief.", "Use displacement geometry when the observed relief changes the close-up silhouette; texture-only relief is insufficient there."], "notes": "Replace with image-derived color, roughness, noise, and edge-wear notes.", "referenceMaterialId": "stone.natural", "materialFamily": "stone", "materialSubtype": "natural", "materialFinish": "rough-or-polished", "materialReference": {"registry": "C:\\Users\\HuynhPhan\\.img2threejs\\releases\\0c0c49bc168e648dbaf9c8c080474de0b3a941b6\\img2threejs\\docs\\materials\\material-reference.json", "profileId": "stone.natural", "method": "family-subtype-finish", "confidence": 0.716, "sourceRefs": ["three.mesh-standard", "three.mesh-physical", "adobe.pbr-guide-1", "mit.material-recognition"], "requiredMaps": ["map", "roughnessMap", "normalMap"], "optionalMaps": ["aoMap", "displacementMap", "clearcoatMap"], "validationViews": ["albedo-unlit", "neutral-studio", "grazing", "reference-beauty"]}, "clearcoat": {"base": 0.0, "variation": 0.0}, "referencePbr": {"version": "1.0", "sourceImage": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-trang-san-thuong\\/lab-i2t/nhatrang/material-evidence/01-plinth.png", "extractor": "stage1_intake/extract_pbr_evidence.py", "method": "single-image pixel evidence with de-lighting estimate; not photogrammetry", "usable": true, "verdict": "pass", "confidence": 0.716, "estimatedFidelity": 0.716, "targetThreshold": 0.7, "hardLimit": "A single image cannot uniquely recover true albedo/roughness/normal/AO; maps are reference-derived estimates.", "maps": {"albedo": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-trang-san-thuong\\/lab-i2t/nhatrang/material-evidence/pbr-01-plinth/plinth_albedo.png", "url": "plinth_albedo.png", "channel": "albedo", "source": "reference-pixel-extraction"}, "roughness": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-trang-san-thuong\\/lab-i2t/nhatrang/material-evidence/pbr-01-plinth/plinth_roughness.png", "url": "plinth_roughness.png", "channel": "roughness", "source": "reference-pixel-extraction"}, "height": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-trang-san-thuong\\/lab-i2t/nhatrang/material-evidence/pbr-01-plinth/plinth_height.png", "url": "plinth_height.png", "channel": "height", "source": "reference-pixel-extraction"}, "normal": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-trang-san-thuong\\/lab-i2t/nhatrang/material-evidence/pbr-01-plinth/plinth_normal.png", "url": "plinth_normal.png", "channel": "normal", "source": "reference-pixel-extraction"}, "ao": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-trang-san-thuong\\/lab-i2t/nhatrang/material-evidence/pbr-01-plinth/plinth_ao.png", "url": "plinth_ao.png", "channel": "ao", "source": "reference-pixel-extraction"}}, "diagnostics": {"sourceWidth": 220, "sourceHeight": 10, "mapSize": 512, "cropBBoxPixels": {"x": 0, "y": 0, "width": 220, "height": 10}, "mask": {"backgroundColor": "#ABA5A2", "backgroundNoise": 1.732, "transparentPixelFraction": 0.0, "foregroundCoverage": 1.0}, "mapStats": {"valueRange": 0.08, "heightP90Gradient": 0.02421, "roughnessBase": 0.706, "roughnessVariation": 0.05, "normalStrength": 0.185, "blurRadius": 10}, "palette": ["#ABA5A1", "#AAA4A0", "#ACA6A2", "#AAA39F", "#ACA5A1"]}, "warnings": ["foreground mask is tiny; material extraction is likely unreliable", "image is not clearly isolated from background; using most pixels as material evidence", "object/background separation is weak", "single-image inverse rendering cannot prove true physical PBR; confidence is capped", "low value range weakens height/roughness inference"]}, "textureAnalysis": {"finishClass": "brushed-steel", "recipe": {"metalness": 1.0, "roughness": 0.35, "clearcoat": 0.0, "clearcoatRoughness": 0.0, "transmission": 0.0, "ior": 1.5, "envMapIntensity": 1.0, "anisotropy": 1.0, "procedural": "brushed"}, "palette": ["#ACA5A2", "#ABA4A1", "#AAA3A0", "#AAA4A1", "#AAA4A1"], "paletteHueRisk": [], "gradientAxis": "horizontal", "stats": {"meanLum": 166.1, "meanSaturation": 0.059, "gradientStrength": 0.012, "mottle": 0.003, "streakRatio": 8.3, "hueSpread": 0.0, "specularFraction": 0.0}}, "materialEvidence": {"componentId": "plinth", "regionId": "plinth", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-trang-san-thuong\\/lab-i2t/nhatrang/material-evidence/01-plinth.png", "bbox": {"x": 215, "y": 565, "width": 220, "height": 10}, "sourceWidth": 656, "sourceHeight": 599, "loaderWarnings": [], "coverage": 0.0056}, "observations": ["near-neutral colour response", "directional surface frequency", "single-image PBR inference requires controlled render validation"], "hypothesis": {"componentId": "plinth", "regionId": "plinth", "materialId": null, "family": "stone", "subtype": "natural", "finish": "rough-or-polished", "aliases": [], "confidence": 0.716, "source": "vision"}, "alternatives": []}},
    options
  );
  materialMap["frame"] = createSculptMaterial(
    "frame",
    {"id": "frame", "name": "Black aluminium window frame", "type": "standard", "shaderModel": "MeshStandardMaterial / PBR approximation", "baseColor": "#2e3033", "color": "#2e3033", "albedo": {"dominant": "#2e3033", "secondary": ["#2e3033"], "samplingNotes": "sampled from reference front view"}, "colorVariation": {"palette": ["#2e3033"], "pattern": "mottled", "amplitude": 0.15, "heightCorrelation": 0.3}, "textureResolution": 1024, "textureProjection": {"mode": "uv", "repeat": [2.0, 2.0], "anisotropy": 8, "texelDensityIntent": "Preserve stable world/object-scale detail; do not stretch micro detail with component scale."}, "surfaceFrequencyBands": [{"id": "macro", "frequency": 2.0, "amplitude": 0.42, "role": "broad color and height breakup"}, {"id": "meso", "frequency": 12.0, "amplitude": 0.22, "role": "ridges, pores, grain, dents, or equivalent visible relief"}, {"id": "micro", "frequency": 56.0, "amplitude": 0.08, "role": "highlight breakup visible under grazing light"}], "roughness": {"base": 0.35, "variation": 0.15, "map": "independent-procedural-field", "localResponse": "higher roughness in cavities, lower roughness on worn edges"}, "metalness": {"base": 1.0, "variation": 0.0}, "normal": {"pattern": "derived-from-independent-height-field", "strength": 0.35, "scale": 24.0, "space": "tangent"}, "bump": {"pattern": "none", "amplitude": 0.0, "scale": 1.0}, "displacement": {"pattern": "none", "amplitude": 0.0, "scale": 1.0, "silhouetteAffects": false}, "ambientOcclusion": {"cavityStrength": 0.25, "contactShadowBias": 0.35, "notes": "Darken creases, seams, intersections, and recessed local features."}, "wear": {"edgeWear": 0.0, "scratches": [], "chips": []}, "dirt": {"amount": 0.0, "cavityBias": 0.0, "color": "#2F2A22"}, "localOverrides": [], "shaderNotes": ["Prefer MeshPhysicalMaterial when clearcoat, sheen, transmission, or thin-surface response is observed; otherwise use MeshStandardMaterial-compatible PBR channels.", "Generate albedo, roughness, height/normal, and AO independently; never alias albedo into roughness.", "Use normal/bump/displacement only when they map to observed surface relief.", "Use displacement geometry when the observed relief changes the close-up silhouette; texture-only relief is insufficient there."], "notes": "Replace with image-derived color, roughness, noise, and edge-wear notes.", "referenceMaterialId": "metal.steel-brushed", "materialFamily": "metal", "materialSubtype": "steel", "materialFinish": "brushed", "materialReference": {"registry": "C:\\Users\\HuynhPhan\\.img2threejs\\releases\\0c0c49bc168e648dbaf9c8c080474de0b3a941b6\\img2threejs\\docs\\materials\\material-reference.json", "profileId": "metal.steel-brushed", "method": "family-subtype-finish", "confidence": 0.86, "sourceRefs": ["three.mesh-physical", "three.pmrem", "gltf.2", "khronos.gltf-pbr", "adobe.pbr-guide-2", "google.filament-pbr"], "requiredMaps": ["map", "roughnessMap", "normalMap", "anisotropyMap"], "optionalMaps": ["metalnessMap"], "validationViews": ["neutral-studio", "grazing", "environment-reflection", "reference-beauty"]}, "anisotropy": {"base": 0.85, "variation": 0.0}, "referencePbr": {"version": "1.0", "sourceImage": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-trang-san-thuong\\/lab-i2t/nhatrang/material-evidence/02-frame.png", "extractor": "stage1_intake/extract_pbr_evidence.py", "method": "single-image pixel evidence with de-lighting estimate; not photogrammetry", "usable": true, "verdict": "pass", "confidence": 0.86, "estimatedFidelity": 0.86, "targetThreshold": 0.7, "hardLimit": "A single image cannot uniquely recover true albedo/roughness/normal/AO; maps are reference-derived estimates.", "maps": {"albedo": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-trang-san-thuong\\/lab-i2t/nhatrang/material-evidence/pbr-02-frame/frame_albedo.png", "url": "frame_albedo.png", "channel": "albedo", "source": "reference-pixel-extraction"}, "roughness": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-trang-san-thuong\\/lab-i2t/nhatrang/material-evidence/pbr-02-frame/frame_roughness.png", "url": "frame_roughness.png", "channel": "roughness", "source": "reference-pixel-extraction"}, "height": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-trang-san-thuong\\/lab-i2t/nhatrang/material-evidence/pbr-02-frame/frame_height.png", "url": "frame_height.png", "channel": "height", "source": "reference-pixel-extraction"}, "normal": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-trang-san-thuong\\/lab-i2t/nhatrang/material-evidence/pbr-02-frame/frame_normal.png", "url": "frame_normal.png", "channel": "normal", "source": "reference-pixel-extraction"}, "ao": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-trang-san-thuong\\/lab-i2t/nhatrang/material-evidence/pbr-02-frame/frame_ao.png", "url": "frame_ao.png", "channel": "ao", "source": "reference-pixel-extraction"}}, "diagnostics": {"sourceWidth": 10, "sourceHeight": 60, "mapSize": 512, "cropBBoxPixels": {"x": 0, "y": 49, "width": 10, "height": 11}, "mask": {"backgroundColor": "#737446", "backgroundNoise": 103.01, "transparentPixelFraction": 0.0, "foregroundCoverage": 0.12}, "mapStats": {"valueRange": 0.5112, "heightP90Gradient": 0.05084, "roughnessBase": 0.684, "roughnessVariation": 0.097, "normalStrength": 0.216, "blurRadius": 10}, "palette": ["#97AB3F", "#27302A", "#6E8034", "#454F30", "#94996B"]}, "warnings": ["single-image inverse rendering cannot prove true physical PBR; confidence is capped"]}, "textureAnalysis": {"finishClass": "painted-metal", "recipe": {"metalness": 0.0, "roughness": 0.5, "clearcoat": 1.0, "clearcoatRoughness": 0.05, "transmission": 0.0, "ior": 1.5, "envMapIntensity": 1.0, "anisotropy": 0.0, "procedural": "flat-clearcoat"}, "palette": ["#C8C6BA", "#323A29", "#606D38", "#80913D", "#84983F"], "paletteHueRisk": [], "gradientAxis": "horizontal", "stats": {"meanLum": 113.5, "meanSaturation": 0.392, "gradientStrength": 0.562, "mottle": 0.018, "streakRatio": 1.63, "hueSpread": 0.023, "specularFraction": 0.0}}, "materialEvidence": {"componentId": "mullion_0_0", "regionId": "frame", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-trang-san-thuong\\/lab-i2t/nhatrang/material-evidence/02-frame.png", "bbox": {"x": 226, "y": 160, "width": 10, "height": 60}, "sourceWidth": 656, "sourceHeight": 599, "loaderWarnings": [], "coverage": 0.0015}, "observations": ["chromatic base-colour response", "strong image-space gradient; verify it is material pattern, not lighting", "single-image PBR inference requires controlled render validation"], "hypothesis": {"componentId": "mullion_0_0", "regionId": "frame", "materialId": null, "family": "metal", "subtype": "steel", "finish": "brushed", "aliases": [], "confidence": 0.86, "source": "vision"}, "alternatives": []}, "needsEnvironment": true},
    options
  );
  materialMap["glass"] = createSculptMaterial(
    "glass",
    {"id": "glass", "name": "Warm lit glazing", "type": "standard", "shaderModel": "MeshStandardMaterial / PBR approximation", "baseColor": "#c9a77a", "color": "#c9a77a", "albedo": {"dominant": "#c9a77a", "secondary": ["#c9a77a"], "samplingNotes": "sampled from reference front view"}, "colorVariation": {"palette": ["#c9a77a"], "pattern": "mottled", "amplitude": 0.15, "heightCorrelation": 0.3}, "textureResolution": 1024, "textureProjection": {"mode": "uv", "repeat": [2.0, 2.0], "anisotropy": 8, "texelDensityIntent": "Preserve stable world/object-scale detail; do not stretch micro detail with component scale."}, "surfaceFrequencyBands": [{"id": "macro", "frequency": 2.0, "amplitude": 0.42, "role": "broad color and height breakup"}, {"id": "meso", "frequency": 12.0, "amplitude": 0.22, "role": "ridges, pores, grain, dents, or equivalent visible relief"}, {"id": "micro", "frequency": 56.0, "amplitude": 0.08, "role": "highlight breakup visible under grazing light"}], "roughness": {"base": 0.28, "variation": 0.15, "map": "independent-procedural-field", "localResponse": "higher roughness in cavities, lower roughness on worn edges"}, "metalness": {"base": 0.0, "variation": 0.0}, "normal": {"pattern": "derived-from-independent-height-field", "strength": 0.35, "scale": 24.0, "space": "tangent"}, "bump": {"pattern": "none", "amplitude": 0.0, "scale": 1.0}, "displacement": {"pattern": "none", "amplitude": 0.0, "scale": 1.0, "silhouetteAffects": false}, "ambientOcclusion": {"cavityStrength": 0.25, "contactShadowBias": 0.35, "notes": "Darken creases, seams, intersections, and recessed local features."}, "wear": {"edgeWear": 0.0, "scratches": [], "chips": []}, "dirt": {"amount": 0.0, "cavityBias": 0.0, "color": "#2F2A22"}, "localOverrides": [], "shaderNotes": ["Prefer MeshPhysicalMaterial when clearcoat, sheen, transmission, or thin-surface response is observed; otherwise use MeshStandardMaterial-compatible PBR channels.", "Generate albedo, roughness, height/normal, and AO independently; never alias albedo into roughness.", "Use normal/bump/displacement only when they map to observed surface relief.", "Use displacement geometry when the observed relief changes the close-up silhouette; texture-only relief is insufficient there."], "notes": "Replace with image-derived color, roughness, noise, and edge-wear notes.", "referenceMaterialId": "plastic.glossy", "materialFamily": "plastic", "materialSubtype": "generic-polymer", "materialFinish": "glossy", "materialReference": {"registry": "C:\\Users\\HuynhPhan\\.img2threejs\\releases\\0c0c49bc168e648dbaf9c8c080474de0b3a941b6\\img2threejs\\docs\\materials\\material-reference.json", "profileId": "plastic.glossy", "method": "family-subtype-finish", "confidence": 0.831, "sourceRefs": ["three.mesh-physical", "three.mesh-standard", "adobe.pbr-guide-1", "google.filament-pbr", "mit.material-recognition"], "requiredMaps": ["map", "roughnessMap"], "optionalMaps": ["normalMap", "clearcoatMap"], "validationViews": ["neutral-studio", "grazing", "environment-reflection", "reference-beauty"]}, "clearcoat": {"base": 0.2, "variation": 0.0}, "clearcoatRoughness": {"base": 0.18, "variation": 0.0}, "ior": {"base": 1.5, "variation": 0.0}, "referencePbr": {"version": "1.0", "sourceImage": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-trang-san-thuong\\/lab-i2t/nhatrang/material-evidence/03-glass.png", "extractor": "stage1_intake/extract_pbr_evidence.py", "method": "single-image pixel evidence with de-lighting estimate; not photogrammetry", "usable": true, "verdict": "pass", "confidence": 0.831, "estimatedFidelity": 0.831, "targetThreshold": 0.7, "hardLimit": "A single image cannot uniquely recover true albedo/roughness/normal/AO; maps are reference-derived estimates.", "maps": {"albedo": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-trang-san-thuong\\/lab-i2t/nhatrang/material-evidence/pbr-03-glass/glass_albedo.png", "url": "glass_albedo.png", "channel": "albedo", "source": "reference-pixel-extraction"}, "roughness": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-trang-san-thuong\\/lab-i2t/nhatrang/material-evidence/pbr-03-glass/glass_roughness.png", "url": "glass_roughness.png", "channel": "roughness", "source": "reference-pixel-extraction"}, "height": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-trang-san-thuong\\/lab-i2t/nhatrang/material-evidence/pbr-03-glass/glass_height.png", "url": "glass_height.png", "channel": "height", "source": "reference-pixel-extraction"}, "normal": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-trang-san-thuong\\/lab-i2t/nhatrang/material-evidence/pbr-03-glass/glass_normal.png", "url": "glass_normal.png", "channel": "normal", "source": "reference-pixel-extraction"}, "ao": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-trang-san-thuong\\/lab-i2t/nhatrang/material-evidence/pbr-03-glass/glass_ao.png", "url": "glass_ao.png", "channel": "ao", "source": "reference-pixel-extraction"}}, "diagnostics": {"sourceWidth": 40, "sourceHeight": 30, "mapSize": 512, "cropBBoxPixels": {"x": 6, "y": 0, "width": 25, "height": 30}, "mask": {"backgroundColor": "#918D88", "backgroundNoise": 69.864, "transparentPixelFraction": 0.0, "foregroundCoverage": 0.3008}, "mapStats": {"valueRange": 0.1612, "heightP90Gradient": 0.04521, "roughnessBase": 0.689, "roughnessVariation": 0.079, "normalStrength": 0.209, "blurRadius": 10}, "palette": ["#7C7166", "#A98E73", "#86786A", "#73695F", "#9E8870"]}, "warnings": ["single-image inverse rendering cannot prove true physical PBR; confidence is capped", "low value range weakens height/roughness inference"]}, "textureAnalysis": {"finishClass": "painted-metal", "recipe": {"metalness": 0.0, "roughness": 0.5, "clearcoat": 1.0, "clearcoatRoughness": 0.05, "transmission": 0.0, "ior": 1.5, "envMapIntensity": 1.0, "anisotropy": 0.0, "procedural": "flat-clearcoat"}, "palette": ["#776E65", "#786F66", "#786F64", "#94816C", "#766D66"], "paletteHueRisk": [], "gradientAxis": "vertical", "stats": {"meanLum": 120.4, "meanSaturation": 0.196, "gradientStrength": 0.117, "mottle": 0.004, "streakRatio": 0.74, "hueSpread": 0.0, "specularFraction": 0.0}}, "materialEvidence": {"componentId": "glaze_0", "regionId": "glass", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-trang-san-thuong\\/lab-i2t/nhatrang/material-evidence/03-glass.png", "bbox": {"x": 240, "y": 300, "width": 40, "height": 30}, "sourceWidth": 656, "sourceHeight": 599, "loaderWarnings": [], "coverage": 0.0031}, "observations": ["chromatic base-colour response", "single-image PBR inference requires controlled render validation"], "hypothesis": {"componentId": "glaze_0", "regionId": "glass", "materialId": null, "family": "plastic", "subtype": "generic-polymer", "finish": "glossy", "aliases": [], "confidence": 0.831, "source": "vision"}, "alternatives": []}},
    options
  );
  materialMap["sign"] = createSculptMaterial(
    "sign",
    {"id": "sign", "name": "Dark wood sign board", "type": "standard", "shaderModel": "MeshStandardMaterial / PBR approximation", "baseColor": "#6b4028", "color": "#6b4028", "albedo": {"dominant": "#6b4028", "secondary": ["#6b4028"], "samplingNotes": "sampled from reference front view"}, "colorVariation": {"palette": ["#6b4028"], "pattern": "mottled", "amplitude": 0.15, "heightCorrelation": 0.3}, "textureResolution": 1024, "textureProjection": {"mode": "uv", "repeat": [2.0, 2.0], "anisotropy": 8, "texelDensityIntent": "Preserve stable world/object-scale detail; do not stretch micro detail with component scale."}, "surfaceFrequencyBands": [{"id": "macro", "frequency": 2.0, "amplitude": 0.42, "role": "broad color and height breakup"}, {"id": "meso", "frequency": 12.0, "amplitude": 0.22, "role": "ridges, pores, grain, dents, or equivalent visible relief"}, {"id": "micro", "frequency": 56.0, "amplitude": 0.08, "role": "highlight breakup visible under grazing light"}], "roughness": {"base": 0.72, "variation": 0.15, "map": "independent-procedural-field", "localResponse": "higher roughness in cavities, lower roughness on worn edges"}, "metalness": {"base": 0.0, "variation": 0.0}, "normal": {"pattern": "derived-from-independent-height-field", "strength": 0.35, "scale": 24.0, "space": "tangent"}, "bump": {"pattern": "none", "amplitude": 0.0, "scale": 1.0}, "displacement": {"pattern": "none", "amplitude": 0.0, "scale": 1.0, "silhouetteAffects": false}, "ambientOcclusion": {"cavityStrength": 0.25, "contactShadowBias": 0.35, "notes": "Darken creases, seams, intersections, and recessed local features."}, "wear": {"edgeWear": 0.0, "scratches": [], "chips": []}, "dirt": {"amount": 0.0, "cavityBias": 0.0, "color": "#2F2A22"}, "localOverrides": [], "shaderNotes": ["Prefer MeshPhysicalMaterial when clearcoat, sheen, transmission, or thin-surface response is observed; otherwise use MeshStandardMaterial-compatible PBR channels.", "Generate albedo, roughness, height/normal, and AO independently; never alias albedo into roughness.", "Use normal/bump/displacement only when they map to observed surface relief.", "Use displacement geometry when the observed relief changes the close-up silhouette; texture-only relief is insufficient there."], "notes": "Replace with image-derived color, roughness, noise, and edge-wear notes.", "referenceMaterialId": "wood.unfinished", "materialFamily": "wood", "materialSubtype": "generic", "materialFinish": "unfinished", "materialReference": {"registry": "C:\\Users\\HuynhPhan\\.img2threejs\\releases\\0c0c49bc168e648dbaf9c8c080474de0b3a941b6\\img2threejs\\docs\\materials\\material-reference.json", "profileId": "wood.unfinished", "method": "family-subtype-finish", "confidence": 0.86, "sourceRefs": ["three.mesh-standard", "three.texture", "adobe.pbr-guide-1", "mit.material-recognition"], "requiredMaps": ["map", "roughnessMap", "normalMap"], "optionalMaps": ["aoMap", "anisotropyMap"], "validationViews": ["albedo-unlit", "neutral-studio", "grazing"]}, "anisotropy": {"base": 0.12, "variation": 0.0}, "referencePbr": {"version": "1.0", "sourceImage": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-trang-san-thuong\\/lab-i2t/nhatrang/material-evidence/04-sign.png", "extractor": "stage1_intake/extract_pbr_evidence.py", "method": "single-image pixel evidence with de-lighting estimate; not photogrammetry", "usable": true, "verdict": "pass", "confidence": 0.86, "estimatedFidelity": 0.86, "targetThreshold": 0.7, "hardLimit": "A single image cannot uniquely recover true albedo/roughness/normal/AO; maps are reference-derived estimates.", "maps": {"albedo": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-trang-san-thuong\\/lab-i2t/nhatrang/material-evidence/pbr-04-sign/sign_albedo.png", "url": "sign_albedo.png", "channel": "albedo", "source": "reference-pixel-extraction"}, "roughness": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-trang-san-thuong\\/lab-i2t/nhatrang/material-evidence/pbr-04-sign/sign_roughness.png", "url": "sign_roughness.png", "channel": "roughness", "source": "reference-pixel-extraction"}, "height": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-trang-san-thuong\\/lab-i2t/nhatrang/material-evidence/pbr-04-sign/sign_height.png", "url": "sign_height.png", "channel": "height", "source": "reference-pixel-extraction"}, "normal": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-trang-san-thuong\\/lab-i2t/nhatrang/material-evidence/pbr-04-sign/sign_normal.png", "url": "sign_normal.png", "channel": "normal", "source": "reference-pixel-extraction"}, "ao": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-trang-san-thuong\\/lab-i2t/nhatrang/material-evidence/pbr-04-sign/sign_ao.png", "url": "sign_ao.png", "channel": "ao", "source": "reference-pixel-extraction"}}, "diagnostics": {"sourceWidth": 30, "sourceHeight": 25, "mapSize": 512, "cropBBoxPixels": {"x": 0, "y": 0, "width": 30, "height": 25}, "mask": {"backgroundColor": "#7A5136", "backgroundNoise": 33.061, "transparentPixelFraction": 0.0, "foregroundCoverage": 0.8133}, "mapStats": {"valueRange": 0.6036, "heightP90Gradient": 0.02923, "roughnessBase": 0.686, "roughnessVariation": 0.05, "normalStrength": 0.191, "blurRadius": 10}, "palette": ["#694734", "#7E5339", "#F3D9A0", "#948777", "#4E3C33"]}, "warnings": ["single-image inverse rendering cannot prove true physical PBR; confidence is capped"]}, "textureAnalysis": {"finishClass": "painted-metal", "recipe": {"metalness": 0.0, "roughness": 0.5, "clearcoat": 1.0, "clearcoatRoughness": 0.05, "transmission": 0.0, "ior": 1.5, "envMapIntensity": 1.0, "anisotropy": 0.0, "procedural": "flat-clearcoat"}, "palette": ["#5C4032", "#604B40", "#705B4F", "#A68B6A", "#8F5A36"], "paletteHueRisk": [], "gradientAxis": "vertical", "stats": {"meanLum": 100.1, "meanSaturation": 0.376, "gradientStrength": 0.372, "mottle": 0.01, "streakRatio": 0.71, "hueSpread": 0.008, "specularFraction": 0.018}}, "materialEvidence": {"componentId": "sign", "regionId": "sign", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-trang-san-thuong\\/lab-i2t/nhatrang/material-evidence/04-sign.png", "bbox": {"x": 235, "y": 400, "width": 30, "height": 25}, "sourceWidth": 656, "sourceHeight": 599, "loaderWarnings": [], "coverage": 0.0019}, "observations": ["chromatic base-colour response", "strong image-space gradient; verify it is material pattern, not lighting", "single-image PBR inference requires controlled render validation"], "hypothesis": {"componentId": "sign", "regionId": "sign", "materialId": null, "family": "wood", "subtype": "generic", "finish": "unfinished", "aliases": [], "confidence": 0.86, "source": "vision"}, "alternatives": []}},
    options
  );
  materialMap["signtxt"] = createSculptMaterial(
    "signtxt",
    {"id": "signtxt", "name": "Cream sign letters", "type": "standard", "shaderModel": "MeshStandardMaterial / PBR approximation", "baseColor": "#f4ead2", "color": "#f4ead2", "albedo": {"dominant": "#f4ead2", "secondary": ["#f4ead2"], "samplingNotes": "sampled from reference front view"}, "colorVariation": {"palette": ["#f4ead2"], "pattern": "mottled", "amplitude": 0.15, "heightCorrelation": 0.3}, "textureResolution": 1024, "textureProjection": {"mode": "uv", "repeat": [2.0, 2.0], "anisotropy": 8, "texelDensityIntent": "Preserve stable world/object-scale detail; do not stretch micro detail with component scale."}, "surfaceFrequencyBands": [{"id": "macro", "frequency": 2.0, "amplitude": 0.42, "role": "broad color and height breakup"}, {"id": "meso", "frequency": 12.0, "amplitude": 0.22, "role": "ridges, pores, grain, dents, or equivalent visible relief"}, {"id": "micro", "frequency": 56.0, "amplitude": 0.08, "role": "highlight breakup visible under grazing light"}], "roughness": {"base": 0.68, "variation": 0.15, "map": "independent-procedural-field", "localResponse": "higher roughness in cavities, lower roughness on worn edges"}, "metalness": {"base": 0.0, "variation": 0.0}, "normal": {"pattern": "derived-from-independent-height-field", "strength": 0.35, "scale": 24.0, "space": "tangent"}, "bump": {"pattern": "none", "amplitude": 0.0, "scale": 1.0}, "displacement": {"pattern": "none", "amplitude": 0.0, "scale": 1.0, "silhouetteAffects": false}, "ambientOcclusion": {"cavityStrength": 0.25, "contactShadowBias": 0.35, "notes": "Darken creases, seams, intersections, and recessed local features."}, "wear": {"edgeWear": 0.0, "scratches": [], "chips": []}, "dirt": {"amount": 0.0, "cavityBias": 0.0, "color": "#2F2A22"}, "localOverrides": [], "shaderNotes": ["Prefer MeshPhysicalMaterial when clearcoat, sheen, transmission, or thin-surface response is observed; otherwise use MeshStandardMaterial-compatible PBR channels.", "Generate albedo, roughness, height/normal, and AO independently; never alias albedo into roughness.", "Use normal/bump/displacement only when they map to observed surface relief.", "Use displacement geometry when the observed relief changes the close-up silhouette; texture-only relief is insufficient there."], "notes": "Replace with image-derived color, roughness, noise, and edge-wear notes.", "referenceMaterialId": "plastic.matte", "materialFamily": "plastic", "materialSubtype": "generic-polymer", "materialFinish": "matte", "materialReference": {"registry": "C:\\Users\\HuynhPhan\\.img2threejs\\releases\\0c0c49bc168e648dbaf9c8c080474de0b3a941b6\\img2threejs\\docs\\materials\\material-reference.json", "profileId": "plastic.matte", "method": "family-subtype-finish", "confidence": 0.829, "sourceRefs": ["three.mesh-standard", "adobe.pbr-guide-1", "google.filament-pbr", "mit.material-recognition"], "requiredMaps": ["map", "roughnessMap"], "optionalMaps": ["normalMap", "aoMap"], "validationViews": ["albedo-unlit", "neutral-studio", "grazing"]}, "ior": {"base": 1.5, "variation": 0.0}, "referencePbr": {"version": "1.0", "sourceImage": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-trang-san-thuong\\/lab-i2t/nhatrang/material-evidence/05-signtxt.png", "extractor": "stage1_intake/extract_pbr_evidence.py", "method": "single-image pixel evidence with de-lighting estimate; not photogrammetry", "usable": true, "verdict": "pass", "confidence": 0.829, "estimatedFidelity": 0.829, "targetThreshold": 0.7, "hardLimit": "A single image cannot uniquely recover true albedo/roughness/normal/AO; maps are reference-derived estimates.", "maps": {"albedo": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-trang-san-thuong\\/lab-i2t/nhatrang/material-evidence/pbr-05-signtxt/signtxt_albedo.png", "url": "signtxt_albedo.png", "channel": "albedo", "source": "reference-pixel-extraction"}, "roughness": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-trang-san-thuong\\/lab-i2t/nhatrang/material-evidence/pbr-05-signtxt/signtxt_roughness.png", "url": "signtxt_roughness.png", "channel": "roughness", "source": "reference-pixel-extraction"}, "height": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-trang-san-thuong\\/lab-i2t/nhatrang/material-evidence/pbr-05-signtxt/signtxt_height.png", "url": "signtxt_height.png", "channel": "height", "source": "reference-pixel-extraction"}, "normal": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-trang-san-thuong\\/lab-i2t/nhatrang/material-evidence/pbr-05-signtxt/signtxt_normal.png", "url": "signtxt_normal.png", "channel": "normal", "source": "reference-pixel-extraction"}, "ao": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-trang-san-thuong\\/lab-i2t/nhatrang/material-evidence/pbr-05-signtxt/signtxt_ao.png", "url": "signtxt_ao.png", "channel": "ao", "source": "reference-pixel-extraction"}}, "diagnostics": {"sourceWidth": 15, "sourceHeight": 12, "mapSize": 512, "cropBBoxPixels": {"x": 0, "y": 0, "width": 15, "height": 12}, "mask": {"backgroundColor": "#7A533D", "backgroundNoise": 77.782, "transparentPixelFraction": 0.0, "foregroundCoverage": 1.0}, "mapStats": {"valueRange": 0.6919, "heightP90Gradient": 0.04342, "roughnessBase": 0.686, "roughnessVariation": 0.064, "normalStrength": 0.207, "blurRadius": 10}, "palette": ["#7C543E", "#6A4633", "#F1E5C7", "#44281B", "#AA8E73"]}, "warnings": ["image is not clearly isolated from background; using most pixels as material evidence", "object/background separation is weak", "single-image inverse rendering cannot prove true physical PBR; confidence is capped"]}, "textureAnalysis": {"finishClass": "painted-metal", "recipe": {"metalness": 0.0, "roughness": 0.5, "clearcoat": 1.0, "clearcoatRoughness": 0.05, "transmission": 0.0, "ior": 1.5, "envMapIntensity": 1.0, "anisotropy": 0.0, "procedural": "flat-clearcoat"}, "palette": ["#CCB89B", "#7D634F", "#754E3A", "#7B543E", "#A1846C"], "paletteHueRisk": [], "gradientAxis": "vertical", "stats": {"meanLum": 109.2, "meanSaturation": 0.456, "gradientStrength": 0.42, "mottle": 0.016, "streakRatio": 0.95, "hueSpread": 0.002, "specularFraction": 0.062}}, "materialEvidence": {"componentId": "sign_text", "regionId": "signtxt", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-trang-san-thuong\\/lab-i2t/nhatrang/material-evidence/05-signtxt.png", "bbox": {"x": 290, "y": 405, "width": 15, "height": 12}, "sourceWidth": 656, "sourceHeight": 599, "loaderWarnings": [], "coverage": 0.0005}, "observations": ["chromatic base-colour response", "strong image-space gradient; verify it is material pattern, not lighting", "single-image PBR inference requires controlled render validation"], "hypothesis": {"componentId": "sign_text", "regionId": "signtxt", "materialId": null, "family": "plastic", "subtype": "generic-polymer", "finish": "matte", "aliases": [], "confidence": 0.829, "source": "vision"}, "alternatives": []}},
    options
  );
  materialMap["lamp"] = createSculptMaterial(
    "lamp",
    {"id": "lamp", "name": "Warm lamp", "type": "standard", "shaderModel": "MeshStandardMaterial / PBR approximation", "baseColor": "#f2c048", "color": "#f2c048", "albedo": {"dominant": "#f2c048", "secondary": ["#f2c048"], "samplingNotes": "sampled from reference front view"}, "colorVariation": {"palette": ["#f2c048"], "pattern": "mottled", "amplitude": 0.15, "heightCorrelation": 0.3}, "textureResolution": 1024, "textureProjection": {"mode": "uv", "repeat": [2.0, 2.0], "anisotropy": 8, "texelDensityIntent": "Preserve stable world/object-scale detail; do not stretch micro detail with component scale."}, "surfaceFrequencyBands": [{"id": "macro", "frequency": 2.0, "amplitude": 0.42, "role": "broad color and height breakup"}, {"id": "meso", "frequency": 12.0, "amplitude": 0.22, "role": "ridges, pores, grain, dents, or equivalent visible relief"}, {"id": "micro", "frequency": 56.0, "amplitude": 0.08, "role": "highlight breakup visible under grazing light"}], "roughness": {"base": 0.68, "variation": 0.15, "map": "independent-procedural-field", "localResponse": "higher roughness in cavities, lower roughness on worn edges"}, "metalness": {"base": 0.0, "variation": 0.0}, "normal": {"pattern": "derived-from-independent-height-field", "strength": 0.35, "scale": 24.0, "space": "tangent"}, "bump": {"pattern": "none", "amplitude": 0.0, "scale": 1.0}, "displacement": {"pattern": "none", "amplitude": 0.0, "scale": 1.0, "silhouetteAffects": false}, "ambientOcclusion": {"cavityStrength": 0.25, "contactShadowBias": 0.35, "notes": "Darken creases, seams, intersections, and recessed local features."}, "wear": {"edgeWear": 0.0, "scratches": [], "chips": []}, "dirt": {"amount": 0.0, "cavityBias": 0.0, "color": "#2F2A22"}, "localOverrides": [], "shaderNotes": ["Prefer MeshPhysicalMaterial when clearcoat, sheen, transmission, or thin-surface response is observed; otherwise use MeshStandardMaterial-compatible PBR channels.", "Generate albedo, roughness, height/normal, and AO independently; never alias albedo into roughness.", "Use normal/bump/displacement only when they map to observed surface relief.", "Use displacement geometry when the observed relief changes the close-up silhouette; texture-only relief is insufficient there."], "notes": "Replace with image-derived color, roughness, noise, and edge-wear notes.", "referenceMaterialId": "plastic.matte", "materialFamily": "plastic", "materialSubtype": "generic-polymer", "materialFinish": "matte", "materialReference": {"registry": "C:\\Users\\HuynhPhan\\.img2threejs\\releases\\0c0c49bc168e648dbaf9c8c080474de0b3a941b6\\img2threejs\\docs\\materials\\material-reference.json", "profileId": "plastic.matte", "method": "family-subtype-finish", "confidence": 0.8, "sourceRefs": ["three.mesh-standard", "adobe.pbr-guide-1", "google.filament-pbr", "mit.material-recognition"], "requiredMaps": ["map", "roughnessMap"], "optionalMaps": ["normalMap", "aoMap"], "validationViews": ["albedo-unlit", "neutral-studio", "grazing"]}, "ior": {"base": 1.5, "variation": 0.0}, "referencePbr": {"version": "1.0", "sourceImage": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-trang-san-thuong\\/lab-i2t/nhatrang/material-evidence/06-lamp.png", "extractor": "stage1_intake/extract_pbr_evidence.py", "method": "single-image pixel evidence with de-lighting estimate; not photogrammetry", "usable": true, "verdict": "pass", "confidence": 0.8, "estimatedFidelity": 0.8, "targetThreshold": 0.7, "hardLimit": "A single image cannot uniquely recover true albedo/roughness/normal/AO; maps are reference-derived estimates.", "maps": {"albedo": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-trang-san-thuong\\/lab-i2t/nhatrang/material-evidence/pbr-06-lamp/lamp_albedo.png", "url": "lamp_albedo.png", "channel": "albedo", "source": "reference-pixel-extraction"}, "roughness": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-trang-san-thuong\\/lab-i2t/nhatrang/material-evidence/pbr-06-lamp/lamp_roughness.png", "url": "lamp_roughness.png", "channel": "roughness", "source": "reference-pixel-extraction"}, "height": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-trang-san-thuong\\/lab-i2t/nhatrang/material-evidence/pbr-06-lamp/lamp_height.png", "url": "lamp_height.png", "channel": "height", "source": "reference-pixel-extraction"}, "normal": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-trang-san-thuong\\/lab-i2t/nhatrang/material-evidence/pbr-06-lamp/lamp_normal.png", "url": "lamp_normal.png", "channel": "normal", "source": "reference-pixel-extraction"}, "ao": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-trang-san-thuong\\/lab-i2t/nhatrang/material-evidence/pbr-06-lamp/lamp_ao.png", "url": "lamp_ao.png", "channel": "ao", "source": "reference-pixel-extraction"}}, "diagnostics": {"sourceWidth": 10, "sourceHeight": 10, "mapSize": 512, "cropBBoxPixels": {"x": 0, "y": 0, "width": 10, "height": 10}, "mask": {"backgroundColor": "#6B4C37", "backgroundNoise": 25.807, "transparentPixelFraction": 0.0, "foregroundCoverage": 0.89}, "mapStats": {"valueRange": 0.08, "heightP90Gradient": 0.02806, "roughnessBase": 0.688, "roughnessVariation": 0.054, "normalStrength": 0.189, "blurRadius": 10}, "palette": ["#6E4934", "#744E39", "#644432", "#574237", "#737270"]}, "warnings": ["single-image inverse rendering cannot prove true physical PBR; confidence is capped", "low value range weakens height/roughness inference"]}, "textureAnalysis": {"finishClass": "painted-metal", "recipe": {"metalness": 0.0, "roughness": 0.5, "clearcoat": 1.0, "clearcoatRoughness": 0.05, "transmission": 0.0, "ior": 1.5, "envMapIntensity": 1.0, "anisotropy": 0.0, "procedural": "flat-clearcoat"}, "palette": ["#624230", "#694835", "#674634", "#6B4E3E", "#6F5C51"], "paletteHueRisk": [], "gradientAxis": "vertical", "stats": {"meanLum": 82.2, "meanSaturation": 0.44, "gradientStrength": 0.09, "mottle": 0.001, "streakRatio": 0.67, "hueSpread": 0.0, "specularFraction": 0.0}}, "materialEvidence": {"componentId": "wlamp_0", "regionId": "lamp", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-trang-san-thuong\\/lab-i2t/nhatrang/material-evidence/06-lamp.png", "bbox": {"x": 227, "y": 403, "width": 10, "height": 10}, "sourceWidth": 656, "sourceHeight": 599, "loaderWarnings": [], "coverage": 0.0003}, "observations": ["chromatic base-colour response", "single-image PBR inference requires controlled render validation"], "hypothesis": {"componentId": "wlamp_0", "regionId": "lamp", "materialId": null, "family": "plastic", "subtype": "generic-polymer", "finish": "matte", "aliases": [], "confidence": 0.8, "source": "vision"}, "alternatives": []}},
    options
  );
  materialMap["wood"] = createSculptMaterial(
    "wood",
    {"id": "wood", "name": "Light wood stools and tables", "type": "standard", "shaderModel": "MeshStandardMaterial / PBR approximation", "baseColor": "#b07a44", "color": "#b07a44", "albedo": {"dominant": "#b07a44", "secondary": ["#b07a44"], "samplingNotes": "sampled from reference front view"}, "colorVariation": {"palette": ["#b07a44"], "pattern": "mottled", "amplitude": 0.15, "heightCorrelation": 0.3}, "textureResolution": 1024, "textureProjection": {"mode": "uv", "repeat": [2.0, 2.0], "anisotropy": 8, "texelDensityIntent": "Preserve stable world/object-scale detail; do not stretch micro detail with component scale."}, "surfaceFrequencyBands": [{"id": "macro", "frequency": 2.0, "amplitude": 0.42, "role": "broad color and height breakup"}, {"id": "meso", "frequency": 12.0, "amplitude": 0.22, "role": "ridges, pores, grain, dents, or equivalent visible relief"}, {"id": "micro", "frequency": 56.0, "amplitude": 0.08, "role": "highlight breakup visible under grazing light"}], "roughness": {"base": 0.72, "variation": 0.15, "map": "independent-procedural-field", "localResponse": "higher roughness in cavities, lower roughness on worn edges"}, "metalness": {"base": 0.0, "variation": 0.0}, "normal": {"pattern": "derived-from-independent-height-field", "strength": 0.35, "scale": 24.0, "space": "tangent"}, "bump": {"pattern": "none", "amplitude": 0.0, "scale": 1.0}, "displacement": {"pattern": "none", "amplitude": 0.0, "scale": 1.0, "silhouetteAffects": false}, "ambientOcclusion": {"cavityStrength": 0.25, "contactShadowBias": 0.35, "notes": "Darken creases, seams, intersections, and recessed local features."}, "wear": {"edgeWear": 0.0, "scratches": [], "chips": []}, "dirt": {"amount": 0.0, "cavityBias": 0.0, "color": "#2F2A22"}, "localOverrides": [], "shaderNotes": ["Prefer MeshPhysicalMaterial when clearcoat, sheen, transmission, or thin-surface response is observed; otherwise use MeshStandardMaterial-compatible PBR channels.", "Generate albedo, roughness, height/normal, and AO independently; never alias albedo into roughness.", "Use normal/bump/displacement only when they map to observed surface relief.", "Use displacement geometry when the observed relief changes the close-up silhouette; texture-only relief is insufficient there."], "notes": "Replace with image-derived color, roughness, noise, and edge-wear notes.", "referenceMaterialId": "wood.unfinished", "materialFamily": "wood", "materialSubtype": "generic", "materialFinish": "unfinished", "materialReference": {"registry": "C:\\Users\\HuynhPhan\\.img2threejs\\releases\\0c0c49bc168e648dbaf9c8c080474de0b3a941b6\\img2threejs\\docs\\materials\\material-reference.json", "profileId": "wood.unfinished", "method": "family-subtype-finish", "confidence": 0.86, "sourceRefs": ["three.mesh-standard", "three.texture", "adobe.pbr-guide-1", "mit.material-recognition"], "requiredMaps": ["map", "roughnessMap", "normalMap"], "optionalMaps": ["aoMap", "anisotropyMap"], "validationViews": ["albedo-unlit", "neutral-studio", "grazing"]}, "anisotropy": {"base": 0.12, "variation": 0.0}, "referencePbr": {"version": "1.0", "sourceImage": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-trang-san-thuong\\/lab-i2t/nhatrang/material-evidence/07-wood.png", "extractor": "stage1_intake/extract_pbr_evidence.py", "method": "single-image pixel evidence with de-lighting estimate; not photogrammetry", "usable": true, "verdict": "pass", "confidence": 0.86, "estimatedFidelity": 0.86, "targetThreshold": 0.7, "hardLimit": "A single image cannot uniquely recover true albedo/roughness/normal/AO; maps are reference-derived estimates.", "maps": {"albedo": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-trang-san-thuong\\/lab-i2t/nhatrang/material-evidence/pbr-07-wood/wood_albedo.png", "url": "wood_albedo.png", "channel": "albedo", "source": "reference-pixel-extraction"}, "roughness": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-trang-san-thuong\\/lab-i2t/nhatrang/material-evidence/pbr-07-wood/wood_roughness.png", "url": "wood_roughness.png", "channel": "roughness", "source": "reference-pixel-extraction"}, "height": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-trang-san-thuong\\/lab-i2t/nhatrang/material-evidence/pbr-07-wood/wood_height.png", "url": "wood_height.png", "channel": "height", "source": "reference-pixel-extraction"}, "normal": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-trang-san-thuong\\/lab-i2t/nhatrang/material-evidence/pbr-07-wood/wood_normal.png", "url": "wood_normal.png", "channel": "normal", "source": "reference-pixel-extraction"}, "ao": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-trang-san-thuong\\/lab-i2t/nhatrang/material-evidence/pbr-07-wood/wood_ao.png", "url": "wood_ao.png", "channel": "ao", "source": "reference-pixel-extraction"}}, "diagnostics": {"sourceWidth": 18, "sourceHeight": 12, "mapSize": 512, "cropBBoxPixels": {"x": 0, "y": 0, "width": 18, "height": 12}, "mask": {"backgroundColor": "#A2703E", "backgroundNoise": 58.395, "transparentPixelFraction": 0.0, "foregroundCoverage": 0.8241}, "mapStats": {"valueRange": 0.474, "heightP90Gradient": 0.05949, "roughnessBase": 0.699, "roughnessVariation": 0.11, "normalStrength": 0.226, "blurRadius": 10}, "palette": ["#AD7746", "#865B36", "#C98A4E", "#3F3329", "#BCA385"]}, "warnings": ["single-image inverse rendering cannot prove true physical PBR; confidence is capped"]}, "textureAnalysis": {"finishClass": "painted-metal", "recipe": {"metalness": 0.0, "roughness": 0.5, "clearcoat": 1.0, "clearcoatRoughness": 0.05, "transmission": 0.0, "ior": 1.5, "envMapIntensity": 1.0, "anisotropy": 0.0, "procedural": "flat-clearcoat"}, "palette": ["#CC8F54", "#89572F", "#5E4730", "#5F4A34", "#A07249"], "paletteHueRisk": [], "gradientAxis": "vertical", "stats": {"meanLum": 109.2, "meanSaturation": 0.459, "gradientStrength": 0.313, "mottle": 0.012, "streakRatio": 0.69, "hueSpread": 0.001, "specularFraction": 0.0}}, "materialEvidence": {"componentId": "stool_0", "regionId": "wood", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-trang-san-thuong\\/lab-i2t/nhatrang/material-evidence/07-wood.png", "bbox": {"x": 245, "y": 540, "width": 18, "height": 12}, "sourceWidth": 656, "sourceHeight": 599, "loaderWarnings": [], "coverage": 0.0005}, "observations": ["chromatic base-colour response", "strong image-space gradient; verify it is material pattern, not lighting", "single-image PBR inference requires controlled render validation"], "hypothesis": {"componentId": "stool_0", "regionId": "wood", "materialId": null, "family": "wood", "subtype": "generic", "finish": "unfinished", "aliases": [], "confidence": 0.86, "source": "vision"}, "alternatives": []}},
    options
  );
  materialMap["deck"] = createSculptMaterial(
    "deck",
    {"id": "deck", "name": "Wood roof deck", "type": "standard", "shaderModel": "MeshStandardMaterial / PBR approximation", "baseColor": "#9a6a44", "color": "#9a6a44", "albedo": {"dominant": "#9a6a44", "secondary": ["#9a6a44"], "samplingNotes": "sampled from reference front view"}, "colorVariation": {"palette": ["#9a6a44"], "pattern": "mottled", "amplitude": 0.15, "heightCorrelation": 0.3}, "textureResolution": 1024, "textureProjection": {"mode": "uv", "repeat": [2.0, 2.0], "anisotropy": 8, "texelDensityIntent": "Preserve stable world/object-scale detail; do not stretch micro detail with component scale."}, "surfaceFrequencyBands": [{"id": "macro", "frequency": 2.0, "amplitude": 0.42, "role": "broad color and height breakup"}, {"id": "meso", "frequency": 12.0, "amplitude": 0.22, "role": "ridges, pores, grain, dents, or equivalent visible relief"}, {"id": "micro", "frequency": 56.0, "amplitude": 0.08, "role": "highlight breakup visible under grazing light"}], "roughness": {"base": 0.72, "variation": 0.15, "map": "independent-procedural-field", "localResponse": "higher roughness in cavities, lower roughness on worn edges"}, "metalness": {"base": 0.0, "variation": 0.0}, "normal": {"pattern": "derived-from-independent-height-field", "strength": 0.35, "scale": 24.0, "space": "tangent"}, "bump": {"pattern": "none", "amplitude": 0.0, "scale": 1.0}, "displacement": {"pattern": "none", "amplitude": 0.0, "scale": 1.0, "silhouetteAffects": false}, "ambientOcclusion": {"cavityStrength": 0.25, "contactShadowBias": 0.35, "notes": "Darken creases, seams, intersections, and recessed local features."}, "wear": {"edgeWear": 0.0, "scratches": [], "chips": []}, "dirt": {"amount": 0.0, "cavityBias": 0.0, "color": "#2F2A22"}, "localOverrides": [], "shaderNotes": ["Prefer MeshPhysicalMaterial when clearcoat, sheen, transmission, or thin-surface response is observed; otherwise use MeshStandardMaterial-compatible PBR channels.", "Generate albedo, roughness, height/normal, and AO independently; never alias albedo into roughness.", "Use normal/bump/displacement only when they map to observed surface relief.", "Use displacement geometry when the observed relief changes the close-up silhouette; texture-only relief is insufficient there."], "notes": "Replace with image-derived color, roughness, noise, and edge-wear notes.", "referenceMaterialId": "wood.unfinished", "materialFamily": "wood", "materialSubtype": "generic", "materialFinish": "unfinished", "materialReference": {"registry": "C:\\Users\\HuynhPhan\\.img2threejs\\releases\\0c0c49bc168e648dbaf9c8c080474de0b3a941b6\\img2threejs\\docs\\materials\\material-reference.json", "profileId": "wood.unfinished", "method": "family-subtype-finish", "confidence": 0.86, "sourceRefs": ["three.mesh-standard", "three.texture", "adobe.pbr-guide-1", "mit.material-recognition"], "requiredMaps": ["map", "roughnessMap", "normalMap"], "optionalMaps": ["aoMap", "anisotropyMap"], "validationViews": ["albedo-unlit", "neutral-studio", "grazing"]}, "anisotropy": {"base": 0.12, "variation": 0.0}, "referencePbr": {"version": "1.0", "sourceImage": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-trang-san-thuong\\/lab-i2t/nhatrang/material-evidence/08-deck.png", "extractor": "stage1_intake/extract_pbr_evidence.py", "method": "single-image pixel evidence with de-lighting estimate; not photogrammetry", "usable": true, "verdict": "pass", "confidence": 0.86, "estimatedFidelity": 0.86, "targetThreshold": 0.7, "hardLimit": "A single image cannot uniquely recover true albedo/roughness/normal/AO; maps are reference-derived estimates.", "maps": {"albedo": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-trang-san-thuong\\/lab-i2t/nhatrang/material-evidence/pbr-08-deck/deck_albedo.png", "url": "deck_albedo.png", "channel": "albedo", "source": "reference-pixel-extraction"}, "roughness": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-trang-san-thuong\\/lab-i2t/nhatrang/material-evidence/pbr-08-deck/deck_roughness.png", "url": "deck_roughness.png", "channel": "roughness", "source": "reference-pixel-extraction"}, "height": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-trang-san-thuong\\/lab-i2t/nhatrang/material-evidence/pbr-08-deck/deck_height.png", "url": "deck_height.png", "channel": "height", "source": "reference-pixel-extraction"}, "normal": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-trang-san-thuong\\/lab-i2t/nhatrang/material-evidence/pbr-08-deck/deck_normal.png", "url": "deck_normal.png", "channel": "normal", "source": "reference-pixel-extraction"}, "ao": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-trang-san-thuong\\/lab-i2t/nhatrang/material-evidence/pbr-08-deck/deck_ao.png", "url": "deck_ao.png", "channel": "ao", "source": "reference-pixel-extraction"}}, "diagnostics": {"sourceWidth": 30, "sourceHeight": 10, "mapSize": 512, "cropBBoxPixels": {"x": 0, "y": 0, "width": 30, "height": 10}, "mask": {"backgroundColor": "#9F6A3B", "backgroundNoise": 121.951, "transparentPixelFraction": 0.0, "foregroundCoverage": 0.7733}, "mapStats": {"valueRange": 0.3584, "heightP90Gradient": 0.0534, "roughnessBase": 0.71, "roughnessVariation": 0.114, "normalStrength": 0.219, "blurRadius": 10}, "palette": ["#9B683E", "#39291D", "#6E5746", "#61422A", "#927E6C"]}, "warnings": ["single-image inverse rendering cannot prove true physical PBR; confidence is capped"]}, "textureAnalysis": {"finishClass": "painted-metal", "recipe": {"metalness": 0.0, "roughness": 0.5, "clearcoat": 1.0, "clearcoatRoughness": 0.05, "transmission": 0.0, "ior": 1.5, "envMapIntensity": 1.0, "anisotropy": 0.0, "procedural": "flat-clearcoat"}, "palette": ["#999691", "#5C4D43", "#694B34", "#76573F", "#A06536"], "paletteHueRisk": [], "gradientAxis": "horizontal", "stats": {"meanLum": 105.3, "meanSaturation": 0.397, "gradientStrength": 0.439, "mottle": 0.035, "streakRatio": 3.6, "hueSpread": 0.001, "specularFraction": 0.0}}, "materialEvidence": {"componentId": "deck", "regionId": "deck", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-trang-san-thuong\\/lab-i2t/nhatrang/material-evidence/08-deck.png", "bbox": {"x": 300, "y": 100, "width": 30, "height": 10}, "sourceWidth": 656, "sourceHeight": 599, "loaderWarnings": [], "coverage": 0.0008}, "observations": ["chromatic base-colour response", "directional surface frequency", "strong image-space gradient; verify it is material pattern, not lighting", "single-image PBR inference requires controlled render validation"], "hypothesis": {"componentId": "deck", "regionId": "deck", "materialId": null, "family": "wood", "subtype": "generic", "finish": "unfinished", "aliases": [], "confidence": 0.86, "source": "vision"}, "alternatives": []}},
    options
  );
  materialMap["umbrella"] = createSculptMaterial(
    "umbrella",
    {"id": "umbrella", "name": "Red patio umbrella", "type": "standard", "shaderModel": "MeshStandardMaterial / PBR approximation", "baseColor": "#c8353a", "color": "#c8353a", "albedo": {"dominant": "#c8353a", "secondary": ["#c8353a"], "samplingNotes": "sampled from reference front view"}, "colorVariation": {"palette": ["#c8353a"], "pattern": "mottled", "amplitude": 0.15, "heightCorrelation": 0.3}, "textureResolution": 1024, "textureProjection": {"mode": "uv", "repeat": [2.0, 2.0], "anisotropy": 8, "texelDensityIntent": "Preserve stable world/object-scale detail; do not stretch micro detail with component scale."}, "surfaceFrequencyBands": [{"id": "macro", "frequency": 2.0, "amplitude": 0.42, "role": "broad color and height breakup"}, {"id": "meso", "frequency": 12.0, "amplitude": 0.22, "role": "ridges, pores, grain, dents, or equivalent visible relief"}, {"id": "micro", "frequency": 56.0, "amplitude": 0.08, "role": "highlight breakup visible under grazing light"}], "roughness": {"base": 0.85, "variation": 0.15, "map": "independent-procedural-field", "localResponse": "higher roughness in cavities, lower roughness on worn edges"}, "metalness": {"base": 0.0, "variation": 0.0}, "normal": {"pattern": "derived-from-independent-height-field", "strength": 0.35, "scale": 24.0, "space": "tangent"}, "bump": {"pattern": "none", "amplitude": 0.0, "scale": 1.0}, "displacement": {"pattern": "none", "amplitude": 0.0, "scale": 1.0, "silhouetteAffects": false}, "ambientOcclusion": {"cavityStrength": 0.25, "contactShadowBias": 0.35, "notes": "Darken creases, seams, intersections, and recessed local features."}, "wear": {"edgeWear": 0.0, "scratches": [], "chips": []}, "dirt": {"amount": 0.0, "cavityBias": 0.0, "color": "#2F2A22"}, "localOverrides": [], "shaderNotes": ["Prefer MeshPhysicalMaterial when clearcoat, sheen, transmission, or thin-surface response is observed; otherwise use MeshStandardMaterial-compatible PBR channels.", "Generate albedo, roughness, height/normal, and AO independently; never alias albedo into roughness.", "Use normal/bump/displacement only when they map to observed surface relief.", "Use displacement geometry when the observed relief changes the close-up silhouette; texture-only relief is insufficient there."], "notes": "Replace with image-derived color, roughness, noise, and edge-wear notes.", "referenceMaterialId": "fabric.woven-matte", "materialFamily": "fabric", "materialSubtype": "woven", "materialFinish": "matte", "materialReference": {"registry": "C:\\Users\\HuynhPhan\\.img2threejs\\releases\\0c0c49bc168e648dbaf9c8c080474de0b3a941b6\\img2threejs\\docs\\materials\\material-reference.json", "profileId": "fabric.woven-matte", "method": "family-subtype-finish", "confidence": 0.846, "sourceRefs": ["three.mesh-physical", "three.texture", "khronos.sheen", "mit.material-recognition"], "requiredMaps": ["map", "roughnessMap", "normalMap"], "optionalMaps": ["sheenColorMap", "sheenRoughnessMap", "aoMap"], "validationViews": ["albedo-unlit", "neutral-studio", "grazing", "reference-beauty"]}, "sheen": {"base": 0.65, "variation": 0.0}, "sheenRoughness": {"base": 0.75, "variation": 0.0}, "referencePbr": {"version": "1.0", "sourceImage": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-trang-san-thuong\\/lab-i2t/nhatrang/material-evidence/09-umbrella.png", "extractor": "stage1_intake/extract_pbr_evidence.py", "method": "single-image pixel evidence with de-lighting estimate; not photogrammetry", "usable": true, "verdict": "pass", "confidence": 0.846, "estimatedFidelity": 0.846, "targetThreshold": 0.7, "hardLimit": "A single image cannot uniquely recover true albedo/roughness/normal/AO; maps are reference-derived estimates.", "maps": {"albedo": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-trang-san-thuong\\/lab-i2t/nhatrang/material-evidence/pbr-09-umbrella/umbrella_albedo.png", "url": "umbrella_albedo.png", "channel": "albedo", "source": "reference-pixel-extraction"}, "roughness": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-trang-san-thuong\\/lab-i2t/nhatrang/material-evidence/pbr-09-umbrella/umbrella_roughness.png", "url": "umbrella_roughness.png", "channel": "roughness", "source": "reference-pixel-extraction"}, "height": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-trang-san-thuong\\/lab-i2t/nhatrang/material-evidence/pbr-09-umbrella/umbrella_height.png", "url": "umbrella_height.png", "channel": "height", "source": "reference-pixel-extraction"}, "normal": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-trang-san-thuong\\/lab-i2t/nhatrang/material-evidence/pbr-09-umbrella/umbrella_normal.png", "url": "umbrella_normal.png", "channel": "normal", "source": "reference-pixel-extraction"}, "ao": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-trang-san-thuong\\/lab-i2t/nhatrang/material-evidence/pbr-09-umbrella/umbrella_ao.png", "url": "umbrella_ao.png", "channel": "ao", "source": "reference-pixel-extraction"}}, "diagnostics": {"sourceWidth": 45, "sourceHeight": 15, "mapSize": 512, "cropBBoxPixels": {"x": 0, "y": 0, "width": 45, "height": 15}, "mask": {"backgroundColor": "#BA5954", "backgroundNoise": 133.918, "transparentPixelFraction": 0.0, "foregroundCoverage": 0.8578}, "mapStats": {"valueRange": 0.3514, "heightP90Gradient": 0.03539, "roughnessBase": 0.69, "roughnessVariation": 0.06, "normalStrength": 0.198, "blurRadius": 10}, "palette": ["#CB5B57", "#431C15", "#63251E", "#AD4942", "#C7908C"]}, "warnings": ["single-image inverse rendering cannot prove true physical PBR; confidence is capped"]}, "textureAnalysis": {"finishClass": "painted-metal", "recipe": {"metalness": 0.0, "roughness": 0.5, "clearcoat": 1.0, "clearcoatRoughness": 0.05, "transmission": 0.0, "ior": 1.5, "envMapIntensity": 1.0, "anisotropy": 0.0, "procedural": "flat-clearcoat"}, "palette": ["#C38887", "#C67977", "#C76561", "#5C251E", "#502018"], "paletteHueRisk": [], "gradientAxis": "vertical", "stats": {"meanLum": 110.8, "meanSaturation": 0.517, "gradientStrength": 0.431, "mottle": 0.008, "streakRatio": 0.86, "hueSpread": 0.003, "specularFraction": 0.0}}, "materialEvidence": {"componentId": "umb_0", "regionId": "umbrella", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-trang-san-thuong\\/lab-i2t/nhatrang/material-evidence/09-umbrella.png", "bbox": {"x": 255, "y": 25, "width": 45, "height": 15}, "sourceWidth": 656, "sourceHeight": 599, "loaderWarnings": [], "coverage": 0.0017}, "observations": ["chromatic base-colour response", "strong image-space gradient; verify it is material pattern, not lighting", "single-image PBR inference requires controlled render validation"], "hypothesis": {"componentId": "umb_0", "regionId": "umbrella", "materialId": null, "family": "fabric", "subtype": "woven", "finish": "matte", "aliases": [], "confidence": 0.846, "source": "vision"}, "alternatives": []}},
    options
  );
  materialMap["leaf"] = createSculptMaterial(
    "leaf",
    {"id": "leaf", "name": "Plant leaves", "type": "standard", "shaderModel": "MeshStandardMaterial / PBR approximation", "baseColor": "#5a9a3a", "color": "#5a9a3a", "albedo": {"dominant": "#5a9a3a", "secondary": ["#5a9a3a"], "samplingNotes": "sampled from reference front view"}, "colorVariation": {"palette": ["#5a9a3a"], "pattern": "mottled", "amplitude": 0.15, "heightCorrelation": 0.3}, "textureResolution": 1024, "textureProjection": {"mode": "uv", "repeat": [2.0, 2.0], "anisotropy": 8, "texelDensityIntent": "Preserve stable world/object-scale detail; do not stretch micro detail with component scale."}, "surfaceFrequencyBands": [{"id": "macro", "frequency": 2.0, "amplitude": 0.42, "role": "broad color and height breakup"}, {"id": "meso", "frequency": 12.0, "amplitude": 0.22, "role": "ridges, pores, grain, dents, or equivalent visible relief"}, {"id": "micro", "frequency": 56.0, "amplitude": 0.08, "role": "highlight breakup visible under grazing light"}], "roughness": {"base": 0.85, "variation": 0.15, "map": "independent-procedural-field", "localResponse": "higher roughness in cavities, lower roughness on worn edges"}, "metalness": {"base": 0.0, "variation": 0.0}, "normal": {"pattern": "derived-from-independent-height-field", "strength": 0.35, "scale": 24.0, "space": "tangent"}, "bump": {"pattern": "none", "amplitude": 0.0, "scale": 1.0}, "displacement": {"pattern": "none", "amplitude": 0.0, "scale": 1.0, "silhouetteAffects": false}, "ambientOcclusion": {"cavityStrength": 0.25, "contactShadowBias": 0.35, "notes": "Darken creases, seams, intersections, and recessed local features."}, "wear": {"edgeWear": 0.0, "scratches": [], "chips": []}, "dirt": {"amount": 0.0, "cavityBias": 0.0, "color": "#2F2A22"}, "localOverrides": [], "shaderNotes": ["Prefer MeshPhysicalMaterial when clearcoat, sheen, transmission, or thin-surface response is observed; otherwise use MeshStandardMaterial-compatible PBR channels.", "Generate albedo, roughness, height/normal, and AO independently; never alias albedo into roughness.", "Use normal/bump/displacement only when they map to observed surface relief.", "Use displacement geometry when the observed relief changes the close-up silhouette; texture-only relief is insufficient there."], "notes": "Replace with image-derived color, roughness, noise, and edge-wear notes.", "referenceMaterialId": "fabric.woven-matte", "materialFamily": "fabric", "materialSubtype": "woven", "materialFinish": "matte", "materialReference": {"registry": "C:\\Users\\HuynhPhan\\.img2threejs\\releases\\0c0c49bc168e648dbaf9c8c080474de0b3a941b6\\img2threejs\\docs\\materials\\material-reference.json", "profileId": "fabric.woven-matte", "method": "family-subtype-finish", "confidence": 0.86, "sourceRefs": ["three.mesh-physical", "three.texture", "khronos.sheen", "mit.material-recognition"], "requiredMaps": ["map", "roughnessMap", "normalMap"], "optionalMaps": ["sheenColorMap", "sheenRoughnessMap", "aoMap"], "validationViews": ["albedo-unlit", "neutral-studio", "grazing", "reference-beauty"]}, "sheen": {"base": 0.65, "variation": 0.0}, "sheenRoughness": {"base": 0.75, "variation": 0.0}, "referencePbr": {"version": "1.0", "sourceImage": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-trang-san-thuong\\/lab-i2t/nhatrang/material-evidence/10-leaf.png", "extractor": "stage1_intake/extract_pbr_evidence.py", "method": "single-image pixel evidence with de-lighting estimate; not photogrammetry", "usable": true, "verdict": "pass", "confidence": 0.86, "estimatedFidelity": 0.86, "targetThreshold": 0.7, "hardLimit": "A single image cannot uniquely recover true albedo/roughness/normal/AO; maps are reference-derived estimates.", "maps": {"albedo": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-trang-san-thuong\\/lab-i2t/nhatrang/material-evidence/pbr-10-leaf/leaf_albedo.png", "url": "leaf_albedo.png", "channel": "albedo", "source": "reference-pixel-extraction"}, "roughness": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-trang-san-thuong\\/lab-i2t/nhatrang/material-evidence/pbr-10-leaf/leaf_roughness.png", "url": "leaf_roughness.png", "channel": "roughness", "source": "reference-pixel-extraction"}, "height": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-trang-san-thuong\\/lab-i2t/nhatrang/material-evidence/pbr-10-leaf/leaf_height.png", "url": "leaf_height.png", "channel": "height", "source": "reference-pixel-extraction"}, "normal": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-trang-san-thuong\\/lab-i2t/nhatrang/material-evidence/pbr-10-leaf/leaf_normal.png", "url": "leaf_normal.png", "channel": "normal", "source": "reference-pixel-extraction"}, "ao": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-trang-san-thuong\\/lab-i2t/nhatrang/material-evidence/pbr-10-leaf/leaf_ao.png", "url": "leaf_ao.png", "channel": "ao", "source": "reference-pixel-extraction"}}, "diagnostics": {"sourceWidth": 30, "sourceHeight": 25, "mapSize": 512, "cropBBoxPixels": {"x": 0, "y": 0, "width": 30, "height": 25}, "mask": {"backgroundColor": "#94AC49", "backgroundNoise": 119.344, "transparentPixelFraction": 0.0, "foregroundCoverage": 0.8773}, "mapStats": {"valueRange": 0.4316, "heightP90Gradient": 0.06081, "roughnessBase": 0.721, "roughnessVariation": 0.11, "normalStrength": 0.228, "blurRadius": 10}, "palette": ["#8DA43C", "#73882F", "#3C481B", "#576923", "#A2AF69"]}, "warnings": ["single-image inverse rendering cannot prove true physical PBR; confidence is capped"]}, "textureAnalysis": {"finishClass": "painted-metal", "recipe": {"metalness": 0.0, "roughness": 0.5, "clearcoat": 1.0, "clearcoatRoughness": 0.05, "transmission": 0.0, "ior": 1.5, "envMapIntensity": 1.0, "anisotropy": 0.0, "procedural": "flat-clearcoat"}, "palette": ["#AFB49B", "#95A35A", "#627529", "#596825", "#62742A"], "paletteHueRisk": [], "gradientAxis": "horizontal", "stats": {"meanLum": 122.5, "meanSaturation": 0.54, "gradientStrength": 0.409, "mottle": 0.025, "streakRatio": 1.38, "hueSpread": 0.002, "specularFraction": 0.002}}, "materialEvidence": {"componentId": "gplant_0", "regionId": "leaf", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-trang-san-thuong\\/lab-i2t/nhatrang/material-evidence/10-leaf.png", "bbox": {"x": 205, "y": 495, "width": 30, "height": 25}, "sourceWidth": 656, "sourceHeight": 599, "loaderWarnings": [], "coverage": 0.0019}, "observations": ["chromatic base-colour response", "strong image-space gradient; verify it is material pattern, not lighting", "single-image PBR inference requires controlled render validation"], "hypothesis": {"componentId": "gplant_0", "regionId": "leaf", "materialId": null, "family": "fabric", "subtype": "woven", "finish": "matte", "aliases": [], "confidence": 0.86, "source": "vision"}, "alternatives": []}},
    options
  );
  materialMap["pot"] = createSculptMaterial(
    "pot",
    {"id": "pot", "name": "Cream planter", "type": "standard", "shaderModel": "MeshStandardMaterial / PBR approximation", "baseColor": "#e8e0cc", "color": "#e8e0cc", "albedo": {"dominant": "#e8e0cc", "secondary": ["#e8e0cc"], "samplingNotes": "sampled from reference front view"}, "colorVariation": {"palette": ["#e8e0cc"], "pattern": "mottled", "amplitude": 0.15, "heightCorrelation": 0.3}, "textureResolution": 1024, "textureProjection": {"mode": "uv", "repeat": [2.0, 2.0], "anisotropy": 8, "texelDensityIntent": "Preserve stable world/object-scale detail; do not stretch micro detail with component scale."}, "surfaceFrequencyBands": [{"id": "macro", "frequency": 2.0, "amplitude": 0.42, "role": "broad color and height breakup"}, {"id": "meso", "frequency": 12.0, "amplitude": 0.22, "role": "ridges, pores, grain, dents, or equivalent visible relief"}, {"id": "micro", "frequency": 56.0, "amplitude": 0.08, "role": "highlight breakup visible under grazing light"}], "roughness": {"base": 0.78, "variation": 0.15, "map": "independent-procedural-field", "localResponse": "higher roughness in cavities, lower roughness on worn edges"}, "metalness": {"base": 0.0, "variation": 0.0}, "normal": {"pattern": "derived-from-independent-height-field", "strength": 0.35, "scale": 24.0, "space": "tangent"}, "bump": {"pattern": "none", "amplitude": 0.0, "scale": 1.0}, "displacement": {"pattern": "none", "amplitude": 0.0, "scale": 1.0, "silhouetteAffects": false}, "ambientOcclusion": {"cavityStrength": 0.25, "contactShadowBias": 0.35, "notes": "Darken creases, seams, intersections, and recessed local features."}, "wear": {"edgeWear": 0.0, "scratches": [], "chips": []}, "dirt": {"amount": 0.0, "cavityBias": 0.0, "color": "#2F2A22"}, "localOverrides": [], "shaderNotes": ["Prefer MeshPhysicalMaterial when clearcoat, sheen, transmission, or thin-surface response is observed; otherwise use MeshStandardMaterial-compatible PBR channels.", "Generate albedo, roughness, height/normal, and AO independently; never alias albedo into roughness.", "Use normal/bump/displacement only when they map to observed surface relief.", "Use displacement geometry when the observed relief changes the close-up silhouette; texture-only relief is insufficient there."], "notes": "Replace with image-derived color, roughness, noise, and edge-wear notes.", "referenceMaterialId": "stone.natural", "materialFamily": "stone", "materialSubtype": "natural", "materialFinish": "rough-or-polished", "materialReference": {"registry": "C:\\Users\\HuynhPhan\\.img2threejs\\releases\\0c0c49bc168e648dbaf9c8c080474de0b3a941b6\\img2threejs\\docs\\materials\\material-reference.json", "profileId": "stone.natural", "method": "family-subtype-finish", "confidence": 0.86, "sourceRefs": ["three.mesh-standard", "three.mesh-physical", "adobe.pbr-guide-1", "mit.material-recognition"], "requiredMaps": ["map", "roughnessMap", "normalMap"], "optionalMaps": ["aoMap", "displacementMap", "clearcoatMap"], "validationViews": ["albedo-unlit", "neutral-studio", "grazing", "reference-beauty"]}, "clearcoat": {"base": 0.0, "variation": 0.0}, "referencePbr": {"version": "1.0", "sourceImage": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-trang-san-thuong\\/lab-i2t/nhatrang/material-evidence/11-pot.png", "extractor": "stage1_intake/extract_pbr_evidence.py", "method": "single-image pixel evidence with de-lighting estimate; not photogrammetry", "usable": true, "verdict": "pass", "confidence": 0.86, "estimatedFidelity": 0.86, "targetThreshold": 0.7, "hardLimit": "A single image cannot uniquely recover true albedo/roughness/normal/AO; maps are reference-derived estimates.", "maps": {"albedo": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-trang-san-thuong\\/lab-i2t/nhatrang/material-evidence/pbr-11-pot/pot_albedo.png", "url": "pot_albedo.png", "channel": "albedo", "source": "reference-pixel-extraction"}, "roughness": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-trang-san-thuong\\/lab-i2t/nhatrang/material-evidence/pbr-11-pot/pot_roughness.png", "url": "pot_roughness.png", "channel": "roughness", "source": "reference-pixel-extraction"}, "height": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-trang-san-thuong\\/lab-i2t/nhatrang/material-evidence/pbr-11-pot/pot_height.png", "url": "pot_height.png", "channel": "height", "source": "reference-pixel-extraction"}, "normal": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-trang-san-thuong\\/lab-i2t/nhatrang/material-evidence/pbr-11-pot/pot_normal.png", "url": "pot_normal.png", "channel": "normal", "source": "reference-pixel-extraction"}, "ao": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-trang-san-thuong\\/lab-i2t/nhatrang/material-evidence/pbr-11-pot/pot_ao.png", "url": "pot_ao.png", "channel": "ao", "source": "reference-pixel-extraction"}}, "diagnostics": {"sourceWidth": 15, "sourceHeight": 20, "mapSize": 512, "cropBBoxPixels": {"x": 1, "y": 0, "width": 14, "height": 20}, "mask": {"backgroundColor": "#D8C9B9", "backgroundNoise": 9.95, "transparentPixelFraction": 0.0, "foregroundCoverage": 0.4767}, "mapStats": {"valueRange": 0.333, "heightP90Gradient": 0.05498, "roughnessBase": 0.686, "roughnessVariation": 0.111, "normalStrength": 0.221, "blurRadius": 10}, "palette": ["#D9CAB7", "#939C65", "#7E8F4E", "#6D833E", "#BBB795"]}, "warnings": ["single-image inverse rendering cannot prove true physical PBR; confidence is capped"]}, "textureAnalysis": {"finishClass": "painted-metal", "recipe": {"metalness": 0.0, "roughness": 0.5, "clearcoat": 1.0, "clearcoatRoughness": 0.05, "transmission": 0.0, "ior": 1.5, "envMapIntensity": 1.0, "anisotropy": 0.0, "procedural": "flat-clearcoat"}, "palette": ["#E1D3C3", "#8E9A5E", "#939969", "#D9CAB8", "#D8C8B6"], "paletteHueRisk": [], "gradientAxis": "horizontal", "stats": {"meanLum": 180.4, "meanSaturation": 0.247, "gradientStrength": 0.36, "mottle": 0.012, "streakRatio": 2.48, "hueSpread": 0.008, "specularFraction": 0.0}}, "materialEvidence": {"componentId": "gpot_0", "regionId": "pot", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-trang-san-thuong\\/lab-i2t/nhatrang/material-evidence/11-pot.png", "bbox": {"x": 215, "y": 530, "width": 15, "height": 20}, "sourceWidth": 656, "sourceHeight": 599, "loaderWarnings": [], "coverage": 0.0008}, "observations": ["chromatic base-colour response", "directional surface frequency", "strong image-space gradient; verify it is material pattern, not lighting", "single-image PBR inference requires controlled render validation"], "hypothesis": {"componentId": "gpot_0", "regionId": "pot", "materialId": null, "family": "stone", "subtype": "natural", "finish": "rough-or-polished", "aliases": [], "confidence": 0.86, "source": "vision"}, "alternatives": []}},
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
    node_shell_0.position.set(0.0, 5.25, -4.8);
    node_shell_0.rotation.set(0.0, 0.0, 0.0);
  }
  node_shell_0.userData.sculptComponent = {"id": "shell", "name": "House volume core", "level": "macro", "role": "body", "importance": 1.0, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": null, "attachment": null, "dimensions": {"width": 3.5, "height": 4.1, "depth": 8.4, "units": "m", "confidence": 0.8}, "transform": {"position": [0, 5.25, -4.8], "rotation": [0, 0, 0], "scale": [3.5, 4.1, 8.4]}, "actionProfile": {"animationRole": "root", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "shell", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wall"}}, "material": "wall", "materialLayers": ["wall"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(226, 223, 217, 1.0)", "secondaryAlbedo": "rgba(216, 212, 204, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_shell_0.userData.actionProfile = {"animationRole": "root", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "shell", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wall"}};
  (nodes["root"] ?? root).add(node_shell_0);
  nodes["shell"] = node_shell_0;
  const mesh_shell_0Geometry = endpoint_shell_0
    ? new THREE.CylinderGeometry(endpoint_shell_0.endRadius, endpoint_shell_0.baseRadius, endpoint_shell_0.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_shell_0) {
    mesh_shell_0Geometry.scale(3.5, 4.1, 8.4);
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
  mesh_shell_0.userData.sculptComponent = {"id": "shell", "name": "House volume core", "level": "macro", "role": "body", "importance": 1.0, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": null, "attachment": null, "dimensions": {"width": 3.5, "height": 4.1, "depth": 8.4, "units": "m", "confidence": 0.8}, "transform": {"position": [0, 5.25, -4.8], "rotation": [0, 0, 0], "scale": [3.5, 4.1, 8.4]}, "actionProfile": {"animationRole": "root", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "shell", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wall"}}, "material": "wall", "materialLayers": ["wall"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(226, 223, 217, 1.0)", "secondaryAlbedo": "rgba(216, 212, 204, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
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
    node_side_0_1.position.set(-1.875, -1.6, 0.2999999999999998);
    node_side_0_1.rotation.set(-0.0, 0.0, -0.0);
  }
  node_side_0_1.userData.sculptComponent = {"id": "side_0", "name": "Side wall", "level": "macro", "role": "body", "importance": 0.9, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shell", "attachment": null, "dimensions": {"width": 0.25, "height": 7.3, "depth": 9.0, "units": "m", "confidence": 0.8}, "transform": {"position": [-1.875, -1.6, 0.2999999999999998], "rotation": [-0.0, 0.0, -0.0], "scale": [0.25, 7.3, 9.0]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "side_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wall"}}, "material": "wall", "materialLayers": ["wall"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(226, 223, 217, 1.0)", "secondaryAlbedo": "rgba(216, 212, 204, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}, "uvContract": {"status": "unwrapped", "strategy": "generated procedural coordinates", "materialId": "wall"}, "materialRegions": [{"regionId": "wall", "materialId": "wall", "profileId": "stone.natural", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-trang-san-thuong\\/lab-i2t/nhatrang/material-evidence/00-wall.png", "bbox": {"x": 300, "y": 368, "width": 60, "height": 12}, "sourceWidth": 656, "sourceHeight": 599, "loaderWarnings": [], "coverage": 0.0018}}]};
  node_side_0_1.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "side_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wall"}};
  (nodes["shell"] ?? root).add(node_side_0_1);
  nodes["side_0"] = node_side_0_1;
  const mesh_side_0_1Geometry = endpoint_side_0_1
    ? new THREE.CylinderGeometry(endpoint_side_0_1.endRadius, endpoint_side_0_1.baseRadius, endpoint_side_0_1.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_side_0_1) {
    mesh_side_0_1Geometry.scale(0.25, 7.3, 9.0);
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
  mesh_side_0_1.userData.sculptComponent = {"id": "side_0", "name": "Side wall", "level": "macro", "role": "body", "importance": 0.9, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shell", "attachment": null, "dimensions": {"width": 0.25, "height": 7.3, "depth": 9.0, "units": "m", "confidence": 0.8}, "transform": {"position": [-1.875, -1.6, 0.2999999999999998], "rotation": [-0.0, 0.0, -0.0], "scale": [0.25, 7.3, 9.0]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "side_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wall"}}, "material": "wall", "materialLayers": ["wall"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(226, 223, 217, 1.0)", "secondaryAlbedo": "rgba(216, 212, 204, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}, "uvContract": {"status": "unwrapped", "strategy": "generated procedural coordinates", "materialId": "wall"}, "materialRegions": [{"regionId": "wall", "materialId": "wall", "profileId": "stone.natural", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-trang-san-thuong\\/lab-i2t/nhatrang/material-evidence/00-wall.png", "bbox": {"x": 300, "y": 368, "width": 60, "height": 12}, "sourceWidth": 656, "sourceHeight": 599, "loaderWarnings": [], "coverage": 0.0018}}]};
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
    node_side_1_2.position.set(1.875, -1.6, 0.2999999999999998);
    node_side_1_2.rotation.set(-0.0, 0.0, -0.0);
  }
  node_side_1_2.userData.sculptComponent = {"id": "side_1", "name": "Side wall", "level": "macro", "role": "body", "importance": 0.9, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shell", "attachment": null, "dimensions": {"width": 0.25, "height": 7.3, "depth": 9.0, "units": "m", "confidence": 0.8}, "transform": {"position": [1.875, -1.6, 0.2999999999999998], "rotation": [-0.0, 0.0, -0.0], "scale": [0.25, 7.3, 9.0]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "side_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wall"}}, "material": "wall", "materialLayers": ["wall"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(226, 223, 217, 1.0)", "secondaryAlbedo": "rgba(216, 212, 204, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_side_1_2.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "side_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wall"}};
  (nodes["shell"] ?? root).add(node_side_1_2);
  nodes["side_1"] = node_side_1_2;
  const mesh_side_1_2Geometry = endpoint_side_1_2
    ? new THREE.CylinderGeometry(endpoint_side_1_2.endRadius, endpoint_side_1_2.baseRadius, endpoint_side_1_2.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_side_1_2) {
    mesh_side_1_2Geometry.scale(0.25, 7.3, 9.0);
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
  mesh_side_1_2.userData.sculptComponent = {"id": "side_1", "name": "Side wall", "level": "macro", "role": "body", "importance": 0.9, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shell", "attachment": null, "dimensions": {"width": 0.25, "height": 7.3, "depth": 9.0, "units": "m", "confidence": 0.8}, "transform": {"position": [1.875, -1.6, 0.2999999999999998], "rotation": [-0.0, 0.0, -0.0], "scale": [0.25, 7.3, 9.0]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "side_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wall"}}, "material": "wall", "materialLayers": ["wall"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(226, 223, 217, 1.0)", "secondaryAlbedo": "rgba(216, 212, 204, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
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
    node_back_3.position.set(0.0, -1.6, -4.075);
    node_back_3.rotation.set(-0.0, 0.0, -0.0);
  }
  node_back_3.userData.sculptComponent = {"id": "back", "name": "Back wall", "level": "macro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shell", "attachment": null, "dimensions": {"width": 4.0, "height": 7.3, "depth": 0.25, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, -1.6, -4.075], "rotation": [-0.0, 0.0, -0.0], "scale": [4.0, 7.3, 0.25]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "back", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wall"}}, "material": "wall", "materialLayers": ["wall"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(226, 223, 217, 1.0)", "secondaryAlbedo": "rgba(216, 212, 204, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_back_3.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "back", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wall"}};
  (nodes["shell"] ?? root).add(node_back_3);
  nodes["back"] = node_back_3;
  const mesh_back_3Geometry = endpoint_back_3
    ? new THREE.CylinderGeometry(endpoint_back_3.endRadius, endpoint_back_3.baseRadius, endpoint_back_3.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_back_3) {
    mesh_back_3Geometry.scale(4.0, 7.3, 0.25);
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
  mesh_back_3.userData.sculptComponent = {"id": "back", "name": "Back wall", "level": "macro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shell", "attachment": null, "dimensions": {"width": 4.0, "height": 7.3, "depth": 0.25, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, -1.6, -4.075], "rotation": [-0.0, 0.0, -0.0], "scale": [4.0, 7.3, 0.25]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "back", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wall"}}, "material": "wall", "materialLayers": ["wall"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(226, 223, 217, 1.0)", "secondaryAlbedo": "rgba(216, 212, 204, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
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
    node_plinth_4.position.set(0.0, -5.1, 0.2999999999999998);
    node_plinth_4.rotation.set(-0.0, 0.0, -0.0);
  }
  node_plinth_4.userData.sculptComponent = {"id": "plinth", "name": "Concrete plinth", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shell", "attachment": null, "dimensions": {"width": 4.1, "height": 0.3, "depth": 9.0, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, -5.1, 0.2999999999999998], "rotation": [-0.0, 0.0, -0.0], "scale": [4.1, 0.3, 9.0]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "plinth", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "plinth"}}, "material": "plinth", "materialLayers": ["plinth"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(169, 167, 162, 1.0)", "secondaryAlbedo": "rgba(169, 167, 162, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}, "uvContract": {"status": "unwrapped", "strategy": "generated procedural coordinates", "materialId": "plinth"}, "materialRegions": [{"regionId": "plinth", "materialId": "plinth", "profileId": "stone.natural", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-trang-san-thuong\\/lab-i2t/nhatrang/material-evidence/01-plinth.png", "bbox": {"x": 215, "y": 565, "width": 220, "height": 10}, "sourceWidth": 656, "sourceHeight": 599, "loaderWarnings": [], "coverage": 0.0056}}]};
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
  mesh_plinth_4.userData.sculptComponent = {"id": "plinth", "name": "Concrete plinth", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shell", "attachment": null, "dimensions": {"width": 4.1, "height": 0.3, "depth": 9.0, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, -5.1, 0.2999999999999998], "rotation": [-0.0, 0.0, -0.0], "scale": [4.1, 0.3, 9.0]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "plinth", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "plinth"}}, "material": "plinth", "materialLayers": ["plinth"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(169, 167, 162, 1.0)", "secondaryAlbedo": "rgba(169, 167, 162, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}, "uvContract": {"status": "unwrapped", "strategy": "generated procedural coordinates", "materialId": "plinth"}, "materialRegions": [{"regionId": "plinth", "materialId": "plinth", "profileId": "stone.natural", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-trang-san-thuong\\/lab-i2t/nhatrang/material-evidence/01-plinth.png", "bbox": {"x": 215, "y": 565, "width": 220, "height": 10}, "sourceWidth": 656, "sourceHeight": 599, "loaderWarnings": [], "coverage": 0.0056}}]};
  node_plinth_4.add(mesh_plinth_4);
  meshes["plinth"] = mesh_plinth_4;
  colliders["plinth"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["plinth"] ??= [];
  destructionGroups["plinth"].push(node_plinth_4);

  const endpoint_roof_slab_5 = makeAttachmentEndpoint(null);
  const node_roof_slab_5 = new THREE.Group();
  node_roof_slab_5.name = "Roof slab edge__pivot";
  node_roof_slab_5.scale.set(1, 1, 1);
  if (endpoint_roof_slab_5) {
    node_roof_slab_5.position.copy(endpoint_roof_slab_5.start);
    node_roof_slab_5.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_roof_slab_5.position.set(0.0, 2.05, 4.85);
    node_roof_slab_5.rotation.set(-0.0, 0.0, -0.0);
  }
  node_roof_slab_5.userData.sculptComponent = {"id": "roof_slab", "name": "Roof slab edge", "level": "meso", "role": "body", "importance": 0.75, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shell", "attachment": null, "dimensions": {"width": 4.2, "height": 0.35, "depth": 0.5, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, 2.05, 4.85], "rotation": [-0.0, 0.0, -0.0], "scale": [4.2, 0.35, 0.5]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "roof_slab", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wall"}}, "material": "wall", "materialLayers": ["wall"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(226, 223, 217, 1.0)", "secondaryAlbedo": "rgba(216, 212, 204, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_roof_slab_5.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "roof_slab", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wall"}};
  (nodes["shell"] ?? root).add(node_roof_slab_5);
  nodes["roof_slab"] = node_roof_slab_5;
  const mesh_roof_slab_5Geometry = endpoint_roof_slab_5
    ? new THREE.CylinderGeometry(endpoint_roof_slab_5.endRadius, endpoint_roof_slab_5.baseRadius, endpoint_roof_slab_5.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_roof_slab_5) {
    mesh_roof_slab_5Geometry.scale(4.2, 0.35, 0.5);
  }
  const mesh_roof_slab_5 = new THREE.Mesh(
    mesh_roof_slab_5Geometry,
    materialMap["wall"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_roof_slab_5.name = "Roof slab edge";
  if (endpoint_roof_slab_5) {
    mesh_roof_slab_5.position.copy(endpoint_roof_slab_5.midpoint);
    mesh_roof_slab_5.quaternion.copy(endpoint_roof_slab_5.quaternion);
  }
  mesh_roof_slab_5.castShadow = options.castShadow ?? true;
  mesh_roof_slab_5.receiveShadow = options.receiveShadow ?? true;
  mesh_roof_slab_5.userData.sculptComponent = {"id": "roof_slab", "name": "Roof slab edge", "level": "meso", "role": "body", "importance": 0.75, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shell", "attachment": null, "dimensions": {"width": 4.2, "height": 0.35, "depth": 0.5, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, 2.05, 4.85], "rotation": [-0.0, 0.0, -0.0], "scale": [4.2, 0.35, 0.5]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "roof_slab", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wall"}}, "material": "wall", "materialLayers": ["wall"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(226, 223, 217, 1.0)", "secondaryAlbedo": "rgba(216, 212, 204, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_roof_slab_5.add(mesh_roof_slab_5);
  meshes["roof_slab"] = mesh_roof_slab_5;
  colliders["roof_slab"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["roof_slab"] ??= [];
  destructionGroups["roof_slab"].push(node_roof_slab_5);

  const endpoint_deck_6 = makeAttachmentEndpoint(null);
  const node_deck_6 = new THREE.Group();
  node_deck_6.name = "Roof terrace deck__pivot";
  node_deck_6.scale.set(1, 1, 1);
  if (endpoint_deck_6) {
    node_deck_6.position.copy(endpoint_deck_6.start);
    node_deck_6.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_deck_6.position.set(0.0, 0.20000000000000018, -4.55);
    node_deck_6.rotation.set(-0.0, 0.0, -0.0);
  }
  node_deck_6.userData.sculptComponent = {"id": "deck", "name": "Roof terrace deck", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "roof_slab", "attachment": null, "dimensions": {"width": 3.8, "height": 0.08, "depth": 8.6, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, 0.20000000000000018, -4.55], "rotation": [-0.0, 0.0, -0.0], "scale": [3.8, 0.08, 8.6]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "deck", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "deck"}}, "material": "deck", "materialLayers": ["deck"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(154, 106, 68, 1.0)", "secondaryAlbedo": "rgba(154, 106, 68, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}, "uvContract": {"status": "unwrapped", "strategy": "generated procedural coordinates", "materialId": "deck"}, "materialRegions": [{"regionId": "deck", "materialId": "deck", "profileId": "wood.unfinished", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-trang-san-thuong\\/lab-i2t/nhatrang/material-evidence/08-deck.png", "bbox": {"x": 300, "y": 100, "width": 30, "height": 10}, "sourceWidth": 656, "sourceHeight": 599, "loaderWarnings": [], "coverage": 0.0008}}]};
  node_deck_6.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "deck", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "deck"}};
  (nodes["roof_slab"] ?? root).add(node_deck_6);
  nodes["deck"] = node_deck_6;
  const mesh_deck_6Geometry = endpoint_deck_6
    ? new THREE.CylinderGeometry(endpoint_deck_6.endRadius, endpoint_deck_6.baseRadius, endpoint_deck_6.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_deck_6) {
    mesh_deck_6Geometry.scale(3.8, 0.08, 8.6);
  }
  const mesh_deck_6 = new THREE.Mesh(
    mesh_deck_6Geometry,
    materialMap["deck"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_deck_6.name = "Roof terrace deck";
  if (endpoint_deck_6) {
    mesh_deck_6.position.copy(endpoint_deck_6.midpoint);
    mesh_deck_6.quaternion.copy(endpoint_deck_6.quaternion);
  }
  mesh_deck_6.castShadow = options.castShadow ?? true;
  mesh_deck_6.receiveShadow = options.receiveShadow ?? true;
  mesh_deck_6.userData.sculptComponent = {"id": "deck", "name": "Roof terrace deck", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "roof_slab", "attachment": null, "dimensions": {"width": 3.8, "height": 0.08, "depth": 8.6, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, 0.20000000000000018, -4.55], "rotation": [-0.0, 0.0, -0.0], "scale": [3.8, 0.08, 8.6]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "deck", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "deck"}}, "material": "deck", "materialLayers": ["deck"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(154, 106, 68, 1.0)", "secondaryAlbedo": "rgba(154, 106, 68, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}, "uvContract": {"status": "unwrapped", "strategy": "generated procedural coordinates", "materialId": "deck"}, "materialRegions": [{"regionId": "deck", "materialId": "deck", "profileId": "wood.unfinished", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-trang-san-thuong\\/lab-i2t/nhatrang/material-evidence/08-deck.png", "bbox": {"x": 300, "y": 100, "width": 30, "height": 10}, "sourceWidth": 656, "sourceHeight": 599, "loaderWarnings": [], "coverage": 0.0008}}]};
  node_deck_6.add(mesh_deck_6);
  meshes["deck"] = mesh_deck_6;
  colliders["deck"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["deck"] ??= [];
  destructionGroups["deck"].push(node_deck_6);

  const endpoint_rail_front_7 = makeAttachmentEndpoint(null);
  const node_rail_front_7 = new THREE.Group();
  node_rail_front_7.name = "Terrace top rail front__pivot";
  node_rail_front_7.scale.set(1, 1, 1);
  if (endpoint_rail_front_7) {
    node_rail_front_7.position.copy(endpoint_rail_front_7.start);
    node_rail_front_7.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_rail_front_7.position.set(0.0, 1.1000000000000005, 0.15000000000000002);
    node_rail_front_7.rotation.set(-0.0, 0.0, -0.0);
  }
  node_rail_front_7.userData.sculptComponent = {"id": "rail_front", "name": "Terrace top rail front", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "roof_slab", "attachment": null, "dimensions": {"width": 4.0, "height": 0.05, "depth": 0.05, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, 1.1000000000000005, 0.15000000000000002], "rotation": [-0.0, 0.0, -0.0], "scale": [4.0, 0.05, 0.05]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "rail_front", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "frame"}}, "material": "frame", "materialLayers": ["frame"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "f-rail_front", "kind": "contour", "description": "terrace top rail front outline"}], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(46, 48, 51, 1.0)", "secondaryAlbedo": "rgba(46, 48, 51, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_rail_front_7.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "rail_front", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "frame"}};
  (nodes["roof_slab"] ?? root).add(node_rail_front_7);
  nodes["rail_front"] = node_rail_front_7;
  const mesh_rail_front_7Geometry = endpoint_rail_front_7
    ? new THREE.CylinderGeometry(endpoint_rail_front_7.endRadius, endpoint_rail_front_7.baseRadius, endpoint_rail_front_7.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_rail_front_7) {
    mesh_rail_front_7Geometry.scale(4.0, 0.05, 0.05);
  }
  const mesh_rail_front_7 = new THREE.Mesh(
    mesh_rail_front_7Geometry,
    materialMap["frame"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_rail_front_7.name = "Terrace top rail front";
  if (endpoint_rail_front_7) {
    mesh_rail_front_7.position.copy(endpoint_rail_front_7.midpoint);
    mesh_rail_front_7.quaternion.copy(endpoint_rail_front_7.quaternion);
  }
  mesh_rail_front_7.castShadow = options.castShadow ?? true;
  mesh_rail_front_7.receiveShadow = options.receiveShadow ?? true;
  mesh_rail_front_7.userData.sculptComponent = {"id": "rail_front", "name": "Terrace top rail front", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "roof_slab", "attachment": null, "dimensions": {"width": 4.0, "height": 0.05, "depth": 0.05, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, 1.1000000000000005, 0.15000000000000002], "rotation": [-0.0, 0.0, -0.0], "scale": [4.0, 0.05, 0.05]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "rail_front", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "frame"}}, "material": "frame", "materialLayers": ["frame"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "f-rail_front", "kind": "contour", "description": "terrace top rail front outline"}], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(46, 48, 51, 1.0)", "secondaryAlbedo": "rgba(46, 48, 51, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_rail_front_7.add(mesh_rail_front_7);
  meshes["rail_front"] = mesh_rail_front_7;
  colliders["rail_front"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["rail_front"] ??= [];
  destructionGroups["rail_front"].push(node_rail_front_7);

  const endpoint_rail_side_0_8 = makeAttachmentEndpoint(null);
  const node_rail_side_0_8 = new THREE.Group();
  node_rail_side_0_8.name = "Terrace side parapet__pivot";
  node_rail_side_0_8.scale.set(1, 1, 1);
  if (endpoint_rail_side_0_8) {
    node_rail_side_0_8.position.copy(endpoint_rail_side_0_8.start);
    node_rail_side_0_8.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_rail_side_0_8.position.set(-1.92, 2.6499999999999995, 0.20000000000000018);
    node_rail_side_0_8.rotation.set(-0.0, 0.0, -0.0);
  }
  node_rail_side_0_8.userData.sculptComponent = {"id": "rail_side_0", "name": "Terrace side parapet", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shell", "attachment": null, "dimensions": {"width": 0.15, "height": 0.9, "depth": 8.5, "units": "m", "confidence": 0.8}, "transform": {"position": [-1.92, 2.6499999999999995, 0.20000000000000018], "rotation": [-0.0, 0.0, -0.0], "scale": [0.15, 0.9, 8.5]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "rail_side_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wall"}}, "material": "wall", "materialLayers": ["wall"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(226, 223, 217, 1.0)", "secondaryAlbedo": "rgba(216, 212, 204, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_rail_side_0_8.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "rail_side_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wall"}};
  (nodes["shell"] ?? root).add(node_rail_side_0_8);
  nodes["rail_side_0"] = node_rail_side_0_8;
  const mesh_rail_side_0_8Geometry = endpoint_rail_side_0_8
    ? new THREE.CylinderGeometry(endpoint_rail_side_0_8.endRadius, endpoint_rail_side_0_8.baseRadius, endpoint_rail_side_0_8.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_rail_side_0_8) {
    mesh_rail_side_0_8Geometry.scale(0.15, 0.9, 8.5);
  }
  const mesh_rail_side_0_8 = new THREE.Mesh(
    mesh_rail_side_0_8Geometry,
    materialMap["wall"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_rail_side_0_8.name = "Terrace side parapet";
  if (endpoint_rail_side_0_8) {
    mesh_rail_side_0_8.position.copy(endpoint_rail_side_0_8.midpoint);
    mesh_rail_side_0_8.quaternion.copy(endpoint_rail_side_0_8.quaternion);
  }
  mesh_rail_side_0_8.castShadow = options.castShadow ?? true;
  mesh_rail_side_0_8.receiveShadow = options.receiveShadow ?? true;
  mesh_rail_side_0_8.userData.sculptComponent = {"id": "rail_side_0", "name": "Terrace side parapet", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shell", "attachment": null, "dimensions": {"width": 0.15, "height": 0.9, "depth": 8.5, "units": "m", "confidence": 0.8}, "transform": {"position": [-1.92, 2.6499999999999995, 0.20000000000000018], "rotation": [-0.0, 0.0, -0.0], "scale": [0.15, 0.9, 8.5]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "rail_side_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wall"}}, "material": "wall", "materialLayers": ["wall"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(226, 223, 217, 1.0)", "secondaryAlbedo": "rgba(216, 212, 204, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_rail_side_0_8.add(mesh_rail_side_0_8);
  meshes["rail_side_0"] = mesh_rail_side_0_8;
  colliders["rail_side_0"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["rail_side_0"] ??= [];
  destructionGroups["rail_side_0"].push(node_rail_side_0_8);

  const endpoint_rail_side_1_9 = makeAttachmentEndpoint(null);
  const node_rail_side_1_9 = new THREE.Group();
  node_rail_side_1_9.name = "Terrace side parapet__pivot";
  node_rail_side_1_9.scale.set(1, 1, 1);
  if (endpoint_rail_side_1_9) {
    node_rail_side_1_9.position.copy(endpoint_rail_side_1_9.start);
    node_rail_side_1_9.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_rail_side_1_9.position.set(1.92, 2.6499999999999995, 0.20000000000000018);
    node_rail_side_1_9.rotation.set(-0.0, 0.0, -0.0);
  }
  node_rail_side_1_9.userData.sculptComponent = {"id": "rail_side_1", "name": "Terrace side parapet", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shell", "attachment": null, "dimensions": {"width": 0.15, "height": 0.9, "depth": 8.5, "units": "m", "confidence": 0.8}, "transform": {"position": [1.92, 2.6499999999999995, 0.20000000000000018], "rotation": [-0.0, 0.0, -0.0], "scale": [0.15, 0.9, 8.5]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "rail_side_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wall"}}, "material": "wall", "materialLayers": ["wall"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(226, 223, 217, 1.0)", "secondaryAlbedo": "rgba(216, 212, 204, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_rail_side_1_9.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "rail_side_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wall"}};
  (nodes["shell"] ?? root).add(node_rail_side_1_9);
  nodes["rail_side_1"] = node_rail_side_1_9;
  const mesh_rail_side_1_9Geometry = endpoint_rail_side_1_9
    ? new THREE.CylinderGeometry(endpoint_rail_side_1_9.endRadius, endpoint_rail_side_1_9.baseRadius, endpoint_rail_side_1_9.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_rail_side_1_9) {
    mesh_rail_side_1_9Geometry.scale(0.15, 0.9, 8.5);
  }
  const mesh_rail_side_1_9 = new THREE.Mesh(
    mesh_rail_side_1_9Geometry,
    materialMap["wall"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_rail_side_1_9.name = "Terrace side parapet";
  if (endpoint_rail_side_1_9) {
    mesh_rail_side_1_9.position.copy(endpoint_rail_side_1_9.midpoint);
    mesh_rail_side_1_9.quaternion.copy(endpoint_rail_side_1_9.quaternion);
  }
  mesh_rail_side_1_9.castShadow = options.castShadow ?? true;
  mesh_rail_side_1_9.receiveShadow = options.receiveShadow ?? true;
  mesh_rail_side_1_9.userData.sculptComponent = {"id": "rail_side_1", "name": "Terrace side parapet", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shell", "attachment": null, "dimensions": {"width": 0.15, "height": 0.9, "depth": 8.5, "units": "m", "confidence": 0.8}, "transform": {"position": [1.92, 2.6499999999999995, 0.20000000000000018], "rotation": [-0.0, 0.0, -0.0], "scale": [0.15, 0.9, 8.5]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "rail_side_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wall"}}, "material": "wall", "materialLayers": ["wall"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(226, 223, 217, 1.0)", "secondaryAlbedo": "rgba(216, 212, 204, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_rail_side_1_9.add(mesh_rail_side_1_9);
  meshes["rail_side_1"] = mesh_rail_side_1_9;
  colliders["rail_side_1"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["rail_side_1"] ??= [];
  destructionGroups["rail_side_1"].push(node_rail_side_1_9);

  const endpoint_rail_glass_10 = makeAttachmentEndpoint(null);
  const node_rail_glass_10 = new THREE.Group();
  node_rail_glass_10.name = "Terrace glass balustrade panel__pivot";
  node_rail_glass_10.scale.set(1, 1, 1);
  if (endpoint_rail_glass_10) {
    node_rail_glass_10.position.copy(endpoint_rail_glass_10.start);
    node_rail_glass_10.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_rail_glass_10.position.set(0.0, 0.6500000000000004, 0.11);
    node_rail_glass_10.rotation.set(-0.0, 0.0, -0.0);
  }
  node_rail_glass_10.userData.sculptComponent = {"id": "rail_glass", "name": "Terrace glass balustrade panel", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "roof_slab", "attachment": null, "dimensions": {"width": 3.9, "height": 0.9, "depth": 0.03, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, 0.6500000000000004, 0.11], "rotation": [-0.0, 0.0, -0.0], "scale": [3.9, 0.9, 0.03]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "rail_glass", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "glass"}}, "material": "glass", "materialLayers": ["glass"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.0, "normalPattern": "", "displacementPattern": "", "occlusionPattern": "", "edgeWearPattern": "", "notes": "glass surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(201, 167, 122, 1.0)", "secondaryAlbedo": "rgba(201, 167, 122, 1.0)", "materialClass": "glass", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_rail_glass_10.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "rail_glass", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "glass"}};
  (nodes["roof_slab"] ?? root).add(node_rail_glass_10);
  nodes["rail_glass"] = node_rail_glass_10;
  const mesh_rail_glass_10Geometry = endpoint_rail_glass_10
    ? new THREE.CylinderGeometry(endpoint_rail_glass_10.endRadius, endpoint_rail_glass_10.baseRadius, endpoint_rail_glass_10.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_rail_glass_10) {
    mesh_rail_glass_10Geometry.scale(3.9, 0.9, 0.03);
  }
  const mesh_rail_glass_10 = new THREE.Mesh(
    mesh_rail_glass_10Geometry,
    materialMap["glass"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_rail_glass_10.name = "Terrace glass balustrade panel";
  if (endpoint_rail_glass_10) {
    mesh_rail_glass_10.position.copy(endpoint_rail_glass_10.midpoint);
    mesh_rail_glass_10.quaternion.copy(endpoint_rail_glass_10.quaternion);
  }
  mesh_rail_glass_10.castShadow = options.castShadow ?? true;
  mesh_rail_glass_10.receiveShadow = options.receiveShadow ?? true;
  mesh_rail_glass_10.userData.sculptComponent = {"id": "rail_glass", "name": "Terrace glass balustrade panel", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "roof_slab", "attachment": null, "dimensions": {"width": 3.9, "height": 0.9, "depth": 0.03, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, 0.6500000000000004, 0.11], "rotation": [-0.0, 0.0, -0.0], "scale": [3.9, 0.9, 0.03]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "rail_glass", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "glass"}}, "material": "glass", "materialLayers": ["glass"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.0, "normalPattern": "", "displacementPattern": "", "occlusionPattern": "", "edgeWearPattern": "", "notes": "glass surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(201, 167, 122, 1.0)", "secondaryAlbedo": "rgba(201, 167, 122, 1.0)", "materialClass": "glass", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_rail_glass_10.add(mesh_rail_glass_10);
  meshes["rail_glass"] = mesh_rail_glass_10;
  colliders["rail_glass"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["rail_glass"] ??= [];
  destructionGroups["rail_glass"].push(node_rail_glass_10);

  const endpoint_picket_0_11 = makeAttachmentEndpoint(null);
  const node_picket_0_11 = new THREE.Group();
  node_picket_0_11.name = "Terrace railing picket__pivot";
  node_picket_0_11.scale.set(1, 1, 1);
  if (endpoint_picket_0_11) {
    node_picket_0_11.position.copy(endpoint_picket_0_11.start);
    node_picket_0_11.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_picket_0_11.position.set(-1.95, 0.6500000000000004, 0.15000000000000002);
    node_picket_0_11.rotation.set(-0.0, 0.0, -0.0);
  }
  node_picket_0_11.userData.sculptComponent = {"id": "picket_0", "name": "Terrace railing picket", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "roof_slab", "attachment": null, "dimensions": {"width": 0.03, "height": 0.9, "depth": 0.03, "units": "m", "confidence": 0.8}, "transform": {"position": [-1.95, 0.6500000000000004, 0.15000000000000002], "rotation": [-0.0, 0.0, -0.0], "scale": [0.03, 0.9, 0.03]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "picket_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "frame"}}, "material": "frame", "materialLayers": ["frame"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "f-picket_0", "kind": "contour", "description": "terrace railing picket outline"}], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(46, 48, 51, 1.0)", "secondaryAlbedo": "rgba(46, 48, 51, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_picket_0_11.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "picket_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "frame"}};
  (nodes["roof_slab"] ?? root).add(node_picket_0_11);
  nodes["picket_0"] = node_picket_0_11;
  const mesh_picket_0_11Geometry = endpoint_picket_0_11
    ? new THREE.CylinderGeometry(endpoint_picket_0_11.endRadius, endpoint_picket_0_11.baseRadius, endpoint_picket_0_11.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_picket_0_11) {
    mesh_picket_0_11Geometry.scale(0.03, 0.9, 0.03);
  }
  const mesh_picket_0_11 = new THREE.Mesh(
    mesh_picket_0_11Geometry,
    materialMap["frame"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_picket_0_11.name = "Terrace railing picket";
  if (endpoint_picket_0_11) {
    mesh_picket_0_11.position.copy(endpoint_picket_0_11.midpoint);
    mesh_picket_0_11.quaternion.copy(endpoint_picket_0_11.quaternion);
  }
  mesh_picket_0_11.castShadow = options.castShadow ?? true;
  mesh_picket_0_11.receiveShadow = options.receiveShadow ?? true;
  mesh_picket_0_11.userData.sculptComponent = {"id": "picket_0", "name": "Terrace railing picket", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "roof_slab", "attachment": null, "dimensions": {"width": 0.03, "height": 0.9, "depth": 0.03, "units": "m", "confidence": 0.8}, "transform": {"position": [-1.95, 0.6500000000000004, 0.15000000000000002], "rotation": [-0.0, 0.0, -0.0], "scale": [0.03, 0.9, 0.03]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "picket_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "frame"}}, "material": "frame", "materialLayers": ["frame"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "f-picket_0", "kind": "contour", "description": "terrace railing picket outline"}], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(46, 48, 51, 1.0)", "secondaryAlbedo": "rgba(46, 48, 51, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_picket_0_11.add(mesh_picket_0_11);
  meshes["picket_0"] = mesh_picket_0_11;
  colliders["picket_0"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["picket_0"] ??= [];
  destructionGroups["picket_0"].push(node_picket_0_11);

  const endpoint_picket_1_12 = makeAttachmentEndpoint(null);
  const node_picket_1_12 = new THREE.Group();
  node_picket_1_12.name = "Terrace railing picket__pivot";
  node_picket_1_12.scale.set(1, 1, 1);
  if (endpoint_picket_1_12) {
    node_picket_1_12.position.copy(endpoint_picket_1_12.start);
    node_picket_1_12.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_picket_1_12.position.set(-1.70625, 0.6500000000000004, 0.15000000000000002);
    node_picket_1_12.rotation.set(-0.0, 0.0, -0.0);
  }
  node_picket_1_12.userData.sculptComponent = {"id": "picket_1", "name": "Terrace railing picket", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "roof_slab", "attachment": null, "dimensions": {"width": 0.03, "height": 0.9, "depth": 0.03, "units": "m", "confidence": 0.8}, "transform": {"position": [-1.70625, 0.6500000000000004, 0.15000000000000002], "rotation": [-0.0, 0.0, -0.0], "scale": [0.03, 0.9, 0.03]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "picket_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "frame"}}, "material": "frame", "materialLayers": ["frame"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(46, 48, 51, 1.0)", "secondaryAlbedo": "rgba(46, 48, 51, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_picket_1_12.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "picket_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "frame"}};
  (nodes["roof_slab"] ?? root).add(node_picket_1_12);
  nodes["picket_1"] = node_picket_1_12;
  const mesh_picket_1_12Geometry = endpoint_picket_1_12
    ? new THREE.CylinderGeometry(endpoint_picket_1_12.endRadius, endpoint_picket_1_12.baseRadius, endpoint_picket_1_12.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_picket_1_12) {
    mesh_picket_1_12Geometry.scale(0.03, 0.9, 0.03);
  }
  const mesh_picket_1_12 = new THREE.Mesh(
    mesh_picket_1_12Geometry,
    materialMap["frame"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_picket_1_12.name = "Terrace railing picket";
  if (endpoint_picket_1_12) {
    mesh_picket_1_12.position.copy(endpoint_picket_1_12.midpoint);
    mesh_picket_1_12.quaternion.copy(endpoint_picket_1_12.quaternion);
  }
  mesh_picket_1_12.castShadow = options.castShadow ?? true;
  mesh_picket_1_12.receiveShadow = options.receiveShadow ?? true;
  mesh_picket_1_12.userData.sculptComponent = {"id": "picket_1", "name": "Terrace railing picket", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "roof_slab", "attachment": null, "dimensions": {"width": 0.03, "height": 0.9, "depth": 0.03, "units": "m", "confidence": 0.8}, "transform": {"position": [-1.70625, 0.6500000000000004, 0.15000000000000002], "rotation": [-0.0, 0.0, -0.0], "scale": [0.03, 0.9, 0.03]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "picket_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "frame"}}, "material": "frame", "materialLayers": ["frame"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(46, 48, 51, 1.0)", "secondaryAlbedo": "rgba(46, 48, 51, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_picket_1_12.add(mesh_picket_1_12);
  meshes["picket_1"] = mesh_picket_1_12;
  colliders["picket_1"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["picket_1"] ??= [];
  destructionGroups["picket_1"].push(node_picket_1_12);

  const endpoint_picket_2_13 = makeAttachmentEndpoint(null);
  const node_picket_2_13 = new THREE.Group();
  node_picket_2_13.name = "Terrace railing picket__pivot";
  node_picket_2_13.scale.set(1, 1, 1);
  if (endpoint_picket_2_13) {
    node_picket_2_13.position.copy(endpoint_picket_2_13.start);
    node_picket_2_13.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_picket_2_13.position.set(-1.4625, 0.6500000000000004, 0.15000000000000002);
    node_picket_2_13.rotation.set(-0.0, 0.0, -0.0);
  }
  node_picket_2_13.userData.sculptComponent = {"id": "picket_2", "name": "Terrace railing picket", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "roof_slab", "attachment": null, "dimensions": {"width": 0.03, "height": 0.9, "depth": 0.03, "units": "m", "confidence": 0.8}, "transform": {"position": [-1.4625, 0.6500000000000004, 0.15000000000000002], "rotation": [-0.0, 0.0, -0.0], "scale": [0.03, 0.9, 0.03]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "picket_2", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "frame"}}, "material": "frame", "materialLayers": ["frame"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(46, 48, 51, 1.0)", "secondaryAlbedo": "rgba(46, 48, 51, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_picket_2_13.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "picket_2", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "frame"}};
  (nodes["roof_slab"] ?? root).add(node_picket_2_13);
  nodes["picket_2"] = node_picket_2_13;
  const mesh_picket_2_13Geometry = endpoint_picket_2_13
    ? new THREE.CylinderGeometry(endpoint_picket_2_13.endRadius, endpoint_picket_2_13.baseRadius, endpoint_picket_2_13.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_picket_2_13) {
    mesh_picket_2_13Geometry.scale(0.03, 0.9, 0.03);
  }
  const mesh_picket_2_13 = new THREE.Mesh(
    mesh_picket_2_13Geometry,
    materialMap["frame"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_picket_2_13.name = "Terrace railing picket";
  if (endpoint_picket_2_13) {
    mesh_picket_2_13.position.copy(endpoint_picket_2_13.midpoint);
    mesh_picket_2_13.quaternion.copy(endpoint_picket_2_13.quaternion);
  }
  mesh_picket_2_13.castShadow = options.castShadow ?? true;
  mesh_picket_2_13.receiveShadow = options.receiveShadow ?? true;
  mesh_picket_2_13.userData.sculptComponent = {"id": "picket_2", "name": "Terrace railing picket", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "roof_slab", "attachment": null, "dimensions": {"width": 0.03, "height": 0.9, "depth": 0.03, "units": "m", "confidence": 0.8}, "transform": {"position": [-1.4625, 0.6500000000000004, 0.15000000000000002], "rotation": [-0.0, 0.0, -0.0], "scale": [0.03, 0.9, 0.03]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "picket_2", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "frame"}}, "material": "frame", "materialLayers": ["frame"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(46, 48, 51, 1.0)", "secondaryAlbedo": "rgba(46, 48, 51, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_picket_2_13.add(mesh_picket_2_13);
  meshes["picket_2"] = mesh_picket_2_13;
  colliders["picket_2"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["picket_2"] ??= [];
  destructionGroups["picket_2"].push(node_picket_2_13);

  const endpoint_picket_3_14 = makeAttachmentEndpoint(null);
  const node_picket_3_14 = new THREE.Group();
  node_picket_3_14.name = "Terrace railing picket__pivot";
  node_picket_3_14.scale.set(1, 1, 1);
  if (endpoint_picket_3_14) {
    node_picket_3_14.position.copy(endpoint_picket_3_14.start);
    node_picket_3_14.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_picket_3_14.position.set(-1.21875, 0.6500000000000004, 0.15000000000000002);
    node_picket_3_14.rotation.set(-0.0, 0.0, -0.0);
  }
  node_picket_3_14.userData.sculptComponent = {"id": "picket_3", "name": "Terrace railing picket", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "roof_slab", "attachment": null, "dimensions": {"width": 0.03, "height": 0.9, "depth": 0.03, "units": "m", "confidence": 0.8}, "transform": {"position": [-1.21875, 0.6500000000000004, 0.15000000000000002], "rotation": [-0.0, 0.0, -0.0], "scale": [0.03, 0.9, 0.03]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "picket_3", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "frame"}}, "material": "frame", "materialLayers": ["frame"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(46, 48, 51, 1.0)", "secondaryAlbedo": "rgba(46, 48, 51, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_picket_3_14.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "picket_3", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "frame"}};
  (nodes["roof_slab"] ?? root).add(node_picket_3_14);
  nodes["picket_3"] = node_picket_3_14;
  const mesh_picket_3_14Geometry = endpoint_picket_3_14
    ? new THREE.CylinderGeometry(endpoint_picket_3_14.endRadius, endpoint_picket_3_14.baseRadius, endpoint_picket_3_14.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_picket_3_14) {
    mesh_picket_3_14Geometry.scale(0.03, 0.9, 0.03);
  }
  const mesh_picket_3_14 = new THREE.Mesh(
    mesh_picket_3_14Geometry,
    materialMap["frame"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_picket_3_14.name = "Terrace railing picket";
  if (endpoint_picket_3_14) {
    mesh_picket_3_14.position.copy(endpoint_picket_3_14.midpoint);
    mesh_picket_3_14.quaternion.copy(endpoint_picket_3_14.quaternion);
  }
  mesh_picket_3_14.castShadow = options.castShadow ?? true;
  mesh_picket_3_14.receiveShadow = options.receiveShadow ?? true;
  mesh_picket_3_14.userData.sculptComponent = {"id": "picket_3", "name": "Terrace railing picket", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "roof_slab", "attachment": null, "dimensions": {"width": 0.03, "height": 0.9, "depth": 0.03, "units": "m", "confidence": 0.8}, "transform": {"position": [-1.21875, 0.6500000000000004, 0.15000000000000002], "rotation": [-0.0, 0.0, -0.0], "scale": [0.03, 0.9, 0.03]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "picket_3", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "frame"}}, "material": "frame", "materialLayers": ["frame"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(46, 48, 51, 1.0)", "secondaryAlbedo": "rgba(46, 48, 51, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_picket_3_14.add(mesh_picket_3_14);
  meshes["picket_3"] = mesh_picket_3_14;
  colliders["picket_3"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["picket_3"] ??= [];
  destructionGroups["picket_3"].push(node_picket_3_14);

  const endpoint_picket_4_15 = makeAttachmentEndpoint(null);
  const node_picket_4_15 = new THREE.Group();
  node_picket_4_15.name = "Terrace railing picket__pivot";
  node_picket_4_15.scale.set(1, 1, 1);
  if (endpoint_picket_4_15) {
    node_picket_4_15.position.copy(endpoint_picket_4_15.start);
    node_picket_4_15.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_picket_4_15.position.set(-0.975, 0.6500000000000004, 0.15000000000000002);
    node_picket_4_15.rotation.set(-0.0, 0.0, -0.0);
  }
  node_picket_4_15.userData.sculptComponent = {"id": "picket_4", "name": "Terrace railing picket", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "roof_slab", "attachment": null, "dimensions": {"width": 0.03, "height": 0.9, "depth": 0.03, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.975, 0.6500000000000004, 0.15000000000000002], "rotation": [-0.0, 0.0, -0.0], "scale": [0.03, 0.9, 0.03]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "picket_4", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "frame"}}, "material": "frame", "materialLayers": ["frame"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(46, 48, 51, 1.0)", "secondaryAlbedo": "rgba(46, 48, 51, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_picket_4_15.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "picket_4", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "frame"}};
  (nodes["roof_slab"] ?? root).add(node_picket_4_15);
  nodes["picket_4"] = node_picket_4_15;
  const mesh_picket_4_15Geometry = endpoint_picket_4_15
    ? new THREE.CylinderGeometry(endpoint_picket_4_15.endRadius, endpoint_picket_4_15.baseRadius, endpoint_picket_4_15.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_picket_4_15) {
    mesh_picket_4_15Geometry.scale(0.03, 0.9, 0.03);
  }
  const mesh_picket_4_15 = new THREE.Mesh(
    mesh_picket_4_15Geometry,
    materialMap["frame"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_picket_4_15.name = "Terrace railing picket";
  if (endpoint_picket_4_15) {
    mesh_picket_4_15.position.copy(endpoint_picket_4_15.midpoint);
    mesh_picket_4_15.quaternion.copy(endpoint_picket_4_15.quaternion);
  }
  mesh_picket_4_15.castShadow = options.castShadow ?? true;
  mesh_picket_4_15.receiveShadow = options.receiveShadow ?? true;
  mesh_picket_4_15.userData.sculptComponent = {"id": "picket_4", "name": "Terrace railing picket", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "roof_slab", "attachment": null, "dimensions": {"width": 0.03, "height": 0.9, "depth": 0.03, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.975, 0.6500000000000004, 0.15000000000000002], "rotation": [-0.0, 0.0, -0.0], "scale": [0.03, 0.9, 0.03]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "picket_4", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "frame"}}, "material": "frame", "materialLayers": ["frame"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(46, 48, 51, 1.0)", "secondaryAlbedo": "rgba(46, 48, 51, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_picket_4_15.add(mesh_picket_4_15);
  meshes["picket_4"] = mesh_picket_4_15;
  colliders["picket_4"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["picket_4"] ??= [];
  destructionGroups["picket_4"].push(node_picket_4_15);

  const endpoint_picket_5_16 = makeAttachmentEndpoint(null);
  const node_picket_5_16 = new THREE.Group();
  node_picket_5_16.name = "Terrace railing picket__pivot";
  node_picket_5_16.scale.set(1, 1, 1);
  if (endpoint_picket_5_16) {
    node_picket_5_16.position.copy(endpoint_picket_5_16.start);
    node_picket_5_16.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_picket_5_16.position.set(-0.73125, 0.6500000000000004, 0.15000000000000002);
    node_picket_5_16.rotation.set(-0.0, 0.0, -0.0);
  }
  node_picket_5_16.userData.sculptComponent = {"id": "picket_5", "name": "Terrace railing picket", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "roof_slab", "attachment": null, "dimensions": {"width": 0.03, "height": 0.9, "depth": 0.03, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.73125, 0.6500000000000004, 0.15000000000000002], "rotation": [-0.0, 0.0, -0.0], "scale": [0.03, 0.9, 0.03]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "picket_5", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "frame"}}, "material": "frame", "materialLayers": ["frame"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(46, 48, 51, 1.0)", "secondaryAlbedo": "rgba(46, 48, 51, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_picket_5_16.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "picket_5", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "frame"}};
  (nodes["roof_slab"] ?? root).add(node_picket_5_16);
  nodes["picket_5"] = node_picket_5_16;
  const mesh_picket_5_16Geometry = endpoint_picket_5_16
    ? new THREE.CylinderGeometry(endpoint_picket_5_16.endRadius, endpoint_picket_5_16.baseRadius, endpoint_picket_5_16.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_picket_5_16) {
    mesh_picket_5_16Geometry.scale(0.03, 0.9, 0.03);
  }
  const mesh_picket_5_16 = new THREE.Mesh(
    mesh_picket_5_16Geometry,
    materialMap["frame"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_picket_5_16.name = "Terrace railing picket";
  if (endpoint_picket_5_16) {
    mesh_picket_5_16.position.copy(endpoint_picket_5_16.midpoint);
    mesh_picket_5_16.quaternion.copy(endpoint_picket_5_16.quaternion);
  }
  mesh_picket_5_16.castShadow = options.castShadow ?? true;
  mesh_picket_5_16.receiveShadow = options.receiveShadow ?? true;
  mesh_picket_5_16.userData.sculptComponent = {"id": "picket_5", "name": "Terrace railing picket", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "roof_slab", "attachment": null, "dimensions": {"width": 0.03, "height": 0.9, "depth": 0.03, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.73125, 0.6500000000000004, 0.15000000000000002], "rotation": [-0.0, 0.0, -0.0], "scale": [0.03, 0.9, 0.03]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "picket_5", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "frame"}}, "material": "frame", "materialLayers": ["frame"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(46, 48, 51, 1.0)", "secondaryAlbedo": "rgba(46, 48, 51, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_picket_5_16.add(mesh_picket_5_16);
  meshes["picket_5"] = mesh_picket_5_16;
  colliders["picket_5"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["picket_5"] ??= [];
  destructionGroups["picket_5"].push(node_picket_5_16);

  const endpoint_picket_6_17 = makeAttachmentEndpoint(null);
  const node_picket_6_17 = new THREE.Group();
  node_picket_6_17.name = "Terrace railing picket__pivot";
  node_picket_6_17.scale.set(1, 1, 1);
  if (endpoint_picket_6_17) {
    node_picket_6_17.position.copy(endpoint_picket_6_17.start);
    node_picket_6_17.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_picket_6_17.position.set(-0.48750000000000004, 0.6500000000000004, 0.15000000000000002);
    node_picket_6_17.rotation.set(-0.0, 0.0, -0.0);
  }
  node_picket_6_17.userData.sculptComponent = {"id": "picket_6", "name": "Terrace railing picket", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "roof_slab", "attachment": null, "dimensions": {"width": 0.03, "height": 0.9, "depth": 0.03, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.48750000000000004, 0.6500000000000004, 0.15000000000000002], "rotation": [-0.0, 0.0, -0.0], "scale": [0.03, 0.9, 0.03]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "picket_6", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "frame"}}, "material": "frame", "materialLayers": ["frame"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(46, 48, 51, 1.0)", "secondaryAlbedo": "rgba(46, 48, 51, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_picket_6_17.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "picket_6", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "frame"}};
  (nodes["roof_slab"] ?? root).add(node_picket_6_17);
  nodes["picket_6"] = node_picket_6_17;
  const mesh_picket_6_17Geometry = endpoint_picket_6_17
    ? new THREE.CylinderGeometry(endpoint_picket_6_17.endRadius, endpoint_picket_6_17.baseRadius, endpoint_picket_6_17.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_picket_6_17) {
    mesh_picket_6_17Geometry.scale(0.03, 0.9, 0.03);
  }
  const mesh_picket_6_17 = new THREE.Mesh(
    mesh_picket_6_17Geometry,
    materialMap["frame"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_picket_6_17.name = "Terrace railing picket";
  if (endpoint_picket_6_17) {
    mesh_picket_6_17.position.copy(endpoint_picket_6_17.midpoint);
    mesh_picket_6_17.quaternion.copy(endpoint_picket_6_17.quaternion);
  }
  mesh_picket_6_17.castShadow = options.castShadow ?? true;
  mesh_picket_6_17.receiveShadow = options.receiveShadow ?? true;
  mesh_picket_6_17.userData.sculptComponent = {"id": "picket_6", "name": "Terrace railing picket", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "roof_slab", "attachment": null, "dimensions": {"width": 0.03, "height": 0.9, "depth": 0.03, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.48750000000000004, 0.6500000000000004, 0.15000000000000002], "rotation": [-0.0, 0.0, -0.0], "scale": [0.03, 0.9, 0.03]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "picket_6", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "frame"}}, "material": "frame", "materialLayers": ["frame"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(46, 48, 51, 1.0)", "secondaryAlbedo": "rgba(46, 48, 51, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_picket_6_17.add(mesh_picket_6_17);
  meshes["picket_6"] = mesh_picket_6_17;
  colliders["picket_6"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["picket_6"] ??= [];
  destructionGroups["picket_6"].push(node_picket_6_17);

  const endpoint_picket_7_18 = makeAttachmentEndpoint(null);
  const node_picket_7_18 = new THREE.Group();
  node_picket_7_18.name = "Terrace railing picket__pivot";
  node_picket_7_18.scale.set(1, 1, 1);
  if (endpoint_picket_7_18) {
    node_picket_7_18.position.copy(endpoint_picket_7_18.start);
    node_picket_7_18.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_picket_7_18.position.set(-0.2437499999999999, 0.6500000000000004, 0.15000000000000002);
    node_picket_7_18.rotation.set(-0.0, 0.0, -0.0);
  }
  node_picket_7_18.userData.sculptComponent = {"id": "picket_7", "name": "Terrace railing picket", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "roof_slab", "attachment": null, "dimensions": {"width": 0.03, "height": 0.9, "depth": 0.03, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.2437499999999999, 0.6500000000000004, 0.15000000000000002], "rotation": [-0.0, 0.0, -0.0], "scale": [0.03, 0.9, 0.03]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "picket_7", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "frame"}}, "material": "frame", "materialLayers": ["frame"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(46, 48, 51, 1.0)", "secondaryAlbedo": "rgba(46, 48, 51, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_picket_7_18.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "picket_7", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "frame"}};
  (nodes["roof_slab"] ?? root).add(node_picket_7_18);
  nodes["picket_7"] = node_picket_7_18;
  const mesh_picket_7_18Geometry = endpoint_picket_7_18
    ? new THREE.CylinderGeometry(endpoint_picket_7_18.endRadius, endpoint_picket_7_18.baseRadius, endpoint_picket_7_18.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_picket_7_18) {
    mesh_picket_7_18Geometry.scale(0.03, 0.9, 0.03);
  }
  const mesh_picket_7_18 = new THREE.Mesh(
    mesh_picket_7_18Geometry,
    materialMap["frame"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_picket_7_18.name = "Terrace railing picket";
  if (endpoint_picket_7_18) {
    mesh_picket_7_18.position.copy(endpoint_picket_7_18.midpoint);
    mesh_picket_7_18.quaternion.copy(endpoint_picket_7_18.quaternion);
  }
  mesh_picket_7_18.castShadow = options.castShadow ?? true;
  mesh_picket_7_18.receiveShadow = options.receiveShadow ?? true;
  mesh_picket_7_18.userData.sculptComponent = {"id": "picket_7", "name": "Terrace railing picket", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "roof_slab", "attachment": null, "dimensions": {"width": 0.03, "height": 0.9, "depth": 0.03, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.2437499999999999, 0.6500000000000004, 0.15000000000000002], "rotation": [-0.0, 0.0, -0.0], "scale": [0.03, 0.9, 0.03]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "picket_7", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "frame"}}, "material": "frame", "materialLayers": ["frame"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(46, 48, 51, 1.0)", "secondaryAlbedo": "rgba(46, 48, 51, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_picket_7_18.add(mesh_picket_7_18);
  meshes["picket_7"] = mesh_picket_7_18;
  colliders["picket_7"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["picket_7"] ??= [];
  destructionGroups["picket_7"].push(node_picket_7_18);

  const endpoint_picket_8_19 = makeAttachmentEndpoint(null);
  const node_picket_8_19 = new THREE.Group();
  node_picket_8_19.name = "Terrace railing picket__pivot";
  node_picket_8_19.scale.set(1, 1, 1);
  if (endpoint_picket_8_19) {
    node_picket_8_19.position.copy(endpoint_picket_8_19.start);
    node_picket_8_19.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_picket_8_19.position.set(0.0, 0.6500000000000004, 0.15000000000000002);
    node_picket_8_19.rotation.set(-0.0, 0.0, -0.0);
  }
  node_picket_8_19.userData.sculptComponent = {"id": "picket_8", "name": "Terrace railing picket", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "roof_slab", "attachment": null, "dimensions": {"width": 0.03, "height": 0.9, "depth": 0.03, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, 0.6500000000000004, 0.15000000000000002], "rotation": [-0.0, 0.0, -0.0], "scale": [0.03, 0.9, 0.03]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "picket_8", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "frame"}}, "material": "frame", "materialLayers": ["frame"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(46, 48, 51, 1.0)", "secondaryAlbedo": "rgba(46, 48, 51, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_picket_8_19.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "picket_8", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "frame"}};
  (nodes["roof_slab"] ?? root).add(node_picket_8_19);
  nodes["picket_8"] = node_picket_8_19;
  const mesh_picket_8_19Geometry = endpoint_picket_8_19
    ? new THREE.CylinderGeometry(endpoint_picket_8_19.endRadius, endpoint_picket_8_19.baseRadius, endpoint_picket_8_19.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_picket_8_19) {
    mesh_picket_8_19Geometry.scale(0.03, 0.9, 0.03);
  }
  const mesh_picket_8_19 = new THREE.Mesh(
    mesh_picket_8_19Geometry,
    materialMap["frame"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_picket_8_19.name = "Terrace railing picket";
  if (endpoint_picket_8_19) {
    mesh_picket_8_19.position.copy(endpoint_picket_8_19.midpoint);
    mesh_picket_8_19.quaternion.copy(endpoint_picket_8_19.quaternion);
  }
  mesh_picket_8_19.castShadow = options.castShadow ?? true;
  mesh_picket_8_19.receiveShadow = options.receiveShadow ?? true;
  mesh_picket_8_19.userData.sculptComponent = {"id": "picket_8", "name": "Terrace railing picket", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "roof_slab", "attachment": null, "dimensions": {"width": 0.03, "height": 0.9, "depth": 0.03, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, 0.6500000000000004, 0.15000000000000002], "rotation": [-0.0, 0.0, -0.0], "scale": [0.03, 0.9, 0.03]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "picket_8", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "frame"}}, "material": "frame", "materialLayers": ["frame"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(46, 48, 51, 1.0)", "secondaryAlbedo": "rgba(46, 48, 51, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_picket_8_19.add(mesh_picket_8_19);
  meshes["picket_8"] = mesh_picket_8_19;
  colliders["picket_8"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["picket_8"] ??= [];
  destructionGroups["picket_8"].push(node_picket_8_19);

  const endpoint_picket_9_20 = makeAttachmentEndpoint(null);
  const node_picket_9_20 = new THREE.Group();
  node_picket_9_20.name = "Terrace railing picket__pivot";
  node_picket_9_20.scale.set(1, 1, 1);
  if (endpoint_picket_9_20) {
    node_picket_9_20.position.copy(endpoint_picket_9_20.start);
    node_picket_9_20.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_picket_9_20.position.set(0.24375000000000013, 0.6500000000000004, 0.15000000000000002);
    node_picket_9_20.rotation.set(-0.0, 0.0, -0.0);
  }
  node_picket_9_20.userData.sculptComponent = {"id": "picket_9", "name": "Terrace railing picket", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "roof_slab", "attachment": null, "dimensions": {"width": 0.03, "height": 0.9, "depth": 0.03, "units": "m", "confidence": 0.8}, "transform": {"position": [0.24375000000000013, 0.6500000000000004, 0.15000000000000002], "rotation": [-0.0, 0.0, -0.0], "scale": [0.03, 0.9, 0.03]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "picket_9", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "frame"}}, "material": "frame", "materialLayers": ["frame"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(46, 48, 51, 1.0)", "secondaryAlbedo": "rgba(46, 48, 51, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_picket_9_20.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "picket_9", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "frame"}};
  (nodes["roof_slab"] ?? root).add(node_picket_9_20);
  nodes["picket_9"] = node_picket_9_20;
  const mesh_picket_9_20Geometry = endpoint_picket_9_20
    ? new THREE.CylinderGeometry(endpoint_picket_9_20.endRadius, endpoint_picket_9_20.baseRadius, endpoint_picket_9_20.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_picket_9_20) {
    mesh_picket_9_20Geometry.scale(0.03, 0.9, 0.03);
  }
  const mesh_picket_9_20 = new THREE.Mesh(
    mesh_picket_9_20Geometry,
    materialMap["frame"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_picket_9_20.name = "Terrace railing picket";
  if (endpoint_picket_9_20) {
    mesh_picket_9_20.position.copy(endpoint_picket_9_20.midpoint);
    mesh_picket_9_20.quaternion.copy(endpoint_picket_9_20.quaternion);
  }
  mesh_picket_9_20.castShadow = options.castShadow ?? true;
  mesh_picket_9_20.receiveShadow = options.receiveShadow ?? true;
  mesh_picket_9_20.userData.sculptComponent = {"id": "picket_9", "name": "Terrace railing picket", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "roof_slab", "attachment": null, "dimensions": {"width": 0.03, "height": 0.9, "depth": 0.03, "units": "m", "confidence": 0.8}, "transform": {"position": [0.24375000000000013, 0.6500000000000004, 0.15000000000000002], "rotation": [-0.0, 0.0, -0.0], "scale": [0.03, 0.9, 0.03]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "picket_9", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "frame"}}, "material": "frame", "materialLayers": ["frame"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(46, 48, 51, 1.0)", "secondaryAlbedo": "rgba(46, 48, 51, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_picket_9_20.add(mesh_picket_9_20);
  meshes["picket_9"] = mesh_picket_9_20;
  colliders["picket_9"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["picket_9"] ??= [];
  destructionGroups["picket_9"].push(node_picket_9_20);

  const endpoint_picket_10_21 = makeAttachmentEndpoint(null);
  const node_picket_10_21 = new THREE.Group();
  node_picket_10_21.name = "Terrace railing picket__pivot";
  node_picket_10_21.scale.set(1, 1, 1);
  if (endpoint_picket_10_21) {
    node_picket_10_21.position.copy(endpoint_picket_10_21.start);
    node_picket_10_21.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_picket_10_21.position.set(0.48750000000000004, 0.6500000000000004, 0.15000000000000002);
    node_picket_10_21.rotation.set(-0.0, 0.0, -0.0);
  }
  node_picket_10_21.userData.sculptComponent = {"id": "picket_10", "name": "Terrace railing picket", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "roof_slab", "attachment": null, "dimensions": {"width": 0.03, "height": 0.9, "depth": 0.03, "units": "m", "confidence": 0.8}, "transform": {"position": [0.48750000000000004, 0.6500000000000004, 0.15000000000000002], "rotation": [-0.0, 0.0, -0.0], "scale": [0.03, 0.9, 0.03]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "picket_10", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "frame"}}, "material": "frame", "materialLayers": ["frame"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(46, 48, 51, 1.0)", "secondaryAlbedo": "rgba(46, 48, 51, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_picket_10_21.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "picket_10", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "frame"}};
  (nodes["roof_slab"] ?? root).add(node_picket_10_21);
  nodes["picket_10"] = node_picket_10_21;
  const mesh_picket_10_21Geometry = endpoint_picket_10_21
    ? new THREE.CylinderGeometry(endpoint_picket_10_21.endRadius, endpoint_picket_10_21.baseRadius, endpoint_picket_10_21.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_picket_10_21) {
    mesh_picket_10_21Geometry.scale(0.03, 0.9, 0.03);
  }
  const mesh_picket_10_21 = new THREE.Mesh(
    mesh_picket_10_21Geometry,
    materialMap["frame"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_picket_10_21.name = "Terrace railing picket";
  if (endpoint_picket_10_21) {
    mesh_picket_10_21.position.copy(endpoint_picket_10_21.midpoint);
    mesh_picket_10_21.quaternion.copy(endpoint_picket_10_21.quaternion);
  }
  mesh_picket_10_21.castShadow = options.castShadow ?? true;
  mesh_picket_10_21.receiveShadow = options.receiveShadow ?? true;
  mesh_picket_10_21.userData.sculptComponent = {"id": "picket_10", "name": "Terrace railing picket", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "roof_slab", "attachment": null, "dimensions": {"width": 0.03, "height": 0.9, "depth": 0.03, "units": "m", "confidence": 0.8}, "transform": {"position": [0.48750000000000004, 0.6500000000000004, 0.15000000000000002], "rotation": [-0.0, 0.0, -0.0], "scale": [0.03, 0.9, 0.03]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "picket_10", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "frame"}}, "material": "frame", "materialLayers": ["frame"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(46, 48, 51, 1.0)", "secondaryAlbedo": "rgba(46, 48, 51, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_picket_10_21.add(mesh_picket_10_21);
  meshes["picket_10"] = mesh_picket_10_21;
  colliders["picket_10"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["picket_10"] ??= [];
  destructionGroups["picket_10"].push(node_picket_10_21);

  const endpoint_picket_11_22 = makeAttachmentEndpoint(null);
  const node_picket_11_22 = new THREE.Group();
  node_picket_11_22.name = "Terrace railing picket__pivot";
  node_picket_11_22.scale.set(1, 1, 1);
  if (endpoint_picket_11_22) {
    node_picket_11_22.position.copy(endpoint_picket_11_22.start);
    node_picket_11_22.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_picket_11_22.position.set(0.73125, 0.6500000000000004, 0.15000000000000002);
    node_picket_11_22.rotation.set(-0.0, 0.0, -0.0);
  }
  node_picket_11_22.userData.sculptComponent = {"id": "picket_11", "name": "Terrace railing picket", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "roof_slab", "attachment": null, "dimensions": {"width": 0.03, "height": 0.9, "depth": 0.03, "units": "m", "confidence": 0.8}, "transform": {"position": [0.73125, 0.6500000000000004, 0.15000000000000002], "rotation": [-0.0, 0.0, -0.0], "scale": [0.03, 0.9, 0.03]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "picket_11", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "frame"}}, "material": "frame", "materialLayers": ["frame"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(46, 48, 51, 1.0)", "secondaryAlbedo": "rgba(46, 48, 51, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_picket_11_22.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "picket_11", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "frame"}};
  (nodes["roof_slab"] ?? root).add(node_picket_11_22);
  nodes["picket_11"] = node_picket_11_22;
  const mesh_picket_11_22Geometry = endpoint_picket_11_22
    ? new THREE.CylinderGeometry(endpoint_picket_11_22.endRadius, endpoint_picket_11_22.baseRadius, endpoint_picket_11_22.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_picket_11_22) {
    mesh_picket_11_22Geometry.scale(0.03, 0.9, 0.03);
  }
  const mesh_picket_11_22 = new THREE.Mesh(
    mesh_picket_11_22Geometry,
    materialMap["frame"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_picket_11_22.name = "Terrace railing picket";
  if (endpoint_picket_11_22) {
    mesh_picket_11_22.position.copy(endpoint_picket_11_22.midpoint);
    mesh_picket_11_22.quaternion.copy(endpoint_picket_11_22.quaternion);
  }
  mesh_picket_11_22.castShadow = options.castShadow ?? true;
  mesh_picket_11_22.receiveShadow = options.receiveShadow ?? true;
  mesh_picket_11_22.userData.sculptComponent = {"id": "picket_11", "name": "Terrace railing picket", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "roof_slab", "attachment": null, "dimensions": {"width": 0.03, "height": 0.9, "depth": 0.03, "units": "m", "confidence": 0.8}, "transform": {"position": [0.73125, 0.6500000000000004, 0.15000000000000002], "rotation": [-0.0, 0.0, -0.0], "scale": [0.03, 0.9, 0.03]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "picket_11", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "frame"}}, "material": "frame", "materialLayers": ["frame"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(46, 48, 51, 1.0)", "secondaryAlbedo": "rgba(46, 48, 51, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_picket_11_22.add(mesh_picket_11_22);
  meshes["picket_11"] = mesh_picket_11_22;
  colliders["picket_11"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["picket_11"] ??= [];
  destructionGroups["picket_11"].push(node_picket_11_22);

  const endpoint_picket_12_23 = makeAttachmentEndpoint(null);
  const node_picket_12_23 = new THREE.Group();
  node_picket_12_23.name = "Terrace railing picket__pivot";
  node_picket_12_23.scale.set(1, 1, 1);
  if (endpoint_picket_12_23) {
    node_picket_12_23.position.copy(endpoint_picket_12_23.start);
    node_picket_12_23.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_picket_12_23.position.set(0.9749999999999999, 0.6500000000000004, 0.15000000000000002);
    node_picket_12_23.rotation.set(-0.0, 0.0, -0.0);
  }
  node_picket_12_23.userData.sculptComponent = {"id": "picket_12", "name": "Terrace railing picket", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "roof_slab", "attachment": null, "dimensions": {"width": 0.03, "height": 0.9, "depth": 0.03, "units": "m", "confidence": 0.8}, "transform": {"position": [0.9749999999999999, 0.6500000000000004, 0.15000000000000002], "rotation": [-0.0, 0.0, -0.0], "scale": [0.03, 0.9, 0.03]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "picket_12", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "frame"}}, "material": "frame", "materialLayers": ["frame"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(46, 48, 51, 1.0)", "secondaryAlbedo": "rgba(46, 48, 51, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_picket_12_23.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "picket_12", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "frame"}};
  (nodes["roof_slab"] ?? root).add(node_picket_12_23);
  nodes["picket_12"] = node_picket_12_23;
  const mesh_picket_12_23Geometry = endpoint_picket_12_23
    ? new THREE.CylinderGeometry(endpoint_picket_12_23.endRadius, endpoint_picket_12_23.baseRadius, endpoint_picket_12_23.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_picket_12_23) {
    mesh_picket_12_23Geometry.scale(0.03, 0.9, 0.03);
  }
  const mesh_picket_12_23 = new THREE.Mesh(
    mesh_picket_12_23Geometry,
    materialMap["frame"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_picket_12_23.name = "Terrace railing picket";
  if (endpoint_picket_12_23) {
    mesh_picket_12_23.position.copy(endpoint_picket_12_23.midpoint);
    mesh_picket_12_23.quaternion.copy(endpoint_picket_12_23.quaternion);
  }
  mesh_picket_12_23.castShadow = options.castShadow ?? true;
  mesh_picket_12_23.receiveShadow = options.receiveShadow ?? true;
  mesh_picket_12_23.userData.sculptComponent = {"id": "picket_12", "name": "Terrace railing picket", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "roof_slab", "attachment": null, "dimensions": {"width": 0.03, "height": 0.9, "depth": 0.03, "units": "m", "confidence": 0.8}, "transform": {"position": [0.9749999999999999, 0.6500000000000004, 0.15000000000000002], "rotation": [-0.0, 0.0, -0.0], "scale": [0.03, 0.9, 0.03]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "picket_12", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "frame"}}, "material": "frame", "materialLayers": ["frame"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(46, 48, 51, 1.0)", "secondaryAlbedo": "rgba(46, 48, 51, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_picket_12_23.add(mesh_picket_12_23);
  meshes["picket_12"] = mesh_picket_12_23;
  colliders["picket_12"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["picket_12"] ??= [];
  destructionGroups["picket_12"].push(node_picket_12_23);

  const endpoint_picket_13_24 = makeAttachmentEndpoint(null);
  const node_picket_13_24 = new THREE.Group();
  node_picket_13_24.name = "Terrace railing picket__pivot";
  node_picket_13_24.scale.set(1, 1, 1);
  if (endpoint_picket_13_24) {
    node_picket_13_24.position.copy(endpoint_picket_13_24.start);
    node_picket_13_24.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_picket_13_24.position.set(1.2187499999999998, 0.6500000000000004, 0.15000000000000002);
    node_picket_13_24.rotation.set(-0.0, 0.0, -0.0);
  }
  node_picket_13_24.userData.sculptComponent = {"id": "picket_13", "name": "Terrace railing picket", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "roof_slab", "attachment": null, "dimensions": {"width": 0.03, "height": 0.9, "depth": 0.03, "units": "m", "confidence": 0.8}, "transform": {"position": [1.2187499999999998, 0.6500000000000004, 0.15000000000000002], "rotation": [-0.0, 0.0, -0.0], "scale": [0.03, 0.9, 0.03]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "picket_13", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "frame"}}, "material": "frame", "materialLayers": ["frame"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(46, 48, 51, 1.0)", "secondaryAlbedo": "rgba(46, 48, 51, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_picket_13_24.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "picket_13", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "frame"}};
  (nodes["roof_slab"] ?? root).add(node_picket_13_24);
  nodes["picket_13"] = node_picket_13_24;
  const mesh_picket_13_24Geometry = endpoint_picket_13_24
    ? new THREE.CylinderGeometry(endpoint_picket_13_24.endRadius, endpoint_picket_13_24.baseRadius, endpoint_picket_13_24.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_picket_13_24) {
    mesh_picket_13_24Geometry.scale(0.03, 0.9, 0.03);
  }
  const mesh_picket_13_24 = new THREE.Mesh(
    mesh_picket_13_24Geometry,
    materialMap["frame"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_picket_13_24.name = "Terrace railing picket";
  if (endpoint_picket_13_24) {
    mesh_picket_13_24.position.copy(endpoint_picket_13_24.midpoint);
    mesh_picket_13_24.quaternion.copy(endpoint_picket_13_24.quaternion);
  }
  mesh_picket_13_24.castShadow = options.castShadow ?? true;
  mesh_picket_13_24.receiveShadow = options.receiveShadow ?? true;
  mesh_picket_13_24.userData.sculptComponent = {"id": "picket_13", "name": "Terrace railing picket", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "roof_slab", "attachment": null, "dimensions": {"width": 0.03, "height": 0.9, "depth": 0.03, "units": "m", "confidence": 0.8}, "transform": {"position": [1.2187499999999998, 0.6500000000000004, 0.15000000000000002], "rotation": [-0.0, 0.0, -0.0], "scale": [0.03, 0.9, 0.03]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "picket_13", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "frame"}}, "material": "frame", "materialLayers": ["frame"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(46, 48, 51, 1.0)", "secondaryAlbedo": "rgba(46, 48, 51, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_picket_13_24.add(mesh_picket_13_24);
  meshes["picket_13"] = mesh_picket_13_24;
  colliders["picket_13"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["picket_13"] ??= [];
  destructionGroups["picket_13"].push(node_picket_13_24);

  const endpoint_picket_14_25 = makeAttachmentEndpoint(null);
  const node_picket_14_25 = new THREE.Group();
  node_picket_14_25.name = "Terrace railing picket__pivot";
  node_picket_14_25.scale.set(1, 1, 1);
  if (endpoint_picket_14_25) {
    node_picket_14_25.position.copy(endpoint_picket_14_25.start);
    node_picket_14_25.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_picket_14_25.position.set(1.4625000000000001, 0.6500000000000004, 0.15000000000000002);
    node_picket_14_25.rotation.set(-0.0, 0.0, -0.0);
  }
  node_picket_14_25.userData.sculptComponent = {"id": "picket_14", "name": "Terrace railing picket", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "roof_slab", "attachment": null, "dimensions": {"width": 0.03, "height": 0.9, "depth": 0.03, "units": "m", "confidence": 0.8}, "transform": {"position": [1.4625000000000001, 0.6500000000000004, 0.15000000000000002], "rotation": [-0.0, 0.0, -0.0], "scale": [0.03, 0.9, 0.03]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "picket_14", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "frame"}}, "material": "frame", "materialLayers": ["frame"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(46, 48, 51, 1.0)", "secondaryAlbedo": "rgba(46, 48, 51, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_picket_14_25.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "picket_14", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "frame"}};
  (nodes["roof_slab"] ?? root).add(node_picket_14_25);
  nodes["picket_14"] = node_picket_14_25;
  const mesh_picket_14_25Geometry = endpoint_picket_14_25
    ? new THREE.CylinderGeometry(endpoint_picket_14_25.endRadius, endpoint_picket_14_25.baseRadius, endpoint_picket_14_25.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_picket_14_25) {
    mesh_picket_14_25Geometry.scale(0.03, 0.9, 0.03);
  }
  const mesh_picket_14_25 = new THREE.Mesh(
    mesh_picket_14_25Geometry,
    materialMap["frame"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_picket_14_25.name = "Terrace railing picket";
  if (endpoint_picket_14_25) {
    mesh_picket_14_25.position.copy(endpoint_picket_14_25.midpoint);
    mesh_picket_14_25.quaternion.copy(endpoint_picket_14_25.quaternion);
  }
  mesh_picket_14_25.castShadow = options.castShadow ?? true;
  mesh_picket_14_25.receiveShadow = options.receiveShadow ?? true;
  mesh_picket_14_25.userData.sculptComponent = {"id": "picket_14", "name": "Terrace railing picket", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "roof_slab", "attachment": null, "dimensions": {"width": 0.03, "height": 0.9, "depth": 0.03, "units": "m", "confidence": 0.8}, "transform": {"position": [1.4625000000000001, 0.6500000000000004, 0.15000000000000002], "rotation": [-0.0, 0.0, -0.0], "scale": [0.03, 0.9, 0.03]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "picket_14", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "frame"}}, "material": "frame", "materialLayers": ["frame"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(46, 48, 51, 1.0)", "secondaryAlbedo": "rgba(46, 48, 51, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_picket_14_25.add(mesh_picket_14_25);
  meshes["picket_14"] = mesh_picket_14_25;
  colliders["picket_14"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["picket_14"] ??= [];
  destructionGroups["picket_14"].push(node_picket_14_25);

  const endpoint_picket_15_26 = makeAttachmentEndpoint(null);
  const node_picket_15_26 = new THREE.Group();
  node_picket_15_26.name = "Terrace railing picket__pivot";
  node_picket_15_26.scale.set(1, 1, 1);
  if (endpoint_picket_15_26) {
    node_picket_15_26.position.copy(endpoint_picket_15_26.start);
    node_picket_15_26.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_picket_15_26.position.set(1.70625, 0.6500000000000004, 0.15000000000000002);
    node_picket_15_26.rotation.set(-0.0, 0.0, -0.0);
  }
  node_picket_15_26.userData.sculptComponent = {"id": "picket_15", "name": "Terrace railing picket", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "roof_slab", "attachment": null, "dimensions": {"width": 0.03, "height": 0.9, "depth": 0.03, "units": "m", "confidence": 0.8}, "transform": {"position": [1.70625, 0.6500000000000004, 0.15000000000000002], "rotation": [-0.0, 0.0, -0.0], "scale": [0.03, 0.9, 0.03]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "picket_15", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "frame"}}, "material": "frame", "materialLayers": ["frame"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(46, 48, 51, 1.0)", "secondaryAlbedo": "rgba(46, 48, 51, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_picket_15_26.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "picket_15", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "frame"}};
  (nodes["roof_slab"] ?? root).add(node_picket_15_26);
  nodes["picket_15"] = node_picket_15_26;
  const mesh_picket_15_26Geometry = endpoint_picket_15_26
    ? new THREE.CylinderGeometry(endpoint_picket_15_26.endRadius, endpoint_picket_15_26.baseRadius, endpoint_picket_15_26.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_picket_15_26) {
    mesh_picket_15_26Geometry.scale(0.03, 0.9, 0.03);
  }
  const mesh_picket_15_26 = new THREE.Mesh(
    mesh_picket_15_26Geometry,
    materialMap["frame"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_picket_15_26.name = "Terrace railing picket";
  if (endpoint_picket_15_26) {
    mesh_picket_15_26.position.copy(endpoint_picket_15_26.midpoint);
    mesh_picket_15_26.quaternion.copy(endpoint_picket_15_26.quaternion);
  }
  mesh_picket_15_26.castShadow = options.castShadow ?? true;
  mesh_picket_15_26.receiveShadow = options.receiveShadow ?? true;
  mesh_picket_15_26.userData.sculptComponent = {"id": "picket_15", "name": "Terrace railing picket", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "roof_slab", "attachment": null, "dimensions": {"width": 0.03, "height": 0.9, "depth": 0.03, "units": "m", "confidence": 0.8}, "transform": {"position": [1.70625, 0.6500000000000004, 0.15000000000000002], "rotation": [-0.0, 0.0, -0.0], "scale": [0.03, 0.9, 0.03]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "picket_15", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "frame"}}, "material": "frame", "materialLayers": ["frame"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(46, 48, 51, 1.0)", "secondaryAlbedo": "rgba(46, 48, 51, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_picket_15_26.add(mesh_picket_15_26);
  meshes["picket_15"] = mesh_picket_15_26;
  colliders["picket_15"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["picket_15"] ??= [];
  destructionGroups["picket_15"].push(node_picket_15_26);

  const endpoint_picket_16_27 = makeAttachmentEndpoint(null);
  const node_picket_16_27 = new THREE.Group();
  node_picket_16_27.name = "Terrace railing picket__pivot";
  node_picket_16_27.scale.set(1, 1, 1);
  if (endpoint_picket_16_27) {
    node_picket_16_27.position.copy(endpoint_picket_16_27.start);
    node_picket_16_27.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_picket_16_27.position.set(1.95, 0.6500000000000004, 0.15000000000000002);
    node_picket_16_27.rotation.set(-0.0, 0.0, -0.0);
  }
  node_picket_16_27.userData.sculptComponent = {"id": "picket_16", "name": "Terrace railing picket", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "roof_slab", "attachment": null, "dimensions": {"width": 0.03, "height": 0.9, "depth": 0.03, "units": "m", "confidence": 0.8}, "transform": {"position": [1.95, 0.6500000000000004, 0.15000000000000002], "rotation": [-0.0, 0.0, -0.0], "scale": [0.03, 0.9, 0.03]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "picket_16", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "frame"}}, "material": "frame", "materialLayers": ["frame"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(46, 48, 51, 1.0)", "secondaryAlbedo": "rgba(46, 48, 51, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_picket_16_27.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "picket_16", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "frame"}};
  (nodes["roof_slab"] ?? root).add(node_picket_16_27);
  nodes["picket_16"] = node_picket_16_27;
  const mesh_picket_16_27Geometry = endpoint_picket_16_27
    ? new THREE.CylinderGeometry(endpoint_picket_16_27.endRadius, endpoint_picket_16_27.baseRadius, endpoint_picket_16_27.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_picket_16_27) {
    mesh_picket_16_27Geometry.scale(0.03, 0.9, 0.03);
  }
  const mesh_picket_16_27 = new THREE.Mesh(
    mesh_picket_16_27Geometry,
    materialMap["frame"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_picket_16_27.name = "Terrace railing picket";
  if (endpoint_picket_16_27) {
    mesh_picket_16_27.position.copy(endpoint_picket_16_27.midpoint);
    mesh_picket_16_27.quaternion.copy(endpoint_picket_16_27.quaternion);
  }
  mesh_picket_16_27.castShadow = options.castShadow ?? true;
  mesh_picket_16_27.receiveShadow = options.receiveShadow ?? true;
  mesh_picket_16_27.userData.sculptComponent = {"id": "picket_16", "name": "Terrace railing picket", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "roof_slab", "attachment": null, "dimensions": {"width": 0.03, "height": 0.9, "depth": 0.03, "units": "m", "confidence": 0.8}, "transform": {"position": [1.95, 0.6500000000000004, 0.15000000000000002], "rotation": [-0.0, 0.0, -0.0], "scale": [0.03, 0.9, 0.03]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "picket_16", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "frame"}}, "material": "frame", "materialLayers": ["frame"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(46, 48, 51, 1.0)", "secondaryAlbedo": "rgba(46, 48, 51, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_picket_16_27.add(mesh_picket_16_27);
  meshes["picket_16"] = mesh_picket_16_27;
  colliders["picket_16"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["picket_16"] ??= [];
  destructionGroups["picket_16"].push(node_picket_16_27);

  const attachment_umb_0_28 = {"parentId": "deck", "parentSocket": "deck-surface", "localStart": [-0.9, 1.775, 3.3], "localEnd": [-0.9, 2.225, 3.3], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.9, "endRadius": 0.02, "evidenceRefs": ["full-object"]};
  const endpoint_umb_0_28 = makeAttachmentEndpoint(attachment_umb_0_28);
  const node_umb_0_28 = new THREE.Group();
  node_umb_0_28.name = "Red patio umbrella canopy__pivot";
  node_umb_0_28.scale.set(1, 1, 1);
  if (endpoint_umb_0_28) {
    node_umb_0_28.position.copy(endpoint_umb_0_28.start);
    node_umb_0_28.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_umb_0_28.position.set(-0.9, 2.0, 3.3);
    node_umb_0_28.rotation.set(0.0, 0.0, 0.0);
  }
  node_umb_0_28.userData.sculptComponent = {"id": "umb_0", "name": "Red patio umbrella canopy", "level": "meso", "role": "body", "importance": 0.8, "confidence": 0.8, "primitive": "cone", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "deck", "attachment": {"parentId": "deck", "parentSocket": "deck-surface", "localStart": [-0.9, 1.775, 3.3], "localEnd": [-0.9, 2.225, 3.3], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.9, "endRadius": 0.02, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 1.8, "height": 0.45, "depth": 1.8, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.9, 2.0, 3.3], "rotation": [0, 0, 0], "scale": [1.8, 0.45, 1.8]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "umb_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "umbrella"}}, "material": "umbrella", "materialLayers": ["umbrella"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.005, "normalPattern": "woven canvas weave", "displacementPattern": "", "occlusionPattern": "fold occlusion", "edgeWearPattern": "frayed hem", "notes": "fabric surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(200, 53, 58, 1.0)", "secondaryAlbedo": "rgba(200, 53, 58, 1.0)", "materialClass": "fabric", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}, "uvContract": {"status": "unwrapped", "strategy": "generated procedural coordinates", "materialId": "umbrella"}, "materialRegions": [{"regionId": "umbrella", "materialId": "umbrella", "profileId": "fabric.woven-matte", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-trang-san-thuong\\/lab-i2t/nhatrang/material-evidence/09-umbrella.png", "bbox": {"x": 255, "y": 25, "width": 45, "height": 15}, "sourceWidth": 656, "sourceHeight": 599, "loaderWarnings": [], "coverage": 0.0017}}]};
  node_umb_0_28.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "umb_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "umbrella"}};
  (nodes["deck"] ?? root).add(node_umb_0_28);
  nodes["umb_0"] = node_umb_0_28;
  const mesh_umb_0_28Geometry = endpoint_umb_0_28
    ? new THREE.CylinderGeometry(endpoint_umb_0_28.endRadius, endpoint_umb_0_28.baseRadius, endpoint_umb_0_28.length, 16, 6)
    : new THREE.ConeGeometry(0.5, 1, 24, 1);
  if (!endpoint_umb_0_28) {
    mesh_umb_0_28Geometry.scale(1.8, 0.45, 1.8);
  }
  const mesh_umb_0_28 = new THREE.Mesh(
    mesh_umb_0_28Geometry,
    materialMap["umbrella"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_umb_0_28.name = "Red patio umbrella canopy";
  if (endpoint_umb_0_28) {
    mesh_umb_0_28.position.copy(endpoint_umb_0_28.midpoint);
    mesh_umb_0_28.quaternion.copy(endpoint_umb_0_28.quaternion);
  }
  mesh_umb_0_28.castShadow = options.castShadow ?? true;
  mesh_umb_0_28.receiveShadow = options.receiveShadow ?? true;
  mesh_umb_0_28.userData.sculptComponent = {"id": "umb_0", "name": "Red patio umbrella canopy", "level": "meso", "role": "body", "importance": 0.8, "confidence": 0.8, "primitive": "cone", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "deck", "attachment": {"parentId": "deck", "parentSocket": "deck-surface", "localStart": [-0.9, 1.775, 3.3], "localEnd": [-0.9, 2.225, 3.3], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.9, "endRadius": 0.02, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 1.8, "height": 0.45, "depth": 1.8, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.9, 2.0, 3.3], "rotation": [0, 0, 0], "scale": [1.8, 0.45, 1.8]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "umb_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "umbrella"}}, "material": "umbrella", "materialLayers": ["umbrella"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.005, "normalPattern": "woven canvas weave", "displacementPattern": "", "occlusionPattern": "fold occlusion", "edgeWearPattern": "frayed hem", "notes": "fabric surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(200, 53, 58, 1.0)", "secondaryAlbedo": "rgba(200, 53, 58, 1.0)", "materialClass": "fabric", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}, "uvContract": {"status": "unwrapped", "strategy": "generated procedural coordinates", "materialId": "umbrella"}, "materialRegions": [{"regionId": "umbrella", "materialId": "umbrella", "profileId": "fabric.woven-matte", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-trang-san-thuong\\/lab-i2t/nhatrang/material-evidence/09-umbrella.png", "bbox": {"x": 255, "y": 25, "width": 45, "height": 15}, "sourceWidth": 656, "sourceHeight": 599, "loaderWarnings": [], "coverage": 0.0017}}]};
  node_umb_0_28.add(mesh_umb_0_28);
  meshes["umb_0"] = mesh_umb_0_28;
  colliders["umb_0"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["umb_0"] ??= [];
  destructionGroups["umb_0"].push(node_umb_0_28);

  const attachment_pole_0_29 = {"parentId": "deck", "parentSocket": "deck-surface", "localStart": [-0.9, 0.0, 3.3], "localEnd": [-0.9, 2.0, 3.3], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.025, "endRadius": 0.025, "evidenceRefs": ["full-object"]};
  const endpoint_pole_0_29 = makeAttachmentEndpoint(attachment_pole_0_29);
  const node_pole_0_29 = new THREE.Group();
  node_pole_0_29.name = "Umbrella pole__pivot";
  node_pole_0_29.scale.set(1, 1, 1);
  if (endpoint_pole_0_29) {
    node_pole_0_29.position.copy(endpoint_pole_0_29.start);
    node_pole_0_29.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_pole_0_29.position.set(-0.9, 1.0, 3.3);
    node_pole_0_29.rotation.set(0.0, 0.0, 0.0);
  }
  node_pole_0_29.userData.sculptComponent = {"id": "pole_0", "name": "Umbrella pole", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "deck", "attachment": {"parentId": "deck", "parentSocket": "deck-surface", "localStart": [-0.9, 0.0, 3.3], "localEnd": [-0.9, 2.0, 3.3], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.025, "endRadius": 0.025, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.05, "height": 2.0, "depth": 0.05, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.9, 1.0, 3.3], "rotation": [0, 0, 0], "scale": [0.05, 2.0, 0.05]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "pole_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "frame"}}, "material": "frame", "materialLayers": ["frame"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(46, 48, 51, 1.0)", "secondaryAlbedo": "rgba(46, 48, 51, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_pole_0_29.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "pole_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "frame"}};
  (nodes["deck"] ?? root).add(node_pole_0_29);
  nodes["pole_0"] = node_pole_0_29;
  const mesh_pole_0_29Geometry = endpoint_pole_0_29
    ? new THREE.CylinderGeometry(endpoint_pole_0_29.endRadius, endpoint_pole_0_29.baseRadius, endpoint_pole_0_29.length, 16, 6)
    : new THREE.CylinderGeometry(0.5, 0.5, 1, 24, 8);
  if (!endpoint_pole_0_29) {
    mesh_pole_0_29Geometry.scale(0.05, 2.0, 0.05);
  }
  const mesh_pole_0_29 = new THREE.Mesh(
    mesh_pole_0_29Geometry,
    materialMap["frame"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_pole_0_29.name = "Umbrella pole";
  if (endpoint_pole_0_29) {
    mesh_pole_0_29.position.copy(endpoint_pole_0_29.midpoint);
    mesh_pole_0_29.quaternion.copy(endpoint_pole_0_29.quaternion);
  }
  mesh_pole_0_29.castShadow = options.castShadow ?? true;
  mesh_pole_0_29.receiveShadow = options.receiveShadow ?? true;
  mesh_pole_0_29.userData.sculptComponent = {"id": "pole_0", "name": "Umbrella pole", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "deck", "attachment": {"parentId": "deck", "parentSocket": "deck-surface", "localStart": [-0.9, 0.0, 3.3], "localEnd": [-0.9, 2.0, 3.3], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.025, "endRadius": 0.025, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.05, "height": 2.0, "depth": 0.05, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.9, 1.0, 3.3], "rotation": [0, 0, 0], "scale": [0.05, 2.0, 0.05]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "pole_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "frame"}}, "material": "frame", "materialLayers": ["frame"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(46, 48, 51, 1.0)", "secondaryAlbedo": "rgba(46, 48, 51, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_pole_0_29.add(mesh_pole_0_29);
  meshes["pole_0"] = mesh_pole_0_29;
  colliders["pole_0"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["pole_0"] ??= [];
  destructionGroups["pole_0"].push(node_pole_0_29);

  const attachment_rtable_0_30 = {"parentId": "deck", "parentSocket": "deck-surface", "localStart": [-0.9, 0.725, 3.3], "localEnd": [-0.9, 0.775, 3.3], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.4, "endRadius": 0.4, "evidenceRefs": ["full-object"]};
  const endpoint_rtable_0_30 = makeAttachmentEndpoint(attachment_rtable_0_30);
  const node_rtable_0_30 = new THREE.Group();
  node_rtable_0_30.name = "Round terrace table__pivot";
  node_rtable_0_30.scale.set(1, 1, 1);
  if (endpoint_rtable_0_30) {
    node_rtable_0_30.position.copy(endpoint_rtable_0_30.start);
    node_rtable_0_30.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_rtable_0_30.position.set(-0.9, 0.75, 3.3);
    node_rtable_0_30.rotation.set(0.0, 0.0, 0.0);
  }
  node_rtable_0_30.userData.sculptComponent = {"id": "rtable_0", "name": "Round terrace table", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "deck", "attachment": {"parentId": "deck", "parentSocket": "deck-surface", "localStart": [-0.9, 0.725, 3.3], "localEnd": [-0.9, 0.775, 3.3], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.4, "endRadius": 0.4, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.8, "height": 0.05, "depth": 0.8, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.9, 0.75, 3.3], "rotation": [0, 0, 0], "scale": [0.8, 0.05, 0.8]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "rtable_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wood"}}, "material": "wood", "materialLayers": ["wood"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "f-rtable_0", "kind": "contour", "description": "round terrace table outline"}], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(176, 122, 68, 1.0)", "secondaryAlbedo": "rgba(176, 122, 68, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_rtable_0_30.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "rtable_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wood"}};
  (nodes["deck"] ?? root).add(node_rtable_0_30);
  nodes["rtable_0"] = node_rtable_0_30;
  const mesh_rtable_0_30Geometry = endpoint_rtable_0_30
    ? new THREE.CylinderGeometry(endpoint_rtable_0_30.endRadius, endpoint_rtable_0_30.baseRadius, endpoint_rtable_0_30.length, 16, 6)
    : new THREE.CylinderGeometry(0.5, 0.5, 1, 24, 8);
  if (!endpoint_rtable_0_30) {
    mesh_rtable_0_30Geometry.scale(0.8, 0.05, 0.8);
  }
  const mesh_rtable_0_30 = new THREE.Mesh(
    mesh_rtable_0_30Geometry,
    materialMap["wood"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_rtable_0_30.name = "Round terrace table";
  if (endpoint_rtable_0_30) {
    mesh_rtable_0_30.position.copy(endpoint_rtable_0_30.midpoint);
    mesh_rtable_0_30.quaternion.copy(endpoint_rtable_0_30.quaternion);
  }
  mesh_rtable_0_30.castShadow = options.castShadow ?? true;
  mesh_rtable_0_30.receiveShadow = options.receiveShadow ?? true;
  mesh_rtable_0_30.userData.sculptComponent = {"id": "rtable_0", "name": "Round terrace table", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "deck", "attachment": {"parentId": "deck", "parentSocket": "deck-surface", "localStart": [-0.9, 0.725, 3.3], "localEnd": [-0.9, 0.775, 3.3], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.4, "endRadius": 0.4, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.8, "height": 0.05, "depth": 0.8, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.9, 0.75, 3.3], "rotation": [0, 0, 0], "scale": [0.8, 0.05, 0.8]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "rtable_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wood"}}, "material": "wood", "materialLayers": ["wood"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "f-rtable_0", "kind": "contour", "description": "round terrace table outline"}], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(176, 122, 68, 1.0)", "secondaryAlbedo": "rgba(176, 122, 68, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_rtable_0_30.add(mesh_rtable_0_30);
  meshes["rtable_0"] = mesh_rtable_0_30;
  colliders["rtable_0"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["rtable_0"] ??= [];
  destructionGroups["rtable_0"].push(node_rtable_0_30);

  const endpoint_rchair_0_0_31 = makeAttachmentEndpoint(null);
  const node_rchair_0_0_31 = new THREE.Group();
  node_rchair_0_0_31.name = "Terrace chair__pivot";
  node_rchair_0_0_31.scale.set(1, 1, 1);
  if (endpoint_rchair_0_0_31) {
    node_rchair_0_0_31.position.copy(endpoint_rchair_0_0_31.start);
    node_rchair_0_0_31.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_rchair_0_0_31.position.set(-1.5, 0.39999999999999947, 3.3);
    node_rchair_0_0_31.rotation.set(-0.0, 0.0, -0.0);
  }
  node_rchair_0_0_31.userData.sculptComponent = {"id": "rchair_0_0", "name": "Terrace chair", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "deck", "attachment": null, "dimensions": {"width": 0.4, "height": 0.8, "depth": 0.4, "units": "m", "confidence": 0.8}, "transform": {"position": [-1.5, 0.39999999999999947, 3.3], "rotation": [-0.0, 0.0, -0.0], "scale": [0.4, 0.8, 0.4]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "rchair_0_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wood"}}, "material": "wood", "materialLayers": ["wood"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "f-rchair_0_0", "kind": "contour", "description": "terrace chair outline"}], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(176, 122, 68, 1.0)", "secondaryAlbedo": "rgba(176, 122, 68, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_rchair_0_0_31.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "rchair_0_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wood"}};
  (nodes["deck"] ?? root).add(node_rchair_0_0_31);
  nodes["rchair_0_0"] = node_rchair_0_0_31;
  const mesh_rchair_0_0_31Geometry = endpoint_rchair_0_0_31
    ? new THREE.CylinderGeometry(endpoint_rchair_0_0_31.endRadius, endpoint_rchair_0_0_31.baseRadius, endpoint_rchair_0_0_31.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_rchair_0_0_31) {
    mesh_rchair_0_0_31Geometry.scale(0.4, 0.8, 0.4);
  }
  const mesh_rchair_0_0_31 = new THREE.Mesh(
    mesh_rchair_0_0_31Geometry,
    materialMap["wood"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_rchair_0_0_31.name = "Terrace chair";
  if (endpoint_rchair_0_0_31) {
    mesh_rchair_0_0_31.position.copy(endpoint_rchair_0_0_31.midpoint);
    mesh_rchair_0_0_31.quaternion.copy(endpoint_rchair_0_0_31.quaternion);
  }
  mesh_rchair_0_0_31.castShadow = options.castShadow ?? true;
  mesh_rchair_0_0_31.receiveShadow = options.receiveShadow ?? true;
  mesh_rchair_0_0_31.userData.sculptComponent = {"id": "rchair_0_0", "name": "Terrace chair", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "deck", "attachment": null, "dimensions": {"width": 0.4, "height": 0.8, "depth": 0.4, "units": "m", "confidence": 0.8}, "transform": {"position": [-1.5, 0.39999999999999947, 3.3], "rotation": [-0.0, 0.0, -0.0], "scale": [0.4, 0.8, 0.4]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "rchair_0_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wood"}}, "material": "wood", "materialLayers": ["wood"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "f-rchair_0_0", "kind": "contour", "description": "terrace chair outline"}], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(176, 122, 68, 1.0)", "secondaryAlbedo": "rgba(176, 122, 68, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_rchair_0_0_31.add(mesh_rchair_0_0_31);
  meshes["rchair_0_0"] = mesh_rchair_0_0_31;
  colliders["rchair_0_0"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["rchair_0_0"] ??= [];
  destructionGroups["rchair_0_0"].push(node_rchair_0_0_31);

  const endpoint_rchair_0_1_32 = makeAttachmentEndpoint(null);
  const node_rchair_0_1_32 = new THREE.Group();
  node_rchair_0_1_32.name = "Terrace chair__pivot";
  node_rchair_0_1_32.scale.set(1, 1, 1);
  if (endpoint_rchair_0_1_32) {
    node_rchair_0_1_32.position.copy(endpoint_rchair_0_1_32.start);
    node_rchair_0_1_32.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_rchair_0_1_32.position.set(-0.30000000000000004, 0.39999999999999947, 3.3);
    node_rchair_0_1_32.rotation.set(-0.0, 0.0, -0.0);
  }
  node_rchair_0_1_32.userData.sculptComponent = {"id": "rchair_0_1", "name": "Terrace chair", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "deck", "attachment": null, "dimensions": {"width": 0.4, "height": 0.8, "depth": 0.4, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.30000000000000004, 0.39999999999999947, 3.3], "rotation": [-0.0, 0.0, -0.0], "scale": [0.4, 0.8, 0.4]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "rchair_0_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wood"}}, "material": "wood", "materialLayers": ["wood"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(176, 122, 68, 1.0)", "secondaryAlbedo": "rgba(176, 122, 68, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_rchair_0_1_32.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "rchair_0_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wood"}};
  (nodes["deck"] ?? root).add(node_rchair_0_1_32);
  nodes["rchair_0_1"] = node_rchair_0_1_32;
  const mesh_rchair_0_1_32Geometry = endpoint_rchair_0_1_32
    ? new THREE.CylinderGeometry(endpoint_rchair_0_1_32.endRadius, endpoint_rchair_0_1_32.baseRadius, endpoint_rchair_0_1_32.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_rchair_0_1_32) {
    mesh_rchair_0_1_32Geometry.scale(0.4, 0.8, 0.4);
  }
  const mesh_rchair_0_1_32 = new THREE.Mesh(
    mesh_rchair_0_1_32Geometry,
    materialMap["wood"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_rchair_0_1_32.name = "Terrace chair";
  if (endpoint_rchair_0_1_32) {
    mesh_rchair_0_1_32.position.copy(endpoint_rchair_0_1_32.midpoint);
    mesh_rchair_0_1_32.quaternion.copy(endpoint_rchair_0_1_32.quaternion);
  }
  mesh_rchair_0_1_32.castShadow = options.castShadow ?? true;
  mesh_rchair_0_1_32.receiveShadow = options.receiveShadow ?? true;
  mesh_rchair_0_1_32.userData.sculptComponent = {"id": "rchair_0_1", "name": "Terrace chair", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "deck", "attachment": null, "dimensions": {"width": 0.4, "height": 0.8, "depth": 0.4, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.30000000000000004, 0.39999999999999947, 3.3], "rotation": [-0.0, 0.0, -0.0], "scale": [0.4, 0.8, 0.4]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "rchair_0_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wood"}}, "material": "wood", "materialLayers": ["wood"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(176, 122, 68, 1.0)", "secondaryAlbedo": "rgba(176, 122, 68, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_rchair_0_1_32.add(mesh_rchair_0_1_32);
  meshes["rchair_0_1"] = mesh_rchair_0_1_32;
  colliders["rchair_0_1"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["rchair_0_1"] ??= [];
  destructionGroups["rchair_0_1"].push(node_rchair_0_1_32);

  const attachment_umb_1_33 = {"parentId": "deck", "parentSocket": "deck-surface", "localStart": [1.0, 1.775, 1.0], "localEnd": [1.0, 2.225, 1.0], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.9, "endRadius": 0.02, "evidenceRefs": ["full-object"]};
  const endpoint_umb_1_33 = makeAttachmentEndpoint(attachment_umb_1_33);
  const node_umb_1_33 = new THREE.Group();
  node_umb_1_33.name = "Red patio umbrella canopy__pivot";
  node_umb_1_33.scale.set(1, 1, 1);
  if (endpoint_umb_1_33) {
    node_umb_1_33.position.copy(endpoint_umb_1_33.start);
    node_umb_1_33.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_umb_1_33.position.set(1.0, 2.0, 1.0);
    node_umb_1_33.rotation.set(0.0, 0.0, 0.0);
  }
  node_umb_1_33.userData.sculptComponent = {"id": "umb_1", "name": "Red patio umbrella canopy", "level": "meso", "role": "body", "importance": 0.8, "confidence": 0.8, "primitive": "cone", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "deck", "attachment": {"parentId": "deck", "parentSocket": "deck-surface", "localStart": [1.0, 1.775, 1.0], "localEnd": [1.0, 2.225, 1.0], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.9, "endRadius": 0.02, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 1.8, "height": 0.45, "depth": 1.8, "units": "m", "confidence": 0.8}, "transform": {"position": [1.0, 2.0, 1.0], "rotation": [0, 0, 0], "scale": [1.8, 0.45, 1.8]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "umb_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "umbrella"}}, "material": "umbrella", "materialLayers": ["umbrella"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.005, "normalPattern": "woven canvas weave", "displacementPattern": "", "occlusionPattern": "fold occlusion", "edgeWearPattern": "frayed hem", "notes": "fabric surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(200, 53, 58, 1.0)", "secondaryAlbedo": "rgba(200, 53, 58, 1.0)", "materialClass": "fabric", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_umb_1_33.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "umb_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "umbrella"}};
  (nodes["deck"] ?? root).add(node_umb_1_33);
  nodes["umb_1"] = node_umb_1_33;
  const mesh_umb_1_33Geometry = endpoint_umb_1_33
    ? new THREE.CylinderGeometry(endpoint_umb_1_33.endRadius, endpoint_umb_1_33.baseRadius, endpoint_umb_1_33.length, 16, 6)
    : new THREE.ConeGeometry(0.5, 1, 24, 1);
  if (!endpoint_umb_1_33) {
    mesh_umb_1_33Geometry.scale(1.8, 0.45, 1.8);
  }
  const mesh_umb_1_33 = new THREE.Mesh(
    mesh_umb_1_33Geometry,
    materialMap["umbrella"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_umb_1_33.name = "Red patio umbrella canopy";
  if (endpoint_umb_1_33) {
    mesh_umb_1_33.position.copy(endpoint_umb_1_33.midpoint);
    mesh_umb_1_33.quaternion.copy(endpoint_umb_1_33.quaternion);
  }
  mesh_umb_1_33.castShadow = options.castShadow ?? true;
  mesh_umb_1_33.receiveShadow = options.receiveShadow ?? true;
  mesh_umb_1_33.userData.sculptComponent = {"id": "umb_1", "name": "Red patio umbrella canopy", "level": "meso", "role": "body", "importance": 0.8, "confidence": 0.8, "primitive": "cone", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "deck", "attachment": {"parentId": "deck", "parentSocket": "deck-surface", "localStart": [1.0, 1.775, 1.0], "localEnd": [1.0, 2.225, 1.0], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.9, "endRadius": 0.02, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 1.8, "height": 0.45, "depth": 1.8, "units": "m", "confidence": 0.8}, "transform": {"position": [1.0, 2.0, 1.0], "rotation": [0, 0, 0], "scale": [1.8, 0.45, 1.8]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "umb_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "umbrella"}}, "material": "umbrella", "materialLayers": ["umbrella"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.005, "normalPattern": "woven canvas weave", "displacementPattern": "", "occlusionPattern": "fold occlusion", "edgeWearPattern": "frayed hem", "notes": "fabric surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(200, 53, 58, 1.0)", "secondaryAlbedo": "rgba(200, 53, 58, 1.0)", "materialClass": "fabric", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_umb_1_33.add(mesh_umb_1_33);
  meshes["umb_1"] = mesh_umb_1_33;
  colliders["umb_1"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["umb_1"] ??= [];
  destructionGroups["umb_1"].push(node_umb_1_33);

  const attachment_pole_1_34 = {"parentId": "deck", "parentSocket": "deck-surface", "localStart": [1.0, 0.0, 1.0], "localEnd": [1.0, 2.0, 1.0], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.025, "endRadius": 0.025, "evidenceRefs": ["full-object"]};
  const endpoint_pole_1_34 = makeAttachmentEndpoint(attachment_pole_1_34);
  const node_pole_1_34 = new THREE.Group();
  node_pole_1_34.name = "Umbrella pole__pivot";
  node_pole_1_34.scale.set(1, 1, 1);
  if (endpoint_pole_1_34) {
    node_pole_1_34.position.copy(endpoint_pole_1_34.start);
    node_pole_1_34.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_pole_1_34.position.set(1.0, 1.0, 1.0);
    node_pole_1_34.rotation.set(0.0, 0.0, 0.0);
  }
  node_pole_1_34.userData.sculptComponent = {"id": "pole_1", "name": "Umbrella pole", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "deck", "attachment": {"parentId": "deck", "parentSocket": "deck-surface", "localStart": [1.0, 0.0, 1.0], "localEnd": [1.0, 2.0, 1.0], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.025, "endRadius": 0.025, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.05, "height": 2.0, "depth": 0.05, "units": "m", "confidence": 0.8}, "transform": {"position": [1.0, 1.0, 1.0], "rotation": [0, 0, 0], "scale": [0.05, 2.0, 0.05]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "pole_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "frame"}}, "material": "frame", "materialLayers": ["frame"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(46, 48, 51, 1.0)", "secondaryAlbedo": "rgba(46, 48, 51, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_pole_1_34.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "pole_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "frame"}};
  (nodes["deck"] ?? root).add(node_pole_1_34);
  nodes["pole_1"] = node_pole_1_34;
  const mesh_pole_1_34Geometry = endpoint_pole_1_34
    ? new THREE.CylinderGeometry(endpoint_pole_1_34.endRadius, endpoint_pole_1_34.baseRadius, endpoint_pole_1_34.length, 16, 6)
    : new THREE.CylinderGeometry(0.5, 0.5, 1, 24, 8);
  if (!endpoint_pole_1_34) {
    mesh_pole_1_34Geometry.scale(0.05, 2.0, 0.05);
  }
  const mesh_pole_1_34 = new THREE.Mesh(
    mesh_pole_1_34Geometry,
    materialMap["frame"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_pole_1_34.name = "Umbrella pole";
  if (endpoint_pole_1_34) {
    mesh_pole_1_34.position.copy(endpoint_pole_1_34.midpoint);
    mesh_pole_1_34.quaternion.copy(endpoint_pole_1_34.quaternion);
  }
  mesh_pole_1_34.castShadow = options.castShadow ?? true;
  mesh_pole_1_34.receiveShadow = options.receiveShadow ?? true;
  mesh_pole_1_34.userData.sculptComponent = {"id": "pole_1", "name": "Umbrella pole", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "deck", "attachment": {"parentId": "deck", "parentSocket": "deck-surface", "localStart": [1.0, 0.0, 1.0], "localEnd": [1.0, 2.0, 1.0], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.025, "endRadius": 0.025, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.05, "height": 2.0, "depth": 0.05, "units": "m", "confidence": 0.8}, "transform": {"position": [1.0, 1.0, 1.0], "rotation": [0, 0, 0], "scale": [0.05, 2.0, 0.05]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "pole_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "frame"}}, "material": "frame", "materialLayers": ["frame"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(46, 48, 51, 1.0)", "secondaryAlbedo": "rgba(46, 48, 51, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_pole_1_34.add(mesh_pole_1_34);
  meshes["pole_1"] = mesh_pole_1_34;
  colliders["pole_1"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["pole_1"] ??= [];
  destructionGroups["pole_1"].push(node_pole_1_34);

  const attachment_rtable_1_35 = {"parentId": "deck", "parentSocket": "deck-surface", "localStart": [1.0, 0.725, 1.0], "localEnd": [1.0, 0.775, 1.0], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.4, "endRadius": 0.4, "evidenceRefs": ["full-object"]};
  const endpoint_rtable_1_35 = makeAttachmentEndpoint(attachment_rtable_1_35);
  const node_rtable_1_35 = new THREE.Group();
  node_rtable_1_35.name = "Round terrace table__pivot";
  node_rtable_1_35.scale.set(1, 1, 1);
  if (endpoint_rtable_1_35) {
    node_rtable_1_35.position.copy(endpoint_rtable_1_35.start);
    node_rtable_1_35.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_rtable_1_35.position.set(1.0, 0.75, 1.0);
    node_rtable_1_35.rotation.set(0.0, 0.0, 0.0);
  }
  node_rtable_1_35.userData.sculptComponent = {"id": "rtable_1", "name": "Round terrace table", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "deck", "attachment": {"parentId": "deck", "parentSocket": "deck-surface", "localStart": [1.0, 0.725, 1.0], "localEnd": [1.0, 0.775, 1.0], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.4, "endRadius": 0.4, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.8, "height": 0.05, "depth": 0.8, "units": "m", "confidence": 0.8}, "transform": {"position": [1.0, 0.75, 1.0], "rotation": [0, 0, 0], "scale": [0.8, 0.05, 0.8]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "rtable_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wood"}}, "material": "wood", "materialLayers": ["wood"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(176, 122, 68, 1.0)", "secondaryAlbedo": "rgba(176, 122, 68, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_rtable_1_35.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "rtable_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wood"}};
  (nodes["deck"] ?? root).add(node_rtable_1_35);
  nodes["rtable_1"] = node_rtable_1_35;
  const mesh_rtable_1_35Geometry = endpoint_rtable_1_35
    ? new THREE.CylinderGeometry(endpoint_rtable_1_35.endRadius, endpoint_rtable_1_35.baseRadius, endpoint_rtable_1_35.length, 16, 6)
    : new THREE.CylinderGeometry(0.5, 0.5, 1, 24, 8);
  if (!endpoint_rtable_1_35) {
    mesh_rtable_1_35Geometry.scale(0.8, 0.05, 0.8);
  }
  const mesh_rtable_1_35 = new THREE.Mesh(
    mesh_rtable_1_35Geometry,
    materialMap["wood"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_rtable_1_35.name = "Round terrace table";
  if (endpoint_rtable_1_35) {
    mesh_rtable_1_35.position.copy(endpoint_rtable_1_35.midpoint);
    mesh_rtable_1_35.quaternion.copy(endpoint_rtable_1_35.quaternion);
  }
  mesh_rtable_1_35.castShadow = options.castShadow ?? true;
  mesh_rtable_1_35.receiveShadow = options.receiveShadow ?? true;
  mesh_rtable_1_35.userData.sculptComponent = {"id": "rtable_1", "name": "Round terrace table", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "deck", "attachment": {"parentId": "deck", "parentSocket": "deck-surface", "localStart": [1.0, 0.725, 1.0], "localEnd": [1.0, 0.775, 1.0], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.4, "endRadius": 0.4, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.8, "height": 0.05, "depth": 0.8, "units": "m", "confidence": 0.8}, "transform": {"position": [1.0, 0.75, 1.0], "rotation": [0, 0, 0], "scale": [0.8, 0.05, 0.8]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "rtable_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wood"}}, "material": "wood", "materialLayers": ["wood"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(176, 122, 68, 1.0)", "secondaryAlbedo": "rgba(176, 122, 68, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_rtable_1_35.add(mesh_rtable_1_35);
  meshes["rtable_1"] = mesh_rtable_1_35;
  colliders["rtable_1"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["rtable_1"] ??= [];
  destructionGroups["rtable_1"].push(node_rtable_1_35);

  const endpoint_rchair_1_0_36 = makeAttachmentEndpoint(null);
  const node_rchair_1_0_36 = new THREE.Group();
  node_rchair_1_0_36.name = "Terrace chair__pivot";
  node_rchair_1_0_36.scale.set(1, 1, 1);
  if (endpoint_rchair_1_0_36) {
    node_rchair_1_0_36.position.copy(endpoint_rchair_1_0_36.start);
    node_rchair_1_0_36.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_rchair_1_0_36.position.set(0.4, 0.39999999999999947, 1.0);
    node_rchair_1_0_36.rotation.set(-0.0, 0.0, -0.0);
  }
  node_rchair_1_0_36.userData.sculptComponent = {"id": "rchair_1_0", "name": "Terrace chair", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "deck", "attachment": null, "dimensions": {"width": 0.4, "height": 0.8, "depth": 0.4, "units": "m", "confidence": 0.8}, "transform": {"position": [0.4, 0.39999999999999947, 1.0], "rotation": [-0.0, 0.0, -0.0], "scale": [0.4, 0.8, 0.4]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "rchair_1_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wood"}}, "material": "wood", "materialLayers": ["wood"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(176, 122, 68, 1.0)", "secondaryAlbedo": "rgba(176, 122, 68, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_rchair_1_0_36.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "rchair_1_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wood"}};
  (nodes["deck"] ?? root).add(node_rchair_1_0_36);
  nodes["rchair_1_0"] = node_rchair_1_0_36;
  const mesh_rchair_1_0_36Geometry = endpoint_rchair_1_0_36
    ? new THREE.CylinderGeometry(endpoint_rchair_1_0_36.endRadius, endpoint_rchair_1_0_36.baseRadius, endpoint_rchair_1_0_36.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_rchair_1_0_36) {
    mesh_rchair_1_0_36Geometry.scale(0.4, 0.8, 0.4);
  }
  const mesh_rchair_1_0_36 = new THREE.Mesh(
    mesh_rchair_1_0_36Geometry,
    materialMap["wood"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_rchair_1_0_36.name = "Terrace chair";
  if (endpoint_rchair_1_0_36) {
    mesh_rchair_1_0_36.position.copy(endpoint_rchair_1_0_36.midpoint);
    mesh_rchair_1_0_36.quaternion.copy(endpoint_rchair_1_0_36.quaternion);
  }
  mesh_rchair_1_0_36.castShadow = options.castShadow ?? true;
  mesh_rchair_1_0_36.receiveShadow = options.receiveShadow ?? true;
  mesh_rchair_1_0_36.userData.sculptComponent = {"id": "rchair_1_0", "name": "Terrace chair", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "deck", "attachment": null, "dimensions": {"width": 0.4, "height": 0.8, "depth": 0.4, "units": "m", "confidence": 0.8}, "transform": {"position": [0.4, 0.39999999999999947, 1.0], "rotation": [-0.0, 0.0, -0.0], "scale": [0.4, 0.8, 0.4]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "rchair_1_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wood"}}, "material": "wood", "materialLayers": ["wood"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(176, 122, 68, 1.0)", "secondaryAlbedo": "rgba(176, 122, 68, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_rchair_1_0_36.add(mesh_rchair_1_0_36);
  meshes["rchair_1_0"] = mesh_rchair_1_0_36;
  colliders["rchair_1_0"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["rchair_1_0"] ??= [];
  destructionGroups["rchair_1_0"].push(node_rchair_1_0_36);

  const endpoint_rchair_1_1_37 = makeAttachmentEndpoint(null);
  const node_rchair_1_1_37 = new THREE.Group();
  node_rchair_1_1_37.name = "Terrace chair__pivot";
  node_rchair_1_1_37.scale.set(1, 1, 1);
  if (endpoint_rchair_1_1_37) {
    node_rchair_1_1_37.position.copy(endpoint_rchair_1_1_37.start);
    node_rchair_1_1_37.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_rchair_1_1_37.position.set(1.6, 0.39999999999999947, 1.0);
    node_rchair_1_1_37.rotation.set(-0.0, 0.0, -0.0);
  }
  node_rchair_1_1_37.userData.sculptComponent = {"id": "rchair_1_1", "name": "Terrace chair", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "deck", "attachment": null, "dimensions": {"width": 0.4, "height": 0.8, "depth": 0.4, "units": "m", "confidence": 0.8}, "transform": {"position": [1.6, 0.39999999999999947, 1.0], "rotation": [-0.0, 0.0, -0.0], "scale": [0.4, 0.8, 0.4]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "rchair_1_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wood"}}, "material": "wood", "materialLayers": ["wood"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(176, 122, 68, 1.0)", "secondaryAlbedo": "rgba(176, 122, 68, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_rchair_1_1_37.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "rchair_1_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wood"}};
  (nodes["deck"] ?? root).add(node_rchair_1_1_37);
  nodes["rchair_1_1"] = node_rchair_1_1_37;
  const mesh_rchair_1_1_37Geometry = endpoint_rchair_1_1_37
    ? new THREE.CylinderGeometry(endpoint_rchair_1_1_37.endRadius, endpoint_rchair_1_1_37.baseRadius, endpoint_rchair_1_1_37.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_rchair_1_1_37) {
    mesh_rchair_1_1_37Geometry.scale(0.4, 0.8, 0.4);
  }
  const mesh_rchair_1_1_37 = new THREE.Mesh(
    mesh_rchair_1_1_37Geometry,
    materialMap["wood"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_rchair_1_1_37.name = "Terrace chair";
  if (endpoint_rchair_1_1_37) {
    mesh_rchair_1_1_37.position.copy(endpoint_rchair_1_1_37.midpoint);
    mesh_rchair_1_1_37.quaternion.copy(endpoint_rchair_1_1_37.quaternion);
  }
  mesh_rchair_1_1_37.castShadow = options.castShadow ?? true;
  mesh_rchair_1_1_37.receiveShadow = options.receiveShadow ?? true;
  mesh_rchair_1_1_37.userData.sculptComponent = {"id": "rchair_1_1", "name": "Terrace chair", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "deck", "attachment": null, "dimensions": {"width": 0.4, "height": 0.8, "depth": 0.4, "units": "m", "confidence": 0.8}, "transform": {"position": [1.6, 0.39999999999999947, 1.0], "rotation": [-0.0, 0.0, -0.0], "scale": [0.4, 0.8, 0.4]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "rchair_1_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wood"}}, "material": "wood", "materialLayers": ["wood"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(176, 122, 68, 1.0)", "secondaryAlbedo": "rgba(176, 122, 68, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_rchair_1_1_37.add(mesh_rchair_1_1_37);
  meshes["rchair_1_1"] = mesh_rchair_1_1_37;
  colliders["rchair_1_1"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["rchair_1_1"] ??= [];
  destructionGroups["rchair_1_1"].push(node_rchair_1_1_37);

  const attachment_rpot_0_38 = {"parentId": "deck", "parentSocket": "deck-surface", "localStart": [-1.8, 0.04999999999999999, 4.3], "localEnd": [-1.8, 0.45, 4.3], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.2, "endRadius": 0.2, "evidenceRefs": ["full-object"]};
  const endpoint_rpot_0_38 = makeAttachmentEndpoint(attachment_rpot_0_38);
  const node_rpot_0_38 = new THREE.Group();
  node_rpot_0_38.name = "Terrace planter__pivot";
  node_rpot_0_38.scale.set(1, 1, 1);
  if (endpoint_rpot_0_38) {
    node_rpot_0_38.position.copy(endpoint_rpot_0_38.start);
    node_rpot_0_38.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_rpot_0_38.position.set(-1.8, 0.25, 4.3);
    node_rpot_0_38.rotation.set(0.0, 0.0, 0.0);
  }
  node_rpot_0_38.userData.sculptComponent = {"id": "rpot_0", "name": "Terrace planter", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "deck", "attachment": {"parentId": "deck", "parentSocket": "deck-surface", "localStart": [-1.8, 0.04999999999999999, 4.3], "localEnd": [-1.8, 0.45, 4.3], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.2, "endRadius": 0.2, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.4, "height": 0.4, "depth": 0.4, "units": "m", "confidence": 0.8}, "transform": {"position": [-1.8, 0.25, 4.3], "rotation": [0, 0, 0], "scale": [0.4, 0.4, 0.4]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "rpot_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "pot"}}, "material": "pot", "materialLayers": ["pot"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "f-rpot_0", "kind": "contour", "description": "terrace planter outline"}], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.01, "normalPattern": "glazed tile with grout grooves", "displacementPattern": "", "occlusionPattern": "grout-line occlusion", "edgeWearPattern": "worn tile edges", "notes": "ceramic surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(232, 224, 204, 1.0)", "secondaryAlbedo": "rgba(232, 224, 204, 1.0)", "materialClass": "ceramic", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_rpot_0_38.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "rpot_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "pot"}};
  (nodes["deck"] ?? root).add(node_rpot_0_38);
  nodes["rpot_0"] = node_rpot_0_38;
  const mesh_rpot_0_38Geometry = endpoint_rpot_0_38
    ? new THREE.CylinderGeometry(endpoint_rpot_0_38.endRadius, endpoint_rpot_0_38.baseRadius, endpoint_rpot_0_38.length, 16, 6)
    : new THREE.CylinderGeometry(0.5, 0.5, 1, 24, 8);
  if (!endpoint_rpot_0_38) {
    mesh_rpot_0_38Geometry.scale(0.4, 0.4, 0.4);
  }
  const mesh_rpot_0_38 = new THREE.Mesh(
    mesh_rpot_0_38Geometry,
    materialMap["pot"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_rpot_0_38.name = "Terrace planter";
  if (endpoint_rpot_0_38) {
    mesh_rpot_0_38.position.copy(endpoint_rpot_0_38.midpoint);
    mesh_rpot_0_38.quaternion.copy(endpoint_rpot_0_38.quaternion);
  }
  mesh_rpot_0_38.castShadow = options.castShadow ?? true;
  mesh_rpot_0_38.receiveShadow = options.receiveShadow ?? true;
  mesh_rpot_0_38.userData.sculptComponent = {"id": "rpot_0", "name": "Terrace planter", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "deck", "attachment": {"parentId": "deck", "parentSocket": "deck-surface", "localStart": [-1.8, 0.04999999999999999, 4.3], "localEnd": [-1.8, 0.45, 4.3], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.2, "endRadius": 0.2, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.4, "height": 0.4, "depth": 0.4, "units": "m", "confidence": 0.8}, "transform": {"position": [-1.8, 0.25, 4.3], "rotation": [0, 0, 0], "scale": [0.4, 0.4, 0.4]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "rpot_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "pot"}}, "material": "pot", "materialLayers": ["pot"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "f-rpot_0", "kind": "contour", "description": "terrace planter outline"}], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.01, "normalPattern": "glazed tile with grout grooves", "displacementPattern": "", "occlusionPattern": "grout-line occlusion", "edgeWearPattern": "worn tile edges", "notes": "ceramic surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(232, 224, 204, 1.0)", "secondaryAlbedo": "rgba(232, 224, 204, 1.0)", "materialClass": "ceramic", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_rpot_0_38.add(mesh_rpot_0_38);
  meshes["rpot_0"] = mesh_rpot_0_38;
  colliders["rpot_0"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["rpot_0"] ??= [];
  destructionGroups["rpot_0"].push(node_rpot_0_38);

  const endpoint_rplant_0_39 = makeAttachmentEndpoint(null);
  const node_rplant_0_39 = new THREE.Group();
  node_rplant_0_39.name = "Terrace plant__pivot";
  node_rplant_0_39.scale.set(1, 1, 1);
  if (endpoint_rplant_0_39) {
    node_rplant_0_39.position.copy(endpoint_rplant_0_39.start);
    node_rplant_0_39.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_rplant_0_39.position.set(-1.8, 0.9000000000000004, 4.3);
    node_rplant_0_39.rotation.set(-0.0, 0.0, -0.0);
  }
  node_rplant_0_39.userData.sculptComponent = {"id": "rplant_0", "name": "Terrace plant", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "sphere", "topologyClass": "continuous-sculpt", "topologyRationale": "foliage clump", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "deck", "attachment": null, "dimensions": {"width": 0.9, "height": 1.0, "depth": 0.7, "units": "m", "confidence": 0.8}, "transform": {"position": [-1.8, 0.9000000000000004, 4.3], "rotation": [-0.0, 0.0, -0.0], "scale": [0.9, 1.0, 0.7]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "rplant_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "leaf"}}, "material": "leaf", "materialLayers": ["leaf"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.005, "normalPattern": "woven canvas weave", "displacementPattern": "", "occlusionPattern": "fold occlusion", "edgeWearPattern": "frayed hem", "notes": "fabric surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(90, 154, 58, 1.0)", "secondaryAlbedo": "rgba(90, 154, 58, 1.0)", "materialClass": "fabric", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_rplant_0_39.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "rplant_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "leaf"}};
  (nodes["deck"] ?? root).add(node_rplant_0_39);
  nodes["rplant_0"] = node_rplant_0_39;
  const mesh_rplant_0_39Geometry = endpoint_rplant_0_39
    ? new THREE.CylinderGeometry(endpoint_rplant_0_39.endRadius, endpoint_rplant_0_39.baseRadius, endpoint_rplant_0_39.length, 16, 6)
    : new THREE.SphereGeometry(0.5, 32, 20);
  if (!endpoint_rplant_0_39) {
    mesh_rplant_0_39Geometry.scale(0.9, 1.0, 0.7);
  }
  const mesh_rplant_0_39 = new THREE.Mesh(
    mesh_rplant_0_39Geometry,
    materialMap["leaf"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_rplant_0_39.name = "Terrace plant";
  if (endpoint_rplant_0_39) {
    mesh_rplant_0_39.position.copy(endpoint_rplant_0_39.midpoint);
    mesh_rplant_0_39.quaternion.copy(endpoint_rplant_0_39.quaternion);
  }
  mesh_rplant_0_39.castShadow = options.castShadow ?? true;
  mesh_rplant_0_39.receiveShadow = options.receiveShadow ?? true;
  mesh_rplant_0_39.userData.sculptComponent = {"id": "rplant_0", "name": "Terrace plant", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "sphere", "topologyClass": "continuous-sculpt", "topologyRationale": "foliage clump", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "deck", "attachment": null, "dimensions": {"width": 0.9, "height": 1.0, "depth": 0.7, "units": "m", "confidence": 0.8}, "transform": {"position": [-1.8, 0.9000000000000004, 4.3], "rotation": [-0.0, 0.0, -0.0], "scale": [0.9, 1.0, 0.7]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "rplant_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "leaf"}}, "material": "leaf", "materialLayers": ["leaf"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.005, "normalPattern": "woven canvas weave", "displacementPattern": "", "occlusionPattern": "fold occlusion", "edgeWearPattern": "frayed hem", "notes": "fabric surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(90, 154, 58, 1.0)", "secondaryAlbedo": "rgba(90, 154, 58, 1.0)", "materialClass": "fabric", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_rplant_0_39.add(mesh_rplant_0_39);
  meshes["rplant_0"] = mesh_rplant_0_39;
  colliders["rplant_0"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["rplant_0"] ??= [];
  destructionGroups["rplant_0"].push(node_rplant_0_39);

  const attachment_rpot_1_40 = {"parentId": "deck", "parentSocket": "deck-surface", "localStart": [1.8, 0.04999999999999999, 4.3], "localEnd": [1.8, 0.45, 4.3], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.2, "endRadius": 0.2, "evidenceRefs": ["full-object"]};
  const endpoint_rpot_1_40 = makeAttachmentEndpoint(attachment_rpot_1_40);
  const node_rpot_1_40 = new THREE.Group();
  node_rpot_1_40.name = "Terrace planter__pivot";
  node_rpot_1_40.scale.set(1, 1, 1);
  if (endpoint_rpot_1_40) {
    node_rpot_1_40.position.copy(endpoint_rpot_1_40.start);
    node_rpot_1_40.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_rpot_1_40.position.set(1.8, 0.25, 4.3);
    node_rpot_1_40.rotation.set(0.0, 0.0, 0.0);
  }
  node_rpot_1_40.userData.sculptComponent = {"id": "rpot_1", "name": "Terrace planter", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "deck", "attachment": {"parentId": "deck", "parentSocket": "deck-surface", "localStart": [1.8, 0.04999999999999999, 4.3], "localEnd": [1.8, 0.45, 4.3], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.2, "endRadius": 0.2, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.4, "height": 0.4, "depth": 0.4, "units": "m", "confidence": 0.8}, "transform": {"position": [1.8, 0.25, 4.3], "rotation": [0, 0, 0], "scale": [0.4, 0.4, 0.4]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "rpot_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "pot"}}, "material": "pot", "materialLayers": ["pot"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.01, "normalPattern": "glazed tile with grout grooves", "displacementPattern": "", "occlusionPattern": "grout-line occlusion", "edgeWearPattern": "worn tile edges", "notes": "ceramic surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(232, 224, 204, 1.0)", "secondaryAlbedo": "rgba(232, 224, 204, 1.0)", "materialClass": "ceramic", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_rpot_1_40.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "rpot_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "pot"}};
  (nodes["deck"] ?? root).add(node_rpot_1_40);
  nodes["rpot_1"] = node_rpot_1_40;
  const mesh_rpot_1_40Geometry = endpoint_rpot_1_40
    ? new THREE.CylinderGeometry(endpoint_rpot_1_40.endRadius, endpoint_rpot_1_40.baseRadius, endpoint_rpot_1_40.length, 16, 6)
    : new THREE.CylinderGeometry(0.5, 0.5, 1, 24, 8);
  if (!endpoint_rpot_1_40) {
    mesh_rpot_1_40Geometry.scale(0.4, 0.4, 0.4);
  }
  const mesh_rpot_1_40 = new THREE.Mesh(
    mesh_rpot_1_40Geometry,
    materialMap["pot"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_rpot_1_40.name = "Terrace planter";
  if (endpoint_rpot_1_40) {
    mesh_rpot_1_40.position.copy(endpoint_rpot_1_40.midpoint);
    mesh_rpot_1_40.quaternion.copy(endpoint_rpot_1_40.quaternion);
  }
  mesh_rpot_1_40.castShadow = options.castShadow ?? true;
  mesh_rpot_1_40.receiveShadow = options.receiveShadow ?? true;
  mesh_rpot_1_40.userData.sculptComponent = {"id": "rpot_1", "name": "Terrace planter", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "deck", "attachment": {"parentId": "deck", "parentSocket": "deck-surface", "localStart": [1.8, 0.04999999999999999, 4.3], "localEnd": [1.8, 0.45, 4.3], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.2, "endRadius": 0.2, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.4, "height": 0.4, "depth": 0.4, "units": "m", "confidence": 0.8}, "transform": {"position": [1.8, 0.25, 4.3], "rotation": [0, 0, 0], "scale": [0.4, 0.4, 0.4]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "rpot_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "pot"}}, "material": "pot", "materialLayers": ["pot"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.01, "normalPattern": "glazed tile with grout grooves", "displacementPattern": "", "occlusionPattern": "grout-line occlusion", "edgeWearPattern": "worn tile edges", "notes": "ceramic surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(232, 224, 204, 1.0)", "secondaryAlbedo": "rgba(232, 224, 204, 1.0)", "materialClass": "ceramic", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_rpot_1_40.add(mesh_rpot_1_40);
  meshes["rpot_1"] = mesh_rpot_1_40;
  colliders["rpot_1"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["rpot_1"] ??= [];
  destructionGroups["rpot_1"].push(node_rpot_1_40);

  const endpoint_rplant_1_41 = makeAttachmentEndpoint(null);
  const node_rplant_1_41 = new THREE.Group();
  node_rplant_1_41.name = "Terrace plant__pivot";
  node_rplant_1_41.scale.set(1, 1, 1);
  if (endpoint_rplant_1_41) {
    node_rplant_1_41.position.copy(endpoint_rplant_1_41.start);
    node_rplant_1_41.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_rplant_1_41.position.set(1.8, 0.9000000000000004, 4.3);
    node_rplant_1_41.rotation.set(-0.0, 0.0, -0.0);
  }
  node_rplant_1_41.userData.sculptComponent = {"id": "rplant_1", "name": "Terrace plant", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "sphere", "topologyClass": "continuous-sculpt", "topologyRationale": "foliage clump", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "deck", "attachment": null, "dimensions": {"width": 0.9, "height": 1.0, "depth": 0.7, "units": "m", "confidence": 0.8}, "transform": {"position": [1.8, 0.9000000000000004, 4.3], "rotation": [-0.0, 0.0, -0.0], "scale": [0.9, 1.0, 0.7]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "rplant_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "leaf"}}, "material": "leaf", "materialLayers": ["leaf"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.005, "normalPattern": "woven canvas weave", "displacementPattern": "", "occlusionPattern": "fold occlusion", "edgeWearPattern": "frayed hem", "notes": "fabric surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(90, 154, 58, 1.0)", "secondaryAlbedo": "rgba(90, 154, 58, 1.0)", "materialClass": "fabric", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_rplant_1_41.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "rplant_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "leaf"}};
  (nodes["deck"] ?? root).add(node_rplant_1_41);
  nodes["rplant_1"] = node_rplant_1_41;
  const mesh_rplant_1_41Geometry = endpoint_rplant_1_41
    ? new THREE.CylinderGeometry(endpoint_rplant_1_41.endRadius, endpoint_rplant_1_41.baseRadius, endpoint_rplant_1_41.length, 16, 6)
    : new THREE.SphereGeometry(0.5, 32, 20);
  if (!endpoint_rplant_1_41) {
    mesh_rplant_1_41Geometry.scale(0.9, 1.0, 0.7);
  }
  const mesh_rplant_1_41 = new THREE.Mesh(
    mesh_rplant_1_41Geometry,
    materialMap["leaf"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_rplant_1_41.name = "Terrace plant";
  if (endpoint_rplant_1_41) {
    mesh_rplant_1_41.position.copy(endpoint_rplant_1_41.midpoint);
    mesh_rplant_1_41.quaternion.copy(endpoint_rplant_1_41.quaternion);
  }
  mesh_rplant_1_41.castShadow = options.castShadow ?? true;
  mesh_rplant_1_41.receiveShadow = options.receiveShadow ?? true;
  mesh_rplant_1_41.userData.sculptComponent = {"id": "rplant_1", "name": "Terrace plant", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "sphere", "topologyClass": "continuous-sculpt", "topologyRationale": "foliage clump", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "deck", "attachment": null, "dimensions": {"width": 0.9, "height": 1.0, "depth": 0.7, "units": "m", "confidence": 0.8}, "transform": {"position": [1.8, 0.9000000000000004, 4.3], "rotation": [-0.0, 0.0, -0.0], "scale": [0.9, 1.0, 0.7]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "rplant_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "leaf"}}, "material": "leaf", "materialLayers": ["leaf"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.005, "normalPattern": "woven canvas weave", "displacementPattern": "", "occlusionPattern": "fold occlusion", "edgeWearPattern": "frayed hem", "notes": "fabric surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(90, 154, 58, 1.0)", "secondaryAlbedo": "rgba(90, 154, 58, 1.0)", "materialClass": "fabric", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_rplant_1_41.add(mesh_rplant_1_41);
  meshes["rplant_1"] = mesh_rplant_1_41;
  colliders["rplant_1"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["rplant_1"] ??= [];
  destructionGroups["rplant_1"].push(node_rplant_1_41);

  const endpoint_vine_roof_42 = makeAttachmentEndpoint(null);
  const node_vine_roof_42 = new THREE.Group();
  node_vine_roof_42.name = "Trailing roof vine__pivot";
  node_vine_roof_42.scale.set(1, 1, 1);
  if (endpoint_vine_roof_42) {
    node_vine_roof_42.position.copy(endpoint_vine_roof_42.start);
    node_vine_roof_42.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_vine_roof_42.position.set(1.7, -0.2999999999999998, 0.27);
    node_vine_roof_42.rotation.set(-0.0, 0.0, -0.0);
  }
  node_vine_roof_42.userData.sculptComponent = {"id": "vine_roof", "name": "Trailing roof vine", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "sphere", "topologyClass": "continuous-sculpt", "topologyRationale": "foliage cascade", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "roof_slab", "attachment": null, "dimensions": {"width": 0.4, "height": 0.9, "depth": 0.3, "units": "m", "confidence": 0.8}, "transform": {"position": [1.7, -0.2999999999999998, 0.27], "rotation": [-0.0, 0.0, -0.0], "scale": [0.4, 0.9, 0.3]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "vine_roof", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "leaf"}}, "material": "leaf", "materialLayers": ["leaf"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "f-vine_roof", "kind": "contour", "description": "trailing roof vine outline"}], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.005, "normalPattern": "woven canvas weave", "displacementPattern": "", "occlusionPattern": "fold occlusion", "edgeWearPattern": "frayed hem", "notes": "fabric surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(90, 154, 58, 1.0)", "secondaryAlbedo": "rgba(90, 154, 58, 1.0)", "materialClass": "fabric", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_vine_roof_42.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "vine_roof", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "leaf"}};
  (nodes["roof_slab"] ?? root).add(node_vine_roof_42);
  nodes["vine_roof"] = node_vine_roof_42;
  const mesh_vine_roof_42Geometry = endpoint_vine_roof_42
    ? new THREE.CylinderGeometry(endpoint_vine_roof_42.endRadius, endpoint_vine_roof_42.baseRadius, endpoint_vine_roof_42.length, 16, 6)
    : new THREE.SphereGeometry(0.5, 32, 20);
  if (!endpoint_vine_roof_42) {
    mesh_vine_roof_42Geometry.scale(0.4, 0.9, 0.3);
  }
  const mesh_vine_roof_42 = new THREE.Mesh(
    mesh_vine_roof_42Geometry,
    materialMap["leaf"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_vine_roof_42.name = "Trailing roof vine";
  if (endpoint_vine_roof_42) {
    mesh_vine_roof_42.position.copy(endpoint_vine_roof_42.midpoint);
    mesh_vine_roof_42.quaternion.copy(endpoint_vine_roof_42.quaternion);
  }
  mesh_vine_roof_42.castShadow = options.castShadow ?? true;
  mesh_vine_roof_42.receiveShadow = options.receiveShadow ?? true;
  mesh_vine_roof_42.userData.sculptComponent = {"id": "vine_roof", "name": "Trailing roof vine", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "sphere", "topologyClass": "continuous-sculpt", "topologyRationale": "foliage cascade", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "roof_slab", "attachment": null, "dimensions": {"width": 0.4, "height": 0.9, "depth": 0.3, "units": "m", "confidence": 0.8}, "transform": {"position": [1.7, -0.2999999999999998, 0.27], "rotation": [-0.0, 0.0, -0.0], "scale": [0.4, 0.9, 0.3]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "vine_roof", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "leaf"}}, "material": "leaf", "materialLayers": ["leaf"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "f-vine_roof", "kind": "contour", "description": "trailing roof vine outline"}], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.005, "normalPattern": "woven canvas weave", "displacementPattern": "", "occlusionPattern": "fold occlusion", "edgeWearPattern": "frayed hem", "notes": "fabric surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(90, 154, 58, 1.0)", "secondaryAlbedo": "rgba(90, 154, 58, 1.0)", "materialClass": "fabric", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_vine_roof_42.add(mesh_vine_roof_42);
  meshes["vine_roof"] = mesh_vine_roof_42;
  colliders["vine_roof"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["vine_roof"] ??= [];
  destructionGroups["vine_roof"].push(node_vine_roof_42);

  const endpoint_slab_0_43 = makeAttachmentEndpoint(null);
  const node_slab_0_43 = new THREE.Group();
  node_slab_0_43.name = "Floor slab band__pivot";
  node_slab_0_43.scale.set(1, 1, 1);
  if (endpoint_slab_0_43) {
    node_slab_0_43.position.copy(endpoint_slab_0_43.start);
    node_slab_0_43.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_slab_0_43.position.set(0.0, -2.3, 4.85);
    node_slab_0_43.rotation.set(-0.0, 0.0, -0.0);
  }
  node_slab_0_43.userData.sculptComponent = {"id": "slab_0", "name": "Floor slab band", "level": "meso", "role": "body", "importance": 0.7, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shell", "attachment": null, "dimensions": {"width": 4.15, "height": 0.3, "depth": 0.45, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, -2.3, 4.85], "rotation": [-0.0, 0.0, -0.0], "scale": [4.15, 0.3, 0.45]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "slab_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wall"}}, "material": "wall", "materialLayers": ["wall"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(226, 223, 217, 1.0)", "secondaryAlbedo": "rgba(216, 212, 204, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_slab_0_43.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "slab_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wall"}};
  (nodes["shell"] ?? root).add(node_slab_0_43);
  nodes["slab_0"] = node_slab_0_43;
  const mesh_slab_0_43Geometry = endpoint_slab_0_43
    ? new THREE.CylinderGeometry(endpoint_slab_0_43.endRadius, endpoint_slab_0_43.baseRadius, endpoint_slab_0_43.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_slab_0_43) {
    mesh_slab_0_43Geometry.scale(4.15, 0.3, 0.45);
  }
  const mesh_slab_0_43 = new THREE.Mesh(
    mesh_slab_0_43Geometry,
    materialMap["wall"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_slab_0_43.name = "Floor slab band";
  if (endpoint_slab_0_43) {
    mesh_slab_0_43.position.copy(endpoint_slab_0_43.midpoint);
    mesh_slab_0_43.quaternion.copy(endpoint_slab_0_43.quaternion);
  }
  mesh_slab_0_43.castShadow = options.castShadow ?? true;
  mesh_slab_0_43.receiveShadow = options.receiveShadow ?? true;
  mesh_slab_0_43.userData.sculptComponent = {"id": "slab_0", "name": "Floor slab band", "level": "meso", "role": "body", "importance": 0.7, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shell", "attachment": null, "dimensions": {"width": 4.15, "height": 0.3, "depth": 0.45, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, -2.3, 4.85], "rotation": [-0.0, 0.0, -0.0], "scale": [4.15, 0.3, 0.45]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "slab_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wall"}}, "material": "wall", "materialLayers": ["wall"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(226, 223, 217, 1.0)", "secondaryAlbedo": "rgba(216, 212, 204, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_slab_0_43.add(mesh_slab_0_43);
  meshes["slab_0"] = mesh_slab_0_43;
  colliders["slab_0"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["slab_0"] ??= [];
  destructionGroups["slab_0"].push(node_slab_0_43);

  const endpoint_glaze_0_44 = makeAttachmentEndpoint(null);
  const node_glaze_0_44 = new THREE.Group();
  node_glaze_0_44.name = "Large glazed window__pivot";
  node_glaze_0_44.scale.set(1, 1, 1);
  if (endpoint_glaze_0_44) {
    node_glaze_0_44.position.copy(endpoint_glaze_0_44.start);
    node_glaze_0_44.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_glaze_0_44.position.set(0.0, -1.25, 4.6499999999999995);
    node_glaze_0_44.rotation.set(-0.0, 0.0, -0.0);
  }
  node_glaze_0_44.userData.sculptComponent = {"id": "glaze_0", "name": "Large glazed window", "level": "meso", "role": "body", "importance": 0.85, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shell", "attachment": null, "dimensions": {"width": 3.3, "height": 1.75, "depth": 0.05, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, -1.25, 4.6499999999999995], "rotation": [-0.0, 0.0, -0.0], "scale": [3.3, 1.75, 0.05]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "glaze_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "glass"}}, "material": "glass", "materialLayers": ["glass"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "mullions-0", "kind": "linework", "description": "black vertical mullions"}], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.0, "normalPattern": "", "displacementPattern": "", "occlusionPattern": "", "edgeWearPattern": "", "notes": "glass surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(201, 167, 122, 1.0)", "secondaryAlbedo": "rgba(201, 167, 122, 1.0)", "materialClass": "glass", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}, "uvContract": {"status": "unwrapped", "strategy": "generated procedural coordinates", "materialId": "glass"}, "materialRegions": [{"regionId": "glass", "materialId": "glass", "profileId": "plastic.glossy", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-trang-san-thuong\\/lab-i2t/nhatrang/material-evidence/03-glass.png", "bbox": {"x": 240, "y": 300, "width": 40, "height": 30}, "sourceWidth": 656, "sourceHeight": 599, "loaderWarnings": [], "coverage": 0.0031}}]};
  node_glaze_0_44.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "glaze_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "glass"}};
  (nodes["shell"] ?? root).add(node_glaze_0_44);
  nodes["glaze_0"] = node_glaze_0_44;
  const mesh_glaze_0_44Geometry = endpoint_glaze_0_44
    ? new THREE.CylinderGeometry(endpoint_glaze_0_44.endRadius, endpoint_glaze_0_44.baseRadius, endpoint_glaze_0_44.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_glaze_0_44) {
    mesh_glaze_0_44Geometry.scale(3.3, 1.75, 0.05);
  }
  const mesh_glaze_0_44 = new THREE.Mesh(
    mesh_glaze_0_44Geometry,
    materialMap["glass"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_glaze_0_44.name = "Large glazed window";
  if (endpoint_glaze_0_44) {
    mesh_glaze_0_44.position.copy(endpoint_glaze_0_44.midpoint);
    mesh_glaze_0_44.quaternion.copy(endpoint_glaze_0_44.quaternion);
  }
  mesh_glaze_0_44.castShadow = options.castShadow ?? true;
  mesh_glaze_0_44.receiveShadow = options.receiveShadow ?? true;
  mesh_glaze_0_44.userData.sculptComponent = {"id": "glaze_0", "name": "Large glazed window", "level": "meso", "role": "body", "importance": 0.85, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shell", "attachment": null, "dimensions": {"width": 3.3, "height": 1.75, "depth": 0.05, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, -1.25, 4.6499999999999995], "rotation": [-0.0, 0.0, -0.0], "scale": [3.3, 1.75, 0.05]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "glaze_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "glass"}}, "material": "glass", "materialLayers": ["glass"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "mullions-0", "kind": "linework", "description": "black vertical mullions"}], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.0, "normalPattern": "", "displacementPattern": "", "occlusionPattern": "", "edgeWearPattern": "", "notes": "glass surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(201, 167, 122, 1.0)", "secondaryAlbedo": "rgba(201, 167, 122, 1.0)", "materialClass": "glass", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}, "uvContract": {"status": "unwrapped", "strategy": "generated procedural coordinates", "materialId": "glass"}, "materialRegions": [{"regionId": "glass", "materialId": "glass", "profileId": "plastic.glossy", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-trang-san-thuong\\/lab-i2t/nhatrang/material-evidence/03-glass.png", "bbox": {"x": 240, "y": 300, "width": 40, "height": 30}, "sourceWidth": 656, "sourceHeight": 599, "loaderWarnings": [], "coverage": 0.0031}}]};
  node_glaze_0_44.add(mesh_glaze_0_44);
  meshes["glaze_0"] = mesh_glaze_0_44;
  colliders["glaze_0"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["glaze_0"] ??= [];
  destructionGroups["glaze_0"].push(node_glaze_0_44);

  const endpoint_wframe_0_45 = makeAttachmentEndpoint(null);
  const node_wframe_0_45 = new THREE.Group();
  node_wframe_0_45.name = "Window frame head__pivot";
  node_wframe_0_45.scale.set(1, 1, 1);
  if (endpoint_wframe_0_45) {
    node_wframe_0_45.position.copy(endpoint_wframe_0_45.start);
    node_wframe_0_45.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_wframe_0_45.position.set(0.0, 0.9000000000000004, 0.03);
    node_wframe_0_45.rotation.set(-0.0, 0.0, -0.0);
  }
  node_wframe_0_45.userData.sculptComponent = {"id": "wframe_0", "name": "Window frame head", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "glaze_0", "attachment": null, "dimensions": {"width": 3.4, "height": 0.08, "depth": 0.08, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, 0.9000000000000004, 0.03], "rotation": [-0.0, 0.0, -0.0], "scale": [3.4, 0.08, 0.08]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "wframe_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "frame"}}, "material": "frame", "materialLayers": ["frame"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "f-wframe_0", "kind": "contour", "description": "window frame head outline"}], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(46, 48, 51, 1.0)", "secondaryAlbedo": "rgba(46, 48, 51, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_wframe_0_45.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "wframe_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "frame"}};
  (nodes["glaze_0"] ?? root).add(node_wframe_0_45);
  nodes["wframe_0"] = node_wframe_0_45;
  const mesh_wframe_0_45Geometry = endpoint_wframe_0_45
    ? new THREE.CylinderGeometry(endpoint_wframe_0_45.endRadius, endpoint_wframe_0_45.baseRadius, endpoint_wframe_0_45.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_wframe_0_45) {
    mesh_wframe_0_45Geometry.scale(3.4, 0.08, 0.08);
  }
  const mesh_wframe_0_45 = new THREE.Mesh(
    mesh_wframe_0_45Geometry,
    materialMap["frame"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_wframe_0_45.name = "Window frame head";
  if (endpoint_wframe_0_45) {
    mesh_wframe_0_45.position.copy(endpoint_wframe_0_45.midpoint);
    mesh_wframe_0_45.quaternion.copy(endpoint_wframe_0_45.quaternion);
  }
  mesh_wframe_0_45.castShadow = options.castShadow ?? true;
  mesh_wframe_0_45.receiveShadow = options.receiveShadow ?? true;
  mesh_wframe_0_45.userData.sculptComponent = {"id": "wframe_0", "name": "Window frame head", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "glaze_0", "attachment": null, "dimensions": {"width": 3.4, "height": 0.08, "depth": 0.08, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, 0.9000000000000004, 0.03], "rotation": [-0.0, 0.0, -0.0], "scale": [3.4, 0.08, 0.08]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "wframe_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "frame"}}, "material": "frame", "materialLayers": ["frame"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "f-wframe_0", "kind": "contour", "description": "window frame head outline"}], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(46, 48, 51, 1.0)", "secondaryAlbedo": "rgba(46, 48, 51, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_wframe_0_45.add(mesh_wframe_0_45);
  meshes["wframe_0"] = mesh_wframe_0_45;
  colliders["wframe_0"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["wframe_0"] ??= [];
  destructionGroups["wframe_0"].push(node_wframe_0_45);

  const endpoint_mullion_0_0_46 = makeAttachmentEndpoint(null);
  const node_mullion_0_0_46 = new THREE.Group();
  node_mullion_0_0_46.name = "Window mullion__pivot";
  node_mullion_0_0_46.scale.set(1, 1, 1);
  if (endpoint_mullion_0_0_46) {
    node_mullion_0_0_46.position.copy(endpoint_mullion_0_0_46.start);
    node_mullion_0_0_46.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_mullion_0_0_46.position.set(-1.65, 0.0, 0.03);
    node_mullion_0_0_46.rotation.set(-0.0, 0.0, -0.0);
  }
  node_mullion_0_0_46.userData.sculptComponent = {"id": "mullion_0_0", "name": "Window mullion", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "glaze_0", "attachment": null, "dimensions": {"width": 0.06, "height": 1.8, "depth": 0.07, "units": "m", "confidence": 0.8}, "transform": {"position": [-1.65, 0.0, 0.03], "rotation": [-0.0, 0.0, -0.0], "scale": [0.06, 1.8, 0.07]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "mullion_0_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "frame"}}, "material": "frame", "materialLayers": ["frame"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "f-mullion_0_0", "kind": "contour", "description": "window mullion outline"}], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(46, 48, 51, 1.0)", "secondaryAlbedo": "rgba(46, 48, 51, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}, "uvContract": {"status": "unwrapped", "strategy": "generated procedural coordinates", "materialId": "frame"}, "materialRegions": [{"regionId": "frame", "materialId": "frame", "profileId": "metal.steel-brushed", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-trang-san-thuong\\/lab-i2t/nhatrang/material-evidence/02-frame.png", "bbox": {"x": 226, "y": 160, "width": 10, "height": 60}, "sourceWidth": 656, "sourceHeight": 599, "loaderWarnings": [], "coverage": 0.0015}}]};
  node_mullion_0_0_46.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "mullion_0_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "frame"}};
  (nodes["glaze_0"] ?? root).add(node_mullion_0_0_46);
  nodes["mullion_0_0"] = node_mullion_0_0_46;
  const mesh_mullion_0_0_46Geometry = endpoint_mullion_0_0_46
    ? new THREE.CylinderGeometry(endpoint_mullion_0_0_46.endRadius, endpoint_mullion_0_0_46.baseRadius, endpoint_mullion_0_0_46.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_mullion_0_0_46) {
    mesh_mullion_0_0_46Geometry.scale(0.06, 1.8, 0.07);
  }
  const mesh_mullion_0_0_46 = new THREE.Mesh(
    mesh_mullion_0_0_46Geometry,
    materialMap["frame"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_mullion_0_0_46.name = "Window mullion";
  if (endpoint_mullion_0_0_46) {
    mesh_mullion_0_0_46.position.copy(endpoint_mullion_0_0_46.midpoint);
    mesh_mullion_0_0_46.quaternion.copy(endpoint_mullion_0_0_46.quaternion);
  }
  mesh_mullion_0_0_46.castShadow = options.castShadow ?? true;
  mesh_mullion_0_0_46.receiveShadow = options.receiveShadow ?? true;
  mesh_mullion_0_0_46.userData.sculptComponent = {"id": "mullion_0_0", "name": "Window mullion", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "glaze_0", "attachment": null, "dimensions": {"width": 0.06, "height": 1.8, "depth": 0.07, "units": "m", "confidence": 0.8}, "transform": {"position": [-1.65, 0.0, 0.03], "rotation": [-0.0, 0.0, -0.0], "scale": [0.06, 1.8, 0.07]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "mullion_0_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "frame"}}, "material": "frame", "materialLayers": ["frame"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "f-mullion_0_0", "kind": "contour", "description": "window mullion outline"}], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(46, 48, 51, 1.0)", "secondaryAlbedo": "rgba(46, 48, 51, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}, "uvContract": {"status": "unwrapped", "strategy": "generated procedural coordinates", "materialId": "frame"}, "materialRegions": [{"regionId": "frame", "materialId": "frame", "profileId": "metal.steel-brushed", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-trang-san-thuong\\/lab-i2t/nhatrang/material-evidence/02-frame.png", "bbox": {"x": 226, "y": 160, "width": 10, "height": 60}, "sourceWidth": 656, "sourceHeight": 599, "loaderWarnings": [], "coverage": 0.0015}}]};
  node_mullion_0_0_46.add(mesh_mullion_0_0_46);
  meshes["mullion_0_0"] = mesh_mullion_0_0_46;
  colliders["mullion_0_0"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["mullion_0_0"] ??= [];
  destructionGroups["mullion_0_0"].push(node_mullion_0_0_46);

  const endpoint_mullion_0_1_47 = makeAttachmentEndpoint(null);
  const node_mullion_0_1_47 = new THREE.Group();
  node_mullion_0_1_47.name = "Window mullion__pivot";
  node_mullion_0_1_47.scale.set(1, 1, 1);
  if (endpoint_mullion_0_1_47) {
    node_mullion_0_1_47.position.copy(endpoint_mullion_0_1_47.start);
    node_mullion_0_1_47.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_mullion_0_1_47.position.set(-0.825, 0.0, 0.03);
    node_mullion_0_1_47.rotation.set(-0.0, 0.0, -0.0);
  }
  node_mullion_0_1_47.userData.sculptComponent = {"id": "mullion_0_1", "name": "Window mullion", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "glaze_0", "attachment": null, "dimensions": {"width": 0.06, "height": 1.8, "depth": 0.07, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.825, 0.0, 0.03], "rotation": [-0.0, 0.0, -0.0], "scale": [0.06, 1.8, 0.07]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "mullion_0_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "frame"}}, "material": "frame", "materialLayers": ["frame"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(46, 48, 51, 1.0)", "secondaryAlbedo": "rgba(46, 48, 51, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_mullion_0_1_47.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "mullion_0_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "frame"}};
  (nodes["glaze_0"] ?? root).add(node_mullion_0_1_47);
  nodes["mullion_0_1"] = node_mullion_0_1_47;
  const mesh_mullion_0_1_47Geometry = endpoint_mullion_0_1_47
    ? new THREE.CylinderGeometry(endpoint_mullion_0_1_47.endRadius, endpoint_mullion_0_1_47.baseRadius, endpoint_mullion_0_1_47.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_mullion_0_1_47) {
    mesh_mullion_0_1_47Geometry.scale(0.06, 1.8, 0.07);
  }
  const mesh_mullion_0_1_47 = new THREE.Mesh(
    mesh_mullion_0_1_47Geometry,
    materialMap["frame"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_mullion_0_1_47.name = "Window mullion";
  if (endpoint_mullion_0_1_47) {
    mesh_mullion_0_1_47.position.copy(endpoint_mullion_0_1_47.midpoint);
    mesh_mullion_0_1_47.quaternion.copy(endpoint_mullion_0_1_47.quaternion);
  }
  mesh_mullion_0_1_47.castShadow = options.castShadow ?? true;
  mesh_mullion_0_1_47.receiveShadow = options.receiveShadow ?? true;
  mesh_mullion_0_1_47.userData.sculptComponent = {"id": "mullion_0_1", "name": "Window mullion", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "glaze_0", "attachment": null, "dimensions": {"width": 0.06, "height": 1.8, "depth": 0.07, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.825, 0.0, 0.03], "rotation": [-0.0, 0.0, -0.0], "scale": [0.06, 1.8, 0.07]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "mullion_0_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "frame"}}, "material": "frame", "materialLayers": ["frame"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(46, 48, 51, 1.0)", "secondaryAlbedo": "rgba(46, 48, 51, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_mullion_0_1_47.add(mesh_mullion_0_1_47);
  meshes["mullion_0_1"] = mesh_mullion_0_1_47;
  colliders["mullion_0_1"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["mullion_0_1"] ??= [];
  destructionGroups["mullion_0_1"].push(node_mullion_0_1_47);

  const endpoint_mullion_0_2_48 = makeAttachmentEndpoint(null);
  const node_mullion_0_2_48 = new THREE.Group();
  node_mullion_0_2_48.name = "Window mullion__pivot";
  node_mullion_0_2_48.scale.set(1, 1, 1);
  if (endpoint_mullion_0_2_48) {
    node_mullion_0_2_48.position.copy(endpoint_mullion_0_2_48.start);
    node_mullion_0_2_48.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_mullion_0_2_48.position.set(0.0, 0.0, 0.03);
    node_mullion_0_2_48.rotation.set(-0.0, 0.0, -0.0);
  }
  node_mullion_0_2_48.userData.sculptComponent = {"id": "mullion_0_2", "name": "Window mullion", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "glaze_0", "attachment": null, "dimensions": {"width": 0.06, "height": 1.8, "depth": 0.07, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, 0.0, 0.03], "rotation": [-0.0, 0.0, -0.0], "scale": [0.06, 1.8, 0.07]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "mullion_0_2", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "frame"}}, "material": "frame", "materialLayers": ["frame"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(46, 48, 51, 1.0)", "secondaryAlbedo": "rgba(46, 48, 51, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_mullion_0_2_48.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "mullion_0_2", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "frame"}};
  (nodes["glaze_0"] ?? root).add(node_mullion_0_2_48);
  nodes["mullion_0_2"] = node_mullion_0_2_48;
  const mesh_mullion_0_2_48Geometry = endpoint_mullion_0_2_48
    ? new THREE.CylinderGeometry(endpoint_mullion_0_2_48.endRadius, endpoint_mullion_0_2_48.baseRadius, endpoint_mullion_0_2_48.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_mullion_0_2_48) {
    mesh_mullion_0_2_48Geometry.scale(0.06, 1.8, 0.07);
  }
  const mesh_mullion_0_2_48 = new THREE.Mesh(
    mesh_mullion_0_2_48Geometry,
    materialMap["frame"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_mullion_0_2_48.name = "Window mullion";
  if (endpoint_mullion_0_2_48) {
    mesh_mullion_0_2_48.position.copy(endpoint_mullion_0_2_48.midpoint);
    mesh_mullion_0_2_48.quaternion.copy(endpoint_mullion_0_2_48.quaternion);
  }
  mesh_mullion_0_2_48.castShadow = options.castShadow ?? true;
  mesh_mullion_0_2_48.receiveShadow = options.receiveShadow ?? true;
  mesh_mullion_0_2_48.userData.sculptComponent = {"id": "mullion_0_2", "name": "Window mullion", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "glaze_0", "attachment": null, "dimensions": {"width": 0.06, "height": 1.8, "depth": 0.07, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, 0.0, 0.03], "rotation": [-0.0, 0.0, -0.0], "scale": [0.06, 1.8, 0.07]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "mullion_0_2", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "frame"}}, "material": "frame", "materialLayers": ["frame"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(46, 48, 51, 1.0)", "secondaryAlbedo": "rgba(46, 48, 51, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_mullion_0_2_48.add(mesh_mullion_0_2_48);
  meshes["mullion_0_2"] = mesh_mullion_0_2_48;
  colliders["mullion_0_2"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["mullion_0_2"] ??= [];
  destructionGroups["mullion_0_2"].push(node_mullion_0_2_48);

  const endpoint_mullion_0_3_49 = makeAttachmentEndpoint(null);
  const node_mullion_0_3_49 = new THREE.Group();
  node_mullion_0_3_49.name = "Window mullion__pivot";
  node_mullion_0_3_49.scale.set(1, 1, 1);
  if (endpoint_mullion_0_3_49) {
    node_mullion_0_3_49.position.copy(endpoint_mullion_0_3_49.start);
    node_mullion_0_3_49.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_mullion_0_3_49.position.set(0.8249999999999997, 0.0, 0.03);
    node_mullion_0_3_49.rotation.set(-0.0, 0.0, -0.0);
  }
  node_mullion_0_3_49.userData.sculptComponent = {"id": "mullion_0_3", "name": "Window mullion", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "glaze_0", "attachment": null, "dimensions": {"width": 0.06, "height": 1.8, "depth": 0.07, "units": "m", "confidence": 0.8}, "transform": {"position": [0.8249999999999997, 0.0, 0.03], "rotation": [-0.0, 0.0, -0.0], "scale": [0.06, 1.8, 0.07]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "mullion_0_3", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "frame"}}, "material": "frame", "materialLayers": ["frame"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(46, 48, 51, 1.0)", "secondaryAlbedo": "rgba(46, 48, 51, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_mullion_0_3_49.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "mullion_0_3", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "frame"}};
  (nodes["glaze_0"] ?? root).add(node_mullion_0_3_49);
  nodes["mullion_0_3"] = node_mullion_0_3_49;
  const mesh_mullion_0_3_49Geometry = endpoint_mullion_0_3_49
    ? new THREE.CylinderGeometry(endpoint_mullion_0_3_49.endRadius, endpoint_mullion_0_3_49.baseRadius, endpoint_mullion_0_3_49.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_mullion_0_3_49) {
    mesh_mullion_0_3_49Geometry.scale(0.06, 1.8, 0.07);
  }
  const mesh_mullion_0_3_49 = new THREE.Mesh(
    mesh_mullion_0_3_49Geometry,
    materialMap["frame"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_mullion_0_3_49.name = "Window mullion";
  if (endpoint_mullion_0_3_49) {
    mesh_mullion_0_3_49.position.copy(endpoint_mullion_0_3_49.midpoint);
    mesh_mullion_0_3_49.quaternion.copy(endpoint_mullion_0_3_49.quaternion);
  }
  mesh_mullion_0_3_49.castShadow = options.castShadow ?? true;
  mesh_mullion_0_3_49.receiveShadow = options.receiveShadow ?? true;
  mesh_mullion_0_3_49.userData.sculptComponent = {"id": "mullion_0_3", "name": "Window mullion", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "glaze_0", "attachment": null, "dimensions": {"width": 0.06, "height": 1.8, "depth": 0.07, "units": "m", "confidence": 0.8}, "transform": {"position": [0.8249999999999997, 0.0, 0.03], "rotation": [-0.0, 0.0, -0.0], "scale": [0.06, 1.8, 0.07]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "mullion_0_3", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "frame"}}, "material": "frame", "materialLayers": ["frame"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(46, 48, 51, 1.0)", "secondaryAlbedo": "rgba(46, 48, 51, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_mullion_0_3_49.add(mesh_mullion_0_3_49);
  meshes["mullion_0_3"] = mesh_mullion_0_3_49;
  colliders["mullion_0_3"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["mullion_0_3"] ??= [];
  destructionGroups["mullion_0_3"].push(node_mullion_0_3_49);

  const endpoint_mullion_0_4_50 = makeAttachmentEndpoint(null);
  const node_mullion_0_4_50 = new THREE.Group();
  node_mullion_0_4_50.name = "Window mullion__pivot";
  node_mullion_0_4_50.scale.set(1, 1, 1);
  if (endpoint_mullion_0_4_50) {
    node_mullion_0_4_50.position.copy(endpoint_mullion_0_4_50.start);
    node_mullion_0_4_50.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_mullion_0_4_50.position.set(1.65, 0.0, 0.03);
    node_mullion_0_4_50.rotation.set(-0.0, 0.0, -0.0);
  }
  node_mullion_0_4_50.userData.sculptComponent = {"id": "mullion_0_4", "name": "Window mullion", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "glaze_0", "attachment": null, "dimensions": {"width": 0.06, "height": 1.8, "depth": 0.07, "units": "m", "confidence": 0.8}, "transform": {"position": [1.65, 0.0, 0.03], "rotation": [-0.0, 0.0, -0.0], "scale": [0.06, 1.8, 0.07]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "mullion_0_4", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "frame"}}, "material": "frame", "materialLayers": ["frame"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(46, 48, 51, 1.0)", "secondaryAlbedo": "rgba(46, 48, 51, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_mullion_0_4_50.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "mullion_0_4", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "frame"}};
  (nodes["glaze_0"] ?? root).add(node_mullion_0_4_50);
  nodes["mullion_0_4"] = node_mullion_0_4_50;
  const mesh_mullion_0_4_50Geometry = endpoint_mullion_0_4_50
    ? new THREE.CylinderGeometry(endpoint_mullion_0_4_50.endRadius, endpoint_mullion_0_4_50.baseRadius, endpoint_mullion_0_4_50.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_mullion_0_4_50) {
    mesh_mullion_0_4_50Geometry.scale(0.06, 1.8, 0.07);
  }
  const mesh_mullion_0_4_50 = new THREE.Mesh(
    mesh_mullion_0_4_50Geometry,
    materialMap["frame"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_mullion_0_4_50.name = "Window mullion";
  if (endpoint_mullion_0_4_50) {
    mesh_mullion_0_4_50.position.copy(endpoint_mullion_0_4_50.midpoint);
    mesh_mullion_0_4_50.quaternion.copy(endpoint_mullion_0_4_50.quaternion);
  }
  mesh_mullion_0_4_50.castShadow = options.castShadow ?? true;
  mesh_mullion_0_4_50.receiveShadow = options.receiveShadow ?? true;
  mesh_mullion_0_4_50.userData.sculptComponent = {"id": "mullion_0_4", "name": "Window mullion", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "glaze_0", "attachment": null, "dimensions": {"width": 0.06, "height": 1.8, "depth": 0.07, "units": "m", "confidence": 0.8}, "transform": {"position": [1.65, 0.0, 0.03], "rotation": [-0.0, 0.0, -0.0], "scale": [0.06, 1.8, 0.07]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "mullion_0_4", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "frame"}}, "material": "frame", "materialLayers": ["frame"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(46, 48, 51, 1.0)", "secondaryAlbedo": "rgba(46, 48, 51, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_mullion_0_4_50.add(mesh_mullion_0_4_50);
  meshes["mullion_0_4"] = mesh_mullion_0_4_50;
  colliders["mullion_0_4"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["mullion_0_4"] ??= [];
  destructionGroups["mullion_0_4"].push(node_mullion_0_4_50);

  const endpoint_fpot_0_51 = makeAttachmentEndpoint(null);
  const node_fpot_0_51 = new THREE.Group();
  node_fpot_0_51.name = "Balcony planter__pivot";
  node_fpot_0_51.scale.set(1, 1, 1);
  if (endpoint_fpot_0_51) {
    node_fpot_0_51.position.copy(endpoint_fpot_0_51.start);
    node_fpot_0_51.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_fpot_0_51.position.set(-1.4, 0.28000000000000025, 0.06999999999999999);
    node_fpot_0_51.rotation.set(-0.0, 0.0, -0.0);
  }
  node_fpot_0_51.userData.sculptComponent = {"id": "fpot_0", "name": "Balcony planter", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab_0", "attachment": null, "dimensions": {"width": 0.5, "height": 0.25, "depth": 0.3, "units": "m", "confidence": 0.8}, "transform": {"position": [-1.4, 0.28000000000000025, 0.06999999999999999], "rotation": [-0.0, 0.0, -0.0], "scale": [0.5, 0.25, 0.3]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "fpot_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "pot"}}, "material": "pot", "materialLayers": ["pot"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "f-fpot_0", "kind": "contour", "description": "balcony planter outline"}], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.01, "normalPattern": "glazed tile with grout grooves", "displacementPattern": "", "occlusionPattern": "grout-line occlusion", "edgeWearPattern": "worn tile edges", "notes": "ceramic surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(232, 224, 204, 1.0)", "secondaryAlbedo": "rgba(232, 224, 204, 1.0)", "materialClass": "ceramic", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_fpot_0_51.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "fpot_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "pot"}};
  (nodes["slab_0"] ?? root).add(node_fpot_0_51);
  nodes["fpot_0"] = node_fpot_0_51;
  const mesh_fpot_0_51Geometry = endpoint_fpot_0_51
    ? new THREE.CylinderGeometry(endpoint_fpot_0_51.endRadius, endpoint_fpot_0_51.baseRadius, endpoint_fpot_0_51.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_fpot_0_51) {
    mesh_fpot_0_51Geometry.scale(0.5, 0.25, 0.3);
  }
  const mesh_fpot_0_51 = new THREE.Mesh(
    mesh_fpot_0_51Geometry,
    materialMap["pot"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_fpot_0_51.name = "Balcony planter";
  if (endpoint_fpot_0_51) {
    mesh_fpot_0_51.position.copy(endpoint_fpot_0_51.midpoint);
    mesh_fpot_0_51.quaternion.copy(endpoint_fpot_0_51.quaternion);
  }
  mesh_fpot_0_51.castShadow = options.castShadow ?? true;
  mesh_fpot_0_51.receiveShadow = options.receiveShadow ?? true;
  mesh_fpot_0_51.userData.sculptComponent = {"id": "fpot_0", "name": "Balcony planter", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab_0", "attachment": null, "dimensions": {"width": 0.5, "height": 0.25, "depth": 0.3, "units": "m", "confidence": 0.8}, "transform": {"position": [-1.4, 0.28000000000000025, 0.06999999999999999], "rotation": [-0.0, 0.0, -0.0], "scale": [0.5, 0.25, 0.3]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "fpot_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "pot"}}, "material": "pot", "materialLayers": ["pot"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "f-fpot_0", "kind": "contour", "description": "balcony planter outline"}], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.01, "normalPattern": "glazed tile with grout grooves", "displacementPattern": "", "occlusionPattern": "grout-line occlusion", "edgeWearPattern": "worn tile edges", "notes": "ceramic surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(232, 224, 204, 1.0)", "secondaryAlbedo": "rgba(232, 224, 204, 1.0)", "materialClass": "ceramic", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_fpot_0_51.add(mesh_fpot_0_51);
  meshes["fpot_0"] = mesh_fpot_0_51;
  colliders["fpot_0"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["fpot_0"] ??= [];
  destructionGroups["fpot_0"].push(node_fpot_0_51);

  const endpoint_fplant_0_52 = makeAttachmentEndpoint(null);
  const node_fplant_0_52 = new THREE.Group();
  node_fplant_0_52.name = "Balcony plant__pivot";
  node_fplant_0_52.scale.set(1, 1, 1);
  if (endpoint_fplant_0_52) {
    node_fplant_0_52.position.copy(endpoint_fplant_0_52.start);
    node_fplant_0_52.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_fplant_0_52.position.set(-1.4, 0.5499999999999998, 0.06999999999999999);
    node_fplant_0_52.rotation.set(-0.0, 0.0, -0.0);
  }
  node_fplant_0_52.userData.sculptComponent = {"id": "fplant_0", "name": "Balcony plant", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "sphere", "topologyClass": "continuous-sculpt", "topologyRationale": "foliage clump", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab_0", "attachment": null, "dimensions": {"width": 0.7, "height": 0.5, "depth": 0.4, "units": "m", "confidence": 0.8}, "transform": {"position": [-1.4, 0.5499999999999998, 0.06999999999999999], "rotation": [-0.0, 0.0, -0.0], "scale": [0.7, 0.5, 0.4]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "fplant_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "leaf"}}, "material": "leaf", "materialLayers": ["leaf"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "f-fplant_0", "kind": "contour", "description": "balcony plant outline"}], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.005, "normalPattern": "woven canvas weave", "displacementPattern": "", "occlusionPattern": "fold occlusion", "edgeWearPattern": "frayed hem", "notes": "fabric surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(90, 154, 58, 1.0)", "secondaryAlbedo": "rgba(90, 154, 58, 1.0)", "materialClass": "fabric", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_fplant_0_52.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "fplant_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "leaf"}};
  (nodes["slab_0"] ?? root).add(node_fplant_0_52);
  nodes["fplant_0"] = node_fplant_0_52;
  const mesh_fplant_0_52Geometry = endpoint_fplant_0_52
    ? new THREE.CylinderGeometry(endpoint_fplant_0_52.endRadius, endpoint_fplant_0_52.baseRadius, endpoint_fplant_0_52.length, 16, 6)
    : new THREE.SphereGeometry(0.5, 32, 20);
  if (!endpoint_fplant_0_52) {
    mesh_fplant_0_52Geometry.scale(0.7, 0.5, 0.4);
  }
  const mesh_fplant_0_52 = new THREE.Mesh(
    mesh_fplant_0_52Geometry,
    materialMap["leaf"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_fplant_0_52.name = "Balcony plant";
  if (endpoint_fplant_0_52) {
    mesh_fplant_0_52.position.copy(endpoint_fplant_0_52.midpoint);
    mesh_fplant_0_52.quaternion.copy(endpoint_fplant_0_52.quaternion);
  }
  mesh_fplant_0_52.castShadow = options.castShadow ?? true;
  mesh_fplant_0_52.receiveShadow = options.receiveShadow ?? true;
  mesh_fplant_0_52.userData.sculptComponent = {"id": "fplant_0", "name": "Balcony plant", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "sphere", "topologyClass": "continuous-sculpt", "topologyRationale": "foliage clump", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab_0", "attachment": null, "dimensions": {"width": 0.7, "height": 0.5, "depth": 0.4, "units": "m", "confidence": 0.8}, "transform": {"position": [-1.4, 0.5499999999999998, 0.06999999999999999], "rotation": [-0.0, 0.0, -0.0], "scale": [0.7, 0.5, 0.4]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "fplant_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "leaf"}}, "material": "leaf", "materialLayers": ["leaf"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "f-fplant_0", "kind": "contour", "description": "balcony plant outline"}], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.005, "normalPattern": "woven canvas weave", "displacementPattern": "", "occlusionPattern": "fold occlusion", "edgeWearPattern": "frayed hem", "notes": "fabric surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(90, 154, 58, 1.0)", "secondaryAlbedo": "rgba(90, 154, 58, 1.0)", "materialClass": "fabric", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_fplant_0_52.add(mesh_fplant_0_52);
  meshes["fplant_0"] = mesh_fplant_0_52;
  colliders["fplant_0"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["fplant_0"] ??= [];
  destructionGroups["fplant_0"].push(node_fplant_0_52);

  const endpoint_slab_1_53 = makeAttachmentEndpoint(null);
  const node_slab_1_53 = new THREE.Group();
  node_slab_1_53.name = "Floor slab band__pivot";
  node_slab_1_53.scale.set(1, 1, 1);
  if (endpoint_slab_1_53) {
    node_slab_1_53.position.copy(endpoint_slab_1_53.start);
    node_slab_1_53.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_slab_1_53.position.set(0.0, -0.15000000000000036, 4.85);
    node_slab_1_53.rotation.set(-0.0, 0.0, -0.0);
  }
  node_slab_1_53.userData.sculptComponent = {"id": "slab_1", "name": "Floor slab band", "level": "meso", "role": "body", "importance": 0.7, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shell", "attachment": null, "dimensions": {"width": 4.15, "height": 0.3, "depth": 0.45, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, -0.15000000000000036, 4.85], "rotation": [-0.0, 0.0, -0.0], "scale": [4.15, 0.3, 0.45]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "slab_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wall"}}, "material": "wall", "materialLayers": ["wall"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(226, 223, 217, 1.0)", "secondaryAlbedo": "rgba(216, 212, 204, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_slab_1_53.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "slab_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wall"}};
  (nodes["shell"] ?? root).add(node_slab_1_53);
  nodes["slab_1"] = node_slab_1_53;
  const mesh_slab_1_53Geometry = endpoint_slab_1_53
    ? new THREE.CylinderGeometry(endpoint_slab_1_53.endRadius, endpoint_slab_1_53.baseRadius, endpoint_slab_1_53.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_slab_1_53) {
    mesh_slab_1_53Geometry.scale(4.15, 0.3, 0.45);
  }
  const mesh_slab_1_53 = new THREE.Mesh(
    mesh_slab_1_53Geometry,
    materialMap["wall"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_slab_1_53.name = "Floor slab band";
  if (endpoint_slab_1_53) {
    mesh_slab_1_53.position.copy(endpoint_slab_1_53.midpoint);
    mesh_slab_1_53.quaternion.copy(endpoint_slab_1_53.quaternion);
  }
  mesh_slab_1_53.castShadow = options.castShadow ?? true;
  mesh_slab_1_53.receiveShadow = options.receiveShadow ?? true;
  mesh_slab_1_53.userData.sculptComponent = {"id": "slab_1", "name": "Floor slab band", "level": "meso", "role": "body", "importance": 0.7, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shell", "attachment": null, "dimensions": {"width": 4.15, "height": 0.3, "depth": 0.45, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, -0.15000000000000036, 4.85], "rotation": [-0.0, 0.0, -0.0], "scale": [4.15, 0.3, 0.45]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "slab_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wall"}}, "material": "wall", "materialLayers": ["wall"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(226, 223, 217, 1.0)", "secondaryAlbedo": "rgba(216, 212, 204, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_slab_1_53.add(mesh_slab_1_53);
  meshes["slab_1"] = mesh_slab_1_53;
  colliders["slab_1"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["slab_1"] ??= [];
  destructionGroups["slab_1"].push(node_slab_1_53);

  const endpoint_glaze_1_54 = makeAttachmentEndpoint(null);
  const node_glaze_1_54 = new THREE.Group();
  node_glaze_1_54.name = "Large glazed window__pivot";
  node_glaze_1_54.scale.set(1, 1, 1);
  if (endpoint_glaze_1_54) {
    node_glaze_1_54.position.copy(endpoint_glaze_1_54.start);
    node_glaze_1_54.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_glaze_1_54.position.set(0.0, 0.8999999999999995, 4.6499999999999995);
    node_glaze_1_54.rotation.set(-0.0, 0.0, -0.0);
  }
  node_glaze_1_54.userData.sculptComponent = {"id": "glaze_1", "name": "Large glazed window", "level": "meso", "role": "body", "importance": 0.85, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shell", "attachment": null, "dimensions": {"width": 3.3, "height": 1.75, "depth": 0.05, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, 0.8999999999999995, 4.6499999999999995], "rotation": [-0.0, 0.0, -0.0], "scale": [3.3, 1.75, 0.05]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "glaze_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "glass"}}, "material": "glass", "materialLayers": ["glass"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "mullions-1", "kind": "linework", "description": "black vertical mullions"}], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.0, "normalPattern": "", "displacementPattern": "", "occlusionPattern": "", "edgeWearPattern": "", "notes": "glass surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(201, 167, 122, 1.0)", "secondaryAlbedo": "rgba(201, 167, 122, 1.0)", "materialClass": "glass", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_glaze_1_54.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "glaze_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "glass"}};
  (nodes["shell"] ?? root).add(node_glaze_1_54);
  nodes["glaze_1"] = node_glaze_1_54;
  const mesh_glaze_1_54Geometry = endpoint_glaze_1_54
    ? new THREE.CylinderGeometry(endpoint_glaze_1_54.endRadius, endpoint_glaze_1_54.baseRadius, endpoint_glaze_1_54.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_glaze_1_54) {
    mesh_glaze_1_54Geometry.scale(3.3, 1.75, 0.05);
  }
  const mesh_glaze_1_54 = new THREE.Mesh(
    mesh_glaze_1_54Geometry,
    materialMap["glass"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_glaze_1_54.name = "Large glazed window";
  if (endpoint_glaze_1_54) {
    mesh_glaze_1_54.position.copy(endpoint_glaze_1_54.midpoint);
    mesh_glaze_1_54.quaternion.copy(endpoint_glaze_1_54.quaternion);
  }
  mesh_glaze_1_54.castShadow = options.castShadow ?? true;
  mesh_glaze_1_54.receiveShadow = options.receiveShadow ?? true;
  mesh_glaze_1_54.userData.sculptComponent = {"id": "glaze_1", "name": "Large glazed window", "level": "meso", "role": "body", "importance": 0.85, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shell", "attachment": null, "dimensions": {"width": 3.3, "height": 1.75, "depth": 0.05, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, 0.8999999999999995, 4.6499999999999995], "rotation": [-0.0, 0.0, -0.0], "scale": [3.3, 1.75, 0.05]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "glaze_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "glass"}}, "material": "glass", "materialLayers": ["glass"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "mullions-1", "kind": "linework", "description": "black vertical mullions"}], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.0, "normalPattern": "", "displacementPattern": "", "occlusionPattern": "", "edgeWearPattern": "", "notes": "glass surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(201, 167, 122, 1.0)", "secondaryAlbedo": "rgba(201, 167, 122, 1.0)", "materialClass": "glass", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_glaze_1_54.add(mesh_glaze_1_54);
  meshes["glaze_1"] = mesh_glaze_1_54;
  colliders["glaze_1"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["glaze_1"] ??= [];
  destructionGroups["glaze_1"].push(node_glaze_1_54);

  const endpoint_wframe_1_55 = makeAttachmentEndpoint(null);
  const node_wframe_1_55 = new THREE.Group();
  node_wframe_1_55.name = "Window frame head__pivot";
  node_wframe_1_55.scale.set(1, 1, 1);
  if (endpoint_wframe_1_55) {
    node_wframe_1_55.position.copy(endpoint_wframe_1_55.start);
    node_wframe_1_55.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_wframe_1_55.position.set(0.0, 0.9000000000000004, 0.03);
    node_wframe_1_55.rotation.set(-0.0, 0.0, -0.0);
  }
  node_wframe_1_55.userData.sculptComponent = {"id": "wframe_1", "name": "Window frame head", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "glaze_1", "attachment": null, "dimensions": {"width": 3.4, "height": 0.08, "depth": 0.08, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, 0.9000000000000004, 0.03], "rotation": [-0.0, 0.0, -0.0], "scale": [3.4, 0.08, 0.08]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "wframe_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "frame"}}, "material": "frame", "materialLayers": ["frame"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(46, 48, 51, 1.0)", "secondaryAlbedo": "rgba(46, 48, 51, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_wframe_1_55.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "wframe_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "frame"}};
  (nodes["glaze_1"] ?? root).add(node_wframe_1_55);
  nodes["wframe_1"] = node_wframe_1_55;
  const mesh_wframe_1_55Geometry = endpoint_wframe_1_55
    ? new THREE.CylinderGeometry(endpoint_wframe_1_55.endRadius, endpoint_wframe_1_55.baseRadius, endpoint_wframe_1_55.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_wframe_1_55) {
    mesh_wframe_1_55Geometry.scale(3.4, 0.08, 0.08);
  }
  const mesh_wframe_1_55 = new THREE.Mesh(
    mesh_wframe_1_55Geometry,
    materialMap["frame"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_wframe_1_55.name = "Window frame head";
  if (endpoint_wframe_1_55) {
    mesh_wframe_1_55.position.copy(endpoint_wframe_1_55.midpoint);
    mesh_wframe_1_55.quaternion.copy(endpoint_wframe_1_55.quaternion);
  }
  mesh_wframe_1_55.castShadow = options.castShadow ?? true;
  mesh_wframe_1_55.receiveShadow = options.receiveShadow ?? true;
  mesh_wframe_1_55.userData.sculptComponent = {"id": "wframe_1", "name": "Window frame head", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "glaze_1", "attachment": null, "dimensions": {"width": 3.4, "height": 0.08, "depth": 0.08, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, 0.9000000000000004, 0.03], "rotation": [-0.0, 0.0, -0.0], "scale": [3.4, 0.08, 0.08]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "wframe_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "frame"}}, "material": "frame", "materialLayers": ["frame"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(46, 48, 51, 1.0)", "secondaryAlbedo": "rgba(46, 48, 51, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_wframe_1_55.add(mesh_wframe_1_55);
  meshes["wframe_1"] = mesh_wframe_1_55;
  colliders["wframe_1"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["wframe_1"] ??= [];
  destructionGroups["wframe_1"].push(node_wframe_1_55);

  const endpoint_mullion_1_0_56 = makeAttachmentEndpoint(null);
  const node_mullion_1_0_56 = new THREE.Group();
  node_mullion_1_0_56.name = "Window mullion__pivot";
  node_mullion_1_0_56.scale.set(1, 1, 1);
  if (endpoint_mullion_1_0_56) {
    node_mullion_1_0_56.position.copy(endpoint_mullion_1_0_56.start);
    node_mullion_1_0_56.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_mullion_1_0_56.position.set(-1.65, 0.0, 0.03);
    node_mullion_1_0_56.rotation.set(-0.0, 0.0, -0.0);
  }
  node_mullion_1_0_56.userData.sculptComponent = {"id": "mullion_1_0", "name": "Window mullion", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "glaze_1", "attachment": null, "dimensions": {"width": 0.06, "height": 1.8, "depth": 0.07, "units": "m", "confidence": 0.8}, "transform": {"position": [-1.65, 0.0, 0.03], "rotation": [-0.0, 0.0, -0.0], "scale": [0.06, 1.8, 0.07]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "mullion_1_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "frame"}}, "material": "frame", "materialLayers": ["frame"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(46, 48, 51, 1.0)", "secondaryAlbedo": "rgba(46, 48, 51, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_mullion_1_0_56.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "mullion_1_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "frame"}};
  (nodes["glaze_1"] ?? root).add(node_mullion_1_0_56);
  nodes["mullion_1_0"] = node_mullion_1_0_56;
  const mesh_mullion_1_0_56Geometry = endpoint_mullion_1_0_56
    ? new THREE.CylinderGeometry(endpoint_mullion_1_0_56.endRadius, endpoint_mullion_1_0_56.baseRadius, endpoint_mullion_1_0_56.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_mullion_1_0_56) {
    mesh_mullion_1_0_56Geometry.scale(0.06, 1.8, 0.07);
  }
  const mesh_mullion_1_0_56 = new THREE.Mesh(
    mesh_mullion_1_0_56Geometry,
    materialMap["frame"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_mullion_1_0_56.name = "Window mullion";
  if (endpoint_mullion_1_0_56) {
    mesh_mullion_1_0_56.position.copy(endpoint_mullion_1_0_56.midpoint);
    mesh_mullion_1_0_56.quaternion.copy(endpoint_mullion_1_0_56.quaternion);
  }
  mesh_mullion_1_0_56.castShadow = options.castShadow ?? true;
  mesh_mullion_1_0_56.receiveShadow = options.receiveShadow ?? true;
  mesh_mullion_1_0_56.userData.sculptComponent = {"id": "mullion_1_0", "name": "Window mullion", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "glaze_1", "attachment": null, "dimensions": {"width": 0.06, "height": 1.8, "depth": 0.07, "units": "m", "confidence": 0.8}, "transform": {"position": [-1.65, 0.0, 0.03], "rotation": [-0.0, 0.0, -0.0], "scale": [0.06, 1.8, 0.07]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "mullion_1_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "frame"}}, "material": "frame", "materialLayers": ["frame"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(46, 48, 51, 1.0)", "secondaryAlbedo": "rgba(46, 48, 51, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_mullion_1_0_56.add(mesh_mullion_1_0_56);
  meshes["mullion_1_0"] = mesh_mullion_1_0_56;
  colliders["mullion_1_0"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["mullion_1_0"] ??= [];
  destructionGroups["mullion_1_0"].push(node_mullion_1_0_56);

  const endpoint_mullion_1_1_57 = makeAttachmentEndpoint(null);
  const node_mullion_1_1_57 = new THREE.Group();
  node_mullion_1_1_57.name = "Window mullion__pivot";
  node_mullion_1_1_57.scale.set(1, 1, 1);
  if (endpoint_mullion_1_1_57) {
    node_mullion_1_1_57.position.copy(endpoint_mullion_1_1_57.start);
    node_mullion_1_1_57.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_mullion_1_1_57.position.set(-0.825, 0.0, 0.03);
    node_mullion_1_1_57.rotation.set(-0.0, 0.0, -0.0);
  }
  node_mullion_1_1_57.userData.sculptComponent = {"id": "mullion_1_1", "name": "Window mullion", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "glaze_1", "attachment": null, "dimensions": {"width": 0.06, "height": 1.8, "depth": 0.07, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.825, 0.0, 0.03], "rotation": [-0.0, 0.0, -0.0], "scale": [0.06, 1.8, 0.07]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "mullion_1_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "frame"}}, "material": "frame", "materialLayers": ["frame"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(46, 48, 51, 1.0)", "secondaryAlbedo": "rgba(46, 48, 51, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_mullion_1_1_57.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "mullion_1_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "frame"}};
  (nodes["glaze_1"] ?? root).add(node_mullion_1_1_57);
  nodes["mullion_1_1"] = node_mullion_1_1_57;
  const mesh_mullion_1_1_57Geometry = endpoint_mullion_1_1_57
    ? new THREE.CylinderGeometry(endpoint_mullion_1_1_57.endRadius, endpoint_mullion_1_1_57.baseRadius, endpoint_mullion_1_1_57.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_mullion_1_1_57) {
    mesh_mullion_1_1_57Geometry.scale(0.06, 1.8, 0.07);
  }
  const mesh_mullion_1_1_57 = new THREE.Mesh(
    mesh_mullion_1_1_57Geometry,
    materialMap["frame"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_mullion_1_1_57.name = "Window mullion";
  if (endpoint_mullion_1_1_57) {
    mesh_mullion_1_1_57.position.copy(endpoint_mullion_1_1_57.midpoint);
    mesh_mullion_1_1_57.quaternion.copy(endpoint_mullion_1_1_57.quaternion);
  }
  mesh_mullion_1_1_57.castShadow = options.castShadow ?? true;
  mesh_mullion_1_1_57.receiveShadow = options.receiveShadow ?? true;
  mesh_mullion_1_1_57.userData.sculptComponent = {"id": "mullion_1_1", "name": "Window mullion", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "glaze_1", "attachment": null, "dimensions": {"width": 0.06, "height": 1.8, "depth": 0.07, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.825, 0.0, 0.03], "rotation": [-0.0, 0.0, -0.0], "scale": [0.06, 1.8, 0.07]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "mullion_1_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "frame"}}, "material": "frame", "materialLayers": ["frame"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(46, 48, 51, 1.0)", "secondaryAlbedo": "rgba(46, 48, 51, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_mullion_1_1_57.add(mesh_mullion_1_1_57);
  meshes["mullion_1_1"] = mesh_mullion_1_1_57;
  colliders["mullion_1_1"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["mullion_1_1"] ??= [];
  destructionGroups["mullion_1_1"].push(node_mullion_1_1_57);

  const endpoint_mullion_1_2_58 = makeAttachmentEndpoint(null);
  const node_mullion_1_2_58 = new THREE.Group();
  node_mullion_1_2_58.name = "Window mullion__pivot";
  node_mullion_1_2_58.scale.set(1, 1, 1);
  if (endpoint_mullion_1_2_58) {
    node_mullion_1_2_58.position.copy(endpoint_mullion_1_2_58.start);
    node_mullion_1_2_58.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_mullion_1_2_58.position.set(0.0, 0.0, 0.03);
    node_mullion_1_2_58.rotation.set(-0.0, 0.0, -0.0);
  }
  node_mullion_1_2_58.userData.sculptComponent = {"id": "mullion_1_2", "name": "Window mullion", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "glaze_1", "attachment": null, "dimensions": {"width": 0.06, "height": 1.8, "depth": 0.07, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, 0.0, 0.03], "rotation": [-0.0, 0.0, -0.0], "scale": [0.06, 1.8, 0.07]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "mullion_1_2", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "frame"}}, "material": "frame", "materialLayers": ["frame"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(46, 48, 51, 1.0)", "secondaryAlbedo": "rgba(46, 48, 51, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_mullion_1_2_58.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "mullion_1_2", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "frame"}};
  (nodes["glaze_1"] ?? root).add(node_mullion_1_2_58);
  nodes["mullion_1_2"] = node_mullion_1_2_58;
  const mesh_mullion_1_2_58Geometry = endpoint_mullion_1_2_58
    ? new THREE.CylinderGeometry(endpoint_mullion_1_2_58.endRadius, endpoint_mullion_1_2_58.baseRadius, endpoint_mullion_1_2_58.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_mullion_1_2_58) {
    mesh_mullion_1_2_58Geometry.scale(0.06, 1.8, 0.07);
  }
  const mesh_mullion_1_2_58 = new THREE.Mesh(
    mesh_mullion_1_2_58Geometry,
    materialMap["frame"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_mullion_1_2_58.name = "Window mullion";
  if (endpoint_mullion_1_2_58) {
    mesh_mullion_1_2_58.position.copy(endpoint_mullion_1_2_58.midpoint);
    mesh_mullion_1_2_58.quaternion.copy(endpoint_mullion_1_2_58.quaternion);
  }
  mesh_mullion_1_2_58.castShadow = options.castShadow ?? true;
  mesh_mullion_1_2_58.receiveShadow = options.receiveShadow ?? true;
  mesh_mullion_1_2_58.userData.sculptComponent = {"id": "mullion_1_2", "name": "Window mullion", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "glaze_1", "attachment": null, "dimensions": {"width": 0.06, "height": 1.8, "depth": 0.07, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, 0.0, 0.03], "rotation": [-0.0, 0.0, -0.0], "scale": [0.06, 1.8, 0.07]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "mullion_1_2", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "frame"}}, "material": "frame", "materialLayers": ["frame"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(46, 48, 51, 1.0)", "secondaryAlbedo": "rgba(46, 48, 51, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_mullion_1_2_58.add(mesh_mullion_1_2_58);
  meshes["mullion_1_2"] = mesh_mullion_1_2_58;
  colliders["mullion_1_2"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["mullion_1_2"] ??= [];
  destructionGroups["mullion_1_2"].push(node_mullion_1_2_58);

  const endpoint_mullion_1_3_59 = makeAttachmentEndpoint(null);
  const node_mullion_1_3_59 = new THREE.Group();
  node_mullion_1_3_59.name = "Window mullion__pivot";
  node_mullion_1_3_59.scale.set(1, 1, 1);
  if (endpoint_mullion_1_3_59) {
    node_mullion_1_3_59.position.copy(endpoint_mullion_1_3_59.start);
    node_mullion_1_3_59.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_mullion_1_3_59.position.set(0.8249999999999997, 0.0, 0.03);
    node_mullion_1_3_59.rotation.set(-0.0, 0.0, -0.0);
  }
  node_mullion_1_3_59.userData.sculptComponent = {"id": "mullion_1_3", "name": "Window mullion", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "glaze_1", "attachment": null, "dimensions": {"width": 0.06, "height": 1.8, "depth": 0.07, "units": "m", "confidence": 0.8}, "transform": {"position": [0.8249999999999997, 0.0, 0.03], "rotation": [-0.0, 0.0, -0.0], "scale": [0.06, 1.8, 0.07]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "mullion_1_3", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "frame"}}, "material": "frame", "materialLayers": ["frame"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(46, 48, 51, 1.0)", "secondaryAlbedo": "rgba(46, 48, 51, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_mullion_1_3_59.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "mullion_1_3", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "frame"}};
  (nodes["glaze_1"] ?? root).add(node_mullion_1_3_59);
  nodes["mullion_1_3"] = node_mullion_1_3_59;
  const mesh_mullion_1_3_59Geometry = endpoint_mullion_1_3_59
    ? new THREE.CylinderGeometry(endpoint_mullion_1_3_59.endRadius, endpoint_mullion_1_3_59.baseRadius, endpoint_mullion_1_3_59.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_mullion_1_3_59) {
    mesh_mullion_1_3_59Geometry.scale(0.06, 1.8, 0.07);
  }
  const mesh_mullion_1_3_59 = new THREE.Mesh(
    mesh_mullion_1_3_59Geometry,
    materialMap["frame"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_mullion_1_3_59.name = "Window mullion";
  if (endpoint_mullion_1_3_59) {
    mesh_mullion_1_3_59.position.copy(endpoint_mullion_1_3_59.midpoint);
    mesh_mullion_1_3_59.quaternion.copy(endpoint_mullion_1_3_59.quaternion);
  }
  mesh_mullion_1_3_59.castShadow = options.castShadow ?? true;
  mesh_mullion_1_3_59.receiveShadow = options.receiveShadow ?? true;
  mesh_mullion_1_3_59.userData.sculptComponent = {"id": "mullion_1_3", "name": "Window mullion", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "glaze_1", "attachment": null, "dimensions": {"width": 0.06, "height": 1.8, "depth": 0.07, "units": "m", "confidence": 0.8}, "transform": {"position": [0.8249999999999997, 0.0, 0.03], "rotation": [-0.0, 0.0, -0.0], "scale": [0.06, 1.8, 0.07]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "mullion_1_3", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "frame"}}, "material": "frame", "materialLayers": ["frame"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(46, 48, 51, 1.0)", "secondaryAlbedo": "rgba(46, 48, 51, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_mullion_1_3_59.add(mesh_mullion_1_3_59);
  meshes["mullion_1_3"] = mesh_mullion_1_3_59;
  colliders["mullion_1_3"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["mullion_1_3"] ??= [];
  destructionGroups["mullion_1_3"].push(node_mullion_1_3_59);

  const endpoint_mullion_1_4_60 = makeAttachmentEndpoint(null);
  const node_mullion_1_4_60 = new THREE.Group();
  node_mullion_1_4_60.name = "Window mullion__pivot";
  node_mullion_1_4_60.scale.set(1, 1, 1);
  if (endpoint_mullion_1_4_60) {
    node_mullion_1_4_60.position.copy(endpoint_mullion_1_4_60.start);
    node_mullion_1_4_60.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_mullion_1_4_60.position.set(1.65, 0.0, 0.03);
    node_mullion_1_4_60.rotation.set(-0.0, 0.0, -0.0);
  }
  node_mullion_1_4_60.userData.sculptComponent = {"id": "mullion_1_4", "name": "Window mullion", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "glaze_1", "attachment": null, "dimensions": {"width": 0.06, "height": 1.8, "depth": 0.07, "units": "m", "confidence": 0.8}, "transform": {"position": [1.65, 0.0, 0.03], "rotation": [-0.0, 0.0, -0.0], "scale": [0.06, 1.8, 0.07]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "mullion_1_4", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "frame"}}, "material": "frame", "materialLayers": ["frame"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(46, 48, 51, 1.0)", "secondaryAlbedo": "rgba(46, 48, 51, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_mullion_1_4_60.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "mullion_1_4", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "frame"}};
  (nodes["glaze_1"] ?? root).add(node_mullion_1_4_60);
  nodes["mullion_1_4"] = node_mullion_1_4_60;
  const mesh_mullion_1_4_60Geometry = endpoint_mullion_1_4_60
    ? new THREE.CylinderGeometry(endpoint_mullion_1_4_60.endRadius, endpoint_mullion_1_4_60.baseRadius, endpoint_mullion_1_4_60.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_mullion_1_4_60) {
    mesh_mullion_1_4_60Geometry.scale(0.06, 1.8, 0.07);
  }
  const mesh_mullion_1_4_60 = new THREE.Mesh(
    mesh_mullion_1_4_60Geometry,
    materialMap["frame"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_mullion_1_4_60.name = "Window mullion";
  if (endpoint_mullion_1_4_60) {
    mesh_mullion_1_4_60.position.copy(endpoint_mullion_1_4_60.midpoint);
    mesh_mullion_1_4_60.quaternion.copy(endpoint_mullion_1_4_60.quaternion);
  }
  mesh_mullion_1_4_60.castShadow = options.castShadow ?? true;
  mesh_mullion_1_4_60.receiveShadow = options.receiveShadow ?? true;
  mesh_mullion_1_4_60.userData.sculptComponent = {"id": "mullion_1_4", "name": "Window mullion", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "glaze_1", "attachment": null, "dimensions": {"width": 0.06, "height": 1.8, "depth": 0.07, "units": "m", "confidence": 0.8}, "transform": {"position": [1.65, 0.0, 0.03], "rotation": [-0.0, 0.0, -0.0], "scale": [0.06, 1.8, 0.07]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "mullion_1_4", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "frame"}}, "material": "frame", "materialLayers": ["frame"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(46, 48, 51, 1.0)", "secondaryAlbedo": "rgba(46, 48, 51, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_mullion_1_4_60.add(mesh_mullion_1_4_60);
  meshes["mullion_1_4"] = mesh_mullion_1_4_60;
  colliders["mullion_1_4"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["mullion_1_4"] ??= [];
  destructionGroups["mullion_1_4"].push(node_mullion_1_4_60);

  const endpoint_fpot_1_61 = makeAttachmentEndpoint(null);
  const node_fpot_1_61 = new THREE.Group();
  node_fpot_1_61.name = "Balcony planter__pivot";
  node_fpot_1_61.scale.set(1, 1, 1);
  if (endpoint_fpot_1_61) {
    node_fpot_1_61.position.copy(endpoint_fpot_1_61.start);
    node_fpot_1_61.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_fpot_1_61.position.set(1.2000000000000002, 0.28000000000000025, 0.06999999999999999);
    node_fpot_1_61.rotation.set(-0.0, 0.0, -0.0);
  }
  node_fpot_1_61.userData.sculptComponent = {"id": "fpot_1", "name": "Balcony planter", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab_1", "attachment": null, "dimensions": {"width": 0.5, "height": 0.25, "depth": 0.3, "units": "m", "confidence": 0.8}, "transform": {"position": [1.2000000000000002, 0.28000000000000025, 0.06999999999999999], "rotation": [-0.0, 0.0, -0.0], "scale": [0.5, 0.25, 0.3]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "fpot_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "pot"}}, "material": "pot", "materialLayers": ["pot"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.01, "normalPattern": "glazed tile with grout grooves", "displacementPattern": "", "occlusionPattern": "grout-line occlusion", "edgeWearPattern": "worn tile edges", "notes": "ceramic surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(232, 224, 204, 1.0)", "secondaryAlbedo": "rgba(232, 224, 204, 1.0)", "materialClass": "ceramic", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_fpot_1_61.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "fpot_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "pot"}};
  (nodes["slab_1"] ?? root).add(node_fpot_1_61);
  nodes["fpot_1"] = node_fpot_1_61;
  const mesh_fpot_1_61Geometry = endpoint_fpot_1_61
    ? new THREE.CylinderGeometry(endpoint_fpot_1_61.endRadius, endpoint_fpot_1_61.baseRadius, endpoint_fpot_1_61.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_fpot_1_61) {
    mesh_fpot_1_61Geometry.scale(0.5, 0.25, 0.3);
  }
  const mesh_fpot_1_61 = new THREE.Mesh(
    mesh_fpot_1_61Geometry,
    materialMap["pot"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_fpot_1_61.name = "Balcony planter";
  if (endpoint_fpot_1_61) {
    mesh_fpot_1_61.position.copy(endpoint_fpot_1_61.midpoint);
    mesh_fpot_1_61.quaternion.copy(endpoint_fpot_1_61.quaternion);
  }
  mesh_fpot_1_61.castShadow = options.castShadow ?? true;
  mesh_fpot_1_61.receiveShadow = options.receiveShadow ?? true;
  mesh_fpot_1_61.userData.sculptComponent = {"id": "fpot_1", "name": "Balcony planter", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab_1", "attachment": null, "dimensions": {"width": 0.5, "height": 0.25, "depth": 0.3, "units": "m", "confidence": 0.8}, "transform": {"position": [1.2000000000000002, 0.28000000000000025, 0.06999999999999999], "rotation": [-0.0, 0.0, -0.0], "scale": [0.5, 0.25, 0.3]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "fpot_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "pot"}}, "material": "pot", "materialLayers": ["pot"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.01, "normalPattern": "glazed tile with grout grooves", "displacementPattern": "", "occlusionPattern": "grout-line occlusion", "edgeWearPattern": "worn tile edges", "notes": "ceramic surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(232, 224, 204, 1.0)", "secondaryAlbedo": "rgba(232, 224, 204, 1.0)", "materialClass": "ceramic", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_fpot_1_61.add(mesh_fpot_1_61);
  meshes["fpot_1"] = mesh_fpot_1_61;
  colliders["fpot_1"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["fpot_1"] ??= [];
  destructionGroups["fpot_1"].push(node_fpot_1_61);

  const endpoint_fplant_1_62 = makeAttachmentEndpoint(null);
  const node_fplant_1_62 = new THREE.Group();
  node_fplant_1_62.name = "Balcony plant__pivot";
  node_fplant_1_62.scale.set(1, 1, 1);
  if (endpoint_fplant_1_62) {
    node_fplant_1_62.position.copy(endpoint_fplant_1_62.start);
    node_fplant_1_62.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_fplant_1_62.position.set(1.2000000000000002, 0.5499999999999998, 0.06999999999999999);
    node_fplant_1_62.rotation.set(-0.0, 0.0, -0.0);
  }
  node_fplant_1_62.userData.sculptComponent = {"id": "fplant_1", "name": "Balcony plant", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "sphere", "topologyClass": "continuous-sculpt", "topologyRationale": "foliage clump", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab_1", "attachment": null, "dimensions": {"width": 0.7, "height": 0.5, "depth": 0.4, "units": "m", "confidence": 0.8}, "transform": {"position": [1.2000000000000002, 0.5499999999999998, 0.06999999999999999], "rotation": [-0.0, 0.0, -0.0], "scale": [0.7, 0.5, 0.4]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "fplant_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "leaf"}}, "material": "leaf", "materialLayers": ["leaf"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.005, "normalPattern": "woven canvas weave", "displacementPattern": "", "occlusionPattern": "fold occlusion", "edgeWearPattern": "frayed hem", "notes": "fabric surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(90, 154, 58, 1.0)", "secondaryAlbedo": "rgba(90, 154, 58, 1.0)", "materialClass": "fabric", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_fplant_1_62.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "fplant_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "leaf"}};
  (nodes["slab_1"] ?? root).add(node_fplant_1_62);
  nodes["fplant_1"] = node_fplant_1_62;
  const mesh_fplant_1_62Geometry = endpoint_fplant_1_62
    ? new THREE.CylinderGeometry(endpoint_fplant_1_62.endRadius, endpoint_fplant_1_62.baseRadius, endpoint_fplant_1_62.length, 16, 6)
    : new THREE.SphereGeometry(0.5, 32, 20);
  if (!endpoint_fplant_1_62) {
    mesh_fplant_1_62Geometry.scale(0.7, 0.5, 0.4);
  }
  const mesh_fplant_1_62 = new THREE.Mesh(
    mesh_fplant_1_62Geometry,
    materialMap["leaf"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_fplant_1_62.name = "Balcony plant";
  if (endpoint_fplant_1_62) {
    mesh_fplant_1_62.position.copy(endpoint_fplant_1_62.midpoint);
    mesh_fplant_1_62.quaternion.copy(endpoint_fplant_1_62.quaternion);
  }
  mesh_fplant_1_62.castShadow = options.castShadow ?? true;
  mesh_fplant_1_62.receiveShadow = options.receiveShadow ?? true;
  mesh_fplant_1_62.userData.sculptComponent = {"id": "fplant_1", "name": "Balcony plant", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "sphere", "topologyClass": "continuous-sculpt", "topologyRationale": "foliage clump", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab_1", "attachment": null, "dimensions": {"width": 0.7, "height": 0.5, "depth": 0.4, "units": "m", "confidence": 0.8}, "transform": {"position": [1.2000000000000002, 0.5499999999999998, 0.06999999999999999], "rotation": [-0.0, 0.0, -0.0], "scale": [0.7, 0.5, 0.4]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "fplant_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "leaf"}}, "material": "leaf", "materialLayers": ["leaf"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.005, "normalPattern": "woven canvas weave", "displacementPattern": "", "occlusionPattern": "fold occlusion", "edgeWearPattern": "frayed hem", "notes": "fabric surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(90, 154, 58, 1.0)", "secondaryAlbedo": "rgba(90, 154, 58, 1.0)", "materialClass": "fabric", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_fplant_1_62.add(mesh_fplant_1_62);
  meshes["fplant_1"] = mesh_fplant_1_62;
  colliders["fplant_1"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["fplant_1"] ??= [];
  destructionGroups["fplant_1"].push(node_fplant_1_62);

  const endpoint_shop_glaze_63 = makeAttachmentEndpoint(null);
  const node_shop_glaze_63 = new THREE.Group();
  node_shop_glaze_63.name = "Cafe glass front__pivot";
  node_shop_glaze_63.scale.set(1, 1, 1);
  if (endpoint_shop_glaze_63) {
    node_shop_glaze_63.position.copy(endpoint_shop_glaze_63.start);
    node_shop_glaze_63.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_shop_glaze_63.position.set(0.0, -3.92, 4.7);
    node_shop_glaze_63.rotation.set(-0.0, 0.0, -0.0);
  }
  node_shop_glaze_63.userData.sculptComponent = {"id": "shop_glaze", "name": "Cafe glass front", "level": "meso", "role": "body", "importance": 0.85, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shell", "attachment": null, "dimensions": {"width": 3.4, "height": 2.05, "depth": 0.05, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, -3.92, 4.7], "rotation": [-0.0, 0.0, -0.0], "scale": [3.4, 2.05, 0.05]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "shop_glaze", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "glass"}}, "material": "glass", "materialLayers": ["glass"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.0, "normalPattern": "", "displacementPattern": "", "occlusionPattern": "", "edgeWearPattern": "", "notes": "glass surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(201, 167, 122, 1.0)", "secondaryAlbedo": "rgba(201, 167, 122, 1.0)", "materialClass": "glass", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_shop_glaze_63.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "shop_glaze", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "glass"}};
  (nodes["shell"] ?? root).add(node_shop_glaze_63);
  nodes["shop_glaze"] = node_shop_glaze_63;
  const mesh_shop_glaze_63Geometry = endpoint_shop_glaze_63
    ? new THREE.CylinderGeometry(endpoint_shop_glaze_63.endRadius, endpoint_shop_glaze_63.baseRadius, endpoint_shop_glaze_63.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_shop_glaze_63) {
    mesh_shop_glaze_63Geometry.scale(3.4, 2.05, 0.05);
  }
  const mesh_shop_glaze_63 = new THREE.Mesh(
    mesh_shop_glaze_63Geometry,
    materialMap["glass"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_shop_glaze_63.name = "Cafe glass front";
  if (endpoint_shop_glaze_63) {
    mesh_shop_glaze_63.position.copy(endpoint_shop_glaze_63.midpoint);
    mesh_shop_glaze_63.quaternion.copy(endpoint_shop_glaze_63.quaternion);
  }
  mesh_shop_glaze_63.castShadow = options.castShadow ?? true;
  mesh_shop_glaze_63.receiveShadow = options.receiveShadow ?? true;
  mesh_shop_glaze_63.userData.sculptComponent = {"id": "shop_glaze", "name": "Cafe glass front", "level": "meso", "role": "body", "importance": 0.85, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shell", "attachment": null, "dimensions": {"width": 3.4, "height": 2.05, "depth": 0.05, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, -3.92, 4.7], "rotation": [-0.0, 0.0, -0.0], "scale": [3.4, 2.05, 0.05]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "shop_glaze", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "glass"}}, "material": "glass", "materialLayers": ["glass"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.0, "normalPattern": "", "displacementPattern": "", "occlusionPattern": "", "edgeWearPattern": "", "notes": "glass surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(201, 167, 122, 1.0)", "secondaryAlbedo": "rgba(201, 167, 122, 1.0)", "materialClass": "glass", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_shop_glaze_63.add(mesh_shop_glaze_63);
  meshes["shop_glaze"] = mesh_shop_glaze_63;
  colliders["shop_glaze"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["shop_glaze"] ??= [];
  destructionGroups["shop_glaze"].push(node_shop_glaze_63);

  const endpoint_cmull_0_64 = makeAttachmentEndpoint(null);
  const node_cmull_0_64 = new THREE.Group();
  node_cmull_0_64.name = "Cafe door mullion__pivot";
  node_cmull_0_64.scale.set(1, 1, 1);
  if (endpoint_cmull_0_64) {
    node_cmull_0_64.position.copy(endpoint_cmull_0_64.start);
    node_cmull_0_64.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_cmull_0_64.position.set(-1.7, 0.0, 0.03);
    node_cmull_0_64.rotation.set(-0.0, 0.0, -0.0);
  }
  node_cmull_0_64.userData.sculptComponent = {"id": "cmull_0", "name": "Cafe door mullion", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shop_glaze", "attachment": null, "dimensions": {"width": 0.06, "height": 2.1, "depth": 0.07, "units": "m", "confidence": 0.8}, "transform": {"position": [-1.7, 0.0, 0.03], "rotation": [-0.0, 0.0, -0.0], "scale": [0.06, 2.1, 0.07]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "cmull_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "frame"}}, "material": "frame", "materialLayers": ["frame"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "f-cmull_0", "kind": "contour", "description": "cafe door mullion outline"}], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(46, 48, 51, 1.0)", "secondaryAlbedo": "rgba(46, 48, 51, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_cmull_0_64.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "cmull_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "frame"}};
  (nodes["shop_glaze"] ?? root).add(node_cmull_0_64);
  nodes["cmull_0"] = node_cmull_0_64;
  const mesh_cmull_0_64Geometry = endpoint_cmull_0_64
    ? new THREE.CylinderGeometry(endpoint_cmull_0_64.endRadius, endpoint_cmull_0_64.baseRadius, endpoint_cmull_0_64.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_cmull_0_64) {
    mesh_cmull_0_64Geometry.scale(0.06, 2.1, 0.07);
  }
  const mesh_cmull_0_64 = new THREE.Mesh(
    mesh_cmull_0_64Geometry,
    materialMap["frame"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_cmull_0_64.name = "Cafe door mullion";
  if (endpoint_cmull_0_64) {
    mesh_cmull_0_64.position.copy(endpoint_cmull_0_64.midpoint);
    mesh_cmull_0_64.quaternion.copy(endpoint_cmull_0_64.quaternion);
  }
  mesh_cmull_0_64.castShadow = options.castShadow ?? true;
  mesh_cmull_0_64.receiveShadow = options.receiveShadow ?? true;
  mesh_cmull_0_64.userData.sculptComponent = {"id": "cmull_0", "name": "Cafe door mullion", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shop_glaze", "attachment": null, "dimensions": {"width": 0.06, "height": 2.1, "depth": 0.07, "units": "m", "confidence": 0.8}, "transform": {"position": [-1.7, 0.0, 0.03], "rotation": [-0.0, 0.0, -0.0], "scale": [0.06, 2.1, 0.07]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "cmull_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "frame"}}, "material": "frame", "materialLayers": ["frame"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "f-cmull_0", "kind": "contour", "description": "cafe door mullion outline"}], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(46, 48, 51, 1.0)", "secondaryAlbedo": "rgba(46, 48, 51, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_cmull_0_64.add(mesh_cmull_0_64);
  meshes["cmull_0"] = mesh_cmull_0_64;
  colliders["cmull_0"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["cmull_0"] ??= [];
  destructionGroups["cmull_0"].push(node_cmull_0_64);

  const endpoint_cmull_1_65 = makeAttachmentEndpoint(null);
  const node_cmull_1_65 = new THREE.Group();
  node_cmull_1_65.name = "Cafe door mullion__pivot";
  node_cmull_1_65.scale.set(1, 1, 1);
  if (endpoint_cmull_1_65) {
    node_cmull_1_65.position.copy(endpoint_cmull_1_65.start);
    node_cmull_1_65.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_cmull_1_65.position.set(-0.85, 0.0, 0.03);
    node_cmull_1_65.rotation.set(-0.0, 0.0, -0.0);
  }
  node_cmull_1_65.userData.sculptComponent = {"id": "cmull_1", "name": "Cafe door mullion", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shop_glaze", "attachment": null, "dimensions": {"width": 0.06, "height": 2.1, "depth": 0.07, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.85, 0.0, 0.03], "rotation": [-0.0, 0.0, -0.0], "scale": [0.06, 2.1, 0.07]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "cmull_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "frame"}}, "material": "frame", "materialLayers": ["frame"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(46, 48, 51, 1.0)", "secondaryAlbedo": "rgba(46, 48, 51, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_cmull_1_65.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "cmull_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "frame"}};
  (nodes["shop_glaze"] ?? root).add(node_cmull_1_65);
  nodes["cmull_1"] = node_cmull_1_65;
  const mesh_cmull_1_65Geometry = endpoint_cmull_1_65
    ? new THREE.CylinderGeometry(endpoint_cmull_1_65.endRadius, endpoint_cmull_1_65.baseRadius, endpoint_cmull_1_65.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_cmull_1_65) {
    mesh_cmull_1_65Geometry.scale(0.06, 2.1, 0.07);
  }
  const mesh_cmull_1_65 = new THREE.Mesh(
    mesh_cmull_1_65Geometry,
    materialMap["frame"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_cmull_1_65.name = "Cafe door mullion";
  if (endpoint_cmull_1_65) {
    mesh_cmull_1_65.position.copy(endpoint_cmull_1_65.midpoint);
    mesh_cmull_1_65.quaternion.copy(endpoint_cmull_1_65.quaternion);
  }
  mesh_cmull_1_65.castShadow = options.castShadow ?? true;
  mesh_cmull_1_65.receiveShadow = options.receiveShadow ?? true;
  mesh_cmull_1_65.userData.sculptComponent = {"id": "cmull_1", "name": "Cafe door mullion", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shop_glaze", "attachment": null, "dimensions": {"width": 0.06, "height": 2.1, "depth": 0.07, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.85, 0.0, 0.03], "rotation": [-0.0, 0.0, -0.0], "scale": [0.06, 2.1, 0.07]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "cmull_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "frame"}}, "material": "frame", "materialLayers": ["frame"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(46, 48, 51, 1.0)", "secondaryAlbedo": "rgba(46, 48, 51, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_cmull_1_65.add(mesh_cmull_1_65);
  meshes["cmull_1"] = mesh_cmull_1_65;
  colliders["cmull_1"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["cmull_1"] ??= [];
  destructionGroups["cmull_1"].push(node_cmull_1_65);

  const endpoint_cmull_2_66 = makeAttachmentEndpoint(null);
  const node_cmull_2_66 = new THREE.Group();
  node_cmull_2_66.name = "Cafe door mullion__pivot";
  node_cmull_2_66.scale.set(1, 1, 1);
  if (endpoint_cmull_2_66) {
    node_cmull_2_66.position.copy(endpoint_cmull_2_66.start);
    node_cmull_2_66.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_cmull_2_66.position.set(0.0, 0.0, 0.03);
    node_cmull_2_66.rotation.set(-0.0, 0.0, -0.0);
  }
  node_cmull_2_66.userData.sculptComponent = {"id": "cmull_2", "name": "Cafe door mullion", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shop_glaze", "attachment": null, "dimensions": {"width": 0.06, "height": 2.1, "depth": 0.07, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, 0.0, 0.03], "rotation": [-0.0, 0.0, -0.0], "scale": [0.06, 2.1, 0.07]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "cmull_2", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "frame"}}, "material": "frame", "materialLayers": ["frame"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(46, 48, 51, 1.0)", "secondaryAlbedo": "rgba(46, 48, 51, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_cmull_2_66.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "cmull_2", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "frame"}};
  (nodes["shop_glaze"] ?? root).add(node_cmull_2_66);
  nodes["cmull_2"] = node_cmull_2_66;
  const mesh_cmull_2_66Geometry = endpoint_cmull_2_66
    ? new THREE.CylinderGeometry(endpoint_cmull_2_66.endRadius, endpoint_cmull_2_66.baseRadius, endpoint_cmull_2_66.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_cmull_2_66) {
    mesh_cmull_2_66Geometry.scale(0.06, 2.1, 0.07);
  }
  const mesh_cmull_2_66 = new THREE.Mesh(
    mesh_cmull_2_66Geometry,
    materialMap["frame"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_cmull_2_66.name = "Cafe door mullion";
  if (endpoint_cmull_2_66) {
    mesh_cmull_2_66.position.copy(endpoint_cmull_2_66.midpoint);
    mesh_cmull_2_66.quaternion.copy(endpoint_cmull_2_66.quaternion);
  }
  mesh_cmull_2_66.castShadow = options.castShadow ?? true;
  mesh_cmull_2_66.receiveShadow = options.receiveShadow ?? true;
  mesh_cmull_2_66.userData.sculptComponent = {"id": "cmull_2", "name": "Cafe door mullion", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shop_glaze", "attachment": null, "dimensions": {"width": 0.06, "height": 2.1, "depth": 0.07, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, 0.0, 0.03], "rotation": [-0.0, 0.0, -0.0], "scale": [0.06, 2.1, 0.07]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "cmull_2", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "frame"}}, "material": "frame", "materialLayers": ["frame"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(46, 48, 51, 1.0)", "secondaryAlbedo": "rgba(46, 48, 51, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_cmull_2_66.add(mesh_cmull_2_66);
  meshes["cmull_2"] = mesh_cmull_2_66;
  colliders["cmull_2"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["cmull_2"] ??= [];
  destructionGroups["cmull_2"].push(node_cmull_2_66);

  const endpoint_cmull_3_67 = makeAttachmentEndpoint(null);
  const node_cmull_3_67 = new THREE.Group();
  node_cmull_3_67.name = "Cafe door mullion__pivot";
  node_cmull_3_67.scale.set(1, 1, 1);
  if (endpoint_cmull_3_67) {
    node_cmull_3_67.position.copy(endpoint_cmull_3_67.start);
    node_cmull_3_67.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_cmull_3_67.position.set(0.8499999999999999, 0.0, 0.03);
    node_cmull_3_67.rotation.set(-0.0, 0.0, -0.0);
  }
  node_cmull_3_67.userData.sculptComponent = {"id": "cmull_3", "name": "Cafe door mullion", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shop_glaze", "attachment": null, "dimensions": {"width": 0.06, "height": 2.1, "depth": 0.07, "units": "m", "confidence": 0.8}, "transform": {"position": [0.8499999999999999, 0.0, 0.03], "rotation": [-0.0, 0.0, -0.0], "scale": [0.06, 2.1, 0.07]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "cmull_3", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "frame"}}, "material": "frame", "materialLayers": ["frame"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(46, 48, 51, 1.0)", "secondaryAlbedo": "rgba(46, 48, 51, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_cmull_3_67.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "cmull_3", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "frame"}};
  (nodes["shop_glaze"] ?? root).add(node_cmull_3_67);
  nodes["cmull_3"] = node_cmull_3_67;
  const mesh_cmull_3_67Geometry = endpoint_cmull_3_67
    ? new THREE.CylinderGeometry(endpoint_cmull_3_67.endRadius, endpoint_cmull_3_67.baseRadius, endpoint_cmull_3_67.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_cmull_3_67) {
    mesh_cmull_3_67Geometry.scale(0.06, 2.1, 0.07);
  }
  const mesh_cmull_3_67 = new THREE.Mesh(
    mesh_cmull_3_67Geometry,
    materialMap["frame"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_cmull_3_67.name = "Cafe door mullion";
  if (endpoint_cmull_3_67) {
    mesh_cmull_3_67.position.copy(endpoint_cmull_3_67.midpoint);
    mesh_cmull_3_67.quaternion.copy(endpoint_cmull_3_67.quaternion);
  }
  mesh_cmull_3_67.castShadow = options.castShadow ?? true;
  mesh_cmull_3_67.receiveShadow = options.receiveShadow ?? true;
  mesh_cmull_3_67.userData.sculptComponent = {"id": "cmull_3", "name": "Cafe door mullion", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shop_glaze", "attachment": null, "dimensions": {"width": 0.06, "height": 2.1, "depth": 0.07, "units": "m", "confidence": 0.8}, "transform": {"position": [0.8499999999999999, 0.0, 0.03], "rotation": [-0.0, 0.0, -0.0], "scale": [0.06, 2.1, 0.07]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "cmull_3", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "frame"}}, "material": "frame", "materialLayers": ["frame"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(46, 48, 51, 1.0)", "secondaryAlbedo": "rgba(46, 48, 51, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_cmull_3_67.add(mesh_cmull_3_67);
  meshes["cmull_3"] = mesh_cmull_3_67;
  colliders["cmull_3"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["cmull_3"] ??= [];
  destructionGroups["cmull_3"].push(node_cmull_3_67);

  const endpoint_cmull_4_68 = makeAttachmentEndpoint(null);
  const node_cmull_4_68 = new THREE.Group();
  node_cmull_4_68.name = "Cafe door mullion__pivot";
  node_cmull_4_68.scale.set(1, 1, 1);
  if (endpoint_cmull_4_68) {
    node_cmull_4_68.position.copy(endpoint_cmull_4_68.start);
    node_cmull_4_68.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_cmull_4_68.position.set(1.7, 0.0, 0.03);
    node_cmull_4_68.rotation.set(-0.0, 0.0, -0.0);
  }
  node_cmull_4_68.userData.sculptComponent = {"id": "cmull_4", "name": "Cafe door mullion", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shop_glaze", "attachment": null, "dimensions": {"width": 0.06, "height": 2.1, "depth": 0.07, "units": "m", "confidence": 0.8}, "transform": {"position": [1.7, 0.0, 0.03], "rotation": [-0.0, 0.0, -0.0], "scale": [0.06, 2.1, 0.07]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "cmull_4", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "frame"}}, "material": "frame", "materialLayers": ["frame"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(46, 48, 51, 1.0)", "secondaryAlbedo": "rgba(46, 48, 51, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_cmull_4_68.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "cmull_4", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "frame"}};
  (nodes["shop_glaze"] ?? root).add(node_cmull_4_68);
  nodes["cmull_4"] = node_cmull_4_68;
  const mesh_cmull_4_68Geometry = endpoint_cmull_4_68
    ? new THREE.CylinderGeometry(endpoint_cmull_4_68.endRadius, endpoint_cmull_4_68.baseRadius, endpoint_cmull_4_68.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_cmull_4_68) {
    mesh_cmull_4_68Geometry.scale(0.06, 2.1, 0.07);
  }
  const mesh_cmull_4_68 = new THREE.Mesh(
    mesh_cmull_4_68Geometry,
    materialMap["frame"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_cmull_4_68.name = "Cafe door mullion";
  if (endpoint_cmull_4_68) {
    mesh_cmull_4_68.position.copy(endpoint_cmull_4_68.midpoint);
    mesh_cmull_4_68.quaternion.copy(endpoint_cmull_4_68.quaternion);
  }
  mesh_cmull_4_68.castShadow = options.castShadow ?? true;
  mesh_cmull_4_68.receiveShadow = options.receiveShadow ?? true;
  mesh_cmull_4_68.userData.sculptComponent = {"id": "cmull_4", "name": "Cafe door mullion", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shop_glaze", "attachment": null, "dimensions": {"width": 0.06, "height": 2.1, "depth": 0.07, "units": "m", "confidence": 0.8}, "transform": {"position": [1.7, 0.0, 0.03], "rotation": [-0.0, 0.0, -0.0], "scale": [0.06, 2.1, 0.07]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "cmull_4", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "frame"}}, "material": "frame", "materialLayers": ["frame"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(46, 48, 51, 1.0)", "secondaryAlbedo": "rgba(46, 48, 51, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_cmull_4_68.add(mesh_cmull_4_68);
  meshes["cmull_4"] = mesh_cmull_4_68;
  colliders["cmull_4"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["cmull_4"] ??= [];
  destructionGroups["cmull_4"].push(node_cmull_4_68);

  const endpoint_sign_69 = makeAttachmentEndpoint(null);
  const node_sign_69 = new THREE.Group();
  node_sign_69.name = "Wood sign CA PHE__pivot";
  node_sign_69.scale.set(1, 1, 1);
  if (endpoint_sign_69) {
    node_sign_69.position.copy(endpoint_sign_69.start);
    node_sign_69.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_sign_69.position.set(0.0, -2.65, 4.85);
    node_sign_69.rotation.set(-0.0, 0.0, -0.0);
  }
  node_sign_69.userData.sculptComponent = {"id": "sign", "name": "Wood sign CA PHE", "level": "meso", "role": "body", "importance": 0.85, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shell", "attachment": null, "dimensions": {"width": 3.5, "height": 0.55, "depth": 0.08, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, -2.65, 4.85], "rotation": [-0.0, 0.0, -0.0], "scale": [3.5, 0.55, 0.08]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "sign", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "sign"}}, "material": "sign", "materialLayers": ["sign"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "cafe-text", "kind": "linework", "description": "cream letters CA PHE"}], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(107, 64, 40, 1.0)", "secondaryAlbedo": "rgba(107, 64, 40, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}, "uvContract": {"status": "unwrapped", "strategy": "generated procedural coordinates", "materialId": "sign"}, "materialRegions": [{"regionId": "sign", "materialId": "sign", "profileId": "wood.unfinished", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-trang-san-thuong\\/lab-i2t/nhatrang/material-evidence/04-sign.png", "bbox": {"x": 235, "y": 400, "width": 30, "height": 25}, "sourceWidth": 656, "sourceHeight": 599, "loaderWarnings": [], "coverage": 0.0019}}]};
  node_sign_69.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "sign", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "sign"}};
  (nodes["shell"] ?? root).add(node_sign_69);
  nodes["sign"] = node_sign_69;
  const mesh_sign_69Geometry = endpoint_sign_69
    ? new THREE.CylinderGeometry(endpoint_sign_69.endRadius, endpoint_sign_69.baseRadius, endpoint_sign_69.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_sign_69) {
    mesh_sign_69Geometry.scale(3.5, 0.55, 0.08);
  }
  const mesh_sign_69 = new THREE.Mesh(
    mesh_sign_69Geometry,
    materialMap["sign"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_sign_69.name = "Wood sign CA PHE";
  if (endpoint_sign_69) {
    mesh_sign_69.position.copy(endpoint_sign_69.midpoint);
    mesh_sign_69.quaternion.copy(endpoint_sign_69.quaternion);
  }
  mesh_sign_69.castShadow = options.castShadow ?? true;
  mesh_sign_69.receiveShadow = options.receiveShadow ?? true;
  mesh_sign_69.userData.sculptComponent = {"id": "sign", "name": "Wood sign CA PHE", "level": "meso", "role": "body", "importance": 0.85, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shell", "attachment": null, "dimensions": {"width": 3.5, "height": 0.55, "depth": 0.08, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, -2.65, 4.85], "rotation": [-0.0, 0.0, -0.0], "scale": [3.5, 0.55, 0.08]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "sign", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "sign"}}, "material": "sign", "materialLayers": ["sign"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "cafe-text", "kind": "linework", "description": "cream letters CA PHE"}], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(107, 64, 40, 1.0)", "secondaryAlbedo": "rgba(107, 64, 40, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}, "uvContract": {"status": "unwrapped", "strategy": "generated procedural coordinates", "materialId": "sign"}, "materialRegions": [{"regionId": "sign", "materialId": "sign", "profileId": "wood.unfinished", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-trang-san-thuong\\/lab-i2t/nhatrang/material-evidence/04-sign.png", "bbox": {"x": 235, "y": 400, "width": 30, "height": 25}, "sourceWidth": 656, "sourceHeight": 599, "loaderWarnings": [], "coverage": 0.0019}}]};
  node_sign_69.add(mesh_sign_69);
  meshes["sign"] = mesh_sign_69;
  colliders["sign"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["sign"] ??= [];
  destructionGroups["sign"].push(node_sign_69);

  const endpoint_sign_text_70 = makeAttachmentEndpoint(null);
  const node_sign_text_70 = new THREE.Group();
  node_sign_text_70.name = "Sign lettering block__pivot";
  node_sign_text_70.scale.set(1, 1, 1);
  if (endpoint_sign_text_70) {
    node_sign_text_70.position.copy(endpoint_sign_text_70.start);
    node_sign_text_70.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_sign_text_70.position.set(0.0, 0.0, 0.05);
    node_sign_text_70.rotation.set(-0.0, 0.0, -0.0);
  }
  node_sign_text_70.userData.sculptComponent = {"id": "sign_text", "name": "Sign lettering block", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "sign", "attachment": null, "dimensions": {"width": 1.6, "height": 0.25, "depth": 0.02, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, 0.0, 0.05], "rotation": [-0.0, 0.0, -0.0], "scale": [1.6, 0.25, 0.02]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "sign_text", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "signtxt"}}, "material": "signtxt", "materialLayers": ["signtxt"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "f-sign_text", "kind": "contour", "description": "sign lettering block outline"}], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.002, "normalPattern": "moulded plastic", "displacementPattern": "", "occlusionPattern": "contact shadow", "edgeWearPattern": "scuffs", "notes": "plastic surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(244, 234, 210, 1.0)", "secondaryAlbedo": "rgba(244, 234, 210, 1.0)", "materialClass": "plastic", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}, "uvContract": {"status": "unwrapped", "strategy": "generated procedural coordinates", "materialId": "signtxt"}, "materialRegions": [{"regionId": "signtxt", "materialId": "signtxt", "profileId": "plastic.matte", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-trang-san-thuong\\/lab-i2t/nhatrang/material-evidence/05-signtxt.png", "bbox": {"x": 290, "y": 405, "width": 15, "height": 12}, "sourceWidth": 656, "sourceHeight": 599, "loaderWarnings": [], "coverage": 0.0005}}]};
  node_sign_text_70.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "sign_text", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "signtxt"}};
  (nodes["sign"] ?? root).add(node_sign_text_70);
  nodes["sign_text"] = node_sign_text_70;
  const mesh_sign_text_70Geometry = endpoint_sign_text_70
    ? new THREE.CylinderGeometry(endpoint_sign_text_70.endRadius, endpoint_sign_text_70.baseRadius, endpoint_sign_text_70.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_sign_text_70) {
    mesh_sign_text_70Geometry.scale(1.6, 0.25, 0.02);
  }
  const mesh_sign_text_70 = new THREE.Mesh(
    mesh_sign_text_70Geometry,
    materialMap["signtxt"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_sign_text_70.name = "Sign lettering block";
  if (endpoint_sign_text_70) {
    mesh_sign_text_70.position.copy(endpoint_sign_text_70.midpoint);
    mesh_sign_text_70.quaternion.copy(endpoint_sign_text_70.quaternion);
  }
  mesh_sign_text_70.castShadow = options.castShadow ?? true;
  mesh_sign_text_70.receiveShadow = options.receiveShadow ?? true;
  mesh_sign_text_70.userData.sculptComponent = {"id": "sign_text", "name": "Sign lettering block", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "sign", "attachment": null, "dimensions": {"width": 1.6, "height": 0.25, "depth": 0.02, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, 0.0, 0.05], "rotation": [-0.0, 0.0, -0.0], "scale": [1.6, 0.25, 0.02]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "sign_text", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "signtxt"}}, "material": "signtxt", "materialLayers": ["signtxt"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "f-sign_text", "kind": "contour", "description": "sign lettering block outline"}], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.002, "normalPattern": "moulded plastic", "displacementPattern": "", "occlusionPattern": "contact shadow", "edgeWearPattern": "scuffs", "notes": "plastic surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(244, 234, 210, 1.0)", "secondaryAlbedo": "rgba(244, 234, 210, 1.0)", "materialClass": "plastic", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}, "uvContract": {"status": "unwrapped", "strategy": "generated procedural coordinates", "materialId": "signtxt"}, "materialRegions": [{"regionId": "signtxt", "materialId": "signtxt", "profileId": "plastic.matte", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-trang-san-thuong\\/lab-i2t/nhatrang/material-evidence/05-signtxt.png", "bbox": {"x": 290, "y": 405, "width": 15, "height": 12}, "sourceWidth": 656, "sourceHeight": 599, "loaderWarnings": [], "coverage": 0.0005}}]};
  node_sign_text_70.add(mesh_sign_text_70);
  meshes["sign_text"] = mesh_sign_text_70;
  colliders["sign_text"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["sign_text"] ??= [];
  destructionGroups["sign_text"].push(node_sign_text_70);

  const endpoint_wlamp_0_71 = makeAttachmentEndpoint(null);
  const node_wlamp_0_71 = new THREE.Group();
  node_wlamp_0_71.name = "Wall gooseneck lamp__pivot";
  node_wlamp_0_71.scale.set(1, 1, 1);
  if (endpoint_wlamp_0_71) {
    node_wlamp_0_71.position.copy(endpoint_wlamp_0_71.start);
    node_wlamp_0_71.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_wlamp_0_71.position.set(-1.6, -0.050000000000000266, 0.2);
    node_wlamp_0_71.rotation.set(-0.0, 0.0, -0.0);
  }
  node_wlamp_0_71.userData.sculptComponent = {"id": "wlamp_0", "name": "Wall gooseneck lamp", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "sphere", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "sign", "attachment": null, "dimensions": {"width": 0.25, "height": 0.18, "depth": 0.25, "units": "m", "confidence": 0.8}, "transform": {"position": [-1.6, -0.050000000000000266, 0.2], "rotation": [-0.0, 0.0, -0.0], "scale": [0.25, 0.18, 0.25]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "wlamp_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "lamp"}}, "material": "lamp", "materialLayers": ["lamp"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "f-wlamp_0", "kind": "contour", "description": "wall gooseneck lamp outline"}], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.002, "normalPattern": "moulded plastic", "displacementPattern": "", "occlusionPattern": "contact shadow", "edgeWearPattern": "scuffs", "notes": "plastic surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(242, 192, 72, 1.0)", "secondaryAlbedo": "rgba(242, 192, 72, 1.0)", "materialClass": "plastic", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}, "uvContract": {"status": "unwrapped", "strategy": "generated procedural coordinates", "materialId": "lamp"}, "materialRegions": [{"regionId": "lamp", "materialId": "lamp", "profileId": "plastic.matte", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-trang-san-thuong\\/lab-i2t/nhatrang/material-evidence/06-lamp.png", "bbox": {"x": 227, "y": 403, "width": 10, "height": 10}, "sourceWidth": 656, "sourceHeight": 599, "loaderWarnings": [], "coverage": 0.0003}}]};
  node_wlamp_0_71.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "wlamp_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "lamp"}};
  (nodes["sign"] ?? root).add(node_wlamp_0_71);
  nodes["wlamp_0"] = node_wlamp_0_71;
  const mesh_wlamp_0_71Geometry = endpoint_wlamp_0_71
    ? new THREE.CylinderGeometry(endpoint_wlamp_0_71.endRadius, endpoint_wlamp_0_71.baseRadius, endpoint_wlamp_0_71.length, 16, 6)
    : new THREE.SphereGeometry(0.5, 32, 20);
  if (!endpoint_wlamp_0_71) {
    mesh_wlamp_0_71Geometry.scale(0.25, 0.18, 0.25);
  }
  const mesh_wlamp_0_71 = new THREE.Mesh(
    mesh_wlamp_0_71Geometry,
    materialMap["lamp"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_wlamp_0_71.name = "Wall gooseneck lamp";
  if (endpoint_wlamp_0_71) {
    mesh_wlamp_0_71.position.copy(endpoint_wlamp_0_71.midpoint);
    mesh_wlamp_0_71.quaternion.copy(endpoint_wlamp_0_71.quaternion);
  }
  mesh_wlamp_0_71.castShadow = options.castShadow ?? true;
  mesh_wlamp_0_71.receiveShadow = options.receiveShadow ?? true;
  mesh_wlamp_0_71.userData.sculptComponent = {"id": "wlamp_0", "name": "Wall gooseneck lamp", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "sphere", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "sign", "attachment": null, "dimensions": {"width": 0.25, "height": 0.18, "depth": 0.25, "units": "m", "confidence": 0.8}, "transform": {"position": [-1.6, -0.050000000000000266, 0.2], "rotation": [-0.0, 0.0, -0.0], "scale": [0.25, 0.18, 0.25]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "wlamp_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "lamp"}}, "material": "lamp", "materialLayers": ["lamp"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "f-wlamp_0", "kind": "contour", "description": "wall gooseneck lamp outline"}], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.002, "normalPattern": "moulded plastic", "displacementPattern": "", "occlusionPattern": "contact shadow", "edgeWearPattern": "scuffs", "notes": "plastic surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(242, 192, 72, 1.0)", "secondaryAlbedo": "rgba(242, 192, 72, 1.0)", "materialClass": "plastic", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}, "uvContract": {"status": "unwrapped", "strategy": "generated procedural coordinates", "materialId": "lamp"}, "materialRegions": [{"regionId": "lamp", "materialId": "lamp", "profileId": "plastic.matte", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-trang-san-thuong\\/lab-i2t/nhatrang/material-evidence/06-lamp.png", "bbox": {"x": 227, "y": 403, "width": 10, "height": 10}, "sourceWidth": 656, "sourceHeight": 599, "loaderWarnings": [], "coverage": 0.0003}}]};
  node_wlamp_0_71.add(mesh_wlamp_0_71);
  meshes["wlamp_0"] = mesh_wlamp_0_71;
  colliders["wlamp_0"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["wlamp_0"] ??= [];
  destructionGroups["wlamp_0"].push(node_wlamp_0_71);

  const attachment_gpot_0_72 = {"parentId": "plinth", "parentSocket": "plinth-surface", "localStart": [-1.85, 0.145, 4.85], "localEnd": [-1.85, 0.595, 4.85], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.2, "endRadius": 0.2, "evidenceRefs": ["full-object"]};
  const endpoint_gpot_0_72 = makeAttachmentEndpoint(attachment_gpot_0_72);
  const node_gpot_0_72 = new THREE.Group();
  node_gpot_0_72.name = "Entrance planter__pivot";
  node_gpot_0_72.scale.set(1, 1, 1);
  if (endpoint_gpot_0_72) {
    node_gpot_0_72.position.copy(endpoint_gpot_0_72.start);
    node_gpot_0_72.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_gpot_0_72.position.set(-1.85, 0.37, 4.85);
    node_gpot_0_72.rotation.set(0.0, 0.0, 0.0);
  }
  node_gpot_0_72.userData.sculptComponent = {"id": "gpot_0", "name": "Entrance planter", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "plinth", "attachment": {"parentId": "plinth", "parentSocket": "plinth-surface", "localStart": [-1.85, 0.145, 4.85], "localEnd": [-1.85, 0.595, 4.85], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.2, "endRadius": 0.2, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.4, "height": 0.45, "depth": 0.4, "units": "m", "confidence": 0.8}, "transform": {"position": [-1.85, 0.37, 4.85], "rotation": [0, 0, 0], "scale": [0.4, 0.45, 0.4]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "gpot_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "pot"}}, "material": "pot", "materialLayers": ["pot"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "f-gpot_0", "kind": "contour", "description": "entrance planter outline"}], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.01, "normalPattern": "glazed tile with grout grooves", "displacementPattern": "", "occlusionPattern": "grout-line occlusion", "edgeWearPattern": "worn tile edges", "notes": "ceramic surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(232, 224, 204, 1.0)", "secondaryAlbedo": "rgba(232, 224, 204, 1.0)", "materialClass": "ceramic", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}, "uvContract": {"status": "unwrapped", "strategy": "generated procedural coordinates", "materialId": "pot"}, "materialRegions": [{"regionId": "pot", "materialId": "pot", "profileId": "stone.natural", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-trang-san-thuong\\/lab-i2t/nhatrang/material-evidence/11-pot.png", "bbox": {"x": 215, "y": 530, "width": 15, "height": 20}, "sourceWidth": 656, "sourceHeight": 599, "loaderWarnings": [], "coverage": 0.0008}}]};
  node_gpot_0_72.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "gpot_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "pot"}};
  (nodes["plinth"] ?? root).add(node_gpot_0_72);
  nodes["gpot_0"] = node_gpot_0_72;
  const mesh_gpot_0_72Geometry = endpoint_gpot_0_72
    ? new THREE.CylinderGeometry(endpoint_gpot_0_72.endRadius, endpoint_gpot_0_72.baseRadius, endpoint_gpot_0_72.length, 16, 6)
    : new THREE.CylinderGeometry(0.5, 0.5, 1, 24, 8);
  if (!endpoint_gpot_0_72) {
    mesh_gpot_0_72Geometry.scale(0.4, 0.45, 0.4);
  }
  const mesh_gpot_0_72 = new THREE.Mesh(
    mesh_gpot_0_72Geometry,
    materialMap["pot"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_gpot_0_72.name = "Entrance planter";
  if (endpoint_gpot_0_72) {
    mesh_gpot_0_72.position.copy(endpoint_gpot_0_72.midpoint);
    mesh_gpot_0_72.quaternion.copy(endpoint_gpot_0_72.quaternion);
  }
  mesh_gpot_0_72.castShadow = options.castShadow ?? true;
  mesh_gpot_0_72.receiveShadow = options.receiveShadow ?? true;
  mesh_gpot_0_72.userData.sculptComponent = {"id": "gpot_0", "name": "Entrance planter", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "plinth", "attachment": {"parentId": "plinth", "parentSocket": "plinth-surface", "localStart": [-1.85, 0.145, 4.85], "localEnd": [-1.85, 0.595, 4.85], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.2, "endRadius": 0.2, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.4, "height": 0.45, "depth": 0.4, "units": "m", "confidence": 0.8}, "transform": {"position": [-1.85, 0.37, 4.85], "rotation": [0, 0, 0], "scale": [0.4, 0.45, 0.4]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "gpot_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "pot"}}, "material": "pot", "materialLayers": ["pot"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "f-gpot_0", "kind": "contour", "description": "entrance planter outline"}], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.01, "normalPattern": "glazed tile with grout grooves", "displacementPattern": "", "occlusionPattern": "grout-line occlusion", "edgeWearPattern": "worn tile edges", "notes": "ceramic surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(232, 224, 204, 1.0)", "secondaryAlbedo": "rgba(232, 224, 204, 1.0)", "materialClass": "ceramic", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}, "uvContract": {"status": "unwrapped", "strategy": "generated procedural coordinates", "materialId": "pot"}, "materialRegions": [{"regionId": "pot", "materialId": "pot", "profileId": "stone.natural", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-trang-san-thuong\\/lab-i2t/nhatrang/material-evidence/11-pot.png", "bbox": {"x": 215, "y": 530, "width": 15, "height": 20}, "sourceWidth": 656, "sourceHeight": 599, "loaderWarnings": [], "coverage": 0.0008}}]};
  node_gpot_0_72.add(mesh_gpot_0_72);
  meshes["gpot_0"] = mesh_gpot_0_72;
  colliders["gpot_0"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["gpot_0"] ??= [];
  destructionGroups["gpot_0"].push(node_gpot_0_72);

  const endpoint_gplant_0_73 = makeAttachmentEndpoint(null);
  const node_gplant_0_73 = new THREE.Group();
  node_gplant_0_73.name = "Entrance plant__pivot";
  node_gplant_0_73.scale.set(1, 1, 1);
  if (endpoint_gplant_0_73) {
    node_gplant_0_73.position.copy(endpoint_gplant_0_73.start);
    node_gplant_0_73.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_gplant_0_73.position.set(-1.85, 0.9, 4.85);
    node_gplant_0_73.rotation.set(-0.0, 0.0, -0.0);
  }
  node_gplant_0_73.userData.sculptComponent = {"id": "gplant_0", "name": "Entrance plant", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "sphere", "topologyClass": "continuous-sculpt", "topologyRationale": "foliage clump", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "plinth", "attachment": null, "dimensions": {"width": 0.85, "height": 0.8, "depth": 0.6, "units": "m", "confidence": 0.8}, "transform": {"position": [-1.85, 0.9, 4.85], "rotation": [-0.0, 0.0, -0.0], "scale": [0.85, 0.8, 0.6]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "gplant_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "leaf"}}, "material": "leaf", "materialLayers": ["leaf"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.005, "normalPattern": "woven canvas weave", "displacementPattern": "", "occlusionPattern": "fold occlusion", "edgeWearPattern": "frayed hem", "notes": "fabric surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(90, 154, 58, 1.0)", "secondaryAlbedo": "rgba(90, 154, 58, 1.0)", "materialClass": "fabric", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}, "uvContract": {"status": "unwrapped", "strategy": "generated procedural coordinates", "materialId": "leaf"}, "materialRegions": [{"regionId": "leaf", "materialId": "leaf", "profileId": "fabric.woven-matte", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-trang-san-thuong\\/lab-i2t/nhatrang/material-evidence/10-leaf.png", "bbox": {"x": 205, "y": 495, "width": 30, "height": 25}, "sourceWidth": 656, "sourceHeight": 599, "loaderWarnings": [], "coverage": 0.0019}}]};
  node_gplant_0_73.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "gplant_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "leaf"}};
  (nodes["plinth"] ?? root).add(node_gplant_0_73);
  nodes["gplant_0"] = node_gplant_0_73;
  const mesh_gplant_0_73Geometry = endpoint_gplant_0_73
    ? new THREE.CylinderGeometry(endpoint_gplant_0_73.endRadius, endpoint_gplant_0_73.baseRadius, endpoint_gplant_0_73.length, 16, 6)
    : new THREE.SphereGeometry(0.5, 32, 20);
  if (!endpoint_gplant_0_73) {
    mesh_gplant_0_73Geometry.scale(0.85, 0.8, 0.6);
  }
  const mesh_gplant_0_73 = new THREE.Mesh(
    mesh_gplant_0_73Geometry,
    materialMap["leaf"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_gplant_0_73.name = "Entrance plant";
  if (endpoint_gplant_0_73) {
    mesh_gplant_0_73.position.copy(endpoint_gplant_0_73.midpoint);
    mesh_gplant_0_73.quaternion.copy(endpoint_gplant_0_73.quaternion);
  }
  mesh_gplant_0_73.castShadow = options.castShadow ?? true;
  mesh_gplant_0_73.receiveShadow = options.receiveShadow ?? true;
  mesh_gplant_0_73.userData.sculptComponent = {"id": "gplant_0", "name": "Entrance plant", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "sphere", "topologyClass": "continuous-sculpt", "topologyRationale": "foliage clump", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "plinth", "attachment": null, "dimensions": {"width": 0.85, "height": 0.8, "depth": 0.6, "units": "m", "confidence": 0.8}, "transform": {"position": [-1.85, 0.9, 4.85], "rotation": [-0.0, 0.0, -0.0], "scale": [0.85, 0.8, 0.6]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "gplant_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "leaf"}}, "material": "leaf", "materialLayers": ["leaf"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.005, "normalPattern": "woven canvas weave", "displacementPattern": "", "occlusionPattern": "fold occlusion", "edgeWearPattern": "frayed hem", "notes": "fabric surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(90, 154, 58, 1.0)", "secondaryAlbedo": "rgba(90, 154, 58, 1.0)", "materialClass": "fabric", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}, "uvContract": {"status": "unwrapped", "strategy": "generated procedural coordinates", "materialId": "leaf"}, "materialRegions": [{"regionId": "leaf", "materialId": "leaf", "profileId": "fabric.woven-matte", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-trang-san-thuong\\/lab-i2t/nhatrang/material-evidence/10-leaf.png", "bbox": {"x": 205, "y": 495, "width": 30, "height": 25}, "sourceWidth": 656, "sourceHeight": 599, "loaderWarnings": [], "coverage": 0.0019}}]};
  node_gplant_0_73.add(mesh_gplant_0_73);
  meshes["gplant_0"] = mesh_gplant_0_73;
  colliders["gplant_0"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["gplant_0"] ??= [];
  destructionGroups["gplant_0"].push(node_gplant_0_73);

  const endpoint_wlamp_1_74 = makeAttachmentEndpoint(null);
  const node_wlamp_1_74 = new THREE.Group();
  node_wlamp_1_74.name = "Wall gooseneck lamp__pivot";
  node_wlamp_1_74.scale.set(1, 1, 1);
  if (endpoint_wlamp_1_74) {
    node_wlamp_1_74.position.copy(endpoint_wlamp_1_74.start);
    node_wlamp_1_74.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_wlamp_1_74.position.set(1.6, -0.050000000000000266, 0.2);
    node_wlamp_1_74.rotation.set(-0.0, 0.0, -0.0);
  }
  node_wlamp_1_74.userData.sculptComponent = {"id": "wlamp_1", "name": "Wall gooseneck lamp", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "sphere", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "sign", "attachment": null, "dimensions": {"width": 0.25, "height": 0.18, "depth": 0.25, "units": "m", "confidence": 0.8}, "transform": {"position": [1.6, -0.050000000000000266, 0.2], "rotation": [-0.0, 0.0, -0.0], "scale": [0.25, 0.18, 0.25]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "wlamp_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "lamp"}}, "material": "lamp", "materialLayers": ["lamp"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.002, "normalPattern": "moulded plastic", "displacementPattern": "", "occlusionPattern": "contact shadow", "edgeWearPattern": "scuffs", "notes": "plastic surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(242, 192, 72, 1.0)", "secondaryAlbedo": "rgba(242, 192, 72, 1.0)", "materialClass": "plastic", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_wlamp_1_74.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "wlamp_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "lamp"}};
  (nodes["sign"] ?? root).add(node_wlamp_1_74);
  nodes["wlamp_1"] = node_wlamp_1_74;
  const mesh_wlamp_1_74Geometry = endpoint_wlamp_1_74
    ? new THREE.CylinderGeometry(endpoint_wlamp_1_74.endRadius, endpoint_wlamp_1_74.baseRadius, endpoint_wlamp_1_74.length, 16, 6)
    : new THREE.SphereGeometry(0.5, 32, 20);
  if (!endpoint_wlamp_1_74) {
    mesh_wlamp_1_74Geometry.scale(0.25, 0.18, 0.25);
  }
  const mesh_wlamp_1_74 = new THREE.Mesh(
    mesh_wlamp_1_74Geometry,
    materialMap["lamp"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_wlamp_1_74.name = "Wall gooseneck lamp";
  if (endpoint_wlamp_1_74) {
    mesh_wlamp_1_74.position.copy(endpoint_wlamp_1_74.midpoint);
    mesh_wlamp_1_74.quaternion.copy(endpoint_wlamp_1_74.quaternion);
  }
  mesh_wlamp_1_74.castShadow = options.castShadow ?? true;
  mesh_wlamp_1_74.receiveShadow = options.receiveShadow ?? true;
  mesh_wlamp_1_74.userData.sculptComponent = {"id": "wlamp_1", "name": "Wall gooseneck lamp", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "sphere", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "sign", "attachment": null, "dimensions": {"width": 0.25, "height": 0.18, "depth": 0.25, "units": "m", "confidence": 0.8}, "transform": {"position": [1.6, -0.050000000000000266, 0.2], "rotation": [-0.0, 0.0, -0.0], "scale": [0.25, 0.18, 0.25]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "wlamp_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "lamp"}}, "material": "lamp", "materialLayers": ["lamp"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.002, "normalPattern": "moulded plastic", "displacementPattern": "", "occlusionPattern": "contact shadow", "edgeWearPattern": "scuffs", "notes": "plastic surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(242, 192, 72, 1.0)", "secondaryAlbedo": "rgba(242, 192, 72, 1.0)", "materialClass": "plastic", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_wlamp_1_74.add(mesh_wlamp_1_74);
  meshes["wlamp_1"] = mesh_wlamp_1_74;
  colliders["wlamp_1"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["wlamp_1"] ??= [];
  destructionGroups["wlamp_1"].push(node_wlamp_1_74);

  const attachment_gpot_1_75 = {"parentId": "plinth", "parentSocket": "plinth-surface", "localStart": [1.85, 0.145, 4.85], "localEnd": [1.85, 0.595, 4.85], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.2, "endRadius": 0.2, "evidenceRefs": ["full-object"]};
  const endpoint_gpot_1_75 = makeAttachmentEndpoint(attachment_gpot_1_75);
  const node_gpot_1_75 = new THREE.Group();
  node_gpot_1_75.name = "Entrance planter__pivot";
  node_gpot_1_75.scale.set(1, 1, 1);
  if (endpoint_gpot_1_75) {
    node_gpot_1_75.position.copy(endpoint_gpot_1_75.start);
    node_gpot_1_75.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_gpot_1_75.position.set(1.85, 0.37, 4.85);
    node_gpot_1_75.rotation.set(0.0, 0.0, 0.0);
  }
  node_gpot_1_75.userData.sculptComponent = {"id": "gpot_1", "name": "Entrance planter", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "plinth", "attachment": {"parentId": "plinth", "parentSocket": "plinth-surface", "localStart": [1.85, 0.145, 4.85], "localEnd": [1.85, 0.595, 4.85], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.2, "endRadius": 0.2, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.4, "height": 0.45, "depth": 0.4, "units": "m", "confidence": 0.8}, "transform": {"position": [1.85, 0.37, 4.85], "rotation": [0, 0, 0], "scale": [0.4, 0.45, 0.4]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "gpot_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "pot"}}, "material": "pot", "materialLayers": ["pot"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.01, "normalPattern": "glazed tile with grout grooves", "displacementPattern": "", "occlusionPattern": "grout-line occlusion", "edgeWearPattern": "worn tile edges", "notes": "ceramic surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(232, 224, 204, 1.0)", "secondaryAlbedo": "rgba(232, 224, 204, 1.0)", "materialClass": "ceramic", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_gpot_1_75.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "gpot_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "pot"}};
  (nodes["plinth"] ?? root).add(node_gpot_1_75);
  nodes["gpot_1"] = node_gpot_1_75;
  const mesh_gpot_1_75Geometry = endpoint_gpot_1_75
    ? new THREE.CylinderGeometry(endpoint_gpot_1_75.endRadius, endpoint_gpot_1_75.baseRadius, endpoint_gpot_1_75.length, 16, 6)
    : new THREE.CylinderGeometry(0.5, 0.5, 1, 24, 8);
  if (!endpoint_gpot_1_75) {
    mesh_gpot_1_75Geometry.scale(0.4, 0.45, 0.4);
  }
  const mesh_gpot_1_75 = new THREE.Mesh(
    mesh_gpot_1_75Geometry,
    materialMap["pot"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_gpot_1_75.name = "Entrance planter";
  if (endpoint_gpot_1_75) {
    mesh_gpot_1_75.position.copy(endpoint_gpot_1_75.midpoint);
    mesh_gpot_1_75.quaternion.copy(endpoint_gpot_1_75.quaternion);
  }
  mesh_gpot_1_75.castShadow = options.castShadow ?? true;
  mesh_gpot_1_75.receiveShadow = options.receiveShadow ?? true;
  mesh_gpot_1_75.userData.sculptComponent = {"id": "gpot_1", "name": "Entrance planter", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "plinth", "attachment": {"parentId": "plinth", "parentSocket": "plinth-surface", "localStart": [1.85, 0.145, 4.85], "localEnd": [1.85, 0.595, 4.85], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.2, "endRadius": 0.2, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.4, "height": 0.45, "depth": 0.4, "units": "m", "confidence": 0.8}, "transform": {"position": [1.85, 0.37, 4.85], "rotation": [0, 0, 0], "scale": [0.4, 0.45, 0.4]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "gpot_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "pot"}}, "material": "pot", "materialLayers": ["pot"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.01, "normalPattern": "glazed tile with grout grooves", "displacementPattern": "", "occlusionPattern": "grout-line occlusion", "edgeWearPattern": "worn tile edges", "notes": "ceramic surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(232, 224, 204, 1.0)", "secondaryAlbedo": "rgba(232, 224, 204, 1.0)", "materialClass": "ceramic", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_gpot_1_75.add(mesh_gpot_1_75);
  meshes["gpot_1"] = mesh_gpot_1_75;
  colliders["gpot_1"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["gpot_1"] ??= [];
  destructionGroups["gpot_1"].push(node_gpot_1_75);

  const endpoint_gplant_1_76 = makeAttachmentEndpoint(null);
  const node_gplant_1_76 = new THREE.Group();
  node_gplant_1_76.name = "Entrance plant__pivot";
  node_gplant_1_76.scale.set(1, 1, 1);
  if (endpoint_gplant_1_76) {
    node_gplant_1_76.position.copy(endpoint_gplant_1_76.start);
    node_gplant_1_76.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_gplant_1_76.position.set(1.85, 0.9, 4.85);
    node_gplant_1_76.rotation.set(-0.0, 0.0, -0.0);
  }
  node_gplant_1_76.userData.sculptComponent = {"id": "gplant_1", "name": "Entrance plant", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "sphere", "topologyClass": "continuous-sculpt", "topologyRationale": "foliage clump", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "plinth", "attachment": null, "dimensions": {"width": 0.85, "height": 0.8, "depth": 0.6, "units": "m", "confidence": 0.8}, "transform": {"position": [1.85, 0.9, 4.85], "rotation": [-0.0, 0.0, -0.0], "scale": [0.85, 0.8, 0.6]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "gplant_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "leaf"}}, "material": "leaf", "materialLayers": ["leaf"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.005, "normalPattern": "woven canvas weave", "displacementPattern": "", "occlusionPattern": "fold occlusion", "edgeWearPattern": "frayed hem", "notes": "fabric surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(90, 154, 58, 1.0)", "secondaryAlbedo": "rgba(90, 154, 58, 1.0)", "materialClass": "fabric", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_gplant_1_76.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "gplant_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "leaf"}};
  (nodes["plinth"] ?? root).add(node_gplant_1_76);
  nodes["gplant_1"] = node_gplant_1_76;
  const mesh_gplant_1_76Geometry = endpoint_gplant_1_76
    ? new THREE.CylinderGeometry(endpoint_gplant_1_76.endRadius, endpoint_gplant_1_76.baseRadius, endpoint_gplant_1_76.length, 16, 6)
    : new THREE.SphereGeometry(0.5, 32, 20);
  if (!endpoint_gplant_1_76) {
    mesh_gplant_1_76Geometry.scale(0.85, 0.8, 0.6);
  }
  const mesh_gplant_1_76 = new THREE.Mesh(
    mesh_gplant_1_76Geometry,
    materialMap["leaf"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_gplant_1_76.name = "Entrance plant";
  if (endpoint_gplant_1_76) {
    mesh_gplant_1_76.position.copy(endpoint_gplant_1_76.midpoint);
    mesh_gplant_1_76.quaternion.copy(endpoint_gplant_1_76.quaternion);
  }
  mesh_gplant_1_76.castShadow = options.castShadow ?? true;
  mesh_gplant_1_76.receiveShadow = options.receiveShadow ?? true;
  mesh_gplant_1_76.userData.sculptComponent = {"id": "gplant_1", "name": "Entrance plant", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "sphere", "topologyClass": "continuous-sculpt", "topologyRationale": "foliage clump", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "plinth", "attachment": null, "dimensions": {"width": 0.85, "height": 0.8, "depth": 0.6, "units": "m", "confidence": 0.8}, "transform": {"position": [1.85, 0.9, 4.85], "rotation": [-0.0, 0.0, -0.0], "scale": [0.85, 0.8, 0.6]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "gplant_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "leaf"}}, "material": "leaf", "materialLayers": ["leaf"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.005, "normalPattern": "woven canvas weave", "displacementPattern": "", "occlusionPattern": "fold occlusion", "edgeWearPattern": "frayed hem", "notes": "fabric surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(90, 154, 58, 1.0)", "secondaryAlbedo": "rgba(90, 154, 58, 1.0)", "materialClass": "fabric", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_gplant_1_76.add(mesh_gplant_1_76);
  meshes["gplant_1"] = mesh_gplant_1_76;
  colliders["gplant_1"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["gplant_1"] ??= [];
  destructionGroups["gplant_1"].push(node_gplant_1_76);

  const endpoint_stool_0_77 = makeAttachmentEndpoint(null);
  const node_stool_0_77 = new THREE.Group();
  node_stool_0_77.name = "Low wooden stool__pivot";
  node_stool_0_77.scale.set(1, 1, 1);
  if (endpoint_stool_0_77) {
    node_stool_0_77.position.copy(endpoint_stool_0_77.start);
    node_stool_0_77.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_stool_0_77.position.set(-0.9, 0.30000000000000004, 4.9);
    node_stool_0_77.rotation.set(-0.0, 0.0, -0.0);
  }
  node_stool_0_77.userData.sculptComponent = {"id": "stool_0", "name": "Low wooden stool", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "plinth", "attachment": null, "dimensions": {"width": 0.3, "height": 0.3, "depth": 0.3, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.9, 0.30000000000000004, 4.9], "rotation": [-0.0, 0.0, -0.0], "scale": [0.3, 0.3, 0.3]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "stool_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wood"}}, "material": "wood", "materialLayers": ["wood"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "f-stool_0", "kind": "contour", "description": "low wooden stool outline"}], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(176, 122, 68, 1.0)", "secondaryAlbedo": "rgba(176, 122, 68, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}, "uvContract": {"status": "unwrapped", "strategy": "generated procedural coordinates", "materialId": "wood"}, "materialRegions": [{"regionId": "wood", "materialId": "wood", "profileId": "wood.unfinished", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-trang-san-thuong\\/lab-i2t/nhatrang/material-evidence/07-wood.png", "bbox": {"x": 245, "y": 540, "width": 18, "height": 12}, "sourceWidth": 656, "sourceHeight": 599, "loaderWarnings": [], "coverage": 0.0005}}]};
  node_stool_0_77.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "stool_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wood"}};
  (nodes["plinth"] ?? root).add(node_stool_0_77);
  nodes["stool_0"] = node_stool_0_77;
  const mesh_stool_0_77Geometry = endpoint_stool_0_77
    ? new THREE.CylinderGeometry(endpoint_stool_0_77.endRadius, endpoint_stool_0_77.baseRadius, endpoint_stool_0_77.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_stool_0_77) {
    mesh_stool_0_77Geometry.scale(0.3, 0.3, 0.3);
  }
  const mesh_stool_0_77 = new THREE.Mesh(
    mesh_stool_0_77Geometry,
    materialMap["wood"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_stool_0_77.name = "Low wooden stool";
  if (endpoint_stool_0_77) {
    mesh_stool_0_77.position.copy(endpoint_stool_0_77.midpoint);
    mesh_stool_0_77.quaternion.copy(endpoint_stool_0_77.quaternion);
  }
  mesh_stool_0_77.castShadow = options.castShadow ?? true;
  mesh_stool_0_77.receiveShadow = options.receiveShadow ?? true;
  mesh_stool_0_77.userData.sculptComponent = {"id": "stool_0", "name": "Low wooden stool", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "plinth", "attachment": null, "dimensions": {"width": 0.3, "height": 0.3, "depth": 0.3, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.9, 0.30000000000000004, 4.9], "rotation": [-0.0, 0.0, -0.0], "scale": [0.3, 0.3, 0.3]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "stool_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wood"}}, "material": "wood", "materialLayers": ["wood"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "f-stool_0", "kind": "contour", "description": "low wooden stool outline"}], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(176, 122, 68, 1.0)", "secondaryAlbedo": "rgba(176, 122, 68, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}, "uvContract": {"status": "unwrapped", "strategy": "generated procedural coordinates", "materialId": "wood"}, "materialRegions": [{"regionId": "wood", "materialId": "wood", "profileId": "wood.unfinished", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-trang-san-thuong\\/lab-i2t/nhatrang/material-evidence/07-wood.png", "bbox": {"x": 245, "y": 540, "width": 18, "height": 12}, "sourceWidth": 656, "sourceHeight": 599, "loaderWarnings": [], "coverage": 0.0005}}]};
  node_stool_0_77.add(mesh_stool_0_77);
  meshes["stool_0"] = mesh_stool_0_77;
  colliders["stool_0"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["stool_0"] ??= [];
  destructionGroups["stool_0"].push(node_stool_0_77);

  const endpoint_stool_1_78 = makeAttachmentEndpoint(null);
  const node_stool_1_78 = new THREE.Group();
  node_stool_1_78.name = "Low wooden stool__pivot";
  node_stool_1_78.scale.set(1, 1, 1);
  if (endpoint_stool_1_78) {
    node_stool_1_78.position.copy(endpoint_stool_1_78.start);
    node_stool_1_78.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_stool_1_78.position.set(-0.5, 0.30000000000000004, 4.9);
    node_stool_1_78.rotation.set(-0.0, 0.0, -0.0);
  }
  node_stool_1_78.userData.sculptComponent = {"id": "stool_1", "name": "Low wooden stool", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "plinth", "attachment": null, "dimensions": {"width": 0.3, "height": 0.3, "depth": 0.3, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.5, 0.30000000000000004, 4.9], "rotation": [-0.0, 0.0, -0.0], "scale": [0.3, 0.3, 0.3]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "stool_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wood"}}, "material": "wood", "materialLayers": ["wood"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(176, 122, 68, 1.0)", "secondaryAlbedo": "rgba(176, 122, 68, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_stool_1_78.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "stool_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wood"}};
  (nodes["plinth"] ?? root).add(node_stool_1_78);
  nodes["stool_1"] = node_stool_1_78;
  const mesh_stool_1_78Geometry = endpoint_stool_1_78
    ? new THREE.CylinderGeometry(endpoint_stool_1_78.endRadius, endpoint_stool_1_78.baseRadius, endpoint_stool_1_78.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_stool_1_78) {
    mesh_stool_1_78Geometry.scale(0.3, 0.3, 0.3);
  }
  const mesh_stool_1_78 = new THREE.Mesh(
    mesh_stool_1_78Geometry,
    materialMap["wood"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_stool_1_78.name = "Low wooden stool";
  if (endpoint_stool_1_78) {
    mesh_stool_1_78.position.copy(endpoint_stool_1_78.midpoint);
    mesh_stool_1_78.quaternion.copy(endpoint_stool_1_78.quaternion);
  }
  mesh_stool_1_78.castShadow = options.castShadow ?? true;
  mesh_stool_1_78.receiveShadow = options.receiveShadow ?? true;
  mesh_stool_1_78.userData.sculptComponent = {"id": "stool_1", "name": "Low wooden stool", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "plinth", "attachment": null, "dimensions": {"width": 0.3, "height": 0.3, "depth": 0.3, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.5, 0.30000000000000004, 4.9], "rotation": [-0.0, 0.0, -0.0], "scale": [0.3, 0.3, 0.3]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "stool_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wood"}}, "material": "wood", "materialLayers": ["wood"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(176, 122, 68, 1.0)", "secondaryAlbedo": "rgba(176, 122, 68, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_stool_1_78.add(mesh_stool_1_78);
  meshes["stool_1"] = mesh_stool_1_78;
  colliders["stool_1"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["stool_1"] ??= [];
  destructionGroups["stool_1"].push(node_stool_1_78);

  const endpoint_stool_2_79 = makeAttachmentEndpoint(null);
  const node_stool_2_79 = new THREE.Group();
  node_stool_2_79.name = "Low wooden stool__pivot";
  node_stool_2_79.scale.set(1, 1, 1);
  if (endpoint_stool_2_79) {
    node_stool_2_79.position.copy(endpoint_stool_2_79.start);
    node_stool_2_79.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_stool_2_79.position.set(0.5, 0.30000000000000004, 4.9);
    node_stool_2_79.rotation.set(-0.0, 0.0, -0.0);
  }
  node_stool_2_79.userData.sculptComponent = {"id": "stool_2", "name": "Low wooden stool", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "plinth", "attachment": null, "dimensions": {"width": 0.3, "height": 0.3, "depth": 0.3, "units": "m", "confidence": 0.8}, "transform": {"position": [0.5, 0.30000000000000004, 4.9], "rotation": [-0.0, 0.0, -0.0], "scale": [0.3, 0.3, 0.3]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "stool_2", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wood"}}, "material": "wood", "materialLayers": ["wood"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(176, 122, 68, 1.0)", "secondaryAlbedo": "rgba(176, 122, 68, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_stool_2_79.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "stool_2", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wood"}};
  (nodes["plinth"] ?? root).add(node_stool_2_79);
  nodes["stool_2"] = node_stool_2_79;
  const mesh_stool_2_79Geometry = endpoint_stool_2_79
    ? new THREE.CylinderGeometry(endpoint_stool_2_79.endRadius, endpoint_stool_2_79.baseRadius, endpoint_stool_2_79.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_stool_2_79) {
    mesh_stool_2_79Geometry.scale(0.3, 0.3, 0.3);
  }
  const mesh_stool_2_79 = new THREE.Mesh(
    mesh_stool_2_79Geometry,
    materialMap["wood"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_stool_2_79.name = "Low wooden stool";
  if (endpoint_stool_2_79) {
    mesh_stool_2_79.position.copy(endpoint_stool_2_79.midpoint);
    mesh_stool_2_79.quaternion.copy(endpoint_stool_2_79.quaternion);
  }
  mesh_stool_2_79.castShadow = options.castShadow ?? true;
  mesh_stool_2_79.receiveShadow = options.receiveShadow ?? true;
  mesh_stool_2_79.userData.sculptComponent = {"id": "stool_2", "name": "Low wooden stool", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "plinth", "attachment": null, "dimensions": {"width": 0.3, "height": 0.3, "depth": 0.3, "units": "m", "confidence": 0.8}, "transform": {"position": [0.5, 0.30000000000000004, 4.9], "rotation": [-0.0, 0.0, -0.0], "scale": [0.3, 0.3, 0.3]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "stool_2", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wood"}}, "material": "wood", "materialLayers": ["wood"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(176, 122, 68, 1.0)", "secondaryAlbedo": "rgba(176, 122, 68, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_stool_2_79.add(mesh_stool_2_79);
  meshes["stool_2"] = mesh_stool_2_79;
  colliders["stool_2"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["stool_2"] ??= [];
  destructionGroups["stool_2"].push(node_stool_2_79);

  const endpoint_stool_3_80 = makeAttachmentEndpoint(null);
  const node_stool_3_80 = new THREE.Group();
  node_stool_3_80.name = "Low wooden stool__pivot";
  node_stool_3_80.scale.set(1, 1, 1);
  if (endpoint_stool_3_80) {
    node_stool_3_80.position.copy(endpoint_stool_3_80.start);
    node_stool_3_80.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_stool_3_80.position.set(0.9, 0.30000000000000004, 4.9);
    node_stool_3_80.rotation.set(-0.0, 0.0, -0.0);
  }
  node_stool_3_80.userData.sculptComponent = {"id": "stool_3", "name": "Low wooden stool", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "plinth", "attachment": null, "dimensions": {"width": 0.3, "height": 0.3, "depth": 0.3, "units": "m", "confidence": 0.8}, "transform": {"position": [0.9, 0.30000000000000004, 4.9], "rotation": [-0.0, 0.0, -0.0], "scale": [0.3, 0.3, 0.3]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "stool_3", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wood"}}, "material": "wood", "materialLayers": ["wood"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(176, 122, 68, 1.0)", "secondaryAlbedo": "rgba(176, 122, 68, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_stool_3_80.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "stool_3", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wood"}};
  (nodes["plinth"] ?? root).add(node_stool_3_80);
  nodes["stool_3"] = node_stool_3_80;
  const mesh_stool_3_80Geometry = endpoint_stool_3_80
    ? new THREE.CylinderGeometry(endpoint_stool_3_80.endRadius, endpoint_stool_3_80.baseRadius, endpoint_stool_3_80.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_stool_3_80) {
    mesh_stool_3_80Geometry.scale(0.3, 0.3, 0.3);
  }
  const mesh_stool_3_80 = new THREE.Mesh(
    mesh_stool_3_80Geometry,
    materialMap["wood"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_stool_3_80.name = "Low wooden stool";
  if (endpoint_stool_3_80) {
    mesh_stool_3_80.position.copy(endpoint_stool_3_80.midpoint);
    mesh_stool_3_80.quaternion.copy(endpoint_stool_3_80.quaternion);
  }
  mesh_stool_3_80.castShadow = options.castShadow ?? true;
  mesh_stool_3_80.receiveShadow = options.receiveShadow ?? true;
  mesh_stool_3_80.userData.sculptComponent = {"id": "stool_3", "name": "Low wooden stool", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "plinth", "attachment": null, "dimensions": {"width": 0.3, "height": 0.3, "depth": 0.3, "units": "m", "confidence": 0.8}, "transform": {"position": [0.9, 0.30000000000000004, 4.9], "rotation": [-0.0, 0.0, -0.0], "scale": [0.3, 0.3, 0.3]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "stool_3", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wood"}}, "material": "wood", "materialLayers": ["wood"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(176, 122, 68, 1.0)", "secondaryAlbedo": "rgba(176, 122, 68, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_stool_3_80.add(mesh_stool_3_80);
  meshes["stool_3"] = mesh_stool_3_80;
  colliders["stool_3"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["stool_3"] ??= [];
  destructionGroups["stool_3"].push(node_stool_3_80);

  const attachment_pendant_81 = {"parentId": "shop_glaze", "parentSocket": "shop_glaze-surface", "localStart": [0.0, 0.7700000000000001, -0.5], "localEnd": [0.0, 0.9700000000000001, -0.5], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.175, "endRadius": 0.02, "evidenceRefs": ["full-object"]};
  const endpoint_pendant_81 = makeAttachmentEndpoint(attachment_pendant_81);
  const node_pendant_81 = new THREE.Group();
  node_pendant_81.name = "Cafe pendant lamp__pivot";
  node_pendant_81.scale.set(1, 1, 1);
  if (endpoint_pendant_81) {
    node_pendant_81.position.copy(endpoint_pendant_81.start);
    node_pendant_81.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_pendant_81.position.set(0.0, 0.8700000000000001, -0.5);
    node_pendant_81.rotation.set(0.0, 0.0, 0.0);
  }
  node_pendant_81.userData.sculptComponent = {"id": "pendant", "name": "Cafe pendant lamp", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cone", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shop_glaze", "attachment": {"parentId": "shop_glaze", "parentSocket": "shop_glaze-surface", "localStart": [0.0, 0.7700000000000001, -0.5], "localEnd": [0.0, 0.9700000000000001, -0.5], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.175, "endRadius": 0.02, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.35, "height": 0.2, "depth": 0.35, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, 0.8700000000000001, -0.5], "rotation": [0, 0, 0], "scale": [0.35, 0.2, 0.35]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "pendant", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "lamp"}}, "material": "lamp", "materialLayers": ["lamp"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "f-pendant", "kind": "contour", "description": "cafe pendant lamp outline"}], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.002, "normalPattern": "moulded plastic", "displacementPattern": "", "occlusionPattern": "contact shadow", "edgeWearPattern": "scuffs", "notes": "plastic surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(242, 192, 72, 1.0)", "secondaryAlbedo": "rgba(242, 192, 72, 1.0)", "materialClass": "plastic", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_pendant_81.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "pendant", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "lamp"}};
  (nodes["shop_glaze"] ?? root).add(node_pendant_81);
  nodes["pendant"] = node_pendant_81;
  const mesh_pendant_81Geometry = endpoint_pendant_81
    ? new THREE.CylinderGeometry(endpoint_pendant_81.endRadius, endpoint_pendant_81.baseRadius, endpoint_pendant_81.length, 16, 6)
    : new THREE.ConeGeometry(0.5, 1, 24, 1);
  if (!endpoint_pendant_81) {
    mesh_pendant_81Geometry.scale(0.35, 0.2, 0.35);
  }
  const mesh_pendant_81 = new THREE.Mesh(
    mesh_pendant_81Geometry,
    materialMap["lamp"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_pendant_81.name = "Cafe pendant lamp";
  if (endpoint_pendant_81) {
    mesh_pendant_81.position.copy(endpoint_pendant_81.midpoint);
    mesh_pendant_81.quaternion.copy(endpoint_pendant_81.quaternion);
  }
  mesh_pendant_81.castShadow = options.castShadow ?? true;
  mesh_pendant_81.receiveShadow = options.receiveShadow ?? true;
  mesh_pendant_81.userData.sculptComponent = {"id": "pendant", "name": "Cafe pendant lamp", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cone", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shop_glaze", "attachment": {"parentId": "shop_glaze", "parentSocket": "shop_glaze-surface", "localStart": [0.0, 0.7700000000000001, -0.5], "localEnd": [0.0, 0.9700000000000001, -0.5], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.175, "endRadius": 0.02, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.35, "height": 0.2, "depth": 0.35, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, 0.8700000000000001, -0.5], "rotation": [0, 0, 0], "scale": [0.35, 0.2, 0.35]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "pendant", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "lamp"}}, "material": "lamp", "materialLayers": ["lamp"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "f-pendant", "kind": "contour", "description": "cafe pendant lamp outline"}], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.002, "normalPattern": "moulded plastic", "displacementPattern": "", "occlusionPattern": "contact shadow", "edgeWearPattern": "scuffs", "notes": "plastic surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(242, 192, 72, 1.0)", "secondaryAlbedo": "rgba(242, 192, 72, 1.0)", "materialClass": "plastic", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_pendant_81.add(mesh_pendant_81);
  meshes["pendant"] = mesh_pendant_81;
  colliders["pendant"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["pendant"] ??= [];
  destructionGroups["pendant"].push(node_pendant_81);

  const endpoint_side_win_0_82 = makeAttachmentEndpoint(null);
  const node_side_win_0_82 = new THREE.Group();
  node_side_win_0_82.name = "Side window__pivot";
  node_side_win_0_82.scale.set(1, 1, 1);
  if (endpoint_side_win_0_82) {
    node_side_win_0_82.position.copy(endpoint_side_win_0_82.start);
    node_side_win_0_82.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_side_win_0_82.position.set(0.14500000000000002, -2.05, -1.0);
    node_side_win_0_82.rotation.set(-0.0, 0.0, -0.0);
  }
  node_side_win_0_82.userData.sculptComponent = {"id": "side_win_0", "name": "Side window", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "side_1", "attachment": null, "dimensions": {"width": 0.06, "height": 1.0, "depth": 2.0, "units": "m", "confidence": 0.8}, "transform": {"position": [0.14500000000000002, -2.05, -1.0], "rotation": [-0.0, 0.0, -0.0], "scale": [0.06, 1.0, 2.0]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "side_win_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "glass"}}, "material": "glass", "materialLayers": ["glass"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "f-side_win_0", "kind": "contour", "description": "side window outline"}], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.0, "normalPattern": "", "displacementPattern": "", "occlusionPattern": "", "edgeWearPattern": "", "notes": "glass surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(201, 167, 122, 1.0)", "secondaryAlbedo": "rgba(201, 167, 122, 1.0)", "materialClass": "glass", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_side_win_0_82.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "side_win_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "glass"}};
  (nodes["side_1"] ?? root).add(node_side_win_0_82);
  nodes["side_win_0"] = node_side_win_0_82;
  const mesh_side_win_0_82Geometry = endpoint_side_win_0_82
    ? new THREE.CylinderGeometry(endpoint_side_win_0_82.endRadius, endpoint_side_win_0_82.baseRadius, endpoint_side_win_0_82.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_side_win_0_82) {
    mesh_side_win_0_82Geometry.scale(0.06, 1.0, 2.0);
  }
  const mesh_side_win_0_82 = new THREE.Mesh(
    mesh_side_win_0_82Geometry,
    materialMap["glass"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_side_win_0_82.name = "Side window";
  if (endpoint_side_win_0_82) {
    mesh_side_win_0_82.position.copy(endpoint_side_win_0_82.midpoint);
    mesh_side_win_0_82.quaternion.copy(endpoint_side_win_0_82.quaternion);
  }
  mesh_side_win_0_82.castShadow = options.castShadow ?? true;
  mesh_side_win_0_82.receiveShadow = options.receiveShadow ?? true;
  mesh_side_win_0_82.userData.sculptComponent = {"id": "side_win_0", "name": "Side window", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "side_1", "attachment": null, "dimensions": {"width": 0.06, "height": 1.0, "depth": 2.0, "units": "m", "confidence": 0.8}, "transform": {"position": [0.14500000000000002, -2.05, -1.0], "rotation": [-0.0, 0.0, -0.0], "scale": [0.06, 1.0, 2.0]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "side_win_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "glass"}}, "material": "glass", "materialLayers": ["glass"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "f-side_win_0", "kind": "contour", "description": "side window outline"}], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.0, "normalPattern": "", "displacementPattern": "", "occlusionPattern": "", "edgeWearPattern": "", "notes": "glass surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(201, 167, 122, 1.0)", "secondaryAlbedo": "rgba(201, 167, 122, 1.0)", "materialClass": "glass", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_side_win_0_82.add(mesh_side_win_0_82);
  meshes["side_win_0"] = mesh_side_win_0_82;
  colliders["side_win_0"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["side_win_0"] ??= [];
  destructionGroups["side_win_0"].push(node_side_win_0_82);

  const endpoint_back_win_0_83 = makeAttachmentEndpoint(null);
  const node_back_win_0_83 = new THREE.Group();
  node_back_win_0_83.name = "Back window__pivot";
  node_back_win_0_83.scale.set(1, 1, 1);
  if (endpoint_back_win_0_83) {
    node_back_win_0_83.position.copy(endpoint_back_win_0_83.start);
    node_back_win_0_83.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_back_win_0_83.position.set(0.0, -1.65, -0.14499999999999957);
    node_back_win_0_83.rotation.set(-0.0, 0.0, -0.0);
  }
  node_back_win_0_83.userData.sculptComponent = {"id": "back_win_0", "name": "Back window", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "back", "attachment": null, "dimensions": {"width": 2.0, "height": 1.0, "depth": 0.06, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, -1.65, -0.14499999999999957], "rotation": [-0.0, 0.0, -0.0], "scale": [2.0, 1.0, 0.06]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "back_win_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "glass"}}, "material": "glass", "materialLayers": ["glass"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "f-back_win_0", "kind": "contour", "description": "back window outline"}], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.0, "normalPattern": "", "displacementPattern": "", "occlusionPattern": "", "edgeWearPattern": "", "notes": "glass surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(201, 167, 122, 1.0)", "secondaryAlbedo": "rgba(201, 167, 122, 1.0)", "materialClass": "glass", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_back_win_0_83.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "back_win_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "glass"}};
  (nodes["back"] ?? root).add(node_back_win_0_83);
  nodes["back_win_0"] = node_back_win_0_83;
  const mesh_back_win_0_83Geometry = endpoint_back_win_0_83
    ? new THREE.CylinderGeometry(endpoint_back_win_0_83.endRadius, endpoint_back_win_0_83.baseRadius, endpoint_back_win_0_83.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_back_win_0_83) {
    mesh_back_win_0_83Geometry.scale(2.0, 1.0, 0.06);
  }
  const mesh_back_win_0_83 = new THREE.Mesh(
    mesh_back_win_0_83Geometry,
    materialMap["glass"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_back_win_0_83.name = "Back window";
  if (endpoint_back_win_0_83) {
    mesh_back_win_0_83.position.copy(endpoint_back_win_0_83.midpoint);
    mesh_back_win_0_83.quaternion.copy(endpoint_back_win_0_83.quaternion);
  }
  mesh_back_win_0_83.castShadow = options.castShadow ?? true;
  mesh_back_win_0_83.receiveShadow = options.receiveShadow ?? true;
  mesh_back_win_0_83.userData.sculptComponent = {"id": "back_win_0", "name": "Back window", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "back", "attachment": null, "dimensions": {"width": 2.0, "height": 1.0, "depth": 0.06, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, -1.65, -0.14499999999999957], "rotation": [-0.0, 0.0, -0.0], "scale": [2.0, 1.0, 0.06]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "back_win_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "glass"}}, "material": "glass", "materialLayers": ["glass"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "f-back_win_0", "kind": "contour", "description": "back window outline"}], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.0, "normalPattern": "", "displacementPattern": "", "occlusionPattern": "", "edgeWearPattern": "", "notes": "glass surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(201, 167, 122, 1.0)", "secondaryAlbedo": "rgba(201, 167, 122, 1.0)", "materialClass": "glass", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_back_win_0_83.add(mesh_back_win_0_83);
  meshes["back_win_0"] = mesh_back_win_0_83;
  colliders["back_win_0"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["back_win_0"] ??= [];
  destructionGroups["back_win_0"].push(node_back_win_0_83);

  const endpoint_side_win_1_84 = makeAttachmentEndpoint(null);
  const node_side_win_1_84 = new THREE.Group();
  node_side_win_1_84.name = "Side window__pivot";
  node_side_win_1_84.scale.set(1, 1, 1);
  if (endpoint_side_win_1_84) {
    node_side_win_1_84.position.copy(endpoint_side_win_1_84.start);
    node_side_win_1_84.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_side_win_1_84.position.set(0.14500000000000002, 0.25, -1.0);
    node_side_win_1_84.rotation.set(-0.0, 0.0, -0.0);
  }
  node_side_win_1_84.userData.sculptComponent = {"id": "side_win_1", "name": "Side window", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "side_1", "attachment": null, "dimensions": {"width": 0.06, "height": 1.0, "depth": 2.0, "units": "m", "confidence": 0.8}, "transform": {"position": [0.14500000000000002, 0.25, -1.0], "rotation": [-0.0, 0.0, -0.0], "scale": [0.06, 1.0, 2.0]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "side_win_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "glass"}}, "material": "glass", "materialLayers": ["glass"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.0, "normalPattern": "", "displacementPattern": "", "occlusionPattern": "", "edgeWearPattern": "", "notes": "glass surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(201, 167, 122, 1.0)", "secondaryAlbedo": "rgba(201, 167, 122, 1.0)", "materialClass": "glass", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_side_win_1_84.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "side_win_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "glass"}};
  (nodes["side_1"] ?? root).add(node_side_win_1_84);
  nodes["side_win_1"] = node_side_win_1_84;
  const mesh_side_win_1_84Geometry = endpoint_side_win_1_84
    ? new THREE.CylinderGeometry(endpoint_side_win_1_84.endRadius, endpoint_side_win_1_84.baseRadius, endpoint_side_win_1_84.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_side_win_1_84) {
    mesh_side_win_1_84Geometry.scale(0.06, 1.0, 2.0);
  }
  const mesh_side_win_1_84 = new THREE.Mesh(
    mesh_side_win_1_84Geometry,
    materialMap["glass"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_side_win_1_84.name = "Side window";
  if (endpoint_side_win_1_84) {
    mesh_side_win_1_84.position.copy(endpoint_side_win_1_84.midpoint);
    mesh_side_win_1_84.quaternion.copy(endpoint_side_win_1_84.quaternion);
  }
  mesh_side_win_1_84.castShadow = options.castShadow ?? true;
  mesh_side_win_1_84.receiveShadow = options.receiveShadow ?? true;
  mesh_side_win_1_84.userData.sculptComponent = {"id": "side_win_1", "name": "Side window", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "side_1", "attachment": null, "dimensions": {"width": 0.06, "height": 1.0, "depth": 2.0, "units": "m", "confidence": 0.8}, "transform": {"position": [0.14500000000000002, 0.25, -1.0], "rotation": [-0.0, 0.0, -0.0], "scale": [0.06, 1.0, 2.0]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "side_win_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "glass"}}, "material": "glass", "materialLayers": ["glass"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.0, "normalPattern": "", "displacementPattern": "", "occlusionPattern": "", "edgeWearPattern": "", "notes": "glass surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(201, 167, 122, 1.0)", "secondaryAlbedo": "rgba(201, 167, 122, 1.0)", "materialClass": "glass", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_side_win_1_84.add(mesh_side_win_1_84);
  meshes["side_win_1"] = mesh_side_win_1_84;
  colliders["side_win_1"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["side_win_1"] ??= [];
  destructionGroups["side_win_1"].push(node_side_win_1_84);

  const endpoint_back_win_1_85 = makeAttachmentEndpoint(null);
  const node_back_win_1_85 = new THREE.Group();
  node_back_win_1_85.name = "Back window__pivot";
  node_back_win_1_85.scale.set(1, 1, 1);
  if (endpoint_back_win_1_85) {
    node_back_win_1_85.position.copy(endpoint_back_win_1_85.start);
    node_back_win_1_85.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_back_win_1_85.position.set(0.0, 0.6499999999999999, -0.14499999999999957);
    node_back_win_1_85.rotation.set(-0.0, 0.0, -0.0);
  }
  node_back_win_1_85.userData.sculptComponent = {"id": "back_win_1", "name": "Back window", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "back", "attachment": null, "dimensions": {"width": 2.0, "height": 1.0, "depth": 0.06, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, 0.6499999999999999, -0.14499999999999957], "rotation": [-0.0, 0.0, -0.0], "scale": [2.0, 1.0, 0.06]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "back_win_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "glass"}}, "material": "glass", "materialLayers": ["glass"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.0, "normalPattern": "", "displacementPattern": "", "occlusionPattern": "", "edgeWearPattern": "", "notes": "glass surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(201, 167, 122, 1.0)", "secondaryAlbedo": "rgba(201, 167, 122, 1.0)", "materialClass": "glass", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_back_win_1_85.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "back_win_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "glass"}};
  (nodes["back"] ?? root).add(node_back_win_1_85);
  nodes["back_win_1"] = node_back_win_1_85;
  const mesh_back_win_1_85Geometry = endpoint_back_win_1_85
    ? new THREE.CylinderGeometry(endpoint_back_win_1_85.endRadius, endpoint_back_win_1_85.baseRadius, endpoint_back_win_1_85.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_back_win_1_85) {
    mesh_back_win_1_85Geometry.scale(2.0, 1.0, 0.06);
  }
  const mesh_back_win_1_85 = new THREE.Mesh(
    mesh_back_win_1_85Geometry,
    materialMap["glass"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_back_win_1_85.name = "Back window";
  if (endpoint_back_win_1_85) {
    mesh_back_win_1_85.position.copy(endpoint_back_win_1_85.midpoint);
    mesh_back_win_1_85.quaternion.copy(endpoint_back_win_1_85.quaternion);
  }
  mesh_back_win_1_85.castShadow = options.castShadow ?? true;
  mesh_back_win_1_85.receiveShadow = options.receiveShadow ?? true;
  mesh_back_win_1_85.userData.sculptComponent = {"id": "back_win_1", "name": "Back window", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "back", "attachment": null, "dimensions": {"width": 2.0, "height": 1.0, "depth": 0.06, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, 0.6499999999999999, -0.14499999999999957], "rotation": [-0.0, 0.0, -0.0], "scale": [2.0, 1.0, 0.06]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "back_win_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "glass"}}, "material": "glass", "materialLayers": ["glass"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.0, "normalPattern": "", "displacementPattern": "", "occlusionPattern": "", "edgeWearPattern": "", "notes": "glass surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(201, 167, 122, 1.0)", "secondaryAlbedo": "rgba(201, 167, 122, 1.0)", "materialClass": "glass", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_back_win_1_85.add(mesh_back_win_1_85);
  meshes["back_win_1"] = mesh_back_win_1_85;
  colliders["back_win_1"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["back_win_1"] ??= [];
  destructionGroups["back_win_1"].push(node_back_win_1_85);

  const endpoint_side_win_2_86 = makeAttachmentEndpoint(null);
  const node_side_win_2_86 = new THREE.Group();
  node_side_win_2_86.name = "Side window__pivot";
  node_side_win_2_86.scale.set(1, 1, 1);
  if (endpoint_side_win_2_86) {
    node_side_win_2_86.position.copy(endpoint_side_win_2_86.start);
    node_side_win_2_86.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_side_win_2_86.position.set(0.14500000000000002, 2.35, -1.0);
    node_side_win_2_86.rotation.set(-0.0, 0.0, -0.0);
  }
  node_side_win_2_86.userData.sculptComponent = {"id": "side_win_2", "name": "Side window", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "side_1", "attachment": null, "dimensions": {"width": 0.06, "height": 1.0, "depth": 2.0, "units": "m", "confidence": 0.8}, "transform": {"position": [0.14500000000000002, 2.35, -1.0], "rotation": [-0.0, 0.0, -0.0], "scale": [0.06, 1.0, 2.0]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "side_win_2", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "glass"}}, "material": "glass", "materialLayers": ["glass"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.0, "normalPattern": "", "displacementPattern": "", "occlusionPattern": "", "edgeWearPattern": "", "notes": "glass surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(201, 167, 122, 1.0)", "secondaryAlbedo": "rgba(201, 167, 122, 1.0)", "materialClass": "glass", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_side_win_2_86.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "side_win_2", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "glass"}};
  (nodes["side_1"] ?? root).add(node_side_win_2_86);
  nodes["side_win_2"] = node_side_win_2_86;
  const mesh_side_win_2_86Geometry = endpoint_side_win_2_86
    ? new THREE.CylinderGeometry(endpoint_side_win_2_86.endRadius, endpoint_side_win_2_86.baseRadius, endpoint_side_win_2_86.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_side_win_2_86) {
    mesh_side_win_2_86Geometry.scale(0.06, 1.0, 2.0);
  }
  const mesh_side_win_2_86 = new THREE.Mesh(
    mesh_side_win_2_86Geometry,
    materialMap["glass"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_side_win_2_86.name = "Side window";
  if (endpoint_side_win_2_86) {
    mesh_side_win_2_86.position.copy(endpoint_side_win_2_86.midpoint);
    mesh_side_win_2_86.quaternion.copy(endpoint_side_win_2_86.quaternion);
  }
  mesh_side_win_2_86.castShadow = options.castShadow ?? true;
  mesh_side_win_2_86.receiveShadow = options.receiveShadow ?? true;
  mesh_side_win_2_86.userData.sculptComponent = {"id": "side_win_2", "name": "Side window", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "side_1", "attachment": null, "dimensions": {"width": 0.06, "height": 1.0, "depth": 2.0, "units": "m", "confidence": 0.8}, "transform": {"position": [0.14500000000000002, 2.35, -1.0], "rotation": [-0.0, 0.0, -0.0], "scale": [0.06, 1.0, 2.0]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "side_win_2", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "glass"}}, "material": "glass", "materialLayers": ["glass"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.0, "normalPattern": "", "displacementPattern": "", "occlusionPattern": "", "edgeWearPattern": "", "notes": "glass surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(201, 167, 122, 1.0)", "secondaryAlbedo": "rgba(201, 167, 122, 1.0)", "materialClass": "glass", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_side_win_2_86.add(mesh_side_win_2_86);
  meshes["side_win_2"] = mesh_side_win_2_86;
  colliders["side_win_2"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["side_win_2"] ??= [];
  destructionGroups["side_win_2"].push(node_side_win_2_86);

  const endpoint_back_win_2_87 = makeAttachmentEndpoint(null);
  const node_back_win_2_87 = new THREE.Group();
  node_back_win_2_87.name = "Back window__pivot";
  node_back_win_2_87.scale.set(1, 1, 1);
  if (endpoint_back_win_2_87) {
    node_back_win_2_87.position.copy(endpoint_back_win_2_87.start);
    node_back_win_2_87.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_back_win_2_87.position.set(0.0, 2.7500000000000004, -0.14499999999999957);
    node_back_win_2_87.rotation.set(-0.0, 0.0, -0.0);
  }
  node_back_win_2_87.userData.sculptComponent = {"id": "back_win_2", "name": "Back window", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "back", "attachment": null, "dimensions": {"width": 2.0, "height": 1.0, "depth": 0.06, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, 2.7500000000000004, -0.14499999999999957], "rotation": [-0.0, 0.0, -0.0], "scale": [2.0, 1.0, 0.06]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "back_win_2", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "glass"}}, "material": "glass", "materialLayers": ["glass"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.0, "normalPattern": "", "displacementPattern": "", "occlusionPattern": "", "edgeWearPattern": "", "notes": "glass surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(201, 167, 122, 1.0)", "secondaryAlbedo": "rgba(201, 167, 122, 1.0)", "materialClass": "glass", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_back_win_2_87.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "back_win_2", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "glass"}};
  (nodes["back"] ?? root).add(node_back_win_2_87);
  nodes["back_win_2"] = node_back_win_2_87;
  const mesh_back_win_2_87Geometry = endpoint_back_win_2_87
    ? new THREE.CylinderGeometry(endpoint_back_win_2_87.endRadius, endpoint_back_win_2_87.baseRadius, endpoint_back_win_2_87.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_back_win_2_87) {
    mesh_back_win_2_87Geometry.scale(2.0, 1.0, 0.06);
  }
  const mesh_back_win_2_87 = new THREE.Mesh(
    mesh_back_win_2_87Geometry,
    materialMap["glass"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_back_win_2_87.name = "Back window";
  if (endpoint_back_win_2_87) {
    mesh_back_win_2_87.position.copy(endpoint_back_win_2_87.midpoint);
    mesh_back_win_2_87.quaternion.copy(endpoint_back_win_2_87.quaternion);
  }
  mesh_back_win_2_87.castShadow = options.castShadow ?? true;
  mesh_back_win_2_87.receiveShadow = options.receiveShadow ?? true;
  mesh_back_win_2_87.userData.sculptComponent = {"id": "back_win_2", "name": "Back window", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "back", "attachment": null, "dimensions": {"width": 2.0, "height": 1.0, "depth": 0.06, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, 2.7500000000000004, -0.14499999999999957], "rotation": [-0.0, 0.0, -0.0], "scale": [2.0, 1.0, 0.06]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "back_win_2", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "glass"}}, "material": "glass", "materialLayers": ["glass"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.0, "normalPattern": "", "displacementPattern": "", "occlusionPattern": "", "edgeWearPattern": "", "notes": "glass surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(201, 167, 122, 1.0)", "secondaryAlbedo": "rgba(201, 167, 122, 1.0)", "materialClass": "glass", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_back_win_2_87.add(mesh_back_win_2_87);
  meshes["back_win_2"] = mesh_back_win_2_87;
  colliders["back_win_2"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["back_win_2"] ??= [];
  destructionGroups["back_win_2"].push(node_back_win_2_87);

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

export function createNhaTrangSanThuongLookDevLights(
  mode: 'neutral' | 'grazing' | 'reference' = 'neutral',
): THREE.Group {
  const lights = new THREE.Group();
  lights.name = "Nha-trang-san-thuong look-dev lights";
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
export function createNhaTrangSanThuongEnvironment(renderer: THREE.WebGLRenderer): THREE.Texture {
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
export function frameNhaTrangSanThuongCamera(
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
export function createNhaTrangSanThuongPresentationComposer(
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

export function configureNhaTrangSanThuongRenderer(renderer: THREE.WebGLRenderer): void {
  // Load-bearing for view-dependent finishes (anodized / Doppler): without ACES + sRGB
  // the environment reflection reads flat/washed instead of a believable metal response.
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
}

export function createNhaTrangSanThuongInspectControls(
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
