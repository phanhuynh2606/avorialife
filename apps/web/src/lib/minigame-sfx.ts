// Âm thanh minigame qua Web Audio: xúc xắc, bước ngựa, đá, xuất chuồng, lên đích, thắng.
// Tắt/bật lưu localStorage; AudioContext chỉ tạo sau thao tác đầu của người chơi (trình duyệt chặn tự phát).
import { getAudioOutput, playSound } from "@avoria/game-client/audio";

const KEY = "avoria.mg.sfx";
let muted = (() => {
  try {
    return localStorage.getItem(KEY) === "off";
  } catch {
    return false;
  }
})();
const subs = new Set<(m: boolean) => void>();

const output = () => muted ? undefined : getAudioOutput("sfx");

/** Tiếng gõ ngắn: sine trượt tần + tắt nhanh. */
function tone(freq: number, to: number, dur: number, type: OscillatorType = "sine", vol = 0.18, delay = 0) {
  const bus = output();
  if (!bus) return;
  const { context: a, gain } = bus;
  const t = a.currentTime + delay;
  const o = a.createOscillator();
  const g = a.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + dur);
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(gain);
  o.start(t);
  o.stop(t + dur + 0.02);
}

/** Tiếng nhiễu lọc dải (lạch cạch, xào xạc). */
function noise(freq: number, dur: number, vol = 0.25, delay = 0) {
  const bus = output();
  if (!bus) return;
  const { context: a, gain } = bus;
  const t = a.currentTime + delay;
  const buf = a.createBuffer(1, Math.ceil(a.sampleRate * dur), a.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
  const src = a.createBufferSource();
  const f = a.createBiquadFilter();
  const g = a.createGain();
  src.buffer = buf;
  f.type = "bandpass";
  f.frequency.value = freq;
  f.Q.value = 1.2;
  g.gain.value = vol;
  src.connect(f).connect(g).connect(gain);
  src.start(t);
}

// File thu sẵn (public/mp3) tải + giải mã một lần; chưa sẵn sàng hoặc lỗi thì dùng tiếng tổng hợp
const clips = new Map<string, AudioBuffer | "loading" | "failed">();
// maxSec: cắt file cho khớp hoạt ảnh (fade 0,12s cuối để không bị "bụp")
function playClip(url: string, fallback: () => void, maxSec = Infinity) {
  const bus = output();
  if (!bus) return;
  const { context: a, gain } = bus;
  const c = clips.get(url);
  if (c && c !== "loading" && c !== "failed") {
    const src = a.createBufferSource();
    const g = a.createGain();
    src.buffer = c;
    src.connect(g).connect(gain);
    const t = a.currentTime;
    const end = Math.min(maxSec, c.duration);
    g.gain.setValueAtTime(1, t + Math.max(0, end - 0.12));
    g.gain.linearRampToValueAtTime(0.0001, t + end);
    src.start(t);
    src.stop(t + end);
    return;
  }
  fallback();
  loadClip(url);
}
function loadClip(url: string) {
  const a = output()?.context;
  if (!a || clips.has(url)) return;
  clips.set(url, "loading");
  fetch(url)
    .then((r) => r.arrayBuffer())
    .then((b) => a.decodeAudioData(b))
    .then((buf) => clips.set(url, buf))
    .catch(() => clips.set(url, "failed"));
}

/** Chất liệu quân cờ: gỗ sáng, gỗ mun, ngọc bích, đá — mỗi loại một bộ tần số cộng hưởng. */
export type PieceMaterial = "go" | "mun" | "ngoc" | "da";
const MATERIAL: Record<PieceMaterial, { modes: number[]; ring: number; noise: number }> = {
  go: { modes: [430, 960, 1620], ring: 0.08, noise: 1500 },
  mun: { modes: [290, 660, 1250], ring: 0.1, noise: 1150 },
  ngoc: { modes: [1500, 2380, 3700], ring: 0.18, noise: 2200 },
  da: { modes: [820, 1750, 2700], ring: 0.05, noise: 1900 },
};
function strike(m: (typeof MATERIAL)[PieceMaterial], delay: number, pitch: number, vol: number) {
  noise(m.noise * pitch, 0.03, 0.35 * vol, delay);
  m.modes.forEach((f, i) => tone(f * pitch, f * pitch * 0.98, m.ring, "sine", (0.1 * vol) / (i + 1), delay));
}

// Thời lượng âm thanh xúc xắc. Chuyển động .d3-cube nằm trong app/styles/minigame/effects.css.
const DICE_SEC = 0.9;

export const sfx = {
  sample(name: "card_shuffle" | "chip_bet" | "game_lose" | "piece_place") {
    if (!muted) playSound(name);
  },
  dice() {
    playClip("/mp3/lac_xuc_xac.mp3", () => {
      for (let i = 0; i < 9; i++) noise(1400 + Math.random() * 2600, 0.04, 0.22, i * 0.08);
    }, DICE_SEC);
  },
  /** Gọi khi mở bàn để lần đổ đầu đã có file thật. */
  preload() {
    loadClip("/mp3/lac_xuc_xac.mp3");
  },
  /** Lộc cộc từng bước ngựa, cao độ lệch nhẹ cho tự nhiên. */
  step() {
    tone(430 + Math.random() * 80, 300, 0.06, "triangle", 0.16);
    noise(1500, 0.03, 0.12);
  },
  kick() {
    noise(900, 0.18, 0.4);
    tone(220, 60, 0.3, "sawtooth", 0.18);
    tone(1760, 900, 0.25, "sine", 0.08, 0.05);
    navigator.vibrate?.(30);
  },
  exit() {
    tone(520, 880, 0.12, "triangle", 0.16);
    tone(880, 1320, 0.12, "triangle", 0.12, 0.1);
  },
  home() {
    [660, 880, 1100].forEach((f, i) => tone(f, f, 0.14, "sine", 0.14, i * 0.09));
  },
  win() {
    playClip("/mp3/sfx/game_win.mp3", () => [523, 659, 784, 1047].forEach((f, i) => tone(f, f, 0.22, "triangle", 0.16, i * 0.12)));
  },
  click() {
    tone(880, 1320, 0.075, "sine", 0.08);
    navigator.vibrate?.(8);
  },
  /** Gõ quân theo chất liệu: nhiễu ngắn + 3 mode sine; ăn quân gõ 2 nhịp lệch 75ms (nhịp 1 trầm, nhịp 2 nhẹ và cao). */
  knock(capture = false, material: PieceMaterial = "go") {
    const m = MATERIAL[material];
    if (capture) {
      strike(m, 0, 0.9, 1);
      strike(m, 0.075, 1.12, 0.6);
    } else strike(m, 0, 1, 1);
    navigator.vibrate?.(capture ? 14 : 8);
  },
  /** Chạm khẽ khi nhấc quân: ~35% âm lượng, cao độ ×1.35. */
  pick(material: PieceMaterial = "go") {
    strike(MATERIAL[material], 0, 1.35, 0.35);
  },
  /** Chiếu tướng: hai nốt căng. */
  check() {
    tone(880, 880, 0.12, "square", 0.06);
    tone(1175, 1175, 0.18, "square", 0.06, 0.12);
  },
  /** Bắn Tàu: tõm nước khi trượt. */
  splash() {
    noise(600, 0.35, 0.3);
    tone(380, 120, 0.25, "sine", 0.12);
  },
  /** Bắn Tàu: nổ khi trúng. */
  boom() {
    noise(300, 0.4, 0.5);
    tone(140, 40, 0.4, "sawtooth", 0.2);
    navigator.vibrate?.(20);
  },
  /** Bắn Tàu: chìm tàu — nổ rồi chuỗi nốt hạ trầm. */
  sink() {
    noise(250, 0.5, 0.5);
    [392, 330, 262, 196].forEach((f, i) => tone(f, f * 0.95, 0.22, "triangle", 0.14, 0.15 + i * 0.16));
    navigator.vibrate?.([30, 40, 30]);
  },
  /** Chuông nhỏ báo tới lượt. */
  bell() {
    tone(1320, 1320, 0.35, "sine", 0.09);
    tone(1980, 1980, 0.25, "sine", 0.05, 0.02);
  },
  teleport() {
    tone(300, 1800, 0.45, "sine", 0.12);
    tone(1800, 300, 0.45, "sine", 0.06, 0.2);
  },
  /** Tiếng lá bài quẹt xuống bàn (chia/đánh/bốc). */
  card(delay = 0) {
    if (delay > 0) noise(2600, 0.05, 0.16, delay);
    else playClip("/mp3/sfx/card_deal.mp3", () => noise(2600, 0.05, 0.16));
  },
  /** Báo Sâm: kèn 3 nốt tăng dần. */
  samCall() {
    [392, 523, 784].forEach((f, i) => tone(f, f, 0.16, "triangle", 0.16, i * 0.12));
  },
  /** Ăn bài (Tá Lả). */
  eat() {
    tone(520, 780, 0.18, "triangle", 0.15);
  },
};

export function sfxMuted() {
  return muted;
}

export function setSfxMuted(m: boolean) {
  muted = m;
  try {
    localStorage.setItem(KEY, m ? "off" : "on");
  } catch {
    /* chế độ riêng tư: chỉ nhớ trong phiên */
  }
  subs.forEach((f) => f(m));
}

export function onSfxMuted(fn: (m: boolean) => void): () => void {
  subs.add(fn);
  return () => {
    subs.delete(fn);
  };
}
