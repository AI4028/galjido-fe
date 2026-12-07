import { Fragment, type ComponentRef, useCallback, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Platform, View } from 'react-native';
import { router, useFocusEffect, usePathname } from 'expo-router';
import { ShoppingBag, Trash2 } from 'lucide-react-native';
import { EmptyState } from './brand';
import { OrderingPaused, Problem, SubmissionRecovery } from './feedback';
import { ItemOptionsSheet, type CartEdit } from './item-options-sheet';
import { CartLineSummary, QuantityStepper } from './menu-controls';
import { CatalogThumbnail } from './catalog-thumbnail';
import { NavLink, Screen } from './screen';
import { Button } from './ui/button';
import { Card, CardContent } from './ui/card';
import { Dialog, DialogContent, DialogTitle } from './ui/dialog';
import { Icon } from './ui/icon';
import { Text } from './ui/text';
import { errorMessage } from '@/lib/api';
import { money, removeCartItem, replaceCartItem } from '@/lib/cart';
import { useTranslation } from '@/lib/i18n';
import type { PricedLine } from '@/lib/types';
import { useApp } from '@/providers/app-provider';

export function CartScreen({
  initialEdit,
  initialItemId,
  initialStoreId,
}: {
  initialEdit?: string;
  initialItemId?: string;
  initialStoreId?: string;
}) {
  const app = useApp();
  const { language, t } = useTranslation();
  const [edit, setEdit] = useState<CartEdit | null>(null);
  const [remove, setRemove] = useState<(CartEdit & { line: PricedLine; storeId?: string }) | null>(
    null,
  );
  const [removedIndex, setRemovedIndex] = useState<number | null>(null);
  const removalResult = useRef<ComponentRef<typeof View>>(null);
  const cartFocused = useRef(false);
  const [removeError, setRemoveError] = useState('');
  const [error, setError] = useState('');
  const [checking, setChecking] = useState(false);
  const isCart = usePathname() === '/cart';
  useFocusEffect(
    useCallback(() => {
      cartFocused.current = true;
      return () => {
        cartFocused.current = false;
        setEdit(null);
        setRemove(null);
        setRemovedIndex(null);
      };
    }, []),
  );
  useEffect(() => {
    if (removedIndex === null || Platform.OS === 'web') return;
    const frame = requestAnimationFrame(() => {
      if (removalResult.current)
        AccessibilityInfo.sendAccessibilityEvent(removalResult.current, 'focus');
    });
    return () => cancelAnimationFrame(frame);
  }, [removedIndex]);

  const didOpenInitial = useRef(false);
  const storeId = app.connection?.storeId ?? app.store?.storeId;
  const storeName =
    app.store && (language === 'en' ? app.store.nameEn || app.store.name : app.store.name);
  const itemToEdit = app.store?.menu?.find((item) => item.id === edit?.original.itemId);
  const photoOf = (itemId: string) => app.store?.menu?.find((item) => item.id === itemId)?.imageUrl;
  const qty = app.items.reduce((sum, line) => sum + line.qty, 0);
  const disabled = app.busy || checking || !!app.pendingSubmission;
  const menuHref = storeId
    ? { pathname: '/menu' as const, params: { storeId } }
    : ('/menu' as const);

  useEffect(() => {
    if (!isCart || initialEdit === undefined || didOpenInitial.current || !app.ready || app.busy)
      return;
    didOpenInitial.current = true;
    const index = Number(initialEdit);
    const original = app.items[index];
    if (
      initialEdit.trim() &&
      Number.isInteger(index) &&
      original?.itemId === initialItemId &&
      original &&
      (!initialStoreId || initialStoreId === storeId)
    ) {
      const item = app.store?.menu?.find((entry) => entry.id === original.itemId);
      if (item) {
        setEdit({ index, original });
        return;
      }
    }
    setError('수정할 메뉴를 장바구니에서 다시 선택해 주세요.');
  }, [
    isCart,
    initialEdit,
    initialItemId,
    initialStoreId,
    storeId,
    app.ready,
    app.busy,
    app.items,
    app.store,
  ]);

  async function review() {
    setChecking(true);
    setError('');
    try {
      await app.updateCart(app.items, storeId);
      router.push('/review');
    } catch (reason) {
      setError(errorMessage(reason));
    } finally {
      setChecking(false);
    }
  }

  async function adjustQuantity(index: number, value: number) {
    const original = app.items[index];
    if (!original) return;
    setRemovedIndex(null);
    setError('');
    try {
      await app.updateCart(
        replaceCartItem(app.items, index, original, { ...original, qty: value }),
        storeId,
        // The new quantity and total are on screen; only screen readers need this.
        (cart) => {
          const line = cart.lines[index];
          if (!line)
            return { spokenMessage: `장바구니가 변경되었습니다. 합계 ${money(cart.total)}` };
          const name = language === 'en' ? line.nameEn || line.name : line.name;
          return {
            spokenMessage: `${name}, ${t(`${line.qty}개`)}. ${t('합계')} ${t(money(cart.total))}`,
          };
        },
      );
    } catch (reason) {
      setError(errorMessage(reason));
    }
  }

  async function confirmRemoval() {
    if (!remove || disabled) return;
    setRemoveError('');
    try {
      if (remove.storeId !== storeId) throw new Error('장바구니가 변경되었습니다.');
      await app.updateCart(
        removeCartItem(app.items, remove.index, remove.original),
        storeId,
        (cart) => {
          const count = cart.lines.reduce((sum, line) => sum + line.qty, 0);
          const focusedMessage =
            language === 'en'
              ? `Removed ${remove.line.name}. ${count ? `Cart: ${t(`${count}개`)}.` : 'Your cart is empty.'}`
              : `${remove.line.name} 삭제 완료. ${count ? `장바구니에 ${count}개 남았어요.` : '장바구니가 비었어요.'}`;
          return { focusedMessage };
        },
      );
      if (!cartFocused.current) return;
      setRemovedIndex(remove.index);
      setRemove(null);
    } catch (reason) {
      setRemoveError(errorMessage(reason));
    }
  }

  const removalNotice = removedIndex !== null && !!app.focusedNotice && (
    <View
      ref={removalResult}
      accessible
      accessibilityLabel={app.focusedNotice}
      tabIndex={-1}
      className="rounded-xl bg-secondary p-3"
    >
      <Text translate={false}>{app.focusedNotice}</Text>
    </View>
  );
  return (
    <Screen
      brandedHeader
      title="장바구니"
      subtitle={qty && storeName ? `${storeName} · ${t(`${qty}개`)}` : undefined}
      reading
      footer={
        !!qty && (
          <Button
            size="lg"
            disabled={disabled || !!app.store?.orderingPaused}
            onPress={() => void review()}
          >
            <Text className="shrink text-center font-bold" translate={false}>
              {checking
                ? t('가격과 재고 확인 중')
                : `${t(money(app.cart.total))} · ${t(app.demo ? '결제 수단 선택' : '주문 확인하기')}`}
            </Text>
          </Button>
        )
      }
    >
      <SubmissionRecovery />
      {app.store?.orderingPaused && <OrderingPaused />}
      {!!error && <Problem message={error} />}
      {!qty ? (
        <View className="gap-3">
          {removalNotice}
          <EmptyState
            icon={ShoppingBag}
            title="담긴 메뉴가 없어요"
            description="메뉴를 골라 장바구니에 담아 보세요."
          />
          <NavLink href={menuHref} variant="default" size="lg">
            메뉴 보러 가기
          </NavLink>
          <NavLink href="/" size="lg">
            다른 매장 찾기
          </NavLink>
        </View>
      ) : (
        <>
          <View className="gap-3">
            {app.cart.lines.map((line, index) => {
              const original = app.items[index];
              const menuItem = app.store?.menu?.find((item) => item.id === line.itemId);
              const name = language === 'en' ? menuItem?.nameEn || line.name : line.name;
              const localized = { ...line, name };
              return (
                <Fragment key={`${line.itemId}:${index}`}>
                  {removedIndex === index && removalNotice}
                  <Card className="rounded-2xl p-0 shadow-none">
                    <CardContent className="gap-3 p-4">
                      <View className="flex-row items-start gap-3">
                        <CatalogThumbnail imageUrl={menuItem?.imageUrl} size={56} />
                        <View className="min-w-0 flex-1 self-center">
                          <CartLineSummary line={localized} />
                        </View>
                      </View>
                      <View className="flex-row flex-wrap items-center justify-between gap-2">
                        <QuantityStepper
                          compact
                          qty={line.qty}
                          name={name}
                          disabled={disabled || !original || menuItem?.available === false}
                          onChange={(value) => void adjustQuantity(index, value)}
                        />
                        <Text className="text-[22px] font-extrabold">{money(line.lineTotal)}</Text>
                      </View>
                      <View className="flex-row flex-wrap gap-2">
                        <Button
                          variant="outline"
                          className="grow border-primary"
                          disabled={disabled || !original || !menuItem}
                          accessibilityLabel={`${name} 옵션과 수량 수정`}
                          onPress={() => {
                            if (original) setEdit({ index, original });
                          }}
                        >
                          <Text className="shrink">옵션 바꾸기</Text>
                        </Button>
                        <Button
                          variant="outline"
                          className="border-[1.5px] border-destructive bg-card"
                          disabled={disabled || !original}
                          accessibilityLabel={`${name} 삭제`}
                          onPress={() => {
                            if (!original) return;
                            setRemovedIndex(null);
                            setRemoveError('');
                            setRemove({ index, original, line: localized, storeId });
                          }}
                        >
                          <Icon
                            as={Trash2}
                            size={21}
                            className="text-destructive"
                            accessible={false}
                          />
                          <Text className="shrink text-destructive">삭제</Text>
                        </Button>
                      </View>
                    </CardContent>
                  </Card>
                </Fragment>
              );
            })}
            {removedIndex !== null && removedIndex >= app.cart.lines.length && removalNotice}
          </View>
          <NavLink href={menuHref} className="w-full">
            메뉴 더 고르기
          </NavLink>
        </>
      )}
      {isCart && app.store && itemToEdit && edit && (
        <ItemOptionsSheet
          store={app.store}
          item={itemToEdit}
          edit={edit}
          onClose={() => setEdit(null)}
        />
      )}
      {isCart && remove && (
        <Dialog
          open
          onOpenChange={(open) => {
            if (!open && !disabled) setRemove(null);
          }}
        >
          <DialogContent
            onCloseAutoFocus={(event) => {
              if (removalResult.current && cartFocused.current) {
                event.preventDefault();
                removalResult.current.focus();
              }
            }}
          >
            <DialogTitle>이 메뉴를 삭제할까요?</DialogTitle>
            <View className="flex-row items-center gap-3 rounded-2xl border border-border p-3">
              <CatalogThumbnail imageUrl={photoOf(remove.line.itemId)} size={56} />
              <View className="min-w-0 flex-1">
                <CartLineSummary line={remove.line} />
              </View>
            </View>
            {!!removeError && <Problem message={removeError} />}
            <Button disabled={disabled} onPress={() => setRemove(null)}>
              <Text>메뉴 유지</Text>
            </Button>
            <Button
              variant="outline"
              className="border-destructive"
              disabled={disabled}
              onPress={() => void confirmRemoval()}
            >
              <Text className="text-destructive">이 메뉴 삭제</Text>
            </Button>
          </DialogContent>
        </Dialog>
      )}
    </Screen>
  );
}
