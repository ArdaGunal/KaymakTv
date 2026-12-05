import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import axios from 'axios';
import { tsLoader } from '../ts-test-loader.mjs';

const root = fileURLToPath(new URL('../..', import.meta.url));
const require = createRequire(import.meta.url);
const tick = () => new Promise((r) => setImmediate(r));
function gecikmeli() {
  let coz;
  const sonuc = new Promise((r) => { coz = r; });
  return { sonuc, coz };
}

function ortam(t, ag, kaynaklar) {
  const disk = new Map();
  const localStorage = {
    get length() { return disk.size; },
    key: (i) => [...disk.keys()][i] ?? null,
    getItem: (key) => disk.get(key) ?? null,
    setItem: (key, value) => disk.set(key, String(value)),
    removeItem: (key) => disk.delete(key),
  };
  const onceki = globalThis.window;
  globalThis.window = { localStorage };
  t.after(() => { globalThis.window = onceki; });
  const http = axios.create({
    adapter: async (config) => {
      const istek = {
        url: new URL(config.url, config.baseURL),
        token: config.headers.get('Authorization'),
        govde: config.data ? JSON.parse(config.data) : null,
      };
      const { durum = 200, data } = await ag(istek);
      const response = { status: durum, statusText: String(durum), data, headers: {}, config };
      if (durum >= 400) throw new axios.AxiosError('HTTP ' + durum, 'ERR_BAD_REQUEST', config, undefined, response);
      return response;
    },
  });
  const i18n = require('i18next');
  // Web depolama katmanı gerçek AsyncStorage ve secureStorage üzerinden çalışır.
  const load = tsLoader(root, {
    axios: { default: http },
    'react-native': require('react-native-web'),
    'expo-secure-store': {},
    '@react-native-async-storage/async-storage': require('@react-native-async-storage/async-storage/lib/commonjs/AsyncStorage.js'),
    zustand: require('zustand'),
    '../locales/index': { default: i18n },
    '../../locales': { default: i18n },
    '../../locales/index': { default: i18n },
    'react-native-url-polyfill/auto': {},
    '@supabase/supabase-js': require('@supabase/supabase-js'),
  }, {
    localStorage,
    process: { env: {
      EXPO_PUBLIC_TRAKT_CLIENT_ID: 'public-test-id',
      EXPO_PUBLIC_KAYMAK_WORKER_URL: 'https://worker.invalid',
      EXPO_PUBLIC_SUPABASE_URL: 'https://supabase.invalid',
      EXPO_PUBLIC_SUPABASE_ANON_KEY: 'public-test-key',
    } },
    fetch: async () => { throw new Error('Axios ağ sınırı dışına çıkıldı'); },
    AbortController,
  }, kaynaklar);
  const oturum = load('services/auth/oturumAnahtarlari.ts');
  const kusak = load('services/auth/sessionEpoch.ts');
  const gir = async (kim) => {
    oturum.oturumGecisiniBaslat();
    await kusak.oturumDiskIsi(() => oturum.uyeAnahtarlariniYaz(kim, 'kasa-' + kim));
  };
  return { load, disk, gir };
}

const bosKutuphane = {
  success: true, diziler: [], filmler: [],
  puanDiziler: [], puanFilmler: [], puanBolumler: [],
  izlemeListesiDiziler: [], izlemeListesiFilmler: [],
  favoriDiziler: [], favoriFilmler: [], gizliDiziler: [], gizliFilmler: [],
};

async function gecTraktYanitlari(t, kaynaklar) {
  const a401 = gecikmeli(), aOkuma = gecikmeli(), basladi = gecikmeli();
  const istekler = [];
  const { load, disk, gir } = ortam(t, async (istek) => {
    istekler.push(istek);
    const { url, token, govde } = istek;
    if (url.pathname === '/auth/trakt/token') return { data: { success: true, erisim: 'B-yeni', kaymakOturum: govde.kaymakOturum } };
    if (url.pathname === '/sync/history/remove') return token === 'Bearer A' ? a401.sonuc : { data: {} };
    if (url.pathname === '/sync/history/shows') {
      basladi.coz();
      return { data: await aOkuma.sonuc };
    }
    throw new Error('Beklenmeyen istek: ' + url);
  }, kaynaklar);
  const { getTraktClient } = load('services/api/traktClient.ts');
  await gir('A');
  const client = await getTraktClient();
  const yazim = client.post('/sync/history/remove').catch(error => error);
  const okuma = client.get('/sync/history/shows').catch(error => error);
  await basladi.sonuc;
  await gir('B');
  a401.coz({ durum: 401, data: {} });
  aOkuma.coz([]);
  const [yazimSonu, okumaSonu] = await Promise.all([yazim, okuma]);
  assert.deepEqual({
    yazim: yazimSonu.code, okuma: okumaSonu.code,
    giden: istekler.filter(i => i.url.pathname === '/sync/history/remove').map(i => i.token),
    yenileme: istekler.filter(i => i.url.pathname === '/auth/trakt/token').length,
    token: disk.get('traktAccessToken'),
  }, { yazim: 'ERR_CANCELED', okuma: 'ERR_CANCELED', giden: ['Bearer A'], yenileme: 0, token: 'B' });
}

test('A gec 401 ve basarili Trakt yaniti hesap degisince iptal edilir', async (t) => {
  await gecTraktYanitlari(t);
});

test('kusak denetimi mutasyonu yenilemeyi B hesabina gecirir ve yakalanir', async (t) => {
  const dosya = path.join(root, 'services/auth/sessionEpoch.ts');
  const kaynak = fs.readFileSync(dosya, 'utf8');
  const mutasyon = kaynak.replace('const guncel = () => baslangic === kusak;', 'const guncel = () => true;');
  assert.notEqual(mutasyon, kaynak);
  await assert.rejects(gecTraktYanitlari(t, { [dosya]: mutasyon }), {
    code: 'ERR_ASSERTION',
    actual: { yazim: undefined, okuma: undefined, giden: ['Bearer A', 'Bearer B-yeni'], yenileme: 1, token: 'B' },
  });
});

test('ayni kusak tek kasa ucusunu paylasir ve yeni hesap kendi ucusunu alir', async (t) => {
  const aBasladi = gecikmeli(), aBekle = gecikmeli();
  const kasalar = [];
  const { load, disk, gir } = ortam(t, async ({ url, govde }) => {
    assert.equal(url.pathname, '/auth/trakt/token');
    const kasa = govde.kaymakOturum;
    kasalar.push(kasa);
    if (kasa === 'kasa-A') {
      aBasladi.coz();
      await aBekle.sonuc;
    }
    return { data: { success: true, erisim: kasa + '-yeni', kaymakOturum: kasa } };
  });
  const { refreshAccessToken } = load('services/api/traktClient.ts');
  await gir('A');
  const a1 = refreshAccessToken('A').catch((e) => e.code);
  const a2 = refreshAccessToken('A').catch((e) => e.code);
  await aBasladi.sonuc;
  await gir('B');
  assert.equal(await refreshAccessToken('B'), 'kasa-B-yeni');
  aBekle.coz();
  assert.deepEqual(await Promise.all([a1, a2]), ['ERR_CANCELED', 'ERR_CANCELED']);
  assert.deepEqual(kasalar, ['kasa-A', 'kasa-B']);
  assert.equal(disk.get('traktAccessToken'), 'kasa-B-yeni');
});

test('bagli hesapta koleksiyon ekle/sil ve gizle/geri al yalniz Worker agina gider', async (t) => {
  const istekler = [];
  const gizli = new Set();
  const { load, gir } = ortam(t, async ({ url, govde }) => {
    istekler.push([url.origin, url.pathname, govde?.op, govde?.traktAccessToken]);
    switch (url.pathname) {
      case '/library/watchlist':
      case '/library/favorite': return { data: { success: true } };
      case '/library/hidden':
        if (govde.op === 'ekle') gizli.add(govde.trakt.showId);
        else gizli.delete(govde.trakt.showId);
        return { data: { success: true } };
      case '/library/sync': return { data: { ...bosKutuphane, gizliDiziler: [...gizli] } };
      default: throw new Error('Beklenmeyen istek: ' + url);
    }
  });
  await gir('A');
  const { setMySupabaseUserId } = load('features/feed/services/userBlocks.ts');
  await setMySupabaseUserId('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');
  const { startHiddenOutbox, stopHiddenOutbox } = load('services/library/hiddenOutbox/runtime.ts');
  const { useHiddenOutboxStore } = load('store/hiddenOutboxStore.ts');
  const { toggleWatchlistStatus, toggleFavoriteStatus, toggleHiddenFromProgress } =
    load('services/library/mutations/collections.ts');
  const { useLibraryStore } = load('store/useLibraryStore.ts');
  await startHiddenOutbox('A');
  t.after(stopHiddenOutbox);
  const media = { ids: { trakt: 7 } };
  await toggleWatchlistStatus(7, 'show', false, media);
  await toggleWatchlistStatus(7, 'show', true, media);
  await toggleFavoriteStatus(7, 'movie', false, media);
  await toggleFavoriteStatus(7, 'movie', true, media);
  for (const durum of [false, true]) {
    await toggleHiddenFromProgress(7, 'show', durum);
    for (let i = 0; i < 20 && useHiddenOutboxStore.getState().pendingCount; i++) await tick();
    assert.equal(useHiddenOutboxStore.getState().pendingCount, 0);
    assert.equal(useLibraryStore.getState().hiddenShowIds.includes(7), !durum);
  }
  assert.deepEqual(istekler, [
    ['/library/watchlist', 'ekle'], ['/library/watchlist', 'sil'], ['/library/favorite', 'ekle'], ['/library/favorite', 'sil'],
    ['/library/hidden', 'ekle'], ['/library/sync', undefined], ['/library/hidden', 'sil'], ['/library/sync', undefined],
  ].map(([url, op]) => ['https://worker.invalid', url, op, 'A']));
});

test('bos Worker koleksiyonlari bellegi ve diski temizler, gecmis ve puan semantigi korunur', async (t) => {
  const { load, disk, gir } = ortam(t, async ({ url }) => {
    assert.equal(url.pathname, '/library/sync');
    return { data: bosKutuphane };
  });
  await gir('A');
  const { useLibraryStore } = load('store/useLibraryStore.ts');
  const { kaymakKutuphaneSenkronu } = load('services/library/kaymakSync.ts');
  const { CACHE_KEYS } = load('services/library/utils.ts');
  const { kutuphaneDiskiniOku } = load('services/library/kutuphaneDiski.ts');
  const aileler = ['watchlistShows', 'watchlistMovies', 'favShows', 'favMovies', 'hiddenShowIds', 'hiddenMovieIds'];
  const eski = { show: { ids: { trakt: 7 } } };
  for (const alan of aileler) useLibraryStore.setState({ [alan]: alan.startsWith('hidden') ? [7] : [eski] });
  useLibraryStore.setState({ watchedShows: [eski], userRatingsShows: [eski] });
  assert.equal(await kaymakKutuphaneSenkronu(), true);
  await kutuphaneDiskiniOku(async () => null, null);
  for (const alan of aileler) {
    assert.equal(useLibraryStore.getState()[alan].length, 0, alan);
    assert.equal(disk.get(CACHE_KEYS[alan]), '[]', alan);
  }
  assert.equal(useLibraryStore.getState().watchedShows.length, 1);
  assert.equal(useLibraryStore.getState().userRatingsShows.length, 1);
});
