// Kênh nhỏ giữa bàn minigame 3D và cảnh phố /play: bàn 3D mở thì xin dừng render cảnh nền.
// Đếm số bàn đang giữ để mở 2 tab bàn 3D (hiếm) không bật lại cảnh nền quá sớm.
let holders = 0;
const subs = new Set<(paused: boolean) => void>();

export function holdPause3d(): () => void {
  holders++;
  subs.forEach((f) => f(true));
  return () => {
    holders = Math.max(0, holders - 1);
    if (!holders) subs.forEach((f) => f(false));
  };
}

export function onPause3d(fn: (paused: boolean) => void): () => void {
  subs.add(fn);
  fn(holders > 0);
  return () => {
    subs.delete(fn);
  };
}
