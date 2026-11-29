import { render, screen } from '@testing-library/react-native';
import { Platform } from 'react-native';
import { OrderLines, TotalRow } from '@/components/order-lines';
import { OrderProgress } from '@/components/order-progress';
import { LanguageContext } from '@/lib/i18n';
import type { PricedLine } from '@/lib/types';

jest.mock('@rn-primitives/slot', () => ({ Slot: jest.fn() }));

const originalOS = Platform.OS;
const latte = {
  itemId: 'latte',
  name: '카페라떼',
  qty: 1,
  lineTotal: 4000,
  options: [],
} as unknown as PricedLine;

afterEach(() => {
  Object.defineProperty(Platform, 'OS', { configurable: true, value: originalOS });
});

test('native reads the total and each order line as one phrase', async () => {
  await render(
    <>
      <OrderLines lines={[latte]} />
      <TotalRow total={4000} />
    </>,
  );

  expect(screen.getByLabelText('카페라떼 1개, 4,000원')).toBeTruthy();
  expect(screen.getByLabelText('합계, 4,000원')).toBeTruthy();
});

test('each visible order stage exposes its position and state in reading order', async () => {
  const view = await render(<OrderProgress status="preparing" />);
  expect(
    screen.getAllByLabelText(/^주문 4단계 중/).map((step) => step.props.accessibilityLabel),
  ).toEqual([
    '주문 4단계 중 1단계, 전송, 완료',
    '주문 4단계 중 2단계, 접수, 완료',
    '주문 4단계 중 3단계, 준비 중, 현재 단계',
    '주문 4단계 중 4단계, 준비 완료, 대기',
  ]);

  await view.rerender(
    <LanguageContext.Provider value="en">
      <OrderProgress status="submitted" />
    </LanguageContext.Provider>,
  );
  expect(screen.getByLabelText('Order step 1 of 4, Sent, Current step')).toBeTruthy();

  await view.rerender(<OrderProgress status="picked_up" />);
  expect(screen.getAllByLabelText(/, 완료$/)).toHaveLength(4);
  await view.rerender(<OrderProgress status="failed" />);
  expect(screen.getByLabelText('주문 4단계 중 1단계, 전송 실패')).toBeTruthy();
  await view.rerender(<OrderProgress status="cancelled" />);
  expect(screen.queryByLabelText(/^주문 4단계 중/)).toBeNull();
  expect(screen.getByText('주문 취소')).toBeTruthy();
});

test('web reads a hidden phrase and hides the visible pieces', async () => {
  Object.defineProperty(Platform, 'OS', { configurable: true, value: 'web' });
  await render(
    <LanguageContext.Provider value="en">
      <TotalRow total={4000} />
    </LanguageContext.Provider>,
  );

  expect(screen.getByText('Total, ₩4,000')).toBeTruthy();
  expect(screen.getByText('Total', { includeHiddenElements: true })).not.toBeVisible();
});
