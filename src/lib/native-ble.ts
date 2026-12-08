// Web build: no native Bluetooth; the scan uses Web Bluetooth instead.
// The iPhone/Android app uses native-ble.native.ts.

export type NativeScan = { stop: () => void };

export const nativeBleAvailable = false;

export async function startNativeScan(
  _onAdvertisement: (name: string | null | undefined, rssi: number) => void,
): Promise<NativeScan> {
  throw Object.assign(new Error('Native Bluetooth is only in the app'), {
    name: 'NotSupportedError',
  });
}
