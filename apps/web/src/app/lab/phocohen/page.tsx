"use client";

import dynamic from "next/dynamic";

const PhoCoHenLab = dynamic(() => import("./PhoCoHenLab"), { ssr: false });

export default function Page() {
  return <PhoCoHenLab />;
}
