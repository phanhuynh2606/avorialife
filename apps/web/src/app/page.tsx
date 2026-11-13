import Link from "next/link";

// shortcut: trang tạm có nút Chơi ngay; trang giới thiệu thật làm ở task 69
export default function HomePage() {
  return (
    <main
      style={{
        minHeight: "100dvh",
        display: "grid",
        placeItems: "center",
        padding: 16,
        background:
          "linear-gradient(180deg, #cfe6f2 0%, #e8f0d8 55%, #9cc566 55.2%, #7fa64a 100%)",
      }}
    >
      <div
        className="panel"
        style={{
          maxWidth: 440,
          padding: 28,
          display: "grid",
          gap: 14,
          textAlign: "center",
        }}
      >
        <h1 style={{ margin: 0 }}>
          <img src="/brand/official.webp" alt="Avoria Life" style={{ width: "100%", height: "auto" }} />
        </h1>
        <p style={{ margin: 0, color: "var(--text-dim)" }}>
          Về xóm vườn của ông: trồng trọt, chăn nuôi, nấu ăn và sống cùng hàng
          xóm ngay trên trình duyệt.
        </p>
        <Link className="btn btn-primary" href="/play">
          Chơi ngay
        </Link>
        <Link href="/register" style={{ fontSize: 14 }}>
          Chưa có tài khoản? Đăng ký
        </Link>
      </div>
    </main>
  );
}
