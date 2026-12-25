import { HANOI_MAP } from "@avoria/game-config";
import { geometryArrays } from "../geometry-transfer";
import type { HanoiGeometryResponse } from "./hanoi-geometry-data";

type CityData = Omit<
  Extract<HanoiGeometryResponse, { parts: unknown }>,
  "buildMs"
>;
const storeName = "geometry";
const clearedKey = "cleared";

export function fitsStreetCache(buffers: Iterable<ArrayBufferLike>) {
  let bytes = 0;
  for (const buffer of new Set(buffers)) {
    bytes += buffer.byteLength;
    if (bytes > 192 * 1024 ** 2) return false;
  }
  return true;
}

export async function clearStreetCache() {
  const db = await openDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(storeName, "readwrite");
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error);
      const store = tx.objectStore(storeName);
      store.clear();
      store.put(Date.now(), clearedKey);
    });
  } finally {
    db.close();
  }
}

// Bump when geometry generation or the packed format changes without a new worker URL.
function cacheKey() {
  return JSON.stringify([1, location.pathname, HANOI_MAP]);
}

function openDatabase() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open("avoria-hanoi-street", 1);
    let expired = false;
    const timer = setTimeout(() => {
      expired = true;
      reject(new Error("Cache busy"));
    }, 500);
    request.onupgradeneeded = () => request.result.createObjectStore(storeName);
    request.onerror = () => {
      clearTimeout(timer);
      reject(request.error);
    };
    request.onsuccess = () => {
      clearTimeout(timer);
      const db = request.result;
      if (expired) return db.close();
      db.onversionchange = () => db.close();
      resolve(db);
    };
  });
}

// Only the default street variant. Replace the previous build atomically.
async function access(started: number, value?: CityData) {
  const db = await openDatabase();
  try {
    return await new Promise<CityData | undefined>((resolve, reject) => {
      const tx = db.transaction(storeName, value ? "readwrite" : "readonly");
      const store = tx.objectStore(storeName);
      const key = cacheKey();
      const request = store.get(value ? clearedKey : key);
      if (value) {
        request.onsuccess = () => {
          // A clear in another tab during the build wins over this write.
          if (request.result >= started) return;
          store.clear();
          store.put(value, key);
        };
      }
      const timer = setTimeout(() => {
        reject(new Error("Cache timeout"));
        try {
          tx.abort();
        } catch {
          /* Already committed. */
        }
      }, 2000);
      tx.oncomplete = () => {
        clearTimeout(timer);
        resolve(value ? undefined : request.result);
      };
      tx.onabort = () => {
        clearTimeout(timer);
        reject(tx.error);
      };
    });
  } finally {
    db.close();
  }
}

export async function streetGeometry(build: () => CityData) {
  const started = Date.now();
  try {
    const data = await access(started);
    if (
      data?.parts.length &&
      Array.isArray(data.cameraFootprints) &&
      data.cameraFootprints.every(
        (f) =>
          Array.isArray(f.outline) &&
          Number.isFinite(f.top) &&
          Number.isFinite(f.bottom),
      ) &&
      fitsStreetCache(
        data.parts.flatMap((p) => geometryArrays(p).map((a) => a.array.buffer)),
      ) &&
      data.parts.every(
        (p) =>
          typeof p.layer === "string" &&
          p.attributes.position &&
          p.sphere.length === 4 &&
          p.sphere.every(Number.isFinite) &&
          Array.isArray(p.groups) &&
          geometryArrays(p).every(
            (a) =>
              ArrayBuffer.isView(a.array) &&
              a.itemSize > 0 &&
              a.array.length % a.itemSize === 0,
          ),
      )
    ) {
      return { ...data, cacheHit: true };
    }
  } catch {
    // Storage disabled, stale or unreadable.
  }
  const data = build();
  try {
    if (
      fitsStreetCache(
        data.parts.flatMap((p) => geometryArrays(p).map((a) => a.array.buffer)),
      )
    ) {
      await access(started, data);
    }
  } catch {
    // Quota or timeout must never prevent entry.
  }
  return { ...data, cacheHit: false };
}
