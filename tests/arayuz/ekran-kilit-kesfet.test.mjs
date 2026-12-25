import { tsLoader } from '../ts-test-loader.mjs';
import { bekleyenYanit, bosalt, miniReact, sahteZaman } from '../mini-react.mjs';
import yardimci from '../yardimci.js';

const T = yardimci.baslat('EKRAN KILIT KESFET');
const R = miniReact();
const saat = sahteZaman();
const i18n = { language: 'tr' };
const auth = { accessToken: 'belirtec-1', isGuest: false };
const istekler = [];
const istek = (akim, tur, args) => {
  const yanit = bekleyenYanit();
  istekler.push({ akim, tur, args, ...yanit });
  return yanit.soz;
};
const { useExplore } = tsLoader(T.PROJE_KOKU, {
  react: R,
  'react-i18next': { useTranslation: () => ({ t: (ad) => ad, i18n }) },
  '../context/AuthContext': { useAuth: () => auth },
  '../services/traktApi': {
    getTrendingShows: (...args) => istek('trend', 'show', args),
    getTrendingMovies: (...args) => istek('trend', 'movie', args),
    searchTrakt: (q, tur) => istek('arama', tur, [q]),
  },
}, { setTimeout: saat.setTimeout, clearTimeout: saat.clearTimeout })('hooks/useExplore.ts');
const ekran = R.baglan(useExplore);
const son = (tur) => istekler.findLast((i) => i.tur === tur);
const bekle = bosalt;

T.H('Trend ve yenileme');
son('show').coz(['dizi']);
await bekle();
T.ok('Film beklerken diziler gorunur', !ekran().loading && ekran().currentData[0] === 'dizi' &&
  ekran().sekmeler.movie.loading);
son('movie').reddet(new Error('film trend'));
await bekle();
T.ok('Trend hatasi yalniz filmde', !ekran().error && ekran().sekmeler.movie.error === 'trendLoadError');
ekran().setActiveTab('movie');
T.ok('Eski hata ve yukleme alanlari etkin sekmeye ait', ekran().error === 'trendLoadError' && !ekran().loading);
ekran().onRefresh();
son('show').reddet(new Error('yenileme'));
await bekle();
T.ok('Eldeki dizi korunur ve yenileme filmi bekler', ekran().trendingShows[0] === 'dizi' && ekran().refreshing);
son('movie').coz(['film']);
await bekle();
T.ok('Ikisi de bitince yenileme kapanir', ekran().trendingMovies[0] === 'film' && !ekran().refreshing);

T.H('Tek harf, bagimsiz arama ve eski yanitlar');
ekran().setSearchQuery('a');
const eskiDizi = son('show');
const eskiFilm = son('movie');
ekran().setSearchQuery('b');
son('show').reddet(new Error('dizi arama'));
await bekle();
T.ok('Arama hatasi tek sekmede ve digeri beklemeye devam eder', ekran().sekmeler.show.error === 'searchError' &&
  ekran().loading && !ekran().error);
son('movie').coz(['b-film']);
await bekle();
eskiDizi.coz(['a-dizi']);
eskiFilm.coz(['a-film']);
await bekle();
T.ok('Iki turde de eski arama yaniti yok sayilir', ekran().searchShows.length === 0 &&
  ekran().currentData[0] === 'b-film' && !ekran().loading);
i18n.language = 'de';
R.ciz();
const eskiDil = son('movie');
const once = istekler.length;
i18n.language = 'en';
R.ciz();
eskiDil.coz(['eski-dil']);
await bekle();
T.ok('Ayni sorguda eski dilin gec yaniti yazilmaz', ekran().currentData[0] === 'b-film');
T.ok('Arama acikken dil degisimi trendi cekmez', istekler.slice(once).length === 2 &&
  istekler.slice(once).every((i) => i.akim === 'arama' && i.args[0] === 'b'));
son('show').coz([]);
son('movie').reddet(new Error('dil yenileme'));
await bekle();
T.ok('Ayni sorguda dil yenilemesi duserse eldeki arama korunur', ekran().currentData[0] === 'b-film' && ekran().error === 'searchError');
ekran().setSearchQuery('');
T.ok('Dil degistiyse trend arama temizlenince guncellenir', son('show').akim === 'trend' && son('movie').akim === 'trend');
son('show').coz(['guncel']);
son('movie').reddet(new Error('film'));
await bekle();
ekran().setSearchQuery('x');
son('show').coz([]);
son('movie').coz([]);
await bekle();
const temizleme = istekler.length;
ekran().setSearchQuery('');
T.ok('Ayni dilde arama temizlenince yalniz eksik trend istenir', istekler.length === temizleme + 1 && son('movie').akim === 'trend');
son('movie').coz(['guncel-film']);
await bekle();

T.H('Sayfalama');
ekran().fetchMore();
const sayfa = son('movie');
ekran().fetchMore();
T.ok('Ayni sayfa yoldayken ikinci istek atilmaz', son('movie') === sayfa && sayfa.args[0] === 2);
sayfa.reddet(new Error('sayfa'));
await bekle();
ekran().fetchMore();
T.ok('Sayfa hatasindan sonra otomatik istek kapali', ekran().loadMoreFailed && son('movie') === sayfa);
ekran().retryLoadMore();
T.ok('Elle tekrar ayni sayfayi ister', son('movie') !== sayfa && son('movie').args[0] === 2);
son('movie').coz(['ikinci-sayfa']);
await bekle();
T.ok('Sonraki sayfa mevcut listeye eklenir', ekran().currentData.join(',') === 'guncel-film,ikinci-sayfa' && !ekran().loadMoreFailed);
const yenilemeOncesi = istekler.length;
auth.accessToken = 'belirtec-2';
R.ciz();
T.ok('Oturum belirteci yenilenince liste ne silinir ne yeniden istenir', istekler.length === yenilemeOncesi
  && ekran().currentData.length === 2 && !ekran().loading);
T.bitir();
