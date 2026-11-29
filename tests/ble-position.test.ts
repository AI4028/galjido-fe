import {
  DEFAULT_SETUP,
  parseAnchorName,
  roomBearing,
  roomToCompass,
  setupProblem,
  smoothPosition,
  trilaterate,
  type BoardReading,
  type Spot,
} from '@/lib/ble-position';

// Repeatable pseudo-random numbers in [0, 1).
function random(seed: number) {
  let state = seed;
  return () => {
    state = (state * 1103515245 + 12345) % 2147483648;
    return state / 2147483648;
  };
}

const boards: Spot[] = [
  { x: 0, y: 0 },
  { x: 0, y: 4 },
  { x: 3, y: 2 },
];
const gap = (a: number, b: number) => Math.abs(((a - b + 540) % 360) - 180);

// What the phone would read at `phone` facing `heading` (room degrees): path
// loss n = 2.5, 8 dB body shadow, ±3 dB noise, median of 15 readings.
function readingsAt(phone: Spot, heading: number, next: () => number, calibrationError = 0) {
  return boards.map((spot): BoardReading => {
    const d = Math.max(0.3, Math.hypot(spot.x - phone.x, spot.y - phone.y));
    const toBoard = (Math.atan2(spot.x - phone.x, spot.y - phone.y) * 180) / Math.PI;
    const shadow = (8 * gap(heading, toBoard)) / 180;
    const samples = Array.from(
      { length: 15 },
      () => -59 - 25 * Math.log10(d) - shadow + (next() - 0.5) * 6,
    ).sort((a, b) => a - b);
    return { spot, rssi: samples[7]!, rssiAt1m: -59 + (next() - 0.5) * 2 * calibrationError };
  });
}

test('reads the position boards by name', () => {
  expect(parseAnchorName('LAGK01B')).toEqual({ kioskId: 'GK01', letter: 'B' });
  expect(parseAnchorName('LAGK01C')).toEqual({ kioskId: 'GK01', letter: 'C' });
  expect(parseAnchorName('LAGK01D')).toBeNull();
  expect(parseAnchorName('LKGK017H3KQ9ZC')).toBeNull(); // the kiosk board itself
  expect(parseAnchorName(undefined)).toBeNull();
});

test('setup needs boards in a triangle and a saved forward direction', () => {
  expect(setupProblem(DEFAULT_SETUP)).toBe('no-forward');
  const ready = { ...DEFAULT_SETUP, forwardHeading: 40 };
  expect(setupProblem(ready)).toBeNull();
  const inLine = { ...ready, spots: { B: { x: 0, y: 4 }, C: { x: 0, y: 2 } } };
  expect(setupProblem(inLine)).toBe('boards-in-line');
  const tooClose = { ...ready, spots: { B: { x: 0, y: 0.5 }, C: { x: 3, y: 2 } } };
  expect(setupProblem(tooClose)).toBe('boards-in-line');
});

test('room directions turn into compass directions', () => {
  expect(roomBearing({ x: 0, y: 0 }, { x: 0, y: 5 })).toBeCloseTo(0, 5); // forward
  expect(roomBearing({ x: 0, y: 0 }, { x: 2, y: 0 })).toBeCloseTo(90, 5); // right
  expect(roomBearing({ x: 2, y: 3 }, { x: 0, y: 0 })).toBeCloseTo(213.69, 1);
  expect(roomToCompass(90, 300)).toBe(30);
});

test('three boards find the phone and the way to the kiosk', () => {
  const next = random(7);
  const positionErrors: number[] = [];
  const arrowErrors: number[] = [];
  while (positionErrors.length < 60) {
    const phone = { x: -1 + next() * 6, y: -1 + next() * 7 };
    if (Math.hypot(phone.x, phone.y) < 1.5) continue;
    const heading = next() * 360;
    const estimate = trilaterate(readingsAt(phone, heading, next, 2), heading)!;
    positionErrors.push(Math.hypot(estimate.x - phone.x, estimate.y - phone.y));
    arrowErrors.push(
      gap(roomBearing(estimate, { x: 0, y: 0 }), roomBearing(phone, { x: 0, y: 0 })),
    );
  }
  const median = (values: number[]) =>
    [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)]!;
  expect(median(positionErrors)).toBeLessThan(1.2);
  expect(median(arrowErrors)).toBeLessThan(15);
});

test('needs all three boards', () => {
  const next = random(3);
  expect(trilaterate(readingsAt({ x: 2, y: 3 }, 0, next).slice(0, 2), 0)).toBeNull();
});

test('positions are smoothed over time', () => {
  const first = { x: 0, y: 0, uncertainty: 1 };
  const jump = { x: 2, y: 0, uncertainty: 1 };
  expect(smoothPosition(null, jump)).toBe(jump);
  expect(smoothPosition(first, jump).x).toBeCloseTo(0.7, 5);
});

test('three-board text reads well in English', () => {
  const { translate } = jest.requireActual('@/lib/i18n');
  expect(translate('보드 B: 신호 -71dBm', 'en')).toBe('Board B: signal -71 dBm');
  expect(translate('키오스크 보드 1m 앞에서 보정 (지금 -58dBm)', 'en')).toBe(
    'Calibrate the kiosk board from 1 m (now -58 dBm)',
  );
  expect(
    translate('이 키오스크는 아직 보드 설정이 없어요. 매장 직원에게 문의해 주세요.', 'en'),
  ).toBe("This kiosk's boards aren't set up yet. Please ask the staff.");
});

test('board spots come from the distances between the boards', () => {
  const { spotsFromDistances, setupFromLayout } = jest.requireActual('@/lib/ble-position');
  // 3-4-5 triangle: B 4 m ahead, C 3 m to the right of the kiosk.
  const right = spotsFromDistances(4, 3, 5, 'right');
  expect(right.B).toEqual({ x: 0, y: 4 });
  expect(right.C.x).toBeCloseTo(3, 5);
  expect(right.C.y).toBeCloseTo(0, 5);
  expect(spotsFromDistances(4, 3, 5, 'left').C.x).toBeCloseTo(-3, 5);
  // C 2 m ahead and 3 m right: distances 4, √13, √13.
  const middle = spotsFromDistances(4, Math.sqrt(13), Math.sqrt(13), 'right');
  expect(middle.C.x).toBeCloseTo(3, 5);
  expect(middle.C.y).toBeCloseTo(2, 5);
  // Impossible distances give nothing.
  expect(spotsFromDistances(1, 1, 5, 'right')).toBeNull();
  expect(spotsFromDistances(0, 3, 3, 'right')).toBeNull();

  const setup = setupFromLayout({
    ab: 4,
    ac: 3,
    bc: 5,
    cSide: 'right',
    forwardHeading: 40,
    rssiAt1m: { a: -58, b: -61, c: -60 },
  });
  expect(setup.forwardHeading).toBe(40);
  expect(setup.rssiAt1m).toEqual({ A: -58, B: -61, C: -60 });
  expect(setup.spots.C.x).toBeCloseTo(3, 5);
  expect(setupFromLayout(null)).toBeNull();
});

test('walking direction stands in for the compass', () => {
  const { movementBearing } = jest.requireActual('@/lib/ble-position');
  // Walking "right" in the room (east of forward), forward = compass 40°.
  const walk = [0, 1, 2, 3].map((i) => ({ at: i * 1000, x: i * 0.5, y: 1 }));
  expect(movementBearing(walk, 3000, 40)).toBeCloseTo(130, 5);
  // Standing still (small wobble) gives nothing.
  const still = [0, 1, 2, 3].map((i) => ({ at: i * 1000, x: 1 + (i % 2) * 0.2, y: 1 }));
  expect(movementBearing(still, 3000, 40)).toBeNull();
  // Back-and-forth wobble that happens to end 1 m away is not walking.
  const zigzag = [
    { at: 0, x: 0, y: 0 },
    { at: 1000, x: 1.5, y: 0 },
    { at: 2000, x: -0.5, y: 0 },
    { at: 3000, x: 1.1, y: 0 },
  ];
  expect(movementBearing(zigzag, 3000, 40)).toBeNull();
  // Old positions don't count.
  expect(movementBearing(walk, 20000, 40)).toBeNull();
});
