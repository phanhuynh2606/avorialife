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

// Generated from ObjectSculptSpec target: Nha-vang-ban-cong
// Sculpt build pass: optimization-pass
// This factory is intentionally pass-gated. Finish browser screenshot review before unlocking deeper passes.
export function createNhaVangBanCongModel(options: ProceduralModelOptions = {}): THREE.Group {
  const root = new THREE.Group();
  root.name = "Nha-vang-ban-cong";
  root.userData.reconstructionEvidence = {"itemFamily": null, "subtype": null, "componentAdapter": null, "route": null, "exactnessTier": null, "referenceCamera": {"solved": false, "fovDegrees": 40.0, "aspect": 1.0, "orientation": {"yaw": 0.0, "pitch": 0.0, "roll": 0.0}, "positionHint": [0.0, 0.0, 3.0], "note": "For likeness work, solve the reference camera (forge/stage1_intake/solve_camera_pose.py) so the review render aligns with the photo and the reference can be projected. Confirm by overlay review."}, "approximationNotes": []};
  root.userData.materialPipeline = {"schemaVersion": 1, "status": "proceed", "registry": "C:\\Users\\HuynhPhan\\.img2threejs\\releases\\0c0c49bc168e648dbaf9c8c080474de0b3a941b6\\img2threejs\\docs\\materials\\material-reference.json", "analysisArtifact": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-vang-ban-cong\\material-analysis.json", "targetThreshold": 0.7, "unresolvedNotObservedMaterials": [], "regions": [{"componentId": "side_0", "regionId": "wall", "specMaterialId": "wall", "profileId": "stone.natural", "status": "proceed"}, {"componentId": "baluster_0_0", "regionId": "trim", "specMaterialId": "trim", "profileId": "stone.natural", "status": "proceed"}, {"componentId": "plinth", "regionId": "plinth", "specMaterialId": "plinth", "profileId": "stone.natural", "status": "proceed"}, {"componentId": "roof_0", "regionId": "tile", "specMaterialId": "tile", "profileId": "stone.natural", "status": "proceed"}, {"componentId": "shutter_0_0", "regionId": "shutter", "specMaterialId": "shutter", "profileId": "wood.unfinished", "status": "proceed"}, {"componentId": "door_0", "regionId": "door", "specMaterialId": "door", "profileId": "wood.unfinished", "status": "proceed"}, {"componentId": "awning", "regionId": "awning", "specMaterialId": "awning", "profileId": "fabric.woven-matte", "status": "proceed"}, {"componentId": "shop_back", "regionId": "interior", "specMaterialId": "interior", "profileId": "stone.natural", "status": "proceed"}, {"componentId": "goods_0_0", "regionId": "goods", "specMaterialId": "goods", "profileId": "plastic.matte", "status": "proceed"}, {"componentId": "crate", "regionId": "crate", "specMaterialId": "crate", "profileId": "wood.unfinished", "status": "proceed"}, {"componentId": "plant_0", "regionId": "leaf", "specMaterialId": "leaf", "profileId": "fabric.woven-matte", "status": "proceed"}, {"componentId": "pot_0", "regionId": "pot", "specMaterialId": "pot", "profileId": "stone.natural", "status": "proceed"}, {"componentId": "cloth_0_0", "regionId": "cloth_w", "specMaterialId": "cloth_w", "profileId": "fabric.woven-matte", "status": "proceed"}, {"componentId": "cloth_0_1", "regionId": "cloth_r", "specMaterialId": "cloth_r", "profileId": "fabric.woven-matte", "status": "proceed"}, {"componentId": "cloth_0_2", "regionId": "cloth_b", "specMaterialId": "cloth_b", "profileId": "fabric.woven-matte", "status": "proceed"}], "controlledViewsRequired": ["albedo-unlit", "grazing", "neutral-studio", "reference-beauty"]};
  root.userData.materialReferenceRegistry = "C:\\Users\\HuynhPhan\\.img2threejs\\releases\\0c0c49bc168e648dbaf9c8c080474de0b3a941b6\\img2threejs\\docs\\materials\\material-reference.json";

  const materialMap: Record<string, THREE.Material> = {};
  materialMap["wall"] = createSculptMaterial(
    "wall",
    {"id": "wall", "name": "Ochre yellow stucco", "type": "standard", "shaderModel": "MeshStandardMaterial / PBR approximation", "baseColor": "#e8b440", "color": "#e8b440", "albedo": {"dominant": "#e8b440", "secondary": ["#d9a232"], "samplingNotes": "sampled from reference front view"}, "colorVariation": {"palette": ["#e8b440", "#d9a232"], "pattern": "mottled", "amplitude": 0.15, "heightCorrelation": 0.3}, "textureResolution": 1024, "textureProjection": {"mode": "uv", "repeat": [2.0, 2.0], "anisotropy": 8, "texelDensityIntent": "Preserve stable world/object-scale detail; do not stretch micro detail with component scale."}, "surfaceFrequencyBands": [{"id": "macro", "frequency": 2.0, "amplitude": 0.42, "role": "broad color and height breakup"}, {"id": "meso", "frequency": 12.0, "amplitude": 0.22, "role": "ridges, pores, grain, dents, or equivalent visible relief"}, {"id": "micro", "frequency": 56.0, "amplitude": 0.08, "role": "highlight breakup visible under grazing light"}], "roughness": {"base": 0.78, "variation": 0.15, "map": "independent-procedural-field", "localResponse": "higher roughness in cavities, lower roughness on worn edges"}, "metalness": {"base": 0.0, "variation": 0.0}, "normal": {"pattern": "derived-from-independent-height-field", "strength": 0.35, "scale": 24.0, "space": "tangent"}, "bump": {"pattern": "none", "amplitude": 0.0, "scale": 1.0}, "displacement": {"pattern": "none", "amplitude": 0.0, "scale": 1.0, "silhouetteAffects": false}, "ambientOcclusion": {"cavityStrength": 0.25, "contactShadowBias": 0.35, "notes": "Darken creases, seams, intersections, and recessed local features."}, "wear": {"edgeWear": 0.0, "scratches": [], "chips": []}, "dirt": {"amount": 0.0, "cavityBias": 0.0, "color": "#2F2A22"}, "localOverrides": [{"id": "foot-grime", "kind": "stain", "region": "grime band at wall foot", "color": "#c99a3a", "roughnessDelta": 0.03}, {"id": "drip-stains", "kind": "stain", "region": "rain streaks under ledges", "color": "#c99a3a", "roughnessDelta": 0.02}], "shaderNotes": ["Prefer MeshPhysicalMaterial when clearcoat, sheen, transmission, or thin-surface response is observed; otherwise use MeshStandardMaterial-compatible PBR channels.", "Generate albedo, roughness, height/normal, and AO independently; never alias albedo into roughness.", "Use normal/bump/displacement only when they map to observed surface relief.", "Use displacement geometry when the observed relief changes the close-up silhouette; texture-only relief is insufficient there."], "notes": "Replace with image-derived color, roughness, noise, and edge-wear notes.", "referenceMaterialId": "stone.natural", "materialFamily": "stone", "materialSubtype": "natural", "materialFinish": "rough-or-polished", "materialReference": {"registry": "C:\\Users\\HuynhPhan\\.img2threejs\\releases\\0c0c49bc168e648dbaf9c8c080474de0b3a941b6\\img2threejs\\docs\\materials\\material-reference.json", "profileId": "stone.natural", "method": "family-subtype-finish", "confidence": 0.792, "sourceRefs": ["three.mesh-standard", "three.mesh-physical", "adobe.pbr-guide-1", "mit.material-recognition"], "requiredMaps": ["map", "roughnessMap", "normalMap"], "optionalMaps": ["aoMap", "displacementMap", "clearcoatMap"], "validationViews": ["albedo-unlit", "neutral-studio", "grazing", "reference-beauty"]}, "clearcoat": {"base": 0.0, "variation": 0.0}, "referencePbr": {"version": "1.0", "sourceImage": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-vang-ban-cong\\/lab-i2t/nhavang/material-evidence/00-wall.png", "extractor": "stage1_intake/extract_pbr_evidence.py", "method": "single-image pixel evidence with de-lighting estimate; not photogrammetry", "usable": true, "verdict": "pass", "confidence": 0.792, "estimatedFidelity": 0.792, "targetThreshold": 0.7, "hardLimit": "A single image cannot uniquely recover true albedo/roughness/normal/AO; maps are reference-derived estimates.", "maps": {"albedo": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-vang-ban-cong\\/lab-i2t/nhavang/material-evidence/pbr-00-wall/wall_albedo.png", "url": "wall_albedo.png", "channel": "albedo", "source": "reference-pixel-extraction"}, "roughness": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-vang-ban-cong\\/lab-i2t/nhavang/material-evidence/pbr-00-wall/wall_roughness.png", "url": "wall_roughness.png", "channel": "roughness", "source": "reference-pixel-extraction"}, "height": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-vang-ban-cong\\/lab-i2t/nhavang/material-evidence/pbr-00-wall/wall_height.png", "url": "wall_height.png", "channel": "height", "source": "reference-pixel-extraction"}, "normal": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-vang-ban-cong\\/lab-i2t/nhavang/material-evidence/pbr-00-wall/wall_normal.png", "url": "wall_normal.png", "channel": "normal", "source": "reference-pixel-extraction"}, "ao": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-vang-ban-cong\\/lab-i2t/nhavang/material-evidence/pbr-00-wall/wall_ao.png", "url": "wall_ao.png", "channel": "ao", "source": "reference-pixel-extraction"}}, "diagnostics": {"sourceWidth": 12, "sourceHeight": 40, "mapSize": 512, "cropBBoxPixels": {"x": 0, "y": 0, "width": 12, "height": 40}, "mask": {"backgroundColor": "#E2A64C", "backgroundNoise": 45.967, "transparentPixelFraction": 0.0, "foregroundCoverage": 1.0}, "mapStats": {"valueRange": 0.3306, "heightP90Gradient": 0.02498, "roughnessBase": 0.688, "roughnessVariation": 0.05, "normalStrength": 0.186, "blurRadius": 10}, "palette": ["#E3A84C", "#DDA146", "#C89040", "#7A5725", "#F5C87E"]}, "warnings": ["image is not clearly isolated from background; using most pixels as material evidence", "object/background separation is weak", "single-image inverse rendering cannot prove true physical PBR; confidence is capped"]}, "textureAnalysis": {"finishClass": "painted-metal", "recipe": {"metalness": 0.0, "roughness": 0.5, "clearcoat": 1.0, "clearcoatRoughness": 0.05, "transmission": 0.0, "ior": 1.5, "envMapIntensity": 1.0, "anisotropy": 0.0, "procedural": "flat-clearcoat"}, "palette": ["#E4AA4E", "#E3A94C", "#E0A548", "#DB9F45", "#84612F"], "paletteHueRisk": [], "gradientAxis": "horizontal", "stats": {"meanLum": 166.8, "meanSaturation": 0.67, "gradientStrength": 0.295, "mottle": 0.006, "streakRatio": 0.78, "hueSpread": 0.0, "specularFraction": 0.0}}, "materialEvidence": {"componentId": "side_0", "regionId": "wall", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-vang-ban-cong\\/lab-i2t/nhavang/material-evidence/00-wall.png", "bbox": {"x": 200, "y": 300, "width": 12, "height": 40}, "sourceWidth": 599, "sourceHeight": 656, "loaderWarnings": [], "coverage": 0.0012}, "observations": ["chromatic base-colour response", "strong image-space gradient; verify it is material pattern, not lighting", "single-image PBR inference requires controlled render validation"], "hypothesis": {"componentId": "side_0", "regionId": "wall", "materialId": null, "family": "stone", "subtype": "natural", "finish": "rough-or-polished", "aliases": [], "confidence": 0.792, "source": "vision"}, "alternatives": []}},
    options
  );
  materialMap["trim"] = createSculptMaterial(
    "trim",
    {"id": "trim", "name": "Cream moulding and balustrade", "type": "standard", "shaderModel": "MeshStandardMaterial / PBR approximation", "baseColor": "#efe2c6", "color": "#efe2c6", "albedo": {"dominant": "#efe2c6", "secondary": ["#efe2c6"], "samplingNotes": "sampled from reference front view"}, "colorVariation": {"palette": ["#efe2c6"], "pattern": "mottled", "amplitude": 0.15, "heightCorrelation": 0.3}, "textureResolution": 1024, "textureProjection": {"mode": "uv", "repeat": [2.0, 2.0], "anisotropy": 8, "texelDensityIntent": "Preserve stable world/object-scale detail; do not stretch micro detail with component scale."}, "surfaceFrequencyBands": [{"id": "macro", "frequency": 2.0, "amplitude": 0.42, "role": "broad color and height breakup"}, {"id": "meso", "frequency": 12.0, "amplitude": 0.22, "role": "ridges, pores, grain, dents, or equivalent visible relief"}, {"id": "micro", "frequency": 56.0, "amplitude": 0.08, "role": "highlight breakup visible under grazing light"}], "roughness": {"base": 0.78, "variation": 0.15, "map": "independent-procedural-field", "localResponse": "higher roughness in cavities, lower roughness on worn edges"}, "metalness": {"base": 0.0, "variation": 0.0}, "normal": {"pattern": "derived-from-independent-height-field", "strength": 0.35, "scale": 24.0, "space": "tangent"}, "bump": {"pattern": "none", "amplitude": 0.0, "scale": 1.0}, "displacement": {"pattern": "none", "amplitude": 0.0, "scale": 1.0, "silhouetteAffects": false}, "ambientOcclusion": {"cavityStrength": 0.25, "contactShadowBias": 0.35, "notes": "Darken creases, seams, intersections, and recessed local features."}, "wear": {"edgeWear": 0.0, "scratches": [], "chips": []}, "dirt": {"amount": 0.0, "cavityBias": 0.0, "color": "#2F2A22"}, "localOverrides": [], "shaderNotes": ["Prefer MeshPhysicalMaterial when clearcoat, sheen, transmission, or thin-surface response is observed; otherwise use MeshStandardMaterial-compatible PBR channels.", "Generate albedo, roughness, height/normal, and AO independently; never alias albedo into roughness.", "Use normal/bump/displacement only when they map to observed surface relief.", "Use displacement geometry when the observed relief changes the close-up silhouette; texture-only relief is insufficient there."], "notes": "Replace with image-derived color, roughness, noise, and edge-wear notes.", "referenceMaterialId": "stone.natural", "materialFamily": "stone", "materialSubtype": "natural", "materialFinish": "rough-or-polished", "materialReference": {"registry": "C:\\Users\\HuynhPhan\\.img2threejs\\releases\\0c0c49bc168e648dbaf9c8c080474de0b3a941b6\\img2threejs\\docs\\materials\\material-reference.json", "profileId": "stone.natural", "method": "family-subtype-finish", "confidence": 0.829, "sourceRefs": ["three.mesh-standard", "three.mesh-physical", "adobe.pbr-guide-1", "mit.material-recognition"], "requiredMaps": ["map", "roughnessMap", "normalMap"], "optionalMaps": ["aoMap", "displacementMap", "clearcoatMap"], "validationViews": ["albedo-unlit", "neutral-studio", "grazing", "reference-beauty"]}, "clearcoat": {"base": 0.0, "variation": 0.0}, "referencePbr": {"version": "1.0", "sourceImage": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-vang-ban-cong\\/lab-i2t/nhavang/material-evidence/01-trim.png", "extractor": "stage1_intake/extract_pbr_evidence.py", "method": "single-image pixel evidence with de-lighting estimate; not photogrammetry", "usable": true, "verdict": "pass", "confidence": 0.829, "estimatedFidelity": 0.829, "targetThreshold": 0.7, "hardLimit": "A single image cannot uniquely recover true albedo/roughness/normal/AO; maps are reference-derived estimates.", "maps": {"albedo": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-vang-ban-cong\\/lab-i2t/nhavang/material-evidence/pbr-01-trim/trim_albedo.png", "url": "trim_albedo.png", "channel": "albedo", "source": "reference-pixel-extraction"}, "roughness": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-vang-ban-cong\\/lab-i2t/nhavang/material-evidence/pbr-01-trim/trim_roughness.png", "url": "trim_roughness.png", "channel": "roughness", "source": "reference-pixel-extraction"}, "height": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-vang-ban-cong\\/lab-i2t/nhavang/material-evidence/pbr-01-trim/trim_height.png", "url": "trim_height.png", "channel": "height", "source": "reference-pixel-extraction"}, "normal": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-vang-ban-cong\\/lab-i2t/nhavang/material-evidence/pbr-01-trim/trim_normal.png", "url": "trim_normal.png", "channel": "normal", "source": "reference-pixel-extraction"}, "ao": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-vang-ban-cong\\/lab-i2t/nhavang/material-evidence/pbr-01-trim/trim_ao.png", "url": "trim_ao.png", "channel": "ao", "source": "reference-pixel-extraction"}}, "diagnostics": {"sourceWidth": 40, "sourceHeight": 12, "mapSize": 512, "cropBBoxPixels": {"x": 0, "y": 0, "width": 40, "height": 12}, "mask": {"backgroundColor": "#DFC4AB", "backgroundNoise": 201.728, "transparentPixelFraction": 0.0, "foregroundCoverage": 0.9563}, "mapStats": {"valueRange": 0.557, "heightP90Gradient": 0.05947, "roughnessBase": 0.697, "roughnessVariation": 0.118, "normalStrength": 0.226, "blurRadius": 10}, "palette": ["#E5CFB9", "#906F42", "#655126", "#C2AD94", "#DBC3AC"]}, "warnings": ["image is not clearly isolated from background; using most pixels as material evidence", "object/background separation is weak", "single-image inverse rendering cannot prove true physical PBR; confidence is capped"]}, "textureAnalysis": {"finishClass": "painted-metal", "recipe": {"metalness": 0.0, "roughness": 0.5, "clearcoat": 1.0, "clearcoatRoughness": 0.05, "transmission": 0.0, "ior": 1.5, "envMapIntensity": 1.0, "anisotropy": 0.0, "procedural": "flat-clearcoat"}, "palette": ["#E8D3BD", "#E0C8B2", "#886F4F", "#8D744D", "#947950"], "paletteHueRisk": [], "gradientAxis": "vertical", "stats": {"meanLum": 159.7, "meanSaturation": 0.352, "gradientStrength": 0.393, "mottle": 0.028, "streakRatio": 2.31, "hueSpread": 0.018, "specularFraction": 0.0}}, "materialEvidence": {"componentId": "baluster_0_0", "regionId": "trim", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-vang-ban-cong\\/lab-i2t/nhavang/material-evidence/01-trim.png", "bbox": {"x": 225, "y": 440, "width": 40, "height": 12}, "sourceWidth": 599, "sourceHeight": 656, "loaderWarnings": [], "coverage": 0.0012}, "observations": ["chromatic base-colour response", "directional surface frequency", "strong image-space gradient; verify it is material pattern, not lighting", "single-image PBR inference requires controlled render validation"], "hypothesis": {"componentId": "baluster_0_0", "regionId": "trim", "materialId": null, "family": "stone", "subtype": "natural", "finish": "rough-or-polished", "aliases": [], "confidence": 0.829, "source": "vision"}, "alternatives": []}},
    options
  );
  materialMap["plinth"] = createSculptMaterial(
    "plinth",
    {"id": "plinth", "name": "Stone plinth", "type": "standard", "shaderModel": "MeshStandardMaterial / PBR approximation", "baseColor": "#cfc6b4", "color": "#cfc6b4", "albedo": {"dominant": "#cfc6b4", "secondary": ["#cfc6b4"], "samplingNotes": "sampled from reference front view"}, "colorVariation": {"palette": ["#cfc6b4"], "pattern": "mottled", "amplitude": 0.15, "heightCorrelation": 0.3}, "textureResolution": 1024, "textureProjection": {"mode": "uv", "repeat": [2.0, 2.0], "anisotropy": 8, "texelDensityIntent": "Preserve stable world/object-scale detail; do not stretch micro detail with component scale."}, "surfaceFrequencyBands": [{"id": "macro", "frequency": 2.0, "amplitude": 0.42, "role": "broad color and height breakup"}, {"id": "meso", "frequency": 12.0, "amplitude": 0.22, "role": "ridges, pores, grain, dents, or equivalent visible relief"}, {"id": "micro", "frequency": 56.0, "amplitude": 0.08, "role": "highlight breakup visible under grazing light"}], "roughness": {"base": 0.78, "variation": 0.15, "map": "independent-procedural-field", "localResponse": "higher roughness in cavities, lower roughness on worn edges"}, "metalness": {"base": 0.0, "variation": 0.0}, "normal": {"pattern": "derived-from-independent-height-field", "strength": 0.35, "scale": 24.0, "space": "tangent"}, "bump": {"pattern": "none", "amplitude": 0.0, "scale": 1.0}, "displacement": {"pattern": "none", "amplitude": 0.0, "scale": 1.0, "silhouetteAffects": false}, "ambientOcclusion": {"cavityStrength": 0.25, "contactShadowBias": 0.35, "notes": "Darken creases, seams, intersections, and recessed local features."}, "wear": {"edgeWear": 0.0, "scratches": [], "chips": []}, "dirt": {"amount": 0.0, "cavityBias": 0.0, "color": "#2F2A22"}, "localOverrides": [], "shaderNotes": ["Prefer MeshPhysicalMaterial when clearcoat, sheen, transmission, or thin-surface response is observed; otherwise use MeshStandardMaterial-compatible PBR channels.", "Generate albedo, roughness, height/normal, and AO independently; never alias albedo into roughness.", "Use normal/bump/displacement only when they map to observed surface relief.", "Use displacement geometry when the observed relief changes the close-up silhouette; texture-only relief is insufficient there."], "notes": "Replace with image-derived color, roughness, noise, and edge-wear notes.", "referenceMaterialId": "stone.natural", "materialFamily": "stone", "materialSubtype": "natural", "materialFinish": "rough-or-polished", "materialReference": {"registry": "C:\\Users\\HuynhPhan\\.img2threejs\\releases\\0c0c49bc168e648dbaf9c8c080474de0b3a941b6\\img2threejs\\docs\\materials\\material-reference.json", "profileId": "stone.natural", "method": "family-subtype-finish", "confidence": 0.829, "sourceRefs": ["three.mesh-standard", "three.mesh-physical", "adobe.pbr-guide-1", "mit.material-recognition"], "requiredMaps": ["map", "roughnessMap", "normalMap"], "optionalMaps": ["aoMap", "displacementMap", "clearcoatMap"], "validationViews": ["albedo-unlit", "neutral-studio", "grazing", "reference-beauty"]}, "clearcoat": {"base": 0.0, "variation": 0.0}, "referencePbr": {"version": "1.0", "sourceImage": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-vang-ban-cong\\/lab-i2t/nhavang/material-evidence/02-plinth.png", "extractor": "stage1_intake/extract_pbr_evidence.py", "method": "single-image pixel evidence with de-lighting estimate; not photogrammetry", "usable": true, "verdict": "pass", "confidence": 0.829, "estimatedFidelity": 0.829, "targetThreshold": 0.7, "hardLimit": "A single image cannot uniquely recover true albedo/roughness/normal/AO; maps are reference-derived estimates.", "maps": {"albedo": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-vang-ban-cong\\/lab-i2t/nhavang/material-evidence/pbr-02-plinth/plinth_albedo.png", "url": "plinth_albedo.png", "channel": "albedo", "source": "reference-pixel-extraction"}, "roughness": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-vang-ban-cong\\/lab-i2t/nhavang/material-evidence/pbr-02-plinth/plinth_roughness.png", "url": "plinth_roughness.png", "channel": "roughness", "source": "reference-pixel-extraction"}, "height": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-vang-ban-cong\\/lab-i2t/nhavang/material-evidence/pbr-02-plinth/plinth_height.png", "url": "plinth_height.png", "channel": "height", "source": "reference-pixel-extraction"}, "normal": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-vang-ban-cong\\/lab-i2t/nhavang/material-evidence/pbr-02-plinth/plinth_normal.png", "url": "plinth_normal.png", "channel": "normal", "source": "reference-pixel-extraction"}, "ao": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-vang-ban-cong\\/lab-i2t/nhavang/material-evidence/pbr-02-plinth/plinth_ao.png", "url": "plinth_ao.png", "channel": "ao", "source": "reference-pixel-extraction"}}, "diagnostics": {"sourceWidth": 200, "sourceHeight": 12, "mapSize": 512, "cropBBoxPixels": {"x": 0, "y": 0, "width": 200, "height": 12}, "mask": {"backgroundColor": "#CEB08E", "backgroundNoise": 34.073, "transparentPixelFraction": 0.0, "foregroundCoverage": 0.9996}, "mapStats": {"valueRange": 0.5334, "heightP90Gradient": 0.1114, "roughnessBase": 0.712, "roughnessVariation": 0.197, "normalStrength": 0.287, "blurRadius": 10}, "palette": ["#BD8148", "#402E24", "#8F613B", "#D0AB82", "#644E36"]}, "warnings": ["image is not clearly isolated from background; using most pixels as material evidence", "object/background separation is weak", "single-image inverse rendering cannot prove true physical PBR; confidence is capped"]}, "textureAnalysis": {"finishClass": "candy-coat", "recipe": {"metalness": 0.35, "roughness": 0.18, "clearcoat": 0.6, "clearcoatRoughness": 0.15, "transmission": 0.0, "ior": 1.5, "envMapIntensity": 0.7, "anisotropy": 0.0, "procedural": "gradient-smoke"}, "palette": ["#CBAE8F", "#B5784A", "#3D2C26", "#784D33", "#C7A88B"], "paletteHueRisk": [], "gradientAxis": "horizontal", "stats": {"meanLum": 114.4, "meanSaturation": 0.504, "gradientStrength": 0.552, "mottle": 0.069, "streakRatio": 16.83, "hueSpread": 0.018, "specularFraction": 0.0}}, "materialEvidence": {"componentId": "plinth", "regionId": "plinth", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-vang-ban-cong\\/lab-i2t/nhavang/material-evidence/02-plinth.png", "bbox": {"x": 200, "y": 605, "width": 200, "height": 12}, "sourceWidth": 599, "sourceHeight": 656, "loaderWarnings": [], "coverage": 0.0061}, "observations": ["chromatic base-colour response", "directional surface frequency", "visible meso/micro variation", "strong image-space gradient; verify it is material pattern, not lighting", "single-image PBR inference requires controlled render validation"], "hypothesis": {"componentId": "plinth", "regionId": "plinth", "materialId": null, "family": "stone", "subtype": "natural", "finish": "rough-or-polished", "aliases": [], "confidence": 0.829, "source": "vision"}, "alternatives": []}},
    options
  );
  materialMap["tile"] = createSculptMaterial(
    "tile",
    {"id": "tile", "name": "Terracotta roof tile", "type": "standard", "shaderModel": "MeshStandardMaterial / PBR approximation", "baseColor": "#c8573a", "color": "#c8573a", "albedo": {"dominant": "#c8573a", "secondary": ["#c8573a"], "samplingNotes": "sampled from reference front view"}, "colorVariation": {"palette": ["#c8573a"], "pattern": "mottled", "amplitude": 0.15, "heightCorrelation": 0.3}, "textureResolution": 1024, "textureProjection": {"mode": "uv", "repeat": [2.0, 2.0], "anisotropy": 8, "texelDensityIntent": "Preserve stable world/object-scale detail; do not stretch micro detail with component scale."}, "surfaceFrequencyBands": [{"id": "macro", "frequency": 2.0, "amplitude": 0.42, "role": "broad color and height breakup"}, {"id": "meso", "frequency": 12.0, "amplitude": 0.22, "role": "ridges, pores, grain, dents, or equivalent visible relief"}, {"id": "micro", "frequency": 56.0, "amplitude": 0.08, "role": "highlight breakup visible under grazing light"}], "roughness": {"base": 0.78, "variation": 0.15, "map": "independent-procedural-field", "localResponse": "higher roughness in cavities, lower roughness on worn edges"}, "metalness": {"base": 0.0, "variation": 0.0}, "normal": {"pattern": "derived-from-independent-height-field", "strength": 0.35, "scale": 24.0, "space": "tangent"}, "bump": {"pattern": "none", "amplitude": 0.0, "scale": 1.0}, "displacement": {"pattern": "none", "amplitude": 0.0, "scale": 1.0, "silhouetteAffects": false}, "ambientOcclusion": {"cavityStrength": 0.25, "contactShadowBias": 0.35, "notes": "Darken creases, seams, intersections, and recessed local features."}, "wear": {"edgeWear": 0.0, "scratches": [], "chips": []}, "dirt": {"amount": 0.0, "cavityBias": 0.0, "color": "#2F2A22"}, "localOverrides": [], "shaderNotes": ["Prefer MeshPhysicalMaterial when clearcoat, sheen, transmission, or thin-surface response is observed; otherwise use MeshStandardMaterial-compatible PBR channels.", "Generate albedo, roughness, height/normal, and AO independently; never alias albedo into roughness.", "Use normal/bump/displacement only when they map to observed surface relief.", "Use displacement geometry when the observed relief changes the close-up silhouette; texture-only relief is insufficient there."], "notes": "Replace with image-derived color, roughness, noise, and edge-wear notes.", "referenceMaterialId": "stone.natural", "materialFamily": "stone", "materialSubtype": "natural", "materialFinish": "rough-or-polished", "materialReference": {"registry": "C:\\Users\\HuynhPhan\\.img2threejs\\releases\\0c0c49bc168e648dbaf9c8c080474de0b3a941b6\\img2threejs\\docs\\materials\\material-reference.json", "profileId": "stone.natural", "method": "family-subtype-finish", "confidence": 0.786, "sourceRefs": ["three.mesh-standard", "three.mesh-physical", "adobe.pbr-guide-1", "mit.material-recognition"], "requiredMaps": ["map", "roughnessMap", "normalMap"], "optionalMaps": ["aoMap", "displacementMap", "clearcoatMap"], "validationViews": ["albedo-unlit", "neutral-studio", "grazing", "reference-beauty"]}, "clearcoat": {"base": 0.0, "variation": 0.0}, "referencePbr": {"version": "1.0", "sourceImage": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-vang-ban-cong\\/lab-i2t/nhavang/material-evidence/03-tile.png", "extractor": "stage1_intake/extract_pbr_evidence.py", "method": "single-image pixel evidence with de-lighting estimate; not photogrammetry", "usable": true, "verdict": "pass", "confidence": 0.786, "estimatedFidelity": 0.786, "targetThreshold": 0.7, "hardLimit": "A single image cannot uniquely recover true albedo/roughness/normal/AO; maps are reference-derived estimates.", "maps": {"albedo": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-vang-ban-cong\\/lab-i2t/nhavang/material-evidence/pbr-03-tile/tile_albedo.png", "url": "tile_albedo.png", "channel": "albedo", "source": "reference-pixel-extraction"}, "roughness": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-vang-ban-cong\\/lab-i2t/nhavang/material-evidence/pbr-03-tile/tile_roughness.png", "url": "tile_roughness.png", "channel": "roughness", "source": "reference-pixel-extraction"}, "height": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-vang-ban-cong\\/lab-i2t/nhavang/material-evidence/pbr-03-tile/tile_height.png", "url": "tile_height.png", "channel": "height", "source": "reference-pixel-extraction"}, "normal": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-vang-ban-cong\\/lab-i2t/nhavang/material-evidence/pbr-03-tile/tile_normal.png", "url": "tile_normal.png", "channel": "normal", "source": "reference-pixel-extraction"}, "ao": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-vang-ban-cong\\/lab-i2t/nhavang/material-evidence/pbr-03-tile/tile_ao.png", "url": "tile_ao.png", "channel": "ao", "source": "reference-pixel-extraction"}}, "diagnostics": {"sourceWidth": 60, "sourceHeight": 25, "mapSize": 512, "cropBBoxPixels": {"x": 0, "y": 0, "width": 60, "height": 25}, "mask": {"backgroundColor": "#CD6A46", "backgroundNoise": 62.04, "transparentPixelFraction": 0.0, "foregroundCoverage": 1.0}, "mapStats": {"valueRange": 0.3064, "heightP90Gradient": 0.09261, "roughnessBase": 0.765, "roughnessVariation": 0.177, "normalStrength": 0.265, "blurRadius": 10}, "palette": ["#DF764D", "#E98056", "#8A3D23", "#AA5334", "#CB6843"]}, "warnings": ["image is not clearly isolated from background; using most pixels as material evidence", "object/background separation is weak", "single-image inverse rendering cannot prove true physical PBR; confidence is capped"]}, "textureAnalysis": {"finishClass": "painted-metal", "recipe": {"metalness": 0.0, "roughness": 0.5, "clearcoat": 1.0, "clearcoatRoughness": 0.05, "transmission": 0.0, "ior": 1.5, "envMapIntensity": 1.0, "anisotropy": 0.0, "procedural": "flat-clearcoat"}, "palette": ["#DA7048", "#CC6A43", "#D16F49", "#C36441", "#9E4B2E"], "paletteHueRisk": [], "gradientAxis": "vertical", "stats": {"meanLum": 126.5, "meanSaturation": 0.676, "gradientStrength": 0.244, "mottle": 0.027, "streakRatio": 0.81, "hueSpread": 0.0, "specularFraction": 0.0}}, "materialEvidence": {"componentId": "roof_0", "regionId": "tile", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-vang-ban-cong\\/lab-i2t/nhavang/material-evidence/03-tile.png", "bbox": {"x": 240, "y": 40, "width": 60, "height": 25}, "sourceWidth": 599, "sourceHeight": 656, "loaderWarnings": [], "coverage": 0.0038}, "observations": ["chromatic base-colour response", "strong image-space gradient; verify it is material pattern, not lighting", "single-image PBR inference requires controlled render validation"], "hypothesis": {"componentId": "roof_0", "regionId": "tile", "materialId": null, "family": "stone", "subtype": "natural", "finish": "rough-or-polished", "aliases": [], "confidence": 0.786, "source": "vision"}, "alternatives": []}},
    options
  );
  materialMap["shutter"] = createSculptMaterial(
    "shutter",
    {"id": "shutter", "name": "Green louvred shutter", "type": "standard", "shaderModel": "MeshStandardMaterial / PBR approximation", "baseColor": "#2f5b3a", "color": "#2f5b3a", "albedo": {"dominant": "#2f5b3a", "secondary": ["#2f5b3a"], "samplingNotes": "sampled from reference front view"}, "colorVariation": {"palette": ["#2f5b3a"], "pattern": "mottled", "amplitude": 0.15, "heightCorrelation": 0.3}, "textureResolution": 1024, "textureProjection": {"mode": "uv", "repeat": [2.0, 2.0], "anisotropy": 8, "texelDensityIntent": "Preserve stable world/object-scale detail; do not stretch micro detail with component scale."}, "surfaceFrequencyBands": [{"id": "macro", "frequency": 2.0, "amplitude": 0.42, "role": "broad color and height breakup"}, {"id": "meso", "frequency": 12.0, "amplitude": 0.22, "role": "ridges, pores, grain, dents, or equivalent visible relief"}, {"id": "micro", "frequency": 56.0, "amplitude": 0.08, "role": "highlight breakup visible under grazing light"}], "roughness": {"base": 0.72, "variation": 0.15, "map": "independent-procedural-field", "localResponse": "higher roughness in cavities, lower roughness on worn edges"}, "metalness": {"base": 0.0, "variation": 0.0}, "normal": {"pattern": "derived-from-independent-height-field", "strength": 0.35, "scale": 24.0, "space": "tangent"}, "bump": {"pattern": "none", "amplitude": 0.0, "scale": 1.0}, "displacement": {"pattern": "none", "amplitude": 0.0, "scale": 1.0, "silhouetteAffects": false}, "ambientOcclusion": {"cavityStrength": 0.25, "contactShadowBias": 0.35, "notes": "Darken creases, seams, intersections, and recessed local features."}, "wear": {"edgeWear": 0.0, "scratches": [], "chips": []}, "dirt": {"amount": 0.0, "cavityBias": 0.0, "color": "#2F2A22"}, "localOverrides": [], "shaderNotes": ["Prefer MeshPhysicalMaterial when clearcoat, sheen, transmission, or thin-surface response is observed; otherwise use MeshStandardMaterial-compatible PBR channels.", "Generate albedo, roughness, height/normal, and AO independently; never alias albedo into roughness.", "Use normal/bump/displacement only when they map to observed surface relief.", "Use displacement geometry when the observed relief changes the close-up silhouette; texture-only relief is insufficient there."], "notes": "Replace with image-derived color, roughness, noise, and edge-wear notes.", "referenceMaterialId": "wood.unfinished", "materialFamily": "wood", "materialSubtype": "generic", "materialFinish": "unfinished", "materialReference": {"registry": "C:\\Users\\HuynhPhan\\.img2threejs\\releases\\0c0c49bc168e648dbaf9c8c080474de0b3a941b6\\img2threejs\\docs\\materials\\material-reference.json", "profileId": "wood.unfinished", "method": "family-subtype-finish", "confidence": 0.796, "sourceRefs": ["three.mesh-standard", "three.texture", "adobe.pbr-guide-1", "mit.material-recognition"], "requiredMaps": ["map", "roughnessMap", "normalMap"], "optionalMaps": ["aoMap", "anisotropyMap"], "validationViews": ["albedo-unlit", "neutral-studio", "grazing"]}, "anisotropy": {"base": 0.12, "variation": 0.0}, "referencePbr": {"version": "1.0", "sourceImage": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-vang-ban-cong\\/lab-i2t/nhavang/material-evidence/04-shutter.png", "extractor": "stage1_intake/extract_pbr_evidence.py", "method": "single-image pixel evidence with de-lighting estimate; not photogrammetry", "usable": true, "verdict": "pass", "confidence": 0.796, "estimatedFidelity": 0.796, "targetThreshold": 0.7, "hardLimit": "A single image cannot uniquely recover true albedo/roughness/normal/AO; maps are reference-derived estimates.", "maps": {"albedo": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-vang-ban-cong\\/lab-i2t/nhavang/material-evidence/pbr-04-shutter/shutter_albedo.png", "url": "shutter_albedo.png", "channel": "albedo", "source": "reference-pixel-extraction"}, "roughness": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-vang-ban-cong\\/lab-i2t/nhavang/material-evidence/pbr-04-shutter/shutter_roughness.png", "url": "shutter_roughness.png", "channel": "roughness", "source": "reference-pixel-extraction"}, "height": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-vang-ban-cong\\/lab-i2t/nhavang/material-evidence/pbr-04-shutter/shutter_height.png", "url": "shutter_height.png", "channel": "height", "source": "reference-pixel-extraction"}, "normal": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-vang-ban-cong\\/lab-i2t/nhavang/material-evidence/pbr-04-shutter/shutter_normal.png", "url": "shutter_normal.png", "channel": "normal", "source": "reference-pixel-extraction"}, "ao": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-vang-ban-cong\\/lab-i2t/nhavang/material-evidence/pbr-04-shutter/shutter_ao.png", "url": "shutter_ao.png", "channel": "ao", "source": "reference-pixel-extraction"}}, "diagnostics": {"sourceWidth": 22, "sourceHeight": 40, "mapSize": 512, "cropBBoxPixels": {"x": 0, "y": 0, "width": 22, "height": 40}, "mask": {"backgroundColor": "#39472B", "backgroundNoise": 28.018, "transparentPixelFraction": 0.0, "foregroundCoverage": 1.0}, "mapStats": {"valueRange": 0.3466, "heightP90Gradient": 0.07745, "roughnessBase": 0.735, "roughnessVariation": 0.152, "normalStrength": 0.247, "blurRadius": 10}, "palette": ["#435439", "#3A4A2D", "#2B3923", "#809A28", "#586E23"]}, "warnings": ["image is not clearly isolated from background; using most pixels as material evidence", "object/background separation is weak", "single-image inverse rendering cannot prove true physical PBR; confidence is capped"]}, "textureAnalysis": {"finishClass": "painted-metal", "recipe": {"metalness": 0.0, "roughness": 0.5, "clearcoat": 1.0, "clearcoatRoughness": 0.05, "transmission": 0.0, "ior": 1.5, "envMapIntensity": 1.0, "anisotropy": 0.0, "procedural": "flat-clearcoat"}, "palette": ["#3B4A33", "#43553B", "#3A4931", "#53682C", "#3B4B21"], "paletteHueRisk": [], "gradientAxis": "vertical", "stats": {"meanLum": 75.4, "meanSaturation": 0.425, "gradientStrength": 0.236, "mottle": 0.008, "streakRatio": 0.24, "hueSpread": 0.02, "specularFraction": 0.0}}, "materialEvidence": {"componentId": "shutter_0_0", "regionId": "shutter", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-vang-ban-cong\\/lab-i2t/nhavang/material-evidence/04-shutter.png", "bbox": {"x": 235, "y": 380, "width": 22, "height": 40}, "sourceWidth": 599, "sourceHeight": 656, "loaderWarnings": [], "coverage": 0.0022}, "observations": ["chromatic base-colour response", "directional surface frequency", "strong image-space gradient; verify it is material pattern, not lighting", "single-image PBR inference requires controlled render validation"], "hypothesis": {"componentId": "shutter_0_0", "regionId": "shutter", "materialId": null, "family": "wood", "subtype": "generic", "finish": "unfinished", "aliases": [], "confidence": 0.796, "source": "vision"}, "alternatives": []}},
    options
  );
  materialMap["door"] = createSculptMaterial(
    "door",
    {"id": "door", "name": "Brown wooden door", "type": "standard", "shaderModel": "MeshStandardMaterial / PBR approximation", "baseColor": "#7a4428", "color": "#7a4428", "albedo": {"dominant": "#7a4428", "secondary": ["#7a4428"], "samplingNotes": "sampled from reference front view"}, "colorVariation": {"palette": ["#7a4428"], "pattern": "mottled", "amplitude": 0.15, "heightCorrelation": 0.3}, "textureResolution": 1024, "textureProjection": {"mode": "uv", "repeat": [2.0, 2.0], "anisotropy": 8, "texelDensityIntent": "Preserve stable world/object-scale detail; do not stretch micro detail with component scale."}, "surfaceFrequencyBands": [{"id": "macro", "frequency": 2.0, "amplitude": 0.42, "role": "broad color and height breakup"}, {"id": "meso", "frequency": 12.0, "amplitude": 0.22, "role": "ridges, pores, grain, dents, or equivalent visible relief"}, {"id": "micro", "frequency": 56.0, "amplitude": 0.08, "role": "highlight breakup visible under grazing light"}], "roughness": {"base": 0.72, "variation": 0.15, "map": "independent-procedural-field", "localResponse": "higher roughness in cavities, lower roughness on worn edges"}, "metalness": {"base": 0.0, "variation": 0.0}, "normal": {"pattern": "derived-from-independent-height-field", "strength": 0.35, "scale": 24.0, "space": "tangent"}, "bump": {"pattern": "none", "amplitude": 0.0, "scale": 1.0}, "displacement": {"pattern": "none", "amplitude": 0.0, "scale": 1.0, "silhouetteAffects": false}, "ambientOcclusion": {"cavityStrength": 0.25, "contactShadowBias": 0.35, "notes": "Darken creases, seams, intersections, and recessed local features."}, "wear": {"edgeWear": 0.0, "scratches": [], "chips": []}, "dirt": {"amount": 0.0, "cavityBias": 0.0, "color": "#2F2A22"}, "localOverrides": [], "shaderNotes": ["Prefer MeshPhysicalMaterial when clearcoat, sheen, transmission, or thin-surface response is observed; otherwise use MeshStandardMaterial-compatible PBR channels.", "Generate albedo, roughness, height/normal, and AO independently; never alias albedo into roughness.", "Use normal/bump/displacement only when they map to observed surface relief.", "Use displacement geometry when the observed relief changes the close-up silhouette; texture-only relief is insufficient there."], "notes": "Replace with image-derived color, roughness, noise, and edge-wear notes.", "referenceMaterialId": "wood.unfinished", "materialFamily": "wood", "materialSubtype": "generic", "materialFinish": "unfinished", "materialReference": {"registry": "C:\\Users\\HuynhPhan\\.img2threejs\\releases\\0c0c49bc168e648dbaf9c8c080474de0b3a941b6\\img2threejs\\docs\\materials\\material-reference.json", "profileId": "wood.unfinished", "method": "family-subtype-finish", "confidence": 0.829, "sourceRefs": ["three.mesh-standard", "three.texture", "adobe.pbr-guide-1", "mit.material-recognition"], "requiredMaps": ["map", "roughnessMap", "normalMap"], "optionalMaps": ["aoMap", "anisotropyMap"], "validationViews": ["albedo-unlit", "neutral-studio", "grazing"]}, "anisotropy": {"base": 0.12, "variation": 0.0}, "referencePbr": {"version": "1.0", "sourceImage": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-vang-ban-cong\\/lab-i2t/nhavang/material-evidence/05-door.png", "extractor": "stage1_intake/extract_pbr_evidence.py", "method": "single-image pixel evidence with de-lighting estimate; not photogrammetry", "usable": true, "verdict": "pass", "confidence": 0.829, "estimatedFidelity": 0.829, "targetThreshold": 0.7, "hardLimit": "A single image cannot uniquely recover true albedo/roughness/normal/AO; maps are reference-derived estimates.", "maps": {"albedo": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-vang-ban-cong\\/lab-i2t/nhavang/material-evidence/pbr-05-door/door_albedo.png", "url": "door_albedo.png", "channel": "albedo", "source": "reference-pixel-extraction"}, "roughness": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-vang-ban-cong\\/lab-i2t/nhavang/material-evidence/pbr-05-door/door_roughness.png", "url": "door_roughness.png", "channel": "roughness", "source": "reference-pixel-extraction"}, "height": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-vang-ban-cong\\/lab-i2t/nhavang/material-evidence/pbr-05-door/door_height.png", "url": "door_height.png", "channel": "height", "source": "reference-pixel-extraction"}, "normal": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-vang-ban-cong\\/lab-i2t/nhavang/material-evidence/pbr-05-door/door_normal.png", "url": "door_normal.png", "channel": "normal", "source": "reference-pixel-extraction"}, "ao": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-vang-ban-cong\\/lab-i2t/nhavang/material-evidence/pbr-05-door/door_ao.png", "url": "door_ao.png", "channel": "ao", "source": "reference-pixel-extraction"}}, "diagnostics": {"sourceWidth": 30, "sourceHeight": 40, "mapSize": 512, "cropBBoxPixels": {"x": 0, "y": 0, "width": 30, "height": 40}, "mask": {"backgroundColor": "#563726", "backgroundNoise": 44.833, "transparentPixelFraction": 0.0, "foregroundCoverage": 1.0}, "mapStats": {"valueRange": 0.6565, "heightP90Gradient": 0.04503, "roughnessBase": 0.691, "roughnessVariation": 0.075, "normalStrength": 0.209, "blurRadius": 10}, "palette": ["#553524", "#DCD0CB", "#472B1D", "#70452B", "#9D6E4D"]}, "warnings": ["image is not clearly isolated from background; using most pixels as material evidence", "object/background separation is weak", "single-image inverse rendering cannot prove true physical PBR; confidence is capped"]}, "textureAnalysis": {"finishClass": "painted-metal", "recipe": {"metalness": 0.0, "roughness": 0.5, "clearcoat": 1.0, "clearcoatRoughness": 0.05, "transmission": 0.0, "ior": 1.5, "envMapIntensity": 1.0, "anisotropy": 0.0, "procedural": "flat-clearcoat"}, "palette": ["#593826", "#784A2D", "#513323", "#B9A69B", "#AB9B92"], "paletteHueRisk": [], "gradientAxis": "horizontal", "stats": {"meanLum": 105.9, "meanSaturation": 0.447, "gradientStrength": 0.523, "mottle": 0.022, "streakRatio": 1.41, "hueSpread": 0.001, "specularFraction": 0.0}}, "materialEvidence": {"componentId": "door_0", "regionId": "door", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-vang-ban-cong\\/lab-i2t/nhavang/material-evidence/05-door.png", "bbox": {"x": 280, "y": 380, "width": 30, "height": 40}, "sourceWidth": 599, "sourceHeight": 656, "loaderWarnings": [], "coverage": 0.0031}, "observations": ["chromatic base-colour response", "strong image-space gradient; verify it is material pattern, not lighting", "single-image PBR inference requires controlled render validation"], "hypothesis": {"componentId": "door_0", "regionId": "door", "materialId": null, "family": "wood", "subtype": "generic", "finish": "unfinished", "aliases": [], "confidence": 0.829, "source": "vision"}, "alternatives": []}},
    options
  );
  materialMap["awning"] = createSculptMaterial(
    "awning",
    {"id": "awning", "name": "Red canvas awning", "type": "standard", "shaderModel": "MeshStandardMaterial / PBR approximation", "baseColor": "#d0453c", "color": "#d0453c", "albedo": {"dominant": "#d0453c", "secondary": ["#d0453c"], "samplingNotes": "sampled from reference front view"}, "colorVariation": {"palette": ["#d0453c"], "pattern": "mottled", "amplitude": 0.15, "heightCorrelation": 0.3}, "textureResolution": 1024, "textureProjection": {"mode": "uv", "repeat": [2.0, 2.0], "anisotropy": 8, "texelDensityIntent": "Preserve stable world/object-scale detail; do not stretch micro detail with component scale."}, "surfaceFrequencyBands": [{"id": "macro", "frequency": 2.0, "amplitude": 0.42, "role": "broad color and height breakup"}, {"id": "meso", "frequency": 12.0, "amplitude": 0.22, "role": "ridges, pores, grain, dents, or equivalent visible relief"}, {"id": "micro", "frequency": 56.0, "amplitude": 0.08, "role": "highlight breakup visible under grazing light"}], "roughness": {"base": 0.85, "variation": 0.15, "map": "independent-procedural-field", "localResponse": "higher roughness in cavities, lower roughness on worn edges"}, "metalness": {"base": 0.0, "variation": 0.0}, "normal": {"pattern": "derived-from-independent-height-field", "strength": 0.35, "scale": 24.0, "space": "tangent"}, "bump": {"pattern": "none", "amplitude": 0.0, "scale": 1.0}, "displacement": {"pattern": "none", "amplitude": 0.0, "scale": 1.0, "silhouetteAffects": false}, "ambientOcclusion": {"cavityStrength": 0.25, "contactShadowBias": 0.35, "notes": "Darken creases, seams, intersections, and recessed local features."}, "wear": {"edgeWear": 0.0, "scratches": [], "chips": []}, "dirt": {"amount": 0.0, "cavityBias": 0.0, "color": "#2F2A22"}, "localOverrides": [], "shaderNotes": ["Prefer MeshPhysicalMaterial when clearcoat, sheen, transmission, or thin-surface response is observed; otherwise use MeshStandardMaterial-compatible PBR channels.", "Generate albedo, roughness, height/normal, and AO independently; never alias albedo into roughness.", "Use normal/bump/displacement only when they map to observed surface relief.", "Use displacement geometry when the observed relief changes the close-up silhouette; texture-only relief is insufficient there."], "notes": "Replace with image-derived color, roughness, noise, and edge-wear notes.", "referenceMaterialId": "fabric.woven-matte", "materialFamily": "fabric", "materialSubtype": "woven", "materialFinish": "matte", "materialReference": {"registry": "C:\\Users\\HuynhPhan\\.img2threejs\\releases\\0c0c49bc168e648dbaf9c8c080474de0b3a941b6\\img2threejs\\docs\\materials\\material-reference.json", "profileId": "fabric.woven-matte", "method": "family-subtype-finish", "confidence": 0.814, "sourceRefs": ["three.mesh-physical", "three.texture", "khronos.sheen", "mit.material-recognition"], "requiredMaps": ["map", "roughnessMap", "normalMap"], "optionalMaps": ["sheenColorMap", "sheenRoughnessMap", "aoMap"], "validationViews": ["albedo-unlit", "neutral-studio", "grazing", "reference-beauty"]}, "sheen": {"base": 0.65, "variation": 0.0}, "sheenRoughness": {"base": 0.75, "variation": 0.0}, "referencePbr": {"version": "1.0", "sourceImage": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-vang-ban-cong\\/lab-i2t/nhavang/material-evidence/06-awning.png", "extractor": "stage1_intake/extract_pbr_evidence.py", "method": "single-image pixel evidence with de-lighting estimate; not photogrammetry", "usable": true, "verdict": "pass", "confidence": 0.814, "estimatedFidelity": 0.814, "targetThreshold": 0.7, "hardLimit": "A single image cannot uniquely recover true albedo/roughness/normal/AO; maps are reference-derived estimates.", "maps": {"albedo": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-vang-ban-cong\\/lab-i2t/nhavang/material-evidence/pbr-06-awning/awning_albedo.png", "url": "awning_albedo.png", "channel": "albedo", "source": "reference-pixel-extraction"}, "roughness": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-vang-ban-cong\\/lab-i2t/nhavang/material-evidence/pbr-06-awning/awning_roughness.png", "url": "awning_roughness.png", "channel": "roughness", "source": "reference-pixel-extraction"}, "height": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-vang-ban-cong\\/lab-i2t/nhavang/material-evidence/pbr-06-awning/awning_height.png", "url": "awning_height.png", "channel": "height", "source": "reference-pixel-extraction"}, "normal": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-vang-ban-cong\\/lab-i2t/nhavang/material-evidence/pbr-06-awning/awning_normal.png", "url": "awning_normal.png", "channel": "normal", "source": "reference-pixel-extraction"}, "ao": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-vang-ban-cong\\/lab-i2t/nhavang/material-evidence/pbr-06-awning/awning_ao.png", "url": "awning_ao.png", "channel": "ao", "source": "reference-pixel-extraction"}}, "diagnostics": {"sourceWidth": 40, "sourceHeight": 25, "mapSize": 512, "cropBBoxPixels": {"x": 0, "y": 0, "width": 40, "height": 25}, "mask": {"backgroundColor": "#D6574B", "backgroundNoise": 32.078, "transparentPixelFraction": 0.0, "foregroundCoverage": 1.0}, "mapStats": {"valueRange": 0.4186, "heightP90Gradient": 0.02314, "roughnessBase": 0.685, "roughnessVariation": 0.05, "normalStrength": 0.183, "blurRadius": 10}, "palette": ["#D4564B", "#CD5046", "#C54A40", "#F3CA9D", "#E37965"]}, "warnings": ["image is not clearly isolated from background; using most pixels as material evidence", "object/background separation is weak", "single-image inverse rendering cannot prove true physical PBR; confidence is capped"]}, "textureAnalysis": {"finishClass": "painted-metal", "recipe": {"metalness": 0.0, "roughness": 0.5, "clearcoat": 1.0, "clearcoatRoughness": 0.05, "transmission": 0.0, "ior": 1.5, "envMapIntensity": 1.0, "anisotropy": 0.0, "procedural": "flat-clearcoat"}, "palette": ["#CE5247", "#CF5147", "#CE5146", "#CF5248", "#E69F7C"], "paletteHueRisk": [], "gradientAxis": "horizontal", "stats": {"meanLum": 124.1, "meanSaturation": 0.636, "gradientStrength": 0.243, "mottle": 0.007, "streakRatio": 1.05, "hueSpread": 0.004, "specularFraction": 0.0}}, "materialEvidence": {"componentId": "awning", "regionId": "awning", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-vang-ban-cong\\/lab-i2t/nhavang/material-evidence/06-awning.png", "bbox": {"x": 215, "y": 495, "width": 40, "height": 25}, "sourceWidth": 599, "sourceHeight": 656, "loaderWarnings": [], "coverage": 0.0025}, "observations": ["chromatic base-colour response", "strong image-space gradient; verify it is material pattern, not lighting", "single-image PBR inference requires controlled render validation"], "hypothesis": {"componentId": "awning", "regionId": "awning", "materialId": null, "family": "fabric", "subtype": "woven", "finish": "matte", "aliases": [], "confidence": 0.814, "source": "vision"}, "alternatives": []}},
    options
  );
  materialMap["interior"] = createSculptMaterial(
    "interior",
    {"id": "interior", "name": "Shop interior", "type": "standard", "shaderModel": "MeshStandardMaterial / PBR approximation", "baseColor": "#6e5440", "color": "#6e5440", "albedo": {"dominant": "#6e5440", "secondary": ["#6e5440"], "samplingNotes": "sampled from reference front view"}, "colorVariation": {"palette": ["#6e5440"], "pattern": "mottled", "amplitude": 0.15, "heightCorrelation": 0.3}, "textureResolution": 1024, "textureProjection": {"mode": "uv", "repeat": [2.0, 2.0], "anisotropy": 8, "texelDensityIntent": "Preserve stable world/object-scale detail; do not stretch micro detail with component scale."}, "surfaceFrequencyBands": [{"id": "macro", "frequency": 2.0, "amplitude": 0.42, "role": "broad color and height breakup"}, {"id": "meso", "frequency": 12.0, "amplitude": 0.22, "role": "ridges, pores, grain, dents, or equivalent visible relief"}, {"id": "micro", "frequency": 56.0, "amplitude": 0.08, "role": "highlight breakup visible under grazing light"}], "roughness": {"base": 0.78, "variation": 0.15, "map": "independent-procedural-field", "localResponse": "higher roughness in cavities, lower roughness on worn edges"}, "metalness": {"base": 0.0, "variation": 0.0}, "normal": {"pattern": "derived-from-independent-height-field", "strength": 0.35, "scale": 24.0, "space": "tangent"}, "bump": {"pattern": "none", "amplitude": 0.0, "scale": 1.0}, "displacement": {"pattern": "none", "amplitude": 0.0, "scale": 1.0, "silhouetteAffects": false}, "ambientOcclusion": {"cavityStrength": 0.25, "contactShadowBias": 0.35, "notes": "Darken creases, seams, intersections, and recessed local features."}, "wear": {"edgeWear": 0.0, "scratches": [], "chips": []}, "dirt": {"amount": 0.0, "cavityBias": 0.0, "color": "#2F2A22"}, "localOverrides": [], "shaderNotes": ["Prefer MeshPhysicalMaterial when clearcoat, sheen, transmission, or thin-surface response is observed; otherwise use MeshStandardMaterial-compatible PBR channels.", "Generate albedo, roughness, height/normal, and AO independently; never alias albedo into roughness.", "Use normal/bump/displacement only when they map to observed surface relief.", "Use displacement geometry when the observed relief changes the close-up silhouette; texture-only relief is insufficient there."], "notes": "Replace with image-derived color, roughness, noise, and edge-wear notes.", "referenceMaterialId": "stone.natural", "materialFamily": "stone", "materialSubtype": "natural", "materialFinish": "rough-or-polished", "materialReference": {"registry": "C:\\Users\\HuynhPhan\\.img2threejs\\releases\\0c0c49bc168e648dbaf9c8c080474de0b3a941b6\\img2threejs\\docs\\materials\\material-reference.json", "profileId": "stone.natural", "method": "family-subtype-finish", "confidence": 0.751, "sourceRefs": ["three.mesh-standard", "three.mesh-physical", "adobe.pbr-guide-1", "mit.material-recognition"], "requiredMaps": ["map", "roughnessMap", "normalMap"], "optionalMaps": ["aoMap", "displacementMap", "clearcoatMap"], "validationViews": ["albedo-unlit", "neutral-studio", "grazing", "reference-beauty"]}, "clearcoat": {"base": 0.0, "variation": 0.0}, "referencePbr": {"version": "1.0", "sourceImage": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-vang-ban-cong\\/lab-i2t/nhavang/material-evidence/07-interior.png", "extractor": "stage1_intake/extract_pbr_evidence.py", "method": "single-image pixel evidence with de-lighting estimate; not photogrammetry", "usable": true, "verdict": "pass", "confidence": 0.751, "estimatedFidelity": 0.751, "targetThreshold": 0.7, "hardLimit": "A single image cannot uniquely recover true albedo/roughness/normal/AO; maps are reference-derived estimates.", "maps": {"albedo": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-vang-ban-cong\\/lab-i2t/nhavang/material-evidence/pbr-07-interior/interior_albedo.png", "url": "interior_albedo.png", "channel": "albedo", "source": "reference-pixel-extraction"}, "roughness": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-vang-ban-cong\\/lab-i2t/nhavang/material-evidence/pbr-07-interior/interior_roughness.png", "url": "interior_roughness.png", "channel": "roughness", "source": "reference-pixel-extraction"}, "height": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-vang-ban-cong\\/lab-i2t/nhavang/material-evidence/pbr-07-interior/interior_height.png", "url": "interior_height.png", "channel": "height", "source": "reference-pixel-extraction"}, "normal": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-vang-ban-cong\\/lab-i2t/nhavang/material-evidence/pbr-07-interior/interior_normal.png", "url": "interior_normal.png", "channel": "normal", "source": "reference-pixel-extraction"}, "ao": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-vang-ban-cong\\/lab-i2t/nhavang/material-evidence/pbr-07-interior/interior_ao.png", "url": "interior_ao.png", "channel": "ao", "source": "reference-pixel-extraction"}}, "diagnostics": {"sourceWidth": 15, "sourceHeight": 30, "mapSize": 512, "cropBBoxPixels": {"x": 0, "y": 0, "width": 15, "height": 30}, "mask": {"backgroundColor": "#382217", "backgroundNoise": 14.318, "transparentPixelFraction": 0.0, "foregroundCoverage": 1.0}, "mapStats": {"valueRange": 0.08, "heightP90Gradient": 0.03926, "roughnessBase": 0.701, "roughnessVariation": 0.077, "normalStrength": 0.202, "blurRadius": 10}, "palette": ["#3B2418", "#2D1C12", "#352015", "#372217", "#40281C"]}, "warnings": ["image is not clearly isolated from background; using most pixels as material evidence", "object/background separation is weak", "single-image inverse rendering cannot prove true physical PBR; confidence is capped", "low value range weakens height/roughness inference"]}, "textureAnalysis": {"finishClass": "painted-metal", "recipe": {"metalness": 0.0, "roughness": 0.5, "clearcoat": 1.0, "clearcoatRoughness": 0.05, "transmission": 0.0, "ior": 1.5, "envMapIntensity": 1.0, "anisotropy": 0.0, "procedural": "flat-clearcoat"}, "palette": ["#2D1C12", "#3C2416", "#352116", "#392418", "#3D261B"], "paletteHueRisk": [], "gradientAxis": "vertical", "stats": {"meanLum": 38.9, "meanSaturation": 0.589, "gradientStrength": 0.048, "mottle": 0.002, "streakRatio": 0.44, "hueSpread": 0.0, "specularFraction": 0.0}}, "materialEvidence": {"componentId": "shop_back", "regionId": "interior", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-vang-ban-cong\\/lab-i2t/nhavang/material-evidence/07-interior.png", "bbox": {"x": 305, "y": 560, "width": 15, "height": 30}, "sourceWidth": 599, "sourceHeight": 656, "loaderWarnings": [], "coverage": 0.0011}, "observations": ["chromatic base-colour response", "directional surface frequency", "single-image PBR inference requires controlled render validation"], "hypothesis": {"componentId": "shop_back", "regionId": "interior", "materialId": null, "family": "stone", "subtype": "natural", "finish": "rough-or-polished", "aliases": [], "confidence": 0.751, "source": "vision"}, "alternatives": []}},
    options
  );
  materialMap["goods"] = createSculptMaterial(
    "goods",
    {"id": "goods", "name": "Colorful grocery goods", "type": "standard", "shaderModel": "MeshStandardMaterial / PBR approximation", "baseColor": "#e0a040", "color": "#e0a040", "albedo": {"dominant": "#e0a040", "secondary": ["#e0a040"], "samplingNotes": "sampled from reference front view"}, "colorVariation": {"palette": ["#e0a040"], "pattern": "mottled", "amplitude": 0.15, "heightCorrelation": 0.3}, "textureResolution": 1024, "textureProjection": {"mode": "uv", "repeat": [2.0, 2.0], "anisotropy": 8, "texelDensityIntent": "Preserve stable world/object-scale detail; do not stretch micro detail with component scale."}, "surfaceFrequencyBands": [{"id": "macro", "frequency": 2.0, "amplitude": 0.42, "role": "broad color and height breakup"}, {"id": "meso", "frequency": 12.0, "amplitude": 0.22, "role": "ridges, pores, grain, dents, or equivalent visible relief"}, {"id": "micro", "frequency": 56.0, "amplitude": 0.08, "role": "highlight breakup visible under grazing light"}], "roughness": {"base": 0.68, "variation": 0.15, "map": "independent-procedural-field", "localResponse": "higher roughness in cavities, lower roughness on worn edges"}, "metalness": {"base": 0.0, "variation": 0.0}, "normal": {"pattern": "derived-from-independent-height-field", "strength": 0.35, "scale": 24.0, "space": "tangent"}, "bump": {"pattern": "none", "amplitude": 0.0, "scale": 1.0}, "displacement": {"pattern": "none", "amplitude": 0.0, "scale": 1.0, "silhouetteAffects": false}, "ambientOcclusion": {"cavityStrength": 0.25, "contactShadowBias": 0.35, "notes": "Darken creases, seams, intersections, and recessed local features."}, "wear": {"edgeWear": 0.0, "scratches": [], "chips": []}, "dirt": {"amount": 0.0, "cavityBias": 0.0, "color": "#2F2A22"}, "localOverrides": [], "shaderNotes": ["Prefer MeshPhysicalMaterial when clearcoat, sheen, transmission, or thin-surface response is observed; otherwise use MeshStandardMaterial-compatible PBR channels.", "Generate albedo, roughness, height/normal, and AO independently; never alias albedo into roughness.", "Use normal/bump/displacement only when they map to observed surface relief.", "Use displacement geometry when the observed relief changes the close-up silhouette; texture-only relief is insufficient there."], "notes": "Replace with image-derived color, roughness, noise, and edge-wear notes.", "referenceMaterialId": "plastic.matte", "materialFamily": "plastic", "materialSubtype": "generic-polymer", "materialFinish": "matte", "materialReference": {"registry": "C:\\Users\\HuynhPhan\\.img2threejs\\releases\\0c0c49bc168e648dbaf9c8c080474de0b3a941b6\\img2threejs\\docs\\materials\\material-reference.json", "profileId": "plastic.matte", "method": "family-subtype-finish", "confidence": 0.86, "sourceRefs": ["three.mesh-standard", "adobe.pbr-guide-1", "google.filament-pbr", "mit.material-recognition"], "requiredMaps": ["map", "roughnessMap"], "optionalMaps": ["normalMap", "aoMap"], "validationViews": ["albedo-unlit", "neutral-studio", "grazing"]}, "ior": {"base": 1.5, "variation": 0.0}, "referencePbr": {"version": "1.0", "sourceImage": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-vang-ban-cong\\/lab-i2t/nhavang/material-evidence/08-goods.png", "extractor": "stage1_intake/extract_pbr_evidence.py", "method": "single-image pixel evidence with de-lighting estimate; not photogrammetry", "usable": true, "verdict": "pass", "confidence": 0.86, "estimatedFidelity": 0.86, "targetThreshold": 0.7, "hardLimit": "A single image cannot uniquely recover true albedo/roughness/normal/AO; maps are reference-derived estimates.", "maps": {"albedo": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-vang-ban-cong\\/lab-i2t/nhavang/material-evidence/pbr-08-goods/goods_albedo.png", "url": "goods_albedo.png", "channel": "albedo", "source": "reference-pixel-extraction"}, "roughness": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-vang-ban-cong\\/lab-i2t/nhavang/material-evidence/pbr-08-goods/goods_roughness.png", "url": "goods_roughness.png", "channel": "roughness", "source": "reference-pixel-extraction"}, "height": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-vang-ban-cong\\/lab-i2t/nhavang/material-evidence/pbr-08-goods/goods_height.png", "url": "goods_height.png", "channel": "height", "source": "reference-pixel-extraction"}, "normal": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-vang-ban-cong\\/lab-i2t/nhavang/material-evidence/pbr-08-goods/goods_normal.png", "url": "goods_normal.png", "channel": "normal", "source": "reference-pixel-extraction"}, "ao": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-vang-ban-cong\\/lab-i2t/nhavang/material-evidence/pbr-08-goods/goods_ao.png", "url": "goods_ao.png", "channel": "ao", "source": "reference-pixel-extraction"}}, "diagnostics": {"sourceWidth": 25, "sourceHeight": 20, "mapSize": 512, "cropBBoxPixels": {"x": 0, "y": 0, "width": 25, "height": 20}, "mask": {"backgroundColor": "#524334", "backgroundNoise": 70.81, "transparentPixelFraction": 0.0, "foregroundCoverage": 0.668}, "mapStats": {"valueRange": 0.5147, "heightP90Gradient": 0.0471, "roughnessBase": 0.71, "roughnessVariation": 0.097, "normalStrength": 0.211, "blurRadius": 10}, "palette": ["#888665", "#4D544C", "#362A20", "#8D5A42", "#BA9C65"]}, "warnings": ["single-image inverse rendering cannot prove true physical PBR; confidence is capped"]}, "textureAnalysis": {"finishClass": "painted-metal", "recipe": {"metalness": 0.0, "roughness": 0.5, "clearcoat": 1.0, "clearcoatRoughness": 0.05, "transmission": 0.0, "ior": 1.5, "envMapIntensity": 1.0, "anisotropy": 0.0, "procedural": "flat-clearcoat"}, "palette": ["#242620", "#767B67", "#857F66", "#75877E", "#261E16"], "paletteHueRisk": [], "gradientAxis": "vertical", "stats": {"meanLum": 105.6, "meanSaturation": 0.272, "gradientStrength": 0.443, "mottle": 0.021, "streakRatio": 1.15, "hueSpread": 0.124, "specularFraction": 0.0}}, "materialEvidence": {"componentId": "goods_0_0", "regionId": "goods", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-vang-ban-cong\\/lab-i2t/nhavang/material-evidence/08-goods.png", "bbox": {"x": 232, "y": 550, "width": 25, "height": 20}, "sourceWidth": 599, "sourceHeight": 656, "loaderWarnings": [], "coverage": 0.0013}, "observations": ["chromatic base-colour response", "strong image-space gradient; verify it is material pattern, not lighting", "single-image PBR inference requires controlled render validation"], "hypothesis": {"componentId": "goods_0_0", "regionId": "goods", "materialId": null, "family": "plastic", "subtype": "generic-polymer", "finish": "matte", "aliases": [], "confidence": 0.86, "source": "vision"}, "alternatives": []}},
    options
  );
  materialMap["crate"] = createSculptMaterial(
    "crate",
    {"id": "crate", "name": "Wooden crate", "type": "standard", "shaderModel": "MeshStandardMaterial / PBR approximation", "baseColor": "#a8733e", "color": "#a8733e", "albedo": {"dominant": "#a8733e", "secondary": ["#a8733e"], "samplingNotes": "sampled from reference front view"}, "colorVariation": {"palette": ["#a8733e"], "pattern": "mottled", "amplitude": 0.15, "heightCorrelation": 0.3}, "textureResolution": 1024, "textureProjection": {"mode": "uv", "repeat": [2.0, 2.0], "anisotropy": 8, "texelDensityIntent": "Preserve stable world/object-scale detail; do not stretch micro detail with component scale."}, "surfaceFrequencyBands": [{"id": "macro", "frequency": 2.0, "amplitude": 0.42, "role": "broad color and height breakup"}, {"id": "meso", "frequency": 12.0, "amplitude": 0.22, "role": "ridges, pores, grain, dents, or equivalent visible relief"}, {"id": "micro", "frequency": 56.0, "amplitude": 0.08, "role": "highlight breakup visible under grazing light"}], "roughness": {"base": 0.72, "variation": 0.15, "map": "independent-procedural-field", "localResponse": "higher roughness in cavities, lower roughness on worn edges"}, "metalness": {"base": 0.0, "variation": 0.0}, "normal": {"pattern": "derived-from-independent-height-field", "strength": 0.35, "scale": 24.0, "space": "tangent"}, "bump": {"pattern": "none", "amplitude": 0.0, "scale": 1.0}, "displacement": {"pattern": "none", "amplitude": 0.0, "scale": 1.0, "silhouetteAffects": false}, "ambientOcclusion": {"cavityStrength": 0.25, "contactShadowBias": 0.35, "notes": "Darken creases, seams, intersections, and recessed local features."}, "wear": {"edgeWear": 0.0, "scratches": [], "chips": []}, "dirt": {"amount": 0.0, "cavityBias": 0.0, "color": "#2F2A22"}, "localOverrides": [], "shaderNotes": ["Prefer MeshPhysicalMaterial when clearcoat, sheen, transmission, or thin-surface response is observed; otherwise use MeshStandardMaterial-compatible PBR channels.", "Generate albedo, roughness, height/normal, and AO independently; never alias albedo into roughness.", "Use normal/bump/displacement only when they map to observed surface relief.", "Use displacement geometry when the observed relief changes the close-up silhouette; texture-only relief is insufficient there."], "notes": "Replace with image-derived color, roughness, noise, and edge-wear notes.", "referenceMaterialId": "wood.unfinished", "materialFamily": "wood", "materialSubtype": "generic", "materialFinish": "unfinished", "materialReference": {"registry": "C:\\Users\\HuynhPhan\\.img2threejs\\releases\\0c0c49bc168e648dbaf9c8c080474de0b3a941b6\\img2threejs\\docs\\materials\\material-reference.json", "profileId": "wood.unfinished", "method": "family-subtype-finish", "confidence": 0.805, "sourceRefs": ["three.mesh-standard", "three.texture", "adobe.pbr-guide-1", "mit.material-recognition"], "requiredMaps": ["map", "roughnessMap", "normalMap"], "optionalMaps": ["aoMap", "anisotropyMap"], "validationViews": ["albedo-unlit", "neutral-studio", "grazing"]}, "anisotropy": {"base": 0.12, "variation": 0.0}, "referencePbr": {"version": "1.0", "sourceImage": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-vang-ban-cong\\/lab-i2t/nhavang/material-evidence/09-crate.png", "extractor": "stage1_intake/extract_pbr_evidence.py", "method": "single-image pixel evidence with de-lighting estimate; not photogrammetry", "usable": true, "verdict": "pass", "confidence": 0.805, "estimatedFidelity": 0.805, "targetThreshold": 0.7, "hardLimit": "A single image cannot uniquely recover true albedo/roughness/normal/AO; maps are reference-derived estimates.", "maps": {"albedo": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-vang-ban-cong\\/lab-i2t/nhavang/material-evidence/pbr-09-crate/crate_albedo.png", "url": "crate_albedo.png", "channel": "albedo", "source": "reference-pixel-extraction"}, "roughness": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-vang-ban-cong\\/lab-i2t/nhavang/material-evidence/pbr-09-crate/crate_roughness.png", "url": "crate_roughness.png", "channel": "roughness", "source": "reference-pixel-extraction"}, "height": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-vang-ban-cong\\/lab-i2t/nhavang/material-evidence/pbr-09-crate/crate_height.png", "url": "crate_height.png", "channel": "height", "source": "reference-pixel-extraction"}, "normal": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-vang-ban-cong\\/lab-i2t/nhavang/material-evidence/pbr-09-crate/crate_normal.png", "url": "crate_normal.png", "channel": "normal", "source": "reference-pixel-extraction"}, "ao": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-vang-ban-cong\\/lab-i2t/nhavang/material-evidence/pbr-09-crate/crate_ao.png", "url": "crate_ao.png", "channel": "ao", "source": "reference-pixel-extraction"}}, "diagnostics": {"sourceWidth": 25, "sourceHeight": 15, "mapSize": 512, "cropBBoxPixels": {"x": 0, "y": 0, "width": 25, "height": 15}, "mask": {"backgroundColor": "#B67C4E", "backgroundNoise": 76.746, "transparentPixelFraction": 0.0, "foregroundCoverage": 1.0}, "mapStats": {"valueRange": 0.3826, "heightP90Gradient": 0.05898, "roughnessBase": 0.716, "roughnessVariation": 0.115, "normalStrength": 0.225, "blurRadius": 10}, "palette": ["#C0844D", "#725F30", "#96951C", "#BBBA1E", "#CA512B"]}, "warnings": ["image is not clearly isolated from background; using most pixels as material evidence", "object/background separation is weak", "single-image inverse rendering cannot prove true physical PBR; confidence is capped"]}, "textureAnalysis": {"finishClass": "painted-metal", "recipe": {"metalness": 0.0, "roughness": 0.5, "clearcoat": 1.0, "clearcoatRoughness": 0.05, "transmission": 0.0, "ior": 1.5, "envMapIntensity": 1.0, "anisotropy": 0.0, "procedural": "flat-clearcoat"}, "palette": ["#706947", "#A2821F", "#A98722", "#C2904A", "#BB7E4E"], "paletteHueRisk": [], "gradientAxis": "vertical", "stats": {"meanLum": 130.6, "meanSaturation": 0.696, "gradientStrength": 0.203, "mottle": 0.019, "streakRatio": 1.4, "hueSpread": 0.054, "specularFraction": 0.0}}, "materialEvidence": {"componentId": "crate", "regionId": "crate", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-vang-ban-cong\\/lab-i2t/nhavang/material-evidence/09-crate.png", "bbox": {"x": 225, "y": 585, "width": 25, "height": 15}, "sourceWidth": 599, "sourceHeight": 656, "loaderWarnings": [], "coverage": 0.001}, "observations": ["chromatic base-colour response", "strong image-space gradient; verify it is material pattern, not lighting", "single-image PBR inference requires controlled render validation"], "hypothesis": {"componentId": "crate", "regionId": "crate", "materialId": null, "family": "wood", "subtype": "generic", "finish": "unfinished", "aliases": [], "confidence": 0.805, "source": "vision"}, "alternatives": []}},
    options
  );
  materialMap["leaf"] = createSculptMaterial(
    "leaf",
    {"id": "leaf", "name": "Plant leaves", "type": "standard", "shaderModel": "MeshStandardMaterial / PBR approximation", "baseColor": "#4f9a3a", "color": "#4f9a3a", "albedo": {"dominant": "#4f9a3a", "secondary": ["#4f9a3a"], "samplingNotes": "sampled from reference front view"}, "colorVariation": {"palette": ["#4f9a3a"], "pattern": "mottled", "amplitude": 0.15, "heightCorrelation": 0.3}, "textureResolution": 1024, "textureProjection": {"mode": "uv", "repeat": [2.0, 2.0], "anisotropy": 8, "texelDensityIntent": "Preserve stable world/object-scale detail; do not stretch micro detail with component scale."}, "surfaceFrequencyBands": [{"id": "macro", "frequency": 2.0, "amplitude": 0.42, "role": "broad color and height breakup"}, {"id": "meso", "frequency": 12.0, "amplitude": 0.22, "role": "ridges, pores, grain, dents, or equivalent visible relief"}, {"id": "micro", "frequency": 56.0, "amplitude": 0.08, "role": "highlight breakup visible under grazing light"}], "roughness": {"base": 0.85, "variation": 0.15, "map": "independent-procedural-field", "localResponse": "higher roughness in cavities, lower roughness on worn edges"}, "metalness": {"base": 0.0, "variation": 0.0}, "normal": {"pattern": "derived-from-independent-height-field", "strength": 0.35, "scale": 24.0, "space": "tangent"}, "bump": {"pattern": "none", "amplitude": 0.0, "scale": 1.0}, "displacement": {"pattern": "none", "amplitude": 0.0, "scale": 1.0, "silhouetteAffects": false}, "ambientOcclusion": {"cavityStrength": 0.25, "contactShadowBias": 0.35, "notes": "Darken creases, seams, intersections, and recessed local features."}, "wear": {"edgeWear": 0.0, "scratches": [], "chips": []}, "dirt": {"amount": 0.0, "cavityBias": 0.0, "color": "#2F2A22"}, "localOverrides": [], "shaderNotes": ["Prefer MeshPhysicalMaterial when clearcoat, sheen, transmission, or thin-surface response is observed; otherwise use MeshStandardMaterial-compatible PBR channels.", "Generate albedo, roughness, height/normal, and AO independently; never alias albedo into roughness.", "Use normal/bump/displacement only when they map to observed surface relief.", "Use displacement geometry when the observed relief changes the close-up silhouette; texture-only relief is insufficient there."], "notes": "Replace with image-derived color, roughness, noise, and edge-wear notes.", "referenceMaterialId": "fabric.woven-matte", "materialFamily": "fabric", "materialSubtype": "woven", "materialFinish": "matte", "materialReference": {"registry": "C:\\Users\\HuynhPhan\\.img2threejs\\releases\\0c0c49bc168e648dbaf9c8c080474de0b3a941b6\\img2threejs\\docs\\materials\\material-reference.json", "profileId": "fabric.woven-matte", "method": "family-subtype-finish", "confidence": 0.806, "sourceRefs": ["three.mesh-physical", "three.texture", "khronos.sheen", "mit.material-recognition"], "requiredMaps": ["map", "roughnessMap", "normalMap"], "optionalMaps": ["sheenColorMap", "sheenRoughnessMap", "aoMap"], "validationViews": ["albedo-unlit", "neutral-studio", "grazing", "reference-beauty"]}, "sheen": {"base": 0.65, "variation": 0.0}, "sheenRoughness": {"base": 0.75, "variation": 0.0}, "referencePbr": {"version": "1.0", "sourceImage": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-vang-ban-cong\\/lab-i2t/nhavang/material-evidence/10-leaf.png", "extractor": "stage1_intake/extract_pbr_evidence.py", "method": "single-image pixel evidence with de-lighting estimate; not photogrammetry", "usable": true, "verdict": "pass", "confidence": 0.806, "estimatedFidelity": 0.806, "targetThreshold": 0.7, "hardLimit": "A single image cannot uniquely recover true albedo/roughness/normal/AO; maps are reference-derived estimates.", "maps": {"albedo": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-vang-ban-cong\\/lab-i2t/nhavang/material-evidence/pbr-10-leaf/leaf_albedo.png", "url": "leaf_albedo.png", "channel": "albedo", "source": "reference-pixel-extraction"}, "roughness": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-vang-ban-cong\\/lab-i2t/nhavang/material-evidence/pbr-10-leaf/leaf_roughness.png", "url": "leaf_roughness.png", "channel": "roughness", "source": "reference-pixel-extraction"}, "height": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-vang-ban-cong\\/lab-i2t/nhavang/material-evidence/pbr-10-leaf/leaf_height.png", "url": "leaf_height.png", "channel": "height", "source": "reference-pixel-extraction"}, "normal": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-vang-ban-cong\\/lab-i2t/nhavang/material-evidence/pbr-10-leaf/leaf_normal.png", "url": "leaf_normal.png", "channel": "normal", "source": "reference-pixel-extraction"}, "ao": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-vang-ban-cong\\/lab-i2t/nhavang/material-evidence/pbr-10-leaf/leaf_ao.png", "url": "leaf_ao.png", "channel": "ao", "source": "reference-pixel-extraction"}}, "diagnostics": {"sourceWidth": 25, "sourceHeight": 20, "mapSize": 512, "cropBBoxPixels": {"x": 0, "y": 0, "width": 25, "height": 20}, "mask": {"backgroundColor": "#7F892F", "backgroundNoise": 78.6, "transparentPixelFraction": 0.0, "foregroundCoverage": 1.0}, "mapStats": {"valueRange": 0.3858, "heightP90Gradient": 0.0641, "roughnessBase": 0.734, "roughnessVariation": 0.115, "normalStrength": 0.231, "blurRadius": 10}, "palette": ["#6E8328", "#8C982F", "#4F691D", "#344A15", "#C29E3C"]}, "warnings": ["image is not clearly isolated from background; using most pixels as material evidence", "object/background separation is weak", "single-image inverse rendering cannot prove true physical PBR; confidence is capped"]}, "textureAnalysis": {"finishClass": "painted-metal", "recipe": {"metalness": 0.0, "roughness": 0.5, "clearcoat": 1.0, "clearcoatRoughness": 0.05, "transmission": 0.0, "ior": 1.5, "envMapIntensity": 1.0, "anisotropy": 0.0, "procedural": "flat-clearcoat"}, "palette": ["#B09637", "#708629", "#607424", "#5B6F21", "#4B611C"], "paletteHueRisk": [], "gradientAxis": "horizontal", "stats": {"meanLum": 109.4, "meanSaturation": 0.702, "gradientStrength": 0.259, "mottle": 0.022, "streakRatio": 1.21, "hueSpread": 0.026, "specularFraction": 0.0}}, "materialEvidence": {"componentId": "plant_0", "regionId": "leaf", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-vang-ban-cong\\/lab-i2t/nhavang/material-evidence/10-leaf.png", "bbox": {"x": 205, "y": 405, "width": 25, "height": 20}, "sourceWidth": 599, "sourceHeight": 656, "loaderWarnings": [], "coverage": 0.0013}, "observations": ["chromatic base-colour response", "strong image-space gradient; verify it is material pattern, not lighting", "single-image PBR inference requires controlled render validation"], "hypothesis": {"componentId": "plant_0", "regionId": "leaf", "materialId": null, "family": "fabric", "subtype": "woven", "finish": "matte", "aliases": [], "confidence": 0.806, "source": "vision"}, "alternatives": []}},
    options
  );
  materialMap["pot"] = createSculptMaterial(
    "pot",
    {"id": "pot", "name": "Terracotta pot", "type": "standard", "shaderModel": "MeshStandardMaterial / PBR approximation", "baseColor": "#b8643a", "color": "#b8643a", "albedo": {"dominant": "#b8643a", "secondary": ["#b8643a"], "samplingNotes": "sampled from reference front view"}, "colorVariation": {"palette": ["#b8643a"], "pattern": "mottled", "amplitude": 0.15, "heightCorrelation": 0.3}, "textureResolution": 1024, "textureProjection": {"mode": "uv", "repeat": [2.0, 2.0], "anisotropy": 8, "texelDensityIntent": "Preserve stable world/object-scale detail; do not stretch micro detail with component scale."}, "surfaceFrequencyBands": [{"id": "macro", "frequency": 2.0, "amplitude": 0.42, "role": "broad color and height breakup"}, {"id": "meso", "frequency": 12.0, "amplitude": 0.22, "role": "ridges, pores, grain, dents, or equivalent visible relief"}, {"id": "micro", "frequency": 56.0, "amplitude": 0.08, "role": "highlight breakup visible under grazing light"}], "roughness": {"base": 0.78, "variation": 0.15, "map": "independent-procedural-field", "localResponse": "higher roughness in cavities, lower roughness on worn edges"}, "metalness": {"base": 0.0, "variation": 0.0}, "normal": {"pattern": "derived-from-independent-height-field", "strength": 0.35, "scale": 24.0, "space": "tangent"}, "bump": {"pattern": "none", "amplitude": 0.0, "scale": 1.0}, "displacement": {"pattern": "none", "amplitude": 0.0, "scale": 1.0, "silhouetteAffects": false}, "ambientOcclusion": {"cavityStrength": 0.25, "contactShadowBias": 0.35, "notes": "Darken creases, seams, intersections, and recessed local features."}, "wear": {"edgeWear": 0.0, "scratches": [], "chips": []}, "dirt": {"amount": 0.0, "cavityBias": 0.0, "color": "#2F2A22"}, "localOverrides": [], "shaderNotes": ["Prefer MeshPhysicalMaterial when clearcoat, sheen, transmission, or thin-surface response is observed; otherwise use MeshStandardMaterial-compatible PBR channels.", "Generate albedo, roughness, height/normal, and AO independently; never alias albedo into roughness.", "Use normal/bump/displacement only when they map to observed surface relief.", "Use displacement geometry when the observed relief changes the close-up silhouette; texture-only relief is insufficient there."], "notes": "Replace with image-derived color, roughness, noise, and edge-wear notes.", "referenceMaterialId": "stone.natural", "materialFamily": "stone", "materialSubtype": "natural", "materialFinish": "rough-or-polished", "materialReference": {"registry": "C:\\Users\\HuynhPhan\\.img2threejs\\releases\\0c0c49bc168e648dbaf9c8c080474de0b3a941b6\\img2threejs\\docs\\materials\\material-reference.json", "profileId": "stone.natural", "method": "family-subtype-finish", "confidence": 0.765, "sourceRefs": ["three.mesh-standard", "three.mesh-physical", "adobe.pbr-guide-1", "mit.material-recognition"], "requiredMaps": ["map", "roughnessMap", "normalMap"], "optionalMaps": ["aoMap", "displacementMap", "clearcoatMap"], "validationViews": ["albedo-unlit", "neutral-studio", "grazing", "reference-beauty"]}, "clearcoat": {"base": 0.0, "variation": 0.0}, "referencePbr": {"version": "1.0", "sourceImage": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-vang-ban-cong\\/lab-i2t/nhavang/material-evidence/11-pot.png", "extractor": "stage1_intake/extract_pbr_evidence.py", "method": "single-image pixel evidence with de-lighting estimate; not photogrammetry", "usable": true, "verdict": "pass", "confidence": 0.765, "estimatedFidelity": 0.765, "targetThreshold": 0.7, "hardLimit": "A single image cannot uniquely recover true albedo/roughness/normal/AO; maps are reference-derived estimates.", "maps": {"albedo": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-vang-ban-cong\\/lab-i2t/nhavang/material-evidence/pbr-11-pot/pot_albedo.png", "url": "pot_albedo.png", "channel": "albedo", "source": "reference-pixel-extraction"}, "roughness": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-vang-ban-cong\\/lab-i2t/nhavang/material-evidence/pbr-11-pot/pot_roughness.png", "url": "pot_roughness.png", "channel": "roughness", "source": "reference-pixel-extraction"}, "height": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-vang-ban-cong\\/lab-i2t/nhavang/material-evidence/pbr-11-pot/pot_height.png", "url": "pot_height.png", "channel": "height", "source": "reference-pixel-extraction"}, "normal": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-vang-ban-cong\\/lab-i2t/nhavang/material-evidence/pbr-11-pot/pot_normal.png", "url": "pot_normal.png", "channel": "normal", "source": "reference-pixel-extraction"}, "ao": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-vang-ban-cong\\/lab-i2t/nhavang/material-evidence/pbr-11-pot/pot_ao.png", "url": "pot_ao.png", "channel": "ao", "source": "reference-pixel-extraction"}}, "diagnostics": {"sourceWidth": 10, "sourceHeight": 10, "mapSize": 512, "cropBBoxPixels": {"x": 0, "y": 0, "width": 10, "height": 10}, "mask": {"backgroundColor": "#53401B", "backgroundNoise": 59.211, "transparentPixelFraction": 0.0, "foregroundCoverage": 1.0}, "mapStats": {"valueRange": 0.2214, "heightP90Gradient": 0.03159, "roughnessBase": 0.688, "roughnessVariation": 0.054, "normalStrength": 0.193, "blurRadius": 10}, "palette": ["#52401A", "#AA5027", "#8A4221", "#2F3116", "#6C3C1C"]}, "warnings": ["image is not clearly isolated from background; using most pixels as material evidence", "object/background separation is weak", "single-image inverse rendering cannot prove true physical PBR; confidence is capped", "low value range weakens height/roughness inference"]}, "textureAnalysis": {"finishClass": "painted-metal", "recipe": {"metalness": 0.0, "roughness": 0.5, "clearcoat": 1.0, "clearcoatRoughness": 0.05, "transmission": 0.0, "ior": 1.5, "envMapIntensity": 1.0, "anisotropy": 0.0, "procedural": "flat-clearcoat"}, "palette": ["#373E17", "#483519", "#7F4220", "#804620", "#884822"], "paletteHueRisk": [], "gradientAxis": "vertical", "stats": {"meanLum": 72.6, "meanSaturation": 0.701, "gradientStrength": 0.14, "mottle": 0.003, "streakRatio": 0.72, "hueSpread": 0.047, "specularFraction": 0.0}}, "materialEvidence": {"componentId": "pot_0", "regionId": "pot", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-vang-ban-cong\\/lab-i2t/nhavang/material-evidence/11-pot.png", "bbox": {"x": 215, "y": 425, "width": 10, "height": 10}, "sourceWidth": 599, "sourceHeight": 656, "loaderWarnings": [], "coverage": 0.0003}, "observations": ["chromatic base-colour response", "single-image PBR inference requires controlled render validation"], "hypothesis": {"componentId": "pot_0", "regionId": "pot", "materialId": null, "family": "stone", "subtype": "natural", "finish": "rough-or-polished", "aliases": [], "confidence": 0.765, "source": "vision"}, "alternatives": []}},
    options
  );
  materialMap["cloth_w"] = createSculptMaterial(
    "cloth_w",
    {"id": "cloth_w", "name": "White laundry", "type": "standard", "shaderModel": "MeshStandardMaterial / PBR approximation", "baseColor": "#f2f2ee", "color": "#f2f2ee", "albedo": {"dominant": "#f2f2ee", "secondary": ["#f2f2ee"], "samplingNotes": "sampled from reference front view"}, "colorVariation": {"palette": ["#f2f2ee"], "pattern": "mottled", "amplitude": 0.15, "heightCorrelation": 0.3}, "textureResolution": 1024, "textureProjection": {"mode": "uv", "repeat": [2.0, 2.0], "anisotropy": 8, "texelDensityIntent": "Preserve stable world/object-scale detail; do not stretch micro detail with component scale."}, "surfaceFrequencyBands": [{"id": "macro", "frequency": 2.0, "amplitude": 0.42, "role": "broad color and height breakup"}, {"id": "meso", "frequency": 12.0, "amplitude": 0.22, "role": "ridges, pores, grain, dents, or equivalent visible relief"}, {"id": "micro", "frequency": 56.0, "amplitude": 0.08, "role": "highlight breakup visible under grazing light"}], "roughness": {"base": 0.85, "variation": 0.15, "map": "independent-procedural-field", "localResponse": "higher roughness in cavities, lower roughness on worn edges"}, "metalness": {"base": 0.0, "variation": 0.0}, "normal": {"pattern": "derived-from-independent-height-field", "strength": 0.35, "scale": 24.0, "space": "tangent"}, "bump": {"pattern": "none", "amplitude": 0.0, "scale": 1.0}, "displacement": {"pattern": "none", "amplitude": 0.0, "scale": 1.0, "silhouetteAffects": false}, "ambientOcclusion": {"cavityStrength": 0.25, "contactShadowBias": 0.35, "notes": "Darken creases, seams, intersections, and recessed local features."}, "wear": {"edgeWear": 0.0, "scratches": [], "chips": []}, "dirt": {"amount": 0.0, "cavityBias": 0.0, "color": "#2F2A22"}, "localOverrides": [], "shaderNotes": ["Prefer MeshPhysicalMaterial when clearcoat, sheen, transmission, or thin-surface response is observed; otherwise use MeshStandardMaterial-compatible PBR channels.", "Generate albedo, roughness, height/normal, and AO independently; never alias albedo into roughness.", "Use normal/bump/displacement only when they map to observed surface relief.", "Use displacement geometry when the observed relief changes the close-up silhouette; texture-only relief is insufficient there."], "notes": "Replace with image-derived color, roughness, noise, and edge-wear notes.", "referenceMaterialId": "fabric.woven-matte", "materialFamily": "fabric", "materialSubtype": "woven", "materialFinish": "matte", "materialReference": {"registry": "C:\\Users\\HuynhPhan\\.img2threejs\\releases\\0c0c49bc168e648dbaf9c8c080474de0b3a941b6\\img2threejs\\docs\\materials\\material-reference.json", "profileId": "fabric.woven-matte", "method": "family-subtype-finish", "confidence": 0.86, "sourceRefs": ["three.mesh-physical", "three.texture", "khronos.sheen", "mit.material-recognition"], "requiredMaps": ["map", "roughnessMap", "normalMap"], "optionalMaps": ["sheenColorMap", "sheenRoughnessMap", "aoMap"], "validationViews": ["albedo-unlit", "neutral-studio", "grazing", "reference-beauty"]}, "sheen": {"base": 0.65, "variation": 0.0}, "sheenRoughness": {"base": 0.75, "variation": 0.0}, "referencePbr": {"version": "1.0", "sourceImage": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-vang-ban-cong\\/lab-i2t/nhavang/material-evidence/12-cloth_w.png", "extractor": "stage1_intake/extract_pbr_evidence.py", "method": "single-image pixel evidence with de-lighting estimate; not photogrammetry", "usable": true, "verdict": "pass", "confidence": 0.86, "estimatedFidelity": 0.86, "targetThreshold": 0.7, "hardLimit": "A single image cannot uniquely recover true albedo/roughness/normal/AO; maps are reference-derived estimates.", "maps": {"albedo": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-vang-ban-cong\\/lab-i2t/nhavang/material-evidence/pbr-12-cloth_w/cloth-w_albedo.png", "url": "cloth-w_albedo.png", "channel": "albedo", "source": "reference-pixel-extraction"}, "roughness": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-vang-ban-cong\\/lab-i2t/nhavang/material-evidence/pbr-12-cloth_w/cloth-w_roughness.png", "url": "cloth-w_roughness.png", "channel": "roughness", "source": "reference-pixel-extraction"}, "height": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-vang-ban-cong\\/lab-i2t/nhavang/material-evidence/pbr-12-cloth_w/cloth-w_height.png", "url": "cloth-w_height.png", "channel": "height", "source": "reference-pixel-extraction"}, "normal": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-vang-ban-cong\\/lab-i2t/nhavang/material-evidence/pbr-12-cloth_w/cloth-w_normal.png", "url": "cloth-w_normal.png", "channel": "normal", "source": "reference-pixel-extraction"}, "ao": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-vang-ban-cong\\/lab-i2t/nhavang/material-evidence/pbr-12-cloth_w/cloth-w_ao.png", "url": "cloth-w_ao.png", "channel": "ao", "source": "reference-pixel-extraction"}}, "diagnostics": {"sourceWidth": 12, "sourceHeight": 18, "mapSize": 512, "cropBBoxPixels": {"x": 0, "y": 0, "width": 12, "height": 5}, "mask": {"backgroundColor": "#D9CEC7", "backgroundNoise": 33.719, "transparentPixelFraction": 0.0, "foregroundCoverage": 0.0926}, "mapStats": {"valueRange": 0.5721, "heightP90Gradient": 0.02297, "roughnessBase": 0.68, "roughnessVariation": 0.05, "normalStrength": 0.183, "blurRadius": 10}, "palette": ["#573015", "#9D734D", "#B59F92", "#946138", "#845637"]}, "warnings": ["single-image inverse rendering cannot prove true physical PBR; confidence is capped"]}, "textureAnalysis": {"finishClass": "painted-metal", "recipe": {"metalness": 0.0, "roughness": 0.5, "clearcoat": 1.0, "clearcoatRoughness": 0.05, "transmission": 0.0, "ior": 1.5, "envMapIntensity": 1.0, "anisotropy": 0.0, "procedural": "flat-clearcoat"}, "palette": ["#D6C9C0", "#BBA193", "#AE8D78", "#876545", "#866146"], "paletteHueRisk": [], "gradientAxis": "horizontal", "stats": {"meanLum": 144.0, "meanSaturation": 0.376, "gradientStrength": 0.386, "mottle": 0.009, "streakRatio": 1.09, "hueSpread": 0.002, "specularFraction": 0.0}}, "materialEvidence": {"componentId": "cloth_0_0", "regionId": "cloth_w", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-vang-ban-cong\\/lab-i2t/nhavang/material-evidence/12-cloth_w.png", "bbox": {"x": 300, "y": 390, "width": 12, "height": 18}, "sourceWidth": 599, "sourceHeight": 656, "loaderWarnings": [], "coverage": 0.0005}, "observations": ["chromatic base-colour response", "strong image-space gradient; verify it is material pattern, not lighting", "single-image PBR inference requires controlled render validation"], "hypothesis": {"componentId": "cloth_0_0", "regionId": "cloth_w", "materialId": null, "family": "fabric", "subtype": "woven", "finish": "matte", "aliases": [], "confidence": 0.86, "source": "vision"}, "alternatives": []}},
    options
  );
  materialMap["cloth_r"] = createSculptMaterial(
    "cloth_r",
    {"id": "cloth_r", "name": "Pink laundry", "type": "standard", "shaderModel": "MeshStandardMaterial / PBR approximation", "baseColor": "#e2707a", "color": "#e2707a", "albedo": {"dominant": "#e2707a", "secondary": ["#e2707a"], "samplingNotes": "sampled from reference front view"}, "colorVariation": {"palette": ["#e2707a"], "pattern": "mottled", "amplitude": 0.15, "heightCorrelation": 0.3}, "textureResolution": 1024, "textureProjection": {"mode": "uv", "repeat": [2.0, 2.0], "anisotropy": 8, "texelDensityIntent": "Preserve stable world/object-scale detail; do not stretch micro detail with component scale."}, "surfaceFrequencyBands": [{"id": "macro", "frequency": 2.0, "amplitude": 0.42, "role": "broad color and height breakup"}, {"id": "meso", "frequency": 12.0, "amplitude": 0.22, "role": "ridges, pores, grain, dents, or equivalent visible relief"}, {"id": "micro", "frequency": 56.0, "amplitude": 0.08, "role": "highlight breakup visible under grazing light"}], "roughness": {"base": 0.85, "variation": 0.15, "map": "independent-procedural-field", "localResponse": "higher roughness in cavities, lower roughness on worn edges"}, "metalness": {"base": 0.0, "variation": 0.0}, "normal": {"pattern": "derived-from-independent-height-field", "strength": 0.35, "scale": 24.0, "space": "tangent"}, "bump": {"pattern": "none", "amplitude": 0.0, "scale": 1.0}, "displacement": {"pattern": "none", "amplitude": 0.0, "scale": 1.0, "silhouetteAffects": false}, "ambientOcclusion": {"cavityStrength": 0.25, "contactShadowBias": 0.35, "notes": "Darken creases, seams, intersections, and recessed local features."}, "wear": {"edgeWear": 0.0, "scratches": [], "chips": []}, "dirt": {"amount": 0.0, "cavityBias": 0.0, "color": "#2F2A22"}, "localOverrides": [], "shaderNotes": ["Prefer MeshPhysicalMaterial when clearcoat, sheen, transmission, or thin-surface response is observed; otherwise use MeshStandardMaterial-compatible PBR channels.", "Generate albedo, roughness, height/normal, and AO independently; never alias albedo into roughness.", "Use normal/bump/displacement only when they map to observed surface relief.", "Use displacement geometry when the observed relief changes the close-up silhouette; texture-only relief is insufficient there."], "notes": "Replace with image-derived color, roughness, noise, and edge-wear notes.", "referenceMaterialId": "fabric.woven-matte", "materialFamily": "fabric", "materialSubtype": "woven", "materialFinish": "matte", "materialReference": {"registry": "C:\\Users\\HuynhPhan\\.img2threejs\\releases\\0c0c49bc168e648dbaf9c8c080474de0b3a941b6\\img2threejs\\docs\\materials\\material-reference.json", "profileId": "fabric.woven-matte", "method": "family-subtype-finish", "confidence": 0.751, "sourceRefs": ["three.mesh-physical", "three.texture", "khronos.sheen", "mit.material-recognition"], "requiredMaps": ["map", "roughnessMap", "normalMap"], "optionalMaps": ["sheenColorMap", "sheenRoughnessMap", "aoMap"], "validationViews": ["albedo-unlit", "neutral-studio", "grazing", "reference-beauty"]}, "sheen": {"base": 0.65, "variation": 0.0}, "sheenRoughness": {"base": 0.75, "variation": 0.0}, "referencePbr": {"version": "1.0", "sourceImage": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-vang-ban-cong\\/lab-i2t/nhavang/material-evidence/13-cloth_r.png", "extractor": "stage1_intake/extract_pbr_evidence.py", "method": "single-image pixel evidence with de-lighting estimate; not photogrammetry", "usable": true, "verdict": "pass", "confidence": 0.751, "estimatedFidelity": 0.751, "targetThreshold": 0.7, "hardLimit": "A single image cannot uniquely recover true albedo/roughness/normal/AO; maps are reference-derived estimates.", "maps": {"albedo": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-vang-ban-cong\\/lab-i2t/nhavang/material-evidence/pbr-13-cloth_r/cloth-r_albedo.png", "url": "cloth-r_albedo.png", "channel": "albedo", "source": "reference-pixel-extraction"}, "roughness": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-vang-ban-cong\\/lab-i2t/nhavang/material-evidence/pbr-13-cloth_r/cloth-r_roughness.png", "url": "cloth-r_roughness.png", "channel": "roughness", "source": "reference-pixel-extraction"}, "height": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-vang-ban-cong\\/lab-i2t/nhavang/material-evidence/pbr-13-cloth_r/cloth-r_height.png", "url": "cloth-r_height.png", "channel": "height", "source": "reference-pixel-extraction"}, "normal": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-vang-ban-cong\\/lab-i2t/nhavang/material-evidence/pbr-13-cloth_r/cloth-r_normal.png", "url": "cloth-r_normal.png", "channel": "normal", "source": "reference-pixel-extraction"}, "ao": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-vang-ban-cong\\/lab-i2t/nhavang/material-evidence/pbr-13-cloth_r/cloth-r_ao.png", "url": "cloth-r_ao.png", "channel": "ao", "source": "reference-pixel-extraction"}}, "diagnostics": {"sourceWidth": 12, "sourceHeight": 18, "mapSize": 512, "cropBBoxPixels": {"x": 0, "y": 0, "width": 12, "height": 18}, "mask": {"backgroundColor": "#E25B52", "backgroundNoise": 22.159, "transparentPixelFraction": 0.0, "foregroundCoverage": 1.0}, "mapStats": {"valueRange": 0.1657, "heightP90Gradient": 0.02689, "roughnessBase": 0.69, "roughnessVariation": 0.05, "normalStrength": 0.188, "blurRadius": 10}, "palette": ["#E55E54", "#E56458", "#D95449", "#96432B", "#EF6A5C"]}, "warnings": ["image is not clearly isolated from background; using most pixels as material evidence", "object/background separation is weak", "single-image inverse rendering cannot prove true physical PBR; confidence is capped", "low value range weakens height/roughness inference"]}, "textureAnalysis": {"finishClass": "painted-metal", "recipe": {"metalness": 0.0, "roughness": 0.5, "clearcoat": 1.0, "clearcoatRoughness": 0.05, "transmission": 0.0, "ior": 1.5, "envMapIntensity": 1.0, "anisotropy": 0.0, "procedural": "flat-clearcoat"}, "palette": ["#9D4A30", "#E16257", "#E56055", "#E35B51", "#E15850"], "paletteHueRisk": [], "gradientAxis": "vertical", "stats": {"meanLum": 130.5, "meanSaturation": 0.637, "gradientStrength": 0.183, "mottle": 0.002, "streakRatio": 0.45, "hueSpread": 0.001, "specularFraction": 0.0}}, "materialEvidence": {"componentId": "cloth_0_1", "regionId": "cloth_r", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-vang-ban-cong\\/lab-i2t/nhavang/material-evidence/13-cloth_r.png", "bbox": {"x": 325, "y": 393, "width": 12, "height": 18}, "sourceWidth": 599, "sourceHeight": 656, "loaderWarnings": [], "coverage": 0.0005}, "observations": ["chromatic base-colour response", "directional surface frequency", "strong image-space gradient; verify it is material pattern, not lighting", "single-image PBR inference requires controlled render validation"], "hypothesis": {"componentId": "cloth_0_1", "regionId": "cloth_r", "materialId": null, "family": "fabric", "subtype": "woven", "finish": "matte", "aliases": [], "confidence": 0.751, "source": "vision"}, "alternatives": []}},
    options
  );
  materialMap["cloth_b"] = createSculptMaterial(
    "cloth_b",
    {"id": "cloth_b", "name": "Blue laundry", "type": "standard", "shaderModel": "MeshStandardMaterial / PBR approximation", "baseColor": "#5a9ad8", "color": "#5a9ad8", "albedo": {"dominant": "#5a9ad8", "secondary": ["#5a9ad8"], "samplingNotes": "sampled from reference front view"}, "colorVariation": {"palette": ["#5a9ad8"], "pattern": "mottled", "amplitude": 0.15, "heightCorrelation": 0.3}, "textureResolution": 1024, "textureProjection": {"mode": "uv", "repeat": [2.0, 2.0], "anisotropy": 8, "texelDensityIntent": "Preserve stable world/object-scale detail; do not stretch micro detail with component scale."}, "surfaceFrequencyBands": [{"id": "macro", "frequency": 2.0, "amplitude": 0.42, "role": "broad color and height breakup"}, {"id": "meso", "frequency": 12.0, "amplitude": 0.22, "role": "ridges, pores, grain, dents, or equivalent visible relief"}, {"id": "micro", "frequency": 56.0, "amplitude": 0.08, "role": "highlight breakup visible under grazing light"}], "roughness": {"base": 0.85, "variation": 0.15, "map": "independent-procedural-field", "localResponse": "higher roughness in cavities, lower roughness on worn edges"}, "metalness": {"base": 0.0, "variation": 0.0}, "normal": {"pattern": "derived-from-independent-height-field", "strength": 0.35, "scale": 24.0, "space": "tangent"}, "bump": {"pattern": "none", "amplitude": 0.0, "scale": 1.0}, "displacement": {"pattern": "none", "amplitude": 0.0, "scale": 1.0, "silhouetteAffects": false}, "ambientOcclusion": {"cavityStrength": 0.25, "contactShadowBias": 0.35, "notes": "Darken creases, seams, intersections, and recessed local features."}, "wear": {"edgeWear": 0.0, "scratches": [], "chips": []}, "dirt": {"amount": 0.0, "cavityBias": 0.0, "color": "#2F2A22"}, "localOverrides": [], "shaderNotes": ["Prefer MeshPhysicalMaterial when clearcoat, sheen, transmission, or thin-surface response is observed; otherwise use MeshStandardMaterial-compatible PBR channels.", "Generate albedo, roughness, height/normal, and AO independently; never alias albedo into roughness.", "Use normal/bump/displacement only when they map to observed surface relief.", "Use displacement geometry when the observed relief changes the close-up silhouette; texture-only relief is insufficient there."], "notes": "Replace with image-derived color, roughness, noise, and edge-wear notes.", "referenceMaterialId": "fabric.woven-matte", "materialFamily": "fabric", "materialSubtype": "woven", "materialFinish": "matte", "materialReference": {"registry": "C:\\Users\\HuynhPhan\\.img2threejs\\releases\\0c0c49bc168e648dbaf9c8c080474de0b3a941b6\\img2threejs\\docs\\materials\\material-reference.json", "profileId": "fabric.woven-matte", "method": "family-subtype-finish", "confidence": 0.751, "sourceRefs": ["three.mesh-physical", "three.texture", "khronos.sheen", "mit.material-recognition"], "requiredMaps": ["map", "roughnessMap", "normalMap"], "optionalMaps": ["sheenColorMap", "sheenRoughnessMap", "aoMap"], "validationViews": ["albedo-unlit", "neutral-studio", "grazing", "reference-beauty"]}, "sheen": {"base": 0.65, "variation": 0.0}, "sheenRoughness": {"base": 0.75, "variation": 0.0}, "referencePbr": {"version": "1.0", "sourceImage": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-vang-ban-cong\\/lab-i2t/nhavang/material-evidence/14-cloth_b.png", "extractor": "stage1_intake/extract_pbr_evidence.py", "method": "single-image pixel evidence with de-lighting estimate; not photogrammetry", "usable": true, "verdict": "pass", "confidence": 0.751, "estimatedFidelity": 0.751, "targetThreshold": 0.7, "hardLimit": "A single image cannot uniquely recover true albedo/roughness/normal/AO; maps are reference-derived estimates.", "maps": {"albedo": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-vang-ban-cong\\/lab-i2t/nhavang/material-evidence/pbr-14-cloth_b/cloth-b_albedo.png", "url": "cloth-b_albedo.png", "channel": "albedo", "source": "reference-pixel-extraction"}, "roughness": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-vang-ban-cong\\/lab-i2t/nhavang/material-evidence/pbr-14-cloth_b/cloth-b_roughness.png", "url": "cloth-b_roughness.png", "channel": "roughness", "source": "reference-pixel-extraction"}, "height": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-vang-ban-cong\\/lab-i2t/nhavang/material-evidence/pbr-14-cloth_b/cloth-b_height.png", "url": "cloth-b_height.png", "channel": "height", "source": "reference-pixel-extraction"}, "normal": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-vang-ban-cong\\/lab-i2t/nhavang/material-evidence/pbr-14-cloth_b/cloth-b_normal.png", "url": "cloth-b_normal.png", "channel": "normal", "source": "reference-pixel-extraction"}, "ao": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-vang-ban-cong\\/lab-i2t/nhavang/material-evidence/pbr-14-cloth_b/cloth-b_ao.png", "url": "cloth-b_ao.png", "channel": "ao", "source": "reference-pixel-extraction"}}, "diagnostics": {"sourceWidth": 12, "sourceHeight": 18, "mapSize": 512, "cropBBoxPixels": {"x": 0, "y": 0, "width": 12, "height": 18}, "mask": {"backgroundColor": "#6397C1", "backgroundNoise": 12.41, "transparentPixelFraction": 0.0, "foregroundCoverage": 1.0}, "mapStats": {"valueRange": 0.08, "heightP90Gradient": 0.0368, "roughnessBase": 0.694, "roughnessVariation": 0.065, "normalStrength": 0.199, "blurRadius": 10}, "palette": ["#6598C1", "#679AC3", "#5F8FB3", "#699ECC", "#4F5849"]}, "warnings": ["image is not clearly isolated from background; using most pixels as material evidence", "object/background separation is weak", "single-image inverse rendering cannot prove true physical PBR; confidence is capped", "low value range weakens height/roughness inference"]}, "textureAnalysis": {"finishClass": "painted-metal", "recipe": {"metalness": 0.0, "roughness": 0.5, "clearcoat": 1.0, "clearcoatRoughness": 0.05, "transmission": 0.0, "ior": 1.5, "envMapIntensity": 1.0, "anisotropy": 0.0, "procedural": "flat-clearcoat"}, "palette": ["#58737F", "#6698C2", "#6698C0", "#6498BE", "#6296BC"], "paletteHueRisk": [{"stop": "#58737F", "hueRisk": "blue-collapse", "suggestedRgb": [127, 115, 88]}, {"stop": "#6698C2", "hueRisk": "blue-collapse", "suggestedRgb": [194, 152, 102]}, {"stop": "#6698C0", "hueRisk": "blue-collapse", "suggestedRgb": [192, 152, 102]}, {"stop": "#6498BE", "hueRisk": "blue-collapse", "suggestedRgb": [190, 152, 100]}, {"stop": "#6296BC", "hueRisk": "blue-collapse", "suggestedRgb": [188, 150, 98]}], "gradientAxis": "vertical", "stats": {"meanLum": 139.5, "meanSaturation": 0.467, "gradientStrength": 0.14, "mottle": 0.002, "streakRatio": 0.53, "hueSpread": 0.021, "specularFraction": 0.0}}, "materialEvidence": {"componentId": "cloth_0_2", "regionId": "cloth_b", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-vang-ban-cong\\/lab-i2t/nhavang/material-evidence/14-cloth_b.png", "bbox": {"x": 350, "y": 393, "width": 12, "height": 18}, "sourceWidth": 599, "sourceHeight": 656, "loaderWarnings": [], "coverage": 0.0005}, "observations": ["chromatic base-colour response", "single-image PBR inference requires controlled render validation"], "hypothesis": {"componentId": "cloth_0_2", "regionId": "cloth_b", "materialId": null, "family": "fabric", "subtype": "woven", "finish": "matte", "aliases": [], "confidence": 0.751, "source": "vision"}, "alternatives": []}},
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
    node_shell_0.position.set(0.0, 6.449999999999999, -4.8);
    node_shell_0.rotation.set(0.0, 0.0, 0.0);
  }
  node_shell_0.userData.sculptComponent = {"id": "shell", "name": "House volume core", "level": "macro", "role": "body", "importance": 1.0, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": null, "attachment": null, "dimensions": {"width": 3.5, "height": 6.499999999999999, "depth": 8.4, "units": "m", "confidence": 0.8}, "transform": {"position": [0, 6.449999999999999, -4.8], "rotation": [0, 0, 0], "scale": [3.5, 6.499999999999999, 8.4]}, "actionProfile": {"animationRole": "root", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "shell", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wall"}}, "material": "wall", "materialLayers": ["wall"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(232, 180, 64, 1.0)", "secondaryAlbedo": "rgba(217, 162, 50, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_shell_0.userData.actionProfile = {"animationRole": "root", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "shell", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wall"}};
  (nodes["root"] ?? root).add(node_shell_0);
  nodes["shell"] = node_shell_0;
  const mesh_shell_0Geometry = endpoint_shell_0
    ? new THREE.CylinderGeometry(endpoint_shell_0.endRadius, endpoint_shell_0.baseRadius, endpoint_shell_0.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_shell_0) {
    mesh_shell_0Geometry.scale(3.5, 6.499999999999999, 8.4);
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
  mesh_shell_0.userData.sculptComponent = {"id": "shell", "name": "House volume core", "level": "macro", "role": "body", "importance": 1.0, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": null, "attachment": null, "dimensions": {"width": 3.5, "height": 6.499999999999999, "depth": 8.4, "units": "m", "confidence": 0.8}, "transform": {"position": [0, 6.449999999999999, -4.8], "rotation": [0, 0, 0], "scale": [3.5, 6.499999999999999, 8.4]}, "actionProfile": {"animationRole": "root", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "shell", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wall"}}, "material": "wall", "materialLayers": ["wall"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(232, 180, 64, 1.0)", "secondaryAlbedo": "rgba(217, 162, 50, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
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
  node_side_0_1.userData.sculptComponent = {"id": "side_0", "name": "Side wall", "level": "macro", "role": "body", "importance": 0.9, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shell", "attachment": null, "dimensions": {"width": 0.25, "height": 9.7, "depth": 9.0, "units": "m", "confidence": 0.8}, "transform": {"position": [-1.875, -1.5999999999999996, 0.2999999999999998], "rotation": [-0.0, 0.0, -0.0], "scale": [0.25, 9.7, 9.0]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "side_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wall"}}, "material": "wall", "materialLayers": ["wall"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(232, 180, 64, 1.0)", "secondaryAlbedo": "rgba(217, 162, 50, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}, "uvContract": {"status": "unwrapped", "strategy": "generated procedural coordinates", "materialId": "wall"}, "materialRegions": [{"regionId": "wall", "materialId": "wall", "profileId": "stone.natural", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-vang-ban-cong\\/lab-i2t/nhavang/material-evidence/00-wall.png", "bbox": {"x": 200, "y": 300, "width": 12, "height": 40}, "sourceWidth": 599, "sourceHeight": 656, "loaderWarnings": [], "coverage": 0.0012}}]};
  node_side_0_1.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "side_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wall"}};
  (nodes["shell"] ?? root).add(node_side_0_1);
  nodes["side_0"] = node_side_0_1;
  const mesh_side_0_1Geometry = endpoint_side_0_1
    ? new THREE.CylinderGeometry(endpoint_side_0_1.endRadius, endpoint_side_0_1.baseRadius, endpoint_side_0_1.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_side_0_1) {
    mesh_side_0_1Geometry.scale(0.25, 9.7, 9.0);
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
  mesh_side_0_1.userData.sculptComponent = {"id": "side_0", "name": "Side wall", "level": "macro", "role": "body", "importance": 0.9, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shell", "attachment": null, "dimensions": {"width": 0.25, "height": 9.7, "depth": 9.0, "units": "m", "confidence": 0.8}, "transform": {"position": [-1.875, -1.5999999999999996, 0.2999999999999998], "rotation": [-0.0, 0.0, -0.0], "scale": [0.25, 9.7, 9.0]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "side_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wall"}}, "material": "wall", "materialLayers": ["wall"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(232, 180, 64, 1.0)", "secondaryAlbedo": "rgba(217, 162, 50, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}, "uvContract": {"status": "unwrapped", "strategy": "generated procedural coordinates", "materialId": "wall"}, "materialRegions": [{"regionId": "wall", "materialId": "wall", "profileId": "stone.natural", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-vang-ban-cong\\/lab-i2t/nhavang/material-evidence/00-wall.png", "bbox": {"x": 200, "y": 300, "width": 12, "height": 40}, "sourceWidth": 599, "sourceHeight": 656, "loaderWarnings": [], "coverage": 0.0012}}]};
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
  node_side_1_2.userData.sculptComponent = {"id": "side_1", "name": "Side wall", "level": "macro", "role": "body", "importance": 0.9, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shell", "attachment": null, "dimensions": {"width": 0.25, "height": 9.7, "depth": 9.0, "units": "m", "confidence": 0.8}, "transform": {"position": [1.875, -1.5999999999999996, 0.2999999999999998], "rotation": [-0.0, 0.0, -0.0], "scale": [0.25, 9.7, 9.0]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "side_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wall"}}, "material": "wall", "materialLayers": ["wall"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(232, 180, 64, 1.0)", "secondaryAlbedo": "rgba(217, 162, 50, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_side_1_2.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "side_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wall"}};
  (nodes["shell"] ?? root).add(node_side_1_2);
  nodes["side_1"] = node_side_1_2;
  const mesh_side_1_2Geometry = endpoint_side_1_2
    ? new THREE.CylinderGeometry(endpoint_side_1_2.endRadius, endpoint_side_1_2.baseRadius, endpoint_side_1_2.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_side_1_2) {
    mesh_side_1_2Geometry.scale(0.25, 9.7, 9.0);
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
  mesh_side_1_2.userData.sculptComponent = {"id": "side_1", "name": "Side wall", "level": "macro", "role": "body", "importance": 0.9, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shell", "attachment": null, "dimensions": {"width": 0.25, "height": 9.7, "depth": 9.0, "units": "m", "confidence": 0.8}, "transform": {"position": [1.875, -1.5999999999999996, 0.2999999999999998], "rotation": [-0.0, 0.0, -0.0], "scale": [0.25, 9.7, 9.0]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "side_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wall"}}, "material": "wall", "materialLayers": ["wall"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(232, 180, 64, 1.0)", "secondaryAlbedo": "rgba(217, 162, 50, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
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
  node_back_3.userData.sculptComponent = {"id": "back", "name": "Back wall", "level": "macro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shell", "attachment": null, "dimensions": {"width": 4.0, "height": 9.7, "depth": 0.25, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, -1.5999999999999996, -4.075], "rotation": [-0.0, 0.0, -0.0], "scale": [4.0, 9.7, 0.25]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "back", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wall"}}, "material": "wall", "materialLayers": ["wall"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(232, 180, 64, 1.0)", "secondaryAlbedo": "rgba(217, 162, 50, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_back_3.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "back", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wall"}};
  (nodes["shell"] ?? root).add(node_back_3);
  nodes["back"] = node_back_3;
  const mesh_back_3Geometry = endpoint_back_3
    ? new THREE.CylinderGeometry(endpoint_back_3.endRadius, endpoint_back_3.baseRadius, endpoint_back_3.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_back_3) {
    mesh_back_3Geometry.scale(4.0, 9.7, 0.25);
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
  mesh_back_3.userData.sculptComponent = {"id": "back", "name": "Back wall", "level": "macro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shell", "attachment": null, "dimensions": {"width": 4.0, "height": 9.7, "depth": 0.25, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, -1.5999999999999996, -4.075], "rotation": [-0.0, 0.0, -0.0], "scale": [4.0, 9.7, 0.25]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "back", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wall"}}, "material": "wall", "materialLayers": ["wall"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(232, 180, 64, 1.0)", "secondaryAlbedo": "rgba(217, 162, 50, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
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
    node_plinth_4.position.set(0.0, -6.299999999999999, 0.2999999999999998);
    node_plinth_4.rotation.set(-0.0, 0.0, -0.0);
  }
  node_plinth_4.userData.sculptComponent = {"id": "plinth", "name": "Concrete plinth", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shell", "attachment": null, "dimensions": {"width": 4.1, "height": 0.3, "depth": 9.0, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, -6.299999999999999, 0.2999999999999998], "rotation": [-0.0, 0.0, -0.0], "scale": [4.1, 0.3, 9.0]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "plinth", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "plinth"}}, "material": "plinth", "materialLayers": ["plinth"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(207, 198, 180, 1.0)", "secondaryAlbedo": "rgba(207, 198, 180, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}, "uvContract": {"status": "unwrapped", "strategy": "generated procedural coordinates", "materialId": "plinth"}, "materialRegions": [{"regionId": "plinth", "materialId": "plinth", "profileId": "stone.natural", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-vang-ban-cong\\/lab-i2t/nhavang/material-evidence/02-plinth.png", "bbox": {"x": 200, "y": 605, "width": 200, "height": 12}, "sourceWidth": 599, "sourceHeight": 656, "loaderWarnings": [], "coverage": 0.0061}}]};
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
  mesh_plinth_4.userData.sculptComponent = {"id": "plinth", "name": "Concrete plinth", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shell", "attachment": null, "dimensions": {"width": 4.1, "height": 0.3, "depth": 9.0, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, -6.299999999999999, 0.2999999999999998], "rotation": [-0.0, 0.0, -0.0], "scale": [4.1, 0.3, 9.0]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "plinth", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "plinth"}}, "material": "plinth", "materialLayers": ["plinth"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(207, 198, 180, 1.0)", "secondaryAlbedo": "rgba(207, 198, 180, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}, "uvContract": {"status": "unwrapped", "strategy": "generated procedural coordinates", "materialId": "plinth"}, "materialRegions": [{"regionId": "plinth", "materialId": "plinth", "profileId": "stone.natural", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-vang-ban-cong\\/lab-i2t/nhavang/material-evidence/02-plinth.png", "bbox": {"x": 200, "y": 605, "width": 200, "height": 12}, "sourceWidth": 599, "sourceHeight": 656, "loaderWarnings": [], "coverage": 0.0061}}]};
  node_plinth_4.add(mesh_plinth_4);
  meshes["plinth"] = mesh_plinth_4;
  colliders["plinth"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["plinth"] ??= [];
  destructionGroups["plinth"].push(node_plinth_4);

  const endpoint_pilaster_0_5 = makeAttachmentEndpoint(null);
  const node_pilaster_0_5 = new THREE.Group();
  node_pilaster_0_5.name = "Corner pilaster__pivot";
  node_pilaster_0_5.scale.set(1, 1, 1);
  if (endpoint_pilaster_0_5) {
    node_pilaster_0_5.position.copy(endpoint_pilaster_0_5.start);
    node_pilaster_0_5.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_pilaster_0_5.position.set(-1.85, -1.5999999999999996, 4.85);
    node_pilaster_0_5.rotation.set(-0.0, 0.0, -0.0);
  }
  node_pilaster_0_5.userData.sculptComponent = {"id": "pilaster_0", "name": "Corner pilaster", "level": "meso", "role": "body", "importance": 0.8, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shell", "attachment": null, "dimensions": {"width": 0.3, "height": 9.7, "depth": 0.2, "units": "m", "confidence": 0.8}, "transform": {"position": [-1.85, -1.5999999999999996, 4.85], "rotation": [-0.0, 0.0, -0.0], "scale": [0.3, 9.7, 0.2]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "pilaster_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wall"}}, "material": "wall", "materialLayers": ["wall"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(232, 180, 64, 1.0)", "secondaryAlbedo": "rgba(217, 162, 50, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_pilaster_0_5.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "pilaster_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wall"}};
  (nodes["shell"] ?? root).add(node_pilaster_0_5);
  nodes["pilaster_0"] = node_pilaster_0_5;
  const mesh_pilaster_0_5Geometry = endpoint_pilaster_0_5
    ? new THREE.CylinderGeometry(endpoint_pilaster_0_5.endRadius, endpoint_pilaster_0_5.baseRadius, endpoint_pilaster_0_5.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_pilaster_0_5) {
    mesh_pilaster_0_5Geometry.scale(0.3, 9.7, 0.2);
  }
  const mesh_pilaster_0_5 = new THREE.Mesh(
    mesh_pilaster_0_5Geometry,
    materialMap["wall"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_pilaster_0_5.name = "Corner pilaster";
  if (endpoint_pilaster_0_5) {
    mesh_pilaster_0_5.position.copy(endpoint_pilaster_0_5.midpoint);
    mesh_pilaster_0_5.quaternion.copy(endpoint_pilaster_0_5.quaternion);
  }
  mesh_pilaster_0_5.castShadow = options.castShadow ?? true;
  mesh_pilaster_0_5.receiveShadow = options.receiveShadow ?? true;
  mesh_pilaster_0_5.userData.sculptComponent = {"id": "pilaster_0", "name": "Corner pilaster", "level": "meso", "role": "body", "importance": 0.8, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shell", "attachment": null, "dimensions": {"width": 0.3, "height": 9.7, "depth": 0.2, "units": "m", "confidence": 0.8}, "transform": {"position": [-1.85, -1.5999999999999996, 4.85], "rotation": [-0.0, 0.0, -0.0], "scale": [0.3, 9.7, 0.2]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "pilaster_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wall"}}, "material": "wall", "materialLayers": ["wall"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(232, 180, 64, 1.0)", "secondaryAlbedo": "rgba(217, 162, 50, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_pilaster_0_5.add(mesh_pilaster_0_5);
  meshes["pilaster_0"] = mesh_pilaster_0_5;
  colliders["pilaster_0"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["pilaster_0"] ??= [];
  destructionGroups["pilaster_0"].push(node_pilaster_0_5);

  const endpoint_pilaster_1_6 = makeAttachmentEndpoint(null);
  const node_pilaster_1_6 = new THREE.Group();
  node_pilaster_1_6.name = "Corner pilaster__pivot";
  node_pilaster_1_6.scale.set(1, 1, 1);
  if (endpoint_pilaster_1_6) {
    node_pilaster_1_6.position.copy(endpoint_pilaster_1_6.start);
    node_pilaster_1_6.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_pilaster_1_6.position.set(1.85, -1.5999999999999996, 4.85);
    node_pilaster_1_6.rotation.set(-0.0, 0.0, -0.0);
  }
  node_pilaster_1_6.userData.sculptComponent = {"id": "pilaster_1", "name": "Corner pilaster", "level": "meso", "role": "body", "importance": 0.8, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shell", "attachment": null, "dimensions": {"width": 0.3, "height": 9.7, "depth": 0.2, "units": "m", "confidence": 0.8}, "transform": {"position": [1.85, -1.5999999999999996, 4.85], "rotation": [-0.0, 0.0, -0.0], "scale": [0.3, 9.7, 0.2]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "pilaster_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wall"}}, "material": "wall", "materialLayers": ["wall"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(232, 180, 64, 1.0)", "secondaryAlbedo": "rgba(217, 162, 50, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_pilaster_1_6.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "pilaster_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wall"}};
  (nodes["shell"] ?? root).add(node_pilaster_1_6);
  nodes["pilaster_1"] = node_pilaster_1_6;
  const mesh_pilaster_1_6Geometry = endpoint_pilaster_1_6
    ? new THREE.CylinderGeometry(endpoint_pilaster_1_6.endRadius, endpoint_pilaster_1_6.baseRadius, endpoint_pilaster_1_6.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_pilaster_1_6) {
    mesh_pilaster_1_6Geometry.scale(0.3, 9.7, 0.2);
  }
  const mesh_pilaster_1_6 = new THREE.Mesh(
    mesh_pilaster_1_6Geometry,
    materialMap["wall"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_pilaster_1_6.name = "Corner pilaster";
  if (endpoint_pilaster_1_6) {
    mesh_pilaster_1_6.position.copy(endpoint_pilaster_1_6.midpoint);
    mesh_pilaster_1_6.quaternion.copy(endpoint_pilaster_1_6.quaternion);
  }
  mesh_pilaster_1_6.castShadow = options.castShadow ?? true;
  mesh_pilaster_1_6.receiveShadow = options.receiveShadow ?? true;
  mesh_pilaster_1_6.userData.sculptComponent = {"id": "pilaster_1", "name": "Corner pilaster", "level": "meso", "role": "body", "importance": 0.8, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shell", "attachment": null, "dimensions": {"width": 0.3, "height": 9.7, "depth": 0.2, "units": "m", "confidence": 0.8}, "transform": {"position": [1.85, -1.5999999999999996, 4.85], "rotation": [-0.0, 0.0, -0.0], "scale": [0.3, 9.7, 0.2]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "pilaster_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wall"}}, "material": "wall", "materialLayers": ["wall"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(232, 180, 64, 1.0)", "secondaryAlbedo": "rgba(217, 162, 50, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_pilaster_1_6.add(mesh_pilaster_1_6);
  meshes["pilaster_1"] = mesh_pilaster_1_6;
  colliders["pilaster_1"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["pilaster_1"] ??= [];
  destructionGroups["pilaster_1"].push(node_pilaster_1_6);

  const endpoint_shop_back_7 = makeAttachmentEndpoint(null);
  const node_shop_back_7 = new THREE.Group();
  node_shop_back_7.name = "Shop interior__pivot";
  node_shop_back_7.scale.set(1, 1, 1);
  if (endpoint_shop_back_7) {
    node_shop_back_7.position.copy(endpoint_shop_back_7.start);
    node_shop_back_7.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_shop_back_7.position.set(0.0, -4.85, 1.7999999999999998);
    node_shop_back_7.rotation.set(-0.0, 0.0, -0.0);
  }
  node_shop_back_7.userData.sculptComponent = {"id": "shop_back", "name": "Shop interior", "level": "meso", "role": "body", "importance": 0.85, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shell", "attachment": null, "dimensions": {"width": 3.2, "height": 2.6, "depth": 0.05, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, -4.85, 1.7999999999999998], "rotation": [-0.0, 0.0, -0.0], "scale": [3.2, 2.6, 0.05]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "shop_back", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "interior"}}, "material": "interior", "materialLayers": ["interior"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(110, 84, 64, 1.0)", "secondaryAlbedo": "rgba(110, 84, 64, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}, "uvContract": {"status": "unwrapped", "strategy": "generated procedural coordinates", "materialId": "interior"}, "materialRegions": [{"regionId": "interior", "materialId": "interior", "profileId": "stone.natural", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-vang-ban-cong\\/lab-i2t/nhavang/material-evidence/07-interior.png", "bbox": {"x": 305, "y": 560, "width": 15, "height": 30}, "sourceWidth": 599, "sourceHeight": 656, "loaderWarnings": [], "coverage": 0.0011}}]};
  node_shop_back_7.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "shop_back", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "interior"}};
  (nodes["shell"] ?? root).add(node_shop_back_7);
  nodes["shop_back"] = node_shop_back_7;
  const mesh_shop_back_7Geometry = endpoint_shop_back_7
    ? new THREE.CylinderGeometry(endpoint_shop_back_7.endRadius, endpoint_shop_back_7.baseRadius, endpoint_shop_back_7.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_shop_back_7) {
    mesh_shop_back_7Geometry.scale(3.2, 2.6, 0.05);
  }
  const mesh_shop_back_7 = new THREE.Mesh(
    mesh_shop_back_7Geometry,
    materialMap["interior"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_shop_back_7.name = "Shop interior";
  if (endpoint_shop_back_7) {
    mesh_shop_back_7.position.copy(endpoint_shop_back_7.midpoint);
    mesh_shop_back_7.quaternion.copy(endpoint_shop_back_7.quaternion);
  }
  mesh_shop_back_7.castShadow = options.castShadow ?? true;
  mesh_shop_back_7.receiveShadow = options.receiveShadow ?? true;
  mesh_shop_back_7.userData.sculptComponent = {"id": "shop_back", "name": "Shop interior", "level": "meso", "role": "body", "importance": 0.85, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shell", "attachment": null, "dimensions": {"width": 3.2, "height": 2.6, "depth": 0.05, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, -4.85, 1.7999999999999998], "rotation": [-0.0, 0.0, -0.0], "scale": [3.2, 2.6, 0.05]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "shop_back", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "interior"}}, "material": "interior", "materialLayers": ["interior"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(110, 84, 64, 1.0)", "secondaryAlbedo": "rgba(110, 84, 64, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}, "uvContract": {"status": "unwrapped", "strategy": "generated procedural coordinates", "materialId": "interior"}, "materialRegions": [{"regionId": "interior", "materialId": "interior", "profileId": "stone.natural", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-vang-ban-cong\\/lab-i2t/nhavang/material-evidence/07-interior.png", "bbox": {"x": 305, "y": 560, "width": 15, "height": 30}, "sourceWidth": 599, "sourceHeight": 656, "loaderWarnings": [], "coverage": 0.0011}}]};
  node_shop_back_7.add(mesh_shop_back_7);
  meshes["shop_back"] = mesh_shop_back_7;
  colliders["shop_back"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["shop_back"] ??= [];
  destructionGroups["shop_back"].push(node_shop_back_7);

  const endpoint_shop_ceiling_8 = makeAttachmentEndpoint(null);
  const node_shop_ceiling_8 = new THREE.Group();
  node_shop_ceiling_8.name = "Shop ceiling__pivot";
  node_shop_ceiling_8.scale.set(1, 1, 1);
  if (endpoint_shop_ceiling_8) {
    node_shop_ceiling_8.position.copy(endpoint_shop_ceiling_8.start);
    node_shop_ceiling_8.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_shop_ceiling_8.position.set(0.0, -3.5499999999999994, 3.3);
    node_shop_ceiling_8.rotation.set(-0.0, 0.0, -0.0);
  }
  node_shop_ceiling_8.userData.sculptComponent = {"id": "shop_ceiling", "name": "Shop ceiling", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shell", "attachment": null, "dimensions": {"width": 3.2, "height": 0.05, "depth": 3.0, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, -3.5499999999999994, 3.3], "rotation": [-0.0, 0.0, -0.0], "scale": [3.2, 0.05, 3.0]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "shop_ceiling", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "interior"}}, "material": "interior", "materialLayers": ["interior"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "f-shop_ceiling", "kind": "contour", "description": "shop ceiling outline"}], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(110, 84, 64, 1.0)", "secondaryAlbedo": "rgba(110, 84, 64, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_shop_ceiling_8.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "shop_ceiling", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "interior"}};
  (nodes["shell"] ?? root).add(node_shop_ceiling_8);
  nodes["shop_ceiling"] = node_shop_ceiling_8;
  const mesh_shop_ceiling_8Geometry = endpoint_shop_ceiling_8
    ? new THREE.CylinderGeometry(endpoint_shop_ceiling_8.endRadius, endpoint_shop_ceiling_8.baseRadius, endpoint_shop_ceiling_8.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_shop_ceiling_8) {
    mesh_shop_ceiling_8Geometry.scale(3.2, 0.05, 3.0);
  }
  const mesh_shop_ceiling_8 = new THREE.Mesh(
    mesh_shop_ceiling_8Geometry,
    materialMap["interior"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_shop_ceiling_8.name = "Shop ceiling";
  if (endpoint_shop_ceiling_8) {
    mesh_shop_ceiling_8.position.copy(endpoint_shop_ceiling_8.midpoint);
    mesh_shop_ceiling_8.quaternion.copy(endpoint_shop_ceiling_8.quaternion);
  }
  mesh_shop_ceiling_8.castShadow = options.castShadow ?? true;
  mesh_shop_ceiling_8.receiveShadow = options.receiveShadow ?? true;
  mesh_shop_ceiling_8.userData.sculptComponent = {"id": "shop_ceiling", "name": "Shop ceiling", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shell", "attachment": null, "dimensions": {"width": 3.2, "height": 0.05, "depth": 3.0, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, -3.5499999999999994, 3.3], "rotation": [-0.0, 0.0, -0.0], "scale": [3.2, 0.05, 3.0]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "shop_ceiling", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "interior"}}, "material": "interior", "materialLayers": ["interior"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "f-shop_ceiling", "kind": "contour", "description": "shop ceiling outline"}], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(110, 84, 64, 1.0)", "secondaryAlbedo": "rgba(110, 84, 64, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_shop_ceiling_8.add(mesh_shop_ceiling_8);
  meshes["shop_ceiling"] = mesh_shop_ceiling_8;
  colliders["shop_ceiling"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["shop_ceiling"] ??= [];
  destructionGroups["shop_ceiling"].push(node_shop_ceiling_8);

  const endpoint_lintel_9 = makeAttachmentEndpoint(null);
  const node_lintel_9 = new THREE.Group();
  node_lintel_9.name = "Shop lintel__pivot";
  node_lintel_9.scale.set(1, 1, 1);
  if (endpoint_lintel_9) {
    node_lintel_9.position.copy(endpoint_lintel_9.start);
    node_lintel_9.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_lintel_9.position.set(0.0, -3.599999999999999, 4.75);
    node_lintel_9.rotation.set(-0.0, 0.0, -0.0);
  }
  node_lintel_9.userData.sculptComponent = {"id": "lintel", "name": "Shop lintel", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shell", "attachment": null, "dimensions": {"width": 3.4, "height": 0.3, "depth": 0.2, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, -3.599999999999999, 4.75], "rotation": [-0.0, 0.0, -0.0], "scale": [3.4, 0.3, 0.2]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "lintel", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wall"}}, "material": "wall", "materialLayers": ["wall"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(232, 180, 64, 1.0)", "secondaryAlbedo": "rgba(217, 162, 50, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_lintel_9.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "lintel", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wall"}};
  (nodes["shell"] ?? root).add(node_lintel_9);
  nodes["lintel"] = node_lintel_9;
  const mesh_lintel_9Geometry = endpoint_lintel_9
    ? new THREE.CylinderGeometry(endpoint_lintel_9.endRadius, endpoint_lintel_9.baseRadius, endpoint_lintel_9.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_lintel_9) {
    mesh_lintel_9Geometry.scale(3.4, 0.3, 0.2);
  }
  const mesh_lintel_9 = new THREE.Mesh(
    mesh_lintel_9Geometry,
    materialMap["wall"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_lintel_9.name = "Shop lintel";
  if (endpoint_lintel_9) {
    mesh_lintel_9.position.copy(endpoint_lintel_9.midpoint);
    mesh_lintel_9.quaternion.copy(endpoint_lintel_9.quaternion);
  }
  mesh_lintel_9.castShadow = options.castShadow ?? true;
  mesh_lintel_9.receiveShadow = options.receiveShadow ?? true;
  mesh_lintel_9.userData.sculptComponent = {"id": "lintel", "name": "Shop lintel", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shell", "attachment": null, "dimensions": {"width": 3.4, "height": 0.3, "depth": 0.2, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, -3.599999999999999, 4.75], "rotation": [-0.0, 0.0, -0.0], "scale": [3.4, 0.3, 0.2]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "lintel", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wall"}}, "material": "wall", "materialLayers": ["wall"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(232, 180, 64, 1.0)", "secondaryAlbedo": "rgba(217, 162, 50, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_lintel_9.add(mesh_lintel_9);
  meshes["lintel"] = mesh_lintel_9;
  colliders["lintel"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["lintel"] ??= [];
  destructionGroups["lintel"].push(node_lintel_9);

  const endpoint_shelf_0_10 = makeAttachmentEndpoint(null);
  const node_shelf_0_10 = new THREE.Group();
  node_shelf_0_10.name = "Grocery shelf__pivot";
  node_shelf_0_10.scale.set(1, 1, 1);
  if (endpoint_shelf_0_10) {
    node_shelf_0_10.position.copy(endpoint_shelf_0_10.start);
    node_shelf_0_10.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_shelf_0_10.position.set(-1.2, -0.3500000000000001, 2.0);
    node_shelf_0_10.rotation.set(-0.0, 0.0, -0.0);
  }
  node_shelf_0_10.userData.sculptComponent = {"id": "shelf_0", "name": "Grocery shelf", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shop_back", "attachment": null, "dimensions": {"width": 0.9, "height": 1.9, "depth": 0.4, "units": "m", "confidence": 0.8}, "transform": {"position": [-1.2, -0.3500000000000001, 2.0], "rotation": [-0.0, 0.0, -0.0], "scale": [0.9, 1.9, 0.4]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "shelf_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "crate"}}, "material": "crate", "materialLayers": ["crate"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(168, 115, 62, 1.0)", "secondaryAlbedo": "rgba(168, 115, 62, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_shelf_0_10.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "shelf_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "crate"}};
  (nodes["shop_back"] ?? root).add(node_shelf_0_10);
  nodes["shelf_0"] = node_shelf_0_10;
  const mesh_shelf_0_10Geometry = endpoint_shelf_0_10
    ? new THREE.CylinderGeometry(endpoint_shelf_0_10.endRadius, endpoint_shelf_0_10.baseRadius, endpoint_shelf_0_10.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_shelf_0_10) {
    mesh_shelf_0_10Geometry.scale(0.9, 1.9, 0.4);
  }
  const mesh_shelf_0_10 = new THREE.Mesh(
    mesh_shelf_0_10Geometry,
    materialMap["crate"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_shelf_0_10.name = "Grocery shelf";
  if (endpoint_shelf_0_10) {
    mesh_shelf_0_10.position.copy(endpoint_shelf_0_10.midpoint);
    mesh_shelf_0_10.quaternion.copy(endpoint_shelf_0_10.quaternion);
  }
  mesh_shelf_0_10.castShadow = options.castShadow ?? true;
  mesh_shelf_0_10.receiveShadow = options.receiveShadow ?? true;
  mesh_shelf_0_10.userData.sculptComponent = {"id": "shelf_0", "name": "Grocery shelf", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shop_back", "attachment": null, "dimensions": {"width": 0.9, "height": 1.9, "depth": 0.4, "units": "m", "confidence": 0.8}, "transform": {"position": [-1.2, -0.3500000000000001, 2.0], "rotation": [-0.0, 0.0, -0.0], "scale": [0.9, 1.9, 0.4]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "shelf_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "crate"}}, "material": "crate", "materialLayers": ["crate"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(168, 115, 62, 1.0)", "secondaryAlbedo": "rgba(168, 115, 62, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_shelf_0_10.add(mesh_shelf_0_10);
  meshes["shelf_0"] = mesh_shelf_0_10;
  colliders["shelf_0"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["shelf_0"] ??= [];
  destructionGroups["shelf_0"].push(node_shelf_0_10);

  const endpoint_goods_0_0_11 = makeAttachmentEndpoint(null);
  const node_goods_0_0_11 = new THREE.Group();
  node_goods_0_0_11.name = "Shelf goods row__pivot";
  node_goods_0_0_11.scale.set(1, 1, 1);
  if (endpoint_goods_0_0_11) {
    node_goods_0_0_11.position.copy(endpoint_goods_0_0_11.start);
    node_goods_0_0_11.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_goods_0_0_11.position.set(-1.2, -0.9000000000000001, 2.15);
    node_goods_0_0_11.rotation.set(-0.0, 0.0, -0.0);
  }
  node_goods_0_0_11.userData.sculptComponent = {"id": "goods_0_0", "name": "Shelf goods row", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shop_back", "attachment": null, "dimensions": {"width": 0.8, "height": 0.3, "depth": 0.3, "units": "m", "confidence": 0.8}, "transform": {"position": [-1.2, -0.9000000000000001, 2.15], "rotation": [-0.0, 0.0, -0.0], "scale": [0.8, 0.3, 0.3]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "goods_0_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "goods"}}, "material": "goods", "materialLayers": ["goods"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "f-goods_0_0", "kind": "contour", "description": "shelf goods row outline"}], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.002, "normalPattern": "moulded plastic", "displacementPattern": "", "occlusionPattern": "contact shadow", "edgeWearPattern": "scuffs", "notes": "plastic surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(224, 160, 64, 1.0)", "secondaryAlbedo": "rgba(224, 160, 64, 1.0)", "materialClass": "plastic", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}, "uvContract": {"status": "unwrapped", "strategy": "generated procedural coordinates", "materialId": "goods"}, "materialRegions": [{"regionId": "goods", "materialId": "goods", "profileId": "plastic.matte", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-vang-ban-cong\\/lab-i2t/nhavang/material-evidence/08-goods.png", "bbox": {"x": 232, "y": 550, "width": 25, "height": 20}, "sourceWidth": 599, "sourceHeight": 656, "loaderWarnings": [], "coverage": 0.0013}}]};
  node_goods_0_0_11.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "goods_0_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "goods"}};
  (nodes["shop_back"] ?? root).add(node_goods_0_0_11);
  nodes["goods_0_0"] = node_goods_0_0_11;
  const mesh_goods_0_0_11Geometry = endpoint_goods_0_0_11
    ? new THREE.CylinderGeometry(endpoint_goods_0_0_11.endRadius, endpoint_goods_0_0_11.baseRadius, endpoint_goods_0_0_11.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_goods_0_0_11) {
    mesh_goods_0_0_11Geometry.scale(0.8, 0.3, 0.3);
  }
  const mesh_goods_0_0_11 = new THREE.Mesh(
    mesh_goods_0_0_11Geometry,
    materialMap["goods"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_goods_0_0_11.name = "Shelf goods row";
  if (endpoint_goods_0_0_11) {
    mesh_goods_0_0_11.position.copy(endpoint_goods_0_0_11.midpoint);
    mesh_goods_0_0_11.quaternion.copy(endpoint_goods_0_0_11.quaternion);
  }
  mesh_goods_0_0_11.castShadow = options.castShadow ?? true;
  mesh_goods_0_0_11.receiveShadow = options.receiveShadow ?? true;
  mesh_goods_0_0_11.userData.sculptComponent = {"id": "goods_0_0", "name": "Shelf goods row", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shop_back", "attachment": null, "dimensions": {"width": 0.8, "height": 0.3, "depth": 0.3, "units": "m", "confidence": 0.8}, "transform": {"position": [-1.2, -0.9000000000000001, 2.15], "rotation": [-0.0, 0.0, -0.0], "scale": [0.8, 0.3, 0.3]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "goods_0_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "goods"}}, "material": "goods", "materialLayers": ["goods"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "f-goods_0_0", "kind": "contour", "description": "shelf goods row outline"}], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.002, "normalPattern": "moulded plastic", "displacementPattern": "", "occlusionPattern": "contact shadow", "edgeWearPattern": "scuffs", "notes": "plastic surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(224, 160, 64, 1.0)", "secondaryAlbedo": "rgba(224, 160, 64, 1.0)", "materialClass": "plastic", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}, "uvContract": {"status": "unwrapped", "strategy": "generated procedural coordinates", "materialId": "goods"}, "materialRegions": [{"regionId": "goods", "materialId": "goods", "profileId": "plastic.matte", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-vang-ban-cong\\/lab-i2t/nhavang/material-evidence/08-goods.png", "bbox": {"x": 232, "y": 550, "width": 25, "height": 20}, "sourceWidth": 599, "sourceHeight": 656, "loaderWarnings": [], "coverage": 0.0013}}]};
  node_goods_0_0_11.add(mesh_goods_0_0_11);
  meshes["goods_0_0"] = mesh_goods_0_0_11;
  colliders["goods_0_0"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["goods_0_0"] ??= [];
  destructionGroups["goods_0_0"].push(node_goods_0_0_11);

  const endpoint_goods_0_1_12 = makeAttachmentEndpoint(null);
  const node_goods_0_1_12 = new THREE.Group();
  node_goods_0_1_12.name = "Shelf goods row__pivot";
  node_goods_0_1_12.scale.set(1, 1, 1);
  if (endpoint_goods_0_1_12) {
    node_goods_0_1_12.position.copy(endpoint_goods_0_1_12.start);
    node_goods_0_1_12.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_goods_0_1_12.position.set(-1.2, -0.3500000000000001, 2.15);
    node_goods_0_1_12.rotation.set(-0.0, 0.0, -0.0);
  }
  node_goods_0_1_12.userData.sculptComponent = {"id": "goods_0_1", "name": "Shelf goods row", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shop_back", "attachment": null, "dimensions": {"width": 0.8, "height": 0.3, "depth": 0.3, "units": "m", "confidence": 0.8}, "transform": {"position": [-1.2, -0.3500000000000001, 2.15], "rotation": [-0.0, 0.0, -0.0], "scale": [0.8, 0.3, 0.3]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "goods_0_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "goods"}}, "material": "goods", "materialLayers": ["goods"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.002, "normalPattern": "moulded plastic", "displacementPattern": "", "occlusionPattern": "contact shadow", "edgeWearPattern": "scuffs", "notes": "plastic surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(224, 160, 64, 1.0)", "secondaryAlbedo": "rgba(224, 160, 64, 1.0)", "materialClass": "plastic", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_goods_0_1_12.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "goods_0_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "goods"}};
  (nodes["shop_back"] ?? root).add(node_goods_0_1_12);
  nodes["goods_0_1"] = node_goods_0_1_12;
  const mesh_goods_0_1_12Geometry = endpoint_goods_0_1_12
    ? new THREE.CylinderGeometry(endpoint_goods_0_1_12.endRadius, endpoint_goods_0_1_12.baseRadius, endpoint_goods_0_1_12.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_goods_0_1_12) {
    mesh_goods_0_1_12Geometry.scale(0.8, 0.3, 0.3);
  }
  const mesh_goods_0_1_12 = new THREE.Mesh(
    mesh_goods_0_1_12Geometry,
    materialMap["goods"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_goods_0_1_12.name = "Shelf goods row";
  if (endpoint_goods_0_1_12) {
    mesh_goods_0_1_12.position.copy(endpoint_goods_0_1_12.midpoint);
    mesh_goods_0_1_12.quaternion.copy(endpoint_goods_0_1_12.quaternion);
  }
  mesh_goods_0_1_12.castShadow = options.castShadow ?? true;
  mesh_goods_0_1_12.receiveShadow = options.receiveShadow ?? true;
  mesh_goods_0_1_12.userData.sculptComponent = {"id": "goods_0_1", "name": "Shelf goods row", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shop_back", "attachment": null, "dimensions": {"width": 0.8, "height": 0.3, "depth": 0.3, "units": "m", "confidence": 0.8}, "transform": {"position": [-1.2, -0.3500000000000001, 2.15], "rotation": [-0.0, 0.0, -0.0], "scale": [0.8, 0.3, 0.3]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "goods_0_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "goods"}}, "material": "goods", "materialLayers": ["goods"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.002, "normalPattern": "moulded plastic", "displacementPattern": "", "occlusionPattern": "contact shadow", "edgeWearPattern": "scuffs", "notes": "plastic surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(224, 160, 64, 1.0)", "secondaryAlbedo": "rgba(224, 160, 64, 1.0)", "materialClass": "plastic", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_goods_0_1_12.add(mesh_goods_0_1_12);
  meshes["goods_0_1"] = mesh_goods_0_1_12;
  colliders["goods_0_1"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["goods_0_1"] ??= [];
  destructionGroups["goods_0_1"].push(node_goods_0_1_12);

  const endpoint_goods_0_2_13 = makeAttachmentEndpoint(null);
  const node_goods_0_2_13 = new THREE.Group();
  node_goods_0_2_13.name = "Shelf goods row__pivot";
  node_goods_0_2_13.scale.set(1, 1, 1);
  if (endpoint_goods_0_2_13) {
    node_goods_0_2_13.position.copy(endpoint_goods_0_2_13.start);
    node_goods_0_2_13.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_goods_0_2_13.position.set(-1.2, 0.19999999999999996, 2.15);
    node_goods_0_2_13.rotation.set(-0.0, 0.0, -0.0);
  }
  node_goods_0_2_13.userData.sculptComponent = {"id": "goods_0_2", "name": "Shelf goods row", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shop_back", "attachment": null, "dimensions": {"width": 0.8, "height": 0.3, "depth": 0.3, "units": "m", "confidence": 0.8}, "transform": {"position": [-1.2, 0.19999999999999996, 2.15], "rotation": [-0.0, 0.0, -0.0], "scale": [0.8, 0.3, 0.3]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "goods_0_2", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "goods"}}, "material": "goods", "materialLayers": ["goods"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.002, "normalPattern": "moulded plastic", "displacementPattern": "", "occlusionPattern": "contact shadow", "edgeWearPattern": "scuffs", "notes": "plastic surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(224, 160, 64, 1.0)", "secondaryAlbedo": "rgba(224, 160, 64, 1.0)", "materialClass": "plastic", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_goods_0_2_13.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "goods_0_2", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "goods"}};
  (nodes["shop_back"] ?? root).add(node_goods_0_2_13);
  nodes["goods_0_2"] = node_goods_0_2_13;
  const mesh_goods_0_2_13Geometry = endpoint_goods_0_2_13
    ? new THREE.CylinderGeometry(endpoint_goods_0_2_13.endRadius, endpoint_goods_0_2_13.baseRadius, endpoint_goods_0_2_13.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_goods_0_2_13) {
    mesh_goods_0_2_13Geometry.scale(0.8, 0.3, 0.3);
  }
  const mesh_goods_0_2_13 = new THREE.Mesh(
    mesh_goods_0_2_13Geometry,
    materialMap["goods"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_goods_0_2_13.name = "Shelf goods row";
  if (endpoint_goods_0_2_13) {
    mesh_goods_0_2_13.position.copy(endpoint_goods_0_2_13.midpoint);
    mesh_goods_0_2_13.quaternion.copy(endpoint_goods_0_2_13.quaternion);
  }
  mesh_goods_0_2_13.castShadow = options.castShadow ?? true;
  mesh_goods_0_2_13.receiveShadow = options.receiveShadow ?? true;
  mesh_goods_0_2_13.userData.sculptComponent = {"id": "goods_0_2", "name": "Shelf goods row", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shop_back", "attachment": null, "dimensions": {"width": 0.8, "height": 0.3, "depth": 0.3, "units": "m", "confidence": 0.8}, "transform": {"position": [-1.2, 0.19999999999999996, 2.15], "rotation": [-0.0, 0.0, -0.0], "scale": [0.8, 0.3, 0.3]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "goods_0_2", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "goods"}}, "material": "goods", "materialLayers": ["goods"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.002, "normalPattern": "moulded plastic", "displacementPattern": "", "occlusionPattern": "contact shadow", "edgeWearPattern": "scuffs", "notes": "plastic surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(224, 160, 64, 1.0)", "secondaryAlbedo": "rgba(224, 160, 64, 1.0)", "materialClass": "plastic", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_goods_0_2_13.add(mesh_goods_0_2_13);
  meshes["goods_0_2"] = mesh_goods_0_2_13;
  colliders["goods_0_2"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["goods_0_2"] ??= [];
  destructionGroups["goods_0_2"].push(node_goods_0_2_13);

  const endpoint_shelf_1_14 = makeAttachmentEndpoint(null);
  const node_shelf_1_14 = new THREE.Group();
  node_shelf_1_14.name = "Grocery shelf__pivot";
  node_shelf_1_14.scale.set(1, 1, 1);
  if (endpoint_shelf_1_14) {
    node_shelf_1_14.position.copy(endpoint_shelf_1_14.start);
    node_shelf_1_14.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_shelf_1_14.position.set(1.2, -0.3500000000000001, 2.0);
    node_shelf_1_14.rotation.set(-0.0, 0.0, -0.0);
  }
  node_shelf_1_14.userData.sculptComponent = {"id": "shelf_1", "name": "Grocery shelf", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shop_back", "attachment": null, "dimensions": {"width": 0.9, "height": 1.9, "depth": 0.4, "units": "m", "confidence": 0.8}, "transform": {"position": [1.2, -0.3500000000000001, 2.0], "rotation": [-0.0, 0.0, -0.0], "scale": [0.9, 1.9, 0.4]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "shelf_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "crate"}}, "material": "crate", "materialLayers": ["crate"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(168, 115, 62, 1.0)", "secondaryAlbedo": "rgba(168, 115, 62, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_shelf_1_14.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "shelf_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "crate"}};
  (nodes["shop_back"] ?? root).add(node_shelf_1_14);
  nodes["shelf_1"] = node_shelf_1_14;
  const mesh_shelf_1_14Geometry = endpoint_shelf_1_14
    ? new THREE.CylinderGeometry(endpoint_shelf_1_14.endRadius, endpoint_shelf_1_14.baseRadius, endpoint_shelf_1_14.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_shelf_1_14) {
    mesh_shelf_1_14Geometry.scale(0.9, 1.9, 0.4);
  }
  const mesh_shelf_1_14 = new THREE.Mesh(
    mesh_shelf_1_14Geometry,
    materialMap["crate"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_shelf_1_14.name = "Grocery shelf";
  if (endpoint_shelf_1_14) {
    mesh_shelf_1_14.position.copy(endpoint_shelf_1_14.midpoint);
    mesh_shelf_1_14.quaternion.copy(endpoint_shelf_1_14.quaternion);
  }
  mesh_shelf_1_14.castShadow = options.castShadow ?? true;
  mesh_shelf_1_14.receiveShadow = options.receiveShadow ?? true;
  mesh_shelf_1_14.userData.sculptComponent = {"id": "shelf_1", "name": "Grocery shelf", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shop_back", "attachment": null, "dimensions": {"width": 0.9, "height": 1.9, "depth": 0.4, "units": "m", "confidence": 0.8}, "transform": {"position": [1.2, -0.3500000000000001, 2.0], "rotation": [-0.0, 0.0, -0.0], "scale": [0.9, 1.9, 0.4]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "shelf_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "crate"}}, "material": "crate", "materialLayers": ["crate"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(168, 115, 62, 1.0)", "secondaryAlbedo": "rgba(168, 115, 62, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_shelf_1_14.add(mesh_shelf_1_14);
  meshes["shelf_1"] = mesh_shelf_1_14;
  colliders["shelf_1"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["shelf_1"] ??= [];
  destructionGroups["shelf_1"].push(node_shelf_1_14);

  const endpoint_goods_1_0_15 = makeAttachmentEndpoint(null);
  const node_goods_1_0_15 = new THREE.Group();
  node_goods_1_0_15.name = "Shelf goods row__pivot";
  node_goods_1_0_15.scale.set(1, 1, 1);
  if (endpoint_goods_1_0_15) {
    node_goods_1_0_15.position.copy(endpoint_goods_1_0_15.start);
    node_goods_1_0_15.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_goods_1_0_15.position.set(1.2, -0.9000000000000001, 2.15);
    node_goods_1_0_15.rotation.set(-0.0, 0.0, -0.0);
  }
  node_goods_1_0_15.userData.sculptComponent = {"id": "goods_1_0", "name": "Shelf goods row", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shop_back", "attachment": null, "dimensions": {"width": 0.8, "height": 0.3, "depth": 0.3, "units": "m", "confidence": 0.8}, "transform": {"position": [1.2, -0.9000000000000001, 2.15], "rotation": [-0.0, 0.0, -0.0], "scale": [0.8, 0.3, 0.3]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "goods_1_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "goods"}}, "material": "goods", "materialLayers": ["goods"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.002, "normalPattern": "moulded plastic", "displacementPattern": "", "occlusionPattern": "contact shadow", "edgeWearPattern": "scuffs", "notes": "plastic surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(224, 160, 64, 1.0)", "secondaryAlbedo": "rgba(224, 160, 64, 1.0)", "materialClass": "plastic", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_goods_1_0_15.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "goods_1_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "goods"}};
  (nodes["shop_back"] ?? root).add(node_goods_1_0_15);
  nodes["goods_1_0"] = node_goods_1_0_15;
  const mesh_goods_1_0_15Geometry = endpoint_goods_1_0_15
    ? new THREE.CylinderGeometry(endpoint_goods_1_0_15.endRadius, endpoint_goods_1_0_15.baseRadius, endpoint_goods_1_0_15.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_goods_1_0_15) {
    mesh_goods_1_0_15Geometry.scale(0.8, 0.3, 0.3);
  }
  const mesh_goods_1_0_15 = new THREE.Mesh(
    mesh_goods_1_0_15Geometry,
    materialMap["goods"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_goods_1_0_15.name = "Shelf goods row";
  if (endpoint_goods_1_0_15) {
    mesh_goods_1_0_15.position.copy(endpoint_goods_1_0_15.midpoint);
    mesh_goods_1_0_15.quaternion.copy(endpoint_goods_1_0_15.quaternion);
  }
  mesh_goods_1_0_15.castShadow = options.castShadow ?? true;
  mesh_goods_1_0_15.receiveShadow = options.receiveShadow ?? true;
  mesh_goods_1_0_15.userData.sculptComponent = {"id": "goods_1_0", "name": "Shelf goods row", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shop_back", "attachment": null, "dimensions": {"width": 0.8, "height": 0.3, "depth": 0.3, "units": "m", "confidence": 0.8}, "transform": {"position": [1.2, -0.9000000000000001, 2.15], "rotation": [-0.0, 0.0, -0.0], "scale": [0.8, 0.3, 0.3]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "goods_1_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "goods"}}, "material": "goods", "materialLayers": ["goods"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.002, "normalPattern": "moulded plastic", "displacementPattern": "", "occlusionPattern": "contact shadow", "edgeWearPattern": "scuffs", "notes": "plastic surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(224, 160, 64, 1.0)", "secondaryAlbedo": "rgba(224, 160, 64, 1.0)", "materialClass": "plastic", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_goods_1_0_15.add(mesh_goods_1_0_15);
  meshes["goods_1_0"] = mesh_goods_1_0_15;
  colliders["goods_1_0"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["goods_1_0"] ??= [];
  destructionGroups["goods_1_0"].push(node_goods_1_0_15);

  const endpoint_goods_1_1_16 = makeAttachmentEndpoint(null);
  const node_goods_1_1_16 = new THREE.Group();
  node_goods_1_1_16.name = "Shelf goods row__pivot";
  node_goods_1_1_16.scale.set(1, 1, 1);
  if (endpoint_goods_1_1_16) {
    node_goods_1_1_16.position.copy(endpoint_goods_1_1_16.start);
    node_goods_1_1_16.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_goods_1_1_16.position.set(1.2, -0.3500000000000001, 2.15);
    node_goods_1_1_16.rotation.set(-0.0, 0.0, -0.0);
  }
  node_goods_1_1_16.userData.sculptComponent = {"id": "goods_1_1", "name": "Shelf goods row", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shop_back", "attachment": null, "dimensions": {"width": 0.8, "height": 0.3, "depth": 0.3, "units": "m", "confidence": 0.8}, "transform": {"position": [1.2, -0.3500000000000001, 2.15], "rotation": [-0.0, 0.0, -0.0], "scale": [0.8, 0.3, 0.3]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "goods_1_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "goods"}}, "material": "goods", "materialLayers": ["goods"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.002, "normalPattern": "moulded plastic", "displacementPattern": "", "occlusionPattern": "contact shadow", "edgeWearPattern": "scuffs", "notes": "plastic surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(224, 160, 64, 1.0)", "secondaryAlbedo": "rgba(224, 160, 64, 1.0)", "materialClass": "plastic", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_goods_1_1_16.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "goods_1_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "goods"}};
  (nodes["shop_back"] ?? root).add(node_goods_1_1_16);
  nodes["goods_1_1"] = node_goods_1_1_16;
  const mesh_goods_1_1_16Geometry = endpoint_goods_1_1_16
    ? new THREE.CylinderGeometry(endpoint_goods_1_1_16.endRadius, endpoint_goods_1_1_16.baseRadius, endpoint_goods_1_1_16.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_goods_1_1_16) {
    mesh_goods_1_1_16Geometry.scale(0.8, 0.3, 0.3);
  }
  const mesh_goods_1_1_16 = new THREE.Mesh(
    mesh_goods_1_1_16Geometry,
    materialMap["goods"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_goods_1_1_16.name = "Shelf goods row";
  if (endpoint_goods_1_1_16) {
    mesh_goods_1_1_16.position.copy(endpoint_goods_1_1_16.midpoint);
    mesh_goods_1_1_16.quaternion.copy(endpoint_goods_1_1_16.quaternion);
  }
  mesh_goods_1_1_16.castShadow = options.castShadow ?? true;
  mesh_goods_1_1_16.receiveShadow = options.receiveShadow ?? true;
  mesh_goods_1_1_16.userData.sculptComponent = {"id": "goods_1_1", "name": "Shelf goods row", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shop_back", "attachment": null, "dimensions": {"width": 0.8, "height": 0.3, "depth": 0.3, "units": "m", "confidence": 0.8}, "transform": {"position": [1.2, -0.3500000000000001, 2.15], "rotation": [-0.0, 0.0, -0.0], "scale": [0.8, 0.3, 0.3]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "goods_1_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "goods"}}, "material": "goods", "materialLayers": ["goods"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.002, "normalPattern": "moulded plastic", "displacementPattern": "", "occlusionPattern": "contact shadow", "edgeWearPattern": "scuffs", "notes": "plastic surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(224, 160, 64, 1.0)", "secondaryAlbedo": "rgba(224, 160, 64, 1.0)", "materialClass": "plastic", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_goods_1_1_16.add(mesh_goods_1_1_16);
  meshes["goods_1_1"] = mesh_goods_1_1_16;
  colliders["goods_1_1"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["goods_1_1"] ??= [];
  destructionGroups["goods_1_1"].push(node_goods_1_1_16);

  const endpoint_goods_1_2_17 = makeAttachmentEndpoint(null);
  const node_goods_1_2_17 = new THREE.Group();
  node_goods_1_2_17.name = "Shelf goods row__pivot";
  node_goods_1_2_17.scale.set(1, 1, 1);
  if (endpoint_goods_1_2_17) {
    node_goods_1_2_17.position.copy(endpoint_goods_1_2_17.start);
    node_goods_1_2_17.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_goods_1_2_17.position.set(1.2, 0.19999999999999996, 2.15);
    node_goods_1_2_17.rotation.set(-0.0, 0.0, -0.0);
  }
  node_goods_1_2_17.userData.sculptComponent = {"id": "goods_1_2", "name": "Shelf goods row", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shop_back", "attachment": null, "dimensions": {"width": 0.8, "height": 0.3, "depth": 0.3, "units": "m", "confidence": 0.8}, "transform": {"position": [1.2, 0.19999999999999996, 2.15], "rotation": [-0.0, 0.0, -0.0], "scale": [0.8, 0.3, 0.3]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "goods_1_2", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "goods"}}, "material": "goods", "materialLayers": ["goods"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.002, "normalPattern": "moulded plastic", "displacementPattern": "", "occlusionPattern": "contact shadow", "edgeWearPattern": "scuffs", "notes": "plastic surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(224, 160, 64, 1.0)", "secondaryAlbedo": "rgba(224, 160, 64, 1.0)", "materialClass": "plastic", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_goods_1_2_17.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "goods_1_2", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "goods"}};
  (nodes["shop_back"] ?? root).add(node_goods_1_2_17);
  nodes["goods_1_2"] = node_goods_1_2_17;
  const mesh_goods_1_2_17Geometry = endpoint_goods_1_2_17
    ? new THREE.CylinderGeometry(endpoint_goods_1_2_17.endRadius, endpoint_goods_1_2_17.baseRadius, endpoint_goods_1_2_17.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_goods_1_2_17) {
    mesh_goods_1_2_17Geometry.scale(0.8, 0.3, 0.3);
  }
  const mesh_goods_1_2_17 = new THREE.Mesh(
    mesh_goods_1_2_17Geometry,
    materialMap["goods"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_goods_1_2_17.name = "Shelf goods row";
  if (endpoint_goods_1_2_17) {
    mesh_goods_1_2_17.position.copy(endpoint_goods_1_2_17.midpoint);
    mesh_goods_1_2_17.quaternion.copy(endpoint_goods_1_2_17.quaternion);
  }
  mesh_goods_1_2_17.castShadow = options.castShadow ?? true;
  mesh_goods_1_2_17.receiveShadow = options.receiveShadow ?? true;
  mesh_goods_1_2_17.userData.sculptComponent = {"id": "goods_1_2", "name": "Shelf goods row", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shop_back", "attachment": null, "dimensions": {"width": 0.8, "height": 0.3, "depth": 0.3, "units": "m", "confidence": 0.8}, "transform": {"position": [1.2, 0.19999999999999996, 2.15], "rotation": [-0.0, 0.0, -0.0], "scale": [0.8, 0.3, 0.3]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "goods_1_2", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "goods"}}, "material": "goods", "materialLayers": ["goods"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.002, "normalPattern": "moulded plastic", "displacementPattern": "", "occlusionPattern": "contact shadow", "edgeWearPattern": "scuffs", "notes": "plastic surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(224, 160, 64, 1.0)", "secondaryAlbedo": "rgba(224, 160, 64, 1.0)", "materialClass": "plastic", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_goods_1_2_17.add(mesh_goods_1_2_17);
  meshes["goods_1_2"] = mesh_goods_1_2_17;
  colliders["goods_1_2"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["goods_1_2"] ??= [];
  destructionGroups["goods_1_2"].push(node_goods_1_2_17);

  const endpoint_door_shop_18 = makeAttachmentEndpoint(null);
  const node_door_shop_18 = new THREE.Group();
  node_door_shop_18.name = "Shop back door__pivot";
  node_door_shop_18.scale.set(1, 1, 1);
  if (endpoint_door_shop_18) {
    node_door_shop_18.position.copy(endpoint_door_shop_18.start);
    node_door_shop_18.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_door_shop_18.position.set(0.0, -0.25, 0.04999999999999982);
    node_door_shop_18.rotation.set(-0.0, 0.0, -0.0);
  }
  node_door_shop_18.userData.sculptComponent = {"id": "door_shop", "name": "Shop back door", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shop_back", "attachment": null, "dimensions": {"width": 0.8, "height": 2.1, "depth": 0.05, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, -0.25, 0.04999999999999982], "rotation": [-0.0, 0.0, -0.0], "scale": [0.8, 2.1, 0.05]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "door_shop", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "door"}}, "material": "door", "materialLayers": ["door"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "f-door_shop", "kind": "contour", "description": "shop back door outline"}], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(122, 68, 40, 1.0)", "secondaryAlbedo": "rgba(122, 68, 40, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_door_shop_18.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "door_shop", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "door"}};
  (nodes["shop_back"] ?? root).add(node_door_shop_18);
  nodes["door_shop"] = node_door_shop_18;
  const mesh_door_shop_18Geometry = endpoint_door_shop_18
    ? new THREE.CylinderGeometry(endpoint_door_shop_18.endRadius, endpoint_door_shop_18.baseRadius, endpoint_door_shop_18.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_door_shop_18) {
    mesh_door_shop_18Geometry.scale(0.8, 2.1, 0.05);
  }
  const mesh_door_shop_18 = new THREE.Mesh(
    mesh_door_shop_18Geometry,
    materialMap["door"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_door_shop_18.name = "Shop back door";
  if (endpoint_door_shop_18) {
    mesh_door_shop_18.position.copy(endpoint_door_shop_18.midpoint);
    mesh_door_shop_18.quaternion.copy(endpoint_door_shop_18.quaternion);
  }
  mesh_door_shop_18.castShadow = options.castShadow ?? true;
  mesh_door_shop_18.receiveShadow = options.receiveShadow ?? true;
  mesh_door_shop_18.userData.sculptComponent = {"id": "door_shop", "name": "Shop back door", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shop_back", "attachment": null, "dimensions": {"width": 0.8, "height": 2.1, "depth": 0.05, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, -0.25, 0.04999999999999982], "rotation": [-0.0, 0.0, -0.0], "scale": [0.8, 2.1, 0.05]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "door_shop", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "door"}}, "material": "door", "materialLayers": ["door"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "f-door_shop", "kind": "contour", "description": "shop back door outline"}], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(122, 68, 40, 1.0)", "secondaryAlbedo": "rgba(122, 68, 40, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_door_shop_18.add(mesh_door_shop_18);
  meshes["door_shop"] = mesh_door_shop_18;
  colliders["door_shop"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["door_shop"] ??= [];
  destructionGroups["door_shop"].push(node_door_shop_18);

  const endpoint_crate_19 = makeAttachmentEndpoint(null);
  const node_crate_19 = new THREE.Group();
  node_crate_19.name = "Fruit crate__pivot";
  node_crate_19.scale.set(1, 1, 1);
  if (endpoint_crate_19) {
    node_crate_19.position.copy(endpoint_crate_19.start);
    node_crate_19.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_crate_19.position.set(-1.2, -1.1, 3.0);
    node_crate_19.rotation.set(-0.0, 0.0, -0.0);
  }
  node_crate_19.userData.sculptComponent = {"id": "crate", "name": "Fruit crate", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shop_back", "attachment": null, "dimensions": {"width": 0.6, "height": 0.4, "depth": 0.4, "units": "m", "confidence": 0.8}, "transform": {"position": [-1.2, -1.1, 3.0], "rotation": [-0.0, 0.0, -0.0], "scale": [0.6, 0.4, 0.4]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "crate", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "crate"}}, "material": "crate", "materialLayers": ["crate"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "f-crate", "kind": "contour", "description": "fruit crate outline"}], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(168, 115, 62, 1.0)", "secondaryAlbedo": "rgba(168, 115, 62, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}, "uvContract": {"status": "unwrapped", "strategy": "generated procedural coordinates", "materialId": "crate"}, "materialRegions": [{"regionId": "crate", "materialId": "crate", "profileId": "wood.unfinished", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-vang-ban-cong\\/lab-i2t/nhavang/material-evidence/09-crate.png", "bbox": {"x": 225, "y": 585, "width": 25, "height": 15}, "sourceWidth": 599, "sourceHeight": 656, "loaderWarnings": [], "coverage": 0.001}}]};
  node_crate_19.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "crate", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "crate"}};
  (nodes["shop_back"] ?? root).add(node_crate_19);
  nodes["crate"] = node_crate_19;
  const mesh_crate_19Geometry = endpoint_crate_19
    ? new THREE.CylinderGeometry(endpoint_crate_19.endRadius, endpoint_crate_19.baseRadius, endpoint_crate_19.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_crate_19) {
    mesh_crate_19Geometry.scale(0.6, 0.4, 0.4);
  }
  const mesh_crate_19 = new THREE.Mesh(
    mesh_crate_19Geometry,
    materialMap["crate"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_crate_19.name = "Fruit crate";
  if (endpoint_crate_19) {
    mesh_crate_19.position.copy(endpoint_crate_19.midpoint);
    mesh_crate_19.quaternion.copy(endpoint_crate_19.quaternion);
  }
  mesh_crate_19.castShadow = options.castShadow ?? true;
  mesh_crate_19.receiveShadow = options.receiveShadow ?? true;
  mesh_crate_19.userData.sculptComponent = {"id": "crate", "name": "Fruit crate", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shop_back", "attachment": null, "dimensions": {"width": 0.6, "height": 0.4, "depth": 0.4, "units": "m", "confidence": 0.8}, "transform": {"position": [-1.2, -1.1, 3.0], "rotation": [-0.0, 0.0, -0.0], "scale": [0.6, 0.4, 0.4]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "crate", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "crate"}}, "material": "crate", "materialLayers": ["crate"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "f-crate", "kind": "contour", "description": "fruit crate outline"}], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(168, 115, 62, 1.0)", "secondaryAlbedo": "rgba(168, 115, 62, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}, "uvContract": {"status": "unwrapped", "strategy": "generated procedural coordinates", "materialId": "crate"}, "materialRegions": [{"regionId": "crate", "materialId": "crate", "profileId": "wood.unfinished", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-vang-ban-cong\\/lab-i2t/nhavang/material-evidence/09-crate.png", "bbox": {"x": 225, "y": 585, "width": 25, "height": 15}, "sourceWidth": 599, "sourceHeight": 656, "loaderWarnings": [], "coverage": 0.001}}]};
  node_crate_19.add(mesh_crate_19);
  meshes["crate"] = mesh_crate_19;
  colliders["crate"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["crate"] ??= [];
  destructionGroups["crate"].push(node_crate_19);

  const attachment_sack_20 = {"parentId": "shop_back", "parentSocket": "shop_back-surface", "localStart": [1.3, -1.3, 3.0], "localEnd": [1.3, -0.7, 3.0], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.2, "endRadius": 0.2, "evidenceRefs": ["full-object"]};
  const endpoint_sack_20 = makeAttachmentEndpoint(attachment_sack_20);
  const node_sack_20 = new THREE.Group();
  node_sack_20.name = "Rice sack__pivot";
  node_sack_20.scale.set(1, 1, 1);
  if (endpoint_sack_20) {
    node_sack_20.position.copy(endpoint_sack_20.start);
    node_sack_20.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_sack_20.position.set(1.3, -1.0, 3.0);
    node_sack_20.rotation.set(0.0, 0.0, 0.0);
  }
  node_sack_20.userData.sculptComponent = {"id": "sack", "name": "Rice sack", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shop_back", "attachment": {"parentId": "shop_back", "parentSocket": "shop_back-surface", "localStart": [1.3, -1.3, 3.0], "localEnd": [1.3, -0.7, 3.0], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.2, "endRadius": 0.2, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.4, "height": 0.6, "depth": 0.4, "units": "m", "confidence": 0.8}, "transform": {"position": [1.3, -1.0, 3.0], "rotation": [0, 0, 0], "scale": [0.4, 0.6, 0.4]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "sack", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "crate"}}, "material": "crate", "materialLayers": ["crate"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "f-sack", "kind": "contour", "description": "rice sack outline"}], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(168, 115, 62, 1.0)", "secondaryAlbedo": "rgba(168, 115, 62, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_sack_20.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "sack", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "crate"}};
  (nodes["shop_back"] ?? root).add(node_sack_20);
  nodes["sack"] = node_sack_20;
  const mesh_sack_20Geometry = endpoint_sack_20
    ? new THREE.CylinderGeometry(endpoint_sack_20.endRadius, endpoint_sack_20.baseRadius, endpoint_sack_20.length, 16, 6)
    : new THREE.CylinderGeometry(0.5, 0.5, 1, 24, 8);
  if (!endpoint_sack_20) {
    mesh_sack_20Geometry.scale(0.4, 0.6, 0.4);
  }
  const mesh_sack_20 = new THREE.Mesh(
    mesh_sack_20Geometry,
    materialMap["crate"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_sack_20.name = "Rice sack";
  if (endpoint_sack_20) {
    mesh_sack_20.position.copy(endpoint_sack_20.midpoint);
    mesh_sack_20.quaternion.copy(endpoint_sack_20.quaternion);
  }
  mesh_sack_20.castShadow = options.castShadow ?? true;
  mesh_sack_20.receiveShadow = options.receiveShadow ?? true;
  mesh_sack_20.userData.sculptComponent = {"id": "sack", "name": "Rice sack", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shop_back", "attachment": {"parentId": "shop_back", "parentSocket": "shop_back-surface", "localStart": [1.3, -1.3, 3.0], "localEnd": [1.3, -0.7, 3.0], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.2, "endRadius": 0.2, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.4, "height": 0.6, "depth": 0.4, "units": "m", "confidence": 0.8}, "transform": {"position": [1.3, -1.0, 3.0], "rotation": [0, 0, 0], "scale": [0.4, 0.6, 0.4]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "sack", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "crate"}}, "material": "crate", "materialLayers": ["crate"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "f-sack", "kind": "contour", "description": "rice sack outline"}], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(168, 115, 62, 1.0)", "secondaryAlbedo": "rgba(168, 115, 62, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_sack_20.add(mesh_sack_20);
  meshes["sack"] = mesh_sack_20;
  colliders["sack"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["sack"] ??= [];
  destructionGroups["sack"].push(node_sack_20);

  const endpoint_awning_21 = makeAttachmentEndpoint(null);
  const node_awning_21 = new THREE.Group();
  node_awning_21.name = "Red canvas awning__pivot";
  node_awning_21.scale.set(1, 1, 1);
  if (endpoint_awning_21) {
    node_awning_21.position.copy(endpoint_awning_21.start);
    node_awning_21.rotation.set(0.35, 0.0, -0.0);
  } else {
    node_awning_21.position.set(0.0, -3.499999999999999, 5.3);
    node_awning_21.rotation.set(0.35, 0.0, -0.0);
  }
  node_awning_21.userData.sculptComponent = {"id": "awning", "name": "Red canvas awning", "level": "meso", "role": "body", "importance": 0.85, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shell", "attachment": null, "dimensions": {"width": 3.7, "height": 0.05, "depth": 1.0, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, -3.499999999999999, 5.3], "rotation": [0.35, 0.0, -0.0], "scale": [3.7, 0.05, 1.0]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "awning", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "awning"}}, "material": "awning", "materialLayers": ["awning"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "awning-text", "kind": "linework", "description": "cream lettering TAP HOA"}], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.005, "normalPattern": "woven canvas weave", "displacementPattern": "", "occlusionPattern": "fold occlusion", "edgeWearPattern": "frayed hem", "notes": "fabric surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(208, 69, 60, 1.0)", "secondaryAlbedo": "rgba(208, 69, 60, 1.0)", "materialClass": "fabric", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}, "uvContract": {"status": "unwrapped", "strategy": "generated procedural coordinates", "materialId": "awning"}, "materialRegions": [{"regionId": "awning", "materialId": "awning", "profileId": "fabric.woven-matte", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-vang-ban-cong\\/lab-i2t/nhavang/material-evidence/06-awning.png", "bbox": {"x": 215, "y": 495, "width": 40, "height": 25}, "sourceWidth": 599, "sourceHeight": 656, "loaderWarnings": [], "coverage": 0.0025}}]};
  node_awning_21.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "awning", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "awning"}};
  (nodes["shell"] ?? root).add(node_awning_21);
  nodes["awning"] = node_awning_21;
  const mesh_awning_21Geometry = endpoint_awning_21
    ? new THREE.CylinderGeometry(endpoint_awning_21.endRadius, endpoint_awning_21.baseRadius, endpoint_awning_21.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_awning_21) {
    mesh_awning_21Geometry.scale(3.7, 0.05, 1.0);
  }
  const mesh_awning_21 = new THREE.Mesh(
    mesh_awning_21Geometry,
    materialMap["awning"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_awning_21.name = "Red canvas awning";
  if (endpoint_awning_21) {
    mesh_awning_21.position.copy(endpoint_awning_21.midpoint);
    mesh_awning_21.quaternion.copy(endpoint_awning_21.quaternion);
  }
  mesh_awning_21.castShadow = options.castShadow ?? true;
  mesh_awning_21.receiveShadow = options.receiveShadow ?? true;
  mesh_awning_21.userData.sculptComponent = {"id": "awning", "name": "Red canvas awning", "level": "meso", "role": "body", "importance": 0.85, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shell", "attachment": null, "dimensions": {"width": 3.7, "height": 0.05, "depth": 1.0, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, -3.499999999999999, 5.3], "rotation": [0.35, 0.0, -0.0], "scale": [3.7, 0.05, 1.0]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "awning", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "awning"}}, "material": "awning", "materialLayers": ["awning"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "awning-text", "kind": "linework", "description": "cream lettering TAP HOA"}], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.005, "normalPattern": "woven canvas weave", "displacementPattern": "", "occlusionPattern": "fold occlusion", "edgeWearPattern": "frayed hem", "notes": "fabric surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(208, 69, 60, 1.0)", "secondaryAlbedo": "rgba(208, 69, 60, 1.0)", "materialClass": "fabric", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}, "uvContract": {"status": "unwrapped", "strategy": "generated procedural coordinates", "materialId": "awning"}, "materialRegions": [{"regionId": "awning", "materialId": "awning", "profileId": "fabric.woven-matte", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-vang-ban-cong\\/lab-i2t/nhavang/material-evidence/06-awning.png", "bbox": {"x": 215, "y": 495, "width": 40, "height": 25}, "sourceWidth": 599, "sourceHeight": 656, "loaderWarnings": [], "coverage": 0.0025}}]};
  node_awning_21.add(mesh_awning_21);
  meshes["awning"] = mesh_awning_21;
  colliders["awning"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["awning"] ??= [];
  destructionGroups["awning"].push(node_awning_21);

  const endpoint_valance_22 = makeAttachmentEndpoint(null);
  const node_valance_22 = new THREE.Group();
  node_valance_22.name = "Awning scalloped valance__pivot";
  node_valance_22.scale.set(1, 1, 1);
  if (endpoint_valance_22) {
    node_valance_22.position.copy(endpoint_valance_22.start);
    node_valance_22.rotation.set(-0.35, 0.0, -0.0);
  } else {
    node_valance_22.position.set(0.0, -0.1172208662755973, 0.5537682444033774);
    node_valance_22.rotation.set(-0.35, 0.0, -0.0);
  }
  node_valance_22.userData.sculptComponent = {"id": "valance", "name": "Awning scalloped valance", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "awning", "attachment": null, "dimensions": {"width": 3.7, "height": 0.25, "depth": 0.03, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, -0.1172208662755973, 0.5537682444033774], "rotation": [-0.35, 0.0, -0.0], "scale": [3.7, 0.25, 0.03]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "valance", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "awning"}}, "material": "awning", "materialLayers": ["awning"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "f-valance", "kind": "contour", "description": "awning scalloped valance outline"}], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.005, "normalPattern": "woven canvas weave", "displacementPattern": "", "occlusionPattern": "fold occlusion", "edgeWearPattern": "frayed hem", "notes": "fabric surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(208, 69, 60, 1.0)", "secondaryAlbedo": "rgba(208, 69, 60, 1.0)", "materialClass": "fabric", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_valance_22.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "valance", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "awning"}};
  (nodes["awning"] ?? root).add(node_valance_22);
  nodes["valance"] = node_valance_22;
  const mesh_valance_22Geometry = endpoint_valance_22
    ? new THREE.CylinderGeometry(endpoint_valance_22.endRadius, endpoint_valance_22.baseRadius, endpoint_valance_22.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_valance_22) {
    mesh_valance_22Geometry.scale(3.7, 0.25, 0.03);
  }
  const mesh_valance_22 = new THREE.Mesh(
    mesh_valance_22Geometry,
    materialMap["awning"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_valance_22.name = "Awning scalloped valance";
  if (endpoint_valance_22) {
    mesh_valance_22.position.copy(endpoint_valance_22.midpoint);
    mesh_valance_22.quaternion.copy(endpoint_valance_22.quaternion);
  }
  mesh_valance_22.castShadow = options.castShadow ?? true;
  mesh_valance_22.receiveShadow = options.receiveShadow ?? true;
  mesh_valance_22.userData.sculptComponent = {"id": "valance", "name": "Awning scalloped valance", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "awning", "attachment": null, "dimensions": {"width": 3.7, "height": 0.25, "depth": 0.03, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, -0.1172208662755973, 0.5537682444033774], "rotation": [-0.35, 0.0, -0.0], "scale": [3.7, 0.25, 0.03]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "valance", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "awning"}}, "material": "awning", "materialLayers": ["awning"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "f-valance", "kind": "contour", "description": "awning scalloped valance outline"}], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.005, "normalPattern": "woven canvas weave", "displacementPattern": "", "occlusionPattern": "fold occlusion", "edgeWearPattern": "frayed hem", "notes": "fabric surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(208, 69, 60, 1.0)", "secondaryAlbedo": "rgba(208, 69, 60, 1.0)", "materialClass": "fabric", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_valance_22.add(mesh_valance_22);
  meshes["valance"] = mesh_valance_22;
  colliders["valance"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["valance"] ??= [];
  destructionGroups["valance"].push(node_valance_22);

  const endpoint_slab_0_23 = makeAttachmentEndpoint(null);
  const node_slab_0_23 = new THREE.Group();
  node_slab_0_23.name = "Balcony slab and belt__pivot";
  node_slab_0_23.scale.set(1, 1, 1);
  if (endpoint_slab_0_23) {
    node_slab_0_23.position.copy(endpoint_slab_0_23.start);
    node_slab_0_23.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_slab_0_23.position.set(0.0, -3.349999999999999, 5.1);
    node_slab_0_23.rotation.set(-0.0, 0.0, -0.0);
  }
  node_slab_0_23.userData.sculptComponent = {"id": "slab_0", "name": "Balcony slab and belt", "level": "meso", "role": "body", "importance": 0.7, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shell", "attachment": null, "dimensions": {"width": 4.1, "height": 0.16, "depth": 0.75, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, -3.349999999999999, 5.1], "rotation": [-0.0, 0.0, -0.0], "scale": [4.1, 0.16, 0.75]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "slab_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "trim"}}, "material": "trim", "materialLayers": ["trim"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(239, 226, 198, 1.0)", "secondaryAlbedo": "rgba(239, 226, 198, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_slab_0_23.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "slab_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "trim"}};
  (nodes["shell"] ?? root).add(node_slab_0_23);
  nodes["slab_0"] = node_slab_0_23;
  const mesh_slab_0_23Geometry = endpoint_slab_0_23
    ? new THREE.CylinderGeometry(endpoint_slab_0_23.endRadius, endpoint_slab_0_23.baseRadius, endpoint_slab_0_23.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_slab_0_23) {
    mesh_slab_0_23Geometry.scale(4.1, 0.16, 0.75);
  }
  const mesh_slab_0_23 = new THREE.Mesh(
    mesh_slab_0_23Geometry,
    materialMap["trim"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_slab_0_23.name = "Balcony slab and belt";
  if (endpoint_slab_0_23) {
    mesh_slab_0_23.position.copy(endpoint_slab_0_23.midpoint);
    mesh_slab_0_23.quaternion.copy(endpoint_slab_0_23.quaternion);
  }
  mesh_slab_0_23.castShadow = options.castShadow ?? true;
  mesh_slab_0_23.receiveShadow = options.receiveShadow ?? true;
  mesh_slab_0_23.userData.sculptComponent = {"id": "slab_0", "name": "Balcony slab and belt", "level": "meso", "role": "body", "importance": 0.7, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shell", "attachment": null, "dimensions": {"width": 4.1, "height": 0.16, "depth": 0.75, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, -3.349999999999999, 5.1], "rotation": [-0.0, 0.0, -0.0], "scale": [4.1, 0.16, 0.75]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "slab_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "trim"}}, "material": "trim", "materialLayers": ["trim"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(239, 226, 198, 1.0)", "secondaryAlbedo": "rgba(239, 226, 198, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_slab_0_23.add(mesh_slab_0_23);
  meshes["slab_0"] = mesh_slab_0_23;
  colliders["slab_0"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["slab_0"] ??= [];
  destructionGroups["slab_0"].push(node_slab_0_23);

  const endpoint_facade_0_24 = makeAttachmentEndpoint(null);
  const node_facade_0_24 = new THREE.Group();
  node_facade_0_24.name = "Upper floor front wall__pivot";
  node_facade_0_24.scale.set(1, 1, 1);
  if (endpoint_facade_0_24) {
    node_facade_0_24.position.copy(endpoint_facade_0_24.start);
    node_facade_0_24.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_facade_0_24.position.set(0.0, -2.249999999999999, 4.7);
    node_facade_0_24.rotation.set(-0.0, 0.0, -0.0);
  }
  node_facade_0_24.userData.sculptComponent = {"id": "facade_0", "name": "Upper floor front wall", "level": "macro", "role": "body", "importance": 0.8, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shell", "attachment": null, "dimensions": {"width": 3.5, "height": 2.2, "depth": 0.1, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, -2.249999999999999, 4.7], "rotation": [-0.0, 0.0, -0.0], "scale": [3.5, 2.2, 0.1]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "facade_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wall"}}, "material": "wall", "materialLayers": ["wall"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(232, 180, 64, 1.0)", "secondaryAlbedo": "rgba(217, 162, 50, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_facade_0_24.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "facade_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wall"}};
  (nodes["shell"] ?? root).add(node_facade_0_24);
  nodes["facade_0"] = node_facade_0_24;
  const mesh_facade_0_24Geometry = endpoint_facade_0_24
    ? new THREE.CylinderGeometry(endpoint_facade_0_24.endRadius, endpoint_facade_0_24.baseRadius, endpoint_facade_0_24.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_facade_0_24) {
    mesh_facade_0_24Geometry.scale(3.5, 2.2, 0.1);
  }
  const mesh_facade_0_24 = new THREE.Mesh(
    mesh_facade_0_24Geometry,
    materialMap["wall"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_facade_0_24.name = "Upper floor front wall";
  if (endpoint_facade_0_24) {
    mesh_facade_0_24.position.copy(endpoint_facade_0_24.midpoint);
    mesh_facade_0_24.quaternion.copy(endpoint_facade_0_24.quaternion);
  }
  mesh_facade_0_24.castShadow = options.castShadow ?? true;
  mesh_facade_0_24.receiveShadow = options.receiveShadow ?? true;
  mesh_facade_0_24.userData.sculptComponent = {"id": "facade_0", "name": "Upper floor front wall", "level": "macro", "role": "body", "importance": 0.8, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shell", "attachment": null, "dimensions": {"width": 3.5, "height": 2.2, "depth": 0.1, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, -2.249999999999999, 4.7], "rotation": [-0.0, 0.0, -0.0], "scale": [3.5, 2.2, 0.1]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "facade_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wall"}}, "material": "wall", "materialLayers": ["wall"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(232, 180, 64, 1.0)", "secondaryAlbedo": "rgba(217, 162, 50, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_facade_0_24.add(mesh_facade_0_24);
  meshes["facade_0"] = mesh_facade_0_24;
  colliders["facade_0"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["facade_0"] ??= [];
  destructionGroups["facade_0"].push(node_facade_0_24);

  const endpoint_door_0_25 = makeAttachmentEndpoint(null);
  const node_door_0_25 = new THREE.Group();
  node_door_0_25.name = "Double wooden door__pivot";
  node_door_0_25.scale.set(1, 1, 1);
  if (endpoint_door_0_25) {
    node_door_0_25.position.copy(endpoint_door_0_25.start);
    node_door_0_25.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_door_0_25.position.set(0.0, -2.3499999999999996, 4.76);
    node_door_0_25.rotation.set(-0.0, 0.0, -0.0);
  }
  node_door_0_25.userData.sculptComponent = {"id": "door_0", "name": "Double wooden door", "level": "meso", "role": "body", "importance": 0.8, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shell", "attachment": null, "dimensions": {"width": 1.0, "height": 1.8, "depth": 0.05, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, -2.3499999999999996, 4.76], "rotation": [-0.0, 0.0, -0.0], "scale": [1.0, 1.8, 0.05]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "door_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "door"}}, "material": "door", "materialLayers": ["door"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(122, 68, 40, 1.0)", "secondaryAlbedo": "rgba(122, 68, 40, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}, "uvContract": {"status": "unwrapped", "strategy": "generated procedural coordinates", "materialId": "door"}, "materialRegions": [{"regionId": "door", "materialId": "door", "profileId": "wood.unfinished", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-vang-ban-cong\\/lab-i2t/nhavang/material-evidence/05-door.png", "bbox": {"x": 280, "y": 380, "width": 30, "height": 40}, "sourceWidth": 599, "sourceHeight": 656, "loaderWarnings": [], "coverage": 0.0031}}]};
  node_door_0_25.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "door_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "door"}};
  (nodes["shell"] ?? root).add(node_door_0_25);
  nodes["door_0"] = node_door_0_25;
  const mesh_door_0_25Geometry = endpoint_door_0_25
    ? new THREE.CylinderGeometry(endpoint_door_0_25.endRadius, endpoint_door_0_25.baseRadius, endpoint_door_0_25.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_door_0_25) {
    mesh_door_0_25Geometry.scale(1.0, 1.8, 0.05);
  }
  const mesh_door_0_25 = new THREE.Mesh(
    mesh_door_0_25Geometry,
    materialMap["door"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_door_0_25.name = "Double wooden door";
  if (endpoint_door_0_25) {
    mesh_door_0_25.position.copy(endpoint_door_0_25.midpoint);
    mesh_door_0_25.quaternion.copy(endpoint_door_0_25.quaternion);
  }
  mesh_door_0_25.castShadow = options.castShadow ?? true;
  mesh_door_0_25.receiveShadow = options.receiveShadow ?? true;
  mesh_door_0_25.userData.sculptComponent = {"id": "door_0", "name": "Double wooden door", "level": "meso", "role": "body", "importance": 0.8, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shell", "attachment": null, "dimensions": {"width": 1.0, "height": 1.8, "depth": 0.05, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, -2.3499999999999996, 4.76], "rotation": [-0.0, 0.0, -0.0], "scale": [1.0, 1.8, 0.05]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "door_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "door"}}, "material": "door", "materialLayers": ["door"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(122, 68, 40, 1.0)", "secondaryAlbedo": "rgba(122, 68, 40, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}, "uvContract": {"status": "unwrapped", "strategy": "generated procedural coordinates", "materialId": "door"}, "materialRegions": [{"regionId": "door", "materialId": "door", "profileId": "wood.unfinished", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-vang-ban-cong\\/lab-i2t/nhavang/material-evidence/05-door.png", "bbox": {"x": 280, "y": 380, "width": 30, "height": 40}, "sourceWidth": 599, "sourceHeight": 656, "loaderWarnings": [], "coverage": 0.0031}}]};
  node_door_0_25.add(mesh_door_0_25);
  meshes["door_0"] = mesh_door_0_25;
  colliders["door_0"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["door_0"] ??= [];
  destructionGroups["door_0"].push(node_door_0_25);

  const endpoint_shutter_0_0_26 = makeAttachmentEndpoint(null);
  const node_shutter_0_0_26 = new THREE.Group();
  node_shutter_0_0_26.name = "Open green louvred shutter__pivot";
  node_shutter_0_0_26.scale.set(1, 1, 1);
  if (endpoint_shutter_0_0_26) {
    node_shutter_0_0_26.position.copy(endpoint_shutter_0_0_26.start);
    node_shutter_0_0_26.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_shutter_0_0_26.position.set(-0.85, -2.3499999999999996, 4.8);
    node_shutter_0_0_26.rotation.set(-0.0, 0.0, -0.0);
  }
  node_shutter_0_0_26.userData.sculptComponent = {"id": "shutter_0_0", "name": "Open green louvred shutter", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shell", "attachment": null, "dimensions": {"width": 0.5, "height": 1.8, "depth": 0.05, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.85, -2.3499999999999996, 4.8], "rotation": [-0.0, 0.0, -0.0], "scale": [0.5, 1.8, 0.05]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "shutter_0_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "shutter"}}, "material": "shutter", "materialLayers": ["shutter"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "louvre-0-0", "kind": "ridge", "description": "horizontal louvres"}], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(47, 91, 58, 1.0)", "secondaryAlbedo": "rgba(47, 91, 58, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}, "uvContract": {"status": "unwrapped", "strategy": "generated procedural coordinates", "materialId": "shutter"}, "materialRegions": [{"regionId": "shutter", "materialId": "shutter", "profileId": "wood.unfinished", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-vang-ban-cong\\/lab-i2t/nhavang/material-evidence/04-shutter.png", "bbox": {"x": 235, "y": 380, "width": 22, "height": 40}, "sourceWidth": 599, "sourceHeight": 656, "loaderWarnings": [], "coverage": 0.0022}}]};
  node_shutter_0_0_26.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "shutter_0_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "shutter"}};
  (nodes["shell"] ?? root).add(node_shutter_0_0_26);
  nodes["shutter_0_0"] = node_shutter_0_0_26;
  const mesh_shutter_0_0_26Geometry = endpoint_shutter_0_0_26
    ? new THREE.CylinderGeometry(endpoint_shutter_0_0_26.endRadius, endpoint_shutter_0_0_26.baseRadius, endpoint_shutter_0_0_26.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_shutter_0_0_26) {
    mesh_shutter_0_0_26Geometry.scale(0.5, 1.8, 0.05);
  }
  const mesh_shutter_0_0_26 = new THREE.Mesh(
    mesh_shutter_0_0_26Geometry,
    materialMap["shutter"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_shutter_0_0_26.name = "Open green louvred shutter";
  if (endpoint_shutter_0_0_26) {
    mesh_shutter_0_0_26.position.copy(endpoint_shutter_0_0_26.midpoint);
    mesh_shutter_0_0_26.quaternion.copy(endpoint_shutter_0_0_26.quaternion);
  }
  mesh_shutter_0_0_26.castShadow = options.castShadow ?? true;
  mesh_shutter_0_0_26.receiveShadow = options.receiveShadow ?? true;
  mesh_shutter_0_0_26.userData.sculptComponent = {"id": "shutter_0_0", "name": "Open green louvred shutter", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shell", "attachment": null, "dimensions": {"width": 0.5, "height": 1.8, "depth": 0.05, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.85, -2.3499999999999996, 4.8], "rotation": [-0.0, 0.0, -0.0], "scale": [0.5, 1.8, 0.05]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "shutter_0_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "shutter"}}, "material": "shutter", "materialLayers": ["shutter"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "louvre-0-0", "kind": "ridge", "description": "horizontal louvres"}], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(47, 91, 58, 1.0)", "secondaryAlbedo": "rgba(47, 91, 58, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}, "uvContract": {"status": "unwrapped", "strategy": "generated procedural coordinates", "materialId": "shutter"}, "materialRegions": [{"regionId": "shutter", "materialId": "shutter", "profileId": "wood.unfinished", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-vang-ban-cong\\/lab-i2t/nhavang/material-evidence/04-shutter.png", "bbox": {"x": 235, "y": 380, "width": 22, "height": 40}, "sourceWidth": 599, "sourceHeight": 656, "loaderWarnings": [], "coverage": 0.0022}}]};
  node_shutter_0_0_26.add(mesh_shutter_0_0_26);
  meshes["shutter_0_0"] = mesh_shutter_0_0_26;
  colliders["shutter_0_0"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["shutter_0_0"] ??= [];
  destructionGroups["shutter_0_0"].push(node_shutter_0_0_26);

  const endpoint_shutter_0_1_27 = makeAttachmentEndpoint(null);
  const node_shutter_0_1_27 = new THREE.Group();
  node_shutter_0_1_27.name = "Open green louvred shutter__pivot";
  node_shutter_0_1_27.scale.set(1, 1, 1);
  if (endpoint_shutter_0_1_27) {
    node_shutter_0_1_27.position.copy(endpoint_shutter_0_1_27.start);
    node_shutter_0_1_27.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_shutter_0_1_27.position.set(0.85, -2.3499999999999996, 4.8);
    node_shutter_0_1_27.rotation.set(-0.0, 0.0, -0.0);
  }
  node_shutter_0_1_27.userData.sculptComponent = {"id": "shutter_0_1", "name": "Open green louvred shutter", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shell", "attachment": null, "dimensions": {"width": 0.5, "height": 1.8, "depth": 0.05, "units": "m", "confidence": 0.8}, "transform": {"position": [0.85, -2.3499999999999996, 4.8], "rotation": [-0.0, 0.0, -0.0], "scale": [0.5, 1.8, 0.05]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "shutter_0_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "shutter"}}, "material": "shutter", "materialLayers": ["shutter"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "louvre-0-1", "kind": "ridge", "description": "horizontal louvres"}], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(47, 91, 58, 1.0)", "secondaryAlbedo": "rgba(47, 91, 58, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_shutter_0_1_27.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "shutter_0_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "shutter"}};
  (nodes["shell"] ?? root).add(node_shutter_0_1_27);
  nodes["shutter_0_1"] = node_shutter_0_1_27;
  const mesh_shutter_0_1_27Geometry = endpoint_shutter_0_1_27
    ? new THREE.CylinderGeometry(endpoint_shutter_0_1_27.endRadius, endpoint_shutter_0_1_27.baseRadius, endpoint_shutter_0_1_27.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_shutter_0_1_27) {
    mesh_shutter_0_1_27Geometry.scale(0.5, 1.8, 0.05);
  }
  const mesh_shutter_0_1_27 = new THREE.Mesh(
    mesh_shutter_0_1_27Geometry,
    materialMap["shutter"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_shutter_0_1_27.name = "Open green louvred shutter";
  if (endpoint_shutter_0_1_27) {
    mesh_shutter_0_1_27.position.copy(endpoint_shutter_0_1_27.midpoint);
    mesh_shutter_0_1_27.quaternion.copy(endpoint_shutter_0_1_27.quaternion);
  }
  mesh_shutter_0_1_27.castShadow = options.castShadow ?? true;
  mesh_shutter_0_1_27.receiveShadow = options.receiveShadow ?? true;
  mesh_shutter_0_1_27.userData.sculptComponent = {"id": "shutter_0_1", "name": "Open green louvred shutter", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shell", "attachment": null, "dimensions": {"width": 0.5, "height": 1.8, "depth": 0.05, "units": "m", "confidence": 0.8}, "transform": {"position": [0.85, -2.3499999999999996, 4.8], "rotation": [-0.0, 0.0, -0.0], "scale": [0.5, 1.8, 0.05]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "shutter_0_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "shutter"}}, "material": "shutter", "materialLayers": ["shutter"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "louvre-0-1", "kind": "ridge", "description": "horizontal louvres"}], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(47, 91, 58, 1.0)", "secondaryAlbedo": "rgba(47, 91, 58, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_shutter_0_1_27.add(mesh_shutter_0_1_27);
  meshes["shutter_0_1"] = mesh_shutter_0_1_27;
  colliders["shutter_0_1"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["shutter_0_1"] ??= [];
  destructionGroups["shutter_0_1"].push(node_shutter_0_1_27);

  const endpoint_rail_0_28 = makeAttachmentEndpoint(null);
  const node_rail_0_28 = new THREE.Group();
  node_rail_0_28.name = "Balustrade top rail__pivot";
  node_rail_0_28.scale.set(1, 1, 1);
  if (endpoint_rail_0_28) {
    node_rail_0_28.position.copy(endpoint_rail_0_28.start);
    node_rail_0_28.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_rail_0_28.position.set(0.0, 0.9499999999999997, 0.3);
    node_rail_0_28.rotation.set(-0.0, 0.0, -0.0);
  }
  node_rail_0_28.userData.sculptComponent = {"id": "rail_0", "name": "Balustrade top rail", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab_0", "attachment": null, "dimensions": {"width": 3.7, "height": 0.08, "depth": 0.12, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, 0.9499999999999997, 0.3], "rotation": [-0.0, 0.0, -0.0], "scale": [3.7, 0.08, 0.12]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "rail_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "trim"}}, "material": "trim", "materialLayers": ["trim"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "f-rail_0", "kind": "contour", "description": "balustrade top rail outline"}], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(239, 226, 198, 1.0)", "secondaryAlbedo": "rgba(239, 226, 198, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_rail_0_28.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "rail_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "trim"}};
  (nodes["slab_0"] ?? root).add(node_rail_0_28);
  nodes["rail_0"] = node_rail_0_28;
  const mesh_rail_0_28Geometry = endpoint_rail_0_28
    ? new THREE.CylinderGeometry(endpoint_rail_0_28.endRadius, endpoint_rail_0_28.baseRadius, endpoint_rail_0_28.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_rail_0_28) {
    mesh_rail_0_28Geometry.scale(3.7, 0.08, 0.12);
  }
  const mesh_rail_0_28 = new THREE.Mesh(
    mesh_rail_0_28Geometry,
    materialMap["trim"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_rail_0_28.name = "Balustrade top rail";
  if (endpoint_rail_0_28) {
    mesh_rail_0_28.position.copy(endpoint_rail_0_28.midpoint);
    mesh_rail_0_28.quaternion.copy(endpoint_rail_0_28.quaternion);
  }
  mesh_rail_0_28.castShadow = options.castShadow ?? true;
  mesh_rail_0_28.receiveShadow = options.receiveShadow ?? true;
  mesh_rail_0_28.userData.sculptComponent = {"id": "rail_0", "name": "Balustrade top rail", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab_0", "attachment": null, "dimensions": {"width": 3.7, "height": 0.08, "depth": 0.12, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, 0.9499999999999997, 0.3], "rotation": [-0.0, 0.0, -0.0], "scale": [3.7, 0.08, 0.12]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "rail_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "trim"}}, "material": "trim", "materialLayers": ["trim"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "f-rail_0", "kind": "contour", "description": "balustrade top rail outline"}], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(239, 226, 198, 1.0)", "secondaryAlbedo": "rgba(239, 226, 198, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_rail_0_28.add(mesh_rail_0_28);
  meshes["rail_0"] = mesh_rail_0_28;
  colliders["rail_0"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["rail_0"] ??= [];
  destructionGroups["rail_0"].push(node_rail_0_28);

  const attachment_baluster_0_0_29 = {"parentId": "slab_0", "parentSocket": "slab_0-surface", "localStart": [-1.6, 0.09999999999999998, 0.3], "localEnd": [-1.6, 0.9, 0.3], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.045, "endRadius": 0.045, "evidenceRefs": ["full-object"]};
  const endpoint_baluster_0_0_29 = makeAttachmentEndpoint(attachment_baluster_0_0_29);
  const node_baluster_0_0_29 = new THREE.Group();
  node_baluster_0_0_29.name = "Turned baluster__pivot";
  node_baluster_0_0_29.scale.set(1, 1, 1);
  if (endpoint_baluster_0_0_29) {
    node_baluster_0_0_29.position.copy(endpoint_baluster_0_0_29.start);
    node_baluster_0_0_29.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_baluster_0_0_29.position.set(-1.6, 0.5, 0.3);
    node_baluster_0_0_29.rotation.set(0.0, 0.0, 0.0);
  }
  node_baluster_0_0_29.userData.sculptComponent = {"id": "baluster_0_0", "name": "Turned baluster", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab_0", "attachment": {"parentId": "slab_0", "parentSocket": "slab_0-surface", "localStart": [-1.6, 0.09999999999999998, 0.3], "localEnd": [-1.6, 0.9, 0.3], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.045, "endRadius": 0.045, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.09, "height": 0.8, "depth": 0.09, "units": "m", "confidence": 0.8}, "transform": {"position": [-1.6, 0.5, 0.3], "rotation": [0, 0, 0], "scale": [0.09, 0.8, 0.09]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "baluster_0_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "trim"}}, "material": "trim", "materialLayers": ["trim"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "f-baluster_0_0", "kind": "contour", "description": "turned baluster outline"}], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(239, 226, 198, 1.0)", "secondaryAlbedo": "rgba(239, 226, 198, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}, "uvContract": {"status": "unwrapped", "strategy": "generated procedural coordinates", "materialId": "trim"}, "materialRegions": [{"regionId": "trim", "materialId": "trim", "profileId": "stone.natural", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-vang-ban-cong\\/lab-i2t/nhavang/material-evidence/01-trim.png", "bbox": {"x": 225, "y": 440, "width": 40, "height": 12}, "sourceWidth": 599, "sourceHeight": 656, "loaderWarnings": [], "coverage": 0.0012}}]};
  node_baluster_0_0_29.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "baluster_0_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "trim"}};
  (nodes["slab_0"] ?? root).add(node_baluster_0_0_29);
  nodes["baluster_0_0"] = node_baluster_0_0_29;
  const mesh_baluster_0_0_29Geometry = endpoint_baluster_0_0_29
    ? new THREE.CylinderGeometry(endpoint_baluster_0_0_29.endRadius, endpoint_baluster_0_0_29.baseRadius, endpoint_baluster_0_0_29.length, 16, 6)
    : new THREE.CylinderGeometry(0.5, 0.5, 1, 24, 8);
  if (!endpoint_baluster_0_0_29) {
    mesh_baluster_0_0_29Geometry.scale(0.09, 0.8, 0.09);
  }
  const mesh_baluster_0_0_29 = new THREE.Mesh(
    mesh_baluster_0_0_29Geometry,
    materialMap["trim"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_baluster_0_0_29.name = "Turned baluster";
  if (endpoint_baluster_0_0_29) {
    mesh_baluster_0_0_29.position.copy(endpoint_baluster_0_0_29.midpoint);
    mesh_baluster_0_0_29.quaternion.copy(endpoint_baluster_0_0_29.quaternion);
  }
  mesh_baluster_0_0_29.castShadow = options.castShadow ?? true;
  mesh_baluster_0_0_29.receiveShadow = options.receiveShadow ?? true;
  mesh_baluster_0_0_29.userData.sculptComponent = {"id": "baluster_0_0", "name": "Turned baluster", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab_0", "attachment": {"parentId": "slab_0", "parentSocket": "slab_0-surface", "localStart": [-1.6, 0.09999999999999998, 0.3], "localEnd": [-1.6, 0.9, 0.3], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.045, "endRadius": 0.045, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.09, "height": 0.8, "depth": 0.09, "units": "m", "confidence": 0.8}, "transform": {"position": [-1.6, 0.5, 0.3], "rotation": [0, 0, 0], "scale": [0.09, 0.8, 0.09]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "baluster_0_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "trim"}}, "material": "trim", "materialLayers": ["trim"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "f-baluster_0_0", "kind": "contour", "description": "turned baluster outline"}], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(239, 226, 198, 1.0)", "secondaryAlbedo": "rgba(239, 226, 198, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}, "uvContract": {"status": "unwrapped", "strategy": "generated procedural coordinates", "materialId": "trim"}, "materialRegions": [{"regionId": "trim", "materialId": "trim", "profileId": "stone.natural", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-vang-ban-cong\\/lab-i2t/nhavang/material-evidence/01-trim.png", "bbox": {"x": 225, "y": 440, "width": 40, "height": 12}, "sourceWidth": 599, "sourceHeight": 656, "loaderWarnings": [], "coverage": 0.0012}}]};
  node_baluster_0_0_29.add(mesh_baluster_0_0_29);
  meshes["baluster_0_0"] = mesh_baluster_0_0_29;
  colliders["baluster_0_0"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["baluster_0_0"] ??= [];
  destructionGroups["baluster_0_0"].push(node_baluster_0_0_29);

  const attachment_baluster_0_1_30 = {"parentId": "slab_0", "parentSocket": "slab_0-surface", "localStart": [-1.28, 0.09999999999999998, 0.3], "localEnd": [-1.28, 0.9, 0.3], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.045, "endRadius": 0.045, "evidenceRefs": ["full-object"]};
  const endpoint_baluster_0_1_30 = makeAttachmentEndpoint(attachment_baluster_0_1_30);
  const node_baluster_0_1_30 = new THREE.Group();
  node_baluster_0_1_30.name = "Turned baluster__pivot";
  node_baluster_0_1_30.scale.set(1, 1, 1);
  if (endpoint_baluster_0_1_30) {
    node_baluster_0_1_30.position.copy(endpoint_baluster_0_1_30.start);
    node_baluster_0_1_30.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_baluster_0_1_30.position.set(-1.28, 0.5, 0.3);
    node_baluster_0_1_30.rotation.set(0.0, 0.0, 0.0);
  }
  node_baluster_0_1_30.userData.sculptComponent = {"id": "baluster_0_1", "name": "Turned baluster", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab_0", "attachment": {"parentId": "slab_0", "parentSocket": "slab_0-surface", "localStart": [-1.28, 0.09999999999999998, 0.3], "localEnd": [-1.28, 0.9, 0.3], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.045, "endRadius": 0.045, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.09, "height": 0.8, "depth": 0.09, "units": "m", "confidence": 0.8}, "transform": {"position": [-1.28, 0.5, 0.3], "rotation": [0, 0, 0], "scale": [0.09, 0.8, 0.09]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "baluster_0_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "trim"}}, "material": "trim", "materialLayers": ["trim"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(239, 226, 198, 1.0)", "secondaryAlbedo": "rgba(239, 226, 198, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_baluster_0_1_30.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "baluster_0_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "trim"}};
  (nodes["slab_0"] ?? root).add(node_baluster_0_1_30);
  nodes["baluster_0_1"] = node_baluster_0_1_30;
  const mesh_baluster_0_1_30Geometry = endpoint_baluster_0_1_30
    ? new THREE.CylinderGeometry(endpoint_baluster_0_1_30.endRadius, endpoint_baluster_0_1_30.baseRadius, endpoint_baluster_0_1_30.length, 16, 6)
    : new THREE.CylinderGeometry(0.5, 0.5, 1, 24, 8);
  if (!endpoint_baluster_0_1_30) {
    mesh_baluster_0_1_30Geometry.scale(0.09, 0.8, 0.09);
  }
  const mesh_baluster_0_1_30 = new THREE.Mesh(
    mesh_baluster_0_1_30Geometry,
    materialMap["trim"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_baluster_0_1_30.name = "Turned baluster";
  if (endpoint_baluster_0_1_30) {
    mesh_baluster_0_1_30.position.copy(endpoint_baluster_0_1_30.midpoint);
    mesh_baluster_0_1_30.quaternion.copy(endpoint_baluster_0_1_30.quaternion);
  }
  mesh_baluster_0_1_30.castShadow = options.castShadow ?? true;
  mesh_baluster_0_1_30.receiveShadow = options.receiveShadow ?? true;
  mesh_baluster_0_1_30.userData.sculptComponent = {"id": "baluster_0_1", "name": "Turned baluster", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab_0", "attachment": {"parentId": "slab_0", "parentSocket": "slab_0-surface", "localStart": [-1.28, 0.09999999999999998, 0.3], "localEnd": [-1.28, 0.9, 0.3], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.045, "endRadius": 0.045, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.09, "height": 0.8, "depth": 0.09, "units": "m", "confidence": 0.8}, "transform": {"position": [-1.28, 0.5, 0.3], "rotation": [0, 0, 0], "scale": [0.09, 0.8, 0.09]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "baluster_0_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "trim"}}, "material": "trim", "materialLayers": ["trim"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(239, 226, 198, 1.0)", "secondaryAlbedo": "rgba(239, 226, 198, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_baluster_0_1_30.add(mesh_baluster_0_1_30);
  meshes["baluster_0_1"] = mesh_baluster_0_1_30;
  colliders["baluster_0_1"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["baluster_0_1"] ??= [];
  destructionGroups["baluster_0_1"].push(node_baluster_0_1_30);

  const attachment_baluster_0_2_31 = {"parentId": "slab_0", "parentSocket": "slab_0-surface", "localStart": [-0.9600000000000001, 0.09999999999999998, 0.3], "localEnd": [-0.9600000000000001, 0.9, 0.3], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.045, "endRadius": 0.045, "evidenceRefs": ["full-object"]};
  const endpoint_baluster_0_2_31 = makeAttachmentEndpoint(attachment_baluster_0_2_31);
  const node_baluster_0_2_31 = new THREE.Group();
  node_baluster_0_2_31.name = "Turned baluster__pivot";
  node_baluster_0_2_31.scale.set(1, 1, 1);
  if (endpoint_baluster_0_2_31) {
    node_baluster_0_2_31.position.copy(endpoint_baluster_0_2_31.start);
    node_baluster_0_2_31.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_baluster_0_2_31.position.set(-0.9600000000000001, 0.5, 0.3);
    node_baluster_0_2_31.rotation.set(0.0, 0.0, 0.0);
  }
  node_baluster_0_2_31.userData.sculptComponent = {"id": "baluster_0_2", "name": "Turned baluster", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab_0", "attachment": {"parentId": "slab_0", "parentSocket": "slab_0-surface", "localStart": [-0.9600000000000001, 0.09999999999999998, 0.3], "localEnd": [-0.9600000000000001, 0.9, 0.3], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.045, "endRadius": 0.045, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.09, "height": 0.8, "depth": 0.09, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.9600000000000001, 0.5, 0.3], "rotation": [0, 0, 0], "scale": [0.09, 0.8, 0.09]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "baluster_0_2", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "trim"}}, "material": "trim", "materialLayers": ["trim"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(239, 226, 198, 1.0)", "secondaryAlbedo": "rgba(239, 226, 198, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_baluster_0_2_31.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "baluster_0_2", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "trim"}};
  (nodes["slab_0"] ?? root).add(node_baluster_0_2_31);
  nodes["baluster_0_2"] = node_baluster_0_2_31;
  const mesh_baluster_0_2_31Geometry = endpoint_baluster_0_2_31
    ? new THREE.CylinderGeometry(endpoint_baluster_0_2_31.endRadius, endpoint_baluster_0_2_31.baseRadius, endpoint_baluster_0_2_31.length, 16, 6)
    : new THREE.CylinderGeometry(0.5, 0.5, 1, 24, 8);
  if (!endpoint_baluster_0_2_31) {
    mesh_baluster_0_2_31Geometry.scale(0.09, 0.8, 0.09);
  }
  const mesh_baluster_0_2_31 = new THREE.Mesh(
    mesh_baluster_0_2_31Geometry,
    materialMap["trim"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_baluster_0_2_31.name = "Turned baluster";
  if (endpoint_baluster_0_2_31) {
    mesh_baluster_0_2_31.position.copy(endpoint_baluster_0_2_31.midpoint);
    mesh_baluster_0_2_31.quaternion.copy(endpoint_baluster_0_2_31.quaternion);
  }
  mesh_baluster_0_2_31.castShadow = options.castShadow ?? true;
  mesh_baluster_0_2_31.receiveShadow = options.receiveShadow ?? true;
  mesh_baluster_0_2_31.userData.sculptComponent = {"id": "baluster_0_2", "name": "Turned baluster", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab_0", "attachment": {"parentId": "slab_0", "parentSocket": "slab_0-surface", "localStart": [-0.9600000000000001, 0.09999999999999998, 0.3], "localEnd": [-0.9600000000000001, 0.9, 0.3], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.045, "endRadius": 0.045, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.09, "height": 0.8, "depth": 0.09, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.9600000000000001, 0.5, 0.3], "rotation": [0, 0, 0], "scale": [0.09, 0.8, 0.09]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "baluster_0_2", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "trim"}}, "material": "trim", "materialLayers": ["trim"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(239, 226, 198, 1.0)", "secondaryAlbedo": "rgba(239, 226, 198, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_baluster_0_2_31.add(mesh_baluster_0_2_31);
  meshes["baluster_0_2"] = mesh_baluster_0_2_31;
  colliders["baluster_0_2"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["baluster_0_2"] ??= [];
  destructionGroups["baluster_0_2"].push(node_baluster_0_2_31);

  const attachment_baluster_0_3_32 = {"parentId": "slab_0", "parentSocket": "slab_0-surface", "localStart": [-0.6400000000000001, 0.09999999999999998, 0.3], "localEnd": [-0.6400000000000001, 0.9, 0.3], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.045, "endRadius": 0.045, "evidenceRefs": ["full-object"]};
  const endpoint_baluster_0_3_32 = makeAttachmentEndpoint(attachment_baluster_0_3_32);
  const node_baluster_0_3_32 = new THREE.Group();
  node_baluster_0_3_32.name = "Turned baluster__pivot";
  node_baluster_0_3_32.scale.set(1, 1, 1);
  if (endpoint_baluster_0_3_32) {
    node_baluster_0_3_32.position.copy(endpoint_baluster_0_3_32.start);
    node_baluster_0_3_32.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_baluster_0_3_32.position.set(-0.6400000000000001, 0.5, 0.3);
    node_baluster_0_3_32.rotation.set(0.0, 0.0, 0.0);
  }
  node_baluster_0_3_32.userData.sculptComponent = {"id": "baluster_0_3", "name": "Turned baluster", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab_0", "attachment": {"parentId": "slab_0", "parentSocket": "slab_0-surface", "localStart": [-0.6400000000000001, 0.09999999999999998, 0.3], "localEnd": [-0.6400000000000001, 0.9, 0.3], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.045, "endRadius": 0.045, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.09, "height": 0.8, "depth": 0.09, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.6400000000000001, 0.5, 0.3], "rotation": [0, 0, 0], "scale": [0.09, 0.8, 0.09]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "baluster_0_3", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "trim"}}, "material": "trim", "materialLayers": ["trim"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(239, 226, 198, 1.0)", "secondaryAlbedo": "rgba(239, 226, 198, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_baluster_0_3_32.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "baluster_0_3", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "trim"}};
  (nodes["slab_0"] ?? root).add(node_baluster_0_3_32);
  nodes["baluster_0_3"] = node_baluster_0_3_32;
  const mesh_baluster_0_3_32Geometry = endpoint_baluster_0_3_32
    ? new THREE.CylinderGeometry(endpoint_baluster_0_3_32.endRadius, endpoint_baluster_0_3_32.baseRadius, endpoint_baluster_0_3_32.length, 16, 6)
    : new THREE.CylinderGeometry(0.5, 0.5, 1, 24, 8);
  if (!endpoint_baluster_0_3_32) {
    mesh_baluster_0_3_32Geometry.scale(0.09, 0.8, 0.09);
  }
  const mesh_baluster_0_3_32 = new THREE.Mesh(
    mesh_baluster_0_3_32Geometry,
    materialMap["trim"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_baluster_0_3_32.name = "Turned baluster";
  if (endpoint_baluster_0_3_32) {
    mesh_baluster_0_3_32.position.copy(endpoint_baluster_0_3_32.midpoint);
    mesh_baluster_0_3_32.quaternion.copy(endpoint_baluster_0_3_32.quaternion);
  }
  mesh_baluster_0_3_32.castShadow = options.castShadow ?? true;
  mesh_baluster_0_3_32.receiveShadow = options.receiveShadow ?? true;
  mesh_baluster_0_3_32.userData.sculptComponent = {"id": "baluster_0_3", "name": "Turned baluster", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab_0", "attachment": {"parentId": "slab_0", "parentSocket": "slab_0-surface", "localStart": [-0.6400000000000001, 0.09999999999999998, 0.3], "localEnd": [-0.6400000000000001, 0.9, 0.3], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.045, "endRadius": 0.045, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.09, "height": 0.8, "depth": 0.09, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.6400000000000001, 0.5, 0.3], "rotation": [0, 0, 0], "scale": [0.09, 0.8, 0.09]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "baluster_0_3", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "trim"}}, "material": "trim", "materialLayers": ["trim"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(239, 226, 198, 1.0)", "secondaryAlbedo": "rgba(239, 226, 198, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_baluster_0_3_32.add(mesh_baluster_0_3_32);
  meshes["baluster_0_3"] = mesh_baluster_0_3_32;
  colliders["baluster_0_3"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["baluster_0_3"] ??= [];
  destructionGroups["baluster_0_3"].push(node_baluster_0_3_32);

  const attachment_baluster_0_4_33 = {"parentId": "slab_0", "parentSocket": "slab_0-surface", "localStart": [-0.32000000000000006, 0.09999999999999998, 0.3], "localEnd": [-0.32000000000000006, 0.9, 0.3], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.045, "endRadius": 0.045, "evidenceRefs": ["full-object"]};
  const endpoint_baluster_0_4_33 = makeAttachmentEndpoint(attachment_baluster_0_4_33);
  const node_baluster_0_4_33 = new THREE.Group();
  node_baluster_0_4_33.name = "Turned baluster__pivot";
  node_baluster_0_4_33.scale.set(1, 1, 1);
  if (endpoint_baluster_0_4_33) {
    node_baluster_0_4_33.position.copy(endpoint_baluster_0_4_33.start);
    node_baluster_0_4_33.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_baluster_0_4_33.position.set(-0.32000000000000006, 0.5, 0.3);
    node_baluster_0_4_33.rotation.set(0.0, 0.0, 0.0);
  }
  node_baluster_0_4_33.userData.sculptComponent = {"id": "baluster_0_4", "name": "Turned baluster", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab_0", "attachment": {"parentId": "slab_0", "parentSocket": "slab_0-surface", "localStart": [-0.32000000000000006, 0.09999999999999998, 0.3], "localEnd": [-0.32000000000000006, 0.9, 0.3], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.045, "endRadius": 0.045, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.09, "height": 0.8, "depth": 0.09, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.32000000000000006, 0.5, 0.3], "rotation": [0, 0, 0], "scale": [0.09, 0.8, 0.09]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "baluster_0_4", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "trim"}}, "material": "trim", "materialLayers": ["trim"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(239, 226, 198, 1.0)", "secondaryAlbedo": "rgba(239, 226, 198, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_baluster_0_4_33.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "baluster_0_4", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "trim"}};
  (nodes["slab_0"] ?? root).add(node_baluster_0_4_33);
  nodes["baluster_0_4"] = node_baluster_0_4_33;
  const mesh_baluster_0_4_33Geometry = endpoint_baluster_0_4_33
    ? new THREE.CylinderGeometry(endpoint_baluster_0_4_33.endRadius, endpoint_baluster_0_4_33.baseRadius, endpoint_baluster_0_4_33.length, 16, 6)
    : new THREE.CylinderGeometry(0.5, 0.5, 1, 24, 8);
  if (!endpoint_baluster_0_4_33) {
    mesh_baluster_0_4_33Geometry.scale(0.09, 0.8, 0.09);
  }
  const mesh_baluster_0_4_33 = new THREE.Mesh(
    mesh_baluster_0_4_33Geometry,
    materialMap["trim"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_baluster_0_4_33.name = "Turned baluster";
  if (endpoint_baluster_0_4_33) {
    mesh_baluster_0_4_33.position.copy(endpoint_baluster_0_4_33.midpoint);
    mesh_baluster_0_4_33.quaternion.copy(endpoint_baluster_0_4_33.quaternion);
  }
  mesh_baluster_0_4_33.castShadow = options.castShadow ?? true;
  mesh_baluster_0_4_33.receiveShadow = options.receiveShadow ?? true;
  mesh_baluster_0_4_33.userData.sculptComponent = {"id": "baluster_0_4", "name": "Turned baluster", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab_0", "attachment": {"parentId": "slab_0", "parentSocket": "slab_0-surface", "localStart": [-0.32000000000000006, 0.09999999999999998, 0.3], "localEnd": [-0.32000000000000006, 0.9, 0.3], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.045, "endRadius": 0.045, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.09, "height": 0.8, "depth": 0.09, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.32000000000000006, 0.5, 0.3], "rotation": [0, 0, 0], "scale": [0.09, 0.8, 0.09]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "baluster_0_4", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "trim"}}, "material": "trim", "materialLayers": ["trim"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(239, 226, 198, 1.0)", "secondaryAlbedo": "rgba(239, 226, 198, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_baluster_0_4_33.add(mesh_baluster_0_4_33);
  meshes["baluster_0_4"] = mesh_baluster_0_4_33;
  colliders["baluster_0_4"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["baluster_0_4"] ??= [];
  destructionGroups["baluster_0_4"].push(node_baluster_0_4_33);

  const attachment_baluster_0_5_34 = {"parentId": "slab_0", "parentSocket": "slab_0-surface", "localStart": [0.0, 0.09999999999999998, 0.3], "localEnd": [0.0, 0.9, 0.3], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.045, "endRadius": 0.045, "evidenceRefs": ["full-object"]};
  const endpoint_baluster_0_5_34 = makeAttachmentEndpoint(attachment_baluster_0_5_34);
  const node_baluster_0_5_34 = new THREE.Group();
  node_baluster_0_5_34.name = "Turned baluster__pivot";
  node_baluster_0_5_34.scale.set(1, 1, 1);
  if (endpoint_baluster_0_5_34) {
    node_baluster_0_5_34.position.copy(endpoint_baluster_0_5_34.start);
    node_baluster_0_5_34.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_baluster_0_5_34.position.set(0.0, 0.5, 0.3);
    node_baluster_0_5_34.rotation.set(0.0, 0.0, 0.0);
  }
  node_baluster_0_5_34.userData.sculptComponent = {"id": "baluster_0_5", "name": "Turned baluster", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab_0", "attachment": {"parentId": "slab_0", "parentSocket": "slab_0-surface", "localStart": [0.0, 0.09999999999999998, 0.3], "localEnd": [0.0, 0.9, 0.3], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.045, "endRadius": 0.045, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.09, "height": 0.8, "depth": 0.09, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, 0.5, 0.3], "rotation": [0, 0, 0], "scale": [0.09, 0.8, 0.09]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "baluster_0_5", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "trim"}}, "material": "trim", "materialLayers": ["trim"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(239, 226, 198, 1.0)", "secondaryAlbedo": "rgba(239, 226, 198, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_baluster_0_5_34.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "baluster_0_5", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "trim"}};
  (nodes["slab_0"] ?? root).add(node_baluster_0_5_34);
  nodes["baluster_0_5"] = node_baluster_0_5_34;
  const mesh_baluster_0_5_34Geometry = endpoint_baluster_0_5_34
    ? new THREE.CylinderGeometry(endpoint_baluster_0_5_34.endRadius, endpoint_baluster_0_5_34.baseRadius, endpoint_baluster_0_5_34.length, 16, 6)
    : new THREE.CylinderGeometry(0.5, 0.5, 1, 24, 8);
  if (!endpoint_baluster_0_5_34) {
    mesh_baluster_0_5_34Geometry.scale(0.09, 0.8, 0.09);
  }
  const mesh_baluster_0_5_34 = new THREE.Mesh(
    mesh_baluster_0_5_34Geometry,
    materialMap["trim"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_baluster_0_5_34.name = "Turned baluster";
  if (endpoint_baluster_0_5_34) {
    mesh_baluster_0_5_34.position.copy(endpoint_baluster_0_5_34.midpoint);
    mesh_baluster_0_5_34.quaternion.copy(endpoint_baluster_0_5_34.quaternion);
  }
  mesh_baluster_0_5_34.castShadow = options.castShadow ?? true;
  mesh_baluster_0_5_34.receiveShadow = options.receiveShadow ?? true;
  mesh_baluster_0_5_34.userData.sculptComponent = {"id": "baluster_0_5", "name": "Turned baluster", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab_0", "attachment": {"parentId": "slab_0", "parentSocket": "slab_0-surface", "localStart": [0.0, 0.09999999999999998, 0.3], "localEnd": [0.0, 0.9, 0.3], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.045, "endRadius": 0.045, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.09, "height": 0.8, "depth": 0.09, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, 0.5, 0.3], "rotation": [0, 0, 0], "scale": [0.09, 0.8, 0.09]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "baluster_0_5", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "trim"}}, "material": "trim", "materialLayers": ["trim"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(239, 226, 198, 1.0)", "secondaryAlbedo": "rgba(239, 226, 198, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_baluster_0_5_34.add(mesh_baluster_0_5_34);
  meshes["baluster_0_5"] = mesh_baluster_0_5_34;
  colliders["baluster_0_5"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["baluster_0_5"] ??= [];
  destructionGroups["baluster_0_5"].push(node_baluster_0_5_34);

  const attachment_baluster_0_6_35 = {"parentId": "slab_0", "parentSocket": "slab_0-surface", "localStart": [0.31999999999999984, 0.09999999999999998, 0.3], "localEnd": [0.31999999999999984, 0.9, 0.3], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.045, "endRadius": 0.045, "evidenceRefs": ["full-object"]};
  const endpoint_baluster_0_6_35 = makeAttachmentEndpoint(attachment_baluster_0_6_35);
  const node_baluster_0_6_35 = new THREE.Group();
  node_baluster_0_6_35.name = "Turned baluster__pivot";
  node_baluster_0_6_35.scale.set(1, 1, 1);
  if (endpoint_baluster_0_6_35) {
    node_baluster_0_6_35.position.copy(endpoint_baluster_0_6_35.start);
    node_baluster_0_6_35.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_baluster_0_6_35.position.set(0.31999999999999984, 0.5, 0.3);
    node_baluster_0_6_35.rotation.set(0.0, 0.0, 0.0);
  }
  node_baluster_0_6_35.userData.sculptComponent = {"id": "baluster_0_6", "name": "Turned baluster", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab_0", "attachment": {"parentId": "slab_0", "parentSocket": "slab_0-surface", "localStart": [0.31999999999999984, 0.09999999999999998, 0.3], "localEnd": [0.31999999999999984, 0.9, 0.3], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.045, "endRadius": 0.045, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.09, "height": 0.8, "depth": 0.09, "units": "m", "confidence": 0.8}, "transform": {"position": [0.31999999999999984, 0.5, 0.3], "rotation": [0, 0, 0], "scale": [0.09, 0.8, 0.09]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "baluster_0_6", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "trim"}}, "material": "trim", "materialLayers": ["trim"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(239, 226, 198, 1.0)", "secondaryAlbedo": "rgba(239, 226, 198, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_baluster_0_6_35.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "baluster_0_6", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "trim"}};
  (nodes["slab_0"] ?? root).add(node_baluster_0_6_35);
  nodes["baluster_0_6"] = node_baluster_0_6_35;
  const mesh_baluster_0_6_35Geometry = endpoint_baluster_0_6_35
    ? new THREE.CylinderGeometry(endpoint_baluster_0_6_35.endRadius, endpoint_baluster_0_6_35.baseRadius, endpoint_baluster_0_6_35.length, 16, 6)
    : new THREE.CylinderGeometry(0.5, 0.5, 1, 24, 8);
  if (!endpoint_baluster_0_6_35) {
    mesh_baluster_0_6_35Geometry.scale(0.09, 0.8, 0.09);
  }
  const mesh_baluster_0_6_35 = new THREE.Mesh(
    mesh_baluster_0_6_35Geometry,
    materialMap["trim"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_baluster_0_6_35.name = "Turned baluster";
  if (endpoint_baluster_0_6_35) {
    mesh_baluster_0_6_35.position.copy(endpoint_baluster_0_6_35.midpoint);
    mesh_baluster_0_6_35.quaternion.copy(endpoint_baluster_0_6_35.quaternion);
  }
  mesh_baluster_0_6_35.castShadow = options.castShadow ?? true;
  mesh_baluster_0_6_35.receiveShadow = options.receiveShadow ?? true;
  mesh_baluster_0_6_35.userData.sculptComponent = {"id": "baluster_0_6", "name": "Turned baluster", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab_0", "attachment": {"parentId": "slab_0", "parentSocket": "slab_0-surface", "localStart": [0.31999999999999984, 0.09999999999999998, 0.3], "localEnd": [0.31999999999999984, 0.9, 0.3], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.045, "endRadius": 0.045, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.09, "height": 0.8, "depth": 0.09, "units": "m", "confidence": 0.8}, "transform": {"position": [0.31999999999999984, 0.5, 0.3], "rotation": [0, 0, 0], "scale": [0.09, 0.8, 0.09]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "baluster_0_6", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "trim"}}, "material": "trim", "materialLayers": ["trim"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(239, 226, 198, 1.0)", "secondaryAlbedo": "rgba(239, 226, 198, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_baluster_0_6_35.add(mesh_baluster_0_6_35);
  meshes["baluster_0_6"] = mesh_baluster_0_6_35;
  colliders["baluster_0_6"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["baluster_0_6"] ??= [];
  destructionGroups["baluster_0_6"].push(node_baluster_0_6_35);

  const attachment_baluster_0_7_36 = {"parentId": "slab_0", "parentSocket": "slab_0-surface", "localStart": [0.6400000000000001, 0.09999999999999998, 0.3], "localEnd": [0.6400000000000001, 0.9, 0.3], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.045, "endRadius": 0.045, "evidenceRefs": ["full-object"]};
  const endpoint_baluster_0_7_36 = makeAttachmentEndpoint(attachment_baluster_0_7_36);
  const node_baluster_0_7_36 = new THREE.Group();
  node_baluster_0_7_36.name = "Turned baluster__pivot";
  node_baluster_0_7_36.scale.set(1, 1, 1);
  if (endpoint_baluster_0_7_36) {
    node_baluster_0_7_36.position.copy(endpoint_baluster_0_7_36.start);
    node_baluster_0_7_36.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_baluster_0_7_36.position.set(0.6400000000000001, 0.5, 0.3);
    node_baluster_0_7_36.rotation.set(0.0, 0.0, 0.0);
  }
  node_baluster_0_7_36.userData.sculptComponent = {"id": "baluster_0_7", "name": "Turned baluster", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab_0", "attachment": {"parentId": "slab_0", "parentSocket": "slab_0-surface", "localStart": [0.6400000000000001, 0.09999999999999998, 0.3], "localEnd": [0.6400000000000001, 0.9, 0.3], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.045, "endRadius": 0.045, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.09, "height": 0.8, "depth": 0.09, "units": "m", "confidence": 0.8}, "transform": {"position": [0.6400000000000001, 0.5, 0.3], "rotation": [0, 0, 0], "scale": [0.09, 0.8, 0.09]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "baluster_0_7", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "trim"}}, "material": "trim", "materialLayers": ["trim"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(239, 226, 198, 1.0)", "secondaryAlbedo": "rgba(239, 226, 198, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_baluster_0_7_36.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "baluster_0_7", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "trim"}};
  (nodes["slab_0"] ?? root).add(node_baluster_0_7_36);
  nodes["baluster_0_7"] = node_baluster_0_7_36;
  const mesh_baluster_0_7_36Geometry = endpoint_baluster_0_7_36
    ? new THREE.CylinderGeometry(endpoint_baluster_0_7_36.endRadius, endpoint_baluster_0_7_36.baseRadius, endpoint_baluster_0_7_36.length, 16, 6)
    : new THREE.CylinderGeometry(0.5, 0.5, 1, 24, 8);
  if (!endpoint_baluster_0_7_36) {
    mesh_baluster_0_7_36Geometry.scale(0.09, 0.8, 0.09);
  }
  const mesh_baluster_0_7_36 = new THREE.Mesh(
    mesh_baluster_0_7_36Geometry,
    materialMap["trim"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_baluster_0_7_36.name = "Turned baluster";
  if (endpoint_baluster_0_7_36) {
    mesh_baluster_0_7_36.position.copy(endpoint_baluster_0_7_36.midpoint);
    mesh_baluster_0_7_36.quaternion.copy(endpoint_baluster_0_7_36.quaternion);
  }
  mesh_baluster_0_7_36.castShadow = options.castShadow ?? true;
  mesh_baluster_0_7_36.receiveShadow = options.receiveShadow ?? true;
  mesh_baluster_0_7_36.userData.sculptComponent = {"id": "baluster_0_7", "name": "Turned baluster", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab_0", "attachment": {"parentId": "slab_0", "parentSocket": "slab_0-surface", "localStart": [0.6400000000000001, 0.09999999999999998, 0.3], "localEnd": [0.6400000000000001, 0.9, 0.3], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.045, "endRadius": 0.045, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.09, "height": 0.8, "depth": 0.09, "units": "m", "confidence": 0.8}, "transform": {"position": [0.6400000000000001, 0.5, 0.3], "rotation": [0, 0, 0], "scale": [0.09, 0.8, 0.09]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "baluster_0_7", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "trim"}}, "material": "trim", "materialLayers": ["trim"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(239, 226, 198, 1.0)", "secondaryAlbedo": "rgba(239, 226, 198, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_baluster_0_7_36.add(mesh_baluster_0_7_36);
  meshes["baluster_0_7"] = mesh_baluster_0_7_36;
  colliders["baluster_0_7"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["baluster_0_7"] ??= [];
  destructionGroups["baluster_0_7"].push(node_baluster_0_7_36);

  const attachment_baluster_0_8_37 = {"parentId": "slab_0", "parentSocket": "slab_0-surface", "localStart": [0.96, 0.09999999999999998, 0.3], "localEnd": [0.96, 0.9, 0.3], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.045, "endRadius": 0.045, "evidenceRefs": ["full-object"]};
  const endpoint_baluster_0_8_37 = makeAttachmentEndpoint(attachment_baluster_0_8_37);
  const node_baluster_0_8_37 = new THREE.Group();
  node_baluster_0_8_37.name = "Turned baluster__pivot";
  node_baluster_0_8_37.scale.set(1, 1, 1);
  if (endpoint_baluster_0_8_37) {
    node_baluster_0_8_37.position.copy(endpoint_baluster_0_8_37.start);
    node_baluster_0_8_37.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_baluster_0_8_37.position.set(0.96, 0.5, 0.3);
    node_baluster_0_8_37.rotation.set(0.0, 0.0, 0.0);
  }
  node_baluster_0_8_37.userData.sculptComponent = {"id": "baluster_0_8", "name": "Turned baluster", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab_0", "attachment": {"parentId": "slab_0", "parentSocket": "slab_0-surface", "localStart": [0.96, 0.09999999999999998, 0.3], "localEnd": [0.96, 0.9, 0.3], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.045, "endRadius": 0.045, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.09, "height": 0.8, "depth": 0.09, "units": "m", "confidence": 0.8}, "transform": {"position": [0.96, 0.5, 0.3], "rotation": [0, 0, 0], "scale": [0.09, 0.8, 0.09]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "baluster_0_8", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "trim"}}, "material": "trim", "materialLayers": ["trim"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(239, 226, 198, 1.0)", "secondaryAlbedo": "rgba(239, 226, 198, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_baluster_0_8_37.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "baluster_0_8", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "trim"}};
  (nodes["slab_0"] ?? root).add(node_baluster_0_8_37);
  nodes["baluster_0_8"] = node_baluster_0_8_37;
  const mesh_baluster_0_8_37Geometry = endpoint_baluster_0_8_37
    ? new THREE.CylinderGeometry(endpoint_baluster_0_8_37.endRadius, endpoint_baluster_0_8_37.baseRadius, endpoint_baluster_0_8_37.length, 16, 6)
    : new THREE.CylinderGeometry(0.5, 0.5, 1, 24, 8);
  if (!endpoint_baluster_0_8_37) {
    mesh_baluster_0_8_37Geometry.scale(0.09, 0.8, 0.09);
  }
  const mesh_baluster_0_8_37 = new THREE.Mesh(
    mesh_baluster_0_8_37Geometry,
    materialMap["trim"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_baluster_0_8_37.name = "Turned baluster";
  if (endpoint_baluster_0_8_37) {
    mesh_baluster_0_8_37.position.copy(endpoint_baluster_0_8_37.midpoint);
    mesh_baluster_0_8_37.quaternion.copy(endpoint_baluster_0_8_37.quaternion);
  }
  mesh_baluster_0_8_37.castShadow = options.castShadow ?? true;
  mesh_baluster_0_8_37.receiveShadow = options.receiveShadow ?? true;
  mesh_baluster_0_8_37.userData.sculptComponent = {"id": "baluster_0_8", "name": "Turned baluster", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab_0", "attachment": {"parentId": "slab_0", "parentSocket": "slab_0-surface", "localStart": [0.96, 0.09999999999999998, 0.3], "localEnd": [0.96, 0.9, 0.3], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.045, "endRadius": 0.045, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.09, "height": 0.8, "depth": 0.09, "units": "m", "confidence": 0.8}, "transform": {"position": [0.96, 0.5, 0.3], "rotation": [0, 0, 0], "scale": [0.09, 0.8, 0.09]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "baluster_0_8", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "trim"}}, "material": "trim", "materialLayers": ["trim"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(239, 226, 198, 1.0)", "secondaryAlbedo": "rgba(239, 226, 198, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_baluster_0_8_37.add(mesh_baluster_0_8_37);
  meshes["baluster_0_8"] = mesh_baluster_0_8_37;
  colliders["baluster_0_8"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["baluster_0_8"] ??= [];
  destructionGroups["baluster_0_8"].push(node_baluster_0_8_37);

  const attachment_baluster_0_9_38 = {"parentId": "slab_0", "parentSocket": "slab_0-surface", "localStart": [1.2799999999999998, 0.09999999999999998, 0.3], "localEnd": [1.2799999999999998, 0.9, 0.3], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.045, "endRadius": 0.045, "evidenceRefs": ["full-object"]};
  const endpoint_baluster_0_9_38 = makeAttachmentEndpoint(attachment_baluster_0_9_38);
  const node_baluster_0_9_38 = new THREE.Group();
  node_baluster_0_9_38.name = "Turned baluster__pivot";
  node_baluster_0_9_38.scale.set(1, 1, 1);
  if (endpoint_baluster_0_9_38) {
    node_baluster_0_9_38.position.copy(endpoint_baluster_0_9_38.start);
    node_baluster_0_9_38.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_baluster_0_9_38.position.set(1.2799999999999998, 0.5, 0.3);
    node_baluster_0_9_38.rotation.set(0.0, 0.0, 0.0);
  }
  node_baluster_0_9_38.userData.sculptComponent = {"id": "baluster_0_9", "name": "Turned baluster", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab_0", "attachment": {"parentId": "slab_0", "parentSocket": "slab_0-surface", "localStart": [1.2799999999999998, 0.09999999999999998, 0.3], "localEnd": [1.2799999999999998, 0.9, 0.3], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.045, "endRadius": 0.045, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.09, "height": 0.8, "depth": 0.09, "units": "m", "confidence": 0.8}, "transform": {"position": [1.2799999999999998, 0.5, 0.3], "rotation": [0, 0, 0], "scale": [0.09, 0.8, 0.09]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "baluster_0_9", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "trim"}}, "material": "trim", "materialLayers": ["trim"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(239, 226, 198, 1.0)", "secondaryAlbedo": "rgba(239, 226, 198, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_baluster_0_9_38.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "baluster_0_9", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "trim"}};
  (nodes["slab_0"] ?? root).add(node_baluster_0_9_38);
  nodes["baluster_0_9"] = node_baluster_0_9_38;
  const mesh_baluster_0_9_38Geometry = endpoint_baluster_0_9_38
    ? new THREE.CylinderGeometry(endpoint_baluster_0_9_38.endRadius, endpoint_baluster_0_9_38.baseRadius, endpoint_baluster_0_9_38.length, 16, 6)
    : new THREE.CylinderGeometry(0.5, 0.5, 1, 24, 8);
  if (!endpoint_baluster_0_9_38) {
    mesh_baluster_0_9_38Geometry.scale(0.09, 0.8, 0.09);
  }
  const mesh_baluster_0_9_38 = new THREE.Mesh(
    mesh_baluster_0_9_38Geometry,
    materialMap["trim"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_baluster_0_9_38.name = "Turned baluster";
  if (endpoint_baluster_0_9_38) {
    mesh_baluster_0_9_38.position.copy(endpoint_baluster_0_9_38.midpoint);
    mesh_baluster_0_9_38.quaternion.copy(endpoint_baluster_0_9_38.quaternion);
  }
  mesh_baluster_0_9_38.castShadow = options.castShadow ?? true;
  mesh_baluster_0_9_38.receiveShadow = options.receiveShadow ?? true;
  mesh_baluster_0_9_38.userData.sculptComponent = {"id": "baluster_0_9", "name": "Turned baluster", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab_0", "attachment": {"parentId": "slab_0", "parentSocket": "slab_0-surface", "localStart": [1.2799999999999998, 0.09999999999999998, 0.3], "localEnd": [1.2799999999999998, 0.9, 0.3], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.045, "endRadius": 0.045, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.09, "height": 0.8, "depth": 0.09, "units": "m", "confidence": 0.8}, "transform": {"position": [1.2799999999999998, 0.5, 0.3], "rotation": [0, 0, 0], "scale": [0.09, 0.8, 0.09]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "baluster_0_9", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "trim"}}, "material": "trim", "materialLayers": ["trim"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(239, 226, 198, 1.0)", "secondaryAlbedo": "rgba(239, 226, 198, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_baluster_0_9_38.add(mesh_baluster_0_9_38);
  meshes["baluster_0_9"] = mesh_baluster_0_9_38;
  colliders["baluster_0_9"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["baluster_0_9"] ??= [];
  destructionGroups["baluster_0_9"].push(node_baluster_0_9_38);

  const attachment_baluster_0_10_39 = {"parentId": "slab_0", "parentSocket": "slab_0-surface", "localStart": [1.6, 0.09999999999999998, 0.3], "localEnd": [1.6, 0.9, 0.3], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.045, "endRadius": 0.045, "evidenceRefs": ["full-object"]};
  const endpoint_baluster_0_10_39 = makeAttachmentEndpoint(attachment_baluster_0_10_39);
  const node_baluster_0_10_39 = new THREE.Group();
  node_baluster_0_10_39.name = "Turned baluster__pivot";
  node_baluster_0_10_39.scale.set(1, 1, 1);
  if (endpoint_baluster_0_10_39) {
    node_baluster_0_10_39.position.copy(endpoint_baluster_0_10_39.start);
    node_baluster_0_10_39.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_baluster_0_10_39.position.set(1.6, 0.5, 0.3);
    node_baluster_0_10_39.rotation.set(0.0, 0.0, 0.0);
  }
  node_baluster_0_10_39.userData.sculptComponent = {"id": "baluster_0_10", "name": "Turned baluster", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab_0", "attachment": {"parentId": "slab_0", "parentSocket": "slab_0-surface", "localStart": [1.6, 0.09999999999999998, 0.3], "localEnd": [1.6, 0.9, 0.3], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.045, "endRadius": 0.045, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.09, "height": 0.8, "depth": 0.09, "units": "m", "confidence": 0.8}, "transform": {"position": [1.6, 0.5, 0.3], "rotation": [0, 0, 0], "scale": [0.09, 0.8, 0.09]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "baluster_0_10", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "trim"}}, "material": "trim", "materialLayers": ["trim"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(239, 226, 198, 1.0)", "secondaryAlbedo": "rgba(239, 226, 198, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_baluster_0_10_39.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "baluster_0_10", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "trim"}};
  (nodes["slab_0"] ?? root).add(node_baluster_0_10_39);
  nodes["baluster_0_10"] = node_baluster_0_10_39;
  const mesh_baluster_0_10_39Geometry = endpoint_baluster_0_10_39
    ? new THREE.CylinderGeometry(endpoint_baluster_0_10_39.endRadius, endpoint_baluster_0_10_39.baseRadius, endpoint_baluster_0_10_39.length, 16, 6)
    : new THREE.CylinderGeometry(0.5, 0.5, 1, 24, 8);
  if (!endpoint_baluster_0_10_39) {
    mesh_baluster_0_10_39Geometry.scale(0.09, 0.8, 0.09);
  }
  const mesh_baluster_0_10_39 = new THREE.Mesh(
    mesh_baluster_0_10_39Geometry,
    materialMap["trim"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_baluster_0_10_39.name = "Turned baluster";
  if (endpoint_baluster_0_10_39) {
    mesh_baluster_0_10_39.position.copy(endpoint_baluster_0_10_39.midpoint);
    mesh_baluster_0_10_39.quaternion.copy(endpoint_baluster_0_10_39.quaternion);
  }
  mesh_baluster_0_10_39.castShadow = options.castShadow ?? true;
  mesh_baluster_0_10_39.receiveShadow = options.receiveShadow ?? true;
  mesh_baluster_0_10_39.userData.sculptComponent = {"id": "baluster_0_10", "name": "Turned baluster", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab_0", "attachment": {"parentId": "slab_0", "parentSocket": "slab_0-surface", "localStart": [1.6, 0.09999999999999998, 0.3], "localEnd": [1.6, 0.9, 0.3], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.045, "endRadius": 0.045, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.09, "height": 0.8, "depth": 0.09, "units": "m", "confidence": 0.8}, "transform": {"position": [1.6, 0.5, 0.3], "rotation": [0, 0, 0], "scale": [0.09, 0.8, 0.09]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "baluster_0_10", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "trim"}}, "material": "trim", "materialLayers": ["trim"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(239, 226, 198, 1.0)", "secondaryAlbedo": "rgba(239, 226, 198, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_baluster_0_10_39.add(mesh_baluster_0_10_39);
  meshes["baluster_0_10"] = mesh_baluster_0_10_39;
  colliders["baluster_0_10"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["baluster_0_10"] ??= [];
  destructionGroups["baluster_0_10"].push(node_baluster_0_10_39);

  const endpoint_line_0_40 = makeAttachmentEndpoint(null);
  const node_line_0_40 = new THREE.Group();
  node_line_0_40.name = "Laundry line__pivot";
  node_line_0_40.scale.set(1, 1, 1);
  if (endpoint_line_0_40) {
    node_line_0_40.position.copy(endpoint_line_0_40.start);
    node_line_0_40.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_line_0_40.position.set(0.3, 1.9, 0.0);
    node_line_0_40.rotation.set(-0.0, 0.0, -0.0);
  }
  node_line_0_40.userData.sculptComponent = {"id": "line_0", "name": "Laundry line", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab_0", "attachment": null, "dimensions": {"width": 2.0, "height": 0.02, "depth": 0.02, "units": "m", "confidence": 0.8}, "transform": {"position": [0.3, 1.9, 0.0], "rotation": [-0.0, 0.0, -0.0], "scale": [2.0, 0.02, 0.02]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "line_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "door"}}, "material": "door", "materialLayers": ["door"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "f-line_0", "kind": "contour", "description": "laundry line outline"}], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(122, 68, 40, 1.0)", "secondaryAlbedo": "rgba(122, 68, 40, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_line_0_40.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "line_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "door"}};
  (nodes["slab_0"] ?? root).add(node_line_0_40);
  nodes["line_0"] = node_line_0_40;
  const mesh_line_0_40Geometry = endpoint_line_0_40
    ? new THREE.CylinderGeometry(endpoint_line_0_40.endRadius, endpoint_line_0_40.baseRadius, endpoint_line_0_40.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_line_0_40) {
    mesh_line_0_40Geometry.scale(2.0, 0.02, 0.02);
  }
  const mesh_line_0_40 = new THREE.Mesh(
    mesh_line_0_40Geometry,
    materialMap["door"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_line_0_40.name = "Laundry line";
  if (endpoint_line_0_40) {
    mesh_line_0_40.position.copy(endpoint_line_0_40.midpoint);
    mesh_line_0_40.quaternion.copy(endpoint_line_0_40.quaternion);
  }
  mesh_line_0_40.castShadow = options.castShadow ?? true;
  mesh_line_0_40.receiveShadow = options.receiveShadow ?? true;
  mesh_line_0_40.userData.sculptComponent = {"id": "line_0", "name": "Laundry line", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab_0", "attachment": null, "dimensions": {"width": 2.0, "height": 0.02, "depth": 0.02, "units": "m", "confidence": 0.8}, "transform": {"position": [0.3, 1.9, 0.0], "rotation": [-0.0, 0.0, -0.0], "scale": [2.0, 0.02, 0.02]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "line_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "door"}}, "material": "door", "materialLayers": ["door"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "f-line_0", "kind": "contour", "description": "laundry line outline"}], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(122, 68, 40, 1.0)", "secondaryAlbedo": "rgba(122, 68, 40, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_line_0_40.add(mesh_line_0_40);
  meshes["line_0"] = mesh_line_0_40;
  colliders["line_0"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["line_0"] ??= [];
  destructionGroups["line_0"].push(node_line_0_40);

  const endpoint_cloth_0_0_41 = makeAttachmentEndpoint(null);
  const node_cloth_0_0_41 = new THREE.Group();
  node_cloth_0_0_41.name = "Hanging laundry__pivot";
  node_cloth_0_0_41.scale.set(1, 1, 1);
  if (endpoint_cloth_0_0_41) {
    node_cloth_0_0_41.position.copy(endpoint_cloth_0_0_41.start);
    node_cloth_0_0_41.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_cloth_0_0_41.position.set(-0.3, 1.65, 0.0);
    node_cloth_0_0_41.rotation.set(-0.0, 0.0, -0.0);
  }
  node_cloth_0_0_41.userData.sculptComponent = {"id": "cloth_0_0", "name": "Hanging laundry", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab_0", "attachment": null, "dimensions": {"width": 0.35, "height": 0.45, "depth": 0.04, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.3, 1.65, 0.0], "rotation": [-0.0, 0.0, -0.0], "scale": [0.35, 0.45, 0.04]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "cloth_0_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "cloth_w"}}, "material": "cloth_w", "materialLayers": ["cloth_w"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "f-cloth_0_0", "kind": "contour", "description": "hanging laundry outline"}], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.005, "normalPattern": "woven canvas weave", "displacementPattern": "", "occlusionPattern": "fold occlusion", "edgeWearPattern": "frayed hem", "notes": "fabric surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(242, 242, 238, 1.0)", "secondaryAlbedo": "rgba(242, 242, 238, 1.0)", "materialClass": "fabric", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}, "uvContract": {"status": "unwrapped", "strategy": "generated procedural coordinates", "materialId": "cloth_w"}, "materialRegions": [{"regionId": "cloth_w", "materialId": "cloth_w", "profileId": "fabric.woven-matte", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-vang-ban-cong\\/lab-i2t/nhavang/material-evidence/12-cloth_w.png", "bbox": {"x": 300, "y": 390, "width": 12, "height": 18}, "sourceWidth": 599, "sourceHeight": 656, "loaderWarnings": [], "coverage": 0.0005}}]};
  node_cloth_0_0_41.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "cloth_0_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "cloth_w"}};
  (nodes["slab_0"] ?? root).add(node_cloth_0_0_41);
  nodes["cloth_0_0"] = node_cloth_0_0_41;
  const mesh_cloth_0_0_41Geometry = endpoint_cloth_0_0_41
    ? new THREE.CylinderGeometry(endpoint_cloth_0_0_41.endRadius, endpoint_cloth_0_0_41.baseRadius, endpoint_cloth_0_0_41.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_cloth_0_0_41) {
    mesh_cloth_0_0_41Geometry.scale(0.35, 0.45, 0.04);
  }
  const mesh_cloth_0_0_41 = new THREE.Mesh(
    mesh_cloth_0_0_41Geometry,
    materialMap["cloth_w"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_cloth_0_0_41.name = "Hanging laundry";
  if (endpoint_cloth_0_0_41) {
    mesh_cloth_0_0_41.position.copy(endpoint_cloth_0_0_41.midpoint);
    mesh_cloth_0_0_41.quaternion.copy(endpoint_cloth_0_0_41.quaternion);
  }
  mesh_cloth_0_0_41.castShadow = options.castShadow ?? true;
  mesh_cloth_0_0_41.receiveShadow = options.receiveShadow ?? true;
  mesh_cloth_0_0_41.userData.sculptComponent = {"id": "cloth_0_0", "name": "Hanging laundry", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab_0", "attachment": null, "dimensions": {"width": 0.35, "height": 0.45, "depth": 0.04, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.3, 1.65, 0.0], "rotation": [-0.0, 0.0, -0.0], "scale": [0.35, 0.45, 0.04]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "cloth_0_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "cloth_w"}}, "material": "cloth_w", "materialLayers": ["cloth_w"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "f-cloth_0_0", "kind": "contour", "description": "hanging laundry outline"}], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.005, "normalPattern": "woven canvas weave", "displacementPattern": "", "occlusionPattern": "fold occlusion", "edgeWearPattern": "frayed hem", "notes": "fabric surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(242, 242, 238, 1.0)", "secondaryAlbedo": "rgba(242, 242, 238, 1.0)", "materialClass": "fabric", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}, "uvContract": {"status": "unwrapped", "strategy": "generated procedural coordinates", "materialId": "cloth_w"}, "materialRegions": [{"regionId": "cloth_w", "materialId": "cloth_w", "profileId": "fabric.woven-matte", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-vang-ban-cong\\/lab-i2t/nhavang/material-evidence/12-cloth_w.png", "bbox": {"x": 300, "y": 390, "width": 12, "height": 18}, "sourceWidth": 599, "sourceHeight": 656, "loaderWarnings": [], "coverage": 0.0005}}]};
  node_cloth_0_0_41.add(mesh_cloth_0_0_41);
  meshes["cloth_0_0"] = mesh_cloth_0_0_41;
  colliders["cloth_0_0"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["cloth_0_0"] ??= [];
  destructionGroups["cloth_0_0"].push(node_cloth_0_0_41);

  const endpoint_cloth_0_1_42 = makeAttachmentEndpoint(null);
  const node_cloth_0_1_42 = new THREE.Group();
  node_cloth_0_1_42.name = "Hanging laundry__pivot";
  node_cloth_0_1_42.scale.set(1, 1, 1);
  if (endpoint_cloth_0_1_42) {
    node_cloth_0_1_42.position.copy(endpoint_cloth_0_1_42.start);
    node_cloth_0_1_42.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_cloth_0_1_42.position.set(0.2, 1.65, 0.0);
    node_cloth_0_1_42.rotation.set(-0.0, 0.0, -0.0);
  }
  node_cloth_0_1_42.userData.sculptComponent = {"id": "cloth_0_1", "name": "Hanging laundry", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab_0", "attachment": null, "dimensions": {"width": 0.35, "height": 0.45, "depth": 0.04, "units": "m", "confidence": 0.8}, "transform": {"position": [0.2, 1.65, 0.0], "rotation": [-0.0, 0.0, -0.0], "scale": [0.35, 0.45, 0.04]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "cloth_0_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "cloth_r"}}, "material": "cloth_r", "materialLayers": ["cloth_r"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.005, "normalPattern": "woven canvas weave", "displacementPattern": "", "occlusionPattern": "fold occlusion", "edgeWearPattern": "frayed hem", "notes": "fabric surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(226, 112, 122, 1.0)", "secondaryAlbedo": "rgba(226, 112, 122, 1.0)", "materialClass": "fabric", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}, "uvContract": {"status": "unwrapped", "strategy": "generated procedural coordinates", "materialId": "cloth_r"}, "materialRegions": [{"regionId": "cloth_r", "materialId": "cloth_r", "profileId": "fabric.woven-matte", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-vang-ban-cong\\/lab-i2t/nhavang/material-evidence/13-cloth_r.png", "bbox": {"x": 325, "y": 393, "width": 12, "height": 18}, "sourceWidth": 599, "sourceHeight": 656, "loaderWarnings": [], "coverage": 0.0005}}]};
  node_cloth_0_1_42.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "cloth_0_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "cloth_r"}};
  (nodes["slab_0"] ?? root).add(node_cloth_0_1_42);
  nodes["cloth_0_1"] = node_cloth_0_1_42;
  const mesh_cloth_0_1_42Geometry = endpoint_cloth_0_1_42
    ? new THREE.CylinderGeometry(endpoint_cloth_0_1_42.endRadius, endpoint_cloth_0_1_42.baseRadius, endpoint_cloth_0_1_42.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_cloth_0_1_42) {
    mesh_cloth_0_1_42Geometry.scale(0.35, 0.45, 0.04);
  }
  const mesh_cloth_0_1_42 = new THREE.Mesh(
    mesh_cloth_0_1_42Geometry,
    materialMap["cloth_r"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_cloth_0_1_42.name = "Hanging laundry";
  if (endpoint_cloth_0_1_42) {
    mesh_cloth_0_1_42.position.copy(endpoint_cloth_0_1_42.midpoint);
    mesh_cloth_0_1_42.quaternion.copy(endpoint_cloth_0_1_42.quaternion);
  }
  mesh_cloth_0_1_42.castShadow = options.castShadow ?? true;
  mesh_cloth_0_1_42.receiveShadow = options.receiveShadow ?? true;
  mesh_cloth_0_1_42.userData.sculptComponent = {"id": "cloth_0_1", "name": "Hanging laundry", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab_0", "attachment": null, "dimensions": {"width": 0.35, "height": 0.45, "depth": 0.04, "units": "m", "confidence": 0.8}, "transform": {"position": [0.2, 1.65, 0.0], "rotation": [-0.0, 0.0, -0.0], "scale": [0.35, 0.45, 0.04]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "cloth_0_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "cloth_r"}}, "material": "cloth_r", "materialLayers": ["cloth_r"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.005, "normalPattern": "woven canvas weave", "displacementPattern": "", "occlusionPattern": "fold occlusion", "edgeWearPattern": "frayed hem", "notes": "fabric surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(226, 112, 122, 1.0)", "secondaryAlbedo": "rgba(226, 112, 122, 1.0)", "materialClass": "fabric", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}, "uvContract": {"status": "unwrapped", "strategy": "generated procedural coordinates", "materialId": "cloth_r"}, "materialRegions": [{"regionId": "cloth_r", "materialId": "cloth_r", "profileId": "fabric.woven-matte", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-vang-ban-cong\\/lab-i2t/nhavang/material-evidence/13-cloth_r.png", "bbox": {"x": 325, "y": 393, "width": 12, "height": 18}, "sourceWidth": 599, "sourceHeight": 656, "loaderWarnings": [], "coverage": 0.0005}}]};
  node_cloth_0_1_42.add(mesh_cloth_0_1_42);
  meshes["cloth_0_1"] = mesh_cloth_0_1_42;
  colliders["cloth_0_1"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["cloth_0_1"] ??= [];
  destructionGroups["cloth_0_1"].push(node_cloth_0_1_42);

  const endpoint_cloth_0_2_43 = makeAttachmentEndpoint(null);
  const node_cloth_0_2_43 = new THREE.Group();
  node_cloth_0_2_43.name = "Hanging laundry__pivot";
  node_cloth_0_2_43.scale.set(1, 1, 1);
  if (endpoint_cloth_0_2_43) {
    node_cloth_0_2_43.position.copy(endpoint_cloth_0_2_43.start);
    node_cloth_0_2_43.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_cloth_0_2_43.position.set(0.7, 1.65, 0.0);
    node_cloth_0_2_43.rotation.set(-0.0, 0.0, -0.0);
  }
  node_cloth_0_2_43.userData.sculptComponent = {"id": "cloth_0_2", "name": "Hanging laundry", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab_0", "attachment": null, "dimensions": {"width": 0.35, "height": 0.45, "depth": 0.04, "units": "m", "confidence": 0.8}, "transform": {"position": [0.7, 1.65, 0.0], "rotation": [-0.0, 0.0, -0.0], "scale": [0.35, 0.45, 0.04]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "cloth_0_2", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "cloth_b"}}, "material": "cloth_b", "materialLayers": ["cloth_b"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.005, "normalPattern": "woven canvas weave", "displacementPattern": "", "occlusionPattern": "fold occlusion", "edgeWearPattern": "frayed hem", "notes": "fabric surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(90, 154, 216, 1.0)", "secondaryAlbedo": "rgba(90, 154, 216, 1.0)", "materialClass": "fabric", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}, "uvContract": {"status": "unwrapped", "strategy": "generated procedural coordinates", "materialId": "cloth_b"}, "materialRegions": [{"regionId": "cloth_b", "materialId": "cloth_b", "profileId": "fabric.woven-matte", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-vang-ban-cong\\/lab-i2t/nhavang/material-evidence/14-cloth_b.png", "bbox": {"x": 350, "y": 393, "width": 12, "height": 18}, "sourceWidth": 599, "sourceHeight": 656, "loaderWarnings": [], "coverage": 0.0005}}]};
  node_cloth_0_2_43.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "cloth_0_2", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "cloth_b"}};
  (nodes["slab_0"] ?? root).add(node_cloth_0_2_43);
  nodes["cloth_0_2"] = node_cloth_0_2_43;
  const mesh_cloth_0_2_43Geometry = endpoint_cloth_0_2_43
    ? new THREE.CylinderGeometry(endpoint_cloth_0_2_43.endRadius, endpoint_cloth_0_2_43.baseRadius, endpoint_cloth_0_2_43.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_cloth_0_2_43) {
    mesh_cloth_0_2_43Geometry.scale(0.35, 0.45, 0.04);
  }
  const mesh_cloth_0_2_43 = new THREE.Mesh(
    mesh_cloth_0_2_43Geometry,
    materialMap["cloth_b"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_cloth_0_2_43.name = "Hanging laundry";
  if (endpoint_cloth_0_2_43) {
    mesh_cloth_0_2_43.position.copy(endpoint_cloth_0_2_43.midpoint);
    mesh_cloth_0_2_43.quaternion.copy(endpoint_cloth_0_2_43.quaternion);
  }
  mesh_cloth_0_2_43.castShadow = options.castShadow ?? true;
  mesh_cloth_0_2_43.receiveShadow = options.receiveShadow ?? true;
  mesh_cloth_0_2_43.userData.sculptComponent = {"id": "cloth_0_2", "name": "Hanging laundry", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab_0", "attachment": null, "dimensions": {"width": 0.35, "height": 0.45, "depth": 0.04, "units": "m", "confidence": 0.8}, "transform": {"position": [0.7, 1.65, 0.0], "rotation": [-0.0, 0.0, -0.0], "scale": [0.35, 0.45, 0.04]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "cloth_0_2", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "cloth_b"}}, "material": "cloth_b", "materialLayers": ["cloth_b"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.005, "normalPattern": "woven canvas weave", "displacementPattern": "", "occlusionPattern": "fold occlusion", "edgeWearPattern": "frayed hem", "notes": "fabric surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(90, 154, 216, 1.0)", "secondaryAlbedo": "rgba(90, 154, 216, 1.0)", "materialClass": "fabric", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}, "uvContract": {"status": "unwrapped", "strategy": "generated procedural coordinates", "materialId": "cloth_b"}, "materialRegions": [{"regionId": "cloth_b", "materialId": "cloth_b", "profileId": "fabric.woven-matte", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-vang-ban-cong\\/lab-i2t/nhavang/material-evidence/14-cloth_b.png", "bbox": {"x": 350, "y": 393, "width": 12, "height": 18}, "sourceWidth": 599, "sourceHeight": 656, "loaderWarnings": [], "coverage": 0.0005}}]};
  node_cloth_0_2_43.add(mesh_cloth_0_2_43);
  meshes["cloth_0_2"] = mesh_cloth_0_2_43;
  colliders["cloth_0_2"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["cloth_0_2"] ??= [];
  destructionGroups["cloth_0_2"].push(node_cloth_0_2_43);

  const attachment_pot_0_44 = {"parentId": "slab_0", "parentSocket": "slab_0-surface", "localStart": [-1.5, 0.07500000000000018, 0.10000000000000003], "localEnd": [-1.5, 0.3250000000000002, 0.10000000000000003], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.15, "endRadius": 0.15, "evidenceRefs": ["full-object"]};
  const endpoint_pot_0_44 = makeAttachmentEndpoint(attachment_pot_0_44);
  const node_pot_0_44 = new THREE.Group();
  node_pot_0_44.name = "Terracotta pot__pivot";
  node_pot_0_44.scale.set(1, 1, 1);
  if (endpoint_pot_0_44) {
    node_pot_0_44.position.copy(endpoint_pot_0_44.start);
    node_pot_0_44.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_pot_0_44.position.set(-1.5, 0.20000000000000018, 0.10000000000000003);
    node_pot_0_44.rotation.set(0.0, 0.0, 0.0);
  }
  node_pot_0_44.userData.sculptComponent = {"id": "pot_0", "name": "Terracotta pot", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab_0", "attachment": {"parentId": "slab_0", "parentSocket": "slab_0-surface", "localStart": [-1.5, 0.07500000000000018, 0.10000000000000003], "localEnd": [-1.5, 0.3250000000000002, 0.10000000000000003], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.15, "endRadius": 0.15, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.3, "height": 0.25, "depth": 0.3, "units": "m", "confidence": 0.8}, "transform": {"position": [-1.5, 0.20000000000000018, 0.10000000000000003], "rotation": [0, 0, 0], "scale": [0.3, 0.25, 0.3]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "pot_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "pot"}}, "material": "pot", "materialLayers": ["pot"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "f-pot_0", "kind": "contour", "description": "terracotta pot outline"}], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.01, "normalPattern": "glazed tile with grout grooves", "displacementPattern": "", "occlusionPattern": "grout-line occlusion", "edgeWearPattern": "worn tile edges", "notes": "ceramic surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(184, 100, 58, 1.0)", "secondaryAlbedo": "rgba(184, 100, 58, 1.0)", "materialClass": "ceramic", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}, "uvContract": {"status": "unwrapped", "strategy": "generated procedural coordinates", "materialId": "pot"}, "materialRegions": [{"regionId": "pot", "materialId": "pot", "profileId": "stone.natural", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-vang-ban-cong\\/lab-i2t/nhavang/material-evidence/11-pot.png", "bbox": {"x": 215, "y": 425, "width": 10, "height": 10}, "sourceWidth": 599, "sourceHeight": 656, "loaderWarnings": [], "coverage": 0.0003}}]};
  node_pot_0_44.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "pot_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "pot"}};
  (nodes["slab_0"] ?? root).add(node_pot_0_44);
  nodes["pot_0"] = node_pot_0_44;
  const mesh_pot_0_44Geometry = endpoint_pot_0_44
    ? new THREE.CylinderGeometry(endpoint_pot_0_44.endRadius, endpoint_pot_0_44.baseRadius, endpoint_pot_0_44.length, 16, 6)
    : new THREE.CylinderGeometry(0.5, 0.5, 1, 24, 8);
  if (!endpoint_pot_0_44) {
    mesh_pot_0_44Geometry.scale(0.3, 0.25, 0.3);
  }
  const mesh_pot_0_44 = new THREE.Mesh(
    mesh_pot_0_44Geometry,
    materialMap["pot"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_pot_0_44.name = "Terracotta pot";
  if (endpoint_pot_0_44) {
    mesh_pot_0_44.position.copy(endpoint_pot_0_44.midpoint);
    mesh_pot_0_44.quaternion.copy(endpoint_pot_0_44.quaternion);
  }
  mesh_pot_0_44.castShadow = options.castShadow ?? true;
  mesh_pot_0_44.receiveShadow = options.receiveShadow ?? true;
  mesh_pot_0_44.userData.sculptComponent = {"id": "pot_0", "name": "Terracotta pot", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab_0", "attachment": {"parentId": "slab_0", "parentSocket": "slab_0-surface", "localStart": [-1.5, 0.07500000000000018, 0.10000000000000003], "localEnd": [-1.5, 0.3250000000000002, 0.10000000000000003], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.15, "endRadius": 0.15, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.3, "height": 0.25, "depth": 0.3, "units": "m", "confidence": 0.8}, "transform": {"position": [-1.5, 0.20000000000000018, 0.10000000000000003], "rotation": [0, 0, 0], "scale": [0.3, 0.25, 0.3]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "pot_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "pot"}}, "material": "pot", "materialLayers": ["pot"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "f-pot_0", "kind": "contour", "description": "terracotta pot outline"}], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.01, "normalPattern": "glazed tile with grout grooves", "displacementPattern": "", "occlusionPattern": "grout-line occlusion", "edgeWearPattern": "worn tile edges", "notes": "ceramic surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(184, 100, 58, 1.0)", "secondaryAlbedo": "rgba(184, 100, 58, 1.0)", "materialClass": "ceramic", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}, "uvContract": {"status": "unwrapped", "strategy": "generated procedural coordinates", "materialId": "pot"}, "materialRegions": [{"regionId": "pot", "materialId": "pot", "profileId": "stone.natural", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-vang-ban-cong\\/lab-i2t/nhavang/material-evidence/11-pot.png", "bbox": {"x": 215, "y": 425, "width": 10, "height": 10}, "sourceWidth": 599, "sourceHeight": 656, "loaderWarnings": [], "coverage": 0.0003}}]};
  node_pot_0_44.add(mesh_pot_0_44);
  meshes["pot_0"] = mesh_pot_0_44;
  colliders["pot_0"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["pot_0"] ??= [];
  destructionGroups["pot_0"].push(node_pot_0_44);

  const endpoint_plant_0_45 = makeAttachmentEndpoint(null);
  const node_plant_0_45 = new THREE.Group();
  node_plant_0_45.name = "Potted plant__pivot";
  node_plant_0_45.scale.set(1, 1, 1);
  if (endpoint_plant_0_45) {
    node_plant_0_45.position.copy(endpoint_plant_0_45.start);
    node_plant_0_45.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_plant_0_45.position.set(-1.5, 0.6000000000000001, 0.10000000000000003);
    node_plant_0_45.rotation.set(-0.0, 0.0, -0.0);
  }
  node_plant_0_45.userData.sculptComponent = {"id": "plant_0", "name": "Potted plant", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "sphere", "topologyClass": "continuous-sculpt", "topologyRationale": "foliage clump", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab_0", "attachment": null, "dimensions": {"width": 0.55, "height": 0.5, "depth": 0.45, "units": "m", "confidence": 0.8}, "transform": {"position": [-1.5, 0.6000000000000001, 0.10000000000000003], "rotation": [-0.0, 0.0, -0.0], "scale": [0.55, 0.5, 0.45]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "plant_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "leaf"}}, "material": "leaf", "materialLayers": ["leaf"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "f-plant_0", "kind": "contour", "description": "potted plant outline"}], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.005, "normalPattern": "woven canvas weave", "displacementPattern": "", "occlusionPattern": "fold occlusion", "edgeWearPattern": "frayed hem", "notes": "fabric surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(79, 154, 58, 1.0)", "secondaryAlbedo": "rgba(79, 154, 58, 1.0)", "materialClass": "fabric", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}, "uvContract": {"status": "unwrapped", "strategy": "generated procedural coordinates", "materialId": "leaf"}, "materialRegions": [{"regionId": "leaf", "materialId": "leaf", "profileId": "fabric.woven-matte", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-vang-ban-cong\\/lab-i2t/nhavang/material-evidence/10-leaf.png", "bbox": {"x": 205, "y": 405, "width": 25, "height": 20}, "sourceWidth": 599, "sourceHeight": 656, "loaderWarnings": [], "coverage": 0.0013}}]};
  node_plant_0_45.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "plant_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "leaf"}};
  (nodes["slab_0"] ?? root).add(node_plant_0_45);
  nodes["plant_0"] = node_plant_0_45;
  const mesh_plant_0_45Geometry = endpoint_plant_0_45
    ? new THREE.CylinderGeometry(endpoint_plant_0_45.endRadius, endpoint_plant_0_45.baseRadius, endpoint_plant_0_45.length, 16, 6)
    : new THREE.SphereGeometry(0.5, 32, 20);
  if (!endpoint_plant_0_45) {
    mesh_plant_0_45Geometry.scale(0.55, 0.5, 0.45);
  }
  const mesh_plant_0_45 = new THREE.Mesh(
    mesh_plant_0_45Geometry,
    materialMap["leaf"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_plant_0_45.name = "Potted plant";
  if (endpoint_plant_0_45) {
    mesh_plant_0_45.position.copy(endpoint_plant_0_45.midpoint);
    mesh_plant_0_45.quaternion.copy(endpoint_plant_0_45.quaternion);
  }
  mesh_plant_0_45.castShadow = options.castShadow ?? true;
  mesh_plant_0_45.receiveShadow = options.receiveShadow ?? true;
  mesh_plant_0_45.userData.sculptComponent = {"id": "plant_0", "name": "Potted plant", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "sphere", "topologyClass": "continuous-sculpt", "topologyRationale": "foliage clump", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab_0", "attachment": null, "dimensions": {"width": 0.55, "height": 0.5, "depth": 0.45, "units": "m", "confidence": 0.8}, "transform": {"position": [-1.5, 0.6000000000000001, 0.10000000000000003], "rotation": [-0.0, 0.0, -0.0], "scale": [0.55, 0.5, 0.45]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "plant_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "leaf"}}, "material": "leaf", "materialLayers": ["leaf"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "f-plant_0", "kind": "contour", "description": "potted plant outline"}], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.005, "normalPattern": "woven canvas weave", "displacementPattern": "", "occlusionPattern": "fold occlusion", "edgeWearPattern": "frayed hem", "notes": "fabric surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(79, 154, 58, 1.0)", "secondaryAlbedo": "rgba(79, 154, 58, 1.0)", "materialClass": "fabric", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}, "uvContract": {"status": "unwrapped", "strategy": "generated procedural coordinates", "materialId": "leaf"}, "materialRegions": [{"regionId": "leaf", "materialId": "leaf", "profileId": "fabric.woven-matte", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-vang-ban-cong\\/lab-i2t/nhavang/material-evidence/10-leaf.png", "bbox": {"x": 205, "y": 405, "width": 25, "height": 20}, "sourceWidth": 599, "sourceHeight": 656, "loaderWarnings": [], "coverage": 0.0013}}]};
  node_plant_0_45.add(mesh_plant_0_45);
  meshes["plant_0"] = mesh_plant_0_45;
  colliders["plant_0"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["plant_0"] ??= [];
  destructionGroups["plant_0"].push(node_plant_0_45);

  const endpoint_vine_0_46 = makeAttachmentEndpoint(null);
  const node_vine_0_46 = new THREE.Group();
  node_vine_0_46.name = "Trailing vine__pivot";
  node_vine_0_46.scale.set(1, 1, 1);
  if (endpoint_vine_0_46) {
    node_vine_0_46.position.copy(endpoint_vine_0_46.start);
    node_vine_0_46.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_vine_0_46.position.set(1.6, 0.3999999999999999, 0.32);
    node_vine_0_46.rotation.set(-0.0, 0.0, -0.0);
  }
  node_vine_0_46.userData.sculptComponent = {"id": "vine_0", "name": "Trailing vine", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "sphere", "topologyClass": "continuous-sculpt", "topologyRationale": "foliage cascade", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab_0", "attachment": null, "dimensions": {"width": 0.45, "height": 0.9, "depth": 0.3, "units": "m", "confidence": 0.8}, "transform": {"position": [1.6, 0.3999999999999999, 0.32], "rotation": [-0.0, 0.0, -0.0], "scale": [0.45, 0.9, 0.3]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "vine_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "leaf"}}, "material": "leaf", "materialLayers": ["leaf"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "f-vine_0", "kind": "contour", "description": "trailing vine outline"}], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.005, "normalPattern": "woven canvas weave", "displacementPattern": "", "occlusionPattern": "fold occlusion", "edgeWearPattern": "frayed hem", "notes": "fabric surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(79, 154, 58, 1.0)", "secondaryAlbedo": "rgba(79, 154, 58, 1.0)", "materialClass": "fabric", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_vine_0_46.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "vine_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "leaf"}};
  (nodes["slab_0"] ?? root).add(node_vine_0_46);
  nodes["vine_0"] = node_vine_0_46;
  const mesh_vine_0_46Geometry = endpoint_vine_0_46
    ? new THREE.CylinderGeometry(endpoint_vine_0_46.endRadius, endpoint_vine_0_46.baseRadius, endpoint_vine_0_46.length, 16, 6)
    : new THREE.SphereGeometry(0.5, 32, 20);
  if (!endpoint_vine_0_46) {
    mesh_vine_0_46Geometry.scale(0.45, 0.9, 0.3);
  }
  const mesh_vine_0_46 = new THREE.Mesh(
    mesh_vine_0_46Geometry,
    materialMap["leaf"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_vine_0_46.name = "Trailing vine";
  if (endpoint_vine_0_46) {
    mesh_vine_0_46.position.copy(endpoint_vine_0_46.midpoint);
    mesh_vine_0_46.quaternion.copy(endpoint_vine_0_46.quaternion);
  }
  mesh_vine_0_46.castShadow = options.castShadow ?? true;
  mesh_vine_0_46.receiveShadow = options.receiveShadow ?? true;
  mesh_vine_0_46.userData.sculptComponent = {"id": "vine_0", "name": "Trailing vine", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "sphere", "topologyClass": "continuous-sculpt", "topologyRationale": "foliage cascade", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab_0", "attachment": null, "dimensions": {"width": 0.45, "height": 0.9, "depth": 0.3, "units": "m", "confidence": 0.8}, "transform": {"position": [1.6, 0.3999999999999999, 0.32], "rotation": [-0.0, 0.0, -0.0], "scale": [0.45, 0.9, 0.3]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "vine_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "leaf"}}, "material": "leaf", "materialLayers": ["leaf"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "f-vine_0", "kind": "contour", "description": "trailing vine outline"}], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.005, "normalPattern": "woven canvas weave", "displacementPattern": "", "occlusionPattern": "fold occlusion", "edgeWearPattern": "frayed hem", "notes": "fabric surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(79, 154, 58, 1.0)", "secondaryAlbedo": "rgba(79, 154, 58, 1.0)", "materialClass": "fabric", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_vine_0_46.add(mesh_vine_0_46);
  meshes["vine_0"] = mesh_vine_0_46;
  colliders["vine_0"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["vine_0"] ??= [];
  destructionGroups["vine_0"].push(node_vine_0_46);

  const endpoint_slab_1_47 = makeAttachmentEndpoint(null);
  const node_slab_1_47 = new THREE.Group();
  node_slab_1_47.name = "Balcony slab and belt__pivot";
  node_slab_1_47.scale.set(1, 1, 1);
  if (endpoint_slab_1_47) {
    node_slab_1_47.position.copy(endpoint_slab_1_47.start);
    node_slab_1_47.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_slab_1_47.position.set(0.0, -1.1499999999999995, 5.1);
    node_slab_1_47.rotation.set(-0.0, 0.0, -0.0);
  }
  node_slab_1_47.userData.sculptComponent = {"id": "slab_1", "name": "Balcony slab and belt", "level": "meso", "role": "body", "importance": 0.7, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shell", "attachment": null, "dimensions": {"width": 4.1, "height": 0.16, "depth": 0.75, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, -1.1499999999999995, 5.1], "rotation": [-0.0, 0.0, -0.0], "scale": [4.1, 0.16, 0.75]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "slab_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "trim"}}, "material": "trim", "materialLayers": ["trim"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(239, 226, 198, 1.0)", "secondaryAlbedo": "rgba(239, 226, 198, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_slab_1_47.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "slab_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "trim"}};
  (nodes["shell"] ?? root).add(node_slab_1_47);
  nodes["slab_1"] = node_slab_1_47;
  const mesh_slab_1_47Geometry = endpoint_slab_1_47
    ? new THREE.CylinderGeometry(endpoint_slab_1_47.endRadius, endpoint_slab_1_47.baseRadius, endpoint_slab_1_47.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_slab_1_47) {
    mesh_slab_1_47Geometry.scale(4.1, 0.16, 0.75);
  }
  const mesh_slab_1_47 = new THREE.Mesh(
    mesh_slab_1_47Geometry,
    materialMap["trim"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_slab_1_47.name = "Balcony slab and belt";
  if (endpoint_slab_1_47) {
    mesh_slab_1_47.position.copy(endpoint_slab_1_47.midpoint);
    mesh_slab_1_47.quaternion.copy(endpoint_slab_1_47.quaternion);
  }
  mesh_slab_1_47.castShadow = options.castShadow ?? true;
  mesh_slab_1_47.receiveShadow = options.receiveShadow ?? true;
  mesh_slab_1_47.userData.sculptComponent = {"id": "slab_1", "name": "Balcony slab and belt", "level": "meso", "role": "body", "importance": 0.7, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shell", "attachment": null, "dimensions": {"width": 4.1, "height": 0.16, "depth": 0.75, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, -1.1499999999999995, 5.1], "rotation": [-0.0, 0.0, -0.0], "scale": [4.1, 0.16, 0.75]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "slab_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "trim"}}, "material": "trim", "materialLayers": ["trim"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(239, 226, 198, 1.0)", "secondaryAlbedo": "rgba(239, 226, 198, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_slab_1_47.add(mesh_slab_1_47);
  meshes["slab_1"] = mesh_slab_1_47;
  colliders["slab_1"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["slab_1"] ??= [];
  destructionGroups["slab_1"].push(node_slab_1_47);

  const endpoint_facade_1_48 = makeAttachmentEndpoint(null);
  const node_facade_1_48 = new THREE.Group();
  node_facade_1_48.name = "Upper floor front wall__pivot";
  node_facade_1_48.scale.set(1, 1, 1);
  if (endpoint_facade_1_48) {
    node_facade_1_48.position.copy(endpoint_facade_1_48.start);
    node_facade_1_48.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_facade_1_48.position.set(0.0, -0.049999999999998934, 4.7);
    node_facade_1_48.rotation.set(-0.0, 0.0, -0.0);
  }
  node_facade_1_48.userData.sculptComponent = {"id": "facade_1", "name": "Upper floor front wall", "level": "macro", "role": "body", "importance": 0.8, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shell", "attachment": null, "dimensions": {"width": 3.5, "height": 2.2, "depth": 0.1, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, -0.049999999999998934, 4.7], "rotation": [-0.0, 0.0, -0.0], "scale": [3.5, 2.2, 0.1]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "facade_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wall"}}, "material": "wall", "materialLayers": ["wall"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(232, 180, 64, 1.0)", "secondaryAlbedo": "rgba(217, 162, 50, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_facade_1_48.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "facade_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wall"}};
  (nodes["shell"] ?? root).add(node_facade_1_48);
  nodes["facade_1"] = node_facade_1_48;
  const mesh_facade_1_48Geometry = endpoint_facade_1_48
    ? new THREE.CylinderGeometry(endpoint_facade_1_48.endRadius, endpoint_facade_1_48.baseRadius, endpoint_facade_1_48.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_facade_1_48) {
    mesh_facade_1_48Geometry.scale(3.5, 2.2, 0.1);
  }
  const mesh_facade_1_48 = new THREE.Mesh(
    mesh_facade_1_48Geometry,
    materialMap["wall"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_facade_1_48.name = "Upper floor front wall";
  if (endpoint_facade_1_48) {
    mesh_facade_1_48.position.copy(endpoint_facade_1_48.midpoint);
    mesh_facade_1_48.quaternion.copy(endpoint_facade_1_48.quaternion);
  }
  mesh_facade_1_48.castShadow = options.castShadow ?? true;
  mesh_facade_1_48.receiveShadow = options.receiveShadow ?? true;
  mesh_facade_1_48.userData.sculptComponent = {"id": "facade_1", "name": "Upper floor front wall", "level": "macro", "role": "body", "importance": 0.8, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shell", "attachment": null, "dimensions": {"width": 3.5, "height": 2.2, "depth": 0.1, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, -0.049999999999998934, 4.7], "rotation": [-0.0, 0.0, -0.0], "scale": [3.5, 2.2, 0.1]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "facade_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wall"}}, "material": "wall", "materialLayers": ["wall"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(232, 180, 64, 1.0)", "secondaryAlbedo": "rgba(217, 162, 50, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_facade_1_48.add(mesh_facade_1_48);
  meshes["facade_1"] = mesh_facade_1_48;
  colliders["facade_1"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["facade_1"] ??= [];
  destructionGroups["facade_1"].push(node_facade_1_48);

  const endpoint_door_1_49 = makeAttachmentEndpoint(null);
  const node_door_1_49 = new THREE.Group();
  node_door_1_49.name = "Double wooden door__pivot";
  node_door_1_49.scale.set(1, 1, 1);
  if (endpoint_door_1_49) {
    node_door_1_49.position.copy(endpoint_door_1_49.start);
    node_door_1_49.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_door_1_49.position.set(0.0, -0.14999999999999947, 4.76);
    node_door_1_49.rotation.set(-0.0, 0.0, -0.0);
  }
  node_door_1_49.userData.sculptComponent = {"id": "door_1", "name": "Double wooden door", "level": "meso", "role": "body", "importance": 0.8, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shell", "attachment": null, "dimensions": {"width": 1.0, "height": 1.8, "depth": 0.05, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, -0.14999999999999947, 4.76], "rotation": [-0.0, 0.0, -0.0], "scale": [1.0, 1.8, 0.05]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "door_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "door"}}, "material": "door", "materialLayers": ["door"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(122, 68, 40, 1.0)", "secondaryAlbedo": "rgba(122, 68, 40, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_door_1_49.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "door_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "door"}};
  (nodes["shell"] ?? root).add(node_door_1_49);
  nodes["door_1"] = node_door_1_49;
  const mesh_door_1_49Geometry = endpoint_door_1_49
    ? new THREE.CylinderGeometry(endpoint_door_1_49.endRadius, endpoint_door_1_49.baseRadius, endpoint_door_1_49.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_door_1_49) {
    mesh_door_1_49Geometry.scale(1.0, 1.8, 0.05);
  }
  const mesh_door_1_49 = new THREE.Mesh(
    mesh_door_1_49Geometry,
    materialMap["door"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_door_1_49.name = "Double wooden door";
  if (endpoint_door_1_49) {
    mesh_door_1_49.position.copy(endpoint_door_1_49.midpoint);
    mesh_door_1_49.quaternion.copy(endpoint_door_1_49.quaternion);
  }
  mesh_door_1_49.castShadow = options.castShadow ?? true;
  mesh_door_1_49.receiveShadow = options.receiveShadow ?? true;
  mesh_door_1_49.userData.sculptComponent = {"id": "door_1", "name": "Double wooden door", "level": "meso", "role": "body", "importance": 0.8, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shell", "attachment": null, "dimensions": {"width": 1.0, "height": 1.8, "depth": 0.05, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, -0.14999999999999947, 4.76], "rotation": [-0.0, 0.0, -0.0], "scale": [1.0, 1.8, 0.05]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "door_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "door"}}, "material": "door", "materialLayers": ["door"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(122, 68, 40, 1.0)", "secondaryAlbedo": "rgba(122, 68, 40, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_door_1_49.add(mesh_door_1_49);
  meshes["door_1"] = mesh_door_1_49;
  colliders["door_1"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["door_1"] ??= [];
  destructionGroups["door_1"].push(node_door_1_49);

  const endpoint_shutter_1_0_50 = makeAttachmentEndpoint(null);
  const node_shutter_1_0_50 = new THREE.Group();
  node_shutter_1_0_50.name = "Open green louvred shutter__pivot";
  node_shutter_1_0_50.scale.set(1, 1, 1);
  if (endpoint_shutter_1_0_50) {
    node_shutter_1_0_50.position.copy(endpoint_shutter_1_0_50.start);
    node_shutter_1_0_50.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_shutter_1_0_50.position.set(-0.85, -0.14999999999999947, 4.8);
    node_shutter_1_0_50.rotation.set(-0.0, 0.0, -0.0);
  }
  node_shutter_1_0_50.userData.sculptComponent = {"id": "shutter_1_0", "name": "Open green louvred shutter", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shell", "attachment": null, "dimensions": {"width": 0.5, "height": 1.8, "depth": 0.05, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.85, -0.14999999999999947, 4.8], "rotation": [-0.0, 0.0, -0.0], "scale": [0.5, 1.8, 0.05]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "shutter_1_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "shutter"}}, "material": "shutter", "materialLayers": ["shutter"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "louvre-1-0", "kind": "ridge", "description": "horizontal louvres"}], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(47, 91, 58, 1.0)", "secondaryAlbedo": "rgba(47, 91, 58, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_shutter_1_0_50.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "shutter_1_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "shutter"}};
  (nodes["shell"] ?? root).add(node_shutter_1_0_50);
  nodes["shutter_1_0"] = node_shutter_1_0_50;
  const mesh_shutter_1_0_50Geometry = endpoint_shutter_1_0_50
    ? new THREE.CylinderGeometry(endpoint_shutter_1_0_50.endRadius, endpoint_shutter_1_0_50.baseRadius, endpoint_shutter_1_0_50.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_shutter_1_0_50) {
    mesh_shutter_1_0_50Geometry.scale(0.5, 1.8, 0.05);
  }
  const mesh_shutter_1_0_50 = new THREE.Mesh(
    mesh_shutter_1_0_50Geometry,
    materialMap["shutter"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_shutter_1_0_50.name = "Open green louvred shutter";
  if (endpoint_shutter_1_0_50) {
    mesh_shutter_1_0_50.position.copy(endpoint_shutter_1_0_50.midpoint);
    mesh_shutter_1_0_50.quaternion.copy(endpoint_shutter_1_0_50.quaternion);
  }
  mesh_shutter_1_0_50.castShadow = options.castShadow ?? true;
  mesh_shutter_1_0_50.receiveShadow = options.receiveShadow ?? true;
  mesh_shutter_1_0_50.userData.sculptComponent = {"id": "shutter_1_0", "name": "Open green louvred shutter", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shell", "attachment": null, "dimensions": {"width": 0.5, "height": 1.8, "depth": 0.05, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.85, -0.14999999999999947, 4.8], "rotation": [-0.0, 0.0, -0.0], "scale": [0.5, 1.8, 0.05]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "shutter_1_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "shutter"}}, "material": "shutter", "materialLayers": ["shutter"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "louvre-1-0", "kind": "ridge", "description": "horizontal louvres"}], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(47, 91, 58, 1.0)", "secondaryAlbedo": "rgba(47, 91, 58, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_shutter_1_0_50.add(mesh_shutter_1_0_50);
  meshes["shutter_1_0"] = mesh_shutter_1_0_50;
  colliders["shutter_1_0"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["shutter_1_0"] ??= [];
  destructionGroups["shutter_1_0"].push(node_shutter_1_0_50);

  const endpoint_shutter_1_1_51 = makeAttachmentEndpoint(null);
  const node_shutter_1_1_51 = new THREE.Group();
  node_shutter_1_1_51.name = "Open green louvred shutter__pivot";
  node_shutter_1_1_51.scale.set(1, 1, 1);
  if (endpoint_shutter_1_1_51) {
    node_shutter_1_1_51.position.copy(endpoint_shutter_1_1_51.start);
    node_shutter_1_1_51.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_shutter_1_1_51.position.set(0.85, -0.14999999999999947, 4.8);
    node_shutter_1_1_51.rotation.set(-0.0, 0.0, -0.0);
  }
  node_shutter_1_1_51.userData.sculptComponent = {"id": "shutter_1_1", "name": "Open green louvred shutter", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shell", "attachment": null, "dimensions": {"width": 0.5, "height": 1.8, "depth": 0.05, "units": "m", "confidence": 0.8}, "transform": {"position": [0.85, -0.14999999999999947, 4.8], "rotation": [-0.0, 0.0, -0.0], "scale": [0.5, 1.8, 0.05]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "shutter_1_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "shutter"}}, "material": "shutter", "materialLayers": ["shutter"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "louvre-1-1", "kind": "ridge", "description": "horizontal louvres"}], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(47, 91, 58, 1.0)", "secondaryAlbedo": "rgba(47, 91, 58, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_shutter_1_1_51.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "shutter_1_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "shutter"}};
  (nodes["shell"] ?? root).add(node_shutter_1_1_51);
  nodes["shutter_1_1"] = node_shutter_1_1_51;
  const mesh_shutter_1_1_51Geometry = endpoint_shutter_1_1_51
    ? new THREE.CylinderGeometry(endpoint_shutter_1_1_51.endRadius, endpoint_shutter_1_1_51.baseRadius, endpoint_shutter_1_1_51.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_shutter_1_1_51) {
    mesh_shutter_1_1_51Geometry.scale(0.5, 1.8, 0.05);
  }
  const mesh_shutter_1_1_51 = new THREE.Mesh(
    mesh_shutter_1_1_51Geometry,
    materialMap["shutter"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_shutter_1_1_51.name = "Open green louvred shutter";
  if (endpoint_shutter_1_1_51) {
    mesh_shutter_1_1_51.position.copy(endpoint_shutter_1_1_51.midpoint);
    mesh_shutter_1_1_51.quaternion.copy(endpoint_shutter_1_1_51.quaternion);
  }
  mesh_shutter_1_1_51.castShadow = options.castShadow ?? true;
  mesh_shutter_1_1_51.receiveShadow = options.receiveShadow ?? true;
  mesh_shutter_1_1_51.userData.sculptComponent = {"id": "shutter_1_1", "name": "Open green louvred shutter", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shell", "attachment": null, "dimensions": {"width": 0.5, "height": 1.8, "depth": 0.05, "units": "m", "confidence": 0.8}, "transform": {"position": [0.85, -0.14999999999999947, 4.8], "rotation": [-0.0, 0.0, -0.0], "scale": [0.5, 1.8, 0.05]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "shutter_1_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "shutter"}}, "material": "shutter", "materialLayers": ["shutter"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "louvre-1-1", "kind": "ridge", "description": "horizontal louvres"}], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(47, 91, 58, 1.0)", "secondaryAlbedo": "rgba(47, 91, 58, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_shutter_1_1_51.add(mesh_shutter_1_1_51);
  meshes["shutter_1_1"] = mesh_shutter_1_1_51;
  colliders["shutter_1_1"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["shutter_1_1"] ??= [];
  destructionGroups["shutter_1_1"].push(node_shutter_1_1_51);

  const endpoint_rail_1_52 = makeAttachmentEndpoint(null);
  const node_rail_1_52 = new THREE.Group();
  node_rail_1_52.name = "Balustrade top rail__pivot";
  node_rail_1_52.scale.set(1, 1, 1);
  if (endpoint_rail_1_52) {
    node_rail_1_52.position.copy(endpoint_rail_1_52.start);
    node_rail_1_52.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_rail_1_52.position.set(0.0, 0.9500000000000002, 0.3);
    node_rail_1_52.rotation.set(-0.0, 0.0, -0.0);
  }
  node_rail_1_52.userData.sculptComponent = {"id": "rail_1", "name": "Balustrade top rail", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab_1", "attachment": null, "dimensions": {"width": 3.7, "height": 0.08, "depth": 0.12, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, 0.9500000000000002, 0.3], "rotation": [-0.0, 0.0, -0.0], "scale": [3.7, 0.08, 0.12]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "rail_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "trim"}}, "material": "trim", "materialLayers": ["trim"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(239, 226, 198, 1.0)", "secondaryAlbedo": "rgba(239, 226, 198, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_rail_1_52.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "rail_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "trim"}};
  (nodes["slab_1"] ?? root).add(node_rail_1_52);
  nodes["rail_1"] = node_rail_1_52;
  const mesh_rail_1_52Geometry = endpoint_rail_1_52
    ? new THREE.CylinderGeometry(endpoint_rail_1_52.endRadius, endpoint_rail_1_52.baseRadius, endpoint_rail_1_52.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_rail_1_52) {
    mesh_rail_1_52Geometry.scale(3.7, 0.08, 0.12);
  }
  const mesh_rail_1_52 = new THREE.Mesh(
    mesh_rail_1_52Geometry,
    materialMap["trim"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_rail_1_52.name = "Balustrade top rail";
  if (endpoint_rail_1_52) {
    mesh_rail_1_52.position.copy(endpoint_rail_1_52.midpoint);
    mesh_rail_1_52.quaternion.copy(endpoint_rail_1_52.quaternion);
  }
  mesh_rail_1_52.castShadow = options.castShadow ?? true;
  mesh_rail_1_52.receiveShadow = options.receiveShadow ?? true;
  mesh_rail_1_52.userData.sculptComponent = {"id": "rail_1", "name": "Balustrade top rail", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab_1", "attachment": null, "dimensions": {"width": 3.7, "height": 0.08, "depth": 0.12, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, 0.9500000000000002, 0.3], "rotation": [-0.0, 0.0, -0.0], "scale": [3.7, 0.08, 0.12]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "rail_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "trim"}}, "material": "trim", "materialLayers": ["trim"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(239, 226, 198, 1.0)", "secondaryAlbedo": "rgba(239, 226, 198, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_rail_1_52.add(mesh_rail_1_52);
  meshes["rail_1"] = mesh_rail_1_52;
  colliders["rail_1"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["rail_1"] ??= [];
  destructionGroups["rail_1"].push(node_rail_1_52);

  const attachment_baluster_1_0_53 = {"parentId": "slab_1", "parentSocket": "slab_1-surface", "localStart": [-1.6, 0.09999999999999998, 0.3], "localEnd": [-1.6, 0.9, 0.3], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.045, "endRadius": 0.045, "evidenceRefs": ["full-object"]};
  const endpoint_baluster_1_0_53 = makeAttachmentEndpoint(attachment_baluster_1_0_53);
  const node_baluster_1_0_53 = new THREE.Group();
  node_baluster_1_0_53.name = "Turned baluster__pivot";
  node_baluster_1_0_53.scale.set(1, 1, 1);
  if (endpoint_baluster_1_0_53) {
    node_baluster_1_0_53.position.copy(endpoint_baluster_1_0_53.start);
    node_baluster_1_0_53.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_baluster_1_0_53.position.set(-1.6, 0.5, 0.3);
    node_baluster_1_0_53.rotation.set(0.0, 0.0, 0.0);
  }
  node_baluster_1_0_53.userData.sculptComponent = {"id": "baluster_1_0", "name": "Turned baluster", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab_1", "attachment": {"parentId": "slab_1", "parentSocket": "slab_1-surface", "localStart": [-1.6, 0.09999999999999998, 0.3], "localEnd": [-1.6, 0.9, 0.3], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.045, "endRadius": 0.045, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.09, "height": 0.8, "depth": 0.09, "units": "m", "confidence": 0.8}, "transform": {"position": [-1.6, 0.5, 0.3], "rotation": [0, 0, 0], "scale": [0.09, 0.8, 0.09]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "baluster_1_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "trim"}}, "material": "trim", "materialLayers": ["trim"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(239, 226, 198, 1.0)", "secondaryAlbedo": "rgba(239, 226, 198, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_baluster_1_0_53.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "baluster_1_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "trim"}};
  (nodes["slab_1"] ?? root).add(node_baluster_1_0_53);
  nodes["baluster_1_0"] = node_baluster_1_0_53;
  const mesh_baluster_1_0_53Geometry = endpoint_baluster_1_0_53
    ? new THREE.CylinderGeometry(endpoint_baluster_1_0_53.endRadius, endpoint_baluster_1_0_53.baseRadius, endpoint_baluster_1_0_53.length, 16, 6)
    : new THREE.CylinderGeometry(0.5, 0.5, 1, 24, 8);
  if (!endpoint_baluster_1_0_53) {
    mesh_baluster_1_0_53Geometry.scale(0.09, 0.8, 0.09);
  }
  const mesh_baluster_1_0_53 = new THREE.Mesh(
    mesh_baluster_1_0_53Geometry,
    materialMap["trim"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_baluster_1_0_53.name = "Turned baluster";
  if (endpoint_baluster_1_0_53) {
    mesh_baluster_1_0_53.position.copy(endpoint_baluster_1_0_53.midpoint);
    mesh_baluster_1_0_53.quaternion.copy(endpoint_baluster_1_0_53.quaternion);
  }
  mesh_baluster_1_0_53.castShadow = options.castShadow ?? true;
  mesh_baluster_1_0_53.receiveShadow = options.receiveShadow ?? true;
  mesh_baluster_1_0_53.userData.sculptComponent = {"id": "baluster_1_0", "name": "Turned baluster", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab_1", "attachment": {"parentId": "slab_1", "parentSocket": "slab_1-surface", "localStart": [-1.6, 0.09999999999999998, 0.3], "localEnd": [-1.6, 0.9, 0.3], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.045, "endRadius": 0.045, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.09, "height": 0.8, "depth": 0.09, "units": "m", "confidence": 0.8}, "transform": {"position": [-1.6, 0.5, 0.3], "rotation": [0, 0, 0], "scale": [0.09, 0.8, 0.09]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "baluster_1_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "trim"}}, "material": "trim", "materialLayers": ["trim"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(239, 226, 198, 1.0)", "secondaryAlbedo": "rgba(239, 226, 198, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_baluster_1_0_53.add(mesh_baluster_1_0_53);
  meshes["baluster_1_0"] = mesh_baluster_1_0_53;
  colliders["baluster_1_0"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["baluster_1_0"] ??= [];
  destructionGroups["baluster_1_0"].push(node_baluster_1_0_53);

  const attachment_baluster_1_1_54 = {"parentId": "slab_1", "parentSocket": "slab_1-surface", "localStart": [-1.28, 0.09999999999999998, 0.3], "localEnd": [-1.28, 0.9, 0.3], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.045, "endRadius": 0.045, "evidenceRefs": ["full-object"]};
  const endpoint_baluster_1_1_54 = makeAttachmentEndpoint(attachment_baluster_1_1_54);
  const node_baluster_1_1_54 = new THREE.Group();
  node_baluster_1_1_54.name = "Turned baluster__pivot";
  node_baluster_1_1_54.scale.set(1, 1, 1);
  if (endpoint_baluster_1_1_54) {
    node_baluster_1_1_54.position.copy(endpoint_baluster_1_1_54.start);
    node_baluster_1_1_54.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_baluster_1_1_54.position.set(-1.28, 0.5, 0.3);
    node_baluster_1_1_54.rotation.set(0.0, 0.0, 0.0);
  }
  node_baluster_1_1_54.userData.sculptComponent = {"id": "baluster_1_1", "name": "Turned baluster", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab_1", "attachment": {"parentId": "slab_1", "parentSocket": "slab_1-surface", "localStart": [-1.28, 0.09999999999999998, 0.3], "localEnd": [-1.28, 0.9, 0.3], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.045, "endRadius": 0.045, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.09, "height": 0.8, "depth": 0.09, "units": "m", "confidence": 0.8}, "transform": {"position": [-1.28, 0.5, 0.3], "rotation": [0, 0, 0], "scale": [0.09, 0.8, 0.09]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "baluster_1_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "trim"}}, "material": "trim", "materialLayers": ["trim"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(239, 226, 198, 1.0)", "secondaryAlbedo": "rgba(239, 226, 198, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_baluster_1_1_54.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "baluster_1_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "trim"}};
  (nodes["slab_1"] ?? root).add(node_baluster_1_1_54);
  nodes["baluster_1_1"] = node_baluster_1_1_54;
  const mesh_baluster_1_1_54Geometry = endpoint_baluster_1_1_54
    ? new THREE.CylinderGeometry(endpoint_baluster_1_1_54.endRadius, endpoint_baluster_1_1_54.baseRadius, endpoint_baluster_1_1_54.length, 16, 6)
    : new THREE.CylinderGeometry(0.5, 0.5, 1, 24, 8);
  if (!endpoint_baluster_1_1_54) {
    mesh_baluster_1_1_54Geometry.scale(0.09, 0.8, 0.09);
  }
  const mesh_baluster_1_1_54 = new THREE.Mesh(
    mesh_baluster_1_1_54Geometry,
    materialMap["trim"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_baluster_1_1_54.name = "Turned baluster";
  if (endpoint_baluster_1_1_54) {
    mesh_baluster_1_1_54.position.copy(endpoint_baluster_1_1_54.midpoint);
    mesh_baluster_1_1_54.quaternion.copy(endpoint_baluster_1_1_54.quaternion);
  }
  mesh_baluster_1_1_54.castShadow = options.castShadow ?? true;
  mesh_baluster_1_1_54.receiveShadow = options.receiveShadow ?? true;
  mesh_baluster_1_1_54.userData.sculptComponent = {"id": "baluster_1_1", "name": "Turned baluster", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab_1", "attachment": {"parentId": "slab_1", "parentSocket": "slab_1-surface", "localStart": [-1.28, 0.09999999999999998, 0.3], "localEnd": [-1.28, 0.9, 0.3], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.045, "endRadius": 0.045, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.09, "height": 0.8, "depth": 0.09, "units": "m", "confidence": 0.8}, "transform": {"position": [-1.28, 0.5, 0.3], "rotation": [0, 0, 0], "scale": [0.09, 0.8, 0.09]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "baluster_1_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "trim"}}, "material": "trim", "materialLayers": ["trim"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(239, 226, 198, 1.0)", "secondaryAlbedo": "rgba(239, 226, 198, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_baluster_1_1_54.add(mesh_baluster_1_1_54);
  meshes["baluster_1_1"] = mesh_baluster_1_1_54;
  colliders["baluster_1_1"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["baluster_1_1"] ??= [];
  destructionGroups["baluster_1_1"].push(node_baluster_1_1_54);

  const attachment_baluster_1_2_55 = {"parentId": "slab_1", "parentSocket": "slab_1-surface", "localStart": [-0.9600000000000001, 0.09999999999999998, 0.3], "localEnd": [-0.9600000000000001, 0.9, 0.3], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.045, "endRadius": 0.045, "evidenceRefs": ["full-object"]};
  const endpoint_baluster_1_2_55 = makeAttachmentEndpoint(attachment_baluster_1_2_55);
  const node_baluster_1_2_55 = new THREE.Group();
  node_baluster_1_2_55.name = "Turned baluster__pivot";
  node_baluster_1_2_55.scale.set(1, 1, 1);
  if (endpoint_baluster_1_2_55) {
    node_baluster_1_2_55.position.copy(endpoint_baluster_1_2_55.start);
    node_baluster_1_2_55.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_baluster_1_2_55.position.set(-0.9600000000000001, 0.5, 0.3);
    node_baluster_1_2_55.rotation.set(0.0, 0.0, 0.0);
  }
  node_baluster_1_2_55.userData.sculptComponent = {"id": "baluster_1_2", "name": "Turned baluster", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab_1", "attachment": {"parentId": "slab_1", "parentSocket": "slab_1-surface", "localStart": [-0.9600000000000001, 0.09999999999999998, 0.3], "localEnd": [-0.9600000000000001, 0.9, 0.3], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.045, "endRadius": 0.045, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.09, "height": 0.8, "depth": 0.09, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.9600000000000001, 0.5, 0.3], "rotation": [0, 0, 0], "scale": [0.09, 0.8, 0.09]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "baluster_1_2", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "trim"}}, "material": "trim", "materialLayers": ["trim"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(239, 226, 198, 1.0)", "secondaryAlbedo": "rgba(239, 226, 198, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_baluster_1_2_55.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "baluster_1_2", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "trim"}};
  (nodes["slab_1"] ?? root).add(node_baluster_1_2_55);
  nodes["baluster_1_2"] = node_baluster_1_2_55;
  const mesh_baluster_1_2_55Geometry = endpoint_baluster_1_2_55
    ? new THREE.CylinderGeometry(endpoint_baluster_1_2_55.endRadius, endpoint_baluster_1_2_55.baseRadius, endpoint_baluster_1_2_55.length, 16, 6)
    : new THREE.CylinderGeometry(0.5, 0.5, 1, 24, 8);
  if (!endpoint_baluster_1_2_55) {
    mesh_baluster_1_2_55Geometry.scale(0.09, 0.8, 0.09);
  }
  const mesh_baluster_1_2_55 = new THREE.Mesh(
    mesh_baluster_1_2_55Geometry,
    materialMap["trim"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_baluster_1_2_55.name = "Turned baluster";
  if (endpoint_baluster_1_2_55) {
    mesh_baluster_1_2_55.position.copy(endpoint_baluster_1_2_55.midpoint);
    mesh_baluster_1_2_55.quaternion.copy(endpoint_baluster_1_2_55.quaternion);
  }
  mesh_baluster_1_2_55.castShadow = options.castShadow ?? true;
  mesh_baluster_1_2_55.receiveShadow = options.receiveShadow ?? true;
  mesh_baluster_1_2_55.userData.sculptComponent = {"id": "baluster_1_2", "name": "Turned baluster", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab_1", "attachment": {"parentId": "slab_1", "parentSocket": "slab_1-surface", "localStart": [-0.9600000000000001, 0.09999999999999998, 0.3], "localEnd": [-0.9600000000000001, 0.9, 0.3], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.045, "endRadius": 0.045, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.09, "height": 0.8, "depth": 0.09, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.9600000000000001, 0.5, 0.3], "rotation": [0, 0, 0], "scale": [0.09, 0.8, 0.09]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "baluster_1_2", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "trim"}}, "material": "trim", "materialLayers": ["trim"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(239, 226, 198, 1.0)", "secondaryAlbedo": "rgba(239, 226, 198, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_baluster_1_2_55.add(mesh_baluster_1_2_55);
  meshes["baluster_1_2"] = mesh_baluster_1_2_55;
  colliders["baluster_1_2"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["baluster_1_2"] ??= [];
  destructionGroups["baluster_1_2"].push(node_baluster_1_2_55);

  const attachment_baluster_1_3_56 = {"parentId": "slab_1", "parentSocket": "slab_1-surface", "localStart": [-0.6400000000000001, 0.09999999999999998, 0.3], "localEnd": [-0.6400000000000001, 0.9, 0.3], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.045, "endRadius": 0.045, "evidenceRefs": ["full-object"]};
  const endpoint_baluster_1_3_56 = makeAttachmentEndpoint(attachment_baluster_1_3_56);
  const node_baluster_1_3_56 = new THREE.Group();
  node_baluster_1_3_56.name = "Turned baluster__pivot";
  node_baluster_1_3_56.scale.set(1, 1, 1);
  if (endpoint_baluster_1_3_56) {
    node_baluster_1_3_56.position.copy(endpoint_baluster_1_3_56.start);
    node_baluster_1_3_56.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_baluster_1_3_56.position.set(-0.6400000000000001, 0.5, 0.3);
    node_baluster_1_3_56.rotation.set(0.0, 0.0, 0.0);
  }
  node_baluster_1_3_56.userData.sculptComponent = {"id": "baluster_1_3", "name": "Turned baluster", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab_1", "attachment": {"parentId": "slab_1", "parentSocket": "slab_1-surface", "localStart": [-0.6400000000000001, 0.09999999999999998, 0.3], "localEnd": [-0.6400000000000001, 0.9, 0.3], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.045, "endRadius": 0.045, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.09, "height": 0.8, "depth": 0.09, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.6400000000000001, 0.5, 0.3], "rotation": [0, 0, 0], "scale": [0.09, 0.8, 0.09]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "baluster_1_3", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "trim"}}, "material": "trim", "materialLayers": ["trim"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(239, 226, 198, 1.0)", "secondaryAlbedo": "rgba(239, 226, 198, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_baluster_1_3_56.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "baluster_1_3", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "trim"}};
  (nodes["slab_1"] ?? root).add(node_baluster_1_3_56);
  nodes["baluster_1_3"] = node_baluster_1_3_56;
  const mesh_baluster_1_3_56Geometry = endpoint_baluster_1_3_56
    ? new THREE.CylinderGeometry(endpoint_baluster_1_3_56.endRadius, endpoint_baluster_1_3_56.baseRadius, endpoint_baluster_1_3_56.length, 16, 6)
    : new THREE.CylinderGeometry(0.5, 0.5, 1, 24, 8);
  if (!endpoint_baluster_1_3_56) {
    mesh_baluster_1_3_56Geometry.scale(0.09, 0.8, 0.09);
  }
  const mesh_baluster_1_3_56 = new THREE.Mesh(
    mesh_baluster_1_3_56Geometry,
    materialMap["trim"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_baluster_1_3_56.name = "Turned baluster";
  if (endpoint_baluster_1_3_56) {
    mesh_baluster_1_3_56.position.copy(endpoint_baluster_1_3_56.midpoint);
    mesh_baluster_1_3_56.quaternion.copy(endpoint_baluster_1_3_56.quaternion);
  }
  mesh_baluster_1_3_56.castShadow = options.castShadow ?? true;
  mesh_baluster_1_3_56.receiveShadow = options.receiveShadow ?? true;
  mesh_baluster_1_3_56.userData.sculptComponent = {"id": "baluster_1_3", "name": "Turned baluster", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab_1", "attachment": {"parentId": "slab_1", "parentSocket": "slab_1-surface", "localStart": [-0.6400000000000001, 0.09999999999999998, 0.3], "localEnd": [-0.6400000000000001, 0.9, 0.3], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.045, "endRadius": 0.045, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.09, "height": 0.8, "depth": 0.09, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.6400000000000001, 0.5, 0.3], "rotation": [0, 0, 0], "scale": [0.09, 0.8, 0.09]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "baluster_1_3", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "trim"}}, "material": "trim", "materialLayers": ["trim"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(239, 226, 198, 1.0)", "secondaryAlbedo": "rgba(239, 226, 198, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_baluster_1_3_56.add(mesh_baluster_1_3_56);
  meshes["baluster_1_3"] = mesh_baluster_1_3_56;
  colliders["baluster_1_3"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["baluster_1_3"] ??= [];
  destructionGroups["baluster_1_3"].push(node_baluster_1_3_56);

  const attachment_baluster_1_4_57 = {"parentId": "slab_1", "parentSocket": "slab_1-surface", "localStart": [-0.32000000000000006, 0.09999999999999998, 0.3], "localEnd": [-0.32000000000000006, 0.9, 0.3], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.045, "endRadius": 0.045, "evidenceRefs": ["full-object"]};
  const endpoint_baluster_1_4_57 = makeAttachmentEndpoint(attachment_baluster_1_4_57);
  const node_baluster_1_4_57 = new THREE.Group();
  node_baluster_1_4_57.name = "Turned baluster__pivot";
  node_baluster_1_4_57.scale.set(1, 1, 1);
  if (endpoint_baluster_1_4_57) {
    node_baluster_1_4_57.position.copy(endpoint_baluster_1_4_57.start);
    node_baluster_1_4_57.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_baluster_1_4_57.position.set(-0.32000000000000006, 0.5, 0.3);
    node_baluster_1_4_57.rotation.set(0.0, 0.0, 0.0);
  }
  node_baluster_1_4_57.userData.sculptComponent = {"id": "baluster_1_4", "name": "Turned baluster", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab_1", "attachment": {"parentId": "slab_1", "parentSocket": "slab_1-surface", "localStart": [-0.32000000000000006, 0.09999999999999998, 0.3], "localEnd": [-0.32000000000000006, 0.9, 0.3], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.045, "endRadius": 0.045, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.09, "height": 0.8, "depth": 0.09, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.32000000000000006, 0.5, 0.3], "rotation": [0, 0, 0], "scale": [0.09, 0.8, 0.09]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "baluster_1_4", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "trim"}}, "material": "trim", "materialLayers": ["trim"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(239, 226, 198, 1.0)", "secondaryAlbedo": "rgba(239, 226, 198, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_baluster_1_4_57.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "baluster_1_4", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "trim"}};
  (nodes["slab_1"] ?? root).add(node_baluster_1_4_57);
  nodes["baluster_1_4"] = node_baluster_1_4_57;
  const mesh_baluster_1_4_57Geometry = endpoint_baluster_1_4_57
    ? new THREE.CylinderGeometry(endpoint_baluster_1_4_57.endRadius, endpoint_baluster_1_4_57.baseRadius, endpoint_baluster_1_4_57.length, 16, 6)
    : new THREE.CylinderGeometry(0.5, 0.5, 1, 24, 8);
  if (!endpoint_baluster_1_4_57) {
    mesh_baluster_1_4_57Geometry.scale(0.09, 0.8, 0.09);
  }
  const mesh_baluster_1_4_57 = new THREE.Mesh(
    mesh_baluster_1_4_57Geometry,
    materialMap["trim"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_baluster_1_4_57.name = "Turned baluster";
  if (endpoint_baluster_1_4_57) {
    mesh_baluster_1_4_57.position.copy(endpoint_baluster_1_4_57.midpoint);
    mesh_baluster_1_4_57.quaternion.copy(endpoint_baluster_1_4_57.quaternion);
  }
  mesh_baluster_1_4_57.castShadow = options.castShadow ?? true;
  mesh_baluster_1_4_57.receiveShadow = options.receiveShadow ?? true;
  mesh_baluster_1_4_57.userData.sculptComponent = {"id": "baluster_1_4", "name": "Turned baluster", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab_1", "attachment": {"parentId": "slab_1", "parentSocket": "slab_1-surface", "localStart": [-0.32000000000000006, 0.09999999999999998, 0.3], "localEnd": [-0.32000000000000006, 0.9, 0.3], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.045, "endRadius": 0.045, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.09, "height": 0.8, "depth": 0.09, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.32000000000000006, 0.5, 0.3], "rotation": [0, 0, 0], "scale": [0.09, 0.8, 0.09]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "baluster_1_4", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "trim"}}, "material": "trim", "materialLayers": ["trim"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(239, 226, 198, 1.0)", "secondaryAlbedo": "rgba(239, 226, 198, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_baluster_1_4_57.add(mesh_baluster_1_4_57);
  meshes["baluster_1_4"] = mesh_baluster_1_4_57;
  colliders["baluster_1_4"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["baluster_1_4"] ??= [];
  destructionGroups["baluster_1_4"].push(node_baluster_1_4_57);

  const attachment_baluster_1_5_58 = {"parentId": "slab_1", "parentSocket": "slab_1-surface", "localStart": [0.0, 0.09999999999999998, 0.3], "localEnd": [0.0, 0.9, 0.3], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.045, "endRadius": 0.045, "evidenceRefs": ["full-object"]};
  const endpoint_baluster_1_5_58 = makeAttachmentEndpoint(attachment_baluster_1_5_58);
  const node_baluster_1_5_58 = new THREE.Group();
  node_baluster_1_5_58.name = "Turned baluster__pivot";
  node_baluster_1_5_58.scale.set(1, 1, 1);
  if (endpoint_baluster_1_5_58) {
    node_baluster_1_5_58.position.copy(endpoint_baluster_1_5_58.start);
    node_baluster_1_5_58.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_baluster_1_5_58.position.set(0.0, 0.5, 0.3);
    node_baluster_1_5_58.rotation.set(0.0, 0.0, 0.0);
  }
  node_baluster_1_5_58.userData.sculptComponent = {"id": "baluster_1_5", "name": "Turned baluster", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab_1", "attachment": {"parentId": "slab_1", "parentSocket": "slab_1-surface", "localStart": [0.0, 0.09999999999999998, 0.3], "localEnd": [0.0, 0.9, 0.3], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.045, "endRadius": 0.045, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.09, "height": 0.8, "depth": 0.09, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, 0.5, 0.3], "rotation": [0, 0, 0], "scale": [0.09, 0.8, 0.09]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "baluster_1_5", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "trim"}}, "material": "trim", "materialLayers": ["trim"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(239, 226, 198, 1.0)", "secondaryAlbedo": "rgba(239, 226, 198, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_baluster_1_5_58.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "baluster_1_5", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "trim"}};
  (nodes["slab_1"] ?? root).add(node_baluster_1_5_58);
  nodes["baluster_1_5"] = node_baluster_1_5_58;
  const mesh_baluster_1_5_58Geometry = endpoint_baluster_1_5_58
    ? new THREE.CylinderGeometry(endpoint_baluster_1_5_58.endRadius, endpoint_baluster_1_5_58.baseRadius, endpoint_baluster_1_5_58.length, 16, 6)
    : new THREE.CylinderGeometry(0.5, 0.5, 1, 24, 8);
  if (!endpoint_baluster_1_5_58) {
    mesh_baluster_1_5_58Geometry.scale(0.09, 0.8, 0.09);
  }
  const mesh_baluster_1_5_58 = new THREE.Mesh(
    mesh_baluster_1_5_58Geometry,
    materialMap["trim"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_baluster_1_5_58.name = "Turned baluster";
  if (endpoint_baluster_1_5_58) {
    mesh_baluster_1_5_58.position.copy(endpoint_baluster_1_5_58.midpoint);
    mesh_baluster_1_5_58.quaternion.copy(endpoint_baluster_1_5_58.quaternion);
  }
  mesh_baluster_1_5_58.castShadow = options.castShadow ?? true;
  mesh_baluster_1_5_58.receiveShadow = options.receiveShadow ?? true;
  mesh_baluster_1_5_58.userData.sculptComponent = {"id": "baluster_1_5", "name": "Turned baluster", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab_1", "attachment": {"parentId": "slab_1", "parentSocket": "slab_1-surface", "localStart": [0.0, 0.09999999999999998, 0.3], "localEnd": [0.0, 0.9, 0.3], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.045, "endRadius": 0.045, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.09, "height": 0.8, "depth": 0.09, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, 0.5, 0.3], "rotation": [0, 0, 0], "scale": [0.09, 0.8, 0.09]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "baluster_1_5", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "trim"}}, "material": "trim", "materialLayers": ["trim"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(239, 226, 198, 1.0)", "secondaryAlbedo": "rgba(239, 226, 198, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_baluster_1_5_58.add(mesh_baluster_1_5_58);
  meshes["baluster_1_5"] = mesh_baluster_1_5_58;
  colliders["baluster_1_5"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["baluster_1_5"] ??= [];
  destructionGroups["baluster_1_5"].push(node_baluster_1_5_58);

  const attachment_baluster_1_6_59 = {"parentId": "slab_1", "parentSocket": "slab_1-surface", "localStart": [0.31999999999999984, 0.09999999999999998, 0.3], "localEnd": [0.31999999999999984, 0.9, 0.3], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.045, "endRadius": 0.045, "evidenceRefs": ["full-object"]};
  const endpoint_baluster_1_6_59 = makeAttachmentEndpoint(attachment_baluster_1_6_59);
  const node_baluster_1_6_59 = new THREE.Group();
  node_baluster_1_6_59.name = "Turned baluster__pivot";
  node_baluster_1_6_59.scale.set(1, 1, 1);
  if (endpoint_baluster_1_6_59) {
    node_baluster_1_6_59.position.copy(endpoint_baluster_1_6_59.start);
    node_baluster_1_6_59.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_baluster_1_6_59.position.set(0.31999999999999984, 0.5, 0.3);
    node_baluster_1_6_59.rotation.set(0.0, 0.0, 0.0);
  }
  node_baluster_1_6_59.userData.sculptComponent = {"id": "baluster_1_6", "name": "Turned baluster", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab_1", "attachment": {"parentId": "slab_1", "parentSocket": "slab_1-surface", "localStart": [0.31999999999999984, 0.09999999999999998, 0.3], "localEnd": [0.31999999999999984, 0.9, 0.3], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.045, "endRadius": 0.045, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.09, "height": 0.8, "depth": 0.09, "units": "m", "confidence": 0.8}, "transform": {"position": [0.31999999999999984, 0.5, 0.3], "rotation": [0, 0, 0], "scale": [0.09, 0.8, 0.09]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "baluster_1_6", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "trim"}}, "material": "trim", "materialLayers": ["trim"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(239, 226, 198, 1.0)", "secondaryAlbedo": "rgba(239, 226, 198, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_baluster_1_6_59.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "baluster_1_6", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "trim"}};
  (nodes["slab_1"] ?? root).add(node_baluster_1_6_59);
  nodes["baluster_1_6"] = node_baluster_1_6_59;
  const mesh_baluster_1_6_59Geometry = endpoint_baluster_1_6_59
    ? new THREE.CylinderGeometry(endpoint_baluster_1_6_59.endRadius, endpoint_baluster_1_6_59.baseRadius, endpoint_baluster_1_6_59.length, 16, 6)
    : new THREE.CylinderGeometry(0.5, 0.5, 1, 24, 8);
  if (!endpoint_baluster_1_6_59) {
    mesh_baluster_1_6_59Geometry.scale(0.09, 0.8, 0.09);
  }
  const mesh_baluster_1_6_59 = new THREE.Mesh(
    mesh_baluster_1_6_59Geometry,
    materialMap["trim"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_baluster_1_6_59.name = "Turned baluster";
  if (endpoint_baluster_1_6_59) {
    mesh_baluster_1_6_59.position.copy(endpoint_baluster_1_6_59.midpoint);
    mesh_baluster_1_6_59.quaternion.copy(endpoint_baluster_1_6_59.quaternion);
  }
  mesh_baluster_1_6_59.castShadow = options.castShadow ?? true;
  mesh_baluster_1_6_59.receiveShadow = options.receiveShadow ?? true;
  mesh_baluster_1_6_59.userData.sculptComponent = {"id": "baluster_1_6", "name": "Turned baluster", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab_1", "attachment": {"parentId": "slab_1", "parentSocket": "slab_1-surface", "localStart": [0.31999999999999984, 0.09999999999999998, 0.3], "localEnd": [0.31999999999999984, 0.9, 0.3], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.045, "endRadius": 0.045, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.09, "height": 0.8, "depth": 0.09, "units": "m", "confidence": 0.8}, "transform": {"position": [0.31999999999999984, 0.5, 0.3], "rotation": [0, 0, 0], "scale": [0.09, 0.8, 0.09]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "baluster_1_6", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "trim"}}, "material": "trim", "materialLayers": ["trim"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(239, 226, 198, 1.0)", "secondaryAlbedo": "rgba(239, 226, 198, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_baluster_1_6_59.add(mesh_baluster_1_6_59);
  meshes["baluster_1_6"] = mesh_baluster_1_6_59;
  colliders["baluster_1_6"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["baluster_1_6"] ??= [];
  destructionGroups["baluster_1_6"].push(node_baluster_1_6_59);

  const attachment_baluster_1_7_60 = {"parentId": "slab_1", "parentSocket": "slab_1-surface", "localStart": [0.6400000000000001, 0.09999999999999998, 0.3], "localEnd": [0.6400000000000001, 0.9, 0.3], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.045, "endRadius": 0.045, "evidenceRefs": ["full-object"]};
  const endpoint_baluster_1_7_60 = makeAttachmentEndpoint(attachment_baluster_1_7_60);
  const node_baluster_1_7_60 = new THREE.Group();
  node_baluster_1_7_60.name = "Turned baluster__pivot";
  node_baluster_1_7_60.scale.set(1, 1, 1);
  if (endpoint_baluster_1_7_60) {
    node_baluster_1_7_60.position.copy(endpoint_baluster_1_7_60.start);
    node_baluster_1_7_60.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_baluster_1_7_60.position.set(0.6400000000000001, 0.5, 0.3);
    node_baluster_1_7_60.rotation.set(0.0, 0.0, 0.0);
  }
  node_baluster_1_7_60.userData.sculptComponent = {"id": "baluster_1_7", "name": "Turned baluster", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab_1", "attachment": {"parentId": "slab_1", "parentSocket": "slab_1-surface", "localStart": [0.6400000000000001, 0.09999999999999998, 0.3], "localEnd": [0.6400000000000001, 0.9, 0.3], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.045, "endRadius": 0.045, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.09, "height": 0.8, "depth": 0.09, "units": "m", "confidence": 0.8}, "transform": {"position": [0.6400000000000001, 0.5, 0.3], "rotation": [0, 0, 0], "scale": [0.09, 0.8, 0.09]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "baluster_1_7", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "trim"}}, "material": "trim", "materialLayers": ["trim"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(239, 226, 198, 1.0)", "secondaryAlbedo": "rgba(239, 226, 198, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_baluster_1_7_60.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "baluster_1_7", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "trim"}};
  (nodes["slab_1"] ?? root).add(node_baluster_1_7_60);
  nodes["baluster_1_7"] = node_baluster_1_7_60;
  const mesh_baluster_1_7_60Geometry = endpoint_baluster_1_7_60
    ? new THREE.CylinderGeometry(endpoint_baluster_1_7_60.endRadius, endpoint_baluster_1_7_60.baseRadius, endpoint_baluster_1_7_60.length, 16, 6)
    : new THREE.CylinderGeometry(0.5, 0.5, 1, 24, 8);
  if (!endpoint_baluster_1_7_60) {
    mesh_baluster_1_7_60Geometry.scale(0.09, 0.8, 0.09);
  }
  const mesh_baluster_1_7_60 = new THREE.Mesh(
    mesh_baluster_1_7_60Geometry,
    materialMap["trim"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_baluster_1_7_60.name = "Turned baluster";
  if (endpoint_baluster_1_7_60) {
    mesh_baluster_1_7_60.position.copy(endpoint_baluster_1_7_60.midpoint);
    mesh_baluster_1_7_60.quaternion.copy(endpoint_baluster_1_7_60.quaternion);
  }
  mesh_baluster_1_7_60.castShadow = options.castShadow ?? true;
  mesh_baluster_1_7_60.receiveShadow = options.receiveShadow ?? true;
  mesh_baluster_1_7_60.userData.sculptComponent = {"id": "baluster_1_7", "name": "Turned baluster", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab_1", "attachment": {"parentId": "slab_1", "parentSocket": "slab_1-surface", "localStart": [0.6400000000000001, 0.09999999999999998, 0.3], "localEnd": [0.6400000000000001, 0.9, 0.3], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.045, "endRadius": 0.045, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.09, "height": 0.8, "depth": 0.09, "units": "m", "confidence": 0.8}, "transform": {"position": [0.6400000000000001, 0.5, 0.3], "rotation": [0, 0, 0], "scale": [0.09, 0.8, 0.09]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "baluster_1_7", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "trim"}}, "material": "trim", "materialLayers": ["trim"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(239, 226, 198, 1.0)", "secondaryAlbedo": "rgba(239, 226, 198, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_baluster_1_7_60.add(mesh_baluster_1_7_60);
  meshes["baluster_1_7"] = mesh_baluster_1_7_60;
  colliders["baluster_1_7"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["baluster_1_7"] ??= [];
  destructionGroups["baluster_1_7"].push(node_baluster_1_7_60);

  const attachment_baluster_1_8_61 = {"parentId": "slab_1", "parentSocket": "slab_1-surface", "localStart": [0.96, 0.09999999999999998, 0.3], "localEnd": [0.96, 0.9, 0.3], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.045, "endRadius": 0.045, "evidenceRefs": ["full-object"]};
  const endpoint_baluster_1_8_61 = makeAttachmentEndpoint(attachment_baluster_1_8_61);
  const node_baluster_1_8_61 = new THREE.Group();
  node_baluster_1_8_61.name = "Turned baluster__pivot";
  node_baluster_1_8_61.scale.set(1, 1, 1);
  if (endpoint_baluster_1_8_61) {
    node_baluster_1_8_61.position.copy(endpoint_baluster_1_8_61.start);
    node_baluster_1_8_61.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_baluster_1_8_61.position.set(0.96, 0.5, 0.3);
    node_baluster_1_8_61.rotation.set(0.0, 0.0, 0.0);
  }
  node_baluster_1_8_61.userData.sculptComponent = {"id": "baluster_1_8", "name": "Turned baluster", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab_1", "attachment": {"parentId": "slab_1", "parentSocket": "slab_1-surface", "localStart": [0.96, 0.09999999999999998, 0.3], "localEnd": [0.96, 0.9, 0.3], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.045, "endRadius": 0.045, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.09, "height": 0.8, "depth": 0.09, "units": "m", "confidence": 0.8}, "transform": {"position": [0.96, 0.5, 0.3], "rotation": [0, 0, 0], "scale": [0.09, 0.8, 0.09]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "baluster_1_8", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "trim"}}, "material": "trim", "materialLayers": ["trim"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(239, 226, 198, 1.0)", "secondaryAlbedo": "rgba(239, 226, 198, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_baluster_1_8_61.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "baluster_1_8", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "trim"}};
  (nodes["slab_1"] ?? root).add(node_baluster_1_8_61);
  nodes["baluster_1_8"] = node_baluster_1_8_61;
  const mesh_baluster_1_8_61Geometry = endpoint_baluster_1_8_61
    ? new THREE.CylinderGeometry(endpoint_baluster_1_8_61.endRadius, endpoint_baluster_1_8_61.baseRadius, endpoint_baluster_1_8_61.length, 16, 6)
    : new THREE.CylinderGeometry(0.5, 0.5, 1, 24, 8);
  if (!endpoint_baluster_1_8_61) {
    mesh_baluster_1_8_61Geometry.scale(0.09, 0.8, 0.09);
  }
  const mesh_baluster_1_8_61 = new THREE.Mesh(
    mesh_baluster_1_8_61Geometry,
    materialMap["trim"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_baluster_1_8_61.name = "Turned baluster";
  if (endpoint_baluster_1_8_61) {
    mesh_baluster_1_8_61.position.copy(endpoint_baluster_1_8_61.midpoint);
    mesh_baluster_1_8_61.quaternion.copy(endpoint_baluster_1_8_61.quaternion);
  }
  mesh_baluster_1_8_61.castShadow = options.castShadow ?? true;
  mesh_baluster_1_8_61.receiveShadow = options.receiveShadow ?? true;
  mesh_baluster_1_8_61.userData.sculptComponent = {"id": "baluster_1_8", "name": "Turned baluster", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab_1", "attachment": {"parentId": "slab_1", "parentSocket": "slab_1-surface", "localStart": [0.96, 0.09999999999999998, 0.3], "localEnd": [0.96, 0.9, 0.3], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.045, "endRadius": 0.045, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.09, "height": 0.8, "depth": 0.09, "units": "m", "confidence": 0.8}, "transform": {"position": [0.96, 0.5, 0.3], "rotation": [0, 0, 0], "scale": [0.09, 0.8, 0.09]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "baluster_1_8", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "trim"}}, "material": "trim", "materialLayers": ["trim"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(239, 226, 198, 1.0)", "secondaryAlbedo": "rgba(239, 226, 198, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_baluster_1_8_61.add(mesh_baluster_1_8_61);
  meshes["baluster_1_8"] = mesh_baluster_1_8_61;
  colliders["baluster_1_8"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["baluster_1_8"] ??= [];
  destructionGroups["baluster_1_8"].push(node_baluster_1_8_61);

  const attachment_baluster_1_9_62 = {"parentId": "slab_1", "parentSocket": "slab_1-surface", "localStart": [1.2799999999999998, 0.09999999999999998, 0.3], "localEnd": [1.2799999999999998, 0.9, 0.3], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.045, "endRadius": 0.045, "evidenceRefs": ["full-object"]};
  const endpoint_baluster_1_9_62 = makeAttachmentEndpoint(attachment_baluster_1_9_62);
  const node_baluster_1_9_62 = new THREE.Group();
  node_baluster_1_9_62.name = "Turned baluster__pivot";
  node_baluster_1_9_62.scale.set(1, 1, 1);
  if (endpoint_baluster_1_9_62) {
    node_baluster_1_9_62.position.copy(endpoint_baluster_1_9_62.start);
    node_baluster_1_9_62.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_baluster_1_9_62.position.set(1.2799999999999998, 0.5, 0.3);
    node_baluster_1_9_62.rotation.set(0.0, 0.0, 0.0);
  }
  node_baluster_1_9_62.userData.sculptComponent = {"id": "baluster_1_9", "name": "Turned baluster", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab_1", "attachment": {"parentId": "slab_1", "parentSocket": "slab_1-surface", "localStart": [1.2799999999999998, 0.09999999999999998, 0.3], "localEnd": [1.2799999999999998, 0.9, 0.3], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.045, "endRadius": 0.045, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.09, "height": 0.8, "depth": 0.09, "units": "m", "confidence": 0.8}, "transform": {"position": [1.2799999999999998, 0.5, 0.3], "rotation": [0, 0, 0], "scale": [0.09, 0.8, 0.09]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "baluster_1_9", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "trim"}}, "material": "trim", "materialLayers": ["trim"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(239, 226, 198, 1.0)", "secondaryAlbedo": "rgba(239, 226, 198, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_baluster_1_9_62.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "baluster_1_9", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "trim"}};
  (nodes["slab_1"] ?? root).add(node_baluster_1_9_62);
  nodes["baluster_1_9"] = node_baluster_1_9_62;
  const mesh_baluster_1_9_62Geometry = endpoint_baluster_1_9_62
    ? new THREE.CylinderGeometry(endpoint_baluster_1_9_62.endRadius, endpoint_baluster_1_9_62.baseRadius, endpoint_baluster_1_9_62.length, 16, 6)
    : new THREE.CylinderGeometry(0.5, 0.5, 1, 24, 8);
  if (!endpoint_baluster_1_9_62) {
    mesh_baluster_1_9_62Geometry.scale(0.09, 0.8, 0.09);
  }
  const mesh_baluster_1_9_62 = new THREE.Mesh(
    mesh_baluster_1_9_62Geometry,
    materialMap["trim"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_baluster_1_9_62.name = "Turned baluster";
  if (endpoint_baluster_1_9_62) {
    mesh_baluster_1_9_62.position.copy(endpoint_baluster_1_9_62.midpoint);
    mesh_baluster_1_9_62.quaternion.copy(endpoint_baluster_1_9_62.quaternion);
  }
  mesh_baluster_1_9_62.castShadow = options.castShadow ?? true;
  mesh_baluster_1_9_62.receiveShadow = options.receiveShadow ?? true;
  mesh_baluster_1_9_62.userData.sculptComponent = {"id": "baluster_1_9", "name": "Turned baluster", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab_1", "attachment": {"parentId": "slab_1", "parentSocket": "slab_1-surface", "localStart": [1.2799999999999998, 0.09999999999999998, 0.3], "localEnd": [1.2799999999999998, 0.9, 0.3], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.045, "endRadius": 0.045, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.09, "height": 0.8, "depth": 0.09, "units": "m", "confidence": 0.8}, "transform": {"position": [1.2799999999999998, 0.5, 0.3], "rotation": [0, 0, 0], "scale": [0.09, 0.8, 0.09]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "baluster_1_9", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "trim"}}, "material": "trim", "materialLayers": ["trim"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(239, 226, 198, 1.0)", "secondaryAlbedo": "rgba(239, 226, 198, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_baluster_1_9_62.add(mesh_baluster_1_9_62);
  meshes["baluster_1_9"] = mesh_baluster_1_9_62;
  colliders["baluster_1_9"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["baluster_1_9"] ??= [];
  destructionGroups["baluster_1_9"].push(node_baluster_1_9_62);

  const attachment_baluster_1_10_63 = {"parentId": "slab_1", "parentSocket": "slab_1-surface", "localStart": [1.6, 0.09999999999999998, 0.3], "localEnd": [1.6, 0.9, 0.3], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.045, "endRadius": 0.045, "evidenceRefs": ["full-object"]};
  const endpoint_baluster_1_10_63 = makeAttachmentEndpoint(attachment_baluster_1_10_63);
  const node_baluster_1_10_63 = new THREE.Group();
  node_baluster_1_10_63.name = "Turned baluster__pivot";
  node_baluster_1_10_63.scale.set(1, 1, 1);
  if (endpoint_baluster_1_10_63) {
    node_baluster_1_10_63.position.copy(endpoint_baluster_1_10_63.start);
    node_baluster_1_10_63.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_baluster_1_10_63.position.set(1.6, 0.5, 0.3);
    node_baluster_1_10_63.rotation.set(0.0, 0.0, 0.0);
  }
  node_baluster_1_10_63.userData.sculptComponent = {"id": "baluster_1_10", "name": "Turned baluster", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab_1", "attachment": {"parentId": "slab_1", "parentSocket": "slab_1-surface", "localStart": [1.6, 0.09999999999999998, 0.3], "localEnd": [1.6, 0.9, 0.3], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.045, "endRadius": 0.045, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.09, "height": 0.8, "depth": 0.09, "units": "m", "confidence": 0.8}, "transform": {"position": [1.6, 0.5, 0.3], "rotation": [0, 0, 0], "scale": [0.09, 0.8, 0.09]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "baluster_1_10", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "trim"}}, "material": "trim", "materialLayers": ["trim"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(239, 226, 198, 1.0)", "secondaryAlbedo": "rgba(239, 226, 198, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_baluster_1_10_63.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "baluster_1_10", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "trim"}};
  (nodes["slab_1"] ?? root).add(node_baluster_1_10_63);
  nodes["baluster_1_10"] = node_baluster_1_10_63;
  const mesh_baluster_1_10_63Geometry = endpoint_baluster_1_10_63
    ? new THREE.CylinderGeometry(endpoint_baluster_1_10_63.endRadius, endpoint_baluster_1_10_63.baseRadius, endpoint_baluster_1_10_63.length, 16, 6)
    : new THREE.CylinderGeometry(0.5, 0.5, 1, 24, 8);
  if (!endpoint_baluster_1_10_63) {
    mesh_baluster_1_10_63Geometry.scale(0.09, 0.8, 0.09);
  }
  const mesh_baluster_1_10_63 = new THREE.Mesh(
    mesh_baluster_1_10_63Geometry,
    materialMap["trim"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_baluster_1_10_63.name = "Turned baluster";
  if (endpoint_baluster_1_10_63) {
    mesh_baluster_1_10_63.position.copy(endpoint_baluster_1_10_63.midpoint);
    mesh_baluster_1_10_63.quaternion.copy(endpoint_baluster_1_10_63.quaternion);
  }
  mesh_baluster_1_10_63.castShadow = options.castShadow ?? true;
  mesh_baluster_1_10_63.receiveShadow = options.receiveShadow ?? true;
  mesh_baluster_1_10_63.userData.sculptComponent = {"id": "baluster_1_10", "name": "Turned baluster", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab_1", "attachment": {"parentId": "slab_1", "parentSocket": "slab_1-surface", "localStart": [1.6, 0.09999999999999998, 0.3], "localEnd": [1.6, 0.9, 0.3], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.045, "endRadius": 0.045, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.09, "height": 0.8, "depth": 0.09, "units": "m", "confidence": 0.8}, "transform": {"position": [1.6, 0.5, 0.3], "rotation": [0, 0, 0], "scale": [0.09, 0.8, 0.09]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "baluster_1_10", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "trim"}}, "material": "trim", "materialLayers": ["trim"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(239, 226, 198, 1.0)", "secondaryAlbedo": "rgba(239, 226, 198, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_baluster_1_10_63.add(mesh_baluster_1_10_63);
  meshes["baluster_1_10"] = mesh_baluster_1_10_63;
  colliders["baluster_1_10"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["baluster_1_10"] ??= [];
  destructionGroups["baluster_1_10"].push(node_baluster_1_10_63);

  const endpoint_line_1_64 = makeAttachmentEndpoint(null);
  const node_line_1_64 = new THREE.Group();
  node_line_1_64.name = "Laundry line__pivot";
  node_line_1_64.scale.set(1, 1, 1);
  if (endpoint_line_1_64) {
    node_line_1_64.position.copy(endpoint_line_1_64.start);
    node_line_1_64.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_line_1_64.position.set(0.3, 1.8999999999999995, 0.0);
    node_line_1_64.rotation.set(-0.0, 0.0, -0.0);
  }
  node_line_1_64.userData.sculptComponent = {"id": "line_1", "name": "Laundry line", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab_1", "attachment": null, "dimensions": {"width": 2.0, "height": 0.02, "depth": 0.02, "units": "m", "confidence": 0.8}, "transform": {"position": [0.3, 1.8999999999999995, 0.0], "rotation": [-0.0, 0.0, -0.0], "scale": [2.0, 0.02, 0.02]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "line_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "door"}}, "material": "door", "materialLayers": ["door"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(122, 68, 40, 1.0)", "secondaryAlbedo": "rgba(122, 68, 40, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_line_1_64.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "line_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "door"}};
  (nodes["slab_1"] ?? root).add(node_line_1_64);
  nodes["line_1"] = node_line_1_64;
  const mesh_line_1_64Geometry = endpoint_line_1_64
    ? new THREE.CylinderGeometry(endpoint_line_1_64.endRadius, endpoint_line_1_64.baseRadius, endpoint_line_1_64.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_line_1_64) {
    mesh_line_1_64Geometry.scale(2.0, 0.02, 0.02);
  }
  const mesh_line_1_64 = new THREE.Mesh(
    mesh_line_1_64Geometry,
    materialMap["door"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_line_1_64.name = "Laundry line";
  if (endpoint_line_1_64) {
    mesh_line_1_64.position.copy(endpoint_line_1_64.midpoint);
    mesh_line_1_64.quaternion.copy(endpoint_line_1_64.quaternion);
  }
  mesh_line_1_64.castShadow = options.castShadow ?? true;
  mesh_line_1_64.receiveShadow = options.receiveShadow ?? true;
  mesh_line_1_64.userData.sculptComponent = {"id": "line_1", "name": "Laundry line", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab_1", "attachment": null, "dimensions": {"width": 2.0, "height": 0.02, "depth": 0.02, "units": "m", "confidence": 0.8}, "transform": {"position": [0.3, 1.8999999999999995, 0.0], "rotation": [-0.0, 0.0, -0.0], "scale": [2.0, 0.02, 0.02]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "line_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "door"}}, "material": "door", "materialLayers": ["door"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(122, 68, 40, 1.0)", "secondaryAlbedo": "rgba(122, 68, 40, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_line_1_64.add(mesh_line_1_64);
  meshes["line_1"] = mesh_line_1_64;
  colliders["line_1"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["line_1"] ??= [];
  destructionGroups["line_1"].push(node_line_1_64);

  const endpoint_cloth_1_0_65 = makeAttachmentEndpoint(null);
  const node_cloth_1_0_65 = new THREE.Group();
  node_cloth_1_0_65.name = "Hanging laundry__pivot";
  node_cloth_1_0_65.scale.set(1, 1, 1);
  if (endpoint_cloth_1_0_65) {
    node_cloth_1_0_65.position.copy(endpoint_cloth_1_0_65.start);
    node_cloth_1_0_65.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_cloth_1_0_65.position.set(-0.3, 1.6499999999999995, 0.0);
    node_cloth_1_0_65.rotation.set(-0.0, 0.0, -0.0);
  }
  node_cloth_1_0_65.userData.sculptComponent = {"id": "cloth_1_0", "name": "Hanging laundry", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab_1", "attachment": null, "dimensions": {"width": 0.35, "height": 0.45, "depth": 0.04, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.3, 1.6499999999999995, 0.0], "rotation": [-0.0, 0.0, -0.0], "scale": [0.35, 0.45, 0.04]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "cloth_1_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "cloth_w"}}, "material": "cloth_w", "materialLayers": ["cloth_w"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.005, "normalPattern": "woven canvas weave", "displacementPattern": "", "occlusionPattern": "fold occlusion", "edgeWearPattern": "frayed hem", "notes": "fabric surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(242, 242, 238, 1.0)", "secondaryAlbedo": "rgba(242, 242, 238, 1.0)", "materialClass": "fabric", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_cloth_1_0_65.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "cloth_1_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "cloth_w"}};
  (nodes["slab_1"] ?? root).add(node_cloth_1_0_65);
  nodes["cloth_1_0"] = node_cloth_1_0_65;
  const mesh_cloth_1_0_65Geometry = endpoint_cloth_1_0_65
    ? new THREE.CylinderGeometry(endpoint_cloth_1_0_65.endRadius, endpoint_cloth_1_0_65.baseRadius, endpoint_cloth_1_0_65.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_cloth_1_0_65) {
    mesh_cloth_1_0_65Geometry.scale(0.35, 0.45, 0.04);
  }
  const mesh_cloth_1_0_65 = new THREE.Mesh(
    mesh_cloth_1_0_65Geometry,
    materialMap["cloth_w"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_cloth_1_0_65.name = "Hanging laundry";
  if (endpoint_cloth_1_0_65) {
    mesh_cloth_1_0_65.position.copy(endpoint_cloth_1_0_65.midpoint);
    mesh_cloth_1_0_65.quaternion.copy(endpoint_cloth_1_0_65.quaternion);
  }
  mesh_cloth_1_0_65.castShadow = options.castShadow ?? true;
  mesh_cloth_1_0_65.receiveShadow = options.receiveShadow ?? true;
  mesh_cloth_1_0_65.userData.sculptComponent = {"id": "cloth_1_0", "name": "Hanging laundry", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab_1", "attachment": null, "dimensions": {"width": 0.35, "height": 0.45, "depth": 0.04, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.3, 1.6499999999999995, 0.0], "rotation": [-0.0, 0.0, -0.0], "scale": [0.35, 0.45, 0.04]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "cloth_1_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "cloth_w"}}, "material": "cloth_w", "materialLayers": ["cloth_w"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.005, "normalPattern": "woven canvas weave", "displacementPattern": "", "occlusionPattern": "fold occlusion", "edgeWearPattern": "frayed hem", "notes": "fabric surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(242, 242, 238, 1.0)", "secondaryAlbedo": "rgba(242, 242, 238, 1.0)", "materialClass": "fabric", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_cloth_1_0_65.add(mesh_cloth_1_0_65);
  meshes["cloth_1_0"] = mesh_cloth_1_0_65;
  colliders["cloth_1_0"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["cloth_1_0"] ??= [];
  destructionGroups["cloth_1_0"].push(node_cloth_1_0_65);

  const endpoint_cloth_1_1_66 = makeAttachmentEndpoint(null);
  const node_cloth_1_1_66 = new THREE.Group();
  node_cloth_1_1_66.name = "Hanging laundry__pivot";
  node_cloth_1_1_66.scale.set(1, 1, 1);
  if (endpoint_cloth_1_1_66) {
    node_cloth_1_1_66.position.copy(endpoint_cloth_1_1_66.start);
    node_cloth_1_1_66.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_cloth_1_1_66.position.set(0.2, 1.6499999999999995, 0.0);
    node_cloth_1_1_66.rotation.set(-0.0, 0.0, -0.0);
  }
  node_cloth_1_1_66.userData.sculptComponent = {"id": "cloth_1_1", "name": "Hanging laundry", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab_1", "attachment": null, "dimensions": {"width": 0.35, "height": 0.45, "depth": 0.04, "units": "m", "confidence": 0.8}, "transform": {"position": [0.2, 1.6499999999999995, 0.0], "rotation": [-0.0, 0.0, -0.0], "scale": [0.35, 0.45, 0.04]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "cloth_1_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "cloth_r"}}, "material": "cloth_r", "materialLayers": ["cloth_r"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.005, "normalPattern": "woven canvas weave", "displacementPattern": "", "occlusionPattern": "fold occlusion", "edgeWearPattern": "frayed hem", "notes": "fabric surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(226, 112, 122, 1.0)", "secondaryAlbedo": "rgba(226, 112, 122, 1.0)", "materialClass": "fabric", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_cloth_1_1_66.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "cloth_1_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "cloth_r"}};
  (nodes["slab_1"] ?? root).add(node_cloth_1_1_66);
  nodes["cloth_1_1"] = node_cloth_1_1_66;
  const mesh_cloth_1_1_66Geometry = endpoint_cloth_1_1_66
    ? new THREE.CylinderGeometry(endpoint_cloth_1_1_66.endRadius, endpoint_cloth_1_1_66.baseRadius, endpoint_cloth_1_1_66.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_cloth_1_1_66) {
    mesh_cloth_1_1_66Geometry.scale(0.35, 0.45, 0.04);
  }
  const mesh_cloth_1_1_66 = new THREE.Mesh(
    mesh_cloth_1_1_66Geometry,
    materialMap["cloth_r"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_cloth_1_1_66.name = "Hanging laundry";
  if (endpoint_cloth_1_1_66) {
    mesh_cloth_1_1_66.position.copy(endpoint_cloth_1_1_66.midpoint);
    mesh_cloth_1_1_66.quaternion.copy(endpoint_cloth_1_1_66.quaternion);
  }
  mesh_cloth_1_1_66.castShadow = options.castShadow ?? true;
  mesh_cloth_1_1_66.receiveShadow = options.receiveShadow ?? true;
  mesh_cloth_1_1_66.userData.sculptComponent = {"id": "cloth_1_1", "name": "Hanging laundry", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab_1", "attachment": null, "dimensions": {"width": 0.35, "height": 0.45, "depth": 0.04, "units": "m", "confidence": 0.8}, "transform": {"position": [0.2, 1.6499999999999995, 0.0], "rotation": [-0.0, 0.0, -0.0], "scale": [0.35, 0.45, 0.04]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "cloth_1_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "cloth_r"}}, "material": "cloth_r", "materialLayers": ["cloth_r"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.005, "normalPattern": "woven canvas weave", "displacementPattern": "", "occlusionPattern": "fold occlusion", "edgeWearPattern": "frayed hem", "notes": "fabric surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(226, 112, 122, 1.0)", "secondaryAlbedo": "rgba(226, 112, 122, 1.0)", "materialClass": "fabric", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_cloth_1_1_66.add(mesh_cloth_1_1_66);
  meshes["cloth_1_1"] = mesh_cloth_1_1_66;
  colliders["cloth_1_1"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["cloth_1_1"] ??= [];
  destructionGroups["cloth_1_1"].push(node_cloth_1_1_66);

  const endpoint_cloth_1_2_67 = makeAttachmentEndpoint(null);
  const node_cloth_1_2_67 = new THREE.Group();
  node_cloth_1_2_67.name = "Hanging laundry__pivot";
  node_cloth_1_2_67.scale.set(1, 1, 1);
  if (endpoint_cloth_1_2_67) {
    node_cloth_1_2_67.position.copy(endpoint_cloth_1_2_67.start);
    node_cloth_1_2_67.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_cloth_1_2_67.position.set(0.7, 1.6499999999999995, 0.0);
    node_cloth_1_2_67.rotation.set(-0.0, 0.0, -0.0);
  }
  node_cloth_1_2_67.userData.sculptComponent = {"id": "cloth_1_2", "name": "Hanging laundry", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab_1", "attachment": null, "dimensions": {"width": 0.35, "height": 0.45, "depth": 0.04, "units": "m", "confidence": 0.8}, "transform": {"position": [0.7, 1.6499999999999995, 0.0], "rotation": [-0.0, 0.0, -0.0], "scale": [0.35, 0.45, 0.04]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "cloth_1_2", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "cloth_b"}}, "material": "cloth_b", "materialLayers": ["cloth_b"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.005, "normalPattern": "woven canvas weave", "displacementPattern": "", "occlusionPattern": "fold occlusion", "edgeWearPattern": "frayed hem", "notes": "fabric surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(90, 154, 216, 1.0)", "secondaryAlbedo": "rgba(90, 154, 216, 1.0)", "materialClass": "fabric", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_cloth_1_2_67.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "cloth_1_2", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "cloth_b"}};
  (nodes["slab_1"] ?? root).add(node_cloth_1_2_67);
  nodes["cloth_1_2"] = node_cloth_1_2_67;
  const mesh_cloth_1_2_67Geometry = endpoint_cloth_1_2_67
    ? new THREE.CylinderGeometry(endpoint_cloth_1_2_67.endRadius, endpoint_cloth_1_2_67.baseRadius, endpoint_cloth_1_2_67.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_cloth_1_2_67) {
    mesh_cloth_1_2_67Geometry.scale(0.35, 0.45, 0.04);
  }
  const mesh_cloth_1_2_67 = new THREE.Mesh(
    mesh_cloth_1_2_67Geometry,
    materialMap["cloth_b"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_cloth_1_2_67.name = "Hanging laundry";
  if (endpoint_cloth_1_2_67) {
    mesh_cloth_1_2_67.position.copy(endpoint_cloth_1_2_67.midpoint);
    mesh_cloth_1_2_67.quaternion.copy(endpoint_cloth_1_2_67.quaternion);
  }
  mesh_cloth_1_2_67.castShadow = options.castShadow ?? true;
  mesh_cloth_1_2_67.receiveShadow = options.receiveShadow ?? true;
  mesh_cloth_1_2_67.userData.sculptComponent = {"id": "cloth_1_2", "name": "Hanging laundry", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab_1", "attachment": null, "dimensions": {"width": 0.35, "height": 0.45, "depth": 0.04, "units": "m", "confidence": 0.8}, "transform": {"position": [0.7, 1.6499999999999995, 0.0], "rotation": [-0.0, 0.0, -0.0], "scale": [0.35, 0.45, 0.04]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "cloth_1_2", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "cloth_b"}}, "material": "cloth_b", "materialLayers": ["cloth_b"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.005, "normalPattern": "woven canvas weave", "displacementPattern": "", "occlusionPattern": "fold occlusion", "edgeWearPattern": "frayed hem", "notes": "fabric surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(90, 154, 216, 1.0)", "secondaryAlbedo": "rgba(90, 154, 216, 1.0)", "materialClass": "fabric", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_cloth_1_2_67.add(mesh_cloth_1_2_67);
  meshes["cloth_1_2"] = mesh_cloth_1_2_67;
  colliders["cloth_1_2"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["cloth_1_2"] ??= [];
  destructionGroups["cloth_1_2"].push(node_cloth_1_2_67);

  const attachment_pot_1_68 = {"parentId": "slab_1", "parentSocket": "slab_1-surface", "localStart": [-1.5, 0.07500000000000018, 0.10000000000000003], "localEnd": [-1.5, 0.3250000000000002, 0.10000000000000003], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.15, "endRadius": 0.15, "evidenceRefs": ["full-object"]};
  const endpoint_pot_1_68 = makeAttachmentEndpoint(attachment_pot_1_68);
  const node_pot_1_68 = new THREE.Group();
  node_pot_1_68.name = "Terracotta pot__pivot";
  node_pot_1_68.scale.set(1, 1, 1);
  if (endpoint_pot_1_68) {
    node_pot_1_68.position.copy(endpoint_pot_1_68.start);
    node_pot_1_68.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_pot_1_68.position.set(-1.5, 0.20000000000000018, 0.10000000000000003);
    node_pot_1_68.rotation.set(0.0, 0.0, 0.0);
  }
  node_pot_1_68.userData.sculptComponent = {"id": "pot_1", "name": "Terracotta pot", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab_1", "attachment": {"parentId": "slab_1", "parentSocket": "slab_1-surface", "localStart": [-1.5, 0.07500000000000018, 0.10000000000000003], "localEnd": [-1.5, 0.3250000000000002, 0.10000000000000003], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.15, "endRadius": 0.15, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.3, "height": 0.25, "depth": 0.3, "units": "m", "confidence": 0.8}, "transform": {"position": [-1.5, 0.20000000000000018, 0.10000000000000003], "rotation": [0, 0, 0], "scale": [0.3, 0.25, 0.3]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "pot_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "pot"}}, "material": "pot", "materialLayers": ["pot"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.01, "normalPattern": "glazed tile with grout grooves", "displacementPattern": "", "occlusionPattern": "grout-line occlusion", "edgeWearPattern": "worn tile edges", "notes": "ceramic surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(184, 100, 58, 1.0)", "secondaryAlbedo": "rgba(184, 100, 58, 1.0)", "materialClass": "ceramic", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_pot_1_68.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "pot_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "pot"}};
  (nodes["slab_1"] ?? root).add(node_pot_1_68);
  nodes["pot_1"] = node_pot_1_68;
  const mesh_pot_1_68Geometry = endpoint_pot_1_68
    ? new THREE.CylinderGeometry(endpoint_pot_1_68.endRadius, endpoint_pot_1_68.baseRadius, endpoint_pot_1_68.length, 16, 6)
    : new THREE.CylinderGeometry(0.5, 0.5, 1, 24, 8);
  if (!endpoint_pot_1_68) {
    mesh_pot_1_68Geometry.scale(0.3, 0.25, 0.3);
  }
  const mesh_pot_1_68 = new THREE.Mesh(
    mesh_pot_1_68Geometry,
    materialMap["pot"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_pot_1_68.name = "Terracotta pot";
  if (endpoint_pot_1_68) {
    mesh_pot_1_68.position.copy(endpoint_pot_1_68.midpoint);
    mesh_pot_1_68.quaternion.copy(endpoint_pot_1_68.quaternion);
  }
  mesh_pot_1_68.castShadow = options.castShadow ?? true;
  mesh_pot_1_68.receiveShadow = options.receiveShadow ?? true;
  mesh_pot_1_68.userData.sculptComponent = {"id": "pot_1", "name": "Terracotta pot", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab_1", "attachment": {"parentId": "slab_1", "parentSocket": "slab_1-surface", "localStart": [-1.5, 0.07500000000000018, 0.10000000000000003], "localEnd": [-1.5, 0.3250000000000002, 0.10000000000000003], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.15, "endRadius": 0.15, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.3, "height": 0.25, "depth": 0.3, "units": "m", "confidence": 0.8}, "transform": {"position": [-1.5, 0.20000000000000018, 0.10000000000000003], "rotation": [0, 0, 0], "scale": [0.3, 0.25, 0.3]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "pot_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "pot"}}, "material": "pot", "materialLayers": ["pot"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.01, "normalPattern": "glazed tile with grout grooves", "displacementPattern": "", "occlusionPattern": "grout-line occlusion", "edgeWearPattern": "worn tile edges", "notes": "ceramic surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(184, 100, 58, 1.0)", "secondaryAlbedo": "rgba(184, 100, 58, 1.0)", "materialClass": "ceramic", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_pot_1_68.add(mesh_pot_1_68);
  meshes["pot_1"] = mesh_pot_1_68;
  colliders["pot_1"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["pot_1"] ??= [];
  destructionGroups["pot_1"].push(node_pot_1_68);

  const endpoint_plant_1_69 = makeAttachmentEndpoint(null);
  const node_plant_1_69 = new THREE.Group();
  node_plant_1_69.name = "Potted plant__pivot";
  node_plant_1_69.scale.set(1, 1, 1);
  if (endpoint_plant_1_69) {
    node_plant_1_69.position.copy(endpoint_plant_1_69.start);
    node_plant_1_69.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_plant_1_69.position.set(-1.5, 0.5999999999999996, 0.10000000000000003);
    node_plant_1_69.rotation.set(-0.0, 0.0, -0.0);
  }
  node_plant_1_69.userData.sculptComponent = {"id": "plant_1", "name": "Potted plant", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "sphere", "topologyClass": "continuous-sculpt", "topologyRationale": "foliage clump", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab_1", "attachment": null, "dimensions": {"width": 0.55, "height": 0.5, "depth": 0.45, "units": "m", "confidence": 0.8}, "transform": {"position": [-1.5, 0.5999999999999996, 0.10000000000000003], "rotation": [-0.0, 0.0, -0.0], "scale": [0.55, 0.5, 0.45]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "plant_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "leaf"}}, "material": "leaf", "materialLayers": ["leaf"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.005, "normalPattern": "woven canvas weave", "displacementPattern": "", "occlusionPattern": "fold occlusion", "edgeWearPattern": "frayed hem", "notes": "fabric surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(79, 154, 58, 1.0)", "secondaryAlbedo": "rgba(79, 154, 58, 1.0)", "materialClass": "fabric", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_plant_1_69.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "plant_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "leaf"}};
  (nodes["slab_1"] ?? root).add(node_plant_1_69);
  nodes["plant_1"] = node_plant_1_69;
  const mesh_plant_1_69Geometry = endpoint_plant_1_69
    ? new THREE.CylinderGeometry(endpoint_plant_1_69.endRadius, endpoint_plant_1_69.baseRadius, endpoint_plant_1_69.length, 16, 6)
    : new THREE.SphereGeometry(0.5, 32, 20);
  if (!endpoint_plant_1_69) {
    mesh_plant_1_69Geometry.scale(0.55, 0.5, 0.45);
  }
  const mesh_plant_1_69 = new THREE.Mesh(
    mesh_plant_1_69Geometry,
    materialMap["leaf"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_plant_1_69.name = "Potted plant";
  if (endpoint_plant_1_69) {
    mesh_plant_1_69.position.copy(endpoint_plant_1_69.midpoint);
    mesh_plant_1_69.quaternion.copy(endpoint_plant_1_69.quaternion);
  }
  mesh_plant_1_69.castShadow = options.castShadow ?? true;
  mesh_plant_1_69.receiveShadow = options.receiveShadow ?? true;
  mesh_plant_1_69.userData.sculptComponent = {"id": "plant_1", "name": "Potted plant", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "sphere", "topologyClass": "continuous-sculpt", "topologyRationale": "foliage clump", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab_1", "attachment": null, "dimensions": {"width": 0.55, "height": 0.5, "depth": 0.45, "units": "m", "confidence": 0.8}, "transform": {"position": [-1.5, 0.5999999999999996, 0.10000000000000003], "rotation": [-0.0, 0.0, -0.0], "scale": [0.55, 0.5, 0.45]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "plant_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "leaf"}}, "material": "leaf", "materialLayers": ["leaf"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.005, "normalPattern": "woven canvas weave", "displacementPattern": "", "occlusionPattern": "fold occlusion", "edgeWearPattern": "frayed hem", "notes": "fabric surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(79, 154, 58, 1.0)", "secondaryAlbedo": "rgba(79, 154, 58, 1.0)", "materialClass": "fabric", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_plant_1_69.add(mesh_plant_1_69);
  meshes["plant_1"] = mesh_plant_1_69;
  colliders["plant_1"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["plant_1"] ??= [];
  destructionGroups["plant_1"].push(node_plant_1_69);

  const endpoint_vine_1_70 = makeAttachmentEndpoint(null);
  const node_vine_1_70 = new THREE.Group();
  node_vine_1_70.name = "Trailing vine__pivot";
  node_vine_1_70.scale.set(1, 1, 1);
  if (endpoint_vine_1_70) {
    node_vine_1_70.position.copy(endpoint_vine_1_70.start);
    node_vine_1_70.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_vine_1_70.position.set(1.6, 0.40000000000000036, 0.32);
    node_vine_1_70.rotation.set(-0.0, 0.0, -0.0);
  }
  node_vine_1_70.userData.sculptComponent = {"id": "vine_1", "name": "Trailing vine", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "sphere", "topologyClass": "continuous-sculpt", "topologyRationale": "foliage cascade", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab_1", "attachment": null, "dimensions": {"width": 0.45, "height": 0.9, "depth": 0.3, "units": "m", "confidence": 0.8}, "transform": {"position": [1.6, 0.40000000000000036, 0.32], "rotation": [-0.0, 0.0, -0.0], "scale": [0.45, 0.9, 0.3]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "vine_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "leaf"}}, "material": "leaf", "materialLayers": ["leaf"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.005, "normalPattern": "woven canvas weave", "displacementPattern": "", "occlusionPattern": "fold occlusion", "edgeWearPattern": "frayed hem", "notes": "fabric surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(79, 154, 58, 1.0)", "secondaryAlbedo": "rgba(79, 154, 58, 1.0)", "materialClass": "fabric", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_vine_1_70.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "vine_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "leaf"}};
  (nodes["slab_1"] ?? root).add(node_vine_1_70);
  nodes["vine_1"] = node_vine_1_70;
  const mesh_vine_1_70Geometry = endpoint_vine_1_70
    ? new THREE.CylinderGeometry(endpoint_vine_1_70.endRadius, endpoint_vine_1_70.baseRadius, endpoint_vine_1_70.length, 16, 6)
    : new THREE.SphereGeometry(0.5, 32, 20);
  if (!endpoint_vine_1_70) {
    mesh_vine_1_70Geometry.scale(0.45, 0.9, 0.3);
  }
  const mesh_vine_1_70 = new THREE.Mesh(
    mesh_vine_1_70Geometry,
    materialMap["leaf"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_vine_1_70.name = "Trailing vine";
  if (endpoint_vine_1_70) {
    mesh_vine_1_70.position.copy(endpoint_vine_1_70.midpoint);
    mesh_vine_1_70.quaternion.copy(endpoint_vine_1_70.quaternion);
  }
  mesh_vine_1_70.castShadow = options.castShadow ?? true;
  mesh_vine_1_70.receiveShadow = options.receiveShadow ?? true;
  mesh_vine_1_70.userData.sculptComponent = {"id": "vine_1", "name": "Trailing vine", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "sphere", "topologyClass": "continuous-sculpt", "topologyRationale": "foliage cascade", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab_1", "attachment": null, "dimensions": {"width": 0.45, "height": 0.9, "depth": 0.3, "units": "m", "confidence": 0.8}, "transform": {"position": [1.6, 0.40000000000000036, 0.32], "rotation": [-0.0, 0.0, -0.0], "scale": [0.45, 0.9, 0.3]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "vine_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "leaf"}}, "material": "leaf", "materialLayers": ["leaf"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.005, "normalPattern": "woven canvas weave", "displacementPattern": "", "occlusionPattern": "fold occlusion", "edgeWearPattern": "frayed hem", "notes": "fabric surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(79, 154, 58, 1.0)", "secondaryAlbedo": "rgba(79, 154, 58, 1.0)", "materialClass": "fabric", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_vine_1_70.add(mesh_vine_1_70);
  meshes["vine_1"] = mesh_vine_1_70;
  colliders["vine_1"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["vine_1"] ??= [];
  destructionGroups["vine_1"].push(node_vine_1_70);

  const endpoint_slab_2_71 = makeAttachmentEndpoint(null);
  const node_slab_2_71 = new THREE.Group();
  node_slab_2_71.name = "Balcony slab and belt__pivot";
  node_slab_2_71.scale.set(1, 1, 1);
  if (endpoint_slab_2_71) {
    node_slab_2_71.position.copy(endpoint_slab_2_71.start);
    node_slab_2_71.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_slab_2_71.position.set(0.0, 1.0500000000000007, 5.1);
    node_slab_2_71.rotation.set(-0.0, 0.0, -0.0);
  }
  node_slab_2_71.userData.sculptComponent = {"id": "slab_2", "name": "Balcony slab and belt", "level": "meso", "role": "body", "importance": 0.7, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shell", "attachment": null, "dimensions": {"width": 4.1, "height": 0.16, "depth": 0.75, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, 1.0500000000000007, 5.1], "rotation": [-0.0, 0.0, -0.0], "scale": [4.1, 0.16, 0.75]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "slab_2", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "trim"}}, "material": "trim", "materialLayers": ["trim"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(239, 226, 198, 1.0)", "secondaryAlbedo": "rgba(239, 226, 198, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_slab_2_71.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "slab_2", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "trim"}};
  (nodes["shell"] ?? root).add(node_slab_2_71);
  nodes["slab_2"] = node_slab_2_71;
  const mesh_slab_2_71Geometry = endpoint_slab_2_71
    ? new THREE.CylinderGeometry(endpoint_slab_2_71.endRadius, endpoint_slab_2_71.baseRadius, endpoint_slab_2_71.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_slab_2_71) {
    mesh_slab_2_71Geometry.scale(4.1, 0.16, 0.75);
  }
  const mesh_slab_2_71 = new THREE.Mesh(
    mesh_slab_2_71Geometry,
    materialMap["trim"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_slab_2_71.name = "Balcony slab and belt";
  if (endpoint_slab_2_71) {
    mesh_slab_2_71.position.copy(endpoint_slab_2_71.midpoint);
    mesh_slab_2_71.quaternion.copy(endpoint_slab_2_71.quaternion);
  }
  mesh_slab_2_71.castShadow = options.castShadow ?? true;
  mesh_slab_2_71.receiveShadow = options.receiveShadow ?? true;
  mesh_slab_2_71.userData.sculptComponent = {"id": "slab_2", "name": "Balcony slab and belt", "level": "meso", "role": "body", "importance": 0.7, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shell", "attachment": null, "dimensions": {"width": 4.1, "height": 0.16, "depth": 0.75, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, 1.0500000000000007, 5.1], "rotation": [-0.0, 0.0, -0.0], "scale": [4.1, 0.16, 0.75]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "slab_2", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "trim"}}, "material": "trim", "materialLayers": ["trim"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(239, 226, 198, 1.0)", "secondaryAlbedo": "rgba(239, 226, 198, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_slab_2_71.add(mesh_slab_2_71);
  meshes["slab_2"] = mesh_slab_2_71;
  colliders["slab_2"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["slab_2"] ??= [];
  destructionGroups["slab_2"].push(node_slab_2_71);

  const endpoint_facade_2_72 = makeAttachmentEndpoint(null);
  const node_facade_2_72 = new THREE.Group();
  node_facade_2_72.name = "Upper floor front wall__pivot";
  node_facade_2_72.scale.set(1, 1, 1);
  if (endpoint_facade_2_72) {
    node_facade_2_72.position.copy(endpoint_facade_2_72.start);
    node_facade_2_72.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_facade_2_72.position.set(0.0, 2.1500000000000004, 4.7);
    node_facade_2_72.rotation.set(-0.0, 0.0, -0.0);
  }
  node_facade_2_72.userData.sculptComponent = {"id": "facade_2", "name": "Upper floor front wall", "level": "macro", "role": "body", "importance": 0.8, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shell", "attachment": null, "dimensions": {"width": 3.5, "height": 2.2, "depth": 0.1, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, 2.1500000000000004, 4.7], "rotation": [-0.0, 0.0, -0.0], "scale": [3.5, 2.2, 0.1]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "facade_2", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wall"}}, "material": "wall", "materialLayers": ["wall"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(232, 180, 64, 1.0)", "secondaryAlbedo": "rgba(217, 162, 50, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_facade_2_72.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "facade_2", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wall"}};
  (nodes["shell"] ?? root).add(node_facade_2_72);
  nodes["facade_2"] = node_facade_2_72;
  const mesh_facade_2_72Geometry = endpoint_facade_2_72
    ? new THREE.CylinderGeometry(endpoint_facade_2_72.endRadius, endpoint_facade_2_72.baseRadius, endpoint_facade_2_72.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_facade_2_72) {
    mesh_facade_2_72Geometry.scale(3.5, 2.2, 0.1);
  }
  const mesh_facade_2_72 = new THREE.Mesh(
    mesh_facade_2_72Geometry,
    materialMap["wall"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_facade_2_72.name = "Upper floor front wall";
  if (endpoint_facade_2_72) {
    mesh_facade_2_72.position.copy(endpoint_facade_2_72.midpoint);
    mesh_facade_2_72.quaternion.copy(endpoint_facade_2_72.quaternion);
  }
  mesh_facade_2_72.castShadow = options.castShadow ?? true;
  mesh_facade_2_72.receiveShadow = options.receiveShadow ?? true;
  mesh_facade_2_72.userData.sculptComponent = {"id": "facade_2", "name": "Upper floor front wall", "level": "macro", "role": "body", "importance": 0.8, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shell", "attachment": null, "dimensions": {"width": 3.5, "height": 2.2, "depth": 0.1, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, 2.1500000000000004, 4.7], "rotation": [-0.0, 0.0, -0.0], "scale": [3.5, 2.2, 0.1]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "facade_2", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wall"}}, "material": "wall", "materialLayers": ["wall"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(232, 180, 64, 1.0)", "secondaryAlbedo": "rgba(217, 162, 50, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_facade_2_72.add(mesh_facade_2_72);
  meshes["facade_2"] = mesh_facade_2_72;
  colliders["facade_2"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["facade_2"] ??= [];
  destructionGroups["facade_2"].push(node_facade_2_72);

  const endpoint_door_2_73 = makeAttachmentEndpoint(null);
  const node_door_2_73 = new THREE.Group();
  node_door_2_73.name = "Double wooden door__pivot";
  node_door_2_73.scale.set(1, 1, 1);
  if (endpoint_door_2_73) {
    node_door_2_73.position.copy(endpoint_door_2_73.start);
    node_door_2_73.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_door_2_73.position.set(0.0, 2.0500000000000007, 4.76);
    node_door_2_73.rotation.set(-0.0, 0.0, -0.0);
  }
  node_door_2_73.userData.sculptComponent = {"id": "door_2", "name": "Double wooden door", "level": "meso", "role": "body", "importance": 0.8, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shell", "attachment": null, "dimensions": {"width": 1.0, "height": 1.8, "depth": 0.05, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, 2.0500000000000007, 4.76], "rotation": [-0.0, 0.0, -0.0], "scale": [1.0, 1.8, 0.05]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "door_2", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "door"}}, "material": "door", "materialLayers": ["door"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(122, 68, 40, 1.0)", "secondaryAlbedo": "rgba(122, 68, 40, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_door_2_73.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "door_2", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "door"}};
  (nodes["shell"] ?? root).add(node_door_2_73);
  nodes["door_2"] = node_door_2_73;
  const mesh_door_2_73Geometry = endpoint_door_2_73
    ? new THREE.CylinderGeometry(endpoint_door_2_73.endRadius, endpoint_door_2_73.baseRadius, endpoint_door_2_73.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_door_2_73) {
    mesh_door_2_73Geometry.scale(1.0, 1.8, 0.05);
  }
  const mesh_door_2_73 = new THREE.Mesh(
    mesh_door_2_73Geometry,
    materialMap["door"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_door_2_73.name = "Double wooden door";
  if (endpoint_door_2_73) {
    mesh_door_2_73.position.copy(endpoint_door_2_73.midpoint);
    mesh_door_2_73.quaternion.copy(endpoint_door_2_73.quaternion);
  }
  mesh_door_2_73.castShadow = options.castShadow ?? true;
  mesh_door_2_73.receiveShadow = options.receiveShadow ?? true;
  mesh_door_2_73.userData.sculptComponent = {"id": "door_2", "name": "Double wooden door", "level": "meso", "role": "body", "importance": 0.8, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shell", "attachment": null, "dimensions": {"width": 1.0, "height": 1.8, "depth": 0.05, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, 2.0500000000000007, 4.76], "rotation": [-0.0, 0.0, -0.0], "scale": [1.0, 1.8, 0.05]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "door_2", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "door"}}, "material": "door", "materialLayers": ["door"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(122, 68, 40, 1.0)", "secondaryAlbedo": "rgba(122, 68, 40, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_door_2_73.add(mesh_door_2_73);
  meshes["door_2"] = mesh_door_2_73;
  colliders["door_2"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["door_2"] ??= [];
  destructionGroups["door_2"].push(node_door_2_73);

  const endpoint_shutter_2_0_74 = makeAttachmentEndpoint(null);
  const node_shutter_2_0_74 = new THREE.Group();
  node_shutter_2_0_74.name = "Open green louvred shutter__pivot";
  node_shutter_2_0_74.scale.set(1, 1, 1);
  if (endpoint_shutter_2_0_74) {
    node_shutter_2_0_74.position.copy(endpoint_shutter_2_0_74.start);
    node_shutter_2_0_74.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_shutter_2_0_74.position.set(-0.85, 2.0500000000000007, 4.8);
    node_shutter_2_0_74.rotation.set(-0.0, 0.0, -0.0);
  }
  node_shutter_2_0_74.userData.sculptComponent = {"id": "shutter_2_0", "name": "Open green louvred shutter", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shell", "attachment": null, "dimensions": {"width": 0.5, "height": 1.8, "depth": 0.05, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.85, 2.0500000000000007, 4.8], "rotation": [-0.0, 0.0, -0.0], "scale": [0.5, 1.8, 0.05]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "shutter_2_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "shutter"}}, "material": "shutter", "materialLayers": ["shutter"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "louvre-2-0", "kind": "ridge", "description": "horizontal louvres"}], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(47, 91, 58, 1.0)", "secondaryAlbedo": "rgba(47, 91, 58, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_shutter_2_0_74.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "shutter_2_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "shutter"}};
  (nodes["shell"] ?? root).add(node_shutter_2_0_74);
  nodes["shutter_2_0"] = node_shutter_2_0_74;
  const mesh_shutter_2_0_74Geometry = endpoint_shutter_2_0_74
    ? new THREE.CylinderGeometry(endpoint_shutter_2_0_74.endRadius, endpoint_shutter_2_0_74.baseRadius, endpoint_shutter_2_0_74.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_shutter_2_0_74) {
    mesh_shutter_2_0_74Geometry.scale(0.5, 1.8, 0.05);
  }
  const mesh_shutter_2_0_74 = new THREE.Mesh(
    mesh_shutter_2_0_74Geometry,
    materialMap["shutter"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_shutter_2_0_74.name = "Open green louvred shutter";
  if (endpoint_shutter_2_0_74) {
    mesh_shutter_2_0_74.position.copy(endpoint_shutter_2_0_74.midpoint);
    mesh_shutter_2_0_74.quaternion.copy(endpoint_shutter_2_0_74.quaternion);
  }
  mesh_shutter_2_0_74.castShadow = options.castShadow ?? true;
  mesh_shutter_2_0_74.receiveShadow = options.receiveShadow ?? true;
  mesh_shutter_2_0_74.userData.sculptComponent = {"id": "shutter_2_0", "name": "Open green louvred shutter", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shell", "attachment": null, "dimensions": {"width": 0.5, "height": 1.8, "depth": 0.05, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.85, 2.0500000000000007, 4.8], "rotation": [-0.0, 0.0, -0.0], "scale": [0.5, 1.8, 0.05]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "shutter_2_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "shutter"}}, "material": "shutter", "materialLayers": ["shutter"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "louvre-2-0", "kind": "ridge", "description": "horizontal louvres"}], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(47, 91, 58, 1.0)", "secondaryAlbedo": "rgba(47, 91, 58, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_shutter_2_0_74.add(mesh_shutter_2_0_74);
  meshes["shutter_2_0"] = mesh_shutter_2_0_74;
  colliders["shutter_2_0"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["shutter_2_0"] ??= [];
  destructionGroups["shutter_2_0"].push(node_shutter_2_0_74);

  const endpoint_shutter_2_1_75 = makeAttachmentEndpoint(null);
  const node_shutter_2_1_75 = new THREE.Group();
  node_shutter_2_1_75.name = "Open green louvred shutter__pivot";
  node_shutter_2_1_75.scale.set(1, 1, 1);
  if (endpoint_shutter_2_1_75) {
    node_shutter_2_1_75.position.copy(endpoint_shutter_2_1_75.start);
    node_shutter_2_1_75.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_shutter_2_1_75.position.set(0.85, 2.0500000000000007, 4.8);
    node_shutter_2_1_75.rotation.set(-0.0, 0.0, -0.0);
  }
  node_shutter_2_1_75.userData.sculptComponent = {"id": "shutter_2_1", "name": "Open green louvred shutter", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shell", "attachment": null, "dimensions": {"width": 0.5, "height": 1.8, "depth": 0.05, "units": "m", "confidence": 0.8}, "transform": {"position": [0.85, 2.0500000000000007, 4.8], "rotation": [-0.0, 0.0, -0.0], "scale": [0.5, 1.8, 0.05]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "shutter_2_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "shutter"}}, "material": "shutter", "materialLayers": ["shutter"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "louvre-2-1", "kind": "ridge", "description": "horizontal louvres"}], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(47, 91, 58, 1.0)", "secondaryAlbedo": "rgba(47, 91, 58, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_shutter_2_1_75.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "shutter_2_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "shutter"}};
  (nodes["shell"] ?? root).add(node_shutter_2_1_75);
  nodes["shutter_2_1"] = node_shutter_2_1_75;
  const mesh_shutter_2_1_75Geometry = endpoint_shutter_2_1_75
    ? new THREE.CylinderGeometry(endpoint_shutter_2_1_75.endRadius, endpoint_shutter_2_1_75.baseRadius, endpoint_shutter_2_1_75.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_shutter_2_1_75) {
    mesh_shutter_2_1_75Geometry.scale(0.5, 1.8, 0.05);
  }
  const mesh_shutter_2_1_75 = new THREE.Mesh(
    mesh_shutter_2_1_75Geometry,
    materialMap["shutter"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_shutter_2_1_75.name = "Open green louvred shutter";
  if (endpoint_shutter_2_1_75) {
    mesh_shutter_2_1_75.position.copy(endpoint_shutter_2_1_75.midpoint);
    mesh_shutter_2_1_75.quaternion.copy(endpoint_shutter_2_1_75.quaternion);
  }
  mesh_shutter_2_1_75.castShadow = options.castShadow ?? true;
  mesh_shutter_2_1_75.receiveShadow = options.receiveShadow ?? true;
  mesh_shutter_2_1_75.userData.sculptComponent = {"id": "shutter_2_1", "name": "Open green louvred shutter", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shell", "attachment": null, "dimensions": {"width": 0.5, "height": 1.8, "depth": 0.05, "units": "m", "confidence": 0.8}, "transform": {"position": [0.85, 2.0500000000000007, 4.8], "rotation": [-0.0, 0.0, -0.0], "scale": [0.5, 1.8, 0.05]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "shutter_2_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "shutter"}}, "material": "shutter", "materialLayers": ["shutter"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "louvre-2-1", "kind": "ridge", "description": "horizontal louvres"}], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(47, 91, 58, 1.0)", "secondaryAlbedo": "rgba(47, 91, 58, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_shutter_2_1_75.add(mesh_shutter_2_1_75);
  meshes["shutter_2_1"] = mesh_shutter_2_1_75;
  colliders["shutter_2_1"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["shutter_2_1"] ??= [];
  destructionGroups["shutter_2_1"].push(node_shutter_2_1_75);

  const endpoint_rail_2_76 = makeAttachmentEndpoint(null);
  const node_rail_2_76 = new THREE.Group();
  node_rail_2_76.name = "Balustrade top rail__pivot";
  node_rail_2_76.scale.set(1, 1, 1);
  if (endpoint_rail_2_76) {
    node_rail_2_76.position.copy(endpoint_rail_2_76.start);
    node_rail_2_76.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_rail_2_76.position.set(0.0, 0.9499999999999993, 0.3);
    node_rail_2_76.rotation.set(-0.0, 0.0, -0.0);
  }
  node_rail_2_76.userData.sculptComponent = {"id": "rail_2", "name": "Balustrade top rail", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab_2", "attachment": null, "dimensions": {"width": 3.7, "height": 0.08, "depth": 0.12, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, 0.9499999999999993, 0.3], "rotation": [-0.0, 0.0, -0.0], "scale": [3.7, 0.08, 0.12]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "rail_2", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "trim"}}, "material": "trim", "materialLayers": ["trim"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(239, 226, 198, 1.0)", "secondaryAlbedo": "rgba(239, 226, 198, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_rail_2_76.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "rail_2", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "trim"}};
  (nodes["slab_2"] ?? root).add(node_rail_2_76);
  nodes["rail_2"] = node_rail_2_76;
  const mesh_rail_2_76Geometry = endpoint_rail_2_76
    ? new THREE.CylinderGeometry(endpoint_rail_2_76.endRadius, endpoint_rail_2_76.baseRadius, endpoint_rail_2_76.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_rail_2_76) {
    mesh_rail_2_76Geometry.scale(3.7, 0.08, 0.12);
  }
  const mesh_rail_2_76 = new THREE.Mesh(
    mesh_rail_2_76Geometry,
    materialMap["trim"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_rail_2_76.name = "Balustrade top rail";
  if (endpoint_rail_2_76) {
    mesh_rail_2_76.position.copy(endpoint_rail_2_76.midpoint);
    mesh_rail_2_76.quaternion.copy(endpoint_rail_2_76.quaternion);
  }
  mesh_rail_2_76.castShadow = options.castShadow ?? true;
  mesh_rail_2_76.receiveShadow = options.receiveShadow ?? true;
  mesh_rail_2_76.userData.sculptComponent = {"id": "rail_2", "name": "Balustrade top rail", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab_2", "attachment": null, "dimensions": {"width": 3.7, "height": 0.08, "depth": 0.12, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, 0.9499999999999993, 0.3], "rotation": [-0.0, 0.0, -0.0], "scale": [3.7, 0.08, 0.12]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "rail_2", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "trim"}}, "material": "trim", "materialLayers": ["trim"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(239, 226, 198, 1.0)", "secondaryAlbedo": "rgba(239, 226, 198, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_rail_2_76.add(mesh_rail_2_76);
  meshes["rail_2"] = mesh_rail_2_76;
  colliders["rail_2"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["rail_2"] ??= [];
  destructionGroups["rail_2"].push(node_rail_2_76);

  const attachment_baluster_2_0_77 = {"parentId": "slab_2", "parentSocket": "slab_2-surface", "localStart": [-1.6, 0.09999999999999998, 0.3], "localEnd": [-1.6, 0.9, 0.3], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.045, "endRadius": 0.045, "evidenceRefs": ["full-object"]};
  const endpoint_baluster_2_0_77 = makeAttachmentEndpoint(attachment_baluster_2_0_77);
  const node_baluster_2_0_77 = new THREE.Group();
  node_baluster_2_0_77.name = "Turned baluster__pivot";
  node_baluster_2_0_77.scale.set(1, 1, 1);
  if (endpoint_baluster_2_0_77) {
    node_baluster_2_0_77.position.copy(endpoint_baluster_2_0_77.start);
    node_baluster_2_0_77.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_baluster_2_0_77.position.set(-1.6, 0.5, 0.3);
    node_baluster_2_0_77.rotation.set(0.0, 0.0, 0.0);
  }
  node_baluster_2_0_77.userData.sculptComponent = {"id": "baluster_2_0", "name": "Turned baluster", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab_2", "attachment": {"parentId": "slab_2", "parentSocket": "slab_2-surface", "localStart": [-1.6, 0.09999999999999998, 0.3], "localEnd": [-1.6, 0.9, 0.3], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.045, "endRadius": 0.045, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.09, "height": 0.8, "depth": 0.09, "units": "m", "confidence": 0.8}, "transform": {"position": [-1.6, 0.5, 0.3], "rotation": [0, 0, 0], "scale": [0.09, 0.8, 0.09]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "baluster_2_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "trim"}}, "material": "trim", "materialLayers": ["trim"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(239, 226, 198, 1.0)", "secondaryAlbedo": "rgba(239, 226, 198, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_baluster_2_0_77.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "baluster_2_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "trim"}};
  (nodes["slab_2"] ?? root).add(node_baluster_2_0_77);
  nodes["baluster_2_0"] = node_baluster_2_0_77;
  const mesh_baluster_2_0_77Geometry = endpoint_baluster_2_0_77
    ? new THREE.CylinderGeometry(endpoint_baluster_2_0_77.endRadius, endpoint_baluster_2_0_77.baseRadius, endpoint_baluster_2_0_77.length, 16, 6)
    : new THREE.CylinderGeometry(0.5, 0.5, 1, 24, 8);
  if (!endpoint_baluster_2_0_77) {
    mesh_baluster_2_0_77Geometry.scale(0.09, 0.8, 0.09);
  }
  const mesh_baluster_2_0_77 = new THREE.Mesh(
    mesh_baluster_2_0_77Geometry,
    materialMap["trim"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_baluster_2_0_77.name = "Turned baluster";
  if (endpoint_baluster_2_0_77) {
    mesh_baluster_2_0_77.position.copy(endpoint_baluster_2_0_77.midpoint);
    mesh_baluster_2_0_77.quaternion.copy(endpoint_baluster_2_0_77.quaternion);
  }
  mesh_baluster_2_0_77.castShadow = options.castShadow ?? true;
  mesh_baluster_2_0_77.receiveShadow = options.receiveShadow ?? true;
  mesh_baluster_2_0_77.userData.sculptComponent = {"id": "baluster_2_0", "name": "Turned baluster", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab_2", "attachment": {"parentId": "slab_2", "parentSocket": "slab_2-surface", "localStart": [-1.6, 0.09999999999999998, 0.3], "localEnd": [-1.6, 0.9, 0.3], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.045, "endRadius": 0.045, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.09, "height": 0.8, "depth": 0.09, "units": "m", "confidence": 0.8}, "transform": {"position": [-1.6, 0.5, 0.3], "rotation": [0, 0, 0], "scale": [0.09, 0.8, 0.09]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "baluster_2_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "trim"}}, "material": "trim", "materialLayers": ["trim"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(239, 226, 198, 1.0)", "secondaryAlbedo": "rgba(239, 226, 198, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_baluster_2_0_77.add(mesh_baluster_2_0_77);
  meshes["baluster_2_0"] = mesh_baluster_2_0_77;
  colliders["baluster_2_0"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["baluster_2_0"] ??= [];
  destructionGroups["baluster_2_0"].push(node_baluster_2_0_77);

  const attachment_baluster_2_1_78 = {"parentId": "slab_2", "parentSocket": "slab_2-surface", "localStart": [-1.28, 0.09999999999999998, 0.3], "localEnd": [-1.28, 0.9, 0.3], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.045, "endRadius": 0.045, "evidenceRefs": ["full-object"]};
  const endpoint_baluster_2_1_78 = makeAttachmentEndpoint(attachment_baluster_2_1_78);
  const node_baluster_2_1_78 = new THREE.Group();
  node_baluster_2_1_78.name = "Turned baluster__pivot";
  node_baluster_2_1_78.scale.set(1, 1, 1);
  if (endpoint_baluster_2_1_78) {
    node_baluster_2_1_78.position.copy(endpoint_baluster_2_1_78.start);
    node_baluster_2_1_78.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_baluster_2_1_78.position.set(-1.28, 0.5, 0.3);
    node_baluster_2_1_78.rotation.set(0.0, 0.0, 0.0);
  }
  node_baluster_2_1_78.userData.sculptComponent = {"id": "baluster_2_1", "name": "Turned baluster", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab_2", "attachment": {"parentId": "slab_2", "parentSocket": "slab_2-surface", "localStart": [-1.28, 0.09999999999999998, 0.3], "localEnd": [-1.28, 0.9, 0.3], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.045, "endRadius": 0.045, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.09, "height": 0.8, "depth": 0.09, "units": "m", "confidence": 0.8}, "transform": {"position": [-1.28, 0.5, 0.3], "rotation": [0, 0, 0], "scale": [0.09, 0.8, 0.09]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "baluster_2_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "trim"}}, "material": "trim", "materialLayers": ["trim"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(239, 226, 198, 1.0)", "secondaryAlbedo": "rgba(239, 226, 198, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_baluster_2_1_78.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "baluster_2_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "trim"}};
  (nodes["slab_2"] ?? root).add(node_baluster_2_1_78);
  nodes["baluster_2_1"] = node_baluster_2_1_78;
  const mesh_baluster_2_1_78Geometry = endpoint_baluster_2_1_78
    ? new THREE.CylinderGeometry(endpoint_baluster_2_1_78.endRadius, endpoint_baluster_2_1_78.baseRadius, endpoint_baluster_2_1_78.length, 16, 6)
    : new THREE.CylinderGeometry(0.5, 0.5, 1, 24, 8);
  if (!endpoint_baluster_2_1_78) {
    mesh_baluster_2_1_78Geometry.scale(0.09, 0.8, 0.09);
  }
  const mesh_baluster_2_1_78 = new THREE.Mesh(
    mesh_baluster_2_1_78Geometry,
    materialMap["trim"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_baluster_2_1_78.name = "Turned baluster";
  if (endpoint_baluster_2_1_78) {
    mesh_baluster_2_1_78.position.copy(endpoint_baluster_2_1_78.midpoint);
    mesh_baluster_2_1_78.quaternion.copy(endpoint_baluster_2_1_78.quaternion);
  }
  mesh_baluster_2_1_78.castShadow = options.castShadow ?? true;
  mesh_baluster_2_1_78.receiveShadow = options.receiveShadow ?? true;
  mesh_baluster_2_1_78.userData.sculptComponent = {"id": "baluster_2_1", "name": "Turned baluster", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab_2", "attachment": {"parentId": "slab_2", "parentSocket": "slab_2-surface", "localStart": [-1.28, 0.09999999999999998, 0.3], "localEnd": [-1.28, 0.9, 0.3], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.045, "endRadius": 0.045, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.09, "height": 0.8, "depth": 0.09, "units": "m", "confidence": 0.8}, "transform": {"position": [-1.28, 0.5, 0.3], "rotation": [0, 0, 0], "scale": [0.09, 0.8, 0.09]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "baluster_2_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "trim"}}, "material": "trim", "materialLayers": ["trim"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(239, 226, 198, 1.0)", "secondaryAlbedo": "rgba(239, 226, 198, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_baluster_2_1_78.add(mesh_baluster_2_1_78);
  meshes["baluster_2_1"] = mesh_baluster_2_1_78;
  colliders["baluster_2_1"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["baluster_2_1"] ??= [];
  destructionGroups["baluster_2_1"].push(node_baluster_2_1_78);

  const attachment_baluster_2_2_79 = {"parentId": "slab_2", "parentSocket": "slab_2-surface", "localStart": [-0.9600000000000001, 0.09999999999999998, 0.3], "localEnd": [-0.9600000000000001, 0.9, 0.3], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.045, "endRadius": 0.045, "evidenceRefs": ["full-object"]};
  const endpoint_baluster_2_2_79 = makeAttachmentEndpoint(attachment_baluster_2_2_79);
  const node_baluster_2_2_79 = new THREE.Group();
  node_baluster_2_2_79.name = "Turned baluster__pivot";
  node_baluster_2_2_79.scale.set(1, 1, 1);
  if (endpoint_baluster_2_2_79) {
    node_baluster_2_2_79.position.copy(endpoint_baluster_2_2_79.start);
    node_baluster_2_2_79.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_baluster_2_2_79.position.set(-0.9600000000000001, 0.5, 0.3);
    node_baluster_2_2_79.rotation.set(0.0, 0.0, 0.0);
  }
  node_baluster_2_2_79.userData.sculptComponent = {"id": "baluster_2_2", "name": "Turned baluster", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab_2", "attachment": {"parentId": "slab_2", "parentSocket": "slab_2-surface", "localStart": [-0.9600000000000001, 0.09999999999999998, 0.3], "localEnd": [-0.9600000000000001, 0.9, 0.3], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.045, "endRadius": 0.045, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.09, "height": 0.8, "depth": 0.09, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.9600000000000001, 0.5, 0.3], "rotation": [0, 0, 0], "scale": [0.09, 0.8, 0.09]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "baluster_2_2", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "trim"}}, "material": "trim", "materialLayers": ["trim"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(239, 226, 198, 1.0)", "secondaryAlbedo": "rgba(239, 226, 198, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_baluster_2_2_79.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "baluster_2_2", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "trim"}};
  (nodes["slab_2"] ?? root).add(node_baluster_2_2_79);
  nodes["baluster_2_2"] = node_baluster_2_2_79;
  const mesh_baluster_2_2_79Geometry = endpoint_baluster_2_2_79
    ? new THREE.CylinderGeometry(endpoint_baluster_2_2_79.endRadius, endpoint_baluster_2_2_79.baseRadius, endpoint_baluster_2_2_79.length, 16, 6)
    : new THREE.CylinderGeometry(0.5, 0.5, 1, 24, 8);
  if (!endpoint_baluster_2_2_79) {
    mesh_baluster_2_2_79Geometry.scale(0.09, 0.8, 0.09);
  }
  const mesh_baluster_2_2_79 = new THREE.Mesh(
    mesh_baluster_2_2_79Geometry,
    materialMap["trim"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_baluster_2_2_79.name = "Turned baluster";
  if (endpoint_baluster_2_2_79) {
    mesh_baluster_2_2_79.position.copy(endpoint_baluster_2_2_79.midpoint);
    mesh_baluster_2_2_79.quaternion.copy(endpoint_baluster_2_2_79.quaternion);
  }
  mesh_baluster_2_2_79.castShadow = options.castShadow ?? true;
  mesh_baluster_2_2_79.receiveShadow = options.receiveShadow ?? true;
  mesh_baluster_2_2_79.userData.sculptComponent = {"id": "baluster_2_2", "name": "Turned baluster", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab_2", "attachment": {"parentId": "slab_2", "parentSocket": "slab_2-surface", "localStart": [-0.9600000000000001, 0.09999999999999998, 0.3], "localEnd": [-0.9600000000000001, 0.9, 0.3], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.045, "endRadius": 0.045, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.09, "height": 0.8, "depth": 0.09, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.9600000000000001, 0.5, 0.3], "rotation": [0, 0, 0], "scale": [0.09, 0.8, 0.09]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "baluster_2_2", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "trim"}}, "material": "trim", "materialLayers": ["trim"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(239, 226, 198, 1.0)", "secondaryAlbedo": "rgba(239, 226, 198, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_baluster_2_2_79.add(mesh_baluster_2_2_79);
  meshes["baluster_2_2"] = mesh_baluster_2_2_79;
  colliders["baluster_2_2"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["baluster_2_2"] ??= [];
  destructionGroups["baluster_2_2"].push(node_baluster_2_2_79);

  const attachment_baluster_2_3_80 = {"parentId": "slab_2", "parentSocket": "slab_2-surface", "localStart": [-0.6400000000000001, 0.09999999999999998, 0.3], "localEnd": [-0.6400000000000001, 0.9, 0.3], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.045, "endRadius": 0.045, "evidenceRefs": ["full-object"]};
  const endpoint_baluster_2_3_80 = makeAttachmentEndpoint(attachment_baluster_2_3_80);
  const node_baluster_2_3_80 = new THREE.Group();
  node_baluster_2_3_80.name = "Turned baluster__pivot";
  node_baluster_2_3_80.scale.set(1, 1, 1);
  if (endpoint_baluster_2_3_80) {
    node_baluster_2_3_80.position.copy(endpoint_baluster_2_3_80.start);
    node_baluster_2_3_80.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_baluster_2_3_80.position.set(-0.6400000000000001, 0.5, 0.3);
    node_baluster_2_3_80.rotation.set(0.0, 0.0, 0.0);
  }
  node_baluster_2_3_80.userData.sculptComponent = {"id": "baluster_2_3", "name": "Turned baluster", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab_2", "attachment": {"parentId": "slab_2", "parentSocket": "slab_2-surface", "localStart": [-0.6400000000000001, 0.09999999999999998, 0.3], "localEnd": [-0.6400000000000001, 0.9, 0.3], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.045, "endRadius": 0.045, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.09, "height": 0.8, "depth": 0.09, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.6400000000000001, 0.5, 0.3], "rotation": [0, 0, 0], "scale": [0.09, 0.8, 0.09]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "baluster_2_3", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "trim"}}, "material": "trim", "materialLayers": ["trim"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(239, 226, 198, 1.0)", "secondaryAlbedo": "rgba(239, 226, 198, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_baluster_2_3_80.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "baluster_2_3", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "trim"}};
  (nodes["slab_2"] ?? root).add(node_baluster_2_3_80);
  nodes["baluster_2_3"] = node_baluster_2_3_80;
  const mesh_baluster_2_3_80Geometry = endpoint_baluster_2_3_80
    ? new THREE.CylinderGeometry(endpoint_baluster_2_3_80.endRadius, endpoint_baluster_2_3_80.baseRadius, endpoint_baluster_2_3_80.length, 16, 6)
    : new THREE.CylinderGeometry(0.5, 0.5, 1, 24, 8);
  if (!endpoint_baluster_2_3_80) {
    mesh_baluster_2_3_80Geometry.scale(0.09, 0.8, 0.09);
  }
  const mesh_baluster_2_3_80 = new THREE.Mesh(
    mesh_baluster_2_3_80Geometry,
    materialMap["trim"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_baluster_2_3_80.name = "Turned baluster";
  if (endpoint_baluster_2_3_80) {
    mesh_baluster_2_3_80.position.copy(endpoint_baluster_2_3_80.midpoint);
    mesh_baluster_2_3_80.quaternion.copy(endpoint_baluster_2_3_80.quaternion);
  }
  mesh_baluster_2_3_80.castShadow = options.castShadow ?? true;
  mesh_baluster_2_3_80.receiveShadow = options.receiveShadow ?? true;
  mesh_baluster_2_3_80.userData.sculptComponent = {"id": "baluster_2_3", "name": "Turned baluster", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab_2", "attachment": {"parentId": "slab_2", "parentSocket": "slab_2-surface", "localStart": [-0.6400000000000001, 0.09999999999999998, 0.3], "localEnd": [-0.6400000000000001, 0.9, 0.3], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.045, "endRadius": 0.045, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.09, "height": 0.8, "depth": 0.09, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.6400000000000001, 0.5, 0.3], "rotation": [0, 0, 0], "scale": [0.09, 0.8, 0.09]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "baluster_2_3", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "trim"}}, "material": "trim", "materialLayers": ["trim"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(239, 226, 198, 1.0)", "secondaryAlbedo": "rgba(239, 226, 198, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_baluster_2_3_80.add(mesh_baluster_2_3_80);
  meshes["baluster_2_3"] = mesh_baluster_2_3_80;
  colliders["baluster_2_3"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["baluster_2_3"] ??= [];
  destructionGroups["baluster_2_3"].push(node_baluster_2_3_80);

  const attachment_baluster_2_4_81 = {"parentId": "slab_2", "parentSocket": "slab_2-surface", "localStart": [-0.32000000000000006, 0.09999999999999998, 0.3], "localEnd": [-0.32000000000000006, 0.9, 0.3], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.045, "endRadius": 0.045, "evidenceRefs": ["full-object"]};
  const endpoint_baluster_2_4_81 = makeAttachmentEndpoint(attachment_baluster_2_4_81);
  const node_baluster_2_4_81 = new THREE.Group();
  node_baluster_2_4_81.name = "Turned baluster__pivot";
  node_baluster_2_4_81.scale.set(1, 1, 1);
  if (endpoint_baluster_2_4_81) {
    node_baluster_2_4_81.position.copy(endpoint_baluster_2_4_81.start);
    node_baluster_2_4_81.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_baluster_2_4_81.position.set(-0.32000000000000006, 0.5, 0.3);
    node_baluster_2_4_81.rotation.set(0.0, 0.0, 0.0);
  }
  node_baluster_2_4_81.userData.sculptComponent = {"id": "baluster_2_4", "name": "Turned baluster", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab_2", "attachment": {"parentId": "slab_2", "parentSocket": "slab_2-surface", "localStart": [-0.32000000000000006, 0.09999999999999998, 0.3], "localEnd": [-0.32000000000000006, 0.9, 0.3], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.045, "endRadius": 0.045, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.09, "height": 0.8, "depth": 0.09, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.32000000000000006, 0.5, 0.3], "rotation": [0, 0, 0], "scale": [0.09, 0.8, 0.09]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "baluster_2_4", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "trim"}}, "material": "trim", "materialLayers": ["trim"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(239, 226, 198, 1.0)", "secondaryAlbedo": "rgba(239, 226, 198, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_baluster_2_4_81.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "baluster_2_4", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "trim"}};
  (nodes["slab_2"] ?? root).add(node_baluster_2_4_81);
  nodes["baluster_2_4"] = node_baluster_2_4_81;
  const mesh_baluster_2_4_81Geometry = endpoint_baluster_2_4_81
    ? new THREE.CylinderGeometry(endpoint_baluster_2_4_81.endRadius, endpoint_baluster_2_4_81.baseRadius, endpoint_baluster_2_4_81.length, 16, 6)
    : new THREE.CylinderGeometry(0.5, 0.5, 1, 24, 8);
  if (!endpoint_baluster_2_4_81) {
    mesh_baluster_2_4_81Geometry.scale(0.09, 0.8, 0.09);
  }
  const mesh_baluster_2_4_81 = new THREE.Mesh(
    mesh_baluster_2_4_81Geometry,
    materialMap["trim"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_baluster_2_4_81.name = "Turned baluster";
  if (endpoint_baluster_2_4_81) {
    mesh_baluster_2_4_81.position.copy(endpoint_baluster_2_4_81.midpoint);
    mesh_baluster_2_4_81.quaternion.copy(endpoint_baluster_2_4_81.quaternion);
  }
  mesh_baluster_2_4_81.castShadow = options.castShadow ?? true;
  mesh_baluster_2_4_81.receiveShadow = options.receiveShadow ?? true;
  mesh_baluster_2_4_81.userData.sculptComponent = {"id": "baluster_2_4", "name": "Turned baluster", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab_2", "attachment": {"parentId": "slab_2", "parentSocket": "slab_2-surface", "localStart": [-0.32000000000000006, 0.09999999999999998, 0.3], "localEnd": [-0.32000000000000006, 0.9, 0.3], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.045, "endRadius": 0.045, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.09, "height": 0.8, "depth": 0.09, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.32000000000000006, 0.5, 0.3], "rotation": [0, 0, 0], "scale": [0.09, 0.8, 0.09]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "baluster_2_4", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "trim"}}, "material": "trim", "materialLayers": ["trim"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(239, 226, 198, 1.0)", "secondaryAlbedo": "rgba(239, 226, 198, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_baluster_2_4_81.add(mesh_baluster_2_4_81);
  meshes["baluster_2_4"] = mesh_baluster_2_4_81;
  colliders["baluster_2_4"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["baluster_2_4"] ??= [];
  destructionGroups["baluster_2_4"].push(node_baluster_2_4_81);

  const attachment_baluster_2_5_82 = {"parentId": "slab_2", "parentSocket": "slab_2-surface", "localStart": [0.0, 0.09999999999999998, 0.3], "localEnd": [0.0, 0.9, 0.3], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.045, "endRadius": 0.045, "evidenceRefs": ["full-object"]};
  const endpoint_baluster_2_5_82 = makeAttachmentEndpoint(attachment_baluster_2_5_82);
  const node_baluster_2_5_82 = new THREE.Group();
  node_baluster_2_5_82.name = "Turned baluster__pivot";
  node_baluster_2_5_82.scale.set(1, 1, 1);
  if (endpoint_baluster_2_5_82) {
    node_baluster_2_5_82.position.copy(endpoint_baluster_2_5_82.start);
    node_baluster_2_5_82.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_baluster_2_5_82.position.set(0.0, 0.5, 0.3);
    node_baluster_2_5_82.rotation.set(0.0, 0.0, 0.0);
  }
  node_baluster_2_5_82.userData.sculptComponent = {"id": "baluster_2_5", "name": "Turned baluster", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab_2", "attachment": {"parentId": "slab_2", "parentSocket": "slab_2-surface", "localStart": [0.0, 0.09999999999999998, 0.3], "localEnd": [0.0, 0.9, 0.3], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.045, "endRadius": 0.045, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.09, "height": 0.8, "depth": 0.09, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, 0.5, 0.3], "rotation": [0, 0, 0], "scale": [0.09, 0.8, 0.09]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "baluster_2_5", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "trim"}}, "material": "trim", "materialLayers": ["trim"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(239, 226, 198, 1.0)", "secondaryAlbedo": "rgba(239, 226, 198, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_baluster_2_5_82.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "baluster_2_5", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "trim"}};
  (nodes["slab_2"] ?? root).add(node_baluster_2_5_82);
  nodes["baluster_2_5"] = node_baluster_2_5_82;
  const mesh_baluster_2_5_82Geometry = endpoint_baluster_2_5_82
    ? new THREE.CylinderGeometry(endpoint_baluster_2_5_82.endRadius, endpoint_baluster_2_5_82.baseRadius, endpoint_baluster_2_5_82.length, 16, 6)
    : new THREE.CylinderGeometry(0.5, 0.5, 1, 24, 8);
  if (!endpoint_baluster_2_5_82) {
    mesh_baluster_2_5_82Geometry.scale(0.09, 0.8, 0.09);
  }
  const mesh_baluster_2_5_82 = new THREE.Mesh(
    mesh_baluster_2_5_82Geometry,
    materialMap["trim"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_baluster_2_5_82.name = "Turned baluster";
  if (endpoint_baluster_2_5_82) {
    mesh_baluster_2_5_82.position.copy(endpoint_baluster_2_5_82.midpoint);
    mesh_baluster_2_5_82.quaternion.copy(endpoint_baluster_2_5_82.quaternion);
  }
  mesh_baluster_2_5_82.castShadow = options.castShadow ?? true;
  mesh_baluster_2_5_82.receiveShadow = options.receiveShadow ?? true;
  mesh_baluster_2_5_82.userData.sculptComponent = {"id": "baluster_2_5", "name": "Turned baluster", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab_2", "attachment": {"parentId": "slab_2", "parentSocket": "slab_2-surface", "localStart": [0.0, 0.09999999999999998, 0.3], "localEnd": [0.0, 0.9, 0.3], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.045, "endRadius": 0.045, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.09, "height": 0.8, "depth": 0.09, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, 0.5, 0.3], "rotation": [0, 0, 0], "scale": [0.09, 0.8, 0.09]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "baluster_2_5", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "trim"}}, "material": "trim", "materialLayers": ["trim"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(239, 226, 198, 1.0)", "secondaryAlbedo": "rgba(239, 226, 198, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_baluster_2_5_82.add(mesh_baluster_2_5_82);
  meshes["baluster_2_5"] = mesh_baluster_2_5_82;
  colliders["baluster_2_5"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["baluster_2_5"] ??= [];
  destructionGroups["baluster_2_5"].push(node_baluster_2_5_82);

  const attachment_baluster_2_6_83 = {"parentId": "slab_2", "parentSocket": "slab_2-surface", "localStart": [0.31999999999999984, 0.09999999999999998, 0.3], "localEnd": [0.31999999999999984, 0.9, 0.3], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.045, "endRadius": 0.045, "evidenceRefs": ["full-object"]};
  const endpoint_baluster_2_6_83 = makeAttachmentEndpoint(attachment_baluster_2_6_83);
  const node_baluster_2_6_83 = new THREE.Group();
  node_baluster_2_6_83.name = "Turned baluster__pivot";
  node_baluster_2_6_83.scale.set(1, 1, 1);
  if (endpoint_baluster_2_6_83) {
    node_baluster_2_6_83.position.copy(endpoint_baluster_2_6_83.start);
    node_baluster_2_6_83.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_baluster_2_6_83.position.set(0.31999999999999984, 0.5, 0.3);
    node_baluster_2_6_83.rotation.set(0.0, 0.0, 0.0);
  }
  node_baluster_2_6_83.userData.sculptComponent = {"id": "baluster_2_6", "name": "Turned baluster", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab_2", "attachment": {"parentId": "slab_2", "parentSocket": "slab_2-surface", "localStart": [0.31999999999999984, 0.09999999999999998, 0.3], "localEnd": [0.31999999999999984, 0.9, 0.3], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.045, "endRadius": 0.045, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.09, "height": 0.8, "depth": 0.09, "units": "m", "confidence": 0.8}, "transform": {"position": [0.31999999999999984, 0.5, 0.3], "rotation": [0, 0, 0], "scale": [0.09, 0.8, 0.09]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "baluster_2_6", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "trim"}}, "material": "trim", "materialLayers": ["trim"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(239, 226, 198, 1.0)", "secondaryAlbedo": "rgba(239, 226, 198, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_baluster_2_6_83.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "baluster_2_6", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "trim"}};
  (nodes["slab_2"] ?? root).add(node_baluster_2_6_83);
  nodes["baluster_2_6"] = node_baluster_2_6_83;
  const mesh_baluster_2_6_83Geometry = endpoint_baluster_2_6_83
    ? new THREE.CylinderGeometry(endpoint_baluster_2_6_83.endRadius, endpoint_baluster_2_6_83.baseRadius, endpoint_baluster_2_6_83.length, 16, 6)
    : new THREE.CylinderGeometry(0.5, 0.5, 1, 24, 8);
  if (!endpoint_baluster_2_6_83) {
    mesh_baluster_2_6_83Geometry.scale(0.09, 0.8, 0.09);
  }
  const mesh_baluster_2_6_83 = new THREE.Mesh(
    mesh_baluster_2_6_83Geometry,
    materialMap["trim"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_baluster_2_6_83.name = "Turned baluster";
  if (endpoint_baluster_2_6_83) {
    mesh_baluster_2_6_83.position.copy(endpoint_baluster_2_6_83.midpoint);
    mesh_baluster_2_6_83.quaternion.copy(endpoint_baluster_2_6_83.quaternion);
  }
  mesh_baluster_2_6_83.castShadow = options.castShadow ?? true;
  mesh_baluster_2_6_83.receiveShadow = options.receiveShadow ?? true;
  mesh_baluster_2_6_83.userData.sculptComponent = {"id": "baluster_2_6", "name": "Turned baluster", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab_2", "attachment": {"parentId": "slab_2", "parentSocket": "slab_2-surface", "localStart": [0.31999999999999984, 0.09999999999999998, 0.3], "localEnd": [0.31999999999999984, 0.9, 0.3], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.045, "endRadius": 0.045, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.09, "height": 0.8, "depth": 0.09, "units": "m", "confidence": 0.8}, "transform": {"position": [0.31999999999999984, 0.5, 0.3], "rotation": [0, 0, 0], "scale": [0.09, 0.8, 0.09]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "baluster_2_6", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "trim"}}, "material": "trim", "materialLayers": ["trim"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(239, 226, 198, 1.0)", "secondaryAlbedo": "rgba(239, 226, 198, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_baluster_2_6_83.add(mesh_baluster_2_6_83);
  meshes["baluster_2_6"] = mesh_baluster_2_6_83;
  colliders["baluster_2_6"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["baluster_2_6"] ??= [];
  destructionGroups["baluster_2_6"].push(node_baluster_2_6_83);

  const attachment_baluster_2_7_84 = {"parentId": "slab_2", "parentSocket": "slab_2-surface", "localStart": [0.6400000000000001, 0.09999999999999998, 0.3], "localEnd": [0.6400000000000001, 0.9, 0.3], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.045, "endRadius": 0.045, "evidenceRefs": ["full-object"]};
  const endpoint_baluster_2_7_84 = makeAttachmentEndpoint(attachment_baluster_2_7_84);
  const node_baluster_2_7_84 = new THREE.Group();
  node_baluster_2_7_84.name = "Turned baluster__pivot";
  node_baluster_2_7_84.scale.set(1, 1, 1);
  if (endpoint_baluster_2_7_84) {
    node_baluster_2_7_84.position.copy(endpoint_baluster_2_7_84.start);
    node_baluster_2_7_84.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_baluster_2_7_84.position.set(0.6400000000000001, 0.5, 0.3);
    node_baluster_2_7_84.rotation.set(0.0, 0.0, 0.0);
  }
  node_baluster_2_7_84.userData.sculptComponent = {"id": "baluster_2_7", "name": "Turned baluster", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab_2", "attachment": {"parentId": "slab_2", "parentSocket": "slab_2-surface", "localStart": [0.6400000000000001, 0.09999999999999998, 0.3], "localEnd": [0.6400000000000001, 0.9, 0.3], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.045, "endRadius": 0.045, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.09, "height": 0.8, "depth": 0.09, "units": "m", "confidence": 0.8}, "transform": {"position": [0.6400000000000001, 0.5, 0.3], "rotation": [0, 0, 0], "scale": [0.09, 0.8, 0.09]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "baluster_2_7", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "trim"}}, "material": "trim", "materialLayers": ["trim"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(239, 226, 198, 1.0)", "secondaryAlbedo": "rgba(239, 226, 198, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_baluster_2_7_84.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "baluster_2_7", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "trim"}};
  (nodes["slab_2"] ?? root).add(node_baluster_2_7_84);
  nodes["baluster_2_7"] = node_baluster_2_7_84;
  const mesh_baluster_2_7_84Geometry = endpoint_baluster_2_7_84
    ? new THREE.CylinderGeometry(endpoint_baluster_2_7_84.endRadius, endpoint_baluster_2_7_84.baseRadius, endpoint_baluster_2_7_84.length, 16, 6)
    : new THREE.CylinderGeometry(0.5, 0.5, 1, 24, 8);
  if (!endpoint_baluster_2_7_84) {
    mesh_baluster_2_7_84Geometry.scale(0.09, 0.8, 0.09);
  }
  const mesh_baluster_2_7_84 = new THREE.Mesh(
    mesh_baluster_2_7_84Geometry,
    materialMap["trim"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_baluster_2_7_84.name = "Turned baluster";
  if (endpoint_baluster_2_7_84) {
    mesh_baluster_2_7_84.position.copy(endpoint_baluster_2_7_84.midpoint);
    mesh_baluster_2_7_84.quaternion.copy(endpoint_baluster_2_7_84.quaternion);
  }
  mesh_baluster_2_7_84.castShadow = options.castShadow ?? true;
  mesh_baluster_2_7_84.receiveShadow = options.receiveShadow ?? true;
  mesh_baluster_2_7_84.userData.sculptComponent = {"id": "baluster_2_7", "name": "Turned baluster", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab_2", "attachment": {"parentId": "slab_2", "parentSocket": "slab_2-surface", "localStart": [0.6400000000000001, 0.09999999999999998, 0.3], "localEnd": [0.6400000000000001, 0.9, 0.3], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.045, "endRadius": 0.045, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.09, "height": 0.8, "depth": 0.09, "units": "m", "confidence": 0.8}, "transform": {"position": [0.6400000000000001, 0.5, 0.3], "rotation": [0, 0, 0], "scale": [0.09, 0.8, 0.09]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "baluster_2_7", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "trim"}}, "material": "trim", "materialLayers": ["trim"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(239, 226, 198, 1.0)", "secondaryAlbedo": "rgba(239, 226, 198, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_baluster_2_7_84.add(mesh_baluster_2_7_84);
  meshes["baluster_2_7"] = mesh_baluster_2_7_84;
  colliders["baluster_2_7"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["baluster_2_7"] ??= [];
  destructionGroups["baluster_2_7"].push(node_baluster_2_7_84);

  const attachment_baluster_2_8_85 = {"parentId": "slab_2", "parentSocket": "slab_2-surface", "localStart": [0.96, 0.09999999999999998, 0.3], "localEnd": [0.96, 0.9, 0.3], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.045, "endRadius": 0.045, "evidenceRefs": ["full-object"]};
  const endpoint_baluster_2_8_85 = makeAttachmentEndpoint(attachment_baluster_2_8_85);
  const node_baluster_2_8_85 = new THREE.Group();
  node_baluster_2_8_85.name = "Turned baluster__pivot";
  node_baluster_2_8_85.scale.set(1, 1, 1);
  if (endpoint_baluster_2_8_85) {
    node_baluster_2_8_85.position.copy(endpoint_baluster_2_8_85.start);
    node_baluster_2_8_85.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_baluster_2_8_85.position.set(0.96, 0.5, 0.3);
    node_baluster_2_8_85.rotation.set(0.0, 0.0, 0.0);
  }
  node_baluster_2_8_85.userData.sculptComponent = {"id": "baluster_2_8", "name": "Turned baluster", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab_2", "attachment": {"parentId": "slab_2", "parentSocket": "slab_2-surface", "localStart": [0.96, 0.09999999999999998, 0.3], "localEnd": [0.96, 0.9, 0.3], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.045, "endRadius": 0.045, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.09, "height": 0.8, "depth": 0.09, "units": "m", "confidence": 0.8}, "transform": {"position": [0.96, 0.5, 0.3], "rotation": [0, 0, 0], "scale": [0.09, 0.8, 0.09]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "baluster_2_8", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "trim"}}, "material": "trim", "materialLayers": ["trim"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(239, 226, 198, 1.0)", "secondaryAlbedo": "rgba(239, 226, 198, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_baluster_2_8_85.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "baluster_2_8", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "trim"}};
  (nodes["slab_2"] ?? root).add(node_baluster_2_8_85);
  nodes["baluster_2_8"] = node_baluster_2_8_85;
  const mesh_baluster_2_8_85Geometry = endpoint_baluster_2_8_85
    ? new THREE.CylinderGeometry(endpoint_baluster_2_8_85.endRadius, endpoint_baluster_2_8_85.baseRadius, endpoint_baluster_2_8_85.length, 16, 6)
    : new THREE.CylinderGeometry(0.5, 0.5, 1, 24, 8);
  if (!endpoint_baluster_2_8_85) {
    mesh_baluster_2_8_85Geometry.scale(0.09, 0.8, 0.09);
  }
  const mesh_baluster_2_8_85 = new THREE.Mesh(
    mesh_baluster_2_8_85Geometry,
    materialMap["trim"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_baluster_2_8_85.name = "Turned baluster";
  if (endpoint_baluster_2_8_85) {
    mesh_baluster_2_8_85.position.copy(endpoint_baluster_2_8_85.midpoint);
    mesh_baluster_2_8_85.quaternion.copy(endpoint_baluster_2_8_85.quaternion);
  }
  mesh_baluster_2_8_85.castShadow = options.castShadow ?? true;
  mesh_baluster_2_8_85.receiveShadow = options.receiveShadow ?? true;
  mesh_baluster_2_8_85.userData.sculptComponent = {"id": "baluster_2_8", "name": "Turned baluster", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab_2", "attachment": {"parentId": "slab_2", "parentSocket": "slab_2-surface", "localStart": [0.96, 0.09999999999999998, 0.3], "localEnd": [0.96, 0.9, 0.3], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.045, "endRadius": 0.045, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.09, "height": 0.8, "depth": 0.09, "units": "m", "confidence": 0.8}, "transform": {"position": [0.96, 0.5, 0.3], "rotation": [0, 0, 0], "scale": [0.09, 0.8, 0.09]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "baluster_2_8", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "trim"}}, "material": "trim", "materialLayers": ["trim"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(239, 226, 198, 1.0)", "secondaryAlbedo": "rgba(239, 226, 198, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_baluster_2_8_85.add(mesh_baluster_2_8_85);
  meshes["baluster_2_8"] = mesh_baluster_2_8_85;
  colliders["baluster_2_8"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["baluster_2_8"] ??= [];
  destructionGroups["baluster_2_8"].push(node_baluster_2_8_85);

  const attachment_baluster_2_9_86 = {"parentId": "slab_2", "parentSocket": "slab_2-surface", "localStart": [1.2799999999999998, 0.09999999999999998, 0.3], "localEnd": [1.2799999999999998, 0.9, 0.3], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.045, "endRadius": 0.045, "evidenceRefs": ["full-object"]};
  const endpoint_baluster_2_9_86 = makeAttachmentEndpoint(attachment_baluster_2_9_86);
  const node_baluster_2_9_86 = new THREE.Group();
  node_baluster_2_9_86.name = "Turned baluster__pivot";
  node_baluster_2_9_86.scale.set(1, 1, 1);
  if (endpoint_baluster_2_9_86) {
    node_baluster_2_9_86.position.copy(endpoint_baluster_2_9_86.start);
    node_baluster_2_9_86.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_baluster_2_9_86.position.set(1.2799999999999998, 0.5, 0.3);
    node_baluster_2_9_86.rotation.set(0.0, 0.0, 0.0);
  }
  node_baluster_2_9_86.userData.sculptComponent = {"id": "baluster_2_9", "name": "Turned baluster", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab_2", "attachment": {"parentId": "slab_2", "parentSocket": "slab_2-surface", "localStart": [1.2799999999999998, 0.09999999999999998, 0.3], "localEnd": [1.2799999999999998, 0.9, 0.3], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.045, "endRadius": 0.045, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.09, "height": 0.8, "depth": 0.09, "units": "m", "confidence": 0.8}, "transform": {"position": [1.2799999999999998, 0.5, 0.3], "rotation": [0, 0, 0], "scale": [0.09, 0.8, 0.09]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "baluster_2_9", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "trim"}}, "material": "trim", "materialLayers": ["trim"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(239, 226, 198, 1.0)", "secondaryAlbedo": "rgba(239, 226, 198, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_baluster_2_9_86.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "baluster_2_9", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "trim"}};
  (nodes["slab_2"] ?? root).add(node_baluster_2_9_86);
  nodes["baluster_2_9"] = node_baluster_2_9_86;
  const mesh_baluster_2_9_86Geometry = endpoint_baluster_2_9_86
    ? new THREE.CylinderGeometry(endpoint_baluster_2_9_86.endRadius, endpoint_baluster_2_9_86.baseRadius, endpoint_baluster_2_9_86.length, 16, 6)
    : new THREE.CylinderGeometry(0.5, 0.5, 1, 24, 8);
  if (!endpoint_baluster_2_9_86) {
    mesh_baluster_2_9_86Geometry.scale(0.09, 0.8, 0.09);
  }
  const mesh_baluster_2_9_86 = new THREE.Mesh(
    mesh_baluster_2_9_86Geometry,
    materialMap["trim"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_baluster_2_9_86.name = "Turned baluster";
  if (endpoint_baluster_2_9_86) {
    mesh_baluster_2_9_86.position.copy(endpoint_baluster_2_9_86.midpoint);
    mesh_baluster_2_9_86.quaternion.copy(endpoint_baluster_2_9_86.quaternion);
  }
  mesh_baluster_2_9_86.castShadow = options.castShadow ?? true;
  mesh_baluster_2_9_86.receiveShadow = options.receiveShadow ?? true;
  mesh_baluster_2_9_86.userData.sculptComponent = {"id": "baluster_2_9", "name": "Turned baluster", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab_2", "attachment": {"parentId": "slab_2", "parentSocket": "slab_2-surface", "localStart": [1.2799999999999998, 0.09999999999999998, 0.3], "localEnd": [1.2799999999999998, 0.9, 0.3], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.045, "endRadius": 0.045, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.09, "height": 0.8, "depth": 0.09, "units": "m", "confidence": 0.8}, "transform": {"position": [1.2799999999999998, 0.5, 0.3], "rotation": [0, 0, 0], "scale": [0.09, 0.8, 0.09]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "baluster_2_9", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "trim"}}, "material": "trim", "materialLayers": ["trim"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(239, 226, 198, 1.0)", "secondaryAlbedo": "rgba(239, 226, 198, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_baluster_2_9_86.add(mesh_baluster_2_9_86);
  meshes["baluster_2_9"] = mesh_baluster_2_9_86;
  colliders["baluster_2_9"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["baluster_2_9"] ??= [];
  destructionGroups["baluster_2_9"].push(node_baluster_2_9_86);

  const attachment_baluster_2_10_87 = {"parentId": "slab_2", "parentSocket": "slab_2-surface", "localStart": [1.6, 0.09999999999999998, 0.3], "localEnd": [1.6, 0.9, 0.3], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.045, "endRadius": 0.045, "evidenceRefs": ["full-object"]};
  const endpoint_baluster_2_10_87 = makeAttachmentEndpoint(attachment_baluster_2_10_87);
  const node_baluster_2_10_87 = new THREE.Group();
  node_baluster_2_10_87.name = "Turned baluster__pivot";
  node_baluster_2_10_87.scale.set(1, 1, 1);
  if (endpoint_baluster_2_10_87) {
    node_baluster_2_10_87.position.copy(endpoint_baluster_2_10_87.start);
    node_baluster_2_10_87.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_baluster_2_10_87.position.set(1.6, 0.5, 0.3);
    node_baluster_2_10_87.rotation.set(0.0, 0.0, 0.0);
  }
  node_baluster_2_10_87.userData.sculptComponent = {"id": "baluster_2_10", "name": "Turned baluster", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab_2", "attachment": {"parentId": "slab_2", "parentSocket": "slab_2-surface", "localStart": [1.6, 0.09999999999999998, 0.3], "localEnd": [1.6, 0.9, 0.3], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.045, "endRadius": 0.045, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.09, "height": 0.8, "depth": 0.09, "units": "m", "confidence": 0.8}, "transform": {"position": [1.6, 0.5, 0.3], "rotation": [0, 0, 0], "scale": [0.09, 0.8, 0.09]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "baluster_2_10", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "trim"}}, "material": "trim", "materialLayers": ["trim"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(239, 226, 198, 1.0)", "secondaryAlbedo": "rgba(239, 226, 198, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_baluster_2_10_87.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "baluster_2_10", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "trim"}};
  (nodes["slab_2"] ?? root).add(node_baluster_2_10_87);
  nodes["baluster_2_10"] = node_baluster_2_10_87;
  const mesh_baluster_2_10_87Geometry = endpoint_baluster_2_10_87
    ? new THREE.CylinderGeometry(endpoint_baluster_2_10_87.endRadius, endpoint_baluster_2_10_87.baseRadius, endpoint_baluster_2_10_87.length, 16, 6)
    : new THREE.CylinderGeometry(0.5, 0.5, 1, 24, 8);
  if (!endpoint_baluster_2_10_87) {
    mesh_baluster_2_10_87Geometry.scale(0.09, 0.8, 0.09);
  }
  const mesh_baluster_2_10_87 = new THREE.Mesh(
    mesh_baluster_2_10_87Geometry,
    materialMap["trim"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_baluster_2_10_87.name = "Turned baluster";
  if (endpoint_baluster_2_10_87) {
    mesh_baluster_2_10_87.position.copy(endpoint_baluster_2_10_87.midpoint);
    mesh_baluster_2_10_87.quaternion.copy(endpoint_baluster_2_10_87.quaternion);
  }
  mesh_baluster_2_10_87.castShadow = options.castShadow ?? true;
  mesh_baluster_2_10_87.receiveShadow = options.receiveShadow ?? true;
  mesh_baluster_2_10_87.userData.sculptComponent = {"id": "baluster_2_10", "name": "Turned baluster", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab_2", "attachment": {"parentId": "slab_2", "parentSocket": "slab_2-surface", "localStart": [1.6, 0.09999999999999998, 0.3], "localEnd": [1.6, 0.9, 0.3], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.045, "endRadius": 0.045, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.09, "height": 0.8, "depth": 0.09, "units": "m", "confidence": 0.8}, "transform": {"position": [1.6, 0.5, 0.3], "rotation": [0, 0, 0], "scale": [0.09, 0.8, 0.09]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "baluster_2_10", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "trim"}}, "material": "trim", "materialLayers": ["trim"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(239, 226, 198, 1.0)", "secondaryAlbedo": "rgba(239, 226, 198, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_baluster_2_10_87.add(mesh_baluster_2_10_87);
  meshes["baluster_2_10"] = mesh_baluster_2_10_87;
  colliders["baluster_2_10"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["baluster_2_10"] ??= [];
  destructionGroups["baluster_2_10"].push(node_baluster_2_10_87);

  const endpoint_line_2_88 = makeAttachmentEndpoint(null);
  const node_line_2_88 = new THREE.Group();
  node_line_2_88.name = "Laundry line__pivot";
  node_line_2_88.scale.set(1, 1, 1);
  if (endpoint_line_2_88) {
    node_line_2_88.position.copy(endpoint_line_2_88.start);
    node_line_2_88.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_line_2_88.position.set(0.3, 1.9000000000000004, 0.0);
    node_line_2_88.rotation.set(-0.0, 0.0, -0.0);
  }
  node_line_2_88.userData.sculptComponent = {"id": "line_2", "name": "Laundry line", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab_2", "attachment": null, "dimensions": {"width": 2.0, "height": 0.02, "depth": 0.02, "units": "m", "confidence": 0.8}, "transform": {"position": [0.3, 1.9000000000000004, 0.0], "rotation": [-0.0, 0.0, -0.0], "scale": [2.0, 0.02, 0.02]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "line_2", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "door"}}, "material": "door", "materialLayers": ["door"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(122, 68, 40, 1.0)", "secondaryAlbedo": "rgba(122, 68, 40, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_line_2_88.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "line_2", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "door"}};
  (nodes["slab_2"] ?? root).add(node_line_2_88);
  nodes["line_2"] = node_line_2_88;
  const mesh_line_2_88Geometry = endpoint_line_2_88
    ? new THREE.CylinderGeometry(endpoint_line_2_88.endRadius, endpoint_line_2_88.baseRadius, endpoint_line_2_88.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_line_2_88) {
    mesh_line_2_88Geometry.scale(2.0, 0.02, 0.02);
  }
  const mesh_line_2_88 = new THREE.Mesh(
    mesh_line_2_88Geometry,
    materialMap["door"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_line_2_88.name = "Laundry line";
  if (endpoint_line_2_88) {
    mesh_line_2_88.position.copy(endpoint_line_2_88.midpoint);
    mesh_line_2_88.quaternion.copy(endpoint_line_2_88.quaternion);
  }
  mesh_line_2_88.castShadow = options.castShadow ?? true;
  mesh_line_2_88.receiveShadow = options.receiveShadow ?? true;
  mesh_line_2_88.userData.sculptComponent = {"id": "line_2", "name": "Laundry line", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab_2", "attachment": null, "dimensions": {"width": 2.0, "height": 0.02, "depth": 0.02, "units": "m", "confidence": 0.8}, "transform": {"position": [0.3, 1.9000000000000004, 0.0], "rotation": [-0.0, 0.0, -0.0], "scale": [2.0, 0.02, 0.02]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "line_2", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "door"}}, "material": "door", "materialLayers": ["door"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(122, 68, 40, 1.0)", "secondaryAlbedo": "rgba(122, 68, 40, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_line_2_88.add(mesh_line_2_88);
  meshes["line_2"] = mesh_line_2_88;
  colliders["line_2"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["line_2"] ??= [];
  destructionGroups["line_2"].push(node_line_2_88);

  const endpoint_cloth_2_0_89 = makeAttachmentEndpoint(null);
  const node_cloth_2_0_89 = new THREE.Group();
  node_cloth_2_0_89.name = "Hanging laundry__pivot";
  node_cloth_2_0_89.scale.set(1, 1, 1);
  if (endpoint_cloth_2_0_89) {
    node_cloth_2_0_89.position.copy(endpoint_cloth_2_0_89.start);
    node_cloth_2_0_89.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_cloth_2_0_89.position.set(-0.3, 1.6500000000000004, 0.0);
    node_cloth_2_0_89.rotation.set(-0.0, 0.0, -0.0);
  }
  node_cloth_2_0_89.userData.sculptComponent = {"id": "cloth_2_0", "name": "Hanging laundry", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab_2", "attachment": null, "dimensions": {"width": 0.35, "height": 0.45, "depth": 0.04, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.3, 1.6500000000000004, 0.0], "rotation": [-0.0, 0.0, -0.0], "scale": [0.35, 0.45, 0.04]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "cloth_2_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "cloth_w"}}, "material": "cloth_w", "materialLayers": ["cloth_w"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.005, "normalPattern": "woven canvas weave", "displacementPattern": "", "occlusionPattern": "fold occlusion", "edgeWearPattern": "frayed hem", "notes": "fabric surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(242, 242, 238, 1.0)", "secondaryAlbedo": "rgba(242, 242, 238, 1.0)", "materialClass": "fabric", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_cloth_2_0_89.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "cloth_2_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "cloth_w"}};
  (nodes["slab_2"] ?? root).add(node_cloth_2_0_89);
  nodes["cloth_2_0"] = node_cloth_2_0_89;
  const mesh_cloth_2_0_89Geometry = endpoint_cloth_2_0_89
    ? new THREE.CylinderGeometry(endpoint_cloth_2_0_89.endRadius, endpoint_cloth_2_0_89.baseRadius, endpoint_cloth_2_0_89.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_cloth_2_0_89) {
    mesh_cloth_2_0_89Geometry.scale(0.35, 0.45, 0.04);
  }
  const mesh_cloth_2_0_89 = new THREE.Mesh(
    mesh_cloth_2_0_89Geometry,
    materialMap["cloth_w"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_cloth_2_0_89.name = "Hanging laundry";
  if (endpoint_cloth_2_0_89) {
    mesh_cloth_2_0_89.position.copy(endpoint_cloth_2_0_89.midpoint);
    mesh_cloth_2_0_89.quaternion.copy(endpoint_cloth_2_0_89.quaternion);
  }
  mesh_cloth_2_0_89.castShadow = options.castShadow ?? true;
  mesh_cloth_2_0_89.receiveShadow = options.receiveShadow ?? true;
  mesh_cloth_2_0_89.userData.sculptComponent = {"id": "cloth_2_0", "name": "Hanging laundry", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab_2", "attachment": null, "dimensions": {"width": 0.35, "height": 0.45, "depth": 0.04, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.3, 1.6500000000000004, 0.0], "rotation": [-0.0, 0.0, -0.0], "scale": [0.35, 0.45, 0.04]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "cloth_2_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "cloth_w"}}, "material": "cloth_w", "materialLayers": ["cloth_w"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.005, "normalPattern": "woven canvas weave", "displacementPattern": "", "occlusionPattern": "fold occlusion", "edgeWearPattern": "frayed hem", "notes": "fabric surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(242, 242, 238, 1.0)", "secondaryAlbedo": "rgba(242, 242, 238, 1.0)", "materialClass": "fabric", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_cloth_2_0_89.add(mesh_cloth_2_0_89);
  meshes["cloth_2_0"] = mesh_cloth_2_0_89;
  colliders["cloth_2_0"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["cloth_2_0"] ??= [];
  destructionGroups["cloth_2_0"].push(node_cloth_2_0_89);

  const endpoint_cloth_2_1_90 = makeAttachmentEndpoint(null);
  const node_cloth_2_1_90 = new THREE.Group();
  node_cloth_2_1_90.name = "Hanging laundry__pivot";
  node_cloth_2_1_90.scale.set(1, 1, 1);
  if (endpoint_cloth_2_1_90) {
    node_cloth_2_1_90.position.copy(endpoint_cloth_2_1_90.start);
    node_cloth_2_1_90.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_cloth_2_1_90.position.set(0.2, 1.6500000000000004, 0.0);
    node_cloth_2_1_90.rotation.set(-0.0, 0.0, -0.0);
  }
  node_cloth_2_1_90.userData.sculptComponent = {"id": "cloth_2_1", "name": "Hanging laundry", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab_2", "attachment": null, "dimensions": {"width": 0.35, "height": 0.45, "depth": 0.04, "units": "m", "confidence": 0.8}, "transform": {"position": [0.2, 1.6500000000000004, 0.0], "rotation": [-0.0, 0.0, -0.0], "scale": [0.35, 0.45, 0.04]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "cloth_2_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "cloth_r"}}, "material": "cloth_r", "materialLayers": ["cloth_r"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.005, "normalPattern": "woven canvas weave", "displacementPattern": "", "occlusionPattern": "fold occlusion", "edgeWearPattern": "frayed hem", "notes": "fabric surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(226, 112, 122, 1.0)", "secondaryAlbedo": "rgba(226, 112, 122, 1.0)", "materialClass": "fabric", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_cloth_2_1_90.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "cloth_2_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "cloth_r"}};
  (nodes["slab_2"] ?? root).add(node_cloth_2_1_90);
  nodes["cloth_2_1"] = node_cloth_2_1_90;
  const mesh_cloth_2_1_90Geometry = endpoint_cloth_2_1_90
    ? new THREE.CylinderGeometry(endpoint_cloth_2_1_90.endRadius, endpoint_cloth_2_1_90.baseRadius, endpoint_cloth_2_1_90.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_cloth_2_1_90) {
    mesh_cloth_2_1_90Geometry.scale(0.35, 0.45, 0.04);
  }
  const mesh_cloth_2_1_90 = new THREE.Mesh(
    mesh_cloth_2_1_90Geometry,
    materialMap["cloth_r"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_cloth_2_1_90.name = "Hanging laundry";
  if (endpoint_cloth_2_1_90) {
    mesh_cloth_2_1_90.position.copy(endpoint_cloth_2_1_90.midpoint);
    mesh_cloth_2_1_90.quaternion.copy(endpoint_cloth_2_1_90.quaternion);
  }
  mesh_cloth_2_1_90.castShadow = options.castShadow ?? true;
  mesh_cloth_2_1_90.receiveShadow = options.receiveShadow ?? true;
  mesh_cloth_2_1_90.userData.sculptComponent = {"id": "cloth_2_1", "name": "Hanging laundry", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab_2", "attachment": null, "dimensions": {"width": 0.35, "height": 0.45, "depth": 0.04, "units": "m", "confidence": 0.8}, "transform": {"position": [0.2, 1.6500000000000004, 0.0], "rotation": [-0.0, 0.0, -0.0], "scale": [0.35, 0.45, 0.04]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "cloth_2_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "cloth_r"}}, "material": "cloth_r", "materialLayers": ["cloth_r"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.005, "normalPattern": "woven canvas weave", "displacementPattern": "", "occlusionPattern": "fold occlusion", "edgeWearPattern": "frayed hem", "notes": "fabric surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(226, 112, 122, 1.0)", "secondaryAlbedo": "rgba(226, 112, 122, 1.0)", "materialClass": "fabric", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_cloth_2_1_90.add(mesh_cloth_2_1_90);
  meshes["cloth_2_1"] = mesh_cloth_2_1_90;
  colliders["cloth_2_1"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["cloth_2_1"] ??= [];
  destructionGroups["cloth_2_1"].push(node_cloth_2_1_90);

  const endpoint_cloth_2_2_91 = makeAttachmentEndpoint(null);
  const node_cloth_2_2_91 = new THREE.Group();
  node_cloth_2_2_91.name = "Hanging laundry__pivot";
  node_cloth_2_2_91.scale.set(1, 1, 1);
  if (endpoint_cloth_2_2_91) {
    node_cloth_2_2_91.position.copy(endpoint_cloth_2_2_91.start);
    node_cloth_2_2_91.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_cloth_2_2_91.position.set(0.7, 1.6500000000000004, 0.0);
    node_cloth_2_2_91.rotation.set(-0.0, 0.0, -0.0);
  }
  node_cloth_2_2_91.userData.sculptComponent = {"id": "cloth_2_2", "name": "Hanging laundry", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab_2", "attachment": null, "dimensions": {"width": 0.35, "height": 0.45, "depth": 0.04, "units": "m", "confidence": 0.8}, "transform": {"position": [0.7, 1.6500000000000004, 0.0], "rotation": [-0.0, 0.0, -0.0], "scale": [0.35, 0.45, 0.04]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "cloth_2_2", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "cloth_b"}}, "material": "cloth_b", "materialLayers": ["cloth_b"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.005, "normalPattern": "woven canvas weave", "displacementPattern": "", "occlusionPattern": "fold occlusion", "edgeWearPattern": "frayed hem", "notes": "fabric surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(90, 154, 216, 1.0)", "secondaryAlbedo": "rgba(90, 154, 216, 1.0)", "materialClass": "fabric", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_cloth_2_2_91.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "cloth_2_2", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "cloth_b"}};
  (nodes["slab_2"] ?? root).add(node_cloth_2_2_91);
  nodes["cloth_2_2"] = node_cloth_2_2_91;
  const mesh_cloth_2_2_91Geometry = endpoint_cloth_2_2_91
    ? new THREE.CylinderGeometry(endpoint_cloth_2_2_91.endRadius, endpoint_cloth_2_2_91.baseRadius, endpoint_cloth_2_2_91.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_cloth_2_2_91) {
    mesh_cloth_2_2_91Geometry.scale(0.35, 0.45, 0.04);
  }
  const mesh_cloth_2_2_91 = new THREE.Mesh(
    mesh_cloth_2_2_91Geometry,
    materialMap["cloth_b"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_cloth_2_2_91.name = "Hanging laundry";
  if (endpoint_cloth_2_2_91) {
    mesh_cloth_2_2_91.position.copy(endpoint_cloth_2_2_91.midpoint);
    mesh_cloth_2_2_91.quaternion.copy(endpoint_cloth_2_2_91.quaternion);
  }
  mesh_cloth_2_2_91.castShadow = options.castShadow ?? true;
  mesh_cloth_2_2_91.receiveShadow = options.receiveShadow ?? true;
  mesh_cloth_2_2_91.userData.sculptComponent = {"id": "cloth_2_2", "name": "Hanging laundry", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab_2", "attachment": null, "dimensions": {"width": 0.35, "height": 0.45, "depth": 0.04, "units": "m", "confidence": 0.8}, "transform": {"position": [0.7, 1.6500000000000004, 0.0], "rotation": [-0.0, 0.0, -0.0], "scale": [0.35, 0.45, 0.04]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "cloth_2_2", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "cloth_b"}}, "material": "cloth_b", "materialLayers": ["cloth_b"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.005, "normalPattern": "woven canvas weave", "displacementPattern": "", "occlusionPattern": "fold occlusion", "edgeWearPattern": "frayed hem", "notes": "fabric surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(90, 154, 216, 1.0)", "secondaryAlbedo": "rgba(90, 154, 216, 1.0)", "materialClass": "fabric", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_cloth_2_2_91.add(mesh_cloth_2_2_91);
  meshes["cloth_2_2"] = mesh_cloth_2_2_91;
  colliders["cloth_2_2"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["cloth_2_2"] ??= [];
  destructionGroups["cloth_2_2"].push(node_cloth_2_2_91);

  const attachment_pot_2_92 = {"parentId": "slab_2", "parentSocket": "slab_2-surface", "localStart": [-1.5, 0.07500000000000018, 0.10000000000000003], "localEnd": [-1.5, 0.3250000000000002, 0.10000000000000003], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.15, "endRadius": 0.15, "evidenceRefs": ["full-object"]};
  const endpoint_pot_2_92 = makeAttachmentEndpoint(attachment_pot_2_92);
  const node_pot_2_92 = new THREE.Group();
  node_pot_2_92.name = "Terracotta pot__pivot";
  node_pot_2_92.scale.set(1, 1, 1);
  if (endpoint_pot_2_92) {
    node_pot_2_92.position.copy(endpoint_pot_2_92.start);
    node_pot_2_92.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_pot_2_92.position.set(-1.5, 0.20000000000000018, 0.10000000000000003);
    node_pot_2_92.rotation.set(0.0, 0.0, 0.0);
  }
  node_pot_2_92.userData.sculptComponent = {"id": "pot_2", "name": "Terracotta pot", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab_2", "attachment": {"parentId": "slab_2", "parentSocket": "slab_2-surface", "localStart": [-1.5, 0.07500000000000018, 0.10000000000000003], "localEnd": [-1.5, 0.3250000000000002, 0.10000000000000003], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.15, "endRadius": 0.15, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.3, "height": 0.25, "depth": 0.3, "units": "m", "confidence": 0.8}, "transform": {"position": [-1.5, 0.20000000000000018, 0.10000000000000003], "rotation": [0, 0, 0], "scale": [0.3, 0.25, 0.3]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "pot_2", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "pot"}}, "material": "pot", "materialLayers": ["pot"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.01, "normalPattern": "glazed tile with grout grooves", "displacementPattern": "", "occlusionPattern": "grout-line occlusion", "edgeWearPattern": "worn tile edges", "notes": "ceramic surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(184, 100, 58, 1.0)", "secondaryAlbedo": "rgba(184, 100, 58, 1.0)", "materialClass": "ceramic", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_pot_2_92.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "pot_2", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "pot"}};
  (nodes["slab_2"] ?? root).add(node_pot_2_92);
  nodes["pot_2"] = node_pot_2_92;
  const mesh_pot_2_92Geometry = endpoint_pot_2_92
    ? new THREE.CylinderGeometry(endpoint_pot_2_92.endRadius, endpoint_pot_2_92.baseRadius, endpoint_pot_2_92.length, 16, 6)
    : new THREE.CylinderGeometry(0.5, 0.5, 1, 24, 8);
  if (!endpoint_pot_2_92) {
    mesh_pot_2_92Geometry.scale(0.3, 0.25, 0.3);
  }
  const mesh_pot_2_92 = new THREE.Mesh(
    mesh_pot_2_92Geometry,
    materialMap["pot"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_pot_2_92.name = "Terracotta pot";
  if (endpoint_pot_2_92) {
    mesh_pot_2_92.position.copy(endpoint_pot_2_92.midpoint);
    mesh_pot_2_92.quaternion.copy(endpoint_pot_2_92.quaternion);
  }
  mesh_pot_2_92.castShadow = options.castShadow ?? true;
  mesh_pot_2_92.receiveShadow = options.receiveShadow ?? true;
  mesh_pot_2_92.userData.sculptComponent = {"id": "pot_2", "name": "Terracotta pot", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab_2", "attachment": {"parentId": "slab_2", "parentSocket": "slab_2-surface", "localStart": [-1.5, 0.07500000000000018, 0.10000000000000003], "localEnd": [-1.5, 0.3250000000000002, 0.10000000000000003], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.15, "endRadius": 0.15, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.3, "height": 0.25, "depth": 0.3, "units": "m", "confidence": 0.8}, "transform": {"position": [-1.5, 0.20000000000000018, 0.10000000000000003], "rotation": [0, 0, 0], "scale": [0.3, 0.25, 0.3]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "pot_2", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "pot"}}, "material": "pot", "materialLayers": ["pot"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.01, "normalPattern": "glazed tile with grout grooves", "displacementPattern": "", "occlusionPattern": "grout-line occlusion", "edgeWearPattern": "worn tile edges", "notes": "ceramic surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(184, 100, 58, 1.0)", "secondaryAlbedo": "rgba(184, 100, 58, 1.0)", "materialClass": "ceramic", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_pot_2_92.add(mesh_pot_2_92);
  meshes["pot_2"] = mesh_pot_2_92;
  colliders["pot_2"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["pot_2"] ??= [];
  destructionGroups["pot_2"].push(node_pot_2_92);

  const endpoint_plant_2_93 = makeAttachmentEndpoint(null);
  const node_plant_2_93 = new THREE.Group();
  node_plant_2_93.name = "Potted plant__pivot";
  node_plant_2_93.scale.set(1, 1, 1);
  if (endpoint_plant_2_93) {
    node_plant_2_93.position.copy(endpoint_plant_2_93.start);
    node_plant_2_93.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_plant_2_93.position.set(-1.5, 0.5999999999999996, 0.10000000000000003);
    node_plant_2_93.rotation.set(-0.0, 0.0, -0.0);
  }
  node_plant_2_93.userData.sculptComponent = {"id": "plant_2", "name": "Potted plant", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "sphere", "topologyClass": "continuous-sculpt", "topologyRationale": "foliage clump", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab_2", "attachment": null, "dimensions": {"width": 0.55, "height": 0.5, "depth": 0.45, "units": "m", "confidence": 0.8}, "transform": {"position": [-1.5, 0.5999999999999996, 0.10000000000000003], "rotation": [-0.0, 0.0, -0.0], "scale": [0.55, 0.5, 0.45]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "plant_2", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "leaf"}}, "material": "leaf", "materialLayers": ["leaf"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.005, "normalPattern": "woven canvas weave", "displacementPattern": "", "occlusionPattern": "fold occlusion", "edgeWearPattern": "frayed hem", "notes": "fabric surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(79, 154, 58, 1.0)", "secondaryAlbedo": "rgba(79, 154, 58, 1.0)", "materialClass": "fabric", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_plant_2_93.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "plant_2", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "leaf"}};
  (nodes["slab_2"] ?? root).add(node_plant_2_93);
  nodes["plant_2"] = node_plant_2_93;
  const mesh_plant_2_93Geometry = endpoint_plant_2_93
    ? new THREE.CylinderGeometry(endpoint_plant_2_93.endRadius, endpoint_plant_2_93.baseRadius, endpoint_plant_2_93.length, 16, 6)
    : new THREE.SphereGeometry(0.5, 32, 20);
  if (!endpoint_plant_2_93) {
    mesh_plant_2_93Geometry.scale(0.55, 0.5, 0.45);
  }
  const mesh_plant_2_93 = new THREE.Mesh(
    mesh_plant_2_93Geometry,
    materialMap["leaf"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_plant_2_93.name = "Potted plant";
  if (endpoint_plant_2_93) {
    mesh_plant_2_93.position.copy(endpoint_plant_2_93.midpoint);
    mesh_plant_2_93.quaternion.copy(endpoint_plant_2_93.quaternion);
  }
  mesh_plant_2_93.castShadow = options.castShadow ?? true;
  mesh_plant_2_93.receiveShadow = options.receiveShadow ?? true;
  mesh_plant_2_93.userData.sculptComponent = {"id": "plant_2", "name": "Potted plant", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "sphere", "topologyClass": "continuous-sculpt", "topologyRationale": "foliage clump", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab_2", "attachment": null, "dimensions": {"width": 0.55, "height": 0.5, "depth": 0.45, "units": "m", "confidence": 0.8}, "transform": {"position": [-1.5, 0.5999999999999996, 0.10000000000000003], "rotation": [-0.0, 0.0, -0.0], "scale": [0.55, 0.5, 0.45]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "plant_2", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "leaf"}}, "material": "leaf", "materialLayers": ["leaf"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.005, "normalPattern": "woven canvas weave", "displacementPattern": "", "occlusionPattern": "fold occlusion", "edgeWearPattern": "frayed hem", "notes": "fabric surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(79, 154, 58, 1.0)", "secondaryAlbedo": "rgba(79, 154, 58, 1.0)", "materialClass": "fabric", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_plant_2_93.add(mesh_plant_2_93);
  meshes["plant_2"] = mesh_plant_2_93;
  colliders["plant_2"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["plant_2"] ??= [];
  destructionGroups["plant_2"].push(node_plant_2_93);

  const endpoint_vine_2_94 = makeAttachmentEndpoint(null);
  const node_vine_2_94 = new THREE.Group();
  node_vine_2_94.name = "Trailing vine__pivot";
  node_vine_2_94.scale.set(1, 1, 1);
  if (endpoint_vine_2_94) {
    node_vine_2_94.position.copy(endpoint_vine_2_94.start);
    node_vine_2_94.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_vine_2_94.position.set(1.6, 0.40000000000000036, 0.32);
    node_vine_2_94.rotation.set(-0.0, 0.0, -0.0);
  }
  node_vine_2_94.userData.sculptComponent = {"id": "vine_2", "name": "Trailing vine", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "sphere", "topologyClass": "continuous-sculpt", "topologyRationale": "foliage cascade", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab_2", "attachment": null, "dimensions": {"width": 0.45, "height": 0.9, "depth": 0.3, "units": "m", "confidence": 0.8}, "transform": {"position": [1.6, 0.40000000000000036, 0.32], "rotation": [-0.0, 0.0, -0.0], "scale": [0.45, 0.9, 0.3]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "vine_2", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "leaf"}}, "material": "leaf", "materialLayers": ["leaf"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.005, "normalPattern": "woven canvas weave", "displacementPattern": "", "occlusionPattern": "fold occlusion", "edgeWearPattern": "frayed hem", "notes": "fabric surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(79, 154, 58, 1.0)", "secondaryAlbedo": "rgba(79, 154, 58, 1.0)", "materialClass": "fabric", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_vine_2_94.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "vine_2", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "leaf"}};
  (nodes["slab_2"] ?? root).add(node_vine_2_94);
  nodes["vine_2"] = node_vine_2_94;
  const mesh_vine_2_94Geometry = endpoint_vine_2_94
    ? new THREE.CylinderGeometry(endpoint_vine_2_94.endRadius, endpoint_vine_2_94.baseRadius, endpoint_vine_2_94.length, 16, 6)
    : new THREE.SphereGeometry(0.5, 32, 20);
  if (!endpoint_vine_2_94) {
    mesh_vine_2_94Geometry.scale(0.45, 0.9, 0.3);
  }
  const mesh_vine_2_94 = new THREE.Mesh(
    mesh_vine_2_94Geometry,
    materialMap["leaf"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_vine_2_94.name = "Trailing vine";
  if (endpoint_vine_2_94) {
    mesh_vine_2_94.position.copy(endpoint_vine_2_94.midpoint);
    mesh_vine_2_94.quaternion.copy(endpoint_vine_2_94.quaternion);
  }
  mesh_vine_2_94.castShadow = options.castShadow ?? true;
  mesh_vine_2_94.receiveShadow = options.receiveShadow ?? true;
  mesh_vine_2_94.userData.sculptComponent = {"id": "vine_2", "name": "Trailing vine", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "sphere", "topologyClass": "continuous-sculpt", "topologyRationale": "foliage cascade", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab_2", "attachment": null, "dimensions": {"width": 0.45, "height": 0.9, "depth": 0.3, "units": "m", "confidence": 0.8}, "transform": {"position": [1.6, 0.40000000000000036, 0.32], "rotation": [-0.0, 0.0, -0.0], "scale": [0.45, 0.9, 0.3]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "vine_2", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "leaf"}}, "material": "leaf", "materialLayers": ["leaf"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.005, "normalPattern": "woven canvas weave", "displacementPattern": "", "occlusionPattern": "fold occlusion", "edgeWearPattern": "frayed hem", "notes": "fabric surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(79, 154, 58, 1.0)", "secondaryAlbedo": "rgba(79, 154, 58, 1.0)", "materialClass": "fabric", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_vine_2_94.add(mesh_vine_2_94);
  meshes["vine_2"] = mesh_vine_2_94;
  colliders["vine_2"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["vine_2"] ??= [];
  destructionGroups["vine_2"].push(node_vine_2_94);

  const endpoint_eave_95 = makeAttachmentEndpoint(null);
  const node_eave_95 = new THREE.Group();
  node_eave_95.name = "Eave cornice__pivot";
  node_eave_95.scale.set(1, 1, 1);
  if (endpoint_eave_95) {
    node_eave_95.position.copy(endpoint_eave_95.start);
    node_eave_95.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_eave_95.position.set(0.0, 3.25, 4.8999999999999995);
    node_eave_95.rotation.set(-0.0, 0.0, -0.0);
  }
  node_eave_95.userData.sculptComponent = {"id": "eave", "name": "Eave cornice", "level": "meso", "role": "body", "importance": 0.7, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shell", "attachment": null, "dimensions": {"width": 4.2, "height": 0.2, "depth": 0.35, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, 3.25, 4.8999999999999995], "rotation": [-0.0, 0.0, -0.0], "scale": [4.2, 0.2, 0.35]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "eave", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "trim"}}, "material": "trim", "materialLayers": ["trim"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(239, 226, 198, 1.0)", "secondaryAlbedo": "rgba(239, 226, 198, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_eave_95.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "eave", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "trim"}};
  (nodes["shell"] ?? root).add(node_eave_95);
  nodes["eave"] = node_eave_95;
  const mesh_eave_95Geometry = endpoint_eave_95
    ? new THREE.CylinderGeometry(endpoint_eave_95.endRadius, endpoint_eave_95.baseRadius, endpoint_eave_95.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_eave_95) {
    mesh_eave_95Geometry.scale(4.2, 0.2, 0.35);
  }
  const mesh_eave_95 = new THREE.Mesh(
    mesh_eave_95Geometry,
    materialMap["trim"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_eave_95.name = "Eave cornice";
  if (endpoint_eave_95) {
    mesh_eave_95.position.copy(endpoint_eave_95.midpoint);
    mesh_eave_95.quaternion.copy(endpoint_eave_95.quaternion);
  }
  mesh_eave_95.castShadow = options.castShadow ?? true;
  mesh_eave_95.receiveShadow = options.receiveShadow ?? true;
  mesh_eave_95.userData.sculptComponent = {"id": "eave", "name": "Eave cornice", "level": "meso", "role": "body", "importance": 0.7, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shell", "attachment": null, "dimensions": {"width": 4.2, "height": 0.2, "depth": 0.35, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, 3.25, 4.8999999999999995], "rotation": [-0.0, 0.0, -0.0], "scale": [4.2, 0.2, 0.35]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "eave", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "trim"}}, "material": "trim", "materialLayers": ["trim"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(239, 226, 198, 1.0)", "secondaryAlbedo": "rgba(239, 226, 198, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_eave_95.add(mesh_eave_95);
  meshes["eave"] = mesh_eave_95;
  colliders["eave"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["eave"] ??= [];
  destructionGroups["eave"].push(node_eave_95);

  const endpoint_roof_0_96 = makeAttachmentEndpoint(null);
  const node_roof_0_96 = new THREE.Group();
  node_roof_0_96.name = "Clay tile roof slope__pivot";
  node_roof_0_96.scale.set(1, 1, 1);
  if (endpoint_roof_0_96) {
    node_roof_0_96.position.copy(endpoint_roof_0_96.start);
    node_roof_0_96.rotation.set(-0.0, 0.0, 0.55);
  } else {
    node_roof_0_96.position.set(-1.0, 3.963105213288136, 0.39999999999999947);
    node_roof_0_96.rotation.set(-0.0, 0.0, 0.55);
  }
  node_roof_0_96.userData.sculptComponent = {"id": "roof_0", "name": "Clay tile roof slope", "level": "macro", "role": "body", "importance": 0.85, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shell", "attachment": null, "dimensions": {"width": 2.6459735740720443, "height": 0.14, "depth": 9.3, "units": "m", "confidence": 0.8}, "transform": {"position": [-1.0, 3.963105213288136, 0.39999999999999947], "rotation": [-0.0, 0.0, 0.55], "scale": [2.6459735740720443, 0.14, 9.3]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "roof_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "tile"}}, "material": "tile", "materialLayers": ["tile"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "tiles-0", "kind": "ridge", "description": "barrel tile courses"}], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.01, "normalPattern": "glazed tile with grout grooves", "displacementPattern": "", "occlusionPattern": "grout-line occlusion", "edgeWearPattern": "worn tile edges", "notes": "ceramic surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(200, 87, 58, 1.0)", "secondaryAlbedo": "rgba(200, 87, 58, 1.0)", "materialClass": "ceramic", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}, "uvContract": {"status": "unwrapped", "strategy": "generated procedural coordinates", "materialId": "tile"}, "materialRegions": [{"regionId": "tile", "materialId": "tile", "profileId": "stone.natural", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-vang-ban-cong\\/lab-i2t/nhavang/material-evidence/03-tile.png", "bbox": {"x": 240, "y": 40, "width": 60, "height": 25}, "sourceWidth": 599, "sourceHeight": 656, "loaderWarnings": [], "coverage": 0.0038}}]};
  node_roof_0_96.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "roof_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "tile"}};
  (nodes["shell"] ?? root).add(node_roof_0_96);
  nodes["roof_0"] = node_roof_0_96;
  const mesh_roof_0_96Geometry = endpoint_roof_0_96
    ? new THREE.CylinderGeometry(endpoint_roof_0_96.endRadius, endpoint_roof_0_96.baseRadius, endpoint_roof_0_96.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_roof_0_96) {
    mesh_roof_0_96Geometry.scale(2.6459735740720443, 0.14, 9.3);
  }
  const mesh_roof_0_96 = new THREE.Mesh(
    mesh_roof_0_96Geometry,
    materialMap["tile"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_roof_0_96.name = "Clay tile roof slope";
  if (endpoint_roof_0_96) {
    mesh_roof_0_96.position.copy(endpoint_roof_0_96.midpoint);
    mesh_roof_0_96.quaternion.copy(endpoint_roof_0_96.quaternion);
  }
  mesh_roof_0_96.castShadow = options.castShadow ?? true;
  mesh_roof_0_96.receiveShadow = options.receiveShadow ?? true;
  mesh_roof_0_96.userData.sculptComponent = {"id": "roof_0", "name": "Clay tile roof slope", "level": "macro", "role": "body", "importance": 0.85, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shell", "attachment": null, "dimensions": {"width": 2.6459735740720443, "height": 0.14, "depth": 9.3, "units": "m", "confidence": 0.8}, "transform": {"position": [-1.0, 3.963105213288136, 0.39999999999999947], "rotation": [-0.0, 0.0, 0.55], "scale": [2.6459735740720443, 0.14, 9.3]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "roof_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "tile"}}, "material": "tile", "materialLayers": ["tile"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "tiles-0", "kind": "ridge", "description": "barrel tile courses"}], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.01, "normalPattern": "glazed tile with grout grooves", "displacementPattern": "", "occlusionPattern": "grout-line occlusion", "edgeWearPattern": "worn tile edges", "notes": "ceramic surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(200, 87, 58, 1.0)", "secondaryAlbedo": "rgba(200, 87, 58, 1.0)", "materialClass": "ceramic", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}, "uvContract": {"status": "unwrapped", "strategy": "generated procedural coordinates", "materialId": "tile"}, "materialRegions": [{"regionId": "tile", "materialId": "tile", "profileId": "stone.natural", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\nha-vang-ban-cong\\/lab-i2t/nhavang/material-evidence/03-tile.png", "bbox": {"x": 240, "y": 40, "width": 60, "height": 25}, "sourceWidth": 599, "sourceHeight": 656, "loaderWarnings": [], "coverage": 0.0038}}]};
  node_roof_0_96.add(mesh_roof_0_96);
  meshes["roof_0"] = mesh_roof_0_96;
  colliders["roof_0"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["roof_0"] ??= [];
  destructionGroups["roof_0"].push(node_roof_0_96);

  const endpoint_roof_1_97 = makeAttachmentEndpoint(null);
  const node_roof_1_97 = new THREE.Group();
  node_roof_1_97.name = "Clay tile roof slope__pivot";
  node_roof_1_97.scale.set(1, 1, 1);
  if (endpoint_roof_1_97) {
    node_roof_1_97.position.copy(endpoint_roof_1_97.start);
    node_roof_1_97.rotation.set(-0.0, 0.0, -0.55);
  } else {
    node_roof_1_97.position.set(1.0, 3.963105213288136, 0.39999999999999947);
    node_roof_1_97.rotation.set(-0.0, 0.0, -0.55);
  }
  node_roof_1_97.userData.sculptComponent = {"id": "roof_1", "name": "Clay tile roof slope", "level": "macro", "role": "body", "importance": 0.85, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shell", "attachment": null, "dimensions": {"width": 2.6459735740720443, "height": 0.14, "depth": 9.3, "units": "m", "confidence": 0.8}, "transform": {"position": [1.0, 3.963105213288136, 0.39999999999999947], "rotation": [-0.0, 0.0, -0.55], "scale": [2.6459735740720443, 0.14, 9.3]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "roof_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "tile"}}, "material": "tile", "materialLayers": ["tile"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "tiles-1", "kind": "ridge", "description": "barrel tile courses"}], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.01, "normalPattern": "glazed tile with grout grooves", "displacementPattern": "", "occlusionPattern": "grout-line occlusion", "edgeWearPattern": "worn tile edges", "notes": "ceramic surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(200, 87, 58, 1.0)", "secondaryAlbedo": "rgba(200, 87, 58, 1.0)", "materialClass": "ceramic", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_roof_1_97.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "roof_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "tile"}};
  (nodes["shell"] ?? root).add(node_roof_1_97);
  nodes["roof_1"] = node_roof_1_97;
  const mesh_roof_1_97Geometry = endpoint_roof_1_97
    ? new THREE.CylinderGeometry(endpoint_roof_1_97.endRadius, endpoint_roof_1_97.baseRadius, endpoint_roof_1_97.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_roof_1_97) {
    mesh_roof_1_97Geometry.scale(2.6459735740720443, 0.14, 9.3);
  }
  const mesh_roof_1_97 = new THREE.Mesh(
    mesh_roof_1_97Geometry,
    materialMap["tile"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_roof_1_97.name = "Clay tile roof slope";
  if (endpoint_roof_1_97) {
    mesh_roof_1_97.position.copy(endpoint_roof_1_97.midpoint);
    mesh_roof_1_97.quaternion.copy(endpoint_roof_1_97.quaternion);
  }
  mesh_roof_1_97.castShadow = options.castShadow ?? true;
  mesh_roof_1_97.receiveShadow = options.receiveShadow ?? true;
  mesh_roof_1_97.userData.sculptComponent = {"id": "roof_1", "name": "Clay tile roof slope", "level": "macro", "role": "body", "importance": 0.85, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shell", "attachment": null, "dimensions": {"width": 2.6459735740720443, "height": 0.14, "depth": 9.3, "units": "m", "confidence": 0.8}, "transform": {"position": [1.0, 3.963105213288136, 0.39999999999999947], "rotation": [-0.0, 0.0, -0.55], "scale": [2.6459735740720443, 0.14, 9.3]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "roof_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "tile"}}, "material": "tile", "materialLayers": ["tile"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "tiles-1", "kind": "ridge", "description": "barrel tile courses"}], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.01, "normalPattern": "glazed tile with grout grooves", "displacementPattern": "", "occlusionPattern": "grout-line occlusion", "edgeWearPattern": "worn tile edges", "notes": "ceramic surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(200, 87, 58, 1.0)", "secondaryAlbedo": "rgba(200, 87, 58, 1.0)", "materialClass": "ceramic", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_roof_1_97.add(mesh_roof_1_97);
  meshes["roof_1"] = mesh_roof_1_97;
  colliders["roof_1"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["roof_1"] ??= [];
  destructionGroups["roof_1"].push(node_roof_1_97);

  const endpoint_gable_98 = makeAttachmentEndpoint(null);
  const node_gable_98 = new THREE.Group();
  node_gable_98.name = "Front gable wall__pivot";
  node_gable_98.scale.set(1, 1, 1);
  if (endpoint_gable_98) {
    node_gable_98.position.copy(endpoint_gable_98.start);
    node_gable_98.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_gable_98.position.set(0.0, 0.6131052132881365, -0.1);
    node_gable_98.rotation.set(-0.0, 0.0, -0.0);
  }
  node_gable_98.userData.sculptComponent = {"id": "gable", "name": "Front gable wall", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "eave", "attachment": null, "dimensions": {"width": 3.8, "height": 1.2262104265762714, "depth": 0.2, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, 0.6131052132881365, -0.1], "rotation": [-0.0, 0.0, -0.0], "scale": [3.8, 1.2262104265762714, 0.2]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "gable", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wall"}}, "material": "wall", "materialLayers": ["wall"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(232, 180, 64, 1.0)", "secondaryAlbedo": "rgba(217, 162, 50, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_gable_98.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "gable", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wall"}};
  (nodes["eave"] ?? root).add(node_gable_98);
  nodes["gable"] = node_gable_98;
  const mesh_gable_98Geometry = endpoint_gable_98
    ? new THREE.CylinderGeometry(endpoint_gable_98.endRadius, endpoint_gable_98.baseRadius, endpoint_gable_98.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_gable_98) {
    mesh_gable_98Geometry.scale(3.8, 1.2262104265762714, 0.2);
  }
  const mesh_gable_98 = new THREE.Mesh(
    mesh_gable_98Geometry,
    materialMap["wall"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_gable_98.name = "Front gable wall";
  if (endpoint_gable_98) {
    mesh_gable_98.position.copy(endpoint_gable_98.midpoint);
    mesh_gable_98.quaternion.copy(endpoint_gable_98.quaternion);
  }
  mesh_gable_98.castShadow = options.castShadow ?? true;
  mesh_gable_98.receiveShadow = options.receiveShadow ?? true;
  mesh_gable_98.userData.sculptComponent = {"id": "gable", "name": "Front gable wall", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "eave", "attachment": null, "dimensions": {"width": 3.8, "height": 1.2262104265762714, "depth": 0.2, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, 0.6131052132881365, -0.1], "rotation": [-0.0, 0.0, -0.0], "scale": [3.8, 1.2262104265762714, 0.2]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "gable", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wall"}}, "material": "wall", "materialLayers": ["wall"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(232, 180, 64, 1.0)", "secondaryAlbedo": "rgba(217, 162, 50, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_gable_98.add(mesh_gable_98);
  meshes["gable"] = mesh_gable_98;
  colliders["gable"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["gable"] ??= [];
  destructionGroups["gable"].push(node_gable_98);

  const endpoint_gable_back_99 = makeAttachmentEndpoint(null);
  const node_gable_back_99 = new THREE.Group();
  node_gable_back_99.name = "Back gable wall__pivot";
  node_gable_back_99.scale.set(1, 1, 1);
  if (endpoint_gable_back_99) {
    node_gable_back_99.position.copy(endpoint_gable_back_99.start);
    node_gable_back_99.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_gable_back_99.position.set(0.0, 5.463105213288136, -0.025000000000000355);
    node_gable_back_99.rotation.set(-0.0, 0.0, -0.0);
  }
  node_gable_back_99.userData.sculptComponent = {"id": "gable_back", "name": "Back gable wall", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "back", "attachment": null, "dimensions": {"width": 3.8, "height": 1.2262104265762714, "depth": 0.2, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, 5.463105213288136, -0.025000000000000355], "rotation": [-0.0, 0.0, -0.0], "scale": [3.8, 1.2262104265762714, 0.2]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "gable_back", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wall"}}, "material": "wall", "materialLayers": ["wall"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(232, 180, 64, 1.0)", "secondaryAlbedo": "rgba(217, 162, 50, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_gable_back_99.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "gable_back", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wall"}};
  (nodes["back"] ?? root).add(node_gable_back_99);
  nodes["gable_back"] = node_gable_back_99;
  const mesh_gable_back_99Geometry = endpoint_gable_back_99
    ? new THREE.CylinderGeometry(endpoint_gable_back_99.endRadius, endpoint_gable_back_99.baseRadius, endpoint_gable_back_99.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_gable_back_99) {
    mesh_gable_back_99Geometry.scale(3.8, 1.2262104265762714, 0.2);
  }
  const mesh_gable_back_99 = new THREE.Mesh(
    mesh_gable_back_99Geometry,
    materialMap["wall"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_gable_back_99.name = "Back gable wall";
  if (endpoint_gable_back_99) {
    mesh_gable_back_99.position.copy(endpoint_gable_back_99.midpoint);
    mesh_gable_back_99.quaternion.copy(endpoint_gable_back_99.quaternion);
  }
  mesh_gable_back_99.castShadow = options.castShadow ?? true;
  mesh_gable_back_99.receiveShadow = options.receiveShadow ?? true;
  mesh_gable_back_99.userData.sculptComponent = {"id": "gable_back", "name": "Back gable wall", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "back", "attachment": null, "dimensions": {"width": 3.8, "height": 1.2262104265762714, "depth": 0.2, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, 5.463105213288136, -0.025000000000000355], "rotation": [-0.0, 0.0, -0.0], "scale": [3.8, 1.2262104265762714, 0.2]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "gable_back", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wall"}}, "material": "wall", "materialLayers": ["wall"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(232, 180, 64, 1.0)", "secondaryAlbedo": "rgba(217, 162, 50, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_gable_back_99.add(mesh_gable_back_99);
  meshes["gable_back"] = mesh_gable_back_99;
  colliders["gable_back"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["gable_back"] ??= [];
  destructionGroups["gable_back"].push(node_gable_back_99);

  const endpoint_gable_post_0_100 = makeAttachmentEndpoint(null);
  const node_gable_post_0_100 = new THREE.Group();
  node_gable_post_0_100.name = "Gable end post__pivot";
  node_gable_post_0_100.scale.set(1, 1, 1);
  if (endpoint_gable_post_0_100) {
    node_gable_post_0_100.position.copy(endpoint_gable_post_0_100.start);
    node_gable_post_0_100.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_gable_post_0_100.position.set(-1.9, 0.4499999999999993, -0.05);
    node_gable_post_0_100.rotation.set(-0.0, 0.0, -0.0);
  }
  node_gable_post_0_100.userData.sculptComponent = {"id": "gable_post_0", "name": "Gable end post", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "eave", "attachment": null, "dimensions": {"width": 0.25, "height": 0.9, "depth": 0.25, "units": "m", "confidence": 0.8}, "transform": {"position": [-1.9, 0.4499999999999993, -0.05], "rotation": [-0.0, 0.0, -0.0], "scale": [0.25, 0.9, 0.25]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "gable_post_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wall"}}, "material": "wall", "materialLayers": ["wall"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "f-gable_post_0", "kind": "contour", "description": "gable end post outline"}], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(232, 180, 64, 1.0)", "secondaryAlbedo": "rgba(217, 162, 50, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_gable_post_0_100.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "gable_post_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wall"}};
  (nodes["eave"] ?? root).add(node_gable_post_0_100);
  nodes["gable_post_0"] = node_gable_post_0_100;
  const mesh_gable_post_0_100Geometry = endpoint_gable_post_0_100
    ? new THREE.CylinderGeometry(endpoint_gable_post_0_100.endRadius, endpoint_gable_post_0_100.baseRadius, endpoint_gable_post_0_100.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_gable_post_0_100) {
    mesh_gable_post_0_100Geometry.scale(0.25, 0.9, 0.25);
  }
  const mesh_gable_post_0_100 = new THREE.Mesh(
    mesh_gable_post_0_100Geometry,
    materialMap["wall"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_gable_post_0_100.name = "Gable end post";
  if (endpoint_gable_post_0_100) {
    mesh_gable_post_0_100.position.copy(endpoint_gable_post_0_100.midpoint);
    mesh_gable_post_0_100.quaternion.copy(endpoint_gable_post_0_100.quaternion);
  }
  mesh_gable_post_0_100.castShadow = options.castShadow ?? true;
  mesh_gable_post_0_100.receiveShadow = options.receiveShadow ?? true;
  mesh_gable_post_0_100.userData.sculptComponent = {"id": "gable_post_0", "name": "Gable end post", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "eave", "attachment": null, "dimensions": {"width": 0.25, "height": 0.9, "depth": 0.25, "units": "m", "confidence": 0.8}, "transform": {"position": [-1.9, 0.4499999999999993, -0.05], "rotation": [-0.0, 0.0, -0.0], "scale": [0.25, 0.9, 0.25]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "gable_post_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wall"}}, "material": "wall", "materialLayers": ["wall"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "f-gable_post_0", "kind": "contour", "description": "gable end post outline"}], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(232, 180, 64, 1.0)", "secondaryAlbedo": "rgba(217, 162, 50, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_gable_post_0_100.add(mesh_gable_post_0_100);
  meshes["gable_post_0"] = mesh_gable_post_0_100;
  colliders["gable_post_0"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["gable_post_0"] ??= [];
  destructionGroups["gable_post_0"].push(node_gable_post_0_100);

  const endpoint_gable_post_1_101 = makeAttachmentEndpoint(null);
  const node_gable_post_1_101 = new THREE.Group();
  node_gable_post_1_101.name = "Gable end post__pivot";
  node_gable_post_1_101.scale.set(1, 1, 1);
  if (endpoint_gable_post_1_101) {
    node_gable_post_1_101.position.copy(endpoint_gable_post_1_101.start);
    node_gable_post_1_101.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_gable_post_1_101.position.set(1.9, 0.4499999999999993, -0.05);
    node_gable_post_1_101.rotation.set(-0.0, 0.0, -0.0);
  }
  node_gable_post_1_101.userData.sculptComponent = {"id": "gable_post_1", "name": "Gable end post", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "eave", "attachment": null, "dimensions": {"width": 0.25, "height": 0.9, "depth": 0.25, "units": "m", "confidence": 0.8}, "transform": {"position": [1.9, 0.4499999999999993, -0.05], "rotation": [-0.0, 0.0, -0.0], "scale": [0.25, 0.9, 0.25]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "gable_post_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wall"}}, "material": "wall", "materialLayers": ["wall"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(232, 180, 64, 1.0)", "secondaryAlbedo": "rgba(217, 162, 50, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_gable_post_1_101.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "gable_post_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wall"}};
  (nodes["eave"] ?? root).add(node_gable_post_1_101);
  nodes["gable_post_1"] = node_gable_post_1_101;
  const mesh_gable_post_1_101Geometry = endpoint_gable_post_1_101
    ? new THREE.CylinderGeometry(endpoint_gable_post_1_101.endRadius, endpoint_gable_post_1_101.baseRadius, endpoint_gable_post_1_101.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_gable_post_1_101) {
    mesh_gable_post_1_101Geometry.scale(0.25, 0.9, 0.25);
  }
  const mesh_gable_post_1_101 = new THREE.Mesh(
    mesh_gable_post_1_101Geometry,
    materialMap["wall"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_gable_post_1_101.name = "Gable end post";
  if (endpoint_gable_post_1_101) {
    mesh_gable_post_1_101.position.copy(endpoint_gable_post_1_101.midpoint);
    mesh_gable_post_1_101.quaternion.copy(endpoint_gable_post_1_101.quaternion);
  }
  mesh_gable_post_1_101.castShadow = options.castShadow ?? true;
  mesh_gable_post_1_101.receiveShadow = options.receiveShadow ?? true;
  mesh_gable_post_1_101.userData.sculptComponent = {"id": "gable_post_1", "name": "Gable end post", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "eave", "attachment": null, "dimensions": {"width": 0.25, "height": 0.9, "depth": 0.25, "units": "m", "confidence": 0.8}, "transform": {"position": [1.9, 0.4499999999999993, -0.05], "rotation": [-0.0, 0.0, -0.0], "scale": [0.25, 0.9, 0.25]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "gable_post_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wall"}}, "material": "wall", "materialLayers": ["wall"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(232, 180, 64, 1.0)", "secondaryAlbedo": "rgba(217, 162, 50, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_gable_post_1_101.add(mesh_gable_post_1_101);
  meshes["gable_post_1"] = mesh_gable_post_1_101;
  colliders["gable_post_1"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["gable_post_1"] ??= [];
  destructionGroups["gable_post_1"].push(node_gable_post_1_101);

  const endpoint_side_win_0_0_102 = makeAttachmentEndpoint(null);
  const node_side_win_0_0_102 = new THREE.Group();
  node_side_win_0_0_102.name = "Side shuttered window__pivot";
  node_side_win_0_0_102.scale.set(1, 1, 1);
  if (endpoint_side_win_0_0_102) {
    node_side_win_0_0_102.position.copy(endpoint_side_win_0_0_102.start);
    node_side_win_0_0_102.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_side_win_0_0_102.position.set(-0.14500000000000002, -0.6499999999999995, 0.0);
    node_side_win_0_0_102.rotation.set(-0.0, 0.0, -0.0);
  }
  node_side_win_0_0_102.userData.sculptComponent = {"id": "side_win_0_0", "name": "Side shuttered window", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "side_0", "attachment": null, "dimensions": {"width": 0.06, "height": 0.9, "depth": 0.6, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.14500000000000002, -0.6499999999999995, 0.0], "rotation": [-0.0, 0.0, -0.0], "scale": [0.06, 0.9, 0.6]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "side_win_0_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "shutter"}}, "material": "shutter", "materialLayers": ["shutter"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "f-side_win_0_0", "kind": "contour", "description": "side shuttered window outline"}], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(47, 91, 58, 1.0)", "secondaryAlbedo": "rgba(47, 91, 58, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_side_win_0_0_102.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "side_win_0_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "shutter"}};
  (nodes["side_0"] ?? root).add(node_side_win_0_0_102);
  nodes["side_win_0_0"] = node_side_win_0_0_102;
  const mesh_side_win_0_0_102Geometry = endpoint_side_win_0_0_102
    ? new THREE.CylinderGeometry(endpoint_side_win_0_0_102.endRadius, endpoint_side_win_0_0_102.baseRadius, endpoint_side_win_0_0_102.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_side_win_0_0_102) {
    mesh_side_win_0_0_102Geometry.scale(0.06, 0.9, 0.6);
  }
  const mesh_side_win_0_0_102 = new THREE.Mesh(
    mesh_side_win_0_0_102Geometry,
    materialMap["shutter"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_side_win_0_0_102.name = "Side shuttered window";
  if (endpoint_side_win_0_0_102) {
    mesh_side_win_0_0_102.position.copy(endpoint_side_win_0_0_102.midpoint);
    mesh_side_win_0_0_102.quaternion.copy(endpoint_side_win_0_0_102.quaternion);
  }
  mesh_side_win_0_0_102.castShadow = options.castShadow ?? true;
  mesh_side_win_0_0_102.receiveShadow = options.receiveShadow ?? true;
  mesh_side_win_0_0_102.userData.sculptComponent = {"id": "side_win_0_0", "name": "Side shuttered window", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "side_0", "attachment": null, "dimensions": {"width": 0.06, "height": 0.9, "depth": 0.6, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.14500000000000002, -0.6499999999999995, 0.0], "rotation": [-0.0, 0.0, -0.0], "scale": [0.06, 0.9, 0.6]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "side_win_0_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "shutter"}}, "material": "shutter", "materialLayers": ["shutter"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "f-side_win_0_0", "kind": "contour", "description": "side shuttered window outline"}], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(47, 91, 58, 1.0)", "secondaryAlbedo": "rgba(47, 91, 58, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_side_win_0_0_102.add(mesh_side_win_0_0_102);
  meshes["side_win_0_0"] = mesh_side_win_0_0_102;
  colliders["side_win_0_0"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["side_win_0_0"] ??= [];
  destructionGroups["side_win_0_0"].push(node_side_win_0_0_102);

  const endpoint_side_win_0_1_103 = makeAttachmentEndpoint(null);
  const node_side_win_0_1_103 = new THREE.Group();
  node_side_win_0_1_103.name = "Side shuttered window__pivot";
  node_side_win_0_1_103.scale.set(1, 1, 1);
  if (endpoint_side_win_0_1_103) {
    node_side_win_0_1_103.position.copy(endpoint_side_win_0_1_103.start);
    node_side_win_0_1_103.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_side_win_0_1_103.position.set(0.14500000000000002, -0.6499999999999995, 0.0);
    node_side_win_0_1_103.rotation.set(-0.0, 0.0, -0.0);
  }
  node_side_win_0_1_103.userData.sculptComponent = {"id": "side_win_0_1", "name": "Side shuttered window", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "side_1", "attachment": null, "dimensions": {"width": 0.06, "height": 0.9, "depth": 0.6, "units": "m", "confidence": 0.8}, "transform": {"position": [0.14500000000000002, -0.6499999999999995, 0.0], "rotation": [-0.0, 0.0, -0.0], "scale": [0.06, 0.9, 0.6]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "side_win_0_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "shutter"}}, "material": "shutter", "materialLayers": ["shutter"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(47, 91, 58, 1.0)", "secondaryAlbedo": "rgba(47, 91, 58, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_side_win_0_1_103.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "side_win_0_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "shutter"}};
  (nodes["side_1"] ?? root).add(node_side_win_0_1_103);
  nodes["side_win_0_1"] = node_side_win_0_1_103;
  const mesh_side_win_0_1_103Geometry = endpoint_side_win_0_1_103
    ? new THREE.CylinderGeometry(endpoint_side_win_0_1_103.endRadius, endpoint_side_win_0_1_103.baseRadius, endpoint_side_win_0_1_103.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_side_win_0_1_103) {
    mesh_side_win_0_1_103Geometry.scale(0.06, 0.9, 0.6);
  }
  const mesh_side_win_0_1_103 = new THREE.Mesh(
    mesh_side_win_0_1_103Geometry,
    materialMap["shutter"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_side_win_0_1_103.name = "Side shuttered window";
  if (endpoint_side_win_0_1_103) {
    mesh_side_win_0_1_103.position.copy(endpoint_side_win_0_1_103.midpoint);
    mesh_side_win_0_1_103.quaternion.copy(endpoint_side_win_0_1_103.quaternion);
  }
  mesh_side_win_0_1_103.castShadow = options.castShadow ?? true;
  mesh_side_win_0_1_103.receiveShadow = options.receiveShadow ?? true;
  mesh_side_win_0_1_103.userData.sculptComponent = {"id": "side_win_0_1", "name": "Side shuttered window", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "side_1", "attachment": null, "dimensions": {"width": 0.06, "height": 0.9, "depth": 0.6, "units": "m", "confidence": 0.8}, "transform": {"position": [0.14500000000000002, -0.6499999999999995, 0.0], "rotation": [-0.0, 0.0, -0.0], "scale": [0.06, 0.9, 0.6]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "side_win_0_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "shutter"}}, "material": "shutter", "materialLayers": ["shutter"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(47, 91, 58, 1.0)", "secondaryAlbedo": "rgba(47, 91, 58, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_side_win_0_1_103.add(mesh_side_win_0_1_103);
  meshes["side_win_0_1"] = mesh_side_win_0_1_103;
  colliders["side_win_0_1"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["side_win_0_1"] ??= [];
  destructionGroups["side_win_0_1"].push(node_side_win_0_1_103);

  const endpoint_side_win_1_0_104 = makeAttachmentEndpoint(null);
  const node_side_win_1_0_104 = new THREE.Group();
  node_side_win_1_0_104.name = "Side shuttered window__pivot";
  node_side_win_1_0_104.scale.set(1, 1, 1);
  if (endpoint_side_win_1_0_104) {
    node_side_win_1_0_104.position.copy(endpoint_side_win_1_0_104.start);
    node_side_win_1_0_104.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_side_win_1_0_104.position.set(-0.14500000000000002, 1.5500000000000007, 0.0);
    node_side_win_1_0_104.rotation.set(-0.0, 0.0, -0.0);
  }
  node_side_win_1_0_104.userData.sculptComponent = {"id": "side_win_1_0", "name": "Side shuttered window", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "side_0", "attachment": null, "dimensions": {"width": 0.06, "height": 0.9, "depth": 0.6, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.14500000000000002, 1.5500000000000007, 0.0], "rotation": [-0.0, 0.0, -0.0], "scale": [0.06, 0.9, 0.6]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "side_win_1_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "shutter"}}, "material": "shutter", "materialLayers": ["shutter"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(47, 91, 58, 1.0)", "secondaryAlbedo": "rgba(47, 91, 58, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_side_win_1_0_104.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "side_win_1_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "shutter"}};
  (nodes["side_0"] ?? root).add(node_side_win_1_0_104);
  nodes["side_win_1_0"] = node_side_win_1_0_104;
  const mesh_side_win_1_0_104Geometry = endpoint_side_win_1_0_104
    ? new THREE.CylinderGeometry(endpoint_side_win_1_0_104.endRadius, endpoint_side_win_1_0_104.baseRadius, endpoint_side_win_1_0_104.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_side_win_1_0_104) {
    mesh_side_win_1_0_104Geometry.scale(0.06, 0.9, 0.6);
  }
  const mesh_side_win_1_0_104 = new THREE.Mesh(
    mesh_side_win_1_0_104Geometry,
    materialMap["shutter"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_side_win_1_0_104.name = "Side shuttered window";
  if (endpoint_side_win_1_0_104) {
    mesh_side_win_1_0_104.position.copy(endpoint_side_win_1_0_104.midpoint);
    mesh_side_win_1_0_104.quaternion.copy(endpoint_side_win_1_0_104.quaternion);
  }
  mesh_side_win_1_0_104.castShadow = options.castShadow ?? true;
  mesh_side_win_1_0_104.receiveShadow = options.receiveShadow ?? true;
  mesh_side_win_1_0_104.userData.sculptComponent = {"id": "side_win_1_0", "name": "Side shuttered window", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "side_0", "attachment": null, "dimensions": {"width": 0.06, "height": 0.9, "depth": 0.6, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.14500000000000002, 1.5500000000000007, 0.0], "rotation": [-0.0, 0.0, -0.0], "scale": [0.06, 0.9, 0.6]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "side_win_1_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "shutter"}}, "material": "shutter", "materialLayers": ["shutter"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(47, 91, 58, 1.0)", "secondaryAlbedo": "rgba(47, 91, 58, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_side_win_1_0_104.add(mesh_side_win_1_0_104);
  meshes["side_win_1_0"] = mesh_side_win_1_0_104;
  colliders["side_win_1_0"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["side_win_1_0"] ??= [];
  destructionGroups["side_win_1_0"].push(node_side_win_1_0_104);

  const endpoint_side_win_1_1_105 = makeAttachmentEndpoint(null);
  const node_side_win_1_1_105 = new THREE.Group();
  node_side_win_1_1_105.name = "Side shuttered window__pivot";
  node_side_win_1_1_105.scale.set(1, 1, 1);
  if (endpoint_side_win_1_1_105) {
    node_side_win_1_1_105.position.copy(endpoint_side_win_1_1_105.start);
    node_side_win_1_1_105.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_side_win_1_1_105.position.set(0.14500000000000002, 1.5500000000000007, 0.0);
    node_side_win_1_1_105.rotation.set(-0.0, 0.0, -0.0);
  }
  node_side_win_1_1_105.userData.sculptComponent = {"id": "side_win_1_1", "name": "Side shuttered window", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "side_1", "attachment": null, "dimensions": {"width": 0.06, "height": 0.9, "depth": 0.6, "units": "m", "confidence": 0.8}, "transform": {"position": [0.14500000000000002, 1.5500000000000007, 0.0], "rotation": [-0.0, 0.0, -0.0], "scale": [0.06, 0.9, 0.6]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "side_win_1_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "shutter"}}, "material": "shutter", "materialLayers": ["shutter"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(47, 91, 58, 1.0)", "secondaryAlbedo": "rgba(47, 91, 58, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_side_win_1_1_105.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "side_win_1_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "shutter"}};
  (nodes["side_1"] ?? root).add(node_side_win_1_1_105);
  nodes["side_win_1_1"] = node_side_win_1_1_105;
  const mesh_side_win_1_1_105Geometry = endpoint_side_win_1_1_105
    ? new THREE.CylinderGeometry(endpoint_side_win_1_1_105.endRadius, endpoint_side_win_1_1_105.baseRadius, endpoint_side_win_1_1_105.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_side_win_1_1_105) {
    mesh_side_win_1_1_105Geometry.scale(0.06, 0.9, 0.6);
  }
  const mesh_side_win_1_1_105 = new THREE.Mesh(
    mesh_side_win_1_1_105Geometry,
    materialMap["shutter"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_side_win_1_1_105.name = "Side shuttered window";
  if (endpoint_side_win_1_1_105) {
    mesh_side_win_1_1_105.position.copy(endpoint_side_win_1_1_105.midpoint);
    mesh_side_win_1_1_105.quaternion.copy(endpoint_side_win_1_1_105.quaternion);
  }
  mesh_side_win_1_1_105.castShadow = options.castShadow ?? true;
  mesh_side_win_1_1_105.receiveShadow = options.receiveShadow ?? true;
  mesh_side_win_1_1_105.userData.sculptComponent = {"id": "side_win_1_1", "name": "Side shuttered window", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "side_1", "attachment": null, "dimensions": {"width": 0.06, "height": 0.9, "depth": 0.6, "units": "m", "confidence": 0.8}, "transform": {"position": [0.14500000000000002, 1.5500000000000007, 0.0], "rotation": [-0.0, 0.0, -0.0], "scale": [0.06, 0.9, 0.6]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "side_win_1_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "shutter"}}, "material": "shutter", "materialLayers": ["shutter"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(47, 91, 58, 1.0)", "secondaryAlbedo": "rgba(47, 91, 58, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_side_win_1_1_105.add(mesh_side_win_1_1_105);
  meshes["side_win_1_1"] = mesh_side_win_1_1_105;
  colliders["side_win_1_1"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["side_win_1_1"] ??= [];
  destructionGroups["side_win_1_1"].push(node_side_win_1_1_105);

  const endpoint_side_win_2_0_106 = makeAttachmentEndpoint(null);
  const node_side_win_2_0_106 = new THREE.Group();
  node_side_win_2_0_106.name = "Side shuttered window__pivot";
  node_side_win_2_0_106.scale.set(1, 1, 1);
  if (endpoint_side_win_2_0_106) {
    node_side_win_2_0_106.position.copy(endpoint_side_win_2_0_106.start);
    node_side_win_2_0_106.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_side_win_2_0_106.position.set(-0.14500000000000002, 3.75, 0.0);
    node_side_win_2_0_106.rotation.set(-0.0, 0.0, -0.0);
  }
  node_side_win_2_0_106.userData.sculptComponent = {"id": "side_win_2_0", "name": "Side shuttered window", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "side_0", "attachment": null, "dimensions": {"width": 0.06, "height": 0.9, "depth": 0.6, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.14500000000000002, 3.75, 0.0], "rotation": [-0.0, 0.0, -0.0], "scale": [0.06, 0.9, 0.6]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "side_win_2_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "shutter"}}, "material": "shutter", "materialLayers": ["shutter"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(47, 91, 58, 1.0)", "secondaryAlbedo": "rgba(47, 91, 58, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_side_win_2_0_106.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "side_win_2_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "shutter"}};
  (nodes["side_0"] ?? root).add(node_side_win_2_0_106);
  nodes["side_win_2_0"] = node_side_win_2_0_106;
  const mesh_side_win_2_0_106Geometry = endpoint_side_win_2_0_106
    ? new THREE.CylinderGeometry(endpoint_side_win_2_0_106.endRadius, endpoint_side_win_2_0_106.baseRadius, endpoint_side_win_2_0_106.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_side_win_2_0_106) {
    mesh_side_win_2_0_106Geometry.scale(0.06, 0.9, 0.6);
  }
  const mesh_side_win_2_0_106 = new THREE.Mesh(
    mesh_side_win_2_0_106Geometry,
    materialMap["shutter"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_side_win_2_0_106.name = "Side shuttered window";
  if (endpoint_side_win_2_0_106) {
    mesh_side_win_2_0_106.position.copy(endpoint_side_win_2_0_106.midpoint);
    mesh_side_win_2_0_106.quaternion.copy(endpoint_side_win_2_0_106.quaternion);
  }
  mesh_side_win_2_0_106.castShadow = options.castShadow ?? true;
  mesh_side_win_2_0_106.receiveShadow = options.receiveShadow ?? true;
  mesh_side_win_2_0_106.userData.sculptComponent = {"id": "side_win_2_0", "name": "Side shuttered window", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "side_0", "attachment": null, "dimensions": {"width": 0.06, "height": 0.9, "depth": 0.6, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.14500000000000002, 3.75, 0.0], "rotation": [-0.0, 0.0, -0.0], "scale": [0.06, 0.9, 0.6]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "side_win_2_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "shutter"}}, "material": "shutter", "materialLayers": ["shutter"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(47, 91, 58, 1.0)", "secondaryAlbedo": "rgba(47, 91, 58, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_side_win_2_0_106.add(mesh_side_win_2_0_106);
  meshes["side_win_2_0"] = mesh_side_win_2_0_106;
  colliders["side_win_2_0"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["side_win_2_0"] ??= [];
  destructionGroups["side_win_2_0"].push(node_side_win_2_0_106);

  const endpoint_side_win_2_1_107 = makeAttachmentEndpoint(null);
  const node_side_win_2_1_107 = new THREE.Group();
  node_side_win_2_1_107.name = "Side shuttered window__pivot";
  node_side_win_2_1_107.scale.set(1, 1, 1);
  if (endpoint_side_win_2_1_107) {
    node_side_win_2_1_107.position.copy(endpoint_side_win_2_1_107.start);
    node_side_win_2_1_107.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_side_win_2_1_107.position.set(0.14500000000000002, 3.75, 0.0);
    node_side_win_2_1_107.rotation.set(-0.0, 0.0, -0.0);
  }
  node_side_win_2_1_107.userData.sculptComponent = {"id": "side_win_2_1", "name": "Side shuttered window", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "side_1", "attachment": null, "dimensions": {"width": 0.06, "height": 0.9, "depth": 0.6, "units": "m", "confidence": 0.8}, "transform": {"position": [0.14500000000000002, 3.75, 0.0], "rotation": [-0.0, 0.0, -0.0], "scale": [0.06, 0.9, 0.6]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "side_win_2_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "shutter"}}, "material": "shutter", "materialLayers": ["shutter"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(47, 91, 58, 1.0)", "secondaryAlbedo": "rgba(47, 91, 58, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_side_win_2_1_107.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "side_win_2_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "shutter"}};
  (nodes["side_1"] ?? root).add(node_side_win_2_1_107);
  nodes["side_win_2_1"] = node_side_win_2_1_107;
  const mesh_side_win_2_1_107Geometry = endpoint_side_win_2_1_107
    ? new THREE.CylinderGeometry(endpoint_side_win_2_1_107.endRadius, endpoint_side_win_2_1_107.baseRadius, endpoint_side_win_2_1_107.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_side_win_2_1_107) {
    mesh_side_win_2_1_107Geometry.scale(0.06, 0.9, 0.6);
  }
  const mesh_side_win_2_1_107 = new THREE.Mesh(
    mesh_side_win_2_1_107Geometry,
    materialMap["shutter"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_side_win_2_1_107.name = "Side shuttered window";
  if (endpoint_side_win_2_1_107) {
    mesh_side_win_2_1_107.position.copy(endpoint_side_win_2_1_107.midpoint);
    mesh_side_win_2_1_107.quaternion.copy(endpoint_side_win_2_1_107.quaternion);
  }
  mesh_side_win_2_1_107.castShadow = options.castShadow ?? true;
  mesh_side_win_2_1_107.receiveShadow = options.receiveShadow ?? true;
  mesh_side_win_2_1_107.userData.sculptComponent = {"id": "side_win_2_1", "name": "Side shuttered window", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "side_1", "attachment": null, "dimensions": {"width": 0.06, "height": 0.9, "depth": 0.6, "units": "m", "confidence": 0.8}, "transform": {"position": [0.14500000000000002, 3.75, 0.0], "rotation": [-0.0, 0.0, -0.0], "scale": [0.06, 0.9, 0.6]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "side_win_2_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "shutter"}}, "material": "shutter", "materialLayers": ["shutter"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(47, 91, 58, 1.0)", "secondaryAlbedo": "rgba(47, 91, 58, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_side_win_2_1_107.add(mesh_side_win_2_1_107);
  meshes["side_win_2_1"] = mesh_side_win_2_1_107;
  colliders["side_win_2_1"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["side_win_2_1"] ??= [];
  destructionGroups["side_win_2_1"].push(node_side_win_2_1_107);

  const endpoint_back_door_108 = makeAttachmentEndpoint(null);
  const node_back_door_108 = new THREE.Group();
  node_back_door_108.name = "Back wooden door__pivot";
  node_back_door_108.scale.set(1, 1, 1);
  if (endpoint_back_door_108) {
    node_back_door_108.position.copy(endpoint_back_door_108.start);
    node_back_door_108.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_back_door_108.position.set(0.0, -3.55, -0.14499999999999957);
    node_back_door_108.rotation.set(-0.0, 0.0, -0.0);
  }
  node_back_door_108.userData.sculptComponent = {"id": "back_door", "name": "Back wooden door", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "back", "attachment": null, "dimensions": {"width": 1.0, "height": 2.0, "depth": 0.06, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, -3.55, -0.14499999999999957], "rotation": [-0.0, 0.0, -0.0], "scale": [1.0, 2.0, 0.06]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "back_door", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "door"}}, "material": "door", "materialLayers": ["door"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "f-back_door", "kind": "contour", "description": "back wooden door outline"}], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(122, 68, 40, 1.0)", "secondaryAlbedo": "rgba(122, 68, 40, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_back_door_108.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "back_door", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "door"}};
  (nodes["back"] ?? root).add(node_back_door_108);
  nodes["back_door"] = node_back_door_108;
  const mesh_back_door_108Geometry = endpoint_back_door_108
    ? new THREE.CylinderGeometry(endpoint_back_door_108.endRadius, endpoint_back_door_108.baseRadius, endpoint_back_door_108.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_back_door_108) {
    mesh_back_door_108Geometry.scale(1.0, 2.0, 0.06);
  }
  const mesh_back_door_108 = new THREE.Mesh(
    mesh_back_door_108Geometry,
    materialMap["door"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_back_door_108.name = "Back wooden door";
  if (endpoint_back_door_108) {
    mesh_back_door_108.position.copy(endpoint_back_door_108.midpoint);
    mesh_back_door_108.quaternion.copy(endpoint_back_door_108.quaternion);
  }
  mesh_back_door_108.castShadow = options.castShadow ?? true;
  mesh_back_door_108.receiveShadow = options.receiveShadow ?? true;
  mesh_back_door_108.userData.sculptComponent = {"id": "back_door", "name": "Back wooden door", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "back", "attachment": null, "dimensions": {"width": 1.0, "height": 2.0, "depth": 0.06, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, -3.55, -0.14499999999999957], "rotation": [-0.0, 0.0, -0.0], "scale": [1.0, 2.0, 0.06]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "back_door", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "door"}}, "material": "door", "materialLayers": ["door"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "f-back_door", "kind": "contour", "description": "back wooden door outline"}], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(122, 68, 40, 1.0)", "secondaryAlbedo": "rgba(122, 68, 40, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_back_door_108.add(mesh_back_door_108);
  meshes["back_door"] = mesh_back_door_108;
  colliders["back_door"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["back_door"] ??= [];
  destructionGroups["back_door"].push(node_back_door_108);

  // repetition system: floors (InstancedMesh, radial, count=3, level=meso)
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
    const cluster = new THREE.InstancedMesh(geo, mat, 3);
    const _m = new THREE.Matrix4();
    const _p = new THREE.Vector3();
    const _q = new THREE.Quaternion();
    const _s = new THREE.Vector3(scl[0], scl[1], scl[2]);
    for (let i = 0; i < 3; i++) {
      const ang = ((0.0) + (i * 360) / 3) * Math.PI / 180;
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

export function createNhaVangBanCongLookDevLights(
  mode: 'neutral' | 'grazing' | 'reference' = 'neutral',
): THREE.Group {
  const lights = new THREE.Group();
  lights.name = "Nha-vang-ban-cong look-dev lights";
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
export function createNhaVangBanCongEnvironment(renderer: THREE.WebGLRenderer): THREE.Texture {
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
export function frameNhaVangBanCongCamera(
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
export function createNhaVangBanCongPresentationComposer(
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

export function configureNhaVangBanCongRenderer(renderer: THREE.WebGLRenderer): void {
  // Load-bearing for view-dependent finishes (anodized / Doppler): without ACES + sRGB
  // the environment reflection reads flat/washed instead of a believable metal response.
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
}

export function createNhaVangBanCongInspectControls(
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
