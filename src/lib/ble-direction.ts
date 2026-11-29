// Indoor guidance to a kiosk from ONE BLE beacon (the XIAO "LK…" broadcast).
//
// Distance: received signal strength (RSSI) with a log-distance path-loss model,
// calibrated by "RSSI at 1 m". Rough: ±1–3 m; shown in steps.
// Direction comes from three boards (see ble-position.ts); one beacon gives
// distance and hot/cold only.

export const BEACON_PREFIX = 'LK';
export const DEFAULT_RSSI_AT_1M = -59;
export const PATH_LOSS_EXPONENT = 2.5;

/** "LKGK017H3KQ9ZC" → kiosk GK01 and its 8-character connection code. */
export function parseBeaconName(name: string | null | undefined) {
  const match = /^LK([A-Z0-9]{4})([0-9A-HJKMNP-TV-Z]{8})$/.exec(name ?? '');
  return match ? { kioskId: match[1]!, token: match[2]! } : null;
}

/** Median of the last samples: robust against single spikes. */
export function smoothRssi(samples: readonly number[], window = 7): number | null {
  const recent = samples.slice(-window).filter(Number.isFinite);
  if (!recent.length) return null;
  const sorted = [...recent].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

export function estimateDistanceM(rssi: number, rssiAt1m = DEFAULT_RSSI_AT_1M): number {
  return 10 ** ((rssiAt1m - rssi) / (10 * PATH_LOSS_EXPONENT));
}

export type DistanceStep = { label: string; near: boolean };

/** Steps instead of exact meters, because the estimate jumps. */
export function distanceStep(meters: number): DistanceStep {
  if (meters <= 1) return { label: '1m 이내 · 바로 앞', near: true };
  if (meters <= 2) return { label: '약 2m', near: false };
  if (meters <= 3.5) return { label: '약 3m', near: false };
  if (meters <= 5) return { label: '약 5m', near: false };
  if (meters <= 8) return { label: '약 8m', near: false };
  return { label: '10m 이상', near: false };
}
