import { useEffect } from 'react';
import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import { useOneGelince } from '../../feed/hooks/useOneGelince';
import { onKimlikDegisti } from '../../../services/auth/benKimligi';
import { refreshInbox } from '../store/notificationInbox';

export function useInboxSync(token: string | null): void {
  useOneGelince(() => { if (token) void refreshInbox(token); }, !!token);
  useEffect(() => {
    if (!token) return;
    let active = true;
    const refresh = () => { if (active) void refreshInbox(token); };
    refresh();
    // AuthContext aynı olayda önceki hesabın kutusunu sıfırlar.
    const reset = onKimlikDegisti(() => { void Promise.resolve().then(refresh); });
    const listener = Platform.OS === 'web' ? null : Notifications.addNotificationReceivedListener(refresh);
    return () => { active = false; reset(); listener?.remove(); };
  }, [token]);
}
