import React from 'react';
import { createRequire } from 'node:module';
import { tsLoader } from '../ts-test-loader.mjs';
import { bekleyenYanit, bosalt, miniReact, sahteZaman } from '../mini-react.mjs';
import yardimci from '../yardimci.js';
import { ekranOrtami } from './ekran-ortami.mjs';

const T = yardimci.baslat('U3 DUYURULAN SEZON');
const esit = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const load = tsLoader(T.PROJE_KOKU);
const { gorunenSezonlar } = load('utils/duyurulanSezon.ts');
const { sezonEvreniKur } = load('utils/sezonEvreni.ts');
const { iskeletKur, bolumleriIsaretle } = load('services/library/mutations/optimistikIlerleme.ts');
const gecmis = '2020-01-01T00:00:00Z';
const gelecek = '2099-04-05T12:00:00Z';
const bolum = (number, first_aired = gecmis) => ({ number, first_aired });
const sezon = (number, episodes = [], aired_episodes = episodes.length) => ({ number, aired_episodes, episodes });
const bos = { ...sezon(4), first_aired: gelecek };
const ilk = sezon(1, [bolum(1), bolum(2)]);
const ucuncu = sezon(3, [bolum(1), bolum(2)]);
const ham = [bos, sezon(0), ilk, sezon(2), ucuncu, sezon(5, [], 1)];

T.H('Karar tablosu ve gec gelen ozet');
for (const [durum, beklenen] of [
  [undefined, [[4, true], [1, false], [3, false]]],
  ['returning series', [[4, true], [1, false], [3, false]]],
  ['ended', [[1, false], [3, false]]],
  ['canceled', [[1, false], [3, false]]],
]) {
  T.ok('Durum: ' + durum, esit(gorunenSezonlar(ham, durum).map((s) => [s.number, s.duyuruldu]), beklenen));
}
T.ok('Yalniz ozel bolumleri olan dizide S1 duyurulur', esit(
  gorunenSezonlar([sezon(0, [bolum(1)]), sezon(1)]).map((s) => [s.number, s.duyuruldu]), [[0, false], [1, true]],
));
const R = miniReact();
const saat = sahteZaman();
const ozet = bekleyenYanit();
const disk = new Map();
const ozetYukle = tsLoader(T.PROJE_KOKU, {
  react: R,
  'react-i18next': { useTranslation: () => ({ i18n: { language: 'tr' } }) },
  '../locales/index': { default: { language: 'tr' } },
  '../services/traktApi': { getShowSummary: () => ozet.soz, getShowSeasons: async () => ham, getRelatedShows: async () => [] },
  '../services/tmdbApi': {},
  '../services/library/mutations/invalidation': {},
  '../utils/cacheManager': { cacheManager: { get: async () => null, set: async (k, v) => disk.set(k, v) } },
}, { setTimeout: saat.setTimeout, clearTimeout: saat.clearTimeout });
const { useShowDetail } = ozetYukle('hooks/useShowDetail.ts');
const evren = sezonEvreniKur(gorunenSezonlar(ham));
const iskelet = iskeletKur(evren.iskeletSezonlar);
const ilerleme = bolumleriIsaretle(bolumleriIsaretle(iskelet, 1, [1, 2], gecmis), 1, [1], '2020-01-02T00:00:00Z');
const oku = R.baglan(() => useShowDetail(9, undefined, ilerleme));
await bosalt();
T.ok('Ozet beklerken S4 katalogdan cizilir', oku().computedSeasons.some((s) => s.number === 4 && s.duyuruldu));
ozet.coz({ status: 'ended' });
await bosalt();
T.ok('Gec gelen ended ozeti duyuruyu gizler', !oku().computedSeasons.some((s) => s.number === 4));
const kayit = [...disk.values()][0].seasons.find((s) => s.number === 4);
T.ok('Gizli sezonun bos bolum listesi ve tarihi diskte', kayit.first_aired === gelecek && kayit.episodes.length === 0);
T.ok('S1 tamamlandi ve tekrar sayisi 2', oku().computedSeasons[0].isSeasonWatchedLocal &&
  oku().computedSeasons[0].episodes[0].playCount === 2);
R.ayir();

T.H('Isaretleme evreni ve kuyruk siniri');
T.ok('Iki turev de bos sezonlari atlar', esit(evren, sezonEvreniKur([ilk, ucuncu])));
T.ok('Duyuru ilerleme yuzdesini ve siradaki bolumu degistirmez',
  ilerleme.completed / ilerleme.aired === 0.5 && ilerleme.next_episode.season === 3 && ilerleme.next_episode.number === 1);
const isler = [];
let surus = 0;
const state = { showProgressMap: { 9: ilerleme }, watchlistShows: [], watchedShows: [] };
const store = { useLibraryStore: { getState: () => state } };
const bosIslev = () => {};
const bolumsuzIlerleme = { ...ilerleme, seasons: [...ilerleme.seasons, { number: 4, episodes: [], aired: 0, completed: 0 }] };
const eylemler = tsLoader(T.PROJE_KOKU, {
  '../../../store/useLibraryStore': store,
  '../utils': { setShowProgressMap: (f) => { state.showProgressMap = f(state.showProgressMap); }, persistShowProgressMap: bosIslev },
  '../outbox/runtime': { queueWatched: async (is) => isler.push(is), resumeWatchedOutbox: () => { surus++; } },
  '../../../utils/metrics': { recordMutationResult: bosIslev },
  '../mediaMeta': { mediaFor: () => ({}), takipteMi: () => false },
  '@react-native-async-storage/async-storage': {},
  '../../../utils/errorLog': {},
  './progressState': {
    mevcutIlerleme: (id) => state.showProgressMap[id], nesliArtir: bosIslev,
    reactivateShowTracking: bosIslev, cancelProgressRefresh: bosIslev,
  },
  './progressUndo': {},
})('services/library/mutations/progress.ts');

await eylemler.markSeasonAsWatched(9, 4, undefined, [bos]);
await eylemler.rewatchSeason(9, 4, undefined, [bos]);
await eylemler.planiIsaretle(9, [{ sezon: 4, bolumler: [] }, { sezon: 4, bolumler: [1] }], undefined, [bos]);
T.ok('Ilerleme var ama yalniz iskelette bilinen bos sezon kuyruga girmez',
  isler.length === 0 && surus === 0 && state.showProgressMap[9] === ilerleme);
state.showProgressMap = { 9: bolumsuzIlerleme };
await eylemler.markSeasonAsWatched(9, 4);
await eylemler.rewatchSeason(9, 4);
await eylemler.markEpisodesUpToAsWatched(9, 4, [1]);
await eylemler.markSeasonAsWatched(9, 1);
T.ok('Yalniz ilerlemede bilinen bos sezon ve tamamlanmis sezonda yeni is yok',
  isler.length === 0 && surus === 0 && state.showProgressMap[9] === bolumsuzIlerleme);

const katalogDolu = [sezon(4, [bolum(1), bolum(2)])];
await eylemler.markSeasonAsWatched(9, 4, undefined, katalogDolu);
await eylemler.planiIsaretle(9, [{ sezon: 4, bolumler: [1] }], undefined, katalogDolu);
T.ok('Ilerleme eski (S4 bos) ama katalog bolumleri biliyor: isaretleme yutulmaz',
  isler.length === 2 && esit(isler.map((i) => i.parts[0].episodes), [[1, 2], [1]]));
isler.length = 0;
surus = 0;
state.showProgressMap = { 9: bolumsuzIlerleme };

T.H('Gercek akordiyon ve eylem kancalari');
const kapat = [];
let dil = 'tr';
let tog = 0;
const diyaloglar = [];
const json = createRequire(import.meta.url);
const medya = { tr: json('../../locales/tr/media.json'), en: json('../../locales/en/media.json') };
const e = ekranOrtami({ after: (f) => kapat.push(f) }, { gercek: ['SeasonAccordion'], sahte: {
  './icons': {
    CheckCheck: () => '✓✓', Check: () => '✓', ChevronDown: () => '↓', ChevronUp: () => '↑',
    RotateCcw: () => null, Trash2: () => null,
  },
  './modals/OrtaPencere': { default: ({ visible, children }) => visible ? children : null },
  'react-i18next': { useTranslation: () => ({
    i18n: { language: dil },
    t: (anahtar, secenek) => {
      const k = anahtar.split(':').at(-1);
      return k === 'seasonNum' ? 'S' + secenek.number : medya[dil][k] ?? k;
    },
  }) },
  '../store/useLibraryStore': store,
  '../context/LibraryContext': { useLibraryActions: () => eylemler, useLibrary: () => ({ ...eylemler, ...state }) },
  '../context/AuthContext': { useAuth: () => ({ isGuest: false }) },
  '../utils/confirmDialog': {
    notify: (...a) => diyaloglar.push(a),
    chooseAsync: async (...a) => { diyaloglar.push(a); return 'primary'; },
  },
  '../services/traktApi': { getShowSeasons: async () => ham },
  './confirmDialog': {},
  './usePaylasim': { usePaylasim: () => bosIslev },
  './usePuanYaz': { usePuanYaz: () => bosIslev },
  '../utils/errorLog': { logWarning: bosIslev },
} });
const Accordion = e.load('components/SeasonAccordion.tsx').default;
const { useSezonIsaretleme } = e.load('hooks/useSezonIsaretleme.ts');
const { useEpisodeActions } = e.load('hooks/useEpisodeActions.ts');
const props = { showTraktId: 9, showSlug: 'dizi', showTitle: 'Dizi', onSelectEpisode: bosIslev,
  isExpanded: true, onToggle: () => { tog++; }, seasonProgress: { aired: 2, completed: 2 }, ...evren };
try {
  await e.goster(Accordion, { ...props, season: { ...bos, first_aired: null, duyuruldu: true } });
  await e.bas('S4Duyuruldu · Tarih henüz belli değil');
  T.ok('Bos sezonda Turkce TBA, ok ve isaretleme dugmesi yok, basinca acilmaz',
    e.metin() === 'S4Duyuruldu · Tarih henüz belli değil' && tog === 0);
  dil = 'en';
  await e.goster(Accordion, { ...props, season: { ...bos, first_aired: null, duyuruldu: true } });
  T.ok('Ingilizce TBA metni', e.metin() === 'S4Announced · Date TBA');
  await e.goster(Accordion, { ...props, season: { ...bos, duyuruldu: true } });
  T.ok('Gelecek tarih yerel bicimde', e.metin() === 'S4Announced · ' + new Date(gelecek).toLocaleDateString('en-US'));
  const yayinlanmamis = sezon(4, [bolum(1, gelecek)], 0);
  await e.goster(Accordion, { ...props, season: yayinlanmamis, isExpanded: false });
  T.ok('Bolumu var ama yayinlanmadi: ok var, isaretleme dugmesi yok', e.metin() === 'S4↓');

  let menu;
  function SezonEylemleri({ season, izlendi }) {
    menu = useSezonIsaretleme({ ...props, season, seasonLabel: 'S' + season.number, isSeasonWatched: izlendi });
    return null;
  }
  for (const season of [bos, yayinlanmamis]) {
    await e.goster(SezonEylemleri, { season, izlendi: true });
    await e.is(async () => {
      await menu.sezonDugmesi();
      menu.oncekileriIsaretle();
      menu.tekrarIzle();
    });
    T.ok('Eski tamamlandi bilgisi menusunu acmaz, is cikmaz (bolum: ' + season.episodes.length + ')',
      !menu.menuGorunur && isler.length === 0 && surus === 0 && state.showProgressMap[9] === bolumsuzIlerleme);
  }
  state.showProgressMap = { 9: { ...ilerleme, seasons: [{ number: 2, episodes: [] }] } };
  await e.goster(SezonEylemleri, { season: ucuncu, izlendi: true });
  await e.is(() => menu.sezonDugmesi());
  T.ok('Onceki sezonlar menusunde yalniz yayinlanmis bolumler sayilir', menu.menuGorunur && menu.menuOncekiSayisi === 2);
  await e.is(() => menu.oncekileriIsaretle());
  T.ok('Onceki sezonlar eylemi yalniz S1 yazar', isler.length === 1 && esit(isler[0].parts.map((p) => p.season), [1]));

  state.showProgressMap = { 9: bolumsuzIlerleme };
  let bolumEylemi;
  function BolumEylemleri() {
    bolumEylemi = useEpisodeActions({ showTraktId: 9, season: 3, episode: 2, epTraktId: 1, showSlug: 'dizi', showName: 'Dizi' });
    return null;
  }
  await e.goster(BolumEylemleri);
  await e.is(() => bolumEylemi.toggleWatched());
  T.ok('Bolumden oncekileri de: yalniz S3E1 ve S3E2 kuyrukta',
    isler.length === 2 && esit(isler[1].parts.map((p) => [p.season, p.episodes]), [[3, [1, 2]]]));
  T.ok('Bolum ekraninda toplu secim sunuldu', diyaloglar.some((d) => d[2] === 'markPreviousToo'));
  await eylemler.rewatchSeason(9, 99);
  T.ok('Bilinmeyen sezonda eski joker davranisi surer', isler.at(-1).parts[0].episodes === '*');
} finally {
  for (const f of kapat.reverse()) await f();
}
T.bitir();
