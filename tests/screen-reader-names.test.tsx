import { fireEvent, render, renderHook, screen } from '@testing-library/react-native';
import { ShoppingBag } from 'lucide-react-native';
import { Platform, Text } from 'react-native';
import { AppNavigation } from '@/components/app-navigation';
import { EmptyState } from '@/components/brand';
import { SegmentedControl, TabPanel } from '@/components/ui/segmented-control';
import { documentTitle, useDocumentTitle } from '@/lib/document-title';

jest.mock('@rn-primitives/slot', () => ({ Slot: jest.fn() }));
jest.mock('expo-router', () => ({
  router: { navigate: jest.fn() },
  usePathname: () => '/orders',
  // Link: hands its href to the child and navigates on press, like expo-router's.
  Link: ({ href, children }: { href: string; children: React.ReactElement }) => {
    const { cloneElement } = require('react');
    return cloneElement(children, {
      href,
      onPress: () => require('expo-router').router.navigate(href),
    });
  },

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
  // Real links: each has its address (so it can open in a new tab too).
  expect(screen.getByRole('link', { name: '북마크' }).props.href).toBe('/saved');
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

test('an empty page message is a level-2 heading right under the page title', async () => {
  await render(
    <EmptyState icon={ShoppingBag} title="담긴 메뉴가 없어요" description="메뉴를 담아 주세요." />,
  );
  expect(screen.getByRole('heading', { name: '담긴 메뉴가 없어요' }).props['aria-level']).toBe(2);
});

test('on web, a hint reaches screen readers as the description', async () => {
  onWeb();
  const { Button } = jest.requireActual('@/components/ui/button');
  await render(
    <Button accessibilityLabel="검색 열기" accessibilityHint="검색어 입력 창을 열어요.">
      <Text>검색</Text>
    </Button>,
  );
  const button = screen.getByRole('button', { name: '검색 열기' });
  const hint = screen.getByText('검색어 입력 창을 열어요.', { includeHiddenElements: true });
  expect(button.props['aria-describedby']).toBe(hint.props.nativeID);
});

test('web tabs are one Tab stop, point at their panel, and the panel names the chosen tab', async () => {
  onWeb();
  const onChange = jest.fn();
  await render(
    <>
      <SegmentedControl
        tabs
        value="places"
        onChange={onChange}
        label="저장한 항목 종류"
        panelId="saved-panel"
        options={[
          { value: 'places', label: '매장' },
          { value: 'menus', label: '메뉴' },
        ]}
      />
      <TabPanel id="saved-panel" selected="places">
        <Text>저장한 매장</Text>
      </TabPanel>
    </>,
  );
  const places = screen.getByRole('tab', { name: '매장' });
  const menus = screen.getByRole('tab', { name: '메뉴' });
  expect(places.props.tabIndex).toBe(0);
  expect(menus.props.tabIndex).toBe(-1); // reached with the arrow keys instead
  expect(places.props.id).toBe('saved-panel-tab-places');
  expect(places.props['aria-controls']).toBe('saved-panel');
  const panel = screen.getByText('저장한 매장').parent!;
  expect(panel.props.role).toBe('tabpanel');
  expect(panel.props.id).toBe('saved-panel');
  expect(panel.props['aria-labelledby']).toBe('saved-panel-tab-places');
});

test('web radios are one Tab stop: only the chosen option', async () => {
  onWeb();
  await render(
    <SegmentedControl
      value="en"
      onChange={jest.fn()}
      label="언어 선택"
      options={[
        { value: 'ko', label: '한국어' },
        { value: 'en', label: 'English' },
      ]}
    />,
  );
  expect(screen.getByRole('radio', { name: 'English' }).props.tabIndex).toBe(0);
  expect(screen.getByRole('radio', { name: '한국어' }).props.tabIndex).toBe(-1);
});
