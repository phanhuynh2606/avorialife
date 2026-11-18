export function isPedestrianPath(kind: string) {
  return ["footway", "path", "steps", "cycleway"].includes(kind);
}

export function roadWidth(kind: string) {
  if (isPedestrianPath(kind)) return 1.8;
  if (["primary", "secondary", "tertiary", "trunk", "motorway"].includes(kind))
    return 7;
  return kind === "service" ? 3 : 4.5;
}
