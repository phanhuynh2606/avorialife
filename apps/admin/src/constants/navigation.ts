import type { LucideIcon } from "lucide-react";
import {
  Activity,
  BarChart3,
  CalendarClock,
  Gift,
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

export const ADMIN_NAV_GROUPS: NavGroup[] = [
  {
    title: "Tổng quan",
    items: [
      { label: "Dashboard", href: "/dashboard", icon: LayoutDashboard },
      { label: "Phân tích trò chơi", href: "/analytics", icon: BarChart3 },
      {
        label: "Giám sát hệ thống",
        href: "/monitoring",
        icon: Activity,
        dot: "#F59E0B",
        dotLabel: "Có cảnh báo",
      },
    ],
  },
  {
    title: "Người chơi",
    items: [
      { label: "Người chơi", href: "/players", icon: Users },
      {
        label: "Kiểm duyệt",
        href: "/moderation",
        icon: ShieldAlert,
        badge: "12",
        badgeTone: "danger",
      },
      { label: "Hỗ trợ người chơi", href: "/support", icon: LifeBuoy },
      { label: "Góp ý", href: "/feedback", icon: MessageSquare },
    ],
  },
  {
    title: "Kinh tế",
    items: [
      { label: "Ví & Ledger", href: "/economy", icon: Wallet },
      { label: "Giftcode", href: "/giftcode", icon: Gift },
    ],
  },
  {
    title: "Nội dung & cấu hình",
    items: [
      { label: "Vật phẩm & Shop", href: "/items", icon: ShoppingBag },
      { label: "Trồng trọt & Chăn nuôi", href: "/config", icon: Sprout },
      {
        label: "Cấu hình game",
        href: "/game-config",
        icon: SlidersHorizontal,
      },
      { label: "Lịch & vận hành", href: "/ops", icon: CalendarClock },
      { label: "Thế giới & Zone", href: "/world", icon: Globe },
    ],
  },
  {
    title: "Quản trị",
    items: [
      { label: "Phân quyền & Audit", href: "/access", icon: KeyRound },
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
