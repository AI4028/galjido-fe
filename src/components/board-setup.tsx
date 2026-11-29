import { ArrowUp, Compass, MapPin } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { Input } from '@/components/ui/input';
import { Text } from '@/components/ui/text';
import {
  ANCHOR_LETTERS,
  spotsFromDistances,
  type AnchorLetter,
  type BoardLayout,
  type BoardSetup,
  type Position,
  type Spot,
} from '@/lib/ble-position';
import type { AnchorReading } from '@/lib/use-ble-scan';

const HEARD_MS = 3000;

/** Text field for a number of metres; keeps what is typed until it is a number. */
export function MetreField({
  label,
  value,
  onValue,
}: {
  label: string;
  value: number;
  onValue: (value: number) => void;
}) {
  const [text, setText] = useState(String(value));
  useEffect(() => {
    if (Number(text) !== value) setText(String(value));
    // Only follow outside changes (e.g. a loaded layout), not every keystroke.
  }, [value]);
  return (
    <View className="flex-1 gap-1">
      <Text variant="small">{label}</Text>
      <Input
        value={text}
        accessibilityLabel={label}
        inputMode="decimal"
        onChangeText={(next) => {
          setText(next);
          const number = Number(next.replace(',', '.'));
          if (next.trim() !== '' && Number.isFinite(number)) onValue(number);
        }}
      />
    </View>
  );
}

type FormProps = {
  layout: BoardLayout;
  onChange: (layout: BoardLayout) => void;
  heading: number | null;
  kioskRssi: number | null;
  anchors: Partial<Record<AnchorLetter, AnchorReading>>;
  now: number;
};

/**
 * Staff setup for three-board finding: distances between the boards, which
 * side board C is on, the compass direction from the kiosk to board B, and a
 * 1 m calibration for each board. Customers never see this.
 */
export function BoardLayoutForm({ layout, onChange, heading, kioskRssi, anchors, now }: FormProps) {
  const heard = (letter: AnchorLetter) => {
    const reading = anchors[letter];
    return reading && now - reading.lastSeenAt < HEARD_MS ? reading : null;
  };
  const spots = spotsFromDistances(layout.ab, layout.ac, layout.bc, layout.cSide);
  const set = (changes: Partial<BoardLayout>) => onChange({ ...layout, ...changes });
  const calibrate = (board: 'a' | 'b' | 'c', rssi: number) =>
    set({ rssiAt1m: { ...layout.rssiAt1m, [board]: Math.round(rssi) } });

  return (
    <View className="gap-5">
      <View className="gap-1">
        <Text testID="board-heard-A">
          {kioskRssi != null
            ? `키오스크 보드: 신호 ${Math.round(kioskRssi)}dBm`
            : '키오스크 보드: 신호 없음'}
        </Text>
        {ANCHOR_LETTERS.map((letter) => {
          const reading = heard(letter);
          return (
            <Text key={letter} testID={`board-heard-${letter}`}>
              {reading
                ? `보드 ${letter}: 신호 ${Math.round(reading.rssi)}dBm`
                : `보드 ${letter}: 신호 없음`}
            </Text>
          );
        })}
      </View>

      <View className="gap-2">
        <Text className="font-bold">1. 보드 사이 거리 (m)</Text>
        <Text variant="muted">줄자로 보드와 보드 사이를 직선으로 재 주세요.</Text>
        <View className="flex-row gap-3">
          <MetreField label="키오스크–B" value={layout.ab} onValue={(ab) => set({ ab })} />
          <MetreField label="키오스크–C" value={layout.ac} onValue={(ac) => set({ ac })} />
          <MetreField label="B–C" value={layout.bc} onValue={(bc) => set({ bc })} />
        </View>
      </View>

      <View className="gap-2">
        <Text className="font-bold">2. 보드 C는 어느 쪽인가요?</Text>
        <Text variant="muted">키오스크 보드 앞에 서서 보드 B를 바라볼 때</Text>
        <View className="flex-row gap-3">
          {(['left', 'right'] as const).map((side) => (
            <Button
              key={side}
              className="flex-1"
              variant={layout.cSide === side ? 'default' : 'outline'}
              accessibilityState={{ selected: layout.cSide === side }}
              onPress={() => set({ cSide: side })}
            >
              <Text>{side === 'left' ? '왼쪽' : '오른쪽'}</Text>
            </Button>
          ))}
        </View>
      </View>

      <View className="gap-2">
        <Text className="font-bold">3. 앞 방향 (키오스크 → 보드 B)</Text>
        <Text testID="board-forward">{`저장된 앞 방향: 나침반 ${layout.forwardHeading}°`}</Text>
        <Button
          variant="outline"
          disabled={heading == null}
          onPress={() => heading != null && set({ forwardHeading: Math.round(heading) })}
        >
          <Icon as={Compass} size={19} className="text-primary" accessible={false} />
          <Text>키오스크 앞에서 보드 B 쪽을 보고 저장</Text>
        </Button>
        {heading == null && (
          <Text variant="muted">
            나침반이 없어요. 나침반을 허용하거나 휴대폰을 8자로 움직여 주세요.
          </Text>
        )}
      </View>

      <View className="gap-2">
        <Text className="font-bold">4. 거리 보정 (각 보드 1m 앞에서)</Text>
        <Button
          variant="outline"
          disabled={kioskRssi == null}
          onPress={() => kioskRssi != null && calibrate('a', kioskRssi)}
        >
          <Text>{`키오스크 보드 1m 앞에서 보정 (지금 ${layout.rssiAt1m.a}dBm)`}</Text>
        </Button>
        {ANCHOR_LETTERS.map((letter) => {
          const reading = heard(letter);
          const board = letter === 'B' ? 'b' : 'c';
          return (
            <Button
              key={letter}
              variant="outline"
              disabled={!reading}
              onPress={() => reading && calibrate(board, reading.rssi)}
            >
              <Text>{`보드 ${letter} 1m 앞에서 보정 (지금 ${layout.rssiAt1m[board]}dBm)`}</Text>
            </Button>
          );
        })}
      </View>

      {spots ? (
        <BoardMap
          setup={{
            spots,
            forwardHeading: layout.forwardHeading,
            rssiAt1m: { A: layout.rssiAt1m.a, B: layout.rssiAt1m.b, C: layout.rssiAt1m.c },
          }}
          position={null}
        />
      ) : (
        <Text accessibilityRole="alert">
          이 거리로는 삼각형을 만들 수 없어요. 세 거리를 다시 재 주세요.
        </Text>
      )}
    </View>
  );
}

/** Line from the customer to the kiosk on the map, with an arrowhead toward it. */
function kioskPath(from: { left: number; top: number }, to: { left: number; top: number }) {
  const dx = to.left - from.left;
  const dy = to.top - from.top;
  const length = Math.hypot(dx, dy);
  if (length < 24) return null; // Right next to the kiosk: nothing to draw.
  const angle = (Math.atan2(dy, dx) * 180) / Math.PI; // Screen angle, 0 = right.
  const head = { left: from.left + dx * 0.55, top: from.top + dy * 0.55 };
  return (
    <>
      <View
        className="absolute bg-primary"
        style={{
          left: (from.left + to.left) / 2 - length / 2,
          top: (from.top + to.top) / 2 - 1.5,
          width: length,
          height: 3,
          transform: [{ rotate: `${angle}deg` }],
        }}
      />
      <View
        testID="board-map-arrow"
        className="absolute"
        style={{
          left: head.left - 14,
          top: head.top - 14,
          // ArrowUp points up (screen −90°); turn it to the line's angle.
          transform: [{ rotate: `${angle + 90}deg` }],
        }}
      >
        <Icon as={ArrowUp} size={28} className="text-primary" />
      </View>
    </>
  );
}

/**
 * Small top-down map of the room: forward is up. Decorative; the same
 * information is in the text above it.
 */
export function BoardMap({ setup, position }: { setup: BoardSetup; position: Position | null }) {
  const size = 240;
  const points: Spot[] = [{ x: 0, y: 0 }, setup.spots.B, setup.spots.C];
  if (position) points.push(position);
  const minX = Math.min(...points.map((p) => p.x)) - 1;
  const maxX = Math.max(...points.map((p) => p.x)) + 1;
  const minY = Math.min(...points.map((p) => p.y)) - 1;
  const maxY = Math.max(...points.map((p) => p.y)) + 1;
  const scale = size / Math.max(maxX - minX, maxY - minY);
  const place = (p: Spot) => ({ left: (p.x - minX) * scale, top: (maxY - p.y) * scale });
  // Uncertainty circle: at least the pin, at most a third of the map.
  const ring = position ? Math.min(size / 3, Math.max(12, position.uncertainty * scale)) : 0;
  const dot = (p: Spot, label: string, strong = false) => (
    <View
      key={label}
      className={`absolute h-8 w-8 items-center justify-center rounded-full ${strong ? 'bg-primary' : 'bg-secondary'}`}
      style={{ left: place(p).left - 16, top: place(p).top - 16 }}
    >
      <Text
        translate={false}
        className={`text-sm font-bold ${strong ? 'text-primary-foreground' : 'text-secondary-foreground'}`}
      >
        {label}
      </Text>
    </View>
  );
  return (
    <View
      testID="board-map"
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      className="self-center overflow-hidden rounded-2xl border border-border bg-muted"
      style={{ width: size + 32, height: size + 32, padding: 16 }}
    >
      <View style={{ width: size, height: size }}>
        {position && (
          <View
            className="absolute rounded-full border-2 border-primary"
            style={{
              left: place(position).left - ring,
              top: place(position).top - ring,
              width: 2 * ring,
              height: 2 * ring,
            }}
          />
        )}
        {position && kioskPath(place(position), place({ x: 0, y: 0 }))}
        {dot({ x: 0, y: 0 }, 'K', true)}
        {dot(setup.spots.B, 'B')}
        {dot(setup.spots.C, 'C')}
        {position && (
          <View
            testID="board-map-me"
            className="absolute"
            style={{ left: place(position).left - 12, top: place(position).top - 12 }}
          >
            <Icon as={MapPin} size={24} className="text-primary" />
          </View>
        )}
      </View>
    </View>
  );
}
