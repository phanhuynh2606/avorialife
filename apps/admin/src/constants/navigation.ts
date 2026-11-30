// Danh mục điều hướng Sidebar phân nhóm theo vai trò nghiệp vụ (ADR-027)

export interface NavItem {
  label: string;
  href: string;
  dot?: string;
  dotLabel?: string;
  badge?: string;
  badgeBg?: string;
}

export interface NavGroup {
  title: string;
  items: NavItem[];
}

export const ADMIN_NAV_GROUPS: NavGroup[] = [
  {
    title: "Tổng quan",
    items: [
      { label: "Dashboard", href: "/dashboard" },
      { label: "Phân tích trò chơi", href: "/analytics" },
      {
        label: "Giám sát hệ thống",
        href: "/monitoring",
        dot: "#F0A54A",
        dotLabel: "Có cảnh báo",
      },
    ],
  },
  {
    title: "Người chơi",
    items: [
      { label: "Người chơi", href: "/players" },
      {
        label: "Kiểm duyệt",
        href: "/moderation",
        badge: "12",
        badgeBg: "#C2402F",
      },
      { label: "Hỗ trợ người chơi", href: "/support" },
    ],
  },
  {
    title: "Kinh tế",
    items: [
      { label: "Ví & Ledger", href: "/economy" },
      { label: "Giftcode", href: "/giftcode" },
    ],
  },
  {
    title: "Nội dung & cấu hình",
    items: [
      { label: "Vật phẩm & Shop", href: "/items" },
      { label: "Trồng trọt & Chăn nuôi", href: "/config" },
      { label: "Cấu hình game", href: "/game-config" },
      { label: "Lịch & vận hành", href: "/ops" },
      { label: "Thế giới & Zone", href: "/world" },
    ],
  },
  {
    title: "Quản trị",
    items: [{ label: "Phân quyền & Audit", href: "/access" }],
  },
];
