// Người trong xóm, đứng ngoài ngõ Xóm Vườn trước cổng vườn người chơi (bước ra cổng là gặp, không phải ra phố):
// Chú Sáu ở sạp trước nhà bên kia ngõ (trái cổng), Anh Tín cạnh xe ba gác (phải cổng). Giá luôn đọc từ config cửa hàng.
export const FARM_NPCS = {
  sau: { name: "Chú Sáu", position: [-11.5, 0, 23.6] },
  tin: { name: "Anh Tín", position: [5.5, 0, 23.6] },
} as const;
