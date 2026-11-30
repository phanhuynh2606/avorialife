import * as THREE from "three/webgpu";
import { KTX2Loader } from "three/addons/loaders/KTX2Loader.js";

const BASIS_TRANSCODER_PATH = "/basis/";

let activeRenderer: THREE.WebGPURenderer | null = null;
let ktx2Loader: KTX2Loader | null = null;

/** Khởi tạo một KTX2Loader dùng chung sau khi `renderer.init()` hoàn tất. */
export function initKtx2Loader(renderer: THREE.WebGPURenderer): KTX2Loader {
  if (activeRenderer === renderer && ktx2Loader) return ktx2Loader;
  ktx2Loader?.dispose();
  const loader = new KTX2Loader()
    .setTranscoderPath(BASIS_TRANSCODER_PATH)
    .detectSupport(renderer);
  activeRenderer = renderer;
  ktx2Loader = loader;
  return loader;
}

/** Gắn KTX2Loader vào GLTFLoader của drei nếu renderer đã sẵn sàng. */
export function attachKtx2(loader: { setKTX2Loader(ktx2: never): unknown }): void {
  // Chuyển kiểu sang three-stdlib KTX2Loader do runtime đều dùng Three r186
  if (ktx2Loader) loader.setKTX2Loader(ktx2Loader as never);
}
