// ==========================================================================
// ARAYUZ — Okunamayan ayar varsayilan degeriyle GOSTERILMEZ (v1.0.4 UI, 2026-12-22)
// ==========================================================================
// Baglanti yokken gizli hesap «kapali», bagli Google «bagli degil» gorunuyordu. Kancalar gercek
// govdeleriyle calisir; ag yaniti elle cozulur/reddedilir. Cikti ASCII (tests/yardimci.js kurali).

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { tsLoader } from '../ts-test-loader.mjs';
import { miniReact, bosalt } from '../mini-react.mjs';
import yardimci from '../yardimci.js';

const KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const T = yardimci.baslat('ARAYUZ AYAR OKUNAMADI (v1.0.4)', { kokOneki: 'arayuz-ayar-okunamadi-' });

function ortam(auth = { accessToken: 't1', isGuest: false, authProvider: 'trakt' }) {
  const R = miniReact();
  const istekler = [];
  const oku = () => new Promise((coz, reddet) => istekler.push({ coz, reddet }));
  /** Baglanti geri geldi: kancanin verdigi geri cagirma, yalniz etkinse calisir. */
  const baglanti = { cagir: null, etkin: false, geldi() { if (this.etkin) this.cagir(); } };
  const useOneGelince = (cagir, etkin = true) => { baglanti.cagir = cagir; baglanti.etkin = etkin; };
  const useTranslation = () => ({ t: (a) => a });
  const servis = { getMyProfile: oku, setAccountPrivacy: async () => ({}) };
  const useAuth = { useAuth: () => auth };
  const oturum = { kusak: 1 };
  const yukle = tsLoader(KOK, {
    react: R,
    'react-i18next': { useTranslation },
    'expo-router': { useRouter: () => ({ push() {} }) },
    '../context/AuthContext': useAuth,
    '../../../context/AuthContext': useAuth,
    '../features/feed/hooks/useOneGelince': { useOneGelince },
    './useOneGelince': { useOneGelince },
    '../features/feed/services/profile': servis,
    '../features/feed/services/userBlocks': { setMySupabaseUserId: async () => {} },
    '../../../services/auth/sessionEpoch': { oturumKusagi: () => oturum.kusak },
    '../services/auth/sessionEpoch': { oturumKusagi: () => oturum.kusak, onOturumKusagiDegisti: () => () => {} },
    '../services/akisYazimHatasi': { akisYazimHataAnahtari: () => null },
    '../services/feedApi': { akisGorunurlugunuYenile() {} },
    '../services/feedPrivacy': { getFeedPrivacySettings: oku, updateFeedPrivacy: async () => {} },
    '../services/api/girisYontemi': { googleBagla: async () => ({}), GirisYontemiHatasi: class extends Error {} },
    '../services/auth/baglamaNiyeti': { traktBaglamaNiyetiYaz: async () => {} },
    '../store/hesapSecStore': { hesapSecDurumuKoy() {} },
    '../utils/confirmDialog': { notify() {} },
    '../utils/girisYontemiHataMetni': { girisYontemiHataMetni: () => '' },
    './useBagliTraktHesabi': { useBagliTraktHesabi: () => null },
    './useBekleyenIsOnayi': { useBekleyenIsOnayi: () => async () => true },
  }, { console: { ...console, warn() {} } });
  return { R, istekler, baglanti, yukle, auth, oturum };
}

const PROFIL = { userId: 'u1', username: 'arda', isPrivate: true, googleBagli: true, traktBagli: true };
const AKIS = { publishWatches: false, publishRatings: false, publishManual: false };
const KANCALAR = [
  ['hooks/useProfilePrivacy.ts', 'useProfilePrivacy', PROFIL, (s) => s.isPrivate === true, (s) => s.isLoading],
  ['features/feed/hooks/useFeedPrivacy.ts', 'useFeedPrivacy', AKIS, (s) => s.hideAll === true, (s) => s.isLoading],
  ['hooks/useMyProfile.ts', 'useMyProfile', PROFIL, (s) => s.profile?.username === 'arda', (s) => s.isLoading],
  ['hooks/useGirisYontemleri.ts', 'useGirisYontemleri', PROFIL, (s) => s.googleBagli === true, (s) => s.yukleniyor],
];

for (const [dosya, ad, yanit, dogru, yukleniyor] of KANCALAR) {
  T.H(ad);
  const o = ortam();
  const e = o.R.baglan(o.yukle(dosya)[ad]);
  T.ok('okunurken: yukleniyor, okunamadi degil', yukleniyor(e()) && !e().okunamadi);
  o.istekler.at(-1).reddet(new Error('ag'));
  await bosalt();
  T.ok('ag hatasi: okunamadi, yukleniyor bitti', e().okunamadi === true && !yukleniyor(e()));
  o.baglanti.geldi();
  T.ok('baglanti gelince kendiliginden yeniden okur', o.istekler.length === 2 && yukleniyor(e()) && !e().okunamadi);
  o.istekler.at(-1).reddet(new Error('ag'));
  await bosalt();
  e().yenidenDene();
  T.ok('elle yeniden deneme', o.istekler.length === 3);
  o.istekler.at(-1).coz(yanit);
  await bosalt();
  T.ok('okununca gercek deger, okunamadi kalkar', dogru(e()) && !e().okunamadi && !yukleniyor(e()));
  o.baglanti.geldi();
  T.ok('okunduktan sonra baglanti olayi istek atmaz', o.istekler.length === 3);

  const m = ortam({ accessToken: null, isGuest: true, authProvider: null });
  const em = m.R.baglan(m.yukle(dosya)[ad]);
  T.ok('misafir: istek yok, okunamadi degil', m.istekler.length === 0 && !em().okunamadi);
}

T.H('useGirisYontemleri · hesap degisimi');
{
  const o = ortam();
  const e = o.R.baglan(o.yukle('hooks/useGirisYontemleri.ts').useGirisYontemleri);
  o.istekler[0].coz(PROFIL);
  await bosalt();
  const eskiBagli = e().googleBagli;
  o.oturum.kusak = 2; o.auth.accessToken = 't2'; o.R.ciz();
  T.ok('eski hesabin «bagli» bilgisi yeni hesapta gorunmez', eskiBagli && !e().googleBagli && e().yukleniyor);
  o.oturum.kusak = 3; o.auth.accessToken = 't3'; o.R.ciz();
  o.istekler[2].coz({ ...PROFIL, googleBagli: false });
  await bosalt();
  o.istekler[1].coz(PROFIL);
  await bosalt();
  T.ok('eski hesabin gec yaniti yazilmaz', !e().googleBagli && !e().yukleniyor && !e().okunamadi);
}

T.bitir();
