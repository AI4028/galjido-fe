import { fireEvent, render, screen } from '@testing-library/react-native';
import { KioskFinder } from '@/components/kiosk-finder';
import * as scan from '@/lib/use-ble-scan';

jest.mock('@rn-primitives/slot', () => ({ Slot: jest.fn() }));
jest.mock('expo-router', () => ({
  useFocusEffect: (effect: () => void | (() => void)) =>
    require('react').useEffect(effect, [effect]),
}));
const mockKiosks: Record<string, object> = {
  GK01: {
    kioskId: 'GK01',
    storeId: 'gist-cafe',
    storeName: 'GIST 카페 이든',
    floor: 1,
    boards: null,
  },
  GK02: {
    kioskId: 'GK02',
    storeId: 'gist-cafe-2f',
    storeName: 'GIST 2층 카페 (데모)',
    floor: 2,
    boards: null,
  },
};
const mockApp = {
  store: null,
  api: { kioskInfo: jest.fn(async (id: string) => mockKiosks[id]) },
  announce: jest.fn(),
  readAloud: jest.fn(),
  clearNotice: jest.fn(),
};
jest.mock('@/providers/app-provider', () => ({ useApp: () => mockApp }));

// On 1층: its own boards are loud, the 2층 cafe's boards faint through the floor.
function onFirstFloor() {
  const now = Date.now();
  const board = (rssi: number) => ({ rssi, lastSeenAt: now });
  const downstairs = { kioskId: 'GK01', token: 'AAAAAAAA', rssi: -62, lastSeenAt: now };
  const upstairs = { kioskId: 'GK02', token: 'BBBBBBBB', rssi: -90, lastSeenAt: now };
  return jest.spyOn(scan, 'useBleScan').mockImplementation((_onReading, focus) => {
    const kiosks = {
      GK01: { beacon: downstairs, anchors: { B: board(-66), C: board(-70) } },
      GK02: { beacon: upstairs, anchors: { B: board(-94) } },
    };
    const boards = focus === undefined || focus === null ? kiosks.GK01 : kiosks[focus as 'GK01'];
    return {
      state: 'scanning',
      kiosks,
      beacon: boards?.beacon ?? null,
      anchors: boards?.anchors ?? {},
      start: jest.fn(),
      stop: jest.fn(),
    };
  });
}

test('a cafe on another floor says which floor we are on and to go up', async () => {
  const scanner = onFirstFloor();
  try {
    await render(
      <KioskFinder
        heading={0}
        compassStatus="ok"
        allowCompass={jest.fn()}
        targetStoreId="gist-cafe-2f"
      />,
    );
    expect(await screen.findByText('지금 1층에 있어요')).toBeTruthy();
    expect(screen.getByText('2층으로 올라가세요')).toBeTruthy();
    expect(screen.queryByTestId('kiosk-arrow')).toBeNull();
    expect(screen.getByTestId('floor-tile').props.accessibilityLabel).toBe(
      '지금 1층이에요. 찾는 매장은 2층에 있어요. 2층으로 올라가 주세요.',
    );
  } finally {
    scanner.mockRestore();
  }
});

test('without a chosen cafe, the customer picks one of the cafes heard', async () => {
  const scanner = onFirstFloor();
  try {
    await render(<KioskFinder heading={0} compassStatus="ok" allowCompass={jest.fn()} />);
    const upstairs = await screen.findByRole('radio', { name: /GIST 2층 카페/ });
    expect(
      screen.getByRole('radio', { name: /GIST 카페 이든/ }).props.accessibilityState,
    ).toMatchObject({
      checked: true,
    });
    expect(screen.queryByTestId('floor-tile')).toBeNull();
    await fireEvent.press(upstairs);
    expect(await screen.findByText('2층으로 올라가세요')).toBeTruthy();
  } finally {
    scanner.mockRestore();
  }
});
