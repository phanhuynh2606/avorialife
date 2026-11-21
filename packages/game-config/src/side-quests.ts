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
  /** Chỉ hiện khi đã nhận thưởng bước này (chương 2 cần lá thư ông Hai = SO4). */
  requires?: string;
  objectives: { event: QuestEvent; target: number; filter?: string; distinct?: boolean }[];
  deliver?: { itemCode: string; quantity: number }[];
  reward: SideReward;
  dialog: { open: string[]; remind: string[]; done: string[] };
}

/** Danh hiệu mới từ nhiệm vụ riêng (gộp vào retention.titles). */
export const SIDE_TITLES = [
  { code: "ban_chu_bay", name: "Bạn Của Chú Bảy" },
  { code: "khach_ruot", name: "Khách Ruột Tiệm Gội" },
  { code: "can_thu_ben_sen", name: "Cần Thủ Bến Sen" },
  { code: "khach_quen_quan_tra", name: "Khách Quen Quán Trà" },
  { code: "hang_xom_tot_bung", name: "Hàng Xóm Tốt Bụng" },
  { code: "ban_cua_muong_thu", name: "Bạn Của Muông Thú" },
  { code: "chau_noi_ong_hai", name: "Cháu Nội Ông Hai" },
];

/** Mã dòng quest_progress đánh dấu đã đào gốc khế (chặn đào 2 lần, S20 đổi lời thoại). */
export const DIG_QUEST = "DIG_KHE";

/** Đào gốc khế (28.10 mục 6): đủ 4 trang sổ → đổi thành Sổ Tay + Xu + danh hiệu. */
export const DIG_CONFIG = {
  pages: ["trang_so_1", "trang_so_2", "trang_so_3", "trang_so_4"],
  energyCost: 5,
  rewardXu: 300,
  title: "chau_noi_ong_hai",
  item: { code: "so_tay_ong_hai", name: "Sổ Tay Ông Hai" },
};

const page = (n: number, name: string) => ({ code: `trang_so_${n}`, name: `Trang Sổ ${n}: ${name}`, quantity: 1 });

// Nội dung 4 trang sổ (28.10): dùng chung cho từng trang lẻ và cuốn Sổ Tay sau khi đào gốc khế
const PAGE_TEXT = [
  "Ngày Tư mở quán, cả xóm có mỗi một ấm trà. Tôi nặn thêm một bộ cho quán. Tôi muốn phố này lúc nào cũng có một chỗ cho người ta ngồi xuống mà không cần tiền.",
  "Năm với tôi hứa ai đi trước thì người còn lại giữ cái hồ. Hồ còn cá là phố còn người. Đừng để ai lấp nó.",
  "Vợ Bảy trồng cây hoa sữa đầu tiên. Cô nói: cây mọc chậm, nhưng người ta sẽ nhớ cái phố này vì mùi của nó. Tôi tin.",
  "Hộp thiếc chôn cách gốc khế ba bước về phía cổng. Cháu đào lên, trồng cái hạt trong đó giữa vườn. Nó không làm cháu giàu, nhưng nó sẽ làm cháu nhớ ai đã trồng cái phố này.",
];

/** Thư đọc được trong túi (28.9, PO duyệt 21/11/2026). */
export const LETTERS: Record<string, { title: string; lines: string[] }> = {
  thu_ong_hai: {
    title: "Lá Thư Của Ông Hai",
    lines: [
      "Cháu của ông,",
      "Nếu thằng Năm đưa thư này cho cháu, nghĩa là cháu đã câu được con Koi Gấm — con cá ông với nó canh cả đời mà chưa ai bắt được. Giỏi lắm.",
      "Hồi ông còn trẻ, phố này chưa có tên. Ông, thằng Năm, bà Tư với vợ thằng Bảy rủ nhau trồng một hàng hoa sữa dọc con đường đất. Mùa hoa nở thơm cả xóm, người ta gọi luôn là phố Hoa Sữa.",
      "Dưới gốc cây khế sau vườn, ông có chôn một thứ. Ông không nói là gì, vì ông muốn cháu tự tìm. Ông chỉ để lại cho cháu cuốn sổ tay, nhưng mấy trang cuối ông đã xé ra, gửi mỗi người bạn già giữ một trang. Ai thấy cháu thật lòng với cái phố này thì sẽ đưa.",
      "Gom đủ thì cháu sẽ hiểu vì sao ông để lại mảnh vườn này cho cháu.",
      "Ông Hai.",
    ],
  },
  trang_so_1: { title: "Trang Sổ 1: Ngày mở quán", lines: [PAGE_TEXT[0]!] },
  trang_so_2: { title: "Trang Sổ 2: Bến Sen", lines: [PAGE_TEXT[1]!] },
  trang_so_3: { title: "Trang Sổ 3: Chiếc xe Phượng Hoàng", lines: [PAGE_TEXT[2]!] },
  trang_so_4: { title: "Trang Sổ 4: Cây khế", lines: [PAGE_TEXT[3]!] },
  so_tay_ong_hai: {
    title: "Sổ Tay Ông Hai",
    lines: [
      ...PAGE_TEXT,
      "Trong hộp thiếc dưới gốc khế: “Phố này không phải của ai. Nó là của những người còn ghé lại. Cảm ơn cháu đã ghé. — Ông Hai.”",
    ],
  },
};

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
  // ---------------- Bà Tư — Quán Trà Đá: "Ấm trà của bà" ----------------
  {
    code: "ST1", npc: "ba_tu", name: "Trà đá chiều", minAffinity: 5,
    objectives: [{ event: "seat_sit", target: 1, filter: "tra_da_ba_tu" }],
    reward: { xu: 30, mood: 10 },
    dialog: {
      open: ["Bà Tư: Ngồi xuống uống ly trà đá đã con, làm gì mà vội."],
      remind: ["Bà Tư: Ghế còn trống đó, ngồi nghỉ chút đi con."],
      done: ["Bà Tư: Thấy chưa, ngồi chút là khỏe liền. Hồi đó ông con cũng ngồi đúng cái ghế đó."],
    },
  },
  {
    code: "ST2", npc: "ba_tu", name: "Rổ khế cho bà", minAffinity: 5,
    objectives: [], deliver: [{ itemCode: "crop_starfruit", quantity: 4 }],
    reward: { xu: 40, mood: 10 },
    dialog: {
      open: ["Bà Tư: Cây khế ông con trồng ra trái chưa? Mang bà mấy trái, bà dầm đường cho con uống."],
      remind: ["Bà Tư: Bốn trái khế thôi con, chua chua mới đã."],
      done: ["Bà Tư: Khế này dầm đường là hết sảy. Uống đi con, bà mời."],
    },
  },
  {
    code: "ST3", npc: "ba_tu", name: "Bộ ấm trà cũ", minAffinity: 15,
    objectives: [{ event: "cook", target: 2 }],
    reward: { xu: 60, mood: 15, items: [decor("decor_bo_am_tra", "Bộ Ấm Trà Đất")] },
    dialog: {
      open: ["Bà Tư: Con nấu được món gì rồi? Nấu cho bà coi hai món, bà có cái này cho con."],
      remind: ["Bà Tư: Hai món thôi, nấu ở bếp nhà con đó."],
      done: ["Bà Tư: Bộ ấm này ông Hai nặn tặng bà hồi mở quán. Bà già rồi, con đem về vườn mà pha trà."],
    },
  },
  {
    code: "ST4", npc: "ba_tu", name: "Bà kể chuyện ngày xưa", minAffinity: 30,
    objectives: [{ event: "npc_talk", target: 3, filter: "ba_tu" }],
    reward: { xu: 100, mood: 20, title: "khach_quen_quan_tra" },
    dialog: {
      open: ["Bà Tư: Rảnh thì ghé bà, bà kể chuyện ngày xưa cho nghe."],
      remind: ["Bà Tư: Mai ghé nữa nghen con, chuyện còn dài lắm."],
      done: ["Bà Tư: Ngày xưa quán bà chỉ có cái chõng tre với ấm trà. Ông con ngày nào cũng ghé, ngồi tới tối mới về. Giờ con ghé thay ông rồi."],
    },
  },
  // ---------------- Cô Mai — Tiệm Tiện Lợi: "Gian hàng nhỏ của Cô Mai" ----------------
  {
    code: "SM1", npc: "co_mai", name: "Hàng tươi cho tiệm", minAffinity: 5,
    objectives: [], deliver: [{ itemCode: "crop_tomato", quantity: 5 }],
    reward: { xu: 30, mood: 10 },
    dialog: {
      open: ["Cô Mai: Khách cứ hỏi cà chua quê mà cô hết hàng. Cháu có dư bán cô năm trái nhé."],
      remind: ["Cô Mai: Năm trái cà chua thôi cháu, chín đỏ là được."],
      done: ["Cô Mai: Cà chua ngon quá, bày lên kệ là hết liền. Cảm ơn cháu nha."],
    },
  },
  {
    code: "SM2", npc: "co_mai", name: "Trứng cho bánh mì", minAffinity: 5,
    objectives: [{ event: "animal_collect", target: 6, filter: "prod_egg" }],
    reward: { xu: 40, mood: 10 },
    dialog: {
      open: ["Cô Mai: Sáng nào cũng hết trứng làm bánh mì. Gà nhà cháu đẻ đều chưa? Nhặt giùm cô sáu quả."],
      remind: ["Cô Mai: Sáu quả trứng thôi cháu, nhặt ở chuồng gà đó."],
      done: ["Cô Mai: Trứng gà nhà nuôi có khác, lòng đỏ au. Mai cô làm bánh mì bán cho cả xóm."],
    },
  },
  {
    code: "SM3", npc: "co_mai", name: "Đèn lồng trước cửa", minAffinity: 15,
    objectives: [], deliver: [{ itemCode: "dish_egg_milk_bread", quantity: 2 }],
    reward: { xu: 60, mood: 15, items: [decor("decor_den_long_giay", "Đèn Lồng Giấy")] },
    dialog: {
      open: ["Cô Mai: Cháu làm thử hai cái bánh mì kẹp trứng sữa cho cô nếm coi, cô đang tính bán thêm món mới."],
      remind: ["Cô Mai: Hai cái bánh mì kẹp trứng sữa nhé cháu."],
      done: ["Cô Mai: Cái đèn lồng này cô treo trước tiệm từ hồi khai trương. Tặng cháu treo ở vườn, tối về nhìn cho ấm."],
    },
  },
  {
    code: "SM4", npc: "co_mai", name: "Hàng xóm tốt bụng", minAffinity: 30,
    objectives: [{ event: "order_done", target: 3 }],
    reward: { xu: 100, mood: 20, title: "hang_xom_tot_bung" },
    dialog: {
      open: ["Cô Mai: Bảng đơn hàng dạo này nhiều người nhờ lắm. Cháu giúp được ba đơn thì tốt quá."],
      remind: ["Cô Mai: Còn đơn nào giúp được thì giúp nghen cháu."],
      done: ["Cô Mai: Phố này sống được là nhờ người ta giúp nhau. Cháu giống ông Hai thật đấy."],
    },
  },
  // ---------------- Bác sĩ Tâm — Phòng khám Thú Y: "Bạn của muông thú" ----------------
  {
    code: "SV1", npc: "bac_si_tam", name: "Khám định kỳ", minAffinity: 5,
    objectives: [{ event: "animal_collect", target: 5 }],
    reward: { xu: 30, mood: 10 },
    dialog: {
      open: ["Bác sĩ Tâm: Gà bò nhà em dạo này ăn uống thế nào? Thu hoạch đều thì là khỏe đấy."],
      remind: ["Bác sĩ Tâm: Cứ thu sản phẩm chuồng đều tay, chị xem là biết."],
      done: ["Bác sĩ Tâm: Đàn khỏe mạnh lắm. Em chăm khéo hơn chị tưởng."],
    },
  },
  {
    code: "SV2", npc: "bac_si_tam", name: "Cơm cho chó", minAffinity: 5,
    objectives: [{ event: "dog_feed", target: 2 }],
    reward: { xu: 40, mood: 10 },
    dialog: {
      open: ["Bác sĩ Tâm: Chó canh vườn phải ăn đều mới có sức. Cho nó ăn hai bữa nữa nhé."],
      remind: ["Bác sĩ Tâm: Bát cơm chó mua ở chỗ chị đó em."],
      done: ["Bác sĩ Tâm: Lông nó mượt hẳn rồi. Chó được thương thì canh nhà kỹ lắm."],
    },
  },
  {
    code: "SV3", npc: "bac_si_tam", name: "Nhà cho chó", minAffinity: 15,
    objectives: [{ event: "animal_collect", target: 4, filter: "prod_milk" }],
    reward: { xu: 60, mood: 15, items: [decor("decor_nha_go_cho", "Nhà Gỗ Cho Chó")] },
    dialog: {
      open: ["Bác sĩ Tâm: Bò sữa nhà em cho sữa đều chưa? Vắt bốn lần sữa rồi ghé chị, chị có món này."],
      remind: ["Bác sĩ Tâm: Bốn lần sữa bò thôi em."],
      done: ["Bác sĩ Tâm: Chị đóng cái nhà gỗ này cho con chó cũ của mẹ chị. Giờ để không phí, em mang về cho chó canh vườn nhé."],
    },
  },
  {
    code: "SV4", npc: "bac_si_tam", name: "Phòng khám của mẹ", minAffinity: 30,
    objectives: [{ event: "npc_talk", target: 3, filter: "bs_tam" }],
    reward: { xu: 100, mood: 20, title: "ban_cua_muong_thu" },
    dialog: {
      open: ["Bác sĩ Tâm: Rảnh thì ghé phòng khám ngồi chơi, chị kể chuyện cho nghe."],
      remind: ["Bác sĩ Tâm: Ghé tiếp nhé em, chuyện còn nữa."],
      done: ["Bác sĩ Tâm: Phòng khám này là của mẹ chị. Ngày xưa ông Hai hay ôm con gà bị đau tới, ngồi chờ cả buổi. Mẹ chị bảo ông thương con vật như thương người."],
    },
  },
  // ================= Chương 2 "Sổ tay ông Hai" (28.10): cần đã nhận lá thư (SO4); bước cuối mỗi người tặng 1 trang sổ =================
  {
    code: "ST5", npc: "ba_tu", name: "Bà nhớ ông", minAffinity: 30, requires: "SO4",
    objectives: [], deliver: [{ itemCode: "dish_grilled_corn", quantity: 1 }],
    reward: { xu: 80, mood: 15 },
    dialog: {
      open: ["Bà Tư: Con đọc thư ông rồi hả? … Vậy là tới lúc rồi. Nướng cho bà trái bắp, bà kể con nghe."],
      remind: ["Bà Tư: Một trái bắp nướng thôi con, ông con nướng ngon nhứt xóm."],
      done: ["Bà Tư: Mùi này y chang hồi ông con nướng ở đầu ngõ. Ngồi đây, bà kể từ từ."],
    },
  },
  {
    code: "ST6", npc: "ba_tu", name: "Ghế đá cũ", minAffinity: 40, requires: "SO4",
    objectives: [{ event: "seat_sit", target: 3, filter: "tra_da_ba_tu" }],
    reward: { xu: 120, mood: 20 },
    dialog: {
      open: ["Bà Tư: Ghé ngồi với bà vài bữa nữa. Ông con ngồi đây hoài, bà quen có người ngồi."],
      remind: ["Bà Tư: Ghế vẫn chờ con đó."],
      done: ["Bà Tư: Con ngồi đúng chỗ ông. Bà nhìn mà tưởng ổng về."],
    },
  },
  {
    code: "ST7", npc: "ba_tu", name: "Trang sổ của bà", minAffinity: 50, requires: "SO4",
    objectives: [{ event: "npc_talk", target: 2, filter: "ba_tu" }],
    reward: { xu: 150, mood: 20, items: [page(1, "Ngày mở quán")] },
    dialog: {
      open: ["Bà Tư: Ghé bà thêm hai bữa nữa, bà có cái này để dành cho con."],
      remind: ["Bà Tư: Mai ghé bà nghen."],
      done: ["Bà Tư: Đây, trang ông gửi bà. Bà giữ dưới đáy hộp trà mấy chục năm, chưa dám đọc."],
    },
  },
  {
    code: "SO5", npc: "ong_nam", name: "Cá Chạch Vàng buổi sớm", minAffinity: 30,
    objectives: [{ event: "fish_catch", target: 1, filter: "fish_chach_vang" }],
    reward: { xu: 80, mood: 15 },
    dialog: {
      open: ["Ông Năm: Ông Hai nói ai câu đủ ba con cá quý của hồ này thì mới được trang của ông. Koi cháu có rồi, còn hai con. Chạch Vàng lên lúc sáng sớm, năm tới chín giờ."],
      remind: ["Ông Năm: Dậy sớm mới có Chạch Vàng."],
      done: ["Ông Năm: Vàng óng như hồi đó. Còn một con nữa thôi."],
    },
  },
  {
    code: "SO6", npc: "ong_nam", name: "Cá Tra Khổng Lồ", minAffinity: 40,
    objectives: [{ event: "fish_catch", target: 1, filter: "fish_tra_khong_lo" }],
    reward: { xu: 120, mood: 20 },
    dialog: {
      open: ["Ông Năm: Con tra lớn chỉ lên lúc khuya, chín giờ tối tới nửa đêm. Ông với ông Hai thức trắng mấy đêm mà chưa kéo được."],
      remind: ["Ông Năm: Khuya mới có tra. Mang áo ấm."],
      done: ["Ông Năm: Trời đất… Con tra này ông Hai mà thấy chắc nhảy cẫng lên."],
    },
  },
  {
    code: "SO7", npc: "ong_nam", name: "Trang sổ của ông", minAffinity: 50,
    objectives: [], deliver: [{ itemCode: "dish_sour_fish_soup", quantity: 1 }],
    reward: { xu: 150, mood: 20, items: [page(2, "Bến Sen")] },
    dialog: {
      open: ["Ông Năm: Nấu cho ông bát canh chua nữa đi, ăn xong ông đưa."],
      remind: ["Ông Năm: Canh chua cá đó cháu."],
      done: ["Ông Năm: Đây. Ông đọc trộm rồi, đừng giận. Đọc xong ông khóc cả đêm."],
    },
  },
  {
    code: "SB5", npc: "chu_bay", name: "Chở cô đi chợ", minAffinity: 30, requires: "SO4",
    objectives: [], deliver: [{ itemCode: "crop_sunflower", quantity: 5 }],
    reward: { xu: 80, mood: 15 },
    dialog: {
      open: ["Chú Bảy: Cô nhà chú thích hướng dương lắm. Cháu mang năm bông, chú ra thăm cô."],
      remind: ["Chú Bảy: Năm bông hướng dương nghen cháu."],
      done: ["Chú Bảy: Cô mà thấy chắc cười tít mắt. Cảm ơn cháu."],
    },
  },
  {
    code: "SB6", npc: "chu_bay", name: "Phố cũ", minAffinity: 40, requires: "SO4",
    objectives: [{ event: "npc_talk", target: 3, distinct: true }],
    reward: { xu: 120, mood: 20 },
    dialog: {
      open: ["Chú Bảy: Hồi đó chú chở cô đi khắp phố, ghé ai cũng được mời nước. Cháu đi chào mấy người trong phố giùm chú."],
      remind: ["Chú Bảy: Ghé chào thêm vài người nữa nghen."],
      done: ["Chú Bảy: Phố vẫn còn người tốt. Cô mà biết chắc yên lòng."],
    },
  },
  {
    code: "SB7", npc: "chu_bay", name: "Trang sổ của chú", minAffinity: 50, requires: "SO4",
    objectives: [{ event: "npc_talk", target: 2, filter: "chu_bay" }],
    reward: { xu: 150, mood: 20, items: [page(3, "Chiếc xe Phượng Hoàng")] },
    dialog: {
      open: ["Chú Bảy: Ghé chú thêm hai bữa, chú tìm cái này cho cháu."],
      remind: ["Chú Bảy: Chú đang lục, mai ghé nghen."],
      done: ["Chú Bảy: Trang này ông Hai đưa cô giữ. Cô đi rồi, chú kẹp trong yên xe Phượng Hoàng."],
    },
  },
  {
    code: "SM5", npc: "co_mai", name: "Khế cho cả xóm", minAffinity: 30, requires: "SO4",
    objectives: [{ event: "tree_harvest", target: 3 }],
    reward: { xu: 80, mood: 15 },
    dialog: {
      open: ["Cô Mai: Hồi cô còn bé, ngày nào ông Hai cũng dúi cho cô trái khế. Cô giữ trang này để trả ơn đó. Cháu hái cây ba lần cho cô xem nào."],
      remind: ["Cô Mai: Cây nào chín thì hái nhé cháu."],
      done: ["Cô Mai: Cây sai trái thế này, ông mà thấy chắc vui lắm."],
    },
  },
  {
    code: "SM6", npc: "co_mai", name: "Mâm quả", minAffinity: 40, requires: "SO4",
    objectives: [], deliver: [{ itemCode: "crop_apple", quantity: 3 }, { itemCode: "crop_orange", quantity: 3 }],
    reward: { xu: 120, mood: 20 },
    dialog: {
      open: ["Cô Mai: Cô muốn bày mâm quả thắp hương cho ông. Ba quả táo, ba quả cam nhé cháu."],
      remind: ["Cô Mai: Táo với cam, mỗi thứ ba quả."],
      done: ["Cô Mai: Mâm quả đẹp quá. Ông thấy chắc ấm lòng."],
    },
  },
  {
    code: "SM7", npc: "co_mai", name: "Trang sổ của cô", minAffinity: 50, requires: "SO4",
    objectives: [{ event: "gift_send", target: 2 }],
    reward: { xu: 150, mood: 20, items: [page(4, "Cây khế")] },
    dialog: {
      open: ["Cô Mai: Ông dặn: đưa cho đứa nào biết cho đi. Cháu tặng quà bạn bè hai lần cho cô xem."],
      remind: ["Cô Mai: Có gì ngon thì chia cho bạn nhé."],
      done: ["Cô Mai: Ông dặn: đưa cho đứa nào biết cho đi. Cháu là đứa đó."],
    },
  },
];
