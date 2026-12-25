import { tsLoader } from '../ts-test-loader.mjs';
import { bekleyenYanit, bosalt, miniReact, sahteZaman } from '../mini-react.mjs';
import yardimci from '../yardimci.js';

const T = yardimci.baslat('U4 ICERIK DILI');
const R = miniReact();
const saat = sahteZaman();
const dil = { language: 'tr-TR' };
const disk = new Map();
const traktIstekleri = [];
const tmdbIstekleri = [];
const yanIstekler = [];
const traktApi = {};
let gecikenOkuma;
const load = tsLoader(T.PROJE_KOKU, {
  react: { ...R, default: { createElement: (tur, props) => ({ tur, props }) }, memo: (f) => f },
  'react-i18next': { useTranslation: () => ({ i18n: { ...dil }, t: (k) => k }) },
  'react-native': { View: 'View', Text: 'Text', ActivityIndicator: 'ActivityIndicator', StyleSheet: { create: (s) => s } },
  'expo-image': { Image: 'Image' },
  '../locales/index': { default: dil },
  '../../locales/index': { default: dil },
  './useFragman': { useFragman: () => null },
  '@react-native-async-storage/async-storage': { default: {
    getItem: async (k) => gecikenOkuma?.anahtar === k ? gecikenOkuma.soz : disk.get(k),
    setItem: async (k, v) => disk.set(k, v),
    multiRemove: async (keys) => keys.forEach((k) => disk.delete(k)),
    getAllKeys: async () => [...disk.keys()],
  } },
  axios: { default: { get: (_url, { params }) => {
    const yanit = bekleyenYanit();
    tmdbIstekleri.push({ ...params, ...yanit });
    return yanit.soz;
  } } },
  './afisYedek': { traktAfisYedegi: async () => null },
  '../services/traktApi': traktApi,
  './traktClient': {},
  './traktCatalogClient': { fetchCatalogOrFallback: (_ad, yol, sorgu) => {
    if (/\/(seasons|related)$/.test(yol)) { yanIstekler.push(yol); return Promise.resolve([]); }
    const yanit = bekleyenYanit();
    traktIstekleri.push({ yol, ...sorgu, ...yanit });
    return yanit.soz;
  } },
}, { setTimeout: saat.setTimeout, clearTimeout: saat.clearTimeout });
Object.assign(traktApi, load('services/api/shows.ts'), load('services/api/movies.ts'));
const tmdb = load('services/tmdbApi.ts');
const { cacheManager } = load('utils/cacheManager.ts');
const { afisAnahtari, detayAnahtari, detayAnahtarlari } = load('utils/icerikOnbellekAnahtari.ts');
const { invalidateShowDetailCache, invalidateMovieDetailCache } = load('services/library/mutations/invalidation.ts');
const { useShowDetail } = load('hooks/useShowDetail.ts');
const { useMovieDetail } = load('hooks/useMovieDetail.ts');
const { useEpisodeDetail } = load('hooks/useEpisodeDetail.ts');
const { useEpisodeCast } = load('hooks/useEpisodeCast.ts');
const { useShowTmdbGorselleri } = load('hooks/useShowTmdbGorselleri.ts');
const MediaPoster = load('components/MediaPoster.tsx').default;
const sonTrakt = () => traktIstekleri.at(-1);
const yanitlaTmdb = (endpoint, language, data) => tmdbIstekleri.findLast((r) =>
  r.endpoint === endpoint && r.language === language).coz({ data });
const ozet = (title, tmdbId) => ({ title, ids: { tmdb: tmdbId } });
const degistir = (language) => { dil.language = language; R.ciz(); };
const oyuncu = (character) => ({ id: 1, name: 'Oyuncu', character });
const kayitOku = (tur, id, kod) => cacheManager.get(detayAnahtari(tur, id, kod));

T.H('Dizi: tr -> en, ayri disk kayitlari ve gec kadro');
let ekran = R.baglan(() => useShowDetail(11, '101', null));
await bosalt();
T.ok('Trakt ilk sorguda bolge etiketini tr olarak normalestirir', sonTrakt().translations === 'tr');
sonTrakt().coz(ozet('Dizi TR', 101));
await bosalt();
T.ok('Turkce ozet gorunur', ekran().mediaData.summary.title === 'Dizi TR');
degistir('en-US');
T.ok('Dil degisince eski ozet ve kadro ilk cizimde yok',
  ekran().isLoading && !ekran().mediaData.summary && ekran().mediaData.cast.length === 0);
await bosalt();
T.ok('Ayni dizi Ingilizce yeniden istenir', sonTrakt().yol === '/shows/11' && sonTrakt().translations === 'en');
sonTrakt().coz(ozet('Show EN', 101));
yanitlaTmdb('/tv/101/credits', 'en-US', { cast: [oyuncu('hero')] });
await bosalt();
yanitlaTmdb('/tv/101/credits', 'tr-TR', { cast: [oyuncu('kahraman')] });
await bosalt();
T.ok('Gec Turkce kadro Ingilizce ekrana veya detay kaydina yazilmaz',
  ekran().mediaData.cast[0].characters[0] === 'hero' && !(await kayitOku('show', 11, 'tr')).cast &&
  (await kayitOku('show', 11, 'en')).cast[0].characters[0] === 'hero');
T.ok('Dizi ozetleri iki dilde birlikte diskte',
  (await kayitOku('show', 11, 'tr')).summary.title === 'Dizi TR' &&
  (await kayitOku('show', 11, 'en')).summary.title === 'Show EN');
const ozetSayisi = traktIstekleri.length;
degistir('tr');
await bosalt();
T.ok('Turkceye donuste diskteki Turkce ozet ve bellekteki Turkce kadro',
  ekran().mediaData.summary.title === 'Dizi TR' && ekran().mediaData.cast[0].characters[0] === 'kahraman' &&
  traktIstekleri.length === ozetSayisi);
R.ayir();

T.ok('Iki dilin kadrosu bellekte ayri', (await tmdb.getTmdbCastStrict(101, 'tv', 'en'))[0].characters[0] === 'hero'
  && (await tmdb.getTmdbCastStrict(101, 'tv', 'tr'))[0].characters[0] === 'kahraman');

T.H('Dil renderdan once degisirken diskten gec donen okuma');
gecikenOkuma = { anahtar: detayAnahtari('show', 12, 'tr'), ...bekleyenYanit() };
ekran = R.baglan(() => useShowDetail(12, undefined, null));
await bosalt();
dil.language = 'en';
gecikenOkuma.coz(null);
await bosalt();
T.ok('Eski kapsam yeni dilde Trakt istegi baslatmaz', traktIstekleri.length === ozetSayisi);
gecikenOkuma = undefined;
R.ciz();
await bosalt();
sonTrakt().coz(ozet('Second show EN'));
await bosalt();
T.ok('Yeni ozet sadece Ingilizce anahtara gider', !(await kayitOku('show', 12, 'tr')) &&
  (await kayitOku('show', 12, 'en')).summary.title === 'Second show EN');
R.ayir();

T.H('Film: ozet ve afis yarisinda Ingilizce ekrani korunur');
dil.language = 'tr';
ekran = R.baglan(() => useMovieDetail(22, '202'));
await bosalt();
sonTrakt().coz(ozet('Film TR', 202));
await bosalt();
degistir('en');
T.ok('Film dil gecisinde eski ozet ve afis temizlenir', !ekran().mediaData.summary && !ekran().images.poster);
await bosalt();
sonTrakt().coz(ozet('Movie EN', 202));
yanitlaTmdb('/movie/202/credits', 'en-US', { cast: [] });
for (const istek of tmdbIstekleri.filter((r) => r.endpoint === '/movie/202' && r.language === 'en-US')) {
  istek.coz({ data: { poster_path: '/en.jpg', backdrop_path: '/en-bg.jpg' } });
}
await bosalt();
for (const istek of tmdbIstekleri.filter((r) => r.endpoint === '/movie/202' && r.language === 'tr-TR')) {
  istek.coz({ data: { poster_path: '/tr.jpg', backdrop_path: '/tr-bg.jpg' } });
}
await bosalt();
T.ok('Gec TR afis ve arka plan EN filmi ezmez',
  ekran().mediaData.summary.title === 'Movie EN' && ekran().images.poster.endsWith('/en.jpg') &&
  ekran().images.backdrop.endsWith('/en-bg.jpg'));
T.ok('Film ozet ve afislerinin iki dil disk kaydi ayri',
  (await kayitOku('movie', 22, 'tr')).summary.title === 'Film TR' &&
  (await kayitOku('movie', 22, 'en')).summary.title === 'Movie EN' &&
  (await cacheManager.get(afisAnahtari('movie', 202, 'tr'))).endsWith('/tr.jpg') &&
  (await cacheManager.get(afisAnahtari('movie', 202, 'en'))).endsWith('/en.jpg'));
R.ayir();

T.H('Bolum: dil degisimi, dilli dizi disk kaydi ve kadro');
dil.language = 'tr';
ekran = R.baglan(() => ({
  detay: useEpisodeDetail('11', undefined, '1', '2'),
  kadro: useEpisodeCast(101, 1, 2),
}));
sonTrakt().coz(ozet('Bolum TR'));
await bosalt();
yanitlaTmdb('/tv/101/season/1/episode/2', 'tr-TR', { still_path: '/bolum-tr.jpg' });
await bosalt();
T.ok('Bolum Turkce detayi, dizi kadrosu ve gorseli gorunur', ekran().detay.mediaData.detail.title === 'Bolum TR' &&
  ekran().detay.mediaData.cast[0].characters[0] === 'kahraman' && ekran().detay.mediaData.stillUrl.endsWith('/bolum-tr.jpg'));
degistir('en');
T.ok('Bolumde eski detay, kadro ve gorsel cizilmez', !ekran().detay.mediaData.detail &&
  ekran().detay.mediaData.cast.length === 0 && !ekran().detay.mediaData.stillUrl && ekran().kadro.cast.length === 0);
sonTrakt().coz(ozet('Episode EN'));
await bosalt();
yanitlaTmdb('/tv/101/season/1/episode/2', 'en-US', { still_path: '/episode-en.jpg' });
yanitlaTmdb('/tv/101/season/1/episode/2/credits', 'en-US', { cast: [oyuncu('guest')] });
yanitlaTmdb('/tv/101/season/1/episode/2/credits', 'tr-TR', { cast: [oyuncu('konuk')] });
await bosalt();
T.ok('Ingilizce bolum, dizi ve bolum kadrosu ile yeni gorsel gelir', ekran().detay.mediaData.detail.title === 'Episode EN' &&
  ekran().detay.mediaData.cast[0].characters[0] === 'hero' && ekran().detay.mediaData.stillUrl.endsWith('/episode-en.jpg') &&
  ekran().kadro.cast[0].characters[0] === 'guest');
const istekSayisi = tmdbIstekleri.length;
T.ok('TR bolum kadrosu ve gorseliyle film arka plani kendi bellek kaydinda',
  (await tmdb.getEpisodeTmdbCast(101, 1, 2, 'tr'))[0].characters[0] === 'konuk' &&
  (await tmdb.getEpisodeStill(101, 1, 2, 'tr')).endsWith('/bolum-tr.jpg') &&
  (await tmdb.getMovieBackdrop(202, 'tr')).endsWith('/tr-bg.jpg') && tmdbIstekleri.length === istekSayisi);
R.ayir();

T.H('Acik dizi afisi ve MediaPoster');
dil.language = 'tr';
ekran = R.baglan(() => useShowTmdbGorselleri(303));
await bosalt();
degistir('en');
await bosalt();
yanitlaTmdb('/tv/303', 'en-US', { poster_path: '/tv-en.jpg' });
yanitlaTmdb('/tv/303/images', undefined, { backdrops: [{ file_path: '/tv-bg.jpg' }] });
await bosalt();
T.ok('Dizi afisi yeni dili bekler, images dil parametresiz ve tek istek',
  ekran().poster.endsWith('/tv-en.jpg') && ekran().backdrop.endsWith('/tv-bg.jpg') &&
  tmdbIstekleri.filter((r) => r.endpoint === '/tv/303/images').length === 1);
T.ok('peekPosterCache guncel dile bakar ve bekleyen TR kaydi ayri', tmdb.peekPosterCache('show', 303).url.endsWith('/tv-en.jpg') &&
  !tmdb.peekPosterCache('show', 303, 'tr').hit);
yanitlaTmdb('/tv/303', 'tr-TR', { poster_path: '/tv-tr.jpg' });
await bosalt();
T.ok('Gec TR afis kendi diski ile eslesir ve EN ekrani ezmez', ekran().poster.endsWith('/tv-en.jpg') &&
  (await cacheManager.get(afisAnahtari('show', 303, 'tr'))).endsWith('/tv-tr.jpg'));
R.ayir();
dil.language = 'tr';
ekran = R.baglan(() => MediaPoster({ tmdbId: 303 }));
T.ok('MediaPoster Turkce bellek afisini aninda kullanir', ekran().props.source.endsWith('/tv-tr.jpg'));
degistir('en');
T.ok('MediaPoster acikken ilk cizimde Ingilizce afise gecer', ekran().props.source.endsWith('/tv-en.jpg'));
R.ayir();

T.H('v1.0.3 kaydi: seasons [] okunmaz, birikmez');
const eskiDiziler = ['@show_detail_v3_77', '@show_detail_v2_77', '@movie_detail_v4_cache_78', '@tmdb_poster_cache_show_77'];
for (const k of eskiDiziler) await cacheManager.set(k, { summary: { title: 'Eski', ids: {} }, seasons: [], cast: [], related: [] });
disk.set('@baska_kayit_77', 'x');
ekran = R.baglan(() => useShowDetail(77, undefined, null));
await bosalt();
T.ok('Eski dizi kaydi varken ozet ve sezonlar yeniden istenir', !ekran().mediaData.summary && sonTrakt().yol === '/shows/77'
  && yanIstekler.includes('/shows/77/seasons'));
sonTrakt().coz(ozet('Yeni'));
await bosalt();
R.ayir();
ekran = R.baglan(() => useMovieDetail(78, undefined));
await bosalt();
T.ok('Eski film kaydi okunmaz', !ekran().mediaData.summary && sonTrakt().yol === '/movies/78');
R.ayir();
const dilliler = [...disk.keys()].filter((k) => /_(tr|en)$/.test(k));
await cacheManager.eskiKayitlariSil();
T.ok('Supurme eski dilsizleri siler, dilli ve baska kayitlar kalir', eskiDiziler.every((k) => !disk.has(k))
  && dilliler.length > 3 && dilliler.every((k) => disk.has(k)) && disk.delete('@baska_kayit_77'));

T.H('Gecersiz kilma ve ortak onek temizligi');
T.ok('Silinecek anahtarlar: dilsiz + her dil', detayAnahtarlari('show', 11).sort().join() === '@show_detail_v3_11,@show_detail_v3_11_en,@show_detail_v3_11_tr'
  && detayAnahtarlari('movie', 22).sort().join() === '@movie_detail_v4_cache_22,@movie_detail_v4_cache_22_en,@movie_detail_v4_cache_22_tr');
const [eskiDizi] = detayAnahtarlari('show', 11);
const [eskiFilm] = detayAnahtarlari('movie', 22);
await cacheManager.set(eskiDizi, ozet('Eski dizi'));
await cacheManager.set(eskiFilm, ozet('Eski film'));
await invalidateShowDetailCache(11);
T.ok('Dizi gecersiz kilma TR, EN ve dilsiz anahtari siler, diger dizi ve film kalir',
  detayAnahtarlari('show', 11).every((k) => !disk.has(k)) && disk.has(eskiFilm) && !!(await kayitOku('show', 12, 'en')));
await invalidateMovieDetailCache(22);
T.ok('Film gecersiz kilma TR, EN ve dilsiz anahtari siler', detayAnahtarlari('movie', 22).every((k) => !disk.has(k)));
await cacheManager.set(detayAnahtari('movie', 23, 'tr'), ozet('Film'));
await cacheManager.clearAllCacheTypes();
T.ok('Ortak onek temizligi dilli detaylari ve afisleri bulur', disk.size === 0);
T.bitir();
