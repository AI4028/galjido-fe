import { useFocusEffect } from 'expo-router';
import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { useApp } from '@/providers/app-provider';

export function useGuidanceNotice() {
  const { announce, clearNotice } = useApp();
  const [focused, setFocused] = useState(false);
  const lastNotice = useRef<string | null>(null);
  const clear = useRef(clearNotice);
  useLayoutEffect(() => {
    clear.current = clearNotice;
  }, [clearNotice]);

  useFocusEffect(
    useCallback(() => {
      setFocused(true);
      return () => {
        setFocused(false);
        if (lastNotice.current !== null) clear.current(lastNotice.current);
        lastNotice.current = null;
      };
    }, []),
  );

  const say = useCallback(
    (message: string) => {
      lastNotice.current = message;
      announce(message);
    },
    [announce],
  );

  return { focused, say };
}
