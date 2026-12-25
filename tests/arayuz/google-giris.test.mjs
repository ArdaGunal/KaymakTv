import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const T = require('../yardimci').baslat('GOOGLE GIRIS DUGMESI (G1 perdesi kalkti · M501)', { kokOneki: 'google-giris-' });
const oku = (f) => fs.readFileSync(path.join(root, f), 'utf8');
const var_ = (f) => fs.existsSync(path.join(root, f));

T.H('Gizli kapi kalkti (kullanici 2026-10-12)');
T.ok('gizli-giris ekrani ve useSecretTap silindi', !var_('app/(public)/gizli-giris.tsx') && !var_('hooks/useSecretTap.ts'));
T.ok('Vitrinlerde gizli kapi izi yok', ['app/(public)/index.tsx', 'app/(public)/index.web.tsx'].every((f) => !/useSecretTap|gizli-giris|markaBas/.test(oku(f))));

T.H('Giris ekrani');
const ekran = oku('app/(public)/settings.tsx');
const trakt = ekran.indexOf('<TraktGirisDugmesi'), google = ekran.indexOf('<GoogleGirisDugmesi'), veya = ekran.indexOf('<OrDivider');
T.ok('Google dugmesi Trakt dugmesinin USTUNDE, ikisi de VEYA ayracindan once', google > -1 && trakt > google && veya > trakt);
// M536 (GIRIS-TASARIM-01): iki dugme AYNI olcu — web genisligi tek sabitte, Google cizimi ona bagli.
const td = oku('components/auth/TraktGirisDugmesi.tsx'), gis = oku('hooks/useGoogleSignIn.ts');
const gen = Number((td.match(/GIRIS_DUGME_GENISLIK_WEB = (\d+)/) || [])[1]);
T.ok('M536: webde Trakt ve Google dugmesi AYNI genislik', gen > 0 && new RegExp(`width: ${gen},`).test(gis), String(gen));
T.ok('Kullanim kosullari kapisi Google icin de gecerli', /<GoogleGirisDugmesi etkin=\{isChecked/.test(ekran));
T.ok('M502 Faz 0 + D10: dugme bayraga bagli, bayrak tek yerde', /import \{ GOOGLE_GIRIS_ACIK \} from '..\/..\/utils\/googleGirisBayragi'/.test(ekran) && !/const GOOGLE_GIRIS_ACIK/.test(ekran) && /\{GOOGLE_GIRIS_ACIK && <GoogleGirisDugmesi/.test(ekran));

T.H("D10 → GIRIS-G-02 · once yalniz test APK'si (2026-10-13), sonra herkese (2026-10-17)");
const bayrak = oku('utils/googleGirisBayragi.ts');
// GIRIS-G-02 (kullanici 2026-10-17): «butonu ac ve su an kalsin» — herkese acik, tek yerde.
T.ok('GIRIS-G-02: Google girisi HERKESE ACIK (tek satir, kapatmak = false)', /export const GOOGLE_GIRIS_ACIK = true;/.test(bayrak));
const envDosyalari = ['.env', '.env.local', '.env.production'].filter(var_);
T.ok('.env dosyalarinda bayrak YOK (web/yayin paketine gomulmesin)', envDosyalari.every((f) => !/EXPO_PUBLIC_GOOGLE_GIRIS_TEST/.test(oku(f))), envDosyalari.join(','));
const derle = oku('scripts/apk-derle.sh');
T.ok('apk-derle.sh yayin derlemesinde bayragi 0 olarak aktarir', /^export [^\r\n]*\bEXPO_PUBLIC_GOOGLE_GIRIS_TEST=0\b/m.test(derle));
T.ok('--google-test ayri adla cikiyor (yanlislikla yuklenmesin)', /--google-test\) export EXPO_PUBLIC_GOOGLE_GIRIS_TEST=1;.*EK="-GOOGLE-TEST"/.test(derle));

T.H('Dugme + mantik');
const dugme = oku('components/auth/GoogleGirisDugmesi.tsx');
const kanca = oku('hooks/useGoogleHesapGiris.ts');
T.ok('Web GIS konteyneri kosulsuz (Madde 231), onay yokken dokunulmaz', /nativeID=\{buttonElementId\}/.test(dugme) && /pointerEvents=\{etkin && durum === 'bos'/.test(dugme));
T.ok('Native dugme onay yokken pasif', /disabled=\{!etkin\}/.test(dugme));
T.ok('Kullanicinin kendi iptali hata sayilmaz', /if \(!sonuc\.cancelled\)/.test(dugme));
T.ok('Faz 3: ONCE check, sonra (yalniz bagli degilse) create_new', kanca.indexOf('checkGoogleAccount(idToken') > -1 && kanca.indexOf('checkGoogleAccount(idToken') < kanca.indexOf('createGoogleOnlyAccount(idToken'));
T.ok('Faz 3: trakt_ile_gir hata kodu da yonlendirmeye duser', /error\?\.code === 'trakt_ile_gir'/.test(kanca));
T.ok('Faz 3: Trakt ile devam kutusu giris ekraninda + kart yolu (GIRIS-KILIT-01)', ekran.includes('<TraktIleGirKutusu') && /onTraktIleDevam=\{handleKartlaTraktGiris\}/.test(ekran));
// 🔴 M536: eskiden kutu ana Trakt dugmesinin ALTINA ciziliyordu → ekranda iki «Trakt ile Giris Yap».
T.ok('🔴 M536: kutu acikken ana Trakt dugmesi ve misafir baglantilari GIZLI (tek birincil dugme)',
  /\{!kutuAcik && \(\s*<TraktGirisDugmesi/.test(ekran) && /\{!kutuAcik && <>\s*<>\s*<OrDivider/.test(ekran) && !dugme.includes('<TraktIleGirKutusu'));
const kutu = oku('components/auth/TraktIleGirKutusu.tsx');
T.ok('M536: kutu kisinin kendi @ad + #no bilgisini gosterir, tek birincil + ikincil', /`@\$\{hesap\.username\}`/.test(kutu) && /#\{hesap!\.kaymakNo\}/.test(kutu) && /baskaHesaplaDene/.test(kutu) && (kutu.match(/onPress=/g) || []).length === 2);
T.ok('Hata sessiz yutulmaz', /logError\('googleGiris\.girisYap'/.test(kanca));

T.H('Faz 3 saf karar (D2/D4)');
const { googleGirisAdimi } = (await import('../ts-test-loader.mjs')).tsLoader(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..'))('utils/googleGirisKarari.ts');
T.ok('Bagli degil -> yeni (soru yok)', googleGirisAdimi({ status: 'unlinked' }) === 'yeni');
T.ok('Google-only (belge var) -> oturum', googleGirisAdimi({ status: 'linked', traktLinked: false, sessionToken: 'x' }) === 'oturum');
T.ok("Trakt'li -> trakt_ile_gir", googleGirisAdimi({ status: 'linked', traktLinked: true }) === 'trakt_ile_gir');
T.ok('Belge yoksa guvenli taraf -> trakt_ile_gir', googleGirisAdimi({ status: 'linked', traktLinked: false }) === 'trakt_ile_gir');
T.ok('Faz 4: kasa girisi varsa -> kasa (kart yok)', googleGirisAdimi({ status: 'linked', traktLinked: true, kasaGirisi: { erisim: 'e', kaymakOturum: 'o' } }) === 'kasa');
T.ok('Faz 4: kasa girisi null -> kart', googleGirisAdimi({ status: 'linked', traktLinked: true, kasaGirisi: null }) === 'trakt_ile_gir');
const { kasaGirisiSuz } = (await import('../ts-test-loader.mjs')).tsLoader(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..'), { axios: { __esModule: true, default: {} } })('services/api/googleAuth.ts');
T.ok('Faz 4: eksik kasa cevabi suzulur (kart acilir)', kasaGirisiSuz({ erisim: 'e' }) === null && kasaGirisiSuz(null) === null && kasaGirisiSuz({ erisim: 'e', kaymakOturum: 'o', fazla: 1 }).kaymakOturum === 'o');
T.ok('Faz 4: kanca kasa girisini saveTokens ile acar, yalniz giris ekrani kasa ister', /checkGoogleAccount\(idToken, nonce \?\? '', true\)/.test(kanca) && /saveTokens\(kontrol\.kasaGirisi\.erisim, kontrol\.kasaGirisi\.kaymakOturum, kontrol\.userId\)/.test(kanca) && !/checkGoogleAccount\([^)]*true\)/.test(oku('hooks/useGoogleTraktLink.ts')));

T.H('Ceviri');
const tr = JSON.parse(oku('locales/tr/common.json')), en = JSON.parse(oku('locales/en/common.json'));
T.ok('googleSigningIn + googleTraktIleGir TR + EN', ['googleSigningIn', 'googleTraktIleGir'].every((k) => !!tr[k] && !!en[k]));
T.H('F3: sahte Google yaniti, gercek hesap kancasi');
T.ok('Web cercevesi etkin degilken inert', dugme.includes("inert: !etkin || durum !== 'bos'"));
T.ok('Giris surerken kutu kilitli', ekran.includes("google.durum === 'calisiyor'") && ekran.includes('disabled={kilitli}'));
const { tsLoader } = await import('../ts-test-loader.mjs');
const izin = { current: false };
const ag = [];
let durdur, temizle;
const giris = tsLoader(root, {
  react: {
    useState: x => [x, () => {}], useRef: current => ({ current }),
    useLayoutEffect: f => { temizle = f(); },
  },
  'expo-router': { useRouter: () => ({ replace: () => ag.push('rota') }) },
  'react-i18next': { useTranslation: () => ({ t: k => k }) },
  '../context/AuthContext': { useAuth: () => ({ saveGoogleSession: () => ag.push('oturum'), saveTokens: () => ag.push('kasa') }) },
  '../services/api/googleAuth': {
    checkGoogleAccount: async () => { ag.push('check'); return new Promise(r => { durdur = r; }); },
    createGoogleOnlyAccount: async () => { ag.push('create_new'); return { sessionToken: 'test' }; },
  },
  '../services/auth/cikisTemizligi': { googleOturumunuKapat: () => {} },
  './useBekleyenIsOnayi': { useBaskaHesapOnayi: () => async () => true },
  '../utils/errorLog': { logError: (_, e) => { throw e; } },
})('hooks/useGoogleHesapGiris.ts').useGoogleHesapGiris(izin);
izin.current = true;
const gecikmisYanit = () => giris.girisYap('test');
izin.current = false;
await gecikmisYanit();
T.ok('Onayi geri alinan yanit: sifir istek', ag.length === 0);
for (const cevap of [{ status: 'unlinked' }, { status: 'linked', sessionToken: 'test' }, { status: 'linked', kasaGirisi: {} }]) {
  izin.current = true;
  ag.length = 0;
  const bekleyen = gecikmisYanit();
  izin.current = false;
  durdur(cevap);
  await bekleyen;
  T.ok('Kontrolde onay kalkti: hesap ve oturum yok', ag.join() === 'check');
}
ag.length = 0;
izin.current = true;
const basarili = gecikmisYanit();
await gecikmisYanit();
durdur({ status: 'unlinked' });
await basarili;
T.ok('Onayli cift yanit tek islem', ag.join() === 'check,create_new,oturum,rota');
temizle();
ag.length = 0;
await gecikmisYanit();
T.ok('Ekran kapandiktan sonra yanit atilir', ag.length === 0);

T.H('E2: hata, ekran kapansa da gunluge yazilir');
// `yanit`: check sonucu ya da atilan hata. `kapat`: yanit gelmeden ekran kapanir.
async function hataliGiris(yanit, kapat) {
  const olay = [];
  let bitir, sok;
  const { girisYap } = tsLoader(root, {
    react: {
      useState: x => [x, v => olay.push(`durum:${v}`)], useRef: current => ({ current }),
      useLayoutEffect: f => { sok = f(); },
    },
    'expo-router': { useRouter: () => ({ replace: () => olay.push('rota') }) },
    'react-i18next': { useTranslation: () => ({ t: k => k }) },
    '../context/AuthContext': { useAuth: () => ({ saveGoogleSession() {}, saveTokens() {} }) },
    '../services/api/googleAuth': { checkGoogleAccount: () => new Promise((coz, at) => { bitir = () => (yanit instanceof Error ? at(yanit) : coz(yanit)); }) },
    '../services/auth/cikisTemizligi': { googleOturumunuKapat: () => olay.push('google-kapat') },
    './useBekleyenIsOnayi': { useBaskaHesapOnayi: () => async () => true },
    '../utils/errorLog': { logError: (yer, e) => olay.push(`gunluk:${yer}:${e.message}`) },
  })('hooks/useGoogleHesapGiris.ts').useGoogleHesapGiris({ current: true });
  const bekleyen = girisYap('test');
  olay.length = 0;
  if (kapat) sok();
  bitir();
  await bekleyen;
  return olay.join();
}
const agHatasi = new Error('ag');
const traktHatasi = Object.assign(new Error('trakt'), { code: 'trakt_ile_gir' });
const traktYaniti = { status: 'linked', traktLinked: true };
T.ok('Ekran kapali + gercek hata: gunluk var, ekran durumu yok', await hataliGiris(agHatasi, true) === 'gunluk:googleGiris.girisYap:ag');
T.ok('Ekran acik + gercek hata: gunluk ve gorunur hata', await hataliGiris(agHatasi, false) === 'gunluk:googleGiris.girisYap:ag,durum:accountCreateError,durum:bos');
T.ok('trakt_ile_gir kodu hata sayilmaz; ekran kapaliyken de Google oturumu kapanir', await hataliGiris(traktHatasi, true) === 'google-kapat');
T.ok('trakt_ile_gir kodu, ekran acik: kart acilir', await hataliGiris(traktHatasi, false) === 'google-kapat,durum:trakt_ile_gir');
T.ok('trakt_ile_gir yaniti, ekran kapali: Google oturumu kapanir', await hataliGiris(traktYaniti, true) === 'google-kapat');
T.bitir();
