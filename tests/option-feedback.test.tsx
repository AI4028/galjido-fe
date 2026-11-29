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
jest.mock('@/components/voice-controls', () => ({ VoiceControls: () => null }));
const mockAnnounce = jest.fn();
jest.mock('@/providers/app-provider', () => ({
  useApp: () => ({
    connection: { kioskId: 'GK01', storeId: 'cafe' },
    settings: {},
    items: [],
    announce: mockAnnounce,
    updateCart: jest.fn(),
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
