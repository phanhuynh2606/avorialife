"use client";

import dynamic from "next/dynamic";

// WebGL chỉ chạy trên trình duyệt
const StyleLab = dynamic(() => import("./StyleLab"), { ssr: false });

export default function Page() {
  return <StyleLab />;
}
