"use client";

import dynamic from "next/dynamic";

// WebGL/WebGPU chỉ chạy trên trình duyệt
const WardrobeLab = dynamic(() => import("./WardrobeLab"), { ssr: false });

export default function Page() {
  return <WardrobeLab />;
}
