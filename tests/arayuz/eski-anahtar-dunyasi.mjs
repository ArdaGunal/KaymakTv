// K-92 testlerinin dünyası: GERÇEK traktClient + traktOturumu + library + pushTokens + AuthContext +
// usePushRegistration; yalnız ağ, disk ve yerel cihaz modülleri taklit. Worker taklidi: `kabul` kümesindeki
// Trakt anahtarı geçer, ötekiler 401 alır; kasa `kasa.erisim`'i verir, `zorla` gelirse yeni anahtar üretir.
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import axiosKok from 'axios';
import { tsLoader } from '../ts-test-loader.mjs';
import { miniReact } from '../mini-react.mjs';
import { tamYanit } from './kutuphane-yaniti.mjs';

export const root = fileURLToPath(new URL('../..', import.meta.url));
const require = createRequire(import.meta.url);
const SIMDI = Date.parse('2026-12-27T09:00:00Z') / 1000;
const UUID = '1800ce27-614a-43ad-9748-6f73d38c78e7';
export const SAHIP = '11111111-1111-4111-8111-111111111111';
export const belge = (no, sub = SAHIP) => 'kaymak_session_v1.b.' + Buffer.from(JSON.stringify({ sub, no, iat: SIMDI - 3600, exp: SIMDI + 90 * 86400 })).toString('base64url') + '.imza';
export const dur = async () => { for (let i = 0; i < 80; i++) await new Promise((r) => setImmediate(r)); };
function kapi() {
  let ac;
  const soz = new Promise((r) => { ac = r; });
  return { soz, ac };
}

/** `yol`a `anahtar`la giden ilk isteği kapı açılana dek sunucuda bekletir. */
export const beklet = (d, yol, anahtar = 'T0-eski-anahtar') => {
  const k = kapi(), onceki = d.araya;
  let tuttu = false;
  d.araya = async (i) => {
    if (!tuttu && i.yol === yol && i.anahtar === anahtar) { tuttu = true; await k.soz; }
    return onceki?.(i);
  };
  return k;
};

export function dunya(t, { kaynaklar, taklit = {} } = {}) {
  const guvenli = new Map();
  const depo = new Map();
  const discord = [];
  const cikti = [];
  const d = {
    guvenli, depo, discord, cikti, istekler: [], simdi: SIMDI * 1000,
    kabul: new Set(['T1-taze-anahtar']), kasa: { erisim: 'T1-taze-anahtar', belge: 0 }, uretilen: 1,
    /** `(istek) => yanıt | undefined`: varsayılan sunucunun önüne geçer. */
    araya: null,
  };
  const varsayilan = ({ yol, govde, bearer }) => {
    const anahtar = govde?.traktAccessToken ?? bearer;
    if (yol === '/auth/trakt/token') {
      if (govde.zorla) { d.kasa.erisim = `T${++d.uretilen}-taze-anahtar`; if (!d.hepRed) { d.kabul.clear(); d.kabul.add(d.kasa.erisim); } }
      return { data: { success: true, erisim: d.kasa.erisim, kaymakOturum: belge(++d.kasa.belge) } };
    }
    if (yol === '/notifications/release') return { durum: 204 };
    if (d.hepRed || !(d.kabul.has(anahtar))) return { durum: 401, data: { success: false, code: 'invalid_token', ...(d.hepRed ? { neden: 'trakt_403' } : {}) } };
    if (yol === '/notifications/register') return { data: { success: true } };
    if (yol === '/library/sync') return { data: govde.traktShowId
      ? { success: true, diziler: [{ traktId: govde.traktShowId, ilerleme: { aired: 3, completed: 1, seasons: [] } }] } : tamYanit() };
    if (yol === '/library/takvim') return { data: { diziler: [{ id: 1 }], filmler: [] } };
    if (yol === '/library/yayin-durumu') return { data: { success: true, diziler: govde.traktIds.map((traktId) => ({ traktId })) } };
    if (yol === '/library/watched') return { data: { success: true, yazilan: 1 } };
    if (yol === '/library/hidden') return { data: { success: true } };
    return { data: {} };
  };
  const http = axiosKok.create({
    adapter: async (config) => {
      const url = new URL(config.url, config.baseURL);
      const govde = typeof config.data === 'string' ? JSON.parse(config.data) : config.data ?? null;
      const istek = { yol: url.pathname, kok: url.origin, govde, bearer: String(config.headers.get('Authorization') ?? '').replace(/^Bearer /, '') || null };
      istek.anahtar = govde?.traktAccessToken ?? istek.bearer;
      d.istekler.push(istek);
      const { durum = 200, data = {}, ag } = (await d.araya?.(istek)) ?? varsayilan(istek);
      if (ag) throw new axiosKok.AxiosError('Network Error', 'ERR_NETWORK', config);
      const response = { status: durum, statusText: String(durum), data, headers: {}, config };
      if (durum >= 400) throw new axiosKok.AxiosError('Request failed with status code ' + durum, 'ERR_BAD_REQUEST', config, undefined, response);
      return response;
    },
  });
  const R = miniReact();
  R.useRef = (ilk) => R.useState(() => ({ current: ilk }))[0];
  R.createElement = (tur, props) => props;
  R.createContext = (ilk) => ({ Provider: 'P', ilk });
  R.useContext = (c) => c.ilk;
  R.default = R;
  const asyncDepo = {
    getItem: async (k) => { await d.diskKapisi; return depo.get(k) ?? null; }, setItem: async (k, v) => { depo.set(k, v); }, removeItem: async (k) => { depo.delete(k); },
    getAllKeys: async () => [...depo.keys()], multiGet: async (ks) => ks.map((k) => [k, depo.get(k) ?? null]),
    multiSet: async (ps) => { for (const [k, v] of ps) depo.set(k, v); }, multiRemove: async (ks) => { for (const k of ks) depo.delete(k); },
    clear: async () => depo.clear(),
  };
  const onPlan = new Set();
  const i18n = { language: 'tr', resolvedLanguage: 'tr', getFixedT: () => (k) => k, t: (k) => k, on() {}, use: () => i18n, init: async () => {} };
  const kayit = (...a) => cikti.push(a.map((x) => (x instanceof Error ? `${x.message} ${x.stack}` : typeof x === 'string' ? x : JSON.stringify(x))).join(' '));
  const load = tsLoader(root, {
    react: R,
    axios: { default: http, __esModule: true },
    zustand: require('zustand'), 'zustand/middleware': require('zustand/middleware'),
    'react-native': { Platform: { OS: 'android', Version: 35, select: (o) => o.android ?? o.default }, Alert: { alert() {} },
      AppState: { currentState: 'active', addEventListener: (_, f) => { onPlan.add(f); return { remove: () => onPlan.delete(f) }; } } },
    'expo-secure-store': {
      getItemAsync: async (k) => guvenli.get(k) ?? null,
      setItemAsync: async (k, v) => { guvenli.set(k, v); },
      deleteItemAsync: async (k) => { guvenli.delete(k); },
    },
    '@react-native-async-storage/async-storage': { ...asyncDepo, default: asyncDepo },
    '@react-native-community/netinfo': { default: { addEventListener: () => () => {} } },
    'expo-crypto': { randomUUID: () => UUID },
    'expo-device': { isDevice: true },
    'expo-image': { Image: { clearDiskCache: async () => true, clearMemoryCache: async () => true } },
    'expo-router': { useRouter: () => ({ replace() {}, push() {}, back() {} }) },
    'expo-notifications': {
      setNotificationHandler() {}, dismissAllNotificationsAsync: async () => {}, clearLastNotificationResponseAsync: async () => {},
      getPermissionsAsync: async () => ({ status: 'granted' }), getExpoPushTokenAsync: async () => ({ data: 'ExponentPushToken[ornek]' }),
    },
    'expo-localization': { useCalendars: () => [{ timeZone: 'Europe/Istanbul' }], useLocales: () => [{ regionCode: 'TR' }], getLocales: () => [{ languageTag: 'tr-TR' }] },
    'react-native-url-polyfill/auto': {}, '@supabase/supabase-js': require('@supabase/supabase-js'),
    i18next: { default: i18n }, 'react-i18next': { useTranslation: () => ({ i18n, t: (k) => k }), initReactI18next: {} },
    '../locales': { default: i18n }, '../../locales': { default: i18n }, '../../locales/index': { default: i18n }, '../locales/index': { default: i18n },
    './googleSignin': { googleOturumunuKapat: async () => {} },
    '../services/api/telemetry': { reportErrorRemotely: async (r) => { discord.push(r); } },
    '../services/notificationMigration': { ensureNotificationMigration: async () => true },
    '../channels': { ensureNotificationChannels: async () => true },
    '../permissions': { onNotificationPermissionGranted: () => () => {} },
    '../services/pushMetadata': { readPushMetadata: () => ({ tz: 'Europe/Istanbul', dil: 'tr' }) },
    '../services/auth/sureDolduMesaji': { sureDolduMesajiniGoster: async () => { d.sureDoldu = (d.sureDoldu ?? 0) + 1; } },
    '../features/feed/services/profile': { getMyProfile: async () => ({}) },
    ...taklit,
  }, {
    console: { log: kayit, warn: kayit, error: kayit, info: kayit, debug: kayit },
    Date: class extends Date { constructor(...a) { super(...(a.length ? a : [d.simdi])); } static now() { return d.simdi; } },
    URL, AbortController, performance, atob, TextDecoder, Uint8Array, setInterval, clearInterval,
    fetch: async () => { throw new Error('Beklenmeyen fetch'); },
  }, kaynaklar);
  Object.assign(d, {
    load, http, R,
    kusak: load('services/auth/sessionEpoch.ts'),
    trakt: load('services/api/traktClient.ts'),
    lib: load('services/api/library.ts'),
    senkron: load('services/library/kaymakSync.ts').kaymakKutuphaneSenkronu,
    push: load('features/notifications/services/pushTokens.ts'),
    say: (yol, anahtar) => d.istekler.filter((i) => i.yol === yol && (anahtar === undefined || i.anahtar === anahtar)).length,
    yenileme: () => d.say('/auth/trakt/token'),
    disk: () => guvenli.get('traktAccessToken') ?? null,
    bildirilen: () => discord.map((x) => x.context),
    one: () => { for (const f of onPlan) f('active'); },
    metadata: { tz: 'Europe/Istanbul', dil: 'tr', yetenekler: ['sunucu_bildirim_v1'] },
  });
  d.oturum = (erisim = 'T0-eski-anahtar', provider = 'trakt') => {
    guvenli.set('traktAccessToken', erisim);
    guvenli.set('traktAuthProvider', provider);
    if (provider === 'trakt') guvenli.set('kaymakOturum', belge(0));
  };
  /** Gerçek AuthContext + gerçek kayıt kancası (`app/_layout.tsx`'teki bağın aynısı). */
  d.uygulama = async () => {
    const { AuthProvider } = load('context/AuthContext.tsx');
    const { usePushRegistration } = load('features/notifications/hooks/usePushRegistration.ts');
    const oku = R.baglan(() => {
      const { value } = AuthProvider({ children: null });
      usePushRegistration(value.isGuest ? null : value.accessToken, value.isLoading);
      return value;
    });
    t.after(() => R.ayir());
    d.auth = oku;
  };
  return d;
}
