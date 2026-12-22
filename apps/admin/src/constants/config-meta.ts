import type { LucideIcon } from "lucide-react";
import {
  Apple,
  Backpack,
  Beef,
  Bike,
  Building2,
  CalendarClock,
  Car,
  CloudSun,
  ClipboardList,
  Droplets,
  Fish,
  Gamepad2,
  Gift,
  Heart,
  Home,
  Mail,
  MessageCircle,
  PawPrint,
  ScrollText,
  ShieldAlert,
  ShoppingCart,
  Store,
  TreePine,
  User,
  Users,
  UtensilsCrossed,
  Wheat,
  Zap,
} from "lucide-react";
import type { ConfigDomain } from "../lib/admin-mock-data";
import { FIELD_LABELS } from "./config-field-labels";

export type DomainGroupId = "farm" | "economy" | "world" | "ops";

export interface DomainMeta {
  id: ConfigDomain;
  label: string;
  desc: string;
  group: DomainGroupId;
  icon: LucideIcon;
}

export const DOMAIN_GROUPS: { id: DomainGroupId; label: string }[] = [
  { id: "farm", label: "Nông trại & Chế biến" },
  { id: "economy", label: "Kinh tế & Mua bán" },
  { id: "world", label: "Xã hội & Thế giới" },
  { id: "ops", label: "Nhiệm vụ & Vận hành" },
];

export const CONFIG_DOMAINS_META: DomainMeta[] = [
  // Nông trại & Chế biến
  {
    id: "crops",
    label: "Cây trồng",
    desc: "Hạt giống, thời gian chín, sản lượng và giá bán nông sản",
    group: "farm",
    icon: Wheat,
  },
  {
    id: "livestock",
    label: "Chăn nuôi",
    desc: "Gà, Vịt, Bò Sữa, Heo, Cá Đồng, bậc chuồng & thức ăn",
    group: "farm",
    icon: Beef,
  },
  {
    id: "trees",
    label: "Cây ăn quả",
    desc: "Cây lâu năm, thời gian trưởng thành, sản lượng và trộm hái",
    group: "farm",
    icon: TreePine,
  },
  {
    id: "care",
    label: "Chăm sóc & Phân bón",
    desc: "Tỉ lệ sâu bệnh, cỏ dại, héo, khai hoang ô & 3 loại phân bón",
    group: "farm",
    icon: Droplets,
  },
  {
    id: "cooking",
    label: "Bếp nấu",
    desc: "Số lò bếp, công thức nấu ăn, nguyên liệu & hồi thể lực",
    group: "farm",
    icon: UtensilsCrossed,
  },
  {
    id: "food",
    label: "Ăn uống",
    desc: "Trần hồi thể lực hằng ngày và điểm no của nông sản thô",
    group: "farm",
    icon: Apple,
  },
  {
    id: "energy",
    label: "Thể lực & Nhu cầu",
    desc: "Thể lực tối đa, hồi phục, no bụng, tâm trạng & sạch sẽ",
    group: "farm",
    icon: Zap,
  },

  // Kinh tế & Mua bán
  {
    id: "shop",
    label: "Cửa hàng & Bữa ăn",
    desc: "3 bữa ăn hằng ngày và suất bán vật phẩm Xu / Lượng",
    group: "economy",
    icon: ShoppingCart,
  },
  {
    id: "market",
    label: "Chợ Trời",
    desc: "Số sạp, biên độ giá sàn/trần, thuế bán và sạp NPC",
    group: "economy",
    icon: Store,
  },
  {
    id: "orders",
    label: "Bảng đơn hàng",
    desc: "Số đơn mỗi ngày, hệ số thưởng Xu/XP thường và đơn VIP",
    group: "economy",
    icon: ClipboardList,
  },
  {
    id: "inventory",
    label: "Túi đồ",
    desc: "Sức chứa mỗi ô, số ô gốc và các bậc mở rộng túi",
    group: "economy",
    icon: Backpack,
  },
  {
    id: "home",
    label: "Nâng cấp nhà",
    desc: "Bậc nhà chính, chi phí xây, rương chứa đồ và tiện ích mở",
    group: "economy",
    icon: Home,
  },
  {
    id: "vehicles",
    label: "Xe cộ",
    desc: "Giá Xu/Lượng, cấp mở, tốc độ, quãng đường và thời gian sạc",
    group: "economy",
    icon: Car,
  },
  {
    id: "vehicleUpgrades",
    label: "Nâng cấp xe",
    desc: "Giá mỗi cấp theo % giá xe và mức tăng của động cơ, bình, sạc, lốp, phanh",
    group: "economy",
    icon: Car,
  },

  // Xã hội & Thế giới
  {
    id: "referral",
    label: "Mời bạn",
    desc: "Bật thưởng, đặt mốc Cấp, mức thưởng và trần lượt nhận mỗi ngày",
    group: "world",
    icon: Gift,
  },
  {
    id: "wardrobe",
    label: "Tủ đồ",
    desc: "Giá Xu, cấp mở và trạng thái bán từng món, bộ đồ và màu",
    group: "world",
    icon: User,
  },
  {
    id: "characters",
    label: "Nhân vật & Tiệm May",
    desc: "Nhân vật chọn sẵn, trang phục, giá mở khóa và luật đổi",
    group: "world",
    icon: User,
  },
  {
    id: "pets",
    label: "Thú cưng",
    desc: "4 loài thú cưng, mốc thân, quà ngày, thức ăn & hiệu ứng no",
    group: "world",
    icon: PawPrint,
  },
  {
    id: "marriage",
    label: "Kết hôn & Farm chung",
    desc: "Điều kiện cưới, nhẫn, chăm vườn đôi và nhiệm vụ hằng ngày",
    group: "world",
    icon: Heart,
  },
  {
    id: "guild",
    label: "Hợp Tác Xã",
    desc: "5 cấp HTX, quỹ, 3 giống thần thoại & phần thưởng BXH",
    group: "world",
    icon: Building2,
  },
  {
    id: "social",
    label: "Bạn bè & Tương tác",
    desc: "Giới hạn bạn bè, lượt giúp vườn, thả tim & tặng quà",
    group: "world",
    icon: Users,
  },
  {
    id: "steal",
    label: "Vặt trộm & Chó canh",
    desc: "Tỉ lệ hái trộm, tiền phạt và các bậc chó canh giữ vườn",
    group: "world",
    icon: ShieldAlert,
  },
  {
    id: "weather",
    label: "Thời tiết & Mùa vụ",
    desc: "Chu kỳ 4 mùa, khung đổi thời tiết, tỉ lệ mưa & nắng gắt",
    group: "world",
    icon: CloudSun,
  },
  {
    id: "shipper",
    label: "Nghề Shipper",
    desc: "Cước giảm theo đơn, phí đăng ký/nâng hạng, tiền boa & VIP",
    group: "world",
    icon: Bike,
  },

  {
    id: "fishing",
    label: "Câu cá",
    desc: "Tên và mốc cân nặng của các hạng cỡ cá",
    group: "world",
    icon: Fish,
  },
  {
    id: "jobs",
    label: "Việc làm thêm",
    desc: "Số túi rác, hạn tuyến phát báo và thời gian làm món",
    group: "world",
    icon: ScrollText,
  },

  // Nhiệm vụ & Vận hành
  {
    id: "quest",
    label: "Nhiệm vụ",
    desc: "Tân thủ, nhiệm vụ ngày/tuần, cốt truyện & thưởng chuyên cần",
    group: "ops",
    icon: ScrollText,
  },
  {
    id: "retention",
    label: "Điểm danh & Hồi hương",
    desc: "Quà 7 ngày, quà người chơi trở lại, danh hiệu & sổ sưu tập",
    group: "ops",
    icon: Gift,
  },
  {
    id: "minigame",
    label: "Khu Trò Chơi",
    desc: "Board game, Đuổi Chuột Đồng, phiếu giải trí & luật bàn chơi",
    group: "ops",
    icon: Gamepad2,
  },
  {
    id: "events",
    label: "Sự kiện",
    desc: "Định nghĩa sự kiện mùa, nhiệm vụ sự kiện, quầy đổi & mốc chung",
    group: "ops",
    icon: CalendarClock,
  },
  {
    id: "mail",
    label: "Hộp thư",
    desc: "Thời hạn lưu thư hệ thống và thư Ban quản trị gửi người chơi",
    group: "ops",
    icon: Mail,
  },
  {
    id: "chat",
    label: "Chat & Kiểm duyệt",
    desc: "Tần suất gửi tin, tự động cấm chat & thời gian lưu log",
    group: "ops",
    icon: MessageCircle,
  },
];

export const CONFIG_DOMAIN_MAP: Record<ConfigDomain, DomainMeta> =
  Object.fromEntries(CONFIG_DOMAINS_META.map((m) => [m.id, m])) as Record<
    ConfigDomain,
    DomainMeta
  >;

export { FIELD_HINTS, FIELD_SECTIONS } from "./config-field-sections";

export { FIELD_LABELS } from "./config-field-labels";

export interface EnumOption {
  value: string;
  label: string;
}

export const ENUM_OPTIONS: Record<string, EnumOption[]> = {
  currency: [
    { value: "GOLD", label: "Xu" },
    { value: "GEMS", label: "Lượng" },
  ],
  itemType: [
    { value: "SEED", label: "Hạt giống" },
    { value: "MATERIAL", label: "Nguyên liệu" },
    { value: "FASHION", label: "Thời trang" },
    { value: "TOOL", label: "Công cụ" },
    { value: "FOOD", label: "Thức ăn" },
  ],
  source: [
    { value: "default", label: "Có sẵn theo cấp" },
    { value: "buy", label: "Mua cây giống" },
    { value: "story", label: "Thưởng cốt truyện" },
  ],
  badge: [
    { value: "gold", label: "Huy hiệu Vàng" },
    { value: "silver", label: "Huy hiệu Bạc" },
    { value: "bronze", label: "Huy hiệu Đồng" },
  ],
  page: [
    { value: "crops", label: "Nông sản" },
    { value: "livestock", label: "Chăn nuôi" },
    { value: "dishes", label: "Món ăn" },
  ],
  minVehicleTier: [
    { value: "bicycle", label: "Xe đạp trở lên" },
    { value: "motorbike", label: "Xe máy / Ô tô" },
  ],
  period: [
    { value: "daily", label: "Hằng ngày" },
    { value: "once", label: "Một lần" },
  ],
  metric: [
    { value: "harvest", label: "Thu hoạch" },
    { value: "order", label: "Hoàn thành đơn hàng" },
    { value: "visit", label: "Ghé thăm địa điểm" },
    { value: "level", label: "Đạt cấp độ" },
    { value: "friends", label: "Kết bạn" },
    { value: "barn", label: "Xây/nâng chuồng" },
  ],
  season: [
    { value: "SPRING", label: "Xuân" },
    { value: "SUMMER", label: "Hạ" },
    { value: "AUTUMN", label: "Thu" },
    { value: "WINTER", label: "Đông" },
  ],
};

const numberFormatter = new Intl.NumberFormat("vi-VN");

export function formatFieldLabel(key: string): string {
  if (FIELD_LABELS[key]) return FIELD_LABELS[key];
  // Tách camelCase hoặc snake_case thành chữ dễ đọc nếu chưa có trong từ điển
  return key
    .replace(/_/g, " ")
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/^./, (c) => c.toUpperCase());
}

export function formatHumanValue(value: unknown, key?: string): string {
  if (value === undefined) return "Không có";
  if (value === null) return "Không áp dụng";
  if (typeof value === "boolean") return value ? "Có" : "Không";
  if (typeof value === "number") return numberFormatter.format(value);
  if (typeof value === "string") {
    if (value === "") return "Trống";
    if (key && ENUM_OPTIONS[key]) {
      const hit = ENUM_OPTIONS[key].find((opt) => opt.value === value);
      if (hit) return hit.label;
    }
    return value;
  }
  if (Array.isArray(value)) {
    if (value.length === 0) return "Danh sách trống";
    if (value.every((v) => typeof v !== "object" || v === null)) {
      return value.map((v) => formatHumanValue(v, key)).join(", ");
    }
    return `${value.length} mục`;
  }
  if (typeof value === "object") {
    const obj = value as Record<string, unknown>;
    if (typeof obj.name === "string") return obj.name;
    return `${Object.keys(obj).length} thuộc tính`;
  }
  return String(value);
}

export function formatPathLabel(path: string): string {
  if (!path || path === "(gốc)") return "Gốc cấu hình";
  return path
    .split(".")
    .map((part) =>
      /^\d+$/.test(part) ? `#${Number(part) + 1}` : formatFieldLabel(part),
    )
    .join(" › ");
}
