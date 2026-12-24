// Vườn và ngõ Hàng Hành không cần bản đồ Hà Nội (gần 2 MB), nên dựng ở luồng riêng để vào vườn nhẹ hơn.
import { buildFarmGeometry, type FarmGeometryRequest, type FarmGeometryResponse } from "./farm/farm-geometry";
import { geometryArrays } from "./geometry-transfer";
import { buildHangHanhData, hangHanhBuffers, type HangHanhData } from "./hanoi/hang-hanh/scene-data";

const worker = self as unknown as {
  onmessage: (event: MessageEvent<FarmGeometryRequest | { kind: "hang-hanh" }>) => void;
  postMessage: (data: FarmGeometryResponse | { hangHanh: HangHanhData }, transfer: Transferable[]) => void;
};

worker.onmessage = ({ data }) => {
  if (data.kind === "hang-hanh") {
    const hangHanh = buildHangHanhData();
    worker.postMessage({ hangHanh }, hangHanhBuffers(hangHanh));
    return;
  }
  const result = buildFarmGeometry(data);
  const buffers = new Set(result.geos.flatMap(([, geometry]) => geometryArrays(geometry).map(({ array }) => array.buffer as ArrayBuffer)));
  worker.postMessage(result, [...buffers]);
};
