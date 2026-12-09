import { act, render, screen, waitFor } from '@testing-library/react-native';
import { createContext, useCallback, useContext, useState } from 'react';
import { StyleSheet, Text } from 'react-native';
import { KioskFinder } from '@/components/kiosk-finder';
import * as scan from '@/lib/use-ble-scan';
import {
  bearingDeg,
  clockPosition,
  compassLabel,
  formatDistance,
  guidance,
  relativeDeg,
  sideLabel,
} from '@/lib/direction';
import { translate } from '@/lib/i18n';
import Direction from '@/app/direction';

// GIST 카페 (데모) and two points ~100 m south and ~100 m east of it.
const venue = { lat: 35.2281, lng: 126.8433 };
const south = { lat: 35.2272, lng: 126.8433 };
const west = { lat: 35.2281, lng: 126.8422 };

describe('direction math', () => {
  test('bearing points from the customer to the venue', () => {
    expect(bearingDeg(south, venue)).toBeCloseTo(0, 0); // venue is north
    expect(bearingDeg(west, venue)).toBeCloseTo(90, 0); // venue is east
  });

  test('the arrow turns with the phone', () => {
    expect(relativeDeg(90, 0)).toBe(90); // facing north, venue east → right
    expect(relativeDeg(90, 90)).toBe(0); // facing east → straight ahead
    expect(relativeDeg(0, 270)).toBe(90); // facing west, venue north → right
  });

  test('words and clock positions', () => {
    expect(sideLabel(0)).toBe('정면');
    expect(sideLabel(50)).toBe('오른쪽 앞');
    expect(sideLabel(180)).toBe('뒤쪽');
    expect(sideLabel(-90)).toBe('왼쪽');
    expect(clockPosition(0)).toBe(12);
    expect(clockPosition(60)).toBe(2);
    expect(clockPosition(270)).toBe(9);
    expect(compassLabel(45)).toBe('북동쪽');
  });

  test('distances are rounded so they do not flicker', () => {
    expect(formatDistance(3)).toBe('5m');
    expect(formatDistance(47)).toBe('45m');
    expect(formatDistance(123)).toBe('120m');
    expect(formatDistance(1534)).toBe('1.5km');
  });

  test('guidance sentences with and without a compass, and on arrival', () => {
    const withCompass = guidance(south, venue, 270, 5); // facing west, venue north
    expect(withCompass).toMatchObject({ arrived: false, side: '오른쪽', clock: 3, relative: 90 });
    expect(withCompass.sentence).toBe('매장은 오른쪽, 3시 방향으로 약 100m 떨어져 있어요.');

    const noCompass = guidance(south, venue, null, 5);
    expect(noCompass.sentence).toBe('매장은 북쪽으로 약 100m 떨어져 있어요.');

    const near = guidance({ lat: 35.22812, lng: 126.84331 }, venue, 0, 8);
    expect(near.arrived).toBe(true);
    // A poor GPS fix widens the arrival radius instead of pointing randomly.
    expect(guidance({ lat: 35.2284, lng: 126.8433 }, venue, 0, 40).arrived).toBe(true);
  });

  test('spoken sentences have English versions', () => {
    expect(translate('매장은 오른쪽, 3시 방향으로 약 100m 떨어져 있어요.', 'en')).toBe(
      "The venue is on your right, at 3 o'clock, about 100m away.",
    );
    expect(translate('매장은 북쪽으로 약 1.2km 떨어져 있어요.', 'en')).toBe(
      'The venue is about 1.2km to the north.',
    );
    expect(translate('왼쪽 앞 · 10시 방향', 'en')).toBe("ahead on your left · 10 o'clock");
  });
});

// Screen: a phone ~100 m south of the venue, facing west.
jest.mock('@rn-primitives/slot', () => ({ Slot: jest.fn() }));
jest.mock('react-native-safe-area-context', () => ({ SafeAreaView: require('react-native').View }));
jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
let mockFocused = true;
const mockFocusListeners = new Set<() => void>();
function mockFocus(focused: boolean) {
  mockFocused = focused;
  mockFocusListeners.forEach((notify) => notify());
}
jest.mock('expo-router', () => {
  const { useEffect, useSyncExternalStore } = require('react');
  const subscribe = (notify: () => void) => {
    mockFocusListeners.add(notify);
    return () => mockFocusListeners.delete(notify);
  };
  return {
    useLocalSearchParams: () => ({ storeId: 'gist-cafe' }),
    useFocusEffect: (effect: () => void | (() => void)) => {
      const focused = useSyncExternalStore(subscribe, () => mockFocused);
      useEffect(() => {
        if (focused) return effect();
      }, [effect, focused]);
    },
  };
});
jest.mock('expo-haptics', () => ({
  notificationAsync: jest.fn().mockResolvedValue(undefined),
  NotificationFeedbackType: { Success: 'success' },
}));
// `mockWalkTo` moves the phone to a new GPS fix.
let mockWalkTo: (position: { lat: number; lng: number }) => void = () => {};
jest.mock('expo-location', () => ({
  Accuracy: { High: 4 },
  requestForegroundPermissionsAsync: jest.fn().mockResolvedValue({ status: 'granted' }),
  watchPositionAsync: jest.fn(async (_options: unknown, callback: (r: unknown) => void) => {
    mockWalkTo = ({ lat, lng }) =>
      callback({ coords: { latitude: lat, longitude: lng, accuracy: 5 } });
    mockWalkTo({ lat: 35.2272, lng: 126.8433 });
    return { remove: jest.fn() };
  }),
}));
jest.mock('@/lib/use-heading', () => ({
  useHeading: () => ({ heading: 270, status: 'ok', request: jest.fn() }),
}));
jest.mock('@/components/screen', () => {
  const { Text, View } = require('react-native');
  return {
    Screen: ({ title, children }: { title: string; children: React.ReactNode }) => (
      <View>
        <Text>{title}</Text>
        {children}
      </View>
    ),
    NavLink: ({ children }: { children: React.ReactNode }) => <Text>{children}</Text>,
  };
});
jest.mock('@/components/feedback', () => {
  const { Text } = require('react-native');
  return { Problem: ({ message }: { message: string }) => <Text>{message}</Text> };
});
const mockApp = {
  store: null,
  api: {
    store: jest.fn().mockResolvedValue({
      storeId: 'gist-cafe',
      name: 'GIST 카페 (데모)',
      address: '광주',
      accessibility: {},
      location: { lat: 35.2281, lng: 126.8433 },
    }),
    walkRoute: jest.fn(),
    kioskInfo: jest.fn().mockResolvedValue({}),
  },
  announce: jest.fn(),
  readAloud: jest.fn(),
  clearNotice: jest.fn(),
};
const mockAppContext = createContext({
  ...mockApp,
  announce: (text: string) => mockApp.announce(text),
  clearNotice: (text: string) => mockApp.clearNotice(text),
});
jest.mock('@/providers/app-provider', () => ({
  useApp: () => require('react').useContext(mockAppContext),
}));

function NoticeProvider({ children }: { children: React.ReactNode }) {
  const app = useContext(mockAppContext);
  const [notice, setNotice] = useState('');
  const announce = useCallback((message: string) => {
    mockApp.announce(message);
    setNotice(message);
  }, []);
  return (
    <mockAppContext.Provider
      value={{
        ...app,
        announce,
        clearNotice: (message) => {
          mockApp.clearNotice(message);
          setNotice((current) => (current === message ? '' : current));
        },
      }}
    >
      <Text testID="banner">{notice}</Text>
      {children}
    </mockAppContext.Provider>
  );
}

beforeEach(() => {
  mockApp.announce.mockClear();
  mockApp.clearNotice.mockClear();
  mockFocused = true;
  mockApp.api.walkRoute.mockReset();
});

test('without a walking route, falls back to a straight-line direction, no compass needed', async () => {
  mockApp.api.walkRoute.mockRejectedValue(new Error('offline'));
  await render(<Direction />);
  await waitFor(() => expect(screen.getByText('100m')).toBeTruthy());
  // Compass directions (north, north-east…), not the phone's compass: no arrow, no compass button.
  expect(screen.getByText('북쪽 방향')).toBeTruthy();
  expect(screen.queryByTestId('direction-arrow', { includeHiddenElements: true })).toBeNull();
  expect(screen.queryByText('나침반 허용하고 화살표 보기')).toBeNull();
  expect(mockApp.announce).toHaveBeenCalledWith('매장은 북쪽으로 약 100m 떨어져 있어요.');
});

test('walks the route turn by turn: current step, what comes next, and announcements', async () => {
  // North 66 m to a corner, then on to the venue.
  const corner = { lat: 35.2278, lng: 126.8433 };
  mockApp.api.walkRoute.mockResolvedValue({
    status: 'ok',
    distanceM: 100,
    durationS: 80,
    source: { name: '길동무', url: 'https://gildongmu.dodoplanet.space', license: 'MIT' },
    steps: [
      {
        instruction: '65m 이동',
        turn: null,
        action: null,
        distanceM: 66,
        path: [{ lat: 35.2272, lng: 126.8433 }, corner],
      },
      {
        instruction: '오른쪽으로 도세요. 그 후 35m 이동',
        turn: '오른쪽으로 도세요',
        action: 'right',
        distanceM: 35,
        path: [corner, { lat: 35.2281, lng: 126.8433 }],
      },
    ],
  });
  await render(<Direction />);
  await waitFor(() => expect(screen.getByText('앞으로 65m 이동하세요.')).toBeTruthy());
  expect(mockApp.api.walkRoute).toHaveBeenCalledWith(
    { lat: 35.2272, lng: 126.8433 },
    { lat: 35.2281, lng: 126.8433 },
    'ko',
  );
  expect(screen.getByText('총 100m 남았어요')).toBeTruthy();
  expect(screen.getByLabelText('1. 오른쪽으로 도세요. 그 후 35m 이동')).toBeTruthy();
  expect(screen.queryByTestId('direction-arrow', { includeHiddenElements: true })).toBeNull();
  expect(mockApp.announce).toHaveBeenCalledWith(
    '앞으로 65m 이동하세요. 다음: 오른쪽으로 도세요. 그 후 35m 이동',
  );
  // This test device can't read Bluetooth, so it says so instead of a scanner.
  expect(screen.getByText(/키오스크 블루투스 신호를 읽을 수 없어요/)).toBeTruthy();
  expect(screen.getByText('매장까지 자세한 길 안내')).toBeTruthy();
  // The header's back button is enough; no second "back to directions" link.
  expect(screen.queryByText('길 안내로 돌아가기')).toBeNull();

  // Arrival comes from GPS alone: no "I'm nearby" button, and no closing notes
  // for the screen reader to wade through.
  expect(screen.queryByText('근처에 도착했어요')).toBeNull();
  expect(screen.queryByText(/차도와 계단에 주의하고/)).toBeNull();
  expect(screen.queryByText(/경로 제공/)).toBeNull();
  await act(async () => mockWalkTo(venue));
  expect(screen.getByTestId('route-arrived')).toBeTruthy();
  expect(mockApp.announce).toHaveBeenLastCalledWith(
    '매장 근처에 도착했어요. 입구는 매장 안내나 직원에게 확인해 주세요.',
  );
});

test('a failed route request keeps the arrow, then retries and switches to turn by turn', async () => {
  jest.useFakeTimers();
  try {
    const route = {
      status: 'ok',
      distanceM: 100,
      durationS: 80,
      source: { name: '길동무', url: 'https://gildongmu.dodoplanet.space', license: 'MIT' },
      steps: [
        {
          instruction: 'Walk 100m',
          turn: null,
          action: null,
          distanceM: 100,
          path: [
            { lat: 35.2272, lng: 126.8433 },
            { lat: 35.2281, lng: 126.8433 },
          ],
        },
      ],
    };
    // e.g. 429 from the shared per-minute limit, then the route.
    mockApp.api.walkRoute.mockRejectedValueOnce(new Error('busy')).mockResolvedValue(route);
    await render(<Direction />);
    await waitFor(() => expect(screen.getByText('100m')).toBeTruthy());
    expect(screen.getByText('잠시 후 걷는 경로를 다시 불러올게요.')).toBeTruthy();
    expect(mockApp.api.walkRoute).toHaveBeenCalledTimes(1);

    await act(async () => {
      jest.advanceTimersByTime(10000);
    });
    await waitFor(() => expect(screen.getByText('앞으로 100m 이동하세요.')).toBeTruthy());
    expect(mockApp.api.walkRoute).toHaveBeenCalledTimes(2);
    expect(screen.queryByTestId('direction-arrow', { includeHiddenElements: true })).toBeNull();
    expect(screen.queryByText('잠시 후 걷는 경로를 다시 불러올게요.')).toBeNull();
  } finally {
    jest.useRealTimers();
  }
});

test('a definite answer is not retried', async () => {
  jest.useFakeTimers();
  try {
    mockApp.api.walkRoute.mockResolvedValue({ status: 'no-route', steps: [], source: {} });
    await render(<Direction />);
    await waitFor(() => expect(screen.getByText('100m')).toBeTruthy());
    expect(screen.queryByText('잠시 후 걷는 경로를 다시 불러올게요.')).toBeNull();
    await act(async () => {
      jest.advanceTimersByTime(80000);
    });
    expect(mockApp.api.walkRoute).toHaveBeenCalledTimes(1);
  } finally {
    jest.useRealTimers();
  }
});

test('directions keeps its banner across provider updates and cancels offline retries on blur', async () => {
  jest.useFakeTimers();
  try {
    const Location = jest.requireMock('expo-location');
    mockApp.api.walkRoute.mockRejectedValue(new Error('offline'));
    await render(
      <NoticeProvider>
        <Direction />
      </NoticeProvider>,
    );
    const said = '매장은 북쪽으로 약 100m 떨어져 있어요.';
    await waitFor(() => expect(screen.getByTestId('banner')).toHaveTextContent(said));
    expect(screen.getByText('잠시 후 걷는 경로를 다시 불러올게요.')).toBeTruthy();
    expect(mockApp.clearNotice).not.toHaveBeenCalled();
    const watch = await Location.watchPositionAsync.mock.results.at(-1).value;

    await act(async () => mockFocus(false));
    expect(watch.remove).toHaveBeenCalled();
    expect(mockApp.clearNotice).toHaveBeenCalledWith(said);
    expect(screen.getByTestId('banner')).toHaveTextContent(/^$/);
    mockApp.announce.mockClear();
    await act(async () => {
      jest.advanceTimersByTime(80000);
    });
    expect(mockApp.api.walkRoute).toHaveBeenCalledTimes(1);
    expect(mockApp.announce).not.toHaveBeenCalled();
    await act(async () => mockFocus(true));
    expect(mockApp.api.walkRoute).toHaveBeenCalledTimes(2);
    expect(screen.getByTestId('banner')).toHaveTextContent(said);
  } finally {
    jest.useRealTimers();
  }
});

test('a route settling after blur cannot overwrite the new visit', async () => {
  let finishFirst!: (value: unknown) => void;
  mockApp.api.walkRoute
    .mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finishFirst = resolve;
        }),
    )
    .mockResolvedValue({ status: 'no-route', steps: [] });
  await render(<Direction />);
  await waitFor(() => expect(mockApp.api.walkRoute).toHaveBeenCalledTimes(1));
  await act(async () => mockFocus(false));
  await act(async () => mockFocus(true));
  expect(mockApp.api.walkRoute).toHaveBeenCalledTimes(2);
  await act(async () =>
    finishFirst({
      status: 'ok',
      steps: [{ instruction: 'Old route', distanceM: 100, path: [south, venue] }],
    }),
  );
  expect(screen.queryByText(/Old route/)).toBeNull();
  expect(screen.getByText('북쪽 방향')).toBeTruthy();
});

test('kiosk signal guidance stays in the banner until blur and returns on focus', async () => {
  const beacon = { kioskId: 'GK01', token: '1234', rssi: -35, lastSeenAt: Date.now() };
  const scanner = jest.spyOn(scan, 'useBleScan').mockReturnValue({
    state: 'scanning',
    kiosks: { GK01: { beacon, anchors: {} } },
    beacon,
    anchors: {},
    start: jest.fn(),
    stop: jest.fn(),
  });
  try {
    await render(
      <NoticeProvider>
        <KioskFinder heading={0} compassStatus="ok" allowCompass={jest.fn()} />
      </NoticeProvider>,
    );
    const said = 'GK01 키오스크 바로 앞이에요.';
    await waitFor(() => expect(screen.getByTestId('banner')).toHaveTextContent(said));
    expect(mockApp.clearNotice).not.toHaveBeenCalled();
    await act(async () => mockFocus(false));
    expect(screen.getByTestId('banner')).toHaveTextContent(/^$/);
    await act(async () => mockFocus(true));
    expect(screen.getByTestId('banner')).toHaveTextContent(said);
  } finally {
    scanner.mockRestore();
  }
});
