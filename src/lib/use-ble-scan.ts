import { useCallback, useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';
import { BEACON_PREFIX, parseBeaconName, smoothRssi } from './ble-direction';
import { ANCHOR_PREFIX, parseAnchorName, type AnchorLetter } from './ble-position';
import { nativeBleAvailable, startNativeScan, type NativeScan } from './native-ble';

// Web Bluetooth Scanning API (Chrome on Android, behind
// chrome://flags/#enable-experimental-web-platform-features). Test-only path:
// the installable app will use a native BLE library with the same logic.

type Advertisement = Event & { rssi?: number; name?: string; device?: { name?: string } };
type LEScan = { stop: () => void; active?: boolean };
type ScanningBluetooth = EventTarget & {
  requestLEScan?: (options: {
    filters?: { namePrefix?: string }[];
    keepRepeatedDevices?: boolean;
    acceptAllAdvertisements?: boolean;
  }) => Promise<LEScan>;
};

export type BeaconReading = {
  kioskId: string;
  token: string;
  /** Median of recent readings, dBm. */
  rssi: number;
  lastSeenAt: number;
};

export type AnchorReading = { rssi: number; lastSeenAt: number };

export type ScanState = 'idle' | 'scanning' | 'unsupported' | 'denied' | 'failed';

function bluetooth(): ScanningBluetooth | undefined {
  if (Platform.OS !== 'web') return undefined;
  return (globalThis.navigator as unknown as { bluetooth?: ScanningBluetooth } | undefined)
    ?.bluetooth;
}

/** Web Bluetooth scanning (Chrome on Android) or the app's native scanner. */
export function bleScanSupported() {
  return Platform.OS === 'web'
    ? typeof bluetooth()?.requestLEScan === 'function'
    : nativeBleAvailable;
}

export type KioskBoards = {
  beacon: BeaconReading | null;
  anchors: Partial<Record<AnchorLetter, AnchorReading>>;
};

/** The kiosk whose own board is loudest right now (ignoring stale ones). */
export function loudestKiosk(
  kiosks: Record<string, KioskBoards>,
  now = Date.now(),
  freshMs = 5000,
) {
  let best: string | null = null;
  let level = -Infinity;
  for (const [id, boards] of Object.entries(kiosks)) {
    const b = boards.beacon;
    if (b && now - b.lastSeenAt < freshMs && b.rssi > level) {
      best = id;
      level = b.rssi;
    }
  }
  return best;
}

/**
 * Listens for every kiosk board (LK…) and position board (LA…B/C) nearby,
 * grouped by kiosk id: two cafes in one building each have their own three.
 * `beacon` and `anchors` are the boards of `focusKioskId`, or of the kiosk
 * heard loudest when none is given. `onReading` gets every raw kiosk-board RSSI.
 */
export function useBleScan(
  onReading?: (rssi: number, kioskId: string) => void,
  focusKioskId?: string | null,
) {
  const [state, setState] = useState<ScanState>(bleScanSupported() ? 'idle' : 'unsupported');
  const [kiosks, setKiosks] = useState<Record<string, KioskBoards>>({});
  const samples = useRef<Record<string, number[]>>({});
  const scan = useRef<LEScan | null>(null);
  const listener = useRef<((event: Event) => void) | null>(null);
  const nativeScan = useRef<NativeScan | null>(null);
  const readingCallback = useRef(onReading);
  readingCallback.current = onReading;

  const stop = useCallback(() => {
    const bt = bluetooth();
    if (listener.current) bt?.removeEventListener('advertisementreceived', listener.current);
    listener.current = null;
    try {
      scan.current?.stop();
    } catch {
      // Already stopped.
    }
    scan.current = null;
    nativeScan.current?.stop();
    nativeScan.current = null;
    setState((current) => (current === 'scanning' ? 'idle' : current));
  }, []);

  /** Must run inside a tap. */
  const start = useCallback(async () => {
    const bt = bluetooth();
    if (Platform.OS === 'web' && !bt?.requestLEScan) {
      setState('unsupported');
      return;
    }
    stop();
    const onBoard = (name: string | null | undefined, rssi: number) => {
      const anchor = parseAnchorName(name);
      if (anchor) {
        const key = `${anchor.kioskId}/${anchor.letter}`;
        const list = [...(samples.current[key] ?? []).slice(-19), rssi];
        samples.current[key] = list;
        const reading = { rssi: smoothRssi(list, 15) ?? rssi, lastSeenAt: Date.now() };
        setKiosks((current) => {
          const boards = current[anchor.kioskId] ?? { beacon: null, anchors: {} };
          return {
            ...current,
            [anchor.kioskId]: {
              ...boards,
              anchors: { ...boards.anchors, [anchor.letter]: reading },
            },
          };
        });
        return;
      }
      const parsed = parseBeaconName(name);
      if (!parsed) return;
      const list = [...(samples.current[parsed.kioskId] ?? []).slice(-19), rssi];
      samples.current[parsed.kioskId] = list;
      readingCallback.current?.(rssi, parsed.kioskId);
      const reading = { ...parsed, rssi: smoothRssi(list) ?? rssi, lastSeenAt: Date.now() };
      setKiosks((current) => ({
        ...current,
        [parsed.kioskId]: { anchors: current[parsed.kioskId]?.anchors ?? {}, beacon: reading },
      }));
    };
    const onAdvertisement = (event: Event) => {
      const ad = event as Advertisement;
      if (typeof ad.rssi === 'number') onBoard(ad.name ?? ad.device?.name, ad.rssi);
    };
    try {
      if (Platform.OS !== 'web' || !bt?.requestLEScan) {
        nativeScan.current = await startNativeScan(onBoard);
        setState('scanning');
        return;
      }
      scan.current = await bt.requestLEScan({
        filters: [{ namePrefix: BEACON_PREFIX }, { namePrefix: ANCHOR_PREFIX }],
        keepRepeatedDevices: true,
      });
      listener.current = onAdvertisement;
      bt.addEventListener('advertisementreceived', onAdvertisement);
      setState('scanning');
    } catch (error) {
      const name = (error as { name?: string } | null)?.name;
      setState(name === 'NotAllowedError' || name === 'SecurityError' ? 'denied' : 'failed');
    }
  }, [stop]);

  useEffect(() => stop, [stop]);

  const focus = focusKioskId ?? loudestKiosk(kiosks);
  const boards = focus ? kiosks[focus] : undefined;
  return {
    state,
    kiosks,
    beacon: boards?.beacon ?? null,
    anchors: boards?.anchors ?? {},
    start,
    stop,
  };
}
