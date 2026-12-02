import { useContext, useRef } from 'react';
import { Platform, View, useWindowDimensions } from 'react-native';
import type { LucideIcon } from 'lucide-react-native';
import { cn } from '@/lib/utils';
import { Button } from './button';
import { Text, TextScaleContext } from './text';
import { Icon } from './icon';

type Focusable = { focus?: () => void };

/** The id a tab gets, so its panel can be labelled by it (`aria-labelledby`). */
export function tabId(panelId: string, value: string) {
  return `${panelId}-tab-${value}`;
}

/**
 * A row of choices. Two semantics, from what the choice does:
 * - radios (default): sets a preference (language, map style).
 * - tabs: switches the content shown below. Pass `panelId` and wrap that
 *   content in `<TabPanel>` so each tab points at what it controls.
 * Either way the group is one Tab stop (the chosen option); arrow keys move
 * between options and choose them, Home/End jump to the first/last.
 */
export function SegmentedControl<T extends string>({
  value,
  onChange,
  options,
  label,
  iconsOnly = false,
  compact = false,
  mapChoice = false,
  disabled = false,
  tabs = false,
  panelId,
}: {
  value: T;
  onChange: (value: T) => void;
  options: readonly { value: T; label: string; accessibilityLabel?: string; icon?: LucideIcon }[];
  label: string;
  iconsOnly?: boolean;
  compact?: boolean;
  mapChoice?: boolean;
  disabled?: boolean;
  /** The choice switches the content below (tabs) rather than setting a preference (radios). */
  tabs?: boolean;
  /** With `tabs`: the id of the `<TabPanel>` the tabs control. */
  panelId?: string;
}) {
  const scale = useContext(TextScaleContext);
  const { fontScale } = useWindowDimensions();
  const stacked = mapChoice && (scale > 1 || fontScale > 1);
  const refs = useRef<(Focusable | null)[]>([]);
  const web = Platform.OS === 'web';

  function onKeyDown(event: { key: string; preventDefault: () => void }) {
    if (disabled) return;
    const current = Math.max(
      0,
      options.findIndex((option) => option.value === value),
    );
    const last = options.length - 1;
    const next =
      event.key === 'ArrowRight' || event.key === 'ArrowDown'
        ? current === last
          ? 0
          : current + 1
        : event.key === 'ArrowLeft' || event.key === 'ArrowUp'
          ? current === 0
            ? last
            : current - 1
          : event.key === 'Home'
            ? 0
            : event.key === 'End'
              ? last
              : null;
    if (next == null) return;
    event.preventDefault();
    onChange(options[next]!.value);
    refs.current[next]?.focus?.();
  }

  return (
    <View
      accessibilityRole={tabs ? 'tablist' : 'radiogroup'}
      accessibilityLabel={label}
      {...((web ? { onKeyDown } : {}) as object)}
      className={cn(
        stacked ? 'flex-col' : 'flex-row',
        mapChoice ? 'gap-2' : 'gap-1 rounded-2xl border border-border bg-secondary',
        !compact && !mapChoice && 'p-1',
      )}
    >
      {options.map((option, index) => {
        const selected = value === option.value;
        return (
          <Button
            key={option.value}
            ref={(node: unknown) => {
              refs.current[index] = node as Focusable | null;
            }}
            disabled={disabled}
            variant={selected ? 'default' : 'ghost'}
            className={cn(
              'min-h-12 min-w-12 rounded-xl px-3',
              compact ? 'px-2 py-1' : !iconsOnly && !stacked && 'min-w-0 flex-1',
              mapChoice && 'rounded-[14px] border border-primary',
              mapChoice && !selected && 'bg-card',
              stacked && 'min-h-[80px] w-full',
            )}
            accessibilityRole={tabs ? 'tab' : 'radio'}
            accessibilityLabel={option.accessibilityLabel ?? option.label}
            accessibilityState={tabs ? { selected } : { checked: selected }}
            // One Tab stop per group: only the chosen option; arrows reach the rest.
            {...(web
              ? {
                  tabIndex: selected ? 0 : -1,
                  ...(tabs && panelId
                    ? { id: tabId(panelId, option.value), 'aria-controls': panelId }
                    : {}),
                }
              : {})}
            onPress={() => onChange(option.value)}
          >
            {option.icon && (
              <Icon
                as={option.icon}
                size={24}
                className={selected ? 'text-primary-foreground' : 'text-primary'}
                accessible={false}
              />
            )}
            {!iconsOnly && (
              <Text className={cn('shrink text-center font-bold', compact && 'text-xs')}>
                {option.label}
              </Text>
            )}
          </Button>
        );
      })}
    </View>
  );
}

/** Props that make an existing view the panel a `SegmentedControl` with `tabs` controls. */
export function tabPanelProps(id: string, selected: string): object {
  return Platform.OS === 'web'
    ? { role: 'tabpanel', id, 'aria-labelledby': tabId(id, selected) }
    : {};
}

/** The content a `SegmentedControl` with `tabs` switches; labelled by the chosen tab. */
export function TabPanel({
  id,
  selected,
  children,
  className,
}: {
  id: string;
  selected: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <View className={className} {...tabPanelProps(id, selected)}>
      {children}
    </View>
  );
}
