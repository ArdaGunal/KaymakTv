import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { tsLoader } from '../ts-test-loader.mjs';
import yardimci from '../yardimci.js';

// M525 — oturum bütünlüğü paketi (kullanıcı onayı 2026-10-17: «HEPSİ ŞİMDİ YAPILSIN»).
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const T = yardimci.baslat('OTURUM BUTUNLUGU (M525 a–e)', { kokOneki: 'oturum-' });
const oku = (f) => fs.readFileSync(path.join(root, f), 'utf8');

let cihazToken = 'kaymak_session_v1.A';
const secure = { getItemAsync: async () => cihazToken, setItemAsync: async () => {}, deleteItemAsync: async () => {} };
const load = tsLoader(root, { 'react-native': { Platform: { OS: 'android' } }, 'expo-secure-store': secure });
const O = load('services/auth/oturumDenetimi.ts');

T.H('(a) 401 korumasi — tur, cihazin bugunku oturumuyla mi?');
T.ok('Ayni token → devam', await O.oturumHalaBuMu('kaymak_session_v1.A'));
cihazToken = null; // cikis: SecureStore bosaldi
T.ok('Cikista SecureStore bos → tur DURUR (eskiden token\'siz Trakt istegi = 401)', (await O.oturumHalaBuMu('kaymak_session_v1.A')) === false);
cihazToken = 'trakt-yeni';
T.ok('Hesap gecisinde baska token → tur DURUR', (await O.oturumHalaBuMu('kaymak_session_v1.A')) === false);
const f = oku('services/library/fetchers.ts');
T.ok('syncHiddenLists: oturum belgesiyle ya da degismis oturumla Trakt\'a GITMEZ', /if \(!accessToken \|\| isKaymakSessionToken\(accessToken\) \|\| !\(await oturumHalaBuMu\(accessToken\)\)\) return;/.test(f));
T.ok('fetchFreshData: Google-only karari cagrinin token\'indan', /const kaymakKullanici = isKaymakSessionToken\(accessToken\) \|\| \(await kaymakKullanicisiMi\(\)\);/.test(f) && /if \(accessToken && !\(await oturumHalaBuMu\(accessToken\)\)\) return;/.test(f));

T.H('(b) Worker invalid_token → tam cikis (yalniz KaymakTV oturum belgesi)');
let cikis = 0;
const kapat = O.onHesapGecersiz(() => { cikis++; });
O.hesapGecersizBildir(); O.hesapGecersizBildir(); O.hesapGecersizBildir();
T.ok('Ust uste gelen 401\'ler TEK cikisa iner (cikisin kendi istekleri dongu kurmaz)', cikis === 1);
kapat();
const koru = oku('services/api/workerYanitKoruyucu.ts');
T.ok('Kosul: Worker adresi + 401 + invalid_token + KaymakTV oturum belgesi', /url\.startsWith\(KAYMAK_WORKER_URL\) && !url\.includes\('\/auth\/trakt\/'\)\s*&& status === 401 && kod === 'invalid_token' && isKaymakSessionToken\(oturum\)/.test(koru));
T.ok('Koruyucu istegin hatasini degistirmez', /return Promise\.reject\(hata\);/.test(koru));
let rejectedResponse;
let bearerLogout = 0;
const bearerGuard = tsLoader(root, {
  axios: { default: { interceptors: { response: { use: (_success, fail) => { rejectedResponse = fail; } } } } },
  '../../utils/secureStorage': { getItemAsync: async () => 'kaymak_session_v1.B' },
  './traktClient': { isKaymakSessionToken: (token) => token?.startsWith('kaymak_session_v1.') },
  '../auth/oturumDenetimi': { belgeDegisiyor: () => false, hesapGecersizBildir: () => { bearerLogout++; } },
})('services/api/workerYanitKoruyucu.ts');
bearerGuard.workerYanitKoruyucusunuKur();
const staleSession = (token) => ({
  config: { url: 'https://worker.invalid/bildirim/kutu', headers: { Authorization: `Bearer ${token}` } },
  response: { status: 401, data: { code: 'invalid_token' } },
});
await rejectedResponse(staleSession('kaymak_session_v1.A')).catch(() => {});
T.ok('Eski kutu GET isteginin 401 yaniti yeni hesabi kapatmaz', bearerLogout === 0);
await rejectedResponse(staleSession('kaymak_session_v1.B')).catch(() => {});
T.ok('Guncel Bearer oturumunun invalid_token yaniti cikisi tetikler', bearerLogout === 1);
const auth = oku('context/AuthContext.tsx');
T.ok('AuthContext kuruyor ve dinliyor → removeKeys (D8)', /workerYanitKoruyucusunuKur\(\);/.test(auth) && /onHesapGecersiz\(\(\) => \{[\s\S]*?removeKeysRef\.current\(\)/.test(auth) && /removeKeysRef\.current = removeKeys;/.test(auth));

T.H('(c) Bayat «ben» kimligi');
let disk = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
let yazilan = null;
// userBlocks Supabase'e bagli — davranis sahte userBlocks ile denetlenir.
const B = tsLoader(root, { '../../features/feed/services/userBlocks': {
  getMySupabaseUserId: async () => disk,
  setMySupabaseUserId: async (id) => { yazilan = id; disk = id; },
} })('services/auth/benKimligi.ts');
let sifirlama = 0;
B.onKimlikDegisti(() => { sifirlama++; });
T.ok('Ayni id → hicbir sey', (await B.benKimliginiDogrula('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa')) === false && sifirlama === 0);
T.ok('🔴 Sunucu BASKA id → disk duzelir + kimlik onbellekleri sifirlanir', (await B.benKimliginiDogrula('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb')) === true && yazilan === 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb' && sifirlama === 1);
T.ok('Kapida dogrulanan kimlik kullaniliyor', /await benKimliginiDogrula\(p\.userId\);/.test(oku('hooks/useAdOnayKapisi.ts')));
const kimlik = oku('services/auth/benKimligi.ts');
T.ok('Hesap kimliği değişince oturum kuşağı ve profil deposu yenilenir', /oturumKusaginiIlerlet\(\)[\s\S]*?setMySupabaseUserId\(sunucuId\)/.test(kimlik) && /onOturumKusagiDegisti\(\(\) => useBenimProfilimStore\.getState\(\)\.sifirla\(\)\)/.test(oku('store/benimProfilimStore.ts')));
T.ok('Hesap kimliği değişince takip deposu ve diski sıfırlanır', /onOturumKusagiDegisti\(\(\) => useFollowStore\.getState\(\)\.reset\(\)\)/.test(oku('store/followStore.ts')) && /AsyncStorage\.removeItem\(STORAGE_KEY\)/.test(oku('store/followStore.ts')));
T.ok('Engel ve kimlik önbellekleri aynı kuşakta sıfırlanır', /onOturumKusagiDegisti\(\(\) => \{\s*invalidateMySupabaseUserId\(\);\s*invalidateBlockedUserIds\(\);/.test(oku('features/feed/services/userBlocks.ts')) && /onOturumKusagiDegisti\(clearMyTraktSlug\)/.test(oku('services/api/myIdentity.ts')));
T.ok('Süresi dolan oturum tam çıkış yoluna gider', /onSessionExpired\(\(\) => \{ void removeKeysRef\.current\(\)/.test(auth));

T.H('(d) Baglama / Hesap Sec oncesi bekleyen is uyarisi');
T.ok('Trakt baglama baslamadan sorulur', /if \(!\(await bekleyenIsOnayi\(\)\)\) return;\s*await traktBaglamaNiyetiYaz\(\);/.test(oku('hooks/useGirisYontemleri.ts')));
const hs = oku('hooks/useHesapSec.ts');
T.ok('Hesap Sec: sunucu cagrisindan ONCE sorulur', hs.indexOf('if (!(await bekleyenIsOnayi())) return;') > -1 && hs.indexOf('if (!(await bekleyenIsOnayi())) return;') < hs.indexOf('await hesapSec('));
T.ok('Onay kancasi bekleyen is yoksa sormaz', /if \(n === 0\) return true;/.test(oku('hooks/useBekleyenIsOnayi.ts')));

T.H('(e) Trakt\'li hesap kutusunda yerel Google oturumu kapanir');
T.ok('Iki dalda da googleOturumunuKapat + «Baska bir hesapla dene» (M536) de kapatir', (oku('hooks/useGoogleHesapGiris.ts').match(/void googleOturumunuKapat\(\);/g) || []).length === 3);

T.H('Ceviri');
for (const dil of ['tr', 'en']) {
  const s = JSON.parse(oku(`locales/${dil}/settings.json`));
  T.ok(`${dil}: hesapDegisimBekleyenMetin {{n}} + yineDeDevam`, /\{\{n\}\}/.test(s.hesapDegisimBekleyenMetin || '') && !!s.yineDeDevam);
}

const require = createRequire(import.meta.url);
const uuidA = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const uuidB = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const hedef = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const firsat = () => new Promise((resolve) => setImmediate(resolve));

async function davranis(ad, sinama) {
  const kapat = [];
  try {
    await sinama({ after: (is) => kapat.push(is) });
    T.ok(ad, true);
  } finally {
    for (const is of kapat) is();
  }
}

T.H("2b3 · Gerçek istemci modülleri");

function tarayici(t) {
  // Üretimdeki web AsyncStorage ve secureStorage aynı tarayıcı deposunu kullanır.
  // Bu koşuda depolama için Node'un SQLite motoru, ağ için yerel yanıtlar kullanılır.
  const db = new DatabaseSync(':memory:');
  db.exec('CREATE TABLE storage (k TEXT PRIMARY KEY, v TEXT)');
  const storage = {
    getItem: (k) => db.prepare('SELECT v FROM storage WHERE k = ?').get(k)?.v ?? null,
    setItem: (k, v) => db.prepare('INSERT OR REPLACE INTO storage VALUES (?, ?)').run(k, v),
    removeItem: (k) => db.prepare('DELETE FROM storage WHERE k = ?').run(k),
    key: (i) => db.prepare('SELECT k FROM storage ORDER BY rowid LIMIT 1 OFFSET ?').get(i)?.k ?? null,
    get length() { return db.prepare('SELECT count(*) AS n FROM storage').get().n; },
  };
  const eskiWindow = globalThis.window;
  globalThis.window = { localStorage: storage, navigator: { language: "tr-TR" } };
  t.after(() => { globalThis.window = eskiWindow; db.close(); });
  const ag = {
    axios: async (config) => { throw new Error('Beklenmeyen istek ' + config.url); },
    fetch: async (url) => { throw new Error('Beklenmeyen fetch ' + url); },
  };
  const axios = require('axios').create({
    adapter: async (config) => {
      const sonuc = await ag.axios(config);
      const yanit = { config, status: sonuc.status ?? 200, headers: sonuc.headers ?? {}, data: sonuc.data };
      if (yanit.status >= 400) throw new (require('axios').AxiosError)('HTTP ' + yanit.status, undefined, config, undefined, yanit);
      return yanit;
    },
  });
  const asyncStorage = require('@react-native-async-storage/async-storage/lib/commonjs/AsyncStorage');
  const load = tsLoader(root, {
    axios: { default: axios },
    '@react-native-async-storage/async-storage': asyncStorage,
    '@supabase/supabase-js': require('@supabase/supabase-js'),
    zustand: require('zustand'),
    'react-native': { Platform: { OS: 'web' } },
    'expo-secure-store': {},
    'react-native-url-polyfill/auto': {},
    'expo-localization': { getLocales: () => [{ languageTag: 'tr-TR' }] },
    i18next: { default: require('i18next').createInstance() },
    'react-i18next': require('react-i18next'),
  }, {
    localStorage: storage, window: globalThis.window, performance, AbortController, Request, Response, Headers, URL,
    fetch: (...args) => ag.fetch(...args),
    process: { env: {
      EXPO_PUBLIC_KAYMAK_WORKER_URL: 'https://worker.invalid',
      EXPO_PUBLIC_SUPABASE_URL: 'https://db.invalid',
      EXPO_PUBLIC_SUPABASE_ANON_KEY: 'public-test-id',
    } },
  });
  return { load, storage, ag };
}

await davranis('soğuk açılışta misafir işareti eski erişim anahtarını bastırır', async (t) => {
  const { load, storage, ag } = tarayici(t);
  const anahtar = load('services/auth/oturumAnahtarlari.ts');
  const kimlik = load('features/feed/services/supabaseKimlik.ts');
  storage.setItem('traktAccessToken', 'A');
  storage.setItem('traktGuestMode', 'true');
  kimlik.supabaseKimlikKaynaginiAyarla('A');
  let belgeIstegi = 0;
  ag.fetch = async () => { belgeIstegi++; return Response.json({ success: true, token: 'JWT-A', expiresAt: Date.now() / 1000 + 900 }); };
  const acilis = await anahtar.diskOturumunuOku();
  assert.equal(acilis.misafir, true);
  assert.equal(acilis.token, null);
  assert.equal(await kimlik.supabaseErisimTokeni(), null);
  assert.equal(belgeIstegi, 0);
  await anahtar.misafirAnahtarlariniYaz();
  assert.equal(storage.getItem('traktAccessToken'), null);
  await anahtar.uyeAnahtarlariniYaz('B', 'kasa-B');
  assert.equal(storage.getItem('traktGuestMode'), null);
  assert.equal((await anahtar.diskOturumunuOku()).token, 'B');
});

await davranis('A süresi dolar → B açılır: kütüphane, takip ve iki kuyruk senkron sıfırlanır', async (t) => {
  const { load, storage, ag } = tarayici(t);
  const anahtar = load('services/auth/oturumAnahtarlari.ts');
  const epoch = load('services/auth/sessionEpoch.ts');
  const trakt = load('services/api/traktClient.ts');
  const kimlik = load('features/feed/services/userBlocks.ts');
  const { useLibraryStore } = load('store/useLibraryStore.ts');
  const { CACHE_KEYS, safeStorageSet, safeMultiGet } = load('services/library/utils.ts');
  const { useFollowStore } = load('store/followStore.ts');
  const izleme = load('services/library/outbox/runtime.ts');
  const gizleme = load('services/library/hiddenOutbox/runtime.ts');
  const { useWatchedOutboxStore } = load('store/watchedOutboxStore.ts');
  const { useHiddenOutboxStore } = load('store/hiddenOutboxStore.ts');
  const bekleyenGizleme = Promise.withResolvers();
  const red = Promise.withResolvers();
  const gecikmis = Promise.withResolvers();
  ag.axios = (config) => {
    const yol = new URL(config.url).pathname;
    if (yol === '/library/hidden') return bekleyenGizleme.promise;
    if (yol === '/auth/trakt/token') { gecikmis.resolve(); return red.promise; }
    throw new Error('Beklenmeyen yol ' + yol);
  };
  await anahtar.uyeAnahtarlariniYaz('A', 'kasa-A');
  await kimlik.setMySupabaseUserId(uuidA);
  await izleme.startWatchedOutbox('A');
  await gizleme.startHiddenOutbox('A');
  useLibraryStore.getState().setFavShows([{ show: { ids: { trakt: 101 } } }]);
  await safeStorageSet(CACHE_KEYS.favShows, JSON.stringify(useLibraryStore.getState().favShows));
  useFollowStore.getState().setOptimisticState(hedef, 'following');
  await izleme.queueWatched({ mediaType: 'movie', mediaId: 101, watchedAt: new Date().toISOString(), parts: [{}] });
  await gizleme.queueHidden({ mediaId: 101, mediaType: 'show', hidden: true });
  assert.equal(useWatchedOutboxStore.getState().pendingCount, 1);
  assert.equal(useHiddenOutboxStore.getState().pendingCount, 1);
  assert.equal(useFollowStore.getState().connectionStates[hedef], 'following');
  let temizlenen;
  let cikis;
  const temizligiBeklet = Promise.withResolvers();
  trakt.onSessionExpired(() => {
    anahtar.oturumGecisiniBaslat();
    temizlenen = {
      library: useLibraryStore.getState().favShows.length,
      takip: Object.keys(useFollowStore.getState().connectionStates).length,
      izleme: useWatchedOutboxStore.getState().pendingCount,
      gizleme: useHiddenOutboxStore.getState().pendingCount,
    };
    cikis = epoch.oturumDiskIsi(async () => {
      await temizligiBeklet.promise;
      await anahtar.oturumAnahtarlariniKapat();
    });
  });
  const sonaErdi = assert.rejects(trakt.refreshAccessToken(), /sona erdi/);
  await gecikmis.promise;
  red.resolve({ status: 401, data: { code: 'invalid_token' } });
  await sonaErdi;
  assert.deepEqual(temizlenen, { library: 0, takip: 0, izleme: 0, gizleme: 0 });
  const oncekiKusak = epoch.oturumKusagi();
  anahtar.oturumGecisiniBaslat();
  const giris = epoch.oturumDiskIsi(() => anahtar.uyeAnahtarlariniYaz('B', null));
  assert.ok(epoch.oturumKusagi() > oncekiKusak);
  temizligiBeklet.resolve();
  bekleyenGizleme.resolve({ status: 503, data: {} });
  await Promise.all([cikis, giris]);
  assert.equal(storage.getItem('traktAccessToken'), 'B');
  assert.equal((await safeMultiGet([CACHE_KEYS.favShows]))[CACHE_KEYS.favShows], null);
  assert.equal(storage.getItem('kaymak-follow-storage-v2'), null);
  await kimlik.setMySupabaseUserId(uuidB);
  await izleme.startWatchedOutbox('B');
  await gizleme.startHiddenOutbox('B');
  assert.equal(useWatchedOutboxStore.getState().pendingCount, 0);
  assert.equal(useHiddenOutboxStore.getState().pendingCount, 0);
  assert.deepEqual(Array.from(useLibraryStore.getState().favShows), []);
});

await davranis('A mutasyonları hata ile döndüğünde B kütüphanesi ve takibi geri alınmaz', async (t) => {
  const { load, ag } = tarayici(t);
  const anahtar = load('services/auth/oturumAnahtarlari.ts');
  const { useLibraryStore } = load('store/useLibraryStore.ts');
  const { useFollowStore, takipDurumunuDegistir } = load('store/followStore.ts');
  const { toggleWatchlistStatus } = load('services/library/mutations/collections.ts');
  const library = Promise.withResolvers();
  const social = Promise.withResolvers();
  const agda = Promise.withResolvers();
  let cagrilar = 0;
  ag.axios = (config) => {
    if (++cagrilar === 2) agda.resolve();
    return config.url.endsWith('/social/follow') ? social.promise : library.promise;
  };
  await anahtar.uyeAnahtarlariniYaz('kaymak_session_v1.A', null);
  useLibraryStore.getState().setWatchlistShows([{ show: { ids: { trakt: 101 } } }]);
  const is1 = assert.rejects(toggleWatchlistStatus(101, 'show', true, null), /Oturum/);
  const is2 = takipDurumunuDegistir(hedef, true);
  await agda.promise;
  anahtar.oturumGecisiniBaslat();
  await anahtar.uyeAnahtarlariniYaz('kaymak_session_v1.B', null);
  useLibraryStore.getState().setWatchlistShows([{ show: { ids: { trakt: 202 } } }]);
  useFollowStore.getState().setOptimisticState(hedef, 'pending');
  library.resolve({ status: 409, data: { code: 'katalogda_yok' } });
  social.resolve({ status: 400, data: {} });
  await is1;
  assert.equal(await is2, null);
  assert.equal(useLibraryStore.getState().watchlistShows[0].show.ids.trakt, 202);
  assert.equal(useFollowStore.getState().connectionStates[hedef], 'pending');
  await firsat();
});

await davranis('JWT yokken yorum/engel PostgREST isteği çıkmaz, boş engel sonucu önbelleklenmez', async (t) => {
  const { load, ag } = tarayici(t);
  const kimlik = load('features/feed/services/supabaseKimlik.ts');
  const engel = load('features/feed/services/userBlocks.ts');
  const { fetchComments } = load('features/feed/services/feedSocial.ts');
  const yollar = [];
  let red = true;
  ag.fetch = async (input, init) => {
    const yol = new URL(typeof input === 'string' ? input : input.url).pathname;
    yollar.push(yol);
    if (yol === '/auth/supabase-token') {
      return red
        ? Response.json({ code: 'invalid_token' }, { status: 401 })
        : Response.json({ success: true, token: 'JWT-B', expiresAt: Math.floor(Date.now() / 1000) + 900 });
    }
    const yetki = new Headers(init?.headers).get('authorization');
    assert.equal(yetki, 'Bearer JWT-B');
    if (yol.endsWith('/comments')) return Response.json([]);
    if (yol.endsWith('/user_blocks')) return Response.json([{ blocker_id: hedef, blocked_id: hedef }]);
    throw new Error('Beklenmeyen PostgREST isteği ' + yol);
  };
  await engel.setMySupabaseUserId(uuidB);
  kimlik.supabaseKimlikKaynaginiAyarla('B');
  await assert.rejects(fetchComments(uuidA), /üye belgesi/);
  await assert.rejects(engel.getBlockedUserIds(), /üye belgesi/);
  await assert.rejects(engel.amIBlocking(uuidB, hedef), /üye belgesi/);
  assert.ok(yollar.every((yol) => yol === '/auth/supabase-token'));
  red = false;
  kimlik.supabaseKimliginiTemizle(); // Belgenin tekrar alınabildiği ilk an.
  assert.ok((await engel.getBlockedUserIds()).has(hedef));
  assert.equal((await fetchComments(uuidA)).length, 0);
  assert.ok(yollar.some((yol) => yol.endsWith('/user_blocks')));
  assert.ok(yollar.some((yol) => yol.endsWith('/comments')));
});

await davranis('takip hidrasyonu eski disk yanıtını atar, değişen kimlik engel önbelleğini sıfırlar', async (t) => {
  const { load, storage, ag } = tarayici(t);
  const anahtar = load('services/auth/oturumAnahtarlari.ts');
  const kimlik = load('features/feed/services/userBlocks.ts');
  const { benKimliginiDogrula } = load('services/auth/benKimligi.ts');
  const { useFollowStore } = load('store/followStore.ts');
  const { supabaseKimlikKaynaginiAyarla } = load('features/feed/services/supabaseKimlik.ts');
  let hesap = uuidA;
  ag.fetch = async (input) => {
    const yol = new URL(typeof input === 'string' ? input : input.url).pathname;
    if (yol === '/auth/supabase-token') return Response.json({ success: true, token: 'JWT', expiresAt: Math.floor(Date.now() / 1000) + 900 });
    assert.ok(yol.endsWith('/user_blocks'));
    return Response.json(hesap === uuidA ? [{ blocked_id: hedef, blocker_id: hedef }] : []);
  };
  await kimlik.setMySupabaseUserId(uuidA);
  supabaseKimlikKaynaginiAyarla('A');
  assert.ok((await kimlik.getBlockedUserIds()).has(hedef));
  storage.setItem('kaymak-follow-storage-v2', JSON.stringify({ fetchedAt: Date.now(), connectionStates: { [hedef]: 'following' } }));
  const hidrasyon = useFollowStore.getState().fetchFollowGraph();
  await Promise.resolve(); // Disk okuması A anlık görüntüsünü aldı.
  anahtar.oturumGecisiniBaslat();
  await hidrasyon;
  assert.equal(useFollowStore.getState().connectionStates[hedef], undefined);

  await kimlik.setMySupabaseUserId(uuidA);
  supabaseKimlikKaynaginiAyarla('A');
  assert.ok((await kimlik.getBlockedUserIds()).has(hedef));
  useFollowStore.getState().setOptimisticState(hedef, 'following');
  hesap = uuidB;
  assert.equal(await benKimliginiDogrula(uuidB), true);
  assert.equal(await kimlik.getMySupabaseUserId(), uuidB);
  assert.equal(useFollowStore.getState().connectionStates[hedef], undefined);
  assert.equal(storage.getItem('kaymak-follow-storage-v2'), null);
  assert.equal((await kimlik.getBlockedUserIds()).size, 0);
});


await davranis('429 ve 503 beklerken banner yeniden denemeyi hemen başlatır', async (t) => {
  const { load, ag } = tarayici(t);
  const kimlik = load('features/feed/services/userBlocks.ts');
  const { useWatchedOutboxStore } = load('store/watchedOutboxStore.ts');
  const izleme = load('services/library/outbox/runtime.ts');
  const damgalar = [];
  const durumlar = [429, 503, 200];
  ag.axios = async (config) => {
    if (config.url.endsWith('/library/sync')) return { data: { success: true } };
    assert.ok(config.url.endsWith('/library/watched'));
    const body = JSON.parse(config.data);
    damgalar.push([body.watchedAt, body.niyet]);
    const status = durumlar.shift();
    return { status, data: { success: status === 200, yazilan: 1 }, headers: { 'retry-after': '120' } };
  };
  await kimlik.setMySupabaseUserId(uuidA);
  await izleme.startWatchedOutbox('kaymak_session_v1.A');
  await izleme.queueWatched({ mediaType: 'movie', mediaId: 101, watchedAt: '2026-12-04T08:00:00Z', parts: [{}] });
  izleme.resumeWatchedOutbox(); await firsat();
  assert.equal(useWatchedOutboxStore.getState().durum, 429);
  izleme.resumeWatchedOutbox(); await firsat();
  assert.equal(damgalar.length, 1);
  await izleme.retryWatchedOutbox(); await firsat();
  assert.equal(useWatchedOutboxStore.getState().durum, 503);
  assert.equal(useWatchedOutboxStore.getState().pendingCount, 1);
  await izleme.retryWatchedOutbox(); await firsat();
  assert.equal(useWatchedOutboxStore.getState().pendingCount, 0);
  assert.deepEqual(damgalar, Array.from({ length: 3 }, () => ['2026-12-04T08:00:00Z', 'tekil']));
});

T.bitir();
