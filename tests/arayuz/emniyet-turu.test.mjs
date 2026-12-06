import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { tsLoader } from '../ts-test-loader.mjs';
import yardimci from '../yardimci.js';

// M725 — Trakt emniyet turu (Kaymak senkronu düştüğünde) ilerleme tazelemesini yeniden çağırır ve kilidi
// iş bitince bırakır. 7ee5c59'da `fetchers.ts` bölünürken `traktIlerlemeTazele` çağrısı düşmüştü: dizi
// ilerlemesi bayat kalıyor, kilit yalnız 5 dk zaman aşımıyla açılıyordu (Baş Denetçi 4 denetimi, Codex bulgusu).
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const T = yardimci.baslat('TRAKT EMNIYET TURU (M725 ilerleme + kilit)', { kokOneki: 'emniyet-' });

const ertele = () => { let coz, red; const p = new Promise((a, b) => { coz = a; red = b; }); return { p, coz, red }; };
const tikla = () => new Promise((r) => setTimeout(r, 0));

const izlemeListesi = [{ show: { ids: { trakt: 7 } } }];
const izlenenler = [{ show: { ids: { trakt: 5 }, status: 'returning series' }, last_watched_at: '2026-12-01T00:00:00.000Z' }];
const gunluk = [];
const cagrilar = [];
let siradaki = null;
let takvimSozu = null;

const utils = new Proxy({
  CACHE_KEYS: new Proxy({}, { get: (_, k) => `@trakt_lib_${String(k)}` }),
  readChunkedRecord: async () => ({}),
  safeMultiGet: async () => ({}),
  safeStorageMultiSet: async () => {},
}, { get: (o, k) => (k in o ? o[k] : () => {}) });

// Yükleyici `setTimeout`'u yükleme anında bağlar: sarmalayıcı önce kurulur, yalnız `yakala` açıkken 5 dk
// zaman aşımlarını elle tetiklenmek üzere tutar; diğer her şey gerçek zamanlayıcıya gider.
const gercekST = globalThis.setTimeout;
const gercekCT = globalThis.clearTimeout;
const zamanAsimlari = [];
let yakala = false;
globalThis.setTimeout = (fn, ms, ...a) => (yakala && ms === 5 * 60 * 1000
  ? (zamanAsimlari.push(fn), { sahte: true }) : gercekST(fn, ms, ...a));
globalThis.clearTimeout = (id) => { if (!id?.sahte) gercekCT(id); };

const load = tsLoader(root, {
  '../../store/useLibraryStore': { useLibraryStore: { getState: () => ({
    watchlistShows: izlemeListesi, watchedShows: [], watchedMovies: [], calendarShows: [], calendarMovies: [],
  }) } },
  '../api/library': { fetchTakvim: () => (takvimSozu ? takvimSozu.p : Promise.resolve({ diziler: [], filmler: [] })) },
  '../traktApi': { getWatchedShows: async () => izlenenler, getWatchedMovies: async () => [] },
  './utils': utils,
  '../../utils/cacheTTL': { CACHE_TTL: { SYNC_INTERVAL: 600000 } },
  '../../utils/errorLog': { logError: (yer) => { gunluk.push(yer); } },
  '../api/requestQueue': { requestQueue: { enqueue: (is) => is() } },
  './traktIlerlemeTazele': { traktIlerlemeTazele: (girdi) => { cagrilar.push(girdi); return siradaki.p; } },
});
const O = load('services/auth/sessionEpoch.ts');
const M = load('services/library/traktEmniyetTuru.ts');
const ref = { current: 0 };

async function tur() {
  await M.traktEmniyetTuru(true, ref);
  await tikla();
}

T.H('Ilerleme tazelemesi cagrilir');
siradaki = ertele();
await tur();
T.ok('traktIlerlemeTazele bir kez cagrildi', cagrilar.length === 1, String(cagrilar.length));
const girdi = cagrilar[0] ?? {};
T.ok('Degisen dizi ilerleme kumesinde', girdi.showIds instanceof Set && girdi.showIds.has(5));
T.ok('Izleme listesindeki onbelleksiz dizi de kumede', girdi.showIds?.has(7));
T.ok('Izleme listesi Kaymak magazasindan (Trakt cift okuma yok, K-58/2)', girdi.wlistShows === izlemeListesi);
T.ok('TTL damgasi ayni referansa yazilir', girdi.lastFetchTimeRef === ref);
T.ok('Oturum korumasi gecirilir', typeof girdi.guncel === 'function' && girdi.guncel() === true);

T.H('Kilit is bitene kadar tutulur, basarida birakilir');
await tur();
T.ok('Is surerken ikinci tur atlanir', cagrilar.length === 1, String(cagrilar.length));
const ilk = siradaki;
siradaki = ertele();
ilk.coz();
await tikla();
await tur();
T.ok('Basaridan sonra kilit acik: yeni tur basladi', cagrilar.length === 2, String(cagrilar.length));

T.H('Hata kilidi birakir ve gunluge yazar');
const ikinci = siradaki;
siradaki = ertele();
ikinci.red(new Error('ag'));
await tikla(); await tikla();
T.ok('Hata gunluge yazildi', gunluk.includes('traktIlerlemeTazele'), gunluk.join(','));
await tur();
T.ok('Hatadan sonra kilit acik', cagrilar.length === 3, String(cagrilar.length));

T.H('Eski oturumun bitisi yeni oturumun kilidine dokunmaz');
const eski = siradaki;
O.oturumKusaginiIlerlet();
M.releaseFetchLock(); // cikis temizligi (`resetFetchState`) kusak degisince kilidi acar
siradaki = ertele();
await tur();
T.ok('Yeni oturumun turu basladi', cagrilar.length === 4, String(cagrilar.length));
eski.coz();
await tikla();
await tur();
T.ok('Eski is bitince yeni kilit acilmadi', cagrilar.length === 4, String(cagrilar.length));
const yeni = siradaki;
siradaki = ertele();
yeni.coz();
await tikla();
await tur();
T.ok('Yeni is bitince kilit acildi', cagrilar.length === 5, String(cagrilar.length));
siradaki.coz();
await tikla();

T.H('Zaman asimindan sonra baslayan turun kilidini eski turun gec bitisi acmaz');
yakala = true;
try {
  const turA = ertele();
  siradaki = turA;
  await tur();
  T.ok('A turu basladi', cagrilar.length === 6, String(cagrilar.length));
  zamanAsimlari[0](); // 5 dk doldu: kilit acilir
  const turB = ertele();
  siradaki = turB;
  await tur();
  T.ok('Zaman asimi kilidi acti: B turu basladi', cagrilar.length === 7, String(cagrilar.length));
  turA.coz();
  await tikla();
  siradaki = ertele();
  await tur();
  T.ok('A nin gec bitisi B nin kilidini acmadi', cagrilar.length === 7, String(cagrilar.length));
  zamanAsimlari[0]();
  await tur();
  T.ok('A nin eski zaman asimi da B nin kilidini acmaz', cagrilar.length === 7, String(cagrilar.length));
  turB.coz();
  await tikla();
  await tur();
  T.ok('B bitince kilit acildi', cagrilar.length === 8, String(cagrilar.length));
  siradaki.coz();
  await tikla();
} finally {
  yakala = false;
  globalThis.setTimeout = gercekST;
  globalThis.clearTimeout = gercekCT;
}

T.H('Zaman asimindan sonra eski turun dis hata yolu yeni turun kilidini acmaz');
yakala = true;
try {
  const n0 = cagrilar.length;
  const zi = zamanAsimlari.length;
  const takvimA = ertele();
  takvimSozu = takvimA;
  const turA = M.traktEmniyetTuru(true, ref); // A takvim okumasında bekler
  await tikla();
  T.ok('A turu kilidi aldi (zaman asimi kuruldu)', zamanAsimlari.length === zi + 1, String(zamanAsimlari.length - zi));
  zamanAsimlari[zi](); // 5 dk doldu
  takvimSozu = null;
  const turB = ertele();
  siradaki = turB;
  await tur();
  T.ok('Zaman asimindan sonra B turu basladi', cagrilar.length === n0 + 1, String(cagrilar.length - n0));
  takvimA.red(new Error('takvim'));
  await turA;
  await tikla();
  T.ok('A nin hatasi gunluge yazildi', gunluk.includes('fetchFreshData'), gunluk.join(','));
  siradaki = ertele();
  await tur();
  T.ok('A nin dis hata yolu B nin kilidini acmadi', cagrilar.length === n0 + 1, String(cagrilar.length - n0));
  turB.coz();
  await tikla();
  await tur();
  T.ok('B bitince kilit acildi', cagrilar.length === n0 + 2, String(cagrilar.length - n0));
  siradaki.coz();
  await tikla();
} finally {
  yakala = false;
  takvimSozu = null;
}

T.bitir();
