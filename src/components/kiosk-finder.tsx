import { ArrowUp, Bluetooth, Compass, Volume2 } from 'lucide-react-native';
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { BoardMap } from '@/components/board-setup';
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
import { clockPosition, relativeDeg, sideLabel } from '@/lib/direction';
import { useBleScan } from '@/lib/use-ble-scan';
import type { HeadingStatus } from '@/lib/use-heading';
import { cn } from '@/lib/utils';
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
};

/**
 * Customer guidance to the kiosk with three Bluetooth boards: the kiosk board
 * ("LK…") and position boards B and C ("LA…B/C"). Staff set the boards up once
 * (`/kiosk-boards`); the layout comes from the server by the kiosk id heard.
 * The phone's position from all three signals gives the arrow, which turns
 * with the compass (or the walking direction without one), and the room map.
 * Web: Android Chrome with the experimental Web Platform features flag.
 */
export function KioskFinder({ heading, compassStatus, allowCompass, onBeacon }: Props) {
  const app = useApp();
  const history = useRef<{ at: number; rssi: number }[]>([]);
  const lastFix = useRef(0);
  const smoothed = useRef<Position | null>(null);
  const trail = useRef<(Position & { at: number })[]>([]);
  const [layout, setLayout] = useState<BoardLayout | null | undefined>(undefined);
  const [layoutFor, setLayoutFor] = useState<string | null>(null);
  const [position, setPosition] = useState<Position | null>(null);
  const [now, setNow] = useState(Date.now());
  const lastSpoken = useRef('');
  // Speak only while this screen is shown; clear our banner when it's left.
  const [focused, setFocused] = useState(true);
  const lastAnnounced = useRef<string | null>(null);
  useFocusEffect(
    useCallback(() => {
      setFocused(true);
      return () => {
        setFocused(false);
        if (lastAnnounced.current) app.clearNotice(lastAnnounced.current);
      };
    }, [app]),
  );

  const onReading = useCallback((rssi: number) => {
    const at = Date.now();
    history.current = [...history.current.filter((h) => at - h.at < HISTORY_MS), { at, rssi }];
  }, []);
  const { state, beacon, anchors, start, stop } = useBleScan(onReading);

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(timer);
  }, []);

  // The board layout staff saved for the kiosk we hear.
  const kioskId = beacon?.kioskId ?? null;
  useEffect(() => {
    if (!kioskId || layoutFor === kioskId) return;
    setLayoutFor(kioskId);
    setLayout(undefined);
    void app.api
      .kioskInfo(kioskId)
      .then((info) => setLayout(info.boards ?? null))
      .catch(() => setLayout(null));
  }, [kioskId, layoutFor, app.api]);
  const setup = setupFromLayout(layout);

  // The phone's position from all three signals, about once a second.
  useEffect(() => {
    if (state !== 'scanning' || now - lastFix.current < FIX_EVERY_MS) return;
    lastFix.current = now;
    const recent = history.current.filter((h) => now - h.at < 1500).map((h) => h.rssi);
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
  }, [state, now, anchors, layout, heading]);

  const lost = !!beacon && now - beacon.lastSeenAt > LOST_AFTER_MS;
  const heard = state === 'scanning' && !!beacon && !lost;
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
                  ? '나침반이 없어요. 몇 걸음 걸으면 걷는 방향으로 화살표가 나타나요. 지도에도 방향이 보여요.'
                  : heading == null
                    ? '화살표: 보드 3개와 걷는 방향으로 찾았어요 (나침반 없음)'
                    : '';

  const sentence = !beacon
    ? ''
    : lost
      ? '키오스크 신호를 잃었어요. 왔던 쪽으로 조금 돌아가 보세요.'
      : near
        ? `${beacon.kioskId} 키오스크 바로 앞이에요.`
        : showArrow
          ? `키오스크는 ${sideLabel(relative ?? 0)}, ${clockPosition(relative ?? 0)}시 방향, ${withCopula(step?.label ?? '')}`
          : `${beacon.kioskId} 키오스크 신호를 찾았어요. ${withCopula(step?.label ?? '')}`;

  useEffect(() => {
    if (!sentence || !focused) return;
    const key = sentence.replace(/\d+시 방향/, '');
    if (key === lastSpoken.current) return;
    lastSpoken.current = key;
    lastAnnounced.current = sentence;
    app.announce(sentence);
  }, [sentence, focused, app]);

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
          블루투스 또는 위치 권한이 거부됐어요. Chrome 설정에서 허용한 뒤 다시 시도해 주세요.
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
          <Text>키오스크 신호 찾기 시작</Text>
        </Button>
      )}

      {state === 'scanning' && (
        <View className="items-center gap-3 rounded-3xl bg-card p-6">
          {!beacon && <Text>키오스크 신호를 찾는 중이에요. 키오스크 쪽으로 가까이 가 보세요.</Text>}
          {beacon && (
            <>
              <Text variant="h3" aria-level={2}>{`${beacon.kioskId} 키오스크`}</Text>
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
              {here && setup && <BoardMap setup={setup} position={here} />}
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
