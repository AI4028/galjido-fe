import { fireEvent, render, screen } from '@testing-library/react-native';
import { AccessibilityInfo, Platform } from 'react-native';
import { ItemOptionsSheet } from '@/components/item-options-sheet';
import type { MenuItem, Store } from '@/lib/types';

jest.mock('@rn-primitives/slot', () => ({ Slot: jest.fn() }));
jest.mock('@/components/ui/dialog', () => {
  const { View, Text } = require('react-native');
  return {
    Dialog: View,
    DialogContent: (props: { linkDescription?: boolean; children: React.ReactNode }) => {
      mockDialog.linkDescription = props.linkDescription;
      return <View>{props.children}</View>;
    },
    DialogDescription: Text,
    DialogTitle: Text,
  };
});
const mockAnnounce = jest.fn();
const mockUpdateCart = jest.fn();
let mockSessionId = 'original-session';
jest.mock('@/providers/app-provider', () => ({
  useApp: () => ({
    connection: { kioskId: 'GK01', storeId: 'cafe', sessionId: mockSessionId },
    settings: {},
    items: [{ itemId: 'coffee', qty: 1, options: {} }],
    announce: mockAnnounce,
    updateCart: mockUpdateCart,
  }),
}));
const mockDialog: { linkDescription?: boolean } = {};
const noBreakSpace = String.fromCharCode(0xa0);

const item: MenuItem = {
  id: 'latte',
  name: '라떼',
  category: '커피',
  description: '우유가 들어간 부드러운 커피',
  price: 4000,
  available: true,
  options: [
    {
      id: 'extra',
      name: '추가',
      type: 'multi',
      required: false,
      maxChoices: 1,
      choices: [
        { id: 'shot', name: '샷 추가', priceDelta: 500 },
        { id: 'syrup', name: '시럽 추가', priceDelta: 300 },
      ],
    },
  ],
};
const store: Store = {
  storeId: 'cafe',
  name: '카페',
  address: '',
  accessibility: {},
  menu: [item],
};

const originalOS = Platform.OS;
afterEach(() => {
  Object.defineProperty(Platform, 'OS', { configurable: true, value: originalOS });
  jest.restoreAllMocks();
  mockSessionId = 'original-session';
  mockUpdateCart.mockReset();
});

test('native says only what changed and the new amount', async () => {
  const announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility');
  await render(<ItemOptionsSheet store={store} item={item} onClose={jest.fn()} />);
  expect(mockDialog.linkDescription).toBe(false);

  await fireEvent.press(screen.getByRole('checkbox', { name: '샷 추가, 500원' }));
  expect(announce).toHaveBeenLastCalledWith('샷 추가 선택됨, 4,500원');
  await fireEvent.press(screen.getByRole('checkbox', { name: '시럽 추가, 300원' }));
  expect(announce).toHaveBeenLastCalledWith('최대 1개');
  await fireEvent.press(screen.getByRole('checkbox', { name: '샷 추가, 500원' }));
  expect(announce).toHaveBeenLastCalledWith('샷 추가 선택 해제됨, 4,000원');
  await fireEvent.press(screen.getByLabelText('수량 늘리기'));
  expect(announce).toHaveBeenLastCalledWith('2개, 8,000원');
  // The limit message stays in the sheet instead of the screen behind the dialog.
  expect(mockAnnounce).not.toHaveBeenCalled();
});

test('the stepper shows the number and reads it with its counter', async () => {
  await render(<ItemOptionsSheet store={store} item={item} onClose={jest.fn()} />);
  await fireEvent.press(screen.getByLabelText('수량 늘리기'));
  expect(screen.getByText('2')).toBeTruthy();
  expect(screen.getByLabelText('2개')).toBeTruthy();
});

test('web reads each change from the sheet live region, the same text again too', async () => {
  Object.defineProperty(Platform, 'OS', { configurable: true, value: 'web' });
  await render(<ItemOptionsSheet store={store} item={item} onClose={jest.fn()} />);
  // Exact text, without trimming, so the repeat marker is visible.
  const exact = { normalizer: (text: string) => text };

  await fireEvent.press(screen.getByRole('checkbox', { name: '샷 추가, 500원' }));
  const chosen = screen.getByText(`샷 추가 선택됨, 4,500원${noBreakSpace}`, exact);
  expect(chosen.props['aria-live']).toBe('polite');
  await fireEvent.press(screen.getByRole('checkbox', { name: '시럽 추가, 300원' }));
  expect(screen.getByText('최대 1개', exact)).toBeTruthy();
  // Pressing again changes the text node, so the same message is read again.
  await fireEvent.press(screen.getByRole('checkbox', { name: '시럽 추가, 300원' }));
  expect(screen.getByText(`최대 1개${noBreakSpace}`, exact)).toBeTruthy();
});

test('adding at another store preserves the old cart until replacement is confirmed', async () => {
  const close = jest.fn();
  const destination = { ...store, storeId: 'second', name: '두 번째 카페' };
  await render(<ItemOptionsSheet store={destination} item={item} onClose={close} />);
  await fireEvent.press(screen.getByRole('checkbox', { name: '샷 추가, 500원' }));
  await fireEvent.press(screen.getByLabelText('수량 늘리기'));
  const add = () => screen.getByRole('button', { name: /담기$/ });
  await fireEvent.press(add());
  expect(screen.getByText(/두 번째 카페/)).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: '기존 장바구니 유지' }));
  expect(mockUpdateCart).not.toHaveBeenCalled();
  expect(close).not.toHaveBeenCalled();
  await fireEvent.press(add());
  expect(mockUpdateCart).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByRole('button', { name: '비우고 이 메뉴 담기' }));
  expect(mockUpdateCart).toHaveBeenCalledTimes(1);
  expect(mockUpdateCart).toHaveBeenCalledWith(
    [{ itemId: 'latte', qty: 2, options: { extra: ['shot'] } }],
    'second',
    undefined,
    'original-session',
  );
  expect(close).toHaveBeenCalledTimes(1);
});

test('a confirmation for an old session cannot replace a newly connected cart', async () => {
  const destination = { ...store, storeId: 'second' };
  const sheet = () => <ItemOptionsSheet store={destination} item={item} onClose={jest.fn()} />;
  await render(sheet());
  await fireEvent.press(screen.getByRole('button', { name: /담기$/ }));
  mockSessionId = 'new-session';
  await screen.rerender(sheet());
  await fireEvent.press(screen.getByRole('button', { name: '비우고 이 메뉴 담기' }));
  expect(mockUpdateCart).not.toHaveBeenCalled();
  expect(screen.getByText('장바구니가 변경되었어요. 다시 확인해 주세요.')).toBeTruthy();
});
