import { render, screen } from '@testing-library/react-native';
import { Api, ApiError, errorMessage } from '@/lib/api';
import Connect from '@/app/connect';

let mockParams: Record<string, string | undefined> = {};
jest.mock('expo-router', () => {
  const { Text } = require('react-native');
  return {
    useLocalSearchParams: () => mockParams,
    // Shows where it would go, so the test can read it.
    Redirect: ({ href }: { href: unknown }) => <Text>{JSON.stringify(href)}</Text>,
  };
});

beforeEach(() => {
  mockParams = {};
});

test('staff pause call and the Korean message', async () => {
  const transport = jest.fn().mockResolvedValue({
    ok: true,
    json: async () => ({ storeId: 'gist-cafe', orderingPaused: true }),
  });
  await new Api('https://example.test', transport).ordering(true, 'ksk_test');
  expect(transport).toHaveBeenCalledWith(
    'https://example.test/kiosk/ordering',
    expect.objectContaining({ method: 'PUT', body: JSON.stringify({ paused: true }) }),
  );
  expect(errorMessage(new ApiError('ordering-paused', 409, 'paused'))).toContain(
    '휴대폰 주문을 받지 않아요',
  );
});

// Ordering needs no kiosk code any more: old /connect links go where they meant to.
test.each([
  [{ storeId: 'gist-cafe' }, { pathname: '/menu', params: { storeId: 'gist-cafe' } }],
  [
    { storeId: 'gist-cafe', itemId: 'latte' },
    { pathname: '/menu/[itemId]', params: { itemId: 'latte', storeId: 'gist-cafe' } },
  ],
  [
    { storeId: 'gist-cafe', next: 'help', from: 'store' },
    { pathname: '/help', params: { storeId: 'gist-cafe', from: 'store' } },
  ],
  [{ kioskId: 'GK01', token: 'ABCDEFGH' }, '/'],
])('the old connect link %j goes to %j without asking for a code', async (params, destination) => {
  mockParams = params;
  await render(<Connect />);
  expect(screen.getByText(JSON.stringify(destination))).toBeTruthy();
});
