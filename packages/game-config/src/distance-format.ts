let kilometers: Intl.NumberFormat | undefined;
const formatKilometers = (value: number) => (kilometers ??= new Intl.NumberFormat("vi-VN", {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
})).format(value);

export function formatDistance(meters: number): string {
  const roundedMeters = Math.round(meters);
  return roundedMeters < 1000
    ? `${roundedMeters} m`
    : `${formatKilometers(meters / 1000)} km`;
}
