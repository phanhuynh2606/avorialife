interface LoadingProps {
  label?: string;
  // Phủ cả màn hình (chờ xác nhận đăng nhập); mặc định nằm gọn trong khung đang tải
  fullScreen?: boolean;
}

// Mầm cây mọc từ luống đất rồi lặp lại: hợp chủ đề nông trại, nhẹ hơn spinner chung chung
function Sprout({ size }: { size: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 48 48"
      fill="none"
      aria-hidden
      className="sprout"
    >
      <path
        className="sprout-soil"
        d="M6 40c6-3 12-3 18 0s12 3 18 0"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinecap="round"
      />
      <path
        className="sprout-stem"
        d="M24 39V20"
        stroke="#4CB07A"
        strokeWidth="2.5"
        strokeLinecap="round"
        pathLength={1}
      />
      <path
        className="sprout-leaf sprout-leaf-l"
        d="M24 27c-7 0-11-4-11-10 6 0 11 3 11 10z"
        fill="#4CB07A"
      />
      <path
        className="sprout-leaf sprout-leaf-r"
        d="M24 22c0-7 4-11 11-11 0 7-4 11-11 11z"
        fill="#7FD3A1"
      />
    </svg>
  );
}

export function Loading({ label = "Đang tải…", fullScreen }: LoadingProps) {
  return (
    <div
      role="status"
      aria-live="polite"
      className={fullScreen ? "loading loading-full" : "loading"}
    >
      <Sprout size={fullScreen ? 64 : 28} />
      <span>{label}</span>
    </div>
  );
}
