import { THE_HUC } from "./hanoi-bridge";
import { HANOI_PARK_LANDMARKS, NGOC_SON } from "./hanoi-landmark-layout";
import { THAP_BUT, TURTLE_TOWER } from "./hanoi-layout";
import {
  KEM_ENTRANCE,
  NAM_HUONG_VISITOR_ENTRY,
  VUA_LE_VISIT,
} from "./hanoi-planning";
import { HANOI_LAKE } from "./hanoi-walk";
import {
  CITY_MAP_POIS,
  LY_THAI_TO_PARK,
  toHanoiWorld,
  zoneAt,
} from "./hanoi-world";
import type { PoiDef, Point } from "./world";

export const HANOI_EXPLORER_TITLE = {
  code: "hanoi_explorer",
  name: "Nhà Thám Hiểm Hà Nội",
};

interface Discovery extends PoiDef {
  description: string;
}

// Dùng bán kính đến nơi của điểm dẫn đường, kể cả khi công trình nằm trên mặt hồ.
function stop(
  id: string,
  name: string,
  point: Point,
  description: string,
): Discovery {
  const at = toHanoiWorld(point);
  const zoneId = zoneAt(at);
  if (!zoneId) throw new Error(`Điểm khám phá ngoài bản đồ: ${id}`);
  return {
    code: `discovery_hanoi_${id}`,
    name,
    description,
    at,
    zoneId,
    minLevel: 1,
    radius: LY_THAI_TO_PARK.radius,
  };
}

const tower = HANOI_PARK_LANDMARKS.thap_hoa_phong;
const LAKE_STOPS: readonly Discovery[] = [
  stop(
    "turtle",
    TURTLE_TOWER.name,
    HANOI_LAKE,
    "Từ bờ Tây, nhìn ra gò đất nhỏ giữa hồ để ngắm Tháp Rùa. Bạn chỉ cần tới điểm ngắm trên bờ.",
  ),
  stop(
    "le",
    VUA_LE_VISIT.name,
    VUA_LE_VISIT,
    "Men theo lối nhỏ cạnh đình Nam Hương để đến chân tượng vua Lê bên bờ Tây.",
  ),
  stop(
    "bridge",
    "Cầu Thê Húc",
    THE_HUC.viewpoint,
    "Cây cầu đỏ nối bờ hồ với đảo Ngọc. Dừng chân ở đầu cầu phía phố để ngắm trọn nhịp cầu.",
  ),
  stop(
    "temple",
    NGOC_SON.name,
    { x: 156, y: -283 },
    "Đi bộ qua cầu Thê Húc đến cổng đảo Ngọc. Đền nằm sau cổng, giữa những tán cây trên đảo.",
  ),
  {
    ...LY_THAI_TO_PARK,
    code: "discovery_hanoi_pavilion",
    name: "Nhà Bát Giác",
    description:
      "Giữa vườn hoa Lý Thái Tổ có ngôi nhà tám cạnh. Đi tới khoảng sân trước bậc thềm để nhận dấu.",
  },
  stop(
    "hoa_phong",
    "Tháp Hòa Phong",
    { x: tower.x - 5, y: tower.y },
    "Tìm tòa tháp có bốn cửa vòm trên lối đi ven hồ. Điểm dừng nằm sát chân tháp, về phía mặt nước.",
  ),
];

// Mốc danh hiệu cũ chỉ tính bộ Hồ Gươm, không tăng theo các trang mới.
export const HANOI_EXPLORER_STOPS = LAKE_STOPS.map(({ code }) => code);

interface DiscoveryGroup {
  name: string;
  stops: readonly Discovery[];
}

// Điểm dừng nằm ở lối vào hoặc vỉa hè, tách khỏi tâm GLB có va chạm.
export const HANOI_DISCOVERY_GROUPS: readonly DiscoveryGroup[] = [
  { name: "Hồ Gươm", stops: LAKE_STOPS },
  {
    name: "Dạo phố Tràng Tiền",
    stops: [
      stop(
        "trang_tien",
        "Phố Tràng Tiền",
        { x: 322, y: 331 },
        "Đi dọc vỉa hè giữa khu triển lãm và rạp Công Nhân. Bên kia đường là dãy hàng quán của phố Tràng Tiền.",
      ),
      stop(
        "plaza",
        "Tràng Tiền Plaza",
        { x: 254, y: 326 },
        "Đứng ở góc phố gần hồ rồi nhìn lên mặt tiền trung tâm thương mại để tìm biển Tràng Tiền Plaza.",
      ),
      stop(
        "gallery",
        "Triển lãm 45 Tràng Tiền",
        { x: 251, y: 282 },
        "Từ đầu phố Tràng Tiền, đi về phía hồ đến lối vào nhà triển lãm. Tìm biển số 45 trên mặt tiền.",
      ),
      stop(
        "theatre",
        "Rạp Công Nhân",
        { x: 385, y: 351 },
        "Ghé mái sảnh rạp trên phố Tràng Tiền. Đi về phía hồ rồi rẽ trái vào Hàng Bài để tới hàng kem.",
      ),
      stop(
        "ice_cream",
        "Kem Tràng Tiền",
        KEM_ENTRANCE,
        "Tìm biển xanh Kem Tràng Tiền ở 18 Hàng Bài. Dừng trên vỉa hè trước hàng kem, bên kia phố là Tràng Tiền Plaza.",
      ),
    ],
  },
  {
    name: "Đình, đền và nhà thờ",
    stops: [
      stop(
        "nam_huong",
        "Đình Nam Hương",
        NAM_HUONG_VISITOR_ENTRY.gate,
        "Rẽ từ phố Hàng Trống vào cổng đình. Lối nhỏ bên hông dẫn tiếp tới Đài Vua Lê.",
      ),
      stop(
        "ba_kieu",
        "Đền Bà Kiệu",
        { x: 281, y: -329 },
        "Từ tượng đài Cảm Tử Quân đi về phía bắc, tìm cổng đền bên đường Đinh Tiên Hoàng.",
      ),
      stop(
        "pen",
        "Tháp Bút",
        THAP_BUT.gate,
        "Dừng bên cổng trước khi sang cầu Thê Húc. Nhìn lên đỉnh tháp để tìm hình ngọn bút.",
      ),
      stop(
        "tran_ba",
        "Đình Trấn Ba",
        { x: 153, y: -255 },
        "Qua cầu Thê Húc rồi men về phía nam đảo Ngọc. Mái đình hướng ra khoảng hồ rộng.",
      ),
      stop(
        "cathedral",
        "Nhà thờ Lớn Hà Nội",
        { x: -154, y: -67 },
        "Từ khoảng sân trước nhà thờ, ngước nhìn hai tháp chuông hai bên mặt tiền.",
      ),
    ],
  },
  {
    name: "Tượng đài",
    stops: [
      stop(
        "ly_thai_to",
        "Tượng đài Lý Thái Tổ",
        { x: 353, y: 85 },
        "Theo lối đi từ bờ hồ vào vườn hoa, dừng trước bệ tượng. Nhà Bát Giác nằm gần đó.",
      ),
      stop(
        "cam_tu",
        "Tượng đài Cảm Tử Quân",
        { x: 285, y: -307 },
        "Tìm cụm tượng bên khoảng cây xanh cạnh đền Bà Kiệu. Đứng ở lối đi phía trước để ngắm cả nhóm tượng.",
      ),
      stop(
        "duc_me",
        "Tượng Đức Mẹ",
        { x: -173, y: -78 },
        "Đi sâu vào sân Nhà thờ Lớn, tới bệ tượng giữa khoảng sân để nhìn lại mặt tiền nhà thờ.",
      ),
    ],
  },
  {
    name: "Phố và công trình",
    stops: [
      stop(
        "hang_dao",
        "Phố Hàng Đào",
        { x: 40, y: -460 },
        "Rời quảng trường về phía bắc, đi dọc dãy nhà phố san sát trên Hàng Đào.",
      ),
      stop(
        "square",
        "Quảng trường Đông Kinh Nghĩa Thục",
        { x: 64, y: -418 },
        "Dừng ở rìa đài phun nước phía đầu hồ. Từ đây có thể rẽ lên Hàng Đào hoặc men theo bờ hồ.",
      ),
      stop(
        "puppets",
        "Nhà hát Múa rối Thăng Long",
        { x: 234, y: -380 },
        "Tìm biển nhà hát trên dãy phố phía đông bắc hồ, gần lối đi về phía cầu Thê Húc.",
      ),
      stop(
        "dinh_tien_hoang",
        "Phố Đinh Tiên Hoàng",
        { x: 285, y: -52 },
        "Đi theo vỉa hè dọc bờ đông Hồ Gươm. Con phố nối khu đền Ngọc Sơn với vườn hoa Lý Thái Tổ.",
      ),
      stop(
        "bac_bo_phu",
        "Bắc Bộ Phủ",
        { x: 428, y: 179 },
        "Đi từ vườn hoa Lý Thái Tổ về phía đông nam để tìm mặt tiền Bắc Bộ Phủ.",
      ),
      stop(
        "post",
        "Bưu điện Hà Nội",
        { x: 264, y: 166 },
        "Dừng bên vỉa hè trước tòa bưu điện nhìn ra hồ. Cột mốc Km0 ở ngay gần đây.",
      ),
      stop(
        "km0",
        "Cột mốc Km0 Hà Nội",
        { x: 261, y: 180 },
        "Tìm cột mốc nhỏ ở phía hồ, gần bưu điện. Đi bộ chậm dọc vỉa hè để dễ nhận ra.",
      ),
      stop(
        "newspaper",
        "Báo Hà Nội Mới",
        { x: 40, y: 174 },
        "Tìm bảng báo bên tòa soạn ở bờ tây. Từ đây có thể đi ngược lên phía phố Hàng Trống.",
      ),
      stop(
        "hang_trong",
        "Phố Hàng Trống",
        { x: -90, y: -181 },
        "Theo đoạn phố uốn về phía hồ, tìm lối dẫn xuống khu đình Nam Hương.",
      ),
    ],
  },
];

export const HANOI_DISCOVERIES = HANOI_DISCOVERY_GROUPS.flatMap(
  ({ stops }) => stops,
);

export const RING_STALL = {
  ...stop(
    "walking",
    "Phố đi bộ",
    { x: 46.5, y: -4.5 },
    "Quầy Ném vòng tại điểm ngắm Tháp Rùa bên bờ Tây Hồ Gươm",
  ),
  code: "walking_street",
};
export const WALKING_STOPS = [
  { ...RING_STALL, name: TURTLE_TOWER.name },
  ...LAKE_STOPS.filter(({ code }) =>
    [
      "discovery_hanoi_bridge",
      "discovery_hanoi_le",
      "discovery_hanoi_hoa_phong",
    ].includes(code),
  ),
];
export function walkingStopAt(point: Point) {
  return WALKING_STOPS.find(
    ({ at }) => Math.hypot(point.x - at.x, point.y - at.y) <= 15,
  );
}
export function ringPower(ms: number, sweepMs: number) {
  return 100 - Math.abs(100 - (((Math.max(0, ms) / sweepMs) * 100) % 200));
}

// Điểm khám phá có thể nằm trên đảo, không dùng làm điểm trả khách Crab.
export const CITY_NAVIGATION_POIS: readonly PoiDef[] = [
  ...CITY_MAP_POIS,
  RING_STALL,
  ...HANOI_DISCOVERIES,
];
