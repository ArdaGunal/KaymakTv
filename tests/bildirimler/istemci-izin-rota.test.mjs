import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import yardimci from '../yardimci.js';
import { tsLoader } from '../ts-test-loader.mjs';

const root = fileURLToPath(new URL('../..', import.meta.url));
const T = yardimci.baslat('BILDIRIM IZNI VE ROTA', { kokOneki: 'istemci-izin-rota-' });
const source = (path) => fs.readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');
const tick = () => new Promise((resolve) => setImmediate(resolve));
const disk = new Map();
const mockDisk = {
  getItemAsync: async (key) => disk.get(key) ?? null,
  setItemAsync: async (key, value) => { disk.set(key, value); },
};
const day = 24 * 60 * 60 * 1000;
const userA = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const userB = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

T.H('Sistem bildirim izni');
const grantedPermission = { status: 'granted', canAskAgain: true, granted: true };
const askableAndroidPermission = { status: 'denied', canAskAgain: true, granted: false };
const blockedPermission = { status: 'denied', canAskAgain: false, granted: false };
const askableIosPermission = { status: 'undetermined', canAskAgain: true, granted: false };
const permissionCases = [
  ['Android 13 ilk istek', 'android', askableAndroidPermission, 'undetermined', 1],
  ['Android 13 izinli, cihaz ayarinda kapali', 'android', { ...askableAndroidPermission, granted: true }, 'denied', 0],
  ['Android 13 ilk ret', 'android', askableAndroidPermission, 'undetermined', 1, askableAndroidPermission, 'undetermined'],
  ['Android 13 ikinci ret', 'android', askableAndroidPermission, 'undetermined', 1, blockedPermission, 'denied'],
  ['Android 13 kalici ret', 'android', blockedPermission, 'denied', 0],
  ['Android 12 bildirimler kapali', 'android', blockedPermission, 'denied', 0],
  ['iOS ilk istek', 'ios', askableIosPermission, 'undetermined', 1],
  ['iOS ret', 'ios', blockedPermission, 'denied', 0],
  ['iOS provisional', 'ios', { ...askableIosPermission, ios: { status: 3 } }, 'undetermined', 1],
  ['Izin zaten verilmis', 'ios', grantedPermission, 'granted', 0],
];
for (const [name, platform, current, expected, requests, requested = grantedPermission,
  expectedAfterRequest = requests ? 'granted' : expected] of permissionCases) {
  let requestCount = 0;
  let grantCount = 0;
  const permissions = tsLoader(root, {
    'react-native': { Platform: { OS: platform } },
    'expo-notifications': {
      getPermissionsAsync: async () => current,
      requestPermissionsAsync: async () => { requestCount++; return requested; },
    },
    '../../utils/errorLog': { logError() {} },
  })('features/notifications/permissions.ts');
  assert.equal(await permissions.getPermissionStatus(), expected, name);
  assert.equal(requestCount, 0, name);
  const unsubscribe = permissions.onNotificationPermissionGranted(() => { grantCount++; });
  assert.equal(await permissions.requestPermission(), expectedAfterRequest, name);
  assert.equal(requestCount, requests, name);
  assert.equal(grantCount, requests && expectedAfterRequest === 'granted' ? 1 : 0, name);
  unsubscribe();
  T.ok(name, true);
}

T.H('Izin karti ve yedi gun');
const permissionLogic = () => tsLoader(root, {
  '../../../utils/secureStorage': mockDisk,
})('features/notifications/services/permissionOffer.ts');
let offer = permissionLogic();
assert.equal(await offer.readPermissionOffer(userA, 'denied'), null);
assert.equal(await offer.readPermissionOffer(userA, 'granted'), null);
assert.equal(await offer.readPermissionOffer(userA, 'unsupported'), null);
assert.equal(await offer.readPermissionOffer(userA, 'undetermined', day), 'initial');
await offer.recordPermissionChoice(userA, 'initial', false, day);
offer = permissionLogic();
assert.equal(await offer.readPermissionOffer(userA, 'undetermined', 8 * day - 1), null);
assert.equal(await offer.readPermissionOffer(userA, 'undetermined', 8 * day), 'repeat');
assert.equal(await permissionLogic().readPermissionOffer(userA, 'undetermined', 9 * day), 'repeat');
await offer.recordPermissionChoice(userA, 'repeat', false, 9 * day);
assert.equal(await permissionLogic().readPermissionOffer(userA, 'undetermined', 30 * day), null);
assert.equal(await permissionLogic().readPermissionOffer(userB, 'undetermined', 30 * day), 'initial');
T.ok('Yedi gun sonra okuma tekrari tuketmez; secimden sonra ayni hesapta biter, diger hesabi etkilemez', true);

disk.clear();
await permissionLogic().recordPermissionChoice(userA, 'initial', false, Date.now() - 8 * day);
let nativePermission = askableAndroidPermission;
let nativeRequestResult = grantedPermission;
let channelsReady = false;
let nativeRequests = 0;
let nativeSettings = 0;
const slots = [];
let position = 0;
let focusCleanup;
let focused = false;
const loadPrompt = tsLoader(root, {
  react: {
    useCallback: (fn) => fn,
    useState: (value) => {
      const i = position++;
      if (!(i in slots)) slots[i] = value;
      return [slots[i], (value) => { slots[i] = value; }];
    },
    useRef: (current) => {
      const i = position++;
      return slots[i] ??= { current };
    },
  },
  'expo-router': { useFocusEffect: (fn) => {
    if (focused) return;
    focused = true;
    focusCleanup = fn();
  } },
  'react-native': {
    Platform: { OS: 'android' }, AppState: { currentState: 'active', addEventListener: () => ({ remove() {} }) },
    Linking: { openSettings: async () => { nativeSettings++; } },
  },
  'react-i18next': { useTranslation: () => ({ i18n: { resolvedLanguage: 'tr', getFixedT: () => (x) => x } }) },
  'expo-notifications': {
    getPermissionsAsync: async () => nativePermission,
    requestPermissionsAsync: async () => {
      nativeRequests++;
      nativePermission = nativeRequestResult;
      return nativePermission;
    },
  },
  '../channels': { ensureNotificationChannels: async () => channelsReady },
  '../../../services/auth/oturumDenetimi': { oturumKusagi: () => 0 },
  '../../../utils/secureStorage': mockDisk,
  '../../../utils/errorLog': { logWarning() {} },
  '../../utils/errorLog': { logError() {} },
});
const prompt = loadPrompt('features/notifications/hooks/useNotificationPermissionOffer.ts');
const permission = loadPrompt('features/notifications/permissions.ts');
const renderPrompt = (uid = userA) => { position = 0; return prompt.useNotificationPermissionOffer('hesap', uid); };
assert.equal(renderPrompt(null).visible, false);
focused = false;
renderPrompt();
await tick();
const card = renderPrompt();
assert.equal(card.visible, true);
await card.respond(true);
assert.equal(nativeRequests, 0);
assert.equal(await permissionLogic().readPermissionOffer(userA, 'undetermined'), 'repeat');
focusCleanup();
focused = false;
renderPrompt();
await tick();
renderPrompt().onShow();
await renderPrompt().respond(true);
assert.equal(nativeRequests, 0);
assert.equal(renderPrompt().visible, true);
assert.equal(renderPrompt().error, true);
assert.equal(await permissionLogic().readPermissionOffer(userA, 'undetermined'), 'repeat');
channelsReady = true;
await renderPrompt().respond(true);
assert.equal(nativeRequests, 1);
assert.equal(renderPrompt().visible, false);
assert.equal(await permissionLogic().readPermissionOffer(userA, 'undetermined'), null);
focusCleanup();
nativePermission = blockedPermission;
await permission.requestPermission();
assert.equal(nativeRequests, 1);
await permission.openSystemNotificationSettings();
assert.equal(nativeSettings, 1);
T.ok('Cizim ve secim olmadan teklif tuketilmez; odak kaybi ve kanal hatasinda tekrar hakki kalir', true);

nativePermission = askableAndroidPermission;
nativeRequestResult = askableAndroidPermission;
focused = false;
renderPrompt(userB);
await tick();
const initialCard = renderPrompt(userB);
assert.equal(initialCard.visible, true);
initialCard.onShow();
await initialCard.respond(true);
assert.equal(nativeRequests, 2);
assert.equal(await permission.getPermissionStatus(), 'undetermined');
assert.equal(disk.get(`kaymakNotificationPermissionOfferV2.${userB}`), 'done');
assert.equal(await permissionLogic().readPermissionOffer(userB, 'undetermined'), null);
focusCleanup();
focused = false;
renderPrompt(userB);
await tick();
assert.equal(renderPrompt(userB).visible, false);
focusCleanup();
T.ok('Izin Ver sonrasi ilk sistem reddinde kart done kaydedilir ve yeniden gosterilmez', true);

assert.doesNotMatch(source('features/notifications/hooks/useNotificationPermissionOffer.ts'), /setTimeout\(/);
for (const obsolete of [
  'components/EnableNotificationsBanner.tsx', 'hooks/useExistingNotificationPrompt.ts', 'store/usePushPrefsStore.ts',
]) {
  assert.equal(fs.existsSync(new URL(`../../features/notifications/${obsolete}`, import.meta.url)), false);
}
T.ok('Izin teklifi odak ve AppState ile denetlenir; eski komponent ve depo dosyalari yok', true);

T.H('Izinli rota ve eski Expo verisi');
let coldRow = null;
let inboxRefreshes = 0;
const load = tsLoader(root, {
  '../../feed/services/supabaseClient': { supabase: {} },
  '../store/notificationInbox': {
    getCachedInboxRow: (_, rowId) => coldRow?.id === rowId ? coldRow : null,
    refreshInbox: async () => { inboxRefreshes++; },
  },
  axios: { default: {} },
  react: {},
}, { AbortController });
const routes = load('features/notifications/services/notificationRoutes.ts');
const id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const comment = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const inbox = '/notifications';
const upcoming = '/shows?tab=yaklasan';
const path = `/activity/${id}?yorum=${comment}`;
const cases = [
  [{ rota: 'dizi', trakt_id: 42 }, '/show/42'],
  [{ rota: 'film', trakt_id: 72 }, '/movie/72'],
  [{ rota: 'yaklasanlar' }, upcoming],
  [{ rota: 'etkinlik', activityId: id, commentId: comment }, path],
  [{ rota: 'profil' }, '/user/ornek_user'],
  [{ rota: 'bildirim_kutusu' }, inbox],
  [{ rota: 'account' }, inbox],
];
for (const [target, expected] of cases) {
  assert.equal(await routes.resolveInboxTarget(target, id, async (actor) => {
    assert.equal(actor, id);
    return 'ornek_user';
  }), expected);
}
assert.equal(routes.resolvePushRoute({ kind: 'comment', categoryId: 'social', deepLink: path }), path);
assert.equal(routes.resolvePushRoute({ activityId: id, commentId: comment }), path);
assert.equal(routes.resolvePushRoute({ kind: 'local', categoryId: 'episodeToday', deepLink: '/episode/42-dizi-s1e4-88' }), '/show/42');
assert.equal(routes.resolvePushRoute({ kind: 'summary', categoryId: 'movieRelease', deepLink: '/(protected)/(tabs)/movies' }), '/movies?tab=yaklasan');
assert.equal(routes.resolvePushRoute({ deepLink: `/activity/${id}?yorum=1` }), `/activity/${id}?yorum=1`);
assert.equal(routes.resolvePushRoute({ deepLink: '/shows' }), upcoming);
assert.equal(routes.resolvePushRoute({ deepLink: '/movies' }), '/movies?tab=yaklasan');
assert.equal(routes.resolvePushRoute({ categoryId: 'movieRelease', entityId: '72' }), '/movie/72');
assert.equal(routes.resolvePushRoute({ categoryId: 'continueWatching', entityId: '42' }), '/show/42');
assert.equal(routes.resolvePushRoute({ categoryId: 'episodeToday', entityId: '99' }), upcoming);
assert.equal(routes.resolvePushRoute({ categoryId: 'social', kind: 'follow_request', activityId: id }), inbox);
assert.equal(routes.resolvePushRoute({ categoryId: 'social', kind: 'like', targetId: id }), inbox);
assert.equal(routes.resolvePushRoute({ deepLink: '/user/name.with.dot' }), inbox);
assert.equal(routes.resolvePushRoute({ deepLink: `/activity/${id.toUpperCase()}?yorum=${comment.toUpperCase()}` }), path);
for (const deepLink of ['https://x.invalid/show/42', '//x.invalid', '/account', '/show/42/../account',
  '/show/42%2f..', '/user/../account', '/show/42?from=/account', `${path}&redirect=/account`,
  `/activity/${id}?yorum=%2faccount`, '/show/42#fragment', '/show/42\n', '/user/ali\t']) {
  assert.equal(routes.resolvePushRoute({ deepLink }), inbox, deepLink);
}
T.ok('Kutu ve eski push hedefleri izinli rotalara gider; liste disi kutuya duser', true);

const { openNotificationPush } = load('features/notifications/services/openNotification.ts');
const { signal } = new AbortController();
const modern = await openNotificationPush('hesap', { kutu_id: id.toUpperCase(), deepLink: null }, signal, (token, rowId) => {
  assert.equal(token, 'hesap');
  assert.equal(rowId, id);
  return { id, target: { rota: 'yaklasanlar' } };
}, (row, abort) => {
  assert.equal(abort, signal);
  return routes.resolveInboxTarget(row.target, null, async () => null);
});
assert.equal(modern.route, upcoming);
assert.equal(modern.rowId, id);
assert.equal(inboxRefreshes, 0);
assert.equal((await openNotificationPush('hesap', { kutu_id: id }, signal)).route, inbox);
assert.equal(inboxRefreshes, 1);
T.ok('Yalniz kutu_id bellekte yoksa kutu bir kez yenilenir; ikinci arama da bossa kutu acilir', true);

const navigated = [];
const read = [];
let listener;
let cleared = 0;
let cleanupTap;
const response = (identifier, data) => ({ notification: { request: { identifier, content: { data } } } });
const cold = response('cold', { kutu_id: comment });
const active = response('active', { deepLink: path, kutu_id: id });
let cachedResponse = cold;
let finishOldLookup;
let oldSignal;
const tap = tsLoader(root, {
  react: { useRef: (current) => ({ current }), useEffect: (fn) => { cleanupTap?.(); cleanupTap = fn(); } },
  'react-native': { Platform: { OS: 'android' } },
  'expo-router': { useRouter: () => ({ push: (route) => navigated.push(route) }) },
  'expo-notifications': {
    addNotificationResponseReceivedListener: (onResponse) => { listener = onResponse; return { remove() {} }; },
    getLastNotificationResponseAsync: async () => cachedResponse,
    clearLastNotificationResponseAsync: async () => { cleared++; cachedResponse = null; },
  },
  '../../../services/auth/oturumDenetimi': { oturumKusagi: () => 0 },
  '../../../utils/errorLog': { logWarning() {} },
  '../services/openNotification': { openNotificationPush: (token, data, signal) => {
    if (data.slow && token === 'hesap') {
      oldSignal = signal;
      return new Promise((resolve) => { finishOldLookup = resolve; });
    }
    if (data.fail) return Promise.reject(new Error('ag hatasi'));
    if (data.kutu_id === comment) return openNotificationPush(token, data, signal, undefined, undefined, async () => {
      inboxRefreshes++;
      coldRow = { id: comment, target: { rota: 'dizi', trakt_id: 42 } };
    });
    return openNotificationPush(token, data, signal);
  } },
  '../store/notificationInbox': { changeInbox: (...args) => read.push(args) },
}, { AbortController })('features/notifications/hooks/useNotificationTap.ts');
tap.useNotificationTap('hesap');
await tick();
listener(cold);
listener(active);
await tick();
assert.deepEqual(navigated, ['/show/42', path]);
assert.deepEqual(read, [['hesap', 'okundu', comment], ['hesap', 'okundu', id]]);
assert.equal(inboxRefreshes, 2);
assert.equal(cleared, 2);
T.ok('Soguk ve acik uygulama dokunuslari ayni izin kontrolunden gecer, yinelenen yanit atlanir', true);
cachedResponse = response('slow', { deepLink: path, slow: true });
listener(cachedResponse);
await tick();
assert.equal(cleared, 2);
tap.useNotificationTap('yenilenmis');
await tick();
assert.equal(oldSignal.aborted, true);
finishOldLookup({ route: '/movie/72' });
await tick();
assert.deepEqual(navigated, ['/show/42', path, path]);
assert.equal(cleared, 3);
cachedResponse = response('failed', { fail: true });
listener(cachedResponse);
await tick();
assert.equal(navigated.at(-1), inbox);
assert.equal(cleared, 4);
T.ok('Token yenilenirken yanit korunur; eski arama yok sayilir, ag hatasinda kutu acildiktan sonra temizlenir', true);

const { useUpcomingTab } = tsLoader(root, {
  react: { useState: (value) => [value, () => {}], useEffect: (fn) => fn(), useRef: (current) => ({ current }) },
  'expo-router': { useLocalSearchParams: () => ({ tab: 'yaklasan' }), useRouter: () => ({}) },
})('hooks/useUpcomingTab.ts');
const selected = useUpcomingTab();
assert.equal(selected.activeTab, 'yaklasan');
assert.equal(selected.renderedTab, 'yaklasan');
T.ok('Gunluk ozet hedefi Yaklasanlar sekmesini dogrudan secer', true);

T.H('Yorum kaydirma');
const { createCommentScroll } = load('features/feed/hooks/useActivityCommentTarget.ts');
let pending;
const moved = [];
const scroller = createCommentScroll(
  () => ({ scrollToIndex: (args) => moved.push(['index', args.index]), scrollToOffset: (args) => moved.push(['offset', args.offset]) }),
  42, (callback) => { pending = callback; return 1; }, () => { pending = undefined; },
);
scroller.start();
pending();
scroller.failed({ index: 42, averageItemLength: 30 });
pending();
assert.deepEqual(moved, [['index', 42], ['offset', 1260], ['index', 42]]);
scroller.stop();
assert.equal(pending, undefined);
assert.match(source('app/activity/[id].tsx'), /targetCommentId=\{commentId\}/);
assert.match(source('features/feed/components/detail/PublishedActivityDetail.tsx'), /onScrollToIndexFailed=\{commentTarget\.onScrollToIndexFailed\}/);
T.ok('yorum= UUID hedefi listeye bagli; ekran disindaki yorum icin olcumden sonra yeniden kaydirir', true);

let refIndex = 0;
const commentRefs = [];
let cleanupScroll;
let runScroll;
const positions = [];
const { useActivityCommentTarget } = tsLoader(root, {
  react: {
    useCallback: (fn) => fn,
    useEffect: (fn) => { cleanupScroll?.(); cleanupScroll = fn(); },
    useState: () => [true],
    useRef: (current) => { const index = refIndex++; return commentRefs[index] ??= { current }; },
  },
}, {
  setTimeout: (fn) => { runScroll = fn; return 1; },
  clearTimeout: () => {},
})('features/feed/hooks/useActivityCommentTarget.ts');
const renderComment = (rows, target) => {
  refIndex = 0;
  return useActivityCommentTarget(rows, target, true);
};
const targetList = renderComment([{ id: comment }], comment.toUpperCase());
targetList.listRef.current = { scrollToIndex: ({ index }) => positions.push(index) };
runScroll();
renderComment([{ id }, { id: comment }], comment);
runScroll();
assert.deepEqual(positions, [0]);
T.ok('Buyuk harfli UUID bulunur, yorum sirasi degisince ayni hedefe geri kaydirmaz', true);

T.bitir();
