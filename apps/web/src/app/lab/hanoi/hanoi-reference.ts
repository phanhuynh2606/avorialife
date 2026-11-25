// Quy đổi toạ độ bản đồ Hoàn Kiếm (m) ↔ kinh/vĩ độ thật và tải lớp ảnh vệ tinh Esri cho /lab/hanoi.
// Khớp chính xác tham số đã dùng để sinh packages/game-config/src/hanoi-map.ts:
//   --bbox 105.8490 21.0245 105.8558 21.0330 --shift 145.47 -55.66

const BBOX = { west: 105.849, south: 21.0245, east: 105.8558, north: 21.033 } as const;
const LAT0 = (BBOX.south + BBOX.north) / 2;
const LON0 = (BBOX.west + BBOX.east) / 2;
const SHIFT_X = 145.47;
const SHIFT_Y = -55.66;
const EARTH_RADIUS = 6378137;
const COS0 = Math.cos((LAT0 * Math.PI) / 180);
const MERC0 = Math.asinh(Math.tan((LAT0 * Math.PI) / 180));
const METRES_PER_RAD = EARTH_RADIUS * COS0;
const TILE_PX = 256;

export interface GeoPoint {
  lat: number;
  lon: number;
}

export interface MapBounds {
  west: number;
  north: number;
  east: number;
  south: number;
}

/** Chuyển toạ độ mặt bằng game (m) sang kinh/vĩ độ WGS84 thật (khớp < 1 cm với hanoi-map.ts). */
export function hanoiToGeo(x: number, y: number): GeoPoint {
  const lon = LON0 + (((x - SHIFT_X) / METRES_PER_RAD) * 180) / Math.PI;
  const merc = MERC0 - (y - SHIFT_Y) / METRES_PER_RAD;
  const lat = (Math.atan(Math.sinh(merc)) * 180) / Math.PI;
  return { lat, lon };
}

/** Mở thẳng Google Street View tại đúng vị trí (lat, lon). */
export function streetViewUrl(lat: number, lon: number): string {
  return `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${lat.toFixed(6)},${lon.toFixed(6)}`;
}

/** Mở góc nhìn 3D nghiêng trên Map4D Việt Nam tại đúng vị trí. */
export function map4dUrl(lat: number, lon: number): string {
  return `https://map.map4d.vn/@${lat.toFixed(6)},${lon.toFixed(6)},18z,0,45d`;
}

/** Mở Google Maps ảnh vệ tinh phóng cận tại đúng vị trí. */
export function googleSatelliteUrl(lat: number, lon: number): string {
  return `https://www.google.com/maps/@${lat.toFixed(6)},${lon.toFixed(6)},19z/data=!3m1!1e3`;
}

/** Mở OpenStreetMap tại đúng vị trí để kiểm tra tên phố / chiều cao nhà / cây xanh. */
export function osmUrl(lat: number, lon: number): string {
  return `https://www.openstreetmap.org/#map=19/${lat.toFixed(6)}/${lon.toFixed(6)}`;
}

function tileCoord(lon: number, lat: number, zoom: number): { x: number; y: number } {
  const scale = 2 ** zoom;
  return {
    x: ((lon + 180) / 360) * scale,
    y: ((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * scale,
  };
}

function loadTileImage(url: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

/**
 * Ghép các tile ảnh vệ tinh Esri World Imagery (CORS *, không cần API key)
 * khớp chính xác khung `bounds` của bản đồ Hoàn Kiếm vào một HTMLCanvasElement.
 */
export async function loadSatelliteCanvas(
  bounds: MapBounds,
  zoom = 17,
  signal?: AbortSignal,
): Promise<HTMLCanvasElement> {
  const nw = hanoiToGeo(bounds.west, bounds.north);
  const se = hanoiToGeo(bounds.east, bounds.south);
  const topLeft = tileCoord(nw.lon, nw.lat, zoom);
  const bottomRight = tileCoord(se.lon, se.lat, zoom);

  const tx0 = Math.floor(topLeft.x);
  const tx1 = Math.floor(bottomRight.x);
  const ty0 = Math.floor(topLeft.y);
  const ty1 = Math.floor(bottomRight.y);

  const width = Math.max(1, Math.round((bottomRight.x - topLeft.x) * TILE_PX));
  const height = Math.max(1, Math.round((bottomRight.y - topLeft.y) * TILE_PX));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D context unavailable");

  const jobs: Promise<void>[] = [];
  for (let ty = ty0; ty <= ty1; ty++) {
    for (let tx = tx0; tx <= tx1; tx++) {
      const url = `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${zoom}/${ty}/${tx}`;
      const dx = (tx - topLeft.x) * TILE_PX;
      const dy = (ty - topLeft.y) * TILE_PX;
      jobs.push(
        loadTileImage(url).then((img) => {
          if (signal?.aborted || !img) return;
          ctx.drawImage(img, dx, dy, TILE_PX, TILE_PX);
        }),
      );
    }
  }
  await Promise.all(jobs);
  if (signal?.aborted) throw new DOMException("Aborted", "AbortError");
  return canvas;
}
