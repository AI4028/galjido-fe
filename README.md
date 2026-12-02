# 갈지도 · Galjido

Find stores you can get into, then order from your own phone instead of the kiosk.
Built for blind, low-vision and physically disabled customers, with React Native,
Expo SDK 58, TypeScript and Expo Router. Runs on iOS, Android and web.

The API lives in [project-be](https://github.com/AI4028/project-be).

## What it does

- **Explore.** Choose a text map (an accessible list) or a picture map on first
  launch. Search by name, address or station, or use your location.
- **Check access.** Store pages show entrance steps, elevators and indoor
  directions. Unknown details say so instead of guessing.
- **Get there.** Turn-by-turn walking directions, then a Bluetooth arrow that
  points to the kiosk inside the store.
- **Order.** Pick items and options, review a server-priced quote, and pay at the
  counter or kiosk. Follow the order live, cancel before staff accept it, or ask
  for help.
- **Staff.** `/kiosk` shows live carts, orders and help requests.

High contrast, large text, screen readers, voice search, and Korean or English
throughout.

## Quickstart

Node 22 (`.nvmrc`) and pnpm 10:

```sh
corepack enable
pnpm install --frozen-lockfile
cp .env.example .env
pnpm start
```

Press `w` for web. Point `EXPO_PUBLIC_API_URL` at a running backend; on a phone
use your computer's LAN IP, not `127.0.0.1`. Other settings are in
[docs/setup.md](docs/setup.md).

For native, build once with `pnpm ios` or `pnpm android`, then open the
development build from Metro. Voice search needs a development build; Expo Go
runs everything else.

## Checks

```sh
pnpm verify          # typecheck + tests
pnpm check:watch     # the same on every change (pnpm start runs it too)
pnpm export:all      # web, Android and iOS bundles
```

CI runs all three on every pull request.

## Structure

```text
src/
  app/          routes (Expo Router)
  components/   screens and shared UI; ui/ holds React Native Reusables
  providers/    session, cart and order state
  lib/          API client, storage, i18n, theme, maps, BLE, speech
tests/          Jest + React Native Testing Library
docs/           setup, app flow, design, conventions
```

## Deployment

Pushes to `develop` deploy the web app to dev.galjido.shop; pushes to `main`
deploy to galjido.shop. Serve `dist/` from `pnpm export:web` at the root of its
own origin and rewrite unknown routes to `index.html`.

## Docs

- [Setup](docs/setup.md): environment, native builds, maps, demo mode
- [App flow](docs/app-flow.md): screens and routes
- [Design](docs/design-direction.md): visual language and accessibility rules
- [Languages](docs/languages.md): Korean and English
- [Place search](docs/accessibility-search.md): public accessibility records
- [Backend integration](docs/backend-readiness.md): checkout and recovery contract
- [Conventions](docs/conventions.md): branches, commits, files
