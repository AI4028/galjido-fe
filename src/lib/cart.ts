import type { CartItem, MenuItem, Options, PricedLine } from './types';
export const money = (value: number) => `${value.toLocaleString('ko-KR')}원`;
export function optionSummary(line: PricedLine, t: (text: string) => string) {
  return line.options
    .map(({ choiceName, priceDelta }) => {
      const name = t(choiceName);
      if (!priceDelta) return name;
      return `${name} (${priceDelta > 0 ? '+' : '−'}${t(money(Math.abs(priceDelta)))})`;
    })
    .join(' · ');
}

export function validateItem(item: MenuItem, qty: number, picked: Options): string | null {
  if (!item.available) return '품절된 메뉴입니다.';
  if (!Number.isInteger(qty) || qty < 1 || qty > 10)
    return '수량은 1개부터 10개까지 선택할 수 있습니다.';
  if (Object.keys(picked).some((key) => !item.options.some((option) => option.id === key)))
    return '알 수 없는 옵션입니다.';
  for (const option of item.options) {
    const raw = picked[option.id];
    if (
      raw !== undefined &&
      (option.type === 'multi' ? !Array.isArray(raw) : typeof raw !== 'string')
    )
      return '옵션 형식을 확인해 주세요.';
    const ids = raw === undefined ? [] : Array.isArray(raw) ? raw : [raw];
    if (option.required && ids.length === 0) return `${option.name} 옵션을 선택해 주세요.`;
    if (
      new Set(ids).size !== ids.length ||
      ids.length > (option.type === 'single' ? 1 : option.maxChoices || option.choices.length)
    )
      return `${option.name} 선택 개수를 확인해 주세요.`;
    if (
      ids.some(
        (id) => !option.choices.some((choice) => choice.id === id && choice.available !== false),
      )
    )
      return '선택할 수 없는 옵션입니다.';
  }
  return null;
}
export function estimate(item: MenuItem, qty: number, picked: Options) {
  return (
    qty *
    (item.price +
      item.options.reduce((sum, option) => {
        const raw = picked[option.id];
        const ids = Array.isArray(raw) ? raw : [raw];
        return (
          sum +
          option.choices
            .filter((choice) => ids.includes(choice.id))
            .reduce((total, choice) => total + choice.priceDelta, 0)
        );
      }, 0))
  );
}
export function restoreCart(lines: PricedLine[], menu: MenuItem[]): CartItem[] {
  return lines.map((line) => {
    const options: Options = {};
    for (const selected of line.options) {
      const multi =
        menu
          .find((item) => item.id === line.itemId)
          ?.options.find((option) => option.id === selected.optionId)?.type === 'multi';
      const old = options[selected.optionId];
      options[selected.optionId] = multi
        ? [...(Array.isArray(old) ? old : []), selected.choiceId]
        : selected.choiceId;
    }
    return { itemId: line.itemId, qty: line.qty, options };
  });
}

/** Adds to the quantity of a line with the same item and options, else appends it. */
export function addCartItem(items: CartItem[], added: CartItem) {
  const key = lineKey(added);
  const index = items.findIndex((item) => lineKey(item) === key);
  if (index < 0) return [...items, added];
  return items.map((item, i) => (i === index ? { ...item, qty: item.qty + added.qty } : item));
}

function lineKey({ itemId, options }: CartItem) {
  const picked = Object.entries(options)
    .map(([id, raw]) => [id, Array.isArray(raw) ? [...raw].sort() : [raw]] as const)
    .filter(([, ids]) => ids.length)
    .sort(([a], [b]) => a.localeCompare(b));
  return JSON.stringify([itemId, picked]);
}

// Fail closed if another edit removed or reordered the line while its editor was open.
export function replaceCartItem(
  items: CartItem[],
  index: number,
  original: CartItem,
  next: CartItem,
) {
  assertCartLine(items, index, original);
  return items.map((item, i) => (i === index ? next : item));
}

export function removeCartItem(items: CartItem[], index: number, original: CartItem) {
  assertCartLine(items, index, original);
  return items.filter((_, i) => i !== index);
}

function assertCartLine(items: CartItem[], index: number, original: CartItem) {
  if (!Number.isInteger(index) || JSON.stringify(items[index]) !== JSON.stringify(original))
    throw new Error('장바구니가 변경되었습니다. 장바구니에서 수정할 메뉴를 다시 선택해 주세요.');
}
