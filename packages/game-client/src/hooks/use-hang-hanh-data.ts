import { useEffect, useState } from "react";
import {
  buildHangHanhData,
  hangHanhBuffers,
  type HangHanhData,
} from "../hanoi/hang-hanh/scene-data";

const CACHE_BUDGET_BYTES = 24 * 1024 ** 2;
// One packet, bounded by the city's low-memory budget on every device.
let cached: HangHanhData | undefined;
let pending: Promise<HangHanhData> | undefined;

function prepare() {
  if (cached) return Promise.resolve(cached);
  if (pending) return pending;
  const request = new Promise<HangHanhData>((resolve) => {
    let worker: Worker | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let settled = false;
    const finish = (data: HangHanhData) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      worker?.terminate();
      const bytes = hangHanhBuffers(data).reduce(
        (sum, buffer) => sum + buffer.byteLength,
        0,
      );
      cached = bytes <= CACHE_BUDGET_BYTES ? data : undefined;
      resolve(data);
    };
    const fallback = () => {
      if (settled) return;
      finish(buildHangHanhData());
    };
    try {
      worker = new Worker(
        new URL("../scene-geometry.worker.js", import.meta.url),
        { type: "module" },
      );
      worker.onmessage = ({ data }: MessageEvent<{ hangHanh: HangHanhData }>) =>
        finish(data.hangHanh);
      worker.onerror = (event) => {
        event.preventDefault();
        fallback();
      };
      worker.onmessageerror = fallback;
      timer = setTimeout(fallback, 15000);
      worker.postMessage({ kind: "hang-hanh" });
    } catch {
      fallback();
    }
  });
  pending = request;
  const release = () => {
    if (pending === request) pending = undefined;
  };
  // A resolved promise also retains its packet, so dropping only cached is insufficient.
  void request.then(release, release);
  return request;
}

export function useHangHanhData() {
  const [data, setData] = useState(cached);
  useEffect(() => {
    let active = true;
    void prepare().then((prepared) => {
      if (active) setData(prepared);
    });
    return () => {
      active = false;
    };
  }, []);
  return data;
}
