import { supabase } from '../../feed/services/supabaseClient';
import type { InboxRow } from './notificationApi';
import { getCachedInboxRow } from '../store/notificationInbox';
import { normalizeNotificationId, NOTIFICATION_INBOX, notificationObject, resolveInboxTarget, resolvePushRoute } from './notificationRoutes';

export function openInboxRow(row: InboxRow, signal?: AbortSignal): Promise<string> {
  return resolveInboxTarget(row.target, row.actorId, async (id) => {
    const query = supabase.from('users').select('username').eq('id', id);
    const { data, error } = await (signal ? query.abortSignal(signal) : query).maybeSingle();
    if (error) throw error;
    return data?.username ?? null;
  });
}

export async function openNotificationPush(
  token: string, raw: unknown, signal: AbortSignal,
  lookup = getCachedInboxRow, openRow = openInboxRow,
): Promise<{ route: string; rowId?: string }> {
  const data = notificationObject(raw);
  const id = normalizeNotificationId(data?.kutu_id) ?? undefined;
  const route = resolvePushRoute(raw);
  if (route !== null) return { route, rowId: id };
  // Worker yalnızca liste ucu sağlıyor. Eksik satırda kutu normal yoldan açılır.
  const row = id ? lookup(token, id) : null;
  return row ? { route: await openRow(row, signal), rowId: row.id } : { route: NOTIFICATION_INBOX };
}
