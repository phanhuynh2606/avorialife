"use client";

import dynamic from "next/dynamic";

const HangHanhLab = dynamic(() => import("./HangHanhLab"), { ssr: false });

export default function Page() {
  return <HangHanhLab />;
}
