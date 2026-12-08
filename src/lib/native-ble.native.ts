// The iPhone/Android app scans Bluetooth natively (Web Bluetooth only exists in
// browsers). Boards are told apart by the name they broadcast (LK…, LA…B/C), so
// we only need each advertisement's name and signal strength.
import { PermissionsAndroid, Platform } from 'react-native';
import { BleManager, ScanMode, State } from 'react-native-ble-plx';

export type NativeScan = { stop: () => void };

export const nativeBleAvailable = true;

let manager: BleManager | null = null;

const failure = (name: string, message: string) => Object.assign(new Error(message), { name });

async function androidPermissions() {
  if (Platform.OS !== 'android') return;
  const { PERMISSIONS, RESULTS } = PermissionsAndroid;
  const needed =
    Number(Platform.Version) >= 31
      ? [
          PERMISSIONS.BLUETOOTH_SCAN,
          PERMISSIONS.BLUETOOTH_CONNECT,
          PERMISSIONS.ACCESS_FINE_LOCATION,
        ]
      : [PERMISSIONS.ACCESS_FINE_LOCATION];
  const result = await PermissionsAndroid.requestMultiple(needed);
  if (needed.some((permission) => result[permission] !== RESULTS.GRANTED)) {
    throw failure('NotAllowedError', 'Bluetooth permission denied');
  }
}

/** iOS reports "Unknown" for a moment after start-up; wait for a real answer. */
function poweredOn(ble: BleManager, timeoutMs = 5000): Promise<void> {
  return new Promise((resolve, reject) => {
    let done = false;
    const finish = (state: State) => {
      if (done) return;
      if (state === State.PoweredOn) {
        done = true;
        subscription.remove();
        clearTimeout(timer);
        resolve();
      } else if (
        state === State.Unauthorized ||
        state === State.PoweredOff ||
        state === State.Unsupported
      ) {
        done = true;
        subscription.remove();
        clearTimeout(timer);
        reject(
          state === State.Unauthorized
            ? failure('NotAllowedError', 'Bluetooth not allowed')
            : failure('NotReadableError', `Bluetooth ${state}`),
        );
      }
    };
    const subscription = ble.onStateChange(finish, true);
    const timer = setTimeout(() => {
      if (done) return;
      done = true;
      subscription.remove();
      reject(failure('TimeoutError', 'Bluetooth did not start'));
    }, timeoutMs);
  });
}

export async function startNativeScan(
  onAdvertisement: (name: string | null | undefined, rssi: number) => void,
): Promise<NativeScan> {
  await androidPermissions();
  manager ??= new BleManager();
  const ble = manager;
  await poweredOn(ble);
  // allowDuplicates: report every broadcast (iOS otherwise reports a device once,
  // and the signal strength would never update). localName is the name in the
  // latest broadcast; device.name can be a cached old one.
  await ble.startDeviceScan(
    null,
    { allowDuplicates: true, scanMode: ScanMode.LowLatency },
    (error, device) => {
      if (error || !device || typeof device.rssi !== 'number') return;
      onAdvertisement(device.localName ?? device.name, device.rssi);
    },
  );
  return { stop: () => void ble.stopDeviceScan() };
}
