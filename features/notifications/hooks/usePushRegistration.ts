import { useEffect } from 'react';
import { AppState, Platform } from 'react-native';
import NetInfo from '@react-native-community/netinfo';
import { useCalendars, useLocales } from 'expo-localization';
import * as Notifications from 'expo-notifications';
import { useTranslation } from 'react-i18next';
import { logWarning } from '../../../utils/errorLog';
import { ensureNotificationChannels } from '../channels';
import { onNotificationPermissionGranted } from '../permissions';
import { ensureNotificationMigration } from '../services/notificationMigration';
import { readPushMetadata } from '../services/pushMetadata';
import { registerPushToken } from '../services/pushTokens';

if (Platform.OS !== 'web') {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });
}

export function usePushRegistration(accessToken: string | null, authLoading: boolean): void {
  const { i18n } = useTranslation('notifications');
  const language = i18n.resolvedLanguage ?? i18n.language ?? 'en';
  const zone = useCalendars()[0]?.timeZone;
  const region = useLocales()[0]?.regionCode;

  useEffect(() => {
    if (authLoading || Platform.OS === 'web') return;
    let active = true;
    let run = 0;
    let wasOffline = false;
    const translate = i18n.getFixedT(language, 'notifications');
    const refresh = async () => {
      const turn = ++run;
      const isCurrent = () => active && turn === run;
      try {
        const [migrated, channelsReady] = await Promise.all([
          ensureNotificationMigration(accessToken),
          ensureNotificationChannels(language, translate),
        ]);
        if (!isCurrent() || !accessToken) return;
        const metadata = readPushMetadata(language);
        if (migrated && channelsReady) metadata.yetenekler = ['sunucu_bildirim_v1'];
        void registerPushToken(accessToken, metadata, isCurrent);
      } catch {
        logWarning('notifications.registration', new Error('Bildirim kayıt bilgileri hazırlanamadı'));
      }
    };
    void refresh();
    const appState = AppState.addEventListener('change', (state) => {
      if (state === 'active') void refresh();
    });
    const unsubscribePermission = onNotificationPermissionGranted(() => void refresh());
    const unsubscribeNetwork = NetInfo.addEventListener((state) => {
      const online = state.isConnected === true && state.isInternetReachable !== false;
      if (online && wasOffline) void refresh();
      wasOffline = !online;
    });
    return () => {
      active = false;
      appState.remove();
      unsubscribePermission();
      unsubscribeNetwork();
    };
  }, [accessToken, authLoading, i18n, language, region, zone]);
}
