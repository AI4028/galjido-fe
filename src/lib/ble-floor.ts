// Two cafes in one building, each with its own three boards (kiosk board LK…,
// position boards LA…B/C). Bluetooth passes through floors but loses roughly
// 10–20 dB in concrete, so the cafe whose boards sound loudest tells the phone
// which floor it is on. A floor change needs a clear, lasting lead so the answer
// doesn't flip back and forth near the stairs.

/** Readings older than this don't count. */
export const SIGNAL_FRESH_MS = 3000;
/** Stand-in for a board that isn't heard, dBm. */
const SILENT_DBM = -100;
/** Another floor must be this much louder… */
export const SWITCH_LEAD_DB = 6;
/** …for this long, before the floor changes. */
export const SWITCH_AFTER_MS = 3000;

export type BoardSignal = { rssi: number; lastSeenAt: number };
export type KioskSignals = {
  beacon?: BoardSignal | null;
  anchors: Partial<Record<'B' | 'C', BoardSignal>>;
};

/**
 * How loud one cafe's boards are: the mean of its three boards, with a board
 * that isn't heard counted as silent. Null when none of them is heard.
 */
export function cafeLoudness(signals: KioskSignals, now: number): number | null {
  const boards = [signals.beacon, signals.anchors.B, signals.anchors.C];
  const fresh = boards.map((b) => (b && now - b.lastSeenAt < SIGNAL_FRESH_MS ? b.rssi : null));
  if (fresh.every((rssi) => rssi == null)) return null;
  return fresh.reduce<number>((sum, rssi) => sum + (rssi ?? SILENT_DBM), 0) / boards.length;
}

/** Loudest cafe per floor. */
export function floorLoudness(
  kiosks: Record<string, KioskSignals>,
  floorOf: (kioskId: string) => number | null | undefined,
  now: number,
): Map<number, number> {
  const floors = new Map<number, number>();
  for (const [kioskId, signals] of Object.entries(kiosks)) {
    const floor = floorOf(kioskId);
    const loudness = cafeLoudness(signals, now);
    if (floor == null || loudness == null) continue;
    floors.set(floor, Math.max(floors.get(floor) ?? -Infinity, loudness));
  }
  return floors;
}

export type FloorState = {
  floor: number | null;
  /** A louder floor waiting to take over, and since when. */
  candidate: number | null;
  since: number;
};

export const NO_FLOOR: FloorState = { floor: null, candidate: null, since: 0 };

/** The next floor answer from the loudness per floor. */
export function nextFloor(
  state: FloorState,
  loudness: Map<number, number>,
  now: number,
): FloorState {
  if (loudness.size === 0) return state.candidate == null ? state : { ...state, candidate: null };
  const [loudest, level] = [...loudness.entries()].reduce((a, b) => (b[1] > a[1] ? b : a));
  if (state.floor == null || !loudness.has(state.floor)) {
    // First answer, or the current floor went silent: take the loudest at once.
    return { floor: loudest, candidate: null, since: now };
  }
  if (loudest === state.floor || level - loudness.get(state.floor)! < SWITCH_LEAD_DB) {
    return state.candidate == null ? state : { ...state, candidate: null };
  }
  if (state.candidate !== loudest) return { ...state, candidate: loudest, since: now };
  if (now - state.since >= SWITCH_AFTER_MS) return { floor: loudest, candidate: null, since: now };
  return state;
}

/** "1층", "지하 1층" (floor −1). */
export function floorLabel(floor: number): string {
  return floor < 0 ? `지하 ${-floor}층` : `${floor}층`;
}

/** What to tell someone on `here` whose cafe is on `target`. */
export function floorMove(here: number, target: number): 'up' | 'down' | null {
  if (here === target) return null;
  return target > here ? 'up' : 'down';
}
