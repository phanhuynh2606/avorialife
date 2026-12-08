import type { ShipperIncidentCode } from "./shipper-incidents";

// Chữ có {level}/{fee}: client thay bằng số trong config shipper (unlockLevel, registrationFeeXu), không ghi cứng
export interface ShipperDialogueLine {
  speaker: string;
  text: string;
}

export const SHIPPER_INVITE_LETTER: { title: string; body: string } = {
  title: "Cô Hòa gửi cháu một lời mời",
  body: "Cháu ơi, lên cấp {level}, cháu ghé Trung tâm sát hạch thi bằng A1, rồi mang bằng về Văn phòng Phường gặp anh Quân để nâng lên Hạng Máy. Có Hạng Máy, cháu sẽ chạy thêm được chuyến chở khách của Crab nhé!\n\nCô Hòa, Nhà Văn Hóa",
};

export const SHIPPER_APPRENTICE_TITLE = { code: "shipper_apprentice", name: "Shipper Tập sự" } as const;
export const SHIPPER_ORANGE_BOX = { code: "crab_box_orange", name: "Thùng hàng cam Crab" } as const;

export const SHIPPER_MISSION_CONTENT = [
  { name: "Chuyến rau đầu tiên", hint: "Chở bao rau Chú Sáu đưa đến quán Trà Đá Bà Tư." },
  { name: "Giao món cho Dì Út", hint: "Lấy món ở quán Dì Út rồi giao cho Bà Tư." },
  { name: "Ba chuyến chạy êm", hint: "Giao ba đơn nhiệm vụ liên tiếp, mỗi đơn đạt từ 4 sao." },
  { name: "Ca làm có lãi", hint: "Kết ca sau khi có thu nhập. Nếu ca còn trống, hãy nhận một đơn tập sự." },
  { name: "Chở Ông Năm đi câu", hint: "Dùng xe Hạng Máy đón Ông Năm ở Văn phòng Phường và chở tới Khu Câu Cá." },
] as const;

export const SHIPPER_REGISTER_DIALOGUE: ShipperDialogueLine[] = [
  {
    speaker: "Anh Quân",
    text: "Chào em! Em ghé đăng ký giao hàng cho Crab phải không?",
  },
  { speaker: "Anh Quân", text: "Em cần đạt cấp {level} và có xe để chạy đơn nhé." },
  {
    speaker: "Anh Quân",
    text: "Nếu chưa có xe, em ghé Cửa Hàng Xe gặp chú Bảy nhé.",
  },
  {
    speaker: "Anh Quân",
    text: "Em đọc rồi ký ba cam kết này nhé. Phí làm thẻ là {fee} Xu.",
  },
  {
    speaker: "Anh Quân",
    text: "Anh đóng dấu xong là em có Thẻ Shipper Tập sự.",
  },
  { speaker: "Anh Quân", text: "Có thẻ rồi, em ghé chú Bảy nhận đồ nghề nhé!" },
];

export const SHIPPER_PLEDGES: string[] = [
  "Em giao đúng hàng.",
  "Em lịch sự với khách.",
  "Em chạy xe an toàn.",
];

export const SHIPPER_GEAR_DIALOGUE: ShipperDialogueLine[] = [
  {
    speaker: "Chú Bảy",
    text: "Đây, chú gửi cháu áo Crab, mũ bảo hiểm với thùng hàng sau xe.",
  },
  {
    speaker: "Chú Bảy",
    text: "Bộ đầu tiên chú tặng cháu. Bật ca là cháu tự mặc đồ nghề nhé.",
  },
  {
    speaker: "Chú Bảy",
    text: "Tới chỗ giao, cháu dừng hẳn xe rồi mới đưa hàng.",
  },
  {
    speaker: "Chú Bảy",
    text: "Gặp mưa thì tấp vào chỗ an toàn, phủ bạt kín thùng nhé.",
  },
  {
    speaker: "Chú Bảy",
    text: "Giao đúng giờ, chạy êm và an toàn thì khách chấm sao cao, dễ có tiền boa hơn, cháu ạ.",
  },
];

export const SHIPPER_TUTORIAL_STEPS: {
  code: "mount" | "drive" | "park" | "app";
  title: string;
  hint: string;
}[] = [
  {
    code: "mount",
    title: "Lên xe",
    hint: "Đứng cạnh xe rồi nhấn E hoặc chạm nút Lên xe.",
  },
  {
    code: "drive",
    title: "Chạy tới cọc tiêu",
    hint: "Chạy theo vạch chỉ đường tới cọc tiêu cách khoảng 80 m.",
  },
  {
    code: "park",
    title: "Dừng trong ô đỗ",
    hint: "Giảm tốc khi vào vòng tròn rồi dừng {seconds} giây để vòng tròn đầy.",
  },
  {
    code: "app",
    title: "Mở Crab",
    hint: "Mở app Crab có hình con cua rồi bật “Đang nhận đơn”.",
  },
];

export const SHIPPER_RANK_UP_DIALOGUE: {
  MOTO: ShipperDialogueLine[];
  CAR: ShipperDialogueLine[];
} = {
  MOTO: [
    {
      speaker: "Anh Quân",
      text: "Chúc mừng em thi đậu bằng A1! Anh làm hồ sơ lên Hạng Máy nhé.",
    },
    {
      speaker: "Anh Quân",
      text: "Em đóng một khoản phí nhỏ để nâng hạng nhé.",
    },
    {
      speaker: "Anh Quân",
      text: "Hạng Máy nhận thêm chuyến chở khách. Nhớ đưa mũ và nhắc khách cài quai nhé.",
    },
  ],
  CAR: [
    {
      speaker: "Anh Quân",
      text: "Có bằng B rồi, em đóng phí nâng hạng để anh cập nhật hồ sơ lên Hạng Ô tô nhé.",
    },
    {
      speaker: "Anh Quân",
      text: "Giờ em nhận được đơn hàng cồng kềnh và chuyến chở nhóm khách có hành lý.",
    },
    {
      speaker: "Anh Quân",
      text: "Nhắc mọi người thắt dây an toàn rồi mình hãy lăn bánh nhé.",
    },
  ],
};

export const SHIPPER_INCIDENT_TEXT: Record<
  ShipperIncidentCode,
  {
    title: string;
    prompt: string[];
    accept: string;
    refuse: string | null;
    afterAccept: string;
    afterRefuse: string | null;
  }
> = {
  EXTRA_STOP: {
    title: "Khách nhờ ghé thêm",
    prompt: [
      "Em ghé giúp chị hàng bánh mì đầu ngõ mua thêm một ổ được không?",
      "Tiện đường, em ghé Tiệm Tiện Lợi lấy hộ anh một túi đồ nhé?",
      "Cháu tạt qua hàng bánh ở góc phố giúp bác được không?",
    ],
    accept: "Ghé thêm",
    refuse: "Giữ đơn cũ",
    afterAccept: "Cảm ơn em, chị gửi thêm tiền chặng ghé nhé!",
    afterRefuse: "Tiếc quá, vậy em cứ giao theo đơn ban đầu nhé.",
  },
  BULKY: {
    title: "Hàng to hơn dự kiến",
    prompt: [
      "Kiện này to hơn cô báo lúc nãy. Cháu xem xe có chở an toàn được không nhé?",
      "Cái thùng hơi quá khổ so với đơn. Xe em có chỗ buộc chắc không?",
      "Bác gói xong mới thấy kiện hàng to hơn dự tính. Cháu xem có chở được không nhé?",
    ],
    accept: "Nhận kiện hàng",
    refuse: "Nhờ quán đổi người",
    afterAccept: "Cháu cứ đi chậm cho chắc. Bác gửi thêm ít Xu nhé.",
    afterRefuse:
      "Để bác gọi người có xe phù hợp. Cháu hủy đơn này không bị phạt đâu.",
  },
  LATE_CUSTOMER: {
    title: "Khách ra trễ",
    prompt: [
      "Chị đang xuống cầu thang, em đợi chị một lát nhé!",
      "Bác đang tìm chìa khóa. Cháu chờ bác ở cổng một chút nhé.",
      "Anh đang ở trên gác. Em đợi anh xuống lấy hàng nhé!",
    ],
    accept: "Chờ khách",
    refuse: null,
    afterAccept: "Cảm ơn em đã đợi, chị xuống ngay đây!",
    afterRefuse: null,
  },
  SLOW_KITCHEN: {
    title: "Quán làm chưa xong",
    prompt: [
      "Dì đang rán nốt mẻ bánh. Cháu đợi dì một lát được không?",
      "Đơn của cháu còn thiếu một món. Quán đang làm nốt đây.",
      "Bếp hơi đông, món này cần thêm chút thời gian. Cháu chờ được không?",
    ],
    accept: "Chờ món",
    refuse: "Hủy đơn",
    afterAccept:
      "Dì xin thêm giờ giao cho cháu, rồi gửi cháu ít Xu công chờ nhé.",
    afterRefuse:
      "Cháu cứ hủy đơn nhé. Quán làm chậm nên cháu không bị phạt đâu.",
  },
  CHANGE_DROPOFF: {
    title: "Khách đổi chỗ giao",
    prompt: [
      "Chị sang Nhà Văn Hóa rồi. Em chuyển đơn sang đây được không?",
      "Bác đang ở quán trà đá đầu phố. Cháu giao qua đây giúp bác nhé?",
      "Anh vừa sang cổng bên kia. Em giao ở điểm mới giúp anh được không?",
    ],
    accept: "Giao chỗ mới",
    refuse: "Giao chỗ cũ",
    afterAccept: "Cảm ơn em! Cước tính theo đường tới chỗ mới nhé.",
    afterRefuse: "Ừ, em cứ giao ở chỗ cũ. Chị tự ra lấy nhé.",
  },
  RAIN_COVER: {
    title: "Mưa rồi, che hàng nhé",
    prompt: [
      "Mưa rơi rồi, em tấp vào chỗ an toàn phủ bạt thùng hộ chị nhé?",
      "Cháu che giúp bác kiện hàng với, giấy gặp mưa dễ mềm lắm.",
      "Mưa mau hạt rồi. Em dừng xe che thùng một lát nhé?",
    ],
    accept: "Dừng che thùng",
    refuse: "Đi tiếp",
    afterAccept:
      "May có em che thùng, đồ vẫn khô. Chị gửi thêm chút tiền boa nhé!",
    afterRefuse: "Gói hàng bị ẩm mất một góc rồi em ạ.",
  },
  NO_SHOW: {
    title: "Khách vắng mặt",
    prompt: [
      "Chưa thấy khách ra, em chờ một lát rồi gọi hai lần nhé.",
      "Khách chưa nghe máy. Em đợi rồi thử gọi đủ hai lần giúp chị nhé.",
      "Cổng vẫn đóng. Cháu đợi rồi gọi khách hai lần trước khi mang hàng về nhé.",
    ],
    accept: "Chờ và gọi khách",
    refuse: null,
    afterAccept:
      "Khách vẫn vắng, em mang hàng về quán nhé. Crab gửi em nửa cước chuyến này.",
    afterRefuse: null,
  },
  CARSICK: {
    title: "Khách bị say xe",
    prompt: [
      "Chị hơi say xe. Em tìm chỗ an toàn cho chị nghỉ một lát nhé?",
      "Bác thấy nôn nao quá. Cháu tấp vào chỗ đỗ cho bác thở một chút được không?",
      "Cho anh dừng nghỉ một chốc nhé, anh hơi chóng mặt.",
    ],
    accept: "Dừng nghỉ",
    refuse: "Đi tiếp",
    afterAccept: "Chị đỡ rồi, mình đi tiếp nhé. Cảm ơn em đã để ý!",
    afterRefuse: "Chị vẫn còn nôn nao. Em đi nhẹ chân ga giúp chị với.",
  },
};

export type ShipperReviewKey =
  | "perfect"
  | "early"
  | "smooth"
  | "late"
  | "crash"
  | "sidewalk"
  | "rough"
  | "speeding"
  | "forgot_helmet"
  | "wrong_code"
  | "incident_declined"
  | "rain_wet";

export const SHIPPER_REVIEW_LINES: Record<ShipperReviewKey, string[]> = {
  perfect: [
    "Đúng hẹn mà còn chu đáo, chị cảm ơn em nhé!",
    "Chuyến này êm ru, tới nơi vừa đúng giờ!",
    "Em tới đúng giờ, nói năng nhẹ nhàng, bác quý lắm.",
  ],
  early: [
    "Em tới sớm hơn giờ hẹn, chị vừa kịp giờ ăn trưa!",
    "Bác còn chưa kịp pha trà mà cháu đã tới rồi!",
    "Cảm ơn em tới sớm, anh kịp xong việc trước giờ hẹn.",
  ],
  smooth: [
    "Đoạn {street} đông thế mà em chạy êm ghê.",
    "Em vào cua nhẹ nhàng, ngồi sau dễ chịu lắm.",
    "Cháu chạy đều tay, bác ngồi sau thấy yên tâm.",
  ],
  late: [
    "Hôm nay em tới muộn một chút, chị chờ ngoài cổng cũng lâu.",
    "Chuyến này trễ hẹn rồi em ơi.",
    "Bác đợi quá giờ hẹn mới thấy cháu tới.",
  ],
  crash: [
    "Cú va ở đoạn {street} làm chị giật mình.",
    "Vừa nãy va phải vật cản, bác hơi lo đấy cháu ạ.",
    "Cú va lúc nãy làm anh thót tim.",
  ],
  sidewalk: [
    "Đoạn {street} có người đi bộ, thấy em leo vỉa hè chị lo quá.",
    "Lần sau cháu đi dưới lòng đường nhé, trên hè có người đi bộ.",
    "Lúc em đưa xe lên vỉa hè, anh sợ vướng người qua lại.",
  ],
  rough: [
    "Đoạn {street} hơi xóc em ơi.",
    "Em phanh gấp một cái, chị giật cả mình.",
    "Cháu lên ga rồi giảm đột ngột, bác ngồi sau hơi mệt.",
  ],
  speeding: [
    "Qua khu phố đông, em chạy chậm lại giúp chị nhé.",
    "Vừa rồi cháu chạy nhanh quá, bác hơi lo.",
    "Lần sau qua khu phố, em giảm tốc một chút nhé.",
  ],
  forgot_helmet: [
    "Lúc đón chị, em quên đưa mũ bảo hiểm rồi.",
    "Bác lên xe mà chưa có mũ. Lần sau đưa bác trước nhé.",
    "Anh chưa kịp đội mũ mà em đã chạy rồi.",
  ],
  wrong_code: [
    "Mã em nhập chưa khớp với mã nhận hàng của chị.",
    "Cháu đọc lại mã giúp bác nhé, lúc nãy bị nhầm một số.",
    "Anh phải lấy mã ra đối chiếu lại vì mã giao bị nhập sai.",
  ],
  incident_declined: [
    "Tiếc là chuyến này bạn chưa giúp được khi tôi nhờ.",
    "Lần sau mình thử tìm cách giúp nhau nhé.",
    "Cảm ơn bạn đã giao. Lúc nãy tôi vẫn cần bạn giúp thêm một chút.",
  ],
  rain_wet: [
    "Gói hàng ướt một góc rồi em ạ.",
    "Bác nhận được hàng rồi, lớp giấy ngoài bị ẩm mất một đoạn.",
    "Nước mưa thấm vào túi. Lần sau em che thùng kín giúp chị nhé.",
  ],
};

export interface LicenseQuestion {
  id: string;
  text: string;
  options: string[];
  answer: number;
  critical: boolean;
  classes: ("A1" | "B")[];
}

// Câu hỏi trong game dựa trên Luật 36/2024/QH15 theo văn bản hợp nhất 55/VBHN-VPQH.
export const LICENSE_QUESTIONS: LicenseQuestion[] = [
  {
    id: "alcohol",
    text: "Nếu hơi thở vẫn còn nồng độ cồn sau khi uống bia, em có được lái xe không?",
    options: [
      "Được nếu chỉ đi gần.",
      "Không được lái xe.",
      "Được nếu đã ăn no.",
    ],
    answer: 1,
    critical: true,
    classes: ["A1", "B"],
  },
  {
    id: "red-light",
    text: "Đèn đỏ, em chưa tới vạch dừng và không có hiệu lệnh cho đi. Em làm gì?",
    options: [
      "Đi tiếp nếu đường vắng.",
      "Đi chậm qua ngã tư.",
      "Dừng trước vạch.",
    ],
    answer: 2,
    critical: true,
    classes: ["A1", "B"],
  },
  {
    id: "priority-vehicle",
    text: "Xe cứu thương đang phát tín hiệu ưu tiên phía sau. Em làm gì?",
    options: [
      "Giảm tốc, nép phải hoặc dừng để nhường.",
      "Tăng tốc để đi trước.",
      "Giữ nguyên tốc độ và vị trí.",
    ],
    answer: 0,
    critical: true,
    classes: ["A1", "B"],
  },
  {
    id: "phone-while-driving",
    text: "Xe em đang chạy, điện thoại có tin nhắn. Em xử lý thế nào?",
    options: [
      "Cầm điện thoại đọc thật nhanh.",
      "Chỉ đọc khi xe chạy chậm.",
      "Chờ tới khi dừng xe ở chỗ an toàn.",
    ],
    answer: 2,
    critical: true,
    classes: ["A1", "B"],
  },
  {
    id: "expressway-wrong-way",
    text: "Em lái ô tô qua mất lối ra cao tốc. Em làm gì?",
    options: [
      "Quay đầu đi ngược chiều về lối vừa qua.",
      "Đi tiếp tới lối ra kế tiếp.",
      "Lùi xe trên làn dừng khẩn cấp.",
    ],
    answer: 1,
    critical: true,
    classes: ["B"],
  },
  {
    id: "rail-crossing",
    text: "Đèn đỏ ở đường ngang đang nhấp nháy dù rào chắn chưa hạ. Em làm gì?",
    options: [
      "Dừng bên phải chiều đi, trước vạch.",
      "Đi nếu chưa thấy tàu.",
      "Đi qua trước khi rào chắn hạ.",
    ],
    answer: 0,
    critical: true,
    classes: ["A1", "B"],
  },
  {
    id: "blind-curve",
    text: "Đường mỗi chiều có một làn. Đến khúc cua khuất tầm nhìn, em có được vượt xe không?",
    options: [
      "Được nếu bấm còi trước.",
      "Không được vượt.",
      "Được nếu xe trước đi chậm.",
    ],
    answer: 1,
    critical: true,
    classes: ["A1", "B"],
  },
  {
    id: "motorbike-sidewalk",
    text: "Đường đang tắc. Em có được lái mô tô lên phần hè dành cho người đi bộ để đi tiếp không?",
    options: [
      "Được nếu đang giao hàng.",
      "Được nếu đi thật chậm.",
      "Không được đi lên.",
    ],
    answer: 2,
    critical: true,
    classes: ["A1"],
  },
  {
    id: "yellow-light",
    text: "Đèn vàng sáng liên tục. Xe em còn ở trước vạch dừng. Em làm gì?",
    options: [
      "Dừng trước vạch.",
      "Tăng tốc qua ngã tư.",
      "Đi tiếp nếu không có xe bên cạnh.",
    ],
    answer: 0,
    critical: false,
    classes: ["A1", "B"],
  },
  {
    id: "flashing-yellow",
    text: "Đèn vàng nhấp nháy, ngã tư không có người điều khiển giao thông. Em đi thế nào?",
    options: [
      "Đi như khi đèn xanh.",
      "Quan sát, giảm tốc và dừng nhường đường nếu cần.",
      "Luôn đợi đèn chuyển xanh.",
    ],
    answer: 1,
    critical: false,
    classes: ["A1", "B"],
  },
  {
    id: "traffic-officer",
    text: "Đèn xanh nhưng người điều khiển giao thông ra hiệu dừng xe em. Em làm gì?",
    options: [
      "Đi theo đèn xanh.",
      "Theo xe phía trước nếu xe đó đi.",
      "Dừng theo hiệu lệnh.",
    ],
    answer: 2,
    critical: false,
    classes: ["A1", "B"],
  },
  {
    id: "temporary-sign",
    text: "Cùng một chỗ, biển tạm thời và biển cố định có ý nghĩa khác nhau. Em theo biển nào?",
    options: ["Biển tạm thời.", "Biển cố định.", "Biển nào ở gần xe hơn."],
    answer: 0,
    critical: false,
    classes: ["A1", "B"],
  },
  {
    id: "lane-change",
    text: "Khi cần chuyển làn trên đường có vạch chia làn cùng chiều, em làm gì?",
    options: [
      "Chuyển liền hai làn nếu thấy trống.",
      "Báo hiệu trước, chuyển sang làn liền kề ở nơi cho phép khi an toàn.",
      "Chuyển làn xong rồi mới báo hiệu.",
    ],
    answer: 1,
    critical: false,
    classes: ["A1", "B"],
  },
  {
    id: "following-distance",
    text: "Khi chạy cùng làn với xe phía trước, em phải giữ khoảng cách thế nào?",
    options: [
      "Càng sát càng dễ theo xe.",
      "Chỉ cần cách một thân xe.",
      "Tuân thủ khoảng cách an toàn tối thiểu theo quy định.",
    ],
    answer: 2,
    critical: false,
    classes: ["A1", "B"],
  },
  {
    id: "roundabout",
    text: "Ở ngã giao có báo hiệu vòng xuyến, em nhường xe từ hướng nào?",
    options: ["Từ bên trái.", "Từ bên phải.", "Hướng nào có xe bấm còi."],
    answer: 0,
    critical: false,
    classes: ["A1", "B"],
  },
  {
    id: "main-road",
    text: "Em đi từ đường nhánh ra đường chính. Em nhường xe nào?",
    options: [
      "Chỉ xe trên đường chính từ bên trái.",
      "Xe trên đường chính tới từ bất kỳ hướng nào.",
      "Chỉ xe trên đường chính từ bên phải.",
    ],
    answer: 1,
    critical: false,
    classes: ["A1", "B"],
  },
  {
    id: "crosswalk-parking",
    text: "Em có được dừng xe ngay trên vạch dành cho người đi bộ qua đường để giao hàng không?",
    options: [
      "Được nếu vẫn ngồi trên xe.",
      "Được nếu bật đèn khẩn cấp.",
      "Không được dừng ở đó.",
    ],
    answer: 2,
    critical: false,
    classes: ["A1", "B"],
  },
  {
    id: "tunnel-light",
    text: "Khi lái mô tô hoặc ô tô qua hầm đường bộ, em phải bật đèn nào?",
    options: ["Đèn chiếu gần.", "Đèn chiếu xa.", "Chỉ đèn báo rẽ."],
    answer: 0,
    critical: false,
    classes: ["A1", "B"],
  },
  {
    id: "motorbike-helmet",
    text: "Ai phải đội mũ bảo hiểm đạt chuẩn và cài quai đúng cách khi đi mô tô hai bánh?",
    options: [
      "Chỉ người lái.",
      "Cả người lái và người ngồi sau.",
      "Chỉ người ngồi sau.",
    ],
    answer: 1,
    critical: false,
    classes: ["A1"],
  },
  {
    id: "motorbike-passengers",
    text: "Thông thường, lái xe mô tô hai bánh được chở tối đa mấy người, ngoài người lái?",
    options: ["Hai người.", "Ba người.", "Một người."],
    answer: 2,
    critical: false,
    classes: ["A1"],
  },
  {
    id: "motorbike-expressway",
    text: "Người đi giao hàng bằng mô tô hai bánh có được chạy trên cao tốc không?",
    options: ["Không được.", "Được nếu chạy sát lề.", "Được nếu có bằng A1."],
    answer: 0,
    critical: false,
    classes: ["A1"],
  },
  {
    id: "car-seat-belt",
    text: "Ô tô đang tham gia giao thông. Ai phải thắt dây an toàn ở chỗ ngồi có dây?",
    options: [
      "Chỉ người lái.",
      "Người lái và mọi người ngồi ở chỗ có dây.",
      "Chỉ người ngồi hàng ghế trước.",
    ],
    answer: 1,
    critical: false,
    classes: ["B"],
  },
  {
    id: "car-door",
    text: "Ô tô đã dừng sát lề. Trước khi mở cửa, em phải làm gì?",
    options: [
      "Mở cửa ngay nếu đã bật đèn khẩn cấp.",
      "Chỉ nhìn phía trước.",
      "Quan sát trước, sau và bên mở cửa, thấy an toàn mới mở.",
    ],
    answer: 2,
    critical: false,
    classes: ["B"],
  },
  {
    id: "car-expressway-merge",
    text: "Em lái ô tô tới làn tăng tốc để nhập vào cao tốc. Em làm gì?",
    options: [
      "Báo hiệu, dùng làn tăng tốc, nhường xe trên cao tốc rồi nhập làn khi an toàn.",
      "Nhập làn ngay vì xe trên cao tốc phải nhường.",
      "Đi vào làn dừng khẩn cấp để nhập làn.",
    ],
    answer: 0,
    critical: true,
    classes: ["B"],
  },
];
