import { translate } from '@/lib/i18n';
import {
  addCartItem,
  estimate,
  optionSummary,
  restoreCart,
  validateItem,
  replaceCartItem,
  removeCartItem,
} from '@/lib/cart';
import type { MenuItem, PricedLine } from '@/lib/types';
const item: MenuItem = {
  id: 'coffee',
  name: '커피',
  description: '',
  category: '커피',
  available: true,
  price: 2500,
  options: [
    {
      id: 'temp',
      name: '온도',
      required: true,
      type: 'single',
      choices: [{ id: 'ice', name: '아이스', priceDelta: 0 }],
    },
    {
      id: 'extra',
      name: '추가',
      required: false,
      type: 'multi',
      maxChoices: 1,
      choices: [
        { id: 'shot', name: '샷', priceDelta: 500 },
        { id: 'milk', name: '우유', priceDelta: 500, available: false },
      ],
    },
  ],
};
test('requires options and rejects sold-out choices and quantities outside backend limits', () => {
  expect(validateItem(item, 1, {})).toContain('온도');
  expect(validateItem(item, 11, { temp: 'ice' })).not.toBeNull();
  expect(validateItem(item, 1, { temp: 'ice', extra: ['milk'] })).not.toBeNull();
  expect(validateItem(item, 1, { temp: 'ice', extra: ['shot', 'shot'] })).not.toBeNull();
  expect(validateItem(item, 1, { temp: ['ice'] })).not.toBeNull();
  expect(validateItem({ ...item, available: false }, 1, { temp: 'ice' })).not.toBeNull();
  expect(validateItem(item, 2, { temp: 'ice', extra: ['shot'] })).toBeNull();
});
test('estimates choice deltas and restores backend choice objects without sending prices', () => {
  expect(estimate(item, 2, { temp: 'ice', extra: ['shot'] })).toBe(6000);
  const lines: PricedLine[] = [
    {
      itemId: 'coffee',
      name: '커피',
      qty: 2,
      lineTotal: 6000,
      options: [
        { optionId: 'temp', choiceId: 'ice', choiceName: '아이스' },
        { optionId: 'extra', choiceId: 'shot', choiceName: '샷' },
      ],
    },
  ];
  expect(restoreCart(lines, [item])).toEqual([
    { itemId: 'coffee', qty: 2, options: { temp: 'ice', extra: ['shot'] } },
  ]);
});

test('editing replaces one line and refuses a stale edit instead of adding a duplicate', () => {
  const original = { itemId: 'coffee', qty: 1, options: { temp: 'ice' } };
  const another = { itemId: 'tea', qty: 1, options: {} };
  const edited = { ...original, qty: 2 };
  expect(replaceCartItem([original, another], 0, original, edited)).toEqual([edited, another]);
  expect(() => replaceCartItem([another], 0, original, edited)).toThrow('장바구니가 변경');
});

test('adding the same menu with the same options adds to that line', () => {
  const iced = { itemId: 'coffee', qty: 1, options: { temp: 'ice', extra: ['shot', 'syrup'] } };
  const hot = { itemId: 'coffee', qty: 1, options: { temp: 'hot' } };
  const again = { itemId: 'coffee', qty: 2, options: { extra: ['syrup', 'shot'], temp: 'ice' } };
  expect(addCartItem([iced, hot], again)).toEqual([{ ...iced, qty: 3 }, hot]);
  expect(addCartItem([iced], hot)).toEqual([iced, hot]);
  // An empty multi choice is the same as no choice.
  const plain = { itemId: 'tea', qty: 1, options: {} };
  expect(addCartItem([plain], { ...plain, options: { extra: [] } })).toEqual([
    { ...plain, qty: 2 },
  ]);
});

test('removing a line keeps other options for the same menu item and rejects a stale target', () => {
  const iced = { itemId: 'coffee', qty: 1, options: { temp: 'ice' } };
  const hot = { itemId: 'coffee', qty: 2, options: { temp: 'hot' } };
  expect(removeCartItem([iced, hot], 1, hot)).toEqual([iced]);
  expect(() => removeCartItem([hot, iced], 1, hot)).toThrow('장바구니가 변경');
});

test('option summaries show the quoted unit adjustment in either language', () => {
  const line: PricedLine = {
    itemId: 'latte',
    name: '라떼',
    qty: 2,
    lineTotal: 12400,
    options: [
      { optionId: 'temp', choiceId: 'ice', choiceName: '아이스', priceDelta: 0 },
      { optionId: 'milk', choiceId: 'oat', choiceName: '오트 우유', priceDelta: 600 },
      { optionId: 'discount', choiceId: 'cup', choiceName: 'Cup', priceDelta: -100 },
      { optionId: 'legacy', choiceId: 'other', choiceName: 'Other' },
    ],
  };
  expect(optionSummary(line, (text) => text)).toBe(
    '아이스 · 오트 우유 (+600원) · Cup (−100원) · Other',
  );
  expect(optionSummary(line, (text) => translate(text, 'en'))).toBe(
    'Iced · Oat milk (+₩600) · Cup (−₩100) · Other',
  );
});
