import { useFocusEffect } from 'expo-router';
import { useCallback } from 'react';
import { Platform } from 'react-native';

export const appName = '갈지도';

export function documentTitle(title: string, name = appName) {
  const page = title.trim();
  return page && page !== name ? `${page} - ${name}` : name;
}

/**
 * Names the browser tab after the visible screen, so screen readers announce
 * "장바구니 - 갈지도" on arrival instead of the same app name on every page.
 * `title` and `name` must already be translated.
 */
export function useDocumentTitle(title: string, name = appName) {
  useFocusEffect(
    useCallback(() => {
      if (Platform.OS === 'web') document.title = documentTitle(title, name);
    }, [title, name]),
  );
}
