// Persist a map-qualified zone ID in the existing varchar(32) field. Presence and transport retain their zone IDs.
// v2: bản đồ mở rộng quanh Hồ Gươm, toạ độ thế giới đổi gốc nên bỏ qua vị trí lưu từ v1
const MAP_PREFIX = "hanoi-v2:";
interface Checkpoint {
  zoneId: string;
  x: number;
  y: number;
}
export function checkpointZone(zoneId: string): string {
  return MAP_PREFIX + zoneId;
}
export function currentMapCheckpoint(
  saved: Checkpoint | null,
): Checkpoint | null {
  if (!saved?.zoneId.startsWith(MAP_PREFIX)) return null;
  return { ...saved, zoneId: saved.zoneId.slice(MAP_PREFIX.length) };
}
