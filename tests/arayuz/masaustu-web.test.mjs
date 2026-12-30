// ==========================================================================
// ARAYUZ — masaustu web (WEB-ARAYUZ-1 ve 2): ust cubuk ve bes sekme
// ==========================================================================
// Bilesenler GERCEK kaynaktan kosar; yalniz ag/native parcalar yerine adlari
// yazan bos kutular konur. Cikti ASCII (tests/yardimci.js kurali).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { tsLoader } from '../ts-test-loader.mjs';
import yardimci from '../yardimci.js';

const KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const T = yardimci.baslat('ARAYUZ MASAUSTU WEB (2026-12-30)', { kokOneki: 'arayuz-masaustu-' });
const oku = (p) => fs.readFileSync(path.join(KOK, p), 'utf8').replace(/\r\n/g, '\n');
const esit = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// Gercek govdesi kosan moduller; gerisi ad tasiyan kutu.
const GERCEK = /(^|\/)(AfisKarti|YatayKart|KesfetAfisi|ListeAfisi|ListeDevami|SayfaAlti|UstArama|ustAramaStore|yatayGorsel|SekmeBasligi\.web|baglantilar|icerikOnbellekAnahtari|Afis|ayniKart|DiziAfisi|FilmAfisi|AfisGrubu|AfisIzgarasi|MasaustuSayfa|MasaustuStili|MasaustuIskelet|YaklasanKarti|YaklasanListesi|DizilerMasaustu|FilmlerMasaustu|olculer|sekmeYolu|useKademeliListe|filmIskeleti|gorunenBaslik|slugHelper|slugify|mobilePalette|useProfilRozeti|groupByDateGroup|useDetailLayout|diller[^/]*)$/;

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
      View: 'View', Text: 'Text', TextInput: 'TextInput', Dimensions: { get: () => ({ width: d.genislik }) }, Pressable: 'Pressable', ScrollView: 'ScrollView', TouchableOpacity: 'TouchableOpacity',
      Platform: { OS: d.os }, StyleSheet: { create: (v) => v, flatten: (v) => Object.assign({}, ...[v].flat(9).filter(Boolean)), absoluteFill: {}, absoluteFillObject: {} },
      useWindowDimensions: () => ({ width: d.genislik, height: 800 }),
    },
    'expo-router': { Link: 'Link', useRootNavigationState: () => d.gezinti, useRouter: () => d.yonlendir ?? {}, usePathname: () => d.yol, useSegments: () => d.parca },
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
  const grafik = [];
  const belge = { documentElement: {} };
  const cubuk = (ek = {}) => {
    const { oturum = 'uye' } = ek;
    const o = ortam({ etki: (f) => f(), ...ek, mock: {
      AuthContext: { useAuth: () => ({ accessToken: oturum === 'uye' ? 'a' : null, isGuest: oturum === 'misafir' }) },
      followStore: { useFollowStore: (s) => s({ incomingRequestCount: ek.istek ?? 0, fetchFollowGraph: async (zorla) => { grafik.push(zorla); } }) },
      notificationInbox: { inboxBelongsTo: () => true, useNotificationInbox: (s) => s({ unread: ek.okunmamis ?? 0 }) },
      UstArama: { __esModule: true, default: 'UstArama' },
    } }, { document: belge });
    return ciz(El(o.yukle('components/masaustu/UstCubuk.web.tsx').default));
  };
  const baglar = (l) => hepsi(l).filter((x) => x.tip === 'Link');
  const adresler = (l) => baglar(l).map((x) => x.p.href);
  const ic = cubuk();
  T.ok('logo, dort sekme, zil ve profil; arama kutusu var', /\sKaymakTV shows movies feed explore$/.test(yazi(ic)) && esit(adresler(ic), ['/shows', '/shows', '/movies', '/feed', '/explore', '/notifications', '/profile']) && hepsi(ic).some((x) => x.tip === 'UstArama'));
  T.ok('misafir: sekmeler ve Giris Yap, zil ve profil yok', esit(adresler(cubuk({ oturum: 'misafir' })), ['/shows', '/shows', '/movies', '/feed', '/explore', '/(public)/settings']));
  T.ok('oturumsuz ziyaretci: yalniz logo ve Giris Yap', (() => { const l = cubuk({ oturum: 'yok', yol: '/show/1-x', parca: ['show', '[id]'] }); return esit(adresler(l), ['/', '/(public)/settings']) && /\sKaymakTV common:login$/.test(yazi(l)) && !hepsi(l).some((x) => x.tip === 'UstArama'); })());
  T.ok('sayfa dili bildirilir (buyuk harf kurali)', belge.documentElement.lang === 'tr');
  T.ok('bekleyen istek sayisi acilista okunur, onbellege takilmaz', grafik.length > 0 && grafik.every((x) => x === true));
  T.ok('sekmeler arasinda duz gecis (dismissTo sekme gezgininde bosa gider)', baglar(ic).every((x) => !x.p.dismissTo));
  const kok = (...routes) => ({ routes: [{ name: '__root', state: { routes } }] });
  const arkada = kok({ name: '(protected)', state: { routes: [{ name: '(tabs)' }] } }, { name: 'movie/[id]' });
  const detay = cubuk({ yol: '/movie/5-y', parca: ['movie', '[id]'], gezinti: arkada });
  T.ok('detaydan sekmeye donus acik listeyi kullanir; zil ustune acilir', baglar(detay).every((x) => (x.p.href === '/notifications' ? x.p.push && !x.p.dismissTo : x.p.dismissTo === true)));
  T.ok('dogrudan baglantida duz gecis (geri siteden cikarmaz)', [undefined, kok({ name: 'movie/[id]' }), kok({ name: '(protected)' })].every((gezinti) => baglar(cubuk({ yol: '/movie/5-y', parca: ['movie', '[id]'], gezinti })).every((x) => !x.p.dismissTo))
    && baglar(cubuk({ yol: '/account', parca: ['(protected)', 'account'], gezinti: kok({ name: '(protected)', state: { routes: [{ name: 'account' }] } }) })).every((x) => !x.p.dismissTo));
  T.ok('sekmede arkada sekmeler olsa da duz gecis', baglar(cubuk({ gezinti: arkada })).every((x) => !x.p.dismissTo));
  const secili = (l) => hepsi(l).filter((x) => x.p?.['aria-current'] === 'page').map((x) => x.p['aria-label']);
  T.ok('detayda Filmler, profilde profil resmi secili', esit(secili(detay), ['movies']) && esit(secili(cubuk({ yol: '/profile' })), ['profile']));
  const zil = (ek) => hepsi(cubuk(ek)).find((x) => /^(bildirimRozeti|common:notifications)/.test(x.p?.['aria-label'] ?? ''));
  T.ok('zil: bildirim + istek toplami, 99 ustu 99+', yazi([zil({ istek: 2, okunmamis: 3 })]) === '5' && zil({ istek: 60, okunmamis: 60 }).p['aria-label'] === 'bildirimRozeti(99+)' && yazi([zil({})]) === '');
  T.ok('1023 ve telefon uygulamasinda cizilmez', cubuk({ genislik: 1023 }).length === 0 && ortam().yukle('components/masaustu/UstCubuk.tsx').default() === null);
  T.ok('yan menu yalniz masaustu webde kalkar', oku('app/(protected)/(tabs)/_layout.tsx').includes('{!isMobile && !isDesktopWeb && <Sidebar />}') && oku('app/_layout.tsx').includes('<UstCubuk />'));
}

T.H('Ust cubuktaki arama');
{
  const kutu = (metin, kesfette = false) => {
    const tuslar = []; const aranan = [];
    const o = ortam({ etki: (f) => f(), mock: { ustAramaStore: { useUstAramaStore: (s) => s({ metin, yaz: () => {} }) } } }, { window: { addEventListener: (_, f) => tuslar.push(f), removeEventListener: () => {} } });
    const l = ciz(El(o.yukle('components/masaustu/UstArama.tsx').default, { kesfette, onAra: () => aranan.push(1) }));
    return { l, giris: hepsi(l).find((x) => x.tip === 'TextInput').p, aranan, bas: (e) => { let durdu = false; tuslar[0]({ key: 'k', preventDefault: () => { durdu = true; }, ...e }); return durdu; } };
  };
  const k = kutu('dark');
  T.ok('Ctrl+K ve Cmd+K yakalanir; duz k, Ctrl+Shift+K, Ctrl+J birakilir', k.bas({ ctrlKey: true }) && k.bas({ metaKey: true, key: 'K' }) && !k.bas({}) && !k.bas({ ctrlKey: true, shiftKey: true }) && !k.bas({ ctrlKey: true, key: 'j' }));
  k.giris.onSubmitEditing(); const bos = kutu('  '); bos.giris.onSubmitEditing();
  T.ok('Enter arar, bos metinde aramaz', k.aranan.length === 1 && bos.aranan.length === 0);
  let oturumDegisti = () => {}; let durum;
  const { useUstAramaStore } = ortam({ mock: {
    zustand: { create: (kur) => { const set = (p) => { durum = { ...durum, ...p }; }; durum = kur(set); return { getState: () => durum, setState: set }; } },
    sessionEpoch: { onOturumKusagiDegisti: (f) => { oturumDegisti = f; } },
  } }).yukle('store/ustAramaStore.ts');
  useUstAramaStore.getState().yaz('dark'); const yazili = useUstAramaStore.getState().metin; oturumDegisti();
  T.ok('oturum degisince arama yazisi silinir (sonraki kisi gormez)', yazili === 'dark' && useUstAramaStore.getState().metin === '');
  T.ok('Kesfet disinda Enter ipucu yazar', yazi(k.l) === 'Enter' && yazi(kutu('dark', true).l) === '' && yazi(kutu('').l) === 'Ctrl K');
}

T.H('Tarayici sekmesinin basligi');
{
  const belge = { title: 'KaymakTV' }; let odakta = true; let temizle;
  const { default: B } = ortam({ etki: (f) => { temizle = f(); }, mock: { '@react-navigation/native': { useIsFocused: () => odakta } } }, { document: belge }).yukle('components/SekmeBasligi.web.tsx');
  B({ ad: 'Dark' }); const once = belge.title; temizle();
  T.ok('odakta adi yazar, cikinca geri alir', once === 'Dark · KaymakTV' && belge.title === 'KaymakTV');
  B({ ad: 'Dark' }); belge.title = 'Heat · KaymakTV'; temizle();
  T.ok('sonra gelen sayfanin basligini ezmez', belge.title === 'Heat · KaymakTV');
  odakta = false; belge.title = 'KaymakTV'; B({ ad: 'Dark' }); odakta = true; B({});
  T.ok('odakta degilse ya da ad yoksa dokunmaz', belge.title === 'KaymakTV');
  T.ok('dizi, film ve bolum sayfasinda da var', oku('components/MediaHero.tsx').includes('<SekmeBasligi ad={gorunenBaslik(data, i18n.language)} />') && oku('app/episode/[id].tsx').split('<SekmeBasligi ').length === 3);
}

T.H('Ekran secimi: 1024 alti eski ekran');
for (const [dosya, yeni, eski] of [['shows', 'DizilerMasaustu', 'DizilerTablet'], ['movies', 'FilmlerMasaustu', 'FilmlerTablet']]) {
  const sec = (ek) => ortam(ek).yukle(`app/(protected)/(tabs)/${dosya}.web.tsx`).default().tip.name;
  T.ok(`${dosya}: 1024 ve ustu yeni`, sec({ genislik: 1024 }) === yeni && sec({ genislik: 1920 }) === yeni);
  T.ok(`${dosya}: 375, 767, 1023 eski`, [375, 767, 1023].every((g) => sec({ genislik: g }) === eski));
}
for (const [dosya, yeni, eski] of [['explore.tsx', 'KesfetMasaustu', 'KesfetEkrani'], ['feed.tsx', 'AkisMasaustu', 'AkisEkrani'], ['profile.web.tsx', 'ProfilMasaustu', 'ProfilEkrani']]) {
  const sec = (ek, oturum = { accessToken: 'a', isGuest: false }) => { const { tip } = ortam({ ...ek, mock: { AuthContext: { useAuth: () => oturum } } }).yukle(`app/(protected)/(tabs)/${dosya}`).default(); return tip.name ?? tip; };
  T.ok(`${dosya}: 1024 ve ustu yeni; 375, 767, 1023 ve telefon uygulamasi eski`, [1024, 1920].every((genislik) => sec({ genislik }) === yeni) && [375, 767, 1023].every((genislik) => sec({ genislik }) === eski) && sec({ os: 'android', genislik: 1366 }) === eski);
  if (dosya.startsWith('profile')) T.ok('misafir profilde eski giris cagrisi', sec({}, { accessToken: null, isGuest: true }) === eski);
}
T.ok('telefon paketine masaustu ekrani girmez', ['KesfetMasaustu', 'AkisMasaustu'].every((d) => /return null;/.test(oku(`screens/${d}.tsx`)) && !/import/.test(oku(`screens/${d}.tsx`))) && !/import/.test(oku('components/SekmeBasligi.tsx')));

T.H('Dizi karti');
{
  const kart = { id: 7, showName: 'DARK', season: 2, episode: 3, title: 'Hayaletler', tmdbId: 9, slug: 'dark', readyToWatch: true };
  const mock = { useBolumSeridi: { useBolumSeridi: () => ({ serit: null, ilerleyis: {} }) }, progressBarColor: { getProgressBarColor: () => 'mavi', ilerlemeYuzdesi: () => 62.6 } };
  const c = (data, ek = {}, m = {}) => ciz(El(ortam({ mock: { ...mock, ...m } }).yukle('components/masaustu/DiziAfisi.tsx').default, { data, grup: 'upNext', ad: 'Dark', yil: 2017, onToggleDropped: () => {}, ...ek }));
  const altinda = (l, k) => l.flatMap((x) => [...(x.p?.dataSet?.ktUst !== undefined ? hepsi(x.alt).filter(k) : []), ...altinda(x.alt, k)]);
  const tikMi = (x) => x.tip === 'EpisodeCheckButton';
  const a = c(kart);
  T.ok('yatay kart: bolum, ad, bolum adi ve ✓ fare beklemeden gorunur', ['S02 | E03', 'Dark', 'Hayaletler'].every((x) => yazi(a).includes(x)) && !altinda(a, (x) => tikMi(x) || /S02|Dark|Hayaletler/.test(x.yazi ?? '')).length && hepsi(a).some(tikMi));
  T.ok('fareyle yuzde ve menu', altinda(a, (x) => x.yazi === 'watchedPercent(63)').length === 1 && altinda(a, (x) => x.tip === 'TrackingCardMenu').length === 1);
  T.ok('gorsel yatay istenir, ilerleme cubugu var', hepsi(a).find((x) => x.tip === 'ProgressBar').p.percentage === 62.6 && oku('components/masaustu/YatayKart.tsx').includes('ad={k.ad} yatay />'));
  const link = hepsi(a).find((x) => x.tip === 'Link'); const dugme = hepsi(a).find((x) => x.tip === 'EpisodeCheckButton');
  T.ok('kart dizi sayfasini acar', link.p.href.startsWith('/show/7-dark') && link.p.href.endsWith('?tmdbId=9'));
  T.ok('dugmeler baglantinin ICINDE degil', !hepsi(link.alt).some((x) => ['EpisodeCheckButton', 'TrackingCardMenu'].includes(x.tip)) && dugme && hepsi(a).some((x) => x.tip === 'TrackingCardMenu'));
  T.ok('dogru bolum isaretlenir, ekran okuyucu adi var', dugme.p.traktId === 7 && dugme.p.season === 2 && dugme.p.episode === 3 && dugme.p.serit && dugme.p.etiket.includes('Dark S02 | E03'));
  const b = c({ ...kart, season: 1, episode: 1 }, { grup: 'notStarted' });
  T.ok('baslanmamista afis: S01 | E01 yazmaz; ad ve yil altinda, ✓ fareyle', yazi(b) === 'Dark 2017' && altinda(b, tikMi).length === 1 && !hepsi(b).some((x) => x.tip === 'ProgressBar'));
  T.ok('hesaplanan kartta dugme yok', !hepsi(c({ ...kart, isCalculating: true })).some((x) => x.tip === 'EpisodeCheckButton'));
  const s = c(kart, {}, { useBolumSeridi: { useBolumSeridi: () => ({ serit: { x: 1 }, ilerleyis: {} }) } });
  T.ok('serit acikken bolum etiketi gizli, dugme duruyor', !/S02|watchedPercent/.test(yazi(s)) && hepsi(s).some((x) => x.tip === 'BolumSeridi') && hepsi(s).some((x) => x.tip === 'EpisodeCheckButton'));
  const z = c({ ...kart, bitti: true });
  T.ok('biten kart: baglanti ve dugme yok, bitis icerigi var', hepsi(z).some((x) => x.tip === 'BitisIcerigi') && !hepsi(z).some((x) => ['Link', 'EpisodeCheckButton'].includes(x.tip)));
}

T.H('Afis: yalniz ekrana yaklasinca istenir, yoksa ad yazar');
{
  const c = (p, m) => { const cagri = []; const l = ciz(El(ortam({ mock: { useEkranaYaklas: { useEkranaYaklas: (...a) => { cagri.push(a); m?.(a); } } } }).yukle('components/masaustu/Afis.tsx').default, { tur: 'movie', ad: 'Heat', ...p })); return { l, cagri }; };
  const uzak = c({ tmdbId: 5 });
  T.ok('uzaktaki kart afis istemez, yaklasmayi bekler', !hepsi(uzak.l).some((x) => x.tip === 'MediaPoster') && uzak.cagri[0][3] === true);
  T.ok('kimligi olmayan yapimda simge durur, ad iki kez yazmaz', hepsi(c({}).l).some((x) => x.tip === 'Film') && hepsi(c({ tur: 'show' }).l).some((x) => x.tip === 'Tv') && yazi(c({}).l) === '');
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

T.H('Yatay gorsel: afisle ayni sorgudan, bir kez');
{
  const kur = (cevap) => { const istek = []; const disk = new Map(); const o = ortam({ mock: {
    tmdbApi: { fetchFromTmdb: async (yol, p) => { istek.push([yol, p]); const v = cevap(istek.length); if (v instanceof Error) throw v; return { data: v }; } },
    cacheManager: { cacheManager: { get: async (k) => disk.get(k) ?? null, set: async (k, v) => { disk.set(k, v); } } }, cacheTTL: { CACHE_TTL: {} },
  } }); return { istek, disk, ...o.yukle('services/yatayGorsel.ts') }; };
  const a = kur(() => ({ backdrop_path: '/b.jpg', poster_path: '/p.jpg' }));
  const iki = await Promise.all([a.diziYatayGorseli(9, 'tr'), a.diziYatayGorseli(9, 'tr')]);
  T.ok('yatay gorsel; ayni anda iki kart tek istek', iki.every((x) => x === 'https://image.tmdb.org/t/p/w780/b.jpg') && a.istek.length === 1 && a.disk.size === 1);
  T.ok('sorgu getShowPoster ile ayni (sunucudaki kayit ortak)', esit(a.istek[0], ['/tv/9', { language: 'tr-TR' }]) && /fetchFromTmdb\(`\/tv\/\$\{tmdbId\}`, \{\s+language: yerelEtiket\(/.test(oku('services/tmdbApi.ts')));
  T.ok('bilinen gorsel beklemeden doner', a.eldekiYatayGorsel(9, 'tr') === iki[0] && a.eldekiYatayGorsel(8, 'tr') === undefined);
  T.ok('yatayi yoksa afis', (await kur(() => ({ backdrop_path: null, poster_path: '/p.jpg' })).diziYatayGorseli(9, 'tr')) === 'https://image.tmdb.org/t/p/w500/p.jpg');
  const h = kur((n) => (n === 1 ? new Error('ag') : { backdrop_path: '/b.jpg' }));
  T.ok('dusen istek «yok» sayilmaz, sonra yeniden denenir', (await h.diziYatayGorseli(9, 'tr')) === null && h.eldekiYatayGorsel(9, 'tr') === undefined && /b\.jpg$/.test(await h.diziYatayGorseli(9, 'tr')));
}

T.H('Kesfet afisi ve devami');
{
  const media = { title: 'Dark', year: 2017, rating: 8.7, ids: { trakt: 7, tmdb: 9, slug: 'dark' } };
  const c = (durum = {}) => { const ekle = []; const l = ciz(El(ortam({ mock: { followStatus: { getMediaFollowStatus: () => durum }, useListeyeEkle: { useListeyeEkle: () => () => ekle.push(1) }, formatRating: { formatRating: () => '4.4' } } }).yukle('components/masaustu/KesfetAfisi.tsx').default, { tur: 'show', media })); return { l, ekle, dugme: hepsi(l).find((x) => x.p?.role === 'button') }; };
  const isaretler = (l) => hepsi(l).filter((x) => x.p?.dataSet?.ktTik !== undefined).map((x) => x.p.dataSet.ktUst);
  const yeni = c();
  T.ok('gercek baglanti; ad, yil, puan yazar', hepsi(yeni.l).find((x) => x.tip === 'Link').p.href === '/show/7-dark?tmdbId=9' && ['Dark', '2017', '4.4'].every((x) => yazi(yeni.l).includes(x)));
  yeni.dugme.p.onPress();
  T.ok('+ fareyle cikar ve listeye ekler', esit(isaretler(yeni.l), ['dugme']) && yeni.dugme.p['aria-label'].endsWith('addToWatchlist') && yeni.ekle.length === 1);
  T.ok('listedeki yapimda ✓ hep gorunur; izlenmis yapim cikarilamaz', esit(isaretler(c({ isWatchlisted: true, isFollowing: true }).l), [undefined]) && c({ isWatched: true, isFollowing: true }).dugme.p.disabled === true);
  const devam = (dustu) => { let tekrar = 0; const l = hepsi(ciz(El(ortam({ mock: { DevamIsareti: { __esModule: true, default: 'DevamIsareti' } } }).yukle('components/masaustu/ListeDevami.tsx').default, { adet: 7, dustu, yukleniyor: false, onDevam: () => {}, onTekrar: () => { tekrar += 1; } }))); return { l, bas: () => { l.find((x) => x.p?.role === 'button').p.onPress(); return tekrar; } }; };
  T.ok('dusen sayfa kendiliginden denenmez, dugmeyle denenir', devam(false).l.some((x) => x.tip === 'DevamIsareti') && !devam(true).l.some((x) => x.tip === 'DevamIsareti') && devam(true).bas() === 1);

  const cagri = []; const bitir = []; const kanca = (ek = {}) => ortam({ mock: { AuthContext: { useAuth: () => ({ isGuest: !!ek.misafir }) }, LibraryContext: { useLibraryActions: () => ({ toggleWatchlistStatus: (...a) => { cagri.push(a); return new Promise((r, d) => { bitir.push(ek.dus ? d : r); }); } }) }, useMisafirGirisIste: { useMisafirGirisIste: () => () => cagri.push('giris') }, sessionEpoch: { oturumKorumasiniAl: () => () => true }, eylemHatasi: { eylemHatasiniBildir: () => cagri.push('hata') } } }).yukle('hooks/useListeyeEkle.ts');
  const kur = (ek) => { const { useListeyeEkle } = kanca(ek); return useListeyeEkle({ media, type: 'show', isWatchlisted: false, isWatched: !!ek?.izlendi }); };
  void kur({ misafir: true })(); void kur({ izlendi: true })();
  T.ok('misafire giris sorulur, izlenmis yapima dokunulmaz', esit(cagri, ['giris']));
  const ekle = kur({ dus: true }); const ilk = ekle(); void ekle(); bitir.forEach((b) => b(new Error('ag'))); await ilk;
  T.ok('cift basis tek yazim; hata soylenir', cagri.filter(Array.isArray).length === 1 && cagri.at(-1) === 'hata');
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
  const ekran = (dosya, { misafir = false, hazir = true, hata = false, izlenen = [], ara = [], dizi = [], film = [], yaklasan = false, aktarim = false } = {}) => {
    const kutuphane = { watchedShows: [], watchlistShows: dizi.map((x) => ({ show: { title: x.ad, year: 2020, ids: { trakt: x.id } } })), hasSyncError: hata, isMoviesLoading: false };
    const o = ortam({ mock: {
      AuthContext: { useAuth: () => ({ accessToken: misafir ? null : 'a', isGuest: misafir }) },
      LibraryContext: { useLibraryActions: () => ({}), useLibrarySelector: (s) => s(kutuphane) },
      useAktarimGorunumu: { useAktarimGorunumu: () => ({ aktarimSuruyor: aktarim }) },
      useDashboardData: { useDashboardData: () => ({ upcomingShows: [] }) },
      useKaymakYetenekleri: { useKaymakYetenekleri: () => ({ kutuphane: true }) },
      useKutuphaneHazir: { useKutuphaneHazir: () => hazir },
      useTrackingShows: { useTrackingShows: () => ({ categories: { upNext: izlenen, paused: ara, notStarted: dizi }, tasinan: null, isLoading: false, isEmpty: dizi.length + izlenen.length === 0 }) },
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
  const iki = ekran('DizilerMasaustu', { izlenen: dizi, ara: dizi.slice(0, 40) });
  const sayGrup = (g) => iki.filter((x) => x.tip === 'DiziAfisi' && x.p.grup === g).length;
  T.ok('aktif izlenenler iki sira durur, ara verilenler yana kayar', sayGrup('upNext') === 6 && sayGrup('paused') === 9 && iki.filter((x) => x.p?.dataSet?.ktKayan !== undefined).map((x) => [x.p.style].flat(9).some((y) => y?.gridAutoFlow === 'column')).join() === 'false,true');
  T.ok('misafirde sayfanin zemini gorunur (koyu katman yok)', ekran('DizilerMasaustu', { misafir: true }).find((x) => x.tip === 'LoginPaywall').p.saydam === true);
  const raf = hepsi(ciz(El(ortam().yukle('components/masaustu/AfisGrubu.tsx').default, { anahtar: 'x', baslik: 'Diziler', liste: dizi.slice(0, 2), sayi: 640, tumu: '/library/shows', ciz: () => null })));
  T.ok('profil rafi: gercek sayi, «Tumunu goster» sayfaya gider', raf.some((x) => x.yazi === '640') && raf.find((x) => x.tip === 'Link').p.href === '/library/shows' && !raf.some((x) => x.p?.['aria-expanded'] !== undefined));
  T.ok('hata varken dolu liste korunur', var_(ekran('DizilerMasaustu', { hata: true, dizi: dizi.slice(0, 2) }), 'DiziAfisi') === 2 && var_(ekran('FilmlerMasaustu', { hata: true, film: [{ id: 1 }] }), 'FilmAfisi') === 1);
  T.ok('tablet Filmler de hata ekranini gosterir', /\) : hata \? \(\n\s+<SyncErrorState onRetry=\{refreshLibrary\} \/>/.test(oku('app/(protected)/(tabs)/movies.web.tsx')));
}

T.H('Olculer ve fare/klavye kurallari');
{
  const { afisSutunu, yatayKartSutunu, kartEni } = ortam().yukle('components/masaustu/olculer.ts');
  T.ok('sutun: 5 / 6 / 7', esit([1024, 1279, 1280, 1699, 1700].map(afisSutunu), [5, 5, 6, 6, 7]));
  T.ok('yatay kart: 3, 1400 ve ustu 4; en izgarayla ayni', esit([1024, 1399, 1400, 1920].map(yatayKartSutunu), [3, 3, 4, 4]) && kartEni(1440, 6) === 206 && kartEni(1920, 7) === 186);
  const stil = oku('components/masaustu/MasaustuStili.tsx');
  T.ok('dugmeler :hover, klavye odagi ve dokunmatikte gorunur', stil.includes('[data-kt-kart]:hover [data-kt-ust] { opacity: 1; }') && stil.includes('[data-kt-kart]:has(:focus-visible) [data-kt-ust] { opacity: 1; }') && stil.includes('@media (any-pointer: coarse), (hover: none) { [data-kt-kart] [data-kt-ust="dugme"] { opacity: 1; } }'));
  T.ok('sayfa alti: yedi baglanti, sosyal medya yeni sekmede', (() => { const l = hepsi(ciz(El(ortam({ mock: { constants: { ILETISIM_EPOSTA: 'd@k' } } }).yukle('components/masaustu/SayfaAlti.tsx').default))).filter((x) => x.tip === 'Link'); return l.length === 7 && esit(l.filter((x) => x.p.target === '_blank').map((x) => new URL(x.p.href).hostname), ['www.instagram.com', 'www.tiktok.com']) && l.some((x) => x.p.href === 'mailto:d@k'); })());
  const klasor = fs.readdirSync(path.join(KOK, 'components/masaustu')).map((f) => oku('components/masaustu/' + f)).join('\n');
  T.ok('fare JS olaylariyla izlenmez, tarayici sabitlemesi yok', !/onMouseEnter|onHoverIn|scrollSnap[A-Z]/.test(klasor));
  T.ok('detay sutunu ust cubuk kadar kisalir', oku('components/detail/DetailWebLayout.tsx').includes('calc(100vh - ${48 + UST_CUBUK}px)'));
  T.ok('misafir masaustunde Ayarlara profilden girer', /\{isDesktopWeb && \(\n\s+<TouchableOpacity\n\s+style=\{\[styles\.settingsButton, styles\.misafirAyarlari\]\}\n\s+onPress=\{\(\) => router\.push\('\/\(protected\)\/account'\)\}/.test(oku('app/(protected)/(tabs)/profile.web.tsx')));
}
T.bitir();
