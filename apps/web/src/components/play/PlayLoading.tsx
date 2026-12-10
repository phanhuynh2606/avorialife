import React, { useEffect, useState } from "react";
import { HANOI_LOADING_STORIES, loadingTips, type IdleTipConfig } from "@avoria/game-config";
import type { Place } from "../../hooks/use-city";
import { LoadingScreen, type LoadingScreenProps } from "../LoadingScreen";

import { CITY_LOADING_BG } from "../../lib/loading-background";

interface PlayLoadingProps {
  place: Place;
  destinationKnown: boolean;
  interiorName?: string;
  backgroundImage?: string;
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
  backgroundImage,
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
  const placeForTips = !destinationKnown
    ? undefined
    : interiorName
      ? "interior"
      : place === "toCity"
        ? "city"
        : place;
  const [cityStoryStart, setCityStoryStart] = useState<number>();
  useEffect(() => {
    if (showLoading && placeForTips === "city") {
      const first = Math.floor(Math.random() * HANOI_LOADING_STORIES.length);
      setCityStoryStart((previous) => previous === undefined ? first : (previous + 1) % HANOI_LOADING_STORIES.length);
    }
  }, [showLoading, placeForTips]);
  if (!showLoading) return null;

  const tips = loadingTips({
    place: placeForTips,
    level,
    config: tipConfig,
    task,
    cityStoryStart: cityStoryStart ?? 0,
  });
  let label = "Đang mở Avoria Life…";
  if (destinationKnown) {
    if (interiorName) label = `Đang vào ${interiorName}…`;
    else label = place === "city" ? "Đang vào phố…" : "Đang vào vườn…";
  }
  if (place === "toCity") {
    return (
      <LoadingScreen
        label="Đang ra phố…"
        description="Đang kết nối khu phố chung"
        progress={8}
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
        label={sceneLoading.label ?? label}
        tips={tips}
        backgroundImage={backgroundImage}
      />
    );
  }
  let description = "Đang tải nhân vật…";
  if (profilePending) description = "Đang tải hồ sơ người chơi…";
  else if (farmPending) description = "Đang tải dữ liệu nông trại…";

  return (
    <LoadingScreen
      label={label}
      description={description}
      tips={tips}
      backgroundImage={backgroundImage}
      backgroundPending={!backgroundImage}
      progress={profilePending ? 0 : farmPending ? 8 : 12}
      error={error}
      onRetry={onRetry}
    />
  );
}
