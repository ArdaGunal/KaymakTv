// F3-GIRIS-MISAFIR: misafirin ekleme penceresi (E5) ve giriş ekranındaki onay kutusu (E1, E3).
// Gerçek kanca ve gerçek ekran gövdesi çalışır; yönlendirme, pencere ve alt bileşenler taklittir.
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { tsLoader } from '../ts-test-loader.mjs';
import { miniReact, bosalt } from '../mini-react.mjs';
import yardimci from '../yardimci.js';

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const T = yardimci.baslat('F3 · MISAFIR PENCERESI + ONAY KUTUSU', { kokOneki: 'giris-misafir-' });

T.H('E5: misafirin ekleme istegi');
const rotalar = [];
const pencereler = [];
const yukle = tsLoader(root, {
  react: { useRef: (current) => ({ current }) },
  'expo-router': { useRouter: () => ({ push: (r) => rotalar.push(r) }) },
  'react-i18next': { useTranslation: () => ({ t: (k) => k }) },
  '../utils/confirmDialog': {
    confirmAsync: (...a) => new Promise((coz, reddet) => pencereler.push({ a, coz, reddet })),
  },
});
const iste = yukle('hooks/useMisafirGirisIste.ts').useMisafirGirisIste();
const { oturumKusaginiIlerlet } = yukle('services/auth/sessionEpoch.ts');

let is = iste();
T.ok('Pencere kirmizi olmayan giris dugmesiyle acilir', pencereler.length === 1
  && pencereler[0].a.slice(0, 4).join() === 'guestWatchlistTitle,guestWatchlistMessage,guestWatchlistLogin,guestWatchlistCancel'
  && pencereler[0].a[4].destructive === false);
await iste();
T.ok('Pencere acikken ikinci basis yok sayilir', pencereler.length === 1);
pencereler[0].coz(false);
await is;
T.ok('Vazgec: yonlendirme yok', rotalar.length === 0);

is = iste();
pencereler[1].coz(true);
await is;
T.ok('Vazgectikten sonra yeniden acilir; kabul: tek yonlendirme', rotalar.join() === '/(public)/settings');

rotalar.length = 0;
is = iste();
oturumKusaginiIlerlet();
pencereler[2].coz(true);
await is;
T.ok('Pencere acikken oturum degisti: yonlendirme yok', rotalar.length === 0);

is = iste();
pencereler[3].reddet(new Error('pencere'));
await is.catch(() => {});
is = iste();
T.ok('Pencere hata verse de dugme kilitli kalmaz', pencereler.length === 5);
pencereler[4].coz(false);
await is;

// ── Giriş ekranı ──────────────────────────────────────────────────────────
function ekraniKur(platform) {
  const React = require('react');
  const R = miniReact();
  const notlar = [];
  let sonAg;
  const google = { durum: 'bos', hata: null, bagliHesap: null, sifirla() {}, girisYap() {} };
  const bos = { __esModule: true, default: () => null };
  const ad = (isim) => ({ __esModule: true, default: isim });
  const ekran = tsLoader(root, {
    react: {
      __esModule: true,
      default: React,
      useState: R.useState,
      useEffect: R.useEffect,
      useRef: (v) => R.useState(() => ({ current: v }))[0],
    },
    'react-native': {
      View: 'View', Text: 'Text', TouchableOpacity: 'TouchableOpacity', ScrollView: 'ScrollView',
      Platform: { OS: platform, select: (o) => o[platform] ?? o.default },
      StyleSheet: { create: (s) => s }, useWindowDimensions: () => ({ width: 375, height: 812 }),
    },
    'expo-router': { useRouter: () => ({ replace() {}, push() {} }) },
    'react-i18next': { useTranslation: () => ({ t: (k) => k, i18n: { language: 'tr' } }), Trans: 'Trans' },
    '../../constants/mobilePalette': { nativeColor: (_, w) => w, nativeTint: (_, __, w) => w },
    '../../components/icons': { Globe: 'Globe', CheckSquare: 'CheckSquare', Square: 'Square' },
    '../../context/AuthContext': { useAuth: () => ({ loginAsGuest: async () => {} }) },
    '../../services/auth/traktHesapKilidi': { beklenenTraktHesabiKaydet: async () => {}, beklenenTraktHesabiSil: async () => {} },
    '../../utils/errorLog': { logWarning() {} },
    '../../components/settings/LegalTermsModal': ad('Belge'),
    '../../services/kuralOnayiKapisi': { girisOnayiniIsaretle: async (v) => { notlar.push(v); } },
    '../../components/settings/LanguageMenuModal': bos,
    '../../components/auth/GoogleGirisDugmesi': ad('Google'),
    '../../components/auth/TraktGirisDugmesi': ad('Trakt'),
    '../../components/auth/TraktIleGirKutusu': bos,
    '../../components/auth/TraktHesapUyusmazligiEkrani': bos,
    '../../components/auth/TraktCihazKodu': bos,
    '../../hooks/useGoogleHesapGiris': { useGoogleHesapGiris: () => google },
    '../../hooks/useTraktGirisiniTamamla': { useTraktGirisiniTamamla: () => async () => {} },
    '../../hooks/useTraktCihazGirisi': { useTraktCihazGirisi: () => ({ durum: { tur: 'bos' }, baslat: async () => {} }) },
    '../../hooks/useTraktWebGirisi': { useTraktWebGirisi: () => ({ isGenerating: false, etkin: true, baslat: async () => {} }) },
    '../../services/auth/baglamaNiyeti': { traktBaglamaNiyetiVarMi: async () => false },
  })('app/(public)/settings.tsx').default;
  const oku = R.baglan(() => (sonAg = ekran()));
  const dugumler = () => {
    const hepsi = [];
    const gez = (d) => {
      if (Array.isArray(d)) return d.forEach(gez);
      if (!d || typeof d !== 'object') return;
      hepsi.push(d);
      gez(d.props?.children);
      if (d.type === 'Trans') Object.values(d.props.components).forEach(gez);
    };
    gez(oku());
    return hepsi;
  };
  const stil = (d) => Object.assign({}, ...[d.props.style].flat(9).filter(Boolean));
  const metinMi = (d, k) => d.type === 'Text' && d.props.children === k;
  return {
    google, notlar, stil, ciz: R.ciz, dugumler,
    kutular: () => dugumler().filter((d) => d.props.accessibilityRole === 'checkbox'),
    yazi: () => dugumler().find((d) => d.type === 'Text' && d.props.children?.props?.i18nKey === 'settings:termsAcceptance'),
    baglantilar: () => dugumler().filter((d) => d.props.accessibilityRole === 'link'),
    aciklama: () => dugumler().find((d) => metinMi(d, 'common:loginConsentRequired')),
    etkin: () => ['Google', 'Trakt'].map((x) => dugumler().find((d) => d.type === x).props.etkin).join(),
    belge: () => dugumler().find((d) => d.type === 'Belge').props.belgeler?.join(),
  };
}

for (const platform of ['web', 'android']) {
  T.H(`E1 + E3: onay kutusu (${platform})`);
  const e = ekraniKur(platform);
  await bosalt();
  const isaretli = () => e.kutular()[0].props['aria-checked'];
  const boy = e.stil(e.kutular()[0]);
  T.ok('Kutunun gercek hedefi en az 44x44 (hitSlop sayilmaz)', boy.width >= 44 && boy.height >= 44, JSON.stringify(boy));
  T.ok('Ekranda tek kutu var; yazi ekran okuyucuya ikinci bir eylem degil',
    e.kutular().length === 1 && e.yazi().props.accessible === false && !e.yazi().props.accessibilityRole);

  e.yazi().props.onPress();
  T.ok('Yaziya basmak kutuyu isaretler, not bir kez yazilir', isaretli() === true && e.notlar.join() === 'true' && e.etkin() === 'true,true');
  e.kutular()[0].props.onPress();
  T.ok('Kutuya basmak isareti kaldirir', isaretli() === false && e.notlar.join() === 'true,false' && e.etkin() === 'false,false');

  const belgeler = e.baglantilar().map((b) => { b.props.onPress(); return e.belge(); });
  T.ok('Baglantilar belge acar, onay vermez', belgeler.join() === 'terms,rules,privacy' && isaretli() === false && e.notlar.length === 2, belgeler.join());

  const gorunen = e.aciklama();
  T.ok('Kutu bosken aciklama gorunur ve okunur', e.stil(gorunen).opacity !== 0
    && gorunen.props['aria-hidden'] === false && gorunen.props.importantForAccessibility === 'auto');
  e.yazi().props.onPress();
  const gizli = e.aciklama();
  T.ok('Kutu isaretliyken aciklamanin yeri kalir, ekran okuyucu atlar', !!gizli && e.stil(gizli).opacity === 0
    && gizli.props['aria-hidden'] === true && gizli.props.importantForAccessibility === 'no-hide-descendants'
    && e.stil(gizli).fontSize === e.stil(gorunen).fontSize && e.stil(gizli).marginTop === e.stil(gorunen).marginTop);

  const misafirSatiri = e.dugumler().find((d) => d.type === 'View' && [d.props.children].flat().some((c) => c?.props?.children?.props?.children === 'common:landingGuest'));
  T.ok('Misafir satiri dar ekranda + buyuk yazida alta sarar', e.stil(misafirSatiri).flexWrap === 'wrap');

  e.google.durum = 'calisiyor';
  e.ciz();
  e.yazi().props.onPress();
  e.kutular()[0].props.onPress();
  T.ok('Giris surerken ne kutu ne yazi onayi degistirir', isaretli() === true && e.notlar.join() === 'true,false,true' && !!e.aciklama());
}

T.bitir();
