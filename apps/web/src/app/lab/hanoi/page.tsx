"use client";

import dynamic from "next/dynamic";

const HanoiPreview = dynamic(() => import("./HanoiPreview"), { ssr: false });

export default function Page() {
  return <HanoiPreview />;
}
