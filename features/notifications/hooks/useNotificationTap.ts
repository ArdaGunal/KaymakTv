import { useEffect, useRef } from 'react';
import { Platform } from 'react-native';
import { useRouter, type Href } from 'expo-router';
import * as Notifications from 'expo-notifications';
import { oturumKusagi } from '../../../services/auth/oturumDenetimi';
import { logWarning } from '../../../utils/errorLog';
import { openNotificationPush } from '../services/openNotification';
import { NOTIFICATION_INBOX } from '../services/notificationRoutes';
import { changeInbox } from '../store/notificationInbox';

let lastHandled: string | null = null;

export function useNotificationTap(token: string | null): void {
  const router = useRouter();
  const routerRef = useRef(router);
  routerRef.current = router;

  useEffect(() => {
    if (!token || Platform.OS === 'web') return;
    let active = true;
    let liveResponseReceived = false;
    let lookup: { id: string; controller: AbortController } | undefined;
    const navigate = async (response: Notifications.NotificationResponse | null) => {
      const request = response?.notification.request;
      if (!active || !request || request.identifier === lastHandled || request.identifier === lookup?.id) return;
      lookup?.controller.abort();
      const current = { id: request.identifier, controller: new AbortController() };
      lookup = current;
      const epoch = oturumKusagi();
      const isCurrent = () => active && lookup === current && !current.controller.signal.aborted && epoch === oturumKusagi();
      try {
        const destination = await openNotificationPush(token, request.content.data, current.controller.signal)
          .catch(() => ({ route: NOTIFICATION_INBOX, rowId: undefined }));
        if (!isCurrent()) return;
        routerRef.current.push(destination.route as Href);
        lastHandled = current.id;
        if (destination.rowId) void changeInbox(token, 'okundu', destination.rowId);
        if (isCurrent()) await Notifications.clearLastNotificationResponseAsync?.();
      } catch {
        logWarning('notifications.tap', new Error('Bildirim hedefi açılamadı'));
      } finally {
        if (lookup === current) lookup = undefined;
      }
    };
    const listener = Notifications.addNotificationResponseReceivedListener((response) => {
      liveResponseReceived = true;
      void navigate(response);
    });
    void Notifications.getLastNotificationResponseAsync().then((response) => {
      if (!liveResponseReceived) return navigate(response);
    }).catch(() => {
      logWarning('notifications.tap', new Error('Son bildirim yanıtı okunamadı'));
    });
    return () => { active = false; lookup?.controller.abort(); listener.remove(); };
  }, [token]);
}
