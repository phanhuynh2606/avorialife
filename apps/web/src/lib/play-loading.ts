import type { Place } from "../hooks/use-city";

interface PlayLoadingInput {
  place: Place;
  destinationKnown: boolean;
  profilePending: boolean;
  farmPending: boolean;
  sceneReady: boolean;
  sceneLoading: boolean;
  sceneFade: boolean;
}

export function getPlayLoadingState({
  place,
  destinationKnown,
  profilePending,
  farmPending,
  sceneReady,
  sceneLoading,
  sceneFade,
}: PlayLoadingInput) {
  const showLoading =
    place === "toCity" ||
    !destinationKnown ||
    profilePending ||
    farmPending ||
    !sceneReady ||
    sceneLoading;
  return { showLoading, dialogSceneReady: !showLoading && !sceneFade };
}
