// Cờ Tỷ Phú Hà Nội: bàn 40 ô đặt theo các tuyến phố & bến xe Hà Nội, thẻ "Cơ Hội"/"Khí Vận" viết theo đời sống Hà Nội.
// Luật cổ điển như bản giấy là mặc định (preset co_dien); preset vui_nhanh lấy biến thể nhanh của BGVN.
// Toàn bộ số (giá đất, tiền thuê, thuế, luật) nằm ở đây để Admin chỉnh qua config `minigame`.

type Tile =
  | { kind: "go" | "jail" | "parking" | "goToJail" }
  | { kind: "tax"; name: string; amount: number }
  | { kind: "card"; deck: "tin" | "quy" }
  | { kind: "street"; name: string; area?: string; group: string; price: number; house: number; rent: number[] }
  | { kind: "station"; name: string; price: number }
  | { kind: "utility"; name: string; price: number };

// Bảng thuê 6 mức: chưa xây / 1–4 nhà / khách sạn
const street = (name: string, area: string, group: string, price: number, house: number, rent: number[]): Tile => ({
  kind: "street", name, area, group, price, house, rent,
});

export const TYPHU_BOARD: Tile[] = [
  { kind: "go" },
  street("Nguyễn Văn Cừ", "Long Biên", "nau", 60, 50, [2, 10, 30, 90, 160, 250]),
  { kind: "card", deck: "quy" },
  street("Ngọc Lâm", "Long Biên", "nau", 60, 50, [4, 20, 60, 180, 320, 450]),
  { kind: "tax", name: "Thuế thu nhập", amount: 200 },
  { kind: "station", name: "Bến Xe Giáp Bát", price: 200 },
  street("Xuân Thủy", "Cầu Giấy", "xanhNhat", 100, 50, [6, 30, 90, 270, 400, 550]),
  { kind: "card", deck: "tin" },
  street("Trần Duy Hưng", "Cầu Giấy", "xanhNhat", 100, 50, [6, 30, 90, 270, 400, 550]),
  street("Hoàng Quốc Việt", "Cầu Giấy", "xanhNhat", 120, 50, [8, 40, 100, 300, 450, 600]),
  { kind: "jail" },
  street("Nguyễn Trãi", "Thanh Xuân", "hong", 140, 100, [10, 50, 150, 450, 625, 750]),
  { kind: "utility", name: "Công ty Điện lực", price: 150 },
  street("Chùa Bộc", "Đống Đa", "hong", 140, 100, [10, 50, 150, 450, 625, 750]),
  street("Thái Hà", "Đống Đa", "hong", 160, 100, [12, 60, 180, 500, 700, 900]),
  { kind: "station", name: "Bến Xe Mỹ Đình", price: 200 },
  street("Tôn Đức Thắng", "Đống Đa", "cam", 180, 100, [14, 70, 200, 550, 750, 950]),
  { kind: "card", deck: "quy" },
  street("Xã Đàn", "Đống Đa", "cam", 180, 100, [14, 70, 200, 550, 750, 950]),
  street("Bạch Mai", "Hai Bà Trưng", "cam", 200, 100, [16, 80, 220, 600, 800, 1000]),
  { kind: "parking" },
  street("Phố Huế", "Hai Bà Trưng", "do", 220, 150, [18, 90, 250, 700, 875, 1050]),
  { kind: "card", deck: "tin" },
  street("Bà Triệu", "Hai Bà Trưng", "do", 220, 150, [18, 90, 250, 700, 875, 1050]),
  street("Kim Mã", "Ba Đình", "do", 240, 150, [20, 100, 300, 750, 925, 1100]),
  { kind: "station", name: "Bến Xe Nước Ngầm", price: 200 },
  street("Điện Biên Phủ", "Ba Đình", "vang", 260, 150, [22, 110, 330, 800, 975, 1150]),
  street("Phan Đình Phùng", "Ba Đình", "vang", 260, 150, [22, 110, 330, 800, 975, 1150]),
  { kind: "utility", name: "Công ty Cấp nước", price: 150 },
  street("Thanh Niên", "Tây Hồ", "vang", 280, 150, [24, 120, 360, 850, 1025, 1200]),
  { kind: "goToJail" },
  street("Hàng Ngang", "Hoàn Kiếm", "xanhLa", 300, 200, [26, 130, 390, 900, 1100, 1275]),
  street("Hàng Đào", "Hoàn Kiếm", "xanhLa", 300, 200, [26, 130, 390, 900, 1100, 1275]),
  { kind: "card", deck: "quy" },
  street("Tràng Tiền", "Hoàn Kiếm", "xanhLa", 320, 200, [28, 150, 450, 1000, 1200, 1400]),
  { kind: "station", name: "Bến Xe Gia Lâm", price: 200 },
  { kind: "card", deck: "tin" },
  street("Lý Thường Kiệt", "Hoàn Kiếm", "xanhDam", 350, 200, [35, 175, 500, 1100, 1300, 1500]),
  { kind: "tax", name: "Thuế xa xỉ", amount: 100 },
  street("Đinh Tiên Hoàng", "Hoàn Kiếm", "xanhDam", 400, 200, [50, 200, 600, 1400, 1700, 2000]),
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
    { text: "Về Cổng Xuất Phát nhận lương tháng", fx: "moveTo", to: 0 },
    { text: "Đi dạo phố đi bộ Đinh Tiên Hoàng", fx: "moveTo", to: 39 },
    { text: "Ghé phố Kim Mã ngắm hàng cây xanh", fx: "moveTo", to: 24 },
    { text: "Đi qua đường Nguyễn Trãi", fx: "moveTo", to: 11 },
    { text: "Bắt xe tới bến gần nhất (chủ bến thu gấp đôi)", fx: "nearestStation" },
    { text: "Bắt xe tới bến gần nhất (chủ bến thu gấp đôi)", fx: "nearestStation" },
    { text: "Đi đóng tiền điện nước ở công ty gần nhất", fx: "nearestUtility" },
    { text: "Bán đắt hàng trà đá vỉa hè, lời 50", fx: "collect", amount: 50 },
    { text: "Thẻ ra tù miễn phí — giữ lại dùng sau", fx: "jailFree" },
    { text: "Tắc đường giờ cao điểm, quay lại 3 ô", fx: "moveBy", by: -3 },
    { text: "Vượt đèn đỏ ở ngã tư lớn — đi thẳng vào tù", fx: "jail" },
    { text: "Trùng tu mặt tiền phố cổ: 25 mỗi nhà, 100 mỗi khách sạn", fx: "repairs", perHouse: 25, perHotel: 100 },
    { text: "Bị phạt đỗ xe dưới lòng đường phố cổ", fx: "pay", amount: 15 },
    { text: "Ra Bến Xe Giáp Bát đón người nhà", fx: "moveTo", to: 5 },
    { text: "Khao cả hội ăn phở sáng: trả mỗi người 50", fx: "payEach", amount: 50 },
    { text: "Cho thuê mặt bằng phố cổ được giá, nhận 150", fx: "collect", amount: 150 },
  ],
  quy: [
    { text: "Về Cổng Xuất Phát nhận lương tháng", fx: "moveTo", to: 0 },
    { text: "Phường trao thưởng gia đình văn hóa tiêu biểu", fx: "collect", amount: 200 },
    { text: "Khám sức khỏe định kỳ ở bệnh viện", fx: "pay", amount: 50 },
    { text: "Bán cốm làng Vòng đắt khách, thu 50", fx: "collect", amount: 50 },
    { text: "Thẻ ra tù miễn phí — giữ lại dùng sau", fx: "jailFree" },
    { text: "Gửi xe lấn chiếm vỉa hè phố đi bộ — vào tù", fx: "jail" },
    { text: "Sinh nhật tại quán cà phê Hồ Tây: mỗi người mừng 50", fx: "collectEach", amount: 50 },
    { text: "Được hoàn thuế thu nhập cá nhân", fx: "collect", amount: 20 },
    { text: "Sổ tiết kiệm ngân hàng đến hạn rút lãi", fx: "collect", amount: 100 },
    { text: "Đóng học phí lớp học cuối tuần", fx: "pay", amount: 100 },
    { text: "Đóng phí gửi xe và vệ sinh khu phố", fx: "pay", amount: 50 },
    { text: "Nhặt được đồ trả người mất, được hậu tạ 25", fx: "collect", amount: 25 },
    { text: "Sửa mái ngói đón mùa mưa bão: 40 mỗi nhà, 115 mỗi khách sạn", fx: "repairs", perHouse: 40, perHotel: 115 },
    { text: "Giải nhì hội thi hoa đào Nhật Tân", fx: "collect", amount: 10 },
    { text: "Nhận thưởng dịp lễ lớn tại công ty", fx: "collect", amount: 100 },
    { text: "Nhận thừa kế từ họ hàng xa", fx: "collect", amount: 100 },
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
