// Native modules are provided by jest-expo. Add app-specific mocks here.

// The native Bluetooth module isn't available in tests.
jest.mock('react-native-ble-plx', () => ({
  BleManager: jest.fn(),
  ScanMode: { LowLatency: 2 },
  State: {
    PoweredOn: 'PoweredOn',
    PoweredOff: 'PoweredOff',
    Unauthorized: 'Unauthorized',
    Unsupported: 'Unsupported',
  },
}));
