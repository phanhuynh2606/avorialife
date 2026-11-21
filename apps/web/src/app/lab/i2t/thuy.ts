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

// Generated from ObjectSculptSpec target: Thu Y vet clinic kiosk
// Sculpt build pass: optimization-pass
// This factory is intentionally pass-gated. Finish browser screenshot review before unlocking deeper passes.
export function createThuYVetClinicKioskModel(options: ProceduralModelOptions = {}): THREE.Group {
  const root = new THREE.Group();
  root.name = "Thu Y vet clinic kiosk";
  root.userData.reconstructionEvidence = {"itemFamily": null, "subtype": null, "componentAdapter": null, "route": null, "exactnessTier": null, "referenceCamera": {"solved": false, "fovDegrees": 40.0, "aspect": 1.0, "orientation": {"yaw": 0.0, "pitch": 0.0, "roll": 0.0}, "positionHint": [0.0, 0.0, 3.0], "note": "For likeness work, solve the reference camera (forge/stage1_intake/solve_camera_pose.py) so the review render aligns with the photo and the reference can be projected. Confirm by overlay review."}, "approximationNotes": []};
  root.userData.materialPipeline = {"schemaVersion": 1, "status": "proceed", "registry": "C:\\Users\\HuynhPhan\\.img2threejs\\releases\\0c0c49bc168e648dbaf9c8c080474de0b3a941b6\\img2threejs\\docs\\materials\\material-reference.json", "analysisArtifact": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\material-analysis.json", "targetThreshold": 0.7, "unresolvedNotObservedMaterials": [], "regions": [{"componentId": "wall_l", "regionId": "wall", "specMaterialId": "wall", "profileId": "stone.natural", "status": "proceed"}, {"componentId": "band", "regionId": "band", "specMaterialId": "band", "profileId": "stone.natural", "status": "proceed"}, {"componentId": "door_frame", "regionId": "frame", "specMaterialId": "frame", "profileId": "coating.painted-metal", "status": "proceed"}, {"componentId": "awning", "regionId": "awning", "specMaterialId": "awning", "profileId": "fabric.woven-matte", "status": "proceed"}, {"componentId": "roof_0", "regionId": "roof", "specMaterialId": "roof", "profileId": "ceramic.glazed", "status": "proceed"}, {"componentId": "slab", "regionId": "slab", "specMaterialId": "slab", "profileId": "stone.natural", "status": "proceed"}, {"componentId": "door_glass", "regionId": "glass", "specMaterialId": "glass", "profileId": "glass.clear", "status": "proceed"}, {"componentId": "sign", "regionId": "sign", "specMaterialId": "sign", "profileId": "wood.varnished", "status": "proceed"}, {"componentId": "sign_rim", "regionId": "sign_rim", "specMaterialId": "sign_rim", "profileId": "wood.varnished", "status": "proceed"}, {"componentId": "paw_pad", "regionId": "paw", "specMaterialId": "paw", "profileId": "plastic.matte", "status": "proceed"}, {"componentId": "cross_h", "regionId": "cross", "specMaterialId": "cross", "profileId": "plastic.glossy", "status": "proceed"}, {"componentId": "bench_seat", "regionId": "wood", "specMaterialId": "wood", "profileId": "wood.varnished", "status": "proceed"}, {"componentId": "exam_top", "regionId": "steel", "specMaterialId": "steel", "profileId": "metal.steel-brushed", "status": "proceed"}, {"componentId": "downpipe", "regionId": "pipe", "specMaterialId": "pipe", "profileId": "metal.aluminum", "status": "proceed"}, {"componentId": "shelf_0", "regionId": "shelf", "specMaterialId": "shelf", "profileId": "wood.unfinished", "status": "proceed"}, {"componentId": "bag_0", "regionId": "bag_yellow", "specMaterialId": "bag_yellow", "profileId": "fabric.woven-matte", "status": "proceed"}, {"componentId": "bag_2", "regionId": "bag_green", "specMaterialId": "bag_green", "profileId": "fabric.woven-matte", "status": "proceed"}, {"componentId": "med_0", "regionId": "bottle", "specMaterialId": "bottle", "profileId": "plastic.glossy", "status": "proceed"}, {"componentId": "carrier", "regionId": "carrier", "specMaterialId": "carrier", "profileId": "plastic.matte", "status": "proceed"}, {"componentId": "carrier_base", "regionId": "carrier_base", "specMaterialId": "carrier_base", "profileId": "plastic.matte", "status": "proceed"}, {"componentId": "pot", "regionId": "clay", "specMaterialId": "clay", "profileId": "ceramic.glazed", "status": "proceed"}, {"componentId": "leaf_0", "regionId": "leaf", "specMaterialId": "leaf", "profileId": "fabric.woven-matte", "status": "proceed"}, {"componentId": "flower_0", "regionId": "flower", "specMaterialId": "flower", "profileId": "fabric.woven-matte", "status": "proceed"}, {"componentId": "poster", "regionId": "poster", "specMaterialId": "poster", "profileId": "wood.unfinished", "status": "proceed"}, {"componentId": "interior", "regionId": "interior", "specMaterialId": "interior", "profileId": "stone.natural", "status": "proceed"}], "controlledViewsRequired": ["albedo-unlit", "backlight-transmission", "environment-reflection", "grazing", "neutral-studio", "reference-beauty"]};
  root.userData.materialReferenceRegistry = "C:\\Users\\HuynhPhan\\.img2threejs\\releases\\0c0c49bc168e648dbaf9c8c080474de0b3a941b6\\img2threejs\\docs\\materials\\material-reference.json";

  const materialMap: Record<string, THREE.Material> = {};
  materialMap["wall"] = createSculptMaterial(
    "wall",
    {"id": "wall", "name": "Cream plaster wall", "type": "standard", "shaderModel": "MeshStandardMaterial / PBR approximation", "baseColor": "#f2ebde", "color": "#f2ebde", "albedo": {"dominant": "#f2ebde", "secondary": ["#e2d8c6"], "samplingNotes": "sampled from reference front view"}, "colorVariation": {"palette": ["#f2ebde", "#e2d8c6"], "pattern": "mottled", "amplitude": 0.15, "heightCorrelation": 0.3}, "textureResolution": 1024, "textureProjection": {"mode": "uv", "repeat": [2.0, 2.0], "anisotropy": 8, "texelDensityIntent": "Preserve stable world/object-scale detail; do not stretch micro detail with component scale."}, "surfaceFrequencyBands": [{"id": "macro", "frequency": 2.0, "amplitude": 0.42, "role": "broad color and height breakup"}, {"id": "meso", "frequency": 12.0, "amplitude": 0.22, "role": "ridges, pores, grain, dents, or equivalent visible relief"}, {"id": "micro", "frequency": 56.0, "amplitude": 0.08, "role": "highlight breakup visible under grazing light"}], "roughness": {"base": 0.78, "variation": 0.15, "map": "independent-procedural-field", "localResponse": "higher roughness in cavities, lower roughness on worn edges"}, "metalness": {"base": 0.0, "variation": 0.0}, "normal": {"pattern": "derived-from-independent-height-field", "strength": 0.35, "scale": 24.0, "space": "tangent"}, "bump": {"pattern": "none", "amplitude": 0.0, "scale": 1.0}, "displacement": {"pattern": "none", "amplitude": 0.0, "scale": 1.0, "silhouetteAffects": false}, "ambientOcclusion": {"cavityStrength": 0.25, "contactShadowBias": 0.35, "notes": "Darken creases, seams, intersections, and recessed local features."}, "wear": {"edgeWear": 0.0, "scratches": [], "chips": []}, "dirt": {"amount": 0.0, "cavityBias": 0.0, "color": "#2F2A22"}, "localOverrides": [{"id": "base-grime", "kind": "stain", "region": "wall foot above blue band", "color": "#d8cdb8", "roughnessDelta": 0.05}], "shaderNotes": ["Prefer MeshPhysicalMaterial when clearcoat, sheen, transmission, or thin-surface response is observed; otherwise use MeshStandardMaterial-compatible PBR channels.", "Generate albedo, roughness, height/normal, and AO independently; never alias albedo into roughness.", "Use normal/bump/displacement only when they map to observed surface relief.", "Use displacement geometry when the observed relief changes the close-up silhouette; texture-only relief is insufficient there."], "notes": "Replace with image-derived color, roughness, noise, and edge-wear notes.", "referenceMaterialId": "stone.natural", "materialFamily": "stone", "materialSubtype": "natural", "materialFinish": "rough-or-polished", "materialReference": {"registry": "C:\\Users\\HuynhPhan\\.img2threejs\\releases\\0c0c49bc168e648dbaf9c8c080474de0b3a941b6\\img2threejs\\docs\\materials\\material-reference.json", "profileId": "stone.natural", "method": "family-subtype-finish", "confidence": 0.86, "sourceRefs": ["three.mesh-standard", "three.mesh-physical", "adobe.pbr-guide-1", "mit.material-recognition"], "requiredMaps": ["map", "roughnessMap", "normalMap"], "optionalMaps": ["aoMap", "displacementMap", "clearcoatMap"], "validationViews": ["albedo-unlit", "neutral-studio", "grazing", "reference-beauty"]}, "clearcoat": {"base": 0.0, "variation": 0.0}, "referencePbr": {"version": "1.0", "sourceImage": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/00-wall.png", "extractor": "stage1_intake/extract_pbr_evidence.py", "method": "single-image pixel evidence with de-lighting estimate; not photogrammetry", "usable": true, "verdict": "pass", "confidence": 0.86, "estimatedFidelity": 0.86, "targetThreshold": 0.7, "hardLimit": "A single image cannot uniquely recover true albedo/roughness/normal/AO; maps are reference-derived estimates.", "maps": {"albedo": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/pbr-00-wall/wall_albedo.png", "url": "wall_albedo.png", "channel": "albedo", "source": "reference-pixel-extraction"}, "roughness": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/pbr-00-wall/wall_roughness.png", "url": "wall_roughness.png", "channel": "roughness", "source": "reference-pixel-extraction"}, "height": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/pbr-00-wall/wall_height.png", "url": "wall_height.png", "channel": "height", "source": "reference-pixel-extraction"}, "normal": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/pbr-00-wall/wall_normal.png", "url": "wall_normal.png", "channel": "normal", "source": "reference-pixel-extraction"}, "ao": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/pbr-00-wall/wall_ao.png", "url": "wall_ao.png", "channel": "ao", "source": "reference-pixel-extraction"}}, "diagnostics": {"sourceWidth": 20, "sourceHeight": 60, "mapSize": 512, "cropBBoxPixels": {"x": 0, "y": 0, "width": 20, "height": 60}, "mask": {"backgroundColor": "#74C3B9", "backgroundNoise": 136.253, "transparentPixelFraction": 0.0, "foregroundCoverage": 0.8108}, "mapStats": {"valueRange": 0.4782, "heightP90Gradient": 0.03182, "roughnessBase": 0.688, "roughnessVariation": 0.05, "normalStrength": 0.194, "blurRadius": 10}, "palette": ["#3E8B84", "#614029", "#7AC6BB", "#599993", "#36584E"]}, "warnings": ["single-image inverse rendering cannot prove true physical PBR; confidence is capped"]}, "textureAnalysis": {"finishClass": "painted-metal", "recipe": {"metalness": 0.0, "roughness": 0.5, "clearcoat": 1.0, "clearcoatRoughness": 0.05, "transmission": 0.0, "ior": 1.5, "envMapIntensity": 1.0, "anisotropy": 0.0, "procedural": "flat-clearcoat"}, "palette": ["#7FC2B8", "#3B8982", "#3F8B84", "#937969", "#B19686"], "paletteHueRisk": [], "gradientAxis": "vertical", "stats": {"meanLum": 130.8, "meanSaturation": 0.443, "gradientStrength": 0.445, "mottle": 0.008, "streakRatio": 0.35, "hueSpread": 0.5, "specularFraction": 0.0}}, "materialEvidence": {"componentId": "wall_l", "regionId": "wall", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/00-wall.png", "bbox": {"x": 170, "y": 190, "width": 20, "height": 60}, "sourceWidth": 768, "sourceHeight": 512, "loaderWarnings": [], "coverage": 0.0031}, "observations": ["chromatic base-colour response", "directional surface frequency", "strong image-space gradient; verify it is material pattern, not lighting", "single-image PBR inference requires controlled render validation"], "hypothesis": {"componentId": "wall_l", "regionId": "wall", "materialId": null, "family": "stone", "subtype": "natural", "finish": "rough-or-polished", "aliases": [], "confidence": 0.86, "source": "vision"}, "alternatives": []}},
    options
  );
  materialMap["band"] = createSculptMaterial(
    "band",
    {"id": "band", "name": "Pale blue wall band", "type": "standard", "shaderModel": "MeshStandardMaterial / PBR approximation", "baseColor": "#9cc4cf", "color": "#9cc4cf", "albedo": {"dominant": "#9cc4cf", "secondary": ["#9cc4cf"], "samplingNotes": "sampled from reference front view"}, "colorVariation": {"palette": ["#9cc4cf"], "pattern": "mottled", "amplitude": 0.15, "heightCorrelation": 0.3}, "textureResolution": 1024, "textureProjection": {"mode": "uv", "repeat": [2.0, 2.0], "anisotropy": 8, "texelDensityIntent": "Preserve stable world/object-scale detail; do not stretch micro detail with component scale."}, "surfaceFrequencyBands": [{"id": "macro", "frequency": 2.0, "amplitude": 0.42, "role": "broad color and height breakup"}, {"id": "meso", "frequency": 12.0, "amplitude": 0.22, "role": "ridges, pores, grain, dents, or equivalent visible relief"}, {"id": "micro", "frequency": 56.0, "amplitude": 0.08, "role": "highlight breakup visible under grazing light"}], "roughness": {"base": 0.78, "variation": 0.15, "map": "independent-procedural-field", "localResponse": "higher roughness in cavities, lower roughness on worn edges"}, "metalness": {"base": 0.0, "variation": 0.0}, "normal": {"pattern": "derived-from-independent-height-field", "strength": 0.35, "scale": 24.0, "space": "tangent"}, "bump": {"pattern": "none", "amplitude": 0.0, "scale": 1.0}, "displacement": {"pattern": "none", "amplitude": 0.0, "scale": 1.0, "silhouetteAffects": false}, "ambientOcclusion": {"cavityStrength": 0.25, "contactShadowBias": 0.35, "notes": "Darken creases, seams, intersections, and recessed local features."}, "wear": {"edgeWear": 0.0, "scratches": [], "chips": []}, "dirt": {"amount": 0.0, "cavityBias": 0.0, "color": "#2F2A22"}, "localOverrides": [], "shaderNotes": ["Prefer MeshPhysicalMaterial when clearcoat, sheen, transmission, or thin-surface response is observed; otherwise use MeshStandardMaterial-compatible PBR channels.", "Generate albedo, roughness, height/normal, and AO independently; never alias albedo into roughness.", "Use normal/bump/displacement only when they map to observed surface relief.", "Use displacement geometry when the observed relief changes the close-up silhouette; texture-only relief is insufficient there."], "notes": "Replace with image-derived color, roughness, noise, and edge-wear notes.", "referenceMaterialId": "stone.natural", "materialFamily": "stone", "materialSubtype": "natural", "materialFinish": "rough-or-polished", "materialReference": {"registry": "C:\\Users\\HuynhPhan\\.img2threejs\\releases\\0c0c49bc168e648dbaf9c8c080474de0b3a941b6\\img2threejs\\docs\\materials\\material-reference.json", "profileId": "stone.natural", "method": "family-subtype-finish", "confidence": 0.792, "sourceRefs": ["three.mesh-standard", "three.mesh-physical", "adobe.pbr-guide-1", "mit.material-recognition"], "requiredMaps": ["map", "roughnessMap", "normalMap"], "optionalMaps": ["aoMap", "displacementMap", "clearcoatMap"], "validationViews": ["albedo-unlit", "neutral-studio", "grazing", "reference-beauty"]}, "clearcoat": {"base": 0.0, "variation": 0.0}, "referencePbr": {"version": "1.0", "sourceImage": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/01-band.png", "extractor": "stage1_intake/extract_pbr_evidence.py", "method": "single-image pixel evidence with de-lighting estimate; not photogrammetry", "usable": true, "verdict": "pass", "confidence": 0.792, "estimatedFidelity": 0.792, "targetThreshold": 0.7, "hardLimit": "A single image cannot uniquely recover true albedo/roughness/normal/AO; maps are reference-derived estimates.", "maps": {"albedo": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/pbr-01-band/band_albedo.png", "url": "band_albedo.png", "channel": "albedo", "source": "reference-pixel-extraction"}, "roughness": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/pbr-01-band/band_roughness.png", "url": "band_roughness.png", "channel": "roughness", "source": "reference-pixel-extraction"}, "height": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/pbr-01-band/band_height.png", "url": "band_height.png", "channel": "height", "source": "reference-pixel-extraction"}, "normal": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/pbr-01-band/band_normal.png", "url": "band_normal.png", "channel": "normal", "source": "reference-pixel-extraction"}, "ao": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/pbr-01-band/band_ao.png", "url": "band_ao.png", "channel": "ao", "source": "reference-pixel-extraction"}}, "diagnostics": {"sourceWidth": 60, "sourceHeight": 14, "mapSize": 512, "cropBBoxPixels": {"x": 0, "y": 0, "width": 60, "height": 14}, "mask": {"backgroundColor": "#8DAEB4", "backgroundNoise": 64.684, "transparentPixelFraction": 0.0, "foregroundCoverage": 0.9881}, "mapStats": {"valueRange": 0.3323, "heightP90Gradient": 0.0707, "roughnessBase": 0.692, "roughnessVariation": 0.119, "normalStrength": 0.239, "blurRadius": 10}, "palette": ["#8BB0B6", "#527272", "#98BAC1", "#AC9C82", "#324948"]}, "warnings": ["image is not clearly isolated from background; using most pixels as material evidence", "object/background separation is weak", "single-image inverse rendering cannot prove true physical PBR; confidence is capped"]}, "textureAnalysis": {"finishClass": "painted-metal", "recipe": {"metalness": 0.0, "roughness": 0.5, "clearcoat": 1.0, "clearcoatRoughness": 0.05, "transmission": 0.0, "ior": 1.5, "envMapIntensity": 1.0, "anisotropy": 0.0, "procedural": "flat-clearcoat"}, "palette": ["#90907E", "#527374", "#8FB3B9", "#8AB0B6", "#8BB0B7"], "paletteHueRisk": [], "gradientAxis": "horizontal", "stats": {"meanLum": 144.5, "meanSaturation": 0.252, "gradientStrength": 0.539, "mottle": 0.028, "streakRatio": 9.96, "hueSpread": 0.161, "specularFraction": 0.0}}, "materialEvidence": {"componentId": "band", "regionId": "band", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/01-band.png", "bbox": {"x": 420, "y": 420, "width": 60, "height": 14}, "sourceWidth": 768, "sourceHeight": 512, "loaderWarnings": [], "coverage": 0.0021}, "observations": ["chromatic base-colour response", "directional surface frequency", "strong image-space gradient; verify it is material pattern, not lighting", "single-image PBR inference requires controlled render validation"], "hypothesis": {"componentId": "band", "regionId": "band", "materialId": null, "family": "stone", "subtype": "natural", "finish": "rough-or-polished", "aliases": [], "confidence": 0.792, "source": "vision"}, "alternatives": []}},
    options
  );
  materialMap["frame"] = createSculptMaterial(
    "frame",
    {"id": "frame", "name": "Teal painted frame", "type": "standard", "shaderModel": "MeshStandardMaterial / PBR approximation", "baseColor": "#3f7f86", "color": "#3f7f86", "albedo": {"dominant": "#3f7f86", "secondary": ["#3f7f86"], "samplingNotes": "sampled from reference front view"}, "colorVariation": {"palette": ["#3f7f86"], "pattern": "mottled", "amplitude": 0.15, "heightCorrelation": 0.3}, "textureResolution": 1024, "textureProjection": {"mode": "uv", "repeat": [2.0, 2.0], "anisotropy": 8, "texelDensityIntent": "Preserve stable world/object-scale detail; do not stretch micro detail with component scale."}, "surfaceFrequencyBands": [{"id": "macro", "frequency": 2.0, "amplitude": 0.42, "role": "broad color and height breakup"}, {"id": "meso", "frequency": 12.0, "amplitude": 0.22, "role": "ridges, pores, grain, dents, or equivalent visible relief"}, {"id": "micro", "frequency": 56.0, "amplitude": 0.08, "role": "highlight breakup visible under grazing light"}], "roughness": {"base": 0.45, "variation": 0.15, "map": "independent-procedural-field", "localResponse": "higher roughness in cavities, lower roughness on worn edges"}, "metalness": {"base": 0.0, "variation": 0.0}, "normal": {"pattern": "derived-from-independent-height-field", "strength": 0.35, "scale": 24.0, "space": "tangent"}, "bump": {"pattern": "none", "amplitude": 0.0, "scale": 1.0}, "displacement": {"pattern": "none", "amplitude": 0.0, "scale": 1.0, "silhouetteAffects": false}, "ambientOcclusion": {"cavityStrength": 0.25, "contactShadowBias": 0.35, "notes": "Darken creases, seams, intersections, and recessed local features."}, "wear": {"edgeWear": 0.0, "scratches": [], "chips": []}, "dirt": {"amount": 0.0, "cavityBias": 0.0, "color": "#2F2A22"}, "localOverrides": [], "shaderNotes": ["Prefer MeshPhysicalMaterial when clearcoat, sheen, transmission, or thin-surface response is observed; otherwise use MeshStandardMaterial-compatible PBR channels.", "Generate albedo, roughness, height/normal, and AO independently; never alias albedo into roughness.", "Use normal/bump/displacement only when they map to observed surface relief.", "Use displacement geometry when the observed relief changes the close-up silhouette; texture-only relief is insufficient there."], "notes": "Replace with image-derived color, roughness, noise, and edge-wear notes.", "referenceMaterialId": "coating.painted-metal", "materialFamily": "coating", "materialSubtype": "paint-over-metal", "materialFinish": "gloss-or-satin", "materialReference": {"registry": "C:\\Users\\HuynhPhan\\.img2threejs\\releases\\0c0c49bc168e648dbaf9c8c080474de0b3a941b6\\img2threejs\\docs\\materials\\material-reference.json", "profileId": "coating.painted-metal", "method": "family-subtype-finish", "confidence": 0.86, "sourceRefs": ["three.mesh-physical", "gltf.2", "khronos.gltf-pbr", "adobe.pbr-guide-1", "adobe.pbr-guide-2"], "requiredMaps": ["map", "roughnessMap"], "optionalMaps": ["normalMap", "clearcoatMap", "clearcoatRoughnessMap", "metalnessMap"], "validationViews": ["albedo-unlit", "neutral-studio", "grazing", "environment-reflection", "reference-beauty"]}, "clearcoat": {"base": 0.75, "variation": 0.0}, "clearcoatRoughness": {"base": 0.12, "variation": 0.0}, "ior": {"base": 1.5, "variation": 0.0}, "referencePbr": {"version": "1.0", "sourceImage": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/02-frame.png", "extractor": "stage1_intake/extract_pbr_evidence.py", "method": "single-image pixel evidence with de-lighting estimate; not photogrammetry", "usable": true, "verdict": "pass", "confidence": 0.86, "estimatedFidelity": 0.86, "targetThreshold": 0.7, "hardLimit": "A single image cannot uniquely recover true albedo/roughness/normal/AO; maps are reference-derived estimates.", "maps": {"albedo": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/pbr-02-frame/frame_albedo.png", "url": "frame_albedo.png", "channel": "albedo", "source": "reference-pixel-extraction"}, "roughness": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/pbr-02-frame/frame_roughness.png", "url": "frame_roughness.png", "channel": "roughness", "source": "reference-pixel-extraction"}, "height": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/pbr-02-frame/frame_height.png", "url": "frame_height.png", "channel": "height", "source": "reference-pixel-extraction"}, "normal": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/pbr-02-frame/frame_normal.png", "url": "frame_normal.png", "channel": "normal", "source": "reference-pixel-extraction"}, "ao": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/pbr-02-frame/frame_ao.png", "url": "frame_ao.png", "channel": "ao", "source": "reference-pixel-extraction"}}, "diagnostics": {"sourceWidth": 8, "sourceHeight": 60, "mapSize": 512, "cropBBoxPixels": {"x": 0, "y": 0, "width": 8, "height": 60}, "mask": {"backgroundColor": "#71918F", "backgroundNoise": 76.263, "transparentPixelFraction": 0.0, "foregroundCoverage": 0.6917}, "mapStats": {"valueRange": 0.4408, "heightP90Gradient": 0.02598, "roughnessBase": 0.685, "roughnessVariation": 0.05, "normalStrength": 0.187, "blurRadius": 10}, "palette": ["#4B6664", "#638584", "#6E908E", "#5A7A78", "#E3D1BE"]}, "warnings": ["single-image inverse rendering cannot prove true physical PBR; confidence is capped"]}, "textureAnalysis": {"finishClass": "painted-metal", "recipe": {"metalness": 0.0, "roughness": 0.5, "clearcoat": 1.0, "clearcoatRoughness": 0.05, "transmission": 0.0, "ior": 1.5, "envMapIntensity": 1.0, "anisotropy": 0.0, "procedural": "flat-clearcoat"}, "palette": ["#4D6B69", "#5F807F", "#5F7574", "#A3A69D", "#B6B6AA"], "paletteHueRisk": [], "gradientAxis": "horizontal", "stats": {"meanLum": 136.0, "meanSaturation": 0.207, "gradientStrength": 0.327, "mottle": 0.008, "streakRatio": 0.63, "hueSpread": 0.002, "specularFraction": 0.004}}, "materialEvidence": {"componentId": "door_frame", "regionId": "frame", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/02-frame.png", "bbox": {"x": 342, "y": 300, "width": 8, "height": 60}, "sourceWidth": 768, "sourceHeight": 512, "loaderWarnings": [], "coverage": 0.0012}, "observations": ["chromatic base-colour response", "strong image-space gradient; verify it is material pattern, not lighting", "single-image PBR inference requires controlled render validation"], "hypothesis": {"componentId": "door_frame", "regionId": "frame", "materialId": null, "family": "coating", "subtype": "paint-over-metal", "finish": "gloss-or-satin", "aliases": [], "confidence": 0.86, "source": "vision"}, "alternatives": []}},
    options
  );
  materialMap["awning"] = createSculptMaterial(
    "awning",
    {"id": "awning", "name": "Teal canvas awning", "type": "standard", "shaderModel": "MeshStandardMaterial / PBR approximation", "baseColor": "#4fb3ad", "color": "#4fb3ad", "albedo": {"dominant": "#4fb3ad", "secondary": ["#3f9a95"], "samplingNotes": "sampled from reference front view"}, "colorVariation": {"palette": ["#4fb3ad", "#3f9a95"], "pattern": "mottled", "amplitude": 0.15, "heightCorrelation": 0.3}, "textureResolution": 1024, "textureProjection": {"mode": "uv", "repeat": [2.0, 2.0], "anisotropy": 8, "texelDensityIntent": "Preserve stable world/object-scale detail; do not stretch micro detail with component scale."}, "surfaceFrequencyBands": [{"id": "macro", "frequency": 2.0, "amplitude": 0.42, "role": "broad color and height breakup"}, {"id": "meso", "frequency": 12.0, "amplitude": 0.22, "role": "ridges, pores, grain, dents, or equivalent visible relief"}, {"id": "micro", "frequency": 56.0, "amplitude": 0.08, "role": "highlight breakup visible under grazing light"}], "roughness": {"base": 0.85, "variation": 0.15, "map": "independent-procedural-field", "localResponse": "higher roughness in cavities, lower roughness on worn edges"}, "metalness": {"base": 0.0, "variation": 0.0}, "normal": {"pattern": "derived-from-independent-height-field", "strength": 0.35, "scale": 24.0, "space": "tangent"}, "bump": {"pattern": "none", "amplitude": 0.0, "scale": 1.0}, "displacement": {"pattern": "none", "amplitude": 0.0, "scale": 1.0, "silhouetteAffects": false}, "ambientOcclusion": {"cavityStrength": 0.25, "contactShadowBias": 0.35, "notes": "Darken creases, seams, intersections, and recessed local features."}, "wear": {"edgeWear": 0.0, "scratches": [], "chips": []}, "dirt": {"amount": 0.0, "cavityBias": 0.0, "color": "#2F2A22"}, "localOverrides": [], "shaderNotes": ["Prefer MeshPhysicalMaterial when clearcoat, sheen, transmission, or thin-surface response is observed; otherwise use MeshStandardMaterial-compatible PBR channels.", "Generate albedo, roughness, height/normal, and AO independently; never alias albedo into roughness.", "Use normal/bump/displacement only when they map to observed surface relief.", "Use displacement geometry when the observed relief changes the close-up silhouette; texture-only relief is insufficient there."], "notes": "Replace with image-derived color, roughness, noise, and edge-wear notes.", "referenceMaterialId": "fabric.woven-matte", "materialFamily": "fabric", "materialSubtype": "woven", "materialFinish": "matte", "materialReference": {"registry": "C:\\Users\\HuynhPhan\\.img2threejs\\releases\\0c0c49bc168e648dbaf9c8c080474de0b3a941b6\\img2threejs\\docs\\materials\\material-reference.json", "profileId": "fabric.woven-matte", "method": "family-subtype-finish", "confidence": 0.783, "sourceRefs": ["three.mesh-physical", "three.texture", "khronos.sheen", "mit.material-recognition"], "requiredMaps": ["map", "roughnessMap", "normalMap"], "optionalMaps": ["sheenColorMap", "sheenRoughnessMap", "aoMap"], "validationViews": ["albedo-unlit", "neutral-studio", "grazing", "reference-beauty"]}, "sheen": {"base": 0.65, "variation": 0.0}, "sheenRoughness": {"base": 0.75, "variation": 0.0}, "referencePbr": {"version": "1.0", "sourceImage": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/03-awning.png", "extractor": "stage1_intake/extract_pbr_evidence.py", "method": "single-image pixel evidence with de-lighting estimate; not photogrammetry", "usable": true, "verdict": "pass", "confidence": 0.783, "estimatedFidelity": 0.783, "targetThreshold": 0.7, "hardLimit": "A single image cannot uniquely recover true albedo/roughness/normal/AO; maps are reference-derived estimates.", "maps": {"albedo": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/pbr-03-awning/awning_albedo.png", "url": "awning_albedo.png", "channel": "albedo", "source": "reference-pixel-extraction"}, "roughness": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/pbr-03-awning/awning_roughness.png", "url": "awning_roughness.png", "channel": "roughness", "source": "reference-pixel-extraction"}, "height": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/pbr-03-awning/awning_height.png", "url": "awning_height.png", "channel": "height", "source": "reference-pixel-extraction"}, "normal": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/pbr-03-awning/awning_normal.png", "url": "awning_normal.png", "channel": "normal", "source": "reference-pixel-extraction"}, "ao": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/pbr-03-awning/awning_ao.png", "url": "awning_ao.png", "channel": "ao", "source": "reference-pixel-extraction"}}, "diagnostics": {"sourceWidth": 120, "sourceHeight": 30, "mapSize": 512, "cropBBoxPixels": {"x": 0, "y": 0, "width": 120, "height": 30}, "mask": {"backgroundColor": "#54A59C", "backgroundNoise": 50.931, "transparentPixelFraction": 0.0, "foregroundCoverage": 1.0}, "mapStats": {"valueRange": 0.2941, "heightP90Gradient": 0.05834, "roughnessBase": 0.697, "roughnessVariation": 0.097, "normalStrength": 0.225, "blurRadius": 10}, "palette": ["#73C6BA", "#65B6AC", "#56A69E", "#3B8983", "#9ADCCF"]}, "warnings": ["image is not clearly isolated from background; using most pixels as material evidence", "object/background separation is weak", "single-image inverse rendering cannot prove true physical PBR; confidence is capped"]}, "textureAnalysis": {"finishClass": "painted-metal", "recipe": {"metalness": 0.0, "roughness": 0.5, "clearcoat": 1.0, "clearcoatRoughness": 0.05, "transmission": 0.0, "ior": 1.5, "envMapIntensity": 1.0, "anisotropy": 0.0, "procedural": "flat-clearcoat"}, "palette": ["#53A49C", "#62B4AA", "#6CC0B5", "#74C7B8", "#38847E"], "paletteHueRisk": [], "gradientAxis": "vertical", "stats": {"meanLum": 156.1, "meanSaturation": 0.452, "gradientStrength": 0.37, "mottle": 0.011, "streakRatio": 1.01, "hueSpread": 0.001, "specularFraction": 0.0}}, "materialEvidence": {"componentId": "awning", "regionId": "awning", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/03-awning.png", "bbox": {"x": 260, "y": 175, "width": 120, "height": 30}, "sourceWidth": 768, "sourceHeight": 512, "loaderWarnings": [], "coverage": 0.0092}, "observations": ["chromatic base-colour response", "strong image-space gradient; verify it is material pattern, not lighting", "single-image PBR inference requires controlled render validation"], "hypothesis": {"componentId": "awning", "regionId": "awning", "materialId": null, "family": "fabric", "subtype": "woven", "finish": "matte", "aliases": [], "confidence": 0.783, "source": "vision"}, "alternatives": []}},
    options
  );
  materialMap["roof"] = createSculptMaterial(
    "roof",
    {"id": "roof", "name": "Terracotta roof tile", "type": "standard", "shaderModel": "MeshStandardMaterial / PBR approximation", "baseColor": "#d9693e", "color": "#d9693e", "albedo": {"dominant": "#d9693e", "secondary": ["#b9532e"], "samplingNotes": "sampled from reference front view"}, "colorVariation": {"palette": ["#d9693e", "#b9532e"], "pattern": "mottled", "amplitude": 0.15, "heightCorrelation": 0.3}, "textureResolution": 1024, "textureProjection": {"mode": "uv", "repeat": [2.0, 2.0], "anisotropy": 8, "texelDensityIntent": "Preserve stable world/object-scale detail; do not stretch micro detail with component scale."}, "surfaceFrequencyBands": [{"id": "macro", "frequency": 2.0, "amplitude": 0.42, "role": "broad color and height breakup"}, {"id": "meso", "frequency": 12.0, "amplitude": 0.22, "role": "ridges, pores, grain, dents, or equivalent visible relief"}, {"id": "micro", "frequency": 56.0, "amplitude": 0.08, "role": "highlight breakup visible under grazing light"}], "roughness": {"base": 0.26, "variation": 0.15, "map": "independent-procedural-field", "localResponse": "higher roughness in cavities, lower roughness on worn edges"}, "metalness": {"base": 0.0, "variation": 0.0}, "normal": {"pattern": "derived-from-independent-height-field", "strength": 0.35, "scale": 24.0, "space": "tangent"}, "bump": {"pattern": "none", "amplitude": 0.0, "scale": 1.0}, "displacement": {"pattern": "none", "amplitude": 0.0, "scale": 1.0, "silhouetteAffects": false}, "ambientOcclusion": {"cavityStrength": 0.25, "contactShadowBias": 0.35, "notes": "Darken creases, seams, intersections, and recessed local features."}, "wear": {"edgeWear": 0.0, "scratches": [], "chips": []}, "dirt": {"amount": 0.0, "cavityBias": 0.0, "color": "#2F2A22"}, "localOverrides": [], "shaderNotes": ["Prefer MeshPhysicalMaterial when clearcoat, sheen, transmission, or thin-surface response is observed; otherwise use MeshStandardMaterial-compatible PBR channels.", "Generate albedo, roughness, height/normal, and AO independently; never alias albedo into roughness.", "Use normal/bump/displacement only when they map to observed surface relief.", "Use displacement geometry when the observed relief changes the close-up silhouette; texture-only relief is insufficient there."], "notes": "Replace with image-derived color, roughness, noise, and edge-wear notes.", "referenceMaterialId": "ceramic.glazed", "materialFamily": "ceramic", "materialSubtype": "glazed", "materialFinish": "glossy", "materialReference": {"registry": "C:\\Users\\HuynhPhan\\.img2threejs\\releases\\0c0c49bc168e648dbaf9c8c080474de0b3a941b6\\img2threejs\\docs\\materials\\material-reference.json", "profileId": "ceramic.glazed", "method": "family-subtype-finish", "confidence": 0.816, "sourceRefs": ["three.mesh-physical", "adobe.pbr-guide-1", "google.filament-pbr"], "requiredMaps": ["map", "roughnessMap"], "optionalMaps": ["normalMap", "clearcoatMap", "clearcoatRoughnessMap"], "validationViews": ["neutral-studio", "grazing", "environment-reflection", "reference-beauty"]}, "clearcoat": {"base": 0.7, "variation": 0.0}, "clearcoatRoughness": {"base": 0.12, "variation": 0.0}, "ior": {"base": 1.5, "variation": 0.0}, "referencePbr": {"version": "1.0", "sourceImage": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/04-roof.png", "extractor": "stage1_intake/extract_pbr_evidence.py", "method": "single-image pixel evidence with de-lighting estimate; not photogrammetry", "usable": true, "verdict": "pass", "confidence": 0.816, "estimatedFidelity": 0.816, "targetThreshold": 0.7, "hardLimit": "A single image cannot uniquely recover true albedo/roughness/normal/AO; maps are reference-derived estimates.", "maps": {"albedo": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/pbr-04-roof/roof_albedo.png", "url": "roof_albedo.png", "channel": "albedo", "source": "reference-pixel-extraction"}, "roughness": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/pbr-04-roof/roof_roughness.png", "url": "roof_roughness.png", "channel": "roughness", "source": "reference-pixel-extraction"}, "height": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/pbr-04-roof/roof_height.png", "url": "roof_height.png", "channel": "height", "source": "reference-pixel-extraction"}, "normal": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/pbr-04-roof/roof_normal.png", "url": "roof_normal.png", "channel": "normal", "source": "reference-pixel-extraction"}, "ao": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/pbr-04-roof/roof_ao.png", "url": "roof_ao.png", "channel": "ao", "source": "reference-pixel-extraction"}}, "diagnostics": {"sourceWidth": 40, "sourceHeight": 20, "mapSize": 512, "cropBBoxPixels": {"x": 0, "y": 0, "width": 40, "height": 20}, "mask": {"backgroundColor": "#C07F49", "backgroundNoise": 91.837, "transparentPixelFraction": 0.0, "foregroundCoverage": 0.94}, "mapStats": {"valueRange": 0.4284, "heightP90Gradient": 0.03655, "roughnessBase": 0.703, "roughnessVariation": 0.066, "normalStrength": 0.199, "blurRadius": 10}, "palette": ["#C75E38", "#F2834E", "#833F2A", "#738C98", "#FDA46A"]}, "warnings": ["image is not clearly isolated from background; using most pixels as material evidence", "object/background separation is weak", "single-image inverse rendering cannot prove true physical PBR; confidence is capped"]}, "textureAnalysis": {"finishClass": "painted-metal", "recipe": {"metalness": 0.0, "roughness": 0.5, "clearcoat": 1.0, "clearcoatRoughness": 0.05, "transmission": 0.0, "ior": 1.5, "envMapIntensity": 1.0, "anisotropy": 0.0, "procedural": "flat-clearcoat"}, "palette": ["#EC8652", "#DF794B", "#BA6442", "#9A6452", "#92736A"], "paletteHueRisk": [], "gradientAxis": "vertical", "stats": {"meanLum": 129.8, "meanSaturation": 0.597, "gradientStrength": 0.175, "mottle": 0.015, "streakRatio": 1.39, "hueSpread": 0.101, "specularFraction": 0.0}}, "materialEvidence": {"componentId": "roof_0", "regionId": "roof", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/04-roof.png", "bbox": {"x": 230, "y": 95, "width": 40, "height": 20}, "sourceWidth": 768, "sourceHeight": 512, "loaderWarnings": [], "coverage": 0.002}, "observations": ["chromatic base-colour response", "single-image PBR inference requires controlled render validation"], "hypothesis": {"componentId": "roof_0", "regionId": "roof", "materialId": null, "family": "ceramic", "subtype": "glazed", "finish": "glossy", "aliases": [], "confidence": 0.816, "source": "vision"}, "alternatives": []}},
    options
  );
  materialMap["slab"] = createSculptMaterial(
    "slab",
    {"id": "slab", "name": "Concrete sidewalk slab", "type": "standard", "shaderModel": "MeshStandardMaterial / PBR approximation", "baseColor": "#d9d3c8", "color": "#d9d3c8", "albedo": {"dominant": "#d9d3c8", "secondary": ["#d9d3c8"], "samplingNotes": "sampled from reference front view"}, "colorVariation": {"palette": ["#d9d3c8"], "pattern": "mottled", "amplitude": 0.15, "heightCorrelation": 0.3}, "textureResolution": 1024, "textureProjection": {"mode": "uv", "repeat": [2.0, 2.0], "anisotropy": 8, "texelDensityIntent": "Preserve stable world/object-scale detail; do not stretch micro detail with component scale."}, "surfaceFrequencyBands": [{"id": "macro", "frequency": 2.0, "amplitude": 0.42, "role": "broad color and height breakup"}, {"id": "meso", "frequency": 12.0, "amplitude": 0.22, "role": "ridges, pores, grain, dents, or equivalent visible relief"}, {"id": "micro", "frequency": 56.0, "amplitude": 0.08, "role": "highlight breakup visible under grazing light"}], "roughness": {"base": 0.78, "variation": 0.15, "map": "independent-procedural-field", "localResponse": "higher roughness in cavities, lower roughness on worn edges"}, "metalness": {"base": 0.0, "variation": 0.0}, "normal": {"pattern": "derived-from-independent-height-field", "strength": 0.35, "scale": 24.0, "space": "tangent"}, "bump": {"pattern": "none", "amplitude": 0.0, "scale": 1.0}, "displacement": {"pattern": "none", "amplitude": 0.0, "scale": 1.0, "silhouetteAffects": false}, "ambientOcclusion": {"cavityStrength": 0.25, "contactShadowBias": 0.35, "notes": "Darken creases, seams, intersections, and recessed local features."}, "wear": {"edgeWear": 0.0, "scratches": [], "chips": []}, "dirt": {"amount": 0.0, "cavityBias": 0.0, "color": "#2F2A22"}, "localOverrides": [], "shaderNotes": ["Prefer MeshPhysicalMaterial when clearcoat, sheen, transmission, or thin-surface response is observed; otherwise use MeshStandardMaterial-compatible PBR channels.", "Generate albedo, roughness, height/normal, and AO independently; never alias albedo into roughness.", "Use normal/bump/displacement only when they map to observed surface relief.", "Use displacement geometry when the observed relief changes the close-up silhouette; texture-only relief is insufficient there."], "notes": "Replace with image-derived color, roughness, noise, and edge-wear notes.", "referenceMaterialId": "stone.natural", "materialFamily": "stone", "materialSubtype": "natural", "materialFinish": "rough-or-polished", "materialReference": {"registry": "C:\\Users\\HuynhPhan\\.img2threejs\\releases\\0c0c49bc168e648dbaf9c8c080474de0b3a941b6\\img2threejs\\docs\\materials\\material-reference.json", "profileId": "stone.natural", "method": "family-subtype-finish", "confidence": 0.86, "sourceRefs": ["three.mesh-standard", "three.mesh-physical", "adobe.pbr-guide-1", "mit.material-recognition"], "requiredMaps": ["map", "roughnessMap", "normalMap"], "optionalMaps": ["aoMap", "displacementMap", "clearcoatMap"], "validationViews": ["albedo-unlit", "neutral-studio", "grazing", "reference-beauty"]}, "clearcoat": {"base": 0.0, "variation": 0.0}, "referencePbr": {"version": "1.0", "sourceImage": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/05-slab.png", "extractor": "stage1_intake/extract_pbr_evidence.py", "method": "single-image pixel evidence with de-lighting estimate; not photogrammetry", "usable": true, "verdict": "pass", "confidence": 0.86, "estimatedFidelity": 0.86, "targetThreshold": 0.7, "hardLimit": "A single image cannot uniquely recover true albedo/roughness/normal/AO; maps are reference-derived estimates.", "maps": {"albedo": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/pbr-05-slab/slab_albedo.png", "url": "slab_albedo.png", "channel": "albedo", "source": "reference-pixel-extraction"}, "roughness": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/pbr-05-slab/slab_roughness.png", "url": "slab_roughness.png", "channel": "roughness", "source": "reference-pixel-extraction"}, "height": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/pbr-05-slab/slab_height.png", "url": "slab_height.png", "channel": "height", "source": "reference-pixel-extraction"}, "normal": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/pbr-05-slab/slab_normal.png", "url": "slab_normal.png", "channel": "normal", "source": "reference-pixel-extraction"}, "ao": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/pbr-05-slab/slab_ao.png", "url": "slab_ao.png", "channel": "ao", "source": "reference-pixel-extraction"}}, "diagnostics": {"sourceWidth": 100, "sourceHeight": 8, "mapSize": 512, "cropBBoxPixels": {"x": 0, "y": 0, "width": 100, "height": 8}, "mask": {"backgroundColor": "#D8C5B0", "backgroundNoise": 70.965, "transparentPixelFraction": 0.0, "foregroundCoverage": 0.83}, "mapStats": {"valueRange": 0.5525, "heightP90Gradient": 0.02305, "roughnessBase": 0.686, "roughnessVariation": 0.05, "normalStrength": 0.183, "blurRadius": 10}, "palette": ["#DAC7B2", "#E0CDB8", "#AF9E8E", "#484544", "#EFDBC4"]}, "warnings": ["single-image inverse rendering cannot prove true physical PBR; confidence is capped"]}, "textureAnalysis": {"finishClass": "plastic", "recipe": {"metalness": 0.05, "roughness": 0.6, "clearcoat": 0.2, "clearcoatRoughness": 0.3, "transmission": 0.0, "ior": 1.5, "envMapIntensity": 0.7, "anisotropy": 0.0, "procedural": "flat-clearcoat"}, "palette": ["#BDAFA0", "#B7A899", "#D2BFAB", "#F1DFCB", "#B2A192"], "paletteHueRisk": [], "gradientAxis": "vertical", "stats": {"meanLum": 191.2, "meanSaturation": 0.169, "gradientStrength": 0.243, "mottle": 0.01, "streakRatio": 1.11, "hueSpread": 0.0, "specularFraction": 0.0}}, "materialEvidence": {"componentId": "slab", "regionId": "slab", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/05-slab.png", "bbox": {"x": 300, "y": 462, "width": 100, "height": 8}, "sourceWidth": 768, "sourceHeight": 512, "loaderWarnings": [], "coverage": 0.002}, "observations": ["near-neutral colour response", "strong image-space gradient; verify it is material pattern, not lighting", "single-image PBR inference requires controlled render validation"], "hypothesis": {"componentId": "slab", "regionId": "slab", "materialId": null, "family": "stone", "subtype": "natural", "finish": "rough-or-polished", "aliases": [], "confidence": 0.86, "source": "vision"}, "alternatives": []}},
    options
  );
  materialMap["glass"] = createSculptMaterial(
    "glass",
    {"id": "glass", "name": "Window glass", "type": "standard", "shaderModel": "MeshStandardMaterial / PBR approximation", "baseColor": "#b9cacd", "color": "#b9cacd", "albedo": {"dominant": "#b9cacd", "secondary": ["#b9cacd"], "samplingNotes": "sampled from reference front view"}, "colorVariation": {"palette": ["#b9cacd"], "pattern": "mottled", "amplitude": 0.15, "heightCorrelation": 0.3}, "textureResolution": 1024, "textureProjection": {"mode": "uv", "repeat": [2.0, 2.0], "anisotropy": 8, "texelDensityIntent": "Preserve stable world/object-scale detail; do not stretch micro detail with component scale."}, "surfaceFrequencyBands": [{"id": "macro", "frequency": 2.0, "amplitude": 0.42, "role": "broad color and height breakup"}, {"id": "meso", "frequency": 12.0, "amplitude": 0.22, "role": "ridges, pores, grain, dents, or equivalent visible relief"}, {"id": "micro", "frequency": 56.0, "amplitude": 0.08, "role": "highlight breakup visible under grazing light"}], "roughness": {"base": 0.05, "variation": 0.15, "map": "independent-procedural-field", "localResponse": "higher roughness in cavities, lower roughness on worn edges"}, "metalness": {"base": 0.0, "variation": 0.0}, "normal": {"pattern": "derived-from-independent-height-field", "strength": 0.35, "scale": 24.0, "space": "tangent"}, "bump": {"pattern": "none", "amplitude": 0.0, "scale": 1.0}, "displacement": {"pattern": "none", "amplitude": 0.0, "scale": 1.0, "silhouetteAffects": false}, "ambientOcclusion": {"cavityStrength": 0.25, "contactShadowBias": 0.35, "notes": "Darken creases, seams, intersections, and recessed local features."}, "wear": {"edgeWear": 0.0, "scratches": [], "chips": []}, "dirt": {"amount": 0.0, "cavityBias": 0.0, "color": "#2F2A22"}, "localOverrides": [], "shaderNotes": ["Prefer MeshPhysicalMaterial when clearcoat, sheen, transmission, or thin-surface response is observed; otherwise use MeshStandardMaterial-compatible PBR channels.", "Generate albedo, roughness, height/normal, and AO independently; never alias albedo into roughness.", "Use normal/bump/displacement only when they map to observed surface relief.", "Use displacement geometry when the observed relief changes the close-up silhouette; texture-only relief is insufficient there."], "notes": "Replace with image-derived color, roughness, noise, and edge-wear notes.", "referenceMaterialId": "glass.clear", "materialFamily": "glass", "materialSubtype": "clear", "materialFinish": "polished", "materialReference": {"registry": "C:\\Users\\HuynhPhan\\.img2threejs\\releases\\0c0c49bc168e648dbaf9c8c080474de0b3a941b6\\img2threejs\\docs\\materials\\material-reference.json", "profileId": "glass.clear", "method": "family-subtype-finish", "confidence": 0.834, "sourceRefs": ["three.mesh-physical", "three.pmrem", "gltf.2", "khronos.transmission", "khronos.volume", "google.filament-pbr"], "requiredMaps": ["roughnessMap", "thicknessMap"], "optionalMaps": ["map", "normalMap", "transmissionMap"], "validationViews": ["neutral-studio", "environment-reflection", "backlight-transmission", "reference-beauty"]}, "transmission": {"base": 1.0, "variation": 0.0}, "ior": {"base": 1.5, "variation": 0.0}, "referencePbr": {"version": "1.0", "sourceImage": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/06-glass.png", "extractor": "stage1_intake/extract_pbr_evidence.py", "method": "single-image pixel evidence with de-lighting estimate; not photogrammetry", "usable": true, "verdict": "pass", "confidence": 0.834, "estimatedFidelity": 0.834, "targetThreshold": 0.7, "hardLimit": "A single image cannot uniquely recover true albedo/roughness/normal/AO; maps are reference-derived estimates.", "maps": {"albedo": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/pbr-06-glass/glass_albedo.png", "url": "glass_albedo.png", "channel": "albedo", "source": "reference-pixel-extraction"}, "roughness": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/pbr-06-glass/glass_roughness.png", "url": "glass_roughness.png", "channel": "roughness", "source": "reference-pixel-extraction"}, "height": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/pbr-06-glass/glass_height.png", "url": "glass_height.png", "channel": "height", "source": "reference-pixel-extraction"}, "normal": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/pbr-06-glass/glass_normal.png", "url": "glass_normal.png", "channel": "normal", "source": "reference-pixel-extraction"}, "ao": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/pbr-06-glass/glass_ao.png", "url": "glass_ao.png", "channel": "ao", "source": "reference-pixel-extraction"}}, "diagnostics": {"sourceWidth": 30, "sourceHeight": 30, "mapSize": 512, "cropBBoxPixels": {"x": 0, "y": 0, "width": 30, "height": 30}, "mask": {"backgroundColor": "#AFA084", "backgroundNoise": 101.691, "transparentPixelFraction": 0.0, "foregroundCoverage": 0.8911}, "mapStats": {"valueRange": 0.3045, "heightP90Gradient": 0.03384, "roughnessBase": 0.697, "roughnessVariation": 0.057, "normalStrength": 0.196, "blurRadius": 10}, "palette": ["#6E5C49", "#A6977D", "#B4A488", "#93866F", "#786F5E"]}, "warnings": ["single-image inverse rendering cannot prove true physical PBR; confidence is capped"]}, "textureAnalysis": {"finishClass": "painted-metal", "recipe": {"metalness": 0.0, "roughness": 0.5, "clearcoat": 1.0, "clearcoatRoughness": 0.05, "transmission": 0.0, "ior": 1.5, "envMapIntensity": 1.0, "anisotropy": 0.0, "procedural": "flat-clearcoat"}, "palette": ["#735E4A", "#6E6757", "#8A7F6A", "#A8987D", "#B6A78A"], "paletteHueRisk": [], "gradientAxis": "vertical", "stats": {"meanLum": 127.9, "meanSaturation": 0.248, "gradientStrength": 0.337, "mottle": 0.006, "streakRatio": 0.49, "hueSpread": 0.003, "specularFraction": 0.0}}, "materialEvidence": {"componentId": "door_glass", "regionId": "glass", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/06-glass.png", "bbox": {"x": 360, "y": 380, "width": 30, "height": 30}, "sourceWidth": 768, "sourceHeight": 512, "loaderWarnings": [], "coverage": 0.0023}, "observations": ["chromatic base-colour response", "directional surface frequency", "strong image-space gradient; verify it is material pattern, not lighting", "single-image PBR inference requires controlled render validation"], "hypothesis": {"componentId": "door_glass", "regionId": "glass", "materialId": null, "family": "glass", "subtype": "clear", "finish": "polished", "aliases": [], "confidence": 0.834, "source": "vision"}, "alternatives": []}, "needsEnvironment": true},
    options
  );
  materialMap["sign"] = createSculptMaterial(
    "sign",
    {"id": "sign", "name": "Cream sign face", "type": "standard", "shaderModel": "MeshStandardMaterial / PBR approximation", "baseColor": "#f6e6c2", "color": "#f6e6c2", "albedo": {"dominant": "#f6e6c2", "secondary": ["#f6e6c2"], "samplingNotes": "sampled from reference front view"}, "colorVariation": {"palette": ["#f6e6c2"], "pattern": "mottled", "amplitude": 0.15, "heightCorrelation": 0.3}, "textureResolution": 1024, "textureProjection": {"mode": "uv", "repeat": [2.0, 2.0], "anisotropy": 8, "texelDensityIntent": "Preserve stable world/object-scale detail; do not stretch micro detail with component scale."}, "surfaceFrequencyBands": [{"id": "macro", "frequency": 2.0, "amplitude": 0.42, "role": "broad color and height breakup"}, {"id": "meso", "frequency": 12.0, "amplitude": 0.22, "role": "ridges, pores, grain, dents, or equivalent visible relief"}, {"id": "micro", "frequency": 56.0, "amplitude": 0.08, "role": "highlight breakup visible under grazing light"}], "roughness": {"base": 0.42, "variation": 0.15, "map": "independent-procedural-field", "localResponse": "higher roughness in cavities, lower roughness on worn edges"}, "metalness": {"base": 0.0, "variation": 0.0}, "normal": {"pattern": "derived-from-independent-height-field", "strength": 0.35, "scale": 24.0, "space": "tangent"}, "bump": {"pattern": "none", "amplitude": 0.0, "scale": 1.0}, "displacement": {"pattern": "none", "amplitude": 0.0, "scale": 1.0, "silhouetteAffects": false}, "ambientOcclusion": {"cavityStrength": 0.25, "contactShadowBias": 0.35, "notes": "Darken creases, seams, intersections, and recessed local features."}, "wear": {"edgeWear": 0.0, "scratches": [], "chips": []}, "dirt": {"amount": 0.0, "cavityBias": 0.0, "color": "#2F2A22"}, "localOverrides": [], "shaderNotes": ["Prefer MeshPhysicalMaterial when clearcoat, sheen, transmission, or thin-surface response is observed; otherwise use MeshStandardMaterial-compatible PBR channels.", "Generate albedo, roughness, height/normal, and AO independently; never alias albedo into roughness.", "Use normal/bump/displacement only when they map to observed surface relief.", "Use displacement geometry when the observed relief changes the close-up silhouette; texture-only relief is insufficient there."], "notes": "Replace with image-derived color, roughness, noise, and edge-wear notes.", "referenceMaterialId": "wood.varnished", "materialFamily": "wood", "materialSubtype": "generic", "materialFinish": "varnished", "materialReference": {"registry": "C:\\Users\\HuynhPhan\\.img2threejs\\releases\\0c0c49bc168e648dbaf9c8c080474de0b3a941b6\\img2threejs\\docs\\materials\\material-reference.json", "profileId": "wood.varnished", "method": "family-subtype-finish", "confidence": 0.829, "sourceRefs": ["three.mesh-physical", "three.texture", "adobe.pbr-guide-1", "google.filament-pbr"], "requiredMaps": ["map", "roughnessMap", "normalMap"], "optionalMaps": ["clearcoatMap", "clearcoatRoughnessMap", "aoMap"], "validationViews": ["albedo-unlit", "neutral-studio", "grazing", "environment-reflection"]}, "clearcoat": {"base": 0.75, "variation": 0.0}, "clearcoatRoughness": {"base": 0.16, "variation": 0.0}, "ior": {"base": 1.5, "variation": 0.0}, "referencePbr": {"version": "1.0", "sourceImage": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/07-sign.png", "extractor": "stage1_intake/extract_pbr_evidence.py", "method": "single-image pixel evidence with de-lighting estimate; not photogrammetry", "usable": true, "verdict": "pass", "confidence": 0.829, "estimatedFidelity": 0.829, "targetThreshold": 0.7, "hardLimit": "A single image cannot uniquely recover true albedo/roughness/normal/AO; maps are reference-derived estimates.", "maps": {"albedo": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/pbr-07-sign/sign_albedo.png", "url": "sign_albedo.png", "channel": "albedo", "source": "reference-pixel-extraction"}, "roughness": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/pbr-07-sign/sign_roughness.png", "url": "sign_roughness.png", "channel": "roughness", "source": "reference-pixel-extraction"}, "height": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/pbr-07-sign/sign_height.png", "url": "sign_height.png", "channel": "height", "source": "reference-pixel-extraction"}, "normal": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/pbr-07-sign/sign_normal.png", "url": "sign_normal.png", "channel": "normal", "source": "reference-pixel-extraction"}, "ao": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/pbr-07-sign/sign_ao.png", "url": "sign_ao.png", "channel": "ao", "source": "reference-pixel-extraction"}}, "diagnostics": {"sourceWidth": 15, "sourceHeight": 20, "mapSize": 512, "cropBBoxPixels": {"x": 0, "y": 0, "width": 15, "height": 20}, "mask": {"backgroundColor": "#FBE2BB", "backgroundNoise": 138.054, "transparentPixelFraction": 0.0, "foregroundCoverage": 0.92}, "mapStats": {"valueRange": 0.4973, "heightP90Gradient": 0.03928, "roughnessBase": 0.684, "roughnessVariation": 0.056, "normalStrength": 0.202, "blurRadius": 10}, "palette": ["#FBE1B8", "#5C9E9C", "#5A776E", "#FBE9C6", "#C8B68F"]}, "warnings": ["image is not clearly isolated from background; using most pixels as material evidence", "object/background separation is weak", "single-image inverse rendering cannot prove true physical PBR; confidence is capped"]}, "textureAnalysis": {"finishClass": "painted-metal", "recipe": {"metalness": 0.0, "roughness": 0.5, "clearcoat": 1.0, "clearcoatRoughness": 0.05, "transmission": 0.0, "ior": 1.5, "envMapIntensity": 1.0, "anisotropy": 0.0, "procedural": "flat-clearcoat"}, "palette": ["#9EB2A6", "#96B5A7", "#EAD9B1", "#F3D9B3", "#F0D6B0"], "paletteHueRisk": [], "gradientAxis": "horizontal", "stats": {"meanLum": 198.9, "meanSaturation": 0.284, "gradientStrength": 0.264, "mottle": 0.012, "streakRatio": 1.02, "hueSpread": 0.569, "specularFraction": 0.105}}, "materialEvidence": {"componentId": "sign", "regionId": "sign", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/07-sign.png", "bbox": {"x": 340, "y": 85, "width": 15, "height": 20}, "sourceWidth": 768, "sourceHeight": 512, "loaderWarnings": [], "coverage": 0.0008}, "observations": ["chromatic base-colour response", "strong image-space gradient; verify it is material pattern, not lighting", "single-image PBR inference requires controlled render validation"], "hypothesis": {"componentId": "sign", "regionId": "sign", "materialId": null, "family": "wood", "subtype": "generic", "finish": "varnished", "aliases": [], "confidence": 0.829, "source": "vision"}, "alternatives": []}},
    options
  );
  materialMap["sign_rim"] = createSculptMaterial(
    "sign_rim",
    {"id": "sign_rim", "name": "Teal sign rim", "type": "standard", "shaderModel": "MeshStandardMaterial / PBR approximation", "baseColor": "#3f8c94", "color": "#3f8c94", "albedo": {"dominant": "#3f8c94", "secondary": ["#3f8c94"], "samplingNotes": "sampled from reference front view"}, "colorVariation": {"palette": ["#3f8c94"], "pattern": "mottled", "amplitude": 0.15, "heightCorrelation": 0.3}, "textureResolution": 1024, "textureProjection": {"mode": "uv", "repeat": [2.0, 2.0], "anisotropy": 8, "texelDensityIntent": "Preserve stable world/object-scale detail; do not stretch micro detail with component scale."}, "surfaceFrequencyBands": [{"id": "macro", "frequency": 2.0, "amplitude": 0.42, "role": "broad color and height breakup"}, {"id": "meso", "frequency": 12.0, "amplitude": 0.22, "role": "ridges, pores, grain, dents, or equivalent visible relief"}, {"id": "micro", "frequency": 56.0, "amplitude": 0.08, "role": "highlight breakup visible under grazing light"}], "roughness": {"base": 0.42, "variation": 0.15, "map": "independent-procedural-field", "localResponse": "higher roughness in cavities, lower roughness on worn edges"}, "metalness": {"base": 0.0, "variation": 0.0}, "normal": {"pattern": "derived-from-independent-height-field", "strength": 0.35, "scale": 24.0, "space": "tangent"}, "bump": {"pattern": "none", "amplitude": 0.0, "scale": 1.0}, "displacement": {"pattern": "none", "amplitude": 0.0, "scale": 1.0, "silhouetteAffects": false}, "ambientOcclusion": {"cavityStrength": 0.25, "contactShadowBias": 0.35, "notes": "Darken creases, seams, intersections, and recessed local features."}, "wear": {"edgeWear": 0.0, "scratches": [], "chips": []}, "dirt": {"amount": 0.0, "cavityBias": 0.0, "color": "#2F2A22"}, "localOverrides": [], "shaderNotes": ["Prefer MeshPhysicalMaterial when clearcoat, sheen, transmission, or thin-surface response is observed; otherwise use MeshStandardMaterial-compatible PBR channels.", "Generate albedo, roughness, height/normal, and AO independently; never alias albedo into roughness.", "Use normal/bump/displacement only when they map to observed surface relief.", "Use displacement geometry when the observed relief changes the close-up silhouette; texture-only relief is insufficient there."], "notes": "Replace with image-derived color, roughness, noise, and edge-wear notes.", "referenceMaterialId": "wood.varnished", "materialFamily": "wood", "materialSubtype": "generic", "materialFinish": "varnished", "materialReference": {"registry": "C:\\Users\\HuynhPhan\\.img2threejs\\releases\\0c0c49bc168e648dbaf9c8c080474de0b3a941b6\\img2threejs\\docs\\materials\\material-reference.json", "profileId": "wood.varnished", "method": "family-subtype-finish", "confidence": 0.829, "sourceRefs": ["three.mesh-physical", "three.texture", "adobe.pbr-guide-1", "google.filament-pbr"], "requiredMaps": ["map", "roughnessMap", "normalMap"], "optionalMaps": ["clearcoatMap", "clearcoatRoughnessMap", "aoMap"], "validationViews": ["albedo-unlit", "neutral-studio", "grazing", "environment-reflection"]}, "clearcoat": {"base": 0.75, "variation": 0.0}, "clearcoatRoughness": {"base": 0.16, "variation": 0.0}, "ior": {"base": 1.5, "variation": 0.0}, "referencePbr": {"version": "1.0", "sourceImage": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/08-sign_rim.png", "extractor": "stage1_intake/extract_pbr_evidence.py", "method": "single-image pixel evidence with de-lighting estimate; not photogrammetry", "usable": true, "verdict": "pass", "confidence": 0.829, "estimatedFidelity": 0.829, "targetThreshold": 0.7, "hardLimit": "A single image cannot uniquely recover true albedo/roughness/normal/AO; maps are reference-derived estimates.", "maps": {"albedo": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/pbr-08-sign_rim/sign-rim_albedo.png", "url": "sign-rim_albedo.png", "channel": "albedo", "source": "reference-pixel-extraction"}, "roughness": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/pbr-08-sign_rim/sign-rim_roughness.png", "url": "sign-rim_roughness.png", "channel": "roughness", "source": "reference-pixel-extraction"}, "height": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/pbr-08-sign_rim/sign-rim_height.png", "url": "sign-rim_height.png", "channel": "height", "source": "reference-pixel-extraction"}, "normal": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/pbr-08-sign_rim/sign-rim_normal.png", "url": "sign-rim_normal.png", "channel": "normal", "source": "reference-pixel-extraction"}, "ao": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/pbr-08-sign_rim/sign-rim_ao.png", "url": "sign-rim_ao.png", "channel": "ao", "source": "reference-pixel-extraction"}}, "diagnostics": {"sourceWidth": 10, "sourceHeight": 18, "mapSize": 512, "cropBBoxPixels": {"x": 0, "y": 0, "width": 10, "height": 18}, "mask": {"backgroundColor": "#569D99", "backgroundNoise": 130.847, "transparentPixelFraction": 0.0, "foregroundCoverage": 0.9278}, "mapStats": {"valueRange": 0.5505, "heightP90Gradient": 0.02935, "roughnessBase": 0.685, "roughnessVariation": 0.055, "normalStrength": 0.191, "blurRadius": 10}, "palette": ["#529997", "#FADAA8", "#5E7D70", "#BD9461", "#375C5D"]}, "warnings": ["image is not clearly isolated from background; using most pixels as material evidence", "object/background separation is weak", "single-image inverse rendering cannot prove true physical PBR; confidence is capped"]}, "textureAnalysis": {"finishClass": "painted-metal", "recipe": {"metalness": 0.0, "roughness": 0.5, "clearcoat": 1.0, "clearcoatRoughness": 0.05, "transmission": 0.0, "ior": 1.5, "envMapIntensity": 1.0, "anisotropy": 0.0, "procedural": "flat-clearcoat"}, "palette": ["#68918D", "#539190", "#668778", "#B4B595", "#CDC19D"], "paletteHueRisk": [], "gradientAxis": "horizontal", "stats": {"meanLum": 150.4, "meanSaturation": 0.393, "gradientStrength": 0.298, "mottle": 0.01, "streakRatio": 0.95, "hueSpread": 0.521, "specularFraction": 0.0}}, "materialEvidence": {"componentId": "sign_rim", "regionId": "sign_rim", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/08-sign_rim.png", "bbox": {"x": 326, "y": 118, "width": 10, "height": 18}, "sourceWidth": 768, "sourceHeight": 512, "loaderWarnings": [], "coverage": 0.0005}, "observations": ["chromatic base-colour response", "strong image-space gradient; verify it is material pattern, not lighting", "single-image PBR inference requires controlled render validation"], "hypothesis": {"componentId": "sign_rim", "regionId": "sign_rim", "materialId": null, "family": "wood", "subtype": "generic", "finish": "varnished", "aliases": [], "confidence": 0.829, "source": "vision"}, "alternatives": []}},
    options
  );
  materialMap["paw"] = createSculptMaterial(
    "paw",
    {"id": "paw", "name": "Dark paw print", "type": "standard", "shaderModel": "MeshStandardMaterial / PBR approximation", "baseColor": "#4a3f3a", "color": "#4a3f3a", "albedo": {"dominant": "#4a3f3a", "secondary": ["#4a3f3a"], "samplingNotes": "sampled from reference front view"}, "colorVariation": {"palette": ["#4a3f3a"], "pattern": "mottled", "amplitude": 0.15, "heightCorrelation": 0.3}, "textureResolution": 1024, "textureProjection": {"mode": "uv", "repeat": [2.0, 2.0], "anisotropy": 8, "texelDensityIntent": "Preserve stable world/object-scale detail; do not stretch micro detail with component scale."}, "surfaceFrequencyBands": [{"id": "macro", "frequency": 2.0, "amplitude": 0.42, "role": "broad color and height breakup"}, {"id": "meso", "frequency": 12.0, "amplitude": 0.22, "role": "ridges, pores, grain, dents, or equivalent visible relief"}, {"id": "micro", "frequency": 56.0, "amplitude": 0.08, "role": "highlight breakup visible under grazing light"}], "roughness": {"base": 0.68, "variation": 0.15, "map": "independent-procedural-field", "localResponse": "higher roughness in cavities, lower roughness on worn edges"}, "metalness": {"base": 0.0, "variation": 0.0}, "normal": {"pattern": "derived-from-independent-height-field", "strength": 0.35, "scale": 24.0, "space": "tangent"}, "bump": {"pattern": "none", "amplitude": 0.0, "scale": 1.0}, "displacement": {"pattern": "none", "amplitude": 0.0, "scale": 1.0, "silhouetteAffects": false}, "ambientOcclusion": {"cavityStrength": 0.25, "contactShadowBias": 0.35, "notes": "Darken creases, seams, intersections, and recessed local features."}, "wear": {"edgeWear": 0.0, "scratches": [], "chips": []}, "dirt": {"amount": 0.0, "cavityBias": 0.0, "color": "#2F2A22"}, "localOverrides": [], "shaderNotes": ["Prefer MeshPhysicalMaterial when clearcoat, sheen, transmission, or thin-surface response is observed; otherwise use MeshStandardMaterial-compatible PBR channels.", "Generate albedo, roughness, height/normal, and AO independently; never alias albedo into roughness.", "Use normal/bump/displacement only when they map to observed surface relief.", "Use displacement geometry when the observed relief changes the close-up silhouette; texture-only relief is insufficient there."], "notes": "Replace with image-derived color, roughness, noise, and edge-wear notes.", "referenceMaterialId": "plastic.matte", "materialFamily": "plastic", "materialSubtype": "generic-polymer", "materialFinish": "matte", "materialReference": {"registry": "C:\\Users\\HuynhPhan\\.img2threejs\\releases\\0c0c49bc168e648dbaf9c8c080474de0b3a941b6\\img2threejs\\docs\\materials\\material-reference.json", "profileId": "plastic.matte", "method": "family-subtype-finish", "confidence": 0.724, "sourceRefs": ["three.mesh-standard", "adobe.pbr-guide-1", "google.filament-pbr", "mit.material-recognition"], "requiredMaps": ["map", "roughnessMap"], "optionalMaps": ["normalMap", "aoMap"], "validationViews": ["albedo-unlit", "neutral-studio", "grazing"]}, "ior": {"base": 1.5, "variation": 0.0}, "referencePbr": {"version": "1.0", "sourceImage": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/09-paw.png", "extractor": "stage1_intake/extract_pbr_evidence.py", "method": "single-image pixel evidence with de-lighting estimate; not photogrammetry", "usable": true, "verdict": "pass", "confidence": 0.724, "estimatedFidelity": 0.724, "targetThreshold": 0.7, "hardLimit": "A single image cannot uniquely recover true albedo/roughness/normal/AO; maps are reference-derived estimates.", "maps": {"albedo": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/pbr-09-paw/paw_albedo.png", "url": "paw_albedo.png", "channel": "albedo", "source": "reference-pixel-extraction"}, "roughness": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/pbr-09-paw/paw_roughness.png", "url": "paw_roughness.png", "channel": "roughness", "source": "reference-pixel-extraction"}, "height": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/pbr-09-paw/paw_height.png", "url": "paw_height.png", "channel": "height", "source": "reference-pixel-extraction"}, "normal": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/pbr-09-paw/paw_normal.png", "url": "paw_normal.png", "channel": "normal", "source": "reference-pixel-extraction"}, "ao": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/pbr-09-paw/paw_ao.png", "url": "paw_ao.png", "channel": "ao", "source": "reference-pixel-extraction"}}, "diagnostics": {"sourceWidth": 25, "sourceHeight": 14, "mapSize": 512, "cropBBoxPixels": {"x": 0, "y": 0, "width": 25, "height": 14}, "mask": {"backgroundColor": "#665346", "backgroundNoise": 6.403, "transparentPixelFraction": 0.0, "foregroundCoverage": 1.0}, "mapStats": {"valueRange": 0.08, "heightP90Gradient": 0.01602, "roughnessBase": 0.693, "roughnessVariation": 0.05, "normalStrength": 0.175, "blurRadius": 10}, "palette": ["#675447", "#645245", "#665346", "#625044", "#695649"]}, "warnings": ["image is not clearly isolated from background; using most pixels as material evidence", "object/background separation is weak", "single-image inverse rendering cannot prove true physical PBR; confidence is capped", "low value range weakens height/roughness inference"]}, "textureAnalysis": {"finishClass": "painted-metal", "recipe": {"metalness": 0.0, "roughness": 0.5, "clearcoat": 1.0, "clearcoatRoughness": 0.05, "transmission": 0.0, "ior": 1.5, "envMapIntensity": 1.0, "anisotropy": 0.0, "procedural": "flat-clearcoat"}, "palette": ["#675548", "#655246", "#655245", "#645145", "#645145"], "paletteHueRisk": [], "gradientAxis": "horizontal", "stats": {"meanLum": 86.8, "meanSaturation": 0.311, "gradientStrength": 0.014, "mottle": 0.001, "streakRatio": 1.58, "hueSpread": 0.0, "specularFraction": 0.0}}, "materialEvidence": {"componentId": "paw_pad", "regionId": "paw", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/09-paw.png", "bbox": {"x": 370, "y": 125, "width": 25, "height": 14}, "sourceWidth": 768, "sourceHeight": 512, "loaderWarnings": [], "coverage": 0.0009}, "observations": ["chromatic base-colour response", "single-image PBR inference requires controlled render validation"], "hypothesis": {"componentId": "paw_pad", "regionId": "paw", "materialId": null, "family": "plastic", "subtype": "generic-polymer", "finish": "matte", "aliases": [], "confidence": 0.724, "source": "vision"}, "alternatives": []}},
    options
  );
  materialMap["cross"] = createSculptMaterial(
    "cross",
    {"id": "cross", "name": "Red cross sticker", "type": "standard", "shaderModel": "MeshStandardMaterial / PBR approximation", "baseColor": "#e23b2e", "color": "#e23b2e", "albedo": {"dominant": "#e23b2e", "secondary": ["#e23b2e"], "samplingNotes": "sampled from reference front view"}, "colorVariation": {"palette": ["#e23b2e"], "pattern": "mottled", "amplitude": 0.15, "heightCorrelation": 0.3}, "textureResolution": 1024, "textureProjection": {"mode": "uv", "repeat": [2.0, 2.0], "anisotropy": 8, "texelDensityIntent": "Preserve stable world/object-scale detail; do not stretch micro detail with component scale."}, "surfaceFrequencyBands": [{"id": "macro", "frequency": 2.0, "amplitude": 0.42, "role": "broad color and height breakup"}, {"id": "meso", "frequency": 12.0, "amplitude": 0.22, "role": "ridges, pores, grain, dents, or equivalent visible relief"}, {"id": "micro", "frequency": 56.0, "amplitude": 0.08, "role": "highlight breakup visible under grazing light"}], "roughness": {"base": 0.28, "variation": 0.15, "map": "independent-procedural-field", "localResponse": "higher roughness in cavities, lower roughness on worn edges"}, "metalness": {"base": 0.0, "variation": 0.0}, "normal": {"pattern": "derived-from-independent-height-field", "strength": 0.35, "scale": 24.0, "space": "tangent"}, "bump": {"pattern": "none", "amplitude": 0.0, "scale": 1.0}, "displacement": {"pattern": "none", "amplitude": 0.0, "scale": 1.0, "silhouetteAffects": false}, "ambientOcclusion": {"cavityStrength": 0.25, "contactShadowBias": 0.35, "notes": "Darken creases, seams, intersections, and recessed local features."}, "wear": {"edgeWear": 0.0, "scratches": [], "chips": []}, "dirt": {"amount": 0.0, "cavityBias": 0.0, "color": "#2F2A22"}, "localOverrides": [], "shaderNotes": ["Prefer MeshPhysicalMaterial when clearcoat, sheen, transmission, or thin-surface response is observed; otherwise use MeshStandardMaterial-compatible PBR channels.", "Generate albedo, roughness, height/normal, and AO independently; never alias albedo into roughness.", "Use normal/bump/displacement only when they map to observed surface relief.", "Use displacement geometry when the observed relief changes the close-up silhouette; texture-only relief is insufficient there."], "notes": "Replace with image-derived color, roughness, noise, and edge-wear notes.", "referenceMaterialId": "plastic.glossy", "materialFamily": "plastic", "materialSubtype": "generic-polymer", "materialFinish": "glossy", "materialReference": {"registry": "C:\\Users\\HuynhPhan\\.img2threejs\\releases\\0c0c49bc168e648dbaf9c8c080474de0b3a941b6\\img2threejs\\docs\\materials\\material-reference.json", "profileId": "plastic.glossy", "method": "family-subtype-finish", "confidence": 0.751, "sourceRefs": ["three.mesh-physical", "three.mesh-standard", "adobe.pbr-guide-1", "google.filament-pbr", "mit.material-recognition"], "requiredMaps": ["map", "roughnessMap"], "optionalMaps": ["normalMap", "clearcoatMap"], "validationViews": ["neutral-studio", "grazing", "environment-reflection", "reference-beauty"]}, "clearcoat": {"base": 0.2, "variation": 0.0}, "clearcoatRoughness": {"base": 0.18, "variation": 0.0}, "ior": {"base": 1.5, "variation": 0.0}, "referencePbr": {"version": "1.0", "sourceImage": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/10-cross.png", "extractor": "stage1_intake/extract_pbr_evidence.py", "method": "single-image pixel evidence with de-lighting estimate; not photogrammetry", "usable": true, "verdict": "pass", "confidence": 0.751, "estimatedFidelity": 0.751, "targetThreshold": 0.7, "hardLimit": "A single image cannot uniquely recover true albedo/roughness/normal/AO; maps are reference-derived estimates.", "maps": {"albedo": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/pbr-10-cross/cross_albedo.png", "url": "cross_albedo.png", "channel": "albedo", "source": "reference-pixel-extraction"}, "roughness": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/pbr-10-cross/cross_roughness.png", "url": "cross_roughness.png", "channel": "roughness", "source": "reference-pixel-extraction"}, "height": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/pbr-10-cross/cross_height.png", "url": "cross_height.png", "channel": "height", "source": "reference-pixel-extraction"}, "normal": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/pbr-10-cross/cross_normal.png", "url": "cross_normal.png", "channel": "normal", "source": "reference-pixel-extraction"}, "ao": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/pbr-10-cross/cross_ao.png", "url": "cross_ao.png", "channel": "ao", "source": "reference-pixel-extraction"}}, "diagnostics": {"sourceWidth": 36, "sourceHeight": 10, "mapSize": 512, "cropBBoxPixels": {"x": 0, "y": 0, "width": 36, "height": 10}, "mask": {"backgroundColor": "#E84824", "backgroundNoise": 17.692, "transparentPixelFraction": 0.0, "foregroundCoverage": 1.0}, "mapStats": {"valueRange": 0.08, "heightP90Gradient": 0.02562, "roughnessBase": 0.699, "roughnessVariation": 0.05, "normalStrength": 0.186, "blurRadius": 10}, "palette": ["#E64320", "#E84825", "#E94D29", "#EB542F", "#D83212"]}, "warnings": ["image is not clearly isolated from background; using most pixels as material evidence", "object/background separation is weak", "single-image inverse rendering cannot prove true physical PBR; confidence is capped", "low value range weakens height/roughness inference"]}, "textureAnalysis": {"finishClass": "painted-metal", "recipe": {"metalness": 0.0, "roughness": 0.5, "clearcoat": 1.0, "clearcoatRoughness": 0.05, "transmission": 0.0, "ior": 1.5, "envMapIntensity": 1.0, "anisotropy": 0.0, "procedural": "flat-clearcoat"}, "palette": ["#E1411D", "#E84A26", "#E74825", "#E74724", "#E74724"], "paletteHueRisk": [], "gradientAxis": "vertical", "stats": {"meanLum": 115.9, "meanSaturation": 0.842, "gradientStrength": 0.039, "mottle": 0.002, "streakRatio": 1.26, "hueSpread": 0.0, "specularFraction": 0.0}}, "materialEvidence": {"componentId": "cross_h", "regionId": "cross", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/10-cross.png", "bbox": {"x": 372, "y": 296, "width": 36, "height": 10}, "sourceWidth": 768, "sourceHeight": 512, "loaderWarnings": [], "coverage": 0.0009}, "observations": ["chromatic base-colour response", "single-image PBR inference requires controlled render validation"], "hypothesis": {"componentId": "cross_h", "regionId": "cross", "materialId": null, "family": "plastic", "subtype": "generic-polymer", "finish": "glossy", "aliases": [], "confidence": 0.751, "source": "vision"}, "alternatives": []}},
    options
  );
  materialMap["wood"] = createSculptMaterial(
    "wood",
    {"id": "wood", "name": "Bench wood", "type": "standard", "shaderModel": "MeshStandardMaterial / PBR approximation", "baseColor": "#b66a32", "color": "#b66a32", "albedo": {"dominant": "#b66a32", "secondary": ["#9a5626"], "samplingNotes": "sampled from reference front view"}, "colorVariation": {"palette": ["#b66a32", "#9a5626"], "pattern": "mottled", "amplitude": 0.15, "heightCorrelation": 0.3}, "textureResolution": 1024, "textureProjection": {"mode": "uv", "repeat": [2.0, 2.0], "anisotropy": 8, "texelDensityIntent": "Preserve stable world/object-scale detail; do not stretch micro detail with component scale."}, "surfaceFrequencyBands": [{"id": "macro", "frequency": 2.0, "amplitude": 0.42, "role": "broad color and height breakup"}, {"id": "meso", "frequency": 12.0, "amplitude": 0.22, "role": "ridges, pores, grain, dents, or equivalent visible relief"}, {"id": "micro", "frequency": 56.0, "amplitude": 0.08, "role": "highlight breakup visible under grazing light"}], "roughness": {"base": 0.42, "variation": 0.15, "map": "independent-procedural-field", "localResponse": "higher roughness in cavities, lower roughness on worn edges"}, "metalness": {"base": 0.0, "variation": 0.0}, "normal": {"pattern": "derived-from-independent-height-field", "strength": 0.35, "scale": 24.0, "space": "tangent"}, "bump": {"pattern": "none", "amplitude": 0.0, "scale": 1.0}, "displacement": {"pattern": "none", "amplitude": 0.0, "scale": 1.0, "silhouetteAffects": false}, "ambientOcclusion": {"cavityStrength": 0.25, "contactShadowBias": 0.35, "notes": "Darken creases, seams, intersections, and recessed local features."}, "wear": {"edgeWear": 0.0, "scratches": [], "chips": []}, "dirt": {"amount": 0.0, "cavityBias": 0.0, "color": "#2F2A22"}, "localOverrides": [], "shaderNotes": ["Prefer MeshPhysicalMaterial when clearcoat, sheen, transmission, or thin-surface response is observed; otherwise use MeshStandardMaterial-compatible PBR channels.", "Generate albedo, roughness, height/normal, and AO independently; never alias albedo into roughness.", "Use normal/bump/displacement only when they map to observed surface relief.", "Use displacement geometry when the observed relief changes the close-up silhouette; texture-only relief is insufficient there."], "notes": "Replace with image-derived color, roughness, noise, and edge-wear notes.", "referenceMaterialId": "wood.varnished", "materialFamily": "wood", "materialSubtype": "generic", "materialFinish": "varnished", "materialReference": {"registry": "C:\\Users\\HuynhPhan\\.img2threejs\\releases\\0c0c49bc168e648dbaf9c8c080474de0b3a941b6\\img2threejs\\docs\\materials\\material-reference.json", "profileId": "wood.varnished", "method": "family-subtype-finish", "confidence": 0.79, "sourceRefs": ["three.mesh-physical", "three.texture", "adobe.pbr-guide-1", "google.filament-pbr"], "requiredMaps": ["map", "roughnessMap", "normalMap"], "optionalMaps": ["clearcoatMap", "clearcoatRoughnessMap", "aoMap"], "validationViews": ["albedo-unlit", "neutral-studio", "grazing", "environment-reflection"]}, "clearcoat": {"base": 0.75, "variation": 0.0}, "clearcoatRoughness": {"base": 0.16, "variation": 0.0}, "ior": {"base": 1.5, "variation": 0.0}, "referencePbr": {"version": "1.0", "sourceImage": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/11-wood.png", "extractor": "stage1_intake/extract_pbr_evidence.py", "method": "single-image pixel evidence with de-lighting estimate; not photogrammetry", "usable": true, "verdict": "pass", "confidence": 0.79, "estimatedFidelity": 0.79, "targetThreshold": 0.7, "hardLimit": "A single image cannot uniquely recover true albedo/roughness/normal/AO; maps are reference-derived estimates.", "maps": {"albedo": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/pbr-11-wood/wood_albedo.png", "url": "wood_albedo.png", "channel": "albedo", "source": "reference-pixel-extraction"}, "roughness": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/pbr-11-wood/wood_roughness.png", "url": "wood_roughness.png", "channel": "roughness", "source": "reference-pixel-extraction"}, "height": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/pbr-11-wood/wood_height.png", "url": "wood_height.png", "channel": "height", "source": "reference-pixel-extraction"}, "normal": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/pbr-11-wood/wood_normal.png", "url": "wood_normal.png", "channel": "normal", "source": "reference-pixel-extraction"}, "ao": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/pbr-11-wood/wood_ao.png", "url": "wood_ao.png", "channel": "ao", "source": "reference-pixel-extraction"}}, "diagnostics": {"sourceWidth": 50, "sourceHeight": 12, "mapSize": 512, "cropBBoxPixels": {"x": 0, "y": 0, "width": 50, "height": 12}, "mask": {"backgroundColor": "#DB8C4D", "backgroundNoise": 118.849, "transparentPixelFraction": 0.0, "foregroundCoverage": 0.98}, "mapStats": {"valueRange": 0.3237, "heightP90Gradient": 0.03577, "roughnessBase": 0.692, "roughnessVariation": 0.053, "normalStrength": 0.198, "blurRadius": 10}, "palette": ["#D58544", "#DB8C4B", "#C77A3E", "#7C3D17", "#BD9C81"]}, "warnings": ["image is not clearly isolated from background; using most pixels as material evidence", "object/background separation is weak", "single-image inverse rendering cannot prove true physical PBR; confidence is capped"]}, "textureAnalysis": {"finishClass": "painted-metal", "recipe": {"metalness": 0.0, "roughness": 0.5, "clearcoat": 1.0, "clearcoatRoughness": 0.05, "transmission": 0.0, "ior": 1.5, "envMapIntensity": 1.0, "anisotropy": 0.0, "procedural": "flat-clearcoat"}, "palette": ["#D58849", "#D38646", "#D28345", "#D48545", "#7D401A"], "paletteHueRisk": [], "gradientAxis": "vertical", "stats": {"meanLum": 145.3, "meanSaturation": 0.675, "gradientStrength": 0.3, "mottle": 0.009, "streakRatio": 1.26, "hueSpread": 0.0, "specularFraction": 0.0}}, "materialEvidence": {"componentId": "bench_seat", "regionId": "wood", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/11-wood.png", "bbox": {"x": 175, "y": 380, "width": 50, "height": 12}, "sourceWidth": 768, "sourceHeight": 512, "loaderWarnings": [], "coverage": 0.0015}, "observations": ["chromatic base-colour response", "strong image-space gradient; verify it is material pattern, not lighting", "single-image PBR inference requires controlled render validation"], "hypothesis": {"componentId": "bench_seat", "regionId": "wood", "materialId": null, "family": "wood", "subtype": "generic", "finish": "varnished", "aliases": [], "confidence": 0.79, "source": "vision"}, "alternatives": []}},
    options
  );
  materialMap["steel"] = createSculptMaterial(
    "steel",
    {"id": "steel", "name": "Stainless steel", "type": "standard", "shaderModel": "MeshStandardMaterial / PBR approximation", "baseColor": "#c7ccd0", "color": "#c7ccd0", "albedo": {"dominant": "#c7ccd0", "secondary": ["#c7ccd0"], "samplingNotes": "sampled from reference front view"}, "colorVariation": {"palette": ["#c7ccd0"], "pattern": "mottled", "amplitude": 0.15, "heightCorrelation": 0.3}, "textureResolution": 1024, "textureProjection": {"mode": "uv", "repeat": [2.0, 2.0], "anisotropy": 8, "texelDensityIntent": "Preserve stable world/object-scale detail; do not stretch micro detail with component scale."}, "surfaceFrequencyBands": [{"id": "macro", "frequency": 2.0, "amplitude": 0.42, "role": "broad color and height breakup"}, {"id": "meso", "frequency": 12.0, "amplitude": 0.22, "role": "ridges, pores, grain, dents, or equivalent visible relief"}, {"id": "micro", "frequency": 56.0, "amplitude": 0.08, "role": "highlight breakup visible under grazing light"}], "roughness": {"base": 0.35, "variation": 0.15, "map": "independent-procedural-field", "localResponse": "higher roughness in cavities, lower roughness on worn edges"}, "metalness": {"base": 1.0, "variation": 0.0}, "normal": {"pattern": "derived-from-independent-height-field", "strength": 0.35, "scale": 24.0, "space": "tangent"}, "bump": {"pattern": "none", "amplitude": 0.0, "scale": 1.0}, "displacement": {"pattern": "none", "amplitude": 0.0, "scale": 1.0, "silhouetteAffects": false}, "ambientOcclusion": {"cavityStrength": 0.25, "contactShadowBias": 0.35, "notes": "Darken creases, seams, intersections, and recessed local features."}, "wear": {"edgeWear": 0.0, "scratches": [], "chips": []}, "dirt": {"amount": 0.0, "cavityBias": 0.0, "color": "#2F2A22"}, "localOverrides": [], "shaderNotes": ["Prefer MeshPhysicalMaterial when clearcoat, sheen, transmission, or thin-surface response is observed; otherwise use MeshStandardMaterial-compatible PBR channels.", "Generate albedo, roughness, height/normal, and AO independently; never alias albedo into roughness.", "Use normal/bump/displacement only when they map to observed surface relief.", "Use displacement geometry when the observed relief changes the close-up silhouette; texture-only relief is insufficient there."], "notes": "Replace with image-derived color, roughness, noise, and edge-wear notes.", "referenceMaterialId": "metal.steel-brushed", "materialFamily": "metal", "materialSubtype": "steel", "materialFinish": "brushed", "materialReference": {"registry": "C:\\Users\\HuynhPhan\\.img2threejs\\releases\\0c0c49bc168e648dbaf9c8c080474de0b3a941b6\\img2threejs\\docs\\materials\\material-reference.json", "profileId": "metal.steel-brushed", "method": "family-subtype-finish", "confidence": 0.763, "sourceRefs": ["three.mesh-physical", "three.pmrem", "gltf.2", "khronos.gltf-pbr", "adobe.pbr-guide-2", "google.filament-pbr"], "requiredMaps": ["map", "roughnessMap", "normalMap", "anisotropyMap"], "optionalMaps": ["metalnessMap"], "validationViews": ["neutral-studio", "grazing", "environment-reflection", "reference-beauty"]}, "anisotropy": {"base": 0.85, "variation": 0.0}, "referencePbr": {"version": "1.0", "sourceImage": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/12-steel.png", "extractor": "stage1_intake/extract_pbr_evidence.py", "method": "single-image pixel evidence with de-lighting estimate; not photogrammetry", "usable": true, "verdict": "pass", "confidence": 0.763, "estimatedFidelity": 0.763, "targetThreshold": 0.7, "hardLimit": "A single image cannot uniquely recover true albedo/roughness/normal/AO; maps are reference-derived estimates.", "maps": {"albedo": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/pbr-12-steel/steel_albedo.png", "url": "steel_albedo.png", "channel": "albedo", "source": "reference-pixel-extraction"}, "roughness": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/pbr-12-steel/steel_roughness.png", "url": "steel_roughness.png", "channel": "roughness", "source": "reference-pixel-extraction"}, "height": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/pbr-12-steel/steel_height.png", "url": "steel_height.png", "channel": "height", "source": "reference-pixel-extraction"}, "normal": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/pbr-12-steel/steel_normal.png", "url": "steel_normal.png", "channel": "normal", "source": "reference-pixel-extraction"}, "ao": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/pbr-12-steel/steel_ao.png", "url": "steel_ao.png", "channel": "ao", "source": "reference-pixel-extraction"}}, "diagnostics": {"sourceWidth": 50, "sourceHeight": 8, "mapSize": 512, "cropBBoxPixels": {"x": 0, "y": 0, "width": 50, "height": 8}, "mask": {"backgroundColor": "#9D968F", "backgroundNoise": 62.522, "transparentPixelFraction": 0.0, "foregroundCoverage": 1.0}, "mapStats": {"valueRange": 0.3552, "heightP90Gradient": 0.04688, "roughnessBase": 0.693, "roughnessVariation": 0.073, "normalStrength": 0.211, "blurRadius": 10}, "palette": ["#A0988D", "#B0A79A", "#90887E", "#E9E0D3", "#C2B9AB"]}, "warnings": ["foreground mask is tiny; material extraction is likely unreliable", "image is not clearly isolated from background; using most pixels as material evidence", "object/background separation is weak", "single-image inverse rendering cannot prove true physical PBR; confidence is capped"]}, "textureAnalysis": {"finishClass": "plastic", "recipe": {"metalness": 0.05, "roughness": 0.6, "clearcoat": 0.2, "clearcoatRoughness": 0.3, "transmission": 0.0, "ior": 1.5, "envMapIntensity": 0.7, "anisotropy": 0.0, "procedural": "flat-clearcoat"}, "palette": ["#A59D90", "#B3AA9D", "#E8DED2", "#999087", "#9F968C"], "paletteHueRisk": [], "gradientAxis": "vertical", "stats": {"meanLum": 166.8, "meanSaturation": 0.119, "gradientStrength": 0.305, "mottle": 0.009, "streakRatio": 0.83, "hueSpread": 0.0, "specularFraction": 0.004}}, "materialEvidence": {"componentId": "exam_top", "regionId": "steel", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/12-steel.png", "bbox": {"x": 220, "y": 332, "width": 50, "height": 8}, "sourceWidth": 768, "sourceHeight": 512, "loaderWarnings": [], "coverage": 0.001}, "observations": ["near-neutral colour response", "strong image-space gradient; verify it is material pattern, not lighting", "single-image PBR inference requires controlled render validation"], "hypothesis": {"componentId": "exam_top", "regionId": "steel", "materialId": null, "family": "metal", "subtype": "steel", "finish": "brushed", "aliases": [], "confidence": 0.763, "source": "vision"}, "alternatives": []}, "needsEnvironment": true},
    options
  );
  materialMap["pipe"] = createSculptMaterial(
    "pipe",
    {"id": "pipe", "name": "Grey downpipe", "type": "standard", "shaderModel": "MeshStandardMaterial / PBR approximation", "baseColor": "#8e9296", "color": "#8e9296", "albedo": {"dominant": "#8e9296", "secondary": ["#8e9296"], "samplingNotes": "sampled from reference front view"}, "colorVariation": {"palette": ["#8e9296"], "pattern": "mottled", "amplitude": 0.15, "heightCorrelation": 0.3}, "textureResolution": 1024, "textureProjection": {"mode": "uv", "repeat": [2.0, 2.0], "anisotropy": 8, "texelDensityIntent": "Preserve stable world/object-scale detail; do not stretch micro detail with component scale."}, "surfaceFrequencyBands": [{"id": "macro", "frequency": 2.0, "amplitude": 0.42, "role": "broad color and height breakup"}, {"id": "meso", "frequency": 12.0, "amplitude": 0.22, "role": "ridges, pores, grain, dents, or equivalent visible relief"}, {"id": "micro", "frequency": 56.0, "amplitude": 0.08, "role": "highlight breakup visible under grazing light"}], "roughness": {"base": 0.3, "variation": 0.15, "map": "independent-procedural-field", "localResponse": "higher roughness in cavities, lower roughness on worn edges"}, "metalness": {"base": 1.0, "variation": 0.0}, "normal": {"pattern": "derived-from-independent-height-field", "strength": 0.35, "scale": 24.0, "space": "tangent"}, "bump": {"pattern": "none", "amplitude": 0.0, "scale": 1.0}, "displacement": {"pattern": "none", "amplitude": 0.0, "scale": 1.0, "silhouetteAffects": false}, "ambientOcclusion": {"cavityStrength": 0.25, "contactShadowBias": 0.35, "notes": "Darken creases, seams, intersections, and recessed local features."}, "wear": {"edgeWear": 0.0, "scratches": [], "chips": []}, "dirt": {"amount": 0.0, "cavityBias": 0.0, "color": "#2F2A22"}, "localOverrides": [], "shaderNotes": ["Prefer MeshPhysicalMaterial when clearcoat, sheen, transmission, or thin-surface response is observed; otherwise use MeshStandardMaterial-compatible PBR channels.", "Generate albedo, roughness, height/normal, and AO independently; never alias albedo into roughness.", "Use normal/bump/displacement only when they map to observed surface relief.", "Use displacement geometry when the observed relief changes the close-up silhouette; texture-only relief is insufficient there."], "notes": "Replace with image-derived color, roughness, noise, and edge-wear notes.", "referenceMaterialId": "metal.aluminum", "materialFamily": "metal", "materialSubtype": "aluminum", "materialFinish": "satin", "materialReference": {"registry": "C:\\Users\\HuynhPhan\\.img2threejs\\releases\\0c0c49bc168e648dbaf9c8c080474de0b3a941b6\\img2threejs\\docs\\materials\\material-reference.json", "profileId": "metal.aluminum", "method": "family-subtype-finish", "confidence": 0.737, "sourceRefs": ["three.mesh-standard", "three.pmrem", "gltf.2", "khronos.gltf-pbr", "adobe.pbr-guide-2", "google.filament-pbr"], "requiredMaps": ["map", "roughnessMap"], "optionalMaps": ["normalMap", "anisotropyMap"], "validationViews": ["neutral-studio", "environment-reflection", "grazing"]}, "anisotropy": {"base": 0.2, "variation": 0.0}, "referencePbr": {"version": "1.0", "sourceImage": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/13-pipe.png", "extractor": "stage1_intake/extract_pbr_evidence.py", "method": "single-image pixel evidence with de-lighting estimate; not photogrammetry", "usable": true, "verdict": "pass", "confidence": 0.737, "estimatedFidelity": 0.737, "targetThreshold": 0.7, "hardLimit": "A single image cannot uniquely recover true albedo/roughness/normal/AO; maps are reference-derived estimates.", "maps": {"albedo": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/pbr-13-pipe/pipe_albedo.png", "url": "pipe_albedo.png", "channel": "albedo", "source": "reference-pixel-extraction"}, "roughness": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/pbr-13-pipe/pipe_roughness.png", "url": "pipe_roughness.png", "channel": "roughness", "source": "reference-pixel-extraction"}, "height": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/pbr-13-pipe/pipe_height.png", "url": "pipe_height.png", "channel": "height", "source": "reference-pixel-extraction"}, "normal": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/pbr-13-pipe/pipe_normal.png", "url": "pipe_normal.png", "channel": "normal", "source": "reference-pixel-extraction"}, "ao": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/pbr-13-pipe/pipe_ao.png", "url": "pipe_ao.png", "channel": "ao", "source": "reference-pixel-extraction"}}, "diagnostics": {"sourceWidth": 8, "sourceHeight": 60, "mapSize": 512, "cropBBoxPixels": {"x": 0, "y": 24, "width": 7, "height": 36}, "mask": {"backgroundColor": "#817978", "backgroundNoise": 35.707, "transparentPixelFraction": 0.0, "foregroundCoverage": 0.0833}, "mapStats": {"valueRange": 0.08, "heightP90Gradient": 0.00794, "roughnessBase": 0.68, "roughnessVariation": 0.05, "normalStrength": 0.166, "blurRadius": 10}, "palette": ["#B9AEA6", "#B7ADA5", "#BDB2AA", "#BBB0A8", "#B9AFA7"]}, "warnings": ["single-image inverse rendering cannot prove true physical PBR; confidence is capped", "low value range weakens height/roughness inference", "low high-frequency detail weakens normal/roughness inference"]}, "textureAnalysis": {"finishClass": "brushed-steel", "recipe": {"metalness": 1.0, "roughness": 0.35, "clearcoat": 0.0, "clearcoatRoughness": 0.0, "transmission": 0.0, "ior": 1.5, "envMapIntensity": 1.0, "anisotropy": 1.0, "procedural": "brushed"}, "palette": ["#B7AEA8", "#AA9F99", "#B3A8A0", "#B3A8A1", "#B4AAA1"], "paletteHueRisk": [], "gradientAxis": "vertical", "stats": {"meanLum": 165.9, "meanSaturation": 0.101, "gradientStrength": 0.339, "mottle": 0.001, "streakRatio": 0.08, "hueSpread": 0.0, "specularFraction": 0.0}}, "materialEvidence": {"componentId": "downpipe", "regionId": "pipe", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/13-pipe.png", "bbox": {"x": 152, "y": 250, "width": 8, "height": 60}, "sourceWidth": 768, "sourceHeight": 512, "loaderWarnings": [], "coverage": 0.0012}, "observations": ["near-neutral colour response", "directional surface frequency", "strong image-space gradient; verify it is material pattern, not lighting", "single-image PBR inference requires controlled render validation"], "hypothesis": {"componentId": "downpipe", "regionId": "pipe", "materialId": null, "family": "metal", "subtype": "aluminum", "finish": "satin", "aliases": [], "confidence": 0.737, "source": "vision"}, "alternatives": []}, "needsEnvironment": true},
    options
  );
  materialMap["shelf"] = createSculptMaterial(
    "shelf",
    {"id": "shelf", "name": "Wood shelf", "type": "standard", "shaderModel": "MeshStandardMaterial / PBR approximation", "baseColor": "#c79a5e", "color": "#c79a5e", "albedo": {"dominant": "#c79a5e", "secondary": ["#c79a5e"], "samplingNotes": "sampled from reference front view"}, "colorVariation": {"palette": ["#c79a5e"], "pattern": "mottled", "amplitude": 0.15, "heightCorrelation": 0.3}, "textureResolution": 1024, "textureProjection": {"mode": "uv", "repeat": [2.0, 2.0], "anisotropy": 8, "texelDensityIntent": "Preserve stable world/object-scale detail; do not stretch micro detail with component scale."}, "surfaceFrequencyBands": [{"id": "macro", "frequency": 2.0, "amplitude": 0.42, "role": "broad color and height breakup"}, {"id": "meso", "frequency": 12.0, "amplitude": 0.22, "role": "ridges, pores, grain, dents, or equivalent visible relief"}, {"id": "micro", "frequency": 56.0, "amplitude": 0.08, "role": "highlight breakup visible under grazing light"}], "roughness": {"base": 0.72, "variation": 0.15, "map": "independent-procedural-field", "localResponse": "higher roughness in cavities, lower roughness on worn edges"}, "metalness": {"base": 0.0, "variation": 0.0}, "normal": {"pattern": "derived-from-independent-height-field", "strength": 0.35, "scale": 24.0, "space": "tangent"}, "bump": {"pattern": "none", "amplitude": 0.0, "scale": 1.0}, "displacement": {"pattern": "none", "amplitude": 0.0, "scale": 1.0, "silhouetteAffects": false}, "ambientOcclusion": {"cavityStrength": 0.25, "contactShadowBias": 0.35, "notes": "Darken creases, seams, intersections, and recessed local features."}, "wear": {"edgeWear": 0.0, "scratches": [], "chips": []}, "dirt": {"amount": 0.0, "cavityBias": 0.0, "color": "#2F2A22"}, "localOverrides": [], "shaderNotes": ["Prefer MeshPhysicalMaterial when clearcoat, sheen, transmission, or thin-surface response is observed; otherwise use MeshStandardMaterial-compatible PBR channels.", "Generate albedo, roughness, height/normal, and AO independently; never alias albedo into roughness.", "Use normal/bump/displacement only when they map to observed surface relief.", "Use displacement geometry when the observed relief changes the close-up silhouette; texture-only relief is insufficient there."], "notes": "Replace with image-derived color, roughness, noise, and edge-wear notes.", "referenceMaterialId": "wood.unfinished", "materialFamily": "wood", "materialSubtype": "generic", "materialFinish": "unfinished", "materialReference": {"registry": "C:\\Users\\HuynhPhan\\.img2threejs\\releases\\0c0c49bc168e648dbaf9c8c080474de0b3a941b6\\img2threejs\\docs\\materials\\material-reference.json", "profileId": "wood.unfinished", "method": "family-subtype-finish", "confidence": 0.806, "sourceRefs": ["three.mesh-standard", "three.texture", "adobe.pbr-guide-1", "mit.material-recognition"], "requiredMaps": ["map", "roughnessMap", "normalMap"], "optionalMaps": ["aoMap", "anisotropyMap"], "validationViews": ["albedo-unlit", "neutral-studio", "grazing"]}, "anisotropy": {"base": 0.12, "variation": 0.0}, "referencePbr": {"version": "1.0", "sourceImage": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/14-shelf.png", "extractor": "stage1_intake/extract_pbr_evidence.py", "method": "single-image pixel evidence with de-lighting estimate; not photogrammetry", "usable": true, "verdict": "pass", "confidence": 0.806, "estimatedFidelity": 0.806, "targetThreshold": 0.7, "hardLimit": "A single image cannot uniquely recover true albedo/roughness/normal/AO; maps are reference-derived estimates.", "maps": {"albedo": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/pbr-14-shelf/shelf_albedo.png", "url": "shelf_albedo.png", "channel": "albedo", "source": "reference-pixel-extraction"}, "roughness": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/pbr-14-shelf/shelf_roughness.png", "url": "shelf_roughness.png", "channel": "roughness", "source": "reference-pixel-extraction"}, "height": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/pbr-14-shelf/shelf_height.png", "url": "shelf_height.png", "channel": "height", "source": "reference-pixel-extraction"}, "normal": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/pbr-14-shelf/shelf_normal.png", "url": "shelf_normal.png", "channel": "normal", "source": "reference-pixel-extraction"}, "ao": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/pbr-14-shelf/shelf_ao.png", "url": "shelf_ao.png", "channel": "ao", "source": "reference-pixel-extraction"}}, "diagnostics": {"sourceWidth": 50, "sourceHeight": 8, "mapSize": 512, "cropBBoxPixels": {"x": 0, "y": 0, "width": 50, "height": 8}, "mask": {"backgroundColor": "#CA935E", "backgroundNoise": 67.985, "transparentPixelFraction": 0.0, "foregroundCoverage": 0.9875}, "mapStats": {"valueRange": 0.3862, "heightP90Gradient": 0.03916, "roughnessBase": 0.689, "roughnessVariation": 0.065, "normalStrength": 0.202, "blurRadius": 10}, "palette": ["#CC9459", "#CB9866", "#6A5F5A", "#E5AE72", "#BD653B"]}, "warnings": ["image is not clearly isolated from background; using most pixels as material evidence", "object/background separation is weak", "single-image inverse rendering cannot prove true physical PBR; confidence is capped"]}, "textureAnalysis": {"finishClass": "painted-metal", "recipe": {"metalness": 0.0, "roughness": 0.5, "clearcoat": 1.0, "clearcoatRoughness": 0.05, "transmission": 0.0, "ior": 1.5, "envMapIntensity": 1.0, "anisotropy": 0.0, "procedural": "flat-clearcoat"}, "palette": ["#946F5E", "#755241", "#E3AD70", "#C9935B", "#CD965A"], "paletteHueRisk": [], "gradientAxis": "vertical", "stats": {"meanLum": 149.2, "meanSaturation": 0.525, "gradientStrength": 0.358, "mottle": 0.007, "streakRatio": 0.77, "hueSpread": 0.089, "specularFraction": 0.0}}, "materialEvidence": {"componentId": "shelf_0", "regionId": "shelf", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/14-shelf.png", "bbox": {"x": 450, "y": 334, "width": 50, "height": 8}, "sourceWidth": 768, "sourceHeight": 512, "loaderWarnings": [], "coverage": 0.001}, "observations": ["chromatic base-colour response", "strong image-space gradient; verify it is material pattern, not lighting", "single-image PBR inference requires controlled render validation"], "hypothesis": {"componentId": "shelf_0", "regionId": "shelf", "materialId": null, "family": "wood", "subtype": "generic", "finish": "unfinished", "aliases": [], "confidence": 0.806, "source": "vision"}, "alternatives": []}},
    options
  );
  materialMap["bag_yellow"] = createSculptMaterial(
    "bag_yellow",
    {"id": "bag_yellow", "name": "Yellow pet-food bag", "type": "standard", "shaderModel": "MeshStandardMaterial / PBR approximation", "baseColor": "#e8b43a", "color": "#e8b43a", "albedo": {"dominant": "#e8b43a", "secondary": ["#e8b43a"], "samplingNotes": "sampled from reference front view"}, "colorVariation": {"palette": ["#e8b43a"], "pattern": "mottled", "amplitude": 0.15, "heightCorrelation": 0.3}, "textureResolution": 1024, "textureProjection": {"mode": "uv", "repeat": [2.0, 2.0], "anisotropy": 8, "texelDensityIntent": "Preserve stable world/object-scale detail; do not stretch micro detail with component scale."}, "surfaceFrequencyBands": [{"id": "macro", "frequency": 2.0, "amplitude": 0.42, "role": "broad color and height breakup"}, {"id": "meso", "frequency": 12.0, "amplitude": 0.22, "role": "ridges, pores, grain, dents, or equivalent visible relief"}, {"id": "micro", "frequency": 56.0, "amplitude": 0.08, "role": "highlight breakup visible under grazing light"}], "roughness": {"base": 0.85, "variation": 0.15, "map": "independent-procedural-field", "localResponse": "higher roughness in cavities, lower roughness on worn edges"}, "metalness": {"base": 0.0, "variation": 0.0}, "normal": {"pattern": "derived-from-independent-height-field", "strength": 0.35, "scale": 24.0, "space": "tangent"}, "bump": {"pattern": "none", "amplitude": 0.0, "scale": 1.0}, "displacement": {"pattern": "none", "amplitude": 0.0, "scale": 1.0, "silhouetteAffects": false}, "ambientOcclusion": {"cavityStrength": 0.25, "contactShadowBias": 0.35, "notes": "Darken creases, seams, intersections, and recessed local features."}, "wear": {"edgeWear": 0.0, "scratches": [], "chips": []}, "dirt": {"amount": 0.0, "cavityBias": 0.0, "color": "#2F2A22"}, "localOverrides": [], "shaderNotes": ["Prefer MeshPhysicalMaterial when clearcoat, sheen, transmission, or thin-surface response is observed; otherwise use MeshStandardMaterial-compatible PBR channels.", "Generate albedo, roughness, height/normal, and AO independently; never alias albedo into roughness.", "Use normal/bump/displacement only when they map to observed surface relief.", "Use displacement geometry when the observed relief changes the close-up silhouette; texture-only relief is insufficient there."], "notes": "Replace with image-derived color, roughness, noise, and edge-wear notes.", "referenceMaterialId": "fabric.woven-matte", "materialFamily": "fabric", "materialSubtype": "woven", "materialFinish": "matte", "materialReference": {"registry": "C:\\Users\\HuynhPhan\\.img2threejs\\releases\\0c0c49bc168e648dbaf9c8c080474de0b3a941b6\\img2threejs\\docs\\materials\\material-reference.json", "profileId": "fabric.woven-matte", "method": "family-subtype-finish", "confidence": 0.794, "sourceRefs": ["three.mesh-physical", "three.texture", "khronos.sheen", "mit.material-recognition"], "requiredMaps": ["map", "roughnessMap", "normalMap"], "optionalMaps": ["sheenColorMap", "sheenRoughnessMap", "aoMap"], "validationViews": ["albedo-unlit", "neutral-studio", "grazing", "reference-beauty"]}, "sheen": {"base": 0.65, "variation": 0.0}, "sheenRoughness": {"base": 0.75, "variation": 0.0}, "referencePbr": {"version": "1.0", "sourceImage": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/15-bag_yellow.png", "extractor": "stage1_intake/extract_pbr_evidence.py", "method": "single-image pixel evidence with de-lighting estimate; not photogrammetry", "usable": true, "verdict": "pass", "confidence": 0.794, "estimatedFidelity": 0.794, "targetThreshold": 0.7, "hardLimit": "A single image cannot uniquely recover true albedo/roughness/normal/AO; maps are reference-derived estimates.", "maps": {"albedo": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/pbr-15-bag_yellow/bag-yellow_albedo.png", "url": "bag-yellow_albedo.png", "channel": "albedo", "source": "reference-pixel-extraction"}, "roughness": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/pbr-15-bag_yellow/bag-yellow_roughness.png", "url": "bag-yellow_roughness.png", "channel": "roughness", "source": "reference-pixel-extraction"}, "height": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/pbr-15-bag_yellow/bag-yellow_height.png", "url": "bag-yellow_height.png", "channel": "height", "source": "reference-pixel-extraction"}, "normal": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/pbr-15-bag_yellow/bag-yellow_normal.png", "url": "bag-yellow_normal.png", "channel": "normal", "source": "reference-pixel-extraction"}, "ao": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/pbr-15-bag_yellow/bag-yellow_ao.png", "url": "bag-yellow_ao.png", "channel": "ao", "source": "reference-pixel-extraction"}}, "diagnostics": {"sourceWidth": 20, "sourceHeight": 30, "mapSize": 512, "cropBBoxPixels": {"x": 0, "y": 0, "width": 20, "height": 30}, "mask": {"backgroundColor": "#D69931", "backgroundNoise": 49.739, "transparentPixelFraction": 0.0, "foregroundCoverage": 1.0}, "mapStats": {"valueRange": 0.3399, "heightP90Gradient": 0.07638, "roughnessBase": 0.72, "roughnessVariation": 0.145, "normalStrength": 0.246, "blurRadius": 10}, "palette": ["#ECB149", "#7D8351", "#E5C06A", "#DD9C30", "#BC842A"]}, "warnings": ["image is not clearly isolated from background; using most pixels as material evidence", "object/background separation is weak", "single-image inverse rendering cannot prove true physical PBR; confidence is capped"]}, "textureAnalysis": {"finishClass": "painted-metal", "recipe": {"metalness": 0.0, "roughness": 0.5, "clearcoat": 1.0, "clearcoatRoughness": 0.05, "transmission": 0.0, "ior": 1.5, "envMapIntensity": 1.0, "anisotropy": 0.0, "procedural": "flat-clearcoat"}, "palette": ["#B87B1F", "#F1C25D", "#BDA259", "#AB9345", "#BFA159"], "paletteHueRisk": [], "gradientAxis": "vertical", "stats": {"meanLum": 161.3, "meanSaturation": 0.597, "gradientStrength": 0.258, "mottle": 0.015, "streakRatio": 0.57, "hueSpread": 0.025, "specularFraction": 0.0}}, "materialEvidence": {"componentId": "bag_0", "regionId": "bag_yellow", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/15-bag_yellow.png", "bbox": {"x": 460, "y": 250, "width": 20, "height": 30}, "sourceWidth": 768, "sourceHeight": 512, "loaderWarnings": [], "coverage": 0.0015}, "observations": ["chromatic base-colour response", "strong image-space gradient; verify it is material pattern, not lighting", "single-image PBR inference requires controlled render validation"], "hypothesis": {"componentId": "bag_0", "regionId": "bag_yellow", "materialId": null, "family": "fabric", "subtype": "woven", "finish": "matte", "aliases": [], "confidence": 0.794, "source": "vision"}, "alternatives": []}},
    options
  );
  materialMap["bag_green"] = createSculptMaterial(
    "bag_green",
    {"id": "bag_green", "name": "Green pet-food bag", "type": "standard", "shaderModel": "MeshStandardMaterial / PBR approximation", "baseColor": "#5a9a4a", "color": "#5a9a4a", "albedo": {"dominant": "#5a9a4a", "secondary": ["#5a9a4a"], "samplingNotes": "sampled from reference front view"}, "colorVariation": {"palette": ["#5a9a4a"], "pattern": "mottled", "amplitude": 0.15, "heightCorrelation": 0.3}, "textureResolution": 1024, "textureProjection": {"mode": "uv", "repeat": [2.0, 2.0], "anisotropy": 8, "texelDensityIntent": "Preserve stable world/object-scale detail; do not stretch micro detail with component scale."}, "surfaceFrequencyBands": [{"id": "macro", "frequency": 2.0, "amplitude": 0.42, "role": "broad color and height breakup"}, {"id": "meso", "frequency": 12.0, "amplitude": 0.22, "role": "ridges, pores, grain, dents, or equivalent visible relief"}, {"id": "micro", "frequency": 56.0, "amplitude": 0.08, "role": "highlight breakup visible under grazing light"}], "roughness": {"base": 0.85, "variation": 0.15, "map": "independent-procedural-field", "localResponse": "higher roughness in cavities, lower roughness on worn edges"}, "metalness": {"base": 0.0, "variation": 0.0}, "normal": {"pattern": "derived-from-independent-height-field", "strength": 0.35, "scale": 24.0, "space": "tangent"}, "bump": {"pattern": "none", "amplitude": 0.0, "scale": 1.0}, "displacement": {"pattern": "none", "amplitude": 0.0, "scale": 1.0, "silhouetteAffects": false}, "ambientOcclusion": {"cavityStrength": 0.25, "contactShadowBias": 0.35, "notes": "Darken creases, seams, intersections, and recessed local features."}, "wear": {"edgeWear": 0.0, "scratches": [], "chips": []}, "dirt": {"amount": 0.0, "cavityBias": 0.0, "color": "#2F2A22"}, "localOverrides": [], "shaderNotes": ["Prefer MeshPhysicalMaterial when clearcoat, sheen, transmission, or thin-surface response is observed; otherwise use MeshStandardMaterial-compatible PBR channels.", "Generate albedo, roughness, height/normal, and AO independently; never alias albedo into roughness.", "Use normal/bump/displacement only when they map to observed surface relief.", "Use displacement geometry when the observed relief changes the close-up silhouette; texture-only relief is insufficient there."], "notes": "Replace with image-derived color, roughness, noise, and edge-wear notes.", "referenceMaterialId": "fabric.woven-matte", "materialFamily": "fabric", "materialSubtype": "woven", "materialFinish": "matte", "materialReference": {"registry": "C:\\Users\\HuynhPhan\\.img2threejs\\releases\\0c0c49bc168e648dbaf9c8c080474de0b3a941b6\\img2threejs\\docs\\materials\\material-reference.json", "profileId": "fabric.woven-matte", "method": "family-subtype-finish", "confidence": 0.807, "sourceRefs": ["three.mesh-physical", "three.texture", "khronos.sheen", "mit.material-recognition"], "requiredMaps": ["map", "roughnessMap", "normalMap"], "optionalMaps": ["sheenColorMap", "sheenRoughnessMap", "aoMap"], "validationViews": ["albedo-unlit", "neutral-studio", "grazing", "reference-beauty"]}, "sheen": {"base": 0.65, "variation": 0.0}, "sheenRoughness": {"base": 0.75, "variation": 0.0}, "referencePbr": {"version": "1.0", "sourceImage": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/16-bag_green.png", "extractor": "stage1_intake/extract_pbr_evidence.py", "method": "single-image pixel evidence with de-lighting estimate; not photogrammetry", "usable": true, "verdict": "pass", "confidence": 0.807, "estimatedFidelity": 0.807, "targetThreshold": 0.7, "hardLimit": "A single image cannot uniquely recover true albedo/roughness/normal/AO; maps are reference-derived estimates.", "maps": {"albedo": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/pbr-16-bag_green/bag-green_albedo.png", "url": "bag-green_albedo.png", "channel": "albedo", "source": "reference-pixel-extraction"}, "roughness": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/pbr-16-bag_green/bag-green_roughness.png", "url": "bag-green_roughness.png", "channel": "roughness", "source": "reference-pixel-extraction"}, "height": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/pbr-16-bag_green/bag-green_height.png", "url": "bag-green_height.png", "channel": "height", "source": "reference-pixel-extraction"}, "normal": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/pbr-16-bag_green/bag-green_normal.png", "url": "bag-green_normal.png", "channel": "normal", "source": "reference-pixel-extraction"}, "ao": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/pbr-16-bag_green/bag-green_ao.png", "url": "bag-green_ao.png", "channel": "ao", "source": "reference-pixel-extraction"}}, "diagnostics": {"sourceWidth": 18, "sourceHeight": 25, "mapSize": 512, "cropBBoxPixels": {"x": 0, "y": 0, "width": 18, "height": 25}, "mask": {"backgroundColor": "#839963", "backgroundNoise": 117.478, "transparentPixelFraction": 0.0, "foregroundCoverage": 0.9133}, "mapStats": {"valueRange": 0.3928, "heightP90Gradient": 0.06288, "roughnessBase": 0.713, "roughnessVariation": 0.112, "normalStrength": 0.23, "blurRadius": 10}, "palette": ["#AD693C", "#62914F", "#776944", "#869755", "#C9B996"]}, "warnings": ["image is not clearly isolated from background; using most pixels as material evidence", "object/background separation is weak", "single-image inverse rendering cannot prove true physical PBR; confidence is capped"]}, "textureAnalysis": {"finishClass": "painted-metal", "recipe": {"metalness": 0.0, "roughness": 0.5, "clearcoat": 1.0, "clearcoatRoughness": 0.05, "transmission": 0.0, "ior": 1.5, "envMapIntensity": 1.0, "anisotropy": 0.0, "procedural": "flat-clearcoat"}, "palette": ["#568847", "#84A15C", "#A47A45", "#76704F", "#BAB49E"], "paletteHueRisk": [], "gradientAxis": "vertical", "stats": {"meanLum": 135.2, "meanSaturation": 0.451, "gradientStrength": 0.299, "mottle": 0.013, "streakRatio": 0.63, "hueSpread": 0.169, "specularFraction": 0.002}}, "materialEvidence": {"componentId": "bag_2", "regionId": "bag_green", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/16-bag_green.png", "bbox": {"x": 523, "y": 252, "width": 18, "height": 25}, "sourceWidth": 768, "sourceHeight": 512, "loaderWarnings": [], "coverage": 0.0011}, "observations": ["chromatic base-colour response", "strong image-space gradient; verify it is material pattern, not lighting", "single-image PBR inference requires controlled render validation"], "hypothesis": {"componentId": "bag_2", "regionId": "bag_green", "materialId": null, "family": "fabric", "subtype": "woven", "finish": "matte", "aliases": [], "confidence": 0.807, "source": "vision"}, "alternatives": []}},
    options
  );
  materialMap["bottle"] = createSculptMaterial(
    "bottle",
    {"id": "bottle", "name": "White medicine bottle", "type": "standard", "shaderModel": "MeshStandardMaterial / PBR approximation", "baseColor": "#eef0f0", "color": "#eef0f0", "albedo": {"dominant": "#eef0f0", "secondary": ["#eef0f0"], "samplingNotes": "sampled from reference front view"}, "colorVariation": {"palette": ["#eef0f0"], "pattern": "mottled", "amplitude": 0.15, "heightCorrelation": 0.3}, "textureResolution": 1024, "textureProjection": {"mode": "uv", "repeat": [2.0, 2.0], "anisotropy": 8, "texelDensityIntent": "Preserve stable world/object-scale detail; do not stretch micro detail with component scale."}, "surfaceFrequencyBands": [{"id": "macro", "frequency": 2.0, "amplitude": 0.42, "role": "broad color and height breakup"}, {"id": "meso", "frequency": 12.0, "amplitude": 0.22, "role": "ridges, pores, grain, dents, or equivalent visible relief"}, {"id": "micro", "frequency": 56.0, "amplitude": 0.08, "role": "highlight breakup visible under grazing light"}], "roughness": {"base": 0.28, "variation": 0.15, "map": "independent-procedural-field", "localResponse": "higher roughness in cavities, lower roughness on worn edges"}, "metalness": {"base": 0.0, "variation": 0.0}, "normal": {"pattern": "derived-from-independent-height-field", "strength": 0.35, "scale": 24.0, "space": "tangent"}, "bump": {"pattern": "none", "amplitude": 0.0, "scale": 1.0}, "displacement": {"pattern": "none", "amplitude": 0.0, "scale": 1.0, "silhouetteAffects": false}, "ambientOcclusion": {"cavityStrength": 0.25, "contactShadowBias": 0.35, "notes": "Darken creases, seams, intersections, and recessed local features."}, "wear": {"edgeWear": 0.0, "scratches": [], "chips": []}, "dirt": {"amount": 0.0, "cavityBias": 0.0, "color": "#2F2A22"}, "localOverrides": [], "shaderNotes": ["Prefer MeshPhysicalMaterial when clearcoat, sheen, transmission, or thin-surface response is observed; otherwise use MeshStandardMaterial-compatible PBR channels.", "Generate albedo, roughness, height/normal, and AO independently; never alias albedo into roughness.", "Use normal/bump/displacement only when they map to observed surface relief.", "Use displacement geometry when the observed relief changes the close-up silhouette; texture-only relief is insufficient there."], "notes": "Replace with image-derived color, roughness, noise, and edge-wear notes.", "referenceMaterialId": "plastic.glossy", "materialFamily": "plastic", "materialSubtype": "generic-polymer", "materialFinish": "glossy", "materialReference": {"registry": "C:\\Users\\HuynhPhan\\.img2threejs\\releases\\0c0c49bc168e648dbaf9c8c080474de0b3a941b6\\img2threejs\\docs\\materials\\material-reference.json", "profileId": "plastic.glossy", "method": "family-subtype-finish", "confidence": 0.86, "sourceRefs": ["three.mesh-physical", "three.mesh-standard", "adobe.pbr-guide-1", "google.filament-pbr", "mit.material-recognition"], "requiredMaps": ["map", "roughnessMap"], "optionalMaps": ["normalMap", "clearcoatMap"], "validationViews": ["neutral-studio", "grazing", "environment-reflection", "reference-beauty"]}, "clearcoat": {"base": 0.2, "variation": 0.0}, "clearcoatRoughness": {"base": 0.18, "variation": 0.0}, "ior": {"base": 1.5, "variation": 0.0}, "referencePbr": {"version": "1.0", "sourceImage": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/17-bottle.png", "extractor": "stage1_intake/extract_pbr_evidence.py", "method": "single-image pixel evidence with de-lighting estimate; not photogrammetry", "usable": true, "verdict": "pass", "confidence": 0.86, "estimatedFidelity": 0.86, "targetThreshold": 0.7, "hardLimit": "A single image cannot uniquely recover true albedo/roughness/normal/AO; maps are reference-derived estimates.", "maps": {"albedo": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/pbr-17-bottle/bottle_albedo.png", "url": "bottle_albedo.png", "channel": "albedo", "source": "reference-pixel-extraction"}, "roughness": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/pbr-17-bottle/bottle_roughness.png", "url": "bottle_roughness.png", "channel": "roughness", "source": "reference-pixel-extraction"}, "height": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/pbr-17-bottle/bottle_height.png", "url": "bottle_height.png", "channel": "height", "source": "reference-pixel-extraction"}, "normal": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/pbr-17-bottle/bottle_normal.png", "url": "bottle_normal.png", "channel": "normal", "source": "reference-pixel-extraction"}, "ao": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/pbr-17-bottle/bottle_ao.png", "url": "bottle_ao.png", "channel": "ao", "source": "reference-pixel-extraction"}}, "diagnostics": {"sourceWidth": 10, "sourceHeight": 14, "mapSize": 512, "cropBBoxPixels": {"x": 0, "y": 0, "width": 10, "height": 14}, "mask": {"backgroundColor": "#99B591", "backgroundNoise": 86.522, "transparentPixelFraction": 0.0, "foregroundCoverage": 0.6}, "mapStats": {"valueRange": 0.3094, "heightP90Gradient": 0.04961, "roughnessBase": 0.686, "roughnessVariation": 0.089, "normalStrength": 0.214, "blurRadius": 10}, "palette": ["#5BAA70", "#C9B59F", "#D8CBB3", "#AEAD8F", "#7A755C"]}, "warnings": ["single-image inverse rendering cannot prove true physical PBR; confidence is capped"]}, "textureAnalysis": {"finishClass": "painted-metal", "recipe": {"metalness": 0.0, "roughness": 0.5, "clearcoat": 1.0, "clearcoatRoughness": 0.05, "transmission": 0.0, "ior": 1.5, "envMapIntensity": 1.0, "anisotropy": 0.0, "procedural": "flat-clearcoat"}, "palette": ["#AD9B85", "#E7DCCF", "#E3D3C0", "#A2C49A", "#85B486"], "paletteHueRisk": [], "gradientAxis": "vertical", "stats": {"meanLum": 190.0, "meanSaturation": 0.216, "gradientStrength": 0.35, "mottle": 0.008, "streakRatio": 0.52, "hueSpread": 0.307, "specularFraction": 0.142}}, "materialEvidence": {"componentId": "med_0", "regionId": "bottle", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/17-bottle.png", "bbox": {"x": 508, "y": 312, "width": 10, "height": 14}, "sourceWidth": 768, "sourceHeight": 512, "loaderWarnings": [], "coverage": 0.0004}, "observations": ["chromatic base-colour response", "directional surface frequency", "strong image-space gradient; verify it is material pattern, not lighting", "single-image PBR inference requires controlled render validation"], "hypothesis": {"componentId": "med_0", "regionId": "bottle", "materialId": null, "family": "plastic", "subtype": "generic-polymer", "finish": "glossy", "aliases": [], "confidence": 0.86, "source": "vision"}, "alternatives": []}},
    options
  );
  materialMap["carrier"] = createSculptMaterial(
    "carrier",
    {"id": "carrier", "name": "Pet carrier", "type": "standard", "shaderModel": "MeshStandardMaterial / PBR approximation", "baseColor": "#efe4cc", "color": "#efe4cc", "albedo": {"dominant": "#efe4cc", "secondary": ["#4f7fa6"], "samplingNotes": "sampled from reference front view"}, "colorVariation": {"palette": ["#efe4cc", "#4f7fa6"], "pattern": "mottled", "amplitude": 0.15, "heightCorrelation": 0.3}, "textureResolution": 1024, "textureProjection": {"mode": "uv", "repeat": [2.0, 2.0], "anisotropy": 8, "texelDensityIntent": "Preserve stable world/object-scale detail; do not stretch micro detail with component scale."}, "surfaceFrequencyBands": [{"id": "macro", "frequency": 2.0, "amplitude": 0.42, "role": "broad color and height breakup"}, {"id": "meso", "frequency": 12.0, "amplitude": 0.22, "role": "ridges, pores, grain, dents, or equivalent visible relief"}, {"id": "micro", "frequency": 56.0, "amplitude": 0.08, "role": "highlight breakup visible under grazing light"}], "roughness": {"base": 0.68, "variation": 0.15, "map": "independent-procedural-field", "localResponse": "higher roughness in cavities, lower roughness on worn edges"}, "metalness": {"base": 0.0, "variation": 0.0}, "normal": {"pattern": "derived-from-independent-height-field", "strength": 0.35, "scale": 24.0, "space": "tangent"}, "bump": {"pattern": "none", "amplitude": 0.0, "scale": 1.0}, "displacement": {"pattern": "none", "amplitude": 0.0, "scale": 1.0, "silhouetteAffects": false}, "ambientOcclusion": {"cavityStrength": 0.25, "contactShadowBias": 0.35, "notes": "Darken creases, seams, intersections, and recessed local features."}, "wear": {"edgeWear": 0.0, "scratches": [], "chips": []}, "dirt": {"amount": 0.0, "cavityBias": 0.0, "color": "#2F2A22"}, "localOverrides": [], "shaderNotes": ["Prefer MeshPhysicalMaterial when clearcoat, sheen, transmission, or thin-surface response is observed; otherwise use MeshStandardMaterial-compatible PBR channels.", "Generate albedo, roughness, height/normal, and AO independently; never alias albedo into roughness.", "Use normal/bump/displacement only when they map to observed surface relief.", "Use displacement geometry when the observed relief changes the close-up silhouette; texture-only relief is insufficient there."], "notes": "Replace with image-derived color, roughness, noise, and edge-wear notes.", "referenceMaterialId": "plastic.matte", "materialFamily": "plastic", "materialSubtype": "generic-polymer", "materialFinish": "matte", "materialReference": {"registry": "C:\\Users\\HuynhPhan\\.img2threejs\\releases\\0c0c49bc168e648dbaf9c8c080474de0b3a941b6\\img2threejs\\docs\\materials\\material-reference.json", "profileId": "plastic.matte", "method": "family-subtype-finish", "confidence": 0.829, "sourceRefs": ["three.mesh-standard", "adobe.pbr-guide-1", "google.filament-pbr", "mit.material-recognition"], "requiredMaps": ["map", "roughnessMap"], "optionalMaps": ["normalMap", "aoMap"], "validationViews": ["albedo-unlit", "neutral-studio", "grazing"]}, "ior": {"base": 1.5, "variation": 0.0}, "referencePbr": {"version": "1.0", "sourceImage": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/18-carrier.png", "extractor": "stage1_intake/extract_pbr_evidence.py", "method": "single-image pixel evidence with de-lighting estimate; not photogrammetry", "usable": true, "verdict": "pass", "confidence": 0.829, "estimatedFidelity": 0.829, "targetThreshold": 0.7, "hardLimit": "A single image cannot uniquely recover true albedo/roughness/normal/AO; maps are reference-derived estimates.", "maps": {"albedo": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/pbr-18-carrier/carrier_albedo.png", "url": "carrier_albedo.png", "channel": "albedo", "source": "reference-pixel-extraction"}, "roughness": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/pbr-18-carrier/carrier_roughness.png", "url": "carrier_roughness.png", "channel": "roughness", "source": "reference-pixel-extraction"}, "height": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/pbr-18-carrier/carrier_height.png", "url": "carrier_height.png", "channel": "height", "source": "reference-pixel-extraction"}, "normal": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/pbr-18-carrier/carrier_normal.png", "url": "carrier_normal.png", "channel": "normal", "source": "reference-pixel-extraction"}, "ao": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/pbr-18-carrier/carrier_ao.png", "url": "carrier_ao.png", "channel": "ao", "source": "reference-pixel-extraction"}}, "diagnostics": {"sourceWidth": 50, "sourceHeight": 12, "mapSize": 512, "cropBBoxPixels": {"x": 0, "y": 0, "width": 50, "height": 12}, "mask": {"backgroundColor": "#D2B288", "backgroundNoise": 64.101, "transparentPixelFraction": 0.0, "foregroundCoverage": 1.0}, "mapStats": {"valueRange": 0.6827, "heightP90Gradient": 0.10524, "roughnessBase": 0.732, "roughnessVariation": 0.2, "normalStrength": 0.28, "blurRadius": 10}, "palette": ["#D2B289", "#EECFA4", "#50422F", "#937C5D", "#F9E2BB"]}, "warnings": ["image is not clearly isolated from background; using most pixels as material evidence", "object/background separation is weak", "single-image inverse rendering cannot prove true physical PBR; confidence is capped"]}, "textureAnalysis": {"finishClass": "gemstone", "recipe": {"metalness": 0.0, "roughness": 0.05, "clearcoat": 1.0, "clearcoatRoughness": 0.0, "transmission": 0.9, "ior": 1.54, "envMapIntensity": 1.0, "anisotropy": 0.0, "procedural": "gradient-smoke"}, "palette": ["#E8C79E", "#F1D3AA", "#9E8361", "#D7B78C", "#9D8363"], "paletteHueRisk": [], "gradientAxis": "horizontal", "stats": {"meanLum": 169.5, "meanSaturation": 0.343, "gradientStrength": 0.556, "mottle": 0.102, "streakRatio": 9.81, "hueSpread": 0.001, "specularFraction": 0.004}}, "materialEvidence": {"componentId": "carrier", "regionId": "carrier", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/18-carrier.png", "bbox": {"x": 470, "y": 362, "width": 50, "height": 12}, "sourceWidth": 768, "sourceHeight": 512, "loaderWarnings": [], "coverage": 0.0015}, "observations": ["chromatic base-colour response", "directional surface frequency", "visible meso/micro variation", "strong image-space gradient; verify it is material pattern, not lighting", "single-image PBR inference requires controlled render validation"], "hypothesis": {"componentId": "carrier", "regionId": "carrier", "materialId": null, "family": "plastic", "subtype": "generic-polymer", "finish": "matte", "aliases": [], "confidence": 0.829, "source": "vision"}, "alternatives": []}},
    options
  );
  materialMap["carrier_base"] = createSculptMaterial(
    "carrier_base",
    {"id": "carrier_base", "name": "Pet carrier base", "type": "standard", "shaderModel": "MeshStandardMaterial / PBR approximation", "baseColor": "#4f7fa6", "color": "#4f7fa6", "albedo": {"dominant": "#4f7fa6", "secondary": ["#4f7fa6"], "samplingNotes": "sampled from reference front view"}, "colorVariation": {"palette": ["#4f7fa6"], "pattern": "mottled", "amplitude": 0.15, "heightCorrelation": 0.3}, "textureResolution": 1024, "textureProjection": {"mode": "uv", "repeat": [2.0, 2.0], "anisotropy": 8, "texelDensityIntent": "Preserve stable world/object-scale detail; do not stretch micro detail with component scale."}, "surfaceFrequencyBands": [{"id": "macro", "frequency": 2.0, "amplitude": 0.42, "role": "broad color and height breakup"}, {"id": "meso", "frequency": 12.0, "amplitude": 0.22, "role": "ridges, pores, grain, dents, or equivalent visible relief"}, {"id": "micro", "frequency": 56.0, "amplitude": 0.08, "role": "highlight breakup visible under grazing light"}], "roughness": {"base": 0.68, "variation": 0.15, "map": "independent-procedural-field", "localResponse": "higher roughness in cavities, lower roughness on worn edges"}, "metalness": {"base": 0.0, "variation": 0.0}, "normal": {"pattern": "derived-from-independent-height-field", "strength": 0.35, "scale": 24.0, "space": "tangent"}, "bump": {"pattern": "none", "amplitude": 0.0, "scale": 1.0}, "displacement": {"pattern": "none", "amplitude": 0.0, "scale": 1.0, "silhouetteAffects": false}, "ambientOcclusion": {"cavityStrength": 0.25, "contactShadowBias": 0.35, "notes": "Darken creases, seams, intersections, and recessed local features."}, "wear": {"edgeWear": 0.0, "scratches": [], "chips": []}, "dirt": {"amount": 0.0, "cavityBias": 0.0, "color": "#2F2A22"}, "localOverrides": [], "shaderNotes": ["Prefer MeshPhysicalMaterial when clearcoat, sheen, transmission, or thin-surface response is observed; otherwise use MeshStandardMaterial-compatible PBR channels.", "Generate albedo, roughness, height/normal, and AO independently; never alias albedo into roughness.", "Use normal/bump/displacement only when they map to observed surface relief.", "Use displacement geometry when the observed relief changes the close-up silhouette; texture-only relief is insufficient there."], "notes": "Replace with image-derived color, roughness, noise, and edge-wear notes.", "referenceMaterialId": "plastic.matte", "materialFamily": "plastic", "materialSubtype": "generic-polymer", "materialFinish": "matte", "materialReference": {"registry": "C:\\Users\\HuynhPhan\\.img2threejs\\releases\\0c0c49bc168e648dbaf9c8c080474de0b3a941b6\\img2threejs\\docs\\materials\\material-reference.json", "profileId": "plastic.matte", "method": "family-subtype-finish", "confidence": 0.815, "sourceRefs": ["three.mesh-standard", "adobe.pbr-guide-1", "google.filament-pbr", "mit.material-recognition"], "requiredMaps": ["map", "roughnessMap"], "optionalMaps": ["normalMap", "aoMap"], "validationViews": ["albedo-unlit", "neutral-studio", "grazing"]}, "ior": {"base": 1.5, "variation": 0.0}, "referencePbr": {"version": "1.0", "sourceImage": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/19-carrier_base.png", "extractor": "stage1_intake/extract_pbr_evidence.py", "method": "single-image pixel evidence with de-lighting estimate; not photogrammetry", "usable": true, "verdict": "pass", "confidence": 0.815, "estimatedFidelity": 0.815, "targetThreshold": 0.7, "hardLimit": "A single image cannot uniquely recover true albedo/roughness/normal/AO; maps are reference-derived estimates.", "maps": {"albedo": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/pbr-19-carrier_base/carrier-base_albedo.png", "url": "carrier-base_albedo.png", "channel": "albedo", "source": "reference-pixel-extraction"}, "roughness": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/pbr-19-carrier_base/carrier-base_roughness.png", "url": "carrier-base_roughness.png", "channel": "roughness", "source": "reference-pixel-extraction"}, "height": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/pbr-19-carrier_base/carrier-base_height.png", "url": "carrier-base_height.png", "channel": "height", "source": "reference-pixel-extraction"}, "normal": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/pbr-19-carrier_base/carrier-base_normal.png", "url": "carrier-base_normal.png", "channel": "normal", "source": "reference-pixel-extraction"}, "ao": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/pbr-19-carrier_base/carrier-base_ao.png", "url": "carrier-base_ao.png", "channel": "ao", "source": "reference-pixel-extraction"}}, "diagnostics": {"sourceWidth": 50, "sourceHeight": 8, "mapSize": 512, "cropBBoxPixels": {"x": 0, "y": 0, "width": 50, "height": 8}, "mask": {"backgroundColor": "#407988", "backgroundNoise": 35.44, "transparentPixelFraction": 0.0, "foregroundCoverage": 0.9475}, "mapStats": {"valueRange": 0.4213, "heightP90Gradient": 0.10585, "roughnessBase": 0.715, "roughnessVariation": 0.156, "normalStrength": 0.28, "blurRadius": 10}, "palette": ["#376875", "#4D8393", "#313F3E", "#BBAC8C", "#7B6F54"]}, "warnings": ["image is not clearly isolated from background; using most pixels as material evidence", "object/background separation is weak", "single-image inverse rendering cannot prove true physical PBR; confidence is capped"]}, "textureAnalysis": {"finishClass": "candy-coat", "recipe": {"metalness": 0.35, "roughness": 0.18, "clearcoat": 0.6, "clearcoatRoughness": 0.15, "transmission": 0.0, "ior": 1.5, "envMapIntensity": 0.7, "anisotropy": 0.0, "procedural": "gradient-smoke"}, "palette": ["#498492", "#6A6F65", "#597E82", "#356B7A", "#2F5661"], "paletteHueRisk": [], "gradientAxis": "horizontal", "stats": {"meanLum": 103.8, "meanSaturation": 0.424, "gradientStrength": 0.415, "mottle": 0.056, "streakRatio": 11.07, "hueSpread": 0.192, "specularFraction": 0.0}}, "materialEvidence": {"componentId": "carrier_base", "regionId": "carrier_base", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/19-carrier_base.png", "bbox": {"x": 470, "y": 392, "width": 50, "height": 8}, "sourceWidth": 768, "sourceHeight": 512, "loaderWarnings": [], "coverage": 0.001}, "observations": ["chromatic base-colour response", "directional surface frequency", "visible meso/micro variation", "strong image-space gradient; verify it is material pattern, not lighting", "single-image PBR inference requires controlled render validation"], "hypothesis": {"componentId": "carrier_base", "regionId": "carrier_base", "materialId": null, "family": "plastic", "subtype": "generic-polymer", "finish": "matte", "aliases": [], "confidence": 0.815, "source": "vision"}, "alternatives": []}},
    options
  );
  materialMap["clay"] = createSculptMaterial(
    "clay",
    {"id": "clay", "name": "Terracotta pot", "type": "standard", "shaderModel": "MeshStandardMaterial / PBR approximation", "baseColor": "#c27a4e", "color": "#c27a4e", "albedo": {"dominant": "#c27a4e", "secondary": ["#c27a4e"], "samplingNotes": "sampled from reference front view"}, "colorVariation": {"palette": ["#c27a4e"], "pattern": "mottled", "amplitude": 0.15, "heightCorrelation": 0.3}, "textureResolution": 1024, "textureProjection": {"mode": "uv", "repeat": [2.0, 2.0], "anisotropy": 8, "texelDensityIntent": "Preserve stable world/object-scale detail; do not stretch micro detail with component scale."}, "surfaceFrequencyBands": [{"id": "macro", "frequency": 2.0, "amplitude": 0.42, "role": "broad color and height breakup"}, {"id": "meso", "frequency": 12.0, "amplitude": 0.22, "role": "ridges, pores, grain, dents, or equivalent visible relief"}, {"id": "micro", "frequency": 56.0, "amplitude": 0.08, "role": "highlight breakup visible under grazing light"}], "roughness": {"base": 0.26, "variation": 0.15, "map": "independent-procedural-field", "localResponse": "higher roughness in cavities, lower roughness on worn edges"}, "metalness": {"base": 0.0, "variation": 0.0}, "normal": {"pattern": "derived-from-independent-height-field", "strength": 0.35, "scale": 24.0, "space": "tangent"}, "bump": {"pattern": "none", "amplitude": 0.0, "scale": 1.0}, "displacement": {"pattern": "none", "amplitude": 0.0, "scale": 1.0, "silhouetteAffects": false}, "ambientOcclusion": {"cavityStrength": 0.25, "contactShadowBias": 0.35, "notes": "Darken creases, seams, intersections, and recessed local features."}, "wear": {"edgeWear": 0.0, "scratches": [], "chips": []}, "dirt": {"amount": 0.0, "cavityBias": 0.0, "color": "#2F2A22"}, "localOverrides": [], "shaderNotes": ["Prefer MeshPhysicalMaterial when clearcoat, sheen, transmission, or thin-surface response is observed; otherwise use MeshStandardMaterial-compatible PBR channels.", "Generate albedo, roughness, height/normal, and AO independently; never alias albedo into roughness.", "Use normal/bump/displacement only when they map to observed surface relief.", "Use displacement geometry when the observed relief changes the close-up silhouette; texture-only relief is insufficient there."], "notes": "Replace with image-derived color, roughness, noise, and edge-wear notes.", "referenceMaterialId": "ceramic.glazed", "materialFamily": "ceramic", "materialSubtype": "glazed", "materialFinish": "glossy", "materialReference": {"registry": "C:\\Users\\HuynhPhan\\.img2threejs\\releases\\0c0c49bc168e648dbaf9c8c080474de0b3a941b6\\img2threejs\\docs\\materials\\material-reference.json", "profileId": "ceramic.glazed", "method": "family-subtype-finish", "confidence": 0.829, "sourceRefs": ["three.mesh-physical", "adobe.pbr-guide-1", "google.filament-pbr"], "requiredMaps": ["map", "roughnessMap"], "optionalMaps": ["normalMap", "clearcoatMap", "clearcoatRoughnessMap"], "validationViews": ["neutral-studio", "grazing", "environment-reflection", "reference-beauty"]}, "clearcoat": {"base": 0.7, "variation": 0.0}, "clearcoatRoughness": {"base": 0.12, "variation": 0.0}, "ior": {"base": 1.5, "variation": 0.0}, "referencePbr": {"version": "1.0", "sourceImage": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/20-clay.png", "extractor": "stage1_intake/extract_pbr_evidence.py", "method": "single-image pixel evidence with de-lighting estimate; not photogrammetry", "usable": true, "verdict": "pass", "confidence": 0.829, "estimatedFidelity": 0.829, "targetThreshold": 0.7, "hardLimit": "A single image cannot uniquely recover true albedo/roughness/normal/AO; maps are reference-derived estimates.", "maps": {"albedo": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/pbr-20-clay/clay_albedo.png", "url": "clay_albedo.png", "channel": "albedo", "source": "reference-pixel-extraction"}, "roughness": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/pbr-20-clay/clay_roughness.png", "url": "clay_roughness.png", "channel": "roughness", "source": "reference-pixel-extraction"}, "height": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/pbr-20-clay/clay_height.png", "url": "clay_height.png", "channel": "height", "source": "reference-pixel-extraction"}, "normal": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/pbr-20-clay/clay_normal.png", "url": "clay_normal.png", "channel": "normal", "source": "reference-pixel-extraction"}, "ao": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/pbr-20-clay/clay_ao.png", "url": "clay_ao.png", "channel": "ao", "source": "reference-pixel-extraction"}}, "diagnostics": {"sourceWidth": 40, "sourceHeight": 25, "mapSize": 512, "cropBBoxPixels": {"x": 0, "y": 0, "width": 40, "height": 25}, "mask": {"backgroundColor": "#975430", "backgroundNoise": 36.083, "transparentPixelFraction": 0.0, "foregroundCoverage": 1.0}, "mapStats": {"valueRange": 0.479, "heightP90Gradient": 0.04374, "roughnessBase": 0.701, "roughnessVariation": 0.082, "normalStrength": 0.208, "blurRadius": 10}, "palette": ["#B06336", "#EBA369", "#CA7A45", "#93502D", "#FBC691"]}, "warnings": ["image is not clearly isolated from background; using most pixels as material evidence", "object/background separation is weak", "single-image inverse rendering cannot prove true physical PBR; confidence is capped"]}, "textureAnalysis": {"finishClass": "painted-metal", "recipe": {"metalness": 0.0, "roughness": 0.5, "clearcoat": 1.0, "clearcoatRoughness": 0.05, "transmission": 0.0, "ior": 1.5, "envMapIntensity": 1.0, "anisotropy": 0.0, "procedural": "flat-clearcoat"}, "palette": ["#AE6236", "#E3A470", "#E6A26C", "#B76738", "#915233"], "paletteHueRisk": [], "gradientAxis": "horizontal", "stats": {"meanLum": 143.7, "meanSaturation": 0.622, "gradientStrength": 0.324, "mottle": 0.021, "streakRatio": 1.77, "hueSpread": 0.001, "specularFraction": 0.0}}, "materialEvidence": {"componentId": "pot", "regionId": "clay", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/20-clay.png", "bbox": {"x": 560, "y": 425, "width": 40, "height": 25}, "sourceWidth": 768, "sourceHeight": 512, "loaderWarnings": [], "coverage": 0.0025}, "observations": ["chromatic base-colour response", "strong image-space gradient; verify it is material pattern, not lighting", "single-image PBR inference requires controlled render validation"], "hypothesis": {"componentId": "pot", "regionId": "clay", "materialId": null, "family": "ceramic", "subtype": "glazed", "finish": "glossy", "aliases": [], "confidence": 0.829, "source": "vision"}, "alternatives": []}},
    options
  );
  materialMap["leaf"] = createSculptMaterial(
    "leaf",
    {"id": "leaf", "name": "Foliage", "type": "standard", "shaderModel": "MeshStandardMaterial / PBR approximation", "baseColor": "#5f9a3c", "color": "#5f9a3c", "albedo": {"dominant": "#5f9a3c", "secondary": ["#5f9a3c"], "samplingNotes": "sampled from reference front view"}, "colorVariation": {"palette": ["#5f9a3c"], "pattern": "mottled", "amplitude": 0.15, "heightCorrelation": 0.3}, "textureResolution": 1024, "textureProjection": {"mode": "uv", "repeat": [2.0, 2.0], "anisotropy": 8, "texelDensityIntent": "Preserve stable world/object-scale detail; do not stretch micro detail with component scale."}, "surfaceFrequencyBands": [{"id": "macro", "frequency": 2.0, "amplitude": 0.42, "role": "broad color and height breakup"}, {"id": "meso", "frequency": 12.0, "amplitude": 0.22, "role": "ridges, pores, grain, dents, or equivalent visible relief"}, {"id": "micro", "frequency": 56.0, "amplitude": 0.08, "role": "highlight breakup visible under grazing light"}], "roughness": {"base": 0.85, "variation": 0.15, "map": "independent-procedural-field", "localResponse": "higher roughness in cavities, lower roughness on worn edges"}, "metalness": {"base": 0.0, "variation": 0.0}, "normal": {"pattern": "derived-from-independent-height-field", "strength": 0.35, "scale": 24.0, "space": "tangent"}, "bump": {"pattern": "none", "amplitude": 0.0, "scale": 1.0}, "displacement": {"pattern": "none", "amplitude": 0.0, "scale": 1.0, "silhouetteAffects": false}, "ambientOcclusion": {"cavityStrength": 0.25, "contactShadowBias": 0.35, "notes": "Darken creases, seams, intersections, and recessed local features."}, "wear": {"edgeWear": 0.0, "scratches": [], "chips": []}, "dirt": {"amount": 0.0, "cavityBias": 0.0, "color": "#2F2A22"}, "localOverrides": [], "shaderNotes": ["Prefer MeshPhysicalMaterial when clearcoat, sheen, transmission, or thin-surface response is observed; otherwise use MeshStandardMaterial-compatible PBR channels.", "Generate albedo, roughness, height/normal, and AO independently; never alias albedo into roughness.", "Use normal/bump/displacement only when they map to observed surface relief.", "Use displacement geometry when the observed relief changes the close-up silhouette; texture-only relief is insufficient there."], "notes": "Replace with image-derived color, roughness, noise, and edge-wear notes.", "referenceMaterialId": "fabric.woven-matte", "materialFamily": "fabric", "materialSubtype": "woven", "materialFinish": "matte", "materialReference": {"registry": "C:\\Users\\HuynhPhan\\.img2threejs\\releases\\0c0c49bc168e648dbaf9c8c080474de0b3a941b6\\img2threejs\\docs\\materials\\material-reference.json", "profileId": "fabric.woven-matte", "method": "family-subtype-finish", "confidence": 0.799, "sourceRefs": ["three.mesh-physical", "three.texture", "khronos.sheen", "mit.material-recognition"], "requiredMaps": ["map", "roughnessMap", "normalMap"], "optionalMaps": ["sheenColorMap", "sheenRoughnessMap", "aoMap"], "validationViews": ["albedo-unlit", "neutral-studio", "grazing", "reference-beauty"]}, "sheen": {"base": 0.65, "variation": 0.0}, "sheenRoughness": {"base": 0.75, "variation": 0.0}, "referencePbr": {"version": "1.0", "sourceImage": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/21-leaf.png", "extractor": "stage1_intake/extract_pbr_evidence.py", "method": "single-image pixel evidence with de-lighting estimate; not photogrammetry", "usable": true, "verdict": "pass", "confidence": 0.799, "estimatedFidelity": 0.799, "targetThreshold": 0.7, "hardLimit": "A single image cannot uniquely recover true albedo/roughness/normal/AO; maps are reference-derived estimates.", "maps": {"albedo": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/pbr-21-leaf/leaf_albedo.png", "url": "leaf_albedo.png", "channel": "albedo", "source": "reference-pixel-extraction"}, "roughness": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/pbr-21-leaf/leaf_roughness.png", "url": "leaf_roughness.png", "channel": "roughness", "source": "reference-pixel-extraction"}, "height": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/pbr-21-leaf/leaf_height.png", "url": "leaf_height.png", "channel": "height", "source": "reference-pixel-extraction"}, "normal": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/pbr-21-leaf/leaf_normal.png", "url": "leaf_normal.png", "channel": "normal", "source": "reference-pixel-extraction"}, "ao": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/pbr-21-leaf/leaf_ao.png", "url": "leaf_ao.png", "channel": "ao", "source": "reference-pixel-extraction"}}, "diagnostics": {"sourceWidth": 20, "sourceHeight": 20, "mapSize": 512, "cropBBoxPixels": {"x": 0, "y": 0, "width": 20, "height": 20}, "mask": {"backgroundColor": "#625512", "backgroundNoise": 59.464, "transparentPixelFraction": 0.0, "foregroundCoverage": 0.9975}, "mapStats": {"valueRange": 0.358, "heightP90Gradient": 0.04727, "roughnessBase": 0.71, "roughnessVariation": 0.088, "normalStrength": 0.212, "blurRadius": 10}, "palette": ["#8D9F14", "#69800C", "#5E5C21", "#3B5006", "#9F9164"]}, "warnings": ["image is not clearly isolated from background; using most pixels as material evidence", "object/background separation is weak", "single-image inverse rendering cannot prove true physical PBR; confidence is capped"]}, "textureAnalysis": {"finishClass": "painted-metal", "recipe": {"metalness": 0.0, "roughness": 0.5, "clearcoat": 1.0, "clearcoatRoughness": 0.05, "transmission": 0.0, "ior": 1.5, "envMapIntensity": 1.0, "anisotropy": 0.0, "procedural": "flat-clearcoat"}, "palette": ["#838322", "#919522", "#6F8012", "#5E740C", "#485F09"], "paletteHueRisk": [], "gradientAxis": "horizontal", "stats": {"meanLum": 110.7, "meanSaturation": 0.829, "gradientStrength": 0.221, "mottle": 0.011, "streakRatio": 0.81, "hueSpread": 0.013, "specularFraction": 0.0}}, "materialEvidence": {"componentId": "leaf_0", "regionId": "leaf", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/21-leaf.png", "bbox": {"x": 548, "y": 360, "width": 20, "height": 20}, "sourceWidth": 768, "sourceHeight": 512, "loaderWarnings": [], "coverage": 0.001}, "observations": ["chromatic base-colour response", "strong image-space gradient; verify it is material pattern, not lighting", "single-image PBR inference requires controlled render validation"], "hypothesis": {"componentId": "leaf_0", "regionId": "leaf", "materialId": null, "family": "fabric", "subtype": "woven", "finish": "matte", "aliases": [], "confidence": 0.799, "source": "vision"}, "alternatives": []}},
    options
  );
  materialMap["flower"] = createSculptMaterial(
    "flower",
    {"id": "flower", "name": "Pink flowers", "type": "standard", "shaderModel": "MeshStandardMaterial / PBR approximation", "baseColor": "#f08aa0", "color": "#f08aa0", "albedo": {"dominant": "#f08aa0", "secondary": ["#f08aa0"], "samplingNotes": "sampled from reference front view"}, "colorVariation": {"palette": ["#f08aa0"], "pattern": "mottled", "amplitude": 0.15, "heightCorrelation": 0.3}, "textureResolution": 1024, "textureProjection": {"mode": "uv", "repeat": [2.0, 2.0], "anisotropy": 8, "texelDensityIntent": "Preserve stable world/object-scale detail; do not stretch micro detail with component scale."}, "surfaceFrequencyBands": [{"id": "macro", "frequency": 2.0, "amplitude": 0.42, "role": "broad color and height breakup"}, {"id": "meso", "frequency": 12.0, "amplitude": 0.22, "role": "ridges, pores, grain, dents, or equivalent visible relief"}, {"id": "micro", "frequency": 56.0, "amplitude": 0.08, "role": "highlight breakup visible under grazing light"}], "roughness": {"base": 0.85, "variation": 0.15, "map": "independent-procedural-field", "localResponse": "higher roughness in cavities, lower roughness on worn edges"}, "metalness": {"base": 0.0, "variation": 0.0}, "normal": {"pattern": "derived-from-independent-height-field", "strength": 0.35, "scale": 24.0, "space": "tangent"}, "bump": {"pattern": "none", "amplitude": 0.0, "scale": 1.0}, "displacement": {"pattern": "none", "amplitude": 0.0, "scale": 1.0, "silhouetteAffects": false}, "ambientOcclusion": {"cavityStrength": 0.25, "contactShadowBias": 0.35, "notes": "Darken creases, seams, intersections, and recessed local features."}, "wear": {"edgeWear": 0.0, "scratches": [], "chips": []}, "dirt": {"amount": 0.0, "cavityBias": 0.0, "color": "#2F2A22"}, "localOverrides": [], "shaderNotes": ["Prefer MeshPhysicalMaterial when clearcoat, sheen, transmission, or thin-surface response is observed; otherwise use MeshStandardMaterial-compatible PBR channels.", "Generate albedo, roughness, height/normal, and AO independently; never alias albedo into roughness.", "Use normal/bump/displacement only when they map to observed surface relief.", "Use displacement geometry when the observed relief changes the close-up silhouette; texture-only relief is insufficient there."], "notes": "Replace with image-derived color, roughness, noise, and edge-wear notes.", "referenceMaterialId": "fabric.woven-matte", "materialFamily": "fabric", "materialSubtype": "woven", "materialFinish": "matte", "materialReference": {"registry": "C:\\Users\\HuynhPhan\\.img2threejs\\releases\\0c0c49bc168e648dbaf9c8c080474de0b3a941b6\\img2threejs\\docs\\materials\\material-reference.json", "profileId": "fabric.woven-matte", "method": "family-subtype-finish", "confidence": 0.812, "sourceRefs": ["three.mesh-physical", "three.texture", "khronos.sheen", "mit.material-recognition"], "requiredMaps": ["map", "roughnessMap", "normalMap"], "optionalMaps": ["sheenColorMap", "sheenRoughnessMap", "aoMap"], "validationViews": ["albedo-unlit", "neutral-studio", "grazing", "reference-beauty"]}, "sheen": {"base": 0.65, "variation": 0.0}, "sheenRoughness": {"base": 0.75, "variation": 0.0}, "referencePbr": {"version": "1.0", "sourceImage": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/22-flower.png", "extractor": "stage1_intake/extract_pbr_evidence.py", "method": "single-image pixel evidence with de-lighting estimate; not photogrammetry", "usable": true, "verdict": "pass", "confidence": 0.812, "estimatedFidelity": 0.812, "targetThreshold": 0.7, "hardLimit": "A single image cannot uniquely recover true albedo/roughness/normal/AO; maps are reference-derived estimates.", "maps": {"albedo": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/pbr-22-flower/flower_albedo.png", "url": "flower_albedo.png", "channel": "albedo", "source": "reference-pixel-extraction"}, "roughness": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/pbr-22-flower/flower_roughness.png", "url": "flower_roughness.png", "channel": "roughness", "source": "reference-pixel-extraction"}, "height": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/pbr-22-flower/flower_height.png", "url": "flower_height.png", "channel": "height", "source": "reference-pixel-extraction"}, "normal": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/pbr-22-flower/flower_normal.png", "url": "flower_normal.png", "channel": "normal", "source": "reference-pixel-extraction"}, "ao": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/pbr-22-flower/flower_ao.png", "url": "flower_ao.png", "channel": "ao", "source": "reference-pixel-extraction"}}, "diagnostics": {"sourceWidth": 12, "sourceHeight": 10, "mapSize": 512, "cropBBoxPixels": {"x": 0, "y": 0, "width": 12, "height": 10}, "mask": {"backgroundColor": "#F39189", "backgroundNoise": 54.571, "transparentPixelFraction": 0.0, "foregroundCoverage": 1.0}, "mapStats": {"valueRange": 0.4107, "heightP90Gradient": 0.0463, "roughnessBase": 0.7, "roughnessVariation": 0.096, "normalStrength": 0.211, "blurRadius": 10}, "palette": ["#F8A69F", "#E67860", "#F49384", "#974F29", "#C66249"]}, "warnings": ["image is not clearly isolated from background; using most pixels as material evidence", "object/background separation is weak", "single-image inverse rendering cannot prove true physical PBR; confidence is capped"]}, "textureAnalysis": {"finishClass": "painted-metal", "recipe": {"metalness": 0.0, "roughness": 0.5, "clearcoat": 1.0, "clearcoatRoughness": 0.05, "transmission": 0.0, "ior": 1.5, "envMapIntensity": 1.0, "anisotropy": 0.0, "procedural": "flat-clearcoat"}, "palette": ["#E67A6B", "#D97455", "#B96346", "#F6A194", "#F39B9A"], "paletteHueRisk": [], "gradientAxis": "vertical", "stats": {"meanLum": 152.8, "meanSaturation": 0.532, "gradientStrength": 0.249, "mottle": 0.012, "streakRatio": 1.05, "hueSpread": 0.009, "specularFraction": 0.0}}, "materialEvidence": {"componentId": "flower_0", "regionId": "flower", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/22-flower.png", "bbox": {"x": 565, "y": 345, "width": 12, "height": 10}, "sourceWidth": 768, "sourceHeight": 512, "loaderWarnings": [], "coverage": 0.0003}, "observations": ["chromatic base-colour response", "strong image-space gradient; verify it is material pattern, not lighting", "single-image PBR inference requires controlled render validation"], "hypothesis": {"componentId": "flower_0", "regionId": "flower", "materialId": null, "family": "fabric", "subtype": "woven", "finish": "matte", "aliases": [], "confidence": 0.812, "source": "vision"}, "alternatives": []}},
    options
  );
  materialMap["poster"] = createSculptMaterial(
    "poster",
    {"id": "poster", "name": "Wall chart", "type": "standard", "shaderModel": "MeshStandardMaterial / PBR approximation", "baseColor": "#d9c49a", "color": "#d9c49a", "albedo": {"dominant": "#d9c49a", "secondary": ["#d9c49a"], "samplingNotes": "sampled from reference front view"}, "colorVariation": {"palette": ["#d9c49a"], "pattern": "mottled", "amplitude": 0.15, "heightCorrelation": 0.3}, "textureResolution": 1024, "textureProjection": {"mode": "uv", "repeat": [2.0, 2.0], "anisotropy": 8, "texelDensityIntent": "Preserve stable world/object-scale detail; do not stretch micro detail with component scale."}, "surfaceFrequencyBands": [{"id": "macro", "frequency": 2.0, "amplitude": 0.42, "role": "broad color and height breakup"}, {"id": "meso", "frequency": 12.0, "amplitude": 0.22, "role": "ridges, pores, grain, dents, or equivalent visible relief"}, {"id": "micro", "frequency": 56.0, "amplitude": 0.08, "role": "highlight breakup visible under grazing light"}], "roughness": {"base": 0.72, "variation": 0.15, "map": "independent-procedural-field", "localResponse": "higher roughness in cavities, lower roughness on worn edges"}, "metalness": {"base": 0.0, "variation": 0.0}, "normal": {"pattern": "derived-from-independent-height-field", "strength": 0.35, "scale": 24.0, "space": "tangent"}, "bump": {"pattern": "none", "amplitude": 0.0, "scale": 1.0}, "displacement": {"pattern": "none", "amplitude": 0.0, "scale": 1.0, "silhouetteAffects": false}, "ambientOcclusion": {"cavityStrength": 0.25, "contactShadowBias": 0.35, "notes": "Darken creases, seams, intersections, and recessed local features."}, "wear": {"edgeWear": 0.0, "scratches": [], "chips": []}, "dirt": {"amount": 0.0, "cavityBias": 0.0, "color": "#2F2A22"}, "localOverrides": [], "shaderNotes": ["Prefer MeshPhysicalMaterial when clearcoat, sheen, transmission, or thin-surface response is observed; otherwise use MeshStandardMaterial-compatible PBR channels.", "Generate albedo, roughness, height/normal, and AO independently; never alias albedo into roughness.", "Use normal/bump/displacement only when they map to observed surface relief.", "Use displacement geometry when the observed relief changes the close-up silhouette; texture-only relief is insufficient there."], "notes": "Replace with image-derived color, roughness, noise, and edge-wear notes.", "referenceMaterialId": "wood.unfinished", "materialFamily": "wood", "materialSubtype": "generic", "materialFinish": "unfinished", "materialReference": {"registry": "C:\\Users\\HuynhPhan\\.img2threejs\\releases\\0c0c49bc168e648dbaf9c8c080474de0b3a941b6\\img2threejs\\docs\\materials\\material-reference.json", "profileId": "wood.unfinished", "method": "family-subtype-finish", "confidence": 0.831, "sourceRefs": ["three.mesh-standard", "three.texture", "adobe.pbr-guide-1", "mit.material-recognition"], "requiredMaps": ["map", "roughnessMap", "normalMap"], "optionalMaps": ["aoMap", "anisotropyMap"], "validationViews": ["albedo-unlit", "neutral-studio", "grazing"]}, "anisotropy": {"base": 0.12, "variation": 0.0}, "referencePbr": {"version": "1.0", "sourceImage": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/23-poster.png", "extractor": "stage1_intake/extract_pbr_evidence.py", "method": "single-image pixel evidence with de-lighting estimate; not photogrammetry", "usable": true, "verdict": "pass", "confidence": 0.831, "estimatedFidelity": 0.831, "targetThreshold": 0.7, "hardLimit": "A single image cannot uniquely recover true albedo/roughness/normal/AO; maps are reference-derived estimates.", "maps": {"albedo": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/pbr-23-poster/poster_albedo.png", "url": "poster_albedo.png", "channel": "albedo", "source": "reference-pixel-extraction"}, "roughness": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/pbr-23-poster/poster_roughness.png", "url": "poster_roughness.png", "channel": "roughness", "source": "reference-pixel-extraction"}, "height": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/pbr-23-poster/poster_height.png", "url": "poster_height.png", "channel": "height", "source": "reference-pixel-extraction"}, "normal": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/pbr-23-poster/poster_normal.png", "url": "poster_normal.png", "channel": "normal", "source": "reference-pixel-extraction"}, "ao": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/pbr-23-poster/poster_ao.png", "url": "poster_ao.png", "channel": "ao", "source": "reference-pixel-extraction"}}, "diagnostics": {"sourceWidth": 30, "sourceHeight": 25, "mapSize": 512, "cropBBoxPixels": {"x": 0, "y": 0, "width": 30, "height": 25}, "mask": {"backgroundColor": "#868671", "backgroundNoise": 16.279, "transparentPixelFraction": 0.0, "foregroundCoverage": 0.7493}, "mapStats": {"valueRange": 0.1211, "heightP90Gradient": 0.04473, "roughnessBase": 0.698, "roughnessVariation": 0.079, "normalStrength": 0.209, "blurRadius": 10}, "palette": ["#8F856E", "#AA9777", "#B19C7B", "#998C73", "#817B68"]}, "warnings": ["single-image inverse rendering cannot prove true physical PBR; confidence is capped", "low value range weakens height/roughness inference"]}, "textureAnalysis": {"finishClass": "painted-metal", "recipe": {"metalness": 0.0, "roughness": 0.5, "clearcoat": 1.0, "clearcoatRoughness": 0.05, "transmission": 0.0, "ior": 1.5, "envMapIntensity": 1.0, "anisotropy": 0.0, "procedural": "flat-clearcoat"}, "palette": ["#91856C", "#88826D", "#8B8670", "#9B8F74", "#A39477"], "paletteHueRisk": [], "gradientAxis": "horizontal", "stats": {"meanLum": 137.4, "meanSaturation": 0.221, "gradientStrength": 0.081, "mottle": 0.005, "streakRatio": 0.91, "hueSpread": 0.002, "specularFraction": 0.0}}, "materialEvidence": {"componentId": "poster", "regionId": "poster", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/23-poster.png", "bbox": {"x": 275, "y": 255, "width": 30, "height": 25}, "sourceWidth": 768, "sourceHeight": 512, "loaderWarnings": [], "coverage": 0.0019}, "observations": ["chromatic base-colour response", "single-image PBR inference requires controlled render validation"], "hypothesis": {"componentId": "poster", "regionId": "poster", "materialId": null, "family": "wood", "subtype": "generic", "finish": "unfinished", "aliases": [], "confidence": 0.831, "source": "vision"}, "alternatives": []}},
    options
  );
  materialMap["interior"] = createSculptMaterial(
    "interior",
    {"id": "interior", "name": "Interior wall", "type": "standard", "shaderModel": "MeshStandardMaterial / PBR approximation", "baseColor": "#c9cfcf", "color": "#c9cfcf", "albedo": {"dominant": "#c9cfcf", "secondary": ["#c9cfcf"], "samplingNotes": "sampled from reference front view"}, "colorVariation": {"palette": ["#c9cfcf"], "pattern": "mottled", "amplitude": 0.15, "heightCorrelation": 0.3}, "textureResolution": 1024, "textureProjection": {"mode": "uv", "repeat": [2.0, 2.0], "anisotropy": 8, "texelDensityIntent": "Preserve stable world/object-scale detail; do not stretch micro detail with component scale."}, "surfaceFrequencyBands": [{"id": "macro", "frequency": 2.0, "amplitude": 0.42, "role": "broad color and height breakup"}, {"id": "meso", "frequency": 12.0, "amplitude": 0.22, "role": "ridges, pores, grain, dents, or equivalent visible relief"}, {"id": "micro", "frequency": 56.0, "amplitude": 0.08, "role": "highlight breakup visible under grazing light"}], "roughness": {"base": 0.78, "variation": 0.15, "map": "independent-procedural-field", "localResponse": "higher roughness in cavities, lower roughness on worn edges"}, "metalness": {"base": 0.0, "variation": 0.0}, "normal": {"pattern": "derived-from-independent-height-field", "strength": 0.35, "scale": 24.0, "space": "tangent"}, "bump": {"pattern": "none", "amplitude": 0.0, "scale": 1.0}, "displacement": {"pattern": "none", "amplitude": 0.0, "scale": 1.0, "silhouetteAffects": false}, "ambientOcclusion": {"cavityStrength": 0.25, "contactShadowBias": 0.35, "notes": "Darken creases, seams, intersections, and recessed local features."}, "wear": {"edgeWear": 0.0, "scratches": [], "chips": []}, "dirt": {"amount": 0.0, "cavityBias": 0.0, "color": "#2F2A22"}, "localOverrides": [], "shaderNotes": ["Prefer MeshPhysicalMaterial when clearcoat, sheen, transmission, or thin-surface response is observed; otherwise use MeshStandardMaterial-compatible PBR channels.", "Generate albedo, roughness, height/normal, and AO independently; never alias albedo into roughness.", "Use normal/bump/displacement only when they map to observed surface relief.", "Use displacement geometry when the observed relief changes the close-up silhouette; texture-only relief is insufficient there."], "notes": "Replace with image-derived color, roughness, noise, and edge-wear notes.", "referenceMaterialId": "stone.natural", "materialFamily": "stone", "materialSubtype": "natural", "materialFinish": "rough-or-polished", "materialReference": {"registry": "C:\\Users\\HuynhPhan\\.img2threejs\\releases\\0c0c49bc168e648dbaf9c8c080474de0b3a941b6\\img2threejs\\docs\\materials\\material-reference.json", "profileId": "stone.natural", "method": "family-subtype-finish", "confidence": 0.716, "sourceRefs": ["three.mesh-standard", "three.mesh-physical", "adobe.pbr-guide-1", "mit.material-recognition"], "requiredMaps": ["map", "roughnessMap", "normalMap"], "optionalMaps": ["aoMap", "displacementMap", "clearcoatMap"], "validationViews": ["albedo-unlit", "neutral-studio", "grazing", "reference-beauty"]}, "clearcoat": {"base": 0.0, "variation": 0.0}, "referencePbr": {"version": "1.0", "sourceImage": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/24-interior.png", "extractor": "stage1_intake/extract_pbr_evidence.py", "method": "single-image pixel evidence with de-lighting estimate; not photogrammetry", "usable": true, "verdict": "pass", "confidence": 0.716, "estimatedFidelity": 0.716, "targetThreshold": 0.7, "hardLimit": "A single image cannot uniquely recover true albedo/roughness/normal/AO; maps are reference-derived estimates.", "maps": {"albedo": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/pbr-24-interior/interior_albedo.png", "url": "interior_albedo.png", "channel": "albedo", "source": "reference-pixel-extraction"}, "roughness": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/pbr-24-interior/interior_roughness.png", "url": "interior_roughness.png", "channel": "roughness", "source": "reference-pixel-extraction"}, "height": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/pbr-24-interior/interior_height.png", "url": "interior_height.png", "channel": "height", "source": "reference-pixel-extraction"}, "normal": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/pbr-24-interior/interior_normal.png", "url": "interior_normal.png", "channel": "normal", "source": "reference-pixel-extraction"}, "ao": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/pbr-24-interior/interior_ao.png", "url": "interior_ao.png", "channel": "ao", "source": "reference-pixel-extraction"}}, "diagnostics": {"sourceWidth": 20, "sourceHeight": 20, "mapSize": 512, "cropBBoxPixels": {"x": 0, "y": 0, "width": 20, "height": 20}, "mask": {"backgroundColor": "#B1B4A3", "backgroundNoise": 35.861, "transparentPixelFraction": 0.0, "foregroundCoverage": 1.0}, "mapStats": {"valueRange": 0.109, "heightP90Gradient": 0.02339, "roughnessBase": 0.688, "roughnessVariation": 0.05, "normalStrength": 0.184, "blurRadius": 10}, "palette": ["#B2B5A3", "#AFB3A1", "#9A9E8F", "#B3B6A5", "#A5A999"]}, "warnings": ["foreground mask is tiny; material extraction is likely unreliable", "image is not clearly isolated from background; using most pixels as material evidence", "object/background separation is weak", "single-image inverse rendering cannot prove true physical PBR; confidence is capped", "low value range weakens height/roughness inference"]}, "textureAnalysis": {"finishClass": "plastic", "recipe": {"metalness": 0.05, "roughness": 0.6, "clearcoat": 0.2, "clearcoatRoughness": 0.3, "transmission": 0.0, "ior": 1.5, "envMapIntensity": 0.7, "anisotropy": 0.0, "procedural": "flat-clearcoat"}, "palette": ["#A9AD9C", "#B0B3A2", "#B0B3A1", "#A9AD9C", "#A2A696"], "paletteHueRisk": [], "gradientAxis": "horizontal", "stats": {"meanLum": 172.5, "meanSaturation": 0.097, "gradientStrength": 0.058, "mottle": 0.002, "streakRatio": 1.04, "hueSpread": 0.0, "specularFraction": 0.0}}, "materialEvidence": {"componentId": "interior", "regionId": "interior", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/24-interior.png", "bbox": {"x": 360, "y": 260, "width": 20, "height": 20}, "sourceWidth": 768, "sourceHeight": 512, "loaderWarnings": [], "coverage": 0.001}, "observations": ["near-neutral colour response", "single-image PBR inference requires controlled render validation"], "hypothesis": {"componentId": "interior", "regionId": "interior", "materialId": null, "family": "stone", "subtype": "natural", "finish": "rough-or-polished", "aliases": [], "confidence": 0.716, "source": "vision"}, "alternatives": []}},
    options
  );

  const nodes: Record<string, THREE.Object3D> = { root };
  const meshes: Record<string, THREE.Mesh> = {};
  const sockets: Record<string, THREE.Object3D> = {};
  const colliders: Record<string, unknown> = {};
  const destructionGroups: Record<string, THREE.Object3D[]> = {};

  const endpoint_slab_0 = makeAttachmentEndpoint(null);
  const node_slab_0 = new THREE.Group();
  node_slab_0.name = "Sidewalk slab plinth__pivot";
  node_slab_0.scale.set(1, 1, 1);
  if (endpoint_slab_0) {
    node_slab_0.position.copy(endpoint_slab_0.start);
    node_slab_0.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_slab_0.position.set(0.0, 0.095, -1.2);
    node_slab_0.rotation.set(0.0, 0.0, 0.0);
  }
  node_slab_0.userData.sculptComponent = {"id": "slab", "name": "Sidewalk slab plinth", "level": "macro", "role": "body", "importance": 1.0, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": null, "attachment": null, "dimensions": {"width": 3.9, "height": 0.19, "depth": 3.6, "units": "m", "confidence": 0.8}, "transform": {"position": [0, 0.095, -1.2], "rotation": [0, 0, 0], "scale": [3.9, 0.19, 3.6]}, "actionProfile": {"animationRole": "root", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "slab", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "slab"}}, "material": "slab", "materialLayers": ["slab"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "slab-edge", "kind": "bevel", "description": "rounded concrete slab edge"}], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(217, 211, 200, 1.0)", "secondaryAlbedo": "rgba(217, 211, 200, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}, "uvContract": {"status": "unwrapped", "strategy": "generated procedural coordinates", "materialId": "slab"}, "materialRegions": [{"regionId": "slab", "materialId": "slab", "profileId": "stone.natural", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/05-slab.png", "bbox": {"x": 300, "y": 462, "width": 100, "height": 8}, "sourceWidth": 768, "sourceHeight": 512, "loaderWarnings": [], "coverage": 0.002}}]};
  node_slab_0.userData.actionProfile = {"animationRole": "root", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "slab", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "slab"}};
  (nodes["root"] ?? root).add(node_slab_0);
  nodes["slab"] = node_slab_0;
  const mesh_slab_0Geometry = endpoint_slab_0
    ? new THREE.CylinderGeometry(endpoint_slab_0.endRadius, endpoint_slab_0.baseRadius, endpoint_slab_0.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_slab_0) {
    mesh_slab_0Geometry.scale(3.9, 0.19, 3.6);
  }
  const mesh_slab_0 = new THREE.Mesh(
    mesh_slab_0Geometry,
    materialMap["slab"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_slab_0.name = "Sidewalk slab plinth";
  if (endpoint_slab_0) {
    mesh_slab_0.position.copy(endpoint_slab_0.midpoint);
    mesh_slab_0.quaternion.copy(endpoint_slab_0.quaternion);
  }
  mesh_slab_0.castShadow = options.castShadow ?? true;
  mesh_slab_0.receiveShadow = options.receiveShadow ?? true;
  mesh_slab_0.userData.sculptComponent = {"id": "slab", "name": "Sidewalk slab plinth", "level": "macro", "role": "body", "importance": 1.0, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": null, "attachment": null, "dimensions": {"width": 3.9, "height": 0.19, "depth": 3.6, "units": "m", "confidence": 0.8}, "transform": {"position": [0, 0.095, -1.2], "rotation": [0, 0, 0], "scale": [3.9, 0.19, 3.6]}, "actionProfile": {"animationRole": "root", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "slab", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "slab"}}, "material": "slab", "materialLayers": ["slab"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "slab-edge", "kind": "bevel", "description": "rounded concrete slab edge"}], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(217, 211, 200, 1.0)", "secondaryAlbedo": "rgba(217, 211, 200, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}, "uvContract": {"status": "unwrapped", "strategy": "generated procedural coordinates", "materialId": "slab"}, "materialRegions": [{"regionId": "slab", "materialId": "slab", "profileId": "stone.natural", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/05-slab.png", "bbox": {"x": 300, "y": 462, "width": 100, "height": 8}, "sourceWidth": 768, "sourceHeight": 512, "loaderWarnings": [], "coverage": 0.002}}]};
  node_slab_0.add(mesh_slab_0);
  meshes["slab"] = mesh_slab_0;
  colliders["slab"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["slab"] ??= [];
  destructionGroups["slab"].push(node_slab_0);

  const endpoint_wall_back_1 = makeAttachmentEndpoint(null);
  const node_wall_back_1 = new THREE.Group();
  node_wall_back_1.name = "Back wall__pivot";
  node_wall_back_1.scale.set(1, 1, 1);
  if (endpoint_wall_back_1) {
    node_wall_back_1.position.copy(endpoint_wall_back_1.start);
    node_wall_back_1.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_wall_back_1.position.set(0.0, 1.27, -1.7);
    node_wall_back_1.rotation.set(-0.0, 0.0, -0.0);
  }
  node_wall_back_1.userData.sculptComponent = {"id": "wall_back", "name": "Back wall", "level": "macro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab", "attachment": null, "dimensions": {"width": 3.6, "height": 2.35, "depth": 0.2, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, 1.27, -1.7], "rotation": [-0.0, 0.0, -0.0], "scale": [3.6, 2.35, 0.2]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "wall_back", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wall"}}, "material": "wall", "materialLayers": ["wall"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(242, 235, 222, 1.0)", "secondaryAlbedo": "rgba(226, 216, 198, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_wall_back_1.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "wall_back", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wall"}};
  (nodes["slab"] ?? root).add(node_wall_back_1);
  nodes["wall_back"] = node_wall_back_1;
  const mesh_wall_back_1Geometry = endpoint_wall_back_1
    ? new THREE.CylinderGeometry(endpoint_wall_back_1.endRadius, endpoint_wall_back_1.baseRadius, endpoint_wall_back_1.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_wall_back_1) {
    mesh_wall_back_1Geometry.scale(3.6, 2.35, 0.2);
  }
  const mesh_wall_back_1 = new THREE.Mesh(
    mesh_wall_back_1Geometry,
    materialMap["wall"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_wall_back_1.name = "Back wall";
  if (endpoint_wall_back_1) {
    mesh_wall_back_1.position.copy(endpoint_wall_back_1.midpoint);
    mesh_wall_back_1.quaternion.copy(endpoint_wall_back_1.quaternion);
  }
  mesh_wall_back_1.castShadow = options.castShadow ?? true;
  mesh_wall_back_1.receiveShadow = options.receiveShadow ?? true;
  mesh_wall_back_1.userData.sculptComponent = {"id": "wall_back", "name": "Back wall", "level": "macro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab", "attachment": null, "dimensions": {"width": 3.6, "height": 2.35, "depth": 0.2, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, 1.27, -1.7], "rotation": [-0.0, 0.0, -0.0], "scale": [3.6, 2.35, 0.2]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "wall_back", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wall"}}, "material": "wall", "materialLayers": ["wall"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(242, 235, 222, 1.0)", "secondaryAlbedo": "rgba(226, 216, 198, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_wall_back_1.add(mesh_wall_back_1);
  meshes["wall_back"] = mesh_wall_back_1;
  colliders["wall_back"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["wall_back"] ??= [];
  destructionGroups["wall_back"].push(node_wall_back_1);

  const endpoint_wall_l_2 = makeAttachmentEndpoint(null);
  const node_wall_l_2 = new THREE.Group();
  node_wall_l_2.name = "Left wall__pivot";
  node_wall_l_2.scale.set(1, 1, 1);
  if (endpoint_wall_l_2) {
    node_wall_l_2.position.copy(endpoint_wall_l_2.start);
    node_wall_l_2.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_wall_l_2.position.set(-1.7, 1.27, -0.30000000000000004);
    node_wall_l_2.rotation.set(-0.0, 0.0, -0.0);
  }
  node_wall_l_2.userData.sculptComponent = {"id": "wall_l", "name": "Left wall", "level": "macro", "role": "body", "importance": 0.9, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab", "attachment": null, "dimensions": {"width": 0.2, "height": 2.35, "depth": 3.0, "units": "m", "confidence": 0.8}, "transform": {"position": [-1.7, 1.27, -0.30000000000000004], "rotation": [-0.0, 0.0, -0.0], "scale": [0.2, 2.35, 3.0]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "wall_l", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wall"}}, "material": "wall", "materialLayers": ["wall"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(242, 235, 222, 1.0)", "secondaryAlbedo": "rgba(226, 216, 198, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}, "uvContract": {"status": "unwrapped", "strategy": "generated procedural coordinates", "materialId": "wall"}, "materialRegions": [{"regionId": "wall", "materialId": "wall", "profileId": "stone.natural", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/00-wall.png", "bbox": {"x": 170, "y": 190, "width": 20, "height": 60}, "sourceWidth": 768, "sourceHeight": 512, "loaderWarnings": [], "coverage": 0.0031}}]};
  node_wall_l_2.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "wall_l", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wall"}};
  (nodes["slab"] ?? root).add(node_wall_l_2);
  nodes["wall_l"] = node_wall_l_2;
  const mesh_wall_l_2Geometry = endpoint_wall_l_2
    ? new THREE.CylinderGeometry(endpoint_wall_l_2.endRadius, endpoint_wall_l_2.baseRadius, endpoint_wall_l_2.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_wall_l_2) {
    mesh_wall_l_2Geometry.scale(0.2, 2.35, 3.0);
  }
  const mesh_wall_l_2 = new THREE.Mesh(
    mesh_wall_l_2Geometry,
    materialMap["wall"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_wall_l_2.name = "Left wall";
  if (endpoint_wall_l_2) {
    mesh_wall_l_2.position.copy(endpoint_wall_l_2.midpoint);
    mesh_wall_l_2.quaternion.copy(endpoint_wall_l_2.quaternion);
  }
  mesh_wall_l_2.castShadow = options.castShadow ?? true;
  mesh_wall_l_2.receiveShadow = options.receiveShadow ?? true;
  mesh_wall_l_2.userData.sculptComponent = {"id": "wall_l", "name": "Left wall", "level": "macro", "role": "body", "importance": 0.9, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab", "attachment": null, "dimensions": {"width": 0.2, "height": 2.35, "depth": 3.0, "units": "m", "confidence": 0.8}, "transform": {"position": [-1.7, 1.27, -0.30000000000000004], "rotation": [-0.0, 0.0, -0.0], "scale": [0.2, 2.35, 3.0]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "wall_l", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wall"}}, "material": "wall", "materialLayers": ["wall"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(242, 235, 222, 1.0)", "secondaryAlbedo": "rgba(226, 216, 198, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}, "uvContract": {"status": "unwrapped", "strategy": "generated procedural coordinates", "materialId": "wall"}, "materialRegions": [{"regionId": "wall", "materialId": "wall", "profileId": "stone.natural", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/00-wall.png", "bbox": {"x": 170, "y": 190, "width": 20, "height": 60}, "sourceWidth": 768, "sourceHeight": 512, "loaderWarnings": [], "coverage": 0.0031}}]};
  node_wall_l_2.add(mesh_wall_l_2);
  meshes["wall_l"] = mesh_wall_l_2;
  colliders["wall_l"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["wall_l"] ??= [];
  destructionGroups["wall_l"].push(node_wall_l_2);

  const endpoint_wall_r_3 = makeAttachmentEndpoint(null);
  const node_wall_r_3 = new THREE.Group();
  node_wall_r_3.name = "Right wall__pivot";
  node_wall_r_3.scale.set(1, 1, 1);
  if (endpoint_wall_r_3) {
    node_wall_r_3.position.copy(endpoint_wall_r_3.start);
    node_wall_r_3.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_wall_r_3.position.set(1.7, 1.27, -0.30000000000000004);
    node_wall_r_3.rotation.set(-0.0, 0.0, -0.0);
  }
  node_wall_r_3.userData.sculptComponent = {"id": "wall_r", "name": "Right wall", "level": "macro", "role": "body", "importance": 0.9, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab", "attachment": null, "dimensions": {"width": 0.2, "height": 2.35, "depth": 3.0, "units": "m", "confidence": 0.8}, "transform": {"position": [1.7, 1.27, -0.30000000000000004], "rotation": [-0.0, 0.0, -0.0], "scale": [0.2, 2.35, 3.0]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "wall_r", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wall"}}, "material": "wall", "materialLayers": ["wall"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(242, 235, 222, 1.0)", "secondaryAlbedo": "rgba(226, 216, 198, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_wall_r_3.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "wall_r", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wall"}};
  (nodes["slab"] ?? root).add(node_wall_r_3);
  nodes["wall_r"] = node_wall_r_3;
  const mesh_wall_r_3Geometry = endpoint_wall_r_3
    ? new THREE.CylinderGeometry(endpoint_wall_r_3.endRadius, endpoint_wall_r_3.baseRadius, endpoint_wall_r_3.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_wall_r_3) {
    mesh_wall_r_3Geometry.scale(0.2, 2.35, 3.0);
  }
  const mesh_wall_r_3 = new THREE.Mesh(
    mesh_wall_r_3Geometry,
    materialMap["wall"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_wall_r_3.name = "Right wall";
  if (endpoint_wall_r_3) {
    mesh_wall_r_3.position.copy(endpoint_wall_r_3.midpoint);
    mesh_wall_r_3.quaternion.copy(endpoint_wall_r_3.quaternion);
  }
  mesh_wall_r_3.castShadow = options.castShadow ?? true;
  mesh_wall_r_3.receiveShadow = options.receiveShadow ?? true;
  mesh_wall_r_3.userData.sculptComponent = {"id": "wall_r", "name": "Right wall", "level": "macro", "role": "body", "importance": 0.9, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab", "attachment": null, "dimensions": {"width": 0.2, "height": 2.35, "depth": 3.0, "units": "m", "confidence": 0.8}, "transform": {"position": [1.7, 1.27, -0.30000000000000004], "rotation": [-0.0, 0.0, -0.0], "scale": [0.2, 2.35, 3.0]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "wall_r", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wall"}}, "material": "wall", "materialLayers": ["wall"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(242, 235, 222, 1.0)", "secondaryAlbedo": "rgba(226, 216, 198, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_wall_r_3.add(mesh_wall_r_3);
  meshes["wall_r"] = mesh_wall_r_3;
  colliders["wall_r"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["wall_r"] ??= [];
  destructionGroups["wall_r"].push(node_wall_r_3);

  const endpoint_front_top_4 = makeAttachmentEndpoint(null);
  const node_front_top_4 = new THREE.Group();
  node_front_top_4.name = "Front wall above openings__pivot";
  node_front_top_4.scale.set(1, 1, 1);
  if (endpoint_front_top_4) {
    node_front_top_4.position.copy(endpoint_front_top_4.start);
    node_front_top_4.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_front_top_4.position.set(0.0, 2.19, 1.0999999999999999);
    node_front_top_4.rotation.set(-0.0, 0.0, -0.0);
  }
  node_front_top_4.userData.sculptComponent = {"id": "front_top", "name": "Front wall above openings", "level": "macro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab", "attachment": null, "dimensions": {"width": 3.6, "height": 0.5100000000000002, "depth": 0.2, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, 2.19, 1.0999999999999999], "rotation": [-0.0, 0.0, -0.0], "scale": [3.6, 0.5100000000000002, 0.2]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "front_top", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wall"}}, "material": "wall", "materialLayers": ["wall"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(242, 235, 222, 1.0)", "secondaryAlbedo": "rgba(226, 216, 198, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_front_top_4.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "front_top", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wall"}};
  (nodes["slab"] ?? root).add(node_front_top_4);
  nodes["front_top"] = node_front_top_4;
  const mesh_front_top_4Geometry = endpoint_front_top_4
    ? new THREE.CylinderGeometry(endpoint_front_top_4.endRadius, endpoint_front_top_4.baseRadius, endpoint_front_top_4.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_front_top_4) {
    mesh_front_top_4Geometry.scale(3.6, 0.5100000000000002, 0.2);
  }
  const mesh_front_top_4 = new THREE.Mesh(
    mesh_front_top_4Geometry,
    materialMap["wall"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_front_top_4.name = "Front wall above openings";
  if (endpoint_front_top_4) {
    mesh_front_top_4.position.copy(endpoint_front_top_4.midpoint);
    mesh_front_top_4.quaternion.copy(endpoint_front_top_4.quaternion);
  }
  mesh_front_top_4.castShadow = options.castShadow ?? true;
  mesh_front_top_4.receiveShadow = options.receiveShadow ?? true;
  mesh_front_top_4.userData.sculptComponent = {"id": "front_top", "name": "Front wall above openings", "level": "macro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab", "attachment": null, "dimensions": {"width": 3.6, "height": 0.5100000000000002, "depth": 0.2, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, 2.19, 1.0999999999999999], "rotation": [-0.0, 0.0, -0.0], "scale": [3.6, 0.5100000000000002, 0.2]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "front_top", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wall"}}, "material": "wall", "materialLayers": ["wall"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(242, 235, 222, 1.0)", "secondaryAlbedo": "rgba(226, 216, 198, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_front_top_4.add(mesh_front_top_4);
  meshes["front_top"] = mesh_front_top_4;
  colliders["front_top"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["front_top"] ??= [];
  destructionGroups["front_top"].push(node_front_top_4);

  const endpoint_front_pier_l_5 = makeAttachmentEndpoint(null);
  const node_front_pier_l_5 = new THREE.Group();
  node_front_pier_l_5.name = "Front pier left__pivot";
  node_front_pier_l_5.scale.set(1, 1, 1);
  if (endpoint_front_pier_l_5) {
    node_front_pier_l_5.position.copy(endpoint_front_pier_l_5.start);
    node_front_pier_l_5.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_front_pier_l_5.position.set(-1.7, 1.0150000000000001, 1.0999999999999999);
    node_front_pier_l_5.rotation.set(-0.0, 0.0, -0.0);
  }
  node_front_pier_l_5.userData.sculptComponent = {"id": "front_pier_l", "name": "Front pier left", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab", "attachment": null, "dimensions": {"width": 0.2, "height": 1.84, "depth": 0.2, "units": "m", "confidence": 0.8}, "transform": {"position": [-1.7, 1.0150000000000001, 1.0999999999999999], "rotation": [-0.0, 0.0, -0.0], "scale": [0.2, 1.84, 0.2]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "front_pier_l", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wall"}}, "material": "wall", "materialLayers": ["wall"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(242, 235, 222, 1.0)", "secondaryAlbedo": "rgba(226, 216, 198, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_front_pier_l_5.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "front_pier_l", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wall"}};
  (nodes["slab"] ?? root).add(node_front_pier_l_5);
  nodes["front_pier_l"] = node_front_pier_l_5;
  const mesh_front_pier_l_5Geometry = endpoint_front_pier_l_5
    ? new THREE.CylinderGeometry(endpoint_front_pier_l_5.endRadius, endpoint_front_pier_l_5.baseRadius, endpoint_front_pier_l_5.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_front_pier_l_5) {
    mesh_front_pier_l_5Geometry.scale(0.2, 1.84, 0.2);
  }
  const mesh_front_pier_l_5 = new THREE.Mesh(
    mesh_front_pier_l_5Geometry,
    materialMap["wall"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_front_pier_l_5.name = "Front pier left";
  if (endpoint_front_pier_l_5) {
    mesh_front_pier_l_5.position.copy(endpoint_front_pier_l_5.midpoint);
    mesh_front_pier_l_5.quaternion.copy(endpoint_front_pier_l_5.quaternion);
  }
  mesh_front_pier_l_5.castShadow = options.castShadow ?? true;
  mesh_front_pier_l_5.receiveShadow = options.receiveShadow ?? true;
  mesh_front_pier_l_5.userData.sculptComponent = {"id": "front_pier_l", "name": "Front pier left", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab", "attachment": null, "dimensions": {"width": 0.2, "height": 1.84, "depth": 0.2, "units": "m", "confidence": 0.8}, "transform": {"position": [-1.7, 1.0150000000000001, 1.0999999999999999], "rotation": [-0.0, 0.0, -0.0], "scale": [0.2, 1.84, 0.2]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "front_pier_l", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wall"}}, "material": "wall", "materialLayers": ["wall"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(242, 235, 222, 1.0)", "secondaryAlbedo": "rgba(226, 216, 198, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_front_pier_l_5.add(mesh_front_pier_l_5);
  meshes["front_pier_l"] = mesh_front_pier_l_5;
  colliders["front_pier_l"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["front_pier_l"] ??= [];
  destructionGroups["front_pier_l"].push(node_front_pier_l_5);

  const endpoint_front_pier_r_6 = makeAttachmentEndpoint(null);
  const node_front_pier_r_6 = new THREE.Group();
  node_front_pier_r_6.name = "Front pier right__pivot";
  node_front_pier_r_6.scale.set(1, 1, 1);
  if (endpoint_front_pier_r_6) {
    node_front_pier_r_6.position.copy(endpoint_front_pier_r_6.start);
    node_front_pier_r_6.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_front_pier_r_6.position.set(1.64, 1.0150000000000001, 1.0999999999999999);
    node_front_pier_r_6.rotation.set(-0.0, 0.0, -0.0);
  }
  node_front_pier_r_6.userData.sculptComponent = {"id": "front_pier_r", "name": "Front pier right", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab", "attachment": null, "dimensions": {"width": 0.32, "height": 1.84, "depth": 0.2, "units": "m", "confidence": 0.8}, "transform": {"position": [1.64, 1.0150000000000001, 1.0999999999999999], "rotation": [-0.0, 0.0, -0.0], "scale": [0.32, 1.84, 0.2]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "front_pier_r", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wall"}}, "material": "wall", "materialLayers": ["wall"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(242, 235, 222, 1.0)", "secondaryAlbedo": "rgba(226, 216, 198, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_front_pier_r_6.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "front_pier_r", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wall"}};
  (nodes["slab"] ?? root).add(node_front_pier_r_6);
  nodes["front_pier_r"] = node_front_pier_r_6;
  const mesh_front_pier_r_6Geometry = endpoint_front_pier_r_6
    ? new THREE.CylinderGeometry(endpoint_front_pier_r_6.endRadius, endpoint_front_pier_r_6.baseRadius, endpoint_front_pier_r_6.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_front_pier_r_6) {
    mesh_front_pier_r_6Geometry.scale(0.32, 1.84, 0.2);
  }
  const mesh_front_pier_r_6 = new THREE.Mesh(
    mesh_front_pier_r_6Geometry,
    materialMap["wall"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_front_pier_r_6.name = "Front pier right";
  if (endpoint_front_pier_r_6) {
    mesh_front_pier_r_6.position.copy(endpoint_front_pier_r_6.midpoint);
    mesh_front_pier_r_6.quaternion.copy(endpoint_front_pier_r_6.quaternion);
  }
  mesh_front_pier_r_6.castShadow = options.castShadow ?? true;
  mesh_front_pier_r_6.receiveShadow = options.receiveShadow ?? true;
  mesh_front_pier_r_6.userData.sculptComponent = {"id": "front_pier_r", "name": "Front pier right", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab", "attachment": null, "dimensions": {"width": 0.32, "height": 1.84, "depth": 0.2, "units": "m", "confidence": 0.8}, "transform": {"position": [1.64, 1.0150000000000001, 1.0999999999999999], "rotation": [-0.0, 0.0, -0.0], "scale": [0.32, 1.84, 0.2]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "front_pier_r", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wall"}}, "material": "wall", "materialLayers": ["wall"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(242, 235, 222, 1.0)", "secondaryAlbedo": "rgba(226, 216, 198, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_front_pier_r_6.add(mesh_front_pier_r_6);
  meshes["front_pier_r"] = mesh_front_pier_r_6;
  colliders["front_pier_r"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["front_pier_r"] ??= [];
  destructionGroups["front_pier_r"].push(node_front_pier_r_6);

  const endpoint_band_7 = makeAttachmentEndpoint(null);
  const node_band_7 = new THREE.Group();
  node_band_7.name = "Pale blue wall base band__pivot";
  node_band_7.scale.set(1, 1, 1);
  if (endpoint_band_7) {
    node_band_7.position.copy(endpoint_band_7.start);
    node_band_7.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_band_7.position.set(0.0, 0.26, 1.0999999999999999);
    node_band_7.rotation.set(-0.0, 0.0, -0.0);
  }
  node_band_7.userData.sculptComponent = {"id": "band", "name": "Pale blue wall base band", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab", "attachment": null, "dimensions": {"width": 3.62, "height": 0.33, "depth": 0.21, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, 0.26, 1.0999999999999999], "rotation": [-0.0, 0.0, -0.0], "scale": [3.62, 0.33, 0.21]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "band", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "band"}}, "material": "band", "materialLayers": ["band"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "band-wear", "kind": "stain", "description": "scuffed blue base band"}], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(156, 196, 207, 1.0)", "secondaryAlbedo": "rgba(156, 196, 207, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}, "uvContract": {"status": "unwrapped", "strategy": "generated procedural coordinates", "materialId": "band"}, "materialRegions": [{"regionId": "band", "materialId": "band", "profileId": "stone.natural", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/01-band.png", "bbox": {"x": 420, "y": 420, "width": 60, "height": 14}, "sourceWidth": 768, "sourceHeight": 512, "loaderWarnings": [], "coverage": 0.0021}}]};
  node_band_7.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "band", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "band"}};
  (nodes["slab"] ?? root).add(node_band_7);
  nodes["band"] = node_band_7;
  const mesh_band_7Geometry = endpoint_band_7
    ? new THREE.CylinderGeometry(endpoint_band_7.endRadius, endpoint_band_7.baseRadius, endpoint_band_7.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_band_7) {
    mesh_band_7Geometry.scale(3.62, 0.33, 0.21);
  }
  const mesh_band_7 = new THREE.Mesh(
    mesh_band_7Geometry,
    materialMap["band"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_band_7.name = "Pale blue wall base band";
  if (endpoint_band_7) {
    mesh_band_7.position.copy(endpoint_band_7.midpoint);
    mesh_band_7.quaternion.copy(endpoint_band_7.quaternion);
  }
  mesh_band_7.castShadow = options.castShadow ?? true;
  mesh_band_7.receiveShadow = options.receiveShadow ?? true;
  mesh_band_7.userData.sculptComponent = {"id": "band", "name": "Pale blue wall base band", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab", "attachment": null, "dimensions": {"width": 3.62, "height": 0.33, "depth": 0.21, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, 0.26, 1.0999999999999999], "rotation": [-0.0, 0.0, -0.0], "scale": [3.62, 0.33, 0.21]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "band", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "band"}}, "material": "band", "materialLayers": ["band"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "band-wear", "kind": "stain", "description": "scuffed blue base band"}], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(156, 196, 207, 1.0)", "secondaryAlbedo": "rgba(156, 196, 207, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}, "uvContract": {"status": "unwrapped", "strategy": "generated procedural coordinates", "materialId": "band"}, "materialRegions": [{"regionId": "band", "materialId": "band", "profileId": "stone.natural", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/01-band.png", "bbox": {"x": 420, "y": 420, "width": 60, "height": 14}, "sourceWidth": 768, "sourceHeight": 512, "loaderWarnings": [], "coverage": 0.0021}}]};
  node_band_7.add(mesh_band_7);
  meshes["band"] = mesh_band_7;
  colliders["band"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["band"] ??= [];
  destructionGroups["band"].push(node_band_7);

  const endpoint_roof_0_8 = makeAttachmentEndpoint(null);
  const node_roof_0_8 = new THREE.Group();
  node_roof_0_8.name = "Gable roof slope__pivot";
  node_roof_0_8.scale.set(1, 1, 1);
  if (endpoint_roof_0_8) {
    node_roof_0_8.position.copy(endpoint_roof_0_8.start);
    node_roof_0_8.rotation.set(-0.0, 0.0, 0.5255837935516102);
  } else {
    node_roof_0_8.position.set(-1.025, 3.0749999999999997, -0.30000000000000004);
    node_roof_0_8.rotation.set(-0.0, 0.0, 0.5255837935516102);
  }
  node_roof_0_8.userData.sculptComponent = {"id": "roof_0", "name": "Gable roof slope", "level": "macro", "role": "body", "importance": 0.9, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab", "attachment": null, "dimensions": {"width": 2.369856746725422, "height": 0.1, "depth": 3.4, "units": "m", "confidence": 0.8}, "transform": {"position": [-1.025, 3.0749999999999997, -0.30000000000000004], "rotation": [-0.0, 0.0, 0.5255837935516102], "scale": [2.369856746725422, 0.1, 3.4]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "roof_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "roof"}}, "material": "roof", "materialLayers": ["roof"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "tile-courses-0", "kind": "ridge", "description": "tile course ridges"}], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.01, "normalPattern": "glazed tile with grout grooves", "displacementPattern": "", "occlusionPattern": "grout-line occlusion", "edgeWearPattern": "worn tile edges", "notes": "ceramic surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(217, 105, 62, 1.0)", "secondaryAlbedo": "rgba(185, 83, 46, 1.0)", "materialClass": "ceramic", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}, "uvContract": {"status": "unwrapped", "strategy": "generated procedural coordinates", "materialId": "roof"}, "materialRegions": [{"regionId": "roof", "materialId": "roof", "profileId": "ceramic.glazed", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/04-roof.png", "bbox": {"x": 230, "y": 95, "width": 40, "height": 20}, "sourceWidth": 768, "sourceHeight": 512, "loaderWarnings": [], "coverage": 0.002}}]};
  node_roof_0_8.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "roof_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "roof"}};
  (nodes["slab"] ?? root).add(node_roof_0_8);
  nodes["roof_0"] = node_roof_0_8;
  const mesh_roof_0_8Geometry = endpoint_roof_0_8
    ? new THREE.CylinderGeometry(endpoint_roof_0_8.endRadius, endpoint_roof_0_8.baseRadius, endpoint_roof_0_8.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_roof_0_8) {
    mesh_roof_0_8Geometry.scale(2.369856746725422, 0.1, 3.4);
  }
  const mesh_roof_0_8 = new THREE.Mesh(
    mesh_roof_0_8Geometry,
    materialMap["roof"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_roof_0_8.name = "Gable roof slope";
  if (endpoint_roof_0_8) {
    mesh_roof_0_8.position.copy(endpoint_roof_0_8.midpoint);
    mesh_roof_0_8.quaternion.copy(endpoint_roof_0_8.quaternion);
  }
  mesh_roof_0_8.castShadow = options.castShadow ?? true;
  mesh_roof_0_8.receiveShadow = options.receiveShadow ?? true;
  mesh_roof_0_8.userData.sculptComponent = {"id": "roof_0", "name": "Gable roof slope", "level": "macro", "role": "body", "importance": 0.9, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab", "attachment": null, "dimensions": {"width": 2.369856746725422, "height": 0.1, "depth": 3.4, "units": "m", "confidence": 0.8}, "transform": {"position": [-1.025, 3.0749999999999997, -0.30000000000000004], "rotation": [-0.0, 0.0, 0.5255837935516102], "scale": [2.369856746725422, 0.1, 3.4]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "roof_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "roof"}}, "material": "roof", "materialLayers": ["roof"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "tile-courses-0", "kind": "ridge", "description": "tile course ridges"}], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.01, "normalPattern": "glazed tile with grout grooves", "displacementPattern": "", "occlusionPattern": "grout-line occlusion", "edgeWearPattern": "worn tile edges", "notes": "ceramic surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(217, 105, 62, 1.0)", "secondaryAlbedo": "rgba(185, 83, 46, 1.0)", "materialClass": "ceramic", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}, "uvContract": {"status": "unwrapped", "strategy": "generated procedural coordinates", "materialId": "roof"}, "materialRegions": [{"regionId": "roof", "materialId": "roof", "profileId": "ceramic.glazed", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/04-roof.png", "bbox": {"x": 230, "y": 95, "width": 40, "height": 20}, "sourceWidth": 768, "sourceHeight": 512, "loaderWarnings": [], "coverage": 0.002}}]};
  node_roof_0_8.add(mesh_roof_0_8);
  meshes["roof_0"] = mesh_roof_0_8;
  colliders["roof_0"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["roof_0"] ??= [];
  destructionGroups["roof_0"].push(node_roof_0_8);

  const endpoint_gable_0_9 = makeAttachmentEndpoint(null);
  const node_gable_0_9 = new THREE.Group();
  node_gable_0_9.name = "Gable wall triangle half__pivot";
  node_gable_0_9.scale.set(1, 1, 1);
  if (endpoint_gable_0_9) {
    node_gable_0_9.position.copy(endpoint_gable_0_9.start);
    node_gable_0_9.rotation.set(-0.0, 0.0, 0.5255837935516102);
  } else {
    node_gable_0_9.position.set(-0.9, 2.525, 1.0999999999999999);
    node_gable_0_9.rotation.set(-0.0, 0.0, 0.5255837935516102);
  }
  node_gable_0_9.userData.sculptComponent = {"id": "gable_0", "name": "Gable wall triangle half", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab", "attachment": null, "dimensions": {"width": 2.196452594526001, "height": 1.3, "depth": 0.2, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.9, 2.525, 1.0999999999999999], "rotation": [-0.0, 0.0, 0.5255837935516102], "scale": [2.196452594526001, 1.3, 0.2]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "gable_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wall"}}, "material": "wall", "materialLayers": ["wall"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(242, 235, 222, 1.0)", "secondaryAlbedo": "rgba(226, 216, 198, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_gable_0_9.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "gable_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wall"}};
  (nodes["slab"] ?? root).add(node_gable_0_9);
  nodes["gable_0"] = node_gable_0_9;
  const mesh_gable_0_9Geometry = endpoint_gable_0_9
    ? new THREE.CylinderGeometry(endpoint_gable_0_9.endRadius, endpoint_gable_0_9.baseRadius, endpoint_gable_0_9.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_gable_0_9) {
    mesh_gable_0_9Geometry.scale(2.196452594526001, 1.3, 0.2);
  }
  const mesh_gable_0_9 = new THREE.Mesh(
    mesh_gable_0_9Geometry,
    materialMap["wall"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_gable_0_9.name = "Gable wall triangle half";
  if (endpoint_gable_0_9) {
    mesh_gable_0_9.position.copy(endpoint_gable_0_9.midpoint);
    mesh_gable_0_9.quaternion.copy(endpoint_gable_0_9.quaternion);
  }
  mesh_gable_0_9.castShadow = options.castShadow ?? true;
  mesh_gable_0_9.receiveShadow = options.receiveShadow ?? true;
  mesh_gable_0_9.userData.sculptComponent = {"id": "gable_0", "name": "Gable wall triangle half", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab", "attachment": null, "dimensions": {"width": 2.196452594526001, "height": 1.3, "depth": 0.2, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.9, 2.525, 1.0999999999999999], "rotation": [-0.0, 0.0, 0.5255837935516102], "scale": [2.196452594526001, 1.3, 0.2]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "gable_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wall"}}, "material": "wall", "materialLayers": ["wall"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(242, 235, 222, 1.0)", "secondaryAlbedo": "rgba(226, 216, 198, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_gable_0_9.add(mesh_gable_0_9);
  meshes["gable_0"] = mesh_gable_0_9;
  colliders["gable_0"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["gable_0"] ??= [];
  destructionGroups["gable_0"].push(node_gable_0_9);

  const endpoint_barge_0_0_10 = makeAttachmentEndpoint(null);
  const node_barge_0_0_10 = new THREE.Group();
  node_barge_0_0_10.name = "Barge tile on gable edge__pivot";
  node_barge_0_0_10.scale.set(1, 1, 1);
  if (endpoint_barge_0_0_10) {
    node_barge_0_0_10.position.copy(endpoint_barge_0_0_10.start);
    node_barge_0_0_10.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_barge_0_0_10.position.set(1.03405828364356, 0.0803758146689097, 1.62);
    node_barge_0_0_10.rotation.set(-0.0, 0.0, -0.0);
  }
  node_barge_0_0_10.userData.sculptComponent = {"id": "barge_0_0", "name": "Barge tile on gable edge", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "roof_0", "attachment": null, "dimensions": {"width": 0.42, "height": 0.2, "depth": 0.22, "units": "m", "confidence": 0.8}, "transform": {"position": [1.03405828364356, 0.0803758146689097, 1.62], "rotation": [-0.0, 0.0, -0.0], "scale": [0.42, 0.2, 0.22]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "barge_0_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "roof"}}, "material": "roof", "materialLayers": ["roof"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.01, "normalPattern": "glazed tile with grout grooves", "displacementPattern": "", "occlusionPattern": "grout-line occlusion", "edgeWearPattern": "worn tile edges", "notes": "ceramic surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(217, 105, 62, 1.0)", "secondaryAlbedo": "rgba(185, 83, 46, 1.0)", "materialClass": "ceramic", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_barge_0_0_10.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "barge_0_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "roof"}};
  (nodes["roof_0"] ?? root).add(node_barge_0_0_10);
  nodes["barge_0_0"] = node_barge_0_0_10;
  const mesh_barge_0_0_10Geometry = endpoint_barge_0_0_10
    ? new THREE.CylinderGeometry(endpoint_barge_0_0_10.endRadius, endpoint_barge_0_0_10.baseRadius, endpoint_barge_0_0_10.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_barge_0_0_10) {
    mesh_barge_0_0_10Geometry.scale(0.42, 0.2, 0.22);
  }
  const mesh_barge_0_0_10 = new THREE.Mesh(
    mesh_barge_0_0_10Geometry,
    materialMap["roof"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_barge_0_0_10.name = "Barge tile on gable edge";
  if (endpoint_barge_0_0_10) {
    mesh_barge_0_0_10.position.copy(endpoint_barge_0_0_10.midpoint);
    mesh_barge_0_0_10.quaternion.copy(endpoint_barge_0_0_10.quaternion);
  }
  mesh_barge_0_0_10.castShadow = options.castShadow ?? true;
  mesh_barge_0_0_10.receiveShadow = options.receiveShadow ?? true;
  mesh_barge_0_0_10.userData.sculptComponent = {"id": "barge_0_0", "name": "Barge tile on gable edge", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "roof_0", "attachment": null, "dimensions": {"width": 0.42, "height": 0.2, "depth": 0.22, "units": "m", "confidence": 0.8}, "transform": {"position": [1.03405828364356, 0.0803758146689097, 1.62], "rotation": [-0.0, 0.0, -0.0], "scale": [0.42, 0.2, 0.22]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "barge_0_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "roof"}}, "material": "roof", "materialLayers": ["roof"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.01, "normalPattern": "glazed tile with grout grooves", "displacementPattern": "", "occlusionPattern": "grout-line occlusion", "edgeWearPattern": "worn tile edges", "notes": "ceramic surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(217, 105, 62, 1.0)", "secondaryAlbedo": "rgba(185, 83, 46, 1.0)", "materialClass": "ceramic", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_barge_0_0_10.add(mesh_barge_0_0_10);
  meshes["barge_0_0"] = mesh_barge_0_0_10;
  colliders["barge_0_0"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["barge_0_0"] ??= [];
  destructionGroups["barge_0_0"].push(node_barge_0_0_10);

  const endpoint_barge_0_1_11 = makeAttachmentEndpoint(null);
  const node_barge_0_1_11 = new THREE.Group();
  node_barge_0_1_11.name = "Barge tile on gable edge__pivot";
  node_barge_0_1_11.scale.set(1, 1, 1);
  if (endpoint_barge_0_1_11) {
    node_barge_0_1_11.position.copy(endpoint_barge_0_1_11.start);
    node_barge_0_1_11.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_barge_0_1_11.position.set(0.6364899490588349, 0.07590648685772344, 1.62);
    node_barge_0_1_11.rotation.set(-0.0, 0.0, -0.0);
  }
  node_barge_0_1_11.userData.sculptComponent = {"id": "barge_0_1", "name": "Barge tile on gable edge", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "roof_0", "attachment": null, "dimensions": {"width": 0.42, "height": 0.2, "depth": 0.22, "units": "m", "confidence": 0.8}, "transform": {"position": [0.6364899490588349, 0.07590648685772344, 1.62], "rotation": [-0.0, 0.0, -0.0], "scale": [0.42, 0.2, 0.22]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "barge_0_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "roof"}}, "material": "roof", "materialLayers": ["roof"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.01, "normalPattern": "glazed tile with grout grooves", "displacementPattern": "", "occlusionPattern": "grout-line occlusion", "edgeWearPattern": "worn tile edges", "notes": "ceramic surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(217, 105, 62, 1.0)", "secondaryAlbedo": "rgba(185, 83, 46, 1.0)", "materialClass": "ceramic", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_barge_0_1_11.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "barge_0_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "roof"}};
  (nodes["roof_0"] ?? root).add(node_barge_0_1_11);
  nodes["barge_0_1"] = node_barge_0_1_11;
  const mesh_barge_0_1_11Geometry = endpoint_barge_0_1_11
    ? new THREE.CylinderGeometry(endpoint_barge_0_1_11.endRadius, endpoint_barge_0_1_11.baseRadius, endpoint_barge_0_1_11.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_barge_0_1_11) {
    mesh_barge_0_1_11Geometry.scale(0.42, 0.2, 0.22);
  }
  const mesh_barge_0_1_11 = new THREE.Mesh(
    mesh_barge_0_1_11Geometry,
    materialMap["roof"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_barge_0_1_11.name = "Barge tile on gable edge";
  if (endpoint_barge_0_1_11) {
    mesh_barge_0_1_11.position.copy(endpoint_barge_0_1_11.midpoint);
    mesh_barge_0_1_11.quaternion.copy(endpoint_barge_0_1_11.quaternion);
  }
  mesh_barge_0_1_11.castShadow = options.castShadow ?? true;
  mesh_barge_0_1_11.receiveShadow = options.receiveShadow ?? true;
  mesh_barge_0_1_11.userData.sculptComponent = {"id": "barge_0_1", "name": "Barge tile on gable edge", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "roof_0", "attachment": null, "dimensions": {"width": 0.42, "height": 0.2, "depth": 0.22, "units": "m", "confidence": 0.8}, "transform": {"position": [0.6364899490588349, 0.07590648685772344, 1.62], "rotation": [-0.0, 0.0, -0.0], "scale": [0.42, 0.2, 0.22]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "barge_0_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "roof"}}, "material": "roof", "materialLayers": ["roof"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.01, "normalPattern": "glazed tile with grout grooves", "displacementPattern": "", "occlusionPattern": "grout-line occlusion", "edgeWearPattern": "worn tile edges", "notes": "ceramic surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(217, 105, 62, 1.0)", "secondaryAlbedo": "rgba(185, 83, 46, 1.0)", "materialClass": "ceramic", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_barge_0_1_11.add(mesh_barge_0_1_11);
  meshes["barge_0_1"] = mesh_barge_0_1_11;
  colliders["barge_0_1"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["barge_0_1"] ??= [];
  destructionGroups["barge_0_1"].push(node_barge_0_1_11);

  const endpoint_barge_0_2_12 = makeAttachmentEndpoint(null);
  const node_barge_0_2_12 = new THREE.Group();
  node_barge_0_2_12.name = "Barge tile on gable edge__pivot";
  node_barge_0_2_12.scale.set(1, 1, 1);
  if (endpoint_barge_0_2_12) {
    node_barge_0_2_12.position.copy(endpoint_barge_0_2_12.start);
    node_barge_0_2_12.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_barge_0_2_12.position.set(0.23892161447411026, 0.07143715904653766, 1.62);
    node_barge_0_2_12.rotation.set(-0.0, 0.0, -0.0);
  }
  node_barge_0_2_12.userData.sculptComponent = {"id": "barge_0_2", "name": "Barge tile on gable edge", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "roof_0", "attachment": null, "dimensions": {"width": 0.42, "height": 0.2, "depth": 0.22, "units": "m", "confidence": 0.8}, "transform": {"position": [0.23892161447411026, 0.07143715904653766, 1.62], "rotation": [-0.0, 0.0, -0.0], "scale": [0.42, 0.2, 0.22]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "barge_0_2", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "roof"}}, "material": "roof", "materialLayers": ["roof"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.01, "normalPattern": "glazed tile with grout grooves", "displacementPattern": "", "occlusionPattern": "grout-line occlusion", "edgeWearPattern": "worn tile edges", "notes": "ceramic surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(217, 105, 62, 1.0)", "secondaryAlbedo": "rgba(185, 83, 46, 1.0)", "materialClass": "ceramic", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_barge_0_2_12.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "barge_0_2", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "roof"}};
  (nodes["roof_0"] ?? root).add(node_barge_0_2_12);
  nodes["barge_0_2"] = node_barge_0_2_12;
  const mesh_barge_0_2_12Geometry = endpoint_barge_0_2_12
    ? new THREE.CylinderGeometry(endpoint_barge_0_2_12.endRadius, endpoint_barge_0_2_12.baseRadius, endpoint_barge_0_2_12.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_barge_0_2_12) {
    mesh_barge_0_2_12Geometry.scale(0.42, 0.2, 0.22);
  }
  const mesh_barge_0_2_12 = new THREE.Mesh(
    mesh_barge_0_2_12Geometry,
    materialMap["roof"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_barge_0_2_12.name = "Barge tile on gable edge";
  if (endpoint_barge_0_2_12) {
    mesh_barge_0_2_12.position.copy(endpoint_barge_0_2_12.midpoint);
    mesh_barge_0_2_12.quaternion.copy(endpoint_barge_0_2_12.quaternion);
  }
  mesh_barge_0_2_12.castShadow = options.castShadow ?? true;
  mesh_barge_0_2_12.receiveShadow = options.receiveShadow ?? true;
  mesh_barge_0_2_12.userData.sculptComponent = {"id": "barge_0_2", "name": "Barge tile on gable edge", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "roof_0", "attachment": null, "dimensions": {"width": 0.42, "height": 0.2, "depth": 0.22, "units": "m", "confidence": 0.8}, "transform": {"position": [0.23892161447411026, 0.07143715904653766, 1.62], "rotation": [-0.0, 0.0, -0.0], "scale": [0.42, 0.2, 0.22]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "barge_0_2", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "roof"}}, "material": "roof", "materialLayers": ["roof"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.01, "normalPattern": "glazed tile with grout grooves", "displacementPattern": "", "occlusionPattern": "grout-line occlusion", "edgeWearPattern": "worn tile edges", "notes": "ceramic surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(217, 105, 62, 1.0)", "secondaryAlbedo": "rgba(185, 83, 46, 1.0)", "materialClass": "ceramic", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_barge_0_2_12.add(mesh_barge_0_2_12);
  meshes["barge_0_2"] = mesh_barge_0_2_12;
  colliders["barge_0_2"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["barge_0_2"] ??= [];
  destructionGroups["barge_0_2"].push(node_barge_0_2_12);

  const endpoint_barge_0_3_13 = makeAttachmentEndpoint(null);
  const node_barge_0_3_13 = new THREE.Group();
  node_barge_0_3_13.name = "Barge tile on gable edge__pivot";
  node_barge_0_3_13.scale.set(1, 1, 1);
  if (endpoint_barge_0_3_13) {
    node_barge_0_3_13.position.copy(endpoint_barge_0_3_13.start);
    node_barge_0_3_13.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_barge_0_3_13.position.set(-0.1586467201106147, 0.06696783123535145, 1.62);
    node_barge_0_3_13.rotation.set(-0.0, 0.0, -0.0);
  }
  node_barge_0_3_13.userData.sculptComponent = {"id": "barge_0_3", "name": "Barge tile on gable edge", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "roof_0", "attachment": null, "dimensions": {"width": 0.42, "height": 0.2, "depth": 0.22, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.1586467201106147, 0.06696783123535145, 1.62], "rotation": [-0.0, 0.0, -0.0], "scale": [0.42, 0.2, 0.22]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "barge_0_3", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "roof"}}, "material": "roof", "materialLayers": ["roof"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.01, "normalPattern": "glazed tile with grout grooves", "displacementPattern": "", "occlusionPattern": "grout-line occlusion", "edgeWearPattern": "worn tile edges", "notes": "ceramic surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(217, 105, 62, 1.0)", "secondaryAlbedo": "rgba(185, 83, 46, 1.0)", "materialClass": "ceramic", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_barge_0_3_13.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "barge_0_3", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "roof"}};
  (nodes["roof_0"] ?? root).add(node_barge_0_3_13);
  nodes["barge_0_3"] = node_barge_0_3_13;
  const mesh_barge_0_3_13Geometry = endpoint_barge_0_3_13
    ? new THREE.CylinderGeometry(endpoint_barge_0_3_13.endRadius, endpoint_barge_0_3_13.baseRadius, endpoint_barge_0_3_13.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_barge_0_3_13) {
    mesh_barge_0_3_13Geometry.scale(0.42, 0.2, 0.22);
  }
  const mesh_barge_0_3_13 = new THREE.Mesh(
    mesh_barge_0_3_13Geometry,
    materialMap["roof"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_barge_0_3_13.name = "Barge tile on gable edge";
  if (endpoint_barge_0_3_13) {
    mesh_barge_0_3_13.position.copy(endpoint_barge_0_3_13.midpoint);
    mesh_barge_0_3_13.quaternion.copy(endpoint_barge_0_3_13.quaternion);
  }
  mesh_barge_0_3_13.castShadow = options.castShadow ?? true;
  mesh_barge_0_3_13.receiveShadow = options.receiveShadow ?? true;
  mesh_barge_0_3_13.userData.sculptComponent = {"id": "barge_0_3", "name": "Barge tile on gable edge", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "roof_0", "attachment": null, "dimensions": {"width": 0.42, "height": 0.2, "depth": 0.22, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.1586467201106147, 0.06696783123535145, 1.62], "rotation": [-0.0, 0.0, -0.0], "scale": [0.42, 0.2, 0.22]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "barge_0_3", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "roof"}}, "material": "roof", "materialLayers": ["roof"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.01, "normalPattern": "glazed tile with grout grooves", "displacementPattern": "", "occlusionPattern": "grout-line occlusion", "edgeWearPattern": "worn tile edges", "notes": "ceramic surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(217, 105, 62, 1.0)", "secondaryAlbedo": "rgba(185, 83, 46, 1.0)", "materialClass": "ceramic", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_barge_0_3_13.add(mesh_barge_0_3_13);
  meshes["barge_0_3"] = mesh_barge_0_3_13;
  colliders["barge_0_3"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["barge_0_3"] ??= [];
  destructionGroups["barge_0_3"].push(node_barge_0_3_13);

  const endpoint_barge_0_4_14 = makeAttachmentEndpoint(null);
  const node_barge_0_4_14 = new THREE.Group();
  node_barge_0_4_14.name = "Barge tile on gable edge__pivot";
  node_barge_0_4_14.scale.set(1, 1, 1);
  if (endpoint_barge_0_4_14) {
    node_barge_0_4_14.position.copy(endpoint_barge_0_4_14.start);
    node_barge_0_4_14.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_barge_0_4_14.position.set(-0.5562150546953393, 0.0624985034241656, 1.62);
    node_barge_0_4_14.rotation.set(-0.0, 0.0, -0.0);
  }
  node_barge_0_4_14.userData.sculptComponent = {"id": "barge_0_4", "name": "Barge tile on gable edge", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "roof_0", "attachment": null, "dimensions": {"width": 0.42, "height": 0.2, "depth": 0.22, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.5562150546953393, 0.0624985034241656, 1.62], "rotation": [-0.0, 0.0, -0.0], "scale": [0.42, 0.2, 0.22]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "barge_0_4", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "roof"}}, "material": "roof", "materialLayers": ["roof"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.01, "normalPattern": "glazed tile with grout grooves", "displacementPattern": "", "occlusionPattern": "grout-line occlusion", "edgeWearPattern": "worn tile edges", "notes": "ceramic surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(217, 105, 62, 1.0)", "secondaryAlbedo": "rgba(185, 83, 46, 1.0)", "materialClass": "ceramic", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_barge_0_4_14.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "barge_0_4", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "roof"}};
  (nodes["roof_0"] ?? root).add(node_barge_0_4_14);
  nodes["barge_0_4"] = node_barge_0_4_14;
  const mesh_barge_0_4_14Geometry = endpoint_barge_0_4_14
    ? new THREE.CylinderGeometry(endpoint_barge_0_4_14.endRadius, endpoint_barge_0_4_14.baseRadius, endpoint_barge_0_4_14.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_barge_0_4_14) {
    mesh_barge_0_4_14Geometry.scale(0.42, 0.2, 0.22);
  }
  const mesh_barge_0_4_14 = new THREE.Mesh(
    mesh_barge_0_4_14Geometry,
    materialMap["roof"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_barge_0_4_14.name = "Barge tile on gable edge";
  if (endpoint_barge_0_4_14) {
    mesh_barge_0_4_14.position.copy(endpoint_barge_0_4_14.midpoint);
    mesh_barge_0_4_14.quaternion.copy(endpoint_barge_0_4_14.quaternion);
  }
  mesh_barge_0_4_14.castShadow = options.castShadow ?? true;
  mesh_barge_0_4_14.receiveShadow = options.receiveShadow ?? true;
  mesh_barge_0_4_14.userData.sculptComponent = {"id": "barge_0_4", "name": "Barge tile on gable edge", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "roof_0", "attachment": null, "dimensions": {"width": 0.42, "height": 0.2, "depth": 0.22, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.5562150546953393, 0.0624985034241656, 1.62], "rotation": [-0.0, 0.0, -0.0], "scale": [0.42, 0.2, 0.22]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "barge_0_4", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "roof"}}, "material": "roof", "materialLayers": ["roof"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.01, "normalPattern": "glazed tile with grout grooves", "displacementPattern": "", "occlusionPattern": "grout-line occlusion", "edgeWearPattern": "worn tile edges", "notes": "ceramic surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(217, 105, 62, 1.0)", "secondaryAlbedo": "rgba(185, 83, 46, 1.0)", "materialClass": "ceramic", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_barge_0_4_14.add(mesh_barge_0_4_14);
  meshes["barge_0_4"] = mesh_barge_0_4_14;
  colliders["barge_0_4"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["barge_0_4"] ??= [];
  destructionGroups["barge_0_4"].push(node_barge_0_4_14);

  const endpoint_barge_0_5_15 = makeAttachmentEndpoint(null);
  const node_barge_0_5_15 = new THREE.Group();
  node_barge_0_5_15.name = "Barge tile on gable edge__pivot";
  node_barge_0_5_15.scale.set(1, 1, 1);
  if (endpoint_barge_0_5_15) {
    node_barge_0_5_15.position.copy(endpoint_barge_0_5_15.start);
    node_barge_0_5_15.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_barge_0_5_15.position.set(-0.9537833892800639, 0.05802917561297971, 1.62);
    node_barge_0_5_15.rotation.set(-0.0, 0.0, -0.0);
  }
  node_barge_0_5_15.userData.sculptComponent = {"id": "barge_0_5", "name": "Barge tile on gable edge", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "roof_0", "attachment": null, "dimensions": {"width": 0.42, "height": 0.2, "depth": 0.22, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.9537833892800639, 0.05802917561297971, 1.62], "rotation": [-0.0, 0.0, -0.0], "scale": [0.42, 0.2, 0.22]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "barge_0_5", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "roof"}}, "material": "roof", "materialLayers": ["roof"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.01, "normalPattern": "glazed tile with grout grooves", "displacementPattern": "", "occlusionPattern": "grout-line occlusion", "edgeWearPattern": "worn tile edges", "notes": "ceramic surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(217, 105, 62, 1.0)", "secondaryAlbedo": "rgba(185, 83, 46, 1.0)", "materialClass": "ceramic", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_barge_0_5_15.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "barge_0_5", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "roof"}};
  (nodes["roof_0"] ?? root).add(node_barge_0_5_15);
  nodes["barge_0_5"] = node_barge_0_5_15;
  const mesh_barge_0_5_15Geometry = endpoint_barge_0_5_15
    ? new THREE.CylinderGeometry(endpoint_barge_0_5_15.endRadius, endpoint_barge_0_5_15.baseRadius, endpoint_barge_0_5_15.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_barge_0_5_15) {
    mesh_barge_0_5_15Geometry.scale(0.42, 0.2, 0.22);
  }
  const mesh_barge_0_5_15 = new THREE.Mesh(
    mesh_barge_0_5_15Geometry,
    materialMap["roof"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_barge_0_5_15.name = "Barge tile on gable edge";
  if (endpoint_barge_0_5_15) {
    mesh_barge_0_5_15.position.copy(endpoint_barge_0_5_15.midpoint);
    mesh_barge_0_5_15.quaternion.copy(endpoint_barge_0_5_15.quaternion);
  }
  mesh_barge_0_5_15.castShadow = options.castShadow ?? true;
  mesh_barge_0_5_15.receiveShadow = options.receiveShadow ?? true;
  mesh_barge_0_5_15.userData.sculptComponent = {"id": "barge_0_5", "name": "Barge tile on gable edge", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "roof_0", "attachment": null, "dimensions": {"width": 0.42, "height": 0.2, "depth": 0.22, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.9537833892800639, 0.05802917561297971, 1.62], "rotation": [-0.0, 0.0, -0.0], "scale": [0.42, 0.2, 0.22]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "barge_0_5", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "roof"}}, "material": "roof", "materialLayers": ["roof"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.01, "normalPattern": "glazed tile with grout grooves", "displacementPattern": "", "occlusionPattern": "grout-line occlusion", "edgeWearPattern": "worn tile edges", "notes": "ceramic surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(217, 105, 62, 1.0)", "secondaryAlbedo": "rgba(185, 83, 46, 1.0)", "materialClass": "ceramic", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_barge_0_5_15.add(mesh_barge_0_5_15);
  meshes["barge_0_5"] = mesh_barge_0_5_15;
  colliders["barge_0_5"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["barge_0_5"] ??= [];
  destructionGroups["barge_0_5"].push(node_barge_0_5_15);

  const endpoint_roof_1_16 = makeAttachmentEndpoint(null);
  const node_roof_1_16 = new THREE.Group();
  node_roof_1_16.name = "Gable roof slope__pivot";
  node_roof_1_16.scale.set(1, 1, 1);
  if (endpoint_roof_1_16) {
    node_roof_1_16.position.copy(endpoint_roof_1_16.start);
    node_roof_1_16.rotation.set(-0.0, 0.0, -0.5255837935516102);
  } else {
    node_roof_1_16.position.set(1.025, 3.0749999999999997, -0.30000000000000004);
    node_roof_1_16.rotation.set(-0.0, 0.0, -0.5255837935516102);
  }
  node_roof_1_16.userData.sculptComponent = {"id": "roof_1", "name": "Gable roof slope", "level": "macro", "role": "body", "importance": 0.9, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab", "attachment": null, "dimensions": {"width": 2.369856746725422, "height": 0.1, "depth": 3.4, "units": "m", "confidence": 0.8}, "transform": {"position": [1.025, 3.0749999999999997, -0.30000000000000004], "rotation": [-0.0, 0.0, -0.5255837935516102], "scale": [2.369856746725422, 0.1, 3.4]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "roof_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "roof"}}, "material": "roof", "materialLayers": ["roof"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "tile-courses-1", "kind": "ridge", "description": "tile course ridges"}], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.01, "normalPattern": "glazed tile with grout grooves", "displacementPattern": "", "occlusionPattern": "grout-line occlusion", "edgeWearPattern": "worn tile edges", "notes": "ceramic surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(217, 105, 62, 1.0)", "secondaryAlbedo": "rgba(185, 83, 46, 1.0)", "materialClass": "ceramic", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_roof_1_16.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "roof_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "roof"}};
  (nodes["slab"] ?? root).add(node_roof_1_16);
  nodes["roof_1"] = node_roof_1_16;
  const mesh_roof_1_16Geometry = endpoint_roof_1_16
    ? new THREE.CylinderGeometry(endpoint_roof_1_16.endRadius, endpoint_roof_1_16.baseRadius, endpoint_roof_1_16.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_roof_1_16) {
    mesh_roof_1_16Geometry.scale(2.369856746725422, 0.1, 3.4);
  }
  const mesh_roof_1_16 = new THREE.Mesh(
    mesh_roof_1_16Geometry,
    materialMap["roof"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_roof_1_16.name = "Gable roof slope";
  if (endpoint_roof_1_16) {
    mesh_roof_1_16.position.copy(endpoint_roof_1_16.midpoint);
    mesh_roof_1_16.quaternion.copy(endpoint_roof_1_16.quaternion);
  }
  mesh_roof_1_16.castShadow = options.castShadow ?? true;
  mesh_roof_1_16.receiveShadow = options.receiveShadow ?? true;
  mesh_roof_1_16.userData.sculptComponent = {"id": "roof_1", "name": "Gable roof slope", "level": "macro", "role": "body", "importance": 0.9, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab", "attachment": null, "dimensions": {"width": 2.369856746725422, "height": 0.1, "depth": 3.4, "units": "m", "confidence": 0.8}, "transform": {"position": [1.025, 3.0749999999999997, -0.30000000000000004], "rotation": [-0.0, 0.0, -0.5255837935516102], "scale": [2.369856746725422, 0.1, 3.4]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "roof_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "roof"}}, "material": "roof", "materialLayers": ["roof"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "tile-courses-1", "kind": "ridge", "description": "tile course ridges"}], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.01, "normalPattern": "glazed tile with grout grooves", "displacementPattern": "", "occlusionPattern": "grout-line occlusion", "edgeWearPattern": "worn tile edges", "notes": "ceramic surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(217, 105, 62, 1.0)", "secondaryAlbedo": "rgba(185, 83, 46, 1.0)", "materialClass": "ceramic", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_roof_1_16.add(mesh_roof_1_16);
  meshes["roof_1"] = mesh_roof_1_16;
  colliders["roof_1"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["roof_1"] ??= [];
  destructionGroups["roof_1"].push(node_roof_1_16);

  const endpoint_gable_1_17 = makeAttachmentEndpoint(null);
  const node_gable_1_17 = new THREE.Group();
  node_gable_1_17.name = "Gable wall triangle half__pivot";
  node_gable_1_17.scale.set(1, 1, 1);
  if (endpoint_gable_1_17) {
    node_gable_1_17.position.copy(endpoint_gable_1_17.start);
    node_gable_1_17.rotation.set(-0.0, 0.0, -0.5255837935516102);
  } else {
    node_gable_1_17.position.set(0.9, 2.525, 1.0999999999999999);
    node_gable_1_17.rotation.set(-0.0, 0.0, -0.5255837935516102);
  }
  node_gable_1_17.userData.sculptComponent = {"id": "gable_1", "name": "Gable wall triangle half", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab", "attachment": null, "dimensions": {"width": 2.196452594526001, "height": 1.3, "depth": 0.2, "units": "m", "confidence": 0.8}, "transform": {"position": [0.9, 2.525, 1.0999999999999999], "rotation": [-0.0, 0.0, -0.5255837935516102], "scale": [2.196452594526001, 1.3, 0.2]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "gable_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wall"}}, "material": "wall", "materialLayers": ["wall"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(242, 235, 222, 1.0)", "secondaryAlbedo": "rgba(226, 216, 198, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_gable_1_17.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "gable_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wall"}};
  (nodes["slab"] ?? root).add(node_gable_1_17);
  nodes["gable_1"] = node_gable_1_17;
  const mesh_gable_1_17Geometry = endpoint_gable_1_17
    ? new THREE.CylinderGeometry(endpoint_gable_1_17.endRadius, endpoint_gable_1_17.baseRadius, endpoint_gable_1_17.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_gable_1_17) {
    mesh_gable_1_17Geometry.scale(2.196452594526001, 1.3, 0.2);
  }
  const mesh_gable_1_17 = new THREE.Mesh(
    mesh_gable_1_17Geometry,
    materialMap["wall"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_gable_1_17.name = "Gable wall triangle half";
  if (endpoint_gable_1_17) {
    mesh_gable_1_17.position.copy(endpoint_gable_1_17.midpoint);
    mesh_gable_1_17.quaternion.copy(endpoint_gable_1_17.quaternion);
  }
  mesh_gable_1_17.castShadow = options.castShadow ?? true;
  mesh_gable_1_17.receiveShadow = options.receiveShadow ?? true;
  mesh_gable_1_17.userData.sculptComponent = {"id": "gable_1", "name": "Gable wall triangle half", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab", "attachment": null, "dimensions": {"width": 2.196452594526001, "height": 1.3, "depth": 0.2, "units": "m", "confidence": 0.8}, "transform": {"position": [0.9, 2.525, 1.0999999999999999], "rotation": [-0.0, 0.0, -0.5255837935516102], "scale": [2.196452594526001, 1.3, 0.2]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "gable_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wall"}}, "material": "wall", "materialLayers": ["wall"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(242, 235, 222, 1.0)", "secondaryAlbedo": "rgba(226, 216, 198, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_gable_1_17.add(mesh_gable_1_17);
  meshes["gable_1"] = mesh_gable_1_17;
  colliders["gable_1"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["gable_1"] ??= [];
  destructionGroups["gable_1"].push(node_gable_1_17);

  const endpoint_barge_1_0_18 = makeAttachmentEndpoint(null);
  const node_barge_1_0_18 = new THREE.Group();
  node_barge_1_0_18.name = "Barge tile on gable edge__pivot";
  node_barge_1_0_18.scale.set(1, 1, 1);
  if (endpoint_barge_1_0_18) {
    node_barge_1_0_18.position.copy(endpoint_barge_1_0_18.start);
    node_barge_1_0_18.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_barge_1_0_18.position.set(-1.03405828364356, 0.0803758146689097, 1.62);
    node_barge_1_0_18.rotation.set(-0.0, 0.0, -0.0);
  }
  node_barge_1_0_18.userData.sculptComponent = {"id": "barge_1_0", "name": "Barge tile on gable edge", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "roof_1", "attachment": null, "dimensions": {"width": 0.42, "height": 0.2, "depth": 0.22, "units": "m", "confidence": 0.8}, "transform": {"position": [-1.03405828364356, 0.0803758146689097, 1.62], "rotation": [-0.0, 0.0, -0.0], "scale": [0.42, 0.2, 0.22]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "barge_1_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "roof"}}, "material": "roof", "materialLayers": ["roof"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.01, "normalPattern": "glazed tile with grout grooves", "displacementPattern": "", "occlusionPattern": "grout-line occlusion", "edgeWearPattern": "worn tile edges", "notes": "ceramic surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(217, 105, 62, 1.0)", "secondaryAlbedo": "rgba(185, 83, 46, 1.0)", "materialClass": "ceramic", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_barge_1_0_18.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "barge_1_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "roof"}};
  (nodes["roof_1"] ?? root).add(node_barge_1_0_18);
  nodes["barge_1_0"] = node_barge_1_0_18;
  const mesh_barge_1_0_18Geometry = endpoint_barge_1_0_18
    ? new THREE.CylinderGeometry(endpoint_barge_1_0_18.endRadius, endpoint_barge_1_0_18.baseRadius, endpoint_barge_1_0_18.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_barge_1_0_18) {
    mesh_barge_1_0_18Geometry.scale(0.42, 0.2, 0.22);
  }
  const mesh_barge_1_0_18 = new THREE.Mesh(
    mesh_barge_1_0_18Geometry,
    materialMap["roof"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_barge_1_0_18.name = "Barge tile on gable edge";
  if (endpoint_barge_1_0_18) {
    mesh_barge_1_0_18.position.copy(endpoint_barge_1_0_18.midpoint);
    mesh_barge_1_0_18.quaternion.copy(endpoint_barge_1_0_18.quaternion);
  }
  mesh_barge_1_0_18.castShadow = options.castShadow ?? true;
  mesh_barge_1_0_18.receiveShadow = options.receiveShadow ?? true;
  mesh_barge_1_0_18.userData.sculptComponent = {"id": "barge_1_0", "name": "Barge tile on gable edge", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "roof_1", "attachment": null, "dimensions": {"width": 0.42, "height": 0.2, "depth": 0.22, "units": "m", "confidence": 0.8}, "transform": {"position": [-1.03405828364356, 0.0803758146689097, 1.62], "rotation": [-0.0, 0.0, -0.0], "scale": [0.42, 0.2, 0.22]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "barge_1_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "roof"}}, "material": "roof", "materialLayers": ["roof"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.01, "normalPattern": "glazed tile with grout grooves", "displacementPattern": "", "occlusionPattern": "grout-line occlusion", "edgeWearPattern": "worn tile edges", "notes": "ceramic surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(217, 105, 62, 1.0)", "secondaryAlbedo": "rgba(185, 83, 46, 1.0)", "materialClass": "ceramic", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_barge_1_0_18.add(mesh_barge_1_0_18);
  meshes["barge_1_0"] = mesh_barge_1_0_18;
  colliders["barge_1_0"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["barge_1_0"] ??= [];
  destructionGroups["barge_1_0"].push(node_barge_1_0_18);

  const endpoint_barge_1_1_19 = makeAttachmentEndpoint(null);
  const node_barge_1_1_19 = new THREE.Group();
  node_barge_1_1_19.name = "Barge tile on gable edge__pivot";
  node_barge_1_1_19.scale.set(1, 1, 1);
  if (endpoint_barge_1_1_19) {
    node_barge_1_1_19.position.copy(endpoint_barge_1_1_19.start);
    node_barge_1_1_19.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_barge_1_1_19.position.set(-0.6364899490588349, 0.07590648685772344, 1.62);
    node_barge_1_1_19.rotation.set(-0.0, 0.0, -0.0);
  }
  node_barge_1_1_19.userData.sculptComponent = {"id": "barge_1_1", "name": "Barge tile on gable edge", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "roof_1", "attachment": null, "dimensions": {"width": 0.42, "height": 0.2, "depth": 0.22, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.6364899490588349, 0.07590648685772344, 1.62], "rotation": [-0.0, 0.0, -0.0], "scale": [0.42, 0.2, 0.22]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "barge_1_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "roof"}}, "material": "roof", "materialLayers": ["roof"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.01, "normalPattern": "glazed tile with grout grooves", "displacementPattern": "", "occlusionPattern": "grout-line occlusion", "edgeWearPattern": "worn tile edges", "notes": "ceramic surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(217, 105, 62, 1.0)", "secondaryAlbedo": "rgba(185, 83, 46, 1.0)", "materialClass": "ceramic", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_barge_1_1_19.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "barge_1_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "roof"}};
  (nodes["roof_1"] ?? root).add(node_barge_1_1_19);
  nodes["barge_1_1"] = node_barge_1_1_19;
  const mesh_barge_1_1_19Geometry = endpoint_barge_1_1_19
    ? new THREE.CylinderGeometry(endpoint_barge_1_1_19.endRadius, endpoint_barge_1_1_19.baseRadius, endpoint_barge_1_1_19.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_barge_1_1_19) {
    mesh_barge_1_1_19Geometry.scale(0.42, 0.2, 0.22);
  }
  const mesh_barge_1_1_19 = new THREE.Mesh(
    mesh_barge_1_1_19Geometry,
    materialMap["roof"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_barge_1_1_19.name = "Barge tile on gable edge";
  if (endpoint_barge_1_1_19) {
    mesh_barge_1_1_19.position.copy(endpoint_barge_1_1_19.midpoint);
    mesh_barge_1_1_19.quaternion.copy(endpoint_barge_1_1_19.quaternion);
  }
  mesh_barge_1_1_19.castShadow = options.castShadow ?? true;
  mesh_barge_1_1_19.receiveShadow = options.receiveShadow ?? true;
  mesh_barge_1_1_19.userData.sculptComponent = {"id": "barge_1_1", "name": "Barge tile on gable edge", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "roof_1", "attachment": null, "dimensions": {"width": 0.42, "height": 0.2, "depth": 0.22, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.6364899490588349, 0.07590648685772344, 1.62], "rotation": [-0.0, 0.0, -0.0], "scale": [0.42, 0.2, 0.22]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "barge_1_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "roof"}}, "material": "roof", "materialLayers": ["roof"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.01, "normalPattern": "glazed tile with grout grooves", "displacementPattern": "", "occlusionPattern": "grout-line occlusion", "edgeWearPattern": "worn tile edges", "notes": "ceramic surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(217, 105, 62, 1.0)", "secondaryAlbedo": "rgba(185, 83, 46, 1.0)", "materialClass": "ceramic", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_barge_1_1_19.add(mesh_barge_1_1_19);
  meshes["barge_1_1"] = mesh_barge_1_1_19;
  colliders["barge_1_1"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["barge_1_1"] ??= [];
  destructionGroups["barge_1_1"].push(node_barge_1_1_19);

  const endpoint_barge_1_2_20 = makeAttachmentEndpoint(null);
  const node_barge_1_2_20 = new THREE.Group();
  node_barge_1_2_20.name = "Barge tile on gable edge__pivot";
  node_barge_1_2_20.scale.set(1, 1, 1);
  if (endpoint_barge_1_2_20) {
    node_barge_1_2_20.position.copy(endpoint_barge_1_2_20.start);
    node_barge_1_2_20.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_barge_1_2_20.position.set(-0.23892161447411026, 0.07143715904653766, 1.62);
    node_barge_1_2_20.rotation.set(-0.0, 0.0, -0.0);
  }
  node_barge_1_2_20.userData.sculptComponent = {"id": "barge_1_2", "name": "Barge tile on gable edge", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "roof_1", "attachment": null, "dimensions": {"width": 0.42, "height": 0.2, "depth": 0.22, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.23892161447411026, 0.07143715904653766, 1.62], "rotation": [-0.0, 0.0, -0.0], "scale": [0.42, 0.2, 0.22]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "barge_1_2", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "roof"}}, "material": "roof", "materialLayers": ["roof"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.01, "normalPattern": "glazed tile with grout grooves", "displacementPattern": "", "occlusionPattern": "grout-line occlusion", "edgeWearPattern": "worn tile edges", "notes": "ceramic surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(217, 105, 62, 1.0)", "secondaryAlbedo": "rgba(185, 83, 46, 1.0)", "materialClass": "ceramic", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_barge_1_2_20.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "barge_1_2", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "roof"}};
  (nodes["roof_1"] ?? root).add(node_barge_1_2_20);
  nodes["barge_1_2"] = node_barge_1_2_20;
  const mesh_barge_1_2_20Geometry = endpoint_barge_1_2_20
    ? new THREE.CylinderGeometry(endpoint_barge_1_2_20.endRadius, endpoint_barge_1_2_20.baseRadius, endpoint_barge_1_2_20.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_barge_1_2_20) {
    mesh_barge_1_2_20Geometry.scale(0.42, 0.2, 0.22);
  }
  const mesh_barge_1_2_20 = new THREE.Mesh(
    mesh_barge_1_2_20Geometry,
    materialMap["roof"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_barge_1_2_20.name = "Barge tile on gable edge";
  if (endpoint_barge_1_2_20) {
    mesh_barge_1_2_20.position.copy(endpoint_barge_1_2_20.midpoint);
    mesh_barge_1_2_20.quaternion.copy(endpoint_barge_1_2_20.quaternion);
  }
  mesh_barge_1_2_20.castShadow = options.castShadow ?? true;
  mesh_barge_1_2_20.receiveShadow = options.receiveShadow ?? true;
  mesh_barge_1_2_20.userData.sculptComponent = {"id": "barge_1_2", "name": "Barge tile on gable edge", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "roof_1", "attachment": null, "dimensions": {"width": 0.42, "height": 0.2, "depth": 0.22, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.23892161447411026, 0.07143715904653766, 1.62], "rotation": [-0.0, 0.0, -0.0], "scale": [0.42, 0.2, 0.22]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "barge_1_2", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "roof"}}, "material": "roof", "materialLayers": ["roof"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.01, "normalPattern": "glazed tile with grout grooves", "displacementPattern": "", "occlusionPattern": "grout-line occlusion", "edgeWearPattern": "worn tile edges", "notes": "ceramic surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(217, 105, 62, 1.0)", "secondaryAlbedo": "rgba(185, 83, 46, 1.0)", "materialClass": "ceramic", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_barge_1_2_20.add(mesh_barge_1_2_20);
  meshes["barge_1_2"] = mesh_barge_1_2_20;
  colliders["barge_1_2"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["barge_1_2"] ??= [];
  destructionGroups["barge_1_2"].push(node_barge_1_2_20);

  const endpoint_barge_1_3_21 = makeAttachmentEndpoint(null);
  const node_barge_1_3_21 = new THREE.Group();
  node_barge_1_3_21.name = "Barge tile on gable edge__pivot";
  node_barge_1_3_21.scale.set(1, 1, 1);
  if (endpoint_barge_1_3_21) {
    node_barge_1_3_21.position.copy(endpoint_barge_1_3_21.start);
    node_barge_1_3_21.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_barge_1_3_21.position.set(0.1586467201106147, 0.06696783123535145, 1.62);
    node_barge_1_3_21.rotation.set(-0.0, 0.0, -0.0);
  }
  node_barge_1_3_21.userData.sculptComponent = {"id": "barge_1_3", "name": "Barge tile on gable edge", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "roof_1", "attachment": null, "dimensions": {"width": 0.42, "height": 0.2, "depth": 0.22, "units": "m", "confidence": 0.8}, "transform": {"position": [0.1586467201106147, 0.06696783123535145, 1.62], "rotation": [-0.0, 0.0, -0.0], "scale": [0.42, 0.2, 0.22]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "barge_1_3", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "roof"}}, "material": "roof", "materialLayers": ["roof"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.01, "normalPattern": "glazed tile with grout grooves", "displacementPattern": "", "occlusionPattern": "grout-line occlusion", "edgeWearPattern": "worn tile edges", "notes": "ceramic surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(217, 105, 62, 1.0)", "secondaryAlbedo": "rgba(185, 83, 46, 1.0)", "materialClass": "ceramic", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_barge_1_3_21.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "barge_1_3", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "roof"}};
  (nodes["roof_1"] ?? root).add(node_barge_1_3_21);
  nodes["barge_1_3"] = node_barge_1_3_21;
  const mesh_barge_1_3_21Geometry = endpoint_barge_1_3_21
    ? new THREE.CylinderGeometry(endpoint_barge_1_3_21.endRadius, endpoint_barge_1_3_21.baseRadius, endpoint_barge_1_3_21.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_barge_1_3_21) {
    mesh_barge_1_3_21Geometry.scale(0.42, 0.2, 0.22);
  }
  const mesh_barge_1_3_21 = new THREE.Mesh(
    mesh_barge_1_3_21Geometry,
    materialMap["roof"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_barge_1_3_21.name = "Barge tile on gable edge";
  if (endpoint_barge_1_3_21) {
    mesh_barge_1_3_21.position.copy(endpoint_barge_1_3_21.midpoint);
    mesh_barge_1_3_21.quaternion.copy(endpoint_barge_1_3_21.quaternion);
  }
  mesh_barge_1_3_21.castShadow = options.castShadow ?? true;
  mesh_barge_1_3_21.receiveShadow = options.receiveShadow ?? true;
  mesh_barge_1_3_21.userData.sculptComponent = {"id": "barge_1_3", "name": "Barge tile on gable edge", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "roof_1", "attachment": null, "dimensions": {"width": 0.42, "height": 0.2, "depth": 0.22, "units": "m", "confidence": 0.8}, "transform": {"position": [0.1586467201106147, 0.06696783123535145, 1.62], "rotation": [-0.0, 0.0, -0.0], "scale": [0.42, 0.2, 0.22]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "barge_1_3", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "roof"}}, "material": "roof", "materialLayers": ["roof"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.01, "normalPattern": "glazed tile with grout grooves", "displacementPattern": "", "occlusionPattern": "grout-line occlusion", "edgeWearPattern": "worn tile edges", "notes": "ceramic surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(217, 105, 62, 1.0)", "secondaryAlbedo": "rgba(185, 83, 46, 1.0)", "materialClass": "ceramic", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_barge_1_3_21.add(mesh_barge_1_3_21);
  meshes["barge_1_3"] = mesh_barge_1_3_21;
  colliders["barge_1_3"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["barge_1_3"] ??= [];
  destructionGroups["barge_1_3"].push(node_barge_1_3_21);

  const endpoint_barge_1_4_22 = makeAttachmentEndpoint(null);
  const node_barge_1_4_22 = new THREE.Group();
  node_barge_1_4_22.name = "Barge tile on gable edge__pivot";
  node_barge_1_4_22.scale.set(1, 1, 1);
  if (endpoint_barge_1_4_22) {
    node_barge_1_4_22.position.copy(endpoint_barge_1_4_22.start);
    node_barge_1_4_22.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_barge_1_4_22.position.set(0.5562150546953393, 0.0624985034241656, 1.62);
    node_barge_1_4_22.rotation.set(-0.0, 0.0, -0.0);
  }
  node_barge_1_4_22.userData.sculptComponent = {"id": "barge_1_4", "name": "Barge tile on gable edge", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "roof_1", "attachment": null, "dimensions": {"width": 0.42, "height": 0.2, "depth": 0.22, "units": "m", "confidence": 0.8}, "transform": {"position": [0.5562150546953393, 0.0624985034241656, 1.62], "rotation": [-0.0, 0.0, -0.0], "scale": [0.42, 0.2, 0.22]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "barge_1_4", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "roof"}}, "material": "roof", "materialLayers": ["roof"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.01, "normalPattern": "glazed tile with grout grooves", "displacementPattern": "", "occlusionPattern": "grout-line occlusion", "edgeWearPattern": "worn tile edges", "notes": "ceramic surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(217, 105, 62, 1.0)", "secondaryAlbedo": "rgba(185, 83, 46, 1.0)", "materialClass": "ceramic", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_barge_1_4_22.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "barge_1_4", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "roof"}};
  (nodes["roof_1"] ?? root).add(node_barge_1_4_22);
  nodes["barge_1_4"] = node_barge_1_4_22;
  const mesh_barge_1_4_22Geometry = endpoint_barge_1_4_22
    ? new THREE.CylinderGeometry(endpoint_barge_1_4_22.endRadius, endpoint_barge_1_4_22.baseRadius, endpoint_barge_1_4_22.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_barge_1_4_22) {
    mesh_barge_1_4_22Geometry.scale(0.42, 0.2, 0.22);
  }
  const mesh_barge_1_4_22 = new THREE.Mesh(
    mesh_barge_1_4_22Geometry,
    materialMap["roof"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_barge_1_4_22.name = "Barge tile on gable edge";
  if (endpoint_barge_1_4_22) {
    mesh_barge_1_4_22.position.copy(endpoint_barge_1_4_22.midpoint);
    mesh_barge_1_4_22.quaternion.copy(endpoint_barge_1_4_22.quaternion);
  }
  mesh_barge_1_4_22.castShadow = options.castShadow ?? true;
  mesh_barge_1_4_22.receiveShadow = options.receiveShadow ?? true;
  mesh_barge_1_4_22.userData.sculptComponent = {"id": "barge_1_4", "name": "Barge tile on gable edge", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "roof_1", "attachment": null, "dimensions": {"width": 0.42, "height": 0.2, "depth": 0.22, "units": "m", "confidence": 0.8}, "transform": {"position": [0.5562150546953393, 0.0624985034241656, 1.62], "rotation": [-0.0, 0.0, -0.0], "scale": [0.42, 0.2, 0.22]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "barge_1_4", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "roof"}}, "material": "roof", "materialLayers": ["roof"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.01, "normalPattern": "glazed tile with grout grooves", "displacementPattern": "", "occlusionPattern": "grout-line occlusion", "edgeWearPattern": "worn tile edges", "notes": "ceramic surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(217, 105, 62, 1.0)", "secondaryAlbedo": "rgba(185, 83, 46, 1.0)", "materialClass": "ceramic", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_barge_1_4_22.add(mesh_barge_1_4_22);
  meshes["barge_1_4"] = mesh_barge_1_4_22;
  colliders["barge_1_4"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["barge_1_4"] ??= [];
  destructionGroups["barge_1_4"].push(node_barge_1_4_22);

  const endpoint_barge_1_5_23 = makeAttachmentEndpoint(null);
  const node_barge_1_5_23 = new THREE.Group();
  node_barge_1_5_23.name = "Barge tile on gable edge__pivot";
  node_barge_1_5_23.scale.set(1, 1, 1);
  if (endpoint_barge_1_5_23) {
    node_barge_1_5_23.position.copy(endpoint_barge_1_5_23.start);
    node_barge_1_5_23.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_barge_1_5_23.position.set(0.9537833892800639, 0.05802917561297971, 1.62);
    node_barge_1_5_23.rotation.set(-0.0, 0.0, -0.0);
  }
  node_barge_1_5_23.userData.sculptComponent = {"id": "barge_1_5", "name": "Barge tile on gable edge", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "roof_1", "attachment": null, "dimensions": {"width": 0.42, "height": 0.2, "depth": 0.22, "units": "m", "confidence": 0.8}, "transform": {"position": [0.9537833892800639, 0.05802917561297971, 1.62], "rotation": [-0.0, 0.0, -0.0], "scale": [0.42, 0.2, 0.22]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "barge_1_5", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "roof"}}, "material": "roof", "materialLayers": ["roof"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.01, "normalPattern": "glazed tile with grout grooves", "displacementPattern": "", "occlusionPattern": "grout-line occlusion", "edgeWearPattern": "worn tile edges", "notes": "ceramic surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(217, 105, 62, 1.0)", "secondaryAlbedo": "rgba(185, 83, 46, 1.0)", "materialClass": "ceramic", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_barge_1_5_23.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "barge_1_5", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "roof"}};
  (nodes["roof_1"] ?? root).add(node_barge_1_5_23);
  nodes["barge_1_5"] = node_barge_1_5_23;
  const mesh_barge_1_5_23Geometry = endpoint_barge_1_5_23
    ? new THREE.CylinderGeometry(endpoint_barge_1_5_23.endRadius, endpoint_barge_1_5_23.baseRadius, endpoint_barge_1_5_23.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_barge_1_5_23) {
    mesh_barge_1_5_23Geometry.scale(0.42, 0.2, 0.22);
  }
  const mesh_barge_1_5_23 = new THREE.Mesh(
    mesh_barge_1_5_23Geometry,
    materialMap["roof"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_barge_1_5_23.name = "Barge tile on gable edge";
  if (endpoint_barge_1_5_23) {
    mesh_barge_1_5_23.position.copy(endpoint_barge_1_5_23.midpoint);
    mesh_barge_1_5_23.quaternion.copy(endpoint_barge_1_5_23.quaternion);
  }
  mesh_barge_1_5_23.castShadow = options.castShadow ?? true;
  mesh_barge_1_5_23.receiveShadow = options.receiveShadow ?? true;
  mesh_barge_1_5_23.userData.sculptComponent = {"id": "barge_1_5", "name": "Barge tile on gable edge", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "roof_1", "attachment": null, "dimensions": {"width": 0.42, "height": 0.2, "depth": 0.22, "units": "m", "confidence": 0.8}, "transform": {"position": [0.9537833892800639, 0.05802917561297971, 1.62], "rotation": [-0.0, 0.0, -0.0], "scale": [0.42, 0.2, 0.22]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "barge_1_5", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "roof"}}, "material": "roof", "materialLayers": ["roof"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.01, "normalPattern": "glazed tile with grout grooves", "displacementPattern": "", "occlusionPattern": "grout-line occlusion", "edgeWearPattern": "worn tile edges", "notes": "ceramic surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(217, 105, 62, 1.0)", "secondaryAlbedo": "rgba(185, 83, 46, 1.0)", "materialClass": "ceramic", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_barge_1_5_23.add(mesh_barge_1_5_23);
  meshes["barge_1_5"] = mesh_barge_1_5_23;
  colliders["barge_1_5"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["barge_1_5"] ??= [];
  destructionGroups["barge_1_5"].push(node_barge_1_5_23);

  const endpoint_gable_apex_24 = makeAttachmentEndpoint(null);
  const node_gable_apex_24 = new THREE.Group();
  node_gable_apex_24.name = "Gable apex infill__pivot";
  node_gable_apex_24.scale.set(1, 1, 1);
  if (endpoint_gable_apex_24) {
    node_gable_apex_24.position.copy(endpoint_gable_apex_24.start);
    node_gable_apex_24.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_gable_apex_24.position.set(0.0, 3.275, 1.0999999999999999);
    node_gable_apex_24.rotation.set(-0.0, 0.0, -0.0);
  }
  node_gable_apex_24.userData.sculptComponent = {"id": "gable_apex", "name": "Gable apex infill", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab", "attachment": null, "dimensions": {"width": 0.9, "height": 0.55, "depth": 0.2, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, 3.275, 1.0999999999999999], "rotation": [-0.0, 0.0, -0.0], "scale": [0.9, 0.55, 0.2]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "gable_apex", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wall"}}, "material": "wall", "materialLayers": ["wall"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(242, 235, 222, 1.0)", "secondaryAlbedo": "rgba(226, 216, 198, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_gable_apex_24.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "gable_apex", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wall"}};
  (nodes["slab"] ?? root).add(node_gable_apex_24);
  nodes["gable_apex"] = node_gable_apex_24;
  const mesh_gable_apex_24Geometry = endpoint_gable_apex_24
    ? new THREE.CylinderGeometry(endpoint_gable_apex_24.endRadius, endpoint_gable_apex_24.baseRadius, endpoint_gable_apex_24.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_gable_apex_24) {
    mesh_gable_apex_24Geometry.scale(0.9, 0.55, 0.2);
  }
  const mesh_gable_apex_24 = new THREE.Mesh(
    mesh_gable_apex_24Geometry,
    materialMap["wall"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_gable_apex_24.name = "Gable apex infill";
  if (endpoint_gable_apex_24) {
    mesh_gable_apex_24.position.copy(endpoint_gable_apex_24.midpoint);
    mesh_gable_apex_24.quaternion.copy(endpoint_gable_apex_24.quaternion);
  }
  mesh_gable_apex_24.castShadow = options.castShadow ?? true;
  mesh_gable_apex_24.receiveShadow = options.receiveShadow ?? true;
  mesh_gable_apex_24.userData.sculptComponent = {"id": "gable_apex", "name": "Gable apex infill", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab", "attachment": null, "dimensions": {"width": 0.9, "height": 0.55, "depth": 0.2, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, 3.275, 1.0999999999999999], "rotation": [-0.0, 0.0, -0.0], "scale": [0.9, 0.55, 0.2]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "gable_apex", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wall"}}, "material": "wall", "materialLayers": ["wall"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(242, 235, 222, 1.0)", "secondaryAlbedo": "rgba(226, 216, 198, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_gable_apex_24.add(mesh_gable_apex_24);
  meshes["gable_apex"] = mesh_gable_apex_24;
  colliders["gable_apex"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["gable_apex"] ??= [];
  destructionGroups["gable_apex"].push(node_gable_apex_24);

  const attachment_ridge_25 = {"parentId": "roof_0", "parentSocket": "roof_0-surface", "localStart": [1.1927050037541744, 0.013407983433558127, -1.7], "localEnd": [1.1927050037541744, 0.013407983433558276, 1.7], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.11, "endRadius": 0.11, "evidenceRefs": ["full-object"]};
  const endpoint_ridge_25 = makeAttachmentEndpoint(attachment_ridge_25);
  const node_ridge_25 = new THREE.Group();
  node_ridge_25.name = "Ridge cap__pivot";
  node_ridge_25.scale.set(1, 1, 1);
  if (endpoint_ridge_25) {
    node_ridge_25.position.copy(endpoint_ridge_25.start);
    node_ridge_25.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_ridge_25.position.set(1.1927050037541744, 0.013407983433558202, 0.0);
    node_ridge_25.rotation.set(0.0, 0.0, 0.0);
  }
  node_ridge_25.userData.sculptComponent = {"id": "ridge", "name": "Ridge cap", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "roof_0", "attachment": {"parentId": "roof_0", "parentSocket": "roof_0-surface", "localStart": [1.1927050037541744, 0.013407983433558127, -1.7], "localEnd": [1.1927050037541744, 0.013407983433558276, 1.7], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.11, "endRadius": 0.11, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.22, "height": 3.4, "depth": 0.22, "units": "m", "confidence": 0.8}, "transform": {"position": [1.1927050037541744, 0.013407983433558202, 0.0], "rotation": [0, 0, 0], "scale": [0.22, 3.4, 0.22]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "ridge", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "roof"}}, "material": "roof", "materialLayers": ["roof"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.01, "normalPattern": "glazed tile with grout grooves", "displacementPattern": "", "occlusionPattern": "grout-line occlusion", "edgeWearPattern": "worn tile edges", "notes": "ceramic surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(217, 105, 62, 1.0)", "secondaryAlbedo": "rgba(185, 83, 46, 1.0)", "materialClass": "ceramic", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_ridge_25.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "ridge", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "roof"}};
  (nodes["roof_0"] ?? root).add(node_ridge_25);
  nodes["ridge"] = node_ridge_25;
  const mesh_ridge_25Geometry = endpoint_ridge_25
    ? new THREE.CylinderGeometry(endpoint_ridge_25.endRadius, endpoint_ridge_25.baseRadius, endpoint_ridge_25.length, 16, 6)
    : new THREE.CylinderGeometry(0.5, 0.5, 1, 24, 8);
  if (!endpoint_ridge_25) {
    mesh_ridge_25Geometry.scale(0.22, 3.4, 0.22);
  }
  const mesh_ridge_25 = new THREE.Mesh(
    mesh_ridge_25Geometry,
    materialMap["roof"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_ridge_25.name = "Ridge cap";
  if (endpoint_ridge_25) {
    mesh_ridge_25.position.copy(endpoint_ridge_25.midpoint);
    mesh_ridge_25.quaternion.copy(endpoint_ridge_25.quaternion);
  }
  mesh_ridge_25.castShadow = options.castShadow ?? true;
  mesh_ridge_25.receiveShadow = options.receiveShadow ?? true;
  mesh_ridge_25.userData.sculptComponent = {"id": "ridge", "name": "Ridge cap", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "roof_0", "attachment": {"parentId": "roof_0", "parentSocket": "roof_0-surface", "localStart": [1.1927050037541744, 0.013407983433558127, -1.7], "localEnd": [1.1927050037541744, 0.013407983433558276, 1.7], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.11, "endRadius": 0.11, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.22, "height": 3.4, "depth": 0.22, "units": "m", "confidence": 0.8}, "transform": {"position": [1.1927050037541744, 0.013407983433558202, 0.0], "rotation": [0, 0, 0], "scale": [0.22, 3.4, 0.22]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "ridge", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "roof"}}, "material": "roof", "materialLayers": ["roof"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.01, "normalPattern": "glazed tile with grout grooves", "displacementPattern": "", "occlusionPattern": "grout-line occlusion", "edgeWearPattern": "worn tile edges", "notes": "ceramic surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(217, 105, 62, 1.0)", "secondaryAlbedo": "rgba(185, 83, 46, 1.0)", "materialClass": "ceramic", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_ridge_25.add(mesh_ridge_25);
  meshes["ridge"] = mesh_ridge_25;
  colliders["ridge"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["ridge"] ??= [];
  destructionGroups["ridge"].push(node_ridge_25);

  const endpoint_sign_rim_26 = makeAttachmentEndpoint(null);
  const node_sign_rim_26 = new THREE.Group();
  node_sign_rim_26.name = "Paw sign teal rim__pivot";
  node_sign_rim_26.scale.set(1, 1, 1);
  if (endpoint_sign_rim_26) {
    node_sign_rim_26.position.copy(endpoint_sign_rim_26.start);
    node_sign_rim_26.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_sign_rim_26.position.set(0.02, 0.6949999999999998, 0.14);
    node_sign_rim_26.rotation.set(-0.0, 0.0, -0.0);
  }
  node_sign_rim_26.userData.sculptComponent = {"id": "sign_rim", "name": "Paw sign teal rim", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "ellipsoid", "topologyClass": "continuous-sculpt", "topologyRationale": "rounded paw-shaped plaque", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "front_top", "attachment": null, "dimensions": {"width": 1.05, "height": 0.82, "depth": 0.08, "units": "m", "confidence": 0.8}, "transform": {"position": [0.02, 0.6949999999999998, 0.14], "rotation": [-0.0, 0.0, -0.0], "scale": [1.05, 0.82, 0.08]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "sign_rim", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "sign_rim"}}, "material": "sign_rim", "materialLayers": ["sign_rim"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(63, 140, 148, 1.0)", "secondaryAlbedo": "rgba(63, 140, 148, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}, "uvContract": {"status": "unwrapped", "strategy": "generated procedural coordinates", "materialId": "sign_rim"}, "materialRegions": [{"regionId": "sign_rim", "materialId": "sign_rim", "profileId": "wood.varnished", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/08-sign_rim.png", "bbox": {"x": 326, "y": 118, "width": 10, "height": 18}, "sourceWidth": 768, "sourceHeight": 512, "loaderWarnings": [], "coverage": 0.0005}}]};
  node_sign_rim_26.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "sign_rim", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "sign_rim"}};
  (nodes["front_top"] ?? root).add(node_sign_rim_26);
  nodes["sign_rim"] = node_sign_rim_26;
  const mesh_sign_rim_26Geometry = endpoint_sign_rim_26
    ? new THREE.CylinderGeometry(endpoint_sign_rim_26.endRadius, endpoint_sign_rim_26.baseRadius, endpoint_sign_rim_26.length, 16, 6)
    : new THREE.SphereGeometry(0.5, 32, 20);
  if (!endpoint_sign_rim_26) {
    mesh_sign_rim_26Geometry.scale(1.05, 0.82, 0.08);
  }
  const mesh_sign_rim_26 = new THREE.Mesh(
    mesh_sign_rim_26Geometry,
    materialMap["sign_rim"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_sign_rim_26.name = "Paw sign teal rim";
  if (endpoint_sign_rim_26) {
    mesh_sign_rim_26.position.copy(endpoint_sign_rim_26.midpoint);
    mesh_sign_rim_26.quaternion.copy(endpoint_sign_rim_26.quaternion);
  }
  mesh_sign_rim_26.castShadow = options.castShadow ?? true;
  mesh_sign_rim_26.receiveShadow = options.receiveShadow ?? true;
  mesh_sign_rim_26.userData.sculptComponent = {"id": "sign_rim", "name": "Paw sign teal rim", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "ellipsoid", "topologyClass": "continuous-sculpt", "topologyRationale": "rounded paw-shaped plaque", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "front_top", "attachment": null, "dimensions": {"width": 1.05, "height": 0.82, "depth": 0.08, "units": "m", "confidence": 0.8}, "transform": {"position": [0.02, 0.6949999999999998, 0.14], "rotation": [-0.0, 0.0, -0.0], "scale": [1.05, 0.82, 0.08]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "sign_rim", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "sign_rim"}}, "material": "sign_rim", "materialLayers": ["sign_rim"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(63, 140, 148, 1.0)", "secondaryAlbedo": "rgba(63, 140, 148, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}, "uvContract": {"status": "unwrapped", "strategy": "generated procedural coordinates", "materialId": "sign_rim"}, "materialRegions": [{"regionId": "sign_rim", "materialId": "sign_rim", "profileId": "wood.varnished", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/08-sign_rim.png", "bbox": {"x": 326, "y": 118, "width": 10, "height": 18}, "sourceWidth": 768, "sourceHeight": 512, "loaderWarnings": [], "coverage": 0.0005}}]};
  node_sign_rim_26.add(mesh_sign_rim_26);
  meshes["sign_rim"] = mesh_sign_rim_26;
  colliders["sign_rim"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["sign_rim"] ??= [];
  destructionGroups["sign_rim"].push(node_sign_rim_26);

  const endpoint_sign_27 = makeAttachmentEndpoint(null);
  const node_sign_27 = new THREE.Group();
  node_sign_27.name = "Paw sign cream face__pivot";
  node_sign_27.scale.set(1, 1, 1);
  if (endpoint_sign_27) {
    node_sign_27.position.copy(endpoint_sign_27.start);
    node_sign_27.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_sign_27.position.set(0.0, 0.0, 0.030000000000000006);
    node_sign_27.rotation.set(-0.0, 0.0, -0.0);
  }
  node_sign_27.userData.sculptComponent = {"id": "sign", "name": "Paw sign cream face", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "ellipsoid", "topologyClass": "continuous-sculpt", "topologyRationale": "rounded plaque face", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "sign_rim", "attachment": null, "dimensions": {"width": 0.92, "height": 0.7, "depth": 0.08, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, 0.0, 0.030000000000000006], "rotation": [-0.0, 0.0, -0.0], "scale": [0.92, 0.7, 0.08]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "sign", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "sign"}}, "material": "sign", "materialLayers": ["sign"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(246, 230, 194, 1.0)", "secondaryAlbedo": "rgba(246, 230, 194, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}, "uvContract": {"status": "unwrapped", "strategy": "generated procedural coordinates", "materialId": "sign"}, "materialRegions": [{"regionId": "sign", "materialId": "sign", "profileId": "wood.varnished", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/07-sign.png", "bbox": {"x": 340, "y": 85, "width": 15, "height": 20}, "sourceWidth": 768, "sourceHeight": 512, "loaderWarnings": [], "coverage": 0.0008}}]};
  node_sign_27.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "sign", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "sign"}};
  (nodes["sign_rim"] ?? root).add(node_sign_27);
  nodes["sign"] = node_sign_27;
  const mesh_sign_27Geometry = endpoint_sign_27
    ? new THREE.CylinderGeometry(endpoint_sign_27.endRadius, endpoint_sign_27.baseRadius, endpoint_sign_27.length, 16, 6)
    : new THREE.SphereGeometry(0.5, 32, 20);
  if (!endpoint_sign_27) {
    mesh_sign_27Geometry.scale(0.92, 0.7, 0.08);
  }
  const mesh_sign_27 = new THREE.Mesh(
    mesh_sign_27Geometry,
    materialMap["sign"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_sign_27.name = "Paw sign cream face";
  if (endpoint_sign_27) {
    mesh_sign_27.position.copy(endpoint_sign_27.midpoint);
    mesh_sign_27.quaternion.copy(endpoint_sign_27.quaternion);
  }
  mesh_sign_27.castShadow = options.castShadow ?? true;
  mesh_sign_27.receiveShadow = options.receiveShadow ?? true;
  mesh_sign_27.userData.sculptComponent = {"id": "sign", "name": "Paw sign cream face", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "ellipsoid", "topologyClass": "continuous-sculpt", "topologyRationale": "rounded plaque face", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "sign_rim", "attachment": null, "dimensions": {"width": 0.92, "height": 0.7, "depth": 0.08, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, 0.0, 0.030000000000000006], "rotation": [-0.0, 0.0, -0.0], "scale": [0.92, 0.7, 0.08]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "sign", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "sign"}}, "material": "sign", "materialLayers": ["sign"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(246, 230, 194, 1.0)", "secondaryAlbedo": "rgba(246, 230, 194, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}, "uvContract": {"status": "unwrapped", "strategy": "generated procedural coordinates", "materialId": "sign"}, "materialRegions": [{"regionId": "sign", "materialId": "sign", "profileId": "wood.varnished", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/07-sign.png", "bbox": {"x": 340, "y": 85, "width": 15, "height": 20}, "sourceWidth": 768, "sourceHeight": 512, "loaderWarnings": [], "coverage": 0.0008}}]};
  node_sign_27.add(mesh_sign_27);
  meshes["sign"] = mesh_sign_27;
  colliders["sign"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["sign"] ??= [];
  destructionGroups["sign"].push(node_sign_27);

  const endpoint_paw_pad_28 = makeAttachmentEndpoint(null);
  const node_paw_pad_28 = new THREE.Group();
  node_paw_pad_28.name = "Paw main pad__pivot";
  node_paw_pad_28.scale.set(1, 1, 1);
  if (endpoint_paw_pad_28) {
    node_paw_pad_28.position.copy(endpoint_paw_pad_28.start);
    node_paw_pad_28.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_paw_pad_28.position.set(0.0, -0.1200000000000001, 0.039999999999999994);
    node_paw_pad_28.rotation.set(-0.0, 0.0, -0.0);
  }
  node_paw_pad_28.userData.sculptComponent = {"id": "paw_pad", "name": "Paw main pad", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "ellipsoid", "topologyClass": "continuous-sculpt", "topologyRationale": "pad", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "sign", "attachment": null, "dimensions": {"width": 0.36, "height": 0.26, "depth": 0.05, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, -0.1200000000000001, 0.039999999999999994], "rotation": [-0.0, 0.0, -0.0], "scale": [0.36, 0.26, 0.05]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "paw_pad", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "paw"}}, "material": "paw", "materialLayers": ["paw"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.002, "normalPattern": "moulded plastic", "displacementPattern": "", "occlusionPattern": "contact shadow", "edgeWearPattern": "scuffs", "notes": "plastic surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(74, 63, 58, 1.0)", "secondaryAlbedo": "rgba(74, 63, 58, 1.0)", "materialClass": "plastic", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}, "uvContract": {"status": "unwrapped", "strategy": "generated procedural coordinates", "materialId": "paw"}, "materialRegions": [{"regionId": "paw", "materialId": "paw", "profileId": "plastic.matte", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/09-paw.png", "bbox": {"x": 370, "y": 125, "width": 25, "height": 14}, "sourceWidth": 768, "sourceHeight": 512, "loaderWarnings": [], "coverage": 0.0009}}]};
  node_paw_pad_28.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "paw_pad", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "paw"}};
  (nodes["sign"] ?? root).add(node_paw_pad_28);
  nodes["paw_pad"] = node_paw_pad_28;
  const mesh_paw_pad_28Geometry = endpoint_paw_pad_28
    ? new THREE.CylinderGeometry(endpoint_paw_pad_28.endRadius, endpoint_paw_pad_28.baseRadius, endpoint_paw_pad_28.length, 16, 6)
    : new THREE.SphereGeometry(0.5, 32, 20);
  if (!endpoint_paw_pad_28) {
    mesh_paw_pad_28Geometry.scale(0.36, 0.26, 0.05);
  }
  const mesh_paw_pad_28 = new THREE.Mesh(
    mesh_paw_pad_28Geometry,
    materialMap["paw"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_paw_pad_28.name = "Paw main pad";
  if (endpoint_paw_pad_28) {
    mesh_paw_pad_28.position.copy(endpoint_paw_pad_28.midpoint);
    mesh_paw_pad_28.quaternion.copy(endpoint_paw_pad_28.quaternion);
  }
  mesh_paw_pad_28.castShadow = options.castShadow ?? true;
  mesh_paw_pad_28.receiveShadow = options.receiveShadow ?? true;
  mesh_paw_pad_28.userData.sculptComponent = {"id": "paw_pad", "name": "Paw main pad", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "ellipsoid", "topologyClass": "continuous-sculpt", "topologyRationale": "pad", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "sign", "attachment": null, "dimensions": {"width": 0.36, "height": 0.26, "depth": 0.05, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, -0.1200000000000001, 0.039999999999999994], "rotation": [-0.0, 0.0, -0.0], "scale": [0.36, 0.26, 0.05]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "paw_pad", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "paw"}}, "material": "paw", "materialLayers": ["paw"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.002, "normalPattern": "moulded plastic", "displacementPattern": "", "occlusionPattern": "contact shadow", "edgeWearPattern": "scuffs", "notes": "plastic surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(74, 63, 58, 1.0)", "secondaryAlbedo": "rgba(74, 63, 58, 1.0)", "materialClass": "plastic", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}, "uvContract": {"status": "unwrapped", "strategy": "generated procedural coordinates", "materialId": "paw"}, "materialRegions": [{"regionId": "paw", "materialId": "paw", "profileId": "plastic.matte", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/09-paw.png", "bbox": {"x": 370, "y": 125, "width": 25, "height": 14}, "sourceWidth": 768, "sourceHeight": 512, "loaderWarnings": [], "coverage": 0.0009}}]};
  node_paw_pad_28.add(mesh_paw_pad_28);
  meshes["paw_pad"] = mesh_paw_pad_28;
  colliders["paw_pad"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["paw_pad"] ??= [];
  destructionGroups["paw_pad"].push(node_paw_pad_28);

  const endpoint_paw_toe_0_29 = makeAttachmentEndpoint(null);
  const node_paw_toe_0_29 = new THREE.Group();
  node_paw_toe_0_29.name = "Paw toe__pivot";
  node_paw_toe_0_29.scale.set(1, 1, 1);
  if (endpoint_paw_toe_0_29) {
    node_paw_toe_0_29.position.copy(endpoint_paw_toe_0_29.start);
    node_paw_toe_0_29.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_paw_toe_0_29.position.set(-0.25, 0.040000000000000036, 0.039999999999999994);
    node_paw_toe_0_29.rotation.set(-0.0, 0.0, -0.0);
  }
  node_paw_toe_0_29.userData.sculptComponent = {"id": "paw_toe_0", "name": "Paw toe", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "ellipsoid", "topologyClass": "continuous-sculpt", "topologyRationale": "toe pad", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "sign", "attachment": null, "dimensions": {"width": 0.12, "height": 0.15, "depth": 0.05, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.25, 0.040000000000000036, 0.039999999999999994], "rotation": [-0.0, 0.0, -0.0], "scale": [0.12, 0.15, 0.05]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "paw_toe_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "paw"}}, "material": "paw", "materialLayers": ["paw"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.002, "normalPattern": "moulded plastic", "displacementPattern": "", "occlusionPattern": "contact shadow", "edgeWearPattern": "scuffs", "notes": "plastic surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(74, 63, 58, 1.0)", "secondaryAlbedo": "rgba(74, 63, 58, 1.0)", "materialClass": "plastic", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_paw_toe_0_29.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "paw_toe_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "paw"}};
  (nodes["sign"] ?? root).add(node_paw_toe_0_29);
  nodes["paw_toe_0"] = node_paw_toe_0_29;
  const mesh_paw_toe_0_29Geometry = endpoint_paw_toe_0_29
    ? new THREE.CylinderGeometry(endpoint_paw_toe_0_29.endRadius, endpoint_paw_toe_0_29.baseRadius, endpoint_paw_toe_0_29.length, 16, 6)
    : new THREE.SphereGeometry(0.5, 32, 20);
  if (!endpoint_paw_toe_0_29) {
    mesh_paw_toe_0_29Geometry.scale(0.12, 0.15, 0.05);
  }
  const mesh_paw_toe_0_29 = new THREE.Mesh(
    mesh_paw_toe_0_29Geometry,
    materialMap["paw"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_paw_toe_0_29.name = "Paw toe";
  if (endpoint_paw_toe_0_29) {
    mesh_paw_toe_0_29.position.copy(endpoint_paw_toe_0_29.midpoint);
    mesh_paw_toe_0_29.quaternion.copy(endpoint_paw_toe_0_29.quaternion);
  }
  mesh_paw_toe_0_29.castShadow = options.castShadow ?? true;
  mesh_paw_toe_0_29.receiveShadow = options.receiveShadow ?? true;
  mesh_paw_toe_0_29.userData.sculptComponent = {"id": "paw_toe_0", "name": "Paw toe", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "ellipsoid", "topologyClass": "continuous-sculpt", "topologyRationale": "toe pad", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "sign", "attachment": null, "dimensions": {"width": 0.12, "height": 0.15, "depth": 0.05, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.25, 0.040000000000000036, 0.039999999999999994], "rotation": [-0.0, 0.0, -0.0], "scale": [0.12, 0.15, 0.05]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "paw_toe_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "paw"}}, "material": "paw", "materialLayers": ["paw"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.002, "normalPattern": "moulded plastic", "displacementPattern": "", "occlusionPattern": "contact shadow", "edgeWearPattern": "scuffs", "notes": "plastic surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(74, 63, 58, 1.0)", "secondaryAlbedo": "rgba(74, 63, 58, 1.0)", "materialClass": "plastic", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_paw_toe_0_29.add(mesh_paw_toe_0_29);
  meshes["paw_toe_0"] = mesh_paw_toe_0_29;
  colliders["paw_toe_0"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["paw_toe_0"] ??= [];
  destructionGroups["paw_toe_0"].push(node_paw_toe_0_29);

  const endpoint_paw_toe_1_30 = makeAttachmentEndpoint(null);
  const node_paw_toe_1_30 = new THREE.Group();
  node_paw_toe_1_30.name = "Paw toe__pivot";
  node_paw_toe_1_30.scale.set(1, 1, 1);
  if (endpoint_paw_toe_1_30) {
    node_paw_toe_1_30.position.copy(endpoint_paw_toe_1_30.start);
    node_paw_toe_1_30.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_paw_toe_1_30.position.set(-0.09, 0.16000000000000014, 0.039999999999999994);
    node_paw_toe_1_30.rotation.set(-0.0, 0.0, -0.0);
  }
  node_paw_toe_1_30.userData.sculptComponent = {"id": "paw_toe_1", "name": "Paw toe", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "ellipsoid", "topologyClass": "continuous-sculpt", "topologyRationale": "toe pad", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "sign", "attachment": null, "dimensions": {"width": 0.12, "height": 0.15, "depth": 0.05, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.09, 0.16000000000000014, 0.039999999999999994], "rotation": [-0.0, 0.0, -0.0], "scale": [0.12, 0.15, 0.05]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "paw_toe_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "paw"}}, "material": "paw", "materialLayers": ["paw"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.002, "normalPattern": "moulded plastic", "displacementPattern": "", "occlusionPattern": "contact shadow", "edgeWearPattern": "scuffs", "notes": "plastic surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(74, 63, 58, 1.0)", "secondaryAlbedo": "rgba(74, 63, 58, 1.0)", "materialClass": "plastic", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_paw_toe_1_30.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "paw_toe_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "paw"}};
  (nodes["sign"] ?? root).add(node_paw_toe_1_30);
  nodes["paw_toe_1"] = node_paw_toe_1_30;
  const mesh_paw_toe_1_30Geometry = endpoint_paw_toe_1_30
    ? new THREE.CylinderGeometry(endpoint_paw_toe_1_30.endRadius, endpoint_paw_toe_1_30.baseRadius, endpoint_paw_toe_1_30.length, 16, 6)
    : new THREE.SphereGeometry(0.5, 32, 20);
  if (!endpoint_paw_toe_1_30) {
    mesh_paw_toe_1_30Geometry.scale(0.12, 0.15, 0.05);
  }
  const mesh_paw_toe_1_30 = new THREE.Mesh(
    mesh_paw_toe_1_30Geometry,
    materialMap["paw"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_paw_toe_1_30.name = "Paw toe";
  if (endpoint_paw_toe_1_30) {
    mesh_paw_toe_1_30.position.copy(endpoint_paw_toe_1_30.midpoint);
    mesh_paw_toe_1_30.quaternion.copy(endpoint_paw_toe_1_30.quaternion);
  }
  mesh_paw_toe_1_30.castShadow = options.castShadow ?? true;
  mesh_paw_toe_1_30.receiveShadow = options.receiveShadow ?? true;
  mesh_paw_toe_1_30.userData.sculptComponent = {"id": "paw_toe_1", "name": "Paw toe", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "ellipsoid", "topologyClass": "continuous-sculpt", "topologyRationale": "toe pad", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "sign", "attachment": null, "dimensions": {"width": 0.12, "height": 0.15, "depth": 0.05, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.09, 0.16000000000000014, 0.039999999999999994], "rotation": [-0.0, 0.0, -0.0], "scale": [0.12, 0.15, 0.05]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "paw_toe_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "paw"}}, "material": "paw", "materialLayers": ["paw"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.002, "normalPattern": "moulded plastic", "displacementPattern": "", "occlusionPattern": "contact shadow", "edgeWearPattern": "scuffs", "notes": "plastic surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(74, 63, 58, 1.0)", "secondaryAlbedo": "rgba(74, 63, 58, 1.0)", "materialClass": "plastic", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_paw_toe_1_30.add(mesh_paw_toe_1_30);
  meshes["paw_toe_1"] = mesh_paw_toe_1_30;
  colliders["paw_toe_1"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["paw_toe_1"] ??= [];
  destructionGroups["paw_toe_1"].push(node_paw_toe_1_30);

  const endpoint_paw_toe_2_31 = makeAttachmentEndpoint(null);
  const node_paw_toe_2_31 = new THREE.Group();
  node_paw_toe_2_31.name = "Paw toe__pivot";
  node_paw_toe_2_31.scale.set(1, 1, 1);
  if (endpoint_paw_toe_2_31) {
    node_paw_toe_2_31.position.copy(endpoint_paw_toe_2_31.start);
    node_paw_toe_2_31.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_paw_toe_2_31.position.set(0.11999999999999998, 0.16000000000000014, 0.039999999999999994);
    node_paw_toe_2_31.rotation.set(-0.0, 0.0, -0.0);
  }
  node_paw_toe_2_31.userData.sculptComponent = {"id": "paw_toe_2", "name": "Paw toe", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "ellipsoid", "topologyClass": "continuous-sculpt", "topologyRationale": "toe pad", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "sign", "attachment": null, "dimensions": {"width": 0.12, "height": 0.15, "depth": 0.05, "units": "m", "confidence": 0.8}, "transform": {"position": [0.11999999999999998, 0.16000000000000014, 0.039999999999999994], "rotation": [-0.0, 0.0, -0.0], "scale": [0.12, 0.15, 0.05]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "paw_toe_2", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "paw"}}, "material": "paw", "materialLayers": ["paw"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.002, "normalPattern": "moulded plastic", "displacementPattern": "", "occlusionPattern": "contact shadow", "edgeWearPattern": "scuffs", "notes": "plastic surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(74, 63, 58, 1.0)", "secondaryAlbedo": "rgba(74, 63, 58, 1.0)", "materialClass": "plastic", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_paw_toe_2_31.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "paw_toe_2", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "paw"}};
  (nodes["sign"] ?? root).add(node_paw_toe_2_31);
  nodes["paw_toe_2"] = node_paw_toe_2_31;
  const mesh_paw_toe_2_31Geometry = endpoint_paw_toe_2_31
    ? new THREE.CylinderGeometry(endpoint_paw_toe_2_31.endRadius, endpoint_paw_toe_2_31.baseRadius, endpoint_paw_toe_2_31.length, 16, 6)
    : new THREE.SphereGeometry(0.5, 32, 20);
  if (!endpoint_paw_toe_2_31) {
    mesh_paw_toe_2_31Geometry.scale(0.12, 0.15, 0.05);
  }
  const mesh_paw_toe_2_31 = new THREE.Mesh(
    mesh_paw_toe_2_31Geometry,
    materialMap["paw"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_paw_toe_2_31.name = "Paw toe";
  if (endpoint_paw_toe_2_31) {
    mesh_paw_toe_2_31.position.copy(endpoint_paw_toe_2_31.midpoint);
    mesh_paw_toe_2_31.quaternion.copy(endpoint_paw_toe_2_31.quaternion);
  }
  mesh_paw_toe_2_31.castShadow = options.castShadow ?? true;
  mesh_paw_toe_2_31.receiveShadow = options.receiveShadow ?? true;
  mesh_paw_toe_2_31.userData.sculptComponent = {"id": "paw_toe_2", "name": "Paw toe", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "ellipsoid", "topologyClass": "continuous-sculpt", "topologyRationale": "toe pad", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "sign", "attachment": null, "dimensions": {"width": 0.12, "height": 0.15, "depth": 0.05, "units": "m", "confidence": 0.8}, "transform": {"position": [0.11999999999999998, 0.16000000000000014, 0.039999999999999994], "rotation": [-0.0, 0.0, -0.0], "scale": [0.12, 0.15, 0.05]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "paw_toe_2", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "paw"}}, "material": "paw", "materialLayers": ["paw"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.002, "normalPattern": "moulded plastic", "displacementPattern": "", "occlusionPattern": "contact shadow", "edgeWearPattern": "scuffs", "notes": "plastic surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(74, 63, 58, 1.0)", "secondaryAlbedo": "rgba(74, 63, 58, 1.0)", "materialClass": "plastic", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_paw_toe_2_31.add(mesh_paw_toe_2_31);
  meshes["paw_toe_2"] = mesh_paw_toe_2_31;
  colliders["paw_toe_2"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["paw_toe_2"] ??= [];
  destructionGroups["paw_toe_2"].push(node_paw_toe_2_31);

  const endpoint_paw_toe_3_32 = makeAttachmentEndpoint(null);
  const node_paw_toe_3_32 = new THREE.Group();
  node_paw_toe_3_32.name = "Paw toe__pivot";
  node_paw_toe_3_32.scale.set(1, 1, 1);
  if (endpoint_paw_toe_3_32) {
    node_paw_toe_3_32.position.copy(endpoint_paw_toe_3_32.start);
    node_paw_toe_3_32.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_paw_toe_3_32.position.set(0.28, 0.040000000000000036, 0.039999999999999994);
    node_paw_toe_3_32.rotation.set(-0.0, 0.0, -0.0);
  }
  node_paw_toe_3_32.userData.sculptComponent = {"id": "paw_toe_3", "name": "Paw toe", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "ellipsoid", "topologyClass": "continuous-sculpt", "topologyRationale": "toe pad", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "sign", "attachment": null, "dimensions": {"width": 0.12, "height": 0.15, "depth": 0.05, "units": "m", "confidence": 0.8}, "transform": {"position": [0.28, 0.040000000000000036, 0.039999999999999994], "rotation": [-0.0, 0.0, -0.0], "scale": [0.12, 0.15, 0.05]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "paw_toe_3", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "paw"}}, "material": "paw", "materialLayers": ["paw"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.002, "normalPattern": "moulded plastic", "displacementPattern": "", "occlusionPattern": "contact shadow", "edgeWearPattern": "scuffs", "notes": "plastic surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(74, 63, 58, 1.0)", "secondaryAlbedo": "rgba(74, 63, 58, 1.0)", "materialClass": "plastic", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_paw_toe_3_32.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "paw_toe_3", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "paw"}};
  (nodes["sign"] ?? root).add(node_paw_toe_3_32);
  nodes["paw_toe_3"] = node_paw_toe_3_32;
  const mesh_paw_toe_3_32Geometry = endpoint_paw_toe_3_32
    ? new THREE.CylinderGeometry(endpoint_paw_toe_3_32.endRadius, endpoint_paw_toe_3_32.baseRadius, endpoint_paw_toe_3_32.length, 16, 6)
    : new THREE.SphereGeometry(0.5, 32, 20);
  if (!endpoint_paw_toe_3_32) {
    mesh_paw_toe_3_32Geometry.scale(0.12, 0.15, 0.05);
  }
  const mesh_paw_toe_3_32 = new THREE.Mesh(
    mesh_paw_toe_3_32Geometry,
    materialMap["paw"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_paw_toe_3_32.name = "Paw toe";
  if (endpoint_paw_toe_3_32) {
    mesh_paw_toe_3_32.position.copy(endpoint_paw_toe_3_32.midpoint);
    mesh_paw_toe_3_32.quaternion.copy(endpoint_paw_toe_3_32.quaternion);
  }
  mesh_paw_toe_3_32.castShadow = options.castShadow ?? true;
  mesh_paw_toe_3_32.receiveShadow = options.receiveShadow ?? true;
  mesh_paw_toe_3_32.userData.sculptComponent = {"id": "paw_toe_3", "name": "Paw toe", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "ellipsoid", "topologyClass": "continuous-sculpt", "topologyRationale": "toe pad", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "sign", "attachment": null, "dimensions": {"width": 0.12, "height": 0.15, "depth": 0.05, "units": "m", "confidence": 0.8}, "transform": {"position": [0.28, 0.040000000000000036, 0.039999999999999994], "rotation": [-0.0, 0.0, -0.0], "scale": [0.12, 0.15, 0.05]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "paw_toe_3", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "paw"}}, "material": "paw", "materialLayers": ["paw"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.002, "normalPattern": "moulded plastic", "displacementPattern": "", "occlusionPattern": "contact shadow", "edgeWearPattern": "scuffs", "notes": "plastic surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(74, 63, 58, 1.0)", "secondaryAlbedo": "rgba(74, 63, 58, 1.0)", "materialClass": "plastic", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_paw_toe_3_32.add(mesh_paw_toe_3_32);
  meshes["paw_toe_3"] = mesh_paw_toe_3_32;
  colliders["paw_toe_3"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["paw_toe_3"] ??= [];
  destructionGroups["paw_toe_3"].push(node_paw_toe_3_32);

  const endpoint_awning_33 = makeAttachmentEndpoint(null);
  const node_awning_33 = new THREE.Group();
  node_awning_33.name = "Teal scalloped awning__pivot";
  node_awning_33.scale.set(1, 1, 1);
  if (endpoint_awning_33) {
    node_awning_33.position.copy(endpoint_awning_33.start);
    node_awning_33.rotation.set(0.5, 0.0, -0.0);
  } else {
    node_awning_33.position.set(0.0, 2.2049999999999996, 1.5);
    node_awning_33.rotation.set(0.5, 0.0, -0.0);
  }
  node_awning_33.userData.sculptComponent = {"id": "awning", "name": "Teal scalloped awning", "level": "macro", "role": "body", "importance": 0.9, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab", "attachment": null, "dimensions": {"width": 3.5, "height": 0.04, "depth": 0.75, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, 2.2049999999999996, 1.5], "rotation": [0.5, 0.0, -0.0], "scale": [3.5, 0.04, 0.75]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "awning", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "awning"}}, "material": "awning", "materialLayers": ["awning"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "awning-panels", "kind": "seam", "description": "8 canvas panels with seams"}], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.005, "normalPattern": "woven canvas weave", "displacementPattern": "", "occlusionPattern": "fold occlusion", "edgeWearPattern": "frayed hem", "notes": "fabric surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(79, 179, 173, 1.0)", "secondaryAlbedo": "rgba(63, 154, 149, 1.0)", "materialClass": "fabric", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}, "uvContract": {"status": "unwrapped", "strategy": "generated procedural coordinates", "materialId": "awning"}, "materialRegions": [{"regionId": "awning", "materialId": "awning", "profileId": "fabric.woven-matte", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/03-awning.png", "bbox": {"x": 260, "y": 175, "width": 120, "height": 30}, "sourceWidth": 768, "sourceHeight": 512, "loaderWarnings": [], "coverage": 0.0092}}]};
  node_awning_33.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "awning", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "awning"}};
  (nodes["slab"] ?? root).add(node_awning_33);
  nodes["awning"] = node_awning_33;
  const mesh_awning_33Geometry = endpoint_awning_33
    ? new THREE.CylinderGeometry(endpoint_awning_33.endRadius, endpoint_awning_33.baseRadius, endpoint_awning_33.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_awning_33) {
    mesh_awning_33Geometry.scale(3.5, 0.04, 0.75);
  }
  const mesh_awning_33 = new THREE.Mesh(
    mesh_awning_33Geometry,
    materialMap["awning"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_awning_33.name = "Teal scalloped awning";
  if (endpoint_awning_33) {
    mesh_awning_33.position.copy(endpoint_awning_33.midpoint);
    mesh_awning_33.quaternion.copy(endpoint_awning_33.quaternion);
  }
  mesh_awning_33.castShadow = options.castShadow ?? true;
  mesh_awning_33.receiveShadow = options.receiveShadow ?? true;
  mesh_awning_33.userData.sculptComponent = {"id": "awning", "name": "Teal scalloped awning", "level": "macro", "role": "body", "importance": 0.9, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab", "attachment": null, "dimensions": {"width": 3.5, "height": 0.04, "depth": 0.75, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, 2.2049999999999996, 1.5], "rotation": [0.5, 0.0, -0.0], "scale": [3.5, 0.04, 0.75]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "awning", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "awning"}}, "material": "awning", "materialLayers": ["awning"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "awning-panels", "kind": "seam", "description": "8 canvas panels with seams"}], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.005, "normalPattern": "woven canvas weave", "displacementPattern": "", "occlusionPattern": "fold occlusion", "edgeWearPattern": "frayed hem", "notes": "fabric surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(79, 179, 173, 1.0)", "secondaryAlbedo": "rgba(63, 154, 149, 1.0)", "materialClass": "fabric", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}, "uvContract": {"status": "unwrapped", "strategy": "generated procedural coordinates", "materialId": "awning"}, "materialRegions": [{"regionId": "awning", "materialId": "awning", "profileId": "fabric.woven-matte", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/03-awning.png", "bbox": {"x": 260, "y": 175, "width": 120, "height": 30}, "sourceWidth": 768, "sourceHeight": 512, "loaderWarnings": [], "coverage": 0.0092}}]};
  node_awning_33.add(mesh_awning_33);
  meshes["awning"] = mesh_awning_33;
  colliders["awning"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["awning"] ??= [];
  destructionGroups["awning"].push(node_awning_33);

  const endpoint_awn_scallop_0_34 = makeAttachmentEndpoint(null);
  const node_awn_scallop_0_34 = new THREE.Group();
  node_awn_scallop_0_34.name = "Awning scallop__pivot";
  node_awn_scallop_0_34.scale.set(1, 1, 1);
  if (endpoint_awn_scallop_0_34) {
    node_awn_scallop_0_34.position.copy(endpoint_awn_scallop_0_34.start);
    node_awn_scallop_0_34.rotation.set(-0.5, 0.0, -0.0);
  } else {
    node_awn_scallop_0_34.position.set(-1.58, -0.022100340024729354, 0.37671152752575976);
    node_awn_scallop_0_34.rotation.set(-0.5, 0.0, -0.0);
  }
  node_awn_scallop_0_34.userData.sculptComponent = {"id": "awn_scallop_0", "name": "Awning scallop", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "ellipsoid", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "awning", "attachment": null, "dimensions": {"width": 0.36, "height": 0.2, "depth": 0.03, "units": "m", "confidence": 0.8}, "transform": {"position": [-1.58, -0.022100340024729354, 0.37671152752575976], "rotation": [-0.5, 0.0, -0.0], "scale": [0.36, 0.2, 0.03]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "awn_scallop_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "awning"}}, "material": "awning", "materialLayers": ["awning"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.005, "normalPattern": "woven canvas weave", "displacementPattern": "", "occlusionPattern": "fold occlusion", "edgeWearPattern": "frayed hem", "notes": "fabric surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(79, 179, 173, 1.0)", "secondaryAlbedo": "rgba(63, 154, 149, 1.0)", "materialClass": "fabric", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_awn_scallop_0_34.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "awn_scallop_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "awning"}};
  (nodes["awning"] ?? root).add(node_awn_scallop_0_34);
  nodes["awn_scallop_0"] = node_awn_scallop_0_34;
  const mesh_awn_scallop_0_34Geometry = endpoint_awn_scallop_0_34
    ? new THREE.CylinderGeometry(endpoint_awn_scallop_0_34.endRadius, endpoint_awn_scallop_0_34.baseRadius, endpoint_awn_scallop_0_34.length, 16, 6)
    : new THREE.SphereGeometry(0.5, 32, 20);
  if (!endpoint_awn_scallop_0_34) {
    mesh_awn_scallop_0_34Geometry.scale(0.36, 0.2, 0.03);
  }
  const mesh_awn_scallop_0_34 = new THREE.Mesh(
    mesh_awn_scallop_0_34Geometry,
    materialMap["awning"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_awn_scallop_0_34.name = "Awning scallop";
  if (endpoint_awn_scallop_0_34) {
    mesh_awn_scallop_0_34.position.copy(endpoint_awn_scallop_0_34.midpoint);
    mesh_awn_scallop_0_34.quaternion.copy(endpoint_awn_scallop_0_34.quaternion);
  }
  mesh_awn_scallop_0_34.castShadow = options.castShadow ?? true;
  mesh_awn_scallop_0_34.receiveShadow = options.receiveShadow ?? true;
  mesh_awn_scallop_0_34.userData.sculptComponent = {"id": "awn_scallop_0", "name": "Awning scallop", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "ellipsoid", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "awning", "attachment": null, "dimensions": {"width": 0.36, "height": 0.2, "depth": 0.03, "units": "m", "confidence": 0.8}, "transform": {"position": [-1.58, -0.022100340024729354, 0.37671152752575976], "rotation": [-0.5, 0.0, -0.0], "scale": [0.36, 0.2, 0.03]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "awn_scallop_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "awning"}}, "material": "awning", "materialLayers": ["awning"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.005, "normalPattern": "woven canvas weave", "displacementPattern": "", "occlusionPattern": "fold occlusion", "edgeWearPattern": "frayed hem", "notes": "fabric surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(79, 179, 173, 1.0)", "secondaryAlbedo": "rgba(63, 154, 149, 1.0)", "materialClass": "fabric", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_awn_scallop_0_34.add(mesh_awn_scallop_0_34);
  meshes["awn_scallop_0"] = mesh_awn_scallop_0_34;
  colliders["awn_scallop_0"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["awn_scallop_0"] ??= [];
  destructionGroups["awn_scallop_0"].push(node_awn_scallop_0_34);

  const endpoint_awn_scallop_1_35 = makeAttachmentEndpoint(null);
  const node_awn_scallop_1_35 = new THREE.Group();
  node_awn_scallop_1_35.name = "Awning scallop__pivot";
  node_awn_scallop_1_35.scale.set(1, 1, 1);
  if (endpoint_awn_scallop_1_35) {
    node_awn_scallop_1_35.position.copy(endpoint_awn_scallop_1_35.start);
    node_awn_scallop_1_35.rotation.set(-0.5, 0.0, -0.0);
  } else {
    node_awn_scallop_1_35.position.set(-1.229, -0.022100340024729354, 0.37671152752575976);
    node_awn_scallop_1_35.rotation.set(-0.5, 0.0, -0.0);
  }
  node_awn_scallop_1_35.userData.sculptComponent = {"id": "awn_scallop_1", "name": "Awning scallop", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "ellipsoid", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "awning", "attachment": null, "dimensions": {"width": 0.36, "height": 0.2, "depth": 0.03, "units": "m", "confidence": 0.8}, "transform": {"position": [-1.229, -0.022100340024729354, 0.37671152752575976], "rotation": [-0.5, 0.0, -0.0], "scale": [0.36, 0.2, 0.03]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "awn_scallop_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "awning"}}, "material": "awning", "materialLayers": ["awning"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.005, "normalPattern": "woven canvas weave", "displacementPattern": "", "occlusionPattern": "fold occlusion", "edgeWearPattern": "frayed hem", "notes": "fabric surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(79, 179, 173, 1.0)", "secondaryAlbedo": "rgba(63, 154, 149, 1.0)", "materialClass": "fabric", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_awn_scallop_1_35.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "awn_scallop_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "awning"}};
  (nodes["awning"] ?? root).add(node_awn_scallop_1_35);
  nodes["awn_scallop_1"] = node_awn_scallop_1_35;
  const mesh_awn_scallop_1_35Geometry = endpoint_awn_scallop_1_35
    ? new THREE.CylinderGeometry(endpoint_awn_scallop_1_35.endRadius, endpoint_awn_scallop_1_35.baseRadius, endpoint_awn_scallop_1_35.length, 16, 6)
    : new THREE.SphereGeometry(0.5, 32, 20);
  if (!endpoint_awn_scallop_1_35) {
    mesh_awn_scallop_1_35Geometry.scale(0.36, 0.2, 0.03);
  }
  const mesh_awn_scallop_1_35 = new THREE.Mesh(
    mesh_awn_scallop_1_35Geometry,
    materialMap["awning"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_awn_scallop_1_35.name = "Awning scallop";
  if (endpoint_awn_scallop_1_35) {
    mesh_awn_scallop_1_35.position.copy(endpoint_awn_scallop_1_35.midpoint);
    mesh_awn_scallop_1_35.quaternion.copy(endpoint_awn_scallop_1_35.quaternion);
  }
  mesh_awn_scallop_1_35.castShadow = options.castShadow ?? true;
  mesh_awn_scallop_1_35.receiveShadow = options.receiveShadow ?? true;
  mesh_awn_scallop_1_35.userData.sculptComponent = {"id": "awn_scallop_1", "name": "Awning scallop", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "ellipsoid", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "awning", "attachment": null, "dimensions": {"width": 0.36, "height": 0.2, "depth": 0.03, "units": "m", "confidence": 0.8}, "transform": {"position": [-1.229, -0.022100340024729354, 0.37671152752575976], "rotation": [-0.5, 0.0, -0.0], "scale": [0.36, 0.2, 0.03]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "awn_scallop_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "awning"}}, "material": "awning", "materialLayers": ["awning"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.005, "normalPattern": "woven canvas weave", "displacementPattern": "", "occlusionPattern": "fold occlusion", "edgeWearPattern": "frayed hem", "notes": "fabric surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(79, 179, 173, 1.0)", "secondaryAlbedo": "rgba(63, 154, 149, 1.0)", "materialClass": "fabric", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_awn_scallop_1_35.add(mesh_awn_scallop_1_35);
  meshes["awn_scallop_1"] = mesh_awn_scallop_1_35;
  colliders["awn_scallop_1"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["awn_scallop_1"] ??= [];
  destructionGroups["awn_scallop_1"].push(node_awn_scallop_1_35);

  const endpoint_awn_scallop_2_36 = makeAttachmentEndpoint(null);
  const node_awn_scallop_2_36 = new THREE.Group();
  node_awn_scallop_2_36.name = "Awning scallop__pivot";
  node_awn_scallop_2_36.scale.set(1, 1, 1);
  if (endpoint_awn_scallop_2_36) {
    node_awn_scallop_2_36.position.copy(endpoint_awn_scallop_2_36.start);
    node_awn_scallop_2_36.rotation.set(-0.5, 0.0, -0.0);
  } else {
    node_awn_scallop_2_36.position.set(-0.8780000000000001, -0.022100340024729354, 0.37671152752575976);
    node_awn_scallop_2_36.rotation.set(-0.5, 0.0, -0.0);
  }
  node_awn_scallop_2_36.userData.sculptComponent = {"id": "awn_scallop_2", "name": "Awning scallop", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "ellipsoid", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "awning", "attachment": null, "dimensions": {"width": 0.36, "height": 0.2, "depth": 0.03, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.8780000000000001, -0.022100340024729354, 0.37671152752575976], "rotation": [-0.5, 0.0, -0.0], "scale": [0.36, 0.2, 0.03]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "awn_scallop_2", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "awning"}}, "material": "awning", "materialLayers": ["awning"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.005, "normalPattern": "woven canvas weave", "displacementPattern": "", "occlusionPattern": "fold occlusion", "edgeWearPattern": "frayed hem", "notes": "fabric surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(79, 179, 173, 1.0)", "secondaryAlbedo": "rgba(63, 154, 149, 1.0)", "materialClass": "fabric", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_awn_scallop_2_36.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "awn_scallop_2", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "awning"}};
  (nodes["awning"] ?? root).add(node_awn_scallop_2_36);
  nodes["awn_scallop_2"] = node_awn_scallop_2_36;
  const mesh_awn_scallop_2_36Geometry = endpoint_awn_scallop_2_36
    ? new THREE.CylinderGeometry(endpoint_awn_scallop_2_36.endRadius, endpoint_awn_scallop_2_36.baseRadius, endpoint_awn_scallop_2_36.length, 16, 6)
    : new THREE.SphereGeometry(0.5, 32, 20);
  if (!endpoint_awn_scallop_2_36) {
    mesh_awn_scallop_2_36Geometry.scale(0.36, 0.2, 0.03);
  }
  const mesh_awn_scallop_2_36 = new THREE.Mesh(
    mesh_awn_scallop_2_36Geometry,
    materialMap["awning"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_awn_scallop_2_36.name = "Awning scallop";
  if (endpoint_awn_scallop_2_36) {
    mesh_awn_scallop_2_36.position.copy(endpoint_awn_scallop_2_36.midpoint);
    mesh_awn_scallop_2_36.quaternion.copy(endpoint_awn_scallop_2_36.quaternion);
  }
  mesh_awn_scallop_2_36.castShadow = options.castShadow ?? true;
  mesh_awn_scallop_2_36.receiveShadow = options.receiveShadow ?? true;
  mesh_awn_scallop_2_36.userData.sculptComponent = {"id": "awn_scallop_2", "name": "Awning scallop", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "ellipsoid", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "awning", "attachment": null, "dimensions": {"width": 0.36, "height": 0.2, "depth": 0.03, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.8780000000000001, -0.022100340024729354, 0.37671152752575976], "rotation": [-0.5, 0.0, -0.0], "scale": [0.36, 0.2, 0.03]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "awn_scallop_2", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "awning"}}, "material": "awning", "materialLayers": ["awning"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.005, "normalPattern": "woven canvas weave", "displacementPattern": "", "occlusionPattern": "fold occlusion", "edgeWearPattern": "frayed hem", "notes": "fabric surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(79, 179, 173, 1.0)", "secondaryAlbedo": "rgba(63, 154, 149, 1.0)", "materialClass": "fabric", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_awn_scallop_2_36.add(mesh_awn_scallop_2_36);
  meshes["awn_scallop_2"] = mesh_awn_scallop_2_36;
  colliders["awn_scallop_2"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["awn_scallop_2"] ??= [];
  destructionGroups["awn_scallop_2"].push(node_awn_scallop_2_36);

  const endpoint_awn_scallop_3_37 = makeAttachmentEndpoint(null);
  const node_awn_scallop_3_37 = new THREE.Group();
  node_awn_scallop_3_37.name = "Awning scallop__pivot";
  node_awn_scallop_3_37.scale.set(1, 1, 1);
  if (endpoint_awn_scallop_3_37) {
    node_awn_scallop_3_37.position.copy(endpoint_awn_scallop_3_37.start);
    node_awn_scallop_3_37.rotation.set(-0.5, 0.0, -0.0);
  } else {
    node_awn_scallop_3_37.position.set(-0.5270000000000001, -0.022100340024729354, 0.37671152752575976);
    node_awn_scallop_3_37.rotation.set(-0.5, 0.0, -0.0);
  }
  node_awn_scallop_3_37.userData.sculptComponent = {"id": "awn_scallop_3", "name": "Awning scallop", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "ellipsoid", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "awning", "attachment": null, "dimensions": {"width": 0.36, "height": 0.2, "depth": 0.03, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.5270000000000001, -0.022100340024729354, 0.37671152752575976], "rotation": [-0.5, 0.0, -0.0], "scale": [0.36, 0.2, 0.03]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "awn_scallop_3", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "awning"}}, "material": "awning", "materialLayers": ["awning"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.005, "normalPattern": "woven canvas weave", "displacementPattern": "", "occlusionPattern": "fold occlusion", "edgeWearPattern": "frayed hem", "notes": "fabric surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(79, 179, 173, 1.0)", "secondaryAlbedo": "rgba(63, 154, 149, 1.0)", "materialClass": "fabric", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_awn_scallop_3_37.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "awn_scallop_3", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "awning"}};
  (nodes["awning"] ?? root).add(node_awn_scallop_3_37);
  nodes["awn_scallop_3"] = node_awn_scallop_3_37;
  const mesh_awn_scallop_3_37Geometry = endpoint_awn_scallop_3_37
    ? new THREE.CylinderGeometry(endpoint_awn_scallop_3_37.endRadius, endpoint_awn_scallop_3_37.baseRadius, endpoint_awn_scallop_3_37.length, 16, 6)
    : new THREE.SphereGeometry(0.5, 32, 20);
  if (!endpoint_awn_scallop_3_37) {
    mesh_awn_scallop_3_37Geometry.scale(0.36, 0.2, 0.03);
  }
  const mesh_awn_scallop_3_37 = new THREE.Mesh(
    mesh_awn_scallop_3_37Geometry,
    materialMap["awning"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_awn_scallop_3_37.name = "Awning scallop";
  if (endpoint_awn_scallop_3_37) {
    mesh_awn_scallop_3_37.position.copy(endpoint_awn_scallop_3_37.midpoint);
    mesh_awn_scallop_3_37.quaternion.copy(endpoint_awn_scallop_3_37.quaternion);
  }
  mesh_awn_scallop_3_37.castShadow = options.castShadow ?? true;
  mesh_awn_scallop_3_37.receiveShadow = options.receiveShadow ?? true;
  mesh_awn_scallop_3_37.userData.sculptComponent = {"id": "awn_scallop_3", "name": "Awning scallop", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "ellipsoid", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "awning", "attachment": null, "dimensions": {"width": 0.36, "height": 0.2, "depth": 0.03, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.5270000000000001, -0.022100340024729354, 0.37671152752575976], "rotation": [-0.5, 0.0, -0.0], "scale": [0.36, 0.2, 0.03]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "awn_scallop_3", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "awning"}}, "material": "awning", "materialLayers": ["awning"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.005, "normalPattern": "woven canvas weave", "displacementPattern": "", "occlusionPattern": "fold occlusion", "edgeWearPattern": "frayed hem", "notes": "fabric surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(79, 179, 173, 1.0)", "secondaryAlbedo": "rgba(63, 154, 149, 1.0)", "materialClass": "fabric", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_awn_scallop_3_37.add(mesh_awn_scallop_3_37);
  meshes["awn_scallop_3"] = mesh_awn_scallop_3_37;
  colliders["awn_scallop_3"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["awn_scallop_3"] ??= [];
  destructionGroups["awn_scallop_3"].push(node_awn_scallop_3_37);

  const endpoint_awn_scallop_4_38 = makeAttachmentEndpoint(null);
  const node_awn_scallop_4_38 = new THREE.Group();
  node_awn_scallop_4_38.name = "Awning scallop__pivot";
  node_awn_scallop_4_38.scale.set(1, 1, 1);
  if (endpoint_awn_scallop_4_38) {
    node_awn_scallop_4_38.position.copy(endpoint_awn_scallop_4_38.start);
    node_awn_scallop_4_38.rotation.set(-0.5, 0.0, -0.0);
  } else {
    node_awn_scallop_4_38.position.set(-0.17600000000000016, -0.022100340024729354, 0.37671152752575976);
    node_awn_scallop_4_38.rotation.set(-0.5, 0.0, -0.0);
  }
  node_awn_scallop_4_38.userData.sculptComponent = {"id": "awn_scallop_4", "name": "Awning scallop", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "ellipsoid", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "awning", "attachment": null, "dimensions": {"width": 0.36, "height": 0.2, "depth": 0.03, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.17600000000000016, -0.022100340024729354, 0.37671152752575976], "rotation": [-0.5, 0.0, -0.0], "scale": [0.36, 0.2, 0.03]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "awn_scallop_4", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "awning"}}, "material": "awning", "materialLayers": ["awning"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.005, "normalPattern": "woven canvas weave", "displacementPattern": "", "occlusionPattern": "fold occlusion", "edgeWearPattern": "frayed hem", "notes": "fabric surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(79, 179, 173, 1.0)", "secondaryAlbedo": "rgba(63, 154, 149, 1.0)", "materialClass": "fabric", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_awn_scallop_4_38.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "awn_scallop_4", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "awning"}};
  (nodes["awning"] ?? root).add(node_awn_scallop_4_38);
  nodes["awn_scallop_4"] = node_awn_scallop_4_38;
  const mesh_awn_scallop_4_38Geometry = endpoint_awn_scallop_4_38
    ? new THREE.CylinderGeometry(endpoint_awn_scallop_4_38.endRadius, endpoint_awn_scallop_4_38.baseRadius, endpoint_awn_scallop_4_38.length, 16, 6)
    : new THREE.SphereGeometry(0.5, 32, 20);
  if (!endpoint_awn_scallop_4_38) {
    mesh_awn_scallop_4_38Geometry.scale(0.36, 0.2, 0.03);
  }
  const mesh_awn_scallop_4_38 = new THREE.Mesh(
    mesh_awn_scallop_4_38Geometry,
    materialMap["awning"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_awn_scallop_4_38.name = "Awning scallop";
  if (endpoint_awn_scallop_4_38) {
    mesh_awn_scallop_4_38.position.copy(endpoint_awn_scallop_4_38.midpoint);
    mesh_awn_scallop_4_38.quaternion.copy(endpoint_awn_scallop_4_38.quaternion);
  }
  mesh_awn_scallop_4_38.castShadow = options.castShadow ?? true;
  mesh_awn_scallop_4_38.receiveShadow = options.receiveShadow ?? true;
  mesh_awn_scallop_4_38.userData.sculptComponent = {"id": "awn_scallop_4", "name": "Awning scallop", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "ellipsoid", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "awning", "attachment": null, "dimensions": {"width": 0.36, "height": 0.2, "depth": 0.03, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.17600000000000016, -0.022100340024729354, 0.37671152752575976], "rotation": [-0.5, 0.0, -0.0], "scale": [0.36, 0.2, 0.03]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "awn_scallop_4", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "awning"}}, "material": "awning", "materialLayers": ["awning"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.005, "normalPattern": "woven canvas weave", "displacementPattern": "", "occlusionPattern": "fold occlusion", "edgeWearPattern": "frayed hem", "notes": "fabric surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(79, 179, 173, 1.0)", "secondaryAlbedo": "rgba(63, 154, 149, 1.0)", "materialClass": "fabric", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_awn_scallop_4_38.add(mesh_awn_scallop_4_38);
  meshes["awn_scallop_4"] = mesh_awn_scallop_4_38;
  colliders["awn_scallop_4"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["awn_scallop_4"] ??= [];
  destructionGroups["awn_scallop_4"].push(node_awn_scallop_4_38);

  const endpoint_awn_scallop_5_39 = makeAttachmentEndpoint(null);
  const node_awn_scallop_5_39 = new THREE.Group();
  node_awn_scallop_5_39.name = "Awning scallop__pivot";
  node_awn_scallop_5_39.scale.set(1, 1, 1);
  if (endpoint_awn_scallop_5_39) {
    node_awn_scallop_5_39.position.copy(endpoint_awn_scallop_5_39.start);
    node_awn_scallop_5_39.rotation.set(-0.5, 0.0, -0.0);
  } else {
    node_awn_scallop_5_39.position.set(0.17499999999999982, -0.022100340024729354, 0.37671152752575976);
    node_awn_scallop_5_39.rotation.set(-0.5, 0.0, -0.0);
  }
  node_awn_scallop_5_39.userData.sculptComponent = {"id": "awn_scallop_5", "name": "Awning scallop", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "ellipsoid", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "awning", "attachment": null, "dimensions": {"width": 0.36, "height": 0.2, "depth": 0.03, "units": "m", "confidence": 0.8}, "transform": {"position": [0.17499999999999982, -0.022100340024729354, 0.37671152752575976], "rotation": [-0.5, 0.0, -0.0], "scale": [0.36, 0.2, 0.03]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "awn_scallop_5", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "awning"}}, "material": "awning", "materialLayers": ["awning"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.005, "normalPattern": "woven canvas weave", "displacementPattern": "", "occlusionPattern": "fold occlusion", "edgeWearPattern": "frayed hem", "notes": "fabric surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(79, 179, 173, 1.0)", "secondaryAlbedo": "rgba(63, 154, 149, 1.0)", "materialClass": "fabric", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_awn_scallop_5_39.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "awn_scallop_5", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "awning"}};
  (nodes["awning"] ?? root).add(node_awn_scallop_5_39);
  nodes["awn_scallop_5"] = node_awn_scallop_5_39;
  const mesh_awn_scallop_5_39Geometry = endpoint_awn_scallop_5_39
    ? new THREE.CylinderGeometry(endpoint_awn_scallop_5_39.endRadius, endpoint_awn_scallop_5_39.baseRadius, endpoint_awn_scallop_5_39.length, 16, 6)
    : new THREE.SphereGeometry(0.5, 32, 20);
  if (!endpoint_awn_scallop_5_39) {
    mesh_awn_scallop_5_39Geometry.scale(0.36, 0.2, 0.03);
  }
  const mesh_awn_scallop_5_39 = new THREE.Mesh(
    mesh_awn_scallop_5_39Geometry,
    materialMap["awning"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_awn_scallop_5_39.name = "Awning scallop";
  if (endpoint_awn_scallop_5_39) {
    mesh_awn_scallop_5_39.position.copy(endpoint_awn_scallop_5_39.midpoint);
    mesh_awn_scallop_5_39.quaternion.copy(endpoint_awn_scallop_5_39.quaternion);
  }
  mesh_awn_scallop_5_39.castShadow = options.castShadow ?? true;
  mesh_awn_scallop_5_39.receiveShadow = options.receiveShadow ?? true;
  mesh_awn_scallop_5_39.userData.sculptComponent = {"id": "awn_scallop_5", "name": "Awning scallop", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "ellipsoid", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "awning", "attachment": null, "dimensions": {"width": 0.36, "height": 0.2, "depth": 0.03, "units": "m", "confidence": 0.8}, "transform": {"position": [0.17499999999999982, -0.022100340024729354, 0.37671152752575976], "rotation": [-0.5, 0.0, -0.0], "scale": [0.36, 0.2, 0.03]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "awn_scallop_5", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "awning"}}, "material": "awning", "materialLayers": ["awning"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.005, "normalPattern": "woven canvas weave", "displacementPattern": "", "occlusionPattern": "fold occlusion", "edgeWearPattern": "frayed hem", "notes": "fabric surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(79, 179, 173, 1.0)", "secondaryAlbedo": "rgba(63, 154, 149, 1.0)", "materialClass": "fabric", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_awn_scallop_5_39.add(mesh_awn_scallop_5_39);
  meshes["awn_scallop_5"] = mesh_awn_scallop_5_39;
  colliders["awn_scallop_5"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["awn_scallop_5"] ??= [];
  destructionGroups["awn_scallop_5"].push(node_awn_scallop_5_39);

  const endpoint_awn_scallop_6_40 = makeAttachmentEndpoint(null);
  const node_awn_scallop_6_40 = new THREE.Group();
  node_awn_scallop_6_40.name = "Awning scallop__pivot";
  node_awn_scallop_6_40.scale.set(1, 1, 1);
  if (endpoint_awn_scallop_6_40) {
    node_awn_scallop_6_40.position.copy(endpoint_awn_scallop_6_40.start);
    node_awn_scallop_6_40.rotation.set(-0.5, 0.0, -0.0);
  } else {
    node_awn_scallop_6_40.position.set(0.5259999999999998, -0.022100340024729354, 0.37671152752575976);
    node_awn_scallop_6_40.rotation.set(-0.5, 0.0, -0.0);
  }
  node_awn_scallop_6_40.userData.sculptComponent = {"id": "awn_scallop_6", "name": "Awning scallop", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "ellipsoid", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "awning", "attachment": null, "dimensions": {"width": 0.36, "height": 0.2, "depth": 0.03, "units": "m", "confidence": 0.8}, "transform": {"position": [0.5259999999999998, -0.022100340024729354, 0.37671152752575976], "rotation": [-0.5, 0.0, -0.0], "scale": [0.36, 0.2, 0.03]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "awn_scallop_6", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "awning"}}, "material": "awning", "materialLayers": ["awning"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.005, "normalPattern": "woven canvas weave", "displacementPattern": "", "occlusionPattern": "fold occlusion", "edgeWearPattern": "frayed hem", "notes": "fabric surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(79, 179, 173, 1.0)", "secondaryAlbedo": "rgba(63, 154, 149, 1.0)", "materialClass": "fabric", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_awn_scallop_6_40.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "awn_scallop_6", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "awning"}};
  (nodes["awning"] ?? root).add(node_awn_scallop_6_40);
  nodes["awn_scallop_6"] = node_awn_scallop_6_40;
  const mesh_awn_scallop_6_40Geometry = endpoint_awn_scallop_6_40
    ? new THREE.CylinderGeometry(endpoint_awn_scallop_6_40.endRadius, endpoint_awn_scallop_6_40.baseRadius, endpoint_awn_scallop_6_40.length, 16, 6)
    : new THREE.SphereGeometry(0.5, 32, 20);
  if (!endpoint_awn_scallop_6_40) {
    mesh_awn_scallop_6_40Geometry.scale(0.36, 0.2, 0.03);
  }
  const mesh_awn_scallop_6_40 = new THREE.Mesh(
    mesh_awn_scallop_6_40Geometry,
    materialMap["awning"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_awn_scallop_6_40.name = "Awning scallop";
  if (endpoint_awn_scallop_6_40) {
    mesh_awn_scallop_6_40.position.copy(endpoint_awn_scallop_6_40.midpoint);
    mesh_awn_scallop_6_40.quaternion.copy(endpoint_awn_scallop_6_40.quaternion);
  }
  mesh_awn_scallop_6_40.castShadow = options.castShadow ?? true;
  mesh_awn_scallop_6_40.receiveShadow = options.receiveShadow ?? true;
  mesh_awn_scallop_6_40.userData.sculptComponent = {"id": "awn_scallop_6", "name": "Awning scallop", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "ellipsoid", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "awning", "attachment": null, "dimensions": {"width": 0.36, "height": 0.2, "depth": 0.03, "units": "m", "confidence": 0.8}, "transform": {"position": [0.5259999999999998, -0.022100340024729354, 0.37671152752575976], "rotation": [-0.5, 0.0, -0.0], "scale": [0.36, 0.2, 0.03]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "awn_scallop_6", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "awning"}}, "material": "awning", "materialLayers": ["awning"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.005, "normalPattern": "woven canvas weave", "displacementPattern": "", "occlusionPattern": "fold occlusion", "edgeWearPattern": "frayed hem", "notes": "fabric surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(79, 179, 173, 1.0)", "secondaryAlbedo": "rgba(63, 154, 149, 1.0)", "materialClass": "fabric", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_awn_scallop_6_40.add(mesh_awn_scallop_6_40);
  meshes["awn_scallop_6"] = mesh_awn_scallop_6_40;
  colliders["awn_scallop_6"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["awn_scallop_6"] ??= [];
  destructionGroups["awn_scallop_6"].push(node_awn_scallop_6_40);

  const endpoint_awn_scallop_7_41 = makeAttachmentEndpoint(null);
  const node_awn_scallop_7_41 = new THREE.Group();
  node_awn_scallop_7_41.name = "Awning scallop__pivot";
  node_awn_scallop_7_41.scale.set(1, 1, 1);
  if (endpoint_awn_scallop_7_41) {
    node_awn_scallop_7_41.position.copy(endpoint_awn_scallop_7_41.start);
    node_awn_scallop_7_41.rotation.set(-0.5, 0.0, -0.0);
  } else {
    node_awn_scallop_7_41.position.set(0.8769999999999998, -0.022100340024729354, 0.37671152752575976);
    node_awn_scallop_7_41.rotation.set(-0.5, 0.0, -0.0);
  }
  node_awn_scallop_7_41.userData.sculptComponent = {"id": "awn_scallop_7", "name": "Awning scallop", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "ellipsoid", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "awning", "attachment": null, "dimensions": {"width": 0.36, "height": 0.2, "depth": 0.03, "units": "m", "confidence": 0.8}, "transform": {"position": [0.8769999999999998, -0.022100340024729354, 0.37671152752575976], "rotation": [-0.5, 0.0, -0.0], "scale": [0.36, 0.2, 0.03]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "awn_scallop_7", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "awning"}}, "material": "awning", "materialLayers": ["awning"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.005, "normalPattern": "woven canvas weave", "displacementPattern": "", "occlusionPattern": "fold occlusion", "edgeWearPattern": "frayed hem", "notes": "fabric surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(79, 179, 173, 1.0)", "secondaryAlbedo": "rgba(63, 154, 149, 1.0)", "materialClass": "fabric", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_awn_scallop_7_41.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "awn_scallop_7", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "awning"}};
  (nodes["awning"] ?? root).add(node_awn_scallop_7_41);
  nodes["awn_scallop_7"] = node_awn_scallop_7_41;
  const mesh_awn_scallop_7_41Geometry = endpoint_awn_scallop_7_41
    ? new THREE.CylinderGeometry(endpoint_awn_scallop_7_41.endRadius, endpoint_awn_scallop_7_41.baseRadius, endpoint_awn_scallop_7_41.length, 16, 6)
    : new THREE.SphereGeometry(0.5, 32, 20);
  if (!endpoint_awn_scallop_7_41) {
    mesh_awn_scallop_7_41Geometry.scale(0.36, 0.2, 0.03);
  }
  const mesh_awn_scallop_7_41 = new THREE.Mesh(
    mesh_awn_scallop_7_41Geometry,
    materialMap["awning"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_awn_scallop_7_41.name = "Awning scallop";
  if (endpoint_awn_scallop_7_41) {
    mesh_awn_scallop_7_41.position.copy(endpoint_awn_scallop_7_41.midpoint);
    mesh_awn_scallop_7_41.quaternion.copy(endpoint_awn_scallop_7_41.quaternion);
  }
  mesh_awn_scallop_7_41.castShadow = options.castShadow ?? true;
  mesh_awn_scallop_7_41.receiveShadow = options.receiveShadow ?? true;
  mesh_awn_scallop_7_41.userData.sculptComponent = {"id": "awn_scallop_7", "name": "Awning scallop", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "ellipsoid", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "awning", "attachment": null, "dimensions": {"width": 0.36, "height": 0.2, "depth": 0.03, "units": "m", "confidence": 0.8}, "transform": {"position": [0.8769999999999998, -0.022100340024729354, 0.37671152752575976], "rotation": [-0.5, 0.0, -0.0], "scale": [0.36, 0.2, 0.03]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "awn_scallop_7", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "awning"}}, "material": "awning", "materialLayers": ["awning"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.005, "normalPattern": "woven canvas weave", "displacementPattern": "", "occlusionPattern": "fold occlusion", "edgeWearPattern": "frayed hem", "notes": "fabric surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(79, 179, 173, 1.0)", "secondaryAlbedo": "rgba(63, 154, 149, 1.0)", "materialClass": "fabric", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_awn_scallop_7_41.add(mesh_awn_scallop_7_41);
  meshes["awn_scallop_7"] = mesh_awn_scallop_7_41;
  colliders["awn_scallop_7"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["awn_scallop_7"] ??= [];
  destructionGroups["awn_scallop_7"].push(node_awn_scallop_7_41);

  const endpoint_awn_scallop_8_42 = makeAttachmentEndpoint(null);
  const node_awn_scallop_8_42 = new THREE.Group();
  node_awn_scallop_8_42.name = "Awning scallop__pivot";
  node_awn_scallop_8_42.scale.set(1, 1, 1);
  if (endpoint_awn_scallop_8_42) {
    node_awn_scallop_8_42.position.copy(endpoint_awn_scallop_8_42.start);
    node_awn_scallop_8_42.rotation.set(-0.5, 0.0, -0.0);
  } else {
    node_awn_scallop_8_42.position.set(1.2279999999999998, -0.022100340024729354, 0.37671152752575976);
    node_awn_scallop_8_42.rotation.set(-0.5, 0.0, -0.0);
  }
  node_awn_scallop_8_42.userData.sculptComponent = {"id": "awn_scallop_8", "name": "Awning scallop", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "ellipsoid", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "awning", "attachment": null, "dimensions": {"width": 0.36, "height": 0.2, "depth": 0.03, "units": "m", "confidence": 0.8}, "transform": {"position": [1.2279999999999998, -0.022100340024729354, 0.37671152752575976], "rotation": [-0.5, 0.0, -0.0], "scale": [0.36, 0.2, 0.03]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "awn_scallop_8", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "awning"}}, "material": "awning", "materialLayers": ["awning"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.005, "normalPattern": "woven canvas weave", "displacementPattern": "", "occlusionPattern": "fold occlusion", "edgeWearPattern": "frayed hem", "notes": "fabric surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(79, 179, 173, 1.0)", "secondaryAlbedo": "rgba(63, 154, 149, 1.0)", "materialClass": "fabric", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_awn_scallop_8_42.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "awn_scallop_8", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "awning"}};
  (nodes["awning"] ?? root).add(node_awn_scallop_8_42);
  nodes["awn_scallop_8"] = node_awn_scallop_8_42;
  const mesh_awn_scallop_8_42Geometry = endpoint_awn_scallop_8_42
    ? new THREE.CylinderGeometry(endpoint_awn_scallop_8_42.endRadius, endpoint_awn_scallop_8_42.baseRadius, endpoint_awn_scallop_8_42.length, 16, 6)
    : new THREE.SphereGeometry(0.5, 32, 20);
  if (!endpoint_awn_scallop_8_42) {
    mesh_awn_scallop_8_42Geometry.scale(0.36, 0.2, 0.03);
  }
  const mesh_awn_scallop_8_42 = new THREE.Mesh(
    mesh_awn_scallop_8_42Geometry,
    materialMap["awning"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_awn_scallop_8_42.name = "Awning scallop";
  if (endpoint_awn_scallop_8_42) {
    mesh_awn_scallop_8_42.position.copy(endpoint_awn_scallop_8_42.midpoint);
    mesh_awn_scallop_8_42.quaternion.copy(endpoint_awn_scallop_8_42.quaternion);
  }
  mesh_awn_scallop_8_42.castShadow = options.castShadow ?? true;
  mesh_awn_scallop_8_42.receiveShadow = options.receiveShadow ?? true;
  mesh_awn_scallop_8_42.userData.sculptComponent = {"id": "awn_scallop_8", "name": "Awning scallop", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "ellipsoid", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "awning", "attachment": null, "dimensions": {"width": 0.36, "height": 0.2, "depth": 0.03, "units": "m", "confidence": 0.8}, "transform": {"position": [1.2279999999999998, -0.022100340024729354, 0.37671152752575976], "rotation": [-0.5, 0.0, -0.0], "scale": [0.36, 0.2, 0.03]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "awn_scallop_8", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "awning"}}, "material": "awning", "materialLayers": ["awning"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.005, "normalPattern": "woven canvas weave", "displacementPattern": "", "occlusionPattern": "fold occlusion", "edgeWearPattern": "frayed hem", "notes": "fabric surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(79, 179, 173, 1.0)", "secondaryAlbedo": "rgba(63, 154, 149, 1.0)", "materialClass": "fabric", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_awn_scallop_8_42.add(mesh_awn_scallop_8_42);
  meshes["awn_scallop_8"] = mesh_awn_scallop_8_42;
  colliders["awn_scallop_8"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["awn_scallop_8"] ??= [];
  destructionGroups["awn_scallop_8"].push(node_awn_scallop_8_42);

  const endpoint_awn_scallop_9_43 = makeAttachmentEndpoint(null);
  const node_awn_scallop_9_43 = new THREE.Group();
  node_awn_scallop_9_43.name = "Awning scallop__pivot";
  node_awn_scallop_9_43.scale.set(1, 1, 1);
  if (endpoint_awn_scallop_9_43) {
    node_awn_scallop_9_43.position.copy(endpoint_awn_scallop_9_43.start);
    node_awn_scallop_9_43.rotation.set(-0.5, 0.0, -0.0);
  } else {
    node_awn_scallop_9_43.position.set(1.5789999999999997, -0.022100340024729354, 0.37671152752575976);
    node_awn_scallop_9_43.rotation.set(-0.5, 0.0, -0.0);
  }
  node_awn_scallop_9_43.userData.sculptComponent = {"id": "awn_scallop_9", "name": "Awning scallop", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "ellipsoid", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "awning", "attachment": null, "dimensions": {"width": 0.36, "height": 0.2, "depth": 0.03, "units": "m", "confidence": 0.8}, "transform": {"position": [1.5789999999999997, -0.022100340024729354, 0.37671152752575976], "rotation": [-0.5, 0.0, -0.0], "scale": [0.36, 0.2, 0.03]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "awn_scallop_9", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "awning"}}, "material": "awning", "materialLayers": ["awning"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.005, "normalPattern": "woven canvas weave", "displacementPattern": "", "occlusionPattern": "fold occlusion", "edgeWearPattern": "frayed hem", "notes": "fabric surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(79, 179, 173, 1.0)", "secondaryAlbedo": "rgba(63, 154, 149, 1.0)", "materialClass": "fabric", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_awn_scallop_9_43.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "awn_scallop_9", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "awning"}};
  (nodes["awning"] ?? root).add(node_awn_scallop_9_43);
  nodes["awn_scallop_9"] = node_awn_scallop_9_43;
  const mesh_awn_scallop_9_43Geometry = endpoint_awn_scallop_9_43
    ? new THREE.CylinderGeometry(endpoint_awn_scallop_9_43.endRadius, endpoint_awn_scallop_9_43.baseRadius, endpoint_awn_scallop_9_43.length, 16, 6)
    : new THREE.SphereGeometry(0.5, 32, 20);
  if (!endpoint_awn_scallop_9_43) {
    mesh_awn_scallop_9_43Geometry.scale(0.36, 0.2, 0.03);
  }
  const mesh_awn_scallop_9_43 = new THREE.Mesh(
    mesh_awn_scallop_9_43Geometry,
    materialMap["awning"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_awn_scallop_9_43.name = "Awning scallop";
  if (endpoint_awn_scallop_9_43) {
    mesh_awn_scallop_9_43.position.copy(endpoint_awn_scallop_9_43.midpoint);
    mesh_awn_scallop_9_43.quaternion.copy(endpoint_awn_scallop_9_43.quaternion);
  }
  mesh_awn_scallop_9_43.castShadow = options.castShadow ?? true;
  mesh_awn_scallop_9_43.receiveShadow = options.receiveShadow ?? true;
  mesh_awn_scallop_9_43.userData.sculptComponent = {"id": "awn_scallop_9", "name": "Awning scallop", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "ellipsoid", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "awning", "attachment": null, "dimensions": {"width": 0.36, "height": 0.2, "depth": 0.03, "units": "m", "confidence": 0.8}, "transform": {"position": [1.5789999999999997, -0.022100340024729354, 0.37671152752575976], "rotation": [-0.5, 0.0, -0.0], "scale": [0.36, 0.2, 0.03]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "awn_scallop_9", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "awning"}}, "material": "awning", "materialLayers": ["awning"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.005, "normalPattern": "woven canvas weave", "displacementPattern": "", "occlusionPattern": "fold occlusion", "edgeWearPattern": "frayed hem", "notes": "fabric surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(79, 179, 173, 1.0)", "secondaryAlbedo": "rgba(63, 154, 149, 1.0)", "materialClass": "fabric", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_awn_scallop_9_43.add(mesh_awn_scallop_9_43);
  meshes["awn_scallop_9"] = mesh_awn_scallop_9_43;
  colliders["awn_scallop_9"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["awn_scallop_9"] ??= [];
  destructionGroups["awn_scallop_9"].push(node_awn_scallop_9_43);

  const endpoint_awn_bracket_0_44 = makeAttachmentEndpoint(null);
  const node_awn_bracket_0_44 = new THREE.Group();
  node_awn_bracket_0_44.name = "Wooden awning bracket__pivot";
  node_awn_bracket_0_44.scale.set(1, 1, 1);
  if (endpoint_awn_bracket_0_44) {
    node_awn_bracket_0_44.position.copy(endpoint_awn_bracket_0_44.start);
    node_awn_bracket_0_44.rotation.set(-1.2499999999999998, 0.0, -0.0);
  } else {
    node_awn_bracket_0_44.position.set(-1.62, -0.33112517359184046, 0.12391981041695235);
    node_awn_bracket_0_44.rotation.set(-1.2499999999999998, 0.0, -0.0);
  }
  node_awn_bracket_0_44.userData.sculptComponent = {"id": "awn_bracket_0", "name": "Wooden awning bracket", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "awning", "attachment": null, "dimensions": {"width": 0.06, "height": 0.06, "depth": 0.6, "units": "m", "confidence": 0.8}, "transform": {"position": [-1.62, -0.33112517359184046, 0.12391981041695235], "rotation": [-1.2499999999999998, 0.0, -0.0], "scale": [0.06, 0.06, 0.6]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "awn_bracket_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wood"}}, "material": "wood", "materialLayers": ["wood"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(182, 106, 50, 1.0)", "secondaryAlbedo": "rgba(154, 86, 38, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_awn_bracket_0_44.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "awn_bracket_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wood"}};
  (nodes["awning"] ?? root).add(node_awn_bracket_0_44);
  nodes["awn_bracket_0"] = node_awn_bracket_0_44;
  const mesh_awn_bracket_0_44Geometry = endpoint_awn_bracket_0_44
    ? new THREE.CylinderGeometry(endpoint_awn_bracket_0_44.endRadius, endpoint_awn_bracket_0_44.baseRadius, endpoint_awn_bracket_0_44.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_awn_bracket_0_44) {
    mesh_awn_bracket_0_44Geometry.scale(0.06, 0.06, 0.6);
  }
  const mesh_awn_bracket_0_44 = new THREE.Mesh(
    mesh_awn_bracket_0_44Geometry,
    materialMap["wood"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_awn_bracket_0_44.name = "Wooden awning bracket";
  if (endpoint_awn_bracket_0_44) {
    mesh_awn_bracket_0_44.position.copy(endpoint_awn_bracket_0_44.midpoint);
    mesh_awn_bracket_0_44.quaternion.copy(endpoint_awn_bracket_0_44.quaternion);
  }
  mesh_awn_bracket_0_44.castShadow = options.castShadow ?? true;
  mesh_awn_bracket_0_44.receiveShadow = options.receiveShadow ?? true;
  mesh_awn_bracket_0_44.userData.sculptComponent = {"id": "awn_bracket_0", "name": "Wooden awning bracket", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "awning", "attachment": null, "dimensions": {"width": 0.06, "height": 0.06, "depth": 0.6, "units": "m", "confidence": 0.8}, "transform": {"position": [-1.62, -0.33112517359184046, 0.12391981041695235], "rotation": [-1.2499999999999998, 0.0, -0.0], "scale": [0.06, 0.06, 0.6]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "awn_bracket_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wood"}}, "material": "wood", "materialLayers": ["wood"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(182, 106, 50, 1.0)", "secondaryAlbedo": "rgba(154, 86, 38, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_awn_bracket_0_44.add(mesh_awn_bracket_0_44);
  meshes["awn_bracket_0"] = mesh_awn_bracket_0_44;
  colliders["awn_bracket_0"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["awn_bracket_0"] ??= [];
  destructionGroups["awn_bracket_0"].push(node_awn_bracket_0_44);

  const endpoint_awn_bracket_1_45 = makeAttachmentEndpoint(null);
  const node_awn_bracket_1_45 = new THREE.Group();
  node_awn_bracket_1_45.name = "Wooden awning bracket__pivot";
  node_awn_bracket_1_45.scale.set(1, 1, 1);
  if (endpoint_awn_bracket_1_45) {
    node_awn_bracket_1_45.position.copy(endpoint_awn_bracket_1_45.start);
    node_awn_bracket_1_45.rotation.set(-1.2499999999999998, 0.0, -0.0);
  } else {
    node_awn_bracket_1_45.position.set(1.62, -0.33112517359184046, 0.12391981041695235);
    node_awn_bracket_1_45.rotation.set(-1.2499999999999998, 0.0, -0.0);
  }
  node_awn_bracket_1_45.userData.sculptComponent = {"id": "awn_bracket_1", "name": "Wooden awning bracket", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "awning", "attachment": null, "dimensions": {"width": 0.06, "height": 0.06, "depth": 0.6, "units": "m", "confidence": 0.8}, "transform": {"position": [1.62, -0.33112517359184046, 0.12391981041695235], "rotation": [-1.2499999999999998, 0.0, -0.0], "scale": [0.06, 0.06, 0.6]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "awn_bracket_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wood"}}, "material": "wood", "materialLayers": ["wood"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(182, 106, 50, 1.0)", "secondaryAlbedo": "rgba(154, 86, 38, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_awn_bracket_1_45.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "awn_bracket_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wood"}};
  (nodes["awning"] ?? root).add(node_awn_bracket_1_45);
  nodes["awn_bracket_1"] = node_awn_bracket_1_45;
  const mesh_awn_bracket_1_45Geometry = endpoint_awn_bracket_1_45
    ? new THREE.CylinderGeometry(endpoint_awn_bracket_1_45.endRadius, endpoint_awn_bracket_1_45.baseRadius, endpoint_awn_bracket_1_45.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_awn_bracket_1_45) {
    mesh_awn_bracket_1_45Geometry.scale(0.06, 0.06, 0.6);
  }
  const mesh_awn_bracket_1_45 = new THREE.Mesh(
    mesh_awn_bracket_1_45Geometry,
    materialMap["wood"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_awn_bracket_1_45.name = "Wooden awning bracket";
  if (endpoint_awn_bracket_1_45) {
    mesh_awn_bracket_1_45.position.copy(endpoint_awn_bracket_1_45.midpoint);
    mesh_awn_bracket_1_45.quaternion.copy(endpoint_awn_bracket_1_45.quaternion);
  }
  mesh_awn_bracket_1_45.castShadow = options.castShadow ?? true;
  mesh_awn_bracket_1_45.receiveShadow = options.receiveShadow ?? true;
  mesh_awn_bracket_1_45.userData.sculptComponent = {"id": "awn_bracket_1", "name": "Wooden awning bracket", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "awning", "attachment": null, "dimensions": {"width": 0.06, "height": 0.06, "depth": 0.6, "units": "m", "confidence": 0.8}, "transform": {"position": [1.62, -0.33112517359184046, 0.12391981041695235], "rotation": [-1.2499999999999998, 0.0, -0.0], "scale": [0.06, 0.06, 0.6]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "awn_bracket_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wood"}}, "material": "wood", "materialLayers": ["wood"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(182, 106, 50, 1.0)", "secondaryAlbedo": "rgba(154, 86, 38, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_awn_bracket_1_45.add(mesh_awn_bracket_1_45);
  meshes["awn_bracket_1"] = mesh_awn_bracket_1_45;
  colliders["awn_bracket_1"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["awn_bracket_1"] ??= [];
  destructionGroups["awn_bracket_1"].push(node_awn_bracket_1_45);

  const endpoint_win_l_frame_0_46 = makeAttachmentEndpoint(null);
  const node_win_l_frame_0_46 = new THREE.Group();
  node_win_l_frame_0_46.name = "Teal frame bar__pivot";
  node_win_l_frame_0_46.scale.set(1, 1, 1);
  if (endpoint_win_l_frame_0_46) {
    node_win_l_frame_0_46.position.copy(endpoint_win_l_frame_0_46.start);
    node_win_l_frame_0_46.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_win_l_frame_0_46.position.set(-0.92, 1.9149999999999998, 1.18);
    node_win_l_frame_0_46.rotation.set(-0.0, 0.0, -0.0);
  }
  node_win_l_frame_0_46.userData.sculptComponent = {"id": "win_l_frame_0", "name": "Teal frame bar", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab", "attachment": null, "dimensions": {"width": 1.12, "height": 0.07, "depth": 0.08, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.92, 1.9149999999999998, 1.18], "rotation": [-0.0, 0.0, -0.0], "scale": [1.12, 0.07, 0.08]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "win_l_frame_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "frame"}}, "material": "frame", "materialLayers": ["frame"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(63, 127, 134, 1.0)", "secondaryAlbedo": "rgba(63, 127, 134, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_win_l_frame_0_46.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "win_l_frame_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "frame"}};
  (nodes["slab"] ?? root).add(node_win_l_frame_0_46);
  nodes["win_l_frame_0"] = node_win_l_frame_0_46;
  const mesh_win_l_frame_0_46Geometry = endpoint_win_l_frame_0_46
    ? new THREE.CylinderGeometry(endpoint_win_l_frame_0_46.endRadius, endpoint_win_l_frame_0_46.baseRadius, endpoint_win_l_frame_0_46.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_win_l_frame_0_46) {
    mesh_win_l_frame_0_46Geometry.scale(1.12, 0.07, 0.08);
  }
  const mesh_win_l_frame_0_46 = new THREE.Mesh(
    mesh_win_l_frame_0_46Geometry,
    materialMap["frame"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_win_l_frame_0_46.name = "Teal frame bar";
  if (endpoint_win_l_frame_0_46) {
    mesh_win_l_frame_0_46.position.copy(endpoint_win_l_frame_0_46.midpoint);
    mesh_win_l_frame_0_46.quaternion.copy(endpoint_win_l_frame_0_46.quaternion);
  }
  mesh_win_l_frame_0_46.castShadow = options.castShadow ?? true;
  mesh_win_l_frame_0_46.receiveShadow = options.receiveShadow ?? true;
  mesh_win_l_frame_0_46.userData.sculptComponent = {"id": "win_l_frame_0", "name": "Teal frame bar", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab", "attachment": null, "dimensions": {"width": 1.12, "height": 0.07, "depth": 0.08, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.92, 1.9149999999999998, 1.18], "rotation": [-0.0, 0.0, -0.0], "scale": [1.12, 0.07, 0.08]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "win_l_frame_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "frame"}}, "material": "frame", "materialLayers": ["frame"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(63, 127, 134, 1.0)", "secondaryAlbedo": "rgba(63, 127, 134, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_win_l_frame_0_46.add(mesh_win_l_frame_0_46);
  meshes["win_l_frame_0"] = mesh_win_l_frame_0_46;
  colliders["win_l_frame_0"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["win_l_frame_0"] ??= [];
  destructionGroups["win_l_frame_0"].push(node_win_l_frame_0_46);

  const endpoint_win_l_frame_1_47 = makeAttachmentEndpoint(null);
  const node_win_l_frame_1_47 = new THREE.Group();
  node_win_l_frame_1_47.name = "Teal frame bar__pivot";
  node_win_l_frame_1_47.scale.set(1, 1, 1);
  if (endpoint_win_l_frame_1_47) {
    node_win_l_frame_1_47.position.copy(endpoint_win_l_frame_1_47.start);
    node_win_l_frame_1_47.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_win_l_frame_1_47.position.set(-0.92, -1.735, 0.08);
    node_win_l_frame_1_47.rotation.set(-0.0, 0.0, -0.0);
  }
  node_win_l_frame_1_47.userData.sculptComponent = {"id": "win_l_frame_1", "name": "Teal frame bar", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "front_top", "attachment": null, "dimensions": {"width": 1.12, "height": 0.07, "depth": 0.08, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.92, -1.735, 0.08], "rotation": [-0.0, 0.0, -0.0], "scale": [1.12, 0.07, 0.08]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "win_l_frame_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "frame"}}, "material": "frame", "materialLayers": ["frame"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(63, 127, 134, 1.0)", "secondaryAlbedo": "rgba(63, 127, 134, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_win_l_frame_1_47.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "win_l_frame_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "frame"}};
  (nodes["front_top"] ?? root).add(node_win_l_frame_1_47);
  nodes["win_l_frame_1"] = node_win_l_frame_1_47;
  const mesh_win_l_frame_1_47Geometry = endpoint_win_l_frame_1_47
    ? new THREE.CylinderGeometry(endpoint_win_l_frame_1_47.endRadius, endpoint_win_l_frame_1_47.baseRadius, endpoint_win_l_frame_1_47.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_win_l_frame_1_47) {
    mesh_win_l_frame_1_47Geometry.scale(1.12, 0.07, 0.08);
  }
  const mesh_win_l_frame_1_47 = new THREE.Mesh(
    mesh_win_l_frame_1_47Geometry,
    materialMap["frame"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_win_l_frame_1_47.name = "Teal frame bar";
  if (endpoint_win_l_frame_1_47) {
    mesh_win_l_frame_1_47.position.copy(endpoint_win_l_frame_1_47.midpoint);
    mesh_win_l_frame_1_47.quaternion.copy(endpoint_win_l_frame_1_47.quaternion);
  }
  mesh_win_l_frame_1_47.castShadow = options.castShadow ?? true;
  mesh_win_l_frame_1_47.receiveShadow = options.receiveShadow ?? true;
  mesh_win_l_frame_1_47.userData.sculptComponent = {"id": "win_l_frame_1", "name": "Teal frame bar", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "front_top", "attachment": null, "dimensions": {"width": 1.12, "height": 0.07, "depth": 0.08, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.92, -1.735, 0.08], "rotation": [-0.0, 0.0, -0.0], "scale": [1.12, 0.07, 0.08]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "win_l_frame_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "frame"}}, "material": "frame", "materialLayers": ["frame"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(63, 127, 134, 1.0)", "secondaryAlbedo": "rgba(63, 127, 134, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_win_l_frame_1_47.add(mesh_win_l_frame_1_47);
  meshes["win_l_frame_1"] = mesh_win_l_frame_1_47;
  colliders["win_l_frame_1"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["win_l_frame_1"] ??= [];
  destructionGroups["win_l_frame_1"].push(node_win_l_frame_1_47);

  const endpoint_win_l_frame_2_48 = makeAttachmentEndpoint(null);
  const node_win_l_frame_2_48 = new THREE.Group();
  node_win_l_frame_2_48.name = "Teal frame bar__pivot";
  node_win_l_frame_2_48.scale.set(1, 1, 1);
  if (endpoint_win_l_frame_2_48) {
    node_win_l_frame_2_48.position.copy(endpoint_win_l_frame_2_48.start);
    node_win_l_frame_2_48.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_win_l_frame_2_48.position.set(-1.445, -1.0050000000000001, 0.08);
    node_win_l_frame_2_48.rotation.set(-0.0, 0.0, -0.0);
  }
  node_win_l_frame_2_48.userData.sculptComponent = {"id": "win_l_frame_2", "name": "Teal frame bar", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "front_top", "attachment": null, "dimensions": {"width": 0.07, "height": 1.53, "depth": 0.08, "units": "m", "confidence": 0.8}, "transform": {"position": [-1.445, -1.0050000000000001, 0.08], "rotation": [-0.0, 0.0, -0.0], "scale": [0.07, 1.53, 0.08]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "win_l_frame_2", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "frame"}}, "material": "frame", "materialLayers": ["frame"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(63, 127, 134, 1.0)", "secondaryAlbedo": "rgba(63, 127, 134, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_win_l_frame_2_48.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "win_l_frame_2", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "frame"}};
  (nodes["front_top"] ?? root).add(node_win_l_frame_2_48);
  nodes["win_l_frame_2"] = node_win_l_frame_2_48;
  const mesh_win_l_frame_2_48Geometry = endpoint_win_l_frame_2_48
    ? new THREE.CylinderGeometry(endpoint_win_l_frame_2_48.endRadius, endpoint_win_l_frame_2_48.baseRadius, endpoint_win_l_frame_2_48.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_win_l_frame_2_48) {
    mesh_win_l_frame_2_48Geometry.scale(0.07, 1.53, 0.08);
  }
  const mesh_win_l_frame_2_48 = new THREE.Mesh(
    mesh_win_l_frame_2_48Geometry,
    materialMap["frame"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_win_l_frame_2_48.name = "Teal frame bar";
  if (endpoint_win_l_frame_2_48) {
    mesh_win_l_frame_2_48.position.copy(endpoint_win_l_frame_2_48.midpoint);
    mesh_win_l_frame_2_48.quaternion.copy(endpoint_win_l_frame_2_48.quaternion);
  }
  mesh_win_l_frame_2_48.castShadow = options.castShadow ?? true;
  mesh_win_l_frame_2_48.receiveShadow = options.receiveShadow ?? true;
  mesh_win_l_frame_2_48.userData.sculptComponent = {"id": "win_l_frame_2", "name": "Teal frame bar", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "front_top", "attachment": null, "dimensions": {"width": 0.07, "height": 1.53, "depth": 0.08, "units": "m", "confidence": 0.8}, "transform": {"position": [-1.445, -1.0050000000000001, 0.08], "rotation": [-0.0, 0.0, -0.0], "scale": [0.07, 1.53, 0.08]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "win_l_frame_2", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "frame"}}, "material": "frame", "materialLayers": ["frame"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(63, 127, 134, 1.0)", "secondaryAlbedo": "rgba(63, 127, 134, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_win_l_frame_2_48.add(mesh_win_l_frame_2_48);
  meshes["win_l_frame_2"] = mesh_win_l_frame_2_48;
  colliders["win_l_frame_2"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["win_l_frame_2"] ??= [];
  destructionGroups["win_l_frame_2"].push(node_win_l_frame_2_48);

  const endpoint_win_l_frame_3_49 = makeAttachmentEndpoint(null);
  const node_win_l_frame_3_49 = new THREE.Group();
  node_win_l_frame_3_49.name = "Teal frame bar__pivot";
  node_win_l_frame_3_49.scale.set(1, 1, 1);
  if (endpoint_win_l_frame_3_49) {
    node_win_l_frame_3_49.position.copy(endpoint_win_l_frame_3_49.start);
    node_win_l_frame_3_49.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_win_l_frame_3_49.position.set(-0.395, -1.0050000000000001, 0.08);
    node_win_l_frame_3_49.rotation.set(-0.0, 0.0, -0.0);
  }
  node_win_l_frame_3_49.userData.sculptComponent = {"id": "win_l_frame_3", "name": "Teal frame bar", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "front_top", "attachment": null, "dimensions": {"width": 0.07, "height": 1.53, "depth": 0.08, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.395, -1.0050000000000001, 0.08], "rotation": [-0.0, 0.0, -0.0], "scale": [0.07, 1.53, 0.08]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "win_l_frame_3", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "frame"}}, "material": "frame", "materialLayers": ["frame"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(63, 127, 134, 1.0)", "secondaryAlbedo": "rgba(63, 127, 134, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_win_l_frame_3_49.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "win_l_frame_3", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "frame"}};
  (nodes["front_top"] ?? root).add(node_win_l_frame_3_49);
  nodes["win_l_frame_3"] = node_win_l_frame_3_49;
  const mesh_win_l_frame_3_49Geometry = endpoint_win_l_frame_3_49
    ? new THREE.CylinderGeometry(endpoint_win_l_frame_3_49.endRadius, endpoint_win_l_frame_3_49.baseRadius, endpoint_win_l_frame_3_49.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_win_l_frame_3_49) {
    mesh_win_l_frame_3_49Geometry.scale(0.07, 1.53, 0.08);
  }
  const mesh_win_l_frame_3_49 = new THREE.Mesh(
    mesh_win_l_frame_3_49Geometry,
    materialMap["frame"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_win_l_frame_3_49.name = "Teal frame bar";
  if (endpoint_win_l_frame_3_49) {
    mesh_win_l_frame_3_49.position.copy(endpoint_win_l_frame_3_49.midpoint);
    mesh_win_l_frame_3_49.quaternion.copy(endpoint_win_l_frame_3_49.quaternion);
  }
  mesh_win_l_frame_3_49.castShadow = options.castShadow ?? true;
  mesh_win_l_frame_3_49.receiveShadow = options.receiveShadow ?? true;
  mesh_win_l_frame_3_49.userData.sculptComponent = {"id": "win_l_frame_3", "name": "Teal frame bar", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "front_top", "attachment": null, "dimensions": {"width": 0.07, "height": 1.53, "depth": 0.08, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.395, -1.0050000000000001, 0.08], "rotation": [-0.0, 0.0, -0.0], "scale": [0.07, 1.53, 0.08]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "win_l_frame_3", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "frame"}}, "material": "frame", "materialLayers": ["frame"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(63, 127, 134, 1.0)", "secondaryAlbedo": "rgba(63, 127, 134, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_win_l_frame_3_49.add(mesh_win_l_frame_3_49);
  meshes["win_l_frame_3"] = mesh_win_l_frame_3_49;
  colliders["win_l_frame_3"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["win_l_frame_3"] ??= [];
  destructionGroups["win_l_frame_3"].push(node_win_l_frame_3_49);

  const endpoint_door_frame_0_50 = makeAttachmentEndpoint(null);
  const node_door_frame_0_50 = new THREE.Group();
  node_door_frame_0_50.name = "Teal frame bar__pivot";
  node_door_frame_0_50.scale.set(1, 1, 1);
  if (endpoint_door_frame_0_50) {
    node_door_frame_0_50.position.copy(endpoint_door_frame_0_50.start);
    node_door_frame_0_50.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_door_frame_0_50.position.set(0.1, 1.93, 1.18);
    node_door_frame_0_50.rotation.set(-0.0, 0.0, -0.0);
  }
  node_door_frame_0_50.userData.sculptComponent = {"id": "door_frame_0", "name": "Teal frame bar", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab", "attachment": null, "dimensions": {"width": 0.9, "height": 0.07, "depth": 0.08, "units": "m", "confidence": 0.8}, "transform": {"position": [0.1, 1.93, 1.18], "rotation": [-0.0, 0.0, -0.0], "scale": [0.9, 0.07, 0.08]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "door_frame_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "frame"}}, "material": "frame", "materialLayers": ["frame"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(63, 127, 134, 1.0)", "secondaryAlbedo": "rgba(63, 127, 134, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_door_frame_0_50.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "door_frame_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "frame"}};
  (nodes["slab"] ?? root).add(node_door_frame_0_50);
  nodes["door_frame_0"] = node_door_frame_0_50;
  const mesh_door_frame_0_50Geometry = endpoint_door_frame_0_50
    ? new THREE.CylinderGeometry(endpoint_door_frame_0_50.endRadius, endpoint_door_frame_0_50.baseRadius, endpoint_door_frame_0_50.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_door_frame_0_50) {
    mesh_door_frame_0_50Geometry.scale(0.9, 0.07, 0.08);
  }
  const mesh_door_frame_0_50 = new THREE.Mesh(
    mesh_door_frame_0_50Geometry,
    materialMap["frame"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_door_frame_0_50.name = "Teal frame bar";
  if (endpoint_door_frame_0_50) {
    mesh_door_frame_0_50.position.copy(endpoint_door_frame_0_50.midpoint);
    mesh_door_frame_0_50.quaternion.copy(endpoint_door_frame_0_50.quaternion);
  }
  mesh_door_frame_0_50.castShadow = options.castShadow ?? true;
  mesh_door_frame_0_50.receiveShadow = options.receiveShadow ?? true;
  mesh_door_frame_0_50.userData.sculptComponent = {"id": "door_frame_0", "name": "Teal frame bar", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab", "attachment": null, "dimensions": {"width": 0.9, "height": 0.07, "depth": 0.08, "units": "m", "confidence": 0.8}, "transform": {"position": [0.1, 1.93, 1.18], "rotation": [-0.0, 0.0, -0.0], "scale": [0.9, 0.07, 0.08]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "door_frame_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "frame"}}, "material": "frame", "materialLayers": ["frame"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(63, 127, 134, 1.0)", "secondaryAlbedo": "rgba(63, 127, 134, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_door_frame_0_50.add(mesh_door_frame_0_50);
  meshes["door_frame_0"] = mesh_door_frame_0_50;
  colliders["door_frame_0"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["door_frame_0"] ??= [];
  destructionGroups["door_frame_0"].push(node_door_frame_0_50);

  const endpoint_door_frame_1_51 = makeAttachmentEndpoint(null);
  const node_door_frame_1_51 = new THREE.Group();
  node_door_frame_1_51.name = "Teal frame bar__pivot";
  node_door_frame_1_51.scale.set(1, 1, 1);
  if (endpoint_door_frame_1_51) {
    node_door_frame_1_51.position.copy(endpoint_door_frame_1_51.start);
    node_door_frame_1_51.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_door_frame_1_51.position.set(0.1, -1.9700000000000002, 0.08);
    node_door_frame_1_51.rotation.set(-0.0, 0.0, -0.0);
  }
  node_door_frame_1_51.userData.sculptComponent = {"id": "door_frame_1", "name": "Teal frame bar", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "front_top", "attachment": null, "dimensions": {"width": 0.9, "height": 0.07, "depth": 0.08, "units": "m", "confidence": 0.8}, "transform": {"position": [0.1, -1.9700000000000002, 0.08], "rotation": [-0.0, 0.0, -0.0], "scale": [0.9, 0.07, 0.08]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "door_frame_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "frame"}}, "material": "frame", "materialLayers": ["frame"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(63, 127, 134, 1.0)", "secondaryAlbedo": "rgba(63, 127, 134, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_door_frame_1_51.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "door_frame_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "frame"}};
  (nodes["front_top"] ?? root).add(node_door_frame_1_51);
  nodes["door_frame_1"] = node_door_frame_1_51;
  const mesh_door_frame_1_51Geometry = endpoint_door_frame_1_51
    ? new THREE.CylinderGeometry(endpoint_door_frame_1_51.endRadius, endpoint_door_frame_1_51.baseRadius, endpoint_door_frame_1_51.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_door_frame_1_51) {
    mesh_door_frame_1_51Geometry.scale(0.9, 0.07, 0.08);
  }
  const mesh_door_frame_1_51 = new THREE.Mesh(
    mesh_door_frame_1_51Geometry,
    materialMap["frame"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_door_frame_1_51.name = "Teal frame bar";
  if (endpoint_door_frame_1_51) {
    mesh_door_frame_1_51.position.copy(endpoint_door_frame_1_51.midpoint);
    mesh_door_frame_1_51.quaternion.copy(endpoint_door_frame_1_51.quaternion);
  }
  mesh_door_frame_1_51.castShadow = options.castShadow ?? true;
  mesh_door_frame_1_51.receiveShadow = options.receiveShadow ?? true;
  mesh_door_frame_1_51.userData.sculptComponent = {"id": "door_frame_1", "name": "Teal frame bar", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "front_top", "attachment": null, "dimensions": {"width": 0.9, "height": 0.07, "depth": 0.08, "units": "m", "confidence": 0.8}, "transform": {"position": [0.1, -1.9700000000000002, 0.08], "rotation": [-0.0, 0.0, -0.0], "scale": [0.9, 0.07, 0.08]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "door_frame_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "frame"}}, "material": "frame", "materialLayers": ["frame"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(63, 127, 134, 1.0)", "secondaryAlbedo": "rgba(63, 127, 134, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_door_frame_1_51.add(mesh_door_frame_1_51);
  meshes["door_frame_1"] = mesh_door_frame_1_51;
  colliders["door_frame_1"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["door_frame_1"] ??= [];
  destructionGroups["door_frame_1"].push(node_door_frame_1_51);

  const endpoint_door_frame_2_52 = makeAttachmentEndpoint(null);
  const node_door_frame_2_52 = new THREE.Group();
  node_door_frame_2_52.name = "Teal frame bar__pivot";
  node_door_frame_2_52.scale.set(1, 1, 1);
  if (endpoint_door_frame_2_52) {
    node_door_frame_2_52.position.copy(endpoint_door_frame_2_52.start);
    node_door_frame_2_52.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_door_frame_2_52.position.set(-0.31499999999999995, -1.1150000000000002, 0.08);
    node_door_frame_2_52.rotation.set(-0.0, 0.0, -0.0);
  }
  node_door_frame_2_52.userData.sculptComponent = {"id": "door_frame_2", "name": "Teal frame bar", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "front_top", "attachment": null, "dimensions": {"width": 0.07, "height": 1.78, "depth": 0.08, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.31499999999999995, -1.1150000000000002, 0.08], "rotation": [-0.0, 0.0, -0.0], "scale": [0.07, 1.78, 0.08]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "door_frame_2", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "frame"}}, "material": "frame", "materialLayers": ["frame"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(63, 127, 134, 1.0)", "secondaryAlbedo": "rgba(63, 127, 134, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_door_frame_2_52.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "door_frame_2", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "frame"}};
  (nodes["front_top"] ?? root).add(node_door_frame_2_52);
  nodes["door_frame_2"] = node_door_frame_2_52;
  const mesh_door_frame_2_52Geometry = endpoint_door_frame_2_52
    ? new THREE.CylinderGeometry(endpoint_door_frame_2_52.endRadius, endpoint_door_frame_2_52.baseRadius, endpoint_door_frame_2_52.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_door_frame_2_52) {
    mesh_door_frame_2_52Geometry.scale(0.07, 1.78, 0.08);
  }
  const mesh_door_frame_2_52 = new THREE.Mesh(
    mesh_door_frame_2_52Geometry,
    materialMap["frame"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_door_frame_2_52.name = "Teal frame bar";
  if (endpoint_door_frame_2_52) {
    mesh_door_frame_2_52.position.copy(endpoint_door_frame_2_52.midpoint);
    mesh_door_frame_2_52.quaternion.copy(endpoint_door_frame_2_52.quaternion);
  }
  mesh_door_frame_2_52.castShadow = options.castShadow ?? true;
  mesh_door_frame_2_52.receiveShadow = options.receiveShadow ?? true;
  mesh_door_frame_2_52.userData.sculptComponent = {"id": "door_frame_2", "name": "Teal frame bar", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "front_top", "attachment": null, "dimensions": {"width": 0.07, "height": 1.78, "depth": 0.08, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.31499999999999995, -1.1150000000000002, 0.08], "rotation": [-0.0, 0.0, -0.0], "scale": [0.07, 1.78, 0.08]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "door_frame_2", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "frame"}}, "material": "frame", "materialLayers": ["frame"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(63, 127, 134, 1.0)", "secondaryAlbedo": "rgba(63, 127, 134, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_door_frame_2_52.add(mesh_door_frame_2_52);
  meshes["door_frame_2"] = mesh_door_frame_2_52;
  colliders["door_frame_2"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["door_frame_2"] ??= [];
  destructionGroups["door_frame_2"].push(node_door_frame_2_52);

  const endpoint_door_frame_3_53 = makeAttachmentEndpoint(null);
  const node_door_frame_3_53 = new THREE.Group();
  node_door_frame_3_53.name = "Teal frame bar__pivot";
  node_door_frame_3_53.scale.set(1, 1, 1);
  if (endpoint_door_frame_3_53) {
    node_door_frame_3_53.position.copy(endpoint_door_frame_3_53.start);
    node_door_frame_3_53.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_door_frame_3_53.position.set(0.515, -1.1150000000000002, 0.08);
    node_door_frame_3_53.rotation.set(-0.0, 0.0, -0.0);
  }
  node_door_frame_3_53.userData.sculptComponent = {"id": "door_frame_3", "name": "Teal frame bar", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "front_top", "attachment": null, "dimensions": {"width": 0.07, "height": 1.78, "depth": 0.08, "units": "m", "confidence": 0.8}, "transform": {"position": [0.515, -1.1150000000000002, 0.08], "rotation": [-0.0, 0.0, -0.0], "scale": [0.07, 1.78, 0.08]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "door_frame_3", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "frame"}}, "material": "frame", "materialLayers": ["frame"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(63, 127, 134, 1.0)", "secondaryAlbedo": "rgba(63, 127, 134, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_door_frame_3_53.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "door_frame_3", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "frame"}};
  (nodes["front_top"] ?? root).add(node_door_frame_3_53);
  nodes["door_frame_3"] = node_door_frame_3_53;
  const mesh_door_frame_3_53Geometry = endpoint_door_frame_3_53
    ? new THREE.CylinderGeometry(endpoint_door_frame_3_53.endRadius, endpoint_door_frame_3_53.baseRadius, endpoint_door_frame_3_53.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_door_frame_3_53) {
    mesh_door_frame_3_53Geometry.scale(0.07, 1.78, 0.08);
  }
  const mesh_door_frame_3_53 = new THREE.Mesh(
    mesh_door_frame_3_53Geometry,
    materialMap["frame"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_door_frame_3_53.name = "Teal frame bar";
  if (endpoint_door_frame_3_53) {
    mesh_door_frame_3_53.position.copy(endpoint_door_frame_3_53.midpoint);
    mesh_door_frame_3_53.quaternion.copy(endpoint_door_frame_3_53.quaternion);
  }
  mesh_door_frame_3_53.castShadow = options.castShadow ?? true;
  mesh_door_frame_3_53.receiveShadow = options.receiveShadow ?? true;
  mesh_door_frame_3_53.userData.sculptComponent = {"id": "door_frame_3", "name": "Teal frame bar", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "front_top", "attachment": null, "dimensions": {"width": 0.07, "height": 1.78, "depth": 0.08, "units": "m", "confidence": 0.8}, "transform": {"position": [0.515, -1.1150000000000002, 0.08], "rotation": [-0.0, 0.0, -0.0], "scale": [0.07, 1.78, 0.08]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "door_frame_3", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "frame"}}, "material": "frame", "materialLayers": ["frame"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(63, 127, 134, 1.0)", "secondaryAlbedo": "rgba(63, 127, 134, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_door_frame_3_53.add(mesh_door_frame_3_53);
  meshes["door_frame_3"] = mesh_door_frame_3_53;
  colliders["door_frame_3"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["door_frame_3"] ??= [];
  destructionGroups["door_frame_3"].push(node_door_frame_3_53);

  const endpoint_door_frame_54 = makeAttachmentEndpoint(null);
  const node_door_frame_54 = new THREE.Group();
  node_door_frame_54.name = "Door glass pane holder (cross carrier)__pivot";
  node_door_frame_54.scale.set(1, 1, 1);
  if (endpoint_door_frame_54) {
    node_door_frame_54.position.copy(endpoint_door_frame_54.start);
    node_door_frame_54.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_door_frame_54.position.set(0.1, 1.585, 1.18);
    node_door_frame_54.rotation.set(-0.0, 0.0, -0.0);
  }
  node_door_frame_54.userData.sculptComponent = {"id": "door_frame", "name": "Door glass pane holder (cross carrier)", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab", "attachment": null, "dimensions": {"width": 0.74, "height": 0.02, "depth": 0.02, "units": "m", "confidence": 0.8}, "transform": {"position": [0.1, 1.585, 1.18], "rotation": [-0.0, 0.0, -0.0], "scale": [0.74, 0.02, 0.02]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "door_frame", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "frame"}}, "material": "frame", "materialLayers": ["frame"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(63, 127, 134, 1.0)", "secondaryAlbedo": "rgba(63, 127, 134, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}, "uvContract": {"status": "unwrapped", "strategy": "generated procedural coordinates", "materialId": "frame"}, "materialRegions": [{"regionId": "frame", "materialId": "frame", "profileId": "coating.painted-metal", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/02-frame.png", "bbox": {"x": 342, "y": 300, "width": 8, "height": 60}, "sourceWidth": 768, "sourceHeight": 512, "loaderWarnings": [], "coverage": 0.0012}}]};
  node_door_frame_54.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "door_frame", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "frame"}};
  (nodes["slab"] ?? root).add(node_door_frame_54);
  nodes["door_frame"] = node_door_frame_54;
  const mesh_door_frame_54Geometry = endpoint_door_frame_54
    ? new THREE.CylinderGeometry(endpoint_door_frame_54.endRadius, endpoint_door_frame_54.baseRadius, endpoint_door_frame_54.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_door_frame_54) {
    mesh_door_frame_54Geometry.scale(0.74, 0.02, 0.02);
  }
  const mesh_door_frame_54 = new THREE.Mesh(
    mesh_door_frame_54Geometry,
    materialMap["frame"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_door_frame_54.name = "Door glass pane holder (cross carrier)";
  if (endpoint_door_frame_54) {
    mesh_door_frame_54.position.copy(endpoint_door_frame_54.midpoint);
    mesh_door_frame_54.quaternion.copy(endpoint_door_frame_54.quaternion);
  }
  mesh_door_frame_54.castShadow = options.castShadow ?? true;
  mesh_door_frame_54.receiveShadow = options.receiveShadow ?? true;
  mesh_door_frame_54.userData.sculptComponent = {"id": "door_frame", "name": "Door glass pane holder (cross carrier)", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab", "attachment": null, "dimensions": {"width": 0.74, "height": 0.02, "depth": 0.02, "units": "m", "confidence": 0.8}, "transform": {"position": [0.1, 1.585, 1.18], "rotation": [-0.0, 0.0, -0.0], "scale": [0.74, 0.02, 0.02]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "door_frame", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "frame"}}, "material": "frame", "materialLayers": ["frame"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(63, 127, 134, 1.0)", "secondaryAlbedo": "rgba(63, 127, 134, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}, "uvContract": {"status": "unwrapped", "strategy": "generated procedural coordinates", "materialId": "frame"}, "materialRegions": [{"regionId": "frame", "materialId": "frame", "profileId": "coating.painted-metal", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/02-frame.png", "bbox": {"x": 342, "y": 300, "width": 8, "height": 60}, "sourceWidth": 768, "sourceHeight": 512, "loaderWarnings": [], "coverage": 0.0012}}]};
  node_door_frame_54.add(mesh_door_frame_54);
  meshes["door_frame"] = mesh_door_frame_54;
  colliders["door_frame"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["door_frame"] ??= [];
  destructionGroups["door_frame"].push(node_door_frame_54);

  const endpoint_cross_v_55 = makeAttachmentEndpoint(null);
  const node_cross_v_55 = new THREE.Group();
  node_cross_v_55.name = "Red cross (vertical)__pivot";
  node_cross_v_55.scale.set(1, 1, 1);
  if (endpoint_cross_v_55) {
    node_cross_v_55.position.copy(endpoint_cross_v_55.start);
    node_cross_v_55.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_cross_v_55.position.set(-0.020000000000000004, -0.24, 0.05500000000000001);
    node_cross_v_55.rotation.set(-0.0, 0.0, -0.0);
  }
  node_cross_v_55.userData.sculptComponent = {"id": "cross_v", "name": "Red cross (vertical)", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "door_frame", "attachment": null, "dimensions": {"width": 0.12, "height": 0.42, "depth": 0.01, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.020000000000000004, -0.24, 0.05500000000000001], "rotation": [-0.0, 0.0, -0.0], "scale": [0.12, 0.42, 0.01]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "cross_v", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "cross"}}, "material": "cross", "materialLayers": ["cross"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.002, "normalPattern": "moulded plastic", "displacementPattern": "", "occlusionPattern": "contact shadow", "edgeWearPattern": "scuffs", "notes": "plastic surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(226, 59, 46, 1.0)", "secondaryAlbedo": "rgba(226, 59, 46, 1.0)", "materialClass": "plastic", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_cross_v_55.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "cross_v", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "cross"}};
  (nodes["door_frame"] ?? root).add(node_cross_v_55);
  nodes["cross_v"] = node_cross_v_55;
  const mesh_cross_v_55Geometry = endpoint_cross_v_55
    ? new THREE.CylinderGeometry(endpoint_cross_v_55.endRadius, endpoint_cross_v_55.baseRadius, endpoint_cross_v_55.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_cross_v_55) {
    mesh_cross_v_55Geometry.scale(0.12, 0.42, 0.01);
  }
  const mesh_cross_v_55 = new THREE.Mesh(
    mesh_cross_v_55Geometry,
    materialMap["cross"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_cross_v_55.name = "Red cross (vertical)";
  if (endpoint_cross_v_55) {
    mesh_cross_v_55.position.copy(endpoint_cross_v_55.midpoint);
    mesh_cross_v_55.quaternion.copy(endpoint_cross_v_55.quaternion);
  }
  mesh_cross_v_55.castShadow = options.castShadow ?? true;
  mesh_cross_v_55.receiveShadow = options.receiveShadow ?? true;
  mesh_cross_v_55.userData.sculptComponent = {"id": "cross_v", "name": "Red cross (vertical)", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "door_frame", "attachment": null, "dimensions": {"width": 0.12, "height": 0.42, "depth": 0.01, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.020000000000000004, -0.24, 0.05500000000000001], "rotation": [-0.0, 0.0, -0.0], "scale": [0.12, 0.42, 0.01]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "cross_v", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "cross"}}, "material": "cross", "materialLayers": ["cross"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.002, "normalPattern": "moulded plastic", "displacementPattern": "", "occlusionPattern": "contact shadow", "edgeWearPattern": "scuffs", "notes": "plastic surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(226, 59, 46, 1.0)", "secondaryAlbedo": "rgba(226, 59, 46, 1.0)", "materialClass": "plastic", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_cross_v_55.add(mesh_cross_v_55);
  meshes["cross_v"] = mesh_cross_v_55;
  colliders["cross_v"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["cross_v"] ??= [];
  destructionGroups["cross_v"].push(node_cross_v_55);

  const endpoint_cross_h_56 = makeAttachmentEndpoint(null);
  const node_cross_h_56 = new THREE.Group();
  node_cross_h_56.name = "Red cross (horizontal)__pivot";
  node_cross_h_56.scale.set(1, 1, 1);
  if (endpoint_cross_h_56) {
    node_cross_h_56.position.copy(endpoint_cross_h_56.start);
    node_cross_h_56.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_cross_h_56.position.set(-0.020000000000000004, -0.24, 0.05500000000000001);
    node_cross_h_56.rotation.set(-0.0, 0.0, -0.0);
  }
  node_cross_h_56.userData.sculptComponent = {"id": "cross_h", "name": "Red cross (horizontal)", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "door_frame", "attachment": null, "dimensions": {"width": 0.42, "height": 0.12, "depth": 0.01, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.020000000000000004, -0.24, 0.05500000000000001], "rotation": [-0.0, 0.0, -0.0], "scale": [0.42, 0.12, 0.01]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "cross_h", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "cross"}}, "material": "cross", "materialLayers": ["cross"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.002, "normalPattern": "moulded plastic", "displacementPattern": "", "occlusionPattern": "contact shadow", "edgeWearPattern": "scuffs", "notes": "plastic surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(226, 59, 46, 1.0)", "secondaryAlbedo": "rgba(226, 59, 46, 1.0)", "materialClass": "plastic", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}, "uvContract": {"status": "unwrapped", "strategy": "generated procedural coordinates", "materialId": "cross"}, "materialRegions": [{"regionId": "cross", "materialId": "cross", "profileId": "plastic.glossy", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/10-cross.png", "bbox": {"x": 372, "y": 296, "width": 36, "height": 10}, "sourceWidth": 768, "sourceHeight": 512, "loaderWarnings": [], "coverage": 0.0009}}]};
  node_cross_h_56.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "cross_h", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "cross"}};
  (nodes["door_frame"] ?? root).add(node_cross_h_56);
  nodes["cross_h"] = node_cross_h_56;
  const mesh_cross_h_56Geometry = endpoint_cross_h_56
    ? new THREE.CylinderGeometry(endpoint_cross_h_56.endRadius, endpoint_cross_h_56.baseRadius, endpoint_cross_h_56.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_cross_h_56) {
    mesh_cross_h_56Geometry.scale(0.42, 0.12, 0.01);
  }
  const mesh_cross_h_56 = new THREE.Mesh(
    mesh_cross_h_56Geometry,
    materialMap["cross"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_cross_h_56.name = "Red cross (horizontal)";
  if (endpoint_cross_h_56) {
    mesh_cross_h_56.position.copy(endpoint_cross_h_56.midpoint);
    mesh_cross_h_56.quaternion.copy(endpoint_cross_h_56.quaternion);
  }
  mesh_cross_h_56.castShadow = options.castShadow ?? true;
  mesh_cross_h_56.receiveShadow = options.receiveShadow ?? true;
  mesh_cross_h_56.userData.sculptComponent = {"id": "cross_h", "name": "Red cross (horizontal)", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "door_frame", "attachment": null, "dimensions": {"width": 0.42, "height": 0.12, "depth": 0.01, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.020000000000000004, -0.24, 0.05500000000000001], "rotation": [-0.0, 0.0, -0.0], "scale": [0.42, 0.12, 0.01]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "cross_h", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "cross"}}, "material": "cross", "materialLayers": ["cross"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.002, "normalPattern": "moulded plastic", "displacementPattern": "", "occlusionPattern": "contact shadow", "edgeWearPattern": "scuffs", "notes": "plastic surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(226, 59, 46, 1.0)", "secondaryAlbedo": "rgba(226, 59, 46, 1.0)", "materialClass": "plastic", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}, "uvContract": {"status": "unwrapped", "strategy": "generated procedural coordinates", "materialId": "cross"}, "materialRegions": [{"regionId": "cross", "materialId": "cross", "profileId": "plastic.glossy", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/10-cross.png", "bbox": {"x": 372, "y": 296, "width": 36, "height": 10}, "sourceWidth": 768, "sourceHeight": 512, "loaderWarnings": [], "coverage": 0.0009}}]};
  node_cross_h_56.add(mesh_cross_h_56);
  meshes["cross_h"] = mesh_cross_h_56;
  colliders["cross_h"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["cross_h"] ??= [];
  destructionGroups["cross_h"].push(node_cross_h_56);

  const attachment_door_handle_57 = {"parentId": "door_frame", "parentSocket": "door_frame-surface", "localStart": [-0.30000000000000004, -0.8799999999999999, 0.08], "localEnd": [-0.30000000000000004, -0.3799999999999999, 0.08], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.015, "endRadius": 0.015, "evidenceRefs": ["full-object"]};
  const endpoint_door_handle_57 = makeAttachmentEndpoint(attachment_door_handle_57);
  const node_door_handle_57 = new THREE.Group();
  node_door_handle_57.name = "Door bar handle__pivot";
  node_door_handle_57.scale.set(1, 1, 1);
  if (endpoint_door_handle_57) {
    node_door_handle_57.position.copy(endpoint_door_handle_57.start);
    node_door_handle_57.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_door_handle_57.position.set(-0.30000000000000004, -0.6299999999999999, 0.08);
    node_door_handle_57.rotation.set(0.0, 0.0, 0.0);
  }
  node_door_handle_57.userData.sculptComponent = {"id": "door_handle", "name": "Door bar handle", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "door_frame", "attachment": {"parentId": "door_frame", "parentSocket": "door_frame-surface", "localStart": [-0.30000000000000004, -0.8799999999999999, 0.08], "localEnd": [-0.30000000000000004, -0.3799999999999999, 0.08], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.015, "endRadius": 0.015, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.03, "height": 0.5, "depth": 0.03, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.30000000000000004, -0.6299999999999999, 0.08], "rotation": [0, 0, 0], "scale": [0.03, 0.5, 0.03]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "door_handle", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "steel"}}, "material": "steel", "materialLayers": ["steel"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(199, 204, 208, 1.0)", "secondaryAlbedo": "rgba(199, 204, 208, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_door_handle_57.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "door_handle", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "steel"}};
  (nodes["door_frame"] ?? root).add(node_door_handle_57);
  nodes["door_handle"] = node_door_handle_57;
  const mesh_door_handle_57Geometry = endpoint_door_handle_57
    ? new THREE.CylinderGeometry(endpoint_door_handle_57.endRadius, endpoint_door_handle_57.baseRadius, endpoint_door_handle_57.length, 16, 6)
    : new THREE.CylinderGeometry(0.5, 0.5, 1, 24, 8);
  if (!endpoint_door_handle_57) {
    mesh_door_handle_57Geometry.scale(0.03, 0.5, 0.03);
  }
  const mesh_door_handle_57 = new THREE.Mesh(
    mesh_door_handle_57Geometry,
    materialMap["steel"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_door_handle_57.name = "Door bar handle";
  if (endpoint_door_handle_57) {
    mesh_door_handle_57.position.copy(endpoint_door_handle_57.midpoint);
    mesh_door_handle_57.quaternion.copy(endpoint_door_handle_57.quaternion);
  }
  mesh_door_handle_57.castShadow = options.castShadow ?? true;
  mesh_door_handle_57.receiveShadow = options.receiveShadow ?? true;
  mesh_door_handle_57.userData.sculptComponent = {"id": "door_handle", "name": "Door bar handle", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "door_frame", "attachment": {"parentId": "door_frame", "parentSocket": "door_frame-surface", "localStart": [-0.30000000000000004, -0.8799999999999999, 0.08], "localEnd": [-0.30000000000000004, -0.3799999999999999, 0.08], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.015, "endRadius": 0.015, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.03, "height": 0.5, "depth": 0.03, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.30000000000000004, -0.6299999999999999, 0.08], "rotation": [0, 0, 0], "scale": [0.03, 0.5, 0.03]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "door_handle", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "steel"}}, "material": "steel", "materialLayers": ["steel"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(199, 204, 208, 1.0)", "secondaryAlbedo": "rgba(199, 204, 208, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_door_handle_57.add(mesh_door_handle_57);
  meshes["door_handle"] = mesh_door_handle_57;
  colliders["door_handle"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["door_handle"] ??= [];
  destructionGroups["door_handle"].push(node_door_handle_57);

  const endpoint_step_58 = makeAttachmentEndpoint(null);
  const node_step_58 = new THREE.Group();
  node_step_58.name = "Door step__pivot";
  node_step_58.scale.set(1, 1, 1);
  if (endpoint_step_58) {
    node_step_58.position.copy(endpoint_step_58.start);
    node_step_58.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_step_58.position.set(0.0, -1.45, 0.16999999999999998);
    node_step_58.rotation.set(-0.0, 0.0, -0.0);
  }
  node_step_58.userData.sculptComponent = {"id": "step", "name": "Door step", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "door_frame", "attachment": null, "dimensions": {"width": 0.95, "height": 0.08, "depth": 0.3, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, -1.45, 0.16999999999999998], "rotation": [-0.0, 0.0, -0.0], "scale": [0.95, 0.08, 0.3]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "step", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "slab"}}, "material": "slab", "materialLayers": ["slab"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(217, 211, 200, 1.0)", "secondaryAlbedo": "rgba(217, 211, 200, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_step_58.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "step", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "slab"}};
  (nodes["door_frame"] ?? root).add(node_step_58);
  nodes["step"] = node_step_58;
  const mesh_step_58Geometry = endpoint_step_58
    ? new THREE.CylinderGeometry(endpoint_step_58.endRadius, endpoint_step_58.baseRadius, endpoint_step_58.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_step_58) {
    mesh_step_58Geometry.scale(0.95, 0.08, 0.3);
  }
  const mesh_step_58 = new THREE.Mesh(
    mesh_step_58Geometry,
    materialMap["slab"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_step_58.name = "Door step";
  if (endpoint_step_58) {
    mesh_step_58.position.copy(endpoint_step_58.midpoint);
    mesh_step_58.quaternion.copy(endpoint_step_58.quaternion);
  }
  mesh_step_58.castShadow = options.castShadow ?? true;
  mesh_step_58.receiveShadow = options.receiveShadow ?? true;
  mesh_step_58.userData.sculptComponent = {"id": "step", "name": "Door step", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "door_frame", "attachment": null, "dimensions": {"width": 0.95, "height": 0.08, "depth": 0.3, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, -1.45, 0.16999999999999998], "rotation": [-0.0, 0.0, -0.0], "scale": [0.95, 0.08, 0.3]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "step", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "slab"}}, "material": "slab", "materialLayers": ["slab"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(217, 211, 200, 1.0)", "secondaryAlbedo": "rgba(217, 211, 200, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_step_58.add(mesh_step_58);
  meshes["step"] = mesh_step_58;
  colliders["step"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["step"] ??= [];
  destructionGroups["step"].push(node_step_58);

  const endpoint_win_r_frame_0_59 = makeAttachmentEndpoint(null);
  const node_win_r_frame_0_59 = new THREE.Group();
  node_win_r_frame_0_59.name = "Teal frame bar__pivot";
  node_win_r_frame_0_59.scale.set(1, 1, 1);
  if (endpoint_win_r_frame_0_59) {
    node_win_r_frame_0_59.position.copy(endpoint_win_r_frame_0_59.start);
    node_win_r_frame_0_59.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_win_r_frame_0_59.position.set(0.97, 1.91, 1.18);
    node_win_r_frame_0_59.rotation.set(-0.0, 0.0, -0.0);
  }
  node_win_r_frame_0_59.userData.sculptComponent = {"id": "win_r_frame_0", "name": "Teal frame bar", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab", "attachment": null, "dimensions": {"width": 0.92, "height": 0.07, "depth": 0.08, "units": "m", "confidence": 0.8}, "transform": {"position": [0.97, 1.91, 1.18], "rotation": [-0.0, 0.0, -0.0], "scale": [0.92, 0.07, 0.08]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "win_r_frame_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "frame"}}, "material": "frame", "materialLayers": ["frame"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(63, 127, 134, 1.0)", "secondaryAlbedo": "rgba(63, 127, 134, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_win_r_frame_0_59.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "win_r_frame_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "frame"}};
  (nodes["slab"] ?? root).add(node_win_r_frame_0_59);
  nodes["win_r_frame_0"] = node_win_r_frame_0_59;
  const mesh_win_r_frame_0_59Geometry = endpoint_win_r_frame_0_59
    ? new THREE.CylinderGeometry(endpoint_win_r_frame_0_59.endRadius, endpoint_win_r_frame_0_59.baseRadius, endpoint_win_r_frame_0_59.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_win_r_frame_0_59) {
    mesh_win_r_frame_0_59Geometry.scale(0.92, 0.07, 0.08);
  }
  const mesh_win_r_frame_0_59 = new THREE.Mesh(
    mesh_win_r_frame_0_59Geometry,
    materialMap["frame"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_win_r_frame_0_59.name = "Teal frame bar";
  if (endpoint_win_r_frame_0_59) {
    mesh_win_r_frame_0_59.position.copy(endpoint_win_r_frame_0_59.midpoint);
    mesh_win_r_frame_0_59.quaternion.copy(endpoint_win_r_frame_0_59.quaternion);
  }
  mesh_win_r_frame_0_59.castShadow = options.castShadow ?? true;
  mesh_win_r_frame_0_59.receiveShadow = options.receiveShadow ?? true;
  mesh_win_r_frame_0_59.userData.sculptComponent = {"id": "win_r_frame_0", "name": "Teal frame bar", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab", "attachment": null, "dimensions": {"width": 0.92, "height": 0.07, "depth": 0.08, "units": "m", "confidence": 0.8}, "transform": {"position": [0.97, 1.91, 1.18], "rotation": [-0.0, 0.0, -0.0], "scale": [0.92, 0.07, 0.08]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "win_r_frame_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "frame"}}, "material": "frame", "materialLayers": ["frame"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(63, 127, 134, 1.0)", "secondaryAlbedo": "rgba(63, 127, 134, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_win_r_frame_0_59.add(mesh_win_r_frame_0_59);
  meshes["win_r_frame_0"] = mesh_win_r_frame_0_59;
  colliders["win_r_frame_0"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["win_r_frame_0"] ??= [];
  destructionGroups["win_r_frame_0"].push(node_win_r_frame_0_59);

  const endpoint_win_r_frame_1_60 = makeAttachmentEndpoint(null);
  const node_win_r_frame_1_60 = new THREE.Group();
  node_win_r_frame_1_60.name = "Teal frame bar__pivot";
  node_win_r_frame_1_60.scale.set(1, 1, 1);
  if (endpoint_win_r_frame_1_60) {
    node_win_r_frame_1_60.position.copy(endpoint_win_r_frame_1_60.start);
    node_win_r_frame_1_60.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_win_r_frame_1_60.position.set(0.97, -1.69, 0.08);
    node_win_r_frame_1_60.rotation.set(-0.0, 0.0, -0.0);
  }
  node_win_r_frame_1_60.userData.sculptComponent = {"id": "win_r_frame_1", "name": "Teal frame bar", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "front_top", "attachment": null, "dimensions": {"width": 0.92, "height": 0.07, "depth": 0.08, "units": "m", "confidence": 0.8}, "transform": {"position": [0.97, -1.69, 0.08], "rotation": [-0.0, 0.0, -0.0], "scale": [0.92, 0.07, 0.08]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "win_r_frame_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "frame"}}, "material": "frame", "materialLayers": ["frame"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(63, 127, 134, 1.0)", "secondaryAlbedo": "rgba(63, 127, 134, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_win_r_frame_1_60.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "win_r_frame_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "frame"}};
  (nodes["front_top"] ?? root).add(node_win_r_frame_1_60);
  nodes["win_r_frame_1"] = node_win_r_frame_1_60;
  const mesh_win_r_frame_1_60Geometry = endpoint_win_r_frame_1_60
    ? new THREE.CylinderGeometry(endpoint_win_r_frame_1_60.endRadius, endpoint_win_r_frame_1_60.baseRadius, endpoint_win_r_frame_1_60.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_win_r_frame_1_60) {
    mesh_win_r_frame_1_60Geometry.scale(0.92, 0.07, 0.08);
  }
  const mesh_win_r_frame_1_60 = new THREE.Mesh(
    mesh_win_r_frame_1_60Geometry,
    materialMap["frame"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_win_r_frame_1_60.name = "Teal frame bar";
  if (endpoint_win_r_frame_1_60) {
    mesh_win_r_frame_1_60.position.copy(endpoint_win_r_frame_1_60.midpoint);
    mesh_win_r_frame_1_60.quaternion.copy(endpoint_win_r_frame_1_60.quaternion);
  }
  mesh_win_r_frame_1_60.castShadow = options.castShadow ?? true;
  mesh_win_r_frame_1_60.receiveShadow = options.receiveShadow ?? true;
  mesh_win_r_frame_1_60.userData.sculptComponent = {"id": "win_r_frame_1", "name": "Teal frame bar", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "front_top", "attachment": null, "dimensions": {"width": 0.92, "height": 0.07, "depth": 0.08, "units": "m", "confidence": 0.8}, "transform": {"position": [0.97, -1.69, 0.08], "rotation": [-0.0, 0.0, -0.0], "scale": [0.92, 0.07, 0.08]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "win_r_frame_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "frame"}}, "material": "frame", "materialLayers": ["frame"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(63, 127, 134, 1.0)", "secondaryAlbedo": "rgba(63, 127, 134, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_win_r_frame_1_60.add(mesh_win_r_frame_1_60);
  meshes["win_r_frame_1"] = mesh_win_r_frame_1_60;
  colliders["win_r_frame_1"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["win_r_frame_1"] ??= [];
  destructionGroups["win_r_frame_1"].push(node_win_r_frame_1_60);

  const endpoint_win_r_frame_2_61 = makeAttachmentEndpoint(null);
  const node_win_r_frame_2_61 = new THREE.Group();
  node_win_r_frame_2_61.name = "Teal frame bar__pivot";
  node_win_r_frame_2_61.scale.set(1, 1, 1);
  if (endpoint_win_r_frame_2_61) {
    node_win_r_frame_2_61.position.copy(endpoint_win_r_frame_2_61.start);
    node_win_r_frame_2_61.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_win_r_frame_2_61.position.set(0.545, -0.9850000000000001, 0.08);
    node_win_r_frame_2_61.rotation.set(-0.0, 0.0, -0.0);
  }
  node_win_r_frame_2_61.userData.sculptComponent = {"id": "win_r_frame_2", "name": "Teal frame bar", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "front_top", "attachment": null, "dimensions": {"width": 0.07, "height": 1.48, "depth": 0.08, "units": "m", "confidence": 0.8}, "transform": {"position": [0.545, -0.9850000000000001, 0.08], "rotation": [-0.0, 0.0, -0.0], "scale": [0.07, 1.48, 0.08]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "win_r_frame_2", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "frame"}}, "material": "frame", "materialLayers": ["frame"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(63, 127, 134, 1.0)", "secondaryAlbedo": "rgba(63, 127, 134, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_win_r_frame_2_61.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "win_r_frame_2", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "frame"}};
  (nodes["front_top"] ?? root).add(node_win_r_frame_2_61);
  nodes["win_r_frame_2"] = node_win_r_frame_2_61;
  const mesh_win_r_frame_2_61Geometry = endpoint_win_r_frame_2_61
    ? new THREE.CylinderGeometry(endpoint_win_r_frame_2_61.endRadius, endpoint_win_r_frame_2_61.baseRadius, endpoint_win_r_frame_2_61.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_win_r_frame_2_61) {
    mesh_win_r_frame_2_61Geometry.scale(0.07, 1.48, 0.08);
  }
  const mesh_win_r_frame_2_61 = new THREE.Mesh(
    mesh_win_r_frame_2_61Geometry,
    materialMap["frame"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_win_r_frame_2_61.name = "Teal frame bar";
  if (endpoint_win_r_frame_2_61) {
    mesh_win_r_frame_2_61.position.copy(endpoint_win_r_frame_2_61.midpoint);
    mesh_win_r_frame_2_61.quaternion.copy(endpoint_win_r_frame_2_61.quaternion);
  }
  mesh_win_r_frame_2_61.castShadow = options.castShadow ?? true;
  mesh_win_r_frame_2_61.receiveShadow = options.receiveShadow ?? true;
  mesh_win_r_frame_2_61.userData.sculptComponent = {"id": "win_r_frame_2", "name": "Teal frame bar", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "front_top", "attachment": null, "dimensions": {"width": 0.07, "height": 1.48, "depth": 0.08, "units": "m", "confidence": 0.8}, "transform": {"position": [0.545, -0.9850000000000001, 0.08], "rotation": [-0.0, 0.0, -0.0], "scale": [0.07, 1.48, 0.08]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "win_r_frame_2", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "frame"}}, "material": "frame", "materialLayers": ["frame"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(63, 127, 134, 1.0)", "secondaryAlbedo": "rgba(63, 127, 134, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_win_r_frame_2_61.add(mesh_win_r_frame_2_61);
  meshes["win_r_frame_2"] = mesh_win_r_frame_2_61;
  colliders["win_r_frame_2"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["win_r_frame_2"] ??= [];
  destructionGroups["win_r_frame_2"].push(node_win_r_frame_2_61);

  const endpoint_win_r_frame_3_62 = makeAttachmentEndpoint(null);
  const node_win_r_frame_3_62 = new THREE.Group();
  node_win_r_frame_3_62.name = "Teal frame bar__pivot";
  node_win_r_frame_3_62.scale.set(1, 1, 1);
  if (endpoint_win_r_frame_3_62) {
    node_win_r_frame_3_62.position.copy(endpoint_win_r_frame_3_62.start);
    node_win_r_frame_3_62.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_win_r_frame_3_62.position.set(1.395, -0.9850000000000001, 0.08);
    node_win_r_frame_3_62.rotation.set(-0.0, 0.0, -0.0);
  }
  node_win_r_frame_3_62.userData.sculptComponent = {"id": "win_r_frame_3", "name": "Teal frame bar", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "front_top", "attachment": null, "dimensions": {"width": 0.07, "height": 1.48, "depth": 0.08, "units": "m", "confidence": 0.8}, "transform": {"position": [1.395, -0.9850000000000001, 0.08], "rotation": [-0.0, 0.0, -0.0], "scale": [0.07, 1.48, 0.08]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "win_r_frame_3", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "frame"}}, "material": "frame", "materialLayers": ["frame"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(63, 127, 134, 1.0)", "secondaryAlbedo": "rgba(63, 127, 134, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_win_r_frame_3_62.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "win_r_frame_3", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "frame"}};
  (nodes["front_top"] ?? root).add(node_win_r_frame_3_62);
  nodes["win_r_frame_3"] = node_win_r_frame_3_62;
  const mesh_win_r_frame_3_62Geometry = endpoint_win_r_frame_3_62
    ? new THREE.CylinderGeometry(endpoint_win_r_frame_3_62.endRadius, endpoint_win_r_frame_3_62.baseRadius, endpoint_win_r_frame_3_62.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_win_r_frame_3_62) {
    mesh_win_r_frame_3_62Geometry.scale(0.07, 1.48, 0.08);
  }
  const mesh_win_r_frame_3_62 = new THREE.Mesh(
    mesh_win_r_frame_3_62Geometry,
    materialMap["frame"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_win_r_frame_3_62.name = "Teal frame bar";
  if (endpoint_win_r_frame_3_62) {
    mesh_win_r_frame_3_62.position.copy(endpoint_win_r_frame_3_62.midpoint);
    mesh_win_r_frame_3_62.quaternion.copy(endpoint_win_r_frame_3_62.quaternion);
  }
  mesh_win_r_frame_3_62.castShadow = options.castShadow ?? true;
  mesh_win_r_frame_3_62.receiveShadow = options.receiveShadow ?? true;
  mesh_win_r_frame_3_62.userData.sculptComponent = {"id": "win_r_frame_3", "name": "Teal frame bar", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "front_top", "attachment": null, "dimensions": {"width": 0.07, "height": 1.48, "depth": 0.08, "units": "m", "confidence": 0.8}, "transform": {"position": [1.395, -0.9850000000000001, 0.08], "rotation": [-0.0, 0.0, -0.0], "scale": [0.07, 1.48, 0.08]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "win_r_frame_3", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "frame"}}, "material": "frame", "materialLayers": ["frame"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(63, 127, 134, 1.0)", "secondaryAlbedo": "rgba(63, 127, 134, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_win_r_frame_3_62.add(mesh_win_r_frame_3_62);
  meshes["win_r_frame_3"] = mesh_win_r_frame_3_62;
  colliders["win_r_frame_3"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["win_r_frame_3"] ??= [];
  destructionGroups["win_r_frame_3"].push(node_win_r_frame_3_62);

  const endpoint_interior_63 = makeAttachmentEndpoint(null);
  const node_interior_63 = new THREE.Group();
  node_interior_63.name = "Interior back wall__pivot";
  node_interior_63.scale.set(1, 1, 1);
  if (endpoint_interior_63) {
    node_interior_63.position.copy(endpoint_interior_63.start);
    node_interior_63.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_interior_63.position.set(0.0, -0.06499999999999995, 0.1200000000000001);
    node_interior_63.rotation.set(-0.0, 0.0, -0.0);
  }
  node_interior_63.userData.sculptComponent = {"id": "interior", "name": "Interior back wall", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "wall_back", "attachment": null, "dimensions": {"width": 3.2, "height": 2.2, "depth": 0.02, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, -0.06499999999999995, 0.1200000000000001], "rotation": [-0.0, 0.0, -0.0], "scale": [3.2, 2.2, 0.02]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "interior", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "interior"}}, "material": "interior", "materialLayers": ["interior"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(201, 207, 207, 1.0)", "secondaryAlbedo": "rgba(201, 207, 207, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}, "uvContract": {"status": "unwrapped", "strategy": "generated procedural coordinates", "materialId": "interior"}, "materialRegions": [{"regionId": "interior", "materialId": "interior", "profileId": "stone.natural", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/24-interior.png", "bbox": {"x": 360, "y": 260, "width": 20, "height": 20}, "sourceWidth": 768, "sourceHeight": 512, "loaderWarnings": [], "coverage": 0.001}}]};
  node_interior_63.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "interior", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "interior"}};
  (nodes["wall_back"] ?? root).add(node_interior_63);
  nodes["interior"] = node_interior_63;
  const mesh_interior_63Geometry = endpoint_interior_63
    ? new THREE.CylinderGeometry(endpoint_interior_63.endRadius, endpoint_interior_63.baseRadius, endpoint_interior_63.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_interior_63) {
    mesh_interior_63Geometry.scale(3.2, 2.2, 0.02);
  }
  const mesh_interior_63 = new THREE.Mesh(
    mesh_interior_63Geometry,
    materialMap["interior"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_interior_63.name = "Interior back wall";
  if (endpoint_interior_63) {
    mesh_interior_63.position.copy(endpoint_interior_63.midpoint);
    mesh_interior_63.quaternion.copy(endpoint_interior_63.quaternion);
  }
  mesh_interior_63.castShadow = options.castShadow ?? true;
  mesh_interior_63.receiveShadow = options.receiveShadow ?? true;
  mesh_interior_63.userData.sculptComponent = {"id": "interior", "name": "Interior back wall", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "wall_back", "attachment": null, "dimensions": {"width": 3.2, "height": 2.2, "depth": 0.02, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, -0.06499999999999995, 0.1200000000000001], "rotation": [-0.0, 0.0, -0.0], "scale": [3.2, 2.2, 0.02]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "interior", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "interior"}}, "material": "interior", "materialLayers": ["interior"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.02, "normalPattern": "trowelled stucco relief", "displacementPattern": "fine plaster grain", "occlusionPattern": "cavity AO at wall base and under cornice", "edgeWearPattern": "chipped plaster on corners", "notes": "stone surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(201, 207, 207, 1.0)", "secondaryAlbedo": "rgba(201, 207, 207, 1.0)", "materialClass": "stone", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}, "uvContract": {"status": "unwrapped", "strategy": "generated procedural coordinates", "materialId": "interior"}, "materialRegions": [{"regionId": "interior", "materialId": "interior", "profileId": "stone.natural", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/24-interior.png", "bbox": {"x": 360, "y": 260, "width": 20, "height": 20}, "sourceWidth": 768, "sourceHeight": 512, "loaderWarnings": [], "coverage": 0.001}}]};
  node_interior_63.add(mesh_interior_63);
  meshes["interior"] = mesh_interior_63;
  colliders["interior"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["interior"] ??= [];
  destructionGroups["interior"].push(node_interior_63);

  const endpoint_exam_top_64 = makeAttachmentEndpoint(null);
  const node_exam_top_64 = new THREE.Group();
  node_exam_top_64.name = "Stainless exam table top__pivot";
  node_exam_top_64.scale.set(1, 1, 1);
  if (endpoint_exam_top_64) {
    node_exam_top_64.position.copy(endpoint_exam_top_64.start);
    node_exam_top_64.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_exam_top_64.position.set(-0.95, 1.055, 0.29999999999999993);
    node_exam_top_64.rotation.set(-0.0, 0.0, -0.0);
  }
  node_exam_top_64.userData.sculptComponent = {"id": "exam_top", "name": "Stainless exam table top", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab", "attachment": null, "dimensions": {"width": 0.95, "height": 0.06, "depth": 0.5, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.95, 1.055, 0.29999999999999993], "rotation": [-0.0, 0.0, -0.0], "scale": [0.95, 0.06, 0.5]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "exam_top", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "steel"}}, "material": "steel", "materialLayers": ["steel"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(199, 204, 208, 1.0)", "secondaryAlbedo": "rgba(199, 204, 208, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}, "uvContract": {"status": "unwrapped", "strategy": "generated procedural coordinates", "materialId": "steel"}, "materialRegions": [{"regionId": "steel", "materialId": "steel", "profileId": "metal.steel-brushed", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/12-steel.png", "bbox": {"x": 220, "y": 332, "width": 50, "height": 8}, "sourceWidth": 768, "sourceHeight": 512, "loaderWarnings": [], "coverage": 0.001}}]};
  node_exam_top_64.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "exam_top", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "steel"}};
  (nodes["slab"] ?? root).add(node_exam_top_64);
  nodes["exam_top"] = node_exam_top_64;
  const mesh_exam_top_64Geometry = endpoint_exam_top_64
    ? new THREE.CylinderGeometry(endpoint_exam_top_64.endRadius, endpoint_exam_top_64.baseRadius, endpoint_exam_top_64.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_exam_top_64) {
    mesh_exam_top_64Geometry.scale(0.95, 0.06, 0.5);
  }
  const mesh_exam_top_64 = new THREE.Mesh(
    mesh_exam_top_64Geometry,
    materialMap["steel"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_exam_top_64.name = "Stainless exam table top";
  if (endpoint_exam_top_64) {
    mesh_exam_top_64.position.copy(endpoint_exam_top_64.midpoint);
    mesh_exam_top_64.quaternion.copy(endpoint_exam_top_64.quaternion);
  }
  mesh_exam_top_64.castShadow = options.castShadow ?? true;
  mesh_exam_top_64.receiveShadow = options.receiveShadow ?? true;
  mesh_exam_top_64.userData.sculptComponent = {"id": "exam_top", "name": "Stainless exam table top", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab", "attachment": null, "dimensions": {"width": 0.95, "height": 0.06, "depth": 0.5, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.95, 1.055, 0.29999999999999993], "rotation": [-0.0, 0.0, -0.0], "scale": [0.95, 0.06, 0.5]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "exam_top", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "steel"}}, "material": "steel", "materialLayers": ["steel"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(199, 204, 208, 1.0)", "secondaryAlbedo": "rgba(199, 204, 208, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}, "uvContract": {"status": "unwrapped", "strategy": "generated procedural coordinates", "materialId": "steel"}, "materialRegions": [{"regionId": "steel", "materialId": "steel", "profileId": "metal.steel-brushed", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/12-steel.png", "bbox": {"x": 220, "y": 332, "width": 50, "height": 8}, "sourceWidth": 768, "sourceHeight": 512, "loaderWarnings": [], "coverage": 0.001}}]};
  node_exam_top_64.add(mesh_exam_top_64);
  meshes["exam_top"] = mesh_exam_top_64;
  colliders["exam_top"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["exam_top"] ??= [];
  destructionGroups["exam_top"].push(node_exam_top_64);

  const attachment_exam_leg_0_65 = {"parentId": "exam_top", "parentSocket": "exam_top-surface", "localStart": [-0.41999999999999993, -0.95, -0.20000000000000007], "localEnd": [-0.41999999999999993, -0.02999999999999986, -0.20000000000000007], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.02, "endRadius": 0.02, "evidenceRefs": ["full-object"]};
  const endpoint_exam_leg_0_65 = makeAttachmentEndpoint(attachment_exam_leg_0_65);
  const node_exam_leg_0_65 = new THREE.Group();
  node_exam_leg_0_65.name = "Exam table leg__pivot";
  node_exam_leg_0_65.scale.set(1, 1, 1);
  if (endpoint_exam_leg_0_65) {
    node_exam_leg_0_65.position.copy(endpoint_exam_leg_0_65.start);
    node_exam_leg_0_65.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_exam_leg_0_65.position.set(-0.41999999999999993, -0.4899999999999999, -0.20000000000000007);
    node_exam_leg_0_65.rotation.set(0.0, 0.0, 0.0);
  }
  node_exam_leg_0_65.userData.sculptComponent = {"id": "exam_leg_0", "name": "Exam table leg", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "exam_top", "attachment": {"parentId": "exam_top", "parentSocket": "exam_top-surface", "localStart": [-0.41999999999999993, -0.95, -0.20000000000000007], "localEnd": [-0.41999999999999993, -0.02999999999999986, -0.20000000000000007], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.02, "endRadius": 0.02, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.04, "height": 0.92, "depth": 0.04, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.41999999999999993, -0.4899999999999999, -0.20000000000000007], "rotation": [0, 0, 0], "scale": [0.04, 0.92, 0.04]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "exam_leg_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "steel"}}, "material": "steel", "materialLayers": ["steel"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(199, 204, 208, 1.0)", "secondaryAlbedo": "rgba(199, 204, 208, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_exam_leg_0_65.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "exam_leg_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "steel"}};
  (nodes["exam_top"] ?? root).add(node_exam_leg_0_65);
  nodes["exam_leg_0"] = node_exam_leg_0_65;
  const mesh_exam_leg_0_65Geometry = endpoint_exam_leg_0_65
    ? new THREE.CylinderGeometry(endpoint_exam_leg_0_65.endRadius, endpoint_exam_leg_0_65.baseRadius, endpoint_exam_leg_0_65.length, 16, 6)
    : new THREE.CylinderGeometry(0.5, 0.5, 1, 24, 8);
  if (!endpoint_exam_leg_0_65) {
    mesh_exam_leg_0_65Geometry.scale(0.04, 0.92, 0.04);
  }
  const mesh_exam_leg_0_65 = new THREE.Mesh(
    mesh_exam_leg_0_65Geometry,
    materialMap["steel"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_exam_leg_0_65.name = "Exam table leg";
  if (endpoint_exam_leg_0_65) {
    mesh_exam_leg_0_65.position.copy(endpoint_exam_leg_0_65.midpoint);
    mesh_exam_leg_0_65.quaternion.copy(endpoint_exam_leg_0_65.quaternion);
  }
  mesh_exam_leg_0_65.castShadow = options.castShadow ?? true;
  mesh_exam_leg_0_65.receiveShadow = options.receiveShadow ?? true;
  mesh_exam_leg_0_65.userData.sculptComponent = {"id": "exam_leg_0", "name": "Exam table leg", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "exam_top", "attachment": {"parentId": "exam_top", "parentSocket": "exam_top-surface", "localStart": [-0.41999999999999993, -0.95, -0.20000000000000007], "localEnd": [-0.41999999999999993, -0.02999999999999986, -0.20000000000000007], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.02, "endRadius": 0.02, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.04, "height": 0.92, "depth": 0.04, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.41999999999999993, -0.4899999999999999, -0.20000000000000007], "rotation": [0, 0, 0], "scale": [0.04, 0.92, 0.04]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "exam_leg_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "steel"}}, "material": "steel", "materialLayers": ["steel"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(199, 204, 208, 1.0)", "secondaryAlbedo": "rgba(199, 204, 208, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_exam_leg_0_65.add(mesh_exam_leg_0_65);
  meshes["exam_leg_0"] = mesh_exam_leg_0_65;
  colliders["exam_leg_0"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["exam_leg_0"] ??= [];
  destructionGroups["exam_leg_0"].push(node_exam_leg_0_65);

  const attachment_exam_leg_1_66 = {"parentId": "exam_top", "parentSocket": "exam_top-surface", "localStart": [0.41999999999999993, -0.95, -0.20000000000000007], "localEnd": [0.41999999999999993, -0.02999999999999986, -0.20000000000000007], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.02, "endRadius": 0.02, "evidenceRefs": ["full-object"]};
  const endpoint_exam_leg_1_66 = makeAttachmentEndpoint(attachment_exam_leg_1_66);
  const node_exam_leg_1_66 = new THREE.Group();
  node_exam_leg_1_66.name = "Exam table leg__pivot";
  node_exam_leg_1_66.scale.set(1, 1, 1);
  if (endpoint_exam_leg_1_66) {
    node_exam_leg_1_66.position.copy(endpoint_exam_leg_1_66.start);
    node_exam_leg_1_66.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_exam_leg_1_66.position.set(0.41999999999999993, -0.4899999999999999, -0.20000000000000007);
    node_exam_leg_1_66.rotation.set(0.0, 0.0, 0.0);
  }
  node_exam_leg_1_66.userData.sculptComponent = {"id": "exam_leg_1", "name": "Exam table leg", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "exam_top", "attachment": {"parentId": "exam_top", "parentSocket": "exam_top-surface", "localStart": [0.41999999999999993, -0.95, -0.20000000000000007], "localEnd": [0.41999999999999993, -0.02999999999999986, -0.20000000000000007], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.02, "endRadius": 0.02, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.04, "height": 0.92, "depth": 0.04, "units": "m", "confidence": 0.8}, "transform": {"position": [0.41999999999999993, -0.4899999999999999, -0.20000000000000007], "rotation": [0, 0, 0], "scale": [0.04, 0.92, 0.04]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "exam_leg_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "steel"}}, "material": "steel", "materialLayers": ["steel"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(199, 204, 208, 1.0)", "secondaryAlbedo": "rgba(199, 204, 208, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_exam_leg_1_66.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "exam_leg_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "steel"}};
  (nodes["exam_top"] ?? root).add(node_exam_leg_1_66);
  nodes["exam_leg_1"] = node_exam_leg_1_66;
  const mesh_exam_leg_1_66Geometry = endpoint_exam_leg_1_66
    ? new THREE.CylinderGeometry(endpoint_exam_leg_1_66.endRadius, endpoint_exam_leg_1_66.baseRadius, endpoint_exam_leg_1_66.length, 16, 6)
    : new THREE.CylinderGeometry(0.5, 0.5, 1, 24, 8);
  if (!endpoint_exam_leg_1_66) {
    mesh_exam_leg_1_66Geometry.scale(0.04, 0.92, 0.04);
  }
  const mesh_exam_leg_1_66 = new THREE.Mesh(
    mesh_exam_leg_1_66Geometry,
    materialMap["steel"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_exam_leg_1_66.name = "Exam table leg";
  if (endpoint_exam_leg_1_66) {
    mesh_exam_leg_1_66.position.copy(endpoint_exam_leg_1_66.midpoint);
    mesh_exam_leg_1_66.quaternion.copy(endpoint_exam_leg_1_66.quaternion);
  }
  mesh_exam_leg_1_66.castShadow = options.castShadow ?? true;
  mesh_exam_leg_1_66.receiveShadow = options.receiveShadow ?? true;
  mesh_exam_leg_1_66.userData.sculptComponent = {"id": "exam_leg_1", "name": "Exam table leg", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "exam_top", "attachment": {"parentId": "exam_top", "parentSocket": "exam_top-surface", "localStart": [0.41999999999999993, -0.95, -0.20000000000000007], "localEnd": [0.41999999999999993, -0.02999999999999986, -0.20000000000000007], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.02, "endRadius": 0.02, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.04, "height": 0.92, "depth": 0.04, "units": "m", "confidence": 0.8}, "transform": {"position": [0.41999999999999993, -0.4899999999999999, -0.20000000000000007], "rotation": [0, 0, 0], "scale": [0.04, 0.92, 0.04]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "exam_leg_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "steel"}}, "material": "steel", "materialLayers": ["steel"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(199, 204, 208, 1.0)", "secondaryAlbedo": "rgba(199, 204, 208, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_exam_leg_1_66.add(mesh_exam_leg_1_66);
  meshes["exam_leg_1"] = mesh_exam_leg_1_66;
  colliders["exam_leg_1"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["exam_leg_1"] ??= [];
  destructionGroups["exam_leg_1"].push(node_exam_leg_1_66);

  const attachment_exam_leg_2_67 = {"parentId": "exam_top", "parentSocket": "exam_top-surface", "localStart": [-0.41999999999999993, -0.95, 0.20000000000000007], "localEnd": [-0.41999999999999993, -0.02999999999999986, 0.20000000000000007], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.02, "endRadius": 0.02, "evidenceRefs": ["full-object"]};
  const endpoint_exam_leg_2_67 = makeAttachmentEndpoint(attachment_exam_leg_2_67);
  const node_exam_leg_2_67 = new THREE.Group();
  node_exam_leg_2_67.name = "Exam table leg__pivot";
  node_exam_leg_2_67.scale.set(1, 1, 1);
  if (endpoint_exam_leg_2_67) {
    node_exam_leg_2_67.position.copy(endpoint_exam_leg_2_67.start);
    node_exam_leg_2_67.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_exam_leg_2_67.position.set(-0.41999999999999993, -0.4899999999999999, 0.20000000000000007);
    node_exam_leg_2_67.rotation.set(0.0, 0.0, 0.0);
  }
  node_exam_leg_2_67.userData.sculptComponent = {"id": "exam_leg_2", "name": "Exam table leg", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "exam_top", "attachment": {"parentId": "exam_top", "parentSocket": "exam_top-surface", "localStart": [-0.41999999999999993, -0.95, 0.20000000000000007], "localEnd": [-0.41999999999999993, -0.02999999999999986, 0.20000000000000007], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.02, "endRadius": 0.02, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.04, "height": 0.92, "depth": 0.04, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.41999999999999993, -0.4899999999999999, 0.20000000000000007], "rotation": [0, 0, 0], "scale": [0.04, 0.92, 0.04]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "exam_leg_2", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "steel"}}, "material": "steel", "materialLayers": ["steel"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(199, 204, 208, 1.0)", "secondaryAlbedo": "rgba(199, 204, 208, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_exam_leg_2_67.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "exam_leg_2", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "steel"}};
  (nodes["exam_top"] ?? root).add(node_exam_leg_2_67);
  nodes["exam_leg_2"] = node_exam_leg_2_67;
  const mesh_exam_leg_2_67Geometry = endpoint_exam_leg_2_67
    ? new THREE.CylinderGeometry(endpoint_exam_leg_2_67.endRadius, endpoint_exam_leg_2_67.baseRadius, endpoint_exam_leg_2_67.length, 16, 6)
    : new THREE.CylinderGeometry(0.5, 0.5, 1, 24, 8);
  if (!endpoint_exam_leg_2_67) {
    mesh_exam_leg_2_67Geometry.scale(0.04, 0.92, 0.04);
  }
  const mesh_exam_leg_2_67 = new THREE.Mesh(
    mesh_exam_leg_2_67Geometry,
    materialMap["steel"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_exam_leg_2_67.name = "Exam table leg";
  if (endpoint_exam_leg_2_67) {
    mesh_exam_leg_2_67.position.copy(endpoint_exam_leg_2_67.midpoint);
    mesh_exam_leg_2_67.quaternion.copy(endpoint_exam_leg_2_67.quaternion);
  }
  mesh_exam_leg_2_67.castShadow = options.castShadow ?? true;
  mesh_exam_leg_2_67.receiveShadow = options.receiveShadow ?? true;
  mesh_exam_leg_2_67.userData.sculptComponent = {"id": "exam_leg_2", "name": "Exam table leg", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "exam_top", "attachment": {"parentId": "exam_top", "parentSocket": "exam_top-surface", "localStart": [-0.41999999999999993, -0.95, 0.20000000000000007], "localEnd": [-0.41999999999999993, -0.02999999999999986, 0.20000000000000007], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.02, "endRadius": 0.02, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.04, "height": 0.92, "depth": 0.04, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.41999999999999993, -0.4899999999999999, 0.20000000000000007], "rotation": [0, 0, 0], "scale": [0.04, 0.92, 0.04]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "exam_leg_2", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "steel"}}, "material": "steel", "materialLayers": ["steel"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(199, 204, 208, 1.0)", "secondaryAlbedo": "rgba(199, 204, 208, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_exam_leg_2_67.add(mesh_exam_leg_2_67);
  meshes["exam_leg_2"] = mesh_exam_leg_2_67;
  colliders["exam_leg_2"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["exam_leg_2"] ??= [];
  destructionGroups["exam_leg_2"].push(node_exam_leg_2_67);

  const attachment_exam_leg_3_68 = {"parentId": "exam_top", "parentSocket": "exam_top-surface", "localStart": [0.41999999999999993, -0.95, 0.20000000000000007], "localEnd": [0.41999999999999993, -0.02999999999999986, 0.20000000000000007], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.02, "endRadius": 0.02, "evidenceRefs": ["full-object"]};
  const endpoint_exam_leg_3_68 = makeAttachmentEndpoint(attachment_exam_leg_3_68);
  const node_exam_leg_3_68 = new THREE.Group();
  node_exam_leg_3_68.name = "Exam table leg__pivot";
  node_exam_leg_3_68.scale.set(1, 1, 1);
  if (endpoint_exam_leg_3_68) {
    node_exam_leg_3_68.position.copy(endpoint_exam_leg_3_68.start);
    node_exam_leg_3_68.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_exam_leg_3_68.position.set(0.41999999999999993, -0.4899999999999999, 0.20000000000000007);
    node_exam_leg_3_68.rotation.set(0.0, 0.0, 0.0);
  }
  node_exam_leg_3_68.userData.sculptComponent = {"id": "exam_leg_3", "name": "Exam table leg", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "exam_top", "attachment": {"parentId": "exam_top", "parentSocket": "exam_top-surface", "localStart": [0.41999999999999993, -0.95, 0.20000000000000007], "localEnd": [0.41999999999999993, -0.02999999999999986, 0.20000000000000007], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.02, "endRadius": 0.02, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.04, "height": 0.92, "depth": 0.04, "units": "m", "confidence": 0.8}, "transform": {"position": [0.41999999999999993, -0.4899999999999999, 0.20000000000000007], "rotation": [0, 0, 0], "scale": [0.04, 0.92, 0.04]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "exam_leg_3", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "steel"}}, "material": "steel", "materialLayers": ["steel"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(199, 204, 208, 1.0)", "secondaryAlbedo": "rgba(199, 204, 208, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_exam_leg_3_68.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "exam_leg_3", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "steel"}};
  (nodes["exam_top"] ?? root).add(node_exam_leg_3_68);
  nodes["exam_leg_3"] = node_exam_leg_3_68;
  const mesh_exam_leg_3_68Geometry = endpoint_exam_leg_3_68
    ? new THREE.CylinderGeometry(endpoint_exam_leg_3_68.endRadius, endpoint_exam_leg_3_68.baseRadius, endpoint_exam_leg_3_68.length, 16, 6)
    : new THREE.CylinderGeometry(0.5, 0.5, 1, 24, 8);
  if (!endpoint_exam_leg_3_68) {
    mesh_exam_leg_3_68Geometry.scale(0.04, 0.92, 0.04);
  }
  const mesh_exam_leg_3_68 = new THREE.Mesh(
    mesh_exam_leg_3_68Geometry,
    materialMap["steel"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_exam_leg_3_68.name = "Exam table leg";
  if (endpoint_exam_leg_3_68) {
    mesh_exam_leg_3_68.position.copy(endpoint_exam_leg_3_68.midpoint);
    mesh_exam_leg_3_68.quaternion.copy(endpoint_exam_leg_3_68.quaternion);
  }
  mesh_exam_leg_3_68.castShadow = options.castShadow ?? true;
  mesh_exam_leg_3_68.receiveShadow = options.receiveShadow ?? true;
  mesh_exam_leg_3_68.userData.sculptComponent = {"id": "exam_leg_3", "name": "Exam table leg", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "exam_top", "attachment": {"parentId": "exam_top", "parentSocket": "exam_top-surface", "localStart": [0.41999999999999993, -0.95, 0.20000000000000007], "localEnd": [0.41999999999999993, -0.02999999999999986, 0.20000000000000007], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.02, "endRadius": 0.02, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.04, "height": 0.92, "depth": 0.04, "units": "m", "confidence": 0.8}, "transform": {"position": [0.41999999999999993, -0.4899999999999999, 0.20000000000000007], "rotation": [0, 0, 0], "scale": [0.04, 0.92, 0.04]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "exam_leg_3", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "steel"}}, "material": "steel", "materialLayers": ["steel"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(199, 204, 208, 1.0)", "secondaryAlbedo": "rgba(199, 204, 208, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_exam_leg_3_68.add(mesh_exam_leg_3_68);
  meshes["exam_leg_3"] = mesh_exam_leg_3_68;
  colliders["exam_leg_3"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["exam_leg_3"] ??= [];
  destructionGroups["exam_leg_3"].push(node_exam_leg_3_68);

  const attachment_lamp_arm_69 = {"parentId": "exam_top", "parentSocket": "exam_top-surface", "localStart": [-0.43865606199840196, 0.013399053262318272, 0.0], "localEnd": [-0.2613439380015982, 0.5866009467376818, 0.0], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.015, "endRadius": 0.015, "evidenceRefs": ["full-object"]};
  const endpoint_lamp_arm_69 = makeAttachmentEndpoint(attachment_lamp_arm_69);
  const node_lamp_arm_69 = new THREE.Group();
  node_lamp_arm_69.name = "Exam lamp arm__pivot";
  node_lamp_arm_69.scale.set(1, 1, 1);
  if (endpoint_lamp_arm_69) {
    node_lamp_arm_69.position.copy(endpoint_lamp_arm_69.start);
    node_lamp_arm_69.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_lamp_arm_69.position.set(-0.3500000000000001, 0.30000000000000004, 0.0);
    node_lamp_arm_69.rotation.set(0.0, 0.0, 0.0);
  }
  node_lamp_arm_69.userData.sculptComponent = {"id": "lamp_arm", "name": "Exam lamp arm", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "exam_top", "attachment": {"parentId": "exam_top", "parentSocket": "exam_top-surface", "localStart": [-0.43865606199840196, 0.013399053262318272, 0.0], "localEnd": [-0.2613439380015982, 0.5866009467376818, 0.0], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.015, "endRadius": 0.015, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.03, "height": 0.6, "depth": 0.03, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.3500000000000001, 0.30000000000000004, 0.0], "rotation": [0, 0, 0], "scale": [0.03, 0.6, 0.03]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "lamp_arm", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "steel"}}, "material": "steel", "materialLayers": ["steel"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(199, 204, 208, 1.0)", "secondaryAlbedo": "rgba(199, 204, 208, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_lamp_arm_69.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "lamp_arm", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "steel"}};
  (nodes["exam_top"] ?? root).add(node_lamp_arm_69);
  nodes["lamp_arm"] = node_lamp_arm_69;
  const mesh_lamp_arm_69Geometry = endpoint_lamp_arm_69
    ? new THREE.CylinderGeometry(endpoint_lamp_arm_69.endRadius, endpoint_lamp_arm_69.baseRadius, endpoint_lamp_arm_69.length, 16, 6)
    : new THREE.CylinderGeometry(0.5, 0.5, 1, 24, 8);
  if (!endpoint_lamp_arm_69) {
    mesh_lamp_arm_69Geometry.scale(0.03, 0.6, 0.03);
  }
  const mesh_lamp_arm_69 = new THREE.Mesh(
    mesh_lamp_arm_69Geometry,
    materialMap["steel"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_lamp_arm_69.name = "Exam lamp arm";
  if (endpoint_lamp_arm_69) {
    mesh_lamp_arm_69.position.copy(endpoint_lamp_arm_69.midpoint);
    mesh_lamp_arm_69.quaternion.copy(endpoint_lamp_arm_69.quaternion);
  }
  mesh_lamp_arm_69.castShadow = options.castShadow ?? true;
  mesh_lamp_arm_69.receiveShadow = options.receiveShadow ?? true;
  mesh_lamp_arm_69.userData.sculptComponent = {"id": "lamp_arm", "name": "Exam lamp arm", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "exam_top", "attachment": {"parentId": "exam_top", "parentSocket": "exam_top-surface", "localStart": [-0.43865606199840196, 0.013399053262318272, 0.0], "localEnd": [-0.2613439380015982, 0.5866009467376818, 0.0], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.015, "endRadius": 0.015, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.03, "height": 0.6, "depth": 0.03, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.3500000000000001, 0.30000000000000004, 0.0], "rotation": [0, 0, 0], "scale": [0.03, 0.6, 0.03]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "lamp_arm", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "steel"}}, "material": "steel", "materialLayers": ["steel"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(199, 204, 208, 1.0)", "secondaryAlbedo": "rgba(199, 204, 208, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_lamp_arm_69.add(mesh_lamp_arm_69);
  meshes["lamp_arm"] = mesh_lamp_arm_69;
  colliders["lamp_arm"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["lamp_arm"] ??= [];
  destructionGroups["lamp_arm"].push(node_lamp_arm_69);

  const attachment_lamp_head_70 = {"parentId": "exam_top", "parentSocket": "exam_top-surface", "localStart": [-0.1110970310634474, 0.5321788385892303, 0.0], "localEnd": [-0.2289029689365529, 0.6078211614107698, 0.0], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.09, "endRadius": 0.09, "evidenceRefs": ["full-object"]};
  const endpoint_lamp_head_70 = makeAttachmentEndpoint(attachment_lamp_head_70);
  const node_lamp_head_70 = new THREE.Group();
  node_lamp_head_70.name = "Exam lamp shade__pivot";
  node_lamp_head_70.scale.set(1, 1, 1);
  if (endpoint_lamp_head_70) {
    node_lamp_head_70.position.copy(endpoint_lamp_head_70.start);
    node_lamp_head_70.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_lamp_head_70.position.set(-0.17000000000000015, 0.5700000000000001, 0.0);
    node_lamp_head_70.rotation.set(0.0, 0.0, 0.0);
  }
  node_lamp_head_70.userData.sculptComponent = {"id": "lamp_head", "name": "Exam lamp shade", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "exam_top", "attachment": {"parentId": "exam_top", "parentSocket": "exam_top-surface", "localStart": [-0.1110970310634474, 0.5321788385892303, 0.0], "localEnd": [-0.2289029689365529, 0.6078211614107698, 0.0], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.09, "endRadius": 0.09, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.18, "height": 0.14, "depth": 0.18, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.17000000000000015, 0.5700000000000001, 0.0], "rotation": [0, 0, 0], "scale": [0.18, 0.14, 0.18]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "lamp_head", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "steel"}}, "material": "steel", "materialLayers": ["steel"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(199, 204, 208, 1.0)", "secondaryAlbedo": "rgba(199, 204, 208, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_lamp_head_70.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "lamp_head", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "steel"}};
  (nodes["exam_top"] ?? root).add(node_lamp_head_70);
  nodes["lamp_head"] = node_lamp_head_70;
  const mesh_lamp_head_70Geometry = endpoint_lamp_head_70
    ? new THREE.CylinderGeometry(endpoint_lamp_head_70.endRadius, endpoint_lamp_head_70.baseRadius, endpoint_lamp_head_70.length, 16, 6)
    : new THREE.CylinderGeometry(0.5, 0.5, 1, 24, 8);
  if (!endpoint_lamp_head_70) {
    mesh_lamp_head_70Geometry.scale(0.18, 0.14, 0.18);
  }
  const mesh_lamp_head_70 = new THREE.Mesh(
    mesh_lamp_head_70Geometry,
    materialMap["steel"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_lamp_head_70.name = "Exam lamp shade";
  if (endpoint_lamp_head_70) {
    mesh_lamp_head_70.position.copy(endpoint_lamp_head_70.midpoint);
    mesh_lamp_head_70.quaternion.copy(endpoint_lamp_head_70.quaternion);
  }
  mesh_lamp_head_70.castShadow = options.castShadow ?? true;
  mesh_lamp_head_70.receiveShadow = options.receiveShadow ?? true;
  mesh_lamp_head_70.userData.sculptComponent = {"id": "lamp_head", "name": "Exam lamp shade", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "exam_top", "attachment": {"parentId": "exam_top", "parentSocket": "exam_top-surface", "localStart": [-0.1110970310634474, 0.5321788385892303, 0.0], "localEnd": [-0.2289029689365529, 0.6078211614107698, 0.0], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.09, "endRadius": 0.09, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.18, "height": 0.14, "depth": 0.18, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.17000000000000015, 0.5700000000000001, 0.0], "rotation": [0, 0, 0], "scale": [0.18, 0.14, 0.18]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "lamp_head", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "steel"}}, "material": "steel", "materialLayers": ["steel"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(199, 204, 208, 1.0)", "secondaryAlbedo": "rgba(199, 204, 208, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_lamp_head_70.add(mesh_lamp_head_70);
  meshes["lamp_head"] = mesh_lamp_head_70;
  colliders["lamp_head"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["lamp_head"] ??= [];
  destructionGroups["lamp_head"].push(node_lamp_head_70);

  const endpoint_poster_71 = makeAttachmentEndpoint(null);
  const node_poster_71 = new THREE.Group();
  node_poster_71.name = "Anatomy wall chart__pivot";
  node_poster_71.scale.set(1, 1, 1);
  if (endpoint_poster_71) {
    node_poster_71.position.copy(endpoint_poster_71.start);
    node_poster_71.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_poster_71.position.set(-0.75, 0.34999999999999987, 0.020000000000000018);
    node_poster_71.rotation.set(-0.0, 0.0, -0.0);
  }
  node_poster_71.userData.sculptComponent = {"id": "poster", "name": "Anatomy wall chart", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "interior", "attachment": null, "dimensions": {"width": 0.7, "height": 0.55, "depth": 0.02, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.75, 0.34999999999999987, 0.020000000000000018], "rotation": [-0.0, 0.0, -0.0], "scale": [0.7, 0.55, 0.02]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "poster", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "poster"}}, "material": "poster", "materialLayers": ["poster"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(217, 196, 154, 1.0)", "secondaryAlbedo": "rgba(217, 196, 154, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}, "uvContract": {"status": "unwrapped", "strategy": "generated procedural coordinates", "materialId": "poster"}, "materialRegions": [{"regionId": "poster", "materialId": "poster", "profileId": "wood.unfinished", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/23-poster.png", "bbox": {"x": 275, "y": 255, "width": 30, "height": 25}, "sourceWidth": 768, "sourceHeight": 512, "loaderWarnings": [], "coverage": 0.0019}}]};
  node_poster_71.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "poster", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "poster"}};
  (nodes["interior"] ?? root).add(node_poster_71);
  nodes["poster"] = node_poster_71;
  const mesh_poster_71Geometry = endpoint_poster_71
    ? new THREE.CylinderGeometry(endpoint_poster_71.endRadius, endpoint_poster_71.baseRadius, endpoint_poster_71.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_poster_71) {
    mesh_poster_71Geometry.scale(0.7, 0.55, 0.02);
  }
  const mesh_poster_71 = new THREE.Mesh(
    mesh_poster_71Geometry,
    materialMap["poster"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_poster_71.name = "Anatomy wall chart";
  if (endpoint_poster_71) {
    mesh_poster_71.position.copy(endpoint_poster_71.midpoint);
    mesh_poster_71.quaternion.copy(endpoint_poster_71.quaternion);
  }
  mesh_poster_71.castShadow = options.castShadow ?? true;
  mesh_poster_71.receiveShadow = options.receiveShadow ?? true;
  mesh_poster_71.userData.sculptComponent = {"id": "poster", "name": "Anatomy wall chart", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "interior", "attachment": null, "dimensions": {"width": 0.7, "height": 0.55, "depth": 0.02, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.75, 0.34999999999999987, 0.020000000000000018], "rotation": [-0.0, 0.0, -0.0], "scale": [0.7, 0.55, 0.02]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "poster", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "poster"}}, "material": "poster", "materialLayers": ["poster"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(217, 196, 154, 1.0)", "secondaryAlbedo": "rgba(217, 196, 154, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}, "uvContract": {"status": "unwrapped", "strategy": "generated procedural coordinates", "materialId": "poster"}, "materialRegions": [{"regionId": "poster", "materialId": "poster", "profileId": "wood.unfinished", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/23-poster.png", "bbox": {"x": 275, "y": 255, "width": 30, "height": 25}, "sourceWidth": 768, "sourceHeight": 512, "loaderWarnings": [], "coverage": 0.0019}}]};
  node_poster_71.add(mesh_poster_71);
  meshes["poster"] = mesh_poster_71;
  colliders["poster"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["poster"] ??= [];
  destructionGroups["poster"].push(node_poster_71);

  const attachment_stool_seat_72 = {"parentId": "slab", "parentSocket": "slab-surface", "localStart": [0.15, 0.56, -0.19999999999999996], "localEnd": [0.15, 0.6100000000000001, -0.19999999999999996], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.15, "endRadius": 0.15, "evidenceRefs": ["full-object"]};
  const endpoint_stool_seat_72 = makeAttachmentEndpoint(attachment_stool_seat_72);
  const node_stool_seat_72 = new THREE.Group();
  node_stool_seat_72.name = "Steel stool seat__pivot";
  node_stool_seat_72.scale.set(1, 1, 1);
  if (endpoint_stool_seat_72) {
    node_stool_seat_72.position.copy(endpoint_stool_seat_72.start);
    node_stool_seat_72.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_stool_seat_72.position.set(0.15, 0.5850000000000001, -0.19999999999999996);
    node_stool_seat_72.rotation.set(0.0, 0.0, 0.0);
  }
  node_stool_seat_72.userData.sculptComponent = {"id": "stool_seat", "name": "Steel stool seat", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab", "attachment": {"parentId": "slab", "parentSocket": "slab-surface", "localStart": [0.15, 0.56, -0.19999999999999996], "localEnd": [0.15, 0.6100000000000001, -0.19999999999999996], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.15, "endRadius": 0.15, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.3, "height": 0.05, "depth": 0.3, "units": "m", "confidence": 0.8}, "transform": {"position": [0.15, 0.5850000000000001, -0.19999999999999996], "rotation": [0, 0, 0], "scale": [0.3, 0.05, 0.3]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "stool_seat", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "steel"}}, "material": "steel", "materialLayers": ["steel"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(199, 204, 208, 1.0)", "secondaryAlbedo": "rgba(199, 204, 208, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_stool_seat_72.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "stool_seat", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "steel"}};
  (nodes["slab"] ?? root).add(node_stool_seat_72);
  nodes["stool_seat"] = node_stool_seat_72;
  const mesh_stool_seat_72Geometry = endpoint_stool_seat_72
    ? new THREE.CylinderGeometry(endpoint_stool_seat_72.endRadius, endpoint_stool_seat_72.baseRadius, endpoint_stool_seat_72.length, 16, 6)
    : new THREE.CylinderGeometry(0.5, 0.5, 1, 24, 8);
  if (!endpoint_stool_seat_72) {
    mesh_stool_seat_72Geometry.scale(0.3, 0.05, 0.3);
  }
  const mesh_stool_seat_72 = new THREE.Mesh(
    mesh_stool_seat_72Geometry,
    materialMap["steel"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_stool_seat_72.name = "Steel stool seat";
  if (endpoint_stool_seat_72) {
    mesh_stool_seat_72.position.copy(endpoint_stool_seat_72.midpoint);
    mesh_stool_seat_72.quaternion.copy(endpoint_stool_seat_72.quaternion);
  }
  mesh_stool_seat_72.castShadow = options.castShadow ?? true;
  mesh_stool_seat_72.receiveShadow = options.receiveShadow ?? true;
  mesh_stool_seat_72.userData.sculptComponent = {"id": "stool_seat", "name": "Steel stool seat", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab", "attachment": {"parentId": "slab", "parentSocket": "slab-surface", "localStart": [0.15, 0.56, -0.19999999999999996], "localEnd": [0.15, 0.6100000000000001, -0.19999999999999996], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.15, "endRadius": 0.15, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.3, "height": 0.05, "depth": 0.3, "units": "m", "confidence": 0.8}, "transform": {"position": [0.15, 0.5850000000000001, -0.19999999999999996], "rotation": [0, 0, 0], "scale": [0.3, 0.05, 0.3]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "stool_seat", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "steel"}}, "material": "steel", "materialLayers": ["steel"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(199, 204, 208, 1.0)", "secondaryAlbedo": "rgba(199, 204, 208, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_stool_seat_72.add(mesh_stool_seat_72);
  meshes["stool_seat"] = mesh_stool_seat_72;
  colliders["stool_seat"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["stool_seat"] ??= [];
  destructionGroups["stool_seat"].push(node_stool_seat_72);

  const attachment_stool_post_73 = {"parentId": "slab", "parentSocket": "slab-surface", "localStart": [0.15, 0.11999999999999997, -0.19999999999999996], "localEnd": [0.15, 0.57, -0.19999999999999996], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.02, "endRadius": 0.02, "evidenceRefs": ["full-object"]};
  const endpoint_stool_post_73 = makeAttachmentEndpoint(attachment_stool_post_73);
  const node_stool_post_73 = new THREE.Group();
  node_stool_post_73.name = "Stool post__pivot";
  node_stool_post_73.scale.set(1, 1, 1);
  if (endpoint_stool_post_73) {
    node_stool_post_73.position.copy(endpoint_stool_post_73.start);
    node_stool_post_73.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_stool_post_73.position.set(0.15, 0.345, -0.19999999999999996);
    node_stool_post_73.rotation.set(0.0, 0.0, 0.0);
  }
  node_stool_post_73.userData.sculptComponent = {"id": "stool_post", "name": "Stool post", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab", "attachment": {"parentId": "slab", "parentSocket": "slab-surface", "localStart": [0.15, 0.11999999999999997, -0.19999999999999996], "localEnd": [0.15, 0.57, -0.19999999999999996], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.02, "endRadius": 0.02, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.04, "height": 0.45, "depth": 0.04, "units": "m", "confidence": 0.8}, "transform": {"position": [0.15, 0.345, -0.19999999999999996], "rotation": [0, 0, 0], "scale": [0.04, 0.45, 0.04]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "stool_post", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "steel"}}, "material": "steel", "materialLayers": ["steel"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(199, 204, 208, 1.0)", "secondaryAlbedo": "rgba(199, 204, 208, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_stool_post_73.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "stool_post", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "steel"}};
  (nodes["slab"] ?? root).add(node_stool_post_73);
  nodes["stool_post"] = node_stool_post_73;
  const mesh_stool_post_73Geometry = endpoint_stool_post_73
    ? new THREE.CylinderGeometry(endpoint_stool_post_73.endRadius, endpoint_stool_post_73.baseRadius, endpoint_stool_post_73.length, 16, 6)
    : new THREE.CylinderGeometry(0.5, 0.5, 1, 24, 8);
  if (!endpoint_stool_post_73) {
    mesh_stool_post_73Geometry.scale(0.04, 0.45, 0.04);
  }
  const mesh_stool_post_73 = new THREE.Mesh(
    mesh_stool_post_73Geometry,
    materialMap["steel"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_stool_post_73.name = "Stool post";
  if (endpoint_stool_post_73) {
    mesh_stool_post_73.position.copy(endpoint_stool_post_73.midpoint);
    mesh_stool_post_73.quaternion.copy(endpoint_stool_post_73.quaternion);
  }
  mesh_stool_post_73.castShadow = options.castShadow ?? true;
  mesh_stool_post_73.receiveShadow = options.receiveShadow ?? true;
  mesh_stool_post_73.userData.sculptComponent = {"id": "stool_post", "name": "Stool post", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab", "attachment": {"parentId": "slab", "parentSocket": "slab-surface", "localStart": [0.15, 0.11999999999999997, -0.19999999999999996], "localEnd": [0.15, 0.57, -0.19999999999999996], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.02, "endRadius": 0.02, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.04, "height": 0.45, "depth": 0.04, "units": "m", "confidence": 0.8}, "transform": {"position": [0.15, 0.345, -0.19999999999999996], "rotation": [0, 0, 0], "scale": [0.04, 0.45, 0.04]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "stool_post", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "steel"}}, "material": "steel", "materialLayers": ["steel"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(199, 204, 208, 1.0)", "secondaryAlbedo": "rgba(199, 204, 208, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_stool_post_73.add(mesh_stool_post_73);
  meshes["stool_post"] = mesh_stool_post_73;
  colliders["stool_post"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["stool_post"] ??= [];
  destructionGroups["stool_post"].push(node_stool_post_73);

  const endpoint_shelf_0_74 = makeAttachmentEndpoint(null);
  const node_shelf_0_74 = new THREE.Group();
  node_shelf_0_74.name = "Display shelf board__pivot";
  node_shelf_0_74.scale.set(1, 1, 1);
  if (endpoint_shelf_0_74) {
    node_shelf_0_74.position.copy(endpoint_shelf_0_74.start);
    node_shelf_0_74.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_shelf_0_74.position.set(0.97, 1.0050000000000001, 0.8999999999999999);
    node_shelf_0_74.rotation.set(-0.0, 0.0, -0.0);
  }
  node_shelf_0_74.userData.sculptComponent = {"id": "shelf_0", "name": "Display shelf board", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab", "attachment": null, "dimensions": {"width": 0.85, "height": 0.04, "depth": 0.32, "units": "m", "confidence": 0.8}, "transform": {"position": [0.97, 1.0050000000000001, 0.8999999999999999], "rotation": [-0.0, 0.0, -0.0], "scale": [0.85, 0.04, 0.32]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "shelf_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "shelf"}}, "material": "shelf", "materialLayers": ["shelf"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(199, 154, 94, 1.0)", "secondaryAlbedo": "rgba(199, 154, 94, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}, "uvContract": {"status": "unwrapped", "strategy": "generated procedural coordinates", "materialId": "shelf"}, "materialRegions": [{"regionId": "shelf", "materialId": "shelf", "profileId": "wood.unfinished", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/14-shelf.png", "bbox": {"x": 450, "y": 334, "width": 50, "height": 8}, "sourceWidth": 768, "sourceHeight": 512, "loaderWarnings": [], "coverage": 0.001}}]};
  node_shelf_0_74.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "shelf_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "shelf"}};
  (nodes["slab"] ?? root).add(node_shelf_0_74);
  nodes["shelf_0"] = node_shelf_0_74;
  const mesh_shelf_0_74Geometry = endpoint_shelf_0_74
    ? new THREE.CylinderGeometry(endpoint_shelf_0_74.endRadius, endpoint_shelf_0_74.baseRadius, endpoint_shelf_0_74.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_shelf_0_74) {
    mesh_shelf_0_74Geometry.scale(0.85, 0.04, 0.32);
  }
  const mesh_shelf_0_74 = new THREE.Mesh(
    mesh_shelf_0_74Geometry,
    materialMap["shelf"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_shelf_0_74.name = "Display shelf board";
  if (endpoint_shelf_0_74) {
    mesh_shelf_0_74.position.copy(endpoint_shelf_0_74.midpoint);
    mesh_shelf_0_74.quaternion.copy(endpoint_shelf_0_74.quaternion);
  }
  mesh_shelf_0_74.castShadow = options.castShadow ?? true;
  mesh_shelf_0_74.receiveShadow = options.receiveShadow ?? true;
  mesh_shelf_0_74.userData.sculptComponent = {"id": "shelf_0", "name": "Display shelf board", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab", "attachment": null, "dimensions": {"width": 0.85, "height": 0.04, "depth": 0.32, "units": "m", "confidence": 0.8}, "transform": {"position": [0.97, 1.0050000000000001, 0.8999999999999999], "rotation": [-0.0, 0.0, -0.0], "scale": [0.85, 0.04, 0.32]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "shelf_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "shelf"}}, "material": "shelf", "materialLayers": ["shelf"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(199, 154, 94, 1.0)", "secondaryAlbedo": "rgba(199, 154, 94, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}, "uvContract": {"status": "unwrapped", "strategy": "generated procedural coordinates", "materialId": "shelf"}, "materialRegions": [{"regionId": "shelf", "materialId": "shelf", "profileId": "wood.unfinished", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/14-shelf.png", "bbox": {"x": 450, "y": 334, "width": 50, "height": 8}, "sourceWidth": 768, "sourceHeight": 512, "loaderWarnings": [], "coverage": 0.001}}]};
  node_shelf_0_74.add(mesh_shelf_0_74);
  meshes["shelf_0"] = mesh_shelf_0_74;
  colliders["shelf_0"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["shelf_0"] ??= [];
  destructionGroups["shelf_0"].push(node_shelf_0_74);

  const endpoint_shelf_1_75 = makeAttachmentEndpoint(null);
  const node_shelf_1_75 = new THREE.Group();
  node_shelf_1_75.name = "Display shelf board__pivot";
  node_shelf_1_75.scale.set(1, 1, 1);
  if (endpoint_shelf_1_75) {
    node_shelf_1_75.position.copy(endpoint_shelf_1_75.start);
    node_shelf_1_75.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_shelf_1_75.position.set(0.97, 1.425, 0.8999999999999999);
    node_shelf_1_75.rotation.set(-0.0, 0.0, -0.0);
  }
  node_shelf_1_75.userData.sculptComponent = {"id": "shelf_1", "name": "Display shelf board", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab", "attachment": null, "dimensions": {"width": 0.85, "height": 0.04, "depth": 0.32, "units": "m", "confidence": 0.8}, "transform": {"position": [0.97, 1.425, 0.8999999999999999], "rotation": [-0.0, 0.0, -0.0], "scale": [0.85, 0.04, 0.32]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "shelf_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "shelf"}}, "material": "shelf", "materialLayers": ["shelf"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(199, 154, 94, 1.0)", "secondaryAlbedo": "rgba(199, 154, 94, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_shelf_1_75.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "shelf_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "shelf"}};
  (nodes["slab"] ?? root).add(node_shelf_1_75);
  nodes["shelf_1"] = node_shelf_1_75;
  const mesh_shelf_1_75Geometry = endpoint_shelf_1_75
    ? new THREE.CylinderGeometry(endpoint_shelf_1_75.endRadius, endpoint_shelf_1_75.baseRadius, endpoint_shelf_1_75.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_shelf_1_75) {
    mesh_shelf_1_75Geometry.scale(0.85, 0.04, 0.32);
  }
  const mesh_shelf_1_75 = new THREE.Mesh(
    mesh_shelf_1_75Geometry,
    materialMap["shelf"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_shelf_1_75.name = "Display shelf board";
  if (endpoint_shelf_1_75) {
    mesh_shelf_1_75.position.copy(endpoint_shelf_1_75.midpoint);
    mesh_shelf_1_75.quaternion.copy(endpoint_shelf_1_75.quaternion);
  }
  mesh_shelf_1_75.castShadow = options.castShadow ?? true;
  mesh_shelf_1_75.receiveShadow = options.receiveShadow ?? true;
  mesh_shelf_1_75.userData.sculptComponent = {"id": "shelf_1", "name": "Display shelf board", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab", "attachment": null, "dimensions": {"width": 0.85, "height": 0.04, "depth": 0.32, "units": "m", "confidence": 0.8}, "transform": {"position": [0.97, 1.425, 0.8999999999999999], "rotation": [-0.0, 0.0, -0.0], "scale": [0.85, 0.04, 0.32]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "shelf_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "shelf"}}, "material": "shelf", "materialLayers": ["shelf"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(199, 154, 94, 1.0)", "secondaryAlbedo": "rgba(199, 154, 94, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_shelf_1_75.add(mesh_shelf_1_75);
  meshes["shelf_1"] = mesh_shelf_1_75;
  colliders["shelf_1"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["shelf_1"] ??= [];
  destructionGroups["shelf_1"].push(node_shelf_1_75);

  const endpoint_bag_0_76 = makeAttachmentEndpoint(null);
  const node_bag_0_76 = new THREE.Group();
  node_bag_0_76.name = "Pet-food bag__pivot";
  node_bag_0_76.scale.set(1, 1, 1);
  if (endpoint_bag_0_76) {
    node_bag_0_76.position.copy(endpoint_bag_0_76.start);
    node_bag_0_76.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_bag_0_76.position.set(-0.27, 0.18999999999999995, 0.0);
    node_bag_0_76.rotation.set(-0.0, 0.0, -0.0);
  }
  node_bag_0_76.userData.sculptComponent = {"id": "bag_0", "name": "Pet-food bag", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shelf_1", "attachment": null, "dimensions": {"width": 0.22, "height": 0.34, "depth": 0.12, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.27, 0.18999999999999995, 0.0], "rotation": [-0.0, 0.0, -0.0], "scale": [0.22, 0.34, 0.12]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "bag_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "bag_yellow"}}, "material": "bag_yellow", "materialLayers": ["bag_yellow"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.005, "normalPattern": "woven canvas weave", "displacementPattern": "", "occlusionPattern": "fold occlusion", "edgeWearPattern": "frayed hem", "notes": "fabric surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(232, 180, 58, 1.0)", "secondaryAlbedo": "rgba(232, 180, 58, 1.0)", "materialClass": "fabric", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}, "uvContract": {"status": "unwrapped", "strategy": "generated procedural coordinates", "materialId": "bag_yellow"}, "materialRegions": [{"regionId": "bag_yellow", "materialId": "bag_yellow", "profileId": "fabric.woven-matte", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/15-bag_yellow.png", "bbox": {"x": 460, "y": 250, "width": 20, "height": 30}, "sourceWidth": 768, "sourceHeight": 512, "loaderWarnings": [], "coverage": 0.0015}}]};
  node_bag_0_76.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "bag_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "bag_yellow"}};
  (nodes["shelf_1"] ?? root).add(node_bag_0_76);
  nodes["bag_0"] = node_bag_0_76;
  const mesh_bag_0_76Geometry = endpoint_bag_0_76
    ? new THREE.CylinderGeometry(endpoint_bag_0_76.endRadius, endpoint_bag_0_76.baseRadius, endpoint_bag_0_76.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_bag_0_76) {
    mesh_bag_0_76Geometry.scale(0.22, 0.34, 0.12);
  }
  const mesh_bag_0_76 = new THREE.Mesh(
    mesh_bag_0_76Geometry,
    materialMap["bag_yellow"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_bag_0_76.name = "Pet-food bag";
  if (endpoint_bag_0_76) {
    mesh_bag_0_76.position.copy(endpoint_bag_0_76.midpoint);
    mesh_bag_0_76.quaternion.copy(endpoint_bag_0_76.quaternion);
  }
  mesh_bag_0_76.castShadow = options.castShadow ?? true;
  mesh_bag_0_76.receiveShadow = options.receiveShadow ?? true;
  mesh_bag_0_76.userData.sculptComponent = {"id": "bag_0", "name": "Pet-food bag", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shelf_1", "attachment": null, "dimensions": {"width": 0.22, "height": 0.34, "depth": 0.12, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.27, 0.18999999999999995, 0.0], "rotation": [-0.0, 0.0, -0.0], "scale": [0.22, 0.34, 0.12]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "bag_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "bag_yellow"}}, "material": "bag_yellow", "materialLayers": ["bag_yellow"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.005, "normalPattern": "woven canvas weave", "displacementPattern": "", "occlusionPattern": "fold occlusion", "edgeWearPattern": "frayed hem", "notes": "fabric surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(232, 180, 58, 1.0)", "secondaryAlbedo": "rgba(232, 180, 58, 1.0)", "materialClass": "fabric", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}, "uvContract": {"status": "unwrapped", "strategy": "generated procedural coordinates", "materialId": "bag_yellow"}, "materialRegions": [{"regionId": "bag_yellow", "materialId": "bag_yellow", "profileId": "fabric.woven-matte", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/15-bag_yellow.png", "bbox": {"x": 460, "y": 250, "width": 20, "height": 30}, "sourceWidth": 768, "sourceHeight": 512, "loaderWarnings": [], "coverage": 0.0015}}]};
  node_bag_0_76.add(mesh_bag_0_76);
  meshes["bag_0"] = mesh_bag_0_76;
  colliders["bag_0"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["bag_0"] ??= [];
  destructionGroups["bag_0"].push(node_bag_0_76);

  const endpoint_bag_1_77 = makeAttachmentEndpoint(null);
  const node_bag_1_77 = new THREE.Group();
  node_bag_1_77.name = "Pet-food bag__pivot";
  node_bag_1_77.scale.set(1, 1, 1);
  if (endpoint_bag_1_77) {
    node_bag_1_77.position.copy(endpoint_bag_1_77.start);
    node_bag_1_77.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_bag_1_77.position.set(-0.010000000000000009, 0.18999999999999995, 0.0);
    node_bag_1_77.rotation.set(-0.0, 0.0, -0.0);
  }
  node_bag_1_77.userData.sculptComponent = {"id": "bag_1", "name": "Pet-food bag", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shelf_1", "attachment": null, "dimensions": {"width": 0.22, "height": 0.34, "depth": 0.12, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.010000000000000009, 0.18999999999999995, 0.0], "rotation": [-0.0, 0.0, -0.0], "scale": [0.22, 0.34, 0.12]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "bag_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "bag_yellow"}}, "material": "bag_yellow", "materialLayers": ["bag_yellow"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.005, "normalPattern": "woven canvas weave", "displacementPattern": "", "occlusionPattern": "fold occlusion", "edgeWearPattern": "frayed hem", "notes": "fabric surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(232, 180, 58, 1.0)", "secondaryAlbedo": "rgba(232, 180, 58, 1.0)", "materialClass": "fabric", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_bag_1_77.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "bag_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "bag_yellow"}};
  (nodes["shelf_1"] ?? root).add(node_bag_1_77);
  nodes["bag_1"] = node_bag_1_77;
  const mesh_bag_1_77Geometry = endpoint_bag_1_77
    ? new THREE.CylinderGeometry(endpoint_bag_1_77.endRadius, endpoint_bag_1_77.baseRadius, endpoint_bag_1_77.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_bag_1_77) {
    mesh_bag_1_77Geometry.scale(0.22, 0.34, 0.12);
  }
  const mesh_bag_1_77 = new THREE.Mesh(
    mesh_bag_1_77Geometry,
    materialMap["bag_yellow"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_bag_1_77.name = "Pet-food bag";
  if (endpoint_bag_1_77) {
    mesh_bag_1_77.position.copy(endpoint_bag_1_77.midpoint);
    mesh_bag_1_77.quaternion.copy(endpoint_bag_1_77.quaternion);
  }
  mesh_bag_1_77.castShadow = options.castShadow ?? true;
  mesh_bag_1_77.receiveShadow = options.receiveShadow ?? true;
  mesh_bag_1_77.userData.sculptComponent = {"id": "bag_1", "name": "Pet-food bag", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shelf_1", "attachment": null, "dimensions": {"width": 0.22, "height": 0.34, "depth": 0.12, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.010000000000000009, 0.18999999999999995, 0.0], "rotation": [-0.0, 0.0, -0.0], "scale": [0.22, 0.34, 0.12]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "bag_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "bag_yellow"}}, "material": "bag_yellow", "materialLayers": ["bag_yellow"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.005, "normalPattern": "woven canvas weave", "displacementPattern": "", "occlusionPattern": "fold occlusion", "edgeWearPattern": "frayed hem", "notes": "fabric surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(232, 180, 58, 1.0)", "secondaryAlbedo": "rgba(232, 180, 58, 1.0)", "materialClass": "fabric", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_bag_1_77.add(mesh_bag_1_77);
  meshes["bag_1"] = mesh_bag_1_77;
  colliders["bag_1"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["bag_1"] ??= [];
  destructionGroups["bag_1"].push(node_bag_1_77);

  const endpoint_bag_2_78 = makeAttachmentEndpoint(null);
  const node_bag_2_78 = new THREE.Group();
  node_bag_2_78.name = "Pet-food bag__pivot";
  node_bag_2_78.scale.set(1, 1, 1);
  if (endpoint_bag_2_78) {
    node_bag_2_78.position.copy(endpoint_bag_2_78.start);
    node_bag_2_78.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_bag_2_78.position.set(0.25, 0.18999999999999995, 0.0);
    node_bag_2_78.rotation.set(-0.0, 0.0, -0.0);
  }
  node_bag_2_78.userData.sculptComponent = {"id": "bag_2", "name": "Pet-food bag", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shelf_1", "attachment": null, "dimensions": {"width": 0.22, "height": 0.34, "depth": 0.12, "units": "m", "confidence": 0.8}, "transform": {"position": [0.25, 0.18999999999999995, 0.0], "rotation": [-0.0, 0.0, -0.0], "scale": [0.22, 0.34, 0.12]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "bag_2", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "bag_green"}}, "material": "bag_green", "materialLayers": ["bag_green"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.005, "normalPattern": "woven canvas weave", "displacementPattern": "", "occlusionPattern": "fold occlusion", "edgeWearPattern": "frayed hem", "notes": "fabric surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(90, 154, 74, 1.0)", "secondaryAlbedo": "rgba(90, 154, 74, 1.0)", "materialClass": "fabric", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}, "uvContract": {"status": "unwrapped", "strategy": "generated procedural coordinates", "materialId": "bag_green"}, "materialRegions": [{"regionId": "bag_green", "materialId": "bag_green", "profileId": "fabric.woven-matte", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/16-bag_green.png", "bbox": {"x": 523, "y": 252, "width": 18, "height": 25}, "sourceWidth": 768, "sourceHeight": 512, "loaderWarnings": [], "coverage": 0.0011}}]};
  node_bag_2_78.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "bag_2", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "bag_green"}};
  (nodes["shelf_1"] ?? root).add(node_bag_2_78);
  nodes["bag_2"] = node_bag_2_78;
  const mesh_bag_2_78Geometry = endpoint_bag_2_78
    ? new THREE.CylinderGeometry(endpoint_bag_2_78.endRadius, endpoint_bag_2_78.baseRadius, endpoint_bag_2_78.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_bag_2_78) {
    mesh_bag_2_78Geometry.scale(0.22, 0.34, 0.12);
  }
  const mesh_bag_2_78 = new THREE.Mesh(
    mesh_bag_2_78Geometry,
    materialMap["bag_green"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_bag_2_78.name = "Pet-food bag";
  if (endpoint_bag_2_78) {
    mesh_bag_2_78.position.copy(endpoint_bag_2_78.midpoint);
    mesh_bag_2_78.quaternion.copy(endpoint_bag_2_78.quaternion);
  }
  mesh_bag_2_78.castShadow = options.castShadow ?? true;
  mesh_bag_2_78.receiveShadow = options.receiveShadow ?? true;
  mesh_bag_2_78.userData.sculptComponent = {"id": "bag_2", "name": "Pet-food bag", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shelf_1", "attachment": null, "dimensions": {"width": 0.22, "height": 0.34, "depth": 0.12, "units": "m", "confidence": 0.8}, "transform": {"position": [0.25, 0.18999999999999995, 0.0], "rotation": [-0.0, 0.0, -0.0], "scale": [0.22, 0.34, 0.12]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "bag_2", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "bag_green"}}, "material": "bag_green", "materialLayers": ["bag_green"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.005, "normalPattern": "woven canvas weave", "displacementPattern": "", "occlusionPattern": "fold occlusion", "edgeWearPattern": "frayed hem", "notes": "fabric surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(90, 154, 74, 1.0)", "secondaryAlbedo": "rgba(90, 154, 74, 1.0)", "materialClass": "fabric", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}, "uvContract": {"status": "unwrapped", "strategy": "generated procedural coordinates", "materialId": "bag_green"}, "materialRegions": [{"regionId": "bag_green", "materialId": "bag_green", "profileId": "fabric.woven-matte", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/16-bag_green.png", "bbox": {"x": 523, "y": 252, "width": 18, "height": 25}, "sourceWidth": 768, "sourceHeight": 512, "loaderWarnings": [], "coverage": 0.0011}}]};
  node_bag_2_78.add(mesh_bag_2_78);
  meshes["bag_2"] = mesh_bag_2_78;
  colliders["bag_2"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["bag_2"] ??= [];
  destructionGroups["bag_2"].push(node_bag_2_78);

  const attachment_med_0_79 = {"parentId": "shelf_0", "parentSocket": "shelf_0-surface", "localStart": [-0.35, 0.019999999999999865, 0.0], "localEnd": [-0.35, 0.17999999999999988, 0.0], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.04, "endRadius": 0.04, "evidenceRefs": ["full-object"]};
  const endpoint_med_0_79 = makeAttachmentEndpoint(attachment_med_0_79);
  const node_med_0_79 = new THREE.Group();
  node_med_0_79.name = "Medicine bottle__pivot";
  node_med_0_79.scale.set(1, 1, 1);
  if (endpoint_med_0_79) {
    node_med_0_79.position.copy(endpoint_med_0_79.start);
    node_med_0_79.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_med_0_79.position.set(-0.35, 0.09999999999999987, 0.0);
    node_med_0_79.rotation.set(0.0, 0.0, 0.0);
  }
  node_med_0_79.userData.sculptComponent = {"id": "med_0", "name": "Medicine bottle", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shelf_0", "attachment": {"parentId": "shelf_0", "parentSocket": "shelf_0-surface", "localStart": [-0.35, 0.019999999999999865, 0.0], "localEnd": [-0.35, 0.17999999999999988, 0.0], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.04, "endRadius": 0.04, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.08, "height": 0.16, "depth": 0.08, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.35, 0.09999999999999987, 0.0], "rotation": [0, 0, 0], "scale": [0.08, 0.16, 0.08]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "med_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "bottle"}}, "material": "bottle", "materialLayers": ["bottle"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.002, "normalPattern": "moulded plastic", "displacementPattern": "", "occlusionPattern": "contact shadow", "edgeWearPattern": "scuffs", "notes": "plastic surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(238, 240, 240, 1.0)", "secondaryAlbedo": "rgba(238, 240, 240, 1.0)", "materialClass": "plastic", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}, "uvContract": {"status": "unwrapped", "strategy": "generated procedural coordinates", "materialId": "bottle"}, "materialRegions": [{"regionId": "bottle", "materialId": "bottle", "profileId": "plastic.glossy", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/17-bottle.png", "bbox": {"x": 508, "y": 312, "width": 10, "height": 14}, "sourceWidth": 768, "sourceHeight": 512, "loaderWarnings": [], "coverage": 0.0004}}]};
  node_med_0_79.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "med_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "bottle"}};
  (nodes["shelf_0"] ?? root).add(node_med_0_79);
  nodes["med_0"] = node_med_0_79;
  const mesh_med_0_79Geometry = endpoint_med_0_79
    ? new THREE.CylinderGeometry(endpoint_med_0_79.endRadius, endpoint_med_0_79.baseRadius, endpoint_med_0_79.length, 16, 6)
    : new THREE.CylinderGeometry(0.5, 0.5, 1, 24, 8);
  if (!endpoint_med_0_79) {
    mesh_med_0_79Geometry.scale(0.08, 0.16, 0.08);
  }
  const mesh_med_0_79 = new THREE.Mesh(
    mesh_med_0_79Geometry,
    materialMap["bottle"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_med_0_79.name = "Medicine bottle";
  if (endpoint_med_0_79) {
    mesh_med_0_79.position.copy(endpoint_med_0_79.midpoint);
    mesh_med_0_79.quaternion.copy(endpoint_med_0_79.quaternion);
  }
  mesh_med_0_79.castShadow = options.castShadow ?? true;
  mesh_med_0_79.receiveShadow = options.receiveShadow ?? true;
  mesh_med_0_79.userData.sculptComponent = {"id": "med_0", "name": "Medicine bottle", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shelf_0", "attachment": {"parentId": "shelf_0", "parentSocket": "shelf_0-surface", "localStart": [-0.35, 0.019999999999999865, 0.0], "localEnd": [-0.35, 0.17999999999999988, 0.0], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.04, "endRadius": 0.04, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.08, "height": 0.16, "depth": 0.08, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.35, 0.09999999999999987, 0.0], "rotation": [0, 0, 0], "scale": [0.08, 0.16, 0.08]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "med_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "bottle"}}, "material": "bottle", "materialLayers": ["bottle"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.002, "normalPattern": "moulded plastic", "displacementPattern": "", "occlusionPattern": "contact shadow", "edgeWearPattern": "scuffs", "notes": "plastic surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(238, 240, 240, 1.0)", "secondaryAlbedo": "rgba(238, 240, 240, 1.0)", "materialClass": "plastic", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}, "uvContract": {"status": "unwrapped", "strategy": "generated procedural coordinates", "materialId": "bottle"}, "materialRegions": [{"regionId": "bottle", "materialId": "bottle", "profileId": "plastic.glossy", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/17-bottle.png", "bbox": {"x": 508, "y": 312, "width": 10, "height": 14}, "sourceWidth": 768, "sourceHeight": 512, "loaderWarnings": [], "coverage": 0.0004}}]};
  node_med_0_79.add(mesh_med_0_79);
  meshes["med_0"] = mesh_med_0_79;
  colliders["med_0"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["med_0"] ??= [];
  destructionGroups["med_0"].push(node_med_0_79);

  const attachment_med_1_80 = {"parentId": "shelf_0", "parentSocket": "shelf_0-surface", "localStart": [-0.20999999999999996, 0.01999999999999988, 0.0], "localEnd": [-0.20999999999999996, 0.2199999999999999, 0.0], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.04, "endRadius": 0.04, "evidenceRefs": ["full-object"]};
  const endpoint_med_1_80 = makeAttachmentEndpoint(attachment_med_1_80);
  const node_med_1_80 = new THREE.Group();
  node_med_1_80.name = "Medicine bottle__pivot";
  node_med_1_80.scale.set(1, 1, 1);
  if (endpoint_med_1_80) {
    node_med_1_80.position.copy(endpoint_med_1_80.start);
    node_med_1_80.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_med_1_80.position.set(-0.20999999999999996, 0.11999999999999988, 0.0);
    node_med_1_80.rotation.set(0.0, 0.0, 0.0);
  }
  node_med_1_80.userData.sculptComponent = {"id": "med_1", "name": "Medicine bottle", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shelf_0", "attachment": {"parentId": "shelf_0", "parentSocket": "shelf_0-surface", "localStart": [-0.20999999999999996, 0.01999999999999988, 0.0], "localEnd": [-0.20999999999999996, 0.2199999999999999, 0.0], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.04, "endRadius": 0.04, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.08, "height": 0.2, "depth": 0.08, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.20999999999999996, 0.11999999999999988, 0.0], "rotation": [0, 0, 0], "scale": [0.08, 0.2, 0.08]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "med_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "bottle"}}, "material": "bottle", "materialLayers": ["bottle"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.002, "normalPattern": "moulded plastic", "displacementPattern": "", "occlusionPattern": "contact shadow", "edgeWearPattern": "scuffs", "notes": "plastic surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(238, 240, 240, 1.0)", "secondaryAlbedo": "rgba(238, 240, 240, 1.0)", "materialClass": "plastic", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_med_1_80.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "med_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "bottle"}};
  (nodes["shelf_0"] ?? root).add(node_med_1_80);
  nodes["med_1"] = node_med_1_80;
  const mesh_med_1_80Geometry = endpoint_med_1_80
    ? new THREE.CylinderGeometry(endpoint_med_1_80.endRadius, endpoint_med_1_80.baseRadius, endpoint_med_1_80.length, 16, 6)
    : new THREE.CylinderGeometry(0.5, 0.5, 1, 24, 8);
  if (!endpoint_med_1_80) {
    mesh_med_1_80Geometry.scale(0.08, 0.2, 0.08);
  }
  const mesh_med_1_80 = new THREE.Mesh(
    mesh_med_1_80Geometry,
    materialMap["bottle"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_med_1_80.name = "Medicine bottle";
  if (endpoint_med_1_80) {
    mesh_med_1_80.position.copy(endpoint_med_1_80.midpoint);
    mesh_med_1_80.quaternion.copy(endpoint_med_1_80.quaternion);
  }
  mesh_med_1_80.castShadow = options.castShadow ?? true;
  mesh_med_1_80.receiveShadow = options.receiveShadow ?? true;
  mesh_med_1_80.userData.sculptComponent = {"id": "med_1", "name": "Medicine bottle", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shelf_0", "attachment": {"parentId": "shelf_0", "parentSocket": "shelf_0-surface", "localStart": [-0.20999999999999996, 0.01999999999999988, 0.0], "localEnd": [-0.20999999999999996, 0.2199999999999999, 0.0], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.04, "endRadius": 0.04, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.08, "height": 0.2, "depth": 0.08, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.20999999999999996, 0.11999999999999988, 0.0], "rotation": [0, 0, 0], "scale": [0.08, 0.2, 0.08]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "med_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "bottle"}}, "material": "bottle", "materialLayers": ["bottle"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.002, "normalPattern": "moulded plastic", "displacementPattern": "", "occlusionPattern": "contact shadow", "edgeWearPattern": "scuffs", "notes": "plastic surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(238, 240, 240, 1.0)", "secondaryAlbedo": "rgba(238, 240, 240, 1.0)", "materialClass": "plastic", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_med_1_80.add(mesh_med_1_80);
  meshes["med_1"] = mesh_med_1_80;
  colliders["med_1"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["med_1"] ??= [];
  destructionGroups["med_1"].push(node_med_1_80);

  const attachment_med_2_81 = {"parentId": "shelf_0", "parentSocket": "shelf_0-surface", "localStart": [-0.06999999999999995, 0.019999999999999865, 0.0], "localEnd": [-0.06999999999999995, 0.17999999999999988, 0.0], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.04, "endRadius": 0.04, "evidenceRefs": ["full-object"]};
  const endpoint_med_2_81 = makeAttachmentEndpoint(attachment_med_2_81);
  const node_med_2_81 = new THREE.Group();
  node_med_2_81.name = "Medicine bottle__pivot";
  node_med_2_81.scale.set(1, 1, 1);
  if (endpoint_med_2_81) {
    node_med_2_81.position.copy(endpoint_med_2_81.start);
    node_med_2_81.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_med_2_81.position.set(-0.06999999999999995, 0.09999999999999987, 0.0);
    node_med_2_81.rotation.set(0.0, 0.0, 0.0);
  }
  node_med_2_81.userData.sculptComponent = {"id": "med_2", "name": "Medicine bottle", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shelf_0", "attachment": {"parentId": "shelf_0", "parentSocket": "shelf_0-surface", "localStart": [-0.06999999999999995, 0.019999999999999865, 0.0], "localEnd": [-0.06999999999999995, 0.17999999999999988, 0.0], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.04, "endRadius": 0.04, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.08, "height": 0.16, "depth": 0.08, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.06999999999999995, 0.09999999999999987, 0.0], "rotation": [0, 0, 0], "scale": [0.08, 0.16, 0.08]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "med_2", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "bottle"}}, "material": "bottle", "materialLayers": ["bottle"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.002, "normalPattern": "moulded plastic", "displacementPattern": "", "occlusionPattern": "contact shadow", "edgeWearPattern": "scuffs", "notes": "plastic surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(238, 240, 240, 1.0)", "secondaryAlbedo": "rgba(238, 240, 240, 1.0)", "materialClass": "plastic", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_med_2_81.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "med_2", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "bottle"}};
  (nodes["shelf_0"] ?? root).add(node_med_2_81);
  nodes["med_2"] = node_med_2_81;
  const mesh_med_2_81Geometry = endpoint_med_2_81
    ? new THREE.CylinderGeometry(endpoint_med_2_81.endRadius, endpoint_med_2_81.baseRadius, endpoint_med_2_81.length, 16, 6)
    : new THREE.CylinderGeometry(0.5, 0.5, 1, 24, 8);
  if (!endpoint_med_2_81) {
    mesh_med_2_81Geometry.scale(0.08, 0.16, 0.08);
  }
  const mesh_med_2_81 = new THREE.Mesh(
    mesh_med_2_81Geometry,
    materialMap["bottle"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_med_2_81.name = "Medicine bottle";
  if (endpoint_med_2_81) {
    mesh_med_2_81.position.copy(endpoint_med_2_81.midpoint);
    mesh_med_2_81.quaternion.copy(endpoint_med_2_81.quaternion);
  }
  mesh_med_2_81.castShadow = options.castShadow ?? true;
  mesh_med_2_81.receiveShadow = options.receiveShadow ?? true;
  mesh_med_2_81.userData.sculptComponent = {"id": "med_2", "name": "Medicine bottle", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shelf_0", "attachment": {"parentId": "shelf_0", "parentSocket": "shelf_0-surface", "localStart": [-0.06999999999999995, 0.019999999999999865, 0.0], "localEnd": [-0.06999999999999995, 0.17999999999999988, 0.0], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.04, "endRadius": 0.04, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.08, "height": 0.16, "depth": 0.08, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.06999999999999995, 0.09999999999999987, 0.0], "rotation": [0, 0, 0], "scale": [0.08, 0.16, 0.08]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "med_2", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "bottle"}}, "material": "bottle", "materialLayers": ["bottle"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.002, "normalPattern": "moulded plastic", "displacementPattern": "", "occlusionPattern": "contact shadow", "edgeWearPattern": "scuffs", "notes": "plastic surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(238, 240, 240, 1.0)", "secondaryAlbedo": "rgba(238, 240, 240, 1.0)", "materialClass": "plastic", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_med_2_81.add(mesh_med_2_81);
  meshes["med_2"] = mesh_med_2_81;
  colliders["med_2"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["med_2"] ??= [];
  destructionGroups["med_2"].push(node_med_2_81);

  const attachment_med_3_82 = {"parentId": "shelf_0", "parentSocket": "shelf_0-surface", "localStart": [0.07000000000000006, 0.01999999999999988, 0.0], "localEnd": [0.07000000000000006, 0.2199999999999999, 0.0], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.04, "endRadius": 0.04, "evidenceRefs": ["full-object"]};
  const endpoint_med_3_82 = makeAttachmentEndpoint(attachment_med_3_82);
  const node_med_3_82 = new THREE.Group();
  node_med_3_82.name = "Medicine bottle__pivot";
  node_med_3_82.scale.set(1, 1, 1);
  if (endpoint_med_3_82) {
    node_med_3_82.position.copy(endpoint_med_3_82.start);
    node_med_3_82.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_med_3_82.position.set(0.07000000000000006, 0.11999999999999988, 0.0);
    node_med_3_82.rotation.set(0.0, 0.0, 0.0);
  }
  node_med_3_82.userData.sculptComponent = {"id": "med_3", "name": "Medicine bottle", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shelf_0", "attachment": {"parentId": "shelf_0", "parentSocket": "shelf_0-surface", "localStart": [0.07000000000000006, 0.01999999999999988, 0.0], "localEnd": [0.07000000000000006, 0.2199999999999999, 0.0], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.04, "endRadius": 0.04, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.08, "height": 0.2, "depth": 0.08, "units": "m", "confidence": 0.8}, "transform": {"position": [0.07000000000000006, 0.11999999999999988, 0.0], "rotation": [0, 0, 0], "scale": [0.08, 0.2, 0.08]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "med_3", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "bottle"}}, "material": "bottle", "materialLayers": ["bottle"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.002, "normalPattern": "moulded plastic", "displacementPattern": "", "occlusionPattern": "contact shadow", "edgeWearPattern": "scuffs", "notes": "plastic surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(238, 240, 240, 1.0)", "secondaryAlbedo": "rgba(238, 240, 240, 1.0)", "materialClass": "plastic", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_med_3_82.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "med_3", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "bottle"}};
  (nodes["shelf_0"] ?? root).add(node_med_3_82);
  nodes["med_3"] = node_med_3_82;
  const mesh_med_3_82Geometry = endpoint_med_3_82
    ? new THREE.CylinderGeometry(endpoint_med_3_82.endRadius, endpoint_med_3_82.baseRadius, endpoint_med_3_82.length, 16, 6)
    : new THREE.CylinderGeometry(0.5, 0.5, 1, 24, 8);
  if (!endpoint_med_3_82) {
    mesh_med_3_82Geometry.scale(0.08, 0.2, 0.08);
  }
  const mesh_med_3_82 = new THREE.Mesh(
    mesh_med_3_82Geometry,
    materialMap["bottle"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_med_3_82.name = "Medicine bottle";
  if (endpoint_med_3_82) {
    mesh_med_3_82.position.copy(endpoint_med_3_82.midpoint);
    mesh_med_3_82.quaternion.copy(endpoint_med_3_82.quaternion);
  }
  mesh_med_3_82.castShadow = options.castShadow ?? true;
  mesh_med_3_82.receiveShadow = options.receiveShadow ?? true;
  mesh_med_3_82.userData.sculptComponent = {"id": "med_3", "name": "Medicine bottle", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shelf_0", "attachment": {"parentId": "shelf_0", "parentSocket": "shelf_0-surface", "localStart": [0.07000000000000006, 0.01999999999999988, 0.0], "localEnd": [0.07000000000000006, 0.2199999999999999, 0.0], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.04, "endRadius": 0.04, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.08, "height": 0.2, "depth": 0.08, "units": "m", "confidence": 0.8}, "transform": {"position": [0.07000000000000006, 0.11999999999999988, 0.0], "rotation": [0, 0, 0], "scale": [0.08, 0.2, 0.08]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "med_3", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "bottle"}}, "material": "bottle", "materialLayers": ["bottle"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.002, "normalPattern": "moulded plastic", "displacementPattern": "", "occlusionPattern": "contact shadow", "edgeWearPattern": "scuffs", "notes": "plastic surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(238, 240, 240, 1.0)", "secondaryAlbedo": "rgba(238, 240, 240, 1.0)", "materialClass": "plastic", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_med_3_82.add(mesh_med_3_82);
  meshes["med_3"] = mesh_med_3_82;
  colliders["med_3"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["med_3"] ??= [];
  destructionGroups["med_3"].push(node_med_3_82);

  const attachment_med_4_83 = {"parentId": "shelf_0", "parentSocket": "shelf_0-surface", "localStart": [0.2100000000000002, 0.019999999999999865, 0.0], "localEnd": [0.2100000000000002, 0.17999999999999988, 0.0], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.04, "endRadius": 0.04, "evidenceRefs": ["full-object"]};
  const endpoint_med_4_83 = makeAttachmentEndpoint(attachment_med_4_83);
  const node_med_4_83 = new THREE.Group();
  node_med_4_83.name = "Medicine bottle__pivot";
  node_med_4_83.scale.set(1, 1, 1);
  if (endpoint_med_4_83) {
    node_med_4_83.position.copy(endpoint_med_4_83.start);
    node_med_4_83.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_med_4_83.position.set(0.2100000000000002, 0.09999999999999987, 0.0);
    node_med_4_83.rotation.set(0.0, 0.0, 0.0);
  }
  node_med_4_83.userData.sculptComponent = {"id": "med_4", "name": "Medicine bottle", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shelf_0", "attachment": {"parentId": "shelf_0", "parentSocket": "shelf_0-surface", "localStart": [0.2100000000000002, 0.019999999999999865, 0.0], "localEnd": [0.2100000000000002, 0.17999999999999988, 0.0], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.04, "endRadius": 0.04, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.08, "height": 0.16, "depth": 0.08, "units": "m", "confidence": 0.8}, "transform": {"position": [0.2100000000000002, 0.09999999999999987, 0.0], "rotation": [0, 0, 0], "scale": [0.08, 0.16, 0.08]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "med_4", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "bottle"}}, "material": "bottle", "materialLayers": ["bottle"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.002, "normalPattern": "moulded plastic", "displacementPattern": "", "occlusionPattern": "contact shadow", "edgeWearPattern": "scuffs", "notes": "plastic surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(238, 240, 240, 1.0)", "secondaryAlbedo": "rgba(238, 240, 240, 1.0)", "materialClass": "plastic", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_med_4_83.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "med_4", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "bottle"}};
  (nodes["shelf_0"] ?? root).add(node_med_4_83);
  nodes["med_4"] = node_med_4_83;
  const mesh_med_4_83Geometry = endpoint_med_4_83
    ? new THREE.CylinderGeometry(endpoint_med_4_83.endRadius, endpoint_med_4_83.baseRadius, endpoint_med_4_83.length, 16, 6)
    : new THREE.CylinderGeometry(0.5, 0.5, 1, 24, 8);
  if (!endpoint_med_4_83) {
    mesh_med_4_83Geometry.scale(0.08, 0.16, 0.08);
  }
  const mesh_med_4_83 = new THREE.Mesh(
    mesh_med_4_83Geometry,
    materialMap["bottle"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_med_4_83.name = "Medicine bottle";
  if (endpoint_med_4_83) {
    mesh_med_4_83.position.copy(endpoint_med_4_83.midpoint);
    mesh_med_4_83.quaternion.copy(endpoint_med_4_83.quaternion);
  }
  mesh_med_4_83.castShadow = options.castShadow ?? true;
  mesh_med_4_83.receiveShadow = options.receiveShadow ?? true;
  mesh_med_4_83.userData.sculptComponent = {"id": "med_4", "name": "Medicine bottle", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shelf_0", "attachment": {"parentId": "shelf_0", "parentSocket": "shelf_0-surface", "localStart": [0.2100000000000002, 0.019999999999999865, 0.0], "localEnd": [0.2100000000000002, 0.17999999999999988, 0.0], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.04, "endRadius": 0.04, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.08, "height": 0.16, "depth": 0.08, "units": "m", "confidence": 0.8}, "transform": {"position": [0.2100000000000002, 0.09999999999999987, 0.0], "rotation": [0, 0, 0], "scale": [0.08, 0.16, 0.08]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "med_4", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "bottle"}}, "material": "bottle", "materialLayers": ["bottle"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.002, "normalPattern": "moulded plastic", "displacementPattern": "", "occlusionPattern": "contact shadow", "edgeWearPattern": "scuffs", "notes": "plastic surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(238, 240, 240, 1.0)", "secondaryAlbedo": "rgba(238, 240, 240, 1.0)", "materialClass": "plastic", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_med_4_83.add(mesh_med_4_83);
  meshes["med_4"] = mesh_med_4_83;
  colliders["med_4"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["med_4"] ??= [];
  destructionGroups["med_4"].push(node_med_4_83);

  const attachment_med_5_84 = {"parentId": "shelf_0", "parentSocket": "shelf_0-surface", "localStart": [0.3500000000000001, 0.01999999999999988, 0.0], "localEnd": [0.3500000000000001, 0.2199999999999999, 0.0], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.04, "endRadius": 0.04, "evidenceRefs": ["full-object"]};
  const endpoint_med_5_84 = makeAttachmentEndpoint(attachment_med_5_84);
  const node_med_5_84 = new THREE.Group();
  node_med_5_84.name = "Medicine bottle__pivot";
  node_med_5_84.scale.set(1, 1, 1);
  if (endpoint_med_5_84) {
    node_med_5_84.position.copy(endpoint_med_5_84.start);
    node_med_5_84.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_med_5_84.position.set(0.3500000000000001, 0.11999999999999988, 0.0);
    node_med_5_84.rotation.set(0.0, 0.0, 0.0);
  }
  node_med_5_84.userData.sculptComponent = {"id": "med_5", "name": "Medicine bottle", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shelf_0", "attachment": {"parentId": "shelf_0", "parentSocket": "shelf_0-surface", "localStart": [0.3500000000000001, 0.01999999999999988, 0.0], "localEnd": [0.3500000000000001, 0.2199999999999999, 0.0], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.04, "endRadius": 0.04, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.08, "height": 0.2, "depth": 0.08, "units": "m", "confidence": 0.8}, "transform": {"position": [0.3500000000000001, 0.11999999999999988, 0.0], "rotation": [0, 0, 0], "scale": [0.08, 0.2, 0.08]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "med_5", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "bottle"}}, "material": "bottle", "materialLayers": ["bottle"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.002, "normalPattern": "moulded plastic", "displacementPattern": "", "occlusionPattern": "contact shadow", "edgeWearPattern": "scuffs", "notes": "plastic surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(238, 240, 240, 1.0)", "secondaryAlbedo": "rgba(238, 240, 240, 1.0)", "materialClass": "plastic", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_med_5_84.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "med_5", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "bottle"}};
  (nodes["shelf_0"] ?? root).add(node_med_5_84);
  nodes["med_5"] = node_med_5_84;
  const mesh_med_5_84Geometry = endpoint_med_5_84
    ? new THREE.CylinderGeometry(endpoint_med_5_84.endRadius, endpoint_med_5_84.baseRadius, endpoint_med_5_84.length, 16, 6)
    : new THREE.CylinderGeometry(0.5, 0.5, 1, 24, 8);
  if (!endpoint_med_5_84) {
    mesh_med_5_84Geometry.scale(0.08, 0.2, 0.08);
  }
  const mesh_med_5_84 = new THREE.Mesh(
    mesh_med_5_84Geometry,
    materialMap["bottle"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_med_5_84.name = "Medicine bottle";
  if (endpoint_med_5_84) {
    mesh_med_5_84.position.copy(endpoint_med_5_84.midpoint);
    mesh_med_5_84.quaternion.copy(endpoint_med_5_84.quaternion);
  }
  mesh_med_5_84.castShadow = options.castShadow ?? true;
  mesh_med_5_84.receiveShadow = options.receiveShadow ?? true;
  mesh_med_5_84.userData.sculptComponent = {"id": "med_5", "name": "Medicine bottle", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "shelf_0", "attachment": {"parentId": "shelf_0", "parentSocket": "shelf_0-surface", "localStart": [0.3500000000000001, 0.01999999999999988, 0.0], "localEnd": [0.3500000000000001, 0.2199999999999999, 0.0], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.04, "endRadius": 0.04, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.08, "height": 0.2, "depth": 0.08, "units": "m", "confidence": 0.8}, "transform": {"position": [0.3500000000000001, 0.11999999999999988, 0.0], "rotation": [0, 0, 0], "scale": [0.08, 0.2, 0.08]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "med_5", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "bottle"}}, "material": "bottle", "materialLayers": ["bottle"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.002, "normalPattern": "moulded plastic", "displacementPattern": "", "occlusionPattern": "contact shadow", "edgeWearPattern": "scuffs", "notes": "plastic surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(238, 240, 240, 1.0)", "secondaryAlbedo": "rgba(238, 240, 240, 1.0)", "materialClass": "plastic", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_med_5_84.add(mesh_med_5_84);
  meshes["med_5"] = mesh_med_5_84;
  colliders["med_5"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["med_5"] ??= [];
  destructionGroups["med_5"].push(node_med_5_84);

  const endpoint_carrier_85 = makeAttachmentEndpoint(null);
  const node_carrier_85 = new THREE.Group();
  node_carrier_85.name = "Pet carrier box__pivot";
  node_carrier_85.scale.set(1, 1, 1);
  if (endpoint_carrier_85) {
    node_carrier_85.position.copy(endpoint_carrier_85.start);
    node_carrier_85.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_carrier_85.position.set(0.97, 0.685, 0.85);
    node_carrier_85.rotation.set(-0.0, 0.0, -0.0);
  }
  node_carrier_85.userData.sculptComponent = {"id": "carrier", "name": "Pet carrier box", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab", "attachment": null, "dimensions": {"width": 0.6, "height": 0.3, "depth": 0.42, "units": "m", "confidence": 0.8}, "transform": {"position": [0.97, 0.685, 0.85], "rotation": [-0.0, 0.0, -0.0], "scale": [0.6, 0.3, 0.42]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "carrier", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "carrier"}}, "material": "carrier", "materialLayers": ["carrier"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.002, "normalPattern": "moulded plastic", "displacementPattern": "", "occlusionPattern": "contact shadow", "edgeWearPattern": "scuffs", "notes": "plastic surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(239, 228, 204, 1.0)", "secondaryAlbedo": "rgba(79, 127, 166, 1.0)", "materialClass": "plastic", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}, "uvContract": {"status": "unwrapped", "strategy": "generated procedural coordinates", "materialId": "carrier"}, "materialRegions": [{"regionId": "carrier", "materialId": "carrier", "profileId": "plastic.matte", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/18-carrier.png", "bbox": {"x": 470, "y": 362, "width": 50, "height": 12}, "sourceWidth": 768, "sourceHeight": 512, "loaderWarnings": [], "coverage": 0.0015}}]};
  node_carrier_85.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "carrier", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "carrier"}};
  (nodes["slab"] ?? root).add(node_carrier_85);
  nodes["carrier"] = node_carrier_85;
  const mesh_carrier_85Geometry = endpoint_carrier_85
    ? new THREE.CylinderGeometry(endpoint_carrier_85.endRadius, endpoint_carrier_85.baseRadius, endpoint_carrier_85.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_carrier_85) {
    mesh_carrier_85Geometry.scale(0.6, 0.3, 0.42);
  }
  const mesh_carrier_85 = new THREE.Mesh(
    mesh_carrier_85Geometry,
    materialMap["carrier"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_carrier_85.name = "Pet carrier box";
  if (endpoint_carrier_85) {
    mesh_carrier_85.position.copy(endpoint_carrier_85.midpoint);
    mesh_carrier_85.quaternion.copy(endpoint_carrier_85.quaternion);
  }
  mesh_carrier_85.castShadow = options.castShadow ?? true;
  mesh_carrier_85.receiveShadow = options.receiveShadow ?? true;
  mesh_carrier_85.userData.sculptComponent = {"id": "carrier", "name": "Pet carrier box", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab", "attachment": null, "dimensions": {"width": 0.6, "height": 0.3, "depth": 0.42, "units": "m", "confidence": 0.8}, "transform": {"position": [0.97, 0.685, 0.85], "rotation": [-0.0, 0.0, -0.0], "scale": [0.6, 0.3, 0.42]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "carrier", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "carrier"}}, "material": "carrier", "materialLayers": ["carrier"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.002, "normalPattern": "moulded plastic", "displacementPattern": "", "occlusionPattern": "contact shadow", "edgeWearPattern": "scuffs", "notes": "plastic surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(239, 228, 204, 1.0)", "secondaryAlbedo": "rgba(79, 127, 166, 1.0)", "materialClass": "plastic", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}, "uvContract": {"status": "unwrapped", "strategy": "generated procedural coordinates", "materialId": "carrier"}, "materialRegions": [{"regionId": "carrier", "materialId": "carrier", "profileId": "plastic.matte", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/18-carrier.png", "bbox": {"x": 470, "y": 362, "width": 50, "height": 12}, "sourceWidth": 768, "sourceHeight": 512, "loaderWarnings": [], "coverage": 0.0015}}]};
  node_carrier_85.add(mesh_carrier_85);
  meshes["carrier"] = mesh_carrier_85;
  colliders["carrier"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["carrier"] ??= [];
  destructionGroups["carrier"].push(node_carrier_85);

  const endpoint_carrier_base_86 = makeAttachmentEndpoint(null);
  const node_carrier_base_86 = new THREE.Group();
  node_carrier_base_86.name = "Pet carrier base tray__pivot";
  node_carrier_base_86.scale.set(1, 1, 1);
  if (endpoint_carrier_base_86) {
    node_carrier_base_86.position.copy(endpoint_carrier_base_86.start);
    node_carrier_base_86.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_carrier_base_86.position.set(0.0, -0.18000000000000005, 0.0);
    node_carrier_base_86.rotation.set(-0.0, 0.0, -0.0);
  }
  node_carrier_base_86.userData.sculptComponent = {"id": "carrier_base", "name": "Pet carrier base tray", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "carrier", "attachment": null, "dimensions": {"width": 0.62, "height": 0.12, "depth": 0.44, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, -0.18000000000000005, 0.0], "rotation": [-0.0, 0.0, -0.0], "scale": [0.62, 0.12, 0.44]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "carrier_base", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "carrier_base"}}, "material": "carrier_base", "materialLayers": ["carrier_base"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.002, "normalPattern": "moulded plastic", "displacementPattern": "", "occlusionPattern": "contact shadow", "edgeWearPattern": "scuffs", "notes": "plastic surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(79, 127, 166, 1.0)", "secondaryAlbedo": "rgba(79, 127, 166, 1.0)", "materialClass": "plastic", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}, "uvContract": {"status": "unwrapped", "strategy": "generated procedural coordinates", "materialId": "carrier_base"}, "materialRegions": [{"regionId": "carrier_base", "materialId": "carrier_base", "profileId": "plastic.matte", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/19-carrier_base.png", "bbox": {"x": 470, "y": 392, "width": 50, "height": 8}, "sourceWidth": 768, "sourceHeight": 512, "loaderWarnings": [], "coverage": 0.001}}]};
  node_carrier_base_86.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "carrier_base", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "carrier_base"}};
  (nodes["carrier"] ?? root).add(node_carrier_base_86);
  nodes["carrier_base"] = node_carrier_base_86;
  const mesh_carrier_base_86Geometry = endpoint_carrier_base_86
    ? new THREE.CylinderGeometry(endpoint_carrier_base_86.endRadius, endpoint_carrier_base_86.baseRadius, endpoint_carrier_base_86.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_carrier_base_86) {
    mesh_carrier_base_86Geometry.scale(0.62, 0.12, 0.44);
  }
  const mesh_carrier_base_86 = new THREE.Mesh(
    mesh_carrier_base_86Geometry,
    materialMap["carrier_base"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_carrier_base_86.name = "Pet carrier base tray";
  if (endpoint_carrier_base_86) {
    mesh_carrier_base_86.position.copy(endpoint_carrier_base_86.midpoint);
    mesh_carrier_base_86.quaternion.copy(endpoint_carrier_base_86.quaternion);
  }
  mesh_carrier_base_86.castShadow = options.castShadow ?? true;
  mesh_carrier_base_86.receiveShadow = options.receiveShadow ?? true;
  mesh_carrier_base_86.userData.sculptComponent = {"id": "carrier_base", "name": "Pet carrier base tray", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "carrier", "attachment": null, "dimensions": {"width": 0.62, "height": 0.12, "depth": 0.44, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, -0.18000000000000005, 0.0], "rotation": [-0.0, 0.0, -0.0], "scale": [0.62, 0.12, 0.44]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "carrier_base", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "carrier_base"}}, "material": "carrier_base", "materialLayers": ["carrier_base"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.002, "normalPattern": "moulded plastic", "displacementPattern": "", "occlusionPattern": "contact shadow", "edgeWearPattern": "scuffs", "notes": "plastic surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(79, 127, 166, 1.0)", "secondaryAlbedo": "rgba(79, 127, 166, 1.0)", "materialClass": "plastic", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}, "uvContract": {"status": "unwrapped", "strategy": "generated procedural coordinates", "materialId": "carrier_base"}, "materialRegions": [{"regionId": "carrier_base", "materialId": "carrier_base", "profileId": "plastic.matte", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/19-carrier_base.png", "bbox": {"x": 470, "y": 392, "width": 50, "height": 8}, "sourceWidth": 768, "sourceHeight": 512, "loaderWarnings": [], "coverage": 0.001}}]};
  node_carrier_base_86.add(mesh_carrier_base_86);
  meshes["carrier_base"] = mesh_carrier_base_86;
  colliders["carrier_base"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["carrier_base"] ??= [];
  destructionGroups["carrier_base"].push(node_carrier_base_86);

  const attachment_downpipe_87 = {"parentId": "wall_l", "parentSocket": "wall_l-surface", "localStart": [-0.16000000000000014, -1.165, 1.45], "localEnd": [-0.16000000000000014, 1.2349999999999999, 1.45], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.045, "endRadius": 0.045, "evidenceRefs": ["full-object"]};
  const endpoint_downpipe_87 = makeAttachmentEndpoint(attachment_downpipe_87);
  const node_downpipe_87 = new THREE.Group();
  node_downpipe_87.name = "Grey downpipe__pivot";
  node_downpipe_87.scale.set(1, 1, 1);
  if (endpoint_downpipe_87) {
    node_downpipe_87.position.copy(endpoint_downpipe_87.start);
    node_downpipe_87.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_downpipe_87.position.set(-0.16000000000000014, 0.03499999999999992, 1.45);
    node_downpipe_87.rotation.set(0.0, 0.0, 0.0);
  }
  node_downpipe_87.userData.sculptComponent = {"id": "downpipe", "name": "Grey downpipe", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "wall_l", "attachment": {"parentId": "wall_l", "parentSocket": "wall_l-surface", "localStart": [-0.16000000000000014, -1.165, 1.45], "localEnd": [-0.16000000000000014, 1.2349999999999999, 1.45], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.045, "endRadius": 0.045, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.09, "height": 2.4, "depth": 0.09, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.16000000000000014, 0.03499999999999992, 1.45], "rotation": [0, 0, 0], "scale": [0.09, 2.4, 0.09]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "downpipe", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "pipe"}}, "material": "pipe", "materialLayers": ["pipe"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(142, 146, 150, 1.0)", "secondaryAlbedo": "rgba(142, 146, 150, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}, "uvContract": {"status": "unwrapped", "strategy": "generated procedural coordinates", "materialId": "pipe"}, "materialRegions": [{"regionId": "pipe", "materialId": "pipe", "profileId": "metal.aluminum", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/13-pipe.png", "bbox": {"x": 152, "y": 250, "width": 8, "height": 60}, "sourceWidth": 768, "sourceHeight": 512, "loaderWarnings": [], "coverage": 0.0012}}]};
  node_downpipe_87.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "downpipe", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "pipe"}};
  (nodes["wall_l"] ?? root).add(node_downpipe_87);
  nodes["downpipe"] = node_downpipe_87;
  const mesh_downpipe_87Geometry = endpoint_downpipe_87
    ? new THREE.CylinderGeometry(endpoint_downpipe_87.endRadius, endpoint_downpipe_87.baseRadius, endpoint_downpipe_87.length, 16, 6)
    : new THREE.CylinderGeometry(0.5, 0.5, 1, 24, 8);
  if (!endpoint_downpipe_87) {
    mesh_downpipe_87Geometry.scale(0.09, 2.4, 0.09);
  }
  const mesh_downpipe_87 = new THREE.Mesh(
    mesh_downpipe_87Geometry,
    materialMap["pipe"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_downpipe_87.name = "Grey downpipe";
  if (endpoint_downpipe_87) {
    mesh_downpipe_87.position.copy(endpoint_downpipe_87.midpoint);
    mesh_downpipe_87.quaternion.copy(endpoint_downpipe_87.quaternion);
  }
  mesh_downpipe_87.castShadow = options.castShadow ?? true;
  mesh_downpipe_87.receiveShadow = options.receiveShadow ?? true;
  mesh_downpipe_87.userData.sculptComponent = {"id": "downpipe", "name": "Grey downpipe", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "wall_l", "attachment": {"parentId": "wall_l", "parentSocket": "wall_l-surface", "localStart": [-0.16000000000000014, -1.165, 1.45], "localEnd": [-0.16000000000000014, 1.2349999999999999, 1.45], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.045, "endRadius": 0.045, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.09, "height": 2.4, "depth": 0.09, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.16000000000000014, 0.03499999999999992, 1.45], "rotation": [0, 0, 0], "scale": [0.09, 2.4, 0.09]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "downpipe", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "pipe"}}, "material": "pipe", "materialLayers": ["pipe"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(142, 146, 150, 1.0)", "secondaryAlbedo": "rgba(142, 146, 150, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}, "uvContract": {"status": "unwrapped", "strategy": "generated procedural coordinates", "materialId": "pipe"}, "materialRegions": [{"regionId": "pipe", "materialId": "pipe", "profileId": "metal.aluminum", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/13-pipe.png", "bbox": {"x": 152, "y": 250, "width": 8, "height": 60}, "sourceWidth": 768, "sourceHeight": 512, "loaderWarnings": [], "coverage": 0.0012}}]};
  node_downpipe_87.add(mesh_downpipe_87);
  meshes["downpipe"] = mesh_downpipe_87;
  colliders["downpipe"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["downpipe"] ??= [];
  destructionGroups["downpipe"].push(node_downpipe_87);

  const endpoint_bench_seat_88 = makeAttachmentEndpoint(null);
  const node_bench_seat_88 = new THREE.Group();
  node_bench_seat_88.name = "Wooden bench seat__pivot";
  node_bench_seat_88.scale.set(1, 1, 1);
  if (endpoint_bench_seat_88) {
    node_bench_seat_88.position.copy(endpoint_bench_seat_88.start);
    node_bench_seat_88.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_bench_seat_88.position.set(-1.27, 0.355, 1.5499999999999998);
    node_bench_seat_88.rotation.set(-0.0, 0.0, -0.0);
  }
  node_bench_seat_88.userData.sculptComponent = {"id": "bench_seat", "name": "Wooden bench seat", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab", "attachment": null, "dimensions": {"width": 0.92, "height": 0.06, "depth": 0.36, "units": "m", "confidence": 0.8}, "transform": {"position": [-1.27, 0.355, 1.5499999999999998], "rotation": [-0.0, 0.0, -0.0], "scale": [0.92, 0.06, 0.36]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "bench_seat", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wood"}}, "material": "wood", "materialLayers": ["wood"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(182, 106, 50, 1.0)", "secondaryAlbedo": "rgba(154, 86, 38, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}, "uvContract": {"status": "unwrapped", "strategy": "generated procedural coordinates", "materialId": "wood"}, "materialRegions": [{"regionId": "wood", "materialId": "wood", "profileId": "wood.varnished", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/11-wood.png", "bbox": {"x": 175, "y": 380, "width": 50, "height": 12}, "sourceWidth": 768, "sourceHeight": 512, "loaderWarnings": [], "coverage": 0.0015}}]};
  node_bench_seat_88.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "bench_seat", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wood"}};
  (nodes["slab"] ?? root).add(node_bench_seat_88);
  nodes["bench_seat"] = node_bench_seat_88;
  const mesh_bench_seat_88Geometry = endpoint_bench_seat_88
    ? new THREE.CylinderGeometry(endpoint_bench_seat_88.endRadius, endpoint_bench_seat_88.baseRadius, endpoint_bench_seat_88.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_bench_seat_88) {
    mesh_bench_seat_88Geometry.scale(0.92, 0.06, 0.36);
  }
  const mesh_bench_seat_88 = new THREE.Mesh(
    mesh_bench_seat_88Geometry,
    materialMap["wood"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_bench_seat_88.name = "Wooden bench seat";
  if (endpoint_bench_seat_88) {
    mesh_bench_seat_88.position.copy(endpoint_bench_seat_88.midpoint);
    mesh_bench_seat_88.quaternion.copy(endpoint_bench_seat_88.quaternion);
  }
  mesh_bench_seat_88.castShadow = options.castShadow ?? true;
  mesh_bench_seat_88.receiveShadow = options.receiveShadow ?? true;
  mesh_bench_seat_88.userData.sculptComponent = {"id": "bench_seat", "name": "Wooden bench seat", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab", "attachment": null, "dimensions": {"width": 0.92, "height": 0.06, "depth": 0.36, "units": "m", "confidence": 0.8}, "transform": {"position": [-1.27, 0.355, 1.5499999999999998], "rotation": [-0.0, 0.0, -0.0], "scale": [0.92, 0.06, 0.36]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "bench_seat", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wood"}}, "material": "wood", "materialLayers": ["wood"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(182, 106, 50, 1.0)", "secondaryAlbedo": "rgba(154, 86, 38, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}, "uvContract": {"status": "unwrapped", "strategy": "generated procedural coordinates", "materialId": "wood"}, "materialRegions": [{"regionId": "wood", "materialId": "wood", "profileId": "wood.varnished", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/11-wood.png", "bbox": {"x": 175, "y": 380, "width": 50, "height": 12}, "sourceWidth": 768, "sourceHeight": 512, "loaderWarnings": [], "coverage": 0.0015}}]};
  node_bench_seat_88.add(mesh_bench_seat_88);
  meshes["bench_seat"] = mesh_bench_seat_88;
  colliders["bench_seat"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["bench_seat"] ??= [];
  destructionGroups["bench_seat"].push(node_bench_seat_88);

  const endpoint_bench_back_89 = makeAttachmentEndpoint(null);
  const node_bench_back_89 = new THREE.Group();
  node_bench_back_89.name = "Bench backrest__pivot";
  node_bench_back_89.scale.set(1, 1, 1);
  if (endpoint_bench_back_89) {
    node_bench_back_89.position.copy(endpoint_bench_back_89.start);
    node_bench_back_89.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_bench_back_89.position.set(0.0, 0.26999999999999996, -0.16999999999999998);
    node_bench_back_89.rotation.set(-0.0, 0.0, -0.0);
  }
  node_bench_back_89.userData.sculptComponent = {"id": "bench_back", "name": "Bench backrest", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "bench_seat", "attachment": null, "dimensions": {"width": 0.92, "height": 0.28, "depth": 0.05, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, 0.26999999999999996, -0.16999999999999998], "rotation": [-0.0, 0.0, -0.0], "scale": [0.92, 0.28, 0.05]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "bench_back", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wood"}}, "material": "wood", "materialLayers": ["wood"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(182, 106, 50, 1.0)", "secondaryAlbedo": "rgba(154, 86, 38, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_bench_back_89.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "bench_back", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wood"}};
  (nodes["bench_seat"] ?? root).add(node_bench_back_89);
  nodes["bench_back"] = node_bench_back_89;
  const mesh_bench_back_89Geometry = endpoint_bench_back_89
    ? new THREE.CylinderGeometry(endpoint_bench_back_89.endRadius, endpoint_bench_back_89.baseRadius, endpoint_bench_back_89.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_bench_back_89) {
    mesh_bench_back_89Geometry.scale(0.92, 0.28, 0.05);
  }
  const mesh_bench_back_89 = new THREE.Mesh(
    mesh_bench_back_89Geometry,
    materialMap["wood"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_bench_back_89.name = "Bench backrest";
  if (endpoint_bench_back_89) {
    mesh_bench_back_89.position.copy(endpoint_bench_back_89.midpoint);
    mesh_bench_back_89.quaternion.copy(endpoint_bench_back_89.quaternion);
  }
  mesh_bench_back_89.castShadow = options.castShadow ?? true;
  mesh_bench_back_89.receiveShadow = options.receiveShadow ?? true;
  mesh_bench_back_89.userData.sculptComponent = {"id": "bench_back", "name": "Bench backrest", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "bench_seat", "attachment": null, "dimensions": {"width": 0.92, "height": 0.28, "depth": 0.05, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, 0.26999999999999996, -0.16999999999999998], "rotation": [-0.0, 0.0, -0.0], "scale": [0.92, 0.28, 0.05]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "bench_back", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wood"}}, "material": "wood", "materialLayers": ["wood"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(182, 106, 50, 1.0)", "secondaryAlbedo": "rgba(154, 86, 38, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_bench_back_89.add(mesh_bench_back_89);
  meshes["bench_back"] = mesh_bench_back_89;
  colliders["bench_back"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["bench_back"] ??= [];
  destructionGroups["bench_back"].push(node_bench_back_89);

  const attachment_bench_leg_0_90 = {"parentId": "bench_seat", "parentSocket": "bench_seat-surface", "localStart": [-0.3999999999999999, -0.26, 0.050000000000000044], "localEnd": [-0.3999999999999999, 0.09999999999999998, 0.050000000000000044], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.03, "endRadius": 0.03, "evidenceRefs": ["full-object"]};
  const endpoint_bench_leg_0_90 = makeAttachmentEndpoint(attachment_bench_leg_0_90);
  const node_bench_leg_0_90 = new THREE.Group();
  node_bench_leg_0_90.name = "Bench leg__pivot";
  node_bench_leg_0_90.scale.set(1, 1, 1);
  if (endpoint_bench_leg_0_90) {
    node_bench_leg_0_90.position.copy(endpoint_bench_leg_0_90.start);
    node_bench_leg_0_90.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_bench_leg_0_90.position.set(-0.3999999999999999, -0.08000000000000002, 0.050000000000000044);
    node_bench_leg_0_90.rotation.set(0.0, 0.0, 0.0);
  }
  node_bench_leg_0_90.userData.sculptComponent = {"id": "bench_leg_0", "name": "Bench leg", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "bench_seat", "attachment": {"parentId": "bench_seat", "parentSocket": "bench_seat-surface", "localStart": [-0.3999999999999999, -0.26, 0.050000000000000044], "localEnd": [-0.3999999999999999, 0.09999999999999998, 0.050000000000000044], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.03, "endRadius": 0.03, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.06, "height": 0.36, "depth": 0.06, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.3999999999999999, -0.08000000000000002, 0.050000000000000044], "rotation": [0, 0, 0], "scale": [0.06, 0.36, 0.06]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "bench_leg_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wood"}}, "material": "wood", "materialLayers": ["wood"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(182, 106, 50, 1.0)", "secondaryAlbedo": "rgba(154, 86, 38, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_bench_leg_0_90.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "bench_leg_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wood"}};
  (nodes["bench_seat"] ?? root).add(node_bench_leg_0_90);
  nodes["bench_leg_0"] = node_bench_leg_0_90;
  const mesh_bench_leg_0_90Geometry = endpoint_bench_leg_0_90
    ? new THREE.CylinderGeometry(endpoint_bench_leg_0_90.endRadius, endpoint_bench_leg_0_90.baseRadius, endpoint_bench_leg_0_90.length, 16, 6)
    : new THREE.CylinderGeometry(0.5, 0.5, 1, 24, 8);
  if (!endpoint_bench_leg_0_90) {
    mesh_bench_leg_0_90Geometry.scale(0.06, 0.36, 0.06);
  }
  const mesh_bench_leg_0_90 = new THREE.Mesh(
    mesh_bench_leg_0_90Geometry,
    materialMap["wood"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_bench_leg_0_90.name = "Bench leg";
  if (endpoint_bench_leg_0_90) {
    mesh_bench_leg_0_90.position.copy(endpoint_bench_leg_0_90.midpoint);
    mesh_bench_leg_0_90.quaternion.copy(endpoint_bench_leg_0_90.quaternion);
  }
  mesh_bench_leg_0_90.castShadow = options.castShadow ?? true;
  mesh_bench_leg_0_90.receiveShadow = options.receiveShadow ?? true;
  mesh_bench_leg_0_90.userData.sculptComponent = {"id": "bench_leg_0", "name": "Bench leg", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "bench_seat", "attachment": {"parentId": "bench_seat", "parentSocket": "bench_seat-surface", "localStart": [-0.3999999999999999, -0.26, 0.050000000000000044], "localEnd": [-0.3999999999999999, 0.09999999999999998, 0.050000000000000044], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.03, "endRadius": 0.03, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.06, "height": 0.36, "depth": 0.06, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.3999999999999999, -0.08000000000000002, 0.050000000000000044], "rotation": [0, 0, 0], "scale": [0.06, 0.36, 0.06]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "bench_leg_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wood"}}, "material": "wood", "materialLayers": ["wood"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(182, 106, 50, 1.0)", "secondaryAlbedo": "rgba(154, 86, 38, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_bench_leg_0_90.add(mesh_bench_leg_0_90);
  meshes["bench_leg_0"] = mesh_bench_leg_0_90;
  colliders["bench_leg_0"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["bench_leg_0"] ??= [];
  destructionGroups["bench_leg_0"].push(node_bench_leg_0_90);

  const attachment_bench_leg_1_91 = {"parentId": "bench_seat", "parentSocket": "bench_seat-surface", "localStart": [0.4, -0.26, 0.050000000000000044], "localEnd": [0.4, 0.09999999999999998, 0.050000000000000044], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.03, "endRadius": 0.03, "evidenceRefs": ["full-object"]};
  const endpoint_bench_leg_1_91 = makeAttachmentEndpoint(attachment_bench_leg_1_91);
  const node_bench_leg_1_91 = new THREE.Group();
  node_bench_leg_1_91.name = "Bench leg__pivot";
  node_bench_leg_1_91.scale.set(1, 1, 1);
  if (endpoint_bench_leg_1_91) {
    node_bench_leg_1_91.position.copy(endpoint_bench_leg_1_91.start);
    node_bench_leg_1_91.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_bench_leg_1_91.position.set(0.4, -0.08000000000000002, 0.050000000000000044);
    node_bench_leg_1_91.rotation.set(0.0, 0.0, 0.0);
  }
  node_bench_leg_1_91.userData.sculptComponent = {"id": "bench_leg_1", "name": "Bench leg", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "bench_seat", "attachment": {"parentId": "bench_seat", "parentSocket": "bench_seat-surface", "localStart": [0.4, -0.26, 0.050000000000000044], "localEnd": [0.4, 0.09999999999999998, 0.050000000000000044], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.03, "endRadius": 0.03, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.06, "height": 0.36, "depth": 0.06, "units": "m", "confidence": 0.8}, "transform": {"position": [0.4, -0.08000000000000002, 0.050000000000000044], "rotation": [0, 0, 0], "scale": [0.06, 0.36, 0.06]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "bench_leg_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wood"}}, "material": "wood", "materialLayers": ["wood"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(182, 106, 50, 1.0)", "secondaryAlbedo": "rgba(154, 86, 38, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_bench_leg_1_91.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "bench_leg_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wood"}};
  (nodes["bench_seat"] ?? root).add(node_bench_leg_1_91);
  nodes["bench_leg_1"] = node_bench_leg_1_91;
  const mesh_bench_leg_1_91Geometry = endpoint_bench_leg_1_91
    ? new THREE.CylinderGeometry(endpoint_bench_leg_1_91.endRadius, endpoint_bench_leg_1_91.baseRadius, endpoint_bench_leg_1_91.length, 16, 6)
    : new THREE.CylinderGeometry(0.5, 0.5, 1, 24, 8);
  if (!endpoint_bench_leg_1_91) {
    mesh_bench_leg_1_91Geometry.scale(0.06, 0.36, 0.06);
  }
  const mesh_bench_leg_1_91 = new THREE.Mesh(
    mesh_bench_leg_1_91Geometry,
    materialMap["wood"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_bench_leg_1_91.name = "Bench leg";
  if (endpoint_bench_leg_1_91) {
    mesh_bench_leg_1_91.position.copy(endpoint_bench_leg_1_91.midpoint);
    mesh_bench_leg_1_91.quaternion.copy(endpoint_bench_leg_1_91.quaternion);
  }
  mesh_bench_leg_1_91.castShadow = options.castShadow ?? true;
  mesh_bench_leg_1_91.receiveShadow = options.receiveShadow ?? true;
  mesh_bench_leg_1_91.userData.sculptComponent = {"id": "bench_leg_1", "name": "Bench leg", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "bench_seat", "attachment": {"parentId": "bench_seat", "parentSocket": "bench_seat-surface", "localStart": [0.4, -0.26, 0.050000000000000044], "localEnd": [0.4, 0.09999999999999998, 0.050000000000000044], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.03, "endRadius": 0.03, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.06, "height": 0.36, "depth": 0.06, "units": "m", "confidence": 0.8}, "transform": {"position": [0.4, -0.08000000000000002, 0.050000000000000044], "rotation": [0, 0, 0], "scale": [0.06, 0.36, 0.06]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "bench_leg_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wood"}}, "material": "wood", "materialLayers": ["wood"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.004, "normalPattern": "wood grain", "displacementPattern": "", "occlusionPattern": "frame corner occlusion", "edgeWearPattern": "rubbed varnish on edges", "notes": "wood surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(182, 106, 50, 1.0)", "secondaryAlbedo": "rgba(154, 86, 38, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_bench_leg_1_91.add(mesh_bench_leg_1_91);
  meshes["bench_leg_1"] = mesh_bench_leg_1_91;
  colliders["bench_leg_1"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["bench_leg_1"] ??= [];
  destructionGroups["bench_leg_1"].push(node_bench_leg_1_91);

  const attachment_bowl_92 = {"parentId": "slab", "parentSocket": "slab-surface", "localStart": [-0.63, 0.09499999999999999, 1.7], "localEnd": [-0.63, 0.195, 1.7], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.19, "endRadius": 0.19, "evidenceRefs": ["full-object"]};
  const endpoint_bowl_92 = makeAttachmentEndpoint(attachment_bowl_92);
  const node_bowl_92 = new THREE.Group();
  node_bowl_92.name = "Steel pet bowl__pivot";
  node_bowl_92.scale.set(1, 1, 1);
  if (endpoint_bowl_92) {
    node_bowl_92.position.copy(endpoint_bowl_92.start);
    node_bowl_92.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_bowl_92.position.set(-0.63, 0.145, 1.7);
    node_bowl_92.rotation.set(0.0, 0.0, 0.0);
  }
  node_bowl_92.userData.sculptComponent = {"id": "bowl", "name": "Steel pet bowl", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab", "attachment": {"parentId": "slab", "parentSocket": "slab-surface", "localStart": [-0.63, 0.09499999999999999, 1.7], "localEnd": [-0.63, 0.195, 1.7], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.19, "endRadius": 0.19, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.38, "height": 0.1, "depth": 0.38, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.63, 0.145, 1.7], "rotation": [0, 0, 0], "scale": [0.38, 0.1, 0.38]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "bowl", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "steel"}}, "material": "steel", "materialLayers": ["steel"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(199, 204, 208, 1.0)", "secondaryAlbedo": "rgba(199, 204, 208, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_bowl_92.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "bowl", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "steel"}};
  (nodes["slab"] ?? root).add(node_bowl_92);
  nodes["bowl"] = node_bowl_92;
  const mesh_bowl_92Geometry = endpoint_bowl_92
    ? new THREE.CylinderGeometry(endpoint_bowl_92.endRadius, endpoint_bowl_92.baseRadius, endpoint_bowl_92.length, 16, 6)
    : new THREE.CylinderGeometry(0.5, 0.5, 1, 24, 8);
  if (!endpoint_bowl_92) {
    mesh_bowl_92Geometry.scale(0.38, 0.1, 0.38);
  }
  const mesh_bowl_92 = new THREE.Mesh(
    mesh_bowl_92Geometry,
    materialMap["steel"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_bowl_92.name = "Steel pet bowl";
  if (endpoint_bowl_92) {
    mesh_bowl_92.position.copy(endpoint_bowl_92.midpoint);
    mesh_bowl_92.quaternion.copy(endpoint_bowl_92.quaternion);
  }
  mesh_bowl_92.castShadow = options.castShadow ?? true;
  mesh_bowl_92.receiveShadow = options.receiveShadow ?? true;
  mesh_bowl_92.userData.sculptComponent = {"id": "bowl", "name": "Steel pet bowl", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "hard-edged built element assembled from primitives", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab", "attachment": {"parentId": "slab", "parentSocket": "slab-surface", "localStart": [-0.63, 0.09499999999999999, 1.7], "localEnd": [-0.63, 0.195, 1.7], "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": 0.19, "endRadius": 0.19, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.38, "height": 0.1, "depth": 0.38, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.63, 0.145, 1.7], "rotation": [0, 0, 0], "scale": [0.38, 0.1, 0.38]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "bowl", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "steel"}}, "material": "steel", "materialLayers": ["steel"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "brushed/slat ribs", "displacementPattern": "", "occlusionPattern": "slat groove occlusion", "edgeWearPattern": "paint wear on edges", "notes": "metal surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(199, 204, 208, 1.0)", "secondaryAlbedo": "rgba(199, 204, 208, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_bowl_92.add(mesh_bowl_92);
  meshes["bowl"] = mesh_bowl_92;
  colliders["bowl"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["bowl"] ??= [];
  destructionGroups["bowl"].push(node_bowl_92);

  const endpoint_pot_93 = makeAttachmentEndpoint(null);
  const node_pot_93 = new THREE.Group();
  node_pot_93.name = "Terracotta flower pot__pivot";
  node_pot_93.scale.set(1, 1, 1);
  if (endpoint_pot_93) {
    node_pot_93.position.copy(endpoint_pot_93.start);
    node_pot_93.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_pot_93.position.set(1.6, 0.32499999999999996, 1.6199999999999999);
    node_pot_93.rotation.set(-0.0, 0.0, -0.0);
  }
  node_pot_93.userData.sculptComponent = {"id": "pot", "name": "Terracotta flower pot", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "ellipsoid", "topologyClass": "continuous-sculpt", "topologyRationale": "bellied pot", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab", "attachment": null, "dimensions": {"width": 0.5, "height": 0.48, "depth": 0.5, "units": "m", "confidence": 0.8}, "transform": {"position": [1.6, 0.32499999999999996, 1.6199999999999999], "rotation": [-0.0, 0.0, -0.0], "scale": [0.5, 0.48, 0.5]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "pot", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "clay"}}, "material": "clay", "materialLayers": ["clay"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.01, "normalPattern": "glazed tile with grout grooves", "displacementPattern": "", "occlusionPattern": "grout-line occlusion", "edgeWearPattern": "worn tile edges", "notes": "ceramic surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(194, 122, 78, 1.0)", "secondaryAlbedo": "rgba(194, 122, 78, 1.0)", "materialClass": "ceramic", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}, "uvContract": {"status": "unwrapped", "strategy": "generated procedural coordinates", "materialId": "clay"}, "materialRegions": [{"regionId": "clay", "materialId": "clay", "profileId": "ceramic.glazed", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/20-clay.png", "bbox": {"x": 560, "y": 425, "width": 40, "height": 25}, "sourceWidth": 768, "sourceHeight": 512, "loaderWarnings": [], "coverage": 0.0025}}]};
  node_pot_93.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "pot", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "clay"}};
  (nodes["slab"] ?? root).add(node_pot_93);
  nodes["pot"] = node_pot_93;
  const mesh_pot_93Geometry = endpoint_pot_93
    ? new THREE.CylinderGeometry(endpoint_pot_93.endRadius, endpoint_pot_93.baseRadius, endpoint_pot_93.length, 16, 6)
    : new THREE.SphereGeometry(0.5, 32, 20);
  if (!endpoint_pot_93) {
    mesh_pot_93Geometry.scale(0.5, 0.48, 0.5);
  }
  const mesh_pot_93 = new THREE.Mesh(
    mesh_pot_93Geometry,
    materialMap["clay"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_pot_93.name = "Terracotta flower pot";
  if (endpoint_pot_93) {
    mesh_pot_93.position.copy(endpoint_pot_93.midpoint);
    mesh_pot_93.quaternion.copy(endpoint_pot_93.quaternion);
  }
  mesh_pot_93.castShadow = options.castShadow ?? true;
  mesh_pot_93.receiveShadow = options.receiveShadow ?? true;
  mesh_pot_93.userData.sculptComponent = {"id": "pot", "name": "Terracotta flower pot", "level": "meso", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "ellipsoid", "topologyClass": "continuous-sculpt", "topologyRationale": "bellied pot", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "slab", "attachment": null, "dimensions": {"width": 0.5, "height": 0.48, "depth": 0.5, "units": "m", "confidence": 0.8}, "transform": {"position": [1.6, 0.32499999999999996, 1.6199999999999999], "rotation": [-0.0, 0.0, -0.0], "scale": [0.5, 0.48, 0.5]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "pot", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "clay"}}, "material": "clay", "materialLayers": ["clay"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.01, "normalPattern": "glazed tile with grout grooves", "displacementPattern": "", "occlusionPattern": "grout-line occlusion", "edgeWearPattern": "worn tile edges", "notes": "ceramic surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(194, 122, 78, 1.0)", "secondaryAlbedo": "rgba(194, 122, 78, 1.0)", "materialClass": "ceramic", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}, "uvContract": {"status": "unwrapped", "strategy": "generated procedural coordinates", "materialId": "clay"}, "materialRegions": [{"regionId": "clay", "materialId": "clay", "profileId": "ceramic.glazed", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/20-clay.png", "bbox": {"x": 560, "y": 425, "width": 40, "height": 25}, "sourceWidth": 768, "sourceHeight": 512, "loaderWarnings": [], "coverage": 0.0025}}]};
  node_pot_93.add(mesh_pot_93);
  meshes["pot"] = mesh_pot_93;
  colliders["pot"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["pot"] ??= [];
  destructionGroups["pot"].push(node_pot_93);

  const endpoint_leaf_0_94 = makeAttachmentEndpoint(null);
  const node_leaf_0_94 = new THREE.Group();
  node_leaf_0_94.name = "Broad leaf__pivot";
  node_leaf_0_94.scale.set(1, 1, 1);
  if (endpoint_leaf_0_94) {
    node_leaf_0_94.position.copy(endpoint_leaf_0_94.start);
    node_leaf_0_94.rotation.set(-1.0, 0.0, -0.0);
  } else {
    node_leaf_0_94.position.set(0.0, 0.43, 0.14999999999999997);
    node_leaf_0_94.rotation.set(-1.0, 0.0, -0.0);
  }
  node_leaf_0_94.userData.sculptComponent = {"id": "leaf_0", "name": "Broad leaf", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "ellipsoid", "topologyClass": "continuous-sculpt", "topologyRationale": "leaf blade", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "pot", "attachment": null, "dimensions": {"width": 0.18, "height": 0.05, "depth": 0.46, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, 0.43, 0.14999999999999997], "rotation": [-1.0, 0.0, -0.0], "scale": [0.18, 0.05, 0.46]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "leaf_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "leaf"}}, "material": "leaf", "materialLayers": ["leaf"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "leaf venation", "displacementPattern": "", "occlusionPattern": "leaf overlap occlusion", "edgeWearPattern": "", "notes": "unknown surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(95, 154, 60, 1.0)", "secondaryAlbedo": "rgba(95, 154, 60, 1.0)", "materialClass": "unknown", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}, "uvContract": {"status": "unwrapped", "strategy": "generated procedural coordinates", "materialId": "leaf"}, "materialRegions": [{"regionId": "leaf", "materialId": "leaf", "profileId": "fabric.woven-matte", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/21-leaf.png", "bbox": {"x": 548, "y": 360, "width": 20, "height": 20}, "sourceWidth": 768, "sourceHeight": 512, "loaderWarnings": [], "coverage": 0.001}}]};
  node_leaf_0_94.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "leaf_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "leaf"}};
  (nodes["pot"] ?? root).add(node_leaf_0_94);
  nodes["leaf_0"] = node_leaf_0_94;
  const mesh_leaf_0_94Geometry = endpoint_leaf_0_94
    ? new THREE.CylinderGeometry(endpoint_leaf_0_94.endRadius, endpoint_leaf_0_94.baseRadius, endpoint_leaf_0_94.length, 16, 6)
    : new THREE.SphereGeometry(0.5, 32, 20);
  if (!endpoint_leaf_0_94) {
    mesh_leaf_0_94Geometry.scale(0.18, 0.05, 0.46);
  }
  const mesh_leaf_0_94 = new THREE.Mesh(
    mesh_leaf_0_94Geometry,
    materialMap["leaf"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_leaf_0_94.name = "Broad leaf";
  if (endpoint_leaf_0_94) {
    mesh_leaf_0_94.position.copy(endpoint_leaf_0_94.midpoint);
    mesh_leaf_0_94.quaternion.copy(endpoint_leaf_0_94.quaternion);
  }
  mesh_leaf_0_94.castShadow = options.castShadow ?? true;
  mesh_leaf_0_94.receiveShadow = options.receiveShadow ?? true;
  mesh_leaf_0_94.userData.sculptComponent = {"id": "leaf_0", "name": "Broad leaf", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "ellipsoid", "topologyClass": "continuous-sculpt", "topologyRationale": "leaf blade", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "pot", "attachment": null, "dimensions": {"width": 0.18, "height": 0.05, "depth": 0.46, "units": "m", "confidence": 0.8}, "transform": {"position": [0.0, 0.43, 0.14999999999999997], "rotation": [-1.0, 0.0, -0.0], "scale": [0.18, 0.05, 0.46]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "leaf_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "leaf"}}, "material": "leaf", "materialLayers": ["leaf"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "leaf venation", "displacementPattern": "", "occlusionPattern": "leaf overlap occlusion", "edgeWearPattern": "", "notes": "unknown surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(95, 154, 60, 1.0)", "secondaryAlbedo": "rgba(95, 154, 60, 1.0)", "materialClass": "unknown", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}, "uvContract": {"status": "unwrapped", "strategy": "generated procedural coordinates", "materialId": "leaf"}, "materialRegions": [{"regionId": "leaf", "materialId": "leaf", "profileId": "fabric.woven-matte", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/21-leaf.png", "bbox": {"x": 548, "y": 360, "width": 20, "height": 20}, "sourceWidth": 768, "sourceHeight": 512, "loaderWarnings": [], "coverage": 0.001}}]};
  node_leaf_0_94.add(mesh_leaf_0_94);
  meshes["leaf_0"] = mesh_leaf_0_94;
  colliders["leaf_0"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["leaf_0"] ??= [];
  destructionGroups["leaf_0"].push(node_leaf_0_94);

  const endpoint_leaf_1_95 = makeAttachmentEndpoint(null);
  const node_leaf_1_95 = new THREE.Group();
  node_leaf_1_95.name = "Broad leaf__pivot";
  node_leaf_1_95.scale.set(1, 1, 1);
  if (endpoint_leaf_1_95) {
    node_leaf_1_95.position.copy(endpoint_leaf_1_95.start);
    node_leaf_1_95.rotation.set(-1.0, 0.8975979010256552, -0.0);
  } else {
    node_leaf_1_95.position.set(0.11727472237020442, 0.53, 0.09352347027881008);
    node_leaf_1_95.rotation.set(-1.0, 0.8975979010256552, -0.0);
  }
  node_leaf_1_95.userData.sculptComponent = {"id": "leaf_1", "name": "Broad leaf", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "ellipsoid", "topologyClass": "continuous-sculpt", "topologyRationale": "leaf blade", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "pot", "attachment": null, "dimensions": {"width": 0.18, "height": 0.05, "depth": 0.46, "units": "m", "confidence": 0.8}, "transform": {"position": [0.11727472237020442, 0.53, 0.09352347027881008], "rotation": [-1.0, 0.8975979010256552, -0.0], "scale": [0.18, 0.05, 0.46]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "leaf_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "leaf"}}, "material": "leaf", "materialLayers": ["leaf"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "leaf venation", "displacementPattern": "", "occlusionPattern": "leaf overlap occlusion", "edgeWearPattern": "", "notes": "unknown surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(95, 154, 60, 1.0)", "secondaryAlbedo": "rgba(95, 154, 60, 1.0)", "materialClass": "unknown", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_leaf_1_95.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "leaf_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "leaf"}};
  (nodes["pot"] ?? root).add(node_leaf_1_95);
  nodes["leaf_1"] = node_leaf_1_95;
  const mesh_leaf_1_95Geometry = endpoint_leaf_1_95
    ? new THREE.CylinderGeometry(endpoint_leaf_1_95.endRadius, endpoint_leaf_1_95.baseRadius, endpoint_leaf_1_95.length, 16, 6)
    : new THREE.SphereGeometry(0.5, 32, 20);
  if (!endpoint_leaf_1_95) {
    mesh_leaf_1_95Geometry.scale(0.18, 0.05, 0.46);
  }
  const mesh_leaf_1_95 = new THREE.Mesh(
    mesh_leaf_1_95Geometry,
    materialMap["leaf"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_leaf_1_95.name = "Broad leaf";
  if (endpoint_leaf_1_95) {
    mesh_leaf_1_95.position.copy(endpoint_leaf_1_95.midpoint);
    mesh_leaf_1_95.quaternion.copy(endpoint_leaf_1_95.quaternion);
  }
  mesh_leaf_1_95.castShadow = options.castShadow ?? true;
  mesh_leaf_1_95.receiveShadow = options.receiveShadow ?? true;
  mesh_leaf_1_95.userData.sculptComponent = {"id": "leaf_1", "name": "Broad leaf", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "ellipsoid", "topologyClass": "continuous-sculpt", "topologyRationale": "leaf blade", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "pot", "attachment": null, "dimensions": {"width": 0.18, "height": 0.05, "depth": 0.46, "units": "m", "confidence": 0.8}, "transform": {"position": [0.11727472237020442, 0.53, 0.09352347027881008], "rotation": [-1.0, 0.8975979010256552, -0.0], "scale": [0.18, 0.05, 0.46]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "leaf_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "leaf"}}, "material": "leaf", "materialLayers": ["leaf"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "leaf venation", "displacementPattern": "", "occlusionPattern": "leaf overlap occlusion", "edgeWearPattern": "", "notes": "unknown surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(95, 154, 60, 1.0)", "secondaryAlbedo": "rgba(95, 154, 60, 1.0)", "materialClass": "unknown", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_leaf_1_95.add(mesh_leaf_1_95);
  meshes["leaf_1"] = mesh_leaf_1_95;
  colliders["leaf_1"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["leaf_1"] ??= [];
  destructionGroups["leaf_1"].push(node_leaf_1_95);

  const endpoint_leaf_2_96 = makeAttachmentEndpoint(null);
  const node_leaf_2_96 = new THREE.Group();
  node_leaf_2_96.name = "Broad leaf__pivot";
  node_leaf_2_96.scale.set(1, 1, 1);
  if (endpoint_leaf_2_96) {
    node_leaf_2_96.position.copy(endpoint_leaf_2_96.start);
    node_leaf_2_96.rotation.set(2.141592653589793, 1.3463968515384828, -3.141592653589793);
  } else {
    node_leaf_2_96.position.set(0.14623918682727366, 0.43, -0.03337814009344714);
    node_leaf_2_96.rotation.set(2.141592653589793, 1.3463968515384828, -3.141592653589793);
  }
  node_leaf_2_96.userData.sculptComponent = {"id": "leaf_2", "name": "Broad leaf", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "ellipsoid", "topologyClass": "continuous-sculpt", "topologyRationale": "leaf blade", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "pot", "attachment": null, "dimensions": {"width": 0.18, "height": 0.05, "depth": 0.46, "units": "m", "confidence": 0.8}, "transform": {"position": [0.14623918682727366, 0.43, -0.03337814009344714], "rotation": [2.141592653589793, 1.3463968515384828, -3.141592653589793], "scale": [0.18, 0.05, 0.46]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "leaf_2", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "leaf"}}, "material": "leaf", "materialLayers": ["leaf"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "leaf venation", "displacementPattern": "", "occlusionPattern": "leaf overlap occlusion", "edgeWearPattern": "", "notes": "unknown surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(95, 154, 60, 1.0)", "secondaryAlbedo": "rgba(95, 154, 60, 1.0)", "materialClass": "unknown", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_leaf_2_96.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "leaf_2", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "leaf"}};
  (nodes["pot"] ?? root).add(node_leaf_2_96);
  nodes["leaf_2"] = node_leaf_2_96;
  const mesh_leaf_2_96Geometry = endpoint_leaf_2_96
    ? new THREE.CylinderGeometry(endpoint_leaf_2_96.endRadius, endpoint_leaf_2_96.baseRadius, endpoint_leaf_2_96.length, 16, 6)
    : new THREE.SphereGeometry(0.5, 32, 20);
  if (!endpoint_leaf_2_96) {
    mesh_leaf_2_96Geometry.scale(0.18, 0.05, 0.46);
  }
  const mesh_leaf_2_96 = new THREE.Mesh(
    mesh_leaf_2_96Geometry,
    materialMap["leaf"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_leaf_2_96.name = "Broad leaf";
  if (endpoint_leaf_2_96) {
    mesh_leaf_2_96.position.copy(endpoint_leaf_2_96.midpoint);
    mesh_leaf_2_96.quaternion.copy(endpoint_leaf_2_96.quaternion);
  }
  mesh_leaf_2_96.castShadow = options.castShadow ?? true;
  mesh_leaf_2_96.receiveShadow = options.receiveShadow ?? true;
  mesh_leaf_2_96.userData.sculptComponent = {"id": "leaf_2", "name": "Broad leaf", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "ellipsoid", "topologyClass": "continuous-sculpt", "topologyRationale": "leaf blade", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "pot", "attachment": null, "dimensions": {"width": 0.18, "height": 0.05, "depth": 0.46, "units": "m", "confidence": 0.8}, "transform": {"position": [0.14623918682727366, 0.43, -0.03337814009344714], "rotation": [2.141592653589793, 1.3463968515384828, -3.141592653589793], "scale": [0.18, 0.05, 0.46]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "leaf_2", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "leaf"}}, "material": "leaf", "materialLayers": ["leaf"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "leaf venation", "displacementPattern": "", "occlusionPattern": "leaf overlap occlusion", "edgeWearPattern": "", "notes": "unknown surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(95, 154, 60, 1.0)", "secondaryAlbedo": "rgba(95, 154, 60, 1.0)", "materialClass": "unknown", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_leaf_2_96.add(mesh_leaf_2_96);
  meshes["leaf_2"] = mesh_leaf_2_96;
  colliders["leaf_2"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["leaf_2"] ??= [];
  destructionGroups["leaf_2"].push(node_leaf_2_96);

  const endpoint_leaf_3_97 = makeAttachmentEndpoint(null);
  const node_leaf_3_97 = new THREE.Group();
  node_leaf_3_97.name = "Broad leaf__pivot";
  node_leaf_3_97.scale.set(1, 1, 1);
  if (endpoint_leaf_3_97) {
    node_leaf_3_97.position.copy(endpoint_leaf_3_97.start);
    node_leaf_3_97.rotation.set(2.141592653589793, 0.44879895051282775, -3.141592653589793);
  } else {
    node_leaf_3_97.position.set(0.06508256086763375, 0.53, -0.13514533018536284);
    node_leaf_3_97.rotation.set(2.141592653589793, 0.44879895051282775, -3.141592653589793);
  }
  node_leaf_3_97.userData.sculptComponent = {"id": "leaf_3", "name": "Broad leaf", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "ellipsoid", "topologyClass": "continuous-sculpt", "topologyRationale": "leaf blade", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "pot", "attachment": null, "dimensions": {"width": 0.18, "height": 0.05, "depth": 0.46, "units": "m", "confidence": 0.8}, "transform": {"position": [0.06508256086763375, 0.53, -0.13514533018536284], "rotation": [2.141592653589793, 0.44879895051282775, -3.141592653589793], "scale": [0.18, 0.05, 0.46]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "leaf_3", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "leaf"}}, "material": "leaf", "materialLayers": ["leaf"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "leaf venation", "displacementPattern": "", "occlusionPattern": "leaf overlap occlusion", "edgeWearPattern": "", "notes": "unknown surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(95, 154, 60, 1.0)", "secondaryAlbedo": "rgba(95, 154, 60, 1.0)", "materialClass": "unknown", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_leaf_3_97.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "leaf_3", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "leaf"}};
  (nodes["pot"] ?? root).add(node_leaf_3_97);
  nodes["leaf_3"] = node_leaf_3_97;
  const mesh_leaf_3_97Geometry = endpoint_leaf_3_97
    ? new THREE.CylinderGeometry(endpoint_leaf_3_97.endRadius, endpoint_leaf_3_97.baseRadius, endpoint_leaf_3_97.length, 16, 6)
    : new THREE.SphereGeometry(0.5, 32, 20);
  if (!endpoint_leaf_3_97) {
    mesh_leaf_3_97Geometry.scale(0.18, 0.05, 0.46);
  }
  const mesh_leaf_3_97 = new THREE.Mesh(
    mesh_leaf_3_97Geometry,
    materialMap["leaf"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_leaf_3_97.name = "Broad leaf";
  if (endpoint_leaf_3_97) {
    mesh_leaf_3_97.position.copy(endpoint_leaf_3_97.midpoint);
    mesh_leaf_3_97.quaternion.copy(endpoint_leaf_3_97.quaternion);
  }
  mesh_leaf_3_97.castShadow = options.castShadow ?? true;
  mesh_leaf_3_97.receiveShadow = options.receiveShadow ?? true;
  mesh_leaf_3_97.userData.sculptComponent = {"id": "leaf_3", "name": "Broad leaf", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "ellipsoid", "topologyClass": "continuous-sculpt", "topologyRationale": "leaf blade", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "pot", "attachment": null, "dimensions": {"width": 0.18, "height": 0.05, "depth": 0.46, "units": "m", "confidence": 0.8}, "transform": {"position": [0.06508256086763375, 0.53, -0.13514533018536284], "rotation": [2.141592653589793, 0.44879895051282775, -3.141592653589793], "scale": [0.18, 0.05, 0.46]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "leaf_3", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "leaf"}}, "material": "leaf", "materialLayers": ["leaf"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "leaf venation", "displacementPattern": "", "occlusionPattern": "leaf overlap occlusion", "edgeWearPattern": "", "notes": "unknown surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(95, 154, 60, 1.0)", "secondaryAlbedo": "rgba(95, 154, 60, 1.0)", "materialClass": "unknown", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_leaf_3_97.add(mesh_leaf_3_97);
  meshes["leaf_3"] = mesh_leaf_3_97;
  colliders["leaf_3"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["leaf_3"] ??= [];
  destructionGroups["leaf_3"].push(node_leaf_3_97);

  const endpoint_leaf_4_98 = makeAttachmentEndpoint(null);
  const node_leaf_4_98 = new THREE.Group();
  node_leaf_4_98.name = "Broad leaf__pivot";
  node_leaf_4_98.scale.set(1, 1, 1);
  if (endpoint_leaf_4_98) {
    node_leaf_4_98.position.copy(endpoint_leaf_4_98.start);
    node_leaf_4_98.rotation.set(2.141592653589793, -0.4487989505128275, -3.141592653589793);
  } else {
    node_leaf_4_98.position.set(-0.06508256086763375, 0.43, -0.13514533018536284);
    node_leaf_4_98.rotation.set(2.141592653589793, -0.4487989505128275, -3.141592653589793);
  }
  node_leaf_4_98.userData.sculptComponent = {"id": "leaf_4", "name": "Broad leaf", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "ellipsoid", "topologyClass": "continuous-sculpt", "topologyRationale": "leaf blade", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "pot", "attachment": null, "dimensions": {"width": 0.18, "height": 0.05, "depth": 0.46, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.06508256086763375, 0.43, -0.13514533018536284], "rotation": [2.141592653589793, -0.4487989505128275, -3.141592653589793], "scale": [0.18, 0.05, 0.46]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "leaf_4", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "leaf"}}, "material": "leaf", "materialLayers": ["leaf"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "leaf venation", "displacementPattern": "", "occlusionPattern": "leaf overlap occlusion", "edgeWearPattern": "", "notes": "unknown surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(95, 154, 60, 1.0)", "secondaryAlbedo": "rgba(95, 154, 60, 1.0)", "materialClass": "unknown", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_leaf_4_98.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "leaf_4", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "leaf"}};
  (nodes["pot"] ?? root).add(node_leaf_4_98);
  nodes["leaf_4"] = node_leaf_4_98;
  const mesh_leaf_4_98Geometry = endpoint_leaf_4_98
    ? new THREE.CylinderGeometry(endpoint_leaf_4_98.endRadius, endpoint_leaf_4_98.baseRadius, endpoint_leaf_4_98.length, 16, 6)
    : new THREE.SphereGeometry(0.5, 32, 20);
  if (!endpoint_leaf_4_98) {
    mesh_leaf_4_98Geometry.scale(0.18, 0.05, 0.46);
  }
  const mesh_leaf_4_98 = new THREE.Mesh(
    mesh_leaf_4_98Geometry,
    materialMap["leaf"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_leaf_4_98.name = "Broad leaf";
  if (endpoint_leaf_4_98) {
    mesh_leaf_4_98.position.copy(endpoint_leaf_4_98.midpoint);
    mesh_leaf_4_98.quaternion.copy(endpoint_leaf_4_98.quaternion);
  }
  mesh_leaf_4_98.castShadow = options.castShadow ?? true;
  mesh_leaf_4_98.receiveShadow = options.receiveShadow ?? true;
  mesh_leaf_4_98.userData.sculptComponent = {"id": "leaf_4", "name": "Broad leaf", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "ellipsoid", "topologyClass": "continuous-sculpt", "topologyRationale": "leaf blade", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "pot", "attachment": null, "dimensions": {"width": 0.18, "height": 0.05, "depth": 0.46, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.06508256086763375, 0.43, -0.13514533018536284], "rotation": [2.141592653589793, -0.4487989505128275, -3.141592653589793], "scale": [0.18, 0.05, 0.46]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "leaf_4", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "leaf"}}, "material": "leaf", "materialLayers": ["leaf"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "leaf venation", "displacementPattern": "", "occlusionPattern": "leaf overlap occlusion", "edgeWearPattern": "", "notes": "unknown surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(95, 154, 60, 1.0)", "secondaryAlbedo": "rgba(95, 154, 60, 1.0)", "materialClass": "unknown", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_leaf_4_98.add(mesh_leaf_4_98);
  meshes["leaf_4"] = mesh_leaf_4_98;
  colliders["leaf_4"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["leaf_4"] ??= [];
  destructionGroups["leaf_4"].push(node_leaf_4_98);

  const endpoint_leaf_5_99 = makeAttachmentEndpoint(null);
  const node_leaf_5_99 = new THREE.Group();
  node_leaf_5_99.name = "Broad leaf__pivot";
  node_leaf_5_99.scale.set(1, 1, 1);
  if (endpoint_leaf_5_99) {
    node_leaf_5_99.position.copy(endpoint_leaf_5_99.start);
    node_leaf_5_99.rotation.set(2.141592653589793, -1.3463968515384828, -3.141592653589793);
  } else {
    node_leaf_5_99.position.set(-0.14623918682727366, 0.53, -0.033378140093447195);
    node_leaf_5_99.rotation.set(2.141592653589793, -1.3463968515384828, -3.141592653589793);
  }
  node_leaf_5_99.userData.sculptComponent = {"id": "leaf_5", "name": "Broad leaf", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "ellipsoid", "topologyClass": "continuous-sculpt", "topologyRationale": "leaf blade", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "pot", "attachment": null, "dimensions": {"width": 0.18, "height": 0.05, "depth": 0.46, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.14623918682727366, 0.53, -0.033378140093447195], "rotation": [2.141592653589793, -1.3463968515384828, -3.141592653589793], "scale": [0.18, 0.05, 0.46]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "leaf_5", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "leaf"}}, "material": "leaf", "materialLayers": ["leaf"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "leaf venation", "displacementPattern": "", "occlusionPattern": "leaf overlap occlusion", "edgeWearPattern": "", "notes": "unknown surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(95, 154, 60, 1.0)", "secondaryAlbedo": "rgba(95, 154, 60, 1.0)", "materialClass": "unknown", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_leaf_5_99.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "leaf_5", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "leaf"}};
  (nodes["pot"] ?? root).add(node_leaf_5_99);
  nodes["leaf_5"] = node_leaf_5_99;
  const mesh_leaf_5_99Geometry = endpoint_leaf_5_99
    ? new THREE.CylinderGeometry(endpoint_leaf_5_99.endRadius, endpoint_leaf_5_99.baseRadius, endpoint_leaf_5_99.length, 16, 6)
    : new THREE.SphereGeometry(0.5, 32, 20);
  if (!endpoint_leaf_5_99) {
    mesh_leaf_5_99Geometry.scale(0.18, 0.05, 0.46);
  }
  const mesh_leaf_5_99 = new THREE.Mesh(
    mesh_leaf_5_99Geometry,
    materialMap["leaf"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_leaf_5_99.name = "Broad leaf";
  if (endpoint_leaf_5_99) {
    mesh_leaf_5_99.position.copy(endpoint_leaf_5_99.midpoint);
    mesh_leaf_5_99.quaternion.copy(endpoint_leaf_5_99.quaternion);
  }
  mesh_leaf_5_99.castShadow = options.castShadow ?? true;
  mesh_leaf_5_99.receiveShadow = options.receiveShadow ?? true;
  mesh_leaf_5_99.userData.sculptComponent = {"id": "leaf_5", "name": "Broad leaf", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "ellipsoid", "topologyClass": "continuous-sculpt", "topologyRationale": "leaf blade", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "pot", "attachment": null, "dimensions": {"width": 0.18, "height": 0.05, "depth": 0.46, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.14623918682727366, 0.53, -0.033378140093447195], "rotation": [2.141592653589793, -1.3463968515384828, -3.141592653589793], "scale": [0.18, 0.05, 0.46]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "leaf_5", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "leaf"}}, "material": "leaf", "materialLayers": ["leaf"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "leaf venation", "displacementPattern": "", "occlusionPattern": "leaf overlap occlusion", "edgeWearPattern": "", "notes": "unknown surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(95, 154, 60, 1.0)", "secondaryAlbedo": "rgba(95, 154, 60, 1.0)", "materialClass": "unknown", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_leaf_5_99.add(mesh_leaf_5_99);
  meshes["leaf_5"] = mesh_leaf_5_99;
  colliders["leaf_5"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["leaf_5"] ??= [];
  destructionGroups["leaf_5"].push(node_leaf_5_99);

  const endpoint_leaf_6_100 = makeAttachmentEndpoint(null);
  const node_leaf_6_100 = new THREE.Group();
  node_leaf_6_100.name = "Broad leaf__pivot";
  node_leaf_6_100.scale.set(1, 1, 1);
  if (endpoint_leaf_6_100) {
    node_leaf_6_100.position.copy(endpoint_leaf_6_100.start);
    node_leaf_6_100.rotation.set(-1.0, -0.8975979010256554, -0.0);
  } else {
    node_leaf_6_100.position.set(-0.11727472237020442, 0.43, 0.09352347027880997);
    node_leaf_6_100.rotation.set(-1.0, -0.8975979010256554, -0.0);
  }
  node_leaf_6_100.userData.sculptComponent = {"id": "leaf_6", "name": "Broad leaf", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "ellipsoid", "topologyClass": "continuous-sculpt", "topologyRationale": "leaf blade", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "pot", "attachment": null, "dimensions": {"width": 0.18, "height": 0.05, "depth": 0.46, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.11727472237020442, 0.43, 0.09352347027880997], "rotation": [-1.0, -0.8975979010256554, -0.0], "scale": [0.18, 0.05, 0.46]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "leaf_6", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "leaf"}}, "material": "leaf", "materialLayers": ["leaf"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "leaf venation", "displacementPattern": "", "occlusionPattern": "leaf overlap occlusion", "edgeWearPattern": "", "notes": "unknown surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(95, 154, 60, 1.0)", "secondaryAlbedo": "rgba(95, 154, 60, 1.0)", "materialClass": "unknown", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_leaf_6_100.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "leaf_6", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "leaf"}};
  (nodes["pot"] ?? root).add(node_leaf_6_100);
  nodes["leaf_6"] = node_leaf_6_100;
  const mesh_leaf_6_100Geometry = endpoint_leaf_6_100
    ? new THREE.CylinderGeometry(endpoint_leaf_6_100.endRadius, endpoint_leaf_6_100.baseRadius, endpoint_leaf_6_100.length, 16, 6)
    : new THREE.SphereGeometry(0.5, 32, 20);
  if (!endpoint_leaf_6_100) {
    mesh_leaf_6_100Geometry.scale(0.18, 0.05, 0.46);
  }
  const mesh_leaf_6_100 = new THREE.Mesh(
    mesh_leaf_6_100Geometry,
    materialMap["leaf"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_leaf_6_100.name = "Broad leaf";
  if (endpoint_leaf_6_100) {
    mesh_leaf_6_100.position.copy(endpoint_leaf_6_100.midpoint);
    mesh_leaf_6_100.quaternion.copy(endpoint_leaf_6_100.quaternion);
  }
  mesh_leaf_6_100.castShadow = options.castShadow ?? true;
  mesh_leaf_6_100.receiveShadow = options.receiveShadow ?? true;
  mesh_leaf_6_100.userData.sculptComponent = {"id": "leaf_6", "name": "Broad leaf", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "ellipsoid", "topologyClass": "continuous-sculpt", "topologyRationale": "leaf blade", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "pot", "attachment": null, "dimensions": {"width": 0.18, "height": 0.05, "depth": 0.46, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.11727472237020442, 0.43, 0.09352347027880997], "rotation": [-1.0, -0.8975979010256554, -0.0], "scale": [0.18, 0.05, 0.46]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "leaf_6", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "leaf"}}, "material": "leaf", "materialLayers": ["leaf"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "leaf venation", "displacementPattern": "", "occlusionPattern": "leaf overlap occlusion", "edgeWearPattern": "", "notes": "unknown surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(95, 154, 60, 1.0)", "secondaryAlbedo": "rgba(95, 154, 60, 1.0)", "materialClass": "unknown", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_leaf_6_100.add(mesh_leaf_6_100);
  meshes["leaf_6"] = mesh_leaf_6_100;
  colliders["leaf_6"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["leaf_6"] ??= [];
  destructionGroups["leaf_6"].push(node_leaf_6_100);

  const endpoint_flower_0_101 = makeAttachmentEndpoint(null);
  const node_flower_0_101 = new THREE.Group();
  node_flower_0_101.name = "Pink flower__pivot";
  node_flower_0_101.scale.set(1, 1, 1);
  if (endpoint_flower_0_101) {
    node_flower_0_101.position.copy(endpoint_flower_0_101.start);
    node_flower_0_101.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_flower_0_101.position.set(-0.1499999999999999, 0.6300000000000001, 0.06);
    node_flower_0_101.rotation.set(-0.0, 0.0, -0.0);
  }
  node_flower_0_101.userData.sculptComponent = {"id": "flower_0", "name": "Pink flower", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "sphere", "topologyClass": "continuous-sculpt", "topologyRationale": "blossom", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "pot", "attachment": null, "dimensions": {"width": 0.12, "height": 0.08, "depth": 0.12, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.1499999999999999, 0.6300000000000001, 0.06], "rotation": [-0.0, 0.0, -0.0], "scale": [0.12, 0.08, 0.12]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "flower_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "flower"}}, "material": "flower", "materialLayers": ["flower"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "leaf venation", "displacementPattern": "", "occlusionPattern": "leaf overlap occlusion", "edgeWearPattern": "", "notes": "unknown surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(240, 138, 160, 1.0)", "secondaryAlbedo": "rgba(240, 138, 160, 1.0)", "materialClass": "unknown", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}, "uvContract": {"status": "unwrapped", "strategy": "generated procedural coordinates", "materialId": "flower"}, "materialRegions": [{"regionId": "flower", "materialId": "flower", "profileId": "fabric.woven-matte", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/22-flower.png", "bbox": {"x": 565, "y": 345, "width": 12, "height": 10}, "sourceWidth": 768, "sourceHeight": 512, "loaderWarnings": [], "coverage": 0.0003}}]};
  node_flower_0_101.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "flower_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "flower"}};
  (nodes["pot"] ?? root).add(node_flower_0_101);
  nodes["flower_0"] = node_flower_0_101;
  const mesh_flower_0_101Geometry = endpoint_flower_0_101
    ? new THREE.CylinderGeometry(endpoint_flower_0_101.endRadius, endpoint_flower_0_101.baseRadius, endpoint_flower_0_101.length, 16, 6)
    : new THREE.SphereGeometry(0.5, 32, 20);
  if (!endpoint_flower_0_101) {
    mesh_flower_0_101Geometry.scale(0.12, 0.08, 0.12);
  }
  const mesh_flower_0_101 = new THREE.Mesh(
    mesh_flower_0_101Geometry,
    materialMap["flower"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_flower_0_101.name = "Pink flower";
  if (endpoint_flower_0_101) {
    mesh_flower_0_101.position.copy(endpoint_flower_0_101.midpoint);
    mesh_flower_0_101.quaternion.copy(endpoint_flower_0_101.quaternion);
  }
  mesh_flower_0_101.castShadow = options.castShadow ?? true;
  mesh_flower_0_101.receiveShadow = options.receiveShadow ?? true;
  mesh_flower_0_101.userData.sculptComponent = {"id": "flower_0", "name": "Pink flower", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "sphere", "topologyClass": "continuous-sculpt", "topologyRationale": "blossom", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "pot", "attachment": null, "dimensions": {"width": 0.12, "height": 0.08, "depth": 0.12, "units": "m", "confidence": 0.8}, "transform": {"position": [-0.1499999999999999, 0.6300000000000001, 0.06], "rotation": [-0.0, 0.0, -0.0], "scale": [0.12, 0.08, 0.12]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "flower_0", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "flower"}}, "material": "flower", "materialLayers": ["flower"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "leaf venation", "displacementPattern": "", "occlusionPattern": "leaf overlap occlusion", "edgeWearPattern": "", "notes": "unknown surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(240, 138, 160, 1.0)", "secondaryAlbedo": "rgba(240, 138, 160, 1.0)", "materialClass": "unknown", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}, "uvContract": {"status": "unwrapped", "strategy": "generated procedural coordinates", "materialId": "flower"}, "materialRegions": [{"regionId": "flower", "materialId": "flower", "profileId": "fabric.woven-matte", "crop": {"path": "D:\\Project\\game\\avorialife\\.img2threejs\\thu-y\\/lab-i2t/thuy/material-evidence/22-flower.png", "bbox": {"x": 565, "y": 345, "width": 12, "height": 10}, "sourceWidth": 768, "sourceHeight": 512, "loaderWarnings": [], "coverage": 0.0003}}]};
  node_flower_0_101.add(mesh_flower_0_101);
  meshes["flower_0"] = mesh_flower_0_101;
  colliders["flower_0"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["flower_0"] ??= [];
  destructionGroups["flower_0"].push(node_flower_0_101);

  const endpoint_flower_1_102 = makeAttachmentEndpoint(null);
  const node_flower_1_102 = new THREE.Group();
  node_flower_1_102.name = "Pink flower__pivot";
  node_flower_1_102.scale.set(1, 1, 1);
  if (endpoint_flower_1_102) {
    node_flower_1_102.position.copy(endpoint_flower_1_102.start);
    node_flower_1_102.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_flower_1_102.position.set(0.10000000000000009, 0.7000000000000002, 0.06);
    node_flower_1_102.rotation.set(-0.0, 0.0, -0.0);
  }
  node_flower_1_102.userData.sculptComponent = {"id": "flower_1", "name": "Pink flower", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "sphere", "topologyClass": "continuous-sculpt", "topologyRationale": "blossom", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "pot", "attachment": null, "dimensions": {"width": 0.12, "height": 0.08, "depth": 0.12, "units": "m", "confidence": 0.8}, "transform": {"position": [0.10000000000000009, 0.7000000000000002, 0.06], "rotation": [-0.0, 0.0, -0.0], "scale": [0.12, 0.08, 0.12]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "flower_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "flower"}}, "material": "flower", "materialLayers": ["flower"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "leaf venation", "displacementPattern": "", "occlusionPattern": "leaf overlap occlusion", "edgeWearPattern": "", "notes": "unknown surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(240, 138, 160, 1.0)", "secondaryAlbedo": "rgba(240, 138, 160, 1.0)", "materialClass": "unknown", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_flower_1_102.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "flower_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "flower"}};
  (nodes["pot"] ?? root).add(node_flower_1_102);
  nodes["flower_1"] = node_flower_1_102;
  const mesh_flower_1_102Geometry = endpoint_flower_1_102
    ? new THREE.CylinderGeometry(endpoint_flower_1_102.endRadius, endpoint_flower_1_102.baseRadius, endpoint_flower_1_102.length, 16, 6)
    : new THREE.SphereGeometry(0.5, 32, 20);
  if (!endpoint_flower_1_102) {
    mesh_flower_1_102Geometry.scale(0.12, 0.08, 0.12);
  }
  const mesh_flower_1_102 = new THREE.Mesh(
    mesh_flower_1_102Geometry,
    materialMap["flower"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_flower_1_102.name = "Pink flower";
  if (endpoint_flower_1_102) {
    mesh_flower_1_102.position.copy(endpoint_flower_1_102.midpoint);
    mesh_flower_1_102.quaternion.copy(endpoint_flower_1_102.quaternion);
  }
  mesh_flower_1_102.castShadow = options.castShadow ?? true;
  mesh_flower_1_102.receiveShadow = options.receiveShadow ?? true;
  mesh_flower_1_102.userData.sculptComponent = {"id": "flower_1", "name": "Pink flower", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "sphere", "topologyClass": "continuous-sculpt", "topologyRationale": "blossom", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "pot", "attachment": null, "dimensions": {"width": 0.12, "height": 0.08, "depth": 0.12, "units": "m", "confidence": 0.8}, "transform": {"position": [0.10000000000000009, 0.7000000000000002, 0.06], "rotation": [-0.0, 0.0, -0.0], "scale": [0.12, 0.08, 0.12]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "flower_1", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "flower"}}, "material": "flower", "materialLayers": ["flower"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "leaf venation", "displacementPattern": "", "occlusionPattern": "leaf overlap occlusion", "edgeWearPattern": "", "notes": "unknown surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(240, 138, 160, 1.0)", "secondaryAlbedo": "rgba(240, 138, 160, 1.0)", "materialClass": "unknown", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_flower_1_102.add(mesh_flower_1_102);
  meshes["flower_1"] = mesh_flower_1_102;
  colliders["flower_1"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["flower_1"] ??= [];
  destructionGroups["flower_1"].push(node_flower_1_102);

  const endpoint_flower_2_103 = makeAttachmentEndpoint(null);
  const node_flower_2_103 = new THREE.Group();
  node_flower_2_103.name = "Pink flower__pivot";
  node_flower_2_103.scale.set(1, 1, 1);
  if (endpoint_flower_2_103) {
    node_flower_2_103.position.copy(endpoint_flower_2_103.start);
    node_flower_2_103.rotation.set(-0.0, 0.0, -0.0);
  } else {
    node_flower_2_103.position.set(0.19999999999999996, 0.53, 0.06);
    node_flower_2_103.rotation.set(-0.0, 0.0, -0.0);
  }
  node_flower_2_103.userData.sculptComponent = {"id": "flower_2", "name": "Pink flower", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "sphere", "topologyClass": "continuous-sculpt", "topologyRationale": "blossom", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "pot", "attachment": null, "dimensions": {"width": 0.12, "height": 0.08, "depth": 0.12, "units": "m", "confidence": 0.8}, "transform": {"position": [0.19999999999999996, 0.53, 0.06], "rotation": [-0.0, 0.0, -0.0], "scale": [0.12, 0.08, 0.12]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "flower_2", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "flower"}}, "material": "flower", "materialLayers": ["flower"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "leaf venation", "displacementPattern": "", "occlusionPattern": "leaf overlap occlusion", "edgeWearPattern": "", "notes": "unknown surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(240, 138, 160, 1.0)", "secondaryAlbedo": "rgba(240, 138, 160, 1.0)", "materialClass": "unknown", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_flower_2_103.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "flower_2", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "flower"}};
  (nodes["pot"] ?? root).add(node_flower_2_103);
  nodes["flower_2"] = node_flower_2_103;
  const mesh_flower_2_103Geometry = endpoint_flower_2_103
    ? new THREE.CylinderGeometry(endpoint_flower_2_103.endRadius, endpoint_flower_2_103.baseRadius, endpoint_flower_2_103.length, 16, 6)
    : new THREE.SphereGeometry(0.5, 32, 20);
  if (!endpoint_flower_2_103) {
    mesh_flower_2_103Geometry.scale(0.12, 0.08, 0.12);
  }
  const mesh_flower_2_103 = new THREE.Mesh(
    mesh_flower_2_103Geometry,
    materialMap["flower"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_flower_2_103.name = "Pink flower";
  if (endpoint_flower_2_103) {
    mesh_flower_2_103.position.copy(endpoint_flower_2_103.midpoint);
    mesh_flower_2_103.quaternion.copy(endpoint_flower_2_103.quaternion);
  }
  mesh_flower_2_103.castShadow = options.castShadow ?? true;
  mesh_flower_2_103.receiveShadow = options.receiveShadow ?? true;
  mesh_flower_2_103.userData.sculptComponent = {"id": "flower_2", "name": "Pink flower", "level": "micro", "role": "body", "importance": 0.6, "confidence": 0.8, "primitive": "sphere", "topologyClass": "continuous-sculpt", "topologyRationale": "blossom", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "pot", "attachment": null, "dimensions": {"width": 0.12, "height": 0.08, "depth": 0.12, "units": "m", "confidence": 0.8}, "transform": {"position": [0.19999999999999996, 0.53, 0.06], "rotation": [-0.0, 0.0, -0.0], "scale": [0.12, 0.08, 0.12]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.5}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "flower_2", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "flower"}}, "material": "flower", "materialLayers": ["flower"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": 0.003, "normalPattern": "leaf venation", "displacementPattern": "", "occlusionPattern": "leaf overlap occlusion", "edgeWearPattern": "", "notes": "unknown surface from reference crops"}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(240, 138, 160, 1.0)", "secondaryAlbedo": "rgba(240, 138, 160, 1.0)", "materialClass": "unknown", "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}};
  node_flower_2_103.add(mesh_flower_2_103);
  meshes["flower_2"] = mesh_flower_2_103;
  colliders["flower_2"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Replace with sphere/capsule/compound proxy when the object shape demands it."};
  destructionGroups["flower_2"] ??= [];
  destructionGroups["flower_2"].push(node_flower_2_103);

  // repetition system: awning-scallops (InstancedMesh, radial, count=10, level=meso)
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
    cluster.name = "awning-scallops";
    parent.add(cluster);
  }

  // repetition system: barge-tiles (InstancedMesh, radial, count=12, level=meso)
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
    const cluster = new THREE.InstancedMesh(geo, mat, 12);
    const _m = new THREE.Matrix4();
    const _p = new THREE.Vector3();
    const _q = new THREE.Quaternion();
    const _s = new THREE.Vector3(scl[0], scl[1], scl[2]);
    for (let i = 0; i < 12; i++) {
      const ang = ((0.0) + (i * 360) / 12) * Math.PI / 180;
      const dir = perp.clone().applyQuaternion(new THREE.Quaternion().setFromAxisAngle(axis, ang));
      _p.copy(radius > 0 ? dir.clone().multiplyScalar(radius * 0.5) : new THREE.Vector3());
      _q.setFromUnitVectors(new THREE.Vector3(1, 0, 0), dir);
      _m.compose(_p, _q, _s);
      cluster.setMatrixAt(i, _m);
    }
    cluster.instanceMatrix.needsUpdate = true;
    cluster.castShadow = options.castShadow ?? true;
    cluster.receiveShadow = options.receiveShadow ?? true;
    cluster.name = "barge-tiles";
    parent.add(cluster);
  }

  // repetition system: medicine-bottles (InstancedMesh, radial, count=6, level=meso)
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
    const cluster = new THREE.InstancedMesh(geo, mat, 6);
    const _m = new THREE.Matrix4();
    const _p = new THREE.Vector3();
    const _q = new THREE.Quaternion();
    const _s = new THREE.Vector3(scl[0], scl[1], scl[2]);
    for (let i = 0; i < 6; i++) {
      const ang = ((0.0) + (i * 360) / 6) * Math.PI / 180;
      const dir = perp.clone().applyQuaternion(new THREE.Quaternion().setFromAxisAngle(axis, ang));
      _p.copy(radius > 0 ? dir.clone().multiplyScalar(radius * 0.5) : new THREE.Vector3());
      _q.setFromUnitVectors(new THREE.Vector3(1, 0, 0), dir);
      _m.compose(_p, _q, _s);
      cluster.setMatrixAt(i, _m);
    }
    cluster.instanceMatrix.needsUpdate = true;
    cluster.castShadow = options.castShadow ?? true;
    cluster.receiveShadow = options.receiveShadow ?? true;
    cluster.name = "medicine-bottles";
    parent.add(cluster);
  }

  root.userData.sculptRuntime = { nodes, meshes, sockets, colliders, destructionGroups } satisfies ProceduralModelRuntime;
  root.userData.lookDevTargets = {"qualityPriority": "reference-fidelity", "materialPass": {"albedoPaletteRequired": true, "roughnessVariationRequired": true, "normalOrBumpRequired": true, "localOverridesRequired": true, "minimumTextureResolution": 1024, "preferredTextureResolution": 2048, "independentMapChannels": ["albedo", "roughness", "height", "normal", "ambient-occlusion"], "requiredSurfaceFrequencyBands": ["macro", "meso", "micro"], "geometryReliefRequiredWhenSilhouetteAffected": true, "referencePbrExtraction": {"requiredWhenSourceImagePresent": true, "targetThreshold": 0.7, "stopOnLowConfidence": true, "script": "forge/stage1_intake/extract_pbr_evidence.py", "acceptedLimitation": "single-image extraction is reference-derived inference, not exact photogrammetry"}, "mustAvoid": ["single flat albedo per material", "uniform roughness", "albedo texture reused as roughness/height/normal/AO", "single-frequency random noise", "plastic-looking smooth bark, stone, cloth, foliage, or aged material", "local color/detail described only in prose without material masks", "claiming exact PBR recovery when confidence is below the target threshold"]}, "lightingPass": {"requiredTerms": ["key light", "fill light", "rim or environment light", "exposure", "tone mapping", "background", "contact shadow"], "mustAvoid": ["ambient-only lighting", "flat value range", "missing contact shadow", "reference lighting copied without separating material readability"]}, "screenshotReview": ["Compare albedo palette and local color zones.", "Compare roughness/normal/bump response under light.", "Compare cavity dirt, edge wear, stains, moss, scratches, or other local masks.", "Compare key/fill/rim structure, exposure, tone mapping, background, and contact shadows.", "Capture a neutral-light render to verify material readability without reference lighting.", "Capture a grazing-light close-up to expose flat normals, uniform roughness, tiling, and plastic highlights.", "Capture a reference-matched render from the same camera framing as the source."]};
  root.userData.actionReadiness = {
    note: 'Use root.userData.sculptRuntime.nodes for transforms, sockets for attachments, colliders for physics proxies, and destructionGroups for breakable sets.',
  };
  return root;
}

export function createThuYVetClinicKioskLookDevLights(
  mode: 'neutral' | 'grazing' | 'reference' = 'neutral',
): THREE.Group {
  const lights = new THREE.Group();
  lights.name = "Thu Y vet clinic kiosk look-dev lights";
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
export function createThuYVetClinicKioskEnvironment(renderer: THREE.WebGLRenderer): THREE.Texture {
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
export function frameThuYVetClinicKioskCamera(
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
export function createThuYVetClinicKioskPresentationComposer(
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

export function configureThuYVetClinicKioskRenderer(renderer: THREE.WebGLRenderer): void {
  // Load-bearing for view-dependent finishes (anodized / Doppler): without ACES + sRGB
  // the environment reflection reads flat/washed instead of a believable metal response.
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
}

export function createThuYVetClinicKioskInspectControls(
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
