import React from "react";
import { loadingTips, type IdleTipConfig } from "@avoria/game-config";
import type { Place } from "../../hooks/use-city";
import { LoadingScreen, type LoadingScreenProps } from "../LoadingScreen";

const CITY_LOADING_BG = "/images/city-loading-bg.webp";

interface PlayLoadingProps {
  place: Place;
  destinationKnown: boolean;
  interiorName?: string;
  interiorBg?: string;
  profilePending: boolean;
  farmPending: boolean;
  showLoading: boolean;
  sceneLoading: Pick<
    LoadingScreenProps,
    "label" | "description" | "progress"
  > | null;
  level?: number;
  tipConfig?: IdleTipConfig;
  task?: { name: string; npc?: string };
  error: string | null;
  cityError: string | null;
  onRetry: () => void;
  onJoinCity: () => void;
  onLeaveCity: () => void;
}

export function PlayLoading({
  place,
  destinationKnown,
  interiorName,
  interiorBg,
  profilePending,
  farmPending,
  showLoading,
  sceneLoading,
  level,
  tipConfig,
  task,
  error,
  cityError,
  onRetry,
  onJoinCity,
  onLeaveCity,
}: PlayLoadingProps) {
  if (!showLoading) return null;

  const tips = loadingTips({
    place: !destinationKnown
      ? undefined
      : interiorName
        ? "interior"
        : place === "toCity"
          ? "city"
          : place,
    level,
    config: tipConfig,
    task,
  });
  const bg =
    interiorBg ??
    (place === "city" || place === "toCity" ? CITY_LOADING_BG : undefined);
  if (place === "toCity") {
    return (
      <LoadingScreen
        label="Đang ra phố…"
        description="Đang kết nối khu phố chung"
        tips={tips}
        backgroundImage={CITY_LOADING_BG}
        error={cityError}
        onRetry={onJoinCity}
        onBack={onLeaveCity}
      />
    );
  }
  if (sceneLoading) {
    return (
      <LoadingScreen
        {...sceneLoading}
        label={sceneLoading.label ?? "Đang tải cảnh…"}
        tips={tips}
        backgroundImage={bg}
      />
    );
  }
  let label = "Đang mở Avoria Life…";
  if (destinationKnown) {
    if (interiorName) label = `Đang vào ${interiorName}…`;
    else label = place === "city" ? "Đang vào phố…" : "Đang vào vườn…";
  }
  let description = "Đang chuẩn bị nhân vật và cảnh 3D…";
  if (profilePending) description = "Đang tải hồ sơ người chơi…";
  else if (farmPending) description = "Đang tải dữ liệu nông trại…";

  return (
    <LoadingScreen
      label={label}
      description={description}
      tips={tips}
      backgroundImage={bg}
      error={error}
      onRetry={onRetry}
    />
  );
}
