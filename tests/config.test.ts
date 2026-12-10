import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import config from '../app.json';
test('registers Expo Router and typed file routes', () => {
  expect(config.expo.plugins).toContain('expo-router');
  expect(config.expo.experiments.typedRoutes).toBe(true);
});
test('configures a web favicon asset that exists', () => {
  expect(config.expo.web.favicon).toBe('./assets/brand/favicon.png');
  expect(existsSync(resolve(__dirname, '..', config.expo.web.favicon))).toBe(true);
});
