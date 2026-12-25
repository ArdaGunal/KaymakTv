import { createRequire } from 'node:module';
import { tsLoader } from '../ts-test-loader.mjs';
import { bekleyenYanit, bosalt, miniReact, sahteZaman } from '../mini-react.mjs';
import yardimci from '../yardimci.js';

const T = yardimci.baslat('EKRAN KILIT DETAY');
const sessiz = { ...console, error() {}, warn() {} };
const saat = sahteZaman();
const globals = { setTimeout: saat.setTimeout, clearTimeout: saat.clearTimeout, console: sessiz };
const R = miniReact();
const disk = new Map();
const istekler = [];
const istek = (ad) => (...args) => {
  const yanit = bekleyenYanit();
  istekler.push({ ad, args, ...yanit });
  return yanit.soz;
};
const yukle = tsLoader(T.PROJE_KOKU, {
  react: R,
  'react-i18next': { useTranslation: () => ({ i18n: { language: 'tr' } }) },
  '../locales/index': { default: { language: 'tr' } },
  '../utils/cacheManager': {
    cacheManager: {
      get: async (key) => disk.get(key),
      set: async (key, veri) => disk.set(key, veri),
    },
  },
  '../services/traktApi': {
    getShowSummary: istek('ozet'), getShowSeasons: istek('sezon'), getRelatedShows: istek('benzer'),
    getMovieSummary: istek('film'), getRelatedMovies: istek('film-benzer'), getEpisodeDetail: istek('bolum'),
  },
  '../services/tmdbApi': {
    getTmdbCastStrict: istek('kadro'), getEpisodeStill: istek('gorsel'),
    getMovieBackdrop: async () => null, getMoviePoster: async () => null,
  },
  '@react-native-async-storage/async-storage': {
    default: { multiRemove: async (keys) => keys.forEach((key) => disk.delete(key)) },
  },
  './useFragman': { useFragman: () => null },
}, globals);
const son = (ad) => istekler.findLast((i) => i.ad === ad);
const say = (ad) => istekler.filter((i) => i.ad === ad).length;
const { useShowDetail } = yukle('hooks/useShowDetail.ts');
const { useMovieDetail } = yukle('hooks/useMovieDetail.ts');
const { useEpisodeDetail } = yukle('hooks/useEpisodeDetail.ts');
const { detayAnahtari } = yukle('utils/icerikOnbellekAnahtari.ts');
const dizi10 = detayAnahtari('show', 10, 'tr');

T.H('Dizi: ozet, eksik onbellek, tekrar deneme ve rota');
let id = 10;
let ekran = R.baglan(() => useShowDetail(id, '100', null));
await bosalt();
son('ozet').coz({ title: 'Ilk', ids: { tmdb: 100 } });
await bosalt();
T.ok('Uc parca yanit vermeden ozet ekrani acilir', !ekran().isLoading &&
  ekran().mediaData.summary.title === 'Ilk' && Object.values(ekran().parcalar).every((p) => p === 'yukleniyor'));
son('benzer').coz([]);
son('kadro').coz([{ person: { name: 'A' } }]);
son('sezon').reddet(new Error('gecici'));
await bosalt();
const ilkKayit = disk.get(dizi10);
T.ok('Dusen sezon alani yok, gecerli bos benzer kayitli', !('seasons' in ilkKayit) &&
  ilkKayit.related.length === 0 && ilkKayit.cast.length === 1 && ekran().parcalar.sezonlar === 'dustu');
R.ayir();
ekran = R.baglan(() => useShowDetail(id, '100', null));
await bosalt();
T.ok('Onbellekten acilista yalniz eksik sezon istenir', !ekran().isLoading &&
  say('ozet') === 1 && say('kadro') === 1 && say('benzer') === 1 && say('sezon') === 2);
son('sezon').coz([]);
await bosalt();
T.ok('Gercekten bos sezon diske yazilir', disk.get(dizi10).seasons.length === 0 &&
  ekran().parcalar.sezonlar === 'tamam');
for (const [ad, istekAdi] of [['sezonlar', 'sezon'], ['kadro', 'kadro'], ['benzerler', 'benzer']]) {
  const tekrar = ekran().parcayiYenile(ad);
  son(istekAdi).reddet(new Error('gecici'));
  await tekrar;
  T.ok(ad + ' dusunce sayfa hataya dusmez, ozet ekranda kalir', ekran().parcalar[ad] === 'dustu' && !ekran().hasError
    && !ekran().isCircuitBreakerError && !ekran().isLoading && ekran().mediaData.summary?.title === 'Ilk');
}
const sezonSayisi = say('sezon');
const yenile = ekran().parcayiYenile('sezonlar');
const eski = son('sezon');
T.ok('Parca yenilemesi yalniz sezonu ceker', say('sezon') === sezonSayisi + 1 && say('ozet') === 1 && say('benzer') === 2);
id = 11;
R.ciz();
T.ok('Yeni dizi eski ozeti ve kadroyu gostermez', ekran().isLoading &&
  !ekran().mediaData.summary && ekran().mediaData.cast.length === 0);
await bosalt();
eski.coz([{ number: 99, episodes: [{ number: 1 }] }]);
await yenile;
son('ozet').coz({ title: 'Ikinci' });
await bosalt();
T.ok('Eski yenileme sonucu yeni ekrana veya diske yazilmaz', ekran().mediaData.summary.title === 'Ikinci' &&
  ekran().computedSeasons.length === 0 && !disk.get(dizi10).seasons);
R.ayir();
saat.ilerle();
await bosalt();

T.H('Film ozeti ve kesin ust sinir');
ekran = R.baglan(() => useMovieDetail(20, '200'));
await bosalt();
son('film').coz({ title: 'Film' });
await bosalt();
T.ok('Film kadro ve benzerleri beklemez', !ekran().isLoading &&
  ekran().mediaData.summary.title === 'Film' && Object.values(ekran().parcalar).every((p) => p === 'yukleniyor'));
R.ayir();
ekran = R.baglan(() => useMovieDetail(21, '210'));
await bosalt();
saat.ilerle();
await bosalt();
T.ok('Askida kalan ozet hata ekranina duser, kayit yazilmaz', ekran().hasError && !ekran().isLoading &&
  !disk.has(detayAnahtari('movie', 21, 'tr')));
R.ayir();

T.H('Bolum: detay, gorsel ve rota');
disk.set(dizi10, { summary: { ids: { tmdb: 100 }, images: { backdrop: 'yedek' } } });
let bolum = '1';
ekran = R.baglan(() => useEpisodeDetail('10', undefined, '1', bolum));
await bosalt();
son('bolum').coz({ title: 'Bolum 1' });
await bosalt();
T.ok('Bolum bekleyen gorselden bagimsiz acilir, eksik kadro sorun olmaz', !ekran().isLoading &&
  ekran().mediaData.showTmdbId === 100 && ekran().mediaData.cast.length === 0 && !ekran().mediaData.stillUrl);
const eskiGorsel = son('gorsel');
bolum = '2';
R.ciz();
await bosalt();
son('bolum').coz({ title: 'Bolum 2' });
eskiGorsel.coz('eski');
await bosalt();
T.ok('Eski bolumun gorseli gorunmez', ekran().mediaData.detail.title === 'Bolum 2' && !ekran().mediaData.stillUrl);
son('gorsel').coz(null);
await bosalt();
T.ok('Gorsel yoksa arka plan kullanilir', ekran().mediaData.stillUrl === 'yedek');
bolum = '3';
R.ciz();
await bosalt();
const eskiDetay = son('bolum');
bolum = '4';
R.ciz();
await bosalt();
eskiDetay.coz({ title: 'Bolum 3' });
await bosalt();
T.ok('Eski bolumun gec verisi yeni bolume yazilmaz', ekran().isLoading && !ekran().mediaData.detail);
R.ayir();

T.H('Katalog birlesik sure');
let simdi = 100_000;
const katalogSaati = sahteZaman();
let gecitConfig, eskiConfig;
const { fetchCatalogOrFallback } = tsLoader(T.PROJE_KOKU, {
  axios: { default: { get: (_url, config) => { gecitConfig = config; return bekleyenYanit().soz; } } },
  '../../utils/errorLog': { logWarning() {} },
}, {
  process: { env: { EXPO_PUBLIC_TRAKT_CATALOG_VIA_PI: '1' } }, Date: { now: () => simdi },
  setTimeout: katalogSaati.setTimeout, clearTimeout: katalogSaati.clearTimeout,
})('services/api/traktCatalogClient.ts');
const katalog = fetchCatalogOrFallback('test', '/shows/1', {}, (config) => {
  eskiConfig = config;
  return bekleyenYanit().soz;
}, {}, 12_000).catch((e) => e);
T.ok('Gecit payi 8 saniye', gecitConfig.timeout === 8000 && katalogSaati.sureler()[0] === 8000);
simdi += 8000;
katalogSaati.ilerle();
await bosalt();
T.ok('Eski yolun kalan payi 4 saniye', eskiConfig.timeout === 4000 &&
  eskiConfig.sonTarih === 112_000 && katalogSaati.sureler()[0] === 4000);
simdi += 4000;
katalogSaati.ilerle();
T.ok('Iki yol toplam 12 saniyede biter', (await katalog).message.includes('süresi doldu'));

T.H('Gercek Axios interceptor ile 429');
const require = createRequire(import.meta.url);
const axios = require('axios');
const beklemeler = [];
const ag = [];
let sonraki429 = true;
const { getTraktClient } = tsLoader(T.PROJE_KOKU, {
  axios: { default: { create: (options) => axios.create({
    ...options,
    adapter: async (config) => {
      ag.push(config);
      if (sonraki429) {
        sonraki429 = false;
        throw Object.assign(new Error('429'), { config, response: { status: 429, headers: { 'retry-after': '2' } } });
      }
      return { config, status: 200, statusText: 'OK', headers: {}, data: [] };
    },
  }) } },
  '../auth/oturumAnahtarlari': {},
  '../../utils/secureStorage': { getItemAsync: async () => null },
  '../auth/traktOturumu': {},
  '../../utils/errorLog': { logWarning() {}, logError() {} },
  '../../utils/metrics': { recordApiLatency() {} },
  '../../utils/perfLog': { recordPerfMark() {} },
  '../../utils/exponentialBackoff': {
    calculateBackoffDelay: (_deneme, retryAfter) => Number(retryAfter) * 1000,
    wait: async (ms) => { beklemeler.push(ms); simdi += ms; },
  },
}, { Date: { now: () => simdi }, console: sessiz })('services/api/traktClient.ts');
const client = await getTraktClient();
const ret = await client.get('/shows/1', { sonTarih: simdi + 1000 }).catch((e) => e);
T.ok('Son tarih yetmezse 429 beklemeden doner', ret.response?.status === 429 && beklemeler.length === 0 && ag.length === 1);
sonraki429 = true;
await client.get('/shows/2', { sonTarih: simdi + 3000 });
T.ok('Sure yeterse tekrar deneme timeout degeri kalan sureye iner', ag.at(-1).timeout === 1000 && beklemeler.length === 1);
sonraki429 = true;
await client.post('/sync/history');
T.ok('Son tarihsiz yazim eskisi gibi bekler ve timeout degismez', ag.at(-1).timeout === 20000 &&
  beklemeler.join(',') === '2000,2000');

T.H('TMDB kadro ve varsayilan sure');
const tmdbIstekleri = [];
const tmdb = tsLoader(T.PROJE_KOKU, {
  axios: { default: { get: (_url, config) => {
    const yanit = bekleyenYanit();
    tmdbIstekleri.push({ config, ...yanit });
    return yanit.soz;
  } } },
  '../locales/index': { default: { language: 'tr' } },
  '../utils/cacheManager': { cacheManager: {} },
  './afisYedek': {},
}, globals)('services/tmdbApi.ts');
const sonTmdb = () => tmdbIstekleri.at(-1);
const strict = tmdb.getTmdbCastStrict(1, 'movie').catch((e) => e);
const varsayilan = sonTmdb().config.timeout;
sonTmdb().reddet({ response: { status: 503 } });
T.ok('Kadro cekirdegi 503 firlatir ve TMDB varsayilan sure 10 sn', (await strict).response.status === 503 && varsayilan === 10_000);
const yedek = tmdb.getTmdbCast(1, 'movie');
sonTmdb().reddet(new Error('ag'));
T.ok('Eski kadro sarmalayicisi ag hatasinda bos liste verir', (await yedek).length === 0);
const yok = tmdb.getTmdbCastStrict(1, 'movie');
sonTmdb().reddet({ response: { status: 404 } });
T.ok('Kadro cekirdegi 404 icin bos liste verir', (await yok).length === 0);
const ozel = tmdb.fetchFromTmdb('/movie/1', {}, 600);
const ozelSure = sonTmdb().config.timeout;
sonTmdb().coz({ data: {} });
await ozel;
T.ok('Acik TMDB suresi varsayilani ezer', ozelSure === 600);

T.bitir();
