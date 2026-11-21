// =============================================================
// Nhiệm vụ riêng NPC (PD-32 tầng 2, 28.2 "Chuyện riêng NPC" — PO duyệt 21/11/2026)
// Mỗi NPC 1 chuỗi riêng chạy song song cốt truyện; bước mở khi đủ Độ thân (AFFINITY_CONFIG.tiers) và xong bước trước.
// Thưởng: Xu + Tâm trạng + đồ trang trí riêng của NPC; bước cuối có danh hiệu (Ông Năm thêm lá thư).
// =============================================================
import type { QuestEvent } from "./quest";

export interface SideReward {
  xu: number;
  mood?: number;
  /** Vật phẩm vào túi (đồ trang trí, lá thư, mồi…); trang trí chờ hệ đặt đồ DECOR-001 */
  items?: { code: string; name: string; quantity: number }[];
  title?: string;
}

export interface SideQuest {
  code: string;
  npc: string;
  name: string;
  minAffinity: number;
  objectives: { event: QuestEvent; target: number; filter?: string }[];
  deliver?: { itemCode: string; quantity: number }[];
  reward: SideReward;
  dialog: { open: string[]; remind: string[]; done: string[] };
}

/** Danh hiệu mới từ nhiệm vụ riêng (gộp vào retention.titles). */
export const SIDE_TITLES = [
  { code: "ban_chu_bay", name: "Bạn Của Chú Bảy" },
  { code: "khach_ruot", name: "Khách Ruột Tiệm Gội" },
  { code: "can_thu_ben_sen", name: "Cần Thủ Bến Sen" },
];

const decor = (code: string, name: string) => ({ code, name: `${name} (trang trí)`, quantity: 1 });

export const SIDE_QUESTS: SideQuest[] = [
  // ---------------- Chú Bảy — Tiệm Xe Đạp: "Chiếc xe Phượng Hoàng" ----------------
  {
    code: "SB1", npc: "chu_bay", name: "Bữa sáng của Chú Bảy", minAffinity: 5,
    objectives: [], deliver: [{ itemCode: "crop_corn", quantity: 3 }],
    reward: { xu: 30, mood: 10 },
    dialog: {
      open: ["Chú Bảy: Sáng giờ sửa xe chưa kịp ăn gì, đói mềm cả tay. Cháu có bắp thì cho chú ba trái nghen."],
      remind: ["Chú Bảy: Ba trái bắp thôi cháu, luộc lên là chú sống lại liền."],
      done: ["Chú Bảy: Bắp ngọt ghê! Hồi xưa vợ chú hay luộc bắp để sẵn trên giỏ xe. Cầm chút tiền uống nước nè."],
    },
  },
  {
    code: "SB2", npc: "chu_bay", name: "Chở rau ra chợ", minAffinity: 5,
    objectives: [{ event: "harvest", target: 10 }],
    reward: { xu: 40, mood: 10 },
    dialog: {
      open: ["Chú Bảy: Mai chú chở hàng ra chợ, thùng xe còn trống. Cháu thu hoạch mười món đi, chú chở giùm khỏi tốn công."],
      remind: ["Chú Bảy: Đủ mười món chưa cháu? Xe chú vẫn chờ đó."],
      done: ["Chú Bảy: Chở một chuyến mà nhớ hồi trẻ ghê. Chiếc Phượng Hoàng đó chở cả nhà đi chợ Tết."],
    },
  },
  {
    code: "SB3", npc: "chu_bay", name: "Cái chuông xe cũ", minAffinity: 15,
    objectives: [{ event: "market_buy", target: 1 }],
    reward: { xu: 60, mood: 15, items: [decor("decor_xe_phuong_hoang", "Xe Đạp Phượng Hoàng")] },
    dialog: {
      open: ["Chú Bảy: Chiếc Phượng Hoàng của vợ chú mất cái chuông lâu rồi. Cháu ra Chợ Trời lục giùm chú, mua món gì đó coi có duyên không."],
      remind: ["Chú Bảy: Chợ Trời cái gì cũng có, chịu khó lục là ra."],
      done: ["Chú Bảy: Chuông kêu y chang hồi đó… Chú sửa lại chiếc xe rồi, cháu đem về dựng ở vườn cho đẹp. Chú giữ hoài cũng chỉ để buồn."],
    },
  },
  {
    code: "SB4", npc: "chu_bay", name: "Chuyện chiếc xe Phượng Hoàng", minAffinity: 30,
    objectives: [{ event: "npc_talk", target: 3, filter: "chu_bay" }],
    reward: { xu: 100, mood: 20, title: "ban_chu_bay" },
    dialog: {
      open: ["Chú Bảy: Rảnh thì ghé chú ngồi chơi vài bữa, chú kể chuyện cho nghe."],
      remind: ["Chú Bảy: Mai ghé tiếp nghen, chuyện còn dài."],
      done: ["Chú Bảy: Hồi đó chú chở cô đi khắp phố này, từ bờ hồ ra tới chợ. Giờ có cháu ghé, tiệm đỡ vắng. Từ nay cháu là bạn của chú Bảy rồi đó."],
    },
  },
  // ---------------- Chị Ngân — Tiệm Gội Đầu: "Tiệm gội đầu ngõ nhỏ" ----------------
  {
    code: "SN1", npc: "chi_ngan", name: "Lọ hoa ở quầy", minAffinity: 5,
    objectives: [], deliver: [{ itemCode: "crop_sunflower", quantity: 5 }],
    reward: { xu: 40, mood: 15 },
    dialog: {
      open: ["Chị Ngân: Quầy chị trống trơn, chị muốn cắm lọ hướng dương cho khách vào thấy vui. Em có năm bông không?"],
      remind: ["Chị Ngân: Năm bông hướng dương nhé em, chị để sẵn lọ rồi."],
      done: ["Chị Ngân: Đẹp quá! Khách vào ai cũng khen. Chị cảm ơn em nhiều nha."],
    },
  },
  {
    code: "SN2", npc: "chi_ngan", name: "Khách quen của tiệm", minAffinity: 15,
    objectives: [{ event: "hair_wash", target: 3 }],
    reward: { xu: 60, mood: 15, items: [decor("decor_chau_bo_ket", "Chậu Bồ Kết")] },
    dialog: {
      open: ["Chị Ngân: Dạo này tiệm vắng quá em ạ. Em ghé gội thêm vài lần, có khách ngồi thì người khác mới dám vào."],
      remind: ["Chị Ngân: Ghé gội tiếp nhé em, đầu sạch thì làm gì cũng vui."],
      done: ["Chị Ngân: Nhờ em mà tiệm đông lại rồi. Chị tặng em chậu bồ kết, trồng ở vườn sau này có quả mà nấu nước gội."],
    },
  },
  {
    code: "SN3", npc: "chi_ngan", name: "Nước gội kiểu bà", minAffinity: 15,
    objectives: [], deliver: [{ itemCode: "crop_starfruit", quantity: 3 }],
    reward: { xu: 50, mood: 15 },
    dialog: {
      open: ["Chị Ngân: Bà chị ngày xưa nấu nước gội bằng bồ kết với lá, thơm cả ngõ. Bồ kết chưa có thì em cho chị ba quả khế, chị thử nấu kiểu bà."],
      remind: ["Chị Ngân: Ba quả khế thôi em, chua chua là được."],
      done: ["Chị Ngân: Thơm y như hồi bé chị ngồi cho bà gội ngoài sân. Lần sau em gội chị dùng nước này nhé."],
    },
  },
  {
    code: "SN4", npc: "chi_ngan", name: "Vì sao mở tiệm", minAffinity: 30,
    objectives: [{ event: "hair_wash", target: 1 }],
    reward: { xu: 100, mood: 20, title: "khach_ruot" },
    dialog: {
      open: ["Chị Ngân: Ngồi xuống chị gội cho, rồi chị kể em nghe chuyện cái tiệm này."],
      remind: ["Chị Ngân: Lúc nào rảnh ghé gội nhé em, chị kể cho."],
      done: ["Chị Ngân: Bà chị gội đầu cho cả xóm, không lấy tiền ai. Chị mở tiệm để giữ cái nghề của bà. Em là khách ruột của chị rồi đó."],
    },
  },
  // ---------------- Ông Năm — Khu Câu Cá: "Con Koi Gấm của ông Hai" ----------------
  {
    code: "SO1", npc: "ong_nam", name: "Con rô đầu tiên", minAffinity: 5,
    objectives: [{ event: "fish_catch", target: 3, filter: "fish_ro_dong" }],
    reward: { xu: 30, mood: 10, items: [{ code: "bait_worm", name: "Mồi Giun", quantity: 10 }] },
    dialog: {
      open: ["Ông Năm: Câu con rô trước đã cháu, đừng ham cá to. Ba con rô đồng, ông coi tay cháu."],
      remind: ["Ông Năm: Kiên nhẫn. Phao giật mới kéo."],
      done: ["Ông Năm: Được đó. Ông nội cháu ngày đầu câu cũng chỉ được con rô. Cầm mồi này mà câu tiếp."],
    },
  },
  {
    code: "SO2", npc: "ong_nam", name: "Ghế câu của hai ông già", minAffinity: 15,
    objectives: [{ event: "fish_catch", target: 5 }],
    reward: { xu: 60, mood: 15, items: [decor("decor_ghe_cau_go", "Ghế Câu Gỗ")] },
    dialog: {
      open: ["Ông Năm: Hồi đó hai ông già ngồi đây câu tới tối. Cháu câu năm con nữa, ông có cái này cho cháu."],
      remind: ["Ông Năm: Mặt hồ lặng thì cá ăn. Cứ từ từ."],
      done: ["Ông Năm: Cái ghế gỗ này là ghế của ông Hai. Ông giữ bao năm, giờ cháu đem về vườn mà ngồi."],
    },
  },
  {
    code: "SO3", npc: "ong_nam", name: "Bát canh chua", minAffinity: 15,
    objectives: [], deliver: [{ itemCode: "dish_sour_fish_soup", quantity: 1 }],
    reward: { xu: 100, mood: 20 },
    dialog: {
      open: ["Ông Năm: Ông già rồi, thèm bát canh chua cá như bà nấu. Cháu nấu được thì mang cho ông một bát."],
      remind: ["Ông Năm: Canh chua cá đó cháu, nấu bằng cá mình câu mới ngon."],
      done: ["Ông Năm: Ngon… Chua vừa, cá ngọt. Bà nhà ông mà còn chắc cũng khen."],
    },
  },
  {
    code: "SO4", npc: "ong_nam", name: "Con Koi Gấm của ông Hai", minAffinity: 30,
    objectives: [{ event: "fish_catch", target: 1, filter: "fish_koi_gam" }],
    reward: {
      xu: 150, mood: 20, title: "can_thu_ben_sen",
      items: [{ code: "thu_ong_hai", name: "Lá Thư Của Ông Hai", quantity: 1 }],
    },
    dialog: {
      open: ["Ông Năm: Ông cháu dặn: ai câu được con Koi Gấm thì đưa lá thư ổng giấu. Koi chỉ lên lúc chiều tối, từ năm tới tám giờ."],
      remind: ["Ông Năm: Chiều tối mới có Koi. Đừng nản."],
      done: [
        "Ông Năm: Koi Gấm! Đúng là cháu ông Hai.",
        "Ông Năm: Đây, lá thư ổng gửi ông giữ mấy chục năm. Ổng nói trong đó có chuyện của cả phố Hoa Sữa này. Cháu đọc rồi sẽ hiểu.",
      ],
    },
  },
];
