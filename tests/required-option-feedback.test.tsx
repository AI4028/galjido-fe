import { fireEvent, render, screen } from '@testing-library/react-native';
import { ItemOptionsSheet } from '@/components/item-options-sheet';
import type { MenuItem, Store } from '@/lib/types';

jest.mock('@rn-primitives/slot', () => ({ Slot: jest.fn() }));
jest.mock('@/components/ui/dialog', () => {
  const { View, Text } = require('react-native');
  return { Dialog: View, DialogContent: View, DialogDescription: Text, DialogTitle: Text };
});
jest.mock('@/components/voice-controls', () => ({ VoiceControls: () => null }));
const mockUpdateCart = jest.fn().mockResolvedValue(undefined);
jest.mock('@/providers/app-provider', () => ({
  useApp: () => ({
    connection: { kioskId: 'GK01', storeId: 'cafe' },
    settings: {},
    items: [],
    updateCart: mockUpdateCart,
  }),
}));

test('missing choices name the first invalid group and keep the add action available for retry', async () => {
  const item: MenuItem = {
    id: 'coffee',
    name: '커피',
    category: '커피',
    description: '',
    price: 1000,
    available: true,
    options: [
      {
        id: 'temp',
        name: '온도',
        type: 'single',
        required: true,
        choices: [{ id: 'hot', name: '따뜻하게', priceDelta: 0 }],
      },
      {
        id: 'size',
        name: '크기',
        type: 'single',
        required: true,
        choices: [{ id: 'small', name: '작게', priceDelta: 0 }],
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
  await render(<ItemOptionsSheet store={store} item={item} onClose={jest.fn()} />);
  const add = () => fireEvent.press(screen.getByText('1개 · 1,000원 담기'));
  await add();
  expect(screen.getByRole('header', { name: '온도 옵션을 선택해 주세요.' })).toBeTruthy();
  expect(screen.queryByRole('alert')).toBeNull();
  await fireEvent.press(screen.getByRole('radio', { name: '따뜻하게' }));
  await add();
  expect(screen.getByRole('header', { name: '크기 옵션을 선택해 주세요.' })).toBeTruthy();
  expect(mockUpdateCart).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByRole('radio', { name: '작게' }));
  await add();
  expect(mockUpdateCart).toHaveBeenCalledWith(
    [{ itemId: 'coffee', qty: 1, options: { temp: 'hot', size: 'small' } }],
    'cafe',
  );
});
