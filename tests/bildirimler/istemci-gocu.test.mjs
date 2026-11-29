import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import yardimci from '../yardimci.js';
import { tsLoader } from '../ts-test-loader.mjs';

const T = yardimci.baslat('BILDIRIM ISTEMCI GOCU', { kokOneki: 'bildirim-gocu-' });
const root = fileURLToPath(new URL('../..', import.meta.url));
const auth = 'ornek-oturum';
const token = 'ExponentPushToken[ornek]';
const uuid = '1800ce27-614a-43ad-9748-6f73d38c78e7';
const userA = '1800ce27-614a-43ad-9748-6f73d38c78e8';
const userB = '1800ce27-614a-43ad-9748-6f73d38c78e9';
const migrationKey = 'kaymakNotificationMigrationV2';
const legacy = [
  'kaymak-notification-prefs', 'kaymak-notification-ledger', 'kaymak-notification-stats-snapshot',
  'kaymak-notification-copy-history', 'kaymak-notification-copy-extra',
  'kaymak-notification-remote-copy', 'kaymak-notification-remote-copy-at',
  'kaymak-notification-storage', 'kaymak-notification-inbox',
];
const channelIds = ['episodes', 'premieres', 'movies', 'social'];
const flush = () => new Promise((resolve) => setImmediate(resolve));

function fixture({ os = 'android', version = 35 } = {}) {
  const local = new Map(legacy.map((key) => [key, '[]']));
  local.set('kaymak-notification-prefs', JSON.stringify({
    masterEnabled: false,
    categories: { seasonPremiere: true, episodeToday: false, movieRelease: true, social: false },
  }));
  local.set('unrelated', 'keep');
  local.set('myIdentity.supabaseUserId', userA);
  const secure = new Map([['traktAccessToken', auth]]);
  const posts = [];
  const puts = [];
  const events = [];
  const installed = new Set();
  const warnings = [];
  const nativeCalls = [];
  const state = { plansRemain: false, failedChannel: '', failedPut: false, tz: 'Europe/Istanbul', region: 'TR', epoch: 0 };
  const i18n = { resolvedLanguage: 'tr', getFixedT: () => (key) => key };
  let foreground;
  let dispose;
  let previousDeps;
  const retryRef = {};
  const timers = new Map();
  const identityListeners = new Set();
  const epochListeners = new Set();
  const plain = (value) => JSON.parse(JSON.stringify(value));
  const load = () => tsLoader(root, {
    react: { useRef: (current) => { retryRef.current ??= current; return retryRef; }, useEffect(effect, deps) {
      if (previousDeps?.every((dep, i) => dep === deps[i])) return;
      dispose?.();
      previousDeps = deps;
      dispose = effect();
    } },
    'react-i18next': { useTranslation: () => ({ i18n }) },
    'react-native': {
      Platform: { OS: os, Version: version },
      AppState: { addEventListener(_, listener) {
        foreground = () => listener('active');
        return { remove() {} };
      } },
    },
    '@react-native-community/netinfo': { default: { addEventListener: () => () => {} } },
    '@react-native-async-storage/async-storage': { default: {
      getItem: async (key) => local.get(key) ?? null,
      getAllKeys: async () => [...local.keys()],
      setItem: async (key, value) => { local.set(key, value); },
      multiRemove: async (keys) => { keys.forEach((key) => local.delete(key)); events.push('remove'); },
      removeItem: async (key) => { local.delete(key); },
    } },
    'expo-secure-store': {
      getItemAsync: async (key) => secure.get(key) ?? null,
      setItemAsync: async (key, value) => { secure.set(key, value); },
      deleteItemAsync: async (key) => { secure.delete(key); },
    },
    'expo-notifications': {
      AndroidImportance: { DEFAULT: 3, HIGH: 4 },
      setNotificationHandler() { nativeCalls.push('handler'); },
      setNotificationChannelAsync: async (id) => {
        nativeCalls.push(id);
        if (id === state.failedChannel) return null;
        installed.add(id);
        return { id };
      },
      cancelAllScheduledNotificationsAsync: async () => { nativeCalls.push('cancel'); events.push('cancel'); },
      getAllScheduledNotificationsAsync: async () => {
        events.push('verify');
        return state.plansRemain ? [{}] : [];
      },
      getPermissionsAsync: async () => { nativeCalls.push('permission'); return { status: 'granted' }; },
      getExpoPushTokenAsync: async () => { nativeCalls.push('token'); return { data: token }; },
      dismissAllNotificationsAsync: async () => { nativeCalls.push('dismiss'); },
    },
    'expo-crypto': { randomUUID: () => uuid },
    'expo-device': { isDevice: true },
    'expo-application': { nativeBuildVersion: '16' },
    'expo-localization': {
      getCalendars: () => [{ timeZone: state.tz }],
      getLocales: () => [{ regionCode: state.region }],
      useCalendars: () => [{ timeZone: state.tz }],
      useLocales: () => [{ regionCode: state.region }],
    },
    '../../utils/errorLog': { logWarning() {} },
    '../../../utils/errorLog': { logWarning: (_, error) => warnings.push(error.message), logError() {} },
    '../../../services/auth/oturumDenetimi': {
      oturumKusagi: () => state.epoch,
      onOturumKusagiDegisti: (listener) => { epochListeners.add(listener); return () => epochListeners.delete(listener); },
    },
    '../../../services/auth/benKimligi': {
      onKimlikDegisti: (listener) => { identityListeners.add(listener); return () => identityListeners.delete(listener); },
    },
    '../../feed/services/profile': { getMyProfile: async (access) => ({ userId: access === 'hesap-B' ? userB : userA }) },
    '../../feed/services/userBlocks': {
      MY_USER_ID_STORAGE_KEY: 'myIdentity.supabaseUserId',
      isValidUserId: (id) => id === userA || id === userB,
    },
    axios: { default: {
      put: async (url, body, config) => {
        puts.push({ url, body: plain(body), auth: config.headers.Authorization });
        if (state.failedPut) throw new Error('Offline');
        return { data: { success: true, tercih: { tumu: true } } };
      },
      post: async (url, body) => {
        assert.equal(new URL(url).pathname, '/notifications/register');
        posts.push({ body: plain(body), installed: [...installed] });
        return { data: { success: true } };
      },
    } },
  }, {
    setTimeout: (fn, delay) => { timers.set(fn, delay); return fn; },
    clearTimeout: (fn) => { timers.delete(fn); },
  });
  const advanceEpoch = () => {
    state.epoch++;
    for (const listener of epochListeners) listener();
  };
  return {
    load, local, secure, posts, puts, events, state, i18n, nativeCalls, warnings, timers, advanceEpoch,
    changeIdentity: () => { for (const listener of identityListeners) listener(); advanceEpoch(); },
    runRetry: (delay) => {
      assert.deepEqual([...timers.values()], [delay]);
      const [fn] = timers.keys();
      timers.delete(fn);
      fn();
    },
    foreground: () => foreground(),
    close: () => dispose?.(),
  };
}

T.H('Hesaba bagli goc, cikis ve tekrar giris');
{
  const f = fixture();
  const loadMigration = () => f.load()('features/notifications/services/notificationMigration.ts');
  let migration = loadMigration();
  f.state.failedPut = true;
  assert.equal(await migration.ensureNotificationMigration(auth), false);
  assert.deepEqual(f.events, ['cancel', 'verify', 'remove']);
  assert.ok(legacy.every((key) => !f.local.has(key)));
  assert.equal(f.local.get('unrelated'), 'keep');
  assert.equal(f.puts.length, 1);
  assert.deepEqual(Object.keys(JSON.parse(f.secure.get(migrationKey)).accounts), [userA]);
  assert.equal(JSON.parse(f.secure.get(migrationKey)).accounts[userA].status, 'pending');
  // Çıkış AsyncStorage'ı temizler. Sonraki hesap A'nın tercihini alamaz.
  f.state.epoch++;
  f.local.clear();
  f.secure.set('traktAccessToken', 'hesap-B');
  migration = loadMigration();
  assert.equal(await migration.ensureNotificationMigration('hesap-B'), true);
  assert.equal(f.puts.length, 1);
  f.state.failedPut = false;
  f.secure.set('traktAccessToken', auth);
  migration = loadMigration();
  assert.deepEqual(await Promise.all([
    migration.ensureNotificationMigration(auth), migration.ensureNotificationMigration(auth),
  ]), [true, true]);
  assert.deepEqual(f.puts.at(-1), {
    url: 'https://worker.invalid/bildirim/tercih', auth: `Bearer ${auth}`,
    body: { ilk_gocu: true, tumu: false, sezon_duyuru: true, yayin: false, film: true, sosyal: false },
  });
  assert.equal(await loadMigration().ensureNotificationMigration(auth), true);
  assert.equal(f.puts.length, 2);
  assert.deepEqual(f.events, ['cancel', 'verify', 'remove']);
  assert.deepEqual(JSON.parse(f.secure.get(migrationKey)).accounts, { [userA]: { status: 'done' } });
  T.ok('Cikis ve yeniden baslatmada bekleyen tercih korunur, yalniz sahibi icin bir kez tamamlanir', true);
}

{
  const f = fixture();
  const migration = f.load()('features/notifications/services/notificationMigration.ts');
  f.secure.delete('traktAccessToken');
  f.state.plansRemain = true;
  assert.equal(await migration.ensureNotificationMigration(null), false);
  f.state.plansRemain = false;
  f.secure.set('traktAccessToken', 'hesap-B');
  assert.equal(await migration.ensureNotificationMigration('hesap-B'), true);
  assert.equal(f.puts.length, 0);
  assert.ok(legacy.every((key) => !f.local.has(key)));
  T.ok('Oturumsuz ilk acilista sahipsiz tercih sonraki hesaba atanmaz', true);
}

for (const sameSession of [true, false]) {
  const f = fixture();
  const migration = f.load()('features/notifications/services/notificationMigration.ts');
  f.local.delete('myIdentity.supabaseUserId');
  f.state.plansRemain = true;
  assert.equal(await migration.ensureNotificationMigration(auth), false);
  assert.equal(f.secure.has(migrationKey), false);
  const next = sameSession ? 'yenilenmis-token' : 'hesap-B';
  if (!sameSession) f.advanceEpoch();
  f.secure.set('traktAccessToken', next);
  f.state.plansRemain = false;
  assert.equal(await migration.ensureNotificationMigration(next), true);
  assert.equal(f.puts.length, sameSession ? 1 : 0);
  if (sameSession) {
    assert.equal(f.puts[0].auth, `Bearer ${next}`);
    assert.equal(f.puts[0].body.tumu, false);
    assert.deepEqual(JSON.parse(f.secure.get(migrationKey)).accounts, { [userA]: { status: 'done' } });
  }
  T.ok(sameSession ? 'Token yenilenince eski tercihin sahibi korunur' : 'Kusak degisince eski tercih yeni hesaba atanmaz', true);
}

{
  const f = fixture();
  const migration = f.load()('features/notifications/services/notificationMigration.ts');
  f.state.plansRemain = true;
  assert.equal(await migration.ensureNotificationMigration(auth), false);
  const waiting = JSON.parse(f.secure.get(migrationKey));
  assert.equal(waiting.plansVerified, false);
  assert.equal(waiting.accounts[userA].status, 'pending');
  assert.equal(f.puts.length, 0);
  T.ok('Planlar sifir dogrulanmadan kayit pending kalir ve sunucuya PUT gitmez', true);
}

{
  const f = fixture();
  f.secure.set(migrationKey, '{bozuk');
  f.local.set('kaymak-notification-prefs', '{bozuk');
  const { usePushRegistration } = f.load()('features/notifications/hooks/usePushRegistration.ts');
  usePushRegistration(auth, false);
  await flush();
  assert.ok(f.warnings.length > 0);
  assert.deepEqual(f.posts[0].body.yetenekler, ['sunucu_bildirim_v1']);
  assert.equal(f.puts.length, 0);
  assert.deepEqual(JSON.parse(f.secure.get(migrationKey)).accounts, {});
  f.close();
  T.ok('Bozuk kalici kayit ve eski tercih temizlenir, yetenek kapisi acilir', true);
}

{
  const f = fixture({ os: 'web' });
  const load = f.load();
  load('features/notifications/hooks/usePushRegistration.ts').usePushRegistration(auth, false);
  assert.equal(await load('features/notifications/services/pushTokens.ts').unregisterPushToken(), true);
  assert.equal(await load('features/notifications/services/notificationMigration.ts').ensureNotificationMigration(auth), false);
  await flush();
  assert.deepEqual(f.nativeCalls, []);
  assert.deepEqual(f.puts, []);
  assert.deepEqual(f.posts, []);
  T.ok('Web acilis ve cikista yerel bildirim cagrisina girmez', true);
}

for (const version of [24, 25]) {
  const f = fixture({ version });
  const { usePushRegistration } = f.load()('features/notifications/hooks/usePushRegistration.ts');
  usePushRegistration(auth, false);
  await flush();
  assert.deepEqual(f.posts[0].installed, []);
  assert.deepEqual(f.posts[0].body.yetenekler, ['sunucu_bildirim_v1']);
  f.close();
  T.ok(`Android API ${version}: kanal gerekmeksizin goc tamamlaninca yetenek gider`, true);
}

T.H('Kanal veya goc eksikken kayit; hazir olunca yetenek ve metadata');
{
  const f = fixture();
  const { usePushRegistration } = f.load()('features/notifications/hooks/usePushRegistration.ts');
  f.state.plansRemain = true;
  usePushRegistration(auth, false);
  await flush();
  assert.deepEqual(f.events, ['cancel', 'verify']);
  assert.equal(f.puts.length, 0);
  assert.deepEqual(f.posts[0].body, {
    traktAccessToken: auth, platform: 'android', token, kurulum_id: `k8.${uuid}.${uuid}`,
    build: 16, tz: 'Europe/Istanbul', dil: 'tr', bolge: 'TR',
  });
  T.ok('Kayit govdesi eski alanlari ve build, IANA tz, dil, bolge, K8 kurulum kimligini tasir', true);
  f.state.plansRemain = false;
  f.state.failedPut = true;
  f.foreground();
  await flush();
  assert.equal(f.posts.length, 1);
  assert.equal(f.puts.length, 1);

  // Yeni süreçte kanal kurulumunun ayrı başarısızlığı.
  const g = fixture();
  const ready = g.load()('features/notifications/hooks/usePushRegistration.ts').usePushRegistration;
  g.state.failedChannel = 'movies';
  ready(auth, false);
  await flush();
  assert.equal(g.puts.length, 1);
  assert.equal('yetenekler' in g.posts[0].body, false);
  g.state.failedChannel = '';
  g.foreground();
  await flush();
  assert.deepEqual(g.posts[1].body.yetenekler, ['sunucu_bildirim_v1']);
  assert.deepEqual(g.posts[1].installed.sort(), [...channelIds].sort());
  assert.equal(g.puts.length, 1);
  g.state.tz = 'Europe/Berlin';
  g.state.region = 'DE';
  ready(auth, false);
  await flush();
  assert.equal(g.posts[2].body.tz, 'Europe/Berlin');
  assert.equal(g.posts[2].body.bolge, 'DE');
  g.i18n.resolvedLanguage = 'en';
  ready(auth, false);
  await flush();
  assert.equal(g.posts[3].body.dil, 'en');
  g.foreground();
  await flush();
  assert.equal(g.posts.length, 4);
  f.close();
  g.close();
  T.ok('Goc ve dort kanal ayri ayri yetenek kapisini tutar', true);
  T.ok('Tz/dil degisimi 12 saati beklemez ve ayni metadata ile yeniden kayit gitmez', true);
}

T.H('Goc tekrar zamanlayicisi ve kimlik degisimi');
{
  const f = fixture();
  const { usePushRegistration } = f.load()('features/notifications/hooks/usePushRegistration.ts');
  f.state.plansRemain = true;
  usePushRegistration(auth, false);
  await flush();
  for (const delay of [30_000, 120_000, 600_000]) {
    f.runRetry(delay);
    await flush();
  }
  assert.equal(f.events.filter((event) => event === 'verify').length, 4);
  assert.equal(f.timers.size, 0);
  f.close();
  T.ok('Basarisiz goc 30 sn, 2 dk ve 10 dk sonra en cok uc kez denenir', true);
}

for (const action of ['success', 'logout', 'identity', 'unmount']) {
  const f = fixture();
  const { usePushRegistration } = f.load()('features/notifications/hooks/usePushRegistration.ts');
  f.state.failedPut = true;
  usePushRegistration(auth, false);
  await flush();
  assert.deepEqual([...f.timers.values()], [30_000]);
  f.state.failedPut = false;
  if (action === 'success') f.foreground();
  if (action === 'logout') f.advanceEpoch();
  if (action === 'identity') f.changeIdentity();
  if (action === 'unmount') f.close();
  if (action !== 'success') assert.equal(f.timers.size, 0);
  await flush();
  assert.equal(f.timers.size, 0);
  if (action === 'success' || action === 'identity') {
    assert.deepEqual(f.posts.at(-1).body.yetenekler, ['sunucu_bildirim_v1']);
    assert.equal(f.puts.length, 2);
  } else {
    assert.equal(f.puts.length, 1);
  }
  f.close();
  T.ok(`${action}: bekleyen goc tekrari iptal edilir`, true);
}

{
  const f = fixture();
  const { usePushRegistration } = f.load()('features/notifications/hooks/usePushRegistration.ts');
  usePushRegistration(auth, false);
  await flush();
  assert.equal(f.posts.length, 1);
  f.changeIdentity();
  await flush();
  assert.equal(f.posts.length, 2);
  assert.deepEqual(f.posts[0].body, f.posts[1].body);
  f.close();
  T.ok('Kimlik olayi token ve metadata ayniyken kaydi hemen yeniler', true);
}

T.bitir();
