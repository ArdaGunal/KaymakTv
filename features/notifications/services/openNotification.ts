import { supabase } from '../../feed/services/supabaseClient';
import type { InboxRow } from './notificationApi';
import { getCachedInboxRow, refreshInbox } from '../store/notificationInbox';
import { normalizeNotificationId, NOTIFICATION_INBOX, notificationObject, resolveInboxTarget, resolvePushRoute } from './notificationRoutes';

const INBOX_REFRESH_TIMEOUT_MS = 3000;

async function refreshForTap(token: string, signal: AbortSignal, refresh: typeof refreshInbox): Promise<void> {
  const controller = new AbortController();
  const abort = () => controller.abort();
  const cancelled = new Promise<void>((resolve) => controller.signal.addEventListener('abort', () => resolve(), { once: true }));
  signal.addEventListener('abort', abort, { once: true });
  const timeout = setTimeout(abort, INBOX_REFRESH_TIMEOUT_MS);
  try {
    // Var olan bir kutu yenilemesine katılsak da dokunma kendi süre sınırına uyar.
    await Promise.race([refresh(token, controller.signal), cancelled]);
  } finally {
    clearTimeout(timeout);
    signal.removeEventListener('abort', abort);
  }
}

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
  lookup = getCachedInboxRow, openRow = openInboxRow, refresh = refreshInbox,
): Promise<{ route: string; rowId?: string }> {
  const data = notificationObject(raw);
  const id = normalizeNotificationId(data?.kutu_id) ?? undefined;
  const route = resolvePushRoute(raw);
  if (route !== null) return { route, rowId: id };
  if (!id || signal.aborted) return { route: NOTIFICATION_INBOX };
  let row = lookup(token, id);
  if (!row) {
    await refreshForTap(token, signal, refresh);
    if (!signal.aborted) row = lookup(token, id);
  }
  return row ? { route: await openRow(row, signal), rowId: row.id } : { route: NOTIFICATION_INBOX };
}
