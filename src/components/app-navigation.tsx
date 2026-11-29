import { Platform, View } from 'react-native';
import { Link, router, usePathname } from 'expo-router';
import { Bookmark, House, ReceiptText, SlidersHorizontal } from 'lucide-react-native';
import { Button } from './ui/button';
import { LimitTextScale, Text } from './ui/text';
import { Icon } from './ui/icon';
import { useApp } from '@/providers/app-provider';
import { exploreRoute } from '@/lib/location';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';

const tabs = [
  { href: '/', label: '홈', icon: House },
  { href: '/orders', label: '주문내역', icon: ReceiptText },
  { href: '/saved', label: '북마크', icon: Bookmark },
  { href: '/settings', label: '이용설정', icon: SlidersHorizontal },
] as const;
export function AppNavigation() {
  const path = usePathname();
  const { settings } = useApp();
  const { t } = useTranslation();
  const home = exploreRoute(settings.assistance, settings.exploreMode);
  const active =
    path.startsWith('/orders') || ['/cart', '/review', '/connect', '/leave'].includes(path)
      ? '/orders'
      : path === '/saved'
        ? '/saved'
        : path.startsWith('/settings')
          ? '/settings'
          : '/';
  // These change pages, so on web they are links in a navigation landmark with
  // the current page marked; native keeps the platform's tab bar semantics.
  const web = Platform.OS === 'web';
  return (
    <LimitTextScale max={1.3}>
      <View
        {...(web ? { role: 'navigation' as const } : { accessibilityRole: 'tablist' as const })}
        accessibilityLabel={t('주요 탐색')}
        className="flex-row gap-1 border-t border-border bg-card min-h-[76px] px-2 py-1"
      >
        {tabs.map(({ href, label, icon }) => {
          const target = href === '/' ? home : href;
          const button = (
            <Button
              key={href}
              variant={active === href ? 'secondary' : 'ghost'}
              {...(web
                ? {
                    accessibilityRole: 'link' as const,
                    'aria-current': active === href ? ('page' as const) : undefined,
                  }
                : {
                    accessibilityRole: 'tab' as const,
                    accessibilityState: { selected: active === href },
                    onPress: () => {
                      if (path !== target) router.navigate(target);
                    },
                  })}
              accessibilityLabel={label}
              className={cn(
                'relative min-h-[66px] min-w-0 flex-1 flex-col gap-1 rounded-[14px] border-0 px-0.5 py-1.5',
                active === href && 'bg-secondary',
              )}
            >
              {active === href && (
                // A shape cue as well as colour, so high contrast still shows the current page.
                <View
                  accessible={false}
                  aria-hidden
                  className="absolute top-0 h-1 w-10 rounded-full bg-primary"
                />
              )}
              <Icon as={icon} size={24} className="text-primary" accessible={false} />
              <Text
                variant="small"
                className={cn(
                  'text-center leading-4',
                  path.startsWith('/settings') ? 'text-xs' : 'text-sm',
                  active === href ? 'font-bold text-primary' : 'font-medium text-foreground',
                )}
              >
                {label}
              </Text>
            </Button>
          );
          // Web: a real link (<a href>), so it can also be opened in a new tab.
          return web ? (
            <Link key={href} href={target} asChild>
              {button}
            </Link>
          ) : (
            button
          );
        })}
      </View>
    </LimitTextScale>
  );
}
