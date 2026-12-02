import { menuDescription } from '@/lib/catalog';
import { useRef, useState, type ComponentRef } from 'react';
import { AccessibilityInfo, Platform, ScrollView, View } from 'react-native';
import { Circle, CircleCheck, Square, SquareCheck } from 'lucide-react-native';
import { Problem } from './feedback';
import { QuantityStepper } from './menu-controls';
import { Button } from './ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from './ui/dialog';
import { Icon } from './ui/icon';
import { Text } from './ui/text';
import { VoiceControls } from './voice-controls';
import { errorMessage } from '@/lib/api';
import { estimate, money, replaceCartItem, validateItem } from '@/lib/cart';
import { translate, useTranslation } from '@/lib/i18n';
import type { CartItem, MenuItem, Options, Store } from '@/lib/types';
import { cn } from '@/lib/utils';
import { spokenQuantity, voiceSelection } from '@/lib/voice';
import { useApp } from '@/providers/app-provider';

export type CartEdit = { index: number; original: CartItem };
// Appended to every other message so the live region re-reads repeated text.
const noBreakSpace = String.fromCharCode(0xa0);

function recognizeOptions(item: MenuItem, text: string, current: Options): Options {
  const normalized = text.toLowerCase().replace(/\s/g, '');
  const selection = voiceSelection(text, []);
  const next = { ...current };
  for (const group of item.options) {
    const matched = group.choices.filter(
      (choice) =>
        choice.available !== false &&
        (selection.options[group.id] === choice.id ||
          [choice.name, translate(choice.name, 'en')].some((name) =>
            normalized.includes(name.toLowerCase().replace(/\s/g, '')),
          )),
    );
    const first = matched[0];
    if (!first) continue;
    if (group.type === 'multi') {
      const previous = next[group.id];
      const ids = [
        ...new Set([
          ...(Array.isArray(previous) ? previous : []),
          ...matched.map((choice) => choice.id),
        ]),
      ];
      if (ids.length <= (group.maxChoices || group.choices.length)) next[group.id] = ids;
    } else next[group.id] = first.id;
  }
  return next;
}

export function ItemOptionsSheet({
  store,
  item,
  edit,
  speech = '',
  onClose,
}: {
  store: Store;
  item: MenuItem;
  edit?: CartEdit;
  speech?: string;
  onClose: () => void;
}) {
  const app = useApp();
  const { language, t } = useTranslation();
  const description = menuDescription(item, language);
  const [options, setOptions] = useState<Options>(
    () => edit?.original.options ?? recognizeOptions(item, speech, {}),
  );
  const [qty, setQty] = useState(() =>
    Math.max(1, Math.min(10, edit?.original.qty ?? voiceSelection(speech, []).qty)),
  );
  const [changeFeedback, setChangeFeedback] = useState({ text: '', count: 0 });
  const [missing, setMissing] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [sessionToReplace, setSessionToReplace] = useState<string | null>(null);
  const savingRef = useRef(false);
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const groupHeaders = useRef<Record<string, ComponentRef<typeof View> | null>>({});
  const groupPositions = useRef<Record<string, number>>({});
  const name = language === 'en' ? item.nameEn || item.name : item.name;
  const newStoreName = language === 'en' ? store.nameEn || store.name : store.name;
  const orderReady =
    item.available &&
    !store.orderingPaused &&
    store.hasOrderTerminal !== false &&
    !app.pendingSubmission;
  const blocked = app.busy || saving;
  const estimated = money(estimate(item, qty, options));

  // Each change is read as one short phrase from the sheet's own live region:
  // what changed and the new amount, not the whole sheet again. The screen's
  // notice is behind the dialog and hidden from screen readers while it is open.
  function tell(message: string) {
    if (Platform.OS === 'web')
      setChangeFeedback((previous) => ({ text: message, count: previous.count + 1 }));
    else AccessibilityInfo.announceForAccessibility(message);
  }

  function changeQuantity(value: number) {
    setQty(value);
    tell(`${t(`${value}개`)}, ${t(money(estimate(item, value, options)))}`);
  }

  function focusGroup(id: string) {
    scroll.current?.scrollTo({ y: groupPositions.current[id] ?? 0 });
    requestAnimationFrame(() => {
      const header = groupHeaders.current[id];
      if (Platform.OS === 'web') header?.focus();
      else if (header) AccessibilityInfo.sendAccessibilityEvent(header, 'focus');
    });
  }

  async function save(changeStore = false) {
    if (savingRef.current || !orderReady || app.busy) return;
    const required = item.options.find((group) => {
      const value = options[group.id];
      return group.required && (!value || value.length === 0);
    });
    if (required) {
      setError('');
      setMissing(required.id);
      focusGroup(required.id);
      return;
    }
    const validation = validateItem(item, qty, options);
    if (validation) {
      setMissing('');
      setError(validation);
      return;
    }
    setError('');
    const otherSession = app.connection?.storeId !== store.storeId ? app.connection : null;
    if (changeStore && sessionToReplace !== app.connection?.sessionId) {
      setSessionToReplace(null);
      setError('장바구니가 변경되었어요. 다시 확인해 주세요.');
      return;
    }
    if (otherSession && !changeStore) {
      setSessionToReplace(otherSession.sessionId);
      return;
    }
    savingRef.current = true;
    setSaving(true);
    try {
      const line = { itemId: item.id, qty, options };
      const next = edit
        ? replaceCartItem(app.items, edit.index, edit.original, line)
        : otherSession
          ? [line]
          : [...app.items, line];
      // Another store's cart is replaced (its session ends once the new cart is saved).
      if (otherSession)
        await app.updateCart(next, store.storeId, undefined, otherSession.sessionId);
      else await app.updateCart(next, store.storeId);
      onClose();
    } catch (reason) {
      setError(errorMessage(reason));
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  function onTranscript(text: string) {
    if (blocked) return true;
    const next = recognizeOptions(item, text, options);
    const quantity = spokenQuantity(text.trim());
    if (JSON.stringify(next) !== JSON.stringify(options) || quantity !== undefined) {
      setOptions(next);
      if (next[missing]?.length) setMissing('');
      if (quantity !== undefined) setQty(Math.max(1, Math.min(10, quantity)));
      app.announce('옵션을 선택했어요. 확인 후 담기라고 말해 주세요.');
      return true;
    }
    if (
      /^\s*(장바구니에\s*)?(담아\s*(줘|주세요)?|담기|넣어\s*(줘|주세요)?|변경 내용 저장|수정 완료|add(?: (?:it |this )?to (?:the |my )?cart)?|save(?: changes)?)[.!?]?\s*$/i.test(
        text,
      )
    ) {
      void save();
      return true;
    }
    if (/^\s*(뒤로|닫기|취소|back|close|cancel)[.!?]?\s*$/i.test(text)) {
      onClose();
      return true;
    }
    return false;
  }

  const close = () => {
    if (savingRef.current) return;
    if (sessionToReplace !== null) {
      setSessionToReplace(null);
      setError('');
    } else onClose();
  };

  if (sessionToReplace !== null) {
    return (
      <Dialog
        open
        onOpenChange={(open) => {
          if (!open) close();
        }}
      >
        <DialogContent key="store-change" presentation="sheet">
          <DialogTitle>장바구니의 매장과 선택한 매장이 달라요</DialogTitle>
          <ScrollView className="shrink" contentContainerClassName="gap-3">
            <DialogDescription>
              {newStoreName} · {t('새 매장으로 바꾸면 기존 장바구니가 비워져요.')}
            </DialogDescription>
            {!!error && <Problem message={error} />}
            <Button variant="outline" disabled={blocked} onPress={close}>
              <Text>기존 장바구니 유지</Text>
            </Button>
            <Button disabled={blocked || !orderReady} onPress={() => void save(true)}>
              <Text>비우고 이 메뉴 담기</Text>
            </Button>
            {app.settings.voiceInput && (
              <VoiceControls
                onTranscript={(text) => {
                  if (blocked) return true;
                  const command = text
                    .trim()
                    .replace(/[.!?]+$/, '')
                    .toLowerCase();
                  if (command === t('비우고 이 메뉴 담기').toLowerCase()) void save(true);
                  else if (
                    [t('기존 장바구니 유지').toLowerCase(), t('취소').toLowerCase()].includes(
                      command,
                    )
                  )
                    close();
                  return true;
                }}
              />
            )}
          </ScrollView>
        </DialogContent>
      </Dialog>
    );
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      {/* The menu description is read once, after the title, instead of again with
          every re-announcement of the dialog while choosing options. */}
      <DialogContent presentation="sheet" className="gap-3" linkDescription={false}>
        <DialogTitle>{edit ? '담긴 메뉴 수정' : <>{name}</>}</DialogTitle>
        <ScrollView
          ref={scroll}
          keyboardShouldPersistTaps="handled"
          className="shrink"
          contentContainerClassName="gap-4 pb-2"
        >
          {edit ? (
            <DialogDescription>
              {name} · {t('옵션과 수량을 바꿔요.')}
            </DialogDescription>
          ) : (
            <View className="gap-1">
              {!!description && <DialogDescription>{description}</DialogDescription>}
              <Text className="text-lg font-bold">{money(item.price)}</Text>
            </View>
          )}
          {store.hasOrderTerminal === false && (
            <Problem message="이 매장은 휴대폰 주문을 받을 수 없어요. 매장 직원에게 문의해 주세요." />
          )}
          {!item.available && <Problem message="지금은 품절이에요" />}
          {store.orderingPaused && <Problem message="지금은 주문을 받지 않고 있어요" />}
          {!!error && <Problem message={error} />}
          {item.options.map((group) => {
            const invalid = missing === group.id;
            const selectedValue = options[group.id];
            const ids = Array.isArray(selectedValue)
              ? selectedValue
              : selectedValue
                ? [selectedValue]
                : [];
            const limit = group.maxChoices || group.choices.length;
            return (
              <View
                key={group.id}
                className="gap-2"
                onLayout={(event) => {
                  groupPositions.current[group.id] = event.nativeEvent.layout.y;
                }}
              >
                <View
                  ref={(node) => {
                    groupHeaders.current[group.id] = node;
                  }}
                  accessible
                  accessibilityRole="header"
                  // Under the sheet title (level 2).
                  aria-level={3}
                  accessibilityLabel={
                    invalid ? t(`${group.name} 옵션을 선택해 주세요.`) : undefined
                  }
                  tabIndex={-1}
                >
                  <View className="flex-row flex-wrap items-baseline gap-x-2">
                    <Text className={cn('font-bold', invalid && 'text-destructive')}>
                      {group.name}
                    </Text>
                    <Text
                      variant="small"
                      className={cn('font-bold', invalid && 'text-destructive')}
                    >
                      {group.required ? (group.type === 'single' ? '필수 1개' : '필수') : '선택'}
                    </Text>
                  </View>
                  {invalid && (
                    <Text className="text-destructive">{`${group.name} 옵션을 선택해 주세요.`}</Text>
                  )}
                </View>
                <View
                  className="gap-2"
                  accessibilityRole={group.type === 'single' ? 'radiogroup' : undefined}
                  accessibilityLabel={t(group.name)}
                >
                  {group.choices.map((choice) => {
                    const selected = ids.includes(choice.id);
                    const unavailable = choice.available === false;
                    const disabled =
                      blocked ||
                      (unavailable && !(selected && (group.type === 'multi' || !group.required)));
                    return (
                      <Button
                        key={choice.id}
                        // Selected is filled (inverted) with a ticked icon, so it stands
                        // apart from the outlined choices in every theme.
                        variant={selected ? 'default' : 'outline'}
                        className={cn(
                          'min-h-14 w-full justify-between rounded-xl border-2 px-3',
                          selected ? 'border-primary' : 'border-border',
                          invalid && 'border-destructive',
                        )}
                        disabled={disabled}
                        accessibilityRole={group.type === 'multi' ? 'checkbox' : 'radio'}
                        accessibilityState={{ checked: selected, disabled }}
                        accessibilityLabel={[
                          t(choice.name),
                          choice.priceDelta ? t(money(choice.priceDelta)) : '',
                          unavailable ? t('품절') : '',
                        ]
                          .filter(Boolean)
                          .join(', ')}
                        onPress={() => {
                          const next = { ...options };
                          if (group.type === 'multi') {
                            if (!selected && ids.length >= limit) {
                              tell(`${t('최대')} ${t(`${limit}개`)}`);
                              return;
                            }
                            next[group.id] = selected
                              ? ids.filter((id) => id !== choice.id)
                              : [...ids, choice.id];
                          } else if (selected && !group.required) delete next[group.id];
                          else next[group.id] = choice.id;
                          setOptions(next);
                          if (next[missing]?.length) setMissing('');
                          setError('');
                          const value = next[group.id];
                          const chosen = Array.isArray(value)
                            ? value.includes(choice.id)
                            : value === choice.id;
                          tell(
                            `${t(choice.name)} ${t(chosen ? '선택됨' : '선택 해제됨')}, ${t(money(estimate(item, qty, next)))}`,
                          );
                        }}
                      >
                        <Icon
                          as={
                            group.type === 'single'
                              ? selected
                                ? CircleCheck
                                : Circle
                              : selected
                                ? SquareCheck
                                : Square
                          }
                          size={24}
                          className={selected ? 'text-primary-foreground' : 'text-foreground'}
                          accessible={false}
                        />
                        <View className="min-w-0 flex-1">
                          <Text
                            className={cn(
                              'text-left',
                              selected ? 'text-primary-foreground' : 'text-foreground',
                            )}
                          >
                            {choice.name}
                          </Text>
                          {unavailable && (
                            <Text variant="small" className="text-left">
                              품절
                            </Text>
                          )}
                        </View>
                        <Text
                          translate={false}
                          className={cn(
                            'text-right text-lg font-bold',
                            selected ? 'text-primary-foreground' : 'text-foreground',
                          )}
                        >
                          {choice.priceDelta >= 0 ? '+' : '−'}
                          {t(money(Math.abs(choice.priceDelta)))}
                        </Text>
                      </Button>
                    );
                  })}
                </View>
              </View>
            );
          })}
          {app.settings.voiceInput && <VoiceControls onTranscript={onTranscript} />}
        </ScrollView>
        <View className="gap-2 border-t border-border pt-2">
          <Text className="font-bold">수량</Text>
          <QuantityStepper qty={qty} onChange={changeQuantity} disabled={blocked} />
          {Platform.OS === 'web' && (
            <Text className="sr-only" aria-live="polite" aria-atomic translate={false}>
              {/* Every other message ends in a no-break space, so repeats are read again. */}
              {changeFeedback.text &&
                `${changeFeedback.text}${changeFeedback.count % 2 ? noBreakSpace : ''}`}
            </Text>
          )}
          <Button
            size="lg"
            variant={missing ? 'secondary' : 'default'}
            disabled={blocked || !orderReady}
            onPress={() => void save()}
          >
            <Text className="shrink text-center">
              {`${t(`${qty}개`)} · ${t(estimated)} ${t(edit ? '수정 완료' : '담기')}`}
            </Text>
          </Button>
        </View>
      </DialogContent>
    </Dialog>
  );
}
