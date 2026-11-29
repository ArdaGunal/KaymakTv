import { useEffect, useRef } from 'react';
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
import { onPushKaydiDevamEtti, pushKaydiAskida, registerPushToken } from '../services/pushTokens';
import { onOturumKusagiDegisti, oturumKusagi } from '../../../services/auth/oturumDenetimi';
import { onKimlikDegisti } from '../../../services/auth/benKimligi';

const MIGRATION_RETRY_DELAYS = [30_000, 120_000, 600_000];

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
  const retry = useRef({ epoch: -1, attempts: 0 });

  useEffect(() => {
    if (authLoading || Platform.OS === 'web') return;
    let active = true;
    let run = 0;
    let wasOffline = false;
    let epoch = oturumKusagi();
    let kayitAtlandi = false;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;
    const cancelRetry = () => {
      clearTimeout(retryTimer);
      retryTimer = undefined;
    };
    const translate = i18n.getFixedT(language, 'notifications');
    const refresh = async () => {
      if (!active || epoch !== oturumKusagi()) return;
      kayitAtlandi = false;
      const turn = ++run;
      const refreshEpoch = epoch;
      const isCurrent = () => active && turn === run && refreshEpoch === oturumKusagi();
      if (retry.current.epoch !== epoch) retry.current = { epoch, attempts: 0 };
      const migration = ensureNotificationMigration(accessToken).catch(() => false).then((migrated) => {
        if (!isCurrent() || !accessToken) return migrated;
        if (migrated) {
          cancelRetry();
          retry.current.attempts = 0;
        } else if (retryTimer === undefined && retry.current.attempts < MIGRATION_RETRY_DELAYS.length) {
          retryTimer = setTimeout(() => {
            retryTimer = undefined;
            if (!active || refreshEpoch !== oturumKusagi()) return;
            retry.current.attempts++;
            void refresh();
          }, MIGRATION_RETRY_DELAYS[retry.current.attempts]);
        }
        return migrated;
      });
      try {
        const [migrated, channelsReady] = await Promise.all([
          migration,
          ensureNotificationChannels(language, translate),
        ]);
        if (!isCurrent() || !accessToken) return;
        if (pushKaydiAskida()) {
          kayitAtlandi = true;
          return;
        }
        const metadata = readPushMetadata(language);
        if (migrated && channelsReady) metadata.yetenekler = ['sunucu_bildirim_v1'];
        void registerPushToken(accessToken, metadata, isCurrent);
      } catch {
        logWarning('notifications.registration', new Error('Bildirim kayıt bilgileri hazırlanamadı'));
      }
    };
    const unsubscribeEpoch = onOturumKusagiDegisti(cancelRetry);
    const unsubscribeResume = onPushKaydiDevamEtti(() => {
      if (kayitAtlandi) void refresh();
    });
    const unsubscribeIdentity = onKimlikDegisti(() => {
      // AuthContext aynı olayda kuşağı ilerletir. Dinleyiciler bitince yeni kuşağı al.
      void Promise.resolve().then(() => {
        epoch = oturumKusagi();
        void refresh();
      });
    });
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
      cancelRetry();
      unsubscribeEpoch();
      unsubscribeResume();
      unsubscribeIdentity();
      appState.remove();
      unsubscribePermission();
      unsubscribeNetwork();
    };
  }, [accessToken, authLoading, i18n, language, region, zone]);
}
