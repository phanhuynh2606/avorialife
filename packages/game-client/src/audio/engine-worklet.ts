// Tên processor: sfx.ts tạo node và mã nguồn bên dưới đăng ký cùng tên này.
export const ENGINE_WORKLET = "avoria-engine";

// Mã dạng sóng của tham số "wave" trong processor; sfx.ts tra theo từng xe như OscillatorType cũ.
export const ENGINE_WAVES = { triangle: 0, sawtooth: 1, square: 2 } as const;

// Chạy trên luồng âm thanh riêng nên không giật khi khung hình chậm: hai giọng cùng dạng sóng của xe lệch detune
// tạo tiếng gằn, nhân nhịp đánh lửa nửa vòng tua, cộng sóng trầm và nhiễu gió lọc thấp. process() không cấp phát.
export const ENGINE_WORKLET_SOURCE = `
// Dạng sóng theo mã wave (${ENGINE_WAVES.triangle} = tam giác, ${ENGINE_WAVES.sawtooth} = răng cưa, ${ENGINE_WAVES.square} = vuông), biên độ ±1 như oscillator.
function waveform(phase, kind) {
  if (kind === ${ENGINE_WAVES.triangle}) return 1 - 4 * Math.abs(phase - 0.5);
  if (kind === ${ENGINE_WAVES.square}) return phase < 0.5 ? 1 : -1;
  return 2 * phase - 1;
}
class AvoriaEngineProcessor extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [
      { name: "hz", defaultValue: 40, minValue: 10, maxValue: 500, automationRate: "k-rate" },
      { name: "detune", defaultValue: 10, minValue: 0, maxValue: 100, automationRate: "k-rate" },
      { name: "sub", defaultValue: 0.5, minValue: 0, maxValue: 1, automationRate: "k-rate" },
      { name: "wind", defaultValue: 0, minValue: 0, maxValue: 1, automationRate: "k-rate" },
      { name: "wave", defaultValue: ${ENGINE_WAVES.sawtooth}, minValue: 0, maxValue: 2, automationRate: "k-rate" },
    ];
  }
  constructor() {
    super();
    this.phase = 0;
    this.edge = 0;
    this.fire = 0;
    this.low = 0;
    this.seed = 1;
  }
  process(inputs, outputs, parameters) {
    const out = outputs[0];
    if (!out || !out[0]) return true;
    const o = out[0];
    const step = parameters.hz[0] / sampleRate;
    const edgeStep = step * 2 ** (parameters.detune[0] / 1200);
    const sub = parameters.sub[0];
    const wind = parameters.wind[0] * 2;
    const kind = parameters.wave[0];
    let phase = this.phase, edge = this.edge, fire = this.fire, low = this.low, seed = this.seed;
    for (let i = 0; i < o.length; i++) {
      phase += step; if (phase >= 1) phase -= 1;
      edge += edgeStep; if (edge >= 1) edge -= 1;
      fire += step * 0.5; if (fire >= 1) fire -= 1;
      // Nhiễu trắng qua lọc thấp một cực (hệ số 0.1); bộ sinh đồng dư tuyến tính thay mảng ngẫu nhiên.
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      low += 0.1 * (seed / 2147483648 - 1 - low);
      o[i] = (waveform(phase, kind) + waveform(edge, kind)) * (0.8 + 0.2 * Math.cos(6.2832 * fire)) + sub * Math.sin(6.2832 * fire) + low * wind;
    }
    this.phase = phase; this.edge = edge; this.fire = fire; this.low = low; this.seed = seed;
    for (let c = 1; c < out.length; c++) out[c].set(o);
    return true;
  }
}
registerProcessor("${ENGINE_WORKLET}", AvoriaEngineProcessor);
`;

const loading = new WeakMap<BaseAudioContext, Promise<boolean>>();
const ready = new WeakSet<BaseAudioContext>();

export const engineWorkletReady = (context: BaseAudioContext) => ready.has(context);

// Mỗi context chỉ nạp một lần; mọi lỗi đều trả false để sfx.ts giữ đường oscillator.
export function loadEngineWorklet(context: BaseAudioContext): Promise<boolean> {
  let promise = loading.get(context);
  if (!promise) {
    promise = install(context).then((ok) => {
      if (ok) ready.add(context);
      return ok;
    });
    loading.set(context, promise);
  }
  return promise;
}

async function install(context: BaseAudioContext): Promise<boolean> {
  // Thiếu audioWorklet hoặc AudioWorkletNode (WebView cũ, môi trường test) thì không thử nạp.
  if (!context.audioWorklet || typeof AudioWorkletNode === "undefined") return false;
  let url = "";
  try {
    url = URL.createObjectURL(new Blob([ENGINE_WORKLET_SOURCE], { type: "application/javascript" }));
    await context.audioWorklet.addModule(url);
    return true;
  } catch {
    // CSP chặn blob: hoặc trình duyệt không nạp được worklet: im lặng dùng oscillator.
    return false;
  } finally {
    if (url) URL.revokeObjectURL(url);
  }
}
