// Người trong xóm, đứng ngoài ngõ Xóm Vườn trước cổng vườn người chơi (bước ra cổng là gặp, không phải ra phố):
// Chú Sáu ở sạp trước nhà bên kia ngõ (trái cổng), Anh Tín cạnh xe ba gác (phải cổng). Giá luôn đọc từ config cửa hàng.
export const FARM_NPCS = {
  sau: { name: "Chú Sáu", position: [-11.5, 0, 23.6] },
  tin: { name: "Anh Tín", position: [5.5, 0, 23.6] },
  // Bà Tư dẫn tân thủ (28.2): đứng ngoài ngõ sát trụ phải cổng vườn, nhìn vào vườn; có phố thì về Quán Trà Đá
  tu: { name: "Bà Tư", position: [2.9, 0, 19.9] },
} as const;
