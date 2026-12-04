import { create } from 'zustand';
import { onOturumKusagiDegisti, oturumKusagi } from '../../../services/auth/sessionEpoch';
import { fetchInboxPage, mutateInbox, type InboxRow } from '../services/notificationApi';

type InboxState = {
  rows: InboxRow[];
  unread: number;
  next: string | null;
  loaded: boolean;
  busy: boolean;
  error: 'load' | 'change' | null;
};
export const EMPTY_INBOX: InboxState = { rows: [], unread: 0, next: null, loaded: false, busy: false, error: null };
export const useNotificationInbox = create<InboxState>(() => EMPTY_INBOX);

type Scope = { token: string; epoch: number; tail: Promise<void>; refreshing?: Promise<void>; cursors: Set<string> };
let scope: Scope | undefined;

export function resetNotificationInbox(): void {
  scope = undefined;
  useNotificationInbox.setState(EMPTY_INBOX);
}

onOturumKusagiDegisti(resetNotificationInbox);

function withScope(token: string): Scope {
  const epoch = oturumKusagi();
  if (scope?.token !== token || scope.epoch !== epoch) {
    scope = { token, epoch, tail: Promise.resolve(), cursors: new Set() };
    useNotificationInbox.setState(EMPTY_INBOX);
  }
  return scope;
}

export function inboxBelongsTo(token: string | null): boolean {
  return !!token && scope?.token === token && scope.epoch === oturumKusagi();
}

export function getCachedInboxRow(token: string, id: string): InboxRow | null {
  if (!inboxBelongsTo(token)) return null;
  return useNotificationInbox.getState().rows.find((row) => row.id === id) ?? null;
}

function enqueue(
  owner: Scope, failure: InboxState['error'], work: (isCurrent: () => boolean) => Promise<void>,
): Promise<void> {
  const isCurrent = () => scope === owner && owner.epoch === oturumKusagi();
  const next = owner.tail.then(async () => {
    if (!isCurrent()) return;
    useNotificationInbox.setState({ busy: true, error: null });
    try {
      await work(isCurrent);
    } catch {
      if (isCurrent()) useNotificationInbox.setState({ error: failure });
    } finally {
      if (isCurrent()) useNotificationInbox.setState({ busy: false });
    }
  });
  owner.tail = next;
  return next;
}

export function refreshInbox(token: string, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) return Promise.resolve();
  const owner = withScope(token);
  if (!owner.refreshing) {
    owner.refreshing = enqueue(owner, 'load', async (current) => {
      if (signal?.aborted) return;
      try {
        const page = await fetchInboxPage(token, undefined, undefined, signal);
        if (!current() || signal?.aborted) return;
        owner.cursors.clear();
        useNotificationInbox.setState({ ...page, loaded: true });
      } catch (error) {
        if (!signal?.aborted) throw error;
      }
    }).finally(() => { owner.refreshing = undefined; });
  }
  return owner.refreshing;
}

export function loadMoreInbox(token: string): Promise<void> {
  if (!inboxBelongsTo(token)) return Promise.resolve();
  const owner = withScope(token);
  const cursor = useNotificationInbox.getState().next;
  if (!cursor) return Promise.resolve();
  return enqueue(owner, 'load', async (current) => {
    if (useNotificationInbox.getState().next !== cursor || owner.cursors.has(cursor)) return;
    const page = await fetchInboxPage(token, cursor);
    if (!current()) return;
    owner.cursors.add(cursor);
    useNotificationInbox.setState(({ rows }) => ({
      ...page,
      rows: [...new Map([...rows, ...page.rows].map((row) => [row.id, row])).values()],
      next: page.next && !owner.cursors.has(page.next) ? page.next : null,
    }));
  });
}

export function changeInbox(token: string, action: 'okundu' | 'sil', id?: string): Promise<void> {
  return enqueue(withScope(token), 'change', async (current) => {
    const initial = useNotificationInbox.getState();
    const existing = initial.rows.find((row) => row.id === id);
    if (action === 'okundu' && existing?.read) return;
    await mutateInbox(token, action, id);
    if (!current()) return;
    useNotificationInbox.setState(({ rows, unread }) => ({
      rows: action === 'sil' ? rows.filter((row) => row.id !== id)
        : rows.map((row) => !id || row.id === id ? { ...row, read: true } : row),
      unread: !id ? 0 : Math.max(0, unread - (existing && !existing.read ? 1 : 0)),
    }));
    if (id && !existing) {
      const { unread } = await fetchInboxPage(token, undefined, 1);
      if (current()) useNotificationInbox.setState({ unread });
    }
  });
}
