"use client";

import dynamic from "next/dynamic";

// WebGL/WebGPU chỉ chạy trên trình duyệt
const VehicleLab = dynamic(() => import("./VehicleLab"), { ssr: false });

export default function Page() {
  return <VehicleLab />;
}
