import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';
import yardimci from '../yardimci.js';
import { tsLoader } from '../ts-test-loader.mjs';

const root = fileURLToPath(new URL('../..', import.meta.url));
const T = yardimci.baslat('SUNUCU BILDIRIM KUTUSU VE TERCIHLER', { kokOneki: 'istemci-kutu-' });
const first = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const second = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const ignored = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const token = 'kaymak-test-oturumu';
const keys = ['tumu', 'sezon_duyuru', 'yayin', 'film', 'sosyal'];
const initialPrefs = Object.fromEntries(keys.map((key) => [key, true]));
const json = (value) => JSON.parse(JSON.stringify(value));
const row = (id, overrides) => ({
  id, kanal: 'icerik', sunum: 'liste', tur: 'bolum_bugun', baslik: 'Bir dizi', govde: 'Yeni bölüm',
  olusturma: '2026-11-26T10:00:00Z', hedef: { rota: 'dizi', trakt_id: 19 }, okundu_at: null, ...overrides,
});
const calls = [];
const prefs = { ...initialPrefs };
let failDelete = false;
let defer;
let requestSignal;
let tapTimeout;
const load = tsLoader(root, {
  zustand: { create: (init) => {
    let state = init();
    return {
      getState: () => state,
      setState: (patch) => { state = { ...state, ...(typeof patch === 'function' ? patch(state) : patch) }; },
    };
  } },
  '../../feed/services/supabaseClient': { supabase: {} },
  axios: { default: { request: async (config) => {
    calls.push(json(config));
    const path = new URL(config.url).pathname;
    if (path === '/bildirim/tercih') {
      Object.assign(prefs, config.data);
      return { data: { success: true, tercih: { ...prefs, ignored: true } } };
    }
    if (path === '/bildirim/kutu') {
      requestSignal = config.signal;
      const data = config.params.once === 'page_2' ? {
        satirlar: [row(first), row(second)], sonraki: null, okunmamis: 2,
      } : {
        satirlar: [
          row(first.toUpperCase()), row(ignored, { kanal: 'gelecek' }), row(ignored, { sunum: 'modal' }),
          row(ignored, { tur: 'gelecekte' }),
        ], sonraki: 'page_2', okunmamis: 2,
      };
      if (defer) await defer;
      return { data: { success: true, ...data } };
    }
    return { data: { success: !(path === '/bildirim/sil' && failDelete) } };
  } } },
}, {
  process: { env: { EXPO_PUBLIC_KAYMAK_WORKER_URL: 'https://worker.invalid///' } },
  AbortController,
  setTimeout: (fn, ms) => { assert.equal(ms, 3000); tapTimeout = fn; return fn; },
  clearTimeout: () => { tapTimeout = undefined; },
});

const api = load('features/notifications/services/notificationApi.ts');
const { useNotificationInbox, refreshInbox, loadMoreInbox, changeInbox, resetNotificationInbox, getCachedInboxRow } =
  load('features/notifications/store/notificationInbox.ts');
const state = useNotificationInbox.getState;

T.H('Imlec ve satir sozlesmesi');
await refreshInbox(token);
assert.deepEqual(calls[0].params, { yetenekler: 'sunucu_bildirim_v1', sayfa: 30 });
assert.equal(calls[0].url, 'https://worker.invalid/bildirim/kutu');
assert.equal(calls[0].headers.Authorization, `Bearer ${token}`);
assert.deepEqual(Array.from(state().rows, (item) => item.id), [first]);
assert.equal(getCachedInboxRow(token, first)?.id, first);
assert.equal(getCachedInboxRow('baska-hesap', first), null);
assert.equal(state().next, 'page_2');
T.ok('Bilinmeyen kanal, sunum ve tur gorunmez; bilinen K-53 turu gorunur', true);
await Promise.all([loadMoreInbox(token), loadMoreInbox(token)]);
assert.deepEqual(calls[1].params, { once: 'page_2', yetenekler: 'sunucu_bildirim_v1', sayfa: 30 });
assert.equal(calls.length, 2);
assert.deepEqual(Array.from(state().rows, (item) => item.id), [first, second]);
assert.equal(state().next, null);
T.ok('Worker imleci aynen gider ve yinelenen satir ile cift sayfa istegi tekillenir', true);

await changeInbox(token, 'okundu', first);
assert.deepEqual(calls.at(-1).data, { idler: [first] });
assert.equal(new URL(calls.at(-1).url).pathname, '/bildirim/okundu');
assert.equal(state().rows[0].read, true);
assert.equal(state().unread, 1);
failDelete = true;
await changeInbox(token, 'sil', second);
assert.equal(state().rows.length, 2);
assert.equal(state().error, 'change');
failDelete = false;
await changeInbox(token, 'sil', second);
assert.deepEqual(calls.at(-1).data, { idler: [second] });
assert.equal(new URL(calls.at(-1).url).pathname, '/bildirim/sil');
assert.equal(state().rows.length, 1);
assert.equal(state().unread, 0);
await changeInbox(token, 'okundu');
assert.deepEqual(calls.at(-1).data, { tumu: true });
T.ok('Okundu ve sil durumu sunucu onayiyla degisir; tumu okundu sozlesmesi korunur', true);

let release;
defer = new Promise((resolve) => { release = resolve; });
const old = refreshInbox(token);
await new Promise((resolve) => setImmediate(resolve));
load('services/auth/sessionEpoch.ts').oturumKusaginiIlerlet();
resetNotificationInbox();
release();
await old;
assert.equal(state().rows.length, 0);
assert.equal(state().loaded, false);
assert.match(fs.readFileSync(new URL('../../context/AuthContext.tsx', import.meta.url), 'utf8'),
  /const removeKeys = async \(neden: "cikis" \| "sureDoldu" = "cikis"\) => \{[^]*?bildirimCikisiniBaslat\(\);[^]*?const pushBirakma = unregisterPushToken\(\);[^]*?await pushBirakma;/);
T.ok('Cikis sirasi bayat sunucu yanitinin kutuyu geri doldurmasini engeller', true);

const { openNotificationPush } = load('features/notifications/services/openNotification.ts');
for (const cancel of [false, true]) {
  resetNotificationInbox();
  const network = Promise.withResolvers();
  defer = network.promise;
  const tap = new AbortController();
  const destination = openNotificationPush(token, { kutu_id: first }, tap.signal);
  await new Promise((resolve) => setImmediate(resolve));
  const inFlight = refreshInbox(token);
  assert.equal(requestSignal.aborted, false);
  if (cancel) tap.abort();
  else tapTimeout();
  assert.equal((await destination).route, '/notifications');
  assert.equal(requestSignal.aborted, true);
  assert.equal(tapTimeout, undefined);
  network.resolve();
  await inFlight;
  assert.equal(state().loaded, false);
}
defer = undefined;
T.ok('Zaman asimi ve dokunma iptali HTTP sinyaline ulasir, gec gelen yanit kutuyu doldurmaz', true);

T.H('Bes sunucu tercihi');
assert.deepEqual(Array.from(api.PREFERENCE_KEYS), keys);
assert.deepEqual(json(await api.notificationPreferences(token)), initialPrefs);
assert.equal(calls.at(-1).method, 'GET');
for (const key of keys) {
  const updated = await api.notificationPreferences(token, { [key]: false, ilk_gocu: true, other: true });
  assert.equal(updated[key], false);
  assert.deepEqual(calls.at(-1).data, { [key]: false });
  assert.equal(calls.at(-1).method, 'PUT');
  assert.equal(new URL(calls.at(-1).url).pathname, '/bildirim/tercih');
}
assert.deepEqual(json(await api.notificationPreferences(token)), Object.fromEntries(keys.map((key) => [key, false])));
await assert.rejects(api.notificationPreferences(token, { other: true }));
T.ok('GET ve PUT tam bes anahtari kullanir; ayar yazimi ilk_gocu tasimaz', true);

let permission = 'denied';
let phoneSettings = 0;
let permissionRequests = 0;
const switchChanges = [];
const ui = tsLoader(root, {
  react: { default: {
    Fragment: 'Fragment',
    createElement: (type, props, ...children) => ({ type, props, children }),
  } },
  'react-native': {
    View: 'View', Text: 'Text', TouchableOpacity: 'TouchableOpacity',
    ScrollView: 'ScrollView', ActivityIndicator: 'ActivityIndicator',
    StyleSheet: { create: (styles) => styles }, useWindowDimensions: () => ({ width: 400 }),
  },
  'react-native-safe-area-context': { SafeAreaView: 'SafeAreaView' },
  'react-i18next': { useTranslation: () => ({ t: (key) => key }) },
  '../../constants/mobilePalette': { nativeColor: () => '#000', nativeTint: () => '#000' },
  '../../components/icons': { Bell: 'Bell', Sparkles: 'Sparkles', Tv: 'Tv', Film: 'Film', MessageCircle: 'MessageCircle' },
  '../../components/settings/SettingsHeader': { SettingsHeader: 'SettingsHeader' },
  '../../components/settings/SettingsSection': { SettingsSection: 'SettingsSection', SettingsSectionDivider: 'Divider' },
  '../../components/settings/SettingsSwitchRow': { default: 'Switch' },
  '../../hooks/useAppBack': { useAppBack: () => () => {} },
  '../../features/notifications/hooks/useNotificationPrefs': {
    useNotificationPrefs: () => ({
      prefs: initialPrefs, permission, authenticated: true, toggle: (...args) => switchChanges.push(args),
      askPermission: () => { permissionRequests++; },
      openSystemNotificationSettings: () => { phoneSettings++; },
    }),
  },
  '../../features/notifications/services/notificationApi': api,
})('app/(protected)/notification-settings.tsx').default;

function find(tree, predicate) {
  if (Array.isArray(tree)) return tree.flatMap((child) => find(child, predicate));
  if (!tree || typeof tree !== 'object') return [];
  return [...(predicate(tree) ? [tree] : []), ...find(tree.children, predicate)];
}
const uiTree = ui();
const switches = Array.from(find(uiTree, (node) => node.type === 'Switch'));
assert.deepEqual(switches.map((node) => node.props.label), keys.map((key) => `preferences.${key}`));
switches[2].props.onValueChange(false);
assert.deepEqual(switchChanges, [['yayin', false]]);
const buttons = (tree) => find(tree, (node) => node.type === 'TouchableOpacity' &&
  JSON.stringify(node).includes('permission.openSettings'));
buttons(uiTree)[0].props.onPress();
assert.equal(phoneSettings, 1);
permission = 'undetermined';
assert.equal(buttons(ui()).length, 0);
const ask = find(ui(), (node) => node.type === 'TouchableOpacity' && JSON.stringify(node).includes('prompt.allow'));
assert.equal(ask.length, 1);
assert.equal(ask[0].props.style.minHeight, 44);
ask[0].props.onPress();
assert.equal(permissionRequests, 1);
T.ok('Bes anahtar, denied telefon ayari ve undetermined icin bagimsiz sistem izin istemi', true);

const { createInboxDateFormatter } = load('features/notifications/services/inboxDate.ts');
assert.ok(createInboxDateFormatter('tr_TR')('2026-11-26T10:00:00Z'));
const withoutIcu = tsLoader(root, {}, { Intl: { DateTimeFormat: function () { throw new RangeError(); } } })(
  'features/notifications/services/inboxDate.ts',
);
const fallback = withoutIcu.createInboxDateFormatter('tr');
assert.equal(fallback('2026-11-26T10:00:00Z'), '2026-11-26 10:00 UTC');
assert.equal(fallback('bozuk'), '');
T.ok('Gecersiz dil veya eksik ICU kutuyu cokertmez; ISO yedegi guvenli', true);

T.bitir();
