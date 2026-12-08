import { ArrowDown, ArrowUp, Bluetooth, Compass, Volume2 } from 'lucide-react-native';
import { useGuidanceNotice } from '@/lib/use-guidance-notice';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Platform, View } from 'react-native';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import {
  DEFAULT_RSSI_AT_1M,
  distanceStep,
  estimateDistanceM,
  smoothRssi,
} from '@/lib/ble-direction';
import {
  movementBearing,
  roomBearing,
  roomToCompass,
  setupFromLayout,
  smoothPosition,
  trilaterate,
  type BoardLayout,
  type Position,
} from '@/lib/ble-position';
import type { KioskInfo } from '@/lib/api';
import {
  NO_FLOOR,
  floorLabel,
  floorLoudness,
  floorMove,
  nextFloor,
  type FloorState,
} from '@/lib/ble-floor';
import { clockPosition, relativeDeg, sideLabel } from '@/lib/direction';
import { useBleScan } from '@/lib/use-ble-scan';
import type { HeadingStatus } from '@/lib/use-heading';
import { cn } from '@/lib/utils';
import { useTranslation } from '@/lib/i18n';
import { useApp } from '@/providers/app-provider';

// "약 3m" → "약 3m예요.", "10m 이상" → "10m 이상이에요."
const withCopula = (label: string) => `${label}${label.endsWith('이상') ? '이에요' : '예요'}.`;

/** A position board counts as heard when its last reading is this recent. */
const BOARD_FRESH_MS = 3000;
const LOST_AFTER_MS = 5000;
const HISTORY_MS = 10000;
const FIX_EVERY_MS = 1000;
/** Recent positions kept for the walking direction. */
const TRAIL_MS = 6000;
const normalize = (deg: number) => ((deg % 360) + 360) % 360;

type Props = {
  heading: number | null;
  compassStatus: HeadingStatus;
  allowCompass: () => Promise<void>;
  /** Told whether a live kiosk signal is being heard, so the screen can lead with it. */
  onBeacon?: (heard: boolean) => void;
  /** The cafe to guide to (e.g. from the direction screen). Without it, the customer picks one. */
  targetStoreId?: string | null;
  /** That cafe's floor, if already known from the store details. */
  targetFloor?: number | null;
  targetName?: string | null;
};

/**
 * Customer guidance to the kiosk with three Bluetooth boards: the kiosk board
 * ("LK…") and position boards B and C ("LA…B/C"). Staff set the boards up once
 * (`/kiosk-boards`); the layout comes from the server by the kiosk id heard.
 * The phone's position from all three signals gives the arrow, which turns
 * with the compass (or the walking direction without one).
 * Web: Android Chrome with the experimental Web Platform features flag.
 */
export function KioskFinder({
  heading,
  compassStatus,
  allowCompass,
  onBeacon,
  targetStoreId,
  targetFloor,
  targetName,
}: Props) {
  const app = useApp();
  const { language } = useTranslation();
  const history = useRef<Record<string, { at: number; rssi: number }[]>>({});
  const lastFix = useRef(0);
  const smoothed = useRef<Position | null>(null);
  const trail = useRef<(Position & { at: number })[]>([]);
  // Store, floor and board layout per kiosk heard; null when it couldn't be loaded.
  const [infos, setInfos] = useState<Record<string, KioskInfo | null>>({});
  const asked = useRef(new Set<string>());
  const floorState = useRef<FloorState>(NO_FLOOR);
  const [currentFloor, setCurrentFloor] = useState<number | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [position, setPosition] = useState<Position | null>(null);
  const [now, setNow] = useState(Date.now());
  const lastSpoken = useRef('');
  const { focused, say } = useGuidanceNotice();

  const onReading = useCallback((rssi: number, id: string) => {
    const at = Date.now();
    const list = history.current[id] ?? [];
    history.current[id] = [...list.filter((h) => at - h.at < HISTORY_MS), { at, rssi }];
  }, []);

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(timer);
  }, []);

  // Cafes heard nearby (two cafes in one building each have their own boards).
  const [heardKiosks, setHeardKiosks] = useState<string[]>([]);
  const cafes = new Map<string, { storeId: string; name: string; floor: number | null }>();
  for (const id of heardKiosks) {
    const info = infos[id];
    if (!info || cafes.has(info.storeId)) continue;
    const name = (language === 'en' && info.storeNameEn) || info.storeName || info.storeId;
    cafes.set(info.storeId, { storeId: info.storeId, name, floor: info.floor ?? null });
  }
  const current = app.store?.storeId;
  const goalStore =
    targetStoreId ?? picked ?? (current && cafes.has(current) ? current : null) ?? null;
  // The kiosk to guide to: the goal cafe's, or the loudest one while none is chosen.
  const goalKiosk =
    heardKiosks.find((id) => goalStore != null && infos[id]?.storeId === goalStore) ??
    (goalStore == null ? (heardKiosks[0] ?? null) : null);
  // A chosen cafe that isn't heard (e.g. another floor) has no boards to follow:
  // '' keeps the scan from falling back to the loudest, wrong cafe.
  const { state, kiosks, beacon, anchors, start, stop } = useBleScan(
    onReading,
    goalStore != null && !goalKiosk ? '' : goalKiosk,
  );

  // Kiosks heard, loudest first, and their store details.
  useEffect(() => {
    const ids = Object.entries(kiosks)
      .filter(([, b]) => b.beacon || b.anchors.B || b.anchors.C)
      .sort(([, a], [, b]) => (b.beacon?.rssi ?? -200) - (a.beacon?.rssi ?? -200))
      .map(([id]) => id);
    setHeardKiosks((current) => (current.join() === ids.join() ? current : ids));
    for (const id of ids) {
      if (asked.current.has(id)) continue;
      asked.current.add(id);
      void app.api
        .kioskInfo(id)
        .then((info) => setInfos((current) => ({ ...current, [id]: info })))
        .catch(() => setInfos((current) => ({ ...current, [id]: null })));
    }
  }, [kiosks, app.api]);

  // Which floor we're on: the floor of the loudest cafe, changed only on a clear lead.
  useEffect(() => {
    if (state !== 'scanning') return;
    const loudness = floorLoudness(kiosks, (id) => infos[id]?.floor, now);
    floorState.current = nextFloor(floorState.current, loudness, now);
    setCurrentFloor(floorState.current.floor);
  }, [state, now, kiosks, infos]);

  const goalInfo = goalKiosk ? infos[goalKiosk] : undefined;
  const goalFloor =
    targetFloor ?? goalInfo?.floor ?? (goalStore ? cafes.get(goalStore)?.floor : null) ?? null;
  const goalName =
    targetName ?? (goalStore ? cafes.get(goalStore)?.name : null) ?? app.store?.name ?? null;
  const move =
    currentFloor != null && goalFloor != null ? floorMove(currentFloor, goalFloor) : null;

  const layout: BoardLayout | null | undefined = !goalKiosk
    ? undefined
    : goalInfo === undefined
      ? undefined
      : (goalInfo?.boards ?? null);
  const setup = setupFromLayout(layout);

  // The phone's position from all three signals, about once a second.
  useEffect(() => {
    if (state !== 'scanning' || now - lastFix.current < FIX_EVERY_MS) return;
    lastFix.current = now;
    const recent = (goalKiosk ? (history.current[goalKiosk] ?? []) : [])
      .filter((h) => now - h.at < 1500)
      .map((h) => h.rssi);
    const kioskRssi = smoothRssi(recent, recent.length);
    const fresh = (at?: number) => at != null && now - at < BOARD_FRESH_MS;
    if (
      !setup ||
      kioskRssi == null ||
      !fresh(anchors.B?.lastSeenAt) ||
      !fresh(anchors.C?.lastSeenAt)
    ) {
      smoothed.current = null;
      trail.current = [];
      setPosition(null);
      return;
    }
    const facingRoom =
      heading != null && setup.forwardHeading != null
        ? normalize(heading - setup.forwardHeading)
        : null;
    const next = trilaterate(
      [
        { spot: { x: 0, y: 0 }, rssi: kioskRssi, rssiAt1m: setup.rssiAt1m.A },
        { spot: setup.spots.B, rssi: anchors.B!.rssi, rssiAt1m: setup.rssiAt1m.B },
        { spot: setup.spots.C, rssi: anchors.C!.rssi, rssiAt1m: setup.rssiAt1m.C },
      ],
      facingRoom,
    );
    if (!next) return;
    smoothed.current = smoothPosition(smoothed.current, next);
    trail.current = [
      ...trail.current.filter((p) => now - p.at < TRAIL_MS),
      { ...smoothed.current, at: now },
    ];
    setPosition(smoothed.current);
    // `setup` is derived from `layout` each render; depend on the layout itself.
  }, [state, now, anchors, layout, heading, goalKiosk]);

  const lost = !!beacon && now - beacon.lastSeenAt > LOST_AFTER_MS;
  const heard = state === 'scanning' && (heardKiosks.length > 0 || (!!beacon && !lost));
  useEffect(() => onBeacon?.(heard), [heard, onBeacon]);

  const raw = !lost && setup ? position : null;
  // Too unsure (e.g. outside the boards' triangle with the back to them): no arrow.
  const unsure = !!raw && raw.uncertainty > Math.max(1.5, 0.8 * Math.hypot(raw.x, raw.y));
  const here = raw && !unsure ? raw : null;
  const meters = here
    ? Math.hypot(here.x, here.y)
    : beacon && !lost
      ? estimateDistanceM(beacon.rssi, setup?.rssiAt1m.A ?? DEFAULT_RSSI_AT_1M)
      : null;
  const step = meters != null ? distanceStep(meters) : null;
  const near = !!step?.near;
  const bearing =
    here && setup?.forwardHeading != null
      ? roomToCompass(roomBearing(here, { x: 0, y: 0 }), setup.forwardHeading)
      : null;
  // The arrow turns with the compass; without one, with the walking direction.
  const walking =
    here && setup?.forwardHeading != null
      ? movementBearing(trail.current, now, setup.forwardHeading)
      : null;
  const facing = heading ?? walking;
  const relative = bearing != null && facing != null ? relativeDeg(bearing, facing) : null;
  const showArrow = relative != null && !lost && !near;
  const fresh = (at?: number) => at != null && now - at < BOARD_FRESH_MS;
  const boardsMissing = !fresh(anchors.B?.lastSeenAt) || !fresh(anchors.C?.lastSeenAt);

  // Why there is no arrow yet (or what the arrow is based on without a compass).
  const status =
    !beacon || lost || near
      ? ''
      : layout === undefined
        ? '키오스크 정보를 불러오는 중이에요.'
        : !setup
          ? '이 키오스크는 아직 보드 설정이 없어요. 매장 직원에게 문의해 주세요.'
          : boardsMissing
            ? '보드 B, C 신호가 필요해요. 두 보드가 켜져 있는지 확인해 주세요.'
            : unsure
              ? '보드 3개 위치가 아직 불확실해요. 보드들 사이 쪽으로 몇 걸음 움직여 보세요.'
              : !here
                ? '보드 3개로 위치를 찾는 중이에요.'
                : facing == null
                  ? '나침반이 없어요. 몇 걸음 걸으면 걷는 방향으로 화살표가 나타나요.'
                  : heading == null
                    ? '화살표: 보드 3개와 걷는 방향으로 찾았어요 (나침반 없음)'
                    : '';

  const floorSentence =
    move && currentFloor != null && goalFloor != null
      ? `지금 ${floorLabel(currentFloor)}이에요. 찾는 매장은 ${floorLabel(goalFloor)}에 있어요. ${floorLabel(goalFloor)}으로 ${move === 'up' ? '올라가' : '내려가'} 주세요.`
      : '';
  const sentence = floorSentence
    ? floorSentence
    : !beacon
      ? ''
      : lost
        ? '키오스크 신호를 잃었어요. 왔던 쪽으로 조금 돌아가 보세요.'
        : near
          ? `${beacon.kioskId} 키오스크 바로 앞이에요.`
          : showArrow
            ? `키오스크는 ${sideLabel(relative ?? 0)}, ${clockPosition(relative ?? 0)}시 방향, ${withCopula(step?.label ?? '')}`
            : `${beacon.kioskId} 키오스크 신호를 찾았어요. ${withCopula(step?.label ?? '')}`;

  useEffect(() => {
    if (!focused) {
      lastSpoken.current = '';
      return;
    }
    if (!sentence) return;
    const key = sentence.replace(/\d+시 방향/, '');
    if (key === lastSpoken.current) return;
    lastSpoken.current = key;
    say(sentence);
  }, [sentence, focused, say]);

  async function begin() {
    // Start the scan first, straight from the tap: Chrome refuses a scan that
    // isn't started by one, and waiting for the compass prompt first can use it up.
    const scanning = start();
    const compass = compassStatus === 'needs-permission' ? allowCompass() : Promise.resolve();
    await Promise.all([scanning, compass]);
  }

  return (
    <View className="gap-4">
      {state === 'unsupported' && (
        <View className="gap-2 rounded-2xl border border-border bg-card p-5">
          <Text variant="h4" aria-level={2}>
            이 브라우저는 블루투스 신호를 읽을 수 없어요
          </Text>
          <Text>Android 휴대폰의 Chrome에서만 테스트할 수 있어요.</Text>
          <Text>1. Chrome 주소창에 chrome://flags 를 입력해요.</Text>
          <Text>2. Experimental Web Platform features 를 Enabled로 바꿔요.</Text>
          <Text>3. Chrome을 다시 시작하고 이 화면을 다시 열어요.</Text>
        </View>
      )}
      {state === 'denied' && (
        <Text accessibilityRole="alert">
          {Platform.OS === 'web'
            ? '블루투스 또는 위치 권한이 거부됐어요. Chrome 설정에서 허용한 뒤 다시 시도해 주세요.'
            : '블루투스 권한이 거부됐어요. 휴대폰 설정의 갈지도 앱에서 블루투스를 허용한 뒤 다시 시도해 주세요.'}
        </Text>
      )}
      {state === 'failed' && (
        <Text accessibilityRole="alert">
          블루투스 검색을 시작하지 못했어요. 블루투스와 위치가 켜져 있는지 확인해 주세요.
        </Text>
      )}
      {(state === 'idle' || state === 'denied' || state === 'failed') && (
        <Button variant="default" onPress={() => void begin()}>
          <Icon as={Bluetooth} size={19} className="text-primary-foreground" accessible={false} />
          <Text>매장 신호 찾기</Text>
        </Button>
      )}

      {state === 'scanning' && !targetStoreId && cafes.size > 1 && (
        <View className="gap-2" accessibilityRole="radiogroup" aria-label="어느 매장으로 갈까요?">
          <Text variant="h4" aria-level={2}>
            어느 매장으로 갈까요?
          </Text>
          {[...cafes.values()].map((cafe) => {
            const chosen = cafe.storeId === (goalStore ?? (goalKiosk && infos[goalKiosk]?.storeId));
            return (
              <Button
                key={cafe.storeId}
                variant={chosen ? 'default' : 'outline'}
                accessibilityRole="radio"
                accessibilityState={{ checked: chosen }}
                onPress={() => setPicked(cafe.storeId)}
                className="justify-between"
              >
                <Text translate={false}>{cafe.name}</Text>
                {cafe.floor != null && <Text>{floorLabel(cafe.floor)}</Text>}
              </Button>
            );
          })}
        </View>
      )}

      {state === 'scanning' && currentFloor != null && (
        <Text testID="kiosk-floor" className="text-center text-lg font-bold">
          {`지금 ${floorLabel(currentFloor)}에 있어요`}
        </Text>
      )}

      {state === 'scanning' && move && goalFloor != null && (
        <View
          testID="floor-tile"
          className="items-center gap-3 rounded-3xl bg-secondary p-6"
          accessible
          accessibilityRole="alert"
          accessibilityLabel={floorSentence}
        >
          <Icon as={move === 'up' ? ArrowUp : ArrowDown} size={96} className="text-primary" />
          <Text className="text-center text-3xl font-extrabold">
            {`${floorLabel(goalFloor)}으로 ${move === 'up' ? '올라가세요' : '내려가세요'}`}
          </Text>
          <Text translate={false} className="text-center">
            {goalName ?? '매장'}
          </Text>
          <Text className="text-center">
            계단이나 엘리베이터로 이동하면 그 층의 보드로 방향을 안내해요.
          </Text>
        </View>
      )}

      {state === 'scanning' && !move && (
        <View className="items-center gap-3 rounded-3xl bg-card p-6">
          {!beacon && <Text>매장 신호를 찾는 중이에요. 매장 쪽으로 가까이 가 보세요.</Text>}
          {beacon && (
            <>
              <Text variant="h3" aria-level={2} translate={false}>
                {goalName ? `${goalName} · ${beacon.kioskId}` : `${beacon.kioskId} 키오스크`}
              </Text>
              <View
                testID="kiosk-tile"
                className={cn(
                  'w-full items-center gap-2 rounded-3xl p-6',
                  near && !lost ? 'bg-success' : 'bg-secondary',
                )}
              >
                <View
                  className="h-28 items-center justify-center"
                  accessible={false}
                  importantForAccessibility="no-hide-descendants"
                >
                  {showArrow ? (
                    <View
                      testID="kiosk-arrow"
                      style={{ transform: [{ rotate: `${relative}deg` }] }}
                    >
                      <Icon as={ArrowUp} size={96} className="text-primary" />
                    </View>
                  ) : near && !lost ? (
                    <Icon as={ArrowUp} size={96} className="text-success-foreground" />
                  ) : (
                    <Icon as={Compass} size={72} className="text-primary" />
                  )}
                </View>
                {showArrow && (
                  <Text className="text-xl font-bold">
                    {`${sideLabel(relative ?? 0)} · ${clockPosition(relative ?? 0)}시 방향`}
                  </Text>
                )}
                <Text
                  className={cn(
                    'text-3xl font-extrabold',
                    near && !lost && 'text-success-foreground',
                  )}
                >
                  {lost ? '신호 없음' : (step?.label ?? '')}
                </Text>
                {near && !lost && (
                  <Text className="text-center text-success-foreground">
                    키오스크 화면을 확인해 주세요.
                  </Text>
                )}
              </View>
              {!!status && (
                <Text testID="kiosk-status" className="text-center">
                  {status}
                </Text>
              )}
            </>
          )}
        </View>
      )}

      {state === 'scanning' && !!sentence && (
        <Button variant="outline" onPress={() => app.readAloud(sentence)}>
          <Icon as={Volume2} size={19} className="text-primary" accessible={false} />
          <Text>지금 안내 듣기</Text>
        </Button>
      )}
      {compassStatus === 'needs-permission' && state === 'scanning' && (
        <Button variant="outline" onPress={() => void allowCompass()}>
          <Icon as={Compass} size={19} className="text-primary" accessible={false} />
          <Text>나침반 허용하기</Text>
        </Button>
      )}
      {state === 'scanning' && (
        <Button variant="ghost" onPress={stop}>
          <Text>검색 멈추기</Text>
        </Button>
      )}
    </View>
  );
}
