import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { tsLoader } from '../ts-test-loader.mjs';
import yardimci from '../yardimci.js';

// v1.0.4 UI · Sekmeler arası geçiş: seçiciye art arda basınca ve parmakla kaydırınca.
// Olay sırası Android'in kendi kodundan: yeni geçiş eskisini iptal eder, iptal de
// `onMomentumScrollEnd` yollar (ReactScrollViewHelper.dispatchMomentumEndOnAnimationEnd).
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const T = yardimci.baslat('KAYDIRMALI SEKMELER (v1.0.4)', { kokOneki: 'kaydirmali-sekmeler-' });
const G = 400;

function sahteOrtam(kaydirici) {
  const hucre = []; let i = 0; let etkiler = [];
  const degisti = (a, b) => !a || !b || a.some((x, k) => !Object.is(x, b[k]));
  const react = {
    useState: (ilk) => { const k = i++; if (!(k in hucre)) hucre[k] = ilk; return [hucre[k], (v) => { hucre[k] = typeof v === 'function' ? v(hucre[k]) : v; }]; },
    useRef: (ilk) => { const k = i++; if (!(k in hucre)) hucre[k] = { current: ilk }; return hucre[k]; },
    useCallback: (f) => f,
    useMemo: (f) => f(),
    useEffect: (f, d) => { const k = i++; if (degisti(hucre[k], d)) { hucre[k] = d; etkiler.push(f); } },
    createElement: (tur, ozellik, ...cocuk) => ({ tur, ozellik: { ...ozellik, cocuk } }),
  };
  react.default = react;
  const oge = (tur, ozellik) => ({ tur, ozellik: { ...ozellik, cocuk: [].concat(ozellik.children ?? []) } });
  class Deger { constructor(v) { this.v = v; } setValue(v) { this.v = v; } interpolate() { return this; } }
  const mock = {
    react, 'react/jsx-runtime': { jsx: oge, jsxs: oge, Fragment: 'Fragment' },
    'react-native': {
      Animated: { Value: Deger, ScrollView: 'Kaydirici', View: 'View', event: () => () => {}, multiply: () => 0 },
      Platform: { OS: 'android' }, StyleSheet: { create: (s) => s }, View: 'View', Text: 'Text', Pressable: 'Pressable', ScrollView: 'ScrollView',
    },
    './SekmeSecici': { default: 'SekmeSecici', __esModule: true },
    '../constants/mobilePalette': { MOBILE_PALETTE: {} },
  };
  const ciz = (f) => {
    i = 0; const agac = f(); 
    const k = bul(agac, 'Kaydirici'); if (k?.ozellik.ref) k.ozellik.ref.current = kaydirici;
    const e = etkiler; etkiler = []; e.forEach((x) => x());
    return agac;
  };
  return { mock, ciz };
}
function bul(d, tur) {
  if (!d || typeof d !== 'object') return null;
  if (Array.isArray(d)) { for (const x of d) { const b = bul(x, tur); if (b) return b; } return null; }
  return d.tur === tur ? d : bul(d.ozellik?.cocuk, tur);
}
function hepsi(d, tur, kap = []) {
  if (Array.isArray(d)) d.forEach((x) => hepsi(x, tur, kap));
  else if (d && typeof d === 'object') { if (d.tur === tur) kap.push(d); hepsi(d.ozellik?.cocuk, tur, kap); }
  return kap;
}

/** Android'in sayfa kaydırıcısı: aynı anda tek geçiş, yenisi eskisini iptal eder. */
function kur(ilk = 'a') {
  let secili = ilk; let x = 0; let gecis = null; const olaylar = []; const secimler = [];
  const oturdu = () => olaylar.push(x);
  const kaydirici = { scrollTo: ({ x: h, animated }) => {
    if (!animated) { x = h; return; }
    if (gecis !== null) oturdu();
    gecis = h;
  } };
  const { mock, ciz } = sahteOrtam(kaydirici);
  const Pager = tsLoader(root, mock)('components/KaydirmaliSekmeler.tsx').default;
  const ozellik = () => ({ secenekler: ['a', 'b', 'c'].map((key) => ({ key, label: key })), secili, onSec: (k) => { secimler.push(k); secili = k; }, renderSayfa: (_k, _g, konum) => { sonKonum = konum; return null; } });
  let agac;
  let sonKonum = null;
  const tazele = () => { agac = ciz(() => Pager(ozellik())); };
  const k = () => bul(agac, 'Kaydirici').ozellik;
  const bosalt = () => { while (olaylar.length) { k().onMomentumScrollEnd({ nativeEvent: { contentOffset: { x: olaylar.shift() } } }); tazele(); } };
  tazele();
  hepsi(agac, 'View').find((v) => v.ozellik.onLayout).ozellik.onLayout({ nativeEvent: { layout: { width: G } } });
  tazele();
  return {
    bas: (key) => { secili = key; tazele(); bosalt(); },
    /** Seçicinin kendi basışı: seçim değişmese de sayfalara haber gider. */
    seciciBas: (key) => { bul(agac, 'SekmeSecici').ozellik.onSec(key); tazele(); bosalt(); },
    gizliler: () => hepsi(agac, 'View').filter((v) => v.ozellik.importantForAccessibility).map((v) => [v.ozellik.importantForAccessibility, v.ozellik.accessibilityElementsHidden, v.ozellik.collapsable]),
    ilerle: (yer) => { x = yer; },
    bitir: () => { if (gecis !== null) { x = gecis; gecis = null; oturdu(); } bosalt(); },
    tut: () => { k().onScrollBeginDrag(); if (gecis !== null) { gecis = null; oturdu(); } bosalt(); },
    birak: (h) => { k().onScrollEndDrag(); gecis = h; },
    ekranOkuyucu: (h) => { gecis = h; },
    get secili() { return secili; }, get x() { return x; }, secimler,
    /** Sayfanın `scrollX`'i (renderSayfa'ya giden) ve olaysız gelen içerik ölçümü (onContentSizeChange). */
    scrollX: () => sonKonum.scrollX.v,
    icerikOlcuu: () => { k().onContentSizeChange(3 * G); tazele(); },
    yeniOlcum: (w = G) => { hepsi(agac, 'View').find((v) => v.ozellik.onLayout).ozellik.onLayout({ nativeEvent: { layout: { width: w } } }); tazele(); },
    kaydirmaOlayi: (yer) => { x = yer; sonKonum.scrollX.setValue(yer); },
  };
}

T.H('Seciciye art arda basma');
{
  const p = kur();
  p.bas('c'); p.ilerle(300); p.bas('b'); p.ilerle(500); p.bas('a'); p.ilerle(420); p.bas('c'); p.bitir();
  T.ok('Son basilan sekme kalir', p.secili === 'c' && p.x === 2 * G);
  T.ok('Yarida kesilen gecis secimi geri almaz', p.secimler.length === 0);
  p.bas('a'); p.ilerle(790); p.bas('b'); p.bitir();
  T.ok('Yeni yola cikmis gecis kesilince de ayni', p.secili === 'b' && p.x === G);
}

T.H('Parmakla kaydirma');
{
  const p = kur();
  p.tut(); p.ilerle(250); p.birak(G); p.bitir();
  T.ok('Kaydirinca sekme degisir', p.secili === 'b' && p.secimler.join() === 'b');
  p.tut(); p.ilerle(450); p.birak(G); p.bitir();
  T.ok('Az cekip birakinca ayni sekme', p.secimler.length === 1);
  p.tut(); p.ilerle(600); p.birak(2 * G); p.ilerle(700); p.bas('a'); p.bitir();
  T.ok('Kaydirma otururken basilan sekme kazanir', p.secili === 'a' && p.x === 0 && p.secimler.length === 1);
  p.bas('c'); p.ilerle(500); p.tut();
  T.ok('Gecisi parmakla yakalamak secimi oynatmaz', p.secili === 'c' && p.secimler.length === 1);
  p.birak(G); p.bitir();
  T.ok('Yakalanan gecis birakildigi yerde oturur', p.secili === 'b' && p.x === G);
}

{
  const p = kur();
  p.ekranOkuyucu(G); p.bitir();
  T.ok('Ekran okuyucuyla cevrilen sayfa da secilir', p.secili === 'b');
}

{
  const p = kur();
  p.tut(); p.ilerle(250); p.birak(G); p.ilerle(300); p.seciciBas('a'); p.bitir();
  T.ok('Firlatilan sayfa otururken HALA secili sekmeye basilirsa geri donulur', p.secili === 'a' && p.x === 0);
  p.tut(); p.ilerle(250); p.birak(G); p.bitir();
  T.ok('Sonraki kaydirma yine calisir', p.secili === 'b' && p.x === G);
}

T.H('Ilk acilis 2. ve 3. sekmede: sabit blok kaymaz (Profil basligi)');
{
  // Blok kaymasi (ProfilSayfalari SabitBlok): scrollX − sira × genislik; secili sayfada 0 olmali.
  for (const [ilk, sira] of [['a', 0], ['b', 1], ['c', 2]]) {
    const p = kur(ilk);
    T.ok(`Sira ${sira}: olcumde blok kaymasi 0`, p.scrollX() - sira * G === 0, String(p.scrollX()));
    p.icerikOlcuu();
    T.ok(`Sira ${sira}: konumlanmadan sonra blok kaymasi 0`, p.scrollX() - sira * G === 0 && p.x === sira * G, `${p.scrollX()} ${p.x}`);
  }
  // Parmakla kaydirma surerken yeniden olcum (ayni genislik) degeri geri sicratmaz.
  const p = kur('b');
  p.icerikOlcuu();
  p.tut(); p.kaydirmaOlayi(G + 150);
  p.icerikOlcuu(); p.yeniOlcum(); // ayni genislik, yalniz yukseklik degisti
  T.ok('Kaydirma surerken deger geri sicramaz', p.scrollX() === G + 150, String(p.scrollX()));
  p.birak(2 * G); p.kaydirmaOlayi(2 * G); p.bitir();
  p.icerikOlcuu();
  T.ok('Secici/parmak gecisinden sonra deger oturan sayfada', p.secili === 'c' && p.scrollX() === 2 * G, String(p.scrollX()));
  p.yeniOlcum(500); // dondurme / pencere boyutu: genislik degisti
  T.ok('Genislik degisince deger yeni genislikte oturan sayfaya kurulur', p.scrollX() === 2 * 500, String(p.scrollX()));
}

T.H('Ekran okuyucu yalniz gorunen sayfayi okur');
{
  const p = kur();
  const beklenen = (sira) => JSON.stringify([0, 1, 2].map((i) => (i === sira ? ['auto', false, false] : ['no-hide-descendants', true, false])));
  T.ok('Ilk acilis', JSON.stringify(p.gizliler()) === beklenen(0));
  p.bas('c'); p.bitir();
  T.ok('Secim degisince', JSON.stringify(p.gizliler()) === beklenen(2));
}

T.H('Kayan sayfadaki secici (Profil): basis yutulsa da gecer');
{
  const { mock, ciz } = sahteOrtam();
  const Secici = tsLoader(root, mock)('components/SekmeSecici.tsx').default;
  const secilen = [];
  const sekme = (ek) => hepsi(ciz(() => Secici({ secenekler: [{ key: 'a', label: 'a' }, { key: 'b', label: 'b' }], secili: 'a', onSec: (k) => secilen.push(k), ...ek })), 'Pressable');
  const d = (pageX, pageY) => ({ nativeEvent: { pageX, pageY } });
  const [a, b] = sekme({ kayanSayfada: true }).map((s) => s.ozellik);
  b.onTouchStart(d(300, 100)); b.onTouchEnd(d(303, 102));
  T.ok('Ham dokunus sekmeyi secer', secilen.join() === 'b');
  b.onTouchStart(d(300, 100)); b.onTouchEnd(d(300, 140));
  b.onTouchStart(d(300, 100)); b.onTouchCancel(); b.onTouchEnd(d(300, 100));
  T.ok('Kaydirma ve iptal secim degildir', secilen.length === 1);
  // Ekran yeniden cizilmeden arka arkaya: ikisi de ayni (eski) cizimin dugmeleri.
  secilen.length = 0; b.onPress(); a.onPress(); b.onPress(); a.onTouchStart(d(100, 100)); a.onTouchEnd(d(100, 100));
  T.ok('Cizim gecikse de her basis iletilir, son basilan kalir', secilen.join() === 'b,a,b,a');
  T.ok('Sayfanin disindaki secicilerde ham dokunus yok', sekme({}).every((s) => !s.ozellik.onTouchEnd));
}
T.bitir();
