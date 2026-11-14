"use client";

import dynamic from "next/dynamic";

// WebGL/WebGPU chỉ chạy trên trình duyệt
const AssetLab = dynamic(() => import("./AssetLab"), { ssr: false });

export default function Page() {
  return <AssetLab />;
}
