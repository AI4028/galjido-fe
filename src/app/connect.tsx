import { Redirect, useLocalSearchParams } from 'expo-router';

// Ordering no longer needs a kiosk code: phones order straight from the menu.
// Old links and QR codes that open /connect go to the right place instead.
export default function Connect() {
  const { storeId, itemId, next, from, section } = useLocalSearchParams<{
    storeId?: string;
    itemId?: string;
    next?: string;
    from?: string;
    section?: string;
  }>();
  if (next === 'help')
    return <Redirect href={{ pathname: '/help', params: { storeId, from, section } }} />;
  if (storeId && itemId)
    return <Redirect href={{ pathname: '/menu/[itemId]', params: { itemId, storeId } }} />;
  if (storeId) return <Redirect href={{ pathname: '/menu', params: { storeId } }} />;
  return <Redirect href="/" />;
}
