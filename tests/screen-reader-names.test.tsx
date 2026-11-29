import { fireEvent, render, renderHook, screen } from '@testing-library/react-native';
import { Platform } from 'react-native';
import { AppNavigation } from '@/components/app-navigation';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { documentTitle, useDocumentTitle } from '@/lib/document-title';

jest.mock('@rn-primitives/slot', () => ({ Slot: jest.fn() }));
jest.mock('expo-router', () => ({
  router: { navigate: jest.fn() },
  usePathname: () => '/orders',
  useFocusEffect: (effect: () => void | (() => void)) =>
    require('react').useEffect(effect, [effect]),
}));
jest.mock('@/providers/app-provider', () => ({
  useApp: () => ({ settings: { language: 'ko', assistance: 'none', exploreMode: 'list' } }),
}));

const originalOS = Platform.OS;
function onWeb() {
  Object.defineProperty(Platform, 'OS', { configurable: true, value: 'web' });
}

afterEach(() => {
  Object.defineProperty(Platform, 'OS', { configurable: true, value: originalOS });
  delete (global as { document?: unknown }).document;
});

test('a control that switches content reads as tabs, a preference as radio buttons', async () => {
  const options = [
    { value: 'places', label: '매장' },
    { value: 'menus', label: '메뉴' },
  ] as const;
  const view = await render(
    <SegmentedControl
      tabs
      value="places"
      onChange={jest.fn()}
      label="저장한 항목 종류"
      options={options}
    />,
  );
  expect(screen.getByLabelText('저장한 항목 종류').props.accessibilityRole).toBe('tablist');
  expect(screen.getByRole('tab', { name: '매장' }).props.accessibilityState).toMatchObject({
    selected: true,
  });
  expect(screen.queryByRole('radio')).toBeNull();

  await view.rerender(
    <SegmentedControl value="places" onChange={jest.fn()} label="보기 방식" options={options} />,
  );
  expect(screen.getByLabelText('보기 방식').props.accessibilityRole).toBe('radiogroup');
  expect(screen.getByRole('radio', { name: '매장' }).props.accessibilityState).toMatchObject({
    checked: true,
  });
});

test('web bottom navigation is a landmark of links with the current page marked', async () => {
  onWeb();
  await render(<AppNavigation />);
  expect(screen.queryByRole('tab')).toBeNull();
  const orders = screen.getByRole('link', { name: '주문내역' });
  expect(orders.props['aria-current']).toBe('page');
  expect(screen.getByRole('link', { name: '홈' }).props['aria-current']).toBeUndefined();
  await fireEvent.press(screen.getByRole('link', { name: '북마크' }));
  expect(require('expo-router').router.navigate).toHaveBeenCalledWith('/saved');
});

test('native bottom navigation keeps tab bar semantics', async () => {
  await render(<AppNavigation />);
  expect(screen.getByRole('tab', { name: '주문내역' }).props.accessibilityState).toMatchObject({
    selected: true,
  });
});

test('each page names the browser tab after its own title', async () => {
  expect(documentTitle('장바구니')).toBe('장바구니 - 갈지도');
  expect(documentTitle('  ')).toBe('갈지도');
  expect(documentTitle('갈지도')).toBe('갈지도');
  expect(documentTitle('Cart', 'Galjido')).toBe('Cart - Galjido');

  onWeb();
  const page = { title: '갈지도' };
  Object.defineProperty(global, 'document', { configurable: true, value: page });
  const { rerender } = await renderHook(({ title }: { title: string }) => useDocumentTitle(title), {
    initialProps: { title: '장바구니' },
  });
  expect(page.title).toBe('장바구니 - 갈지도');
  await rerender({ title: '주문을 보냈어요' });
  expect(page.title).toBe('주문을 보냈어요 - 갈지도');
});

test('on web, a hint reaches screen readers as the description', async () => {
  onWeb();
  const { Button } = jest.requireActual('@/components/ui/button');
  const { Text } = jest.requireActual('react-native');
  await render(
    <Button accessibilityLabel="검색 열기" accessibilityHint="검색어 입력 창을 열어요.">
      <Text>검색</Text>
    </Button>,
  );
  const button = screen.getByRole('button', { name: '검색 열기' });
  const hint = screen.getByText('검색어 입력 창을 열어요.', { includeHiddenElements: true });
  expect(button.props['aria-describedby']).toBe(hint.props.nativeID);
});
