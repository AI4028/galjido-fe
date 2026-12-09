import { Platform, View } from 'react-native';
import { Minus, Plus, type LucideIcon } from 'lucide-react-native';
import { Button, buttonVariants } from './ui/button';
import { Icon } from './ui/icon';
import { Text } from './ui/text';
import { SpokenGroup } from './spoken-group';
import { useTranslation } from '@/lib/i18n';
import { optionSummary } from '@/lib/cart';
import { cn } from '@/lib/utils';
import type { PricedLine } from '@/lib/types';

function QuantityButton({
  label,
  disabled,
  onPress,
  icon,
}: {
  label: string;
  disabled: boolean;
  onPress: () => void;
  icon: LucideIcon;
}) {
  const glyph = <Icon as={icon} size={20} accessible={false} />;
  // A disabled HTML button loses focus while the server requotes the cart.
  if (Platform.OS === 'web') {
    return (
      <button
        type="button"
        aria-label={label}
        aria-disabled={disabled}
        onClick={() => {
          if (!disabled) onPress();
        }}
        className={cn(
          buttonVariants({ variant: 'outline', size: 'icon' }),
          'inline-flex',
          disabled && 'opacity-50',
        )}
      >
        {glyph}
      </button>
    );
  }
  return (
    <Button
      variant="outline"
      size="icon"
      accessibilityLabel={label}
      disabled={disabled}
      onPress={onPress}
    >
      {glyph}
    </Button>
  );
}

export function QuantityStepper({
  qty,
  onChange,
  name,
  disabled = false,
  compact = false,
}: {
  qty: number;
  onChange: (qty: number) => void;
  name?: string;
  disabled?: boolean;
  compact?: boolean;
}) {
  const { t } = useTranslation();
  const label = (text: string) => (name ? `${name}, ${t(text)}` : t(text));
  return (
    <View
      className={
        compact
          ? 'flex-row flex-wrap items-center gap-3'
          : 'flex-row items-center justify-between gap-3'
      }
    >
      <QuantityButton
        label={label('수량 줄이기')}
        disabled={disabled || qty <= 1}
        onPress={() => onChange(qty - 1)}
        icon={Minus}
      />
      <SpokenGroup label={t(`${qty}개`)}>
        <Text
          translate={false}
          className={cn('text-xl font-extrabold', compact && 'min-w-8 text-center')}
        >
          {qty}
        </Text>
      </SpokenGroup>
      <QuantityButton
        label={label('수량 늘리기')}
        disabled={disabled || qty >= 10}
        onPress={() => onChange(qty + 1)}
        icon={Plus}
      />
    </View>
  );
}

export function CartLineSummary({ line }: { line: PricedLine }) {
  const { language, t } = useTranslation();
  const name = language === 'en' ? line.nameEn || line.name : line.name;
  return (
    <View className="gap-1">
      <SpokenGroup label={`${name} ${t(`${line.qty}개`)}`}>
        <Text translate={false} className="text-lg font-bold">
          {`${name} × ${line.qty}`}
        </Text>
      </SpokenGroup>
      <Text variant="muted" translate={false}>
        {optionSummary(line, t) || t('추가 옵션 없음')}
      </Text>
    </View>
  );
}
