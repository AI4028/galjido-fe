import type { ExpoConfig } from 'expo/config';
import config from './app.json';
export default (): ExpoConfig => ({
  ...(config.expo as ExpoConfig),
  plugins: [
    ...(config.expo.plugins as NonNullable<ExpoConfig['plugins']>),
    [
      'expo-location',
      { locationWhenInUsePermission: '가까운 매장과 도착 안내를 위해 위치를 사용합니다.' },
    ],
    [
      'react-native-ble-plx',
      {
        isBackgroundEnabled: false,
        modes: [],
        bluetoothAlwaysPermission:
          '매장 안에서 키오스크까지 길을 안내하기 위해 근처 블루투스 보드 신호를 읽습니다.',
      },
    ],
    [
      'react-native-maps',
      { androidGoogleMapsApiKey: process.env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY ?? '' },
    ],
  ],
});
