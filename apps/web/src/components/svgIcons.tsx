// Icon SVG tự vẽ dùng chung: mỗi icon một hằng ở đây, component chỉ import tên, không viết SVG thẳng trong code giao diện.
// Nét theo currentColor nên icon ăn màu chữ của nút.
import type { SVGProps } from "react";

type P = SVGProps<SVGSVGElement>;

export const PlusIcon = (p: P) => (
  <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="4.5" strokeLinecap="round" aria-hidden="true" {...p}>
    <path d="M12 4v16M4 12h16" />
  </svg>
);

export const CloseIcon = (p: P) => (
  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" aria-hidden="true" {...p}>
    <path d="m6 6 12 12M18 6 6 18" />
  </svg>
);

export const BellIcon = (p: P) => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...p}>
    <path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9m-8 12a2 2 0 0 0 4 0" />
  </svg>
);

export const FlagIcon = (p: P) => (
  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...p}>
    <path d="M5 21V4m0 1c5-4 9 4 14 0v10c-5 4-9-4-14 0" />
  </svg>
);
