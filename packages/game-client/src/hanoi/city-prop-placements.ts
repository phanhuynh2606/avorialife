import type { HANOI_MODELS } from "@avoria/assets-manifest";
import { HANOI_SURFACE, serviceLots } from "@avoria/game-config";

export const CITY_PROPS: {
  name: keyof typeof HANOI_MODELS;
  position: [number, number, number];
  size: number;
  rotationY?: number;
}[] = [
  // Đặt dọc vỉa hè Hàng Đào, cách lối vào chợ 7 m để chừa khoảng đi bộ.
  { name: "sap_hoa_qua", position: [33.51, HANOI_SURFACE.sidewalk, -490.57], size: 1.85, rotationY: -1.318 },
  // Sạp trái cây đặt ngay cạnh Tiệm Tiện Lợi Cô Mai
  { name: "sap_hoa_qua", position: [serviceLots.tiem_tien_loi[0] + 3.4, HANOI_SURFACE.footway, serviceLots.tiem_tien_loi[1] + 0.2], size: 2.05 },
  // Xe nước mía bên Quán Trà Đá Bà Tư & Quán Ăn Vặt
  { name: "xe_mia", position: [serviceLots.tra_da_ba_tu[0] + 3.2, HANOI_SURFACE.footway, serviceLots.tra_da_ba_tu[1] - 0.3], size: 1.75 },
  { name: "xe_mia", position: [serviceLots.quan_an_vat[0] - 2.5, HANOI_SURFACE.greenery, serviceLots.quan_an_vat[1] - 1.0], size: 1.75 },
  // Ghế đá công viên, quảng trường & vỉa hè phố Hàng Trống
  { name: "ghe_da", position: [serviceLots.cong_vien[0] - 4, HANOI_SURFACE.footway, serviceLots.cong_vien[1] - 3], size: 1.65, rotationY: 0.4 },
  { name: "ghe_da", position: [serviceLots.cong_vien[0] + 4, HANOI_SURFACE.footway, serviceLots.cong_vien[1] - 3], size: 1.65, rotationY: -0.4 },
  { name: "ghe_da", position: [serviceLots.quang_truong[0] - 5, HANOI_SURFACE.greenery, serviceLots.quang_truong[1] - 4], size: 1.65, rotationY: 0.5 },
  { name: "ghe_da", position: [serviceLots.quang_truong[0] + 5, HANOI_SURFACE.greenery, serviceLots.quang_truong[1] - 4], size: 1.65, rotationY: -0.5 },
  { name: "ghe_da", position: [-120.2, HANOI_SURFACE.footway, 122.2], size: 1.65, rotationY: 0 },
  { name: "ghe_da", position: [-96.5, HANOI_SURFACE.greenery, 121.5], size: 1.65, rotationY: Math.PI },
];
