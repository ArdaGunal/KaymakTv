import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import axios from 'axios';
import * as SecureStore from '../../../utils/secureStorage';
import { oturumKusagi } from '../../../services/auth/oturumDenetimi';
import { getMyProfile } from '../../feed/services/profile';
import { MY_USER_ID_STORAGE_KEY, isValidUserId } from '../../feed/services/userBlocks';
import { logWarning } from '../../../utils/errorLog';

const LEGACY_PREFS_KEY = 'kaymak-notification-prefs';
const MIGRATION_KEY = 'kaymakNotificationMigrationV2';
const LEGACY_KEYS = new Set([
  LEGACY_PREFS_KEY,
  'kaymak-notification-ledger',
  'kaymak-notification-stats-snapshot',
  'kaymak-notification-remote-copy',
  'kaymak-notification-remote-copy-at',
  'kaymak-notification-inbox',
  'kaymak-notification-storage',
  'kaymak-bildirim-ilk-tercih-v1', // Önceki denetim sürümünün sahipsiz aktarım kaydı.
]);
const PREF_KEYS = ['tumu', 'sezon_duyuru', 'yayin', 'film', 'sosyal'] as const;
type Prefs = Partial<Record<typeof PREF_KEYS[number], boolean>>;
type Account = { status: 'pending'; prefs: Prefs } | { status: 'done' };
type Migration = {
  plansVerified: boolean;
  legacy: 'captured' | 'removed' | null;
  accounts: Record<string, Account>;
};

function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function parse(raw: string | null): unknown {
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    logWarning('notifications.migration', new Error('Bozuk bildirim kaydı atlandı'));
    return null;
  }
}

function readPrefs(raw: string | null): Prefs {
  const old = parse(raw);
  if (!record(old)) return {};
  const categories = record(old.categories) ? old.categories : {};
  return onlyBooleans({
    tumu: old.masterEnabled,
    sezon_duyuru: categories.seasonPremiere,
    yayin: categories.episodeToday,
    film: categories.movieRelease,
    sosyal: categories.social,
  });
}

function onlyBooleans(values: Record<string, unknown>): Prefs {
  return Object.fromEntries(PREF_KEYS.flatMap((key) =>
    typeof values[key] === 'boolean' ? [[key, values[key]]] : [],
  ));
}

function save(state: Migration): Promise<void> {
  return SecureStore.setItemAsync(MIGRATION_KEY, JSON.stringify(state));
}

async function load(): Promise<Migration> {
  const raw = await SecureStore.getItemAsync(MIGRATION_KEY);
  const saved = parse(raw);
  const state: Migration = { plansVerified: false, legacy: null, accounts: {} };
  if (record(saved)) {
    state.plansVerified = saved.plansVerified === true;
    if (saved.legacy === 'captured' || saved.legacy === 'removed') state.legacy = saved.legacy;
    if (record(saved.accounts)) {
      for (const [id, account] of Object.entries(saved.accounts)) {
        if (!isValidUserId(id) || !record(account)) continue;
        if (account.status === 'done' && state.plansVerified) {
          state.accounts[id] = { status: 'done' };
        } else if (account.status === 'pending' && record(account.prefs)) {
          const prefs = onlyBooleans(account.prefs);
          if (Object.keys(prefs).length) state.accounts[id] = { status: 'pending', prefs };
        }
      }
    }
  }
  if (raw !== null && raw !== JSON.stringify(state)) {
    logWarning('notifications.migration', new Error('Geçersiz göç verisi temizlendi'));
    await save(state);
  }
  return state;
}

async function removeLegacyKeys(): Promise<void> {
  const keys = (await AsyncStorage.getAllKeys()).filter(
    (key) => LEGACY_KEYS.has(key) || key.startsWith('kaymak-notification-copy-'),
  );
  if (keys.length) await AsyncStorage.multiRemove(keys);
}

let initialSession: { epoch: number; signedIn: boolean } | undefined;
let flight: { token: string | null; session: number; result: Promise<boolean> } | undefined;

async function migrate(token: string | null, session: number): Promise<boolean> {
  const current = async () => (await SecureStore.getItemAsync('traktAccessToken')) === token &&
    oturumKusagi() === session;
  let profileId: string | undefined;
  const verifiedId = async (accessToken: string) => {
    if (profileId) return profileId;
    const { userId } = await getMyProfile(accessToken);
    if (!isValidUserId(userId)) throw new Error('Göç için hesap kimliği doğrulanamadı');
    profileId = userId;
    return userId;
  };
  const state = await load();
  const captureLegacy = async (allowNetwork: boolean) => {
    if (state.legacy !== null) return;
    const prefs = readPrefs(await AsyncStorage.getItem(LEGACY_PREFS_KEY));
    if (token && session === initialSession?.epoch && initialSession.signedIn && Object.keys(prefs).length) {
      if (!await current()) throw new Error('Oturum değişti');
      const storedId = await AsyncStorage.getItem(MY_USER_ID_STORAGE_KEY);
      if (!isValidUserId(storedId) && !allowNetwork) return;
      const userId = isValidUserId(storedId) ? storedId : await verifiedId(token);
      if (!await current()) throw new Error('Oturum değişti');
      state.accounts[userId] ??= { status: 'pending', prefs };
    }
    // Sahipsiz eski tercih sonradan giriş yapan bir hesaba atanmaz.
    state.legacy = 'captured';
    await save(state);
  };
  await captureLegacy(false);
  if (!state.plansVerified) {
    await Notifications.cancelAllScheduledNotificationsAsync();
    if ((await Notifications.getAllScheduledNotificationsAsync()).length !== 0) return false;
    state.plansVerified = true;
    await save(state);
  }
  if (oturumKusagi() !== session) return false;
  await captureLegacy(true);
  if (state.legacy !== 'removed') {
    await removeLegacyKeys();
    await SecureStore.deleteItemAsync('kaymakNotificationMigrationV1');
    state.legacy = 'removed';
    await save(state);
  }
  if (!token || !await current()) return false;
  if (!Object.values(state.accounts).some((account) => account.status === 'pending')) return true;
  const userId = await verifiedId(token);
  const account = state.accounts[userId];
  if (!account || account.status === 'done') return true;
  const url = process.env.EXPO_PUBLIC_KAYMAK_WORKER_URL;
  if (!url || !await current()) return false;
  const { data } = await axios.put(`${url}/bildirim/tercih`, {
    ...account.prefs, ilk_gocu: true,
  }, { headers: { Authorization: `Bearer ${token}` }, timeout: 8000 });
  if (data?.success !== true || !await current()) return false;
  state.accounts[userId] = { status: 'done' };
  await save(state);
  return true;
}

/** Yerel planlar cihazda, tercih aktarımı doğrulanmış users.id başına izlenir. */
export function ensureNotificationMigration(token: string | null): Promise<boolean> {
  if (Platform.OS === 'web') return Promise.resolve(false);
  const session = oturumKusagi();
  initialSession ??= { epoch: session, signedIn: !!token };
  if (flight?.session === session && flight.token === token) return flight.result;
  const previous = flight?.result;
  const result = Promise.resolve(previous).then(() =>
    session === oturumKusagi() && migrate(token, session),
  ).catch(() => {
    logWarning('notifications.migration', new Error('Bildirim göçü tamamlanamadı'));
    return false;
  }).finally(() => {
    if (flight?.result === result) flight = undefined;
  });
  flight = { token, session, result };
  return result;
}
