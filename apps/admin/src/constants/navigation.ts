import type { LucideIcon } from "lucide-react";
import {
  Activity,
  BarChart3,
  BriefcaseBusiness,
  CalendarClock,
  Gift,
  Gamepad2,
  Globe,
  KeyRound,
  LayoutDashboard,
  LifeBuoy,
  MessageSquare,
  ShieldAlert,
  ShoppingBag,
  SlidersHorizontal,
  Sprout,
  Users,
  Wallet,
  Store,
} from "lucide-react";

// Danh mục điều hướng Sidebar phân nhóm theo vai trò nghiệp vụ (ADR-027)

export interface NavItem {
  label: string;
  href: string;
  icon: LucideIcon;
  dot?: string;
  dotLabel?: string;
  badge?: string;
  badgeTone?: "danger" | "warning" | "default";
}

export interface NavGroup {
  title: string;
  items: NavItem[];
}

// Gom theo việc Admin hay làm; tên trang nói rõ "sửa" hay "tra cứu" để khỏi vào nhầm
export const ADMIN_NAV_GROUPS: NavGroup[] = [
  {
    title: "Vận hành hằng ngày",
    items: [
      { label: "Thông báo, thư & sự kiện", href: "/ops", icon: CalendarClock },
      { label: "Giftcode", href: "/giftcode", icon: Gift },
      { label: "Hỗ trợ người chơi", href: "/support", icon: LifeBuoy },
      { label: "Kiểm duyệt", href: "/moderation", icon: ShieldAlert },
      { label: "Góp ý", href: "/feedback", icon: MessageSquare },
    ],
  },
  {
    title: "Người chơi & ví",
    items: [
      { label: "Người chơi", href: "/players", icon: Users },
      { label: "Ví và sổ giao dịch", href: "/economy", icon: Wallet },
    ],
  },
  {
    title: "Hệ thống trong game",
    items: [
      { label: "Chợ Trời", href: "/market", icon: Store },
      { label: "Nghề và bằng lái", href: "/jobs", icon: BriefcaseBusiness },
      { label: "Hợp tác xã", href: "/guilds", icon: Users },
      { label: "Trò chơi và bảng xếp hạng", href: "/games", icon: Gamepad2 },
    ],
  },
  {
    title: "Cấu hình game",
    items: [
      { label: "Sửa cấu hình", href: "/config", icon: Sprout },
      {
        label: "Tra cứu cấu hình",
        href: "/game-config",
        icon: SlidersHorizontal,
      },
      { label: "Vật phẩm và cửa hàng", href: "/items", icon: ShoppingBag },
    ],
  },
  {
    title: "Theo dõi",
    items: [
      { label: "Tổng quan", href: "/dashboard", icon: LayoutDashboard },
      { label: "Phân tích trò chơi", href: "/analytics", icon: BarChart3 },
      { label: "Giám sát hệ thống", href: "/monitoring", icon: Activity },
      { label: "Thế giới và khu vực", href: "/world", icon: Globe },
    ],
  },
  {
    title: "Quản trị",
    items: [
      { label: "Phân quyền và nhật ký", href: "/access", icon: KeyRound },
    ],
  },
];

export function findActiveNav(pathname: string): {
  groupTitle: string;
  item: NavItem;
} | null {
  for (const group of ADMIN_NAV_GROUPS) {
    for (const item of group.items) {
      const isMatch =
        pathname === item.href ||
        (item.href !== "/dashboard" && pathname.startsWith(item.href));
      if (isMatch) {
        return { groupTitle: group.title, item };
      }
    }
  }
  return null;
}
