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

// Generated from ObjectSculptSpec target: Nha Tam bathhouse hut
// Sculpt build pass: optimization-pass
// This factory is intentionally pass-gated. Finish browser screenshot review before unlocking deeper passes.
export function createNhaTamBathhouseHutModel(options: ProceduralModelOptions = {}): THREE.Group {
  const root = new THREE.Group();
  root.name = "Nha Tam bathhouse hut";
  root.userData.reconstructionEvidence = {"itemFamily": null, "subtype": null, "componentAdapter": null, "route": null, "exactnessTier": null, "referenceCamera": {"solved": false, "fovDegrees": 40.0, "aspect": 1.0, "orientation": {"yaw": 0.0, "pitch": 0.0, "roll": 0.0}, "positionHint": [0.0, 0.0, 3.0], "note": "For likeness work, solve the reference camera (forge/stage1_intake/solve_camera_pose.py) so the review render aligns with the photo and the reference can be projected. Confirm by overlay review."}, "approximationNotes": []};
  root.userData.materialPipeline = {"schemaVersion": 1, "status": "proceed", "registry": "C:\\Users\\HuynhPhan\\.img2threejs\\releases\\0c0c49bc168e648dbaf9c8c080474de0b3a941b6\\img2threejs\\docs\\materials\\material-reference.json", "analysisArtifact": "D:\\Project\\game\\avorialife\\tools\\img2threejs\\tam\\material-analysis.json", "targetThreshold": 0.7, "unresolvedNotObservedMaterials": [], "regions": [{"componentId": "wall_l", "regionId": "bamboo", "specMaterialId": "bamboo", "profileId": "fabric.woven-matte", "status": "proceed"}, {"componentId": "rail_l_0", "regionId": "batten", "specMaterialId": "batten", "profileId": "wood.unfinished", "status": "proceed"}, {"componentId": "post_0", "regionId": "wood", "specMaterialId": "wood", "profileId": "wood.varnished", "status": "proceed"}, {"componentId": "door_brace_0", "regionId": "wood_dark", "specMaterialId": "wood_dark", "profileId": "wood.varnished", "status": "proceed"}, {"componentId": "base", "regionId": "brick", "specMaterialId": "brick", "profileId": "stone.natural", "status": "proceed"}, {"componentId": "roof", "regionId": "tile", "specMaterialId": "tile", "profileId": "ceramic.glazed", "status": "proceed"}, {"componentId": "floor_in", "regionId": "floor", "specMaterialId": "floor", "profileId": "stone.natural", "status": "proceed"}, {"componentId": "jar", "regionId": "jar", "specMaterialId": "jar", "profileId": "ceramic.glazed", "status": "proceed"}, {"componentId": "ladle_bowl", "regionId": "ladle", "specMaterialId": "ladle", "profileId": "wood.varnished", "status": "proceed"}, {"componentId": "bucket", "regionId": "bucket", "specMaterialId": "bucket", "profileId": "plastic.glossy", "status": "proceed"}, {"componentId": "towel", "regionId": "towel", "specMaterialId": "towel", "profileId": "fabric.woven-matte", "status": "proceed"}, {"componentId": "towel_stripe_0", "regionId": "towel_stripe", "specMaterialId": "towel_stripe", "profileId": "fabric.woven-matte", "status": "proceed"}, {"componentId": "soap", "regionId": "soap", "specMaterialId": "soap", "profileId": "plastic.matte", "status": "proceed"}, {"componentId": "dish", "regionId": "dish", "specMaterialId": "dish", "profileId": "ceramic.glazed", "status": "proceed"}, {"componentId": "door_ring", "regionId": "iron", "specMaterialId": "iron", "profileId": "metal.steel-brushed", "status": "proceed"}, {"componentId": "pipe", "regionId": "pipe", "specMaterialId": "pipe", "profileId": "wood.varnished", "status": "proceed"}], "controlledViewsRequired": ["albedo-unlit", "environment-reflection", "grazing", "neutral-studio", "reference-beauty"]};
  root.userData.materialReferenceRegistry = "C:\\Users\\HuynhPhan\\.img2threejs\\releases\\0c0c49bc168e648dbaf9c8c080474de0b3a941b6\\img2threejs\\docs\\materials\\material-reference.json";

  const materialMap: Record<string, THREE.Material> = {};
  materialMap["bamboo"] = createSculptMaterial(
    "bamboo",
    {"id": "bamboo", "name": "Woven bamboo mat", "type": "standard", "shaderModel": "MeshStandardMaterial / PBR approximation", "baseColor": "#dba64c", "color": "#dba64c", "albedo": {"dominant": "#dba64c", "secondary": ["#c48d34", "#e8bf6a"], "samplingNotes": "sampled from reference front view"}, "colorVariation": {"palette": ["#dba64c", "#c48d34", "#e8bf6a"], "pattern": "mottled", "amplitude": 0.15, "heightCorrelation": 0.3}, "textureResolution": 1024, "textureProjection": {"mode": "uv", "repeat": [2.0, 2.0], "anisotropy": 8, "texelDensityIntent": "Preserve stable world/object-scale detail; do not stretch micro detail with component scale."}, "surfaceFrequencyBands": [{"id": "macro", "frequency": 2.0, "amplitude": 0.42, "role": "broad color and height breakup"}, {"id": "meso", "frequency": 12.0, "amplitude": 0.22, "role": "ridges, pores, grain, dents, or equivalent visible relief"}, {"id": "micro", "frequency": 56.0, "amplitude": 0.08, "role": "highlight breakup visible under grazing light"}], "roughness": {"base": 0.85, "variation": 0.15, "map": "independent-procedural-field", "localResponse": "higher roughness in cavities, lower roughness on worn edges"}, "metalness": {"base": 0.0, "variation": 0.0}, "normal": {"pattern": "derived-from-independent-height-field", "strength": 0.35, "scale": 24.0, "space": "tangent"}, "bump": {"pattern": "none", "amplitude": 0.0, "scale": 1.0}, "displacement": {"pattern": "none", "amplitude": 0.0, "scale": 1.0, "silhouetteAffects": false}, "ambientOcclusion": {"cavityStrength": 0.25, "contactShadowBias": 0.35, "notes": "Darken creases, seams, intersections, and recessed local features."}, "wear": {"edgeWear": 0.0, "scratches": [], "chips": []}, "dirt": {"amount": 0.0, "cavityBias": 0.0, "color": "#2F2A22"}, "localOverrides": [], "shaderNotes": ["Prefer MeshPhysicalMaterial when clearcoat, sheen, transmission, or thin-surface response is observed; otherwise use MeshStandardMaterial-compatible PBR channels.", "Generate albedo, roughness, height/normal, and AO independently; never alias albedo into roughness.", "Use normal/bump/displacement only when they map to observed surface relief.", "Use displacement geometry when the observed relief changes the close-up silhouette; texture-only relief is insufficient there."], "notes": "Replace with image-derived color, roughness, noise, and edge-wear notes.", "referenceMaterialId": "fabric.woven-matte", "materialFamily": "fabric", "materialSubtype": "woven", "materialFinish": "matte", "materialReference": {"registry": "C:\\Users\\HuynhPhan\\.img2threejs\\releases\\0c0c49bc168e648dbaf9c8c080474de0b3a941b6\\img2threejs\\docs\\materials\\material-reference.json", "profileId": "fabric.woven-matte", "method": "family-subtype-finish", "confidence": 0.785, "sourceRefs": ["three.mesh-physical", "three.texture", "khronos.sheen", "mit.material-recognition"], "requiredMaps": ["map", "roughnessMap", "normalMap"], "optionalMaps": ["sheenColorMap", "sheenRoughnessMap", "aoMap"], "validationViews": ["albedo-unlit", "neutral-studio", "grazing", "reference-beauty"]}, "sheen": {"base": 0.65, "variation": 0.0}, "sheenRoughness": {"base": 0.75, "variation": 0.0}, "referencePbr": {"version": "1.0", "sourceImage": "D:\\Project\\game\\avorialife\\tools\\img2threejs\\tam\\/lab-i2t/tam/material-evidence/00-bamboo.png", "extractor": "stage1_intake/extract_pbr_evidence.py", "method": "single-image pixel evidence with de-lighting estimate; not photogrammetry", "usable": true, "verdict": "pass", "confidence": 0.785, "estimatedFidelity": 0.785, "targetThreshold": 0.7, "hardLimit": "A single image cannot uniquely recover true albedo/roughness/normal/AO; maps are reference-derived estimates.", "maps": {"albedo": {"path": "D:\\Project\\game\\avorialife\\tools\\img2threejs\\tam\\/lab-i2t/tam/material-evidence/pbr-00-bamboo/bamboo_albedo.png", "url": "bamboo_albedo.png", "channel": "albedo", "source": "reference-pixel-extraction"}, "roughness": {"path": "D:\\Project\\game\\avorialife\\tools\\img2threejs\\tam\\/lab-i2t/tam/material-evidence/pbr-00-bamboo/bamboo_roughness.png", "url": "bamboo_roughness.png", "channel": "roughness", "source": "reference-pixel-extraction"}, "height": {"path": "D:\\Project\\game\\avorialife\\tools\\img2threejs\\tam\\/lab-i2t/tam/material-evidence/pbr-00-bamboo/bamboo_height.png", "url": "bamboo_height.png", "channel": "height", "source": "reference-pixel-extraction"}, "normal": {"path": "D:\\Project\\game\\avorialife\\tools\\img2threejs\\tam\\/lab-i2t/tam/material-evidence/pbr-00-bamboo/bamboo_normal.png", "url": "bamboo_normal.png", "channel": "normal", "source": "reference-pixel-extraction"}, "ao": {"path": "D:\\Project\\game\\avorialife\\tools\\img2threejs\\tam\\/lab-i2t/tam/material-evidence/pbr-00-bamboo/bamboo_ao.png", "url": "bamboo_ao.png", "channel": "ao", "source": "reference-pixel-extraction"}}, "diagnostics": {"sourceWidth": 40, "sourceHeight": 80, "mapSize": 512, "cropBBoxPixels": {"x": 0, "y": 0, "width": 40, "height": 80}, "mask": {"backgroundColor": "#AD733D", "backgroundNoise": 88.578, "transparentPixelFraction": 0.0, "foregroundCoverage": 1.0}, "mapStats": {"valueRange": 0.3036, "heightP90Gradient": 0.07353, "roughnessBase": 0.737, "roughnessVariation": 0.126, "normalStrength": 0.242, "blurRadius": 10}, "palette": ["#ECA34B", "#F5B35C", "#FBC36E", "#D78F3F", "#B47537"]}, "warnings": ["image is not clearly isolated from background; using most pixels as material evidence", "object/background separation is weak", "single-image inverse rendering cannot prove true physical PBR; confidence is capped"]}, "textureAnalysis": {"finishClass": "painted-metal", "recipe": {"metalness": 0.0, "roughness": 0.5, "clearcoat": 1.0, "clearcoatRoughness": 0.05, "transmission": 0.0, "ior": 1.5, "envMapIntensity": 1.0, "anisotropy": 0.0, "procedural": "flat-clearcoat"}, "palette": ["#A76D36", "#E39C46", "#F0AE57", "#EEAE5A", "#F0AA54"], "paletteHueRisk": [], "gradientAxis": "horizontal", "stats": {"meanLum": 174.0, "meanSaturation": 0.652, "gradientStrength": 0.283, "mottle": 0.021, "streakRatio": 0.66, "hueSpread": 0.001, "specularFraction": 0.0}}, "materialEvidence": {"componentId": "wall_l", "regionId": "bamboo", "crop": {"path": "D:\\Project\\game\\avorialife\\tools\\img2threejs\\tam\\/lab-i2t/tam/material-evidence/00-bamboo.png", "bbox": {"x": 245, "y": 160, "width": 40, "height": 80}, "sourceWidth": 768, "sourceHeight": 512, "loaderWarnings": [], "coverage": 0.0081}, "observations": ["chromatic base-colour response", "strong image-space gradient; verify it is material pattern, not lighting", "single-image PBR inference requires controlled render validation"], "hypothesis": {"componentId": "wall_l", "regionId": "bamboo", "materialId": null, "family": "fabric", "subtype": "woven", "finish": "matte", "aliases": [], "confidence": 0.785, "source": "vision"}, "alternatives": []}},
    options
  );
  materialMap["batten"] = createSculptMaterial(
    "batten",
    {"id": "batten", "name": "Bamboo batten", "type": "standard", "shaderModel": "MeshStandardMaterial / PBR approximation", "baseColor": "#d6a44e", "color": "#d6a44e", "albedo": {"dominant": "#d6a44e", "secondary": ["#d6a44e"], "samplingNotes": "sampled from reference front view"}, "colorVariation": {"palette": ["#d6a44e"], "pattern": "mottled", "amplitude": 0.15, "heightCorrelation": 0.3}, "textureResolution": 1024, "textureProjection": {"mode": "uv", "repeat": [2.0, 2.0], "anisotropy": 8, "texelDensityIntent": "Preserve stable world/object-scale detail; do not stretch micro detail with component scale."}, "surfaceFrequencyBands": [{"id": "macro", "frequency": 2.0, "amplitude": 0.42, "role": "broad color and height breakup"}, {"id": "meso", "frequency": 12.0, "amplitude": 0.22, "role": "ridges, pores, grain, dents, or equivalent visible relief"}, {"id": "micro", "frequency": 56.0, "amplitude": 0.08, "role": "highlight breakup visible under grazing light"}], "roughness": {"base": 0.72, "variation": 0.15, "map": "independent-procedural-field", "localResponse": "higher roughness in cavities, lower roughness on worn edges"}, "metalness": {"base": 0.0, "variation": 0.0}, "normal": {"pattern": "derived-from-independent-height-field", "strength": 0.35, "scale": 24.0, "space": "tangent"}, "bump": {"pattern": "none", "amplitude": 0.0, "scale": 1.0}, "displacement": {"pattern": "none", "amplitude": 0.0, "scale": 1.0, "silhouetteAffects": false}, "ambientOcclusion": {"cavityStrength": 0.25, "contactShadowBias": 0.35, "notes": "Darken creases, seams, intersections, and recessed local features."}, "wear": {"edgeWear": 0.0, "scratches": [], "chips": []}, "dirt": {"amount": 0.0, "cavityBias": 0.0, "color": "#2F2A22"}, "localOverrides": [], "shaderNotes": ["Prefer MeshPhysicalMaterial when clearcoat, sheen, transmission, or thin-surface response is observed; otherwise use MeshStandardMaterial-compatible PBR channels.", "Generate albedo, roughness, height/normal, and AO independently; never alias albedo into roughness.", "Use normal/bump/displacement only when they map to observed surface relief.", "Use displacement geometry when the observed relief changes the close-up silhouette; texture-only relief is insufficient there."], "notes": "Replace with image-derived color, roughness, noise, and edge-wear notes.", "referenceMaterialId": "wood.unfinished", "materialFamily": "wood", "materialSubtype": "generic", "materialFinish": "unfinished", "materialReference": {"registry": "C:\\Users\\HuynhPhan\\.img2threejs\\releases\\0c0c49bc168e648dbaf9c8c080474de0b3a941b6\\img2threejs\\docs\\materials\\material-reference.json", "profileId": "wood.unfinished", "method": "family-subtype-finish", "confidence": 0.751, "sourceRefs": ["three.mesh-standard", "three.texture", "adobe.pbr-guide-1", "mit.material-recognition"], "requiredMaps": ["map", "roughnessMap", "normalMap"], "optionalMaps": ["aoMap", "anisotropyMap"], "validationViews": ["albedo-unlit", "neutral-studio", "grazing"]}, "anisotropy": {"base": 0.12, "variation": 0.0}, "referencePbr": {"version": "1.0", "sourceImage": "D:\\Project\\game\\avorialife\\tools\\img2threejs\\tam\\/lab-i2t/tam/material-evidence/01-batten.png", "extractor": "stage1_intake/extract_pbr_evidence.py", "method": "single-image pixel evidence with de-lighting estimate; not photogrammetry", "usable": true, "verdict": "pass", "confidence": 0.751, "estimatedFidelity": 0.751, "targetThreshold": 0.7, "hardLimit": "A single image cannot uniquely recover true albedo/roughness/normal/AO; maps are reference-derived estimates.", "maps": {"albedo": {"path": "D:\\Project\\game\\avorialife\\tools\\img2threejs\\tam\\/lab-i2t/tam/material-evidence/pbr-01-batten/batten_albedo.png", "url": "batten_albedo.png", "channel": "albedo", "source": "reference-pixel-extraction"}, "roughness": {"path": "D:\\Project\\game\\avorialife\\tools\\img2threejs\\tam\\/lab-i2t/tam/material-evidence/pbr-01-batten/batten_roughness.png", "url": "batten_roughness.png", "channel": "roughness", "source": "reference-pixel-extraction"}, "height": {"path": "D:\\Project\\game\\avorialife\\tools\\img2threejs\\tam\\/lab-i2t/tam/material-evidence/pbr-01-batten/batten_height.png", "url": "batten_height.png", "channel": "height", "source": "reference-pixel-extraction"}, "normal": {"path": "D:\\Project\\game\\avorialife\\tools\\img2threejs\\tam\\/lab-i2t/tam/material-evidence/pbr-01-batten/batten_normal.png", "url": "batten_normal.png", "channel": "normal", "source": "reference-pixel-extraction"}, "ao": {"path": "D:\\Project\\game\\avorialife\\tools\\img2threejs\\tam\\/lab-i2t/tam/material-evidence/pbr-01-batten/batten_ao.png", "url": "batten_ao.png", "channel": "ao", "source": "reference-pixel-extraction"}}, "diagnostics": {"sourceWidth": 40, "sourceHeight": 10, "mapSize": 512, "cropBBoxPixels": {"x": 0, "y": 0, "width": 40, "height": 10}, "mask": {"backgroundColor": "#F2A84E", "backgroundNoise": 12.884, "transparentPixelFraction": 0.0, "foregroundCoverage": 1.0}, "mapStats": {"valueRange": 0.1611, "heightP90Gradient": 0.03945, "roughnessBase": 0.705, "roughnessVariation": 0.072, "normalStrength": 0.202, "blurRadius": 10}, "palette": ["#F4AC50", "#F6B35B", "#EDA349", "#F8BB6A", "#FBD38F"]}, "warnings": ["image is not clearly isolated from background; using most pixels as material evidence", "object/background separation is weak", "single-image inverse rendering cannot prove true physical PBR; confidence is capped", "low value range weakens height/roughness inference"]}, "textureAnalysis": {"finishClass": "painted-metal", "recipe": {"metalness": 0.0, "roughness": 0.5, "clearcoat": 1.0, "clearcoatRoughness": 0.05, "transmission": 0.0, "ior": 1.5, "envMapIntensity": 1.0, "anisotropy": 0.0, "procedural": "flat-clearcoat"}, "palette": ["#FACD85", "#F5AD50", "#F4AC53", "#F5B25D", "#F2AC52"], "paletteHueRisk": [], "gradientAxis": "vertical", "stats": {"meanLum": 188.4, "meanSaturation": 0.629, "gradientStrength": 0.11, "mottle": 0.006, "streakRatio": 1.51, "hueSpread": 0.0, "specularFraction": 0.0}}, "materialEvidence": {"componentId": "rail_l_0", "regionId": "batten", "crop": {"path": "D:\\Project\\game\\avorialife\\tools\\img2threejs\\tam\\/lab-i2t/tam/material-evidence/01-batten.png", "bbox": {"x": 245, "y": 253, "width": 40, "height": 10}, "sourceWidth": 768, "sourceHeight": 512, "loaderWarnings": [], "coverage": 0.001}, "observations": ["chromatic base-colour response", "single-image PBR inference requires controlled render validation"], "hypothesis": {"componentId": "rail_l_0", "regionId": "batten", "materialId": null, "family": "wood", "subtype": "generic", "finish": "unfinished", "aliases": [], "confidence": 0.751, "source": "vision"}, "alternatives": []}},
    options
  );
  materialMap["wood"] = createSculptMaterial(
    "wood",
    {"id": "wood", "name": "Timber frame", "type": "standard", "shaderModel": "MeshStandardMaterial / PBR approximation", "baseColor": "#b8742f", "color": "#b8742f", "albedo": {"dominant": "#b8742f", "secondary": ["#9c5f24"], "samplingNotes": "sampled from reference front view"}, "colorVariation": {"palette": ["#b8742f", "#9c5f24"], "pattern": "mottled", "amplitude": 0.15, "heightCorrelation": 0.3}, "textureResolution": 1024, "textureProjection": {"mode": "uv", "repeat": [2.0, 2.0], "anisotropy": 8, "texelDensityIntent": "Preserve stable world/object-scale detail; do not stretch micro detail with component scale."}, "surfaceFrequencyBands": [{"id": "macro", "frequency": 2.0, "amplitude": 0.42, "role": "broad color and height breakup"}, {"id": "meso", "frequency": 12.0, "amplitude": 0.22, "role": "ridges, pores, grain, dents, or equivalent visible relief"}, {"id": "micro", "frequency": 56.0, "amplitude": 0.08, "role": "highlight breakup visible under grazing light"}], "roughness": {"base": 0.42, "variation": 0.15, "map": "independent-procedural-field", "localResponse": "higher roughness in cavities, lower roughness on worn edges"}, "metalness": {"base": 0.0, "variation": 0.0}, "normal": {"pattern": "derived-from-independent-height-field", "strength": 0.35, "scale": 24.0, "space": "tangent"}, "bump": {"pattern": "none", "amplitude": 0.0, "scale": 1.0}, "displacement": {"pattern": "none", "amplitude": 0.0, "scale": 1.0, "silhouetteAffects": false}, "ambientOcclusion": {"cavityStrength": 0.25, "contactShadowBias": 0.35, "notes": "Darken creases, seams, intersections, and recessed local features."}, "wear": {"edgeWear": 0.0, "scratches": [], "chips": []}, "dirt": {"amount": 0.0, "cavityBias": 0.0, "color": "#2F2A22"}, "localOverrides": [{"id": "wood-wear", "kind": "scratch", "region": "door edges and post corners", "color": "#d09454", "roughnessDelta": -0.1}], "shaderNotes": ["Prefer MeshPhysicalMaterial when clearcoat, sheen, transmission, or thin-surface response is observed; otherwise use MeshStandardMaterial-compatible PBR channels.", "Generate albedo, roughness, height/normal, and AO independently; never alias albedo into roughness.", "Use normal/bump/displacement only when they map to observed surface relief.", "Use displacement geometry when the observed relief changes the close-up silhouette; texture-only relief is insufficient there."], "notes": "Replace with image-derived color, roughness, noise, and edge-wear notes.", "referenceMaterialId": "wood.varnished", "materialFamily": "wood", "materialSubtype": "generic", "materialFinish": "varnished", "materialReference": {"registry": "C:\\Users\\HuynhPhan\\.img2threejs\\releases\\0c0c49bc168e648dbaf9c8c080474de0b3a941b6\\img2threejs\\docs\\materials\\material-reference.json", "profileId": "wood.varnished", "method": "family-subtype-finish", "confidence": 0.751, "sourceRefs": ["three.mesh-physical", "three.texture", "adobe.pbr-guide-1", "google.filament-pbr"], "requiredMaps": ["map", "roughnessMap", "normalMap"], "optionalMaps": ["clearcoatMap", "clearcoatRoughnessMap", "aoMap"], "validationViews": ["albedo-unlit", "neutral-studio", "grazing", "environment-reflection"]}, "clearcoat": {"base": 0.75, "variation": 0.0}, "clearcoatRoughness": {"base": 0.16, "variation": 0.0}, "ior": {"base": 1.5, "variation": 0.0}, "referencePbr": {"version": "1.0", "sourceImage": "D:\\Project\\game\\avorialife\\tools\\img2threejs\\tam\\/lab-i2t/tam/material-evidence/02-wood.png", "extractor": "stage1_intake/extract_pbr_evidence.py", "method": "single-image pixel evidence with de-lighting estimate; not photogrammetry", "usable": true, "verdict": "pass", "confidence": 0.751, "estimatedFidelity": 0.751, "targetThreshold": 0.7, "hardLimit": "A single image cannot uniquely recover true albedo/roughness/normal/AO; maps are reference-derived estimates.", "maps": {"albedo": {"path": "D:\\Project\\game\\avorialife\\tools\\img2threejs\\tam\\/lab-i2t/tam/material-evidence/pbr-02-wood/wood_albedo.png", "url": "wood_albedo.png", "channel": "albedo", "source": "reference-pixel-extraction"}, "roughness": {"path": "D:\\Project\\game\\avorialife\\tools\\img2threejs\\tam\\/lab-i2t/tam/material-evidence/pbr-02-wood/wood_roughness.png", "url": "wood_roughness.png", "channel": "roughness", "source": "reference-pixel-extraction"}, "height": {"path": "D:\\Project\\game\\avorialife\\tools\\img2threejs\\tam\\/lab-i2t/tam/material-evidence/pbr-02-wood/wood_height.png", "url": "wood_height.png", "channel": "height", "source": "reference-pixel-extraction"}, "normal": {"path": "D:\\Project\\game\\avorialife\\tools\\img2threejs\\tam\\/lab-i2t/tam/material-evidence/pbr-02-wood/wood_normal.png", "url": "wood_normal.png", "channel": "normal", "source": "reference-pixel-extraction"}, "ao": {"path": "D:\\Project\\game\\avorialife\\tools\\img2threejs\\tam\\/lab-i2t/tam/material-evidence/pbr-02-wood/wood_ao.png", "url": "wood_ao.png", "channel": "ao", "source": "reference-pixel-extraction"}}, "diagnostics": {"sourceWidth": 18, "sourceHeight": 150, "mapSize": 512, "cropBBoxPixels": {"x": 0, "y": 0, "width": 18, "height": 150}, "mask": {"backgroundColor": "#BE7949", "backgroundNoise": 20.928, "transparentPixelFraction": 0.0, "foregroundCoverage": 1.0}, "mapStats": {"valueRange": 0.1235, "heightP90Gradient": 0.03533, "roughnessBase": 0.716, "roughnessVariation": 0.062, "normalStrength": 0.198, "blurRadius": 10}, "palette": ["#C77F49", "#C07845", "#CE844B", "#D68D53", "#B7703F"]}, "warnings": ["image is not clearly isolated from background; using most pixels as material evidence", "object/background separation is weak", "single-image inverse rendering cannot prove true physical PBR; confidence is capped", "low value range weakens height/roughness inference"]}, "textureAnalysis": {"finishClass": "painted-metal", "recipe": {"metalness": 0.0, "roughness": 0.5, "clearcoat": 1.0, "clearcoatRoughness": 0.05, "transmission": 0.0, "ior": 1.5, "envMapIntensity": 1.0, "anisotropy": 0.0, "procedural": "flat-clearcoat"}, "palette": ["#CD864D", "#D08950", "#C67E47", "#BE7744", "#BF7542"], "paletteHueRisk": [], "gradientAxis": "horizontal", "stats": {"meanLum": 142.6, "meanSaturation": 0.635, "gradientStrength": 0.075, "mottle": 0.004, "streakRatio": 0.73, "hueSpread": 0.0, "specularFraction": 0.0}}, "materialEvidence": {"componentId": "post_0", "regionId": "wood", "crop": {"path": "D:\\Project\\game\\avorialife\\tools\\img2threejs\\tam\\/lab-i2t/tam/material-evidence/02-wood.png", "bbox": {"x": 218, "y": 200, "width": 18, "height": 150}, "sourceWidth": 768, "sourceHeight": 512, "loaderWarnings": [], "coverage": 0.0069}, "observations": ["chromatic base-colour response", "single-image PBR inference requires controlled render validation"], "hypothesis": {"componentId": "post_0", "regionId": "wood", "materialId": null, "family": "wood", "subtype": "generic", "finish": "varnished", "aliases": [], "confidence": 0.751, "source": "vision"}, "alternatives": []}},
    options
  );
  materialMap["wood_dark"] = createSculptMaterial(
    "wood_dark",
    {"id": "wood_dark", "name": "Dark timber", "type": "standard", "shaderModel": "MeshStandardMaterial / PBR approximation", "baseColor": "#8a5225", "color": "#8a5225", "albedo": {"dominant": "#8a5225", "secondary": ["#8a5225"], "samplingNotes": "sampled from reference front view"}, "colorVariation": {"palette": ["#8a5225"], "pattern": "mottled", "amplitude": 0.15, "heightCorrelation": 0.3}, "textureResolution": 1024, "textureProjection": {"mode": "uv", "repeat": [2.0, 2.0], "anisotropy": 8, "texelDensityIntent": "Preserve stable world/object-scale detail; do not stretch micro detail with component scale."}, "surfaceFrequencyBands": [{"id": "macro", "frequency": 2.0, "amplitude": 0.42, "role": "broad color and height breakup"}, {"id": "meso", "frequency": 12.0, "amplitude": 0.22, "role": "ridges, pores, grain, dents, or equivalent visible relief"}, {"id": "micro", "frequency": 56.0, "amplitude": 0.08, "role": "highlight breakup visible under grazing light"}], "roughness": {"base": 0.42, "variation": 0.15, "map": "independent-procedural-field", "localResponse": "higher roughness in cavities, lower roughness on worn edges"}, "metalness": {"base": 0.0, "variation": 0.0}, "normal": {"pattern": "derived-from-independent-height-field", "strength": 0.35, "scale": 24.0, "space": "tangent"}, "bump": {"pattern": "none", "amplitude": 0.0, "scale": 1.0}, "displacement": {"pattern": "none", "amplitude": 0.0, "scale": 1.0, "silhouetteAffects": false}, "ambientOcclusion": {"cavityStrength": 0.25, "contactShadowBias": 0.35, "notes": "Darken creases, seams, intersections, and recessed local features."}, "wear": {"edgeWear": 0.0, "scratches": [], "chips": []}, "dirt": {"amount": 0.0, "cavityBias": 0.0, "color": "#2F2A22"}, "localOverrides": [], "shaderNotes": ["Prefer MeshPhysicalMaterial when clearcoat, sheen, transmission, or thin-surface response is observed; otherwise use MeshStandardMaterial-compatible PBR channels.", "Generate albedo, roughness, height/normal, and AO independently; never alias albedo into roughness.", "Use normal/bump/displacement only when they map to observed surface relief.", "Use displacement geometry when the observed relief changes the close-up silhouette; texture-only relief is insufficient there."], "notes": "Replace with image-derived color, roughness, noise, and edge-wear notes.", "referenceMaterialId": "wood.varnished", "materialFamily": "wood", "materialSubtype": "generic", "materialFinish": "varnished", "materialReference": {"registry": "C:\\Users\\HuynhPhan\\.img2threejs\\releases\\0c0c49bc168e648dbaf9c8c080474de0b3a941b6\\img2threejs\\docs\\materials\\material-reference.json", "profileId": "wood.varnished", "method": "family-subtype-finish", "confidence": 0.771, "sourceRefs": ["three.mesh-physical", "three.texture", "adobe.pbr-guide-1", "google.filament-pbr"], "requiredMaps": ["map", "roughnessMap", "normalMap"], "optionalMaps": ["clearcoatMap", "clearcoatRoughnessMap", "aoMap"], "validationViews": ["albedo-unlit", "neutral-studio", "grazing", "environment-reflection"]}, "clearcoat": {"base": 0.75, "variation": 0.0}, "clearcoatRoughness": {"base": 0.16, "variation": 0.0}, "ior": {"base": 1.5, "variation": 0.0}, "referencePbr": {"version": "1.0", "sourceImage": "D:\\Project\\game\\avorialife\\tools\\img2threejs\\tam\\/lab-i2t/tam/material-evidence/03-wood_dark.png", "extractor": "stage1_intake/extract_pbr_evidence.py", "method": "single-image pixel evidence with de-lighting estimate; not photogrammetry", "usable": true, "verdict": "pass", "confidence": 0.771, "estimatedFidelity": 0.771, "targetThreshold": 0.7, "hardLimit": "A single image cannot uniquely recover true albedo/roughness/normal/AO; maps are reference-derived estimates.", "maps": {"albedo": {"path": "D:\\Project\\game\\avorialife\\tools\\img2threejs\\tam\\/lab-i2t/tam/material-evidence/pbr-03-wood_dark/wood-dark_albedo.png", "url": "wood-dark_albedo.png", "channel": "albedo", "source": "reference-pixel-extraction"}, "roughness": {"path": "D:\\Project\\game\\avorialife\\tools\\img2threejs\\tam\\/lab-i2t/tam/material-evidence/pbr-03-wood_dark/wood-dark_roughness.png", "url": "wood-dark_roughness.png", "channel": "roughness", "source": "reference-pixel-extraction"}, "height": {"path": "D:\\Project\\game\\avorialife\\tools\\img2threejs\\tam\\/lab-i2t/tam/material-evidence/pbr-03-wood_dark/wood-dark_height.png", "url": "wood-dark_height.png", "channel": "height", "source": "reference-pixel-extraction"}, "normal": {"path": "D:\\Project\\game\\avorialife\\tools\\img2threejs\\tam\\/lab-i2t/tam/material-evidence/pbr-03-wood_dark/wood-dark_normal.png", "url": "wood-dark_normal.png", "channel": "normal", "source": "reference-pixel-extraction"}, "ao": {"path": "D:\\Project\\game\\avorialife\\tools\\img2threejs\\tam\\/lab-i2t/tam/material-evidence/pbr-03-wood_dark/wood-dark_ao.png", "url": "wood-dark_ao.png", "channel": "ao", "source": "reference-pixel-extraction"}}, "diagnostics": {"sourceWidth": 50, "sourceHeight": 10, "mapSize": 512, "cropBBoxPixels": {"x": 0, "y": 0, "width": 50, "height": 10}, "mask": {"backgroundColor": "#C27641", "backgroundNoise": 36.742, "transparentPixelFraction": 0.0, "foregroundCoverage": 1.0}, "mapStats": {"valueRange": 0.2465, "heightP90Gradient": 0.04166, "roughnessBase": 0.697, "roughnessVariation": 0.07, "normalStrength": 0.205, "blurRadius": 10}, "palette": ["#C8783E", "#B96E3A", "#C07845", "#DA8D50", "#EFAB6E"]}, "warnings": ["image is not clearly isolated from background; using most pixels as material evidence", "object/background separation is weak", "single-image inverse rendering cannot prove true physical PBR; confidence is capped"]}, "textureAnalysis": {"finishClass": "painted-metal", "recipe": {"metalness": 0.0, "roughness": 0.5, "clearcoat": 1.0, "clearcoatRoughness": 0.05, "transmission": 0.0, "ior": 1.5, "envMapIntensity": 1.0, "anisotropy": 0.0, "procedural": "flat-clearcoat"}, "palette": ["#BA713C", "#C27946", "#CD7F44", "#D78A4E", "#D0915E"], "paletteHueRisk": [], "gradientAxis": "horizontal", "stats": {"meanLum": 144.1, "meanSaturation": 0.653, "gradientStrength": 0.123, "mottle": 0.009, "streakRatio": 1.65, "hueSpread": 0.0, "specularFraction": 0.0}}, "materialEvidence": {"componentId": "door_brace_0", "regionId": "wood_dark", "crop": {"path": "D:\\Project\\game\\avorialife\\tools\\img2threejs\\tam\\/lab-i2t/tam/material-evidence/03-wood_dark.png", "bbox": {"x": 505, "y": 287, "width": 50, "height": 10}, "sourceWidth": 768, "sourceHeight": 512, "loaderWarnings": [], "coverage": 0.0013}, "observations": ["chromatic base-colour response", "single-image PBR inference requires controlled render validation"], "hypothesis": {"componentId": "door_brace_0", "regionId": "wood_dark", "materialId": null, "family": "wood", "subtype": "generic", "finish": "varnished", "aliases": [], "confidence": 0.771, "source": "vision"}, "alternatives": []}},
    options
  );
  materialMap["brick"] = createSculptMaterial(
    "brick",
    {"id": "brick", "name": "Red brick base", "type": "standard", "shaderModel": "MeshStandardMaterial / PBR approximation", "baseColor": "#c9653d", "color": "#c9653d", "albedo": {"dominant": "#c9653d", "secondary": ["#a94f2f", "#d88a63"], "samplingNotes": "sampled from reference front view"}, "colorVariation": {"palette": ["#c9653d", "#a94f2f", "#d88a63"], "pattern": "mottled", "amplitude": 0.15, "heightCorrelation": 0.3}, "textureResolution": 1024, "textureProjection": {"mode": "uv", "repeat": [2.0, 2.0], "anisotropy": 8, "texelDensityIntent": "Preserve stable world/object-scale detail; do not stretch micro detail with component scale."}, "surfaceFrequencyBands": [{"id": "macro", "frequency": 2.0, "amplitude": 0.42, "role": "broad color and height breakup"}, {"id": "meso", "frequency": 12.0, "amplitude": 0.22, "role": "ridges, pores, grain, dents, or equivalent visible relief"}, {"id": "micro", "frequency": 56.0, "amplitude": 0.08, "role": "highlight breakup visible under grazing light"}], "roughness": {"base": 0.78, "variation": 0.15, "map": "independent-procedural-field", "localResponse": "higher roughness in cavities, lower roughness on worn edges"}, "metalness": {"base": 0.0, "variation": 0.0}, "normal": {"pattern": "derived-from-independent-height-field", "strength": 0.35, "scale": 24.0, "space": "tangent"}, "bump": {"pattern": "none", "amplitude": 0.0, "scale": 1.0}, "displacement": {"pattern": "none", "amplitude": 0.0, "scale": 1.0, "silhouetteAffects": false}, "ambientOcclusion": {"cavityStrength": 0.25, "contactShadowBias": 0.35, "notes": "Darken creases, seams, intersections, and recessed local features."}, "wear": {"edgeWear": 0.0, "scratches": [], "chips": []}, "dirt": {"amount": 0.0, "cavityBias": 0.0, "color": "#2F2A22"}, "localOverrides": [{"id": "brick-moss", "kind": "stain", "region": "lower brick course", "color": "#8a8a52", "roughnessDelta": 0.05}], "shaderNotes": ["Prefer MeshPhysicalMaterial when clearcoat, sheen, transmission, or thin-surface response is observed; otherwise use MeshStandardMaterial-compatible PBR channels.", "Generate albedo, roughness, height/normal, and AO independently; never alias albedo into roughness.", "Use normal/bump/displacement only when they map to observed surface relief.", "Use displacement geometry when the observed relief changes the close-up silhouette; texture-only relief is insufficient there."], "notes": "Replace with image-derived color, roughness, noise, and edge-wear notes.", "referenceMaterialId": "stone.natural", "materialFamily": "stone", "materialSubtype": "natural", "materialFinish": "rough-or-polished", "materialReference": {"registry": "C:\\Users\\HuynhPhan\\.img2threejs\\releases\\0c0c49bc168e648dbaf9c8c080474de0b3a941b6\\img2threejs\\docs\\materials\\material-reference.json", "profileId": "stone.natural", "method": "family-subtype-finish", "confidence": 0.758, "sourceRefs": ["three.mesh-standard", "three.mesh-physical", "adobe.pbr-guide-1", "mit.material-recognition"], "requiredMaps": ["map", "roughnessMap", "normalMap"], "optionalMaps": ["aoMap", "displacementMap", "clearcoatMap"], "validationViews": ["albedo-unlit", "neutral-studio", "grazing", "reference-beauty"]}, "clearcoat": {"base": 0.0, "variation": 0.0}, "referencePbr": {"version": "1.0", "sourceImage": "D:\\Project\\game\\avorialife\\tools\\img2threejs\\tam\\/lab-i2t/tam/material-evidence/04-brick.png", "extractor": "stage1_intake/extract_pbr_evidence.py", "method": "single-image pixel evidence with de-lighting estimate; not photogrammetry", "usable": true, "verdict": "pass", "confidence": 0.758, "estimatedFidelity": 0.758, "targetThreshold": 0.7, "hardLimit": "A single image cannot uniquely recover true albedo/roughness/normal/AO; maps are reference-derived estimates.", "maps": {"albedo": {"path": "D:\\Project\\game\\avorialife\\tools\\img2threejs\\tam\\/lab-i2t/tam/material-evidence/pbr-04-brick/brick_albedo.png", "url": "brick_albedo.png", "channel": "albedo", "source": "reference-pixel-extraction"}, "roughness": {"path": "D:\\Project\\game\\avorialife\\tools\\img2threejs\\tam\\/lab-i2t/tam/material-evidence/pbr-04-brick/brick_roughness.png", "url": "brick_roughness.png", "channel": "roughness", "source": "reference-pixel-extraction"}, "height": {"path": "D:\\Project\\game\\avorialife\\tools\\img2threejs\\tam\\/lab-i2t/tam/material-evidence/pbr-04-brick/brick_height.png", "url": "brick_height.png", "channel": "height", "source": "reference-pixel-extraction"}, "normal": {"path": "D:\\Project\\game\\avorialife\\tools\\img2threejs\\tam\\/lab-i2t/tam/material-evidence/pbr-04-brick/brick_normal.png", "url": "brick_normal.png", "channel": "normal", "source": "reference-pixel-extraction"}, "ao": {"path": "D:\\Project\\game\\avorialife\\tools\\img2threejs\\tam\\/lab-i2t/tam/material-evidence/pbr-04-brick/brick_ao.png", "url": "brick_ao.png", "channel": "ao", "source": "reference-pixel-extraction"}}, "diagnostics": {"sourceWidth": 70, "sourceHeight": 35, "mapSize": 512, "cropBBoxPixels": {"x": 0, "y": 0, "width": 70, "height": 35}, "mask": {"backgroundColor": "#CA6A3F", "backgroundNoise": 12.042, "transparentPixelFraction": 0.0, "foregroundCoverage": 1.0}, "mapStats": {"valueRange": 0.1965, "heightP90Gradient": 0.07075, "roughnessBase": 0.736, "roughnessVariation": 0.128, "normalStrength": 0.239, "blurRadius": 10}, "palette": ["#D06B3E", "#D17A52", "#CC9C7B", "#B08568", "#A86B4A"]}, "warnings": ["image is not clearly isolated from background; using most pixels as material evidence", "object/background separation is weak", "single-image inverse rendering cannot prove true physical PBR; confidence is capped", "low value range weakens height/roughness inference"]}, "textureAnalysis": {"finishClass": "painted-metal", "recipe": {"metalness": 0.0, "roughness": 0.5, "clearcoat": 1.0, "clearcoatRoughness": 0.05, "transmission": 0.0, "ior": 1.5, "envMapIntensity": 1.0, "anisotropy": 0.0, "procedural": "flat-clearcoat"}, "palette": ["#D1815B", "#CE6E45", "#CA6D42", "#D3875F", "#C86F45"], "paletteHueRisk": [], "gradientAxis": "vertical", "stats": {"meanLum": 139.8, "meanSaturation": 0.597, "gradientStrength": 0.154, "mottle": 0.018, "streakRatio": 1.62, "hueSpread": 0.001, "specularFraction": 0.0}}, "materialEvidence": {"componentId": "base", "regionId": "brick", "crop": {"path": "D:\\Project\\game\\avorialife\\tools\\img2threejs\\tam\\/lab-i2t/tam/material-evidence/04-brick.png", "bbox": {"x": 215, "y": 412, "width": 70, "height": 35}, "sourceWidth": 768, "sourceHeight": 512, "loaderWarnings": [], "coverage": 0.0062}, "observations": ["chromatic base-colour response", "single-image PBR inference requires controlled render validation"], "hypothesis": {"componentId": "base", "regionId": "brick", "materialId": null, "family": "stone", "subtype": "natural", "finish": "rough-or-polished", "aliases": [], "confidence": 0.758, "source": "vision"}, "alternatives": []}},
    options
  );
  materialMap["tile"] = createSculptMaterial(
    "tile",
    {"id": "tile", "name": "Terracotta roof tile", "type": "standard", "shaderModel": "MeshStandardMaterial / PBR approximation", "baseColor": "#d46a3a", "color": "#d46a3a", "albedo": {"dominant": "#d46a3a", "secondary": ["#b4532c", "#e48a58"], "samplingNotes": "sampled from reference front view"}, "colorVariation": {"palette": ["#d46a3a", "#b4532c", "#e48a58"], "pattern": "mottled", "amplitude": 0.15, "heightCorrelation": 0.3}, "textureResolution": 1024, "textureProjection": {"mode": "uv", "repeat": [2.0, 2.0], "anisotropy": 8, "texelDensityIntent": "Preserve stable world/object-scale detail; do not stretch micro detail with component scale."}, "surfaceFrequencyBands": [{"id": "macro", "frequency": 2.0, "amplitude": 0.42, "role": "broad color and height breakup"}, {"id": "meso", "frequency": 12.0, "amplitude": 0.22, "role": "ridges, pores, grain, dents, or equivalent visible relief"}, {"id": "micro", "frequency": 56.0, "amplitude": 0.08, "role": "highlight breakup visible under grazing light"}], "roughness": {"base": 0.26, "variation": 0.15, "map": "independent-procedural-field", "localResponse": "higher roughness in cavities, lower roughness on worn edges"}, "metalness": {"base": 0.0, "variation": 0.0}, "normal": {"pattern": "derived-from-independent-height-field", "strength": 0.35, "scale": 24.0, "space": "tangent"}, "bump": {"pattern": "none", "amplitude": 0.0, "scale": 1.0}, "displacement": {"pattern": "none", "amplitude": 0.0, "scale": 1.0, "silhouetteAffects": false}, "ambientOcclusion": {"cavityStrength": 0.25, "contactShadowBias": 0.35, "notes": "Darken creases, seams, intersections, and recessed local features."}, "wear": {"edgeWear": 0.0, "scratches": [], "chips": []}, "dirt": {"amount": 0.0, "cavityBias": 0.0, "color": "#2F2A22"}, "localOverrides": [], "shaderNotes": ["Prefer MeshPhysicalMaterial when clearcoat, sheen, transmission, or thin-surface response is observed; otherwise use MeshStandardMaterial-compatible PBR channels.", "Generate albedo, roughness, height/normal, and AO independently; never alias albedo into roughness.", "Use normal/bump/displacement only when they map to observed surface relief.", "Use displacement geometry when the observed relief changes the close-up silhouette; texture-only relief is insufficient there."], "notes": "Replace with image-derived color, roughness, noise, and edge-wear notes.", "referenceMaterialId": "ceramic.glazed", "materialFamily": "ceramic", "materialSubtype": "glazed", "materialFinish": "glossy", "materialReference": {"registry": "C:\\Users\\HuynhPhan\\.img2threejs\\releases\\0c0c49bc168e648dbaf9c8c080474de0b3a941b6\\img2threejs\\docs\\materials\\material-reference.json", "profileId": "ceramic.glazed", "method": "family-subtype-finish", "confidence": 0.787, "sourceRefs": ["three.mesh-physical", "adobe.pbr-guide-1", "google.filament-pbr"], "requiredMaps": ["map", "roughnessMap"], "optionalMaps": ["normalMap", "clearcoatMap", "clearcoatRoughnessMap"], "validationViews": ["neutral-studio", "grazing", "environment-reflection", "reference-beauty"]}, "clearcoat": {"base": 0.7, "variation": 0.0}, "clearcoatRoughness": {"base": 0.12, "variation": 0.0}, "ior": {"base": 1.5, "variation": 0.0}, "referencePbr": {"version": "1.0", "sourceImage": "D:\\Project\\game\\avorialife\\tools\\img2threejs\\tam\\/lab-i2t/tam/material-evidence/05-tile.png", "extractor": "stage1_intake/extract_pbr_evidence.py", "method": "single-image pixel evidence with de-lighting estimate; not photogrammetry", "usable": true, "verdict": "pass", "confidence": 0.787, "estimatedFidelity": 0.787, "targetThreshold": 0.7, "hardLimit": "A single image cannot uniquely recover true albedo/roughness/normal/AO; maps are reference-derived estimates.", "maps": {"albedo": {"path": "D:\\Project\\game\\avorialife\\tools\\img2threejs\\tam\\/lab-i2t/tam/material-evidence/pbr-05-tile/tile_albedo.png", "url": "tile_albedo.png", "channel": "albedo", "source": "reference-pixel-extraction"}, "roughness": {"path": "D:\\Project\\game\\avorialife\\tools\\img2threejs\\tam\\/lab-i2t/tam/material-evidence/pbr-05-tile/tile_roughness.png", "url": "tile_roughness.png", "channel": "roughness", "source": "reference-pixel-extraction"}, "height": {"path": "D:\\Project\\game\\avorialife\\tools\\img2threejs\\tam\\/lab-i2t/tam/material-evidence/pbr-05-tile/tile_height.png", "url": "tile_height.png", "channel": "height", "source": "reference-pixel-extraction"}, "normal": {"path": "D:\\Project\\game\\avorialife\\tools\\img2threejs\\tam\\/lab-i2t/tam/material-evidence/pbr-05-tile/tile_normal.png", "url": "tile_normal.png", "channel": "normal", "source": "reference-pixel-extraction"}, "ao": {"path": "D:\\Project\\game\\avorialife\\tools\\img2threejs\\tam\\/lab-i2t/tam/material-evidence/pbr-05-tile/tile_ao.png", "url": "tile_ao.png", "channel": "ao", "source": "reference-pixel-extraction"}}, "diagnostics": {"sourceWidth": 150, "sourceHeight": 40, "mapSize": 512, "cropBBoxPixels": {"x": 0, "y": 0, "width": 150, "height": 40}, "mask": {"backgroundColor": "#EF8144", "backgroundNoise": 44.068, "transparentPixelFraction": 0.0, "foregroundCoverage": 1.0}, "mapStats": {"valueRange": 0.313, "heightP90Gradient": 0.07142, "roughnessBase": 0.733, "roughnessVariation": 0.133, "normalStrength": 0.24, "blurRadius": 10}, "palette": ["#EC8146", "#F88D4F", "#D36E3C", "#AC522D", "#FBA260"]}, "warnings": ["image is not clearly isolated from background; using most pixels as material evidence", "object/background separation is weak", "single-image inverse rendering cannot prove true physical PBR; confidence is capped"]}, "textureAnalysis": {"finishClass": "painted-metal", "recipe": {"metalness": 0.0, "roughness": 0.5, "clearcoat": 1.0, "clearcoatRoughness": 0.05, "transmission": 0.0, "ior": 1.5, "envMapIntensity": 1.0, "anisotropy": 0.0, "procedural": "flat-clearcoat"}, "palette": ["#C86538", "#ED844C", "#E78046", "#EA7D42", "#EC8048"], "paletteHueRisk": [], "gradientAxis": "horizontal", "stats": {"meanLum": 149.3, "meanSaturation": 0.695, "gradientStrength": 0.23, "mottle": 0.035, "streakRatio": 2.4, "hueSpread": 0.001, "specularFraction": 0.0}}, "materialEvidence": {"componentId": "roof", "regionId": "tile", "crop": {"path": "D:\\Project\\game\\avorialife\\tools\\img2threejs\\tam\\/lab-i2t/tam/material-evidence/05-tile.png", "bbox": {"x": 300, "y": 55, "width": 150, "height": 40}, "sourceWidth": 768, "sourceHeight": 512, "loaderWarnings": [], "coverage": 0.0153}, "observations": ["chromatic base-colour response", "directional surface frequency", "strong image-space gradient; verify it is material pattern, not lighting", "single-image PBR inference requires controlled render validation"], "hypothesis": {"componentId": "roof", "regionId": "tile", "materialId": null, "family": "ceramic", "subtype": "glazed", "finish": "glossy", "aliases": [], "confidence": 0.787, "source": "vision"}, "alternatives": []}},
    options
  );
  materialMap["floor"] = createSculptMaterial(
    "floor",
    {"id": "floor", "name": "Stone floor slabs", "type": "standard", "shaderModel": "MeshStandardMaterial / PBR approximation", "baseColor": "#a3968a", "color": "#a3968a", "albedo": {"dominant": "#a3968a", "secondary": ["#a3968a"], "samplingNotes": "sampled from reference front view"}, "colorVariation": {"palette": ["#a3968a"], "pattern": "mottled", "amplitude": 0.15, "heightCorrelation": 0.3}, "textureResolution": 1024, "textureProjection": {"mode": "uv", "repeat": [2.0, 2.0], "anisotropy": 8, "texelDensityIntent": "Preserve stable world/object-scale detail; do not stretch micro detail with component scale."}, "surfaceFrequencyBands": [{"id": "macro", "frequency": 2.0, "amplitude": 0.42, "role": "broad color and height breakup"}, {"id": "meso", "frequency": 12.0, "amplitude": 0.22, "role": "ridges, pores, grain, dents, or equivalent visible relief"}, {"id": "micro", "frequency": 56.0, "amplitude": 0.08, "role": "highlight breakup visible under grazing light"}], "roughness": {"base": 0.78, "variation": 0.15, "map": "independent-procedural-field", "localResponse": "higher roughness in cavities, lower roughness on worn edges"}, "metalness": {"base": 0.0, "variation": 0.0}, "normal": {"pattern": "derived-from-independent-height-field", "strength": 0.35, "scale": 24.0, "space": "tangent"}, "bump": {"pattern": "none", "amplitude": 0.0, "scale": 1.0}, "displacement": {"pattern": "none", "amplitude": 0.0, "scale": 1.0, "silhouetteAffects": false}, "ambientOcclusion": {"cavityStrength": 0.25, "contactShadowBias": 0.35, "notes": "Darken creases, seams, intersections, and recessed local features."}, "wear": {"edgeWear": 0.0, "scratches": [], "chips": []}, "dirt": {"amount": 0.0, "cavityBias": 0.0, "color": "#2F2A22"}, "localOverrides": [], "shaderNotes": ["Prefer MeshPhysicalMaterial when clearcoat, sheen, transmission, or thin-surface response is observed; otherwise use MeshStandardMaterial-compatible PBR channels.", "Generate albedo, roughness, height/normal, and AO independently; never alias albedo into roughness.", "Use normal/bump/displacement only when they map to observed surface relief.", "Use displacement geometry when the observed relief changes the close-up silhouette; texture-only relief is insufficient there."], "notes": "Replace with image-derived color, roughness, noise, and edge-wear notes.", "referenceMaterialId": "stone.natural", "materialFamily": "stone", "materialSubtype": "natural", "materialFinish": "rough-or-polished", "materialReference": {"registry": "C:\\Users\\HuynhPhan\\.img2threejs\\releases\\0c0c49bc168e648dbaf9c8c080474de0b3a941b6\\img2threejs\\docs\\materials\\material-reference.json", "profileId": "stone.natural", "method": "family-subtype-finish", "confidence": 0.772, "sourceRefs": ["three.mesh-standard", "three.mesh-physical", "adobe.pbr-guide-1", "mit.material-recognition"], "requiredMaps": ["map", "roughnessMap", "normalMap"], "optionalMaps": ["aoMap", "displacementMap", "clearcoatMap"], "validationViews": ["albedo-unlit", "neutral-studio", "grazing", "reference-beauty"]}, "clearcoat": {"base": 0.0, "variation": 0.0}, "referencePbr": {"version": "1.0", "sourceImage": "D:\\Project\\game\\avorialife\\tools\\img2threejs\\tam\\/lab-i2t/tam/material-evidence/06-floor.png", "extractor": "stage1_intake/extract_pbr_evidence.py", "method": "single-image pixel evidence with de-lighting estimate; not photogrammetry", "usable": true, "verdict": "pass", "confidence": 0.772, "estimatedFidelity": 0.772, "targetThreshold": 0.7, "hardLimit": "A single image cannot uniquely recover true albedo/roughness/normal/AO; maps are reference-derived estimates.", "maps": {"albedo": {"path": "D:\\Project\\game\\avorialife\\tools\\img2threejs\\tam\\/lab-i2t/tam/material-evidence/pbr-06-floor/floor_albedo.png", "url": "floor_albedo.png", "channel": "albedo", "source": "reference-pixel-extraction"}, "roughness": {"path": "D:\\Project\\game\\avorialife\\tools\\img2threejs\\tam\\/lab-i2t/tam/material-evidence/pbr-06-floor/floor_roughness.png", "url": "floor_roughness.png", "channel": "roughness", "source": "reference-pixel-extraction"}, "height": {"path": "D:\\Project\\game\\avorialife\\tools\\img2threejs\\tam\\/lab-i2t/tam/material-evidence/pbr-06-floor/floor_height.png", "url": "floor_height.png", "channel": "height", "source": "reference-pixel-extraction"}, "normal": {"path": "D:\\Project\\game\\avorialife\\tools\\img2threejs\\tam\\/lab-i2t/tam/material-evidence/pbr-06-floor/floor_normal.png", "url": "floor_normal.png", "channel": "normal", "source": "reference-pixel-extraction"}, "ao": {"path": "D:\\Project\\game\\avorialife\\tools\\img2threejs\\tam\\/lab-i2t/tam/material-evidence/pbr-06-floor/floor_ao.png", "url": "floor_ao.png", "channel": "ao", "source": "reference-pixel-extraction"}}, "diagnostics": {"sourceWidth": 25, "sourceHeight": 12, "mapSize": 512, "cropBBoxPixels": {"x": 0, "y": 0, "width": 25, "height": 12}, "mask": {"backgroundColor": "#A27C61", "backgroundNoise": 57.114, "transparentPixelFraction": 0.0, "foregroundCoverage": 1.0}, "mapStats": {"valueRange": 0.2521, "heightP90Gradient": 0.03294, "roughnessBase": 0.697, "roughnessVariation": 0.062, "normalStrength": 0.195, "blurRadius": 10}, "palette": ["#B08C71", "#9F785D", "#875F47", "#A9846A", "#BD9A7F"]}, "warnings": ["image is not clearly isolated from background; using most pixels as material evidence", "object/background separation is weak", "single-image inverse rendering cannot prove true physical PBR; confidence is capped"]}, "textureAnalysis": {"finishClass": "painted-metal", "recipe": {"metalness": 0.0, "roughness": 0.5, "clearcoat": 1.0, "clearcoatRoughness": 0.05, "transmission": 0.0, "ior": 1.5, "envMapIntensity": 1.0, "anisotropy": 0.0, "procedural": "flat-clearcoat"}, "palette": ["#896147", "#977157", "#A78269", "#B48F74", "#A57F64"], "paletteHueRisk": [], "gradientAxis": "vertical", "stats": {"meanLum": 136.0, "meanSaturation": 0.391, "gradientStrength": 0.227, "mottle": 0.004, "streakRatio": 0.64, "hueSpread": 0.0, "specularFraction": 0.0}}, "materialEvidence": {"componentId": "floor_in", "regionId": "floor", "crop": {"path": "D:\\Project\\game\\avorialife\\tools\\img2threejs\\tam\\/lab-i2t/tam/material-evidence/06-floor.png", "bbox": {"x": 400, "y": 410, "width": 25, "height": 12}, "sourceWidth": 768, "sourceHeight": 512, "loaderWarnings": [], "coverage": 0.0008}, "observations": ["chromatic base-colour response", "strong image-space gradient; verify it is material pattern, not lighting", "single-image PBR inference requires controlled render validation"], "hypothesis": {"componentId": "floor_in", "regionId": "floor", "materialId": null, "family": "stone", "subtype": "natural", "finish": "rough-or-polished", "aliases": [], "confidence": 0.772, "source": "vision"}, "alternatives": []}},
    options
  );
  materialMap["jar"] = createSculptMaterial(
    "jar",
    {"id": "jar", "name": "Glazed clay jar", "type": "standard", "shaderModel": "MeshStandardMaterial / PBR approximation", "baseColor": "#8e3f22", "color": "#8e3f22", "albedo": {"dominant": "#8e3f22", "secondary": ["#6e2c16"], "samplingNotes": "sampled from reference front view"}, "colorVariation": {"palette": ["#8e3f22", "#6e2c16"], "pattern": "mottled", "amplitude": 0.15, "heightCorrelation": 0.3}, "textureResolution": 1024, "textureProjection": {"mode": "uv", "repeat": [2.0, 2.0], "anisotropy": 8, "texelDensityIntent": "Preserve stable world/object-scale detail; do not stretch micro detail with component scale."}, "surfaceFrequencyBands": [{"id": "macro", "frequency": 2.0, "amplitude": 0.42, "role": "broad color and height breakup"}, {"id": "meso", "frequency": 12.0, "amplitude": 0.22, "role": "ridges, pores, grain, dents, or equivalent visible relief"}, {"id": "micro", "frequency": 56.0, "amplitude": 0.08, "role": "highlight breakup visible under grazing light"}], "roughness": {"base": 0.26, "variation": 0.15, "map": "independent-procedural-field", "localResponse": "higher roughness in cavities, lower roughness on worn edges"}, "metalness": {"base": 0.0, "variation": 0.0}, "normal": {"pattern": "derived-from-independent-height-field", "strength": 0.35, "scale": 24.0, "space": "tangent"}, "bump": {"pattern": "none", "amplitude": 0.0, "scale": 1.0}, "displacement": {"pattern": "none", "amplitude": 0.0, "scale": 1.0, "silhouetteAffects": false}, "ambientOcclusion": {"cavityStrength": 0.25, "contactShadowBias": 0.35, "notes": "Darken creases, seams, intersections, and recessed local features."}, "wear": {"edgeWear": 0.0, "scratches": [], "chips": []}, "dirt": {"amount": 0.0, "cavityBias": 0.0, "color": "#2F2A22"}, "localOverrides": [], "shaderNotes": ["Prefer MeshPhysicalMaterial when clearcoat, sheen, transmission, or thin-surface response is observed; otherwise use MeshStandardMaterial-compatible PBR channels.", "Generate albedo, roughness, height/normal, and AO independently; never alias albedo into roughness.", "Use normal/bump/displacement only when they map to observed surface relief.", "Use displacement geometry when the observed relief changes the close-up silhouette; texture-only relief is insufficient there."], "notes": "Replace with image-derived color, roughness, noise, and edge-wear notes.", "referenceMaterialId": "ceramic.glazed", "materialFamily": "ceramic", "materialSubtype": "glazed", "materialFinish": "glossy", "materialReference": {"registry": "C:\\Users\\HuynhPhan\\.img2threejs\\releases\\0c0c49bc168e648dbaf9c8c080474de0b3a941b6\\img2threejs\\docs\\materials\\material-reference.json", "profileId": "ceramic.glazed", "method": "family-subtype-finish", "confidence": 0.816, "sourceRefs": ["three.mesh-physical", "adobe.pbr-guide-1", "google.filament-pbr"], "requiredMaps": ["map", "roughnessMap"], "optionalMaps": ["normalMap", "clearcoatMap", "clearcoatRoughnessMap"], "validationViews": ["neutral-studio", "grazing", "environment-reflection", "reference-beauty"]}, "clearcoat": {"base": 0.7, "variation": 0.0}, "clearcoatRoughness": {"base": 0.12, "variation": 0.0}, "ior": {"base": 1.5, "variation": 0.0}, "referencePbr": {"version": "1.0", "sourceImage": "D:\\Project\\game\\avorialife\\tools\\img2threejs\\tam\\/lab-i2t/tam/material-evidence/07-jar.png", "extractor": "stage1_intake/extract_pbr_evidence.py", "method": "single-image pixel evidence with de-lighting estimate; not photogrammetry", "usable": true, "verdict": "pass", "confidence": 0.816, "estimatedFidelity": 0.816, "targetThreshold": 0.7, "hardLimit": "A single image cannot uniquely recover true albedo/roughness/normal/AO; maps are reference-derived estimates.", "maps": {"albedo": {"path": "D:\\Project\\game\\avorialife\\tools\\img2threejs\\tam\\/lab-i2t/tam/material-evidence/pbr-07-jar/jar_albedo.png", "url": "jar_albedo.png", "channel": "albedo", "source": "reference-pixel-extraction"}, "roughness": {"path": "D:\\Project\\game\\avorialife\\tools\\img2threejs\\tam\\/lab-i2t/tam/material-evidence/pbr-07-jar/jar_roughness.png", "url": "jar_roughness.png", "channel": "roughness", "source": "reference-pixel-extraction"}, "height": {"path": "D:\\Project\\game\\avorialife\\tools\\img2threejs\\tam\\/lab-i2t/tam/material-evidence/pbr-07-jar/jar_height.png", "url": "jar_height.png", "channel": "height", "source": "reference-pixel-extraction"}, "normal": {"path": "D:\\Project\\game\\avorialife\\tools\\img2threejs\\tam\\/lab-i2t/tam/material-evidence/pbr-07-jar/jar_normal.png", "url": "jar_normal.png", "channel": "normal", "source": "reference-pixel-extraction"}, "ao": {"path": "D:\\Project\\game\\avorialife\\tools\\img2threejs\\tam\\/lab-i2t/tam/material-evidence/pbr-07-jar/jar_ao.png", "url": "jar_ao.png", "channel": "ao", "source": "reference-pixel-extraction"}}, "diagnostics": {"sourceWidth": 60, "sourceHeight": 60, "mapSize": 512, "cropBBoxPixels": {"x": 0, "y": 0, "width": 60, "height": 60}, "mask": {"backgroundColor": "#813D22", "backgroundNoise": 65.031, "transparentPixelFraction": 0.0, "foregroundCoverage": 1.0}, "mapStats": {"valueRange": 0.4285, "heightP90Gradient": 0.0196, "roughnessBase": 0.692, "roughnessVariation": 0.05, "normalStrength": 0.179, "blurRadius": 10}, "palette": ["#7D3517", "#9E471A", "#602912", "#D4917C", "#BA6338"]}, "warnings": ["image is not clearly isolated from background; using most pixels as material evidence", "object/background separation is weak", "single-image inverse rendering cannot prove true physical PBR; confidence is capped"]}, "textureAnalysis": {"finishClass": "painted-metal", "recipe": {"metalness": 0.0, "roughness": 0.5, "clearcoat": 1.0, "clearcoatRoughness": 0.05, "transmission": 0.0, "ior": 1.5, "envMapIntensity": 1.0, "anisotropy": 0.0, "procedural": "flat-clearcoat"}, "palette": ["#C68460", "#B16340", "#93421D", "#763215", "#642E1C"], "paletteHueRisk": [], "gradientAxis": "vertical", "stats": {"meanLum": 92.7, "meanSaturation": 0.748, "gradientStrength": 0.35, "mottle": 0.011, "streakRatio": 1.1, "hueSpread": 0.001, "specularFraction": 0.0}}, "materialEvidence": {"componentId": "jar", "regionId": "jar", "crop": {"path": "D:\\Project\\game\\avorialife\\tools\\img2threejs\\tam\\/lab-i2t/tam/material-evidence/07-jar.png", "bbox": {"x": 400, "y": 290, "width": 60, "height": 60}, "sourceWidth": 768, "sourceHeight": 512, "loaderWarnings": [], "coverage": 0.0092}, "observations": ["chromatic base-colour response", "strong image-space gradient; verify it is material pattern, not lighting", "single-image PBR inference requires controlled render validation"], "hypothesis": {"componentId": "jar", "regionId": "jar", "materialId": null, "family": "ceramic", "subtype": "glazed", "finish": "glossy", "aliases": [], "confidence": 0.816, "source": "vision"}, "alternatives": []}},
    options
  );
  materialMap["ladle"] = createSculptMaterial(
    "ladle",
    {"id": "ladle", "name": "Coconut-shell ladle", "type": "standard", "shaderModel": "MeshStandardMaterial / PBR approximation", "baseColor": "#6b4226", "color": "#6b4226", "albedo": {"dominant": "#6b4226", "secondary": ["#6b4226"], "samplingNotes": "sampled from reference front view"}, "colorVariation": {"palette": ["#6b4226"], "pattern": "mottled", "amplitude": 0.15, "heightCorrelation": 0.3}, "textureResolution": 1024, "textureProjection": {"mode": "uv", "repeat": [2.0, 2.0], "anisotropy": 8, "texelDensityIntent": "Preserve stable world/object-scale detail; do not stretch micro detail with component scale."}, "surfaceFrequencyBands": [{"id": "macro", "frequency": 2.0, "amplitude": 0.42, "role": "broad color and height breakup"}, {"id": "meso", "frequency": 12.0, "amplitude": 0.22, "role": "ridges, pores, grain, dents, or equivalent visible relief"}, {"id": "micro", "frequency": 56.0, "amplitude": 0.08, "role": "highlight breakup visible under grazing light"}], "roughness": {"base": 0.42, "variation": 0.15, "map": "independent-procedural-field", "localResponse": "higher roughness in cavities, lower roughness on worn edges"}, "metalness": {"base": 0.0, "variation": 0.0}, "normal": {"pattern": "derived-from-independent-height-field", "strength": 0.35, "scale": 24.0, "space": "tangent"}, "bump": {"pattern": "none", "amplitude": 0.0, "scale": 1.0}, "displacement": {"pattern": "none", "amplitude": 0.0, "scale": 1.0, "silhouetteAffects": false}, "ambientOcclusion": {"cavityStrength": 0.25, "contactShadowBias": 0.35, "notes": "Darken creases, seams, intersections, and recessed local features."}, "wear": {"edgeWear": 0.0, "scratches": [], "chips": []}, "dirt": {"amount": 0.0, "cavityBias": 0.0, "color": "#2F2A22"}, "localOverrides": [], "shaderNotes": ["Prefer MeshPhysicalMaterial when clearcoat, sheen, transmission, or thin-surface response is observed; otherwise use MeshStandardMaterial-compatible PBR channels.", "Generate albedo, roughness, height/normal, and AO independently; never alias albedo into roughness.", "Use normal/bump/displacement only when they map to observed surface relief.", "Use displacement geometry when the observed relief changes the close-up silhouette; texture-only relief is insufficient there."], "notes": "Replace with image-derived color, roughness, noise, and edge-wear notes.", "referenceMaterialId": "wood.varnished", "materialFamily": "wood", "materialSubtype": "generic", "materialFinish": "varnished", "materialReference": {"registry": "C:\\Users\\HuynhPhan\\.img2threejs\\releases\\0c0c49bc168e648dbaf9c8c080474de0b3a941b6\\img2threejs\\docs\\materials\\material-reference.json", "profileId": "wood.varnished", "method": "family-subtype-finish", "confidence": 0.775, "sourceRefs": ["three.mesh-physical", "three.texture", "adobe.pbr-guide-1", "google.filament-pbr"], "requiredMaps": ["map", "roughnessMap", "normalMap"], "optionalMaps": ["clearcoatMap", "clearcoatRoughnessMap", "aoMap"], "validationViews": ["albedo-unlit", "neutral-studio", "grazing", "environment-reflection"]}, "clearcoat": {"base": 0.75, "variation": 0.0}, "clearcoatRoughness": {"base": 0.16, "variation": 0.0}, "ior": {"base": 1.5, "variation": 0.0}, "referencePbr": {"version": "1.0", "sourceImage": "D:\\Project\\game\\avorialife\\tools\\img2threejs\\tam\\/lab-i2t/tam/material-evidence/08-ladle.png", "extractor": "stage1_intake/extract_pbr_evidence.py", "method": "single-image pixel evidence with de-lighting estimate; not photogrammetry", "usable": true, "verdict": "pass", "confidence": 0.775, "estimatedFidelity": 0.775, "targetThreshold": 0.7, "hardLimit": "A single image cannot uniquely recover true albedo/roughness/normal/AO; maps are reference-derived estimates.", "maps": {"albedo": {"path": "D:\\Project\\game\\avorialife\\tools\\img2threejs\\tam\\/lab-i2t/tam/material-evidence/pbr-08-ladle/ladle_albedo.png", "url": "ladle_albedo.png", "channel": "albedo", "source": "reference-pixel-extraction"}, "roughness": {"path": "D:\\Project\\game\\avorialife\\tools\\img2threejs\\tam\\/lab-i2t/tam/material-evidence/pbr-08-ladle/ladle_roughness.png", "url": "ladle_roughness.png", "channel": "roughness", "source": "reference-pixel-extraction"}, "height": {"path": "D:\\Project\\game\\avorialife\\tools\\img2threejs\\tam\\/lab-i2t/tam/material-evidence/pbr-08-ladle/ladle_height.png", "url": "ladle_height.png", "channel": "height", "source": "reference-pixel-extraction"}, "normal": {"path": "D:\\Project\\game\\avorialife\\tools\\img2threejs\\tam\\/lab-i2t/tam/material-evidence/pbr-08-ladle/ladle_normal.png", "url": "ladle_normal.png", "channel": "normal", "source": "reference-pixel-extraction"}, "ao": {"path": "D:\\Project\\game\\avorialife\\tools\\img2threejs\\tam\\/lab-i2t/tam/material-evidence/pbr-08-ladle/ladle_ao.png", "url": "ladle_ao.png", "channel": "ao", "source": "reference-pixel-extraction"}}, "diagnostics": {"sourceWidth": 25, "sourceHeight": 18, "mapSize": 512, "cropBBoxPixels": {"x": 0, "y": 0, "width": 25, "height": 18}, "mask": {"backgroundColor": "#562F20", "backgroundNoise": 61.693, "transparentPixelFraction": 0.0, "foregroundCoverage": 1.0}, "mapStats": {"valueRange": 0.2637, "heightP90Gradient": 0.05549, "roughnessBase": 0.708, "roughnessVariation": 0.094, "normalStrength": 0.221, "blurRadius": 10}, "palette": ["#5C3222", "#6C3F2B", "#4E291C", "#86543D", "#A6755A"]}, "warnings": ["image is not clearly isolated from background; using most pixels as material evidence", "object/background separation is weak", "single-image inverse rendering cannot prove true physical PBR; confidence is capped"]}, "textureAnalysis": {"finishClass": "painted-metal", "recipe": {"metalness": 0.0, "roughness": 0.5, "clearcoat": 1.0, "clearcoatRoughness": 0.05, "transmission": 0.0, "ior": 1.5, "envMapIntensity": 1.0, "anisotropy": 0.0, "procedural": "flat-clearcoat"}, "palette": ["#5D3624", "#754633", "#81503B", "#5F3524", "#502B1D"], "paletteHueRisk": [], "gradientAxis": "vertical", "stats": {"meanLum": 73.7, "meanSaturation": 0.595, "gradientStrength": 0.156, "mottle": 0.01, "streakRatio": 0.89, "hueSpread": 0.001, "specularFraction": 0.0}}, "materialEvidence": {"componentId": "ladle_bowl", "regionId": "ladle", "crop": {"path": "D:\\Project\\game\\avorialife\\tools\\img2threejs\\tam\\/lab-i2t/tam/material-evidence/08-ladle.png", "bbox": {"x": 430, "y": 238, "width": 25, "height": 18}, "sourceWidth": 768, "sourceHeight": 512, "loaderWarnings": [], "coverage": 0.0011}, "observations": ["chromatic base-colour response", "single-image PBR inference requires controlled render validation"], "hypothesis": {"componentId": "ladle_bowl", "regionId": "ladle", "materialId": null, "family": "wood", "subtype": "generic", "finish": "varnished", "aliases": [], "confidence": 0.775, "source": "vision"}, "alternatives": []}},
    options
  );
  materialMap["bucket"] = createSculptMaterial(
    "bucket",
    {"id": "bucket", "name": "Red plastic bucket", "type": "standard", "shaderModel": "MeshStandardMaterial / PBR approximation", "baseColor": "#d8322e", "color": "#d8322e", "albedo": {"dominant": "#d8322e", "secondary": ["#d8322e"], "samplingNotes": "sampled from reference front view"}, "colorVariation": {"palette": ["#d8322e"], "pattern": "mottled", "amplitude": 0.15, "heightCorrelation": 0.3}, "textureResolution": 1024, "textureProjection": {"mode": "uv", "repeat": [2.0, 2.0], "anisotropy": 8, "texelDensityIntent": "Preserve stable world/object-scale detail; do not stretch micro detail with component scale."}, "surfaceFrequencyBands": [{"id": "macro", "frequency": 2.0, "amplitude": 0.42, "role": "broad color and height breakup"}, {"id": "meso", "frequency": 12.0, "amplitude": 0.22, "role": "ridges, pores, grain, dents, or equivalent visible relief"}, {"id": "micro", "frequency": 56.0, "amplitude": 0.08, "role": "highlight breakup visible under grazing light"}], "roughness": {"base": 0.28, "variation": 0.15, "map": "independent-procedural-field", "localResponse": "higher roughness in cavities, lower roughness on worn edges"}, "metalness": {"base": 0.0, "variation": 0.0}, "normal": {"pattern": "derived-from-independent-height-field", "strength": 0.35, "scale": 24.0, "space": "tangent"}, "bump": {"pattern": "none", "amplitude": 0.0, "scale": 1.0}, "displacement": {"pattern": "none", "amplitude": 0.0, "scale": 1.0, "silhouetteAffects": false}, "ambientOcclusion": {"cavityStrength": 0.25, "contactShadowBias": 0.35, "notes": "Darken creases, seams, intersections, and recessed local features."}, "wear": {"edgeWear": 0.0, "scratches": [], "chips": []}, "dirt": {"amount": 0.0, "cavityBias": 0.0, "color": "#2F2A22"}, "localOverrides": [], "shaderNotes": ["Prefer MeshPhysicalMaterial when clearcoat, sheen, transmission, or thin-surface response is observed; otherwise use MeshStandardMaterial-compatible PBR channels.", "Generate albedo, roughness, height/normal, and AO independently; never alias albedo into roughness.", "Use normal/bump/displacement only when they map to observed surface relief.", "Use displacement geometry when the observed relief changes the close-up silhouette; texture-only relief is insufficient there."], "notes": "Replace with image-derived color, roughness, noise, and edge-wear notes.", "referenceMaterialId": "plastic.glossy", "materialFamily": "plastic", "materialSubtype": "generic-polymer", "materialFinish": "glossy", "materialReference": {"registry": "C:\\Users\\HuynhPhan\\.img2threejs\\releases\\0c0c49bc168e648dbaf9c8c080474de0b3a941b6\\img2threejs\\docs\\materials\\material-reference.json", "profileId": "plastic.glossy", "method": "family-subtype-finish", "confidence": 0.755, "sourceRefs": ["three.mesh-physical", "three.mesh-standard", "adobe.pbr-guide-1", "google.filament-pbr", "mit.material-recognition"], "requiredMaps": ["map", "roughnessMap"], "optionalMaps": ["normalMap", "clearcoatMap"], "validationViews": ["neutral-studio", "grazing", "environment-reflection", "reference-beauty"]}, "clearcoat": {"base": 0.2, "variation": 0.0}, "clearcoatRoughness": {"base": 0.18, "variation": 0.0}, "ior": {"base": 1.5, "variation": 0.0}, "referencePbr": {"version": "1.0", "sourceImage": "D:\\Project\\game\\avorialife\\tools\\img2threejs\\tam\\/lab-i2t/tam/material-evidence/09-bucket.png", "extractor": "stage1_intake/extract_pbr_evidence.py", "method": "single-image pixel evidence with de-lighting estimate; not photogrammetry", "usable": true, "verdict": "pass", "confidence": 0.755, "estimatedFidelity": 0.755, "targetThreshold": 0.7, "hardLimit": "A single image cannot uniquely recover true albedo/roughness/normal/AO; maps are reference-derived estimates.", "maps": {"albedo": {"path": "D:\\Project\\game\\avorialife\\tools\\img2threejs\\tam\\/lab-i2t/tam/material-evidence/pbr-09-bucket/bucket_albedo.png", "url": "bucket_albedo.png", "channel": "albedo", "source": "reference-pixel-extraction"}, "roughness": {"path": "D:\\Project\\game\\avorialife\\tools\\img2threejs\\tam\\/lab-i2t/tam/material-evidence/pbr-09-bucket/bucket_roughness.png", "url": "bucket_roughness.png", "channel": "roughness", "source": "reference-pixel-extraction"}, "height": {"path": "D:\\Project\\game\\avorialife\\tools\\img2threejs\\tam\\/lab-i2t/tam/material-evidence/pbr-09-bucket/bucket_height.png", "url": "bucket_height.png", "channel": "height", "source": "reference-pixel-extraction"}, "normal": {"path": "D:\\Project\\game\\avorialife\\tools\\img2threejs\\tam\\/lab-i2t/tam/material-evidence/pbr-09-bucket/bucket_normal.png", "url": "bucket_normal.png", "channel": "normal", "source": "reference-pixel-extraction"}, "ao": {"path": "D:\\Project\\game\\avorialife\\tools\\img2threejs\\tam\\/lab-i2t/tam/material-evidence/pbr-09-bucket/bucket_ao.png", "url": "bucket_ao.png", "channel": "ao", "source": "reference-pixel-extraction"}}, "diagnostics": {"sourceWidth": 40, "sourceHeight": 35, "mapSize": 512, "cropBBoxPixels": {"x": 0, "y": 0, "width": 40, "height": 35}, "mask": {"backgroundColor": "#BF3231", "backgroundNoise": 28.142, "transparentPixelFraction": 0.0, "foregroundCoverage": 1.0}, "mapStats": {"valueRange": 0.1837, "heightP90Gradient": 0.04864, "roughnessBase": 0.7, "roughnessVariation": 0.081, "normalStrength": 0.213, "blurRadius": 10}, "palette": ["#DC3A38", "#C23030", "#E54E4C", "#A42829", "#F76961"]}, "warnings": ["image is not clearly isolated from background; using most pixels as material evidence", "object/background separation is weak", "single-image inverse rendering cannot prove true physical PBR; confidence is capped", "low value range weakens height/roughness inference"]}, "textureAnalysis": {"finishClass": "painted-metal", "recipe": {"metalness": 0.0, "roughness": 0.5, "clearcoat": 1.0, "clearcoatRoughness": 0.05, "transmission": 0.0, "ior": 1.5, "envMapIntensity": 1.0, "anisotropy": 0.0, "procedural": "flat-clearcoat"}, "palette": ["#EE5F59", "#CB3636", "#D73D3B", "#D63C3A", "#D43B39"], "paletteHueRisk": [], "gradientAxis": "vertical", "stats": {"meanLum": 105.9, "meanSaturation": 0.725, "gradientStrength": 0.249, "mottle": 0.005, "streakRatio": 0.71, "hueSpread": 0.0, "specularFraction": 0.0}}, "materialEvidence": {"componentId": "bucket", "regionId": "bucket", "crop": {"path": "D:\\Project\\game\\avorialife\\tools\\img2threejs\\tam\\/lab-i2t/tam/material-evidence/09-bucket.png", "bbox": {"x": 445, "y": 370, "width": 40, "height": 35}, "sourceWidth": 768, "sourceHeight": 512, "loaderWarnings": [], "coverage": 0.0036}, "observations": ["chromatic base-colour response", "strong image-space gradient; verify it is material pattern, not lighting", "single-image PBR inference requires controlled render validation"], "hypothesis": {"componentId": "bucket", "regionId": "bucket", "materialId": null, "family": "plastic", "subtype": "generic-polymer", "finish": "glossy", "aliases": [], "confidence": 0.755, "source": "vision"}, "alternatives": []}},
    options
  );
  materialMap["towel"] = createSculptMaterial(
    "towel",
    {"id": "towel", "name": "Cream towel", "type": "standard", "shaderModel": "MeshStandardMaterial / PBR approximation", "baseColor": "#eee4d2", "color": "#eee4d2", "albedo": {"dominant": "#eee4d2", "secondary": ["#eee4d2"], "samplingNotes": "sampled from reference front view"}, "colorVariation": {"palette": ["#eee4d2"], "pattern": "mottled", "amplitude": 0.15, "heightCorrelation": 0.3}, "textureResolution": 1024, "textureProjection": {"mode": "uv", "repeat": [2.0, 2.0], "anisotropy": 8, "texelDensityIntent": "Preserve stable world/object-scale detail; do not stretch micro detail with component scale."}, "surfaceFrequencyBands": [{"id": "macro", "frequency": 2.0, "amplitude": 0.42, "role": "broad color and height breakup"}, {"id": "meso", "frequency": 12.0, "amplitude": 0.22, "role": "ridges, pores, grain, dents, or equivalent visible relief"}, {"id": "micro", "frequency": 56.0, "amplitude": 0.08, "role": "highlight breakup visible under grazing light"}], "roughness": {"base": 0.85, "variation": 0.15, "map": "independent-procedural-field", "localResponse": "higher roughness in cavities, lower roughness on worn edges"}, "metalness": {"base": 0.0, "variation": 0.0}, "normal": {"pattern": "derived-from-independent-height-field", "strength": 0.35, "scale": 24.0, "space": "tangent"}, "bump": {"pattern": "none", "amplitude": 0.0, "scale": 1.0}, "displacement": {"pattern": "none", "amplitude": 0.0, "scale": 1.0, "silhouetteAffects": false}, "ambientOcclusion": {"cavityStrength": 0.25, "contactShadowBias": 0.35, "notes": "Darken creases, seams, intersections, and recessed local features."}, "wear": {"edgeWear": 0.0, "scratches": [], "chips": []}, "dirt": {"amount": 0.0, "cavityBias": 0.0, "color": "#2F2A22"}, "localOverrides": [], "shaderNotes": ["Prefer MeshPhysicalMaterial when clearcoat, sheen, transmission, or thin-surface response is observed; otherwise use MeshStandardMaterial-compatible PBR channels.", "Generate albedo, roughness, height/normal, and AO independently; never alias albedo into roughness.", "Use normal/bump/displacement only when they map to observed surface relief.", "Use displacement geometry when the observed relief changes the close-up silhouette; texture-only relief is insufficient there."], "notes": "Replace with image-derived color, roughness, noise, and edge-wear notes.", "referenceMaterialId": "fabric.woven-matte", "materialFamily": "fabric", "materialSubtype": "woven", "materialFinish": "matte", "materialReference": {"registry": "C:\\Users\\HuynhPhan\\.img2threejs\\releases\\0c0c49bc168e648dbaf9c8c080474de0b3a941b6\\img2threejs\\docs\\materials\\material-reference.json", "profileId": "fabric.woven-matte", "method": "family-subtype-finish", "confidence": 0.829, "sourceRefs": ["three.mesh-physical", "three.texture", "khronos.sheen", "mit.material-recognition"], "requiredMaps": ["map", "roughnessMap", "normalMap"], "optionalMaps": ["sheenColorMap", "sheenRoughnessMap", "aoMap"], "validationViews": ["albedo-unlit", "neutral-studio", "grazing", "reference-beauty"]}, "sheen": {"base": 0.65, "variation": 0.0}, "sheenRoughness": {"base": 0.75, "variation": 0.0}, "referencePbr": {"version": "1.0", "sourceImage": "D:\\Project\\game\\avorialife\\tools\\img2threejs\\tam\\/lab-i2t/tam/material-evidence/10-towel.png", "extractor": "stage1_intake/extract_pbr_evidence.py", "method": "single-image pixel evidence with de-lighting estimate; not photogrammetry", "usable": true, "verdict": "pass", "confidence": 0.829, "estimatedFidelity": 0.829, "targetThreshold": 0.7, "hardLimit": "A single image cannot uniquely recover true albedo/roughness/normal/AO; maps are reference-derived estimates.", "maps": {"albedo": {"path": "D:\\Project\\game\\avorialife\\tools\\img2threejs\\tam\\/lab-i2t/tam/material-evidence/pbr-10-towel/towel_albedo.png", "url": "towel_albedo.png", "channel": "albedo", "source": "reference-pixel-extraction"}, "roughness": {"path": "D:\\Project\\game\\avorialife\\tools\\img2threejs\\tam\\/lab-i2t/tam/material-evidence/pbr-10-towel/towel_roughness.png", "url": "towel_roughness.png", "channel": "roughness", "source": "reference-pixel-extraction"}, "height": {"path": "D:\\Project\\game\\avorialife\\tools\\img2threejs\\tam\\/lab-i2t/tam/material-evidence/pbr-10-towel/towel_height.png", "url": "towel_height.png", "channel": "height", "source": "reference-pixel-extraction"}, "normal": {"path": "D:\\Project\\game\\avorialife\\tools\\img2threejs\\tam\\/lab-i2t/tam/material-evidence/pbr-10-towel/towel_normal.png", "url": "towel_normal.png", "channel": "normal", "source": "reference-pixel-extraction"}, "ao": {"path": "D:\\Project\\game\\avorialife\\tools\\img2threejs\\tam\\/lab-i2t/tam/material-evidence/pbr-10-towel/towel_ao.png", "url": "towel_ao.png", "channel": "ao", "source": "reference-pixel-extraction"}}, "diagnostics": {"sourceWidth": 25, "sourceHeight": 40, "mapSize": 512, "cropBBoxPixels": {"x": 0, "y": 0, "width": 25, "height": 40}, "mask": {"backgroundColor": "#AF8D71", "backgroundNoise": 142.667, "transparentPixelFraction": 0.0, "foregroundCoverage": 1.0}, "mapStats": {"valueRange": 0.5017, "heightP90Gradient": 0.03382, "roughnessBase": 0.699, "roughnessVariation": 0.053, "normalStrength": 0.196, "blurRadius": 10}, "palette": ["#B49177", "#C4A187", "#D2B198", "#A27F64", "#5D3A1D"]}, "warnings": ["image is not clearly isolated from background; using most pixels as material evidence", "object/background separation is weak", "single-image inverse rendering cannot prove true physical PBR; confidence is capped"]}, "textureAnalysis": {"finishClass": "painted-metal", "recipe": {"metalness": 0.0, "roughness": 0.5, "clearcoat": 1.0, "clearcoatRoughness": 0.05, "transmission": 0.0, "ior": 1.5, "envMapIntensity": 1.0, "anisotropy": 0.0, "procedural": "flat-clearcoat"}, "palette": ["#6D4E36", "#A9866C", "#D2B097", "#B7957D", "#865F3C"], "paletteHueRisk": [], "gradientAxis": "horizontal", "stats": {"meanLum": 147.2, "meanSaturation": 0.377, "gradientStrength": 0.389, "mottle": 0.018, "streakRatio": 3.27, "hueSpread": 0.0, "specularFraction": 0.0}}, "materialEvidence": {"componentId": "towel", "regionId": "towel", "crop": {"path": "D:\\Project\\game\\avorialife\\tools\\img2threejs\\tam\\/lab-i2t/tam/material-evidence/10-towel.png", "bbox": {"x": 330, "y": 195, "width": 25, "height": 40}, "sourceWidth": 768, "sourceHeight": 512, "loaderWarnings": [], "coverage": 0.0025}, "observations": ["chromatic base-colour response", "directional surface frequency", "strong image-space gradient; verify it is material pattern, not lighting", "single-image PBR inference requires controlled render validation"], "hypothesis": {"componentId": "towel", "regionId": "towel", "materialId": null, "family": "fabric", "subtype": "woven", "finish": "matte", "aliases": [], "confidence": 0.829, "source": "vision"}, "alternatives": []}},
    options
  );
  materialMap["towel_stripe"] = createSculptMaterial(
    "towel_stripe",
    {"id": "towel_stripe", "name": "Towel blue stripe", "type": "standard", "shaderModel": "MeshStandardMaterial / PBR approximation", "baseColor": "#6f8fbf", "color": "#6f8fbf", "albedo": {"dominant": "#6f8fbf", "secondary": ["#6f8fbf"], "samplingNotes": "sampled from reference front view"}, "colorVariation": {"palette": ["#6f8fbf"], "pattern": "mottled", "amplitude": 0.15, "heightCorrelation": 0.3}, "textureResolution": 1024, "textureProjection": {"mode": "uv", "repeat": [2.0, 2.0], "anisotropy": 8, "texelDensityIntent": "Preserve stable world/object-scale detail; do not stretch micro detail with component scale."}, "surfaceFrequencyBands": [{"id": "macro", "frequency": 2.0, "amplitude": 0.42, "role": "broad color and height breakup"}, {"id": "meso", "frequency": 12.0, "amplitude": 0.22, "role": "ridges, pores, grain, dents, or equivalent visible relief"}, {"id": "micro", "frequency": 56.0, "amplitude": 0.08, "role": "highlight breakup visible under grazing light"}], "roughness": {"base": 0.85, "variation": 0.15, "map": "independent-procedural-field", "localResponse": "higher roughness in cavities, lower roughness on worn edges"}, "metalness": {"base": 0.0, "variation": 0.0}, "normal": {"pattern": "derived-from-independent-height-field", "strength": 0.35, "scale": 24.0, "space": "tangent"}, "bump": {"pattern": "none", "amplitude": 0.0, "scale": 1.0}, "displacement": {"pattern": "none", "amplitude": 0.0, "scale": 1.0, "silhouetteAffects": false}, "ambientOcclusion": {"cavityStrength": 0.25, "contactShadowBias": 0.35, "notes": "Darken creases, seams, intersections, and recessed local features."}, "wear": {"edgeWear": 0.0, "scratches": [], "chips": []}, "dirt": {"amount": 0.0, "cavityBias": 0.0, "color": "#2F2A22"}, "localOverrides": [], "shaderNotes": ["Prefer MeshPhysicalMaterial when clearcoat, sheen, transmission, or thin-surface response is observed; otherwise use MeshStandardMaterial-compatible PBR channels.", "Generate albedo, roughness, height/normal, and AO independently; never alias albedo into roughness.", "Use normal/bump/displacement only when they map to observed surface relief.", "Use displacement geometry when the observed relief changes the close-up silhouette; texture-only relief is insufficient there."], "notes": "Replace with image-derived color, roughness, noise, and edge-wear notes.", "referenceMaterialId": "fabric.woven-matte", "materialFamily": "fabric", "materialSubtype": "woven", "materialFinish": "matte", "materialReference": {"registry": "C:\\Users\\HuynhPhan\\.img2threejs\\releases\\0c0c49bc168e648dbaf9c8c080474de0b3a941b6\\img2threejs\\docs\\materials\\material-reference.json", "profileId": "fabric.woven-matte", "method": "family-subtype-finish", "confidence": 0.86, "sourceRefs": ["three.mesh-physical", "three.texture", "khronos.sheen", "mit.material-recognition"], "requiredMaps": ["map", "roughnessMap", "normalMap"], "optionalMaps": ["sheenColorMap", "sheenRoughnessMap", "aoMap"], "validationViews": ["albedo-unlit", "neutral-studio", "grazing", "reference-beauty"]}, "sheen": {"base": 0.65, "variation": 0.0}, "sheenRoughness": {"base": 0.75, "variation": 0.0}, "referencePbr": {"version": "1.0", "sourceImage": "D:\\Project\\game\\avorialife\\tools\\img2threejs\\tam\\/lab-i2t/tam/material-evidence/11-towel_stripe.png", "extractor": "stage1_intake/extract_pbr_evidence.py", "method": "single-image pixel evidence with de-lighting estimate; not photogrammetry", "usable": true, "verdict": "pass", "confidence": 0.86, "estimatedFidelity": 0.86, "targetThreshold": 0.7, "hardLimit": "A single image cannot uniquely recover true albedo/roughness/normal/AO; maps are reference-derived estimates.", "maps": {"albedo": {"path": "D:\\Project\\game\\avorialife\\tools\\img2threejs\\tam\\/lab-i2t/tam/material-evidence/pbr-11-towel_stripe/towel-stripe_albedo.png", "url": "towel-stripe_albedo.png", "channel": "albedo", "source": "reference-pixel-extraction"}, "roughness": {"path": "D:\\Project\\game\\avorialife\\tools\\img2threejs\\tam\\/lab-i2t/tam/material-evidence/pbr-11-towel_stripe/towel-stripe_roughness.png", "url": "towel-stripe_roughness.png", "channel": "roughness", "source": "reference-pixel-extraction"}, "height": {"path": "D:\\Project\\game\\avorialife\\tools\\img2threejs\\tam\\/lab-i2t/tam/material-evidence/pbr-11-towel_stripe/towel-stripe_height.png", "url": "towel-stripe_height.png", "channel": "height", "source": "reference-pixel-extraction"}, "normal": {"path": "D:\\Project\\game\\avorialife\\tools\\img2threejs\\tam\\/lab-i2t/tam/material-evidence/pbr-11-towel_stripe/towel-stripe_normal.png", "url": "towel-stripe_normal.png", "channel": "normal", "source": "reference-pixel-extraction"}, "ao": {"path": "D:\\Project\\game\\avorialife\\tools\\img2threejs\\tam\\/lab-i2t/tam/material-evidence/pbr-11-towel_stripe/towel-stripe_ao.png", "url": "towel-stripe_ao.png", "channel": "ao", "source": "reference-pixel-extraction"}}, "diagnostics": {"sourceWidth": 25, "sourceHeight": 8, "mapSize": 512, "cropBBoxPixels": {"x": 0, "y": 0, "width": 25, "height": 8}, "mask": {"backgroundColor": "#927772", "backgroundNoise": 93.129, "transparentPixelFraction": 0.0, "foregroundCoverage": 0.765}, "mapStats": {"valueRange": 0.5978, "heightP90Gradient": 0.0304, "roughnessBase": 0.693, "roughnessVariation": 0.051, "normalStrength": 0.192, "blurRadius": 10}, "palette": ["#E5C6AC", "#C0A18A", "#DAB99E", "#948276", "#53341F"]}, "warnings": ["single-image inverse rendering cannot prove true physical PBR; confidence is capped"]}, "textureAnalysis": {"finishClass": "painted-metal", "recipe": {"metalness": 0.0, "roughness": 0.5, "clearcoat": 1.0, "clearcoatRoughness": 0.05, "transmission": 0.0, "ior": 1.5, "envMapIntensity": 1.0, "anisotropy": 0.0, "procedural": "flat-clearcoat"}, "palette": ["#6F4E36", "#C5A288", "#DCC3B0", "#A8A19F", "#968B8C"], "paletteHueRisk": [], "gradientAxis": "horizontal", "stats": {"meanLum": 160.8, "meanSaturation": 0.265, "gradientStrength": 0.469, "mottle": 0.019, "streakRatio": 5.42, "hueSpread": 0.037, "specularFraction": 0.0}}, "materialEvidence": {"componentId": "towel_stripe_0", "regionId": "towel_stripe", "crop": {"path": "D:\\Project\\game\\avorialife\\tools\\img2threejs\\tam\\/lab-i2t/tam/material-evidence/11-towel_stripe.png", "bbox": {"x": 330, "y": 273, "width": 25, "height": 8}, "sourceWidth": 768, "sourceHeight": 512, "loaderWarnings": [], "coverage": 0.0005}, "observations": ["chromatic base-colour response", "directional surface frequency", "strong image-space gradient; verify it is material pattern, not lighting", "single-image PBR inference requires controlled render validation"], "hypothesis": {"componentId": "towel_stripe_0", "regionId": "towel_stripe", "materialId": null, "family": "fabric", "subtype": "woven", "finish": "matte", "aliases": [], "confidence": 0.86, "source": "vision"}, "alternatives": []}},
    options
  );
  materialMap["soap"] = createSculptMaterial(
    "soap",
    {"id": "soap", "name": "Soap bar", "type": "standard", "shaderModel": "MeshStandardMaterial / PBR approximation", "baseColor": "#f1d79c", "color": "#f1d79c", "albedo": {"dominant": "#f1d79c", "secondary": ["#f1d79c"], "samplingNotes": "sampled from reference front view"}, "colorVariation": {"palette": ["#f1d79c"], "pattern": "mottled", "amplitude": 0.15, "heightCorrelation": 0.3}, "textureResolution": 1024, "textureProjection": {"mode": "uv", "repeat": [2.0, 2.0], "anisotropy": 8, "texelDensityIntent": "Preserve stable world/object-scale detail; do not stretch micro detail with component scale."}, "surfaceFrequencyBands": [{"id": "macro", "frequency": 2.0, "amplitude": 0.42, "role": "broad color and height breakup"}, {"id": "meso", "frequency": 12.0, "amplitude": 0.22, "role": "ridges, pores, grain, dents, or equivalent visible relief"}, {"id": "micro", "frequency": 56.0, "amplitude": 0.08, "role": "highlight breakup visible under grazing light"}], "roughness": {"base": 0.68, "variation": 0.15, "map": "independent-procedural-field", "localResponse": "higher roughness in cavities, lower roughness on worn edges"}, "metalness": {"base": 0.0, "variation": 0.0}, "normal": {"pattern": "derived-from-independent-height-field", "strength": 0.35, "scale": 24.0, "space": "tangent"}, "bump": {"pattern": "none", "amplitude": 0.0, "scale": 1.0}, "displacement": {"pattern": "none", "amplitude": 0.0, "scale": 1.0, "silhouetteAffects": false}, "ambientOcclusion": {"cavityStrength": 0.25, "contactShadowBias": 0.35, "notes": "Darken creases, seams, intersections, and recessed local features."}, "wear": {"edgeWear": 0.0, "scratches": [], "chips": []}, "dirt": {"amount": 0.0, "cavityBias": 0.0, "color": "#2F2A22"}, "localOverrides": [], "shaderNotes": ["Prefer MeshPhysicalMaterial when clearcoat, sheen, transmission, or thin-surface response is observed; otherwise use MeshStandardMaterial-compatible PBR channels.", "Generate albedo, roughness, height/normal, and AO independently; never alias albedo into roughness.", "Use normal/bump/displacement only when they map to observed surface relief.", "Use displacement geometry when the observed relief changes the close-up silhouette; texture-only relief is insufficient there."], "notes": "Replace with image-derived color, roughness, noise, and edge-wear notes.", "referenceMaterialId": "plastic.matte", "materialFamily": "plastic", "materialSubtype": "generic-polymer", "materialFinish": "matte", "materialReference": {"registry": "C:\\Users\\HuynhPhan\\.img2threejs\\releases\\0c0c49bc168e648dbaf9c8c080474de0b3a941b6\\img2threejs\\docs\\materials\\material-reference.json", "profileId": "plastic.matte", "method": "family-subtype-finish", "confidence": 0.774, "sourceRefs": ["three.mesh-standard", "adobe.pbr-guide-1", "google.filament-pbr", "mit.material-recognition"], "requiredMaps": ["map", "roughnessMap"], "optionalMaps": ["normalMap", "aoMap"], "validationViews": ["albedo-unlit", "neutral-studio", "grazing"]}, "ior": {"base": 1.5, "variation": 0.0}, "referencePbr": {"version": "1.0", "sourceImage": "D:\\Project\\game\\avorialife\\tools\\img2threejs\\tam\\/lab-i2t/tam/material-evidence/12-soap.png", "extractor": "stage1_intake/extract_pbr_evidence.py", "method": "single-image pixel evidence with de-lighting estimate; not photogrammetry", "usable": true, "verdict": "pass", "confidence": 0.774, "estimatedFidelity": 0.774, "targetThreshold": 0.7, "hardLimit": "A single image cannot uniquely recover true albedo/roughness/normal/AO; maps are reference-derived estimates.", "maps": {"albedo": {"path": "D:\\Project\\game\\avorialife\\tools\\img2threejs\\tam\\/lab-i2t/tam/material-evidence/pbr-12-soap/soap_albedo.png", "url": "soap_albedo.png", "channel": "albedo", "source": "reference-pixel-extraction"}, "roughness": {"path": "D:\\Project\\game\\avorialife\\tools\\img2threejs\\tam\\/lab-i2t/tam/material-evidence/pbr-12-soap/soap_roughness.png", "url": "soap_roughness.png", "channel": "roughness", "source": "reference-pixel-extraction"}, "height": {"path": "D:\\Project\\game\\avorialife\\tools\\img2threejs\\tam\\/lab-i2t/tam/material-evidence/pbr-12-soap/soap_height.png", "url": "soap_height.png", "channel": "height", "source": "reference-pixel-extraction"}, "normal": {"path": "D:\\Project\\game\\avorialife\\tools\\img2threejs\\tam\\/lab-i2t/tam/material-evidence/pbr-12-soap/soap_normal.png", "url": "soap_normal.png", "channel": "normal", "source": "reference-pixel-extraction"}, "ao": {"path": "D:\\Project\\game\\avorialife\\tools\\img2threejs\\tam\\/lab-i2t/tam/material-evidence/pbr-12-soap/soap_ao.png", "url": "soap_ao.png", "channel": "ao", "source": "reference-pixel-extraction"}}, "diagnostics": {"sourceWidth": 20, "sourceHeight": 8, "mapSize": 512, "cropBBoxPixels": {"x": 0, "y": 0, "width": 20, "height": 8}, "mask": {"backgroundColor": "#EFB97C", "backgroundNoise": 56.604, "transparentPixelFraction": 0.0, "foregroundCoverage": 1.0}, "mapStats": {"valueRange": 0.2595, "heightP90Gradient": 0.03097, "roughnessBase": 0.689, "roughnessVariation": 0.055, "normalStrength": 0.193, "blurRadius": 10}, "palette": ["#FCDAA6", "#EDB878", "#F7CD95", "#FCE4BD", "#754D2C"]}, "warnings": ["image is not clearly isolated from background; using most pixels as material evidence", "object/background separation is weak", "single-image inverse rendering cannot prove true physical PBR; confidence is capped"]}, "textureAnalysis": {"finishClass": "painted-metal", "recipe": {"metalness": 0.0, "roughness": 0.5, "clearcoat": 1.0, "clearcoatRoughness": 0.05, "transmission": 0.0, "ior": 1.5, "envMapIntensity": 1.0, "anisotropy": 0.0, "procedural": "flat-clearcoat"}, "palette": ["#CFAB7B", "#F2CC99", "#FBDDAE", "#F3C388", "#EFB979"], "paletteHueRisk": [], "gradientAxis": "vertical", "stats": {"meanLum": 206.5, "meanSaturation": 0.401, "gradientStrength": 0.188, "mottle": 0.005, "streakRatio": 0.84, "hueSpread": 0.001, "specularFraction": 0.018}}, "materialEvidence": {"componentId": "soap", "regionId": "soap", "crop": {"path": "D:\\Project\\game\\avorialife\\tools\\img2threejs\\tam\\/lab-i2t/tam/material-evidence/12-soap.png", "bbox": {"x": 330, "y": 346, "width": 20, "height": 8}, "sourceWidth": 768, "sourceHeight": 512, "loaderWarnings": [], "coverage": 0.0004}, "observations": ["chromatic base-colour response", "strong image-space gradient; verify it is material pattern, not lighting", "single-image PBR inference requires controlled render validation"], "hypothesis": {"componentId": "soap", "regionId": "soap", "materialId": null, "family": "plastic", "subtype": "generic-polymer", "finish": "matte", "aliases": [], "confidence": 0.774, "source": "vision"}, "alternatives": []}},
    options
  );
  materialMap["dish"] = createSculptMaterial(
    "dish",
    {"id": "dish", "name": "Soap dish", "type": "standard", "shaderModel": "MeshStandardMaterial / PBR approximation", "baseColor": "#e9e9e6", "color": "#e9e9e6", "albedo": {"dominant": "#e9e9e6", "secondary": ["#e9e9e6"], "samplingNotes": "sampled from reference front view"}, "colorVariation": {"palette": ["#e9e9e6"], "pattern": "mottled", "amplitude": 0.15, "heightCorrelation": 0.3}, "textureResolution": 1024, "textureProjection": {"mode": "uv", "repeat": [2.0, 2.0], "anisotropy": 8, "texelDensityIntent": "Preserve stable world/object-scale detail; do not stretch micro detail with component scale."}, "surfaceFrequencyBands": [{"id": "macro", "frequency": 2.0, "amplitude": 0.42, "role": "broad color and height breakup"}, {"id": "meso", "frequency": 12.0, "amplitude": 0.22, "role": "ridges, pores, grain, dents, or equivalent visible relief"}, {"id": "micro", "frequency": 56.0, "amplitude": 0.08, "role": "highlight breakup visible under grazing light"}], "roughness": {"base": 0.26, "variation": 0.15, "map": "independent-procedural-field", "localResponse": "higher roughness in cavities, lower roughness on worn edges"}, "metalness": {"base": 0.0, "variation": 0.0}, "normal": {"pattern": "derived-from-independent-height-field", "strength": 0.35, "scale": 24.0, "space": "tangent"}, "bump": {"pattern": "none", "amplitude": 0.0, "scale": 1.0}, "displacement": {"pattern": "none", "amplitude": 0.0, "scale": 1.0, "silhouetteAffects": false}, "ambientOcclusion": {"cavityStrength": 0.25, "contactShadowBias": 0.35, "notes": "Darken creases, seams, intersections, and recessed local features."}, "wear": {"edgeWear": 0.0, "scratches": [], "chips": []}, "dirt": {"amount": 0.0, "cavityBias": 0.0, "color": "#2F2A22"}, "localOverrides": [], "shaderNotes": ["Prefer MeshPhysicalMaterial when clearcoat, sheen, transmission, or thin-surface response is observed; otherwise use MeshStandardMaterial-compatible PBR channels.", "Generate albedo, roughness, height/normal, and AO independently; never alias albedo into roughness.", "Use normal/bump/displacement only when they map to observed surface relief.", "Use displacement geometry when the observed relief changes the close-up silhouette; texture-only relief is insufficient there."], "notes": "Replace with image-derived color, roughness, noise, and edge-wear notes.", "referenceMaterialId": "ceramic.glazed", "materialFamily": "ceramic", "materialSubtype": "glazed", "materialFinish": "glossy", "materialReference": {"registry": "C:\\Users\\HuynhPhan\\.img2threejs\\releases\\0c0c49bc168e648dbaf9c8c080474de0b3a941b6\\img2threejs\\docs\\materials\\material-reference.json", "profileId": "ceramic.glazed", "method": "family-subtype-finish", "confidence": 0.781, "sourceRefs": ["three.mesh-physical", "adobe.pbr-guide-1", "google.filament-pbr"], "requiredMaps": ["map", "roughnessMap"], "optionalMaps": ["normalMap", "clearcoatMap", "clearcoatRoughnessMap"], "validationViews": ["neutral-studio", "grazing", "environment-reflection", "reference-beauty"]}, "clearcoat": {"base": 0.7, "variation": 0.0}, "clearcoatRoughness": {"base": 0.12, "variation": 0.0}, "ior": {"base": 1.5, "variation": 0.0}, "referencePbr": {"version": "1.0", "sourceImage": "D:\\Project\\game\\avorialife\\tools\\img2threejs\\tam\\/lab-i2t/tam/material-evidence/13-dish.png", "extractor": "stage1_intake/extract_pbr_evidence.py", "method": "single-image pixel evidence with de-lighting estimate; not photogrammetry", "usable": true, "verdict": "pass", "confidence": 0.781, "estimatedFidelity": 0.781, "targetThreshold": 0.7, "hardLimit": "A single image cannot uniquely recover true albedo/roughness/normal/AO; maps are reference-derived estimates.", "maps": {"albedo": {"path": "D:\\Project\\game\\avorialife\\tools\\img2threejs\\tam\\/lab-i2t/tam/material-evidence/pbr-13-dish/dish_albedo.png", "url": "dish_albedo.png", "channel": "albedo", "source": "reference-pixel-extraction"}, "roughness": {"path": "D:\\Project\\game\\avorialife\\tools\\img2threejs\\tam\\/lab-i2t/tam/material-evidence/pbr-13-dish/dish_roughness.png", "url": "dish_roughness.png", "channel": "roughness", "source": "reference-pixel-extraction"}, "height": {"path": "D:\\Project\\game\\avorialife\\tools\\img2threejs\\tam\\/lab-i2t/tam/material-evidence/pbr-13-dish/dish_height.png", "url": "dish_height.png", "channel": "height", "source": "reference-pixel-extraction"}, "normal": {"path": "D:\\Project\\game\\avorialife\\tools\\img2threejs\\tam\\/lab-i2t/tam/material-evidence/pbr-13-dish/dish_normal.png", "url": "dish_normal.png", "channel": "normal", "source": "reference-pixel-extraction"}, "ao": {"path": "D:\\Project\\game\\avorialife\\tools\\img2threejs\\tam\\/lab-i2t/tam/material-evidence/pbr-13-dish/dish_ao.png", "url": "dish_ao.png", "channel": "ao", "source": "reference-pixel-extraction"}}, "diagnostics": {"sourceWidth": 30, "sourceHeight": 8, "mapSize": 512, "cropBBoxPixels": {"x": 0, "y": 0, "width": 30, "height": 8}, "mask": {"backgroundColor": "#B08B6B", "backgroundNoise": 65.666, "transparentPixelFraction": 0.0, "foregroundCoverage": 0.9375}, "mapStats": {"valueRange": 0.2869, "heightP90Gradient": 0.04753, "roughnessBase": 0.697, "roughnessVariation": 0.081, "normalStrength": 0.212, "blurRadius": 10}, "palette": ["#E7AF6F", "#B89478", "#A78065", "#D6B699", "#E8D3C0"]}, "warnings": ["image is not clearly isolated from background; using most pixels as material evidence", "object/background separation is weak", "single-image inverse rendering cannot prove true physical PBR; confidence is capped"]}, "textureAnalysis": {"finishClass": "painted-metal", "recipe": {"metalness": 0.0, "roughness": 0.5, "clearcoat": 1.0, "clearcoatRoughness": 0.05, "transmission": 0.0, "ior": 1.5, "envMapIntensity": 1.0, "anisotropy": 0.0, "procedural": "flat-clearcoat"}, "palette": ["#E4AF73", "#DFA96C", "#E4C6A9", "#BA967B", "#AD876C"], "paletteHueRisk": [], "gradientAxis": "vertical", "stats": {"meanLum": 175.0, "meanSaturation": 0.378, "gradientStrength": 0.236, "mottle": 0.008, "streakRatio": 0.9, "hueSpread": 0.002, "specularFraction": 0.0}}, "materialEvidence": {"componentId": "dish", "regionId": "dish", "crop": {"path": "D:\\Project\\game\\avorialife\\tools\\img2threejs\\tam\\/lab-i2t/tam/material-evidence/13-dish.png", "bbox": {"x": 325, "y": 354, "width": 30, "height": 8}, "sourceWidth": 768, "sourceHeight": 512, "loaderWarnings": [], "coverage": 0.0006}, "observations": ["chromatic base-colour response", "strong image-space gradient; verify it is material pattern, not lighting", "single-image PBR inference requires controlled render validation"], "hypothesis": {"componentId": "dish", "regionId": "dish", "materialId": null, "family": "ceramic", "subtype": "glazed", "finish": "glossy", "aliases": [], "confidence": 0.781, "source": "vision"}, "alternatives": []}},
    options
  );
  materialMap["iron"] = createSculptMaterial(
    "iron",
    {"id": "iron", "name": "Iron fittings", "type": "standard", "shaderModel": "MeshStandardMaterial / PBR approximation", "baseColor": "#5a5550", "color": "#5a5550", "albedo": {"dominant": "#5a5550", "secondary": ["#5a5550"], "samplingNotes": "sampled from reference front view"}, "colorVariation": {"palette": ["#5a5550"], "pattern": "mottled", "amplitude": 0.15, "heightCorrelation": 0.3}, "textureResolution": 1024, "textureProjection": {"mode": "uv", "repeat": [2.0, 2.0], "anisotropy": 8, "texelDensityIntent": "Preserve stable world/object-scale detail; do not stretch micro detail with component scale."}, "surfaceFrequencyBands": [{"id": "macro", "frequency": 2.0, "amplitude": 0.42, "role": "broad color and height breakup"}, {"id": "meso", "frequency": 12.0, "amplitude": 0.22, "role": "ridges, pores, grain, dents, or equivalent visible relief"}, {"id": "micro", "frequency": 56.0, "amplitude": 0.08, "role": "highlight breakup visible under grazing light"}], "roughness": {"base": 0.35, "variation": 0.15, "map": "independent-procedural-field", "localResponse": "higher roughness in cavities, lower roughness on worn edges"}, "metalness": {"base": 1.0, "variation": 0.0}, "normal": {"pattern": "derived-from-independent-height-field", "strength": 0.35, "scale": 24.0, "space": "tangent"}, "bump": {"pattern": "none", "amplitude": 0.0, "scale": 1.0}, "displacement": {"pattern": "none", "amplitude": 0.0, "scale": 1.0, "silhouetteAffects": false}, "ambientOcclusion": {"cavityStrength": 0.25, "contactShadowBias": 0.35, "notes": "Darken creases, seams, intersections, and recessed local features."}, "wear": {"edgeWear": 0.0, "scratches": [], "chips": []}, "dirt": {"amount": 0.0, "cavityBias": 0.0, "color": "#2F2A22"}, "localOverrides": [], "shaderNotes": ["Prefer MeshPhysicalMaterial when clearcoat, sheen, transmission, or thin-surface response is observed; otherwise use MeshStandardMaterial-compatible PBR channels.", "Generate albedo, roughness, height/normal, and AO independently; never alias albedo into roughness.", "Use normal/bump/displacement only when they map to observed surface relief.", "Use displacement geometry when the observed relief changes the close-up silhouette; texture-only relief is insufficient there."], "notes": "Replace with image-derived color, roughness, noise, and edge-wear notes.", "referenceMaterialId": "metal.steel-brushed", "materialFamily": "metal", "materialSubtype": "steel", "materialFinish": "brushed", "materialReference": {"registry": "C:\\Users\\HuynhPhan\\.img2threejs\\releases\\0c0c49bc168e648dbaf9c8c080474de0b3a941b6\\img2threejs\\docs\\materials\\material-reference.json", "profileId": "metal.steel-brushed", "method": "family-subtype-finish", "confidence": 0.825, "sourceRefs": ["three.mesh-physical", "three.pmrem", "gltf.2", "khronos.gltf-pbr", "adobe.pbr-guide-2", "google.filament-pbr"], "requiredMaps": ["map", "roughnessMap", "normalMap", "anisotropyMap"], "optionalMaps": ["metalnessMap"], "validationViews": ["neutral-studio", "grazing", "environment-reflection", "reference-beauty"]}, "anisotropy": {"base": 0.85, "variation": 0.0}, "referencePbr": {"version": "1.0", "sourceImage": "D:\\Project\\game\\avorialife\\tools\\img2threejs\\tam\\/lab-i2t/tam/material-evidence/14-iron.png", "extractor": "stage1_intake/extract_pbr_evidence.py", "method": "single-image pixel evidence with de-lighting estimate; not photogrammetry", "usable": true, "verdict": "pass", "confidence": 0.825, "estimatedFidelity": 0.825, "targetThreshold": 0.7, "hardLimit": "A single image cannot uniquely recover true albedo/roughness/normal/AO; maps are reference-derived estimates.", "maps": {"albedo": {"path": "D:\\Project\\game\\avorialife\\tools\\img2threejs\\tam\\/lab-i2t/tam/material-evidence/pbr-14-iron/iron_albedo.png", "url": "iron_albedo.png", "channel": "albedo", "source": "reference-pixel-extraction"}, "roughness": {"path": "D:\\Project\\game\\avorialife\\tools\\img2threejs\\tam\\/lab-i2t/tam/material-evidence/pbr-14-iron/iron_roughness.png", "url": "iron_roughness.png", "channel": "roughness", "source": "reference-pixel-extraction"}, "height": {"path": "D:\\Project\\game\\avorialife\\tools\\img2threejs\\tam\\/lab-i2t/tam/material-evidence/pbr-14-iron/iron_height.png", "url": "iron_height.png", "channel": "height", "source": "reference-pixel-extraction"}, "normal": {"path": "D:\\Project\\game\\avorialife\\tools\\img2threejs\\tam\\/lab-i2t/tam/material-evidence/pbr-14-iron/iron_normal.png", "url": "iron_normal.png", "channel": "normal", "source": "reference-pixel-extraction"}, "ao": {"path": "D:\\Project\\game\\avorialife\\tools\\img2threejs\\tam\\/lab-i2t/tam/material-evidence/pbr-14-iron/iron_ao.png", "url": "iron_ao.png", "channel": "ao", "source": "reference-pixel-extraction"}}, "diagnostics": {"sourceWidth": 18, "sourceHeight": 30, "mapSize": 512, "cropBBoxPixels": {"x": 0, "y": 0, "width": 18, "height": 30}, "mask": {"backgroundColor": "#CC7E4E", "backgroundNoise": 52.383, "transparentPixelFraction": 0.0, "foregroundCoverage": 1.0}, "mapStats": {"valueRange": 0.4631, "heightP90Gradient": 0.05326, "roughnessBase": 0.722, "roughnessVariation": 0.098, "normalStrength": 0.219, "blurRadius": 10}, "palette": ["#C4804E", "#855231", "#A56A41", "#653C22", "#DFAB7D"]}, "warnings": ["image is not clearly isolated from background; using most pixels as material evidence", "object/background separation is weak", "single-image inverse rendering cannot prove true physical PBR; confidence is capped"]}, "textureAnalysis": {"finishClass": "painted-metal", "recipe": {"metalness": 0.0, "roughness": 0.5, "clearcoat": 1.0, "clearcoatRoughness": 0.05, "transmission": 0.0, "ior": 1.5, "envMapIntensity": 1.0, "anisotropy": 0.0, "procedural": "flat-clearcoat"}, "palette": ["#C78553", "#B7815A", "#784D2E", "#B16F3F", "#AE7851"], "paletteHueRisk": [], "gradientAxis": "vertical", "stats": {"meanLum": 118.9, "meanSaturation": 0.597, "gradientStrength": 0.245, "mottle": 0.016, "streakRatio": 0.67, "hueSpread": 0.001, "specularFraction": 0.0}}, "materialEvidence": {"componentId": "door_ring", "regionId": "iron", "crop": {"path": "D:\\Project\\game\\avorialife\\tools\\img2threejs\\tam\\/lab-i2t/tam/material-evidence/14-iron.png", "bbox": {"x": 548, "y": 292, "width": 18, "height": 30}, "sourceWidth": 768, "sourceHeight": 512, "loaderWarnings": [], "coverage": 0.0014}, "observations": ["chromatic base-colour response", "strong image-space gradient; verify it is material pattern, not lighting", "single-image PBR inference requires controlled render validation"], "hypothesis": {"componentId": "door_ring", "regionId": "iron", "materialId": null, "family": "metal", "subtype": "steel", "finish": "brushed", "aliases": [], "confidence": 0.825, "source": "vision"}, "alternatives": []}, "needsEnvironment": true},
    options
  );
  materialMap["pipe"] = createSculptMaterial(
    "pipe",
    {"id": "pipe", "name": "Bamboo pipe", "type": "standard", "shaderModel": "MeshStandardMaterial / PBR approximation", "baseColor": "#d8b25a", "color": "#d8b25a", "albedo": {"dominant": "#d8b25a", "secondary": ["#d8b25a"], "samplingNotes": "sampled from reference front view"}, "colorVariation": {"palette": ["#d8b25a"], "pattern": "mottled", "amplitude": 0.15, "heightCorrelation": 0.3}, "textureResolution": 1024, "textureProjection": {"mode": "uv", "repeat": [2.0, 2.0], "anisotropy": 8, "texelDensityIntent": "Preserve stable world/object-scale detail; do not stretch micro detail with component scale."}, "surfaceFrequencyBands": [{"id": "macro", "frequency": 2.0, "amplitude": 0.42, "role": "broad color and height breakup"}, {"id": "meso", "frequency": 12.0, "amplitude": 0.22, "role": "ridges, pores, grain, dents, or equivalent visible relief"}, {"id": "micro", "frequency": 56.0, "amplitude": 0.08, "role": "highlight breakup visible under grazing light"}], "roughness": {"base": 0.42, "variation": 0.15, "map": "independent-procedural-field", "localResponse": "higher roughness in cavities, lower roughness on worn edges"}, "metalness": {"base": 0.0, "variation": 0.0}, "normal": {"pattern": "derived-from-independent-height-field", "strength": 0.35, "scale": 24.0, "space": "tangent"}, "bump": {"pattern": "none", "amplitude": 0.0, "scale": 1.0}, "displacement": {"pattern": "none", "amplitude": 0.0, "scale": 1.0, "silhouetteAffects": false}, "ambientOcclusion": {"cavityStrength": 0.25, "contactShadowBias": 0.35, "notes": "Darken creases, seams, intersections, and recessed local features."}, "wear": {"edgeWear": 0.0, "scratches": [], "chips": []}, "dirt": {"amount": 0.0, "cavityBias": 0.0, "color": "#2F2A22"}, "localOverrides": [], "shaderNotes": ["Prefer MeshPhysicalMaterial when clearcoat, sheen, transmission, or thin-surface response is observed; otherwise use MeshStandardMaterial-compatible PBR channels.", "Generate albedo, roughness, height/normal, and AO independently; never alias albedo into roughness.", "Use normal/bump/displacement only when they map to observed surface relief.", "Use displacement geometry when the observed relief changes the close-up silhouette; texture-only relief is insufficient there."], "notes": "Replace with image-derived color, roughness, noise, and edge-wear notes.", "referenceMaterialId": "wood.varnished", "materialFamily": "wood", "materialSubtype": "generic", "materialFinish": "varnished", "materialReference": {"registry": "C:\\Users\\HuynhPhan\\.img2threejs\\releases\\0c0c49bc168e648dbaf9c8c080474de0b3a941b6\\img2threejs\\docs\\materials\\material-reference.json", "profileId": "wood.varnished", "method": "family-subtype-finish", "confidence": 0.829, "sourceRefs": ["three.mesh-physical", "three.texture", "adobe.pbr-guide-1", "google.filament-pbr"], "requiredMaps": ["map", "roughnessMap", "normalMap"], "optionalMaps": ["clearcoatMap", "clearcoatRoughnessMap", "aoMap"], "validationViews": ["albedo-unlit", "neutral-studio", "grazing", "environment-reflection"]}, "clearcoat": {"base": 0.75, "variation": 0.0}, "clearcoatRoughness": {"base": 0.16, "variation": 0.0}, "ior": {"base": 1.5, "variation": 0.0}, "referencePbr": {"version": "1.0", "sourceImage": "D:\\Project\\game\\avorialife\\tools\\img2threejs\\tam\\/lab-i2t/tam/material-evidence/15-pipe.png", "extractor": "stage1_intake/extract_pbr_evidence.py", "method": "single-image pixel evidence with de-lighting estimate; not photogrammetry", "usable": true, "verdict": "pass", "confidence": 0.829, "estimatedFidelity": 0.829, "targetThreshold": 0.7, "hardLimit": "A single image cannot uniquely recover true albedo/roughness/normal/AO; maps are reference-derived estimates.", "maps": {"albedo": {"path": "D:\\Project\\game\\avorialife\\tools\\img2threejs\\tam\\/lab-i2t/tam/material-evidence/pbr-15-pipe/pipe_albedo.png", "url": "pipe_albedo.png", "channel": "albedo", "source": "reference-pixel-extraction"}, "roughness": {"path": "D:\\Project\\game\\avorialife\\tools\\img2threejs\\tam\\/lab-i2t/tam/material-evidence/pbr-15-pipe/pipe_roughness.png", "url": "pipe_roughness.png", "channel": "roughness", "source": "reference-pixel-extraction"}, "height": {"path": "D:\\Project\\game\\avorialife\\tools\\img2threejs\\tam\\/lab-i2t/tam/material-evidence/pbr-15-pipe/pipe_height.png", "url": "pipe_height.png", "channel": "height", "source": "reference-pixel-extraction"}, "normal": {"path": "D:\\Project\\game\\avorialife\\tools\\img2threejs\\tam\\/lab-i2t/tam/material-evidence/pbr-15-pipe/pipe_normal.png", "url": "pipe_normal.png", "channel": "normal", "source": "reference-pixel-extraction"}, "ao": {"path": "D:\\Project\\game\\avorialife\\tools\\img2threejs\\tam\\/lab-i2t/tam/material-evidence/pbr-15-pipe/pipe_ao.png", "url": "pipe_ao.png", "channel": "ao", "source": "reference-pixel-extraction"}}, "diagnostics": {"sourceWidth": 30, "sourceHeight": 14, "mapSize": 512, "cropBBoxPixels": {"x": 0, "y": 0, "width": 30, "height": 14}, "mask": {"backgroundColor": "#F5B256", "backgroundNoise": 114.219, "transparentPixelFraction": 0.0, "foregroundCoverage": 1.0}, "mapStats": {"valueRange": 0.5095, "heightP90Gradient": 0.0418, "roughnessBase": 0.699, "roughnessVariation": 0.079, "normalStrength": 0.205, "blurRadius": 10}, "palette": ["#EFAC57", "#AC743B", "#F9CB86", "#825933", "#CA8E4E"]}, "warnings": ["image is not clearly isolated from background; using most pixels as material evidence", "object/background separation is weak", "single-image inverse rendering cannot prove true physical PBR; confidence is capped"]}, "textureAnalysis": {"finishClass": "painted-metal", "recipe": {"metalness": 0.0, "roughness": 0.5, "clearcoat": 1.0, "clearcoatRoughness": 0.05, "transmission": 0.0, "ior": 1.5, "envMapIntensity": 1.0, "anisotropy": 0.0, "procedural": "flat-clearcoat"}, "palette": ["#EAB36B", "#E7B16A", "#D79B51", "#AC753A", "#845830"], "paletteHueRisk": [], "gradientAxis": "vertical", "stats": {"meanLum": 154.5, "meanSaturation": 0.591, "gradientStrength": 0.412, "mottle": 0.021, "streakRatio": 2.6, "hueSpread": 0.001, "specularFraction": 0.0}}, "materialEvidence": {"componentId": "pipe", "regionId": "pipe", "crop": {"path": "D:\\Project\\game\\avorialife\\tools\\img2threejs\\tam\\/lab-i2t/tam/material-evidence/15-pipe.png", "bbox": {"x": 175, "y": 240, "width": 30, "height": 14}, "sourceWidth": 768, "sourceHeight": 512, "loaderWarnings": [], "coverage": 0.0011}, "observations": ["chromatic base-colour response", "directional surface frequency", "strong image-space gradient; verify it is material pattern, not lighting", "single-image PBR inference requires controlled render validation"], "hypothesis": {"componentId": "pipe", "regionId": "pipe", "materialId": null, "family": "wood", "subtype": "generic", "finish": "varnished", "aliases": [], "confidence": 0.829, "source": "vision"}, "alternatives": []}},
    options
  );

  const nodes: Record<string, THREE.Object3D> = { root };
  const meshes: Record<string, THREE.Mesh> = {};
  const sockets: Record<string, THREE.Object3D> = {};
  const colliders: Record<string, unknown> = {};
  const destructionGroups: Record<string, THREE.Object3D[]> = {};

  const endpoint_base_0 = makeAttachmentEndpoint(null);
  const node_base_0 = new THREE.Group();
  node_base_0.name = "Red brick base__pivot";
  node_base_0.scale.set(1, 1, 1);
  if (endpoint_base_0) {
    node_base_0.position.copy(endpoint_base_0.start);
    node_base_0.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_base_0.position.set(0.0, 0.12, -1.0);
    node_base_0.rotation.set(0.0, 0.0, 0.0);
  }
  node_base_0.userData.sculptComponent = {"id": "base", "name": "Red brick base", "level": "macro", "role": "body", "importance": 1.0, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": null, "attachment": null, "dimensions": {"width": 2.0, "height": 0.24, "depth": 2.0, "units": "m", "confidence": 0.8}, "transform": {"position": [0, 0.12, -1.0], "rotation": [0, 0, 0], "scale": [2.0, 0.24, 2.0]}, "actionProfile": {"animationRole": "root", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "base", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "brick"}}, "material": "brick", "materialLayers": ["brick"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "brick-courses", "kind": "groove", "description": "two brick courses with mortar joints"}], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(201, 101, 61, 1.0)", "secondaryAlbedo": "rgba(169, 79, 47, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}, "uvContract": {"status": "unwrapped", "strategy": "generated procedural coordinates", "materialId": "brick"}, "materialRegions": [{"regionId": "brick", "materialId": "brick", "profileId": "stone.natural", "crop": {"path": "D:\\Project\\game\\avorialife\\tools\\img2threejs\\tam\\/lab-i2t/tam/material-evidence/04-brick.png", "bbox": {"x": 215, "y": 412, "width": 70, "height": 35}, "sourceWidth": 768, "sourceHeight": 512, "loaderWarnings": [], "coverage": 0.0062}}]};
  node_base_0.userData.actionProfile = {"animationRole": "root", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "base", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "brick"}};
  (nodes["root"] ?? root).add(node_base_0);
  nodes["base"] = node_base_0;
  const mesh_base_0Geometry = endpoint_base_0
    ? new THREE.CylinderGeometry(endpoint_base_0.endRadius, endpoint_base_0.baseRadius, endpoint_base_0.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_base_0) {
    mesh_base_0Geometry.scale(2.0, 0.24, 2.0);
  }
  const mesh_base_0 = new THREE.Mesh(
    mesh_base_0Geometry,
    materialMap["brick"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_base_0.name = "Red brick base";
  if (endpoint_base_0) {
    mesh_base_0.position.copy(endpoint_base_0.midpoint);
    mesh_base_0.quaternion.copy(endpoint_base_0.quaternion);
  }
  mesh_base_0.castShadow = options.castShadow ?? true;
  mesh_base_0.receiveShadow = options.receiveShadow ?? true;
  mesh_base_0.userData.sculptComponent = {"id": "base", "name": "Red brick base", "level": "macro", "role": "body", "importance": 1.0, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": null, "attachment": null, "dimensions": {"width": 2.0, "height": 0.24, "depth": 2.0, "units": "m", "confidence": 0.8}, "transform": {"position": [0, 0.12, -1.0], "rotation": [0, 0, 0], "scale": [2.0, 0.24, 2.0]}, "actionProfile": {"animationRole": "root", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "base", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "brick"}}, "material": "brick", "materialLayers": ["brick"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "brick-courses", "kind": "groove", "description": "two brick courses with mortar joints"}], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(201, 101, 61, 1.0)", "secondaryAlbedo": "rgba(169, 79, 47, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}, "uvContract": {"status": "unwrapped", "strategy": "generated procedural coordinates", "materialId": "brick"}, "materialRegions": [{"regionId": "brick", "materialId": "brick", "profileId": "stone.natural", "crop": {"path": "D:\\Project\\game\\avorialife\\tools\\img2threejs\\tam\\/lab-i2t/tam/material-evidence/04-brick.png", "bbox": {"x": 215, "y": 412, "width": 70, "height": 35}, "sourceWidth": 768, "sourceHeight": 512, "loaderWarnings": [], "coverage": 0.0062}}]};
  node_base_0.add(mesh_base_0);
  meshes["base"] = mesh_base_0;
  colliders["base"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["base"] ??= [];
  destructionGroups["base"].push(node_base_0);

  const endpoint_wall_l_1 = makeAttachmentEndpoint(null);
  const node_wall_l_1 = new THREE.Group();
  node_wall_l_1.name = "Left woven wall__pivot";
  node_wall_l_1.scale.set(1, 1, 1);
  if (endpoint_wall_l_1) {
    node_wall_l_1.position.copy(endpoint_wall_l_1.start);
    node_wall_l_1.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_wall_l_1.position.set(-0.96, 0.93, 0.0);
    node_wall_l_1.rotation.set(-0.0, 0.0, -0.0);
  }
  node_wall_l_1.userData.sculptComponent = {"id": "wall_l", "name": "Left woven wall", "level": "macro", "role": "body", "importance": 0.9, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "base", "attachment": null, "dimensions": {"width": 0.04, "height": 1.62, "depth": 1.88, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.96, 0.93, 0.0], "rotation": [-0.0, 0.0, -0.0], "scale": [0.04, 1.62, 1.88]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "wall_l", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "bamboo"}}, "material": "bamboo", "materialLayers": ["bamboo"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "weave", "kind": "linework", "description": "herringbone bamboo weave"}], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.005, "normalPattern": "woven canvas weave", "displacementPattern": "", "occlusionPattern": "fold occlusion", "edgeWearPattern": "frayed hem", "notes": "fabric surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(219, 166, 76, 1.0)", "secondaryAlbedo": "rgba(196, 141, 52, 1.0)", "materialClass": "fabric", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}, "uvContract": {"status": "unwrapped", "strategy": "generated procedural coordinates", "materialId": "bamboo"}, "materialRegions": [{"regionId": "bamboo", "materialId": "bamboo", "profileId": "fabric.woven-matte", "crop": {"path": "D:\\Project\\game\\avorialife\\tools\\img2threejs\\tam\\/lab-i2t/tam/material-evidence/00-bamboo.png", "bbox": {"x": 245, "y": 160, "width": 40, "height": 80}, "sourceWidth": 768, "sourceHeight": 512, "loaderWarnings": [], "coverage": 0.0081}}]};
  node_wall_l_1.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "wall_l", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "bamboo"}};
  (nodes["base"] ?? root).add(node_wall_l_1);
  nodes["wall_l"] = node_wall_l_1;
  const mesh_wall_l_1Geometry = endpoint_wall_l_1
    ? new THREE.CylinderGeometry(endpoint_wall_l_1.endRadius, endpoint_wall_l_1.baseRadius, endpoint_wall_l_1.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_wall_l_1) {
    mesh_wall_l_1Geometry.scale(0.04, 1.62, 1.88);
  }
  const mesh_wall_l_1 = new THREE.Mesh(
    mesh_wall_l_1Geometry,
    materialMap["bamboo"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_wall_l_1.name = "Left woven wall";
  if (endpoint_wall_l_1) {
    mesh_wall_l_1.position.copy(endpoint_wall_l_1.midpoint);
    mesh_wall_l_1.quaternion.copy(endpoint_wall_l_1.quaternion);
  }
  mesh_wall_l_1.castShadow = options.castShadow ?? true;
  mesh_wall_l_1.receiveShadow = options.receiveShadow ?? true;
  mesh_wall_l_1.userData.sculptComponent = {"id": "wall_l", "name": "Left woven wall", "level": "macro", "role": "body", "importance": 0.9, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "base", "attachment": null, "dimensions": {"width": 0.04, "height": 1.62, "depth": 1.88, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.96, 0.93, 0.0], "rotation": [-0.0, 0.0, -0.0], "scale": [0.04, 1.62, 1.88]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "wall_l", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "bamboo"}}, "material": "bamboo", "materialLayers": ["bamboo"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "weave", "kind": "linework", "description": "herringbone bamboo weave"}], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.005, "normalPattern": "woven canvas weave", "displacementPattern": "", "occlusionPattern": "fold occlusion", "edgeWearPattern": "frayed hem", "notes": "fabric surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(219, 166, 76, 1.0)", "secondaryAlbedo": "rgba(196, 141, 52, 1.0)", "materialClass": "fabric", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}, "uvContract": {"status": "unwrapped", "strategy": "generated procedural coordinates", "materialId": "bamboo"}, "materialRegions": [{"regionId": "bamboo", "materialId": "bamboo", "profileId": "fabric.woven-matte", "crop": {"path": "D:\\Project\\game\\avorialife\\tools\\img2threejs\\tam\\/lab-i2t/tam/material-evidence/00-bamboo.png", "bbox": {"x": 245, "y": 160, "width": 40, "height": 80}, "sourceWidth": 768, "sourceHeight": 512, "loaderWarnings": [], "coverage": 0.0081}}]};
  node_wall_l_1.add(mesh_wall_l_1);
  meshes["wall_l"] = mesh_wall_l_1;
  colliders["wall_l"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["wall_l"] ??= [];
  destructionGroups["wall_l"].push(node_wall_l_1);

  const endpoint_wall_r_2 = makeAttachmentEndpoint(null);
  const node_wall_r_2 = new THREE.Group();
  node_wall_r_2.name = "Right woven wall__pivot";
  node_wall_r_2.scale.set(1, 1, 1);
  if (endpoint_wall_r_2) {
    node_wall_r_2.position.copy(endpoint_wall_r_2.start);
    node_wall_r_2.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_wall_r_2.position.set(0.96, 0.93, 0.0);
    node_wall_r_2.rotation.set(-0.0, 0.0, -0.0);
  }
  node_wall_r_2.userData.sculptComponent = {"id": "wall_r", "name": "Right woven wall", "level": "macro", "role": "body", "importance": 0.9, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "base", "attachment": null, "dimensions": {"width": 0.04, "height": 1.62, "depth": 1.88, "units": "m", "confidence": 0.8}, "transform": {"position": [0.96, 0.93, 0.0], "rotation": [-0.0, 0.0, -0.0], "scale": [0.04, 1.62, 1.88]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "wall_r", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "bamboo"}}, "material": "bamboo", "materialLayers": ["bamboo"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.005, "normalPattern": "woven canvas weave", "displacementPattern": "", "occlusionPattern": "fold occlusion", "edgeWearPattern": "frayed hem", "notes": "fabric surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(219, 166, 76, 1.0)", "secondaryAlbedo": "rgba(196, 141, 52, 1.0)", "materialClass": "fabric", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_wall_r_2.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "wall_r", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "bamboo"}};
  (nodes["base"] ?? root).add(node_wall_r_2);
  nodes["wall_r"] = node_wall_r_2;
  const mesh_wall_r_2Geometry = endpoint_wall_r_2
    ? new THREE.CylinderGeometry(endpoint_wall_r_2.endRadius, endpoint_wall_r_2.baseRadius, endpoint_wall_r_2.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_wall_r_2) {
    mesh_wall_r_2Geometry.scale(0.04, 1.62, 1.88);
  }
  const mesh_wall_r_2 = new THREE.Mesh(
    mesh_wall_r_2Geometry,
    materialMap["bamboo"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_wall_r_2.name = "Right woven wall";
  if (endpoint_wall_r_2) {
    mesh_wall_r_2.position.copy(endpoint_wall_r_2.midpoint);
    mesh_wall_r_2.quaternion.copy(endpoint_wall_r_2.quaternion);
  }
  mesh_wall_r_2.castShadow = options.castShadow ?? true;
  mesh_wall_r_2.receiveShadow = options.receiveShadow ?? true;
  mesh_wall_r_2.userData.sculptComponent = {"id": "wall_r", "name": "Right woven wall", "level": "macro", "role": "body", "importance": 0.9, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "base", "attachment": null, "dimensions": {"width": 0.04, "height": 1.62, "depth": 1.88, "units": "m", "confidence": 0.8}, "transform": {"position": [0.96, 0.93, 0.0], "rotation": [-0.0, 0.0, -0.0], "scale": [0.04, 1.62, 1.88]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "wall_r", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "bamboo"}}, "material": "bamboo", "materialLayers": ["bamboo"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.005, "normalPattern": "woven canvas weave", "displacementPattern": "", "occlusionPattern": "fold occlusion", "edgeWearPattern": "frayed hem", "notes": "fabric surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(219, 166, 76, 1.0)", "secondaryAlbedo": "rgba(196, 141, 52, 1.0)", "materialClass": "fabric", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_wall_r_2.add(mesh_wall_r_2);
  meshes["wall_r"] = mesh_wall_r_2;
  colliders["wall_r"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["wall_r"] ??= [];
  destructionGroups["wall_r"].push(node_wall_r_2);

  const endpoint_gable_fill_0_3 = makeAttachmentEndpoint(null);
  const node_gable_fill_0_3 = new THREE.Group();
  node_gable_fill_0_3.name = "Sloped woven gable fill__pivot";
  node_gable_fill_0_3.scale.set(1, 1, 1);
  if (endpoint_gable_fill_0_3) {
    node_gable_fill_0_3.position.copy(endpoint_gable_fill_0_3.start);
    node_gable_fill_0_3.rotation.set(0.21655030497608932, 0.0, -0.0);
  } else {
    node_gable_fill_0_3.position.set(-0.96, 1.7399999999999998, 0.0);
    node_gable_fill_0_3.rotation.set(0.21655030497608932, 0.0, -0.0);
  }
  node_gable_fill_0_3.userData.sculptComponent = {"id": "gable_fill_0", "name": "Sloped woven gable fill", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "base", "attachment": null, "dimensions": {"width": 0.04, "height": 0.5, "depth": 1.88, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.96, 1.7399999999999998, 0.0], "rotation": [0.21655030497608932, 0.0, -0.0], "scale": [0.04, 0.5, 1.88]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "gable_fill_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "bamboo"}}, "material": "bamboo", "materialLayers": ["bamboo"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.005, "normalPattern": "woven canvas weave", "displacementPattern": "", "occlusionPattern": "fold occlusion", "edgeWearPattern": "frayed hem", "notes": "fabric surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(219, 166, 76, 1.0)", "secondaryAlbedo": "rgba(196, 141, 52, 1.0)", "materialClass": "fabric", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_gable_fill_0_3.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "gable_fill_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "bamboo"}};
  (nodes["base"] ?? root).add(node_gable_fill_0_3);
  nodes["gable_fill_0"] = node_gable_fill_0_3;
  const mesh_gable_fill_0_3Geometry = endpoint_gable_fill_0_3
    ? new THREE.CylinderGeometry(endpoint_gable_fill_0_3.endRadius, endpoint_gable_fill_0_3.baseRadius, endpoint_gable_fill_0_3.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_gable_fill_0_3) {
    mesh_gable_fill_0_3Geometry.scale(0.04, 0.5, 1.88);
  }
  const mesh_gable_fill_0_3 = new THREE.Mesh(
    mesh_gable_fill_0_3Geometry,
    materialMap["bamboo"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_gable_fill_0_3.name = "Sloped woven gable fill";
  if (endpoint_gable_fill_0_3) {
    mesh_gable_fill_0_3.position.copy(endpoint_gable_fill_0_3.midpoint);
    mesh_gable_fill_0_3.quaternion.copy(endpoint_gable_fill_0_3.quaternion);
  }
  mesh_gable_fill_0_3.castShadow = options.castShadow ?? true;
  mesh_gable_fill_0_3.receiveShadow = options.receiveShadow ?? true;
  mesh_gable_fill_0_3.userData.sculptComponent = {"id": "gable_fill_0", "name": "Sloped woven gable fill", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "base", "attachment": null, "dimensions": {"width": 0.04, "height": 0.5, "depth": 1.88, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.96, 1.7399999999999998, 0.0], "rotation": [0.21655030497608932, 0.0, -0.0], "scale": [0.04, 0.5, 1.88]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "gable_fill_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "bamboo"}}, "material": "bamboo", "materialLayers": ["bamboo"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.005, "normalPattern": "woven canvas weave", "displacementPattern": "", "occlusionPattern": "fold occlusion", "edgeWearPattern": "frayed hem", "notes": "fabric surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(219, 166, 76, 1.0)", "secondaryAlbedo": "rgba(196, 141, 52, 1.0)", "materialClass": "fabric", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_gable_fill_0_3.add(mesh_gable_fill_0_3);
  meshes["gable_fill_0"] = mesh_gable_fill_0_3;
  colliders["gable_fill_0"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["gable_fill_0"] ??= [];
  destructionGroups["gable_fill_0"].push(node_gable_fill_0_3);

  const endpoint_gable_fill_1_4 = makeAttachmentEndpoint(null);
  const node_gable_fill_1_4 = new THREE.Group();
  node_gable_fill_1_4.name = "Sloped woven gable fill__pivot";
  node_gable_fill_1_4.scale.set(1, 1, 1);
  if (endpoint_gable_fill_1_4) {
    node_gable_fill_1_4.position.copy(endpoint_gable_fill_1_4.start);
    node_gable_fill_1_4.rotation.set(0.21655030497608932, 0.0, -0.0);
  } else {
    node_gable_fill_1_4.position.set(0.96, 1.7399999999999998, 0.0);
    node_gable_fill_1_4.rotation.set(0.21655030497608932, 0.0, -0.0);
  }
  node_gable_fill_1_4.userData.sculptComponent = {"id": "gable_fill_1", "name": "Sloped woven gable fill", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "base", "attachment": null, "dimensions": {"width": 0.04, "height": 0.5, "depth": 1.88, "units": "m", "confidence": 0.8}, "transform": {"position": [0.96, 1.7399999999999998, 0.0], "rotation": [0.21655030497608932, 0.0, -0.0], "scale": [0.04, 0.5, 1.88]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "gable_fill_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "bamboo"}}, "material": "bamboo", "materialLayers": ["bamboo"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.005, "normalPattern": "woven canvas weave", "displacementPattern": "", "occlusionPattern": "fold occlusion", "edgeWearPattern": "frayed hem", "notes": "fabric surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(219, 166, 76, 1.0)", "secondaryAlbedo": "rgba(196, 141, 52, 1.0)", "materialClass": "fabric", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_gable_fill_1_4.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "gable_fill_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "bamboo"}};
  (nodes["base"] ?? root).add(node_gable_fill_1_4);
  nodes["gable_fill_1"] = node_gable_fill_1_4;
  const mesh_gable_fill_1_4Geometry = endpoint_gable_fill_1_4
    ? new THREE.CylinderGeometry(endpoint_gable_fill_1_4.endRadius, endpoint_gable_fill_1_4.baseRadius, endpoint_gable_fill_1_4.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_gable_fill_1_4) {
    mesh_gable_fill_1_4Geometry.scale(0.04, 0.5, 1.88);
  }
  const mesh_gable_fill_1_4 = new THREE.Mesh(
    mesh_gable_fill_1_4Geometry,
    materialMap["bamboo"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_gable_fill_1_4.name = "Sloped woven gable fill";
  if (endpoint_gable_fill_1_4) {
    mesh_gable_fill_1_4.position.copy(endpoint_gable_fill_1_4.midpoint);
    mesh_gable_fill_1_4.quaternion.copy(endpoint_gable_fill_1_4.quaternion);
  }
  mesh_gable_fill_1_4.castShadow = options.castShadow ?? true;
  mesh_gable_fill_1_4.receiveShadow = options.receiveShadow ?? true;
  mesh_gable_fill_1_4.userData.sculptComponent = {"id": "gable_fill_1", "name": "Sloped woven gable fill", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "base", "attachment": null, "dimensions": {"width": 0.04, "height": 0.5, "depth": 1.88, "units": "m", "confidence": 0.8}, "transform": {"position": [0.96, 1.7399999999999998, 0.0], "rotation": [0.21655030497608932, 0.0, -0.0], "scale": [0.04, 0.5, 1.88]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "gable_fill_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "bamboo"}}, "material": "bamboo", "materialLayers": ["bamboo"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.005, "normalPattern": "woven canvas weave", "displacementPattern": "", "occlusionPattern": "fold occlusion", "edgeWearPattern": "frayed hem", "notes": "fabric surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(219, 166, 76, 1.0)", "secondaryAlbedo": "rgba(196, 141, 52, 1.0)", "materialClass": "fabric", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_gable_fill_1_4.add(mesh_gable_fill_1_4);
  meshes["gable_fill_1"] = mesh_gable_fill_1_4;
  colliders["gable_fill_1"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["gable_fill_1"] ??= [];
  destructionGroups["gable_fill_1"].push(node_gable_fill_1_4);

  const endpoint_wall_back_5 = makeAttachmentEndpoint(null);
  const node_wall_back_5 = new THREE.Group();
  node_wall_back_5.name = "Back woven wall__pivot";
  node_wall_back_5.scale.set(1, 1, 1);
  if (endpoint_wall_back_5) {
    node_wall_back_5.position.copy(endpoint_wall_back_5.start);
    node_wall_back_5.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_wall_back_5.position.set(0.0, 1.08, -0.96);
    node_wall_back_5.rotation.set(-0.0, 0.0, -0.0);
  }
  node_wall_back_5.userData.sculptComponent = {"id": "wall_back", "name": "Back woven wall", "level": "macro", "role": "body", "importance": 0.8, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "base", "attachment": null, "dimensions": {"width": 1.88, "height": 1.9, "depth": 0.04, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, 1.08, -0.96], "rotation": [-0.0, 0.0, -0.0], "scale": [1.88, 1.9, 0.04]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "wall_back", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "bamboo"}}, "material": "bamboo", "materialLayers": ["bamboo"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.005, "normalPattern": "woven canvas weave", "displacementPattern": "", "occlusionPattern": "fold occlusion", "edgeWearPattern": "frayed hem", "notes": "fabric surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(219, 166, 76, 1.0)", "secondaryAlbedo": "rgba(196, 141, 52, 1.0)", "materialClass": "fabric", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_wall_back_5.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "wall_back", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "bamboo"}};
  (nodes["base"] ?? root).add(node_wall_back_5);
  nodes["wall_back"] = node_wall_back_5;
  const mesh_wall_back_5Geometry = endpoint_wall_back_5
    ? new THREE.CylinderGeometry(endpoint_wall_back_5.endRadius, endpoint_wall_back_5.baseRadius, endpoint_wall_back_5.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_wall_back_5) {
    mesh_wall_back_5Geometry.scale(1.88, 1.9, 0.04);
  }
  const mesh_wall_back_5 = new THREE.Mesh(
    mesh_wall_back_5Geometry,
    materialMap["bamboo"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_wall_back_5.name = "Back woven wall";
  if (endpoint_wall_back_5) {
    mesh_wall_back_5.position.copy(endpoint_wall_back_5.midpoint);
    mesh_wall_back_5.quaternion.copy(endpoint_wall_back_5.quaternion);
  }
  mesh_wall_back_5.castShadow = options.castShadow ?? true;
  mesh_wall_back_5.receiveShadow = options.receiveShadow ?? true;
  mesh_wall_back_5.userData.sculptComponent = {"id": "wall_back", "name": "Back woven wall", "level": "macro", "role": "body", "importance": 0.8, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "base", "attachment": null, "dimensions": {"width": 1.88, "height": 1.9, "depth": 0.04, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, 1.08, -0.96], "rotation": [-0.0, 0.0, -0.0], "scale": [1.88, 1.9, 0.04]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "wall_back", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "bamboo"}}, "material": "bamboo", "materialLayers": ["bamboo"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.005, "normalPattern": "woven canvas weave", "displacementPattern": "", "occlusionPattern": "fold occlusion", "edgeWearPattern": "frayed hem", "notes": "fabric surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(219, 166, 76, 1.0)", "secondaryAlbedo": "rgba(196, 141, 52, 1.0)", "materialClass": "fabric", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_wall_back_5.add(mesh_wall_back_5);
  meshes["wall_back"] = mesh_wall_back_5;
  colliders["wall_back"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["wall_back"] ??= [];
  destructionGroups["wall_back"].push(node_wall_back_5);

  const endpoint_roof_6 = makeAttachmentEndpoint(null);
  const node_roof_6 = new THREE.Group();
  node_roof_6.name = "Pent terracotta roof__pivot";
  node_roof_6.scale.set(1, 1, 1);
  if (endpoint_roof_6) {
    node_roof_6.position.copy(endpoint_roof_6.start);
    node_roof_6.rotation.set(0.21655030497608932, 0.0, -0.0);
  } else {
    node_roof_6.position.set(0.0, 1.9099999999999997, 0.050000000000000044);
    node_roof_6.rotation.set(0.21655030497608932, 0.0, -0.0);
  }
  node_roof_6.userData.sculptComponent = {"id": "roof", "name": "Pent terracotta roof", "level": "macro", "role": "body", "importance": 0.95, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "base", "attachment": null, "dimensions": {"width": 2.2800000000000002, "height": 0.06, "depth": 2.3, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, 1.9099999999999997, 0.050000000000000044], "rotation": [0.21655030497608932, 0.0, -0.0], "scale": [2.2800000000000002, 0.06, 2.3]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "roof", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "tile"}}, "material": "tile", "materialLayers": ["tile"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "barrel-tiles", "kind": "ridge", "description": "rows of barrel tiles running front-to-back"}], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.01, "normalPattern": "glazed tile with grout grooves", "displacementPattern": "", "occlusionPattern": "grout-line occlusion", "edgeWearPattern": "worn tile edges", "notes": "ceramic surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(212, 106, 58, 1.0)", "secondaryAlbedo": "rgba(180, 83, 44, 1.0)", "materialClass": "ceramic", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}, "uvContract": {"status": "unwrapped", "strategy": "generated procedural coordinates", "materialId": "tile"}, "materialRegions": [{"regionId": "tile", "materialId": "tile", "profileId": "ceramic.glazed", "crop": {"path": "D:\\Project\\game\\avorialife\\tools\\img2threejs\\tam\\/lab-i2t/tam/material-evidence/05-tile.png", "bbox": {"x": 300, "y": 55, "width": 150, "height": 40}, "sourceWidth": 768, "sourceHeight": 512, "loaderWarnings": [], "coverage": 0.0153}}]};
  node_roof_6.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "roof", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "tile"}};
  (nodes["base"] ?? root).add(node_roof_6);
  nodes["roof"] = node_roof_6;
  const mesh_roof_6Geometry = endpoint_roof_6
    ? new THREE.CylinderGeometry(endpoint_roof_6.endRadius, endpoint_roof_6.baseRadius, endpoint_roof_6.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_roof_6) {
    mesh_roof_6Geometry.scale(2.2800000000000002, 0.06, 2.3);
  }
  const mesh_roof_6 = new THREE.Mesh(
    mesh_roof_6Geometry,
    materialMap["tile"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_roof_6.name = "Pent terracotta roof";
  if (endpoint_roof_6) {
    mesh_roof_6.position.copy(endpoint_roof_6.midpoint);
    mesh_roof_6.quaternion.copy(endpoint_roof_6.quaternion);
  }
  mesh_roof_6.castShadow = options.castShadow ?? true;
  mesh_roof_6.receiveShadow = options.receiveShadow ?? true;
  mesh_roof_6.userData.sculptComponent = {"id": "roof", "name": "Pent terracotta roof", "level": "macro", "role": "body", "importance": 0.95, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "base", "attachment": null, "dimensions": {"width": 2.2800000000000002, "height": 0.06, "depth": 2.3, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, 1.9099999999999997, 0.050000000000000044], "rotation": [0.21655030497608932, 0.0, -0.0], "scale": [2.2800000000000002, 0.06, 2.3]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "roof", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "tile"}}, "material": "tile", "materialLayers": ["tile"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "barrel-tiles", "kind": "ridge", "description": "rows of barrel tiles running front-to-back"}], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.01, "normalPattern": "glazed tile with grout grooves", "displacementPattern": "", "occlusionPattern": "grout-line occlusion", "edgeWearPattern": "worn tile edges", "notes": "ceramic surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(212, 106, 58, 1.0)", "secondaryAlbedo": "rgba(180, 83, 44, 1.0)", "materialClass": "ceramic", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}, "uvContract": {"status": "unwrapped", "strategy": "generated procedural coordinates", "materialId": "tile"}, "materialRegions": [{"regionId": "tile", "materialId": "tile", "profileId": "ceramic.glazed", "crop": {"path": "D:\\Project\\game\\avorialife\\tools\\img2threejs\\tam\\/lab-i2t/tam/material-evidence/05-tile.png", "bbox": {"x": 300, "y": 55, "width": 150, "height": 40}, "sourceWidth": 768, "sourceHeight": 512, "loaderWarnings": [], "coverage": 0.0153}}]};
  node_roof_6.add(mesh_roof_6);
  meshes["roof"] = mesh_roof_6;
  colliders["roof"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["roof"] ??= [];
  destructionGroups["roof"].push(node_roof_6);

  const endpoint_door_7 = makeAttachmentEndpoint(null);
  const node_door_7 = new THREE.Group();
  node_door_7.name = "Open plank door__pivot";
  node_door_7.scale.set(1, 1, 1);
  if (endpoint_door_7) {
    node_door_7.position.copy(endpoint_door_7.start);
    node_door_7.rotation.set(-0.0, -0.45, -0.0);
  } else {
    node_door_7.position.set(0.73, 0.88, 1.16);
    node_door_7.rotation.set(-0.0, -0.45, -0.0);
  }
  node_door_7.userData.sculptComponent = {"id": "door", "name": "Open plank door", "level": "macro", "role": "body", "importance": 0.85, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "base", "attachment": null, "dimensions": {"width": 0.56, "height": 1.5, "depth": 0.05, "units": "m", "confidence": 0.8}, "transform": {"position": [0.73, 0.88, 1.16], "rotation": [-0.0, -0.45, -0.0], "scale": [0.56, 1.5, 0.05]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "door", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wood"}}, "material": "wood", "materialLayers": ["wood"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "door-planks", "kind": "groove", "description": "4 vertical planks"}], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(184, 116, 47, 1.0)", "secondaryAlbedo": "rgba(156, 95, 36, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_door_7.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "door", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wood"}};
  (nodes["base"] ?? root).add(node_door_7);
  nodes["door"] = node_door_7;
  const mesh_door_7Geometry = endpoint_door_7
    ? new THREE.CylinderGeometry(endpoint_door_7.endRadius, endpoint_door_7.baseRadius, endpoint_door_7.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_door_7) {
    mesh_door_7Geometry.scale(0.56, 1.5, 0.05);
  }
  const mesh_door_7 = new THREE.Mesh(
    mesh_door_7Geometry,
    materialMap["wood"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_door_7.name = "Open plank door";
  if (endpoint_door_7) {
    mesh_door_7.position.copy(endpoint_door_7.midpoint);
    mesh_door_7.quaternion.copy(endpoint_door_7.quaternion);
  }
  mesh_door_7.castShadow = options.castShadow ?? true;
  mesh_door_7.receiveShadow = options.receiveShadow ?? true;
  mesh_door_7.userData.sculptComponent = {"id": "door", "name": "Open plank door", "level": "macro", "role": "body", "importance": 0.85, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "base", "attachment": null, "dimensions": {"width": 0.56, "height": 1.5, "depth": 0.05, "units": "m", "confidence": 0.8}, "transform": {"position": [0.73, 0.88, 1.16], "rotation": [-0.0, -0.45, -0.0], "scale": [0.56, 1.5, 0.05]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "door", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wood"}}, "material": "wood", "materialLayers": ["wood"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "door-planks", "kind": "groove", "description": "4 vertical planks"}], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(184, 116, 47, 1.0)", "secondaryAlbedo": "rgba(156, 95, 36, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_door_7.add(mesh_door_7);
  meshes["door"] = mesh_door_7;
  colliders["door"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["door"] ??= [];
  destructionGroups["door"].push(node_door_7);

  const endpoint_post_0_8 = makeAttachmentEndpoint(null);
  const node_post_0_8 = new THREE.Group();
  node_post_0_8.name = "Corner timber post__pivot";
  node_post_0_8.scale.set(1, 1, 1);
  if (endpoint_post_0_8) {
    node_post_0_8.position.copy(endpoint_post_0_8.start);
    node_post_0_8.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_post_0_8.position.set(-0.94, 0.88, 0.94);
    node_post_0_8.rotation.set(-0.0, 0.0, -0.0);
  }
  node_post_0_8.userData.sculptComponent = {"id": "post_0", "name": "Corner timber post", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "base", "attachment": null, "dimensions": {"width": 0.12, "height": 1.52, "depth": 0.12, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.94, 0.88, 0.94], "rotation": [-0.0, 0.0, -0.0], "scale": [0.12, 1.52, 0.12]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "post_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wood"}}, "material": "wood", "materialLayers": ["wood"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(184, 116, 47, 1.0)", "secondaryAlbedo": "rgba(156, 95, 36, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}, "uvContract": {"status": "unwrapped", "strategy": "generated procedural coordinates", "materialId": "wood"}, "materialRegions": [{"regionId": "wood", "materialId": "wood", "profileId": "wood.varnished", "crop": {"path": "D:\\Project\\game\\avorialife\\tools\\img2threejs\\tam\\/lab-i2t/tam/material-evidence/02-wood.png", "bbox": {"x": 218, "y": 200, "width": 18, "height": 150}, "sourceWidth": 768, "sourceHeight": 512, "loaderWarnings": [], "coverage": 0.0069}}]};
  node_post_0_8.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "post_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wood"}};
  (nodes["base"] ?? root).add(node_post_0_8);
  nodes["post_0"] = node_post_0_8;
  const mesh_post_0_8Geometry = endpoint_post_0_8
    ? new THREE.CylinderGeometry(endpoint_post_0_8.endRadius, endpoint_post_0_8.baseRadius, endpoint_post_0_8.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_post_0_8) {
    mesh_post_0_8Geometry.scale(0.12, 1.52, 0.12);
  }
  const mesh_post_0_8 = new THREE.Mesh(
    mesh_post_0_8Geometry,
    materialMap["wood"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_post_0_8.name = "Corner timber post";
  if (endpoint_post_0_8) {
    mesh_post_0_8.position.copy(endpoint_post_0_8.midpoint);
    mesh_post_0_8.quaternion.copy(endpoint_post_0_8.quaternion);
  }
  mesh_post_0_8.castShadow = options.castShadow ?? true;
  mesh_post_0_8.receiveShadow = options.receiveShadow ?? true;
  mesh_post_0_8.userData.sculptComponent = {"id": "post_0", "name": "Corner timber post", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "base", "attachment": null, "dimensions": {"width": 0.12, "height": 1.52, "depth": 0.12, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.94, 0.88, 0.94], "rotation": [-0.0, 0.0, -0.0], "scale": [0.12, 1.52, 0.12]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "post_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wood"}}, "material": "wood", "materialLayers": ["wood"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(184, 116, 47, 1.0)", "secondaryAlbedo": "rgba(156, 95, 36, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}, "uvContract": {"status": "unwrapped", "strategy": "generated procedural coordinates", "materialId": "wood"}, "materialRegions": [{"regionId": "wood", "materialId": "wood", "profileId": "wood.varnished", "crop": {"path": "D:\\Project\\game\\avorialife\\tools\\img2threejs\\tam\\/lab-i2t/tam/material-evidence/02-wood.png", "bbox": {"x": 218, "y": 200, "width": 18, "height": 150}, "sourceWidth": 768, "sourceHeight": 512, "loaderWarnings": [], "coverage": 0.0069}}]};
  node_post_0_8.add(mesh_post_0_8);
  meshes["post_0"] = mesh_post_0_8;
  colliders["post_0"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["post_0"] ??= [];
  destructionGroups["post_0"].push(node_post_0_8);

  const endpoint_post_1_9 = makeAttachmentEndpoint(null);
  const node_post_1_9 = new THREE.Group();
  node_post_1_9.name = "Corner timber post__pivot";
  node_post_1_9.scale.set(1, 1, 1);
  if (endpoint_post_1_9) {
    node_post_1_9.position.copy(endpoint_post_1_9.start);
    node_post_1_9.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_post_1_9.position.set(0.94, 0.88, 0.94);
    node_post_1_9.rotation.set(-0.0, 0.0, -0.0);
  }
  node_post_1_9.userData.sculptComponent = {"id": "post_1", "name": "Corner timber post", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "base", "attachment": null, "dimensions": {"width": 0.12, "height": 1.52, "depth": 0.12, "units": "m", "confidence": 0.8}, "transform": {"position": [0.94, 0.88, 0.94], "rotation": [-0.0, 0.0, -0.0], "scale": [0.12, 1.52, 0.12]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "post_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wood"}}, "material": "wood", "materialLayers": ["wood"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(184, 116, 47, 1.0)", "secondaryAlbedo": "rgba(156, 95, 36, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_post_1_9.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "post_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wood"}};
  (nodes["base"] ?? root).add(node_post_1_9);
  nodes["post_1"] = node_post_1_9;
  const mesh_post_1_9Geometry = endpoint_post_1_9
    ? new THREE.CylinderGeometry(endpoint_post_1_9.endRadius, endpoint_post_1_9.baseRadius, endpoint_post_1_9.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_post_1_9) {
    mesh_post_1_9Geometry.scale(0.12, 1.52, 0.12);
  }
  const mesh_post_1_9 = new THREE.Mesh(
    mesh_post_1_9Geometry,
    materialMap["wood"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_post_1_9.name = "Corner timber post";
  if (endpoint_post_1_9) {
    mesh_post_1_9.position.copy(endpoint_post_1_9.midpoint);
    mesh_post_1_9.quaternion.copy(endpoint_post_1_9.quaternion);
  }
  mesh_post_1_9.castShadow = options.castShadow ?? true;
  mesh_post_1_9.receiveShadow = options.receiveShadow ?? true;
  mesh_post_1_9.userData.sculptComponent = {"id": "post_1", "name": "Corner timber post", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "base", "attachment": null, "dimensions": {"width": 0.12, "height": 1.52, "depth": 0.12, "units": "m", "confidence": 0.8}, "transform": {"position": [0.94, 0.88, 0.94], "rotation": [-0.0, 0.0, -0.0], "scale": [0.12, 1.52, 0.12]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "post_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wood"}}, "material": "wood", "materialLayers": ["wood"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(184, 116, 47, 1.0)", "secondaryAlbedo": "rgba(156, 95, 36, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_post_1_9.add(mesh_post_1_9);
  meshes["post_1"] = mesh_post_1_9;
  colliders["post_1"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["post_1"] ??= [];
  destructionGroups["post_1"].push(node_post_1_9);

  const endpoint_post_2_10 = makeAttachmentEndpoint(null);
  const node_post_2_10 = new THREE.Group();
  node_post_2_10.name = "Corner timber post__pivot";
  node_post_2_10.scale.set(1, 1, 1);
  if (endpoint_post_2_10) {
    node_post_2_10.position.copy(endpoint_post_2_10.start);
    node_post_2_10.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_post_2_10.position.set(-0.94, 1.1, -0.94);
    node_post_2_10.rotation.set(-0.0, 0.0, -0.0);
  }
  node_post_2_10.userData.sculptComponent = {"id": "post_2", "name": "Corner timber post", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "base", "attachment": null, "dimensions": {"width": 0.12, "height": 1.9600000000000002, "depth": 0.12, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.94, 1.1, -0.94], "rotation": [-0.0, 0.0, -0.0], "scale": [0.12, 1.9600000000000002, 0.12]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "post_2", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wood"}}, "material": "wood", "materialLayers": ["wood"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(184, 116, 47, 1.0)", "secondaryAlbedo": "rgba(156, 95, 36, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_post_2_10.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "post_2", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wood"}};
  (nodes["base"] ?? root).add(node_post_2_10);
  nodes["post_2"] = node_post_2_10;
  const mesh_post_2_10Geometry = endpoint_post_2_10
    ? new THREE.CylinderGeometry(endpoint_post_2_10.endRadius, endpoint_post_2_10.baseRadius, endpoint_post_2_10.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_post_2_10) {
    mesh_post_2_10Geometry.scale(0.12, 1.9600000000000002, 0.12);
  }
  const mesh_post_2_10 = new THREE.Mesh(
    mesh_post_2_10Geometry,
    materialMap["wood"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_post_2_10.name = "Corner timber post";
  if (endpoint_post_2_10) {
    mesh_post_2_10.position.copy(endpoint_post_2_10.midpoint);
    mesh_post_2_10.quaternion.copy(endpoint_post_2_10.quaternion);
  }
  mesh_post_2_10.castShadow = options.castShadow ?? true;
  mesh_post_2_10.receiveShadow = options.receiveShadow ?? true;
  mesh_post_2_10.userData.sculptComponent = {"id": "post_2", "name": "Corner timber post", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "base", "attachment": null, "dimensions": {"width": 0.12, "height": 1.9600000000000002, "depth": 0.12, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.94, 1.1, -0.94], "rotation": [-0.0, 0.0, -0.0], "scale": [0.12, 1.9600000000000002, 0.12]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "post_2", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wood"}}, "material": "wood", "materialLayers": ["wood"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(184, 116, 47, 1.0)", "secondaryAlbedo": "rgba(156, 95, 36, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_post_2_10.add(mesh_post_2_10);
  meshes["post_2"] = mesh_post_2_10;
  colliders["post_2"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["post_2"] ??= [];
  destructionGroups["post_2"].push(node_post_2_10);

  const endpoint_post_3_11 = makeAttachmentEndpoint(null);
  const node_post_3_11 = new THREE.Group();
  node_post_3_11.name = "Corner timber post__pivot";
  node_post_3_11.scale.set(1, 1, 1);
  if (endpoint_post_3_11) {
    node_post_3_11.position.copy(endpoint_post_3_11.start);
    node_post_3_11.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_post_3_11.position.set(0.94, 1.1, -0.94);
    node_post_3_11.rotation.set(-0.0, 0.0, -0.0);
  }
  node_post_3_11.userData.sculptComponent = {"id": "post_3", "name": "Corner timber post", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "base", "attachment": null, "dimensions": {"width": 0.12, "height": 1.9600000000000002, "depth": 0.12, "units": "m", "confidence": 0.8}, "transform": {"position": [0.94, 1.1, -0.94], "rotation": [-0.0, 0.0, -0.0], "scale": [0.12, 1.9600000000000002, 0.12]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "post_3", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wood"}}, "material": "wood", "materialLayers": ["wood"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(184, 116, 47, 1.0)", "secondaryAlbedo": "rgba(156, 95, 36, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_post_3_11.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "post_3", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wood"}};
  (nodes["base"] ?? root).add(node_post_3_11);
  nodes["post_3"] = node_post_3_11;
  const mesh_post_3_11Geometry = endpoint_post_3_11
    ? new THREE.CylinderGeometry(endpoint_post_3_11.endRadius, endpoint_post_3_11.baseRadius, endpoint_post_3_11.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_post_3_11) {
    mesh_post_3_11Geometry.scale(0.12, 1.9600000000000002, 0.12);
  }
  const mesh_post_3_11 = new THREE.Mesh(
    mesh_post_3_11Geometry,
    materialMap["wood"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_post_3_11.name = "Corner timber post";
  if (endpoint_post_3_11) {
    mesh_post_3_11.position.copy(endpoint_post_3_11.midpoint);
    mesh_post_3_11.quaternion.copy(endpoint_post_3_11.quaternion);
  }
  mesh_post_3_11.castShadow = options.castShadow ?? true;
  mesh_post_3_11.receiveShadow = options.receiveShadow ?? true;
  mesh_post_3_11.userData.sculptComponent = {"id": "post_3", "name": "Corner timber post", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "base", "attachment": null, "dimensions": {"width": 0.12, "height": 1.9600000000000002, "depth": 0.12, "units": "m", "confidence": 0.8}, "transform": {"position": [0.94, 1.1, -0.94], "rotation": [-0.0, 0.0, -0.0], "scale": [0.12, 1.9600000000000002, 0.12]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "post_3", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wood"}}, "material": "wood", "materialLayers": ["wood"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(184, 116, 47, 1.0)", "secondaryAlbedo": "rgba(156, 95, 36, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_post_3_11.add(mesh_post_3_11);
  meshes["post_3"] = mesh_post_3_11;
  colliders["post_3"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["post_3"] ??= [];
  destructionGroups["post_3"].push(node_post_3_11);

  const endpoint_front_panel_12 = makeAttachmentEndpoint(null);
  const node_front_panel_12 = new THREE.Group();
  node_front_panel_12.name = "Front woven panel (left of door)__pivot";
  node_front_panel_12.scale.set(1, 1, 1);
  if (endpoint_front_panel_12) {
    node_front_panel_12.position.copy(endpoint_front_panel_12.start);
    node_front_panel_12.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_front_panel_12.position.set(-0.72, 0.84, 0.96);
    node_front_panel_12.rotation.set(-0.0, 0.0, -0.0);
  }
  node_front_panel_12.userData.sculptComponent = {"id": "front_panel", "name": "Front woven panel (left of door)", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "base", "attachment": null, "dimensions": {"width": 0.42, "height": 1.36, "depth": 0.04, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.72, 0.84, 0.96], "rotation": [-0.0, 0.0, -0.0], "scale": [0.42, 1.36, 0.04]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "front_panel", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "bamboo"}}, "material": "bamboo", "materialLayers": ["bamboo"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.005, "normalPattern": "woven canvas weave", "displacementPattern": "", "occlusionPattern": "fold occlusion", "edgeWearPattern": "frayed hem", "notes": "fabric surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(219, 166, 76, 1.0)", "secondaryAlbedo": "rgba(196, 141, 52, 1.0)", "materialClass": "fabric", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_front_panel_12.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "front_panel", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "bamboo"}};
  (nodes["base"] ?? root).add(node_front_panel_12);
  nodes["front_panel"] = node_front_panel_12;
  const mesh_front_panel_12Geometry = endpoint_front_panel_12
    ? new THREE.CylinderGeometry(endpoint_front_panel_12.endRadius, endpoint_front_panel_12.baseRadius, endpoint_front_panel_12.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_front_panel_12) {
    mesh_front_panel_12Geometry.scale(0.42, 1.36, 0.04);
  }
  const mesh_front_panel_12 = new THREE.Mesh(
    mesh_front_panel_12Geometry,
    materialMap["bamboo"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_front_panel_12.name = "Front woven panel (left of door)";
  if (endpoint_front_panel_12) {
    mesh_front_panel_12.position.copy(endpoint_front_panel_12.midpoint);
    mesh_front_panel_12.quaternion.copy(endpoint_front_panel_12.quaternion);
  }
  mesh_front_panel_12.castShadow = options.castShadow ?? true;
  mesh_front_panel_12.receiveShadow = options.receiveShadow ?? true;
  mesh_front_panel_12.userData.sculptComponent = {"id": "front_panel", "name": "Front woven panel (left of door)", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "base", "attachment": null, "dimensions": {"width": 0.42, "height": 1.36, "depth": 0.04, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.72, 0.84, 0.96], "rotation": [-0.0, 0.0, -0.0], "scale": [0.42, 1.36, 0.04]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "front_panel", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "bamboo"}}, "material": "bamboo", "materialLayers": ["bamboo"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.005, "normalPattern": "woven canvas weave", "displacementPattern": "", "occlusionPattern": "fold occlusion", "edgeWearPattern": "frayed hem", "notes": "fabric surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(219, 166, 76, 1.0)", "secondaryAlbedo": "rgba(196, 141, 52, 1.0)", "materialClass": "fabric", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_front_panel_12.add(mesh_front_panel_12);
  meshes["front_panel"] = mesh_front_panel_12;
  colliders["front_panel"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["front_panel"] ??= [];
  destructionGroups["front_panel"].push(node_front_panel_12);

  const endpoint_door_post_13 = makeAttachmentEndpoint(null);
  const node_door_post_13 = new THREE.Group();
  node_door_post_13.name = "Door-side post__pivot";
  node_door_post_13.scale.set(1, 1, 1);
  if (endpoint_door_post_13) {
    node_door_post_13.position.copy(endpoint_door_post_13.start);
    node_door_post_13.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_door_post_13.position.set(-0.48, 0.84, 0.96);
    node_door_post_13.rotation.set(-0.0, 0.0, -0.0);
  }
  node_door_post_13.userData.sculptComponent = {"id": "door_post", "name": "Door-side post", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "base", "attachment": null, "dimensions": {"width": 0.09, "height": 1.36, "depth": 0.1, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.48, 0.84, 0.96], "rotation": [-0.0, 0.0, -0.0], "scale": [0.09, 1.36, 0.1]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "door_post", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wood"}}, "material": "wood", "materialLayers": ["wood"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(184, 116, 47, 1.0)", "secondaryAlbedo": "rgba(156, 95, 36, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_door_post_13.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "door_post", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wood"}};
  (nodes["base"] ?? root).add(node_door_post_13);
  nodes["door_post"] = node_door_post_13;
  const mesh_door_post_13Geometry = endpoint_door_post_13
    ? new THREE.CylinderGeometry(endpoint_door_post_13.endRadius, endpoint_door_post_13.baseRadius, endpoint_door_post_13.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_door_post_13) {
    mesh_door_post_13Geometry.scale(0.09, 1.36, 0.1);
  }
  const mesh_door_post_13 = new THREE.Mesh(
    mesh_door_post_13Geometry,
    materialMap["wood"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_door_post_13.name = "Door-side post";
  if (endpoint_door_post_13) {
    mesh_door_post_13.position.copy(endpoint_door_post_13.midpoint);
    mesh_door_post_13.quaternion.copy(endpoint_door_post_13.quaternion);
  }
  mesh_door_post_13.castShadow = options.castShadow ?? true;
  mesh_door_post_13.receiveShadow = options.receiveShadow ?? true;
  mesh_door_post_13.userData.sculptComponent = {"id": "door_post", "name": "Door-side post", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "base", "attachment": null, "dimensions": {"width": 0.09, "height": 1.36, "depth": 0.1, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.48, 0.84, 0.96], "rotation": [-0.0, 0.0, -0.0], "scale": [0.09, 1.36, 0.1]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "door_post", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wood"}}, "material": "wood", "materialLayers": ["wood"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(184, 116, 47, 1.0)", "secondaryAlbedo": "rgba(156, 95, 36, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_door_post_13.add(mesh_door_post_13);
  meshes["door_post"] = mesh_door_post_13;
  colliders["door_post"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["door_post"] ??= [];
  destructionGroups["door_post"].push(node_door_post_13);

  const endpoint_lintel_14 = makeAttachmentEndpoint(null);
  const node_lintel_14 = new THREE.Group();
  node_lintel_14.name = "Front lintel beam__pivot";
  node_lintel_14.scale.set(1, 1, 1);
  if (endpoint_lintel_14) {
    node_lintel_14.position.copy(endpoint_lintel_14.start);
    node_lintel_14.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_lintel_14.position.set(0.0, 1.54, 0.96);
    node_lintel_14.rotation.set(-0.0, 0.0, -0.0);
  }
  node_lintel_14.userData.sculptComponent = {"id": "lintel", "name": "Front lintel beam", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "base", "attachment": null, "dimensions": {"width": 2.0, "height": 0.12, "depth": 0.12, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, 1.54, 0.96], "rotation": [-0.0, 0.0, -0.0], "scale": [2.0, 0.12, 0.12]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "lintel", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wood"}}, "material": "wood", "materialLayers": ["wood"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(184, 116, 47, 1.0)", "secondaryAlbedo": "rgba(156, 95, 36, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_lintel_14.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "lintel", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wood"}};
  (nodes["base"] ?? root).add(node_lintel_14);
  nodes["lintel"] = node_lintel_14;
  const mesh_lintel_14Geometry = endpoint_lintel_14
    ? new THREE.CylinderGeometry(endpoint_lintel_14.endRadius, endpoint_lintel_14.baseRadius, endpoint_lintel_14.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_lintel_14) {
    mesh_lintel_14Geometry.scale(2.0, 0.12, 0.12);
  }
  const mesh_lintel_14 = new THREE.Mesh(
    mesh_lintel_14Geometry,
    materialMap["wood"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_lintel_14.name = "Front lintel beam";
  if (endpoint_lintel_14) {
    mesh_lintel_14.position.copy(endpoint_lintel_14.midpoint);
    mesh_lintel_14.quaternion.copy(endpoint_lintel_14.quaternion);
  }
  mesh_lintel_14.castShadow = options.castShadow ?? true;
  mesh_lintel_14.receiveShadow = options.receiveShadow ?? true;
  mesh_lintel_14.userData.sculptComponent = {"id": "lintel", "name": "Front lintel beam", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "base", "attachment": null, "dimensions": {"width": 2.0, "height": 0.12, "depth": 0.12, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, 1.54, 0.96], "rotation": [-0.0, 0.0, -0.0], "scale": [2.0, 0.12, 0.12]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "lintel", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wood"}}, "material": "wood", "materialLayers": ["wood"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(184, 116, 47, 1.0)", "secondaryAlbedo": "rgba(156, 95, 36, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_lintel_14.add(mesh_lintel_14);
  meshes["lintel"] = mesh_lintel_14;
  colliders["lintel"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["lintel"] ??= [];
  destructionGroups["lintel"].push(node_lintel_14);

  const endpoint_top_rail_15 = makeAttachmentEndpoint(null);
  const node_top_rail_15 = new THREE.Group();
  node_top_rail_15.name = "Upper front rail__pivot";
  node_top_rail_15.scale.set(1, 1, 1);
  if (endpoint_top_rail_15) {
    node_top_rail_15.position.copy(endpoint_top_rail_15.start);
    node_top_rail_15.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_top_rail_15.position.set(0.0, 1.35, 0.98);
    node_top_rail_15.rotation.set(-0.0, 0.0, -0.0);
  }
  node_top_rail_15.userData.sculptComponent = {"id": "top_rail", "name": "Upper front rail", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "base", "attachment": null, "dimensions": {"width": 1.8, "height": 0.06, "depth": 0.06, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, 1.35, 0.98], "rotation": [-0.0, 0.0, -0.0], "scale": [1.8, 0.06, 0.06]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "top_rail", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wood_dark"}}, "material": "wood_dark", "materialLayers": ["wood_dark"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(138, 82, 37, 1.0)", "secondaryAlbedo": "rgba(138, 82, 37, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_top_rail_15.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "top_rail", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wood_dark"}};
  (nodes["base"] ?? root).add(node_top_rail_15);
  nodes["top_rail"] = node_top_rail_15;
  const mesh_top_rail_15Geometry = endpoint_top_rail_15
    ? new THREE.CylinderGeometry(endpoint_top_rail_15.endRadius, endpoint_top_rail_15.baseRadius, endpoint_top_rail_15.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_top_rail_15) {
    mesh_top_rail_15Geometry.scale(1.8, 0.06, 0.06);
  }
  const mesh_top_rail_15 = new THREE.Mesh(
    mesh_top_rail_15Geometry,
    materialMap["wood_dark"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_top_rail_15.name = "Upper front rail";
  if (endpoint_top_rail_15) {
    mesh_top_rail_15.position.copy(endpoint_top_rail_15.midpoint);
    mesh_top_rail_15.quaternion.copy(endpoint_top_rail_15.quaternion);
  }
  mesh_top_rail_15.castShadow = options.castShadow ?? true;
  mesh_top_rail_15.receiveShadow = options.receiveShadow ?? true;
  mesh_top_rail_15.userData.sculptComponent = {"id": "top_rail", "name": "Upper front rail", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "base", "attachment": null, "dimensions": {"width": 1.8, "height": 0.06, "depth": 0.06, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, 1.35, 0.98], "rotation": [-0.0, 0.0, -0.0], "scale": [1.8, 0.06, 0.06]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "top_rail", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wood_dark"}}, "material": "wood_dark", "materialLayers": ["wood_dark"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(138, 82, 37, 1.0)", "secondaryAlbedo": "rgba(138, 82, 37, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_top_rail_15.add(mesh_top_rail_15);
  meshes["top_rail"] = mesh_top_rail_15;
  colliders["top_rail"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["top_rail"] ??= [];
  destructionGroups["top_rail"].push(node_top_rail_15);

  const endpoint_floor_in_16 = makeAttachmentEndpoint(null);
  const node_floor_in_16 = new THREE.Group();
  node_floor_in_16.name = "Stone floor slabs__pivot";
  node_floor_in_16.scale.set(1, 1, 1);
  if (endpoint_floor_in_16) {
    node_floor_in_16.position.copy(endpoint_floor_in_16.start);
    node_floor_in_16.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_floor_in_16.position.set(0.0, 0.13, 0.0);
    node_floor_in_16.rotation.set(-0.0, 0.0, -0.0);
  }
  node_floor_in_16.userData.sculptComponent = {"id": "floor_in", "name": "Stone floor slabs", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "base", "attachment": null, "dimensions": {"width": 1.8, "height": 0.02, "depth": 1.8, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, 0.13, 0.0], "rotation": [-0.0, 0.0, -0.0], "scale": [1.8, 0.02, 1.8]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "floor_in", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "floor"}}, "material": "floor", "materialLayers": ["floor"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(163, 150, 138, 1.0)", "secondaryAlbedo": "rgba(163, 150, 138, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}, "uvContract": {"status": "unwrapped", "strategy": "generated procedural coordinates", "materialId": "floor"}, "materialRegions": [{"regionId": "floor", "materialId": "floor", "profileId": "stone.natural", "crop": {"path": "D:\\Project\\game\\avorialife\\tools\\img2threejs\\tam\\/lab-i2t/tam/material-evidence/06-floor.png", "bbox": {"x": 400, "y": 410, "width": 25, "height": 12}, "sourceWidth": 768, "sourceHeight": 512, "loaderWarnings": [], "coverage": 0.0008}}]};
  node_floor_in_16.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "floor_in", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "floor"}};
  (nodes["base"] ?? root).add(node_floor_in_16);
  nodes["floor_in"] = node_floor_in_16;
  const mesh_floor_in_16Geometry = endpoint_floor_in_16
    ? new THREE.CylinderGeometry(endpoint_floor_in_16.endRadius, endpoint_floor_in_16.baseRadius, endpoint_floor_in_16.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_floor_in_16) {
    mesh_floor_in_16Geometry.scale(1.8, 0.02, 1.8);
  }
  const mesh_floor_in_16 = new THREE.Mesh(
    mesh_floor_in_16Geometry,
    materialMap["floor"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_floor_in_16.name = "Stone floor slabs";
  if (endpoint_floor_in_16) {
    mesh_floor_in_16.position.copy(endpoint_floor_in_16.midpoint);
    mesh_floor_in_16.quaternion.copy(endpoint_floor_in_16.quaternion);
  }
  mesh_floor_in_16.castShadow = options.castShadow ?? true;
  mesh_floor_in_16.receiveShadow = options.receiveShadow ?? true;
  mesh_floor_in_16.userData.sculptComponent = {"id": "floor_in", "name": "Stone floor slabs", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "base", "attachment": null, "dimensions": {"width": 1.8, "height": 0.02, "depth": 1.8, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, 0.13, 0.0], "rotation": [-0.0, 0.0, -0.0], "scale": [1.8, 0.02, 1.8]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "floor_in", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "floor"}}, "material": "floor", "materialLayers": ["floor"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(163, 150, 138, 1.0)", "secondaryAlbedo": "rgba(163, 150, 138, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}, "uvContract": {"status": "unwrapped", "strategy": "generated procedural coordinates", "materialId": "floor"}, "materialRegions": [{"regionId": "floor", "materialId": "floor", "profileId": "stone.natural", "crop": {"path": "D:\\Project\\game\\avorialife\\tools\\img2threejs\\tam\\/lab-i2t/tam/material-evidence/06-floor.png", "bbox": {"x": 400, "y": 410, "width": 25, "height": 12}, "sourceWidth": 768, "sourceHeight": 512, "loaderWarnings": [], "coverage": 0.0008}}]};
  node_floor_in_16.add(mesh_floor_in_16);
  meshes["floor_in"] = mesh_floor_in_16;
  colliders["floor_in"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["floor_in"] ??= [];
  destructionGroups["floor_in"].push(node_floor_in_16);

  const endpoint_threshold_17 = makeAttachmentEndpoint(null);
  const node_threshold_17 = new THREE.Group();
  node_threshold_17.name = "Brick threshold__pivot";
  node_threshold_17.scale.set(1, 1, 1);
  if (endpoint_threshold_17) {
    node_threshold_17.position.copy(endpoint_threshold_17.start);
    node_threshold_17.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_threshold_17.position.set(-0.02, 0.15000000000000002, 1.0);
    node_threshold_17.rotation.set(-0.0, 0.0, -0.0);
  }
  node_threshold_17.userData.sculptComponent = {"id": "threshold", "name": "Brick threshold", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "base", "attachment": null, "dimensions": {"width": 0.95, "height": 0.06, "depth": 0.18, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.02, 0.15000000000000002, 1.0], "rotation": [-0.0, 0.0, -0.0], "scale": [0.95, 0.06, 0.18]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "threshold", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "brick"}}, "material": "brick", "materialLayers": ["brick"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(201, 101, 61, 1.0)", "secondaryAlbedo": "rgba(169, 79, 47, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_threshold_17.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "threshold", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "brick"}};
  (nodes["base"] ?? root).add(node_threshold_17);
  nodes["threshold"] = node_threshold_17;
  const mesh_threshold_17Geometry = endpoint_threshold_17
    ? new THREE.CylinderGeometry(endpoint_threshold_17.endRadius, endpoint_threshold_17.baseRadius, endpoint_threshold_17.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_threshold_17) {
    mesh_threshold_17Geometry.scale(0.95, 0.06, 0.18);
  }
  const mesh_threshold_17 = new THREE.Mesh(
    mesh_threshold_17Geometry,
    materialMap["brick"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_threshold_17.name = "Brick threshold";
  if (endpoint_threshold_17) {
    mesh_threshold_17.position.copy(endpoint_threshold_17.midpoint);
    mesh_threshold_17.quaternion.copy(endpoint_threshold_17.quaternion);
  }
  mesh_threshold_17.castShadow = options.castShadow ?? true;
  mesh_threshold_17.receiveShadow = options.receiveShadow ?? true;
  mesh_threshold_17.userData.sculptComponent = {"id": "threshold", "name": "Brick threshold", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "base", "attachment": null, "dimensions": {"width": 0.95, "height": 0.06, "depth": 0.18, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.02, 0.15000000000000002, 1.0], "rotation": [-0.0, 0.0, -0.0], "scale": [0.95, 0.06, 0.18]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "threshold", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "brick"}}, "material": "brick", "materialLayers": ["brick"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(201, 101, 61, 1.0)", "secondaryAlbedo": "rgba(169, 79, 47, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_threshold_17.add(mesh_threshold_17);
  meshes["threshold"] = mesh_threshold_17;
  colliders["threshold"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["threshold"] ??= [];
  destructionGroups["threshold"].push(node_threshold_17);

  const endpoint_joist_0_18 = makeAttachmentEndpoint(null);
  const node_joist_0_18 = new THREE.Group();
  node_joist_0_18.name = "Roof joist end block__pivot";
  node_joist_0_18.scale.set(1, 1, 1);
  if (endpoint_joist_0_18) {
    node_joist_0_18.position.copy(endpoint_joist_0_18.start);
    node_joist_0_18.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_joist_0_18.position.set(-0.85, 0.08000000000000007, 0.08);
    node_joist_0_18.rotation.set(-0.0, 0.0, -0.0);
  }
  node_joist_0_18.userData.sculptComponent = {"id": "joist_0", "name": "Roof joist end block", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "lintel", "attachment": null, "dimensions": {"width": 0.12, "height": 0.08, "depth": 0.14, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.85, 0.08000000000000007, 0.08], "rotation": [-0.0, 0.0, -0.0], "scale": [0.12, 0.08, 0.14]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "joist_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "batten"}}, "material": "batten", "materialLayers": ["batten"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(214, 164, 78, 1.0)", "secondaryAlbedo": "rgba(214, 164, 78, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_joist_0_18.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "joist_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "batten"}};
  (nodes["lintel"] ?? root).add(node_joist_0_18);
  nodes["joist_0"] = node_joist_0_18;
  const mesh_joist_0_18Geometry = endpoint_joist_0_18
    ? new THREE.CylinderGeometry(endpoint_joist_0_18.endRadius, endpoint_joist_0_18.baseRadius, endpoint_joist_0_18.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_joist_0_18) {
    mesh_joist_0_18Geometry.scale(0.12, 0.08, 0.14);
  }
  const mesh_joist_0_18 = new THREE.Mesh(
    mesh_joist_0_18Geometry,
    materialMap["batten"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_joist_0_18.name = "Roof joist end block";
  if (endpoint_joist_0_18) {
    mesh_joist_0_18.position.copy(endpoint_joist_0_18.midpoint);
    mesh_joist_0_18.quaternion.copy(endpoint_joist_0_18.quaternion);
  }
  mesh_joist_0_18.castShadow = options.castShadow ?? true;
  mesh_joist_0_18.receiveShadow = options.receiveShadow ?? true;
  mesh_joist_0_18.userData.sculptComponent = {"id": "joist_0", "name": "Roof joist end block", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "lintel", "attachment": null, "dimensions": {"width": 0.12, "height": 0.08, "depth": 0.14, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.85, 0.08000000000000007, 0.08], "rotation": [-0.0, 0.0, -0.0], "scale": [0.12, 0.08, 0.14]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "joist_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "batten"}}, "material": "batten", "materialLayers": ["batten"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(214, 164, 78, 1.0)", "secondaryAlbedo": "rgba(214, 164, 78, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_joist_0_18.add(mesh_joist_0_18);
  meshes["joist_0"] = mesh_joist_0_18;
  colliders["joist_0"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["joist_0"] ??= [];
  destructionGroups["joist_0"].push(node_joist_0_18);

  const endpoint_joist_1_19 = makeAttachmentEndpoint(null);
  const node_joist_1_19 = new THREE.Group();
  node_joist_1_19.name = "Roof joist end block__pivot";
  node_joist_1_19.scale.set(1, 1, 1);
  if (endpoint_joist_1_19) {
    node_joist_1_19.position.copy(endpoint_joist_1_19.start);
    node_joist_1_19.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_joist_1_19.position.set(-0.42, 0.08000000000000007, 0.08);
    node_joist_1_19.rotation.set(-0.0, 0.0, -0.0);
  }
  node_joist_1_19.userData.sculptComponent = {"id": "joist_1", "name": "Roof joist end block", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "lintel", "attachment": null, "dimensions": {"width": 0.12, "height": 0.08, "depth": 0.14, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.42, 0.08000000000000007, 0.08], "rotation": [-0.0, 0.0, -0.0], "scale": [0.12, 0.08, 0.14]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "joist_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "batten"}}, "material": "batten", "materialLayers": ["batten"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(214, 164, 78, 1.0)", "secondaryAlbedo": "rgba(214, 164, 78, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_joist_1_19.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "joist_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "batten"}};
  (nodes["lintel"] ?? root).add(node_joist_1_19);
  nodes["joist_1"] = node_joist_1_19;
  const mesh_joist_1_19Geometry = endpoint_joist_1_19
    ? new THREE.CylinderGeometry(endpoint_joist_1_19.endRadius, endpoint_joist_1_19.baseRadius, endpoint_joist_1_19.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_joist_1_19) {
    mesh_joist_1_19Geometry.scale(0.12, 0.08, 0.14);
  }
  const mesh_joist_1_19 = new THREE.Mesh(
    mesh_joist_1_19Geometry,
    materialMap["batten"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_joist_1_19.name = "Roof joist end block";
  if (endpoint_joist_1_19) {
    mesh_joist_1_19.position.copy(endpoint_joist_1_19.midpoint);
    mesh_joist_1_19.quaternion.copy(endpoint_joist_1_19.quaternion);
  }
  mesh_joist_1_19.castShadow = options.castShadow ?? true;
  mesh_joist_1_19.receiveShadow = options.receiveShadow ?? true;
  mesh_joist_1_19.userData.sculptComponent = {"id": "joist_1", "name": "Roof joist end block", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "lintel", "attachment": null, "dimensions": {"width": 0.12, "height": 0.08, "depth": 0.14, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.42, 0.08000000000000007, 0.08], "rotation": [-0.0, 0.0, -0.0], "scale": [0.12, 0.08, 0.14]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "joist_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "batten"}}, "material": "batten", "materialLayers": ["batten"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(214, 164, 78, 1.0)", "secondaryAlbedo": "rgba(214, 164, 78, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_joist_1_19.add(mesh_joist_1_19);
  meshes["joist_1"] = mesh_joist_1_19;
  colliders["joist_1"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["joist_1"] ??= [];
  destructionGroups["joist_1"].push(node_joist_1_19);

  const endpoint_joist_2_20 = makeAttachmentEndpoint(null);
  const node_joist_2_20 = new THREE.Group();
  node_joist_2_20.name = "Roof joist end block__pivot";
  node_joist_2_20.scale.set(1, 1, 1);
  if (endpoint_joist_2_20) {
    node_joist_2_20.position.copy(endpoint_joist_2_20.start);
    node_joist_2_20.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_joist_2_20.position.set(0.42, 0.08000000000000007, 0.08);
    node_joist_2_20.rotation.set(-0.0, 0.0, -0.0);
  }
  node_joist_2_20.userData.sculptComponent = {"id": "joist_2", "name": "Roof joist end block", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "lintel", "attachment": null, "dimensions": {"width": 0.12, "height": 0.08, "depth": 0.14, "units": "m", "confidence": 0.8}, "transform": {"position": [0.42, 0.08000000000000007, 0.08], "rotation": [-0.0, 0.0, -0.0], "scale": [0.12, 0.08, 0.14]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "joist_2", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "batten"}}, "material": "batten", "materialLayers": ["batten"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(214, 164, 78, 1.0)", "secondaryAlbedo": "rgba(214, 164, 78, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_joist_2_20.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "joist_2", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "batten"}};
  (nodes["lintel"] ?? root).add(node_joist_2_20);
  nodes["joist_2"] = node_joist_2_20;
  const mesh_joist_2_20Geometry = endpoint_joist_2_20
    ? new THREE.CylinderGeometry(endpoint_joist_2_20.endRadius, endpoint_joist_2_20.baseRadius, endpoint_joist_2_20.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_joist_2_20) {
    mesh_joist_2_20Geometry.scale(0.12, 0.08, 0.14);
  }
  const mesh_joist_2_20 = new THREE.Mesh(
    mesh_joist_2_20Geometry,
    materialMap["batten"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_joist_2_20.name = "Roof joist end block";
  if (endpoint_joist_2_20) {
    mesh_joist_2_20.position.copy(endpoint_joist_2_20.midpoint);
    mesh_joist_2_20.quaternion.copy(endpoint_joist_2_20.quaternion);
  }
  mesh_joist_2_20.castShadow = options.castShadow ?? true;
  mesh_joist_2_20.receiveShadow = options.receiveShadow ?? true;
  mesh_joist_2_20.userData.sculptComponent = {"id": "joist_2", "name": "Roof joist end block", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "lintel", "attachment": null, "dimensions": {"width": 0.12, "height": 0.08, "depth": 0.14, "units": "m", "confidence": 0.8}, "transform": {"position": [0.42, 0.08000000000000007, 0.08], "rotation": [-0.0, 0.0, -0.0], "scale": [0.12, 0.08, 0.14]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "joist_2", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "batten"}}, "material": "batten", "materialLayers": ["batten"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(214, 164, 78, 1.0)", "secondaryAlbedo": "rgba(214, 164, 78, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_joist_2_20.add(mesh_joist_2_20);
  meshes["joist_2"] = mesh_joist_2_20;
  colliders["joist_2"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["joist_2"] ??= [];
  destructionGroups["joist_2"].push(node_joist_2_20);

  const endpoint_joist_3_21 = makeAttachmentEndpoint(null);
  const node_joist_3_21 = new THREE.Group();
  node_joist_3_21.name = "Roof joist end block__pivot";
  node_joist_3_21.scale.set(1, 1, 1);
  if (endpoint_joist_3_21) {
    node_joist_3_21.position.copy(endpoint_joist_3_21.start);
    node_joist_3_21.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_joist_3_21.position.set(0.85, 0.08000000000000007, 0.08);
    node_joist_3_21.rotation.set(-0.0, 0.0, -0.0);
  }
  node_joist_3_21.userData.sculptComponent = {"id": "joist_3", "name": "Roof joist end block", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "lintel", "attachment": null, "dimensions": {"width": 0.12, "height": 0.08, "depth": 0.14, "units": "m", "confidence": 0.8}, "transform": {"position": [0.85, 0.08000000000000007, 0.08], "rotation": [-0.0, 0.0, -0.0], "scale": [0.12, 0.08, 0.14]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "joist_3", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "batten"}}, "material": "batten", "materialLayers": ["batten"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(214, 164, 78, 1.0)", "secondaryAlbedo": "rgba(214, 164, 78, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_joist_3_21.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "joist_3", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "batten"}};
  (nodes["lintel"] ?? root).add(node_joist_3_21);
  nodes["joist_3"] = node_joist_3_21;
  const mesh_joist_3_21Geometry = endpoint_joist_3_21
    ? new THREE.CylinderGeometry(endpoint_joist_3_21.endRadius, endpoint_joist_3_21.baseRadius, endpoint_joist_3_21.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_joist_3_21) {
    mesh_joist_3_21Geometry.scale(0.12, 0.08, 0.14);
  }
  const mesh_joist_3_21 = new THREE.Mesh(
    mesh_joist_3_21Geometry,
    materialMap["batten"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_joist_3_21.name = "Roof joist end block";
  if (endpoint_joist_3_21) {
    mesh_joist_3_21.position.copy(endpoint_joist_3_21.midpoint);
    mesh_joist_3_21.quaternion.copy(endpoint_joist_3_21.quaternion);
  }
  mesh_joist_3_21.castShadow = options.castShadow ?? true;
  mesh_joist_3_21.receiveShadow = options.receiveShadow ?? true;
  mesh_joist_3_21.userData.sculptComponent = {"id": "joist_3", "name": "Roof joist end block", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "lintel", "attachment": null, "dimensions": {"width": 0.12, "height": 0.08, "depth": 0.14, "units": "m", "confidence": 0.8}, "transform": {"position": [0.85, 0.08000000000000007, 0.08], "rotation": [-0.0, 0.0, -0.0], "scale": [0.12, 0.08, 0.14]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "joist_3", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "batten"}}, "material": "batten", "materialLayers": ["batten"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(214, 164, 78, 1.0)", "secondaryAlbedo": "rgba(214, 164, 78, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_joist_3_21.add(mesh_joist_3_21);
  meshes["joist_3"] = mesh_joist_3_21;
  colliders["joist_3"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["joist_3"] ??= [];
  destructionGroups["joist_3"].push(node_joist_3_21);

  const endpoint_rail_l_0_22 = makeAttachmentEndpoint(null);
  const node_rail_l_0_22 = new THREE.Group();
  node_rail_l_0_22.name = "Left wall bamboo rail__pivot";
  node_rail_l_0_22.scale.set(1, 1, 1);
  if (endpoint_rail_l_0_22) {
    node_rail_l_0_22.position.copy(endpoint_rail_l_0_22.start);
    node_rail_l_0_22.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_rail_l_0_22.position.set(-0.04499999999999993, -0.6000000000000001, 0.0);
    node_rail_l_0_22.rotation.set(-0.0, 0.0, -0.0);
  }
  node_rail_l_0_22.userData.sculptComponent = {"id": "rail_l_0", "name": "Left wall bamboo rail", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "wall_l", "attachment": null, "dimensions": {"width": 0.05, "height": 0.05, "depth": 1.8, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.04499999999999993, -0.6000000000000001, 0.0], "rotation": [-0.0, 0.0, -0.0], "scale": [0.05, 0.05, 1.8]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "rail_l_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "batten"}}, "material": "batten", "materialLayers": ["batten"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(214, 164, 78, 1.0)", "secondaryAlbedo": "rgba(214, 164, 78, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}, "uvContract": {"status": "unwrapped", "strategy": "generated procedural coordinates", "materialId": "batten"}, "materialRegions": [{"regionId": "batten", "materialId": "batten", "profileId": "wood.unfinished", "crop": {"path": "D:\\Project\\game\\avorialife\\tools\\img2threejs\\tam\\/lab-i2t/tam/material-evidence/01-batten.png", "bbox": {"x": 245, "y": 253, "width": 40, "height": 10}, "sourceWidth": 768, "sourceHeight": 512, "loaderWarnings": [], "coverage": 0.001}}]};
  node_rail_l_0_22.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "rail_l_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "batten"}};
  (nodes["wall_l"] ?? root).add(node_rail_l_0_22);
  nodes["rail_l_0"] = node_rail_l_0_22;
  const mesh_rail_l_0_22Geometry = endpoint_rail_l_0_22
    ? new THREE.CylinderGeometry(endpoint_rail_l_0_22.endRadius, endpoint_rail_l_0_22.baseRadius, endpoint_rail_l_0_22.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_rail_l_0_22) {
    mesh_rail_l_0_22Geometry.scale(0.05, 0.05, 1.8);
  }
  const mesh_rail_l_0_22 = new THREE.Mesh(
    mesh_rail_l_0_22Geometry,
    materialMap["batten"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_rail_l_0_22.name = "Left wall bamboo rail";
  if (endpoint_rail_l_0_22) {
    mesh_rail_l_0_22.position.copy(endpoint_rail_l_0_22.midpoint);
    mesh_rail_l_0_22.quaternion.copy(endpoint_rail_l_0_22.quaternion);
  }
  mesh_rail_l_0_22.castShadow = options.castShadow ?? true;
  mesh_rail_l_0_22.receiveShadow = options.receiveShadow ?? true;
  mesh_rail_l_0_22.userData.sculptComponent = {"id": "rail_l_0", "name": "Left wall bamboo rail", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "wall_l", "attachment": null, "dimensions": {"width": 0.05, "height": 0.05, "depth": 1.8, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.04499999999999993, -0.6000000000000001, 0.0], "rotation": [-0.0, 0.0, -0.0], "scale": [0.05, 0.05, 1.8]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "rail_l_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "batten"}}, "material": "batten", "materialLayers": ["batten"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(214, 164, 78, 1.0)", "secondaryAlbedo": "rgba(214, 164, 78, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}, "uvContract": {"status": "unwrapped", "strategy": "generated procedural coordinates", "materialId": "batten"}, "materialRegions": [{"regionId": "batten", "materialId": "batten", "profileId": "wood.unfinished", "crop": {"path": "D:\\Project\\game\\avorialife\\tools\\img2threejs\\tam\\/lab-i2t/tam/material-evidence/01-batten.png", "bbox": {"x": 245, "y": 253, "width": 40, "height": 10}, "sourceWidth": 768, "sourceHeight": 512, "loaderWarnings": [], "coverage": 0.001}}]};
  node_rail_l_0_22.add(mesh_rail_l_0_22);
  meshes["rail_l_0"] = mesh_rail_l_0_22;
  colliders["rail_l_0"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["rail_l_0"] ??= [];
  destructionGroups["rail_l_0"].push(node_rail_l_0_22);

  const endpoint_rail_f_0_23 = makeAttachmentEndpoint(null);
  const node_rail_f_0_23 = new THREE.Group();
  node_rail_f_0_23.name = "Front panel bamboo rail__pivot";
  node_rail_f_0_23.scale.set(1, 1, 1);
  if (endpoint_rail_f_0_23) {
    node_rail_f_0_23.position.copy(endpoint_rail_f_0_23.start);
    node_rail_f_0_23.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_rail_f_0_23.position.set(0.0, -0.51, 0.04);
    node_rail_f_0_23.rotation.set(-0.0, 0.0, -0.0);
  }
  node_rail_f_0_23.userData.sculptComponent = {"id": "rail_f_0", "name": "Front panel bamboo rail", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "front_panel", "attachment": null, "dimensions": {"width": 0.42, "height": 0.05, "depth": 0.05, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, -0.51, 0.04], "rotation": [-0.0, 0.0, -0.0], "scale": [0.42, 0.05, 0.05]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "rail_f_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "batten"}}, "material": "batten", "materialLayers": ["batten"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(214, 164, 78, 1.0)", "secondaryAlbedo": "rgba(214, 164, 78, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_rail_f_0_23.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "rail_f_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "batten"}};
  (nodes["front_panel"] ?? root).add(node_rail_f_0_23);
  nodes["rail_f_0"] = node_rail_f_0_23;
  const mesh_rail_f_0_23Geometry = endpoint_rail_f_0_23
    ? new THREE.CylinderGeometry(endpoint_rail_f_0_23.endRadius, endpoint_rail_f_0_23.baseRadius, endpoint_rail_f_0_23.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_rail_f_0_23) {
    mesh_rail_f_0_23Geometry.scale(0.42, 0.05, 0.05);
  }
  const mesh_rail_f_0_23 = new THREE.Mesh(
    mesh_rail_f_0_23Geometry,
    materialMap["batten"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_rail_f_0_23.name = "Front panel bamboo rail";
  if (endpoint_rail_f_0_23) {
    mesh_rail_f_0_23.position.copy(endpoint_rail_f_0_23.midpoint);
    mesh_rail_f_0_23.quaternion.copy(endpoint_rail_f_0_23.quaternion);
  }
  mesh_rail_f_0_23.castShadow = options.castShadow ?? true;
  mesh_rail_f_0_23.receiveShadow = options.receiveShadow ?? true;
  mesh_rail_f_0_23.userData.sculptComponent = {"id": "rail_f_0", "name": "Front panel bamboo rail", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "front_panel", "attachment": null, "dimensions": {"width": 0.42, "height": 0.05, "depth": 0.05, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, -0.51, 0.04], "rotation": [-0.0, 0.0, -0.0], "scale": [0.42, 0.05, 0.05]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "rail_f_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "batten"}}, "material": "batten", "materialLayers": ["batten"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(214, 164, 78, 1.0)", "secondaryAlbedo": "rgba(214, 164, 78, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_rail_f_0_23.add(mesh_rail_f_0_23);
  meshes["rail_f_0"] = mesh_rail_f_0_23;
  colliders["rail_f_0"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["rail_f_0"] ??= [];
  destructionGroups["rail_f_0"].push(node_rail_f_0_23);

  const endpoint_rail_l_1_24 = makeAttachmentEndpoint(null);
  const node_rail_l_1_24 = new THREE.Group();
  node_rail_l_1_24.name = "Left wall bamboo rail__pivot";
  node_rail_l_1_24.scale.set(1, 1, 1);
  if (endpoint_rail_l_1_24) {
    node_rail_l_1_24.position.copy(endpoint_rail_l_1_24.start);
    node_rail_l_1_24.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_rail_l_1_24.position.set(-0.04499999999999993, 0.09999999999999987, 0.0);
    node_rail_l_1_24.rotation.set(-0.0, 0.0, -0.0);
  }
  node_rail_l_1_24.userData.sculptComponent = {"id": "rail_l_1", "name": "Left wall bamboo rail", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "wall_l", "attachment": null, "dimensions": {"width": 0.05, "height": 0.05, "depth": 1.8, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.04499999999999993, 0.09999999999999987, 0.0], "rotation": [-0.0, 0.0, -0.0], "scale": [0.05, 0.05, 1.8]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "rail_l_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "batten"}}, "material": "batten", "materialLayers": ["batten"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(214, 164, 78, 1.0)", "secondaryAlbedo": "rgba(214, 164, 78, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_rail_l_1_24.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "rail_l_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "batten"}};
  (nodes["wall_l"] ?? root).add(node_rail_l_1_24);
  nodes["rail_l_1"] = node_rail_l_1_24;
  const mesh_rail_l_1_24Geometry = endpoint_rail_l_1_24
    ? new THREE.CylinderGeometry(endpoint_rail_l_1_24.endRadius, endpoint_rail_l_1_24.baseRadius, endpoint_rail_l_1_24.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_rail_l_1_24) {
    mesh_rail_l_1_24Geometry.scale(0.05, 0.05, 1.8);
  }
  const mesh_rail_l_1_24 = new THREE.Mesh(
    mesh_rail_l_1_24Geometry,
    materialMap["batten"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_rail_l_1_24.name = "Left wall bamboo rail";
  if (endpoint_rail_l_1_24) {
    mesh_rail_l_1_24.position.copy(endpoint_rail_l_1_24.midpoint);
    mesh_rail_l_1_24.quaternion.copy(endpoint_rail_l_1_24.quaternion);
  }
  mesh_rail_l_1_24.castShadow = options.castShadow ?? true;
  mesh_rail_l_1_24.receiveShadow = options.receiveShadow ?? true;
  mesh_rail_l_1_24.userData.sculptComponent = {"id": "rail_l_1", "name": "Left wall bamboo rail", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "wall_l", "attachment": null, "dimensions": {"width": 0.05, "height": 0.05, "depth": 1.8, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.04499999999999993, 0.09999999999999987, 0.0], "rotation": [-0.0, 0.0, -0.0], "scale": [0.05, 0.05, 1.8]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "rail_l_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "batten"}}, "material": "batten", "materialLayers": ["batten"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(214, 164, 78, 1.0)", "secondaryAlbedo": "rgba(214, 164, 78, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_rail_l_1_24.add(mesh_rail_l_1_24);
  meshes["rail_l_1"] = mesh_rail_l_1_24;
  colliders["rail_l_1"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["rail_l_1"] ??= [];
  destructionGroups["rail_l_1"].push(node_rail_l_1_24);

  const endpoint_rail_f_1_25 = makeAttachmentEndpoint(null);
  const node_rail_f_1_25 = new THREE.Group();
  node_rail_f_1_25.name = "Front panel bamboo rail__pivot";
  node_rail_f_1_25.scale.set(1, 1, 1);
  if (endpoint_rail_f_1_25) {
    node_rail_f_1_25.position.copy(endpoint_rail_f_1_25.start);
    node_rail_f_1_25.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_rail_f_1_25.position.set(0.0, 0.18999999999999995, 0.04);
    node_rail_f_1_25.rotation.set(-0.0, 0.0, -0.0);
  }
  node_rail_f_1_25.userData.sculptComponent = {"id": "rail_f_1", "name": "Front panel bamboo rail", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "front_panel", "attachment": null, "dimensions": {"width": 0.42, "height": 0.05, "depth": 0.05, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, 0.18999999999999995, 0.04], "rotation": [-0.0, 0.0, -0.0], "scale": [0.42, 0.05, 0.05]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "rail_f_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "batten"}}, "material": "batten", "materialLayers": ["batten"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(214, 164, 78, 1.0)", "secondaryAlbedo": "rgba(214, 164, 78, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_rail_f_1_25.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "rail_f_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "batten"}};
  (nodes["front_panel"] ?? root).add(node_rail_f_1_25);
  nodes["rail_f_1"] = node_rail_f_1_25;
  const mesh_rail_f_1_25Geometry = endpoint_rail_f_1_25
    ? new THREE.CylinderGeometry(endpoint_rail_f_1_25.endRadius, endpoint_rail_f_1_25.baseRadius, endpoint_rail_f_1_25.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_rail_f_1_25) {
    mesh_rail_f_1_25Geometry.scale(0.42, 0.05, 0.05);
  }
  const mesh_rail_f_1_25 = new THREE.Mesh(
    mesh_rail_f_1_25Geometry,
    materialMap["batten"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_rail_f_1_25.name = "Front panel bamboo rail";
  if (endpoint_rail_f_1_25) {
    mesh_rail_f_1_25.position.copy(endpoint_rail_f_1_25.midpoint);
    mesh_rail_f_1_25.quaternion.copy(endpoint_rail_f_1_25.quaternion);
  }
  mesh_rail_f_1_25.castShadow = options.castShadow ?? true;
  mesh_rail_f_1_25.receiveShadow = options.receiveShadow ?? true;
  mesh_rail_f_1_25.userData.sculptComponent = {"id": "rail_f_1", "name": "Front panel bamboo rail", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "front_panel", "attachment": null, "dimensions": {"width": 0.42, "height": 0.05, "depth": 0.05, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, 0.18999999999999995, 0.04], "rotation": [-0.0, 0.0, -0.0], "scale": [0.42, 0.05, 0.05]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "rail_f_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "batten"}}, "material": "batten", "materialLayers": ["batten"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(214, 164, 78, 1.0)", "secondaryAlbedo": "rgba(214, 164, 78, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_rail_f_1_25.add(mesh_rail_f_1_25);
  meshes["rail_f_1"] = mesh_rail_f_1_25;
  colliders["rail_f_1"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["rail_f_1"] ??= [];
  destructionGroups["rail_f_1"].push(node_rail_f_1_25);

  const attachment_tile_row_0_26 = {"parentId": "roof", "parentSocket": "roof-surface", "localStart": [-1.008, 0.039065778668203564, -1.1485944713070049], "localEnd": [-1.008, 0.0390657786682037, 1.1314055286929954], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.07, "endRadius": 0.07, "evidenceRefs": ["full-object"]};
  const endpoint_tile_row_0_26 = makeAttachmentEndpoint(attachment_tile_row_0_26);
  const node_tile_row_0_26 = new THREE.Group();
  node_tile_row_0_26.name = "Barrel tile row__pivot";
  node_tile_row_0_26.scale.set(1, 1, 1);
  if (endpoint_tile_row_0_26) {
    node_tile_row_0_26.position.copy(endpoint_tile_row_0_26.start);
    node_tile_row_0_26.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_tile_row_0_26.position.set(-1.008, 0.039065778668203634, -0.008594471307004801);
    node_tile_row_0_26.rotation.set(0.0, 0.0, 0.0);
  }
  node_tile_row_0_26.userData.sculptComponent = {"id": "tile_row_0", "name": "Barrel tile row", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "roof", "attachment": {"parentId": "roof", "parentSocket": "roof-surface", "localStart": [-1.008, 0.039065778668203564, -1.1485944713070049], "localEnd": [-1.008, 0.0390657786682037, 1.1314055286929954], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.07, "endRadius": 0.07, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.14, "height": 2.2800000000000002, "depth": 0.14, "units": "m", "confidence": 0.8}, "transform": {"position": [-1.008, 0.039065778668203634, -0.008594471307004801], "rotation": [0, 0, 0], "scale": [0.14, 2.2800000000000002, 0.14]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "tile_row_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "tile"}}, "material": "tile", "materialLayers": ["tile"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.01, "normalPattern": "glazed tile with grout grooves", "displacementPattern": "", "occlusionPattern": "grout-line occlusion", "edgeWearPattern": "worn tile edges", "notes": "ceramic surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(212, 106, 58, 1.0)", "secondaryAlbedo": "rgba(180, 83, 44, 1.0)", "materialClass": "ceramic", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_tile_row_0_26.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "tile_row_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "tile"}};
  (nodes["roof"] ?? root).add(node_tile_row_0_26);
  nodes["tile_row_0"] = node_tile_row_0_26;
  const mesh_tile_row_0_26Geometry = endpoint_tile_row_0_26
    ? new THREE.CylinderGeometry(endpoint_tile_row_0_26.endRadius, endpoint_tile_row_0_26.baseRadius, endpoint_tile_row_0_26.length, 16, 6)
    : new THREE.CylinderGeometry(0.5, 0.5, 1, 24, 8);
  if (!endpoint_tile_row_0_26) {
    mesh_tile_row_0_26Geometry.scale(0.14, 2.2800000000000002, 0.14);
  }
  const mesh_tile_row_0_26 = new THREE.Mesh(
    mesh_tile_row_0_26Geometry,
    materialMap["tile"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_tile_row_0_26.name = "Barrel tile row";
  if (endpoint_tile_row_0_26) {
    mesh_tile_row_0_26.position.copy(endpoint_tile_row_0_26.midpoint);
    mesh_tile_row_0_26.quaternion.copy(endpoint_tile_row_0_26.quaternion);
  }
  mesh_tile_row_0_26.castShadow = options.castShadow ?? true;
  mesh_tile_row_0_26.receiveShadow = options.receiveShadow ?? true;
  mesh_tile_row_0_26.userData.sculptComponent = {"id": "tile_row_0", "name": "Barrel tile row", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "roof", "attachment": {"parentId": "roof", "parentSocket": "roof-surface", "localStart": [-1.008, 0.039065778668203564, -1.1485944713070049], "localEnd": [-1.008, 0.0390657786682037, 1.1314055286929954], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.07, "endRadius": 0.07, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.14, "height": 2.2800000000000002, "depth": 0.14, "units": "m", "confidence": 0.8}, "transform": {"position": [-1.008, 0.039065778668203634, -0.008594471307004801], "rotation": [0, 0, 0], "scale": [0.14, 2.2800000000000002, 0.14]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "tile_row_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "tile"}}, "material": "tile", "materialLayers": ["tile"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.01, "normalPattern": "glazed tile with grout grooves", "displacementPattern": "", "occlusionPattern": "grout-line occlusion", "edgeWearPattern": "worn tile edges", "notes": "ceramic surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(212, 106, 58, 1.0)", "secondaryAlbedo": "rgba(180, 83, 44, 1.0)", "materialClass": "ceramic", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_tile_row_0_26.add(mesh_tile_row_0_26);
  meshes["tile_row_0"] = mesh_tile_row_0_26;
  colliders["tile_row_0"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["tile_row_0"] ??= [];
  destructionGroups["tile_row_0"].push(node_tile_row_0_26);

  const attachment_tile_row_1_27 = {"parentId": "roof", "parentSocket": "roof-surface", "localStart": [-0.784, 0.039065778668203564, -1.1485944713070049], "localEnd": [-0.784, 0.0390657786682037, 1.1314055286929954], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.07, "endRadius": 0.07, "evidenceRefs": ["full-object"]};
  const endpoint_tile_row_1_27 = makeAttachmentEndpoint(attachment_tile_row_1_27);
  const node_tile_row_1_27 = new THREE.Group();
  node_tile_row_1_27.name = "Barrel tile row__pivot";
  node_tile_row_1_27.scale.set(1, 1, 1);
  if (endpoint_tile_row_1_27) {
    node_tile_row_1_27.position.copy(endpoint_tile_row_1_27.start);
    node_tile_row_1_27.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_tile_row_1_27.position.set(-0.784, 0.039065778668203634, -0.008594471307004801);
    node_tile_row_1_27.rotation.set(0.0, 0.0, 0.0);
  }
  node_tile_row_1_27.userData.sculptComponent = {"id": "tile_row_1", "name": "Barrel tile row", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "roof", "attachment": {"parentId": "roof", "parentSocket": "roof-surface", "localStart": [-0.784, 0.039065778668203564, -1.1485944713070049], "localEnd": [-0.784, 0.0390657786682037, 1.1314055286929954], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.07, "endRadius": 0.07, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.14, "height": 2.2800000000000002, "depth": 0.14, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.784, 0.039065778668203634, -0.008594471307004801], "rotation": [0, 0, 0], "scale": [0.14, 2.2800000000000002, 0.14]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "tile_row_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "tile"}}, "material": "tile", "materialLayers": ["tile"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.01, "normalPattern": "glazed tile with grout grooves", "displacementPattern": "", "occlusionPattern": "grout-line occlusion", "edgeWearPattern": "worn tile edges", "notes": "ceramic surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(212, 106, 58, 1.0)", "secondaryAlbedo": "rgba(180, 83, 44, 1.0)", "materialClass": "ceramic", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_tile_row_1_27.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "tile_row_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "tile"}};
  (nodes["roof"] ?? root).add(node_tile_row_1_27);
  nodes["tile_row_1"] = node_tile_row_1_27;
  const mesh_tile_row_1_27Geometry = endpoint_tile_row_1_27
    ? new THREE.CylinderGeometry(endpoint_tile_row_1_27.endRadius, endpoint_tile_row_1_27.baseRadius, endpoint_tile_row_1_27.length, 16, 6)
    : new THREE.CylinderGeometry(0.5, 0.5, 1, 24, 8);
  if (!endpoint_tile_row_1_27) {
    mesh_tile_row_1_27Geometry.scale(0.14, 2.2800000000000002, 0.14);
  }
  const mesh_tile_row_1_27 = new THREE.Mesh(
    mesh_tile_row_1_27Geometry,
    materialMap["tile"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_tile_row_1_27.name = "Barrel tile row";
  if (endpoint_tile_row_1_27) {
    mesh_tile_row_1_27.position.copy(endpoint_tile_row_1_27.midpoint);
    mesh_tile_row_1_27.quaternion.copy(endpoint_tile_row_1_27.quaternion);
  }
  mesh_tile_row_1_27.castShadow = options.castShadow ?? true;
  mesh_tile_row_1_27.receiveShadow = options.receiveShadow ?? true;
  mesh_tile_row_1_27.userData.sculptComponent = {"id": "tile_row_1", "name": "Barrel tile row", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "roof", "attachment": {"parentId": "roof", "parentSocket": "roof-surface", "localStart": [-0.784, 0.039065778668203564, -1.1485944713070049], "localEnd": [-0.784, 0.0390657786682037, 1.1314055286929954], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.07, "endRadius": 0.07, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.14, "height": 2.2800000000000002, "depth": 0.14, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.784, 0.039065778668203634, -0.008594471307004801], "rotation": [0, 0, 0], "scale": [0.14, 2.2800000000000002, 0.14]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "tile_row_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "tile"}}, "material": "tile", "materialLayers": ["tile"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.01, "normalPattern": "glazed tile with grout grooves", "displacementPattern": "", "occlusionPattern": "grout-line occlusion", "edgeWearPattern": "worn tile edges", "notes": "ceramic surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(212, 106, 58, 1.0)", "secondaryAlbedo": "rgba(180, 83, 44, 1.0)", "materialClass": "ceramic", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_tile_row_1_27.add(mesh_tile_row_1_27);
  meshes["tile_row_1"] = mesh_tile_row_1_27;
  colliders["tile_row_1"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["tile_row_1"] ??= [];
  destructionGroups["tile_row_1"].push(node_tile_row_1_27);

  const attachment_tile_row_2_28 = {"parentId": "roof", "parentSocket": "roof-surface", "localStart": [-0.56, 0.039065778668203564, -1.1485944713070049], "localEnd": [-0.56, 0.0390657786682037, 1.1314055286929954], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.07, "endRadius": 0.07, "evidenceRefs": ["full-object"]};
  const endpoint_tile_row_2_28 = makeAttachmentEndpoint(attachment_tile_row_2_28);
  const node_tile_row_2_28 = new THREE.Group();
  node_tile_row_2_28.name = "Barrel tile row__pivot";
  node_tile_row_2_28.scale.set(1, 1, 1);
  if (endpoint_tile_row_2_28) {
    node_tile_row_2_28.position.copy(endpoint_tile_row_2_28.start);
    node_tile_row_2_28.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_tile_row_2_28.position.set(-0.56, 0.039065778668203634, -0.008594471307004801);
    node_tile_row_2_28.rotation.set(0.0, 0.0, 0.0);
  }
  node_tile_row_2_28.userData.sculptComponent = {"id": "tile_row_2", "name": "Barrel tile row", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "roof", "attachment": {"parentId": "roof", "parentSocket": "roof-surface", "localStart": [-0.56, 0.039065778668203564, -1.1485944713070049], "localEnd": [-0.56, 0.0390657786682037, 1.1314055286929954], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.07, "endRadius": 0.07, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.14, "height": 2.2800000000000002, "depth": 0.14, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.56, 0.039065778668203634, -0.008594471307004801], "rotation": [0, 0, 0], "scale": [0.14, 2.2800000000000002, 0.14]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "tile_row_2", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "tile"}}, "material": "tile", "materialLayers": ["tile"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.01, "normalPattern": "glazed tile with grout grooves", "displacementPattern": "", "occlusionPattern": "grout-line occlusion", "edgeWearPattern": "worn tile edges", "notes": "ceramic surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(212, 106, 58, 1.0)", "secondaryAlbedo": "rgba(180, 83, 44, 1.0)", "materialClass": "ceramic", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_tile_row_2_28.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "tile_row_2", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "tile"}};
  (nodes["roof"] ?? root).add(node_tile_row_2_28);
  nodes["tile_row_2"] = node_tile_row_2_28;
  const mesh_tile_row_2_28Geometry = endpoint_tile_row_2_28
    ? new THREE.CylinderGeometry(endpoint_tile_row_2_28.endRadius, endpoint_tile_row_2_28.baseRadius, endpoint_tile_row_2_28.length, 16, 6)
    : new THREE.CylinderGeometry(0.5, 0.5, 1, 24, 8);
  if (!endpoint_tile_row_2_28) {
    mesh_tile_row_2_28Geometry.scale(0.14, 2.2800000000000002, 0.14);
  }
  const mesh_tile_row_2_28 = new THREE.Mesh(
    mesh_tile_row_2_28Geometry,
    materialMap["tile"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_tile_row_2_28.name = "Barrel tile row";
  if (endpoint_tile_row_2_28) {
    mesh_tile_row_2_28.position.copy(endpoint_tile_row_2_28.midpoint);
    mesh_tile_row_2_28.quaternion.copy(endpoint_tile_row_2_28.quaternion);
  }
  mesh_tile_row_2_28.castShadow = options.castShadow ?? true;
  mesh_tile_row_2_28.receiveShadow = options.receiveShadow ?? true;
  mesh_tile_row_2_28.userData.sculptComponent = {"id": "tile_row_2", "name": "Barrel tile row", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "roof", "attachment": {"parentId": "roof", "parentSocket": "roof-surface", "localStart": [-0.56, 0.039065778668203564, -1.1485944713070049], "localEnd": [-0.56, 0.0390657786682037, 1.1314055286929954], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.07, "endRadius": 0.07, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.14, "height": 2.2800000000000002, "depth": 0.14, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.56, 0.039065778668203634, -0.008594471307004801], "rotation": [0, 0, 0], "scale": [0.14, 2.2800000000000002, 0.14]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "tile_row_2", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "tile"}}, "material": "tile", "materialLayers": ["tile"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.01, "normalPattern": "glazed tile with grout grooves", "displacementPattern": "", "occlusionPattern": "grout-line occlusion", "edgeWearPattern": "worn tile edges", "notes": "ceramic surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(212, 106, 58, 1.0)", "secondaryAlbedo": "rgba(180, 83, 44, 1.0)", "materialClass": "ceramic", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_tile_row_2_28.add(mesh_tile_row_2_28);
  meshes["tile_row_2"] = mesh_tile_row_2_28;
  colliders["tile_row_2"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["tile_row_2"] ??= [];
  destructionGroups["tile_row_2"].push(node_tile_row_2_28);

  const attachment_tile_row_3_29 = {"parentId": "roof", "parentSocket": "roof-surface", "localStart": [-0.3360000000000001, 0.039065778668203564, -1.1485944713070049], "localEnd": [-0.3360000000000001, 0.0390657786682037, 1.1314055286929954], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.07, "endRadius": 0.07, "evidenceRefs": ["full-object"]};
  const endpoint_tile_row_3_29 = makeAttachmentEndpoint(attachment_tile_row_3_29);
  const node_tile_row_3_29 = new THREE.Group();
  node_tile_row_3_29.name = "Barrel tile row__pivot";
  node_tile_row_3_29.scale.set(1, 1, 1);
  if (endpoint_tile_row_3_29) {
    node_tile_row_3_29.position.copy(endpoint_tile_row_3_29.start);
    node_tile_row_3_29.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_tile_row_3_29.position.set(-0.3360000000000001, 0.039065778668203634, -0.008594471307004801);
    node_tile_row_3_29.rotation.set(0.0, 0.0, 0.0);
  }
  node_tile_row_3_29.userData.sculptComponent = {"id": "tile_row_3", "name": "Barrel tile row", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "roof", "attachment": {"parentId": "roof", "parentSocket": "roof-surface", "localStart": [-0.3360000000000001, 0.039065778668203564, -1.1485944713070049], "localEnd": [-0.3360000000000001, 0.0390657786682037, 1.1314055286929954], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.07, "endRadius": 0.07, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.14, "height": 2.2800000000000002, "depth": 0.14, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.3360000000000001, 0.039065778668203634, -0.008594471307004801], "rotation": [0, 0, 0], "scale": [0.14, 2.2800000000000002, 0.14]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "tile_row_3", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "tile"}}, "material": "tile", "materialLayers": ["tile"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.01, "normalPattern": "glazed tile with grout grooves", "displacementPattern": "", "occlusionPattern": "grout-line occlusion", "edgeWearPattern": "worn tile edges", "notes": "ceramic surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(212, 106, 58, 1.0)", "secondaryAlbedo": "rgba(180, 83, 44, 1.0)", "materialClass": "ceramic", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_tile_row_3_29.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "tile_row_3", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "tile"}};
  (nodes["roof"] ?? root).add(node_tile_row_3_29);
  nodes["tile_row_3"] = node_tile_row_3_29;
  const mesh_tile_row_3_29Geometry = endpoint_tile_row_3_29
    ? new THREE.CylinderGeometry(endpoint_tile_row_3_29.endRadius, endpoint_tile_row_3_29.baseRadius, endpoint_tile_row_3_29.length, 16, 6)
    : new THREE.CylinderGeometry(0.5, 0.5, 1, 24, 8);
  if (!endpoint_tile_row_3_29) {
    mesh_tile_row_3_29Geometry.scale(0.14, 2.2800000000000002, 0.14);
  }
  const mesh_tile_row_3_29 = new THREE.Mesh(
    mesh_tile_row_3_29Geometry,
    materialMap["tile"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_tile_row_3_29.name = "Barrel tile row";
  if (endpoint_tile_row_3_29) {
    mesh_tile_row_3_29.position.copy(endpoint_tile_row_3_29.midpoint);
    mesh_tile_row_3_29.quaternion.copy(endpoint_tile_row_3_29.quaternion);
  }
  mesh_tile_row_3_29.castShadow = options.castShadow ?? true;
  mesh_tile_row_3_29.receiveShadow = options.receiveShadow ?? true;
  mesh_tile_row_3_29.userData.sculptComponent = {"id": "tile_row_3", "name": "Barrel tile row", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "roof", "attachment": {"parentId": "roof", "parentSocket": "roof-surface", "localStart": [-0.3360000000000001, 0.039065778668203564, -1.1485944713070049], "localEnd": [-0.3360000000000001, 0.0390657786682037, 1.1314055286929954], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.07, "endRadius": 0.07, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.14, "height": 2.2800000000000002, "depth": 0.14, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.3360000000000001, 0.039065778668203634, -0.008594471307004801], "rotation": [0, 0, 0], "scale": [0.14, 2.2800000000000002, 0.14]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "tile_row_3", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "tile"}}, "material": "tile", "materialLayers": ["tile"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.01, "normalPattern": "glazed tile with grout grooves", "displacementPattern": "", "occlusionPattern": "grout-line occlusion", "edgeWearPattern": "worn tile edges", "notes": "ceramic surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(212, 106, 58, 1.0)", "secondaryAlbedo": "rgba(180, 83, 44, 1.0)", "materialClass": "ceramic", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_tile_row_3_29.add(mesh_tile_row_3_29);
  meshes["tile_row_3"] = mesh_tile_row_3_29;
  colliders["tile_row_3"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["tile_row_3"] ??= [];
  destructionGroups["tile_row_3"].push(node_tile_row_3_29);

  const attachment_tile_row_4_30 = {"parentId": "roof", "parentSocket": "roof-surface", "localStart": [-0.11199999999999988, 0.039065778668203564, -1.1485944713070049], "localEnd": [-0.11199999999999988, 0.0390657786682037, 1.1314055286929954], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.07, "endRadius": 0.07, "evidenceRefs": ["full-object"]};
  const endpoint_tile_row_4_30 = makeAttachmentEndpoint(attachment_tile_row_4_30);
  const node_tile_row_4_30 = new THREE.Group();
  node_tile_row_4_30.name = "Barrel tile row__pivot";
  node_tile_row_4_30.scale.set(1, 1, 1);
  if (endpoint_tile_row_4_30) {
    node_tile_row_4_30.position.copy(endpoint_tile_row_4_30.start);
    node_tile_row_4_30.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_tile_row_4_30.position.set(-0.11199999999999988, 0.039065778668203634, -0.008594471307004801);
    node_tile_row_4_30.rotation.set(0.0, 0.0, 0.0);
  }
  node_tile_row_4_30.userData.sculptComponent = {"id": "tile_row_4", "name": "Barrel tile row", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "roof", "attachment": {"parentId": "roof", "parentSocket": "roof-surface", "localStart": [-0.11199999999999988, 0.039065778668203564, -1.1485944713070049], "localEnd": [-0.11199999999999988, 0.0390657786682037, 1.1314055286929954], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.07, "endRadius": 0.07, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.14, "height": 2.2800000000000002, "depth": 0.14, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.11199999999999988, 0.039065778668203634, -0.008594471307004801], "rotation": [0, 0, 0], "scale": [0.14, 2.2800000000000002, 0.14]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "tile_row_4", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "tile"}}, "material": "tile", "materialLayers": ["tile"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.01, "normalPattern": "glazed tile with grout grooves", "displacementPattern": "", "occlusionPattern": "grout-line occlusion", "edgeWearPattern": "worn tile edges", "notes": "ceramic surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(212, 106, 58, 1.0)", "secondaryAlbedo": "rgba(180, 83, 44, 1.0)", "materialClass": "ceramic", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_tile_row_4_30.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "tile_row_4", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "tile"}};
  (nodes["roof"] ?? root).add(node_tile_row_4_30);
  nodes["tile_row_4"] = node_tile_row_4_30;
  const mesh_tile_row_4_30Geometry = endpoint_tile_row_4_30
    ? new THREE.CylinderGeometry(endpoint_tile_row_4_30.endRadius, endpoint_tile_row_4_30.baseRadius, endpoint_tile_row_4_30.length, 16, 6)
    : new THREE.CylinderGeometry(0.5, 0.5, 1, 24, 8);
  if (!endpoint_tile_row_4_30) {
    mesh_tile_row_4_30Geometry.scale(0.14, 2.2800000000000002, 0.14);
  }
  const mesh_tile_row_4_30 = new THREE.Mesh(
    mesh_tile_row_4_30Geometry,
    materialMap["tile"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_tile_row_4_30.name = "Barrel tile row";
  if (endpoint_tile_row_4_30) {
    mesh_tile_row_4_30.position.copy(endpoint_tile_row_4_30.midpoint);
    mesh_tile_row_4_30.quaternion.copy(endpoint_tile_row_4_30.quaternion);
  }
  mesh_tile_row_4_30.castShadow = options.castShadow ?? true;
  mesh_tile_row_4_30.receiveShadow = options.receiveShadow ?? true;
  mesh_tile_row_4_30.userData.sculptComponent = {"id": "tile_row_4", "name": "Barrel tile row", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "roof", "attachment": {"parentId": "roof", "parentSocket": "roof-surface", "localStart": [-0.11199999999999988, 0.039065778668203564, -1.1485944713070049], "localEnd": [-0.11199999999999988, 0.0390657786682037, 1.1314055286929954], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.07, "endRadius": 0.07, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.14, "height": 2.2800000000000002, "depth": 0.14, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.11199999999999988, 0.039065778668203634, -0.008594471307004801], "rotation": [0, 0, 0], "scale": [0.14, 2.2800000000000002, 0.14]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "tile_row_4", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "tile"}}, "material": "tile", "materialLayers": ["tile"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.01, "normalPattern": "glazed tile with grout grooves", "displacementPattern": "", "occlusionPattern": "grout-line occlusion", "edgeWearPattern": "worn tile edges", "notes": "ceramic surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(212, 106, 58, 1.0)", "secondaryAlbedo": "rgba(180, 83, 44, 1.0)", "materialClass": "ceramic", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_tile_row_4_30.add(mesh_tile_row_4_30);
  meshes["tile_row_4"] = mesh_tile_row_4_30;
  colliders["tile_row_4"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["tile_row_4"] ??= [];
  destructionGroups["tile_row_4"].push(node_tile_row_4_30);

  const attachment_tile_row_5_31 = {"parentId": "roof", "parentSocket": "roof-surface", "localStart": [0.11199999999999988, 0.039065778668203564, -1.1485944713070049], "localEnd": [0.11199999999999988, 0.0390657786682037, 1.1314055286929954], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.07, "endRadius": 0.07, "evidenceRefs": ["full-object"]};
  const endpoint_tile_row_5_31 = makeAttachmentEndpoint(attachment_tile_row_5_31);
  const node_tile_row_5_31 = new THREE.Group();
  node_tile_row_5_31.name = "Barrel tile row__pivot";
  node_tile_row_5_31.scale.set(1, 1, 1);
  if (endpoint_tile_row_5_31) {
    node_tile_row_5_31.position.copy(endpoint_tile_row_5_31.start);
    node_tile_row_5_31.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_tile_row_5_31.position.set(0.11199999999999988, 0.039065778668203634, -0.008594471307004801);
    node_tile_row_5_31.rotation.set(0.0, 0.0, 0.0);
  }
  node_tile_row_5_31.userData.sculptComponent = {"id": "tile_row_5", "name": "Barrel tile row", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "roof", "attachment": {"parentId": "roof", "parentSocket": "roof-surface", "localStart": [0.11199999999999988, 0.039065778668203564, -1.1485944713070049], "localEnd": [0.11199999999999988, 0.0390657786682037, 1.1314055286929954], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.07, "endRadius": 0.07, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.14, "height": 2.2800000000000002, "depth": 0.14, "units": "m", "confidence": 0.8}, "transform": {"position": [0.11199999999999988, 0.039065778668203634, -0.008594471307004801], "rotation": [0, 0, 0], "scale": [0.14, 2.2800000000000002, 0.14]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "tile_row_5", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "tile"}}, "material": "tile", "materialLayers": ["tile"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.01, "normalPattern": "glazed tile with grout grooves", "displacementPattern": "", "occlusionPattern": "grout-line occlusion", "edgeWearPattern": "worn tile edges", "notes": "ceramic surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(212, 106, 58, 1.0)", "secondaryAlbedo": "rgba(180, 83, 44, 1.0)", "materialClass": "ceramic", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_tile_row_5_31.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "tile_row_5", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "tile"}};
  (nodes["roof"] ?? root).add(node_tile_row_5_31);
  nodes["tile_row_5"] = node_tile_row_5_31;
  const mesh_tile_row_5_31Geometry = endpoint_tile_row_5_31
    ? new THREE.CylinderGeometry(endpoint_tile_row_5_31.endRadius, endpoint_tile_row_5_31.baseRadius, endpoint_tile_row_5_31.length, 16, 6)
    : new THREE.CylinderGeometry(0.5, 0.5, 1, 24, 8);
  if (!endpoint_tile_row_5_31) {
    mesh_tile_row_5_31Geometry.scale(0.14, 2.2800000000000002, 0.14);
  }
  const mesh_tile_row_5_31 = new THREE.Mesh(
    mesh_tile_row_5_31Geometry,
    materialMap["tile"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_tile_row_5_31.name = "Barrel tile row";
  if (endpoint_tile_row_5_31) {
    mesh_tile_row_5_31.position.copy(endpoint_tile_row_5_31.midpoint);
    mesh_tile_row_5_31.quaternion.copy(endpoint_tile_row_5_31.quaternion);
  }
  mesh_tile_row_5_31.castShadow = options.castShadow ?? true;
  mesh_tile_row_5_31.receiveShadow = options.receiveShadow ?? true;
  mesh_tile_row_5_31.userData.sculptComponent = {"id": "tile_row_5", "name": "Barrel tile row", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "roof", "attachment": {"parentId": "roof", "parentSocket": "roof-surface", "localStart": [0.11199999999999988, 0.039065778668203564, -1.1485944713070049], "localEnd": [0.11199999999999988, 0.0390657786682037, 1.1314055286929954], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.07, "endRadius": 0.07, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.14, "height": 2.2800000000000002, "depth": 0.14, "units": "m", "confidence": 0.8}, "transform": {"position": [0.11199999999999988, 0.039065778668203634, -0.008594471307004801], "rotation": [0, 0, 0], "scale": [0.14, 2.2800000000000002, 0.14]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "tile_row_5", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "tile"}}, "material": "tile", "materialLayers": ["tile"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.01, "normalPattern": "glazed tile with grout grooves", "displacementPattern": "", "occlusionPattern": "grout-line occlusion", "edgeWearPattern": "worn tile edges", "notes": "ceramic surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(212, 106, 58, 1.0)", "secondaryAlbedo": "rgba(180, 83, 44, 1.0)", "materialClass": "ceramic", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_tile_row_5_31.add(mesh_tile_row_5_31);
  meshes["tile_row_5"] = mesh_tile_row_5_31;
  colliders["tile_row_5"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["tile_row_5"] ??= [];
  destructionGroups["tile_row_5"].push(node_tile_row_5_31);

  const attachment_tile_row_6_32 = {"parentId": "roof", "parentSocket": "roof-surface", "localStart": [0.3360000000000001, 0.039065778668203564, -1.1485944713070049], "localEnd": [0.3360000000000001, 0.0390657786682037, 1.1314055286929954], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.07, "endRadius": 0.07, "evidenceRefs": ["full-object"]};
  const endpoint_tile_row_6_32 = makeAttachmentEndpoint(attachment_tile_row_6_32);
  const node_tile_row_6_32 = new THREE.Group();
  node_tile_row_6_32.name = "Barrel tile row__pivot";
  node_tile_row_6_32.scale.set(1, 1, 1);
  if (endpoint_tile_row_6_32) {
    node_tile_row_6_32.position.copy(endpoint_tile_row_6_32.start);
    node_tile_row_6_32.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_tile_row_6_32.position.set(0.3360000000000001, 0.039065778668203634, -0.008594471307004801);
    node_tile_row_6_32.rotation.set(0.0, 0.0, 0.0);
  }
  node_tile_row_6_32.userData.sculptComponent = {"id": "tile_row_6", "name": "Barrel tile row", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "roof", "attachment": {"parentId": "roof", "parentSocket": "roof-surface", "localStart": [0.3360000000000001, 0.039065778668203564, -1.1485944713070049], "localEnd": [0.3360000000000001, 0.0390657786682037, 1.1314055286929954], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.07, "endRadius": 0.07, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.14, "height": 2.2800000000000002, "depth": 0.14, "units": "m", "confidence": 0.8}, "transform": {"position": [0.3360000000000001, 0.039065778668203634, -0.008594471307004801], "rotation": [0, 0, 0], "scale": [0.14, 2.2800000000000002, 0.14]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "tile_row_6", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "tile"}}, "material": "tile", "materialLayers": ["tile"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.01, "normalPattern": "glazed tile with grout grooves", "displacementPattern": "", "occlusionPattern": "grout-line occlusion", "edgeWearPattern": "worn tile edges", "notes": "ceramic surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(212, 106, 58, 1.0)", "secondaryAlbedo": "rgba(180, 83, 44, 1.0)", "materialClass": "ceramic", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_tile_row_6_32.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "tile_row_6", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "tile"}};
  (nodes["roof"] ?? root).add(node_tile_row_6_32);
  nodes["tile_row_6"] = node_tile_row_6_32;
  const mesh_tile_row_6_32Geometry = endpoint_tile_row_6_32
    ? new THREE.CylinderGeometry(endpoint_tile_row_6_32.endRadius, endpoint_tile_row_6_32.baseRadius, endpoint_tile_row_6_32.length, 16, 6)
    : new THREE.CylinderGeometry(0.5, 0.5, 1, 24, 8);
  if (!endpoint_tile_row_6_32) {
    mesh_tile_row_6_32Geometry.scale(0.14, 2.2800000000000002, 0.14);
  }
  const mesh_tile_row_6_32 = new THREE.Mesh(
    mesh_tile_row_6_32Geometry,
    materialMap["tile"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_tile_row_6_32.name = "Barrel tile row";
  if (endpoint_tile_row_6_32) {
    mesh_tile_row_6_32.position.copy(endpoint_tile_row_6_32.midpoint);
    mesh_tile_row_6_32.quaternion.copy(endpoint_tile_row_6_32.quaternion);
  }
  mesh_tile_row_6_32.castShadow = options.castShadow ?? true;
  mesh_tile_row_6_32.receiveShadow = options.receiveShadow ?? true;
  mesh_tile_row_6_32.userData.sculptComponent = {"id": "tile_row_6", "name": "Barrel tile row", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "roof", "attachment": {"parentId": "roof", "parentSocket": "roof-surface", "localStart": [0.3360000000000001, 0.039065778668203564, -1.1485944713070049], "localEnd": [0.3360000000000001, 0.0390657786682037, 1.1314055286929954], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.07, "endRadius": 0.07, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.14, "height": 2.2800000000000002, "depth": 0.14, "units": "m", "confidence": 0.8}, "transform": {"position": [0.3360000000000001, 0.039065778668203634, -0.008594471307004801], "rotation": [0, 0, 0], "scale": [0.14, 2.2800000000000002, 0.14]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "tile_row_6", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "tile"}}, "material": "tile", "materialLayers": ["tile"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.01, "normalPattern": "glazed tile with grout grooves", "displacementPattern": "", "occlusionPattern": "grout-line occlusion", "edgeWearPattern": "worn tile edges", "notes": "ceramic surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(212, 106, 58, 1.0)", "secondaryAlbedo": "rgba(180, 83, 44, 1.0)", "materialClass": "ceramic", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_tile_row_6_32.add(mesh_tile_row_6_32);
  meshes["tile_row_6"] = mesh_tile_row_6_32;
  colliders["tile_row_6"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["tile_row_6"] ??= [];
  destructionGroups["tile_row_6"].push(node_tile_row_6_32);

  const attachment_tile_row_7_33 = {"parentId": "roof", "parentSocket": "roof-surface", "localStart": [0.56, 0.039065778668203564, -1.1485944713070049], "localEnd": [0.56, 0.0390657786682037, 1.1314055286929954], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.07, "endRadius": 0.07, "evidenceRefs": ["full-object"]};
  const endpoint_tile_row_7_33 = makeAttachmentEndpoint(attachment_tile_row_7_33);
  const node_tile_row_7_33 = new THREE.Group();
  node_tile_row_7_33.name = "Barrel tile row__pivot";
  node_tile_row_7_33.scale.set(1, 1, 1);
  if (endpoint_tile_row_7_33) {
    node_tile_row_7_33.position.copy(endpoint_tile_row_7_33.start);
    node_tile_row_7_33.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_tile_row_7_33.position.set(0.56, 0.039065778668203634, -0.008594471307004801);
    node_tile_row_7_33.rotation.set(0.0, 0.0, 0.0);
  }
  node_tile_row_7_33.userData.sculptComponent = {"id": "tile_row_7", "name": "Barrel tile row", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "roof", "attachment": {"parentId": "roof", "parentSocket": "roof-surface", "localStart": [0.56, 0.039065778668203564, -1.1485944713070049], "localEnd": [0.56, 0.0390657786682037, 1.1314055286929954], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.07, "endRadius": 0.07, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.14, "height": 2.2800000000000002, "depth": 0.14, "units": "m", "confidence": 0.8}, "transform": {"position": [0.56, 0.039065778668203634, -0.008594471307004801], "rotation": [0, 0, 0], "scale": [0.14, 2.2800000000000002, 0.14]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "tile_row_7", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "tile"}}, "material": "tile", "materialLayers": ["tile"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.01, "normalPattern": "glazed tile with grout grooves", "displacementPattern": "", "occlusionPattern": "grout-line occlusion", "edgeWearPattern": "worn tile edges", "notes": "ceramic surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(212, 106, 58, 1.0)", "secondaryAlbedo": "rgba(180, 83, 44, 1.0)", "materialClass": "ceramic", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_tile_row_7_33.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "tile_row_7", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "tile"}};
  (nodes["roof"] ?? root).add(node_tile_row_7_33);
  nodes["tile_row_7"] = node_tile_row_7_33;
  const mesh_tile_row_7_33Geometry = endpoint_tile_row_7_33
    ? new THREE.CylinderGeometry(endpoint_tile_row_7_33.endRadius, endpoint_tile_row_7_33.baseRadius, endpoint_tile_row_7_33.length, 16, 6)
    : new THREE.CylinderGeometry(0.5, 0.5, 1, 24, 8);
  if (!endpoint_tile_row_7_33) {
    mesh_tile_row_7_33Geometry.scale(0.14, 2.2800000000000002, 0.14);
  }
  const mesh_tile_row_7_33 = new THREE.Mesh(
    mesh_tile_row_7_33Geometry,
    materialMap["tile"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_tile_row_7_33.name = "Barrel tile row";
  if (endpoint_tile_row_7_33) {
    mesh_tile_row_7_33.position.copy(endpoint_tile_row_7_33.midpoint);
    mesh_tile_row_7_33.quaternion.copy(endpoint_tile_row_7_33.quaternion);
  }
  mesh_tile_row_7_33.castShadow = options.castShadow ?? true;
  mesh_tile_row_7_33.receiveShadow = options.receiveShadow ?? true;
  mesh_tile_row_7_33.userData.sculptComponent = {"id": "tile_row_7", "name": "Barrel tile row", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "roof", "attachment": {"parentId": "roof", "parentSocket": "roof-surface", "localStart": [0.56, 0.039065778668203564, -1.1485944713070049], "localEnd": [0.56, 0.0390657786682037, 1.1314055286929954], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.07, "endRadius": 0.07, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.14, "height": 2.2800000000000002, "depth": 0.14, "units": "m", "confidence": 0.8}, "transform": {"position": [0.56, 0.039065778668203634, -0.008594471307004801], "rotation": [0, 0, 0], "scale": [0.14, 2.2800000000000002, 0.14]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "tile_row_7", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "tile"}}, "material": "tile", "materialLayers": ["tile"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.01, "normalPattern": "glazed tile with grout grooves", "displacementPattern": "", "occlusionPattern": "grout-line occlusion", "edgeWearPattern": "worn tile edges", "notes": "ceramic surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(212, 106, 58, 1.0)", "secondaryAlbedo": "rgba(180, 83, 44, 1.0)", "materialClass": "ceramic", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_tile_row_7_33.add(mesh_tile_row_7_33);
  meshes["tile_row_7"] = mesh_tile_row_7_33;
  colliders["tile_row_7"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["tile_row_7"] ??= [];
  destructionGroups["tile_row_7"].push(node_tile_row_7_33);

  const attachment_tile_row_8_34 = {"parentId": "roof", "parentSocket": "roof-surface", "localStart": [0.7840000000000003, 0.039065778668203564, -1.1485944713070049], "localEnd": [0.7840000000000003, 0.0390657786682037, 1.1314055286929954], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.07, "endRadius": 0.07, "evidenceRefs": ["full-object"]};
  const endpoint_tile_row_8_34 = makeAttachmentEndpoint(attachment_tile_row_8_34);
  const node_tile_row_8_34 = new THREE.Group();
  node_tile_row_8_34.name = "Barrel tile row__pivot";
  node_tile_row_8_34.scale.set(1, 1, 1);
  if (endpoint_tile_row_8_34) {
    node_tile_row_8_34.position.copy(endpoint_tile_row_8_34.start);
    node_tile_row_8_34.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_tile_row_8_34.position.set(0.7840000000000003, 0.039065778668203634, -0.008594471307004801);
    node_tile_row_8_34.rotation.set(0.0, 0.0, 0.0);
  }
  node_tile_row_8_34.userData.sculptComponent = {"id": "tile_row_8", "name": "Barrel tile row", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "roof", "attachment": {"parentId": "roof", "parentSocket": "roof-surface", "localStart": [0.7840000000000003, 0.039065778668203564, -1.1485944713070049], "localEnd": [0.7840000000000003, 0.0390657786682037, 1.1314055286929954], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.07, "endRadius": 0.07, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.14, "height": 2.2800000000000002, "depth": 0.14, "units": "m", "confidence": 0.8}, "transform": {"position": [0.7840000000000003, 0.039065778668203634, -0.008594471307004801], "rotation": [0, 0, 0], "scale": [0.14, 2.2800000000000002, 0.14]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "tile_row_8", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "tile"}}, "material": "tile", "materialLayers": ["tile"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.01, "normalPattern": "glazed tile with grout grooves", "displacementPattern": "", "occlusionPattern": "grout-line occlusion", "edgeWearPattern": "worn tile edges", "notes": "ceramic surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(212, 106, 58, 1.0)", "secondaryAlbedo": "rgba(180, 83, 44, 1.0)", "materialClass": "ceramic", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_tile_row_8_34.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "tile_row_8", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "tile"}};
  (nodes["roof"] ?? root).add(node_tile_row_8_34);
  nodes["tile_row_8"] = node_tile_row_8_34;
  const mesh_tile_row_8_34Geometry = endpoint_tile_row_8_34
    ? new THREE.CylinderGeometry(endpoint_tile_row_8_34.endRadius, endpoint_tile_row_8_34.baseRadius, endpoint_tile_row_8_34.length, 16, 6)
    : new THREE.CylinderGeometry(0.5, 0.5, 1, 24, 8);
  if (!endpoint_tile_row_8_34) {
    mesh_tile_row_8_34Geometry.scale(0.14, 2.2800000000000002, 0.14);
  }
  const mesh_tile_row_8_34 = new THREE.Mesh(
    mesh_tile_row_8_34Geometry,
    materialMap["tile"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_tile_row_8_34.name = "Barrel tile row";
  if (endpoint_tile_row_8_34) {
    mesh_tile_row_8_34.position.copy(endpoint_tile_row_8_34.midpoint);
    mesh_tile_row_8_34.quaternion.copy(endpoint_tile_row_8_34.quaternion);
  }
  mesh_tile_row_8_34.castShadow = options.castShadow ?? true;
  mesh_tile_row_8_34.receiveShadow = options.receiveShadow ?? true;
  mesh_tile_row_8_34.userData.sculptComponent = {"id": "tile_row_8", "name": "Barrel tile row", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "roof", "attachment": {"parentId": "roof", "parentSocket": "roof-surface", "localStart": [0.7840000000000003, 0.039065778668203564, -1.1485944713070049], "localEnd": [0.7840000000000003, 0.0390657786682037, 1.1314055286929954], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.07, "endRadius": 0.07, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.14, "height": 2.2800000000000002, "depth": 0.14, "units": "m", "confidence": 0.8}, "transform": {"position": [0.7840000000000003, 0.039065778668203634, -0.008594471307004801], "rotation": [0, 0, 0], "scale": [0.14, 2.2800000000000002, 0.14]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "tile_row_8", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "tile"}}, "material": "tile", "materialLayers": ["tile"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.01, "normalPattern": "glazed tile with grout grooves", "displacementPattern": "", "occlusionPattern": "grout-line occlusion", "edgeWearPattern": "worn tile edges", "notes": "ceramic surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(212, 106, 58, 1.0)", "secondaryAlbedo": "rgba(180, 83, 44, 1.0)", "materialClass": "ceramic", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_tile_row_8_34.add(mesh_tile_row_8_34);
  meshes["tile_row_8"] = mesh_tile_row_8_34;
  colliders["tile_row_8"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["tile_row_8"] ??= [];
  destructionGroups["tile_row_8"].push(node_tile_row_8_34);

  const attachment_tile_row_9_35 = {"parentId": "roof", "parentSocket": "roof-surface", "localStart": [1.008, 0.039065778668203564, -1.1485944713070049], "localEnd": [1.008, 0.0390657786682037, 1.1314055286929954], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.07, "endRadius": 0.07, "evidenceRefs": ["full-object"]};
  const endpoint_tile_row_9_35 = makeAttachmentEndpoint(attachment_tile_row_9_35);
  const node_tile_row_9_35 = new THREE.Group();
  node_tile_row_9_35.name = "Barrel tile row__pivot";
  node_tile_row_9_35.scale.set(1, 1, 1);
  if (endpoint_tile_row_9_35) {
    node_tile_row_9_35.position.copy(endpoint_tile_row_9_35.start);
    node_tile_row_9_35.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_tile_row_9_35.position.set(1.008, 0.039065778668203634, -0.008594471307004801);
    node_tile_row_9_35.rotation.set(0.0, 0.0, 0.0);
  }
  node_tile_row_9_35.userData.sculptComponent = {"id": "tile_row_9", "name": "Barrel tile row", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "roof", "attachment": {"parentId": "roof", "parentSocket": "roof-surface", "localStart": [1.008, 0.039065778668203564, -1.1485944713070049], "localEnd": [1.008, 0.0390657786682037, 1.1314055286929954], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.07, "endRadius": 0.07, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.14, "height": 2.2800000000000002, "depth": 0.14, "units": "m", "confidence": 0.8}, "transform": {"position": [1.008, 0.039065778668203634, -0.008594471307004801], "rotation": [0, 0, 0], "scale": [0.14, 2.2800000000000002, 0.14]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "tile_row_9", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "tile"}}, "material": "tile", "materialLayers": ["tile"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.01, "normalPattern": "glazed tile with grout grooves", "displacementPattern": "", "occlusionPattern": "grout-line occlusion", "edgeWearPattern": "worn tile edges", "notes": "ceramic surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(212, 106, 58, 1.0)", "secondaryAlbedo": "rgba(180, 83, 44, 1.0)", "materialClass": "ceramic", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_tile_row_9_35.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "tile_row_9", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "tile"}};
  (nodes["roof"] ?? root).add(node_tile_row_9_35);
  nodes["tile_row_9"] = node_tile_row_9_35;
  const mesh_tile_row_9_35Geometry = endpoint_tile_row_9_35
    ? new THREE.CylinderGeometry(endpoint_tile_row_9_35.endRadius, endpoint_tile_row_9_35.baseRadius, endpoint_tile_row_9_35.length, 16, 6)
    : new THREE.CylinderGeometry(0.5, 0.5, 1, 24, 8);
  if (!endpoint_tile_row_9_35) {
    mesh_tile_row_9_35Geometry.scale(0.14, 2.2800000000000002, 0.14);
  }
  const mesh_tile_row_9_35 = new THREE.Mesh(
    mesh_tile_row_9_35Geometry,
    materialMap["tile"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_tile_row_9_35.name = "Barrel tile row";
  if (endpoint_tile_row_9_35) {
    mesh_tile_row_9_35.position.copy(endpoint_tile_row_9_35.midpoint);
    mesh_tile_row_9_35.quaternion.copy(endpoint_tile_row_9_35.quaternion);
  }
  mesh_tile_row_9_35.castShadow = options.castShadow ?? true;
  mesh_tile_row_9_35.receiveShadow = options.receiveShadow ?? true;
  mesh_tile_row_9_35.userData.sculptComponent = {"id": "tile_row_9", "name": "Barrel tile row", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "roof", "attachment": {"parentId": "roof", "parentSocket": "roof-surface", "localStart": [1.008, 0.039065778668203564, -1.1485944713070049], "localEnd": [1.008, 0.0390657786682037, 1.1314055286929954], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.07, "endRadius": 0.07, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.14, "height": 2.2800000000000002, "depth": 0.14, "units": "m", "confidence": 0.8}, "transform": {"position": [1.008, 0.039065778668203634, -0.008594471307004801], "rotation": [0, 0, 0], "scale": [0.14, 2.2800000000000002, 0.14]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "tile_row_9", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "tile"}}, "material": "tile", "materialLayers": ["tile"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.01, "normalPattern": "glazed tile with grout grooves", "displacementPattern": "", "occlusionPattern": "grout-line occlusion", "edgeWearPattern": "worn tile edges", "notes": "ceramic surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(212, 106, 58, 1.0)", "secondaryAlbedo": "rgba(180, 83, 44, 1.0)", "materialClass": "ceramic", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_tile_row_9_35.add(mesh_tile_row_9_35);
  meshes["tile_row_9"] = mesh_tile_row_9_35;
  colliders["tile_row_9"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["tile_row_9"] ??= [];
  destructionGroups["tile_row_9"].push(node_tile_row_9_35);

  const attachment_ridge_36 = {"parentId": "roof", "parentSocket": "roof-surface", "localStart": [1.1400000000000001, 0.09043727761689167, -1.2178756499812475], "localEnd": [-1.1400000000000001, 0.09043727761689181, -1.2178756499812475], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.07, "endRadius": 0.07, "evidenceRefs": ["full-object"]};
  const endpoint_ridge_36 = makeAttachmentEndpoint(attachment_ridge_36);
  const node_ridge_36 = new THREE.Group();
  node_ridge_36.name = "Back ridge cap__pivot";
  node_ridge_36.scale.set(1, 1, 1);
  if (endpoint_ridge_36) {
    node_ridge_36.position.copy(endpoint_ridge_36.start);
    node_ridge_36.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_ridge_36.position.set(0.0, 0.09043727761689174, -1.2178756499812475);
    node_ridge_36.rotation.set(0.0, 0.0, 0.0);
  }
  node_ridge_36.userData.sculptComponent = {"id": "ridge", "name": "Back ridge cap", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "roof", "attachment": {"parentId": "roof", "parentSocket": "roof-surface", "localStart": [1.1400000000000001, 0.09043727761689167, -1.2178756499812475], "localEnd": [-1.1400000000000001, 0.09043727761689181, -1.2178756499812475], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.07, "endRadius": 0.07, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.14, "height": 2.2800000000000002, "depth": 0.14, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, 0.09043727761689174, -1.2178756499812475], "rotation": [0, 0, 0], "scale": [0.14, 2.2800000000000002, 0.14]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "ridge", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "tile"}}, "material": "tile", "materialLayers": ["tile"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.01, "normalPattern": "glazed tile with grout grooves", "displacementPattern": "", "occlusionPattern": "grout-line occlusion", "edgeWearPattern": "worn tile edges", "notes": "ceramic surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(212, 106, 58, 1.0)", "secondaryAlbedo": "rgba(180, 83, 44, 1.0)", "materialClass": "ceramic", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_ridge_36.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "ridge", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "tile"}};
  (nodes["roof"] ?? root).add(node_ridge_36);
  nodes["ridge"] = node_ridge_36;
  const mesh_ridge_36Geometry = endpoint_ridge_36
    ? new THREE.CylinderGeometry(endpoint_ridge_36.endRadius, endpoint_ridge_36.baseRadius, endpoint_ridge_36.length, 16, 6)
    : new THREE.CylinderGeometry(0.5, 0.5, 1, 24, 8);
  if (!endpoint_ridge_36) {
    mesh_ridge_36Geometry.scale(0.14, 2.2800000000000002, 0.14);
  }
  const mesh_ridge_36 = new THREE.Mesh(
    mesh_ridge_36Geometry,
    materialMap["tile"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_ridge_36.name = "Back ridge cap";
  if (endpoint_ridge_36) {
    mesh_ridge_36.position.copy(endpoint_ridge_36.midpoint);
    mesh_ridge_36.quaternion.copy(endpoint_ridge_36.quaternion);
  }
  mesh_ridge_36.castShadow = options.castShadow ?? true;
  mesh_ridge_36.receiveShadow = options.receiveShadow ?? true;
  mesh_ridge_36.userData.sculptComponent = {"id": "ridge", "name": "Back ridge cap", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "roof", "attachment": {"parentId": "roof", "parentSocket": "roof-surface", "localStart": [1.1400000000000001, 0.09043727761689167, -1.2178756499812475], "localEnd": [-1.1400000000000001, 0.09043727761689181, -1.2178756499812475], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.07, "endRadius": 0.07, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.14, "height": 2.2800000000000002, "depth": 0.14, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, 0.09043727761689174, -1.2178756499812475], "rotation": [0, 0, 0], "scale": [0.14, 2.2800000000000002, 0.14]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "ridge", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "tile"}}, "material": "tile", "materialLayers": ["tile"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.01, "normalPattern": "glazed tile with grout grooves", "displacementPattern": "", "occlusionPattern": "grout-line occlusion", "edgeWearPattern": "worn tile edges", "notes": "ceramic surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(212, 106, 58, 1.0)", "secondaryAlbedo": "rgba(180, 83, 44, 1.0)", "materialClass": "ceramic", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_ridge_36.add(mesh_ridge_36);
  meshes["ridge"] = mesh_ridge_36;
  colliders["ridge"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["ridge"] ??= [];
  destructionGroups["ridge"].push(node_ridge_36);

  const endpoint_door_brace_0_37 = makeAttachmentEndpoint(null);
  const node_door_brace_0_37 = new THREE.Group();
  node_door_brace_0_37.name = "Door batten__pivot";
  node_door_brace_0_37.scale.set(1, 1, 1);
  if (endpoint_door_brace_0_37) {
    node_door_brace_0_37.position.copy(endpoint_door_brace_0_37.start);
    node_door_brace_0_37.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_door_brace_0_37.position.set(0.017398621364449213, -0.55, 0.03601788409410708);
    node_door_brace_0_37.rotation.set(-0.0, 0.0, -0.0);
  }
  node_door_brace_0_37.userData.sculptComponent = {"id": "door_brace_0", "name": "Door batten", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "door", "attachment": null, "dimensions": {"width": 0.56, "height": 0.08, "depth": 0.04, "units": "m", "confidence": 0.8}, "transform": {"position": [0.017398621364449213, -0.55, 0.03601788409410708], "rotation": [-0.0, 0.0, -0.0], "scale": [0.56, 0.08, 0.04]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "door_brace_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wood_dark"}}, "material": "wood_dark", "materialLayers": ["wood_dark"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(138, 82, 37, 1.0)", "secondaryAlbedo": "rgba(138, 82, 37, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}, "uvContract": {"status": "unwrapped", "strategy": "generated procedural coordinates", "materialId": "wood_dark"}, "materialRegions": [{"regionId": "wood_dark", "materialId": "wood_dark", "profileId": "wood.varnished", "crop": {"path": "D:\\Project\\game\\avorialife\\tools\\img2threejs\\tam\\/lab-i2t/tam/material-evidence/03-wood_dark.png", "bbox": {"x": 505, "y": 287, "width": 50, "height": 10}, "sourceWidth": 768, "sourceHeight": 512, "loaderWarnings": [], "coverage": 0.0013}}]};
  node_door_brace_0_37.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "door_brace_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wood_dark"}};
  (nodes["door"] ?? root).add(node_door_brace_0_37);
  nodes["door_brace_0"] = node_door_brace_0_37;
  const mesh_door_brace_0_37Geometry = endpoint_door_brace_0_37
    ? new THREE.CylinderGeometry(endpoint_door_brace_0_37.endRadius, endpoint_door_brace_0_37.baseRadius, endpoint_door_brace_0_37.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_door_brace_0_37) {
    mesh_door_brace_0_37Geometry.scale(0.56, 0.08, 0.04);
  }
  const mesh_door_brace_0_37 = new THREE.Mesh(
    mesh_door_brace_0_37Geometry,
    materialMap["wood_dark"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_door_brace_0_37.name = "Door batten";
  if (endpoint_door_brace_0_37) {
    mesh_door_brace_0_37.position.copy(endpoint_door_brace_0_37.midpoint);
    mesh_door_brace_0_37.quaternion.copy(endpoint_door_brace_0_37.quaternion);
  }
  mesh_door_brace_0_37.castShadow = options.castShadow ?? true;
  mesh_door_brace_0_37.receiveShadow = options.receiveShadow ?? true;
  mesh_door_brace_0_37.userData.sculptComponent = {"id": "door_brace_0", "name": "Door batten", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "door", "attachment": null, "dimensions": {"width": 0.56, "height": 0.08, "depth": 0.04, "units": "m", "confidence": 0.8}, "transform": {"position": [0.017398621364449213, -0.55, 0.03601788409410708], "rotation": [-0.0, 0.0, -0.0], "scale": [0.56, 0.08, 0.04]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "door_brace_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wood_dark"}}, "material": "wood_dark", "materialLayers": ["wood_dark"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(138, 82, 37, 1.0)", "secondaryAlbedo": "rgba(138, 82, 37, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}, "uvContract": {"status": "unwrapped", "strategy": "generated procedural coordinates", "materialId": "wood_dark"}, "materialRegions": [{"regionId": "wood_dark", "materialId": "wood_dark", "profileId": "wood.varnished", "crop": {"path": "D:\\Project\\game\\avorialife\\tools\\img2threejs\\tam\\/lab-i2t/tam/material-evidence/03-wood_dark.png", "bbox": {"x": 505, "y": 287, "width": 50, "height": 10}, "sourceWidth": 768, "sourceHeight": 512, "loaderWarnings": [], "coverage": 0.0013}}]};
  node_door_brace_0_37.add(mesh_door_brace_0_37);
  meshes["door_brace_0"] = mesh_door_brace_0_37;
  colliders["door_brace_0"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["door_brace_0"] ??= [];
  destructionGroups["door_brace_0"].push(node_door_brace_0_37);

  const endpoint_door_brace_1_38 = makeAttachmentEndpoint(null);
  const node_door_brace_1_38 = new THREE.Group();
  node_door_brace_1_38.name = "Door batten__pivot";
  node_door_brace_1_38.scale.set(1, 1, 1);
  if (endpoint_door_brace_1_38) {
    node_door_brace_1_38.position.copy(endpoint_door_brace_1_38.start);
    node_door_brace_1_38.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_door_brace_1_38.position.set(0.017398621364449213, 0.0, 0.03601788409410708);
    node_door_brace_1_38.rotation.set(-0.0, 0.0, -0.0);
  }
  node_door_brace_1_38.userData.sculptComponent = {"id": "door_brace_1", "name": "Door batten", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "door", "attachment": null, "dimensions": {"width": 0.56, "height": 0.08, "depth": 0.04, "units": "m", "confidence": 0.8}, "transform": {"position": [0.017398621364449213, 0.0, 0.03601788409410708], "rotation": [-0.0, 0.0, -0.0], "scale": [0.56, 0.08, 0.04]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "door_brace_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wood_dark"}}, "material": "wood_dark", "materialLayers": ["wood_dark"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(138, 82, 37, 1.0)", "secondaryAlbedo": "rgba(138, 82, 37, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_door_brace_1_38.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "door_brace_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wood_dark"}};
  (nodes["door"] ?? root).add(node_door_brace_1_38);
  nodes["door_brace_1"] = node_door_brace_1_38;
  const mesh_door_brace_1_38Geometry = endpoint_door_brace_1_38
    ? new THREE.CylinderGeometry(endpoint_door_brace_1_38.endRadius, endpoint_door_brace_1_38.baseRadius, endpoint_door_brace_1_38.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_door_brace_1_38) {
    mesh_door_brace_1_38Geometry.scale(0.56, 0.08, 0.04);
  }
  const mesh_door_brace_1_38 = new THREE.Mesh(
    mesh_door_brace_1_38Geometry,
    materialMap["wood_dark"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_door_brace_1_38.name = "Door batten";
  if (endpoint_door_brace_1_38) {
    mesh_door_brace_1_38.position.copy(endpoint_door_brace_1_38.midpoint);
    mesh_door_brace_1_38.quaternion.copy(endpoint_door_brace_1_38.quaternion);
  }
  mesh_door_brace_1_38.castShadow = options.castShadow ?? true;
  mesh_door_brace_1_38.receiveShadow = options.receiveShadow ?? true;
  mesh_door_brace_1_38.userData.sculptComponent = {"id": "door_brace_1", "name": "Door batten", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "door", "attachment": null, "dimensions": {"width": 0.56, "height": 0.08, "depth": 0.04, "units": "m", "confidence": 0.8}, "transform": {"position": [0.017398621364449213, 0.0, 0.03601788409410708], "rotation": [-0.0, 0.0, -0.0], "scale": [0.56, 0.08, 0.04]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "door_brace_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wood_dark"}}, "material": "wood_dark", "materialLayers": ["wood_dark"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(138, 82, 37, 1.0)", "secondaryAlbedo": "rgba(138, 82, 37, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_door_brace_1_38.add(mesh_door_brace_1_38);
  meshes["door_brace_1"] = mesh_door_brace_1_38;
  colliders["door_brace_1"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["door_brace_1"] ??= [];
  destructionGroups["door_brace_1"].push(node_door_brace_1_38);

  const endpoint_door_brace_2_39 = makeAttachmentEndpoint(null);
  const node_door_brace_2_39 = new THREE.Group();
  node_door_brace_2_39.name = "Door batten__pivot";
  node_door_brace_2_39.scale.set(1, 1, 1);
  if (endpoint_door_brace_2_39) {
    node_door_brace_2_39.position.copy(endpoint_door_brace_2_39.start);
    node_door_brace_2_39.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_door_brace_2_39.position.set(0.017398621364449213, 0.55, 0.03601788409410708);
    node_door_brace_2_39.rotation.set(-0.0, 0.0, -0.0);
  }
  node_door_brace_2_39.userData.sculptComponent = {"id": "door_brace_2", "name": "Door batten", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "door", "attachment": null, "dimensions": {"width": 0.56, "height": 0.08, "depth": 0.04, "units": "m", "confidence": 0.8}, "transform": {"position": [0.017398621364449213, 0.55, 0.03601788409410708], "rotation": [-0.0, 0.0, -0.0], "scale": [0.56, 0.08, 0.04]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "door_brace_2", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wood_dark"}}, "material": "wood_dark", "materialLayers": ["wood_dark"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(138, 82, 37, 1.0)", "secondaryAlbedo": "rgba(138, 82, 37, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_door_brace_2_39.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "door_brace_2", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wood_dark"}};
  (nodes["door"] ?? root).add(node_door_brace_2_39);
  nodes["door_brace_2"] = node_door_brace_2_39;
  const mesh_door_brace_2_39Geometry = endpoint_door_brace_2_39
    ? new THREE.CylinderGeometry(endpoint_door_brace_2_39.endRadius, endpoint_door_brace_2_39.baseRadius, endpoint_door_brace_2_39.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_door_brace_2_39) {
    mesh_door_brace_2_39Geometry.scale(0.56, 0.08, 0.04);
  }
  const mesh_door_brace_2_39 = new THREE.Mesh(
    mesh_door_brace_2_39Geometry,
    materialMap["wood_dark"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_door_brace_2_39.name = "Door batten";
  if (endpoint_door_brace_2_39) {
    mesh_door_brace_2_39.position.copy(endpoint_door_brace_2_39.midpoint);
    mesh_door_brace_2_39.quaternion.copy(endpoint_door_brace_2_39.quaternion);
  }
  mesh_door_brace_2_39.castShadow = options.castShadow ?? true;
  mesh_door_brace_2_39.receiveShadow = options.receiveShadow ?? true;
  mesh_door_brace_2_39.userData.sculptComponent = {"id": "door_brace_2", "name": "Door batten", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "door", "attachment": null, "dimensions": {"width": 0.56, "height": 0.08, "depth": 0.04, "units": "m", "confidence": 0.8}, "transform": {"position": [0.017398621364449213, 0.55, 0.03601788409410708], "rotation": [-0.0, 0.0, -0.0], "scale": [0.56, 0.08, 0.04]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "door_brace_2", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wood_dark"}}, "material": "wood_dark", "materialLayers": ["wood_dark"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(138, 82, 37, 1.0)", "secondaryAlbedo": "rgba(138, 82, 37, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_door_brace_2_39.add(mesh_door_brace_2_39);
  meshes["door_brace_2"] = mesh_door_brace_2_39;
  colliders["door_brace_2"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["door_brace_2"] ??= [];
  destructionGroups["door_brace_2"].push(node_door_brace_2_39);

  const endpoint_door_ring_40 = makeAttachmentEndpoint(null);
  const node_door_ring_40 = new THREE.Group();
  node_door_ring_40.name = "Iron door ring__pivot";
  node_door_ring_40.scale.set(1, 1, 1);
  if (endpoint_door_ring_40) {
    node_door_ring_40.position.copy(endpoint_door_ring_40.start);
    node_door_ring_40.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_door_ring_40.position.set(0.22702014819886424, 0.0, 0.07913186660104593);
    node_door_ring_40.rotation.set(-0.0, 0.0, -0.0);
  }
  node_door_ring_40.userData.sculptComponent = {"id": "door_ring", "name": "Iron door ring", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "torus", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "door", "attachment": null, "dimensions": {"width": 0.14, "height": 0.14, "depth": 0.03, "units": "m", "confidence": 0.8}, "transform": {"position": [0.22702014819886424, 0.0, 0.07913186660104593], "rotation": [-0.0, 0.0, -0.0], "scale": [0.14, 0.14, 0.03]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "door_ring", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "iron"}}, "material": "iron", "materialLayers": ["iron"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(90, 85, 80, 1.0)", "secondaryAlbedo": "rgba(90, 85, 80, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}, "uvContract": {"status": "unwrapped", "strategy": "generated procedural coordinates", "materialId": "iron"}, "materialRegions": [{"regionId": "iron", "materialId": "iron", "profileId": "metal.steel-brushed", "crop": {"path": "D:\\Project\\game\\avorialife\\tools\\img2threejs\\tam\\/lab-i2t/tam/material-evidence/14-iron.png", "bbox": {"x": 548, "y": 292, "width": 18, "height": 30}, "sourceWidth": 768, "sourceHeight": 512, "loaderWarnings": [], "coverage": 0.0014}}]};
  node_door_ring_40.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "door_ring", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "iron"}};
  (nodes["door"] ?? root).add(node_door_ring_40);
  nodes["door_ring"] = node_door_ring_40;
  const mesh_door_ring_40Geometry = endpoint_door_ring_40
    ? new THREE.CylinderGeometry(endpoint_door_ring_40.endRadius, endpoint_door_ring_40.baseRadius, endpoint_door_ring_40.length, 16, 6)
    : new THREE.TorusGeometry(0.45, 0.08, 12, 48);
  if (!endpoint_door_ring_40) {
    mesh_door_ring_40Geometry.scale(0.14, 0.14, 0.03);
  }
  const mesh_door_ring_40 = new THREE.Mesh(
    mesh_door_ring_40Geometry,
    materialMap["iron"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_door_ring_40.name = "Iron door ring";
  if (endpoint_door_ring_40) {
    mesh_door_ring_40.position.copy(endpoint_door_ring_40.midpoint);
    mesh_door_ring_40.quaternion.copy(endpoint_door_ring_40.quaternion);
  }
  mesh_door_ring_40.castShadow = options.castShadow ?? true;
  mesh_door_ring_40.receiveShadow = options.receiveShadow ?? true;
  mesh_door_ring_40.userData.sculptComponent = {"id": "door_ring", "name": "Iron door ring", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "torus", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "door", "attachment": null, "dimensions": {"width": 0.14, "height": 0.14, "depth": 0.03, "units": "m", "confidence": 0.8}, "transform": {"position": [0.22702014819886424, 0.0, 0.07913186660104593], "rotation": [-0.0, 0.0, -0.0], "scale": [0.14, 0.14, 0.03]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "door_ring", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "iron"}}, "material": "iron", "materialLayers": ["iron"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(90, 85, 80, 1.0)", "secondaryAlbedo": "rgba(90, 85, 80, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}, "uvContract": {"status": "unwrapped", "strategy": "generated procedural coordinates", "materialId": "iron"}, "materialRegions": [{"regionId": "iron", "materialId": "iron", "profileId": "metal.steel-brushed", "crop": {"path": "D:\\Project\\game\\avorialife\\tools\\img2threejs\\tam\\/lab-i2t/tam/material-evidence/14-iron.png", "bbox": {"x": 548, "y": 292, "width": 18, "height": 30}, "sourceWidth": 768, "sourceHeight": 512, "loaderWarnings": [], "coverage": 0.0014}}]};
  node_door_ring_40.add(mesh_door_ring_40);
  meshes["door_ring"] = mesh_door_ring_40;
  colliders["door_ring"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["door_ring"] ??= [];
  destructionGroups["door_ring"].push(node_door_ring_40);

  const endpoint_jar_41 = makeAttachmentEndpoint(null);
  const node_jar_41 = new THREE.Group();
  node_jar_41.name = "Big glazed water jar (chum)__pivot";
  node_jar_41.scale.set(1, 1, 1);
  if (endpoint_jar_41) {
    node_jar_41.position.copy(endpoint_jar_41.start);
    node_jar_41.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_jar_41.position.set(0.18, 0.54, -0.3500000000000001);
    node_jar_41.rotation.set(-0.0, 0.0, -0.0);
  }
  node_jar_41.userData.sculptComponent = {"id": "jar", "name": "Big glazed water jar (chum)", "level": "meso", "role": "body", "importance": 0.9, "confidence": 0.8, "primitive": "ellipsoid", "topologyClass": "continuous-sculpt", "topologyRationale": "lathed glazed jar", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "base", "attachment": null, "dimensions": {"width": 0.62, "height": 0.78, "depth": 0.62, "units": "m", "confidence": 0.8}, "transform": {"position": [0.18, 0.54, -0.3500000000000001], "rotation": [-0.0, 0.0, -0.0], "scale": [0.62, 0.78, 0.62]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "jar", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "jar"}}, "material": "jar", "materialLayers": ["jar"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "glaze-drip", "kind": "gloss", "description": "darker glaze drips from the shoulder"}], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.01, "normalPattern": "glazed tile with grout grooves", "displacementPattern": "", "occlusionPattern": "grout-line occlusion", "edgeWearPattern": "worn tile edges", "notes": "ceramic surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(142, 63, 34, 1.0)", "secondaryAlbedo": "rgba(110, 44, 22, 1.0)", "materialClass": "ceramic", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}, "uvContract": {"status": "unwrapped", "strategy": "generated procedural coordinates", "materialId": "jar"}, "materialRegions": [{"regionId": "jar", "materialId": "jar", "profileId": "ceramic.glazed", "crop": {"path": "D:\\Project\\game\\avorialife\\tools\\img2threejs\\tam\\/lab-i2t/tam/material-evidence/07-jar.png", "bbox": {"x": 400, "y": 290, "width": 60, "height": 60}, "sourceWidth": 768, "sourceHeight": 512, "loaderWarnings": [], "coverage": 0.0092}}]};
  node_jar_41.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "jar", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "jar"}};
  (nodes["base"] ?? root).add(node_jar_41);
  nodes["jar"] = node_jar_41;
  const mesh_jar_41Geometry = endpoint_jar_41
    ? new THREE.CylinderGeometry(endpoint_jar_41.endRadius, endpoint_jar_41.baseRadius, endpoint_jar_41.length, 16, 6)
    : new THREE.SphereGeometry(0.5, 32, 20);
  if (!endpoint_jar_41) {
    mesh_jar_41Geometry.scale(0.62, 0.78, 0.62);
  }
  const mesh_jar_41 = new THREE.Mesh(
    mesh_jar_41Geometry,
    materialMap["jar"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_jar_41.name = "Big glazed water jar (chum)";
  if (endpoint_jar_41) {
    mesh_jar_41.position.copy(endpoint_jar_41.midpoint);
    mesh_jar_41.quaternion.copy(endpoint_jar_41.quaternion);
  }
  mesh_jar_41.castShadow = options.castShadow ?? true;
  mesh_jar_41.receiveShadow = options.receiveShadow ?? true;
  mesh_jar_41.userData.sculptComponent = {"id": "jar", "name": "Big glazed water jar (chum)", "level": "meso", "role": "body", "importance": 0.9, "confidence": 0.8, "primitive": "ellipsoid", "topologyClass": "continuous-sculpt", "topologyRationale": "lathed glazed jar", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "base", "attachment": null, "dimensions": {"width": 0.62, "height": 0.78, "depth": 0.62, "units": "m", "confidence": 0.8}, "transform": {"position": [0.18, 0.54, -0.3500000000000001], "rotation": [-0.0, 0.0, -0.0], "scale": [0.62, 0.78, 0.62]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "jar", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "jar"}}, "material": "jar", "materialLayers": ["jar"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "glaze-drip", "kind": "gloss", "description": "darker glaze drips from the shoulder"}], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.01, "normalPattern": "glazed tile with grout grooves", "displacementPattern": "", "occlusionPattern": "grout-line occlusion", "edgeWearPattern": "worn tile edges", "notes": "ceramic surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(142, 63, 34, 1.0)", "secondaryAlbedo": "rgba(110, 44, 22, 1.0)", "materialClass": "ceramic", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}, "uvContract": {"status": "unwrapped", "strategy": "generated procedural coordinates", "materialId": "jar"}, "materialRegions": [{"regionId": "jar", "materialId": "jar", "profileId": "ceramic.glazed", "crop": {"path": "D:\\Project\\game\\avorialife\\tools\\img2threejs\\tam\\/lab-i2t/tam/material-evidence/07-jar.png", "bbox": {"x": 400, "y": 290, "width": 60, "height": 60}, "sourceWidth": 768, "sourceHeight": 512, "loaderWarnings": [], "coverage": 0.0092}}]};
  node_jar_41.add(mesh_jar_41);
  meshes["jar"] = mesh_jar_41;
  colliders["jar"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["jar"] ??= [];
  destructionGroups["jar"].push(node_jar_41);

  const attachment_jar_rim_42 = {"parentId": "jar", "parentSocket": "jar-surface", "localStart": [0.0, 0.35, 0.0], "localEnd": [0.0, 0.41000000000000003, 0.0], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.2, "endRadius": 0.2, "evidenceRefs": ["full-object"]};
  const endpoint_jar_rim_42 = makeAttachmentEndpoint(attachment_jar_rim_42);
  const node_jar_rim_42 = new THREE.Group();
  node_jar_rim_42.name = "Jar mouth rim__pivot";
  node_jar_rim_42.scale.set(1, 1, 1);
  if (endpoint_jar_rim_42) {
    node_jar_rim_42.position.copy(endpoint_jar_rim_42.start);
    node_jar_rim_42.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_jar_rim_42.position.set(0.0, 0.38, 0.0);
    node_jar_rim_42.rotation.set(0.0, 0.0, 0.0);
  }
  node_jar_rim_42.userData.sculptComponent = {"id": "jar_rim", "name": "Jar mouth rim", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "jar", "attachment": {"parentId": "jar", "parentSocket": "jar-surface", "localStart": [0.0, 0.35, 0.0], "localEnd": [0.0, 0.41000000000000003, 0.0], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.2, "endRadius": 0.2, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.4, "height": 0.06, "depth": 0.4, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, 0.38, 0.0], "rotation": [0, 0, 0], "scale": [0.4, 0.06, 0.4]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "jar_rim", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "jar"}}, "material": "jar", "materialLayers": ["jar"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.01, "normalPattern": "glazed tile with grout grooves", "displacementPattern": "", "occlusionPattern": "grout-line occlusion", "edgeWearPattern": "worn tile edges", "notes": "ceramic surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(142, 63, 34, 1.0)", "secondaryAlbedo": "rgba(110, 44, 22, 1.0)", "materialClass": "ceramic", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_jar_rim_42.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "jar_rim", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "jar"}};
  (nodes["jar"] ?? root).add(node_jar_rim_42);
  nodes["jar_rim"] = node_jar_rim_42;
  const mesh_jar_rim_42Geometry = endpoint_jar_rim_42
    ? new THREE.CylinderGeometry(endpoint_jar_rim_42.endRadius, endpoint_jar_rim_42.baseRadius, endpoint_jar_rim_42.length, 16, 6)
    : new THREE.CylinderGeometry(0.5, 0.5, 1, 24, 8);
  if (!endpoint_jar_rim_42) {
    mesh_jar_rim_42Geometry.scale(0.4, 0.06, 0.4);
  }
  const mesh_jar_rim_42 = new THREE.Mesh(
    mesh_jar_rim_42Geometry,
    materialMap["jar"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_jar_rim_42.name = "Jar mouth rim";
  if (endpoint_jar_rim_42) {
    mesh_jar_rim_42.position.copy(endpoint_jar_rim_42.midpoint);
    mesh_jar_rim_42.quaternion.copy(endpoint_jar_rim_42.quaternion);
  }
  mesh_jar_rim_42.castShadow = options.castShadow ?? true;
  mesh_jar_rim_42.receiveShadow = options.receiveShadow ?? true;
  mesh_jar_rim_42.userData.sculptComponent = {"id": "jar_rim", "name": "Jar mouth rim", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "jar", "attachment": {"parentId": "jar", "parentSocket": "jar-surface", "localStart": [0.0, 0.35, 0.0], "localEnd": [0.0, 0.41000000000000003, 0.0], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.2, "endRadius": 0.2, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.4, "height": 0.06, "depth": 0.4, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, 0.38, 0.0], "rotation": [0, 0, 0], "scale": [0.4, 0.06, 0.4]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "jar_rim", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "jar"}}, "material": "jar", "materialLayers": ["jar"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.01, "normalPattern": "glazed tile with grout grooves", "displacementPattern": "", "occlusionPattern": "grout-line occlusion", "edgeWearPattern": "worn tile edges", "notes": "ceramic surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(142, 63, 34, 1.0)", "secondaryAlbedo": "rgba(110, 44, 22, 1.0)", "materialClass": "ceramic", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_jar_rim_42.add(mesh_jar_rim_42);
  meshes["jar_rim"] = mesh_jar_rim_42;
  colliders["jar_rim"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["jar_rim"] ??= [];
  destructionGroups["jar_rim"].push(node_jar_rim_42);

  const endpoint_ladle_bowl_43 = makeAttachmentEndpoint(null);
  const node_ladle_bowl_43 = new THREE.Group();
  node_ladle_bowl_43.name = "Coconut ladle bowl__pivot";
  node_ladle_bowl_43.scale.set(1, 1, 1);
  if (endpoint_ladle_bowl_43) {
    node_ladle_bowl_43.position.copy(endpoint_ladle_bowl_43.start);
    node_ladle_bowl_43.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_ladle_bowl_43.position.set(-0.06, 0.4600000000000001, 0.050000000000000044);
    node_ladle_bowl_43.rotation.set(-0.0, 0.0, -0.0);
  }
  node_ladle_bowl_43.userData.sculptComponent = {"id": "ladle_bowl", "name": "Coconut ladle bowl", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "ellipsoid", "topologyClass": "continuous-sculpt", "topologyRationale": "shell bowl", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "jar", "attachment": null, "dimensions": {"width": 0.2, "height": 0.12, "depth": 0.2, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.06, 0.4600000000000001, 0.050000000000000044], "rotation": [-0.0, 0.0, -0.0], "scale": [0.2, 0.12, 0.2]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "ladle_bowl", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "ladle"}}, "material": "ladle", "materialLayers": ["ladle"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(107, 66, 38, 1.0)", "secondaryAlbedo": "rgba(107, 66, 38, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}, "uvContract": {"status": "unwrapped", "strategy": "generated procedural coordinates", "materialId": "ladle"}, "materialRegions": [{"regionId": "ladle", "materialId": "ladle", "profileId": "wood.varnished", "crop": {"path": "D:\\Project\\game\\avorialife\\tools\\img2threejs\\tam\\/lab-i2t/tam/material-evidence/08-ladle.png", "bbox": {"x": 430, "y": 238, "width": 25, "height": 18}, "sourceWidth": 768, "sourceHeight": 512, "loaderWarnings": [], "coverage": 0.0011}}]};
  node_ladle_bowl_43.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "ladle_bowl", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "ladle"}};
  (nodes["jar"] ?? root).add(node_ladle_bowl_43);
  nodes["ladle_bowl"] = node_ladle_bowl_43;
  const mesh_ladle_bowl_43Geometry = endpoint_ladle_bowl_43
    ? new THREE.CylinderGeometry(endpoint_ladle_bowl_43.endRadius, endpoint_ladle_bowl_43.baseRadius, endpoint_ladle_bowl_43.length, 16, 6)
    : new THREE.SphereGeometry(0.5, 32, 20);
  if (!endpoint_ladle_bowl_43) {
    mesh_ladle_bowl_43Geometry.scale(0.2, 0.12, 0.2);
  }
  const mesh_ladle_bowl_43 = new THREE.Mesh(
    mesh_ladle_bowl_43Geometry,
    materialMap["ladle"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_ladle_bowl_43.name = "Coconut ladle bowl";
  if (endpoint_ladle_bowl_43) {
    mesh_ladle_bowl_43.position.copy(endpoint_ladle_bowl_43.midpoint);
    mesh_ladle_bowl_43.quaternion.copy(endpoint_ladle_bowl_43.quaternion);
  }
  mesh_ladle_bowl_43.castShadow = options.castShadow ?? true;
  mesh_ladle_bowl_43.receiveShadow = options.receiveShadow ?? true;
  mesh_ladle_bowl_43.userData.sculptComponent = {"id": "ladle_bowl", "name": "Coconut ladle bowl", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "ellipsoid", "topologyClass": "continuous-sculpt", "topologyRationale": "shell bowl", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "jar", "attachment": null, "dimensions": {"width": 0.2, "height": 0.12, "depth": 0.2, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.06, 0.4600000000000001, 0.050000000000000044], "rotation": [-0.0, 0.0, -0.0], "scale": [0.2, 0.12, 0.2]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "ladle_bowl", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "ladle"}}, "material": "ladle", "materialLayers": ["ladle"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(107, 66, 38, 1.0)", "secondaryAlbedo": "rgba(107, 66, 38, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}, "uvContract": {"status": "unwrapped", "strategy": "generated procedural coordinates", "materialId": "ladle"}, "materialRegions": [{"regionId": "ladle", "materialId": "ladle", "profileId": "wood.varnished", "crop": {"path": "D:\\Project\\game\\avorialife\\tools\\img2threejs\\tam\\/lab-i2t/tam/material-evidence/08-ladle.png", "bbox": {"x": 430, "y": 238, "width": 25, "height": 18}, "sourceWidth": 768, "sourceHeight": 512, "loaderWarnings": [], "coverage": 0.0011}}]};
  node_ladle_bowl_43.add(mesh_ladle_bowl_43);
  meshes["ladle_bowl"] = mesh_ladle_bowl_43;
  colliders["ladle_bowl"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["ladle_bowl"] ??= [];
  destructionGroups["ladle_bowl"].push(node_ladle_bowl_43);

  const attachment_ladle_handle_44 = {"parentId": "ladle_bowl", "parentSocket": "ladle_bowl-surface", "localStart": [0.48222810542766115, -0.06185098981363075, 0.10000000000000009], "localEnd": [-0.0022281054276611922, 0.06185098981363075, 0.10000000000000009], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.015, "endRadius": 0.015, "evidenceRefs": ["full-object"]};
  const endpoint_ladle_handle_44 = makeAttachmentEndpoint(attachment_ladle_handle_44);
  const node_ladle_handle_44 = new THREE.Group();
  node_ladle_handle_44.name = "Ladle bamboo handle__pivot";
  node_ladle_handle_44.scale.set(1, 1, 1);
  if (endpoint_ladle_handle_44) {
    node_ladle_handle_44.position.copy(endpoint_ladle_handle_44.start);
    node_ladle_handle_44.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_ladle_handle_44.position.set(0.24, 0.0, 0.10000000000000009);
    node_ladle_handle_44.rotation.set(0.0, 0.0, 0.0);
  }
  node_ladle_handle_44.userData.sculptComponent = {"id": "ladle_handle", "name": "Ladle bamboo handle", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "ladle_bowl", "attachment": {"parentId": "ladle_bowl", "parentSocket": "ladle_bowl-surface", "localStart": [0.48222810542766115, -0.06185098981363075, 0.10000000000000009], "localEnd": [-0.0022281054276611922, 0.06185098981363075, 0.10000000000000009], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.015, "endRadius": 0.015, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.03, "height": 0.5, "depth": 0.03, "units": "m", "confidence": 0.8}, "transform": {"position": [0.24, 0.0, 0.10000000000000009], "rotation": [0, 0, 0], "scale": [0.03, 0.5, 0.03]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "ladle_handle", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "pipe"}}, "material": "pipe", "materialLayers": ["pipe"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(216, 178, 90, 1.0)", "secondaryAlbedo": "rgba(216, 178, 90, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_ladle_handle_44.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "ladle_handle", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "pipe"}};
  (nodes["ladle_bowl"] ?? root).add(node_ladle_handle_44);
  nodes["ladle_handle"] = node_ladle_handle_44;
  const mesh_ladle_handle_44Geometry = endpoint_ladle_handle_44
    ? new THREE.CylinderGeometry(endpoint_ladle_handle_44.endRadius, endpoint_ladle_handle_44.baseRadius, endpoint_ladle_handle_44.length, 16, 6)
    : new THREE.CylinderGeometry(0.5, 0.5, 1, 24, 8);
  if (!endpoint_ladle_handle_44) {
    mesh_ladle_handle_44Geometry.scale(0.03, 0.5, 0.03);
  }
  const mesh_ladle_handle_44 = new THREE.Mesh(
    mesh_ladle_handle_44Geometry,
    materialMap["pipe"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_ladle_handle_44.name = "Ladle bamboo handle";
  if (endpoint_ladle_handle_44) {
    mesh_ladle_handle_44.position.copy(endpoint_ladle_handle_44.midpoint);
    mesh_ladle_handle_44.quaternion.copy(endpoint_ladle_handle_44.quaternion);
  }
  mesh_ladle_handle_44.castShadow = options.castShadow ?? true;
  mesh_ladle_handle_44.receiveShadow = options.receiveShadow ?? true;
  mesh_ladle_handle_44.userData.sculptComponent = {"id": "ladle_handle", "name": "Ladle bamboo handle", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "ladle_bowl", "attachment": {"parentId": "ladle_bowl", "parentSocket": "ladle_bowl-surface", "localStart": [0.48222810542766115, -0.06185098981363075, 0.10000000000000009], "localEnd": [-0.0022281054276611922, 0.06185098981363075, 0.10000000000000009], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.015, "endRadius": 0.015, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.03, "height": 0.5, "depth": 0.03, "units": "m", "confidence": 0.8}, "transform": {"position": [0.24, 0.0, 0.10000000000000009], "rotation": [0, 0, 0], "scale": [0.03, 0.5, 0.03]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "ladle_handle", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "pipe"}}, "material": "pipe", "materialLayers": ["pipe"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(216, 178, 90, 1.0)", "secondaryAlbedo": "rgba(216, 178, 90, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_ladle_handle_44.add(mesh_ladle_handle_44);
  meshes["ladle_handle"] = mesh_ladle_handle_44;
  colliders["ladle_handle"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["ladle_handle"] ??= [];
  destructionGroups["ladle_handle"].push(node_ladle_handle_44);

  const attachment_bucket_45 = {"parentId": "floor_in", "parentSocket": "floor_in-surface", "localStart": [0.42, 0.009999999999999981, 0.25], "localEnd": [0.42, 0.30999999999999994, 0.25], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.16, "endRadius": 0.16, "evidenceRefs": ["full-object"]};
  const endpoint_bucket_45 = makeAttachmentEndpoint(attachment_bucket_45);
  const node_bucket_45 = new THREE.Group();
  node_bucket_45.name = "Red plastic bucket__pivot";
  node_bucket_45.scale.set(1, 1, 1);
  if (endpoint_bucket_45) {
    node_bucket_45.position.copy(endpoint_bucket_45.start);
    node_bucket_45.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_bucket_45.position.set(0.42, 0.15999999999999998, 0.25);
    node_bucket_45.rotation.set(0.0, 0.0, 0.0);
  }
  node_bucket_45.userData.sculptComponent = {"id": "bucket", "name": "Red plastic bucket", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "floor_in", "attachment": {"parentId": "floor_in", "parentSocket": "floor_in-surface", "localStart": [0.42, 0.009999999999999981, 0.25], "localEnd": [0.42, 0.30999999999999994, 0.25], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.16, "endRadius": 0.16, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.32, "height": 0.3, "depth": 0.32, "units": "m", "confidence": 0.8}, "transform": {"position": [0.42, 0.15999999999999998, 0.25], "rotation": [0, 0, 0], "scale": [0.32, 0.3, 0.32]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "bucket", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "bucket"}}, "material": "bucket", "materialLayers": ["bucket"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.002, "normalPattern": "moulded plastic", "displacementPattern": "", "occlusionPattern": "contact shadow", "edgeWearPattern": "scuffs", "notes": "plastic surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(216, 50, 46, 1.0)", "secondaryAlbedo": "rgba(216, 50, 46, 1.0)", "materialClass": "plastic", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}, "uvContract": {"status": "unwrapped", "strategy": "generated procedural coordinates", "materialId": "bucket"}, "materialRegions": [{"regionId": "bucket", "materialId": "bucket", "profileId": "plastic.glossy", "crop": {"path": "D:\\Project\\game\\avorialife\\tools\\img2threejs\\tam\\/lab-i2t/tam/material-evidence/09-bucket.png", "bbox": {"x": 445, "y": 370, "width": 40, "height": 35}, "sourceWidth": 768, "sourceHeight": 512, "loaderWarnings": [], "coverage": 0.0036}}]};
  node_bucket_45.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "bucket", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "bucket"}};
  (nodes["floor_in"] ?? root).add(node_bucket_45);
  nodes["bucket"] = node_bucket_45;
  const mesh_bucket_45Geometry = endpoint_bucket_45
    ? new THREE.CylinderGeometry(endpoint_bucket_45.endRadius, endpoint_bucket_45.baseRadius, endpoint_bucket_45.length, 16, 6)
    : new THREE.CylinderGeometry(0.5, 0.5, 1, 24, 8);
  if (!endpoint_bucket_45) {
    mesh_bucket_45Geometry.scale(0.32, 0.3, 0.32);
  }
  const mesh_bucket_45 = new THREE.Mesh(
    mesh_bucket_45Geometry,
    materialMap["bucket"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_bucket_45.name = "Red plastic bucket";
  if (endpoint_bucket_45) {
    mesh_bucket_45.position.copy(endpoint_bucket_45.midpoint);
    mesh_bucket_45.quaternion.copy(endpoint_bucket_45.quaternion);
  }
  mesh_bucket_45.castShadow = options.castShadow ?? true;
  mesh_bucket_45.receiveShadow = options.receiveShadow ?? true;
  mesh_bucket_45.userData.sculptComponent = {"id": "bucket", "name": "Red plastic bucket", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "floor_in", "attachment": {"parentId": "floor_in", "parentSocket": "floor_in-surface", "localStart": [0.42, 0.009999999999999981, 0.25], "localEnd": [0.42, 0.30999999999999994, 0.25], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.16, "endRadius": 0.16, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.32, "height": 0.3, "depth": 0.32, "units": "m", "confidence": 0.8}, "transform": {"position": [0.42, 0.15999999999999998, 0.25], "rotation": [0, 0, 0], "scale": [0.32, 0.3, 0.32]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "bucket", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "bucket"}}, "material": "bucket", "materialLayers": ["bucket"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.002, "normalPattern": "moulded plastic", "displacementPattern": "", "occlusionPattern": "contact shadow", "edgeWearPattern": "scuffs", "notes": "plastic surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(216, 50, 46, 1.0)", "secondaryAlbedo": "rgba(216, 50, 46, 1.0)", "materialClass": "plastic", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}, "uvContract": {"status": "unwrapped", "strategy": "generated procedural coordinates", "materialId": "bucket"}, "materialRegions": [{"regionId": "bucket", "materialId": "bucket", "profileId": "plastic.glossy", "crop": {"path": "D:\\Project\\game\\avorialife\\tools\\img2threejs\\tam\\/lab-i2t/tam/material-evidence/09-bucket.png", "bbox": {"x": 445, "y": 370, "width": 40, "height": 35}, "sourceWidth": 768, "sourceHeight": 512, "loaderWarnings": [], "coverage": 0.0036}}]};
  node_bucket_45.add(mesh_bucket_45);
  meshes["bucket"] = mesh_bucket_45;
  colliders["bucket"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["bucket"] ??= [];
  destructionGroups["bucket"].push(node_bucket_45);

  const endpoint_stool_top_46 = makeAttachmentEndpoint(null);
  const node_stool_top_46 = new THREE.Group();
  node_stool_top_46.name = "Small wooden stool top__pivot";
  node_stool_top_46.scale.set(1, 1, 1);
  if (endpoint_stool_top_46) {
    node_stool_top_46.position.copy(endpoint_stool_top_46.start);
    node_stool_top_46.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_stool_top_46.position.set(-0.42, 0.37, -0.25);
    node_stool_top_46.rotation.set(-0.0, 0.0, -0.0);
  }
  node_stool_top_46.userData.sculptComponent = {"id": "stool_top", "name": "Small wooden stool top", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "floor_in", "attachment": null, "dimensions": {"width": 0.42, "height": 0.05, "depth": 0.3, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.42, 0.37, -0.25], "rotation": [-0.0, 0.0, -0.0], "scale": [0.42, 0.05, 0.3]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "stool_top", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wood"}}, "material": "wood", "materialLayers": ["wood"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(184, 116, 47, 1.0)", "secondaryAlbedo": "rgba(156, 95, 36, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_stool_top_46.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "stool_top", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wood"}};
  (nodes["floor_in"] ?? root).add(node_stool_top_46);
  nodes["stool_top"] = node_stool_top_46;
  const mesh_stool_top_46Geometry = endpoint_stool_top_46
    ? new THREE.CylinderGeometry(endpoint_stool_top_46.endRadius, endpoint_stool_top_46.baseRadius, endpoint_stool_top_46.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_stool_top_46) {
    mesh_stool_top_46Geometry.scale(0.42, 0.05, 0.3);
  }
  const mesh_stool_top_46 = new THREE.Mesh(
    mesh_stool_top_46Geometry,
    materialMap["wood"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_stool_top_46.name = "Small wooden stool top";
  if (endpoint_stool_top_46) {
    mesh_stool_top_46.position.copy(endpoint_stool_top_46.midpoint);
    mesh_stool_top_46.quaternion.copy(endpoint_stool_top_46.quaternion);
  }
  mesh_stool_top_46.castShadow = options.castShadow ?? true;
  mesh_stool_top_46.receiveShadow = options.receiveShadow ?? true;
  mesh_stool_top_46.userData.sculptComponent = {"id": "stool_top", "name": "Small wooden stool top", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "floor_in", "attachment": null, "dimensions": {"width": 0.42, "height": 0.05, "depth": 0.3, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.42, 0.37, -0.25], "rotation": [-0.0, 0.0, -0.0], "scale": [0.42, 0.05, 0.3]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "stool_top", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wood"}}, "material": "wood", "materialLayers": ["wood"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(184, 116, 47, 1.0)", "secondaryAlbedo": "rgba(156, 95, 36, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_stool_top_46.add(mesh_stool_top_46);
  meshes["stool_top"] = mesh_stool_top_46;
  colliders["stool_top"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["stool_top"] ??= [];
  destructionGroups["stool_top"].push(node_stool_top_46);

  const attachment_stool_leg_0_47 = {"parentId": "stool_top", "parentSocket": "stool_top-surface", "localStart": [-0.15999999999999998, -0.36, -0.10000000000000009], "localEnd": [-0.15999999999999998, 0.0, -0.10000000000000009], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.025, "endRadius": 0.025, "evidenceRefs": ["full-object"]};
  const endpoint_stool_leg_0_47 = makeAttachmentEndpoint(attachment_stool_leg_0_47);
  const node_stool_leg_0_47 = new THREE.Group();
  node_stool_leg_0_47.name = "Stool leg__pivot";
  node_stool_leg_0_47.scale.set(1, 1, 1);
  if (endpoint_stool_leg_0_47) {
    node_stool_leg_0_47.position.copy(endpoint_stool_leg_0_47.start);
    node_stool_leg_0_47.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_stool_leg_0_47.position.set(-0.15999999999999998, -0.18, -0.10000000000000009);
    node_stool_leg_0_47.rotation.set(0.0, 0.0, 0.0);
  }
  node_stool_leg_0_47.userData.sculptComponent = {"id": "stool_leg_0", "name": "Stool leg", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "stool_top", "attachment": {"parentId": "stool_top", "parentSocket": "stool_top-surface", "localStart": [-0.15999999999999998, -0.36, -0.10000000000000009], "localEnd": [-0.15999999999999998, 0.0, -0.10000000000000009], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.025, "endRadius": 0.025, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.05, "height": 0.36, "depth": 0.05, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.15999999999999998, -0.18, -0.10000000000000009], "rotation": [0, 0, 0], "scale": [0.05, 0.36, 0.05]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "stool_leg_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wood_dark"}}, "material": "wood_dark", "materialLayers": ["wood_dark"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(138, 82, 37, 1.0)", "secondaryAlbedo": "rgba(138, 82, 37, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_stool_leg_0_47.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "stool_leg_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wood_dark"}};
  (nodes["stool_top"] ?? root).add(node_stool_leg_0_47);
  nodes["stool_leg_0"] = node_stool_leg_0_47;
  const mesh_stool_leg_0_47Geometry = endpoint_stool_leg_0_47
    ? new THREE.CylinderGeometry(endpoint_stool_leg_0_47.endRadius, endpoint_stool_leg_0_47.baseRadius, endpoint_stool_leg_0_47.length, 16, 6)
    : new THREE.CylinderGeometry(0.5, 0.5, 1, 24, 8);
  if (!endpoint_stool_leg_0_47) {
    mesh_stool_leg_0_47Geometry.scale(0.05, 0.36, 0.05);
  }
  const mesh_stool_leg_0_47 = new THREE.Mesh(
    mesh_stool_leg_0_47Geometry,
    materialMap["wood_dark"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_stool_leg_0_47.name = "Stool leg";
  if (endpoint_stool_leg_0_47) {
    mesh_stool_leg_0_47.position.copy(endpoint_stool_leg_0_47.midpoint);
    mesh_stool_leg_0_47.quaternion.copy(endpoint_stool_leg_0_47.quaternion);
  }
  mesh_stool_leg_0_47.castShadow = options.castShadow ?? true;
  mesh_stool_leg_0_47.receiveShadow = options.receiveShadow ?? true;
  mesh_stool_leg_0_47.userData.sculptComponent = {"id": "stool_leg_0", "name": "Stool leg", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "stool_top", "attachment": {"parentId": "stool_top", "parentSocket": "stool_top-surface", "localStart": [-0.15999999999999998, -0.36, -0.10000000000000009], "localEnd": [-0.15999999999999998, 0.0, -0.10000000000000009], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.025, "endRadius": 0.025, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.05, "height": 0.36, "depth": 0.05, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.15999999999999998, -0.18, -0.10000000000000009], "rotation": [0, 0, 0], "scale": [0.05, 0.36, 0.05]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "stool_leg_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wood_dark"}}, "material": "wood_dark", "materialLayers": ["wood_dark"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(138, 82, 37, 1.0)", "secondaryAlbedo": "rgba(138, 82, 37, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_stool_leg_0_47.add(mesh_stool_leg_0_47);
  meshes["stool_leg_0"] = mesh_stool_leg_0_47;
  colliders["stool_leg_0"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["stool_leg_0"] ??= [];
  destructionGroups["stool_leg_0"].push(node_stool_leg_0_47);

  const attachment_stool_leg_1_48 = {"parentId": "stool_top", "parentSocket": "stool_top-surface", "localStart": [0.15999999999999998, -0.36, -0.10000000000000009], "localEnd": [0.15999999999999998, 0.0, -0.10000000000000009], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.025, "endRadius": 0.025, "evidenceRefs": ["full-object"]};
  const endpoint_stool_leg_1_48 = makeAttachmentEndpoint(attachment_stool_leg_1_48);
  const node_stool_leg_1_48 = new THREE.Group();
  node_stool_leg_1_48.name = "Stool leg__pivot";
  node_stool_leg_1_48.scale.set(1, 1, 1);
  if (endpoint_stool_leg_1_48) {
    node_stool_leg_1_48.position.copy(endpoint_stool_leg_1_48.start);
    node_stool_leg_1_48.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_stool_leg_1_48.position.set(0.15999999999999998, -0.18, -0.10000000000000009);
    node_stool_leg_1_48.rotation.set(0.0, 0.0, 0.0);
  }
  node_stool_leg_1_48.userData.sculptComponent = {"id": "stool_leg_1", "name": "Stool leg", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "stool_top", "attachment": {"parentId": "stool_top", "parentSocket": "stool_top-surface", "localStart": [0.15999999999999998, -0.36, -0.10000000000000009], "localEnd": [0.15999999999999998, 0.0, -0.10000000000000009], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.025, "endRadius": 0.025, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.05, "height": 0.36, "depth": 0.05, "units": "m", "confidence": 0.8}, "transform": {"position": [0.15999999999999998, -0.18, -0.10000000000000009], "rotation": [0, 0, 0], "scale": [0.05, 0.36, 0.05]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "stool_leg_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wood_dark"}}, "material": "wood_dark", "materialLayers": ["wood_dark"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(138, 82, 37, 1.0)", "secondaryAlbedo": "rgba(138, 82, 37, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_stool_leg_1_48.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "stool_leg_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wood_dark"}};
  (nodes["stool_top"] ?? root).add(node_stool_leg_1_48);
  nodes["stool_leg_1"] = node_stool_leg_1_48;
  const mesh_stool_leg_1_48Geometry = endpoint_stool_leg_1_48
    ? new THREE.CylinderGeometry(endpoint_stool_leg_1_48.endRadius, endpoint_stool_leg_1_48.baseRadius, endpoint_stool_leg_1_48.length, 16, 6)
    : new THREE.CylinderGeometry(0.5, 0.5, 1, 24, 8);
  if (!endpoint_stool_leg_1_48) {
    mesh_stool_leg_1_48Geometry.scale(0.05, 0.36, 0.05);
  }
  const mesh_stool_leg_1_48 = new THREE.Mesh(
    mesh_stool_leg_1_48Geometry,
    materialMap["wood_dark"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_stool_leg_1_48.name = "Stool leg";
  if (endpoint_stool_leg_1_48) {
    mesh_stool_leg_1_48.position.copy(endpoint_stool_leg_1_48.midpoint);
    mesh_stool_leg_1_48.quaternion.copy(endpoint_stool_leg_1_48.quaternion);
  }
  mesh_stool_leg_1_48.castShadow = options.castShadow ?? true;
  mesh_stool_leg_1_48.receiveShadow = options.receiveShadow ?? true;
  mesh_stool_leg_1_48.userData.sculptComponent = {"id": "stool_leg_1", "name": "Stool leg", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "stool_top", "attachment": {"parentId": "stool_top", "parentSocket": "stool_top-surface", "localStart": [0.15999999999999998, -0.36, -0.10000000000000009], "localEnd": [0.15999999999999998, 0.0, -0.10000000000000009], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.025, "endRadius": 0.025, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.05, "height": 0.36, "depth": 0.05, "units": "m", "confidence": 0.8}, "transform": {"position": [0.15999999999999998, -0.18, -0.10000000000000009], "rotation": [0, 0, 0], "scale": [0.05, 0.36, 0.05]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "stool_leg_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wood_dark"}}, "material": "wood_dark", "materialLayers": ["wood_dark"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(138, 82, 37, 1.0)", "secondaryAlbedo": "rgba(138, 82, 37, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_stool_leg_1_48.add(mesh_stool_leg_1_48);
  meshes["stool_leg_1"] = mesh_stool_leg_1_48;
  colliders["stool_leg_1"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["stool_leg_1"] ??= [];
  destructionGroups["stool_leg_1"].push(node_stool_leg_1_48);

  const attachment_stool_leg_2_49 = {"parentId": "stool_top", "parentSocket": "stool_top-surface", "localStart": [-0.15999999999999998, -0.36, 0.10000000000000009], "localEnd": [-0.15999999999999998, 0.0, 0.10000000000000009], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.025, "endRadius": 0.025, "evidenceRefs": ["full-object"]};
  const endpoint_stool_leg_2_49 = makeAttachmentEndpoint(attachment_stool_leg_2_49);
  const node_stool_leg_2_49 = new THREE.Group();
  node_stool_leg_2_49.name = "Stool leg__pivot";
  node_stool_leg_2_49.scale.set(1, 1, 1);
  if (endpoint_stool_leg_2_49) {
    node_stool_leg_2_49.position.copy(endpoint_stool_leg_2_49.start);
    node_stool_leg_2_49.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_stool_leg_2_49.position.set(-0.15999999999999998, -0.18, 0.10000000000000009);
    node_stool_leg_2_49.rotation.set(0.0, 0.0, 0.0);
  }
  node_stool_leg_2_49.userData.sculptComponent = {"id": "stool_leg_2", "name": "Stool leg", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "stool_top", "attachment": {"parentId": "stool_top", "parentSocket": "stool_top-surface", "localStart": [-0.15999999999999998, -0.36, 0.10000000000000009], "localEnd": [-0.15999999999999998, 0.0, 0.10000000000000009], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.025, "endRadius": 0.025, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.05, "height": 0.36, "depth": 0.05, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.15999999999999998, -0.18, 0.10000000000000009], "rotation": [0, 0, 0], "scale": [0.05, 0.36, 0.05]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "stool_leg_2", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wood_dark"}}, "material": "wood_dark", "materialLayers": ["wood_dark"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(138, 82, 37, 1.0)", "secondaryAlbedo": "rgba(138, 82, 37, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_stool_leg_2_49.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "stool_leg_2", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wood_dark"}};
  (nodes["stool_top"] ?? root).add(node_stool_leg_2_49);
  nodes["stool_leg_2"] = node_stool_leg_2_49;
  const mesh_stool_leg_2_49Geometry = endpoint_stool_leg_2_49
    ? new THREE.CylinderGeometry(endpoint_stool_leg_2_49.endRadius, endpoint_stool_leg_2_49.baseRadius, endpoint_stool_leg_2_49.length, 16, 6)
    : new THREE.CylinderGeometry(0.5, 0.5, 1, 24, 8);
  if (!endpoint_stool_leg_2_49) {
    mesh_stool_leg_2_49Geometry.scale(0.05, 0.36, 0.05);
  }
  const mesh_stool_leg_2_49 = new THREE.Mesh(
    mesh_stool_leg_2_49Geometry,
    materialMap["wood_dark"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_stool_leg_2_49.name = "Stool leg";
  if (endpoint_stool_leg_2_49) {
    mesh_stool_leg_2_49.position.copy(endpoint_stool_leg_2_49.midpoint);
    mesh_stool_leg_2_49.quaternion.copy(endpoint_stool_leg_2_49.quaternion);
  }
  mesh_stool_leg_2_49.castShadow = options.castShadow ?? true;
  mesh_stool_leg_2_49.receiveShadow = options.receiveShadow ?? true;
  mesh_stool_leg_2_49.userData.sculptComponent = {"id": "stool_leg_2", "name": "Stool leg", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "stool_top", "attachment": {"parentId": "stool_top", "parentSocket": "stool_top-surface", "localStart": [-0.15999999999999998, -0.36, 0.10000000000000009], "localEnd": [-0.15999999999999998, 0.0, 0.10000000000000009], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.025, "endRadius": 0.025, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.05, "height": 0.36, "depth": 0.05, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.15999999999999998, -0.18, 0.10000000000000009], "rotation": [0, 0, 0], "scale": [0.05, 0.36, 0.05]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "stool_leg_2", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wood_dark"}}, "material": "wood_dark", "materialLayers": ["wood_dark"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(138, 82, 37, 1.0)", "secondaryAlbedo": "rgba(138, 82, 37, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_stool_leg_2_49.add(mesh_stool_leg_2_49);
  meshes["stool_leg_2"] = mesh_stool_leg_2_49;
  colliders["stool_leg_2"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["stool_leg_2"] ??= [];
  destructionGroups["stool_leg_2"].push(node_stool_leg_2_49);

  const attachment_stool_leg_3_50 = {"parentId": "stool_top", "parentSocket": "stool_top-surface", "localStart": [0.15999999999999998, -0.36, 0.10000000000000009], "localEnd": [0.15999999999999998, 0.0, 0.10000000000000009], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.025, "endRadius": 0.025, "evidenceRefs": ["full-object"]};
  const endpoint_stool_leg_3_50 = makeAttachmentEndpoint(attachment_stool_leg_3_50);
  const node_stool_leg_3_50 = new THREE.Group();
  node_stool_leg_3_50.name = "Stool leg__pivot";
  node_stool_leg_3_50.scale.set(1, 1, 1);
  if (endpoint_stool_leg_3_50) {
    node_stool_leg_3_50.position.copy(endpoint_stool_leg_3_50.start);
    node_stool_leg_3_50.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_stool_leg_3_50.position.set(0.15999999999999998, -0.18, 0.10000000000000009);
    node_stool_leg_3_50.rotation.set(0.0, 0.0, 0.0);
  }
  node_stool_leg_3_50.userData.sculptComponent = {"id": "stool_leg_3", "name": "Stool leg", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "stool_top", "attachment": {"parentId": "stool_top", "parentSocket": "stool_top-surface", "localStart": [0.15999999999999998, -0.36, 0.10000000000000009], "localEnd": [0.15999999999999998, 0.0, 0.10000000000000009], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.025, "endRadius": 0.025, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.05, "height": 0.36, "depth": 0.05, "units": "m", "confidence": 0.8}, "transform": {"position": [0.15999999999999998, -0.18, 0.10000000000000009], "rotation": [0, 0, 0], "scale": [0.05, 0.36, 0.05]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "stool_leg_3", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wood_dark"}}, "material": "wood_dark", "materialLayers": ["wood_dark"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(138, 82, 37, 1.0)", "secondaryAlbedo": "rgba(138, 82, 37, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_stool_leg_3_50.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "stool_leg_3", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wood_dark"}};
  (nodes["stool_top"] ?? root).add(node_stool_leg_3_50);
  nodes["stool_leg_3"] = node_stool_leg_3_50;
  const mesh_stool_leg_3_50Geometry = endpoint_stool_leg_3_50
    ? new THREE.CylinderGeometry(endpoint_stool_leg_3_50.endRadius, endpoint_stool_leg_3_50.baseRadius, endpoint_stool_leg_3_50.length, 16, 6)
    : new THREE.CylinderGeometry(0.5, 0.5, 1, 24, 8);
  if (!endpoint_stool_leg_3_50) {
    mesh_stool_leg_3_50Geometry.scale(0.05, 0.36, 0.05);
  }
  const mesh_stool_leg_3_50 = new THREE.Mesh(
    mesh_stool_leg_3_50Geometry,
    materialMap["wood_dark"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_stool_leg_3_50.name = "Stool leg";
  if (endpoint_stool_leg_3_50) {
    mesh_stool_leg_3_50.position.copy(endpoint_stool_leg_3_50.midpoint);
    mesh_stool_leg_3_50.quaternion.copy(endpoint_stool_leg_3_50.quaternion);
  }
  mesh_stool_leg_3_50.castShadow = options.castShadow ?? true;
  mesh_stool_leg_3_50.receiveShadow = options.receiveShadow ?? true;
  mesh_stool_leg_3_50.userData.sculptComponent = {"id": "stool_leg_3", "name": "Stool leg", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "stool_top", "attachment": {"parentId": "stool_top", "parentSocket": "stool_top-surface", "localStart": [0.15999999999999998, -0.36, 0.10000000000000009], "localEnd": [0.15999999999999998, 0.0, 0.10000000000000009], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.025, "endRadius": 0.025, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.05, "height": 0.36, "depth": 0.05, "units": "m", "confidence": 0.8}, "transform": {"position": [0.15999999999999998, -0.18, 0.10000000000000009], "rotation": [0, 0, 0], "scale": [0.05, 0.36, 0.05]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "stool_leg_3", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wood_dark"}}, "material": "wood_dark", "materialLayers": ["wood_dark"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(138, 82, 37, 1.0)", "secondaryAlbedo": "rgba(138, 82, 37, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_stool_leg_3_50.add(mesh_stool_leg_3_50);
  meshes["stool_leg_3"] = mesh_stool_leg_3_50;
  colliders["stool_leg_3"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["stool_leg_3"] ??= [];
  destructionGroups["stool_leg_3"].push(node_stool_leg_3_50);

  const attachment_dish_51 = {"parentId": "stool_top", "parentSocket": "stool_top-surface", "localStart": [-0.040000000000000036, 0.030000000000000034, 0.0], "localEnd": [-0.040000000000000036, 0.05000000000000004, 0.0], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.09, "endRadius": 0.09, "evidenceRefs": ["full-object"]};
  const endpoint_dish_51 = makeAttachmentEndpoint(attachment_dish_51);
  const node_dish_51 = new THREE.Group();
  node_dish_51.name = "Soap dish__pivot";
  node_dish_51.scale.set(1, 1, 1);
  if (endpoint_dish_51) {
    node_dish_51.position.copy(endpoint_dish_51.start);
    node_dish_51.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_dish_51.position.set(-0.040000000000000036, 0.040000000000000036, 0.0);
    node_dish_51.rotation.set(0.0, 0.0, 0.0);
  }
  node_dish_51.userData.sculptComponent = {"id": "dish", "name": "Soap dish", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "stool_top", "attachment": {"parentId": "stool_top", "parentSocket": "stool_top-surface", "localStart": [-0.040000000000000036, 0.030000000000000034, 0.0], "localEnd": [-0.040000000000000036, 0.05000000000000004, 0.0], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.09, "endRadius": 0.09, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.18, "height": 0.02, "depth": 0.18, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.040000000000000036, 0.040000000000000036, 0.0], "rotation": [0, 0, 0], "scale": [0.18, 0.02, 0.18]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "dish", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "dish"}}, "material": "dish", "materialLayers": ["dish"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.01, "normalPattern": "glazed tile with grout grooves", "displacementPattern": "", "occlusionPattern": "grout-line occlusion", "edgeWearPattern": "worn tile edges", "notes": "ceramic surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(233, 233, 230, 1.0)", "secondaryAlbedo": "rgba(233, 233, 230, 1.0)", "materialClass": "ceramic", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}, "uvContract": {"status": "unwrapped", "strategy": "generated procedural coordinates", "materialId": "dish"}, "materialRegions": [{"regionId": "dish", "materialId": "dish", "profileId": "ceramic.glazed", "crop": {"path": "D:\\Project\\game\\avorialife\\tools\\img2threejs\\tam\\/lab-i2t/tam/material-evidence/13-dish.png", "bbox": {"x": 325, "y": 354, "width": 30, "height": 8}, "sourceWidth": 768, "sourceHeight": 512, "loaderWarnings": [], "coverage": 0.0006}}]};
  node_dish_51.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "dish", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "dish"}};
  (nodes["stool_top"] ?? root).add(node_dish_51);
  nodes["dish"] = node_dish_51;
  const mesh_dish_51Geometry = endpoint_dish_51
    ? new THREE.CylinderGeometry(endpoint_dish_51.endRadius, endpoint_dish_51.baseRadius, endpoint_dish_51.length, 16, 6)
    : new THREE.CylinderGeometry(0.5, 0.5, 1, 24, 8);
  if (!endpoint_dish_51) {
    mesh_dish_51Geometry.scale(0.18, 0.02, 0.18);
  }
  const mesh_dish_51 = new THREE.Mesh(
    mesh_dish_51Geometry,
    materialMap["dish"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_dish_51.name = "Soap dish";
  if (endpoint_dish_51) {
    mesh_dish_51.position.copy(endpoint_dish_51.midpoint);
    mesh_dish_51.quaternion.copy(endpoint_dish_51.quaternion);
  }
  mesh_dish_51.castShadow = options.castShadow ?? true;
  mesh_dish_51.receiveShadow = options.receiveShadow ?? true;
  mesh_dish_51.userData.sculptComponent = {"id": "dish", "name": "Soap dish", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "stool_top", "attachment": {"parentId": "stool_top", "parentSocket": "stool_top-surface", "localStart": [-0.040000000000000036, 0.030000000000000034, 0.0], "localEnd": [-0.040000000000000036, 0.05000000000000004, 0.0], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.09, "endRadius": 0.09, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.18, "height": 0.02, "depth": 0.18, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.040000000000000036, 0.040000000000000036, 0.0], "rotation": [0, 0, 0], "scale": [0.18, 0.02, 0.18]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "dish", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "dish"}}, "material": "dish", "materialLayers": ["dish"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.01, "normalPattern": "glazed tile with grout grooves", "displacementPattern": "", "occlusionPattern": "grout-line occlusion", "edgeWearPattern": "worn tile edges", "notes": "ceramic surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(233, 233, 230, 1.0)", "secondaryAlbedo": "rgba(233, 233, 230, 1.0)", "materialClass": "ceramic", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}, "uvContract": {"status": "unwrapped", "strategy": "generated procedural coordinates", "materialId": "dish"}, "materialRegions": [{"regionId": "dish", "materialId": "dish", "profileId": "ceramic.glazed", "crop": {"path": "D:\\Project\\game\\avorialife\\tools\\img2threejs\\tam\\/lab-i2t/tam/material-evidence/13-dish.png", "bbox": {"x": 325, "y": 354, "width": 30, "height": 8}, "sourceWidth": 768, "sourceHeight": 512, "loaderWarnings": [], "coverage": 0.0006}}]};
  node_dish_51.add(mesh_dish_51);
  meshes["dish"] = mesh_dish_51;
  colliders["dish"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["dish"] ??= [];
  destructionGroups["dish"].push(node_dish_51);

  const endpoint_soap_52 = makeAttachmentEndpoint(null);
  const node_soap_52 = new THREE.Group();
  node_soap_52.name = "Soap bar__pivot";
  node_soap_52.scale.set(1, 1, 1);
  if (endpoint_soap_52) {
    node_soap_52.position.copy(endpoint_soap_52.start);
    node_soap_52.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_soap_52.position.set(-0.040000000000000036, 0.06999999999999995, 0.0);
    node_soap_52.rotation.set(-0.0, 0.0, -0.0);
  }
  node_soap_52.userData.sculptComponent = {"id": "soap", "name": "Soap bar", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "stool_top", "attachment": null, "dimensions": {"width": 0.1, "height": 0.05, "depth": 0.06, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.040000000000000036, 0.06999999999999995, 0.0], "rotation": [-0.0, 0.0, -0.0], "scale": [0.1, 0.05, 0.06]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "soap", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "soap"}}, "material": "soap", "materialLayers": ["soap"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.002, "normalPattern": "moulded plastic", "displacementPattern": "", "occlusionPattern": "contact shadow", "edgeWearPattern": "scuffs", "notes": "plastic surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(241, 215, 156, 1.0)", "secondaryAlbedo": "rgba(241, 215, 156, 1.0)", "materialClass": "plastic", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}, "uvContract": {"status": "unwrapped", "strategy": "generated procedural coordinates", "materialId": "soap"}, "materialRegions": [{"regionId": "soap", "materialId": "soap", "profileId": "plastic.matte", "crop": {"path": "D:\\Project\\game\\avorialife\\tools\\img2threejs\\tam\\/lab-i2t/tam/material-evidence/12-soap.png", "bbox": {"x": 330, "y": 346, "width": 20, "height": 8}, "sourceWidth": 768, "sourceHeight": 512, "loaderWarnings": [], "coverage": 0.0004}}]};
  node_soap_52.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "soap", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "soap"}};
  (nodes["stool_top"] ?? root).add(node_soap_52);
  nodes["soap"] = node_soap_52;
  const mesh_soap_52Geometry = endpoint_soap_52
    ? new THREE.CylinderGeometry(endpoint_soap_52.endRadius, endpoint_soap_52.baseRadius, endpoint_soap_52.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_soap_52) {
    mesh_soap_52Geometry.scale(0.1, 0.05, 0.06);
  }
  const mesh_soap_52 = new THREE.Mesh(
    mesh_soap_52Geometry,
    materialMap["soap"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_soap_52.name = "Soap bar";
  if (endpoint_soap_52) {
    mesh_soap_52.position.copy(endpoint_soap_52.midpoint);
    mesh_soap_52.quaternion.copy(endpoint_soap_52.quaternion);
  }
  mesh_soap_52.castShadow = options.castShadow ?? true;
  mesh_soap_52.receiveShadow = options.receiveShadow ?? true;
  mesh_soap_52.userData.sculptComponent = {"id": "soap", "name": "Soap bar", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "stool_top", "attachment": null, "dimensions": {"width": 0.1, "height": 0.05, "depth": 0.06, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.040000000000000036, 0.06999999999999995, 0.0], "rotation": [-0.0, 0.0, -0.0], "scale": [0.1, 0.05, 0.06]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "soap", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "soap"}}, "material": "soap", "materialLayers": ["soap"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.002, "normalPattern": "moulded plastic", "displacementPattern": "", "occlusionPattern": "contact shadow", "edgeWearPattern": "scuffs", "notes": "plastic surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(241, 215, 156, 1.0)", "secondaryAlbedo": "rgba(241, 215, 156, 1.0)", "materialClass": "plastic", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}, "uvContract": {"status": "unwrapped", "strategy": "generated procedural coordinates", "materialId": "soap"}, "materialRegions": [{"regionId": "soap", "materialId": "soap", "profileId": "plastic.matte", "crop": {"path": "D:\\Project\\game\\avorialife\\tools\\img2threejs\\tam\\/lab-i2t/tam/material-evidence/12-soap.png", "bbox": {"x": 330, "y": 346, "width": 20, "height": 8}, "sourceWidth": 768, "sourceHeight": 512, "loaderWarnings": [], "coverage": 0.0004}}]};
  node_soap_52.add(mesh_soap_52);
  meshes["soap"] = mesh_soap_52;
  colliders["soap"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["soap"] ??= [];
  destructionGroups["soap"].push(node_soap_52);

  const endpoint_towel_53 = makeAttachmentEndpoint(null);
  const node_towel_53 = new THREE.Group();
  node_towel_53.name = "Hanging towel__pivot";
  node_towel_53.scale.set(1, 1, 1);
  if (endpoint_towel_53) {
    node_towel_53.position.copy(endpoint_towel_53.start);
    node_towel_53.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_towel_53.position.set(-0.3, -0.07999999999999985, 0.06000000000000005);
    node_towel_53.rotation.set(-0.0, 0.0, -0.0);
  }
  node_towel_53.userData.sculptComponent = {"id": "towel", "name": "Hanging towel", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "wall_back", "attachment": null, "dimensions": {"width": 0.2, "height": 0.6, "depth": 0.02, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.3, -0.07999999999999985, 0.06000000000000005], "rotation": [-0.0, 0.0, -0.0], "scale": [0.2, 0.6, 0.02]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "towel", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "towel"}}, "material": "towel", "materialLayers": ["towel"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.005, "normalPattern": "woven canvas weave", "displacementPattern": "", "occlusionPattern": "fold occlusion", "edgeWearPattern": "frayed hem", "notes": "fabric surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(238, 228, 210, 1.0)", "secondaryAlbedo": "rgba(238, 228, 210, 1.0)", "materialClass": "fabric", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}, "uvContract": {"status": "unwrapped", "strategy": "generated procedural coordinates", "materialId": "towel"}, "materialRegions": [{"regionId": "towel", "materialId": "towel", "profileId": "fabric.woven-matte", "crop": {"path": "D:\\Project\\game\\avorialife\\tools\\img2threejs\\tam\\/lab-i2t/tam/material-evidence/10-towel.png", "bbox": {"x": 330, "y": 195, "width": 25, "height": 40}, "sourceWidth": 768, "sourceHeight": 512, "loaderWarnings": [], "coverage": 0.0025}}]};
  node_towel_53.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "towel", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "towel"}};
  (nodes["wall_back"] ?? root).add(node_towel_53);
  nodes["towel"] = node_towel_53;
  const mesh_towel_53Geometry = endpoint_towel_53
    ? new THREE.CylinderGeometry(endpoint_towel_53.endRadius, endpoint_towel_53.baseRadius, endpoint_towel_53.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_towel_53) {
    mesh_towel_53Geometry.scale(0.2, 0.6, 0.02);
  }
  const mesh_towel_53 = new THREE.Mesh(
    mesh_towel_53Geometry,
    materialMap["towel"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_towel_53.name = "Hanging towel";
  if (endpoint_towel_53) {
    mesh_towel_53.position.copy(endpoint_towel_53.midpoint);
    mesh_towel_53.quaternion.copy(endpoint_towel_53.quaternion);
  }
  mesh_towel_53.castShadow = options.castShadow ?? true;
  mesh_towel_53.receiveShadow = options.receiveShadow ?? true;
  mesh_towel_53.userData.sculptComponent = {"id": "towel", "name": "Hanging towel", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "wall_back", "attachment": null, "dimensions": {"width": 0.2, "height": 0.6, "depth": 0.02, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.3, -0.07999999999999985, 0.06000000000000005], "rotation": [-0.0, 0.0, -0.0], "scale": [0.2, 0.6, 0.02]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "towel", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "towel"}}, "material": "towel", "materialLayers": ["towel"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.005, "normalPattern": "woven canvas weave", "displacementPattern": "", "occlusionPattern": "fold occlusion", "edgeWearPattern": "frayed hem", "notes": "fabric surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(238, 228, 210, 1.0)", "secondaryAlbedo": "rgba(238, 228, 210, 1.0)", "materialClass": "fabric", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}, "uvContract": {"status": "unwrapped", "strategy": "generated procedural coordinates", "materialId": "towel"}, "materialRegions": [{"regionId": "towel", "materialId": "towel", "profileId": "fabric.woven-matte", "crop": {"path": "D:\\Project\\game\\avorialife\\tools\\img2threejs\\tam\\/lab-i2t/tam/material-evidence/10-towel.png", "bbox": {"x": 330, "y": 195, "width": 25, "height": 40}, "sourceWidth": 768, "sourceHeight": 512, "loaderWarnings": [], "coverage": 0.0025}}]};
  node_towel_53.add(mesh_towel_53);
  meshes["towel"] = mesh_towel_53;
  colliders["towel"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["towel"] ??= [];
  destructionGroups["towel"].push(node_towel_53);

  const endpoint_towel_stripe_0_54 = makeAttachmentEndpoint(null);
  const node_towel_stripe_0_54 = new THREE.Group();
  node_towel_stripe_0_54.name = "Towel stripe__pivot";
  node_towel_stripe_0_54.scale.set(1, 1, 1);
  if (endpoint_towel_stripe_0_54) {
    node_towel_stripe_0_54.position.copy(endpoint_towel_stripe_0_54.start);
    node_towel_stripe_0_54.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_towel_stripe_0_54.position.set(0.0, -0.20000000000000007, 0.0);
    node_towel_stripe_0_54.rotation.set(-0.0, 0.0, -0.0);
  }
  node_towel_stripe_0_54.userData.sculptComponent = {"id": "towel_stripe_0", "name": "Towel stripe", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "towel", "attachment": null, "dimensions": {"width": 0.205, "height": 0.02, "depth": 0.022, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, -0.20000000000000007, 0.0], "rotation": [-0.0, 0.0, -0.0], "scale": [0.205, 0.02, 0.022]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "towel_stripe_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "towel_stripe"}}, "material": "towel_stripe", "materialLayers": ["towel_stripe"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.005, "normalPattern": "woven canvas weave", "displacementPattern": "", "occlusionPattern": "fold occlusion", "edgeWearPattern": "frayed hem", "notes": "fabric surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(111, 143, 191, 1.0)", "secondaryAlbedo": "rgba(111, 143, 191, 1.0)", "materialClass": "fabric", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}, "uvContract": {"status": "unwrapped", "strategy": "generated procedural coordinates", "materialId": "towel_stripe"}, "materialRegions": [{"regionId": "towel_stripe", "materialId": "towel_stripe", "profileId": "fabric.woven-matte", "crop": {"path": "D:\\Project\\game\\avorialife\\tools\\img2threejs\\tam\\/lab-i2t/tam/material-evidence/11-towel_stripe.png", "bbox": {"x": 330, "y": 273, "width": 25, "height": 8}, "sourceWidth": 768, "sourceHeight": 512, "loaderWarnings": [], "coverage": 0.0005}}]};
  node_towel_stripe_0_54.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "towel_stripe_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "towel_stripe"}};
  (nodes["towel"] ?? root).add(node_towel_stripe_0_54);
  nodes["towel_stripe_0"] = node_towel_stripe_0_54;
  const mesh_towel_stripe_0_54Geometry = endpoint_towel_stripe_0_54
    ? new THREE.CylinderGeometry(endpoint_towel_stripe_0_54.endRadius, endpoint_towel_stripe_0_54.baseRadius, endpoint_towel_stripe_0_54.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_towel_stripe_0_54) {
    mesh_towel_stripe_0_54Geometry.scale(0.205, 0.02, 0.022);
  }
  const mesh_towel_stripe_0_54 = new THREE.Mesh(
    mesh_towel_stripe_0_54Geometry,
    materialMap["towel_stripe"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_towel_stripe_0_54.name = "Towel stripe";
  if (endpoint_towel_stripe_0_54) {
    mesh_towel_stripe_0_54.position.copy(endpoint_towel_stripe_0_54.midpoint);
    mesh_towel_stripe_0_54.quaternion.copy(endpoint_towel_stripe_0_54.quaternion);
  }
  mesh_towel_stripe_0_54.castShadow = options.castShadow ?? true;
  mesh_towel_stripe_0_54.receiveShadow = options.receiveShadow ?? true;
  mesh_towel_stripe_0_54.userData.sculptComponent = {"id": "towel_stripe_0", "name": "Towel stripe", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "towel", "attachment": null, "dimensions": {"width": 0.205, "height": 0.02, "depth": 0.022, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, -0.20000000000000007, 0.0], "rotation": [-0.0, 0.0, -0.0], "scale": [0.205, 0.02, 0.022]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "towel_stripe_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "towel_stripe"}}, "material": "towel_stripe", "materialLayers": ["towel_stripe"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.005, "normalPattern": "woven canvas weave", "displacementPattern": "", "occlusionPattern": "fold occlusion", "edgeWearPattern": "frayed hem", "notes": "fabric surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(111, 143, 191, 1.0)", "secondaryAlbedo": "rgba(111, 143, 191, 1.0)", "materialClass": "fabric", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}, "uvContract": {"status": "unwrapped", "strategy": "generated procedural coordinates", "materialId": "towel_stripe"}, "materialRegions": [{"regionId": "towel_stripe", "materialId": "towel_stripe", "profileId": "fabric.woven-matte", "crop": {"path": "D:\\Project\\game\\avorialife\\tools\\img2threejs\\tam\\/lab-i2t/tam/material-evidence/11-towel_stripe.png", "bbox": {"x": 330, "y": 273, "width": 25, "height": 8}, "sourceWidth": 768, "sourceHeight": 512, "loaderWarnings": [], "coverage": 0.0005}}]};
  node_towel_stripe_0_54.add(mesh_towel_stripe_0_54);
  meshes["towel_stripe_0"] = mesh_towel_stripe_0_54;
  colliders["towel_stripe_0"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["towel_stripe_0"] ??= [];
  destructionGroups["towel_stripe_0"].push(node_towel_stripe_0_54);

  const endpoint_towel_stripe_1_55 = makeAttachmentEndpoint(null);
  const node_towel_stripe_1_55 = new THREE.Group();
  node_towel_stripe_1_55.name = "Towel stripe__pivot";
  node_towel_stripe_1_55.scale.set(1, 1, 1);
  if (endpoint_towel_stripe_1_55) {
    node_towel_stripe_1_55.position.copy(endpoint_towel_stripe_1_55.start);
    node_towel_stripe_1_55.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_towel_stripe_1_55.position.set(0.0, -0.15000000000000013, 0.0);
    node_towel_stripe_1_55.rotation.set(-0.0, 0.0, -0.0);
  }
  node_towel_stripe_1_55.userData.sculptComponent = {"id": "towel_stripe_1", "name": "Towel stripe", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "towel", "attachment": null, "dimensions": {"width": 0.205, "height": 0.02, "depth": 0.022, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, -0.15000000000000013, 0.0], "rotation": [-0.0, 0.0, -0.0], "scale": [0.205, 0.02, 0.022]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "towel_stripe_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "towel_stripe"}}, "material": "towel_stripe", "materialLayers": ["towel_stripe"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.005, "normalPattern": "woven canvas weave", "displacementPattern": "", "occlusionPattern": "fold occlusion", "edgeWearPattern": "frayed hem", "notes": "fabric surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(111, 143, 191, 1.0)", "secondaryAlbedo": "rgba(111, 143, 191, 1.0)", "materialClass": "fabric", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_towel_stripe_1_55.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "towel_stripe_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "towel_stripe"}};
  (nodes["towel"] ?? root).add(node_towel_stripe_1_55);
  nodes["towel_stripe_1"] = node_towel_stripe_1_55;
  const mesh_towel_stripe_1_55Geometry = endpoint_towel_stripe_1_55
    ? new THREE.CylinderGeometry(endpoint_towel_stripe_1_55.endRadius, endpoint_towel_stripe_1_55.baseRadius, endpoint_towel_stripe_1_55.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_towel_stripe_1_55) {
    mesh_towel_stripe_1_55Geometry.scale(0.205, 0.02, 0.022);
  }
  const mesh_towel_stripe_1_55 = new THREE.Mesh(
    mesh_towel_stripe_1_55Geometry,
    materialMap["towel_stripe"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_towel_stripe_1_55.name = "Towel stripe";
  if (endpoint_towel_stripe_1_55) {
    mesh_towel_stripe_1_55.position.copy(endpoint_towel_stripe_1_55.midpoint);
    mesh_towel_stripe_1_55.quaternion.copy(endpoint_towel_stripe_1_55.quaternion);
  }
  mesh_towel_stripe_1_55.castShadow = options.castShadow ?? true;
  mesh_towel_stripe_1_55.receiveShadow = options.receiveShadow ?? true;
  mesh_towel_stripe_1_55.userData.sculptComponent = {"id": "towel_stripe_1", "name": "Towel stripe", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "towel", "attachment": null, "dimensions": {"width": 0.205, "height": 0.02, "depth": 0.022, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, -0.15000000000000013, 0.0], "rotation": [-0.0, 0.0, -0.0], "scale": [0.205, 0.02, 0.022]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "towel_stripe_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "towel_stripe"}}, "material": "towel_stripe", "materialLayers": ["towel_stripe"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.005, "normalPattern": "woven canvas weave", "displacementPattern": "", "occlusionPattern": "fold occlusion", "edgeWearPattern": "frayed hem", "notes": "fabric surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(111, 143, 191, 1.0)", "secondaryAlbedo": "rgba(111, 143, 191, 1.0)", "materialClass": "fabric", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_towel_stripe_1_55.add(mesh_towel_stripe_1_55);
  meshes["towel_stripe_1"] = mesh_towel_stripe_1_55;
  colliders["towel_stripe_1"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["towel_stripe_1"] ??= [];
  destructionGroups["towel_stripe_1"].push(node_towel_stripe_1_55);

  const attachment_peg_56 = {"parentId": "wall_back", "parentSocket": "wall_back-surface", "localStart": [-0.3, 0.22999999999999998, -0.019999999999999962], "localEnd": [-0.3, 0.22999999999999998, 0.10000000000000003], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.015, "endRadius": 0.015, "evidenceRefs": ["full-object"]};
  const endpoint_peg_56 = makeAttachmentEndpoint(attachment_peg_56);
  const node_peg_56 = new THREE.Group();
  node_peg_56.name = "Towel peg__pivot";
  node_peg_56.scale.set(1, 1, 1);
  if (endpoint_peg_56) {
    node_peg_56.position.copy(endpoint_peg_56.start);
    node_peg_56.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_peg_56.position.set(-0.3, 0.22999999999999998, 0.040000000000000036);
    node_peg_56.rotation.set(0.0, 0.0, 0.0);
  }
  node_peg_56.userData.sculptComponent = {"id": "peg", "name": "Towel peg", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "wall_back", "attachment": {"parentId": "wall_back", "parentSocket": "wall_back-surface", "localStart": [-0.3, 0.22999999999999998, -0.019999999999999962], "localEnd": [-0.3, 0.22999999999999998, 0.10000000000000003], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.015, "endRadius": 0.015, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.03, "height": 0.12, "depth": 0.03, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.3, 0.22999999999999998, 0.040000000000000036], "rotation": [0, 0, 0], "scale": [0.03, 0.12, 0.03]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "peg", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "iron"}}, "material": "iron", "materialLayers": ["iron"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(90, 85, 80, 1.0)", "secondaryAlbedo": "rgba(90, 85, 80, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_peg_56.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "peg", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "iron"}};
  (nodes["wall_back"] ?? root).add(node_peg_56);
  nodes["peg"] = node_peg_56;
  const mesh_peg_56Geometry = endpoint_peg_56
    ? new THREE.CylinderGeometry(endpoint_peg_56.endRadius, endpoint_peg_56.baseRadius, endpoint_peg_56.length, 16, 6)
    : new THREE.CylinderGeometry(0.5, 0.5, 1, 24, 8);
  if (!endpoint_peg_56) {
    mesh_peg_56Geometry.scale(0.03, 0.12, 0.03);
  }
  const mesh_peg_56 = new THREE.Mesh(
    mesh_peg_56Geometry,
    materialMap["iron"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_peg_56.name = "Towel peg";
  if (endpoint_peg_56) {
    mesh_peg_56.position.copy(endpoint_peg_56.midpoint);
    mesh_peg_56.quaternion.copy(endpoint_peg_56.quaternion);
  }
  mesh_peg_56.castShadow = options.castShadow ?? true;
  mesh_peg_56.receiveShadow = options.receiveShadow ?? true;
  mesh_peg_56.userData.sculptComponent = {"id": "peg", "name": "Towel peg", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "wall_back", "attachment": {"parentId": "wall_back", "parentSocket": "wall_back-surface", "localStart": [-0.3, 0.22999999999999998, -0.019999999999999962], "localEnd": [-0.3, 0.22999999999999998, 0.10000000000000003], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.015, "endRadius": 0.015, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.03, "height": 0.12, "depth": 0.03, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.3, 0.22999999999999998, 0.040000000000000036], "rotation": [0, 0, 0], "scale": [0.03, 0.12, 0.03]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "peg", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "iron"}}, "material": "iron", "materialLayers": ["iron"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(90, 85, 80, 1.0)", "secondaryAlbedo": "rgba(90, 85, 80, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_peg_56.add(mesh_peg_56);
  meshes["peg"] = mesh_peg_56;
  colliders["peg"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["peg"] ??= [];
  destructionGroups["peg"].push(node_peg_56);

  const attachment_pipe_57 = {"parentId": "wall_l", "parentSocket": "wall_l-surface", "localStart": [0.010000000000000009, -0.03000000000000004, 0.44999999999999996], "localEnd": [-0.49, -0.030000000000000013, 0.44999999999999996], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.045, "endRadius": 0.045, "evidenceRefs": ["full-object"]};
  const endpoint_pipe_57 = makeAttachmentEndpoint(attachment_pipe_57);
  const node_pipe_57 = new THREE.Group();
  node_pipe_57.name = "Bamboo water pipe__pivot";
  node_pipe_57.scale.set(1, 1, 1);
  if (endpoint_pipe_57) {
    node_pipe_57.position.copy(endpoint_pipe_57.start);
    node_pipe_57.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_pipe_57.position.set(-0.24, -0.030000000000000027, 0.44999999999999996);
    node_pipe_57.rotation.set(0.0, 0.0, 0.0);
  }
  node_pipe_57.userData.sculptComponent = {"id": "pipe", "name": "Bamboo water pipe", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "wall_l", "attachment": {"parentId": "wall_l", "parentSocket": "wall_l-surface", "localStart": [0.010000000000000009, -0.03000000000000004, 0.44999999999999996], "localEnd": [-0.49, -0.030000000000000013, 0.44999999999999996], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.045, "endRadius": 0.045, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.09, "height": 0.5, "depth": 0.09, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.24, -0.030000000000000027, 0.44999999999999996], "rotation": [0, 0, 0], "scale": [0.09, 0.5, 0.09]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "pipe", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "pipe"}}, "material": "pipe", "materialLayers": ["pipe"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(216, 178, 90, 1.0)", "secondaryAlbedo": "rgba(216, 178, 90, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}, "uvContract": {"status": "unwrapped", "strategy": "generated procedural coordinates", "materialId": "pipe"}, "materialRegions": [{"regionId": "pipe", "materialId": "pipe", "profileId": "wood.varnished", "crop": {"path": "D:\\Project\\game\\avorialife\\tools\\img2threejs\\tam\\/lab-i2t/tam/material-evidence/15-pipe.png", "bbox": {"x": 175, "y": 240, "width": 30, "height": 14}, "sourceWidth": 768, "sourceHeight": 512, "loaderWarnings": [], "coverage": 0.0011}}]};
  node_pipe_57.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "pipe", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "pipe"}};
  (nodes["wall_l"] ?? root).add(node_pipe_57);
  nodes["pipe"] = node_pipe_57;
  const mesh_pipe_57Geometry = endpoint_pipe_57
    ? new THREE.CylinderGeometry(endpoint_pipe_57.endRadius, endpoint_pipe_57.baseRadius, endpoint_pipe_57.length, 16, 6)
    : new THREE.CylinderGeometry(0.5, 0.5, 1, 24, 8);
  if (!endpoint_pipe_57) {
    mesh_pipe_57Geometry.scale(0.09, 0.5, 0.09);
  }
  const mesh_pipe_57 = new THREE.Mesh(
    mesh_pipe_57Geometry,
    materialMap["pipe"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_pipe_57.name = "Bamboo water pipe";
  if (endpoint_pipe_57) {
    mesh_pipe_57.position.copy(endpoint_pipe_57.midpoint);
    mesh_pipe_57.quaternion.copy(endpoint_pipe_57.quaternion);
  }
  mesh_pipe_57.castShadow = options.castShadow ?? true;
  mesh_pipe_57.receiveShadow = options.receiveShadow ?? true;
  mesh_pipe_57.userData.sculptComponent = {"id": "pipe", "name": "Bamboo water pipe", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "wall_l", "attachment": {"parentId": "wall_l", "parentSocket": "wall_l-surface", "localStart": [0.010000000000000009, -0.03000000000000004, 0.44999999999999996], "localEnd": [-0.49, -0.030000000000000013, 0.44999999999999996], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.045, "endRadius": 0.045, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.09, "height": 0.5, "depth": 0.09, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.24, -0.030000000000000027, 0.44999999999999996], "rotation": [0, 0, 0], "scale": [0.09, 0.5, 0.09]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "pipe", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "pipe"}}, "material": "pipe", "materialLayers": ["pipe"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(216, 178, 90, 1.0)", "secondaryAlbedo": "rgba(216, 178, 90, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}, "uvContract": {"status": "unwrapped", "strategy": "generated procedural coordinates", "materialId": "pipe"}, "materialRegions": [{"regionId": "pipe", "materialId": "pipe", "profileId": "wood.varnished", "crop": {"path": "D:\\Project\\game\\avorialife\\tools\\img2threejs\\tam\\/lab-i2t/tam/material-evidence/15-pipe.png", "bbox": {"x": 175, "y": 240, "width": 30, "height": 14}, "sourceWidth": 768, "sourceHeight": 512, "loaderWarnings": [], "coverage": 0.0011}}]};
  node_pipe_57.add(mesh_pipe_57);
  meshes["pipe"] = mesh_pipe_57;
  colliders["pipe"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["pipe"] ??= [];
  destructionGroups["pipe"].push(node_pipe_57);

  const attachment_pipe_band_58 = {"parentId": "wall_l", "parentSocket": "wall_l-surface", "localStart": [-0.3450000000000001, -0.030000000000000027, 0.44999999999999996], "localEnd": [-0.3750000000000001, -0.030000000000000027, 0.44999999999999996], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.05, "endRadius": 0.05, "evidenceRefs": ["full-object"]};
  const endpoint_pipe_band_58 = makeAttachmentEndpoint(attachment_pipe_band_58);
  const node_pipe_band_58 = new THREE.Group();
  node_pipe_band_58.name = "Pipe binding__pivot";
  node_pipe_band_58.scale.set(1, 1, 1);
  if (endpoint_pipe_band_58) {
    node_pipe_band_58.position.copy(endpoint_pipe_band_58.start);
    node_pipe_band_58.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_pipe_band_58.position.set(-0.3600000000000001, -0.030000000000000027, 0.44999999999999996);
    node_pipe_band_58.rotation.set(0.0, 0.0, 0.0);
  }
  node_pipe_band_58.userData.sculptComponent = {"id": "pipe_band", "name": "Pipe binding", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "wall_l", "attachment": {"parentId": "wall_l", "parentSocket": "wall_l-surface", "localStart": [-0.3450000000000001, -0.030000000000000027, 0.44999999999999996], "localEnd": [-0.3750000000000001, -0.030000000000000027, 0.44999999999999996], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.05, "endRadius": 0.05, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.1, "height": 0.03, "depth": 0.1, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.3600000000000001, -0.030000000000000027, 0.44999999999999996], "rotation": [0, 0, 0], "scale": [0.1, 0.03, 0.1]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "pipe_band", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wood_dark"}}, "material": "wood_dark", "materialLayers": ["wood_dark"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(138, 82, 37, 1.0)", "secondaryAlbedo": "rgba(138, 82, 37, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_pipe_band_58.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "pipe_band", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wood_dark"}};
  (nodes["wall_l"] ?? root).add(node_pipe_band_58);
  nodes["pipe_band"] = node_pipe_band_58;
  const mesh_pipe_band_58Geometry = endpoint_pipe_band_58
    ? new THREE.CylinderGeometry(endpoint_pipe_band_58.endRadius, endpoint_pipe_band_58.baseRadius, endpoint_pipe_band_58.length, 16, 6)
    : new THREE.CylinderGeometry(0.5, 0.5, 1, 24, 8);
  if (!endpoint_pipe_band_58) {
    mesh_pipe_band_58Geometry.scale(0.1, 0.03, 0.1);
  }
  const mesh_pipe_band_58 = new THREE.Mesh(
    mesh_pipe_band_58Geometry,
    materialMap["wood_dark"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_pipe_band_58.name = "Pipe binding";
  if (endpoint_pipe_band_58) {
    mesh_pipe_band_58.position.copy(endpoint_pipe_band_58.midpoint);
    mesh_pipe_band_58.quaternion.copy(endpoint_pipe_band_58.quaternion);
  }
  mesh_pipe_band_58.castShadow = options.castShadow ?? true;
  mesh_pipe_band_58.receiveShadow = options.receiveShadow ?? true;
  mesh_pipe_band_58.userData.sculptComponent = {"id": "pipe_band", "name": "Pipe binding", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "wall_l", "attachment": {"parentId": "wall_l", "parentSocket": "wall_l-surface", "localStart": [-0.3450000000000001, -0.030000000000000027, 0.44999999999999996], "localEnd": [-0.3750000000000001, -0.030000000000000027, 0.44999999999999996], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.05, "endRadius": 0.05, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.1, "height": 0.03, "depth": 0.1, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.3600000000000001, -0.030000000000000027, 0.44999999999999996], "rotation": [0, 0, 0], "scale": [0.1, 0.03, 0.1]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "pipe_band", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wood_dark"}}, "material": "wood_dark", "materialLayers": ["wood_dark"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(138, 82, 37, 1.0)", "secondaryAlbedo": "rgba(138, 82, 37, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_pipe_band_58.add(mesh_pipe_band_58);
  meshes["pipe_band"] = mesh_pipe_band_58;
  colliders["pipe_band"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["pipe_band"] ??= [];
  destructionGroups["pipe_band"].push(node_pipe_band_58);

  // repetition system: barrel-tiles (InstancedMesh, radial, count=10, level=meso)
  {
    const parent = nodes["root"] ?? root;
    const geo = new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
    const mat = materialMap["bamboo"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 });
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
    const cluster = new THREE.InstancedMesh(geo, mat, 10);
    const _m = new THREE.Matrix4();
    const _p = new THREE.Vector3();
    const _q = new THREE.Quaternion();
    const _s = new THREE.Vector3(scl[0], scl[1], scl[2]);
    for (let i = 0; i < 10; i++) {
      const ang = ((0.0) + (i * 360) / 10) * Math.PI / 180;
      const dir = perp.clone().applyQuaternion(new THREE.Quaternion().setFromAxisAngle(axis, ang));
      _p.copy(radius > 0 ? dir.clone().multiplyScalar(radius * 0.5) : new THREE.Vector3());
      _q.setFromUnitVectors(new THREE.Vector3(1, 0, 0), dir);
      _m.compose(_p, _q, _s);
      cluster.setMatrixAt(i, _m);
    }
    cluster.instanceMatrix.needsUpdate = true;
    cluster.castShadow = options.castShadow ?? true;
    cluster.receiveShadow = options.receiveShadow ?? true;
    cluster.name = "barrel-tiles";
    parent.add(cluster);
  }

  // repetition system: posts (InstancedMesh, radial, count=4, level=meso)
  {
    const parent = nodes["root"] ?? root;
    const geo = new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
    const mat = materialMap["bamboo"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 });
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
    const cluster = new THREE.InstancedMesh(geo, mat, 4);
    const _m = new THREE.Matrix4();
    const _p = new THREE.Vector3();
    const _q = new THREE.Quaternion();
    const _s = new THREE.Vector3(scl[0], scl[1], scl[2]);
    for (let i = 0; i < 4; i++) {
      const ang = ((0.0) + (i * 360) / 4) * Math.PI / 180;
      const dir = perp.clone().applyQuaternion(new THREE.Quaternion().setFromAxisAngle(axis, ang));
      _p.copy(radius > 0 ? dir.clone().multiplyScalar(radius * 0.5) : new THREE.Vector3());
      _q.setFromUnitVectors(new THREE.Vector3(1, 0, 0), dir);
      _m.compose(_p, _q, _s);
      cluster.setMatrixAt(i, _m);
    }
    cluster.instanceMatrix.needsUpdate = true;
    cluster.castShadow = options.castShadow ?? true;
    cluster.receiveShadow = options.receiveShadow ?? true;
    cluster.name = "posts";
    parent.add(cluster);
  }

  root.userData.sculptRuntime = { nodes, meshes, sockets, colliders, destructionGroups } satisfies ProceduralModelRuntime;
  root.userData.lookDevTargets = {"qualityPriority": "reference-fidelity", "materialPass": {"albedoPaletteRequired": true, "roughnessVariationRequired": true, "normalOrBumpRequired": true, "localOverridesRequired": true, "minimumTextureResolution": 1024, "preferredTextureResolution": 2048, "independentMapChannels": ["albedo", "roughness", "height", "normal", "ambient-occlusion"], "requiredSurfaceFrequencyBands": ["macro", "meso", "micro"], "geometryReliefRequiredWhenSilhouetteAffected": true, "referencePbrExtraction": {"requiredWhenSourceImagePresent": true, "targetThreshold": 0.7, "stopOnLowConfidence": true, "script": "forge/stage1_intake/extract_pbr_evidence.py", "acceptedLimitation": "single-image extraction is reference-derived inference, not exact photogrammetry"}, "mustAvoid": ["single flat albedo per material", "uniform roughness", "albedo texture reused as roughness/height/normal/AO", "single-frequency random noise", "plastic-looking smooth bark, stone, cloth, foliage, or aged material", "local color/detail described only in prose without material masks", "claiming exact PBR recovery when confidence is below the target threshold"]}, "lightingPass": {"requiredTerms": ["key light", "fill light", "rim or environment light", "exposure", "tone mapping", "background", "contact shadow"], "mustAvoid": ["ambient-only lighting", "flat value range", "missing contact shadow", "reference lighting copied without separating material readability"]}, "screenshotReview": ["Compare albedo palette and local color zones.", "Compare roughness/normal/bump response under light.", "Compare cavity dirt, edge wear, stains, moss, scratches, or other local masks.", "Compare key/fill/rim structure, exposure, tone mapping, background, and contact shadows.", "Capture a neutral-light render to verify material readability without reference lighting.", "Capture a grazing-light close-up to expose flat normals, uniform roughness, tiling, and plastic highlights.", "Capture a reference-matched render from the same camera framing as the source."]};
  root.userData.actionReadiness = {
    note: 'Use root.userData.sculptRuntime.nodes for transforms, sockets for attachments, colliders for physics proxies, and destructionGroups for breakable sets.',
  };
  return root;
}

export function createNhaTamBathhouseHutLookDevLights(
  mode: 'neutral' | 'grazing' | 'reference' = 'neutral',
): THREE.Group {
  const lights = new THREE.Group();
  lights.name = "Nha Tam bathhouse hut look-dev lights";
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
export function createNhaTamBathhouseHutEnvironment(renderer: THREE.WebGLRenderer): THREE.Texture {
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
export function frameNhaTamBathhouseHutCamera(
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
export function createNhaTamBathhouseHutPresentationComposer(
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

export function configureNhaTamBathhouseHutRenderer(renderer: THREE.WebGLRenderer): void {
  // Load-bearing for view-dependent finishes (anodized / Doppler): without ACES + sRGB
  // the environment reflection reads flat/washed instead of a believable metal response.
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
}

export function createNhaTamBathhouseHutInspectControls(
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
