import axios from 'axios';
import { normalizeNotificationId, notificationObject } from './notificationRoutes';

const TYPES = new Set([
  'sezon_duyuru', 'sezon_duyuru_tarihsiz', 'bolum_yayin', 'bolum_yakinda', 'bolum_bugun',
  'bolum_grup', 'sezon_yayinlandi', 'film_cikis', 'film_vizyon', 'film_dijital', 'gunluk_ozet',
  'sosyal_yorum', 'sosyal_begeni', 'sosyal_begeni_gonderi', 'sosyal_begeni_yorum',
  'sosyal_takip_istegi', 'sosyal_takip', 'sosyal_onay',
]);
const CAPABILITY = 'sunucu_bildirim_v1';
const PAGE_SIZE = 30;
export const PREFERENCE_KEYS = ['tumu', 'sezon_duyuru', 'yayin', 'film', 'sosyal'] as const;
export type PreferenceKey = typeof PREFERENCE_KEYS[number];
export type NotificationPreferences = Record<PreferenceKey, boolean>;
export type InboxRow = {
  id: string;
  title: string;
  body: string;
  target: unknown;
  actorId: string | null;
  read: boolean;
  createdAt: string;
};
export type InboxPage = { rows: InboxRow[]; next: string | null; unread: number };

function parseRow(raw: unknown): InboxRow | null {
  const row = notificationObject(raw);
  const id = normalizeNotificationId(row?.id);
  if (!row || (row.kanal !== 'icerik' && row.kanal !== 'sosyal') || row.sunum !== 'liste'
    || typeof row.tur !== 'string' || !TYPES.has(row.tur) || !id
    || typeof row.baslik !== 'string' || typeof row.govde !== 'string' || typeof row.olusturma !== 'string'
    || !Number.isFinite(Date.parse(row.olusturma))) return null;
  return {
    id, title: row.baslik, body: row.govde, target: row.hedef,
    actorId: normalizeNotificationId(row.aktor_id),
    read: typeof row.okundu_at === 'string', createdAt: row.olusturma,
  };
}

async function request(
  token: string, path: string, method: 'GET' | 'POST' | 'PUT', data?: unknown,
  params?: Record<string, string | number>, signal?: AbortSignal,
) {
  const url = process.env.EXPO_PUBLIC_KAYMAK_WORKER_URL?.replace(/\/+$/, '');
  if (!url) throw new Error('Bildirim sunucusu tanımlı değil');
  const response = await axios.request({
    url: `${url}/bildirim/${path}`, method, data, params, signal,
    headers: { Authorization: `Bearer ${token}` }, timeout: 8000,
  });
  const result = notificationObject(response.data);
  if (result?.success !== true) throw new Error('Bildirim yanıtı geçersiz');
  return result;
}

export async function fetchInboxPage(
  token: string, once?: string, size = PAGE_SIZE, signal?: AbortSignal,
): Promise<InboxPage> {
  const result = await request(token, 'kutu', 'GET', undefined, {
    yetenekler: CAPABILITY, sayfa: size, ...(once ? { once } : {}),
  }, signal);
  if (!Array.isArray(result.satirlar) || (result.sonraki !== null &&
    (typeof result.sonraki !== 'string' || !/^[A-Za-z0-9_-]{1,160}$/.test(result.sonraki)))
    || typeof result.okunmamis !== 'number' || !Number.isSafeInteger(result.okunmamis) || result.okunmamis < 0) {
    throw new Error('Bildirim kutusu yanıtı geçersiz');
  }
  return {
    rows: result.satirlar.map(parseRow).filter((row): row is InboxRow => row !== null),
    next: result.sonraki, unread: result.okunmamis,
  };
}

export async function mutateInbox(token: string, action: 'okundu' | 'sil', id?: string): Promise<void> {
  const rowId = normalizeNotificationId(id);
  if (id === undefined ? action !== 'okundu' : !rowId) throw new Error('Geçersiz bildirim kimliği');
  await request(token, action, 'POST', rowId ? { idler: [rowId] } : { tumu: true });
}

export async function notificationPreferences(
  token: string, patch?: Partial<NotificationPreferences>,
): Promise<NotificationPreferences> {
  const data = patch && Object.fromEntries(PREFERENCE_KEYS.flatMap((key) =>
    typeof patch[key] === 'boolean' ? [[key, patch[key]]] : [],
  ));
  if (patch && !Object.keys(data ?? {}).length) throw new Error('Bildirim tercihi boş');
  const result = await request(token, 'tercih', patch ? 'PUT' : 'GET', data);
  const prefs = notificationObject(result.tercih);
  if (!prefs || PREFERENCE_KEYS.some((key) => typeof prefs[key] !== 'boolean')) {
    throw new Error('Bildirim tercih yanıtı geçersiz');
  }
  return Object.fromEntries(PREFERENCE_KEYS.map((key) => [key, prefs[key]])) as NotificationPreferences;
}
