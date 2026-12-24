import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { tsLoader } from '../ts-test-loader.mjs';
import yardimci from '../yardimci.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const T = yardimci.baslat('FRAGMAN (V104)', { kokOneki: 'fragman-' });
const kaynak = (f) => fs.readFileSync(path.join(root, f), 'utf8');
const { fragmanSec, sonrakiSezonMu, gecerliYoutubeKimligi } = tsLoader(root)('utils/fragmanSec.ts');
const { fragmanHtml, oynaticidanAyrildiMi, oynaticiMesajiOku, youtubeSayfasiMi } = tsLoader(root)('utils/fragmanHtml.ts');

const k = (ad) => ad.replace(/[^A-Za-z0-9_-]/g, '_').padEnd(11, '_').slice(0, 11);
const v = (ad, ek = {}) => ({ site: 'YouTube', type: 'Trailer', key: k(ad), name: ad, official: true, size: 1080, published_at: '2020-01-01T00:00:00.000Z', ...ek });
const sec = (tur, ...diller) => fragmanSec(diller.map(([dil, ...videolar]) => ({ dil, videolar })), tur);
const esit = (ad, sonuc, key, dil) => T.ok(ad, key === null ? sonuc === null : sonuc?.key === k(key) && sonuc?.dil === dil, JSON.stringify(sonuc));

T.H('Hangi videolar aday');
esit('YouTube disi ve bozuk kimlik elenir', sec('movie', ['tr', v('vimeo', { site: 'Vimeo' }), { ...v('x'), key: 'kisa' }, v('iyi')]), 'iyi', 'tr');
for (const type of ['Clip', 'Featurette', 'Behind the Scenes', 'Bloopers']) {
  esit(`${type} tek basina olsa da GOSTERILMEZ`, sec('movie', ['tr', v('a', { type })]), null);
}
esit('Bos / eksik cevap cokmez', sec('tv', ['tr'], ['en', null]), null);
T.ok('Kimlik deseni', gecerliYoutubeKimligi('abc-DEF_123') && !gecerliYoutubeKimligi('"><script>x') && !gecerliYoutubeKimligi(undefined));

T.H('Tur ve dil sirasi');
esit('Uygulama dili once', sec('movie', ['tr', v('tr')], ['en', v('en')]), 'tr', 'tr');
esit('TR yalniz Teaser, EN Trailer -> EN Trailer', sec('movie', ['tr', v('t', { type: 'Teaser' })], ['en', v('en')]), 'en', 'en');
esit('EN yalniz Teaser, ozgun Trailer -> ozgun', sec('movie', ['tr'], ['en', v('t', { type: 'Teaser' })], ['ja', v('ja')]), 'ja', 'ja');
esit('Hic Trailer yoksa ayni sirayla Teaser', sec('movie', ['tr'], ['en', v('e', { type: 'Teaser' })], ['ja', v('j', { type: 'Teaser' })]), 'e', 'en');

T.H('Dizide sonraki sezon');
esit('TR 2. sezon, EN ilk -> EN', sec('tv', ['tr', v('2. Sezon Fragmani')], ['en', v('ilk')]), 'ilk', 'en');
esit('Ayni dilde ilk sezon one gecer', sec('tv', ['tr', v('Sezon 2'), v('ana', { official: false })]), 'ana', 'tr');
esit('Tek fragman oysa bos birakilmaz', sec('tv', ['tr', v('2. Sezon')], ['en']), '2. Sezon', 'tr');
esit('Filme uygulanmaz', sec('movie', ['tr', v('Season 2')], ['en', v('en')]), 'Season 2', 'tr');
for (const ad of ['Season 2 Trailer', 'SEASON 02', '2. Sezon Fragmanı', '3.Sezon', 'Sezon 4 | Resmi', 'S02 Official', 'S2E1', '2nd Season', 'Season Two', 'İkinci Sezon', 'Final Season', 'Season 10', 'Sezon 1-5', '第2期 PV', 'シーズン2']) {
  T.ok(`sonraki sezon: ${ad}`, sonrakiSezonMu(ad));
}
for (const ad of ['Season 1 Trailer', '1. Sezon Fragmanı', 'S01', 'Official Trailer 2', 'Trailer #2', '2022 Season Preview', 'Season 2022', 'US2 Trailer', '第1期', 'Class of 09', 'Season Tennis', null]) {
  T.ok(`ilk sezon/ilgisiz: ${ad}`, !sonrakiSezonMu(ad));
}

T.H('Ayni dil ve turde siralama');
esit('Resmi, daha eski gayriresmiyi gecer', sec('movie', ['tr', v('g', { official: false, published_at: '2010-01-01' }), v('r')]), 'r', 'tr');
esit('HD, daha eski SD yi gecer', sec('movie', ['tr', v('sd', { size: 480, published_at: '2010-01-01' }), v('hd')]), 'hd', 'tr');
esit('SD tek basinaysa secilir', sec('movie', ['tr', v('sd', { size: 360 })]), 'sd', 'tr');
esit('En eski tarih', sec('movie', ['tr', v('yeni', { published_at: '2024-01-01' }), v('eski', { published_at: '2023-01-01' })]), 'eski', 'tr');
esit('Bos tarih sona', sec('tv', ['tr', v('bos', { published_at: null }), v('dolu')]), 'dolu', 'tr');
esit('Esitlikte TMDB sirasi', sec('tv', ['tr', v('bir', { published_at: '' }), v('iki', { published_at: null })]), 'bir', 'tr');

T.H('Servis: istek sayisi, tekillestirme, onbellek');
const kur = (cevap, dil = 'tr') => {
  const istekler = [];
  const i18n = { language: dil };
  const A = tsLoader(root, {
    axios: { default: { get: async (_url, { params }) => {
      istekler.push(`${params.endpoint} ${params.language}`);
      const d = cevap(params, istekler.length);
      if (d instanceof Error) throw d;
      return { data: d };
    } } },
    '../locales/index': { default: i18n },
    '../utils/cacheManager': { cacheManager: { get: async () => null, set: async () => {} } },
  })('services/tmdbApi.ts');
  return { A, istekler, i18n };
};
const videolar = (tablo, ozgun) => ({ endpoint, language }) =>
  endpoint.endsWith('/videos') ? { results: tablo[language] ?? [] } : { original_language: ozgun };
let d = kur(videolar({ 'tr-TR': [v('tr')], 'en-US': [v('en')] }, 'en'));
esit('TR bulundu', await d.A.getMovieTrailer(1), 'tr', 'tr');
T.ok('TR bulununca TEK istek', d.istekler.length === 1, d.istekler.join(' | '));
d.i18n.language = 'en';
esit('Dil degisince yeniden secilir', await d.A.getMovieTrailer(1), 'en', 'en');
d.i18n.language = 'tr';
await d.A.getMovieTrailer(1);
T.ok('Geri donus bellekten', d.istekler.length === 2, String(d.istekler.length));
d = kur(videolar({}, 'en'));
esit('Hicbir dilde yok -> null', await d.A.getShowTrailer(2), null);
T.ok('Ozgun dil en ise ikinci kez ISTENMEZ', d.istekler.filter((i) => i.includes('/videos')).length === 2, d.istekler.join(' | '));
await d.A.getShowTrailer(2);
T.ok('«Yok» saklanir', d.istekler.length === 3, String(d.istekler.length));
d = kur(videolar({ ja: [v('ja')] }, 'ja'));
esit('Ozgun dil (ja)', await d.A.getShowTrailer(3), 'ja', 'ja');
d = kur(videolar({ 'en-US': [v('en')] }, 'en'), 'en');
await d.A.getMovieTrailer(4);
T.ok('Uygulama Ingilizce: tek istek', d.istekler.length === 1, d.istekler.join(' | '));
d = kur(({ language }, n) => (n === 2 ? Object.assign(new Error('503'), { response: { status: 503 } }) : { results: language === 'tr-TR' ? [v('2. Sezon')] : [v('en')] }));
esit('EN gecici hata -> eldeki gosterilir', await d.A.getShowTrailer(5), '2. Sezon', 'tr');
esit('…ama saklanmaz: sonraki deneme dogrusunu bulur', await d.A.getShowTrailer(5), 'en', 'en');

T.H('Oynatici sayfasi');
const html = fragmanHtml('abc-DEF_123');
T.ok('Gomme adresi, kimlik ve origin', html.includes('https://www.youtube.com/embed/abc-DEF_123?') && html.includes('origin=https%3A%2F%2Fcom.ardagnl.kaymak'));
T.ok('Kimlik app.json paket adiyla ayni', kaynak('utils/fragmanHtml.ts').includes(`https://${JSON.parse(kaynak('app.json')).expo.android.package}'`));
T.ok('Bozuk kimlik HTML uretmez', fragmanHtml('"><script>') === '');
T.ok('Mesaj okuma', oynaticiMesajiOku('{"tur":"tamEkran","acik":true}')?.acik === true && oynaticiMesajiOku('bozuk') === null && oynaticiMesajiOku('{"tur":"x"}') === null);
T.ok('YouTube sayfasi disarida, gomme icerde', youtubeSayfasiMi('https://www.youtube.com/watch?v=x') && youtubeSayfasiMi('https://youtu.be/x') && youtubeSayfasiMi('https://m.youtube.com/') && youtubeSayfasiMi('https://www.youtube.com/redirect?q=https%3A%2F%2Fx.com') && !youtubeSayfasiMi('https://www.youtube.com/embed/x'));
T.ok('Ana sayfa baska siteye giderse yakalanir', oynaticidanAyrildiMi('https://m.youtube.com/watch?v=x') && oynaticidanAyrildiMi('http://x.com') && !oynaticidanAyrildiMi('https://com.ardagnl.kaymak/') && !oynaticidanAyrildiMi('about:blank') && !oynaticidanAyrildiMi(''));
T.ok('Yeniden kurulum: kaldigi saniye, duraklatilmis', fragmanHtml('abc-DEF_123', 27.8, false).includes('autoplay=0&start=27&') && fragmanHtml('abc-DEF_123').includes('autoplay=1&start=0&') && oynaticiMesajiOku('{"tur":"konum","sn":27.8}')?.sn === 27);

T.H('Baglanti ve web ayrimi');
const web = kaynak('components/fragman/FragmanEkrani.web.tsx');
T.ok('Web ekrani WebView / yon paketini ice aktarmaz', !/from 'react-native-webview'|from 'expo-screen-orientation'|useDikeyKilit/.test(web));
T.ok('unlockAsync cagrilmaz', !/unlockAsync\(/.test(kaynak('hooks/useDikeyKilit.ts') + kaynak('components/fragman/FragmanEkrani.tsx')));
T.ok('Arka planda duraklatma + geri tusu', /arkaPlana: \(\) => calistir\(DURAKLAT\)/.test(kaynak('components/fragman/FragmanEkrani.tsx')) && kaynak('components/fragman/FragmanEkrani.tsx').includes("'hardwareBackPress'"));
T.ok('Cift cizim yok: MediaHero fragman cizmez', !kaynak('components/MediaHero.tsx').includes('<MediaTrailer'));
T.ok('Kanca dili izler', /\[tur, kimlik, dil, deneme\]/.test(kaynak('hooks/useFragman.ts')));
T.bitir();
