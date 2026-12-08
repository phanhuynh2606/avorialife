const kilometers = new Intl.NumberFormat("vi-VN", {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});

export function formatDistance(meters: number): string {
  const roundedMeters = Math.round(meters);
  return roundedMeters < 1000
    ? `${roundedMeters} m`
    : `${kilometers.format(meters / 1000)} km`;
}
