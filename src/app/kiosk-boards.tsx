import { Bluetooth, Save } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { BoardLayoutForm } from '@/components/board-setup';
import { NavLink, Screen } from '@/components/screen';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { errorMessage, type KioskInfo } from '@/lib/api';
import { floorLabel } from '@/lib/ble-floor';
import { spotsFromDistances, type BoardLayout } from '@/lib/ble-position';
import { secrets } from '@/lib/storage';
import { useBleScan } from '@/lib/use-ble-scan';
import { useHeading } from '@/lib/use-heading';
import { useApp } from '@/providers/app-provider';

const STARTING_LAYOUT: BoardLayout = {
  ab: 4,
  ac: 3.6,
  bc: 3.2,
  cSide: 'right',
  forwardHeading: 0,
  rssiAt1m: { a: -59, b: -59, c: -59 },
};

// Staff only: set up where the kiosk's three Bluetooth boards stand, once. The
// layout is saved on the server, so customers' phones download it by kiosk id.
export default function KioskBoards() {
  const app = useApp();
  const { heading, status: compassStatus, request: allowCompass } = useHeading(true);
  const { state, beacon, anchors, start, stop } = useBleScan();
  const [key, setKey] = useState<string | null | undefined>(undefined);
  const [layout, setLayout] = useState<BoardLayout>(STARTING_LAYOUT);
  const [loadedFor, setLoadedFor] = useState<string | null>(null);
  const [heardInfo, setHeardInfo] = useState<KioskInfo | null>(null);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    void secrets
      .get(app.api.base, 'kiosk')
      .then((value) => setKey(value ?? null))
      .catch(() => setKey(null));
  }, [app.api]);

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(timer);
  }, []);

  // Start from the layout already saved for the kiosk we hear.
  const kioskId = beacon?.kioskId ?? null;
  useEffect(() => {
    if (!kioskId || loadedFor === kioskId) return;
    setLoadedFor(kioskId);
    void app.api
      .kioskInfo(kioskId)
      .then((info) => {
        setHeardInfo(info);
        if (info.boards) setLayout(info.boards);
      })
      .catch(() => {});
  }, [kioskId, loadedFor, app.api]);

  async function begin() {
    const scanning = start();
    const compass = compassStatus === 'needs-permission' ? allowCompass() : Promise.resolve();
    await Promise.all([scanning, compass]);
  }

  async function save() {
    if (!key) return;
    setSaving(true);
    setMessage('');
    try {
      await app.api.saveBoards(layout, key);
      setMessage('보드 설정을 저장했어요. 이제 고객 휴대폰에서 바로 쓸 수 있어요.');
      app.announce('보드 설정을 저장했어요.');
    } catch (error) {
      setMessage(errorMessage(error));
    } finally {
      setSaving(false);
    }
  }

  const kioskHeard = !!beacon && now - beacon.lastSeenAt < 3000;
  const valid = !!spotsFromDistances(layout.ab, layout.ac, layout.bc, layout.cSide);

  return (
    <Screen
      title="블루투스 보드 설정"
      subtitle="매장 직원용이에요. 키오스크 보드와 보드 B, C의 위치를 한 번만 설정하면 고객 휴대폰이 자동으로 받아 가요."
    >
      {key === null && (
        <Card>
          <CardContent className="gap-3">
            <Text>먼저 매장 주문 관리 화면에서 키오스크 키로 로그인해 주세요.</Text>
            <NavLink href="/kiosk">매장 주문 관리로 가기</NavLink>
          </CardContent>
        </Card>
      )}
      {!!key && (
        <View className="gap-5">
          {state === 'unsupported' && (
            <Text accessibilityRole="alert">
              이 브라우저는 블루투스 신호를 읽을 수 없어요. Android 휴대폰의 Chrome에서
              chrome://flags 의 Experimental Web Platform features 를 켜 주세요.
            </Text>
          )}
          {(state === 'idle' || state === 'denied' || state === 'failed') && (
            <Button onPress={() => void begin()}>
              <Icon
                as={Bluetooth}
                size={19}
                className="text-primary-foreground"
                accessible={false}
              />
              <Text>보드 신호 찾기 시작</Text>
            </Button>
          )}
          {(state === 'denied' || state === 'failed') && (
            <Text accessibilityRole="alert">
              블루투스 검색을 시작하지 못했어요. 블루투스, 위치, Chrome의 근처 기기 권한을 확인해
              주세요.
            </Text>
          )}
          {state === 'scanning' && kioskId && (
            // Two cafes can share a building: show whose boards these are.
            <Text testID="heard-kiosk" translate={false} className="font-bold">
              {[
                kioskId,
                heardInfo?.kioskId === kioskId ? heardInfo.storeName : null,
                heardInfo?.kioskId === kioskId && heardInfo.floor != null
                  ? floorLabel(heardInfo.floor)
                  : null,
              ]
                .filter(Boolean)
                .join(' · ')}
            </Text>
          )}
          {state === 'scanning' && (
            <BoardLayoutForm
              layout={layout}
              onChange={setLayout}
              heading={heading}
              kioskRssi={kioskHeard ? beacon!.rssi : null}
              anchors={anchors}
              now={now}
            />
          )}
          {state === 'scanning' && (
            <Button disabled={saving || !valid} onPress={() => void save()}>
              <Icon as={Save} size={19} className="text-primary-foreground" accessible={false} />
              <Text>서버에 저장</Text>
            </Button>
          )}
          {!!message && <Text accessibilityLiveRegion="polite">{message}</Text>}
          {state === 'scanning' && (
            <Button variant="ghost" onPress={stop}>
              <Text>검색 멈추기</Text>
            </Button>
          )}
          <NavLink href="/kiosk">매장 주문 관리로 돌아가기</NavLink>
        </View>
      )}
    </Screen>
  );
}
