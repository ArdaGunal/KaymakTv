// ==========================================================================
// ARAYUZ — bolum isaretleme: alt serit (kullanici karari 2026-12-25)
// ==========================================================================
// Kart hemen siradaki bolume gecer; altta 2 sn ince yesil serit kalir:
// «S02 | E01 izlendi · 9 bolum kaldi». Dugme, depo, kanca ve metinler GERCEK
// TS kaynagindan kosar; React'in ve saatin yalniz kucuk bir taklidi var.
// Cikti ASCII (tests/yardimci.js kurali).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { tsLoader } from '../ts-test-loader.mjs';
import yardimci from '../yardimci.js';

const KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const T = yardimci.baslat('ARAYUZ BOLUM SERIDI (2026-12-25)', { kokOneki: 'arayuz-serit-' });
const oku = (p) => fs.readFileSync(path.join(KOK, p), 'utf8');
const soz = { tr: JSON.parse(oku('locales/tr/media.json')), en: JSON.parse(oku('locales/en/media.json')) };
const cevir = (dil) => (ham, o = {}) => {
  const a = ham.replace(/^\w+:/, '');
  const ek = o.count === undefined ? '' : `_${new Intl.PluralRules(dil).select(o.count)}`;
  return (soz[dil][a + ek] ?? soz[dil][a] ?? ham).replace(/\{\{(\w+)\}\}/g, (_, k) => o[k]);
};

const GUN = 864e5;
const BASLANGIC = Date.parse('2026-12-25T12:00:00.000Z');
const once = (g) => new Date(BASLANGIC - g * GUN).toISOString();
const sonra = (g) => new Date(BASLANGIC + g * GUN).toISOString();

/** Sahte saat + kucuk React + tek dugme / tek kart. */
function ortam({ ilerleme, misafir = false } = {}) {
  let simdi = BASLANGIC;
  let sira = 0;
  const zaman = new Map();
  const saat = {
    setTimeout: (fn, ms = 0) => { zaman.set(++sira, { fn, an: simdi + ms }); return sira; },
    clearTimeout: (n) => { zaman.delete(n); },
    Date: class extends Date { constructor(...a) { super(...(a.length ? a : [simdi])); } static now() { return simdi; } },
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

  // --- React taklidi: kanca durumu ornek (instance) basina saklanir.
  let o = null;
  const kanca = (ilk) => { const i = o.i++; if (!(i in o.d)) o.d[i] = ilk(); return i; };
  const react = {
    __esModule: true,
    default: { createElement: (tip, props, ...cocuk) => ({ tip, props: { ...props, cocuk } }) },
    useState: (v) => { const x = o; const i = kanca(() => (typeof v === 'function' ? v() : v)); return [x.d[i], (y) => { x.d[i] = y; }]; },
    useRef: (v) => o.d[kanca(() => ({ current: v }))],
    useEffect: (fn, dep) => {
      const x = o; const i = kanca(() => null);
      if (!x.d[i] || dep.some((y, j) => y !== x.d[i][j])) { x.d[i] = dep; x.etki.push(fn); }
    },
  };
  const ornek = () => ({ d: [], i: 0, etki: [] });
  const ciz = (x, fn) => { o = x; x.i = 0; const s = fn(); const e = x.etki; x.etki = []; e.forEach((f) => f()); return s; };

  const zustand = { create: (kur) => {
    let s; const get = () => s; const set = (y) => { s = { ...s, ...y }; };
    s = kur(set, get);
    return Object.assign((sec) => sec(s), { getState: get, setState: set });
  } };
  const animasyonlar = [];
  const depo = { showProgressMap: { 5: ilerleme }, calendarShows: [], calendarSeasonsMap: {} };
  const kayit = { yazilan: [], uyari: [], bitis: [], duyuru: [], secim: null };
  let bekleyen = null;
  const yaz = (parca) => { kayit.yazilan.push(parca); return new Promise((c, r) => { bekleyen = { c, r, parca }; }); };
  let kapat = null;
  const yukle = tsLoader(KOK, {
    react, zustand,
    'react-native': {
      TouchableOpacity: 'Dugme', StyleSheet: { create: (v) => v }, Platform: { OS: 'android' },
      AccessibilityInfo: {
        announceForAccessibility: (m) => kayit.duyuru.push(m),
        isReduceMotionEnabled: () => Promise.resolve(kayit.azalt ?? false),
        addEventListener: (_a, fn) => { kapat = fn; },
      },
      Animated: { Value: class { constructor(v) { this.v = v; } setValue(v) { this.v = v; } },
        timing: (d, a) => ({ start: (bit) => { animasyonlar.push(a.duration); saat.setTimeout(() => { d.v = a.toValue; bit?.({ finished: true }); }, a.duration); } }) },
    },
    'react-i18next': { useTranslation: () => ({ t: cevir('tr') }) },
    './icons': { Check: 'Check' },
    '../utils/confirmDialog': { notify: (...a) => kayit.uyari.push(a), chooseAsync: async () => kayit.secim },
    '../features/feed/services/akisYazimHatasi': { akisYazimHataAnahtari: () => null },
    '../context/LibraryContext': { useLibraryActions: () => ({
      markEpisodeAsWatched: (_id, s, e) => yaz([{ sezon: s, bolumler: [e] }]), planiIsaretle: (_id, plan) => yaz(plan) }) },
    '../context/AuthContext': { useAuth: () => ({ isGuest: misafir }) },
    '../store/useLibraryStore': { useLibraryStore: { getState: () => depo } },
    '../store/bitisAniStore': { useBitisAniStore: { getState: () => ({ bitir: (...a) => kayit.bitis.push(a) }) } },
  }, { ...saat, console: { error: () => {}, warn: () => {} } });
  const Dugme = yukle('components/EpisodeCheckButton.tsx').default;
  const { bolumleriIsaretle } = yukle('services/library/mutations/optimistikIlerleme.ts');
  const serit = yukle('store/bolumSeridiStore.ts');
  const dugme = (props) => { const x = ornek(); return (yeni) => ciz(x, () => Dugme({ traktId: 5, serit: true, ...props, ...yeni })); };
  const tur = async () => { for (let i = 0; i < 6; i++) await Promise.resolve(); };
  return {
    kayit, depo, ilerle, tur, dugme, serit, yukle, ornek, ciz, animasyonlar,
    hareketAyari: (v) => kapat(v),
    kart: () => serit.useBolumSeridiStore.getState().kayitlar[5],
    /** Disk ACK'i: gercek iyimser yama magazaya yazilir, sonra soz cozulur. */
    onayla: async () => {
      for (const p of bekleyen.parca) {
        depo.showProgressMap = { ...depo.showProgressMap,
          5: bolumleriIsaretle(depo.showProgressMap[5], p.sezon, p.bolumler, new Date(simdi).toISOString(), simdi) ?? depo.showProgressMap[5] };
      }
      bekleyen.c(depo.showProgressMap[5]); await tur();
    },
    reddet: async () => { bekleyen.r(new Error('disk')); await tur(); },
  };
}
const bolum = (n, izlendi, tarih = once(100 - n)) => ({ number: n, completed: izlendi, first_aired: tarih });
/** S1 izlendi (2), S2: 10 yayinlanmis + 2 gelecek; ozel sezonda izlenmemis 3 bolum. */
const dizi = (ek = {}) => ({
  aired: 12, completed: 2, next_episode: { season: 2, number: 1 }, ...ek,
  seasons: [
    { number: 0, episodes: [bolum(1, false), bolum(2, false), bolum(3, false)] },
    { number: 1, episodes: [bolum(1, true), bolum(2, true)] },
    { number: 2, episodes: [...Array.from({ length: 10 }, (_, i) => bolum(i + 1, false)), bolum(11, false, sonra(7)), bolum(12, false, sonra(14))] },
  ],
});
// Renkle: TouchableOpacity stildeki `opacity`yi basista ezer (web onizlemesinde goruldu 2026-12-25).
const sonuk = (x) => x.props.style.some((z) => /0\.04\)$/.test(z?.backgroundColor)) && /0\.4\)$/.test(x.props.cocuk[0].props.color)
  && !x.props.style.some((z) => z?.opacity !== undefined);
const metin = (y, k, dil = 'tr') => y.yukle('utils/bolumSeridi.ts').seritMetni(cevir(dil), k);

T.H('Kalan: yayinlanmis + izlenmemis; bilinmiyorsa null');
{
  const { kalanBolum } = ortam().yukle('utils/bolumSeridi.ts');
  T.ok('siradaki dahil, gelecek ve ozel bolumler haric', kalanBolum(dizi(), BASLANGIC) === 10);
  const erken = dizi(); erken.seasons[2].episodes[10].completed = true; erken.completed = 3;
  T.ok('erken izlenen yayinlanmamis bolum sayiyi eksiltmez', kalanBolum(erken, BASLANGIC) === 10);
  T.ok('katalog eksik -> null', kalanBolum(dizi({ catalogIncomplete: true }), BASLANGIC) === null);
  T.ok('kismi liste (sunucu daha cok bolum biliyor) -> null', kalanBolum(dizi({ aired: 40 }), BASLANGIC) === null);
  T.ok('ilerleme yok / sayac yok / bos liste -> null', kalanBolum(null) === null && kalanBolum(dizi({ aired: undefined })) === null
    && kalanBolum({ aired: 0, seasons: [] }) === null);
}

T.H('Metin: TR + EN, cogul, «0 bolum kaldi» yok');
{
  const y = ortam();
  const k = (adet, kalan) => ({ season: 2, episode: 1, adet, kalan });
  T.ok('TR tek bolum', metin(y, k(1, 9)) === 'S02 | E01 izlendi · 9 bölüm kaldı');
  T.ok('TR pes pese', metin(y, k(3, 7)) === '3 bölüm izlendi · 7 bölüm kaldı');
  T.ok('EN tekil', metin(y, k(1, 1), 'en') === 'S02 | E01 watched · 1 episode left');
  T.ok('EN cogul', metin(y, k(3, 7), 'en') === '3 episodes watched · 7 episodes left');
  T.ok('kalan bilinmiyor ya da 0 -> «kaldi» yazilmaz', metin(y, k(1, null)) === 'S02 | E01 izlendi' && metin(y, k(1, 0)) === 'S02 | E01 izlendi');
}

T.H('Serit yalniz kalici kayittan sonra; sayi yerel ilerlemeden');
{
  const y = ortam({ ilerleme: dizi() });
  const d = y.dugme({ season: 2, episode: 1 });
  d().props.onPress(); d().props.onPress();
  T.ok('disk sozu asiliyken iki dokunus TEK yazim, serit YOK', y.kayit.yazilan.length === 1 && !y.kart());
  await y.onayla();
  T.ok('ACK sonrasi serit: S02 | E01, 9 bolum kaldi', metin(y, y.kart()) === 'S02 | E01 izlendi · 9 bölüm kaldı');
  T.ok('koruma suresinde dugme sonuk ama «disabled» degil (dokunus karta dusmez)', d().props.disabled === false && sonuk(d()));

  // Kart HENUZ siradakine gecmedi: ayni props ile gelen dokunuslar.
  y.ilerle(200); d().props.onPress();
  T.ok('200 ms sonra ikinci dokunus yazmaz', y.kayit.yazilan.length === 1);
  y.ilerle(400); d().props.onPress();
  T.ok('koruma bitince sonukluk kalkar', !sonuk(d()));
  T.ok('kilit bittikten sonra bile eski bolume ikinci kez yazmaz', y.kayit.yazilan.length === 1);

  // Kart siradakine gecti (560 ms arayla pes pese).
  d({ episode: 2 }).props.onPress(); await y.onayla();
  T.ok('serit dururken siradaki bolum isaretlenir', y.kayit.yazilan.length === 2 && y.kayit.yazilan[1][0].bolumler[0] === 2);
  y.ilerle(560); d({ episode: 3 }).props.onPress(); await y.onayla();
  T.ok('pes pese: 3 bolum izlendi, 7 bolum kaldi', metin(y, y.kart()) === '3 bölüm izlendi · 7 bölüm kaldı');
  T.ok('duyuru henuz yok (birlesiyor)', y.kayit.duyuru.length === 0);
  y.ilerle(1900);
  T.ok('sure son dokunustan baslar: 1,9 sn sonra serit duruyor', !!y.kart());
  T.ok('pes pese dokunusta TEK duyuru, son metin', y.kayit.duyuru.length === 1 && y.kayit.duyuru[0] === '3 bölüm izlendi · 7 bölüm kaldı');
  y.ilerle(150);
  T.ok('2 sn dolunca serit kalkar', !y.kart());
}
T.H('Hizli basma korumasi: iki isaret arasi en az 550 ms, diziye bagli');
/** 2 saniyede 10 basis; her basista kart o anki siradaki bolumu gosterir. */
const onBasis = async (yeniKart) => {
  const y = ortam({ ilerleme: dizi() });
  let d = y.dugme({});
  for (let i = 0; i < 10; i++) {
    if (yeniKart) d = y.dugme({});
    const s = y.depo.showProgressMap[5].next_episode;
    const once = y.kayit.yazilan.length;
    d({ season: s.season, episode: s.number }).props.onPress();
    if (y.kayit.yazilan.length > once) { y.ilerle(15); await y.onayla(); y.ilerle(185); } else y.ilerle(200);
  }
  const b = y.kayit.yazilan.map((p) => `${p[0].sezon}-${p[0].bolumler}`);
  return { sayi: b.length, ayri: new Set(b).size, y };
};
for (const [ad, yeniKart] of [['ayni kart', false], ['kart her basista yeniden kuruluyor', true]]) {
  const o = await onBasis(yeniKart);
  T.ok(`2 sn'de 10 basis, ${ad}: ${o.sayi} isaret (en cok 4), hepsi ayri bolum`, o.sayi === 4 && o.ayri === 4);
  T.ok(`${ad}: yok sayilan basis sonradan yazilmaz`, (o.y.ilerle(3000), o.y.kayit.yazilan.length === 4));
}
{
  const y = ortam({ ilerleme: dizi() });
  const a = y.dugme({ season: 2, episode: 1 }); const b = y.dugme({ season: 2, episode: 1 });
  a().props.onPress(); b().props.onPress();
  T.ok('ayni dizi iki kartta: kayit surerken ikinci kart yazmaz, ikisi de sonuk', y.kayit.yazilan.length === 1 && sonuk(a()) && sonuk(b()));
  y.ilerle(700); b().props.onPress();
  T.ok('kayit 700 ms surse de kilit acilmaz', y.kayit.yazilan.length === 1);
  await y.onayla(); y.ilerle(540); b({ episode: 2 }).props.onPress();
  T.ok('sure KAYIT anindan sayilir: 540 ms sonra kapali', y.kayit.yazilan.length === 1);
  y.ilerle(10); b({ episode: 2 }).props.onPress();
  T.ok('550 ms sonra acik', y.kayit.yazilan.length === 2);
  y.dugme({ traktId: 6, season: 1, episode: 1 })().props.onPress();
  T.ok('baska dizinin karti engellenmez', y.kayit.yazilan.length === 3 && !sonuk(y.dugme({ traktId: 7 })()));
  y.yukle('services/auth/sessionEpoch.ts').oturumKusaginiIlerlet();
  T.ok('hesap degisince kilit tasinmaz', !sonuk(a()));
  const n = y.kayit.yazilan.length;
  y.serit.useBolumSeridiStore.getState().kaymaBasladi();
  y.dugme({ season: 2, episode: 2 })().props.onPress();
  T.ok('kartlar kayarken basis sayilmaz', y.kayit.yazilan.length === n);
  y.ilerle(520); y.dugme({ season: 2, episode: 2 })().props.onPress();
  T.ok('kayma bitince sayilir', y.kayit.yazilan.length === n + 1);
}

T.H('Kayit duserse serit yok');
{
  const y = ortam({ ilerleme: dizi() });
  const d = y.dugme({ season: 2, episode: 1 });
  d().props.onPress(); await y.reddet();
  T.ok('serit ve duyuru yok, hata kutusu var, dugme hemen acik', !y.kart() && y.kayit.uyari.length === 1 && !sonuk(d()));
  y.ilerle(1000);
  T.ok('gec duyuru da gelmez', y.kayit.duyuru.length === 0);
  d().props.onPress();
  T.ok('ayni bolum yeniden denenebilir', y.kayit.yazilan.length === 2);
}

T.H('Kalan bilinmiyor / kalan 0');
{
  const y = ortam({ ilerleme: dizi({ aired: 40 }) });
  y.dugme({ season: 2, episode: 1 })().props.onPress(); await y.onayla();
  T.ok('eksik katalog: serit var, «kaldi» yok', y.depo.showProgressMap[5].catalogIncomplete === true && metin(y, y.kart()) === 'S02 | E01 izlendi');
}
{
  const y = ortam({});
  const d = y.dugme({ season: 1, episode: 1 });
  d().props.onPress(); await y.onayla();
  T.ok('ilerleme hic yok: serit var, «kaldi» yok, bitis ani yok', metin(y, y.kart()) === 'S01 | E01 izlendi' && y.kayit.bitis.length === 0);
  y.ilerle(560); d().props.onPress();
  T.ok('ilerleme bilinmezken de ayni bolum iki kez yazilmaz', y.kayit.yazilan.length === 1);
}
for (const [ad, gelecek] of [['dizi bitti', false], ['yeni bolum duyurulmus', true]]) {
  const p = { aired: 3, completed: 1, next_episode: { season: 1, number: 2 }, seasons: [{ number: 1,
    episodes: [bolum(1, true), bolum(2, false), bolum(3, false), ...(gelecek ? [bolum(4, false, sonra(7))] : [])] }] };
  const y = ortam({ ilerleme: p });
  const d = y.dugme({ season: 1, episode: 2 });
  d().props.onPress(); await y.onayla();
  T.ok(`${ad}: bir onceki bolumde «1 bolum kaldi»`, metin(y, y.kart()) === 'S01 | E02 izlendi · 1 bölüm kaldı');
  y.ilerle(560); d({ episode: 3 }).props.onPress(); await y.onayla();
  T.ok(`${ad}: bitis ani baslar, acik serit kalkar`, y.kayit.bitis.length === 1 && !!y.kayit.bitis[0][2] === gelecek && !y.kart());
  T.ok(`${ad}: dugme «disabled» olmaz (dokunus karta dusmez) ve yeniden yazmaz`,
    d().props.disabled === false && (y.ilerle(600), d().props.onPress(), y.kayit.yazilan.length === 2));
  y.ilerle(1000);
  T.ok(`${ad}: eski serit metni sonradan okunmaz`, y.kayit.duyuru.length === 0);
}

T.H('«Oncekileri de isaretle»: gercek sayi');
{
  const y = ortam({ ilerleme: dizi() });
  y.kayit.secim = 'primary';
  y.dugme({ season: 2, episode: 4 })().props.onPress(); await y.tur(); await y.onayla();
  T.ok('4 bolum izlendi, 6 bolum kaldi', metin(y, y.kart()) === '4 bölüm izlendi · 6 bölüm kaldı');
  const z = ortam({ ilerleme: dizi() });
  z.kayit.secim = 'secondary';
  z.dugme({ season: 2, episode: 4 })().props.onPress(); await z.tur(); await z.onayla();
  T.ok('«Yalnizca bu bolum»: tek bolum, 9 kaldi', metin(z, z.kart()) === 'S02 | E04 izlendi · 9 bölüm kaldı');
}

{
  const y = ortam({ ilerleme: dizi() });
  y.kayit.secim = 'secondary';
  // Iki kartta da soru kutusu acikken ikisi de onaylanir: kilit yazim aninda yeniden sorulur.
  y.dugme({ season: 2, episode: 4 })().props.onPress(); y.dugme({ season: 2, episode: 4 })().props.onPress(); await y.tur();
  T.ok('ayni dizide iki acik soru kutusu: TEK yazim', y.kayit.yazilan.length === 1);
}

T.H('Kart / hesap degisimi');
{
  const y = ortam({ ilerleme: dizi() });
  const { useBolumSeridi, seritUygunMu } = y.yukle('hooks/useBolumSeridi.ts');
  const x = y.ornek();
  const kart = (id, acik = true) => { y.ciz(x, () => useBolumSeridi(id, acik)); return y.ciz(x, () => useBolumSeridi(id, acik)); };
  kart(5);
  y.serit.useBolumSeridiStore.getState().goster(5, { season: 2, episode: 1, adet: 1, kalan: 9 });
  T.ok('dizinin karti seridi cizer', kart(5).serit?.kalan === 9);
  y.ilerle(200);
  T.ok('200 ms icinde acilir', kart(5).ilerleyis.v === 1);
  T.ok('kart baska diziye gecince serit tasinmaz, icerik yerine doner', kart(6).serit === null && kart(6).ilerleyis.v === 0);
  T.ok('ayni diziye donunce suresi dolmadiysa yine gorunur', kart(5).serit?.id === 5);
  T.ok('bitis aninda (acik = false) aninda kaybolur', kart(5, false).serit === null);
  kart(5); y.ilerle(1800);
  T.ok('kapanirken son metin durur, animasyon bitince silinir', kart(5).serit?.kalan === 9 && (y.ilerle(200), kart(5).serit === null));
  T.ok('geri sayim karti serit gostermez', seritUygunMu(undefined) && seritUygunMu(BASLANGIC - 1) && !seritUygunMu(BASLANGIC + GUN));

  y.serit.useBolumSeridiStore.getState().goster(5, { season: 2, episode: 1, adet: 1, kalan: 9 });
  kart(5);
  y.yukle('services/auth/sessionEpoch.ts').oturumKusaginiIlerlet();
  T.ok('hesap degisince serit aninda silinir', !y.kart() && kart(5).serit === null);
  y.hareketAyari(true); y.animasyonlar.length = 0;
  y.serit.useBolumSeridiStore.getState().goster(5, { season: 2, episode: 1, adet: 1, kalan: 9 }); kart(5);
  T.ok('hareketi azalt: serit kaymadan belirir', y.animasyonlar.length === 1 && y.animasyonlar[0] === 0);
}
{
  const y = ortam({ ilerleme: dizi() });
  y.dugme({ season: 2, episode: 1 })().props.onPress();
  y.yukle('services/auth/sessionEpoch.ts').oturumKusaginiIlerlet();
  await y.onayla(); y.ilerle(1000);
  T.ok('kayit surerken hesap degisirse serit ve duyuru cikmaz', !y.kart() && y.kayit.duyuru.length === 0);
}

T.H('Sezon listesi bugunku gibi; uc kart serite bagli');
{
  const y = ortam({ ilerleme: dizi() });
  const d = y.dugme({ season: 2, episode: 1, serit: false });
  d().props.onPress(); await y.onayla();
  T.ok('seritsiz dugme: serit ve duyuru yok, yesil ve «disabled»', !y.kart() && d().props.disabled === true && !!d().props.style[1]);
  y.ilerle(500);
  const ara = d().props.disabled;
  y.ilerle(60);
  T.ok('550 ms tutma aynen', ara === true && d().props.disabled === false && y.kayit.duyuru.length === 0);
}
const sezon = oku('components/SeasonAccordion.tsx');
T.ok('SeasonAccordion serit istemez', !/\bserit\b/.test(sezon.slice(sezon.indexOf('<EpisodeCheckButton'), sezon.indexOf('/>', sezon.indexOf('<EpisodeCheckButton')))));
for (const d of ['components/EpisodeCardActions.tsx', 'components/EpisodeCard.web.tsx', 'components/tracking/ShowTrackCardWeb.tsx']) {
  T.ok(`${d}: dugme seritli ve dizi basina ayri (key)`, /<EpisodeCheckButton\s+key=[\s\S]{0,260}\s+serit\s/.test(oku(d)));
}
for (const d of ['components/EpisodeCardMobile.tsx', 'components/EpisodeCard.web.tsx', 'components/tracking/ShowTrackCardWeb.tsx']) {
  T.ok(`${d}: serit bitis aninda kapali`, /useBolumSeridi\([^\n]*!(bitti|data\?\.bitti)/.test(oku(d)) && /<BolumSeridi/.test(oku(d)));
}
T.ok('kartta ikinci bir «+N» sayisi yok', !/data\.remaining/.test(oku('components/EpisodeCardMobile.tsx')));
T.bitir();
