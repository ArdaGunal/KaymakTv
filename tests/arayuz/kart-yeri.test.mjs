// ==========================================================================
// ARAYUZ — takip kartinin yeri (kullanici karari 2026-12-25)
// ==========================================================================
// Serit ekrandayken liste hic oynamaz (ayni noktaya ikinci basis baska diziyi
// isaretlemesin); sonuncusu kapaninca yukselen kart gorunur bicimde yukari
// kayar. Sira hesabi, kancalar ve web kaymasi GERCEK kaynaktan kosar.
// Cikti ASCII (tests/yardimci.js kurali).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { tsLoader } from '../ts-test-loader.mjs';
import yardimci from '../yardimci.js';

const KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const T = yardimci.baslat('ARAYUZ KART YERI (2026-12-25)', { kokOneki: 'arayuz-kart-yeri-' });
const oku = (p) => fs.readFileSync(path.join(KOK, p), 'utf8').replace(/\r\n/g, '\n');
const esit = (a, b) => JSON.stringify(a) === JSON.stringify(b);

const kart = (id, ek = {}) => ({ id, ...ek });
const liste = (upNext, notStarted = [], paused = []) => ({
  upNext: upNext.map((x) => (x.id ? x : kart(x))), paused: paused.map((x) => kart(x)), notStarted: notStarted.map((x) => kart(x)),
  caughtUp: [], upToDate: [], finished: [], hidden: [],
});
const idler = (k) => [k.upNext, k.paused, k.notStarted].map((b) => b.map((x) => x.id));

function ortam({ azalt = false } = {}) {
  let simdi = 0; let sayac = 0; const zaman = new Map();
  const saat = {
    setTimeout: (fn, ms = 0) => { zaman.set(++sayac, { fn, an: simdi + ms }); return sayac; },
    clearTimeout: (n) => { zaman.delete(n); },
  };
  const ilerle = (ms) => {
    const son = simdi + ms;
    for (;;) {
      const [n, z] = [...zaman].filter(([, x]) => x.an <= son).sort((a, b) => a[1].an - b[1].an)[0] ?? [];
      if (!n) break;
      zaman.delete(n); simdi = z.an; z.fn();
    }
    simdi = son;
  };
  let o = null;
  const hucre = (ilk) => { const i = o.i++; if (!(i in o.d)) o.d[i] = ilk(); return i; };
  const degisti = (a, b) => !a || b.some((y, j) => y !== a[j]);
  const etki = (fn, dep) => { const x = o; const i = hucre(() => null); if (degisti(x.d[i], dep)) { x.d[i] = dep; x.etki.push(fn); } };
  const react = {
    __esModule: true,
    default: { createElement: (tip, props, ...cocuk) => ({ tip, props: { ...props, cocuk } }), Component: class { constructor(p) { this.props = p; } } },
    useState: (v) => { const x = o; const i = hucre(() => v); return [x.d[i], (y) => { x.d[i] = y; }]; },
    useRef: (v) => o.d[hucre(() => ({ current: v }))],
    useMemo: (fn, dep) => { const x = o; const i = hucre(() => ({})); if (degisti(x.d[i].dep, dep)) x.d[i] = { dep, v: fn() }; return x.d[i].v; },
    useCallback: (fn) => o.d[hucre(() => fn)],
    useEffect: etki, useLayoutEffect: etki,
  };
  const bilesen = (fn) => { const x = { d: [], i: 0, etki: [] }; return (...a) => { o = x; x.i = 0; const s = fn(...a); const e = x.etki; x.etki = []; e.forEach((f) => f()); return s; }; };
  const zustand = { create: (kur) => {
    let s; const get = () => s; const set = (y) => { s = { ...s, ...y }; };
    s = kur(set, get);
    return Object.assign((sec) => sec(s), { getState: get, setState: set });
  } };
  const bitisler = { kayitlar: {} };
  const yukle = tsLoader(KOK, {
    react, zustand,
    'react-native': {
      View: 'View', Platform: { OS: 'android' }, StyleSheet: { create: (v) => v }, Easing: { inOut: (x) => x, cubic: 'c' },
      AccessibilityInfo: { isReduceMotionEnabled: () => ({ then: (f) => { f(azalt); return { catch: () => {} }; } }), addEventListener: () => {} },
      Animated: {
        Value: class { constructor(v) { this.v = v; } },
        timing: (d, a) => ({ d, a }),
        sequence: (l) => ({ start: (bit) => { let t = 0; for (const { d, a } of l) { t += a.duration; saat.setTimeout(() => { d.v = a.toValue; }, t); } saat.setTimeout(() => bit({ finished: true }), t); } }),
      },
    },
    '../store/bitisAniStore': {
      useBitisAniStore: (sec) => sec(bitisler),
      bitenKimlikler: (k, tur) => new Set(Object.keys(k).filter((x) => x.startsWith(`${tur}:`)).map((x) => Number(x.split(':')[1]))),
    },
  }, saat);
  return { yukle, ilerle, bilesen, bitisler, serit: yukle('store/bolumSeridiStore.ts').useBolumSeridiStore };
}

T.H('Sira hesabi');
{
  const { siraAl, sirayiTut, yukselenler, kaymaHesapla } = ortam().yukle('utils/kartSirasi.ts');
  const eski = siraAl(liste([1, 2, 3], [9]));
  const yeni = liste([kart(3, { episode: 2 }), 1, 2], [9]);
  const tutulan = sirayiTut(yeni, eski);
  T.ok('sira eski, kart verisi taze', esit(idler(tutulan), [[1, 2, 3], [], [9]]) && tutulan.upNext[2].episode === 2);
  T.ok('baslanmamis dizi isaretlenince kendi bolumunde bekler', esit(idler(sirayiTut(liste([9, 1, 2, 3]), eski)), [[1, 2, 3], [], [9]]));
  T.ok('listeden dusen cikar, yeni gelen kimseyi kaydirmadan sona eklenir', esit(idler(sirayiTut(liste([7, 3, 1], [9]), eski)), [[1, 3, 7], [], [9]]));
  T.ok('sira zaten ayniysa ayni nesne doner', (() => { const y = liste([1, 2, 3], [9]); return sirayiTut(y, eski) === y; })());
  T.ok('yukari cikan kart bildirilir', esit(yukselenler(eski, yeni, new Set([3])), { ids: [3] }));
  T.ok('bolum degistiren kart bildirilir', esit(yukselenler(eski, liste([9, 1, 2, 3]), new Set([9])), { ids: [9] }));
  T.ok('zaten basta olan kart icin animasyon yok', yukselenler(eski, liste([1, 2, 3], [9]), new Set([1])) === null);
  T.ok('listeden cikan (biten) kart icin animasyon yok', yukselenler(eski, liste([1, 2], [9]), new Set([3])) === null);

  const boy = { '#upNext': 60, 1: 142, 2: 142, 3: 160 };
  const a = ['#upNext', '1', '2', '3']; const b = ['#upNext', '3', '1', '2'];
  const f = kaymaHesapla(a, b, (s) => boy[s]);
  const yer = (l, s) => l.slice(0, l.indexOf(s)).reduce((t, x) => t + boy[x], 0);
  T.ok('her satir tam eski yerinden baslar (farkli boylarla)', b.every((s) => yer(b, s) + (f.get(s) ?? 0) === yer(a, s)));
  T.ok('baslik kimildamaz', !f.has('#upNext'));
  T.ok('olculmemis satir ortanca boyla sayilir', kaymaHesapla(a, b, (s) => (s === '2' ? undefined : boy[s])).get('3') === 142 + 160);
}

T.H('Serit ekrandayken liste oynamaz');
{
  const y = ortam();
  const s = y.serit.getState;
  const ciz = y.bilesen(y.yukle('hooks/useKartYeri.ts').useKartYeri);
  ciz(liste([1, 2, 3, 4]));
  s().kilitle(3);
  let r = ciz(liste([3, 1, 2, 4]));
  T.ok('kayit yazilirken bile yerinde (serit henuz yok)', esit(idler(r.categories)[0], [1, 2, 3, 4]) && !r.tasinan);
  s().kilidiBirak(3, 550); s().goster(3, { season: 1, episode: 1, adet: 1, kalan: 5 });
  y.ilerle(1500); r = ciz(liste([3, 1, 2, 4]));
  T.ok('serit boyunca yerinde', esit(idler(r.categories)[0], [1, 2, 3, 4]));
  s().kilitle(4); s().kilidiBirak(4, 550); s().goster(4, { season: 1, episode: 1, adet: 1, kalan: 5 });
  const son = liste([4, 3, 1, 2]); ciz(son);
  y.ilerle(600); r = ciz(son);
  T.ok('ilk serit kapandi, ikincisi acik: hala kimse oynamaz', !s().kayitlar[3] && esit(idler(r.categories)[0], [1, 2, 3, 4]) && !r.tasinan);
  y.ilerle(1500); r = ciz(son);
  T.ok('hepsi kapaninca gercek sira, iki kart da yukselen', esit(idler(r.categories)[0], [4, 3, 1, 2]) && esit([...r.tasinan.ids].sort(), [3, 4]));
  T.ok('kayma sirasinda basis kapali', s().kayiyor === true);
  y.ilerle(520);
  T.ok('kayma bitince acik', s().kayiyor === false);
  T.ok('sonraki veri tazelemesi animasyon uretmez', ciz(liste([1, 4, 3, 2])).tasinan === null);
}
{
  const y = ortam();
  const ciz = y.bilesen(y.yukle('hooks/useKartYeri.ts').useKartYeri);
  ciz(liste([1, 2])); y.serit.getState().kilitle(2); ciz(liste([2, 1]));
  y.serit.getState().kilidiBirak(2, 0); const r = ciz(liste([1, 2]));
  T.ok('kayit duserse sira ve animasyon yok', esit(idler(r.categories)[0], [1, 2]) && !r.tasinan && !y.serit.getState().kayiyor);
  y.bitisler.kayitlar = { 'show:2': { bitis: 1 } };
  T.ok('bitis aninda da yerinde durur', esit(idler(ciz(liste([2, 1])).categories)[0], [1, 2]));
  y.bitisler.kayitlar = { 'movie:1': { bitis: 1 } };
  T.ok('film bitisi dizi listesini tutmaz', esit(idler(ciz(liste([2, 1])).categories)[0], [2, 1]));
  y.serit.getState().kilitle(1); ciz(liste([2, 1]));
  y.yukle('services/auth/sessionEpoch.ts').oturumKusaginiIlerlet();
  const h = ciz(liste([1, 2]));
  T.ok('hesap degisince eski sira ve animasyon tasinmaz', esit(idler(h.categories)[0], [1, 2]) && !h.tasinan);
}

T.H('Telefon listesinin kaymasi');
for (const azalt of [false, true]) {
  const y = ortam({ azalt });
  const ciz = y.bilesen(y.yukle('hooks/useKartKaymasi.ts').useKartKaymasi);
  const a = ['#upNext', '1', '2', '3']; const b = ['#upNext', '3', '1', '2'];
  const { olc } = ciz(a, null); for (const s of a) olc(s, 100);
  const olay = { ids: [3] };
  const k = ciz(b, olay).kayma;
  if (azalt) { T.ok('hareketi azalt: kayma yok, yalniz kenar vurgusu', k.farklar.size === 0 && k.yukselen.has('3')); continue; }
  T.ok('kart eski yerinden baslar', k.farklar.get('3') === 200 && k.farklar.get('1') === -100 && k.ilerleyis.v === 0);
  T.ok('kayma ortasinda liste tazelenirse yarida kesilmez', (y.ilerle(200), ciz(b, null).kayma === k));
  y.ilerle(1100);
  T.ok('bitince donusum kaldirilir', ciz(b, null).kayma === null);
  const ikinci = { ids: [3] };
  T.ok('yeni olay yeniden kaydirir', !!ciz(b, ikinci).kayma);
  y.ilerle(1300);
  T.ok('olay ekranda kalsa da kayma bir kez oynar', ciz(b, ikinci).kayma === null);
}

T.H('Web kaymasi');
for (const azalt of [false, true]) {
  const y = ortam({ azalt });
  const { default: Kayma } = y.yukle('components/tracking/KartKaymasiWeb.tsx');
  const kok = {}; const kap = { parentElement: kok, scrollTop: 300, scrollLeft: 0, stil: {}, oynat: [], animate(k) { this.oynat.push(k); } };
  kap.style = { setProperty: (a, b) => { kap.stil[a] = b; }, removeProperty: (a) => { delete kap.stil[a]; } };
  const oge = (ad, top) => ({ dataset: { kart: ad }, parentElement: kap, top, oynat: [], animate(k) { this.oynat.push(k); }, firstElementChild: { oynat: [], animate(k) { this.oynat.push(k); } }, querySelector: () => null, getBoundingClientRect() { return { top: this.top, left: 0 }; } });
  const [e1, e2] = [oge('1', 0), oge('2', 140)];
  kok.querySelectorAll = () => [e1, e2];
  const c = new Kayma({ tasinan: null }); c.kok = kok;
  T.ok('olay yoksa olcum yok', c.getSnapshotBeforeUpdate({ tasinan: null }) === null);
  c.props = { tasinan: { ids: [2] } };
  const once = c.getSnapshotBeforeUpdate({ tasinan: null });
  e1.top = 140; e2.top = 0; kap.scrollTop = 0; // tarayici karti izleyip basa atti
  c.componentDidUpdate({}, {}, once);
  T.ok('liste kaydirildigi yerde kalir', kap.scrollTop === 300 && kap.stil['overflow-anchor'] === 'none');
  y.ilerle(520);
  T.ok('kaydirma capasi geri acilir', !('overflow-anchor' in kap.stil));
  const donusum = (e) => e.oynat.find((k) => k[0].transform)?.[0].transform;
  if (azalt) T.ok('hareketi azalt: kayma yok, vurgu var', !donusum(e1) && !donusum(e2) && e2.firstElementChild.oynat.length === 1);
  else T.ok('iki kart da eski yerinden baslar, yukselen onde ve vurgulu', donusum(e2) === 'translate(0px, 140px)' && donusum(e1) === 'translate(0px, -140px)'
    && e2.oynat.some((k) => k[0].zIndex) && !e1.oynat.some((k) => k[0].zIndex) && e2.firstElementChild.oynat.length === 1 && !e1.firstElementChild.oynat.length);
}

T.H('Baglanti');
T.ok('iki ekran da ekrandaki sirayi ve olayi alir', oku('hooks/useTrackingShows.ts').includes('useKartYeri(gercek)') && oku('screens/IndexMobile.tsx').includes('tasinan={tasinan}') && oku('app/(protected)/(tabs)/shows.web.tsx').includes('<KartKaymasiWeb tasinan={tasinan}>'));
const telefon = oku('components/tracking/TrackingAccordionList.tsx');
T.ok('telefon listesi hucreyi kaydirir ve o sirada RN karti izlemez', telefon.includes('CellRendererComponent={KayanHucre}') && telefon.includes('maintainVisibleContentPosition={hucreler.kayma ? undefined :'));
T.ok('bitis aninin ilk yarim saniyesinde karta basis sayfa acmaz', /if \(bitti && useBolumSeridiStore\.getState\(\)\.kilitler\[data\.id\]\) return;/.test(oku('components/EpisodeCardMobile.tsx')));
T.bitir();
