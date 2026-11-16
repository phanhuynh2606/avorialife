// Icon SVG tự vẽ dùng chung: mỗi icon một hằng ở đây, component chỉ import tên, không viết SVG thẳng trong code giao diện.
// Nét theo currentColor nên icon ăn màu chữ của nút.
import type { SVGProps } from "react";

type P = SVGProps<SVGSVGElement>;

export const PlusIcon = (p: P) => (
  <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="4.5" strokeLinecap="round" aria-hidden="true" {...p}>
    <path d="M12 4v16M4 12h16" />
  </svg>
);
