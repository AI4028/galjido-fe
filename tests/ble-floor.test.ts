import {
  NO_FLOOR,
  SWITCH_AFTER_MS,
  cafeLoudness,
  floorLabel,
  floorLoudness,
  floorMove,
  nextFloor,
  type KioskSignals,
} from '@/lib/ble-floor';

const at = 10_000;
const cafe = (k: number, b: number | null, c: number | null, seen = at): KioskSignals => ({
  beacon: { rssi: k, lastSeenAt: seen },
  anchors: {
    ...(b == null ? {} : { B: { rssi: b, lastSeenAt: seen } }),
    ...(c == null ? {} : { C: { rssi: c, lastSeenAt: seen } }),
  },
});

test('a cafe is as loud as its three boards, silent boards count as −100 dBm', () => {
  expect(cafeLoudness(cafe(-60, -70, -80), at)).toBe(-70);
  expect(cafeLoudness(cafe(-70, null, null), at)).toBe(-90);
  expect(cafeLoudness(cafe(-60, -70, -80, at - 5000), at)).toBeNull();
  expect(cafeLoudness({ anchors: {} }, at)).toBeNull();
});

test('the floor is the loudest cafe, and only changes on a clear, lasting lead', () => {
  const floors: Record<string, number> = { GK01: 1, GK02: 2 };
  const loud = (downstairs: KioskSignals, upstairs: KioskSignals, now: number) =>
    floorLoudness({ GK01: downstairs, GK02: upstairs }, (id) => floors[id], now);

  // On 1층: own boards loud, upstairs boards faint through the floor.
  let state = nextFloor(NO_FLOOR, loud(cafe(-65, -70, -72), cafe(-88, -92, null), at), at);
  expect(state.floor).toBe(1);

  // On the stairs: about even, so no change.
  state = nextFloor(state, loud(cafe(-80, -82, -85), cafe(-78, -80, -84), at + 1000), at + 1000);
  expect(state.floor).toBe(1);

  // Upstairs: 2층 clearly louder, but only after it lasts.
  const t = at + 2000;
  state = nextFloor(state, loud(cafe(-88, -92, null, t), cafe(-62, -68, -70, t), t), t);
  expect(state).toMatchObject({ floor: 1, candidate: 2 });
  const later = t + SWITCH_AFTER_MS;
  state = nextFloor(
    state,
    loud(cafe(-90, null, null, later), cafe(-60, -66, -70, later), later),
    later,
  );
  expect(state.floor).toBe(2);
});

test('floor names and which way to go', () => {
  expect(floorLabel(2)).toBe('2층');
  expect(floorLabel(-1)).toBe('지하 1층');
  expect(floorMove(1, 2)).toBe('up');
  expect(floorMove(2, -1)).toBe('down');
  expect(floorMove(1, 1)).toBeNull();
});

test('floor guidance reads well in English', () => {
  const { translate } = jest.requireActual('@/lib/i18n');
  expect(translate('지금 1층에 있어요', 'en')).toBe("You're on floor 1");
  expect(translate('2층으로 올라가세요', 'en')).toBe('Go up to floor 2');
  expect(translate('지하 1층으로 내려가세요', 'en')).toBe('Go down to basement 1');
  expect(translate('지금 1층이에요. 찾는 매장은 2층에 있어요. 2층으로 올라가 주세요.', 'en')).toBe(
    "You're on floor 1. The cafe is on floor 2. Go up to floor 2.",
  );
});
