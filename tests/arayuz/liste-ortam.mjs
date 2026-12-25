// Liste arayüz testlerinin ortak ortamı (liste-b1 + liste-m722).
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import axios from 'axios';
import { tsLoader } from '../ts-test-loader.mjs';
import { domKur } from '../spoiler-dom.mjs';
export const root = fileURLToPath(new URL('../..', import.meta.url));
export const require = createRequire(import.meta.url);
export const id = n => 'ab123456-ab12-4abc-ab12-' + String(n).padStart(12, '0');
export const kaymakId = (tip, n) => tip + '_' + n.toString(16).padStart(32, '0');
export const liste = (n, alanlar) => ({
  id: id(n), sahip_id: id(9), ad: 'قائمة ' + n, aciklama: 'وصف', gizlilik: 'herkes',
  sirali: true, kaynak: 'kaymak', oge_sayisi: 2, onizleme: [kaymakId('movie', 1)],
  olusturuldu: '2026-12-05T00:00:00Z', guncellendi: '2026-12-05T00:00:00Z', ...alanlar,
});
export const raf = listeler => ({ listeler, sayi: listeler.length,
  limitler: { plan: 'free', en_cok_liste: 3, liste_basi_oge: 200, izleme_listesi: 1000 } });
export const listeOgesi = (tip, n, traktId, baslik, sira) => ({
  kaymak_id: kaymakId(tip, n), trakt_id: traktId, tip, baslik, sira,
  yil: null, tmdb_id: null, trakt_rank: null, eklendi_at: '2026-12-05T00:00:00Z',
});
export const beklet = () => {
  let coz;
  const promise = new Promise(r => { coz = r; });
  return { promise, coz };
};
export const hataCevabi = (code, alanlar = {}) => ({ success: false, code, ...alanlar });
export const kaynak = f => fs.readFileSync(path.join(root, f), 'utf8');

export async function ortam(t, yanit, { web = false, mutasyon = {}, misafir = false, masaustu = false, benimId = id(9), ek = {}, kuresel = {} } = {}) {
  const dom = web ? domKur(t, { tarayici: true }) : null;
  const React = require('react');
  const i18n = require('i18next').createInstance();
  const ceviri = require('react-i18next');
  await i18n.init({ lng: 'en', ns: ['media', 'common', 'settings'], resources: { en: {
    media: JSON.parse(kaynak('locales/en/media.json')), common: JSON.parse(kaynak('locales/en/common.json')),
    settings: JSON.parse(kaynak('locales/en/settings.json')),
  } }, interpolation: { escapeValue: false } });
  const disk = new Map();
  const localStorage = {
    getItem: k => disk.get(k) ?? null,
    setItem: (k, v) => disk.set(k, String(v)),
    removeItem: k => disk.delete(k),
  };
  const onceki = globalThis.window;
  if (dom) globalThis.window.localStorage = localStorage;
  else {
    globalThis.window = { localStorage };
    t.after(() => { globalThis.window = onceki; });
  }
  const istekler = [];
  const http = axios.create({
    adapter: async config => {
      const yol = new URL(config.url).pathname;
      const body = JSON.parse(config.data);
      istekler.push({ yol, body });
      const data = await yanit(yol, body);
      const status = data.success === false ? (data.status ?? 409) : 200;
      const cevap = { status, statusText: String(status), data: { success: true, ...data }, headers: {}, config };
      if (status >= 400) throw new axios.AxiosError('HTTP ' + status, 'ERR_BAD_REQUEST', config, undefined, cevap);
      return cevap;
    },
  });
  const native = dom?.nativeWeb ?? { Platform: { OS: 'web' } };
  const router = { push() {}, replace() {} };
  const load = tsLoader(root, {
    axios: { default: http }, react: { ...React, default: React }, 'react-i18next': ceviri, 'react-native': native,
    'expo-secure-store': {}, zustand: require('zustand'),
    'expo-image': { Image: native.View },
    'expo-linear-gradient': { LinearGradient: native.View },
    '@react-native-async-storage/async-storage': require('@react-native-async-storage/async-storage/lib/commonjs/AsyncStorage.js'),
    'expo-router': { useRouter: () => router, useLocalSearchParams: () => ({ id: id(1) }) },
    'react-native-safe-area-context': { SafeAreaView: native.View, useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) },
    '../context/AuthContext': { useAuth: () => ({ isGuest: misafir, accessToken: misafir ? null : 'A', authProvider: 'trakt', isLoading: false }) },
    '../context/LibraryContext': { useLibraryActions: () => ({ refreshLibrary: async () => {} }),
      useLibrary: () => ({ showProgressMap: {} }),
      useLibrarySelector: f => f({
      watchlistShows: [], watchlistMovies: [],
      watchedShows: [88, 89].map(trakt => ({ show: { ids: { trakt } } })),
      showProgressMap: { 88: { aired: 8, completed: 8 }, 89: { aired: 8, completed: 1 } },
      watchedMovies: [{ movie: { ids: { trakt: 99 } } }],
    }) },
    '../features/feed/hooks/useMyUserId': { useMyUserId: () => benimId },
    '../hooks/useAppBack': { useAppBack: () => () => {}, useAppHome: () => () => {} },
    '../hooks/useDetailLayout': { useDetailLayout: () => ({ isDesktopWeb: masaustu }) },
    './modals/RatingModal': { default: () => null },
    './modals/OptionsModal': { default: () => null },
    './detail/MediaTrailer': { default: () => null },
    '../components/settings/SettingsHeader': { SettingsHeader: ({ rightSlot }) => rightSlot ?? null },
    '../components/MediaPoster': { default: () => null },
    '../MediaPoster': { default: () => null },
    '../icons': new Proxy({
      ListCheck: () => React.createElement('span', { 'data-icon': 'list-check' }),
      ListPlus: () => React.createElement('span', { 'data-icon': 'list-plus' }),
    }, { get: (ikonlar, ad) => ikonlar[ad] ?? (() => null) }),
    './icons': new Proxy({}, { get: () => () => null }),
    '../components/icons': new Proxy({}, { get: () => () => null }),
    '../utils/confirmDialog': { confirmAsync: async () => true, notify() {} },
    ...ek,
  }, { localStorage, ...kuresel }, Object.fromEntries(Object.entries(mutasyon).map(([f, fn]) => [path.join(root, f), fn(kaynak(f))])));
  const epoch = load('services/auth/sessionEpoch.ts');
  function gir(kim) {
    epoch.oturumKusaginiIlerlet();
    localStorage.setItem('traktAccessToken', kim);
  }
  gir('A');
  const goster = (F, props) => dom.goster(React.createElement(ceviri.I18nextProvider, { i18n }, React.createElement(F, props)));
  return { api: load('services/api/kaymakListeler.ts'), load, disk, gir, goster, dom, istekler, i18n };
}

// Satır eylemleri yalnız ikonlu düğmedir: adı aria-label'da (M721).
export const dugmeAdi = n => n.textContent || n.getAttribute('aria-label');
export const dugme = (dom, etiket) => dom.dugumler().find(n => n.getAttribute('role') === 'button' && dugmeAdi(n) === etiket);
export const kutu = (dom, ad) => dom.dugumler().find(n => n.getAttribute('role') === 'checkbox' && n.textContent.includes(ad));
export const kapali = n => n?.getAttribute('aria-disabled') === 'true' || n?.hasAttribute('disabled');
// M722: sahip eylemleri sağ üstteki ⋮ menüsünde (alt çekmece).
export async function menudenSec(dom, i18n, anahtar) {
  await dom.tikla(dugme(dom, i18n.t('media:listeMenu')));
  await dom.tikla(dugme(dom, i18n.t(anahtar)));
}

