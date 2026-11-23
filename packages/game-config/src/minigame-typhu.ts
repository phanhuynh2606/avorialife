// Cờ Tỷ Phú Phố Avoria: bàn 40 ô đặt theo địa điểm trong game, thẻ "Tin Phố"/"Quỹ Xóm" viết theo đời sống Avoria.
// Luật cổ điển như bản giấy là mặc định (preset co_dien); preset vui_nhanh lấy biến thể nhanh của BGVN.
// Toàn bộ số (giá đất, tiền thuê, thuế, luật) nằm ở đây để Admin chỉnh qua config `minigame`.

type Tile =
  | { kind: "go" | "jail" | "parking" | "goToJail" }
  | { kind: "tax"; name: string; amount: number }
  | { kind: "card"; deck: "tin" | "quy" }
  | { kind: "street"; name: string; group: string; price: number; house: number; rent: number[] }
  | { kind: "station"; name: string; price: number }
  | { kind: "utility"; name: string; price: number };

// Bảng thuê 6 mức: chưa xây / 1–4 nhà / khách sạn
const street = (name: string, group: string, price: number, house: number, rent: number[]): Tile => ({
  kind: "street", name, group, price, house, rent,
});

export const TYPHU_BOARD: Tile[] = [
  { kind: "go" },
  street("Xóm Ven Sông", "nau", 60, 50, [2, 10, 30, 90, 160, 250]),
  { kind: "card", deck: "quy" },
  street("Xóm Cổng Vườn", "nau", 60, 50, [4, 20, 60, 180, 320, 450]),
  { kind: "tax", name: "Thuế thu nhập", amount: 200 },
  { kind: "station", name: "Bến Xe Phía Nam", price: 200 },
  street("Xóm Hạt Giống", "xanhNhat", 100, 50, [6, 30, 90, 270, 400, 550]),
  { kind: "card", deck: "tin" },
  street("Xóm Sân Chung", "xanhNhat", 100, 50, [6, 30, 90, 270, 400, 550]),
  street("Xóm Nhà Văn Hóa", "xanhNhat", 120, 50, [8, 40, 100, 300, 450, 600]),
  { kind: "jail" },
  street("Trạm Thu Mua", "hong", 140, 100, [10, 50, 150, 450, 625, 750]),
  { kind: "utility", name: "Công ty Điện", price: 150 },
  street("Quán Trà Đá Bà Tư", "hong", 140, 100, [10, 50, 150, 450, 625, 750]),
  street("Tiệm Tiện Lợi Cô Mai", "hong", 160, 100, [12, 60, 180, 500, 700, 900]),
  { kind: "station", name: "Bến Tàu", price: 200 },
  street("Tiệm Hạt Giống Chú Sáu", "cam", 180, 100, [14, 70, 200, 550, 750, 950]),
  { kind: "card", deck: "quy" },
  street("Tiệm May Chị Lan", "cam", 180, 100, [14, 70, 200, 550, 750, 950]),
  street("Tiệm Gội Chị Ngân", "cam", 200, 100, [16, 80, 220, 600, 800, 1000]),
  { kind: "parking" },
  street("Quán Ăn Vặt", "do", 220, 150, [18, 90, 250, 700, 875, 1050]),
  { kind: "card", deck: "tin" },
  street("Khu Câu Cá Bến Sen", "do", 220, 150, [18, 90, 250, 700, 875, 1050]),
  street("Phòng Khám Thú Y", "do", 240, 150, [20, 100, 300, 750, 925, 1100]),
  { kind: "station", name: "Bến Xe Bờ Nam", price: 200 },
  street("Chợ Trời Hoa Sữa", "vang", 260, 150, [22, 110, 330, 800, 975, 1150]),
  street("Khu Chợ Hoa Sữa", "vang", 260, 150, [22, 110, 330, 800, 975, 1150]),
  { kind: "utility", name: "Công ty Nước", price: 150 },
  street("Nhà Văn Hóa Phường", "vang", 280, 150, [24, 120, 360, 850, 1025, 1200]),
  { kind: "goToJail" },
  street("Cửa Hàng Xe Chú Bảy", "xanhLa", 300, 200, [26, 130, 390, 900, 1100, 1275]),
  street("Khu Trò Chơi Anh Phúc", "xanhLa", 300, 200, [26, 130, 390, 900, 1100, 1275]),
  { kind: "card", deck: "quy" },
  street("Công Viên Bến Sen", "xanhLa", 320, 200, [28, 150, 450, 1000, 1200, 1400]),
  { kind: "station", name: "Trạm Buýt Hàng Trống", price: 200 },
  { kind: "card", deck: "tin" },
  street("Showroom Ô Tô Anh Khoa", "xanhDam", 350, 200, [35, 175, 500, 1100, 1300, 1500]),
  { kind: "tax", name: "Thuế xa xỉ", amount: 100 },
  street("Quảng Trường Bến Sen", "xanhDam", 400, 200, [50, 200, 600, 1400, 1700, 2000]),
];

type Card =
  | { text: string; fx: "moveTo"; to: number }
  | { text: string; fx: "moveBy"; by: number }
  | { text: string; fx: "nearestStation" | "nearestUtility" }
  | { text: string; fx: "collect" | "pay" | "collectEach" | "payEach"; amount: number }
  | { text: string; fx: "repairs"; perHouse: number; perHotel: number }
  | { text: string; fx: "jail" | "jailFree" };

export const TYPHU_CARDS: { tin: Card[]; quy: Card[] } = {
  tin: [
    { text: "Về Cổng Xuất Phát nhận lương", fx: "moveTo", to: 0 },
    { text: "Đi dạo Quảng Trường Bến Sen", fx: "moveTo", to: 39 },
    { text: "Đưa cún đi khám ở Phòng Khám Thú Y", fx: "moveTo", to: 24 },
    { text: "Chở nông sản ra Trạm Thu Mua", fx: "moveTo", to: 11 },
    { text: "Bắt xe tới bến gần nhất (chủ bến thu gấp đôi)", fx: "nearestStation" },
    { text: "Bắt xe tới bến gần nhất (chủ bến thu gấp đôi)", fx: "nearestStation" },
    { text: "Đi đóng tiền điện nước ở công ty gần nhất", fx: "nearestUtility" },
    { text: "Bán được mớ rau sạch", fx: "collect", amount: 50 },
    { text: "Phiếu ra tù miễn phí — giữ lại dùng sau", fx: "jailFree" },
    { text: "Quên ví ở quán, quay lại 3 ô", fx: "moveBy", by: -3 },
    { text: "Bị bắt vì đua xe trên phố đi bộ — vào tù", fx: "jail" },
    { text: "Bão đổ mái, sửa nhà: 25 mỗi nhà, 100 mỗi khách sạn", fx: "repairs", perHouse: 25, perHotel: 100 },
    { text: "Bị phạt đỗ xe trên vỉa hè", fx: "pay", amount: 15 },
    { text: "Ra Bến Xe Phía Nam đón người nhà", fx: "moveTo", to: 5 },
    { text: "Mời cả xóm uống trà đá: trả mỗi người 50", fx: "payEach", amount: 50 },
    { text: "Trúng mùa lúa", fx: "collect", amount: 150 },
  ],
  quy: [
    { text: "Về Cổng Xuất Phát nhận lương", fx: "moveTo", to: 0 },
    { text: "Hội phường trao thưởng gia đình văn hoá", fx: "collect", amount: 200 },
    { text: "Đi khám răng", fx: "pay", amount: 50 },
    { text: "Bán được đàn gà", fx: "collect", amount: 50 },
    { text: "Phiếu ra tù miễn phí — giữ lại dùng sau", fx: "jailFree" },
    { text: "Câu trộm cá hồ công viên bị bắt — vào tù", fx: "jail" },
    { text: "Sinh nhật bạn: mỗi người mừng 50", fx: "collectEach", amount: 50 },
    { text: "Được hoàn thuế", fx: "collect", amount: 20 },
    { text: "Sổ tiết kiệm đến hạn", fx: "collect", amount: 100 },
    { text: "Đóng học phí lớp vẽ", fx: "pay", amount: 100 },
    { text: "Đóng tiền thu gom rác", fx: "pay", amount: 50 },
    { text: "Phụ hàng xóm gặt lúa được trả công", fx: "collect", amount: 25 },
    { text: "Góp sửa đường ngõ: 40 mỗi nhà, 115 mỗi khách sạn", fx: "repairs", perHouse: 40, perHotel: 115 },
    { text: "Giải nhì hội thi cây cảnh", fx: "collect", amount: 10 },
    { text: "Bán mẻ cá câu được ở Bến Sen", fx: "collect", amount: 100 },
    { text: "Nhận thừa kế của bà con xa", fx: "collect", amount: 100 },
  ],
};

const coDien = {
  startMoney: 1500,
  goSalary: 200,
  auction: true,
  evenBuild: true,
  needFullSet: true,
  buildOnLanding: false,
  housing: { houses: 32, hotels: 12 },
  mortgageRate: 0.5,
  unmortgageInterest: 0.1,
  jailFine: 50,
  jailMaxTurns: 3,
  doublesToJail: 3,
  stationRent: [25, 50, 100, 200],
  utilityMult: [4, 10],
  monopolyWin: false,
  maxRounds: 0,
  buyback: false,
  buybackMult: 2,
  travel: false,
  travelFee: 100,
  landmark: false,
  // Bàn cược bật qua wagerOpts: 2 bên lệch quá tỉ lệ này thì không cho giao dịch (chống chuyển Xu qua nick phụ)
  tradeMaxSkew: 0,
};

// Luật gốc = cổ điển; preset chỉ ghi phần khác
export const TYPHU_OPTS = { board: TYPHU_BOARD, cards: TYPHU_CARDS, ...coDien };

export const TYPHU_PRESETS = {
  // Bàn online giới hạn 40 vòng để ván cổ điển không kéo quá 1 tiếng (PO 23/11)
  co_dien: { name: "🎲 Cổ điển", xu: true, opts: { maxRounds: 40 } },
  // Kiểu Việt: không đấu giá, xây 1–4 nhà tại ô vừa dừng, Landmark ở lần dừng sau, mua lại ×2 (trừ Landmark), du lịch, thắng độc quyền
  vui_nhanh: {
    name: "⚡ Nhanh kiểu Việt",
    xu: true,
    opts: { needFullSet: false, buildOnLanding: true, evenBuild: false, landmark: true, buyback: true, travel: true, monopolyWin: true, maxRounds: 30, auction: false },
  },
};
