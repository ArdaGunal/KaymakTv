import { useCallback, useRef } from 'react';
import { useFocusEffect, useRouter, type Href } from 'expo-router';
import { useAuth } from '../../../context/AuthContext';
import { oturumKusagi } from '../../../services/auth/oturumDenetimi';
import { useFollowRequests } from '../../../hooks/useFollowRequests';
import { type InboxRow } from '../services/notificationApi';
import { openInboxRow } from '../services/openNotification';
import { NOTIFICATION_INBOX } from '../services/notificationRoutes';
import {
  changeInbox, EMPTY_INBOX, inboxBelongsTo, loadMoreInbox, refreshInbox, useNotificationInbox,
} from '../store/notificationInbox';

export function useInboxScreen() {
  const { accessToken, isGuest } = useAuth();
  const token = isGuest ? null : accessToken;
  const router = useRouter();
  const requests = useFollowRequests();
  const inbox = useNotificationInbox((state) => inboxBelongsTo(token) ? state : EMPTY_INBOX);
  const live = useRef({ token, tap: 0 });
  live.current.token = token;

  useFocusEffect(useCallback(() => {
    if (token) void refreshInbox(token);
    return () => { live.current.tap++; };
  }, [token]));

  const open = async (row: InboxRow) => {
    if (!token) return;
    const tap = ++live.current.tap;
    const epoch = oturumKusagi();
    if (!row.read) void changeInbox(token, 'okundu', row.id);
    const route = await openInboxRow(row).catch(() => NOTIFICATION_INBOX);
    if (live.current.token === token && live.current.tap === tap && epoch === oturumKusagi()
      && route !== NOTIFICATION_INBOX) router.push(route as Href);
  };

  return {
    ...requests, inbox, token,
    refresh: async () => {
      await Promise.all([requests.refetch(), token ? refreshInbox(token) : undefined]);
    },
    more: () => token && loadMoreInbox(token),
    readAll: () => token && changeInbox(token, 'okundu'),
    remove: (id: string) => token && changeInbox(token, 'sil', id),
    open,
  };
}
