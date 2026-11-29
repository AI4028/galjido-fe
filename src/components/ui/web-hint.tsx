import { useId } from 'react';
import { Platform, Text } from 'react-native';

/**
 * React Native web drops `accessibilityHint`, so on web the hint never reaches
 * screen readers. Render it as hidden text and point `aria-describedby` at it:
 * hidden content still works as a description but stays out of the name.
 */
export function useWebHint(hint: string | undefined) {
  const id = `hint-${useId().replace(/:/g, '')}`;
  if (Platform.OS !== 'web' || !hint) return { props: {}, element: null };
  return {
    props: { 'aria-describedby': id },
    element: (
      <Text nativeID={id} style={{ display: 'none' }}>
        {hint}
      </Text>
    ),
  };
}
