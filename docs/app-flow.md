# App flow

## Customer

1. **Set up.** First launch asks for language, contrast, text size and map
   style: a text map (an accessible list) or a picture map. Everything can be
   changed later in Settings.
2. **Discover.** Search by name, address or station, or allow location for
   nearby stores. Without location, search still works. A map pin opens a
   preview; unknown access details read 확인 필요.
3. **Inspect.** Store details lead with address, access information and hours.
   Nearby public records (audible signals, tactile paving, station guides) are
   one tap away.
4. **Get there.** Walking directions run inside the app. In the store, the
   kiosk finder points an arrow to the kiosk from its Bluetooth signal.
5. **Order.** Adding the first item opens a cart for that store. Prices come
   from the server; review confirms the latest quote before submitting.
   Payment happens at the counter or kiosk.
6. **Track.** Follow the live status, cancel before staff accept, or ask staff
   for help. Pickup vibration and announcements follow the order while the
   app is open.

## Staff

`/kiosk` shows live carts, orders and help requests, moves orders forward and
marks items sold out. `/kiosk-boards` stores where the Bluetooth boards stand so
customers' phones can point to the kiosk. Open it on a second window or device.

## Navigation

Four tabs: 홈, 주문내역, 북마크, 이용설정. Errors appear as dismissible notices
with a separate retry action.

## Routes

| Route                      | Screen                                       |
| -------------------------- | -------------------------------------------- |
| `_layout.tsx`              | providers, fonts, theme, stack, portal host  |
| `index.tsx`                | redirects to the chosen explore view         |
| `onboarding.tsx`           | language, contrast, text size and map style  |
| `explore/list.tsx`         | accessible store list                        |
| `explore/map.tsx`          | store map                                    |
| `store.tsx`                | store details                                |
| `accessibility.tsx`        | nearby public accessibility records          |
| `guide.tsx`                | ways to reach the store and its access notes |
| `direction.tsx`            | in-app walking directions                    |
| `find-kiosk.tsx`           | Bluetooth arrow to the kiosk                 |
| `menu/index.tsx`           | categories, menu, availability               |
| `menu/[itemId].tsx`        | options and quantity                         |
| `cart.tsx`                 | server-priced cart                           |
| `review.tsx`               | final review, submission and recovery        |
| `orders/index.tsx`         | current cart and recent orders               |
| `orders/[orderId].tsx`     | order tracking and cancellation              |
| `help.tsx`                 | staff help                                   |
| `leave.tsx`                | switch stores, keep or discard the cart      |
| `saved.tsx`                | saved stores and menus                       |
| `settings.tsx`             | usage settings and API address               |
| `settings/permissions.tsx` | device permission status                     |
| `kiosk.tsx`                | staff console                                |
| `kiosk-boards.tsx`         | Bluetooth board setup                        |
| `connect.tsx`              | redirects old pairing links and QR codes     |

## Permissions

Location, microphone and Bluetooth are requested only when the feature is used.
The permissions page shows their status without asking. Venue registration and
accessibility news are optional links set by `EXPO_PUBLIC_STORE_REGISTRATION_URL`
and `EXPO_PUBLIC_ACCESSIBILITY_NEWS_URL` (GitHub Actions variables without the
`EXPO_PUBLIC_` prefix).
