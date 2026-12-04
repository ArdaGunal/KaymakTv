import { nativeColor } from '../../constants/mobilePalette';
import { Stack, Redirect } from 'expo-router';
import { View } from 'react-native';
import { useAuth } from '../../context/AuthContext';
import { useFeedSyncTrigger } from '../../features/feed/hooks/useFeedSyncTrigger';
import { NotificationPermissionCard } from '../../features/notifications/components/NotificationPermissionCard';
import { useInboxSync } from '../../features/notifications/hooks/useInboxSync';
import { useNotificationTap } from '../../features/notifications/hooks/useNotificationTap';
// 🔄 Otomatik Trakt aktarımı (§C33): eksikse sessizce tamamlar, tamamsa 6
// saatte bir fark turu (§D15). Trakt hesabı değilse HİÇBİR ŞEY yapmaz.
import { useOtomatikAktarim } from '../../hooks/useOtomatikAktarim';
import { useKutuphaneHazir } from '../../hooks/useKutuphaneHazir';
import SyncStatusBanner from '../../components/SyncStatusBanner';
// M492 · ad onaylanmadıysa (yeni hesap / kural dışı eski ad) isim ekranına yönlendirir.
import { useAdOnayKapisi } from '../../hooks/useAdOnayKapisi';

export default function ProtectedLayout() {
  const { accessToken, isGuest, authProvider } = useAuth();
  const token = isGuest ? null : accessToken;
  // HIZ-02 B3: önce görünen veri (kütüphane), sonra akış ve aktarım.
  const kutuphaneHazir = useKutuphaneHazir();
  useFeedSyncTrigger(accessToken, isGuest, authProvider === 'trakt');
  useInboxSync(token);
  useNotificationTap(token);
  useOtomatikAktarim(kutuphaneHazir);
  const notificationUserId = useAdOnayKapisi();

  if (!accessToken && !isGuest) {
    return <Redirect href="/" />;
  }

  return (
    <View style={{ flex: 1 }}>
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: nativeColor('surface', '#171717') } }}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="account" />
        <Stack.Screen name="dev-panel" />
        <Stack.Screen name="notifications" />
        <Stack.Screen name="notification-settings" />
      </Stack>
      {/* Tek mount noktası — tüm korumalı ekranların (sekmeler + ayarlar +
          hata günlüğü) üzerinde, dokunuşları engellemeden görünür. */}
      <SyncStatusBanner />
      <NotificationPermissionCard token={token} userId={notificationUserId} />
    </View>
  );
}
