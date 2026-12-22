import { SHOP_SITES } from "./hanoi-world";
import { FISHING_CONFIG } from "./fishing";
import { JOBS_CONFIG, jobAt } from "./jobs";
import {
  JOB_CENTER, FUEL_STATIONS,
  NPCS,
  POI_SERVICE,
  type PoiDef,
  type PoiService,
} from "./world";

/** Nhãn tiếng Việt của dịch vụ điểm phố, dùng chung cho gợi ý phím E và thẻ địa điểm. */
export const POI_SERVICE_LABEL: Record<PoiService, string> = {
  [POI_SERVICE.SEED_SHOP]: "Mua hạt giống",
  [POI_SERVICE.BUY_PRODUCE]: "Bán nông sản",
  [POI_SERVICE.MARKET]: "Chợ Trời",
  [POI_SERVICE.VET]: "Khám & nhận nuôi",
  [POI_SERVICE.MINIGAME]: "Sảnh trò chơi",
  [POI_SERVICE.MEALS]: "Ăn uống",
  [POI_SERVICE.REST_TEA]: "Nghỉ trà đá",
  [POI_SERVICE.REST_BENCH]: "Nghỉ ghế đá",
  [POI_SERVICE.QUEST_GIVER]: "Nhận nhiệm vụ",
  [POI_SERVICE.VEHICLE_SHOP]: "Xem cửa hàng xe",
  [POI_SERVICE.FUEL]: "Đổ xăng, sạc pin",
  [POI_SERVICE.FISHING]: "Câu cá",
  [POI_SERVICE.SALON]: "Gội đầu",
  [POI_SERVICE.TAILOR]: "May đồ",
  [POI_SERVICE.TICKET_SHOP]: "Đổi quà bằng vé",
  [POI_SERVICE.LICENSE_EXAM]: "Thi bằng lái",
  [POI_SERVICE.PLAYER_SHOP]: "Xem quán và nhận ca",
  [POI_SERVICE.JOB_CENTER]: "Xem bảng nghề",
  [POI_SERVICE.WARD_OFFICE]: "Xem bảng phường",
};

interface PoiGuideNote {
  /** Mẹo chơi, không ghi con số để khỏi lệch với config. */
  tip?: string;
  /** Ghi chú văn hoá về địa điểm và phố xung quanh. */
  culture: string;
}

const XANG: PoiGuideNote = {
  tip: "Đổ xăng trước khi chạy xa; bình sắp cạn thì đồng hồ xe trên màn hình nháy báo.",
  culture: "Cây xăng trong phố thường hẹp, nép sau mặt tiền nhà, xe vào ra bằng một tốc độ chậm rất bản lĩnh.",
};
const SAC: PoiGuideNote = {
  tip: "Xe điện sạc chậm hơn đổ xăng; đang vội thì trả Xu để sạc nhanh.",
  culture: "Trạm sạc xe điện là nét mới của phố cũ: người chờ sạc đứng chuyện trò với nhau như chờ một bát phở.",
};

/** Thẻ Local Guide của từng điểm trên Bản đồ. Giờ mở lấy từ lịch NPC, dịch vụ lấy từ `PoiDef.services`. */
export const CITY_GUIDE: Readonly<Record<string, PoiGuideNote>> = {
  ...Object.fromEntries(SHOP_SITES.map(({code}) => [code, {
    tip: "Tới Trung tâm Giới thiệu Việc làm để đăng ký thuê hoặc tìm quán tuyển người.",
    culture: "Nhà phố cổ thường có mặt tiền hẹp, phía trước bày hàng và phía trong là nơi sinh hoạt.",
  }])),
  cong_xom_vuon: {
    tip: "Bước qua cổng để ra phố; bấm Về vườn ở góc bản đồ nhỏ để quay lại.",
    culture: "Cổng làng là nơi vườn nhà gặp phố: mỗi cổng mở ra một góc Hà Nội khác nhau.",
  },
  tram_thu_mua: {
    tip: "Mang nông sản thu hoạch được trong túi đến quầy Thu mua cạnh cổng để đổi lấy Xu.",
    culture: "Người mua đồ từng gánh hàng đi từ tờ mờ sáng; ở phố, công việc cũng bắt đầu từ những sạp nhỏ cạnh cổng.",
  },
  tiem_tien_loi: {
    tip: "Ăn ngay tại quầy để hồi Thể lực, mỗi ngày chỉ ăn được vài bữa.",
    culture: "Tiệm tạp hoá mở tận đêm là nét quen của phố Hà Nội: đèn sáng thâu đêm, thứ gì nhỏ nhẹ cũng mua được.",
  },
  tra_da_ba_tu: {
    tip: "Ngồi nghỉ ở đây hồi Thể lực gấp đôi; Bà Tư cũng giao việc vặt cho người ghé quán.",
    culture: "Trà đá vỉa hè là đồ uống quốc dân của Hà Nội: cốc trà vàng, ghế nhựa thấp, ngồi cả buổi cũng chẳng ai đuổi.",
  },
  tiem_hat_giong: {
    tip: "Mua hạt giống ở sạp cạnh cổng rồi về vườn gieo xuống ô đất.",
    culture: "Hạt giống, cây giống thường bán ở những sạp nhỏ ven chợ; người mua chọn kỹ từng giống để mang về gieo.",
  },
  cho_troi: {
    tip: "Mua bán trong Chợ Trời với Bác Ba; chợ chỉ mở khi bạn đủ cấp.",
    culture: "Chợ trời họp phiên ở vỉa hè, ngã tư phố cổ: hàng bày xuống đất, tiếng mặc cả rôm rả từ sáng sớm.",
  },
  thu_y: {
    tip: "Mang vật nuôi đến để khám bệnh và nhận nuôi thêm bạn mới.",
    culture: "Người Hà Nội quý vật nuôi như một thành viên trong nhà, phố cũng có nơi chăm sóc chúng tử tế.",
  },
  nha_van_hoa: {
    tip: "Ghé trong giờ Cô Hòa trực để gặp; ca Phát báo cũng nhận ở đây.",
    culture: "Nhà văn hoá là sân chơi chung của phường: lớp học, câu lạc bộ, hội họp đều họp tại đây.",
  },
  quang_truong: {
    tip: "Chiều muộn ra quảng trường tìm Cô Hòa; quanh đây có ca Dọn rác.",
    culture: "Buổi chiều xuống, quảng trường là chỗ hẹn của người phố: đánh cờ, dạo bước, ngắm hồ.",
  },
  trung_tam_sat_hach: {
    tip: "Học luật và thi bằng lái trước khi mua xe máy, ô tô.",
    culture: "Với người Hà Nội, tấm bằng lái là giấy thông hành quen thuộc: đi học, đi làm, chở cả nhà đều bằng xe hai bánh.",
  },
  tiem_may: {
    tip: "Đến tiệm để may đồ, đổi vẻ ngoài cho nhân vật.",
    culture: "Phố Hàng Gai nay nổi tiếng với lụa và những tiệm may đo áo dài cho người phố lẫn khách xa.",
  },
  cay_xang_1: XANG,
  cay_xang_2: XANG,
  cay_xang_3: XANG,
  tram_sac_1: SAC,
  tram_sac_2: SAC,
  tram_sac_3: SAC,
  tiem_xe_dap: {
    tip: "Chú Bảy bán xe đạp, xe điện và xe máy; phải đứng gần mới mua được.",
    culture: "Hà Nội từng được gọi là thủ đô xe đạp; tiếng chuông ring trên phố là âm thanh không lẫn vào đâu được.",
  },
  showroom_oto: {
    tip: "Bước vào showroom để xem và mua ô tô; cần bằng lái ô tô trước khi cầm lái.",
    culture: "Showroom kính sáng choáng là mặt tiền mới của phố; trước đó người Hà Nội mua xe ở những tiệm nhỏ ven đường.",
  },
  [JOB_CENTER]: {
    tip: "Gặp chị Thu để ứng tuyển Pha chế, Bán hàng hoặc Nhà hàng, rồi theo chỉ đường đến nơi làm ca thử.",
    culture: "Phố Hàng Trống gắn với dòng tranh dân gian in nét rồi tô màu bằng tay.",
  },
  van_phong_phuong: {
    tip: "Đăng ký nghề, nhận đơn phường và làm giấy tờ ở đây.",
    culture: "Phường là đơn vị hành chính nhỏ nhất; người dân quen gọi mọi việc giấy tờ nhà cửa là việc «ra phường».",
  },
  tiem_goi_dau: {
    tip: "Gội đầu để Sạch sẽ về đầy và Tâm trạng tốt hơn.",
    culture: "Gội đầu dưỡng sinh là dịch vụ quen thuộc của phố: nằm ngửa được massage đầu, dậy lên như người mới.",
  },
  khu_tro_choi: {
    tip: "Vào sảnh để chơi trò chơi, thắng Phiếu rồi đổi quà ở quầy.",
    culture: "Nơi đây gắn với cung thiếu nhi, ký ức cuối tuần của nhiều người Hà Nội.",
  },
  quan_an_vat: {
    tip: "Nhận ca Phụ quán ở đây: bấm đúng thứ tự nguyên liệu theo yêu cầu của khách.",
    culture: "Ăn vặt vỉa hè là một phần của phố Hà Nội: nem chua rán, sữa chua, bún chả, mỗi quán một món ruột.",
  },
  cong_vien: {
    tip: "Ngồi ghế đá nghỉ miễn phí; trong công viên vẫn chơi được trò chơi.",
    culture: "Công viên ven hồ là lá phổi của phố: sáng có người tập dưỡng sinh, chiều có người dạo bước, tối có gió hồ.",
  },
  khu_cau_ca: {
    tip: "Phải xuống xe và kết thúc chuyến đi rồi mới câu được; Ông Năm có mặt từ sáng sớm đến nửa đêm.",
    culture: "Câu cá bên hồ là thú vui tao nhã của người Hà Nội: một cần câu, một chiếc ghế nhựa và một buổi sáng lặng lẽ.",
  },
  [FISHING_CONFIG.eastPoi]: {
    tip: "Đứng trong chòi câu Bờ Đông để thả câu, cùng khu vực câu với Bến Sen.",
    culture: "Sàn câu chìa ra mặt hồ: nơi người ta đến chờ cá đớp mồi và chuyện đời nói mãi không hết.",
  },
  ben_tau: {
    tip: "Hiện chỉ có ca Dọn rác quanh bến.",
    culture: "Bến nước xưa là nơi thuyền bè cập để chở hàng, chở người; hồ giữa phố cũng từng có bến riêng của mình.",
  },
  vuon_hoa_ly_thai_to: {
    tip: "Đi bộ tới sân trước Nhà Bát Giác; vườn hoa chỉ để dạo, không có dịch vụ.",
    culture: "Vườn hoa trước Hồ Gươm có tượng vua Lý Thái Tổ, người dời đô về Thăng Long; Nhà Bát Giác nằm giữa vườn.",
  },
};

/** Ca trực tại một điểm theo lịch giờ VN; chỗ không có NPC trả về mảng rỗng. */
export function poiNpcHours(code: string) {
  return NPCS.flatMap((npc) =>
    npc.schedule.flatMap((shift) =>
      shift.poi === code
        ? [{ npc: npc.name, from: shift.from ?? 0, to: shift.to ?? 24 }]
        : [],
    ),
  );
}

export function formatHourRange({ from, to }: { from: number; to: number }) {
  return from === 0 && to === 24 ? "có mặt cả ngày" : `${from}:00–${to}:00`;
}

export interface PoiGuideCard {
  /** NPC có mặt ở `hour` không; chỗ không có NPC (mở cả ngày) trả về null. */
  present: boolean | null;
  hours: string;
  services: string[];
  tip?: string;
  culture: string;
}

export function poiGuideCard(poi: PoiDef, hour: number): PoiGuideCard {
  const shifts = poiNpcHours(poi.code);
  const fuel = FUEL_STATIONS[poi.code];
  const job = jobAt(poi.code);
  return {
    present: shifts.length
      ? shifts.some(({ from, to }) => hour >= from && hour < to)
      : null,
    hours: shifts.length
      ? shifts.map(({ npc, from, to }) => `${npc} ${formatHourRange({ from, to })}`).join(" · ")
      : "Mở cả ngày",
    services: [
      ...(poi.services ?? []).map((service) =>
        service === POI_SERVICE.FUEL && fuel
          ? fuel === "petrol" ? "Đổ xăng" : "Sạc pin"
          : POI_SERVICE_LABEL[service]),
      ...(job ? [`Làm thêm: ${JOBS_CONFIG[job].name}`] : []),
    ],
    tip: CITY_GUIDE[poi.code]?.tip,
    culture: CITY_GUIDE[poi.code]?.culture ?? "",
  };
}
