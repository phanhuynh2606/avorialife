"use client";

import { useEffect, useState } from "react";
import { LoadingScreen } from "../../components/LoadingScreen";
import { rememberedLoadingBackground } from "../../lib/loading-background";

export default function Loading() {
  const [background, setBackground] = useState<string>();
  useEffect(() => setBackground(rememberedLoadingBackground()), []);
  return <LoadingScreen label="Đang mở Avoria Life…" backgroundImage={background} backgroundPending={!background} progress={0} />;
}
