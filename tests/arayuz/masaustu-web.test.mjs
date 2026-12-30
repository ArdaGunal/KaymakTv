// ==========================================================================
// ARAYUZ — masaustu web 1. asama (WEB-ARAYUZ-1): ust cubuk, Diziler, Filmler
// ==========================================================================
// Bilesenler GERCEK kaynaktan kosar; yalniz ag/native parcalar yerine adlari
// yazan bos kutular konur. Cikti ASCII (tests/yardimci.js kurali).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { tsLoader } from '../ts-test-loader.mjs';
import yardimci from '../yardimci.js';

const KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const T = yardimci.baslat('ARAYUZ MASAUSTU WEB 1 (2026-12-30)', { kokOneki: 'arayuz-masaustu-' });
const oku = (p) => fs.readFileSync(path.join(KOK, p), 'utf8').replace(/\r\n/g, '\n');
const esit = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// Gercek govdesi kosan moduller; gerisi ad tasiyan kutu.
const GERCEK = /(^|\/)(AfisKarti|Afis|ayniKart|DiziAfisi|FilmAfisi|AfisGrubu|AfisIzgarasi|MasaustuSayfa|MasaustuStili|MasaustuIskelet|YaklasanKarti|YaklasanListesi|DizilerMasaustu|FilmlerMasaustu|olculer|sekmeYolu|useKademeliListe|filmIskeleti|gorunenBaslik|slugHelper|slugify|mobilePalette|useProfilRozeti|groupByDateGroup|useDetailLayout|diller[^/]*)$/;

function ortam(ek = {}, globals = {}) {
  const d = { genislik: 1366, os: 'web', yol: '/shows', parca: ['(protected)', '(tabs)', 'shows'], ...ek };
  const react = {
    __esModule: true,
    createElement: (tip, props, ...cocuk) => ({ tip, props: { ...props, children: props?.children ?? cocuk } }),
    useState: (v) => [typeof v === 'function' ? v() : v, () => {}], useRef: (v) => ({ current: v }), useMemo: (f) => f(), useCallback: (f) => f, useEffect: d.etki ?? (() => {}), memo: (x) => x,
  };
  react.default = react;
  const sabit = {
    react,
    'react-native': {
      View: 'View', Text: 'Text', Pressable: 'Pressable', ScrollView: 'ScrollView', TouchableOpacity: 'TouchableOpacity',
      Platform: { OS: d.os }, StyleSheet: { create: (v) => v, flatten: (v) => Object.assign({}, ...[v].flat(9).filter(Boolean)), absoluteFill: {}, absoluteFillObject: {} },
      useWindowDimensions: () => ({ width: d.genislik, height: 800 }),
    },
    'expo-router': { Link: 'Link', useRootNavigationState: () => d.gezinti, usePathname: () => d.yol, useSegments: () => d.parca },
    'react-i18next': { useTranslation: () => ({ t: (k, p) => (k === 'day' ? 'GUN' : p ? `${k}(${Object.values(p).join()})` : k), i18n: { language: 'tr' } }) },
    ...d.mock,
  };
  const son = (ad) => ad.split('/').pop();
  const mocks = new Proxy(sabit, {
    has: (h, ad) => ad in h || son(ad) in h || !GERCEK.test(ad),
    get: (h, ad) => h[ad] ?? h[son(ad)] ?? new Proxy({}, { get: (_, k) => (k === '__esModule' ? true : k === 'default' ? son(ad) : /^use[A-Z]/.test(k) ? () => ({}) : /^[a-z]/.test(k) ? () => '' : k) }),
  });
  return { d, yukle: tsLoader(KOK, mocks, globals) };
}

/** Agaci dolasir; islev bilesenleri acar. Donus: duz dugum listesi. */
function ciz(o) {
  if (o === null || o === undefined || typeof o === 'boolean') return [];
  if (Array.isArray(o)) return o.flatMap(ciz);
  if (typeof o !== 'object') return [{ tip: '#yazi', yazi: String(o), alt: [] }];
  if (typeof o.tip === 'function') return ciz(o.tip(o.props));
  const alt = ciz(o.props.children);
  return [{ tip: o.tip, p: o.props, alt }];
}
const hepsi = (l) => l.flatMap((x) => [x, ...hepsi(x.alt)]);
const yazi = (l) => hepsi(l).filter((x) => x.tip === '#yazi').map((x) => x.yazi).join(' ');
const El = (tip, props = {}) => ({ tip, props });

T.H('Hangi sekme secili, cubuk nerede gorunur');
{
  const { sekmeYolu, sekmeSeciliMi, ustCubukGorunurMu, sekmelerdeMi } = ortam().yukle('utils/sekmeYolu.ts');
  T.ok('detay sayfalari kendi sekmesini yakar', esit(['/show/1-x', '/episode/1-x-s1e1-0', '/movie/5-y', '/(protected)/(tabs)/feed', '/movies?x=1'].map(sekmeYolu), ['/shows', '/shows', '/movies', '/feed', '/movies']));
  T.ok('benzer adli sayfa sekmeyi yakmaz', !sekmeSeciliMi('/profiles', '/profile') && sekmeSeciliMi('/profile/edit', '/profile'));
  T.ok('uygulama ici ve detaylarda cubuk var', [['(protected)', '(tabs)', 'shows'], ['(protected)', 'account'], ['show', '[id]'], ['movie', '[id]'], ['episode', '[id]'], ['reviews'], ['activity', '[id]'], ['u', '[slug]']].every(ustCubukGorunurMu));
  T.ok('karsilama, indirme, yasal, fragman ve hesap seciminde yok', ![[], ['(public)'], ['(public)', 'download'], ['(public)', 'indir'], ['fragman'], ['+not-found'], ['(protected)', 'hesap-sec']].some(ustCubukGorunurMu));
  T.ok('ayar sayfasi sekme sayilmaz', sekmelerdeMi(['(protected)', '(tabs)', 'feed']) && !sekmelerdeMi(['(protected)', 'account']) && !sekmelerdeMi(['show', '[id]']));
}

T.H('Ust cubuk');
{
  const cubuk = (ek) => {
    const o = ortam({ ...ek, mock: { followStore: { useFollowStore: (s) => s({ incomingRequestCount: ek.istek ?? 0 }) }, notificationInbox: { inboxBelongsTo: () => true, useNotificationInbox: (s) => s({ unread: ek.okunmamis ?? 0 }) } } });
    return ciz(El(o.yukle('components/masaustu/UstCubuk.web.tsx').default));
  };
  const baglar = (l) => hepsi(l).filter((x) => x.tip === 'Link');
  const ic = cubuk({});
  T.ok('bes sekme sirayla', esit(baglar(ic).map((x) => x.p.href), ['/shows', '/movies', '/feed', '/explore', '/profile']));
  T.ok('sekmeler arasinda duz gecis (dismissTo sekme gezgininde bosa gider)', baglar(ic).every((x) => !x.p.dismissTo));
  const kok = (...routes) => ({ routes: [{ name: '__root', state: { routes } }] });
  const arkada = kok({ name: '(protected)', state: { routes: [{ name: '(tabs)' }] } }, { name: 'movie/[id]' });
  const detay = cubuk({ yol: '/movie/5-y', parca: ['movie', '[id]'], gezinti: arkada });
  T.ok('detaydan sekmeye donus acik listeyi kullanir', baglar(detay).every((x) => x.p.dismissTo === true));
  T.ok('dogrudan baglantida duz gecis (geri siteden cikarmaz)', [undefined, kok({ name: 'movie/[id]' }), kok({ name: '(protected)' })].every((gezinti) => baglar(cubuk({ yol: '/movie/5-y', parca: ['movie', '[id]'], gezinti })).every((x) => !x.p.dismissTo))
    && baglar(cubuk({ yol: '/account', parca: ['(protected)', 'account'], gezinti: kok({ name: '(protected)', state: { routes: [{ name: 'account' }] } }) })).every((x) => !x.p.dismissTo));
  T.ok('sekmede arkada sekmeler olsa da duz gecis', baglar(cubuk({ gezinti: arkada })).every((x) => !x.p.dismissTo));
  T.ok('detayda Filmler secili, yalniz o', esit(hepsi(detay).filter((x) => x.p?.['aria-current'] === 'page').map((x) => yazi([x])), ['movies']));
  T.ok('bildirim + istek toplami, 99 ustu 99+', yazi(cubuk({ istek: 2, okunmamis: 3 })).endsWith('profile 5') && yazi(cubuk({ istek: 60, okunmamis: 60 })).endsWith('99+') && yazi(ic).endsWith('profile'));
  T.ok('1023 ve telefon uygulamasinda cizilmez', cubuk({ genislik: 1023 }).length === 0 && cubuk({ os: 'android' }).length === 0 && ortam().yukle('components/masaustu/UstCubuk.tsx').default() === null);
  T.ok('yan menu yalniz masaustu webde kalkar', oku('app/(protected)/(tabs)/_layout.tsx').includes('{!isMobile && !isDesktopWeb && <Sidebar />}') && oku('app/_layout.tsx').includes('<UstCubuk />'));
}

T.H('Ekran secimi: 1024 alti eski ekran');
for (const [dosya, yeni, eski] of [['shows', 'DizilerMasaustu', 'DizilerTablet'], ['movies', 'FilmlerMasaustu', 'FilmlerTablet']]) {
  const sec = (ek) => ortam(ek).yukle(`app/(protected)/(tabs)/${dosya}.web.tsx`).default().tip.name;
  T.ok(`${dosya}: 1024 ve ustu yeni`, sec({ genislik: 1024 }) === yeni && sec({ genislik: 1920 }) === yeni);
  T.ok(`${dosya}: 375, 767, 1023 eski`, [375, 767, 1023].every((g) => sec({ genislik: g }) === eski));
}

T.H('Dizi karti');
{
  const kart = { id: 7, showName: 'DARK', season: 2, episode: 3, title: 'Hayaletler', tmdbId: 9, slug: 'dark', readyToWatch: true };
  const mock = { useBolumSeridi: { useBolumSeridi: () => ({ serit: null, ilerleyis: {} }) }, progressBarColor: { getProgressBarColor: () => 'mavi', ilerlemeYuzdesi: () => 62.6 } };
  const c = (data, ek = {}, m = {}) => ciz(El(ortam({ mock: { ...mock, ...m } }).yukle('components/masaustu/DiziAfisi.tsx').default, { data, grup: 'upNext', ad: 'Dark', yil: 2017, onToggleDropped: () => {}, ...ek }));
  const dinlenme = (l) => hepsi(l).filter((x) => x.p?.dataSet?.ktDinlenme !== undefined).map((x) => yazi([x]));
  const a = c(kart);
  T.ok('dururken yalniz bolum etiketi', esit(dinlenme(a), ['S02 | E03']));
  T.ok('fareyle ad, bolum adi, yuzde', ['Dark', 'Hayaletler', 'common:watchedPercent(63)'].every((x) => yazi(a).includes(x)));
  const link = hepsi(a).find((x) => x.tip === 'Link'); const dugme = hepsi(a).find((x) => x.tip === 'EpisodeCheckButton');
  T.ok('afis dizi sayfasini acar', link.p.href.startsWith('/show/7-dark') && link.p.href.endsWith('?tmdbId=9'));
  T.ok('dugmeler baglantinin ICINDE degil', !hepsi(link.alt).some((x) => ['EpisodeCheckButton', 'TrackingCardMenu'].includes(x.tip)) && dugme && hepsi(a).some((x) => x.tip === 'TrackingCardMenu'));
  T.ok('dogru bolum isaretlenir, ekran okuyucu adi var', dugme.p.traktId === 7 && dugme.p.season === 2 && dugme.p.episode === 3 && dugme.p.serit && dugme.p.etiket.includes('Dark S02 | E03'));
  const b = c({ ...kart, season: 1, episode: 1 }, { grup: 'notStarted' });
  T.ok('baslanmamista S01 | E01 yazmaz, ad ve yil yazar', dinlenme(b).length === 0 && !/S01/.test(yazi(b)) && yazi(b).includes('2017'));
  T.ok('hesaplanan kartta dugme yok', !hepsi(c({ ...kart, isCalculating: true })).some((x) => x.tip === 'EpisodeCheckButton'));
  const s = c(kart, {}, { useBolumSeridi: { useBolumSeridi: () => ({ serit: { x: 1 }, ilerleyis: {} }) } });
  T.ok('serit acikken etiket gizli, dugme duruyor', dinlenme(s).length === 0 && hepsi(s).some((x) => x.tip === 'BolumSeridi') && hepsi(s).some((x) => x.tip === 'EpisodeCheckButton'));
  const z = c({ ...kart, bitti: true });
  T.ok('biten kart: baglanti ve dugme yok, bitis icerigi var', hepsi(z).some((x) => x.tip === 'BitisIcerigi') && !hepsi(z).some((x) => ['Link', 'EpisodeCheckButton'].includes(x.tip)));
}

T.H('Afis: yalniz ekrana yaklasinca istenir, yoksa ad yazar');
{
  const c = (p, m) => { const cagri = []; const l = ciz(El(ortam({ mock: { useEkranaYaklas: { useEkranaYaklas: (...a) => { cagri.push(a); m?.(a); } } } }).yukle('components/masaustu/Afis.tsx').default, { tur: 'movie', ad: 'Heat', ...p })); return { l, cagri }; };
  const uzak = c({ tmdbId: 5 });
  T.ok('uzaktaki kart afis istemez, yaklasmayi bekler', !hepsi(uzak.l).some((x) => x.tip === 'MediaPoster') && uzak.cagri[0][3] === true);
  T.ok('kimligi olmayan yapimda ad hemen yazar', yazi(c({}).l) === 'Heat');
  T.ok('ad fareyle gelince ikinci kez yazmaz (dinlenme isareti)', hepsi(c({}).l).some((x) => x.p?.dataSet?.ktDinlenme !== undefined));
  const ayni = ortam({ mock: { useEkranaYaklas: { useEkranaYaklas: (r, p, f, acik) => { if (acik) f(); } } } }).yukle('components/masaustu/Afis.tsx').default;
  ciz(El(ayni, { tur: 'movie', tmdbId: 5, ad: 'Heat' }));
  T.ok('bir kez gosterilen afis yeniden kurulunca beklemez', hepsi(ciz(El(ayni, { tur: 'movie', tmdbId: 5, ad: 'Heat' }))).some((x) => x.tip === 'MediaPoster' && x.p.yedek));

  const gozcu = []; let kapandi = 0;
  const kanca = (acik, kok = 'kutu') => { const kur = ortam({ etki: (f) => gozcu.push({ temizle: f() }) }, { IntersectionObserver: class { constructor(f, a) { gozcu.push({ f, a }); } observe() {} disconnect() { kapandi += 1; } } }).yukle('hooks/useEkranaYaklas.ts').useEkranaYaklas; let n = 0; gozcu.length = 0; kur({ current: { closest: (q) => (q === '[data-kt-kaydirma]' ? kok : null) } }, 200, () => { n += 1; }, acik); return () => n; };
  const say = kanca(true); const g = gozcu.find((x) => x.f);
  T.ok('gozcunun koku kaydirma kutusu (pay yalniz oyle isler)', g.a.root === 'kutu' && g.a.rootMargin === '200px 0px');
  g.f([{ isIntersecting: false }]); const once = say(); g.f([{ isIntersecting: true }]);
  T.ok('yalniz yaklasinca haber verir, sonra kapanir', once === 0 && say() === 1 && (gozcu.find((x) => x.temizle).temizle(), kapandi === 1));
  kanca(false); T.ok('afis istendikten sonra gozcu kurulmaz', !gozcu.some((x) => x.f));
  T.ok('kaydirma kutusu isaretli', oku('components/masaustu/MasaustuSayfa.tsx').includes("<ScrollView {...isaret({ ktKaydirma: '' })}"));

  const poster = (peek, p) => hepsi(ciz(El(ortam({ mock: { tmdbApi: { peekPosterCache: () => peek } } }).yukle('components/MediaPoster.tsx').default, { tmdbId: 5, title: 'Heat', ...p })));
  T.ok('afisi olmayan yapim: masaustunde verilen yedek, telefonda eski gorunum', poster({ hit: true, url: null }, { yedek: 'YEDEK' }).map((x) => x.yazi).filter(Boolean).join() === 'YEDEK' && poster({ hit: true, url: null }).some((x) => x.yazi === 'Heat'));
  T.ok('inmeyen resim yalniz yedek verilince izlenir', typeof poster({ hit: true, url: 'u' }, { yedek: 'Y' }).find((x) => x.tip === 'Image').p.onError === 'function' && poster({ hit: true, url: 'u' }).find((x) => x.tip === 'Image').p.onError === undefined);
}

T.H('Isaretlemede degismeyen kart yeniden cizilmez');
{
  const { ayniKart } = ortam().yukle('components/masaustu/ayniKart.ts');
  const f = () => {}; const k = (d = {}, p = {}) => ({ ad: 'A', onToggleDropped: f, data: { id: 1, episode: 2, tags: ['x'], ...d }, ...p });
  T.ok('ayni icerik, yeni nesne ve yeni tags dizisi: ayni', ayniKart(k(), k()));
  T.ok('bolum, etiket, bitis, ad ya da islev degisince cizilir', ![k({ episode: 3 }), k({ tags: ['y'] }), k({ bitti: true }), k({}, { ad: 'B' }), k({}, { onToggleDropped: () => {} })].some((y) => ayniKart(k(), y)));
  T.ok('iki kart da bu karsilastirmayla sarili', ['DiziAfisi', 'FilmAfisi'].every((d) => oku(`components/masaustu/${d}.tsx`).includes(`export default memo(${d}, ayniKart);`)));
}

T.H('Yaklasanlar: yayinlanmayan isaretlenemez');
{
  const c = (tur, data, isAired, text) => ciz(El(ortam({ mock: { useAirCountdown: { useAirCountdown: () => ({ text, isAired }) } } }).yukle('components/masaustu/YaklasanKarti.tsx').default, { tur, data }));
  const bolum = { id: 'x', rawTraktId: 5, showName: 'DARK', slug: 'dark', season: 1, episode: 2, title: 'B', rawDate: 1 };
  const film = { id: 6, title: 'HEAT', raw: { title: 'Heat' }, rawDate: 1, releaseDate: '1.1.2030' };
  const dugme = (l) => hepsi(l).some((x) => x.tip === 'EpisodeCheckButton' || (x.p?.role === 'button'));
  T.ok('gelecek bolum ve film: gun yazar, dugme yok', [c('show', bolum, false, '12 GUN'), c('movie', film, false, '12 GUN')].every((l) => !dugme(l) && /12 GUN/.test(yazi(l))));
  T.ok('yayinlaninca dugme gelir', dugme(c('show', bolum, true, '')) && dugme(c('movie', film, true, '')));
  T.ok('kart bolumu, ad diziyi acar', esit(hepsi(c('show', bolum, false, '1 GUN')).filter((x) => x.tip === 'Link').map((x) => x.p.href.split('/')[1]), ['episode', 'show']));
  T.ok('tablet kartinda da yayinlanmayan isaretlenemez', /!isFuture &&\n\s+!data\.isCalculating &&/.test(oku('components/EpisodeCard.web.tsx')));
}

T.H('Bos, hata, yukleniyor, misafir');
{
  const ekran = (dosya, { misafir = false, hazir = true, hata = false, dizi = [], film = [], yaklasan = false, aktarim = false } = {}) => {
    const kutuphane = { watchedShows: [], watchlistShows: dizi.map((x) => ({ show: { title: x.ad, year: 2020, ids: { trakt: x.id } } })), hasSyncError: hata, isMoviesLoading: false };
    const o = ortam({ mock: {
      AuthContext: { useAuth: () => ({ accessToken: misafir ? null : 'a', isGuest: misafir }) },
      LibraryContext: { useLibraryActions: () => ({}), useLibrarySelector: (s) => s(kutuphane) },
      useAktarimGorunumu: { useAktarimGorunumu: () => ({ aktarimSuruyor: aktarim }) },
      useDashboardData: { useDashboardData: () => ({ upcomingShows: [] }) },
      useKaymakYetenekleri: { useKaymakYetenekleri: () => ({ kutuphane: true }) },
      useKutuphaneHazir: { useKutuphaneHazir: () => hazir },
      useTrackingShows: { useTrackingShows: () => ({ categories: { upNext: [], paused: [], notStarted: dizi }, tasinan: null, isLoading: false, isEmpty: dizi.length === 0 }) },
      useMoviesDashboardData: { useMoviesDashboardData: () => ({ watchlistMoviesList: film, upcomingMovies: [] }) },
      useUpcomingTab: { useUpcomingTab: () => ({ activeTab: yaklasan ? 'yaklasan' : 'izleme', renderedTab: yaklasan ? 'yaklasan' : 'izleme' }) },
      DiziAfisi: { __esModule: true, default: 'DiziAfisi' }, FilmAfisi: { __esModule: true, default: 'FilmAfisi' },
    } });
    return hepsi(ciz(El(o.yukle(`screens/${dosya}.tsx`).default)));
  };
  const var_ = (l, tip) => l.filter((x) => x.tip === tip).length;
  for (const d of ['DizilerMasaustu', 'FilmlerMasaustu']) {
    T.ok(`${d}: misafir giris cagrisi gorur`, var_(ekran(d, { misafir: true }), 'LoginPaywall') === 1);
    T.ok(`${d}: ilk tur bitmeden bos denmez`, var_(ekran(d, { hazir: false }), 'BosKutuphane') === 0 && var_(ekran(d, { hazir: false }), 'SkeletonLoader') > 0);
    T.ok(`${d}: esitleme dustuyse hata ekrani, bos degil`, [false, true].every((yaklasan) => var_(ekran(d, { hata: true, yaklasan }), 'SyncErrorState') === 1 && var_(ekran(d, { hata: true, yaklasan }), 'BosKutuphane') === 0));
    T.ok(`${d}: aktarim surerken hata denmez; hatasizda bos ekran`, var_(ekran(d, { hata: true, aktarim: true }), 'SyncErrorState') === 0 && var_(ekran(d), 'BosKutuphane') === 1);
  }
  const dizi = Array.from({ length: 200 }, (_, i) => ({ id: i + 1, ad: 'D' + i, showName: 'D' + i }));
  const uzun = ekran('DizilerMasaustu', { dizi });
  T.ok('uzun liste parca parca cizilir, sayi tam yazar', var_(uzun, 'DiziAfisi') === 18 && uzun.some((x) => x.yazi === '200') && uzun.some((x) => x.yazi === 'grupTumu'));
  T.ok('ad buyuk harfli karttan degil kutuphaneden, yil dolu', (() => { const k = uzun.find((x) => x.tip === 'DiziAfisi').p; return k.ad === 'D0' && k.yil === 2020; })());
  T.ok('sigan grupta "Tumunu goster" yok', !ekran('DizilerMasaustu', { dizi: dizi.slice(0, 6) }).some((x) => x.yazi === 'grupTumu'));
  T.ok('hata varken dolu liste korunur', var_(ekran('DizilerMasaustu', { hata: true, dizi: dizi.slice(0, 2) }), 'DiziAfisi') === 2 && var_(ekran('FilmlerMasaustu', { hata: true, film: [{ id: 1 }] }), 'FilmAfisi') === 1);
  T.ok('tablet Filmler de hata ekranini gosterir', /\) : hata \? \(\n\s+<SyncErrorState onRetry=\{refreshLibrary\} \/>/.test(oku('app/(protected)/(tabs)/movies.web.tsx')));
}

T.H('Olculer ve fare/klavye kurallari');
{
  const { afisSutunu } = ortam().yukle('components/masaustu/olculer.ts');
  T.ok('sutun: 5 / 6 / 7', esit([1024, 1279, 1280, 1699, 1700].map(afisSutunu), [5, 5, 6, 6, 7]));
  const stil = oku('components/masaustu/MasaustuStili.tsx');
  T.ok('dugmeler :hover, klavye odagi ve dokunmatikte gorunur', stil.includes('[data-kt-kart]:hover [data-kt-ust] { opacity: 1; }') && stil.includes('[data-kt-kart]:has(:focus-visible) [data-kt-ust] { opacity: 1; }') && stil.includes('@media (any-pointer: coarse), (hover: none) { [data-kt-kart] [data-kt-ust="dugme"] { opacity: 1; } }'));
  const klasor = fs.readdirSync(path.join(KOK, 'components/masaustu')).map((f) => oku('components/masaustu/' + f)).join('\n');
  T.ok('fare JS olaylariyla izlenmez, tarayici sabitlemesi yok', !/onMouseEnter|onHoverIn|scrollSnap[A-Z]/.test(klasor));
  T.ok('detay sutunu ust cubuk kadar kisalir', oku('components/detail/DetailWebLayout.tsx').includes('calc(100vh - ${48 + UST_CUBUK}px)'));
  T.ok('misafir masaustunde Ayarlara profilden girer', /\{isDesktopWeb && \(\n\s+<TouchableOpacity\n\s+style=\{\[styles\.settingsButton, styles\.misafirAyarlari\]\}\n\s+onPress=\{\(\) => router\.push\('\/\(protected\)\/account'\)\}/.test(oku('app/(protected)/(tabs)/profile.web.tsx')));
}
T.bitir();
