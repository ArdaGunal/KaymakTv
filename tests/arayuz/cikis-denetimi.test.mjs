import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { tsLoader } from '../ts-test-loader.mjs';
import yardimci from '../yardimci.js';

// Kimlik Faz 4d (M517) · D8 — «Çıkış Yap» sonrası cihazda kullanıcıya ait HİÇBİR şey
// kalmaz: anahtar listesinde kimliksiz telemetri ve sürüm kapısı kaydı kalır.
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const T = yardimci.baslat('CIKIS DENETIMI (Kimlik Faz 4d / D8 · M517)', { kokOneki: 'cikis-' });
const oku = (f) => fs.readFileSync(path.join(root, f), 'utf8');

// ── Sahte cihaz ────────────────────────────────────────────────────────────
const disk = new Map();
const as = {
  getAllKeys: async () => [...disk.keys()],
  multiGet: async (ks) => ks.map((k) => [k, disk.get(k) ?? null]),
  multiRemove: async (ks) => { ks.forEach((k) => disk.delete(k)); },
};
let gorselSilindi = 0, googleCikti = 0, yapilandi = false;
const load = tsLoader(root, {
  '@react-native-async-storage/async-storage': { default: as, ...as },
  'react-native': { Platform: { OS: 'android' } },
  'expo-image': { Image: { clearDiskCache: async () => { gorselSilindi++; return true; }, clearMemoryCache: async () => { gorselSilindi++; return true; } } },
  '@react-native-google-signin/google-signin': { GoogleSignin: {
    configure: () => { yapilandi = true; },
    // Gercek paket gibi: configure() yapilmadan signOut FIRLATIR (M518 canli bulgu).
    hasPreviousSignIn: () => { if (!yapilandi) throw new Error('apiClient is null - call configure() first'); return true; },
    signOut: async () => { if (!yapilandi) throw new Error('apiClient is null - call configure() first'); googleCikti++; return null; },
  } },
});
const C = load('services/auth/cikisTemizligi.ts');

T.H('Izin listesi');
// D8 istisnaları: M529 telemetrisi ve K-71/1 sürüm kapısı.
const TELEMETRI = ['@kaymak_install_id_v1', '@kaymak_telemetry_quota_v1', '@kaymak_telemetry_seen_v1'];
const SURUM = '@kaymak_surum_kapisi_v2';
const KALAN = [...TELEMETRI, SURUM];
T.ok('Izin listesi tam olarak 3 telemetri anahtari ve v2 surum kaydi', JSON.stringify([...C.CIKISTA_KALAN_ANAHTARLAR].sort()) === JSON.stringify(KALAN.sort()), C.CIKISTA_KALAN_ANAHTARLAR.join(','));
T.ok('Adlar telemetry.ts ile ayni', TELEMETRI.every((k) => oku('services/api/telemetry.ts').includes(`'${k}'`)));

T.H('Bekleyen is sayisi (cikis uyarisi)');
disk.set('kaymak-watched-outbox-v1:u1', JSON.stringify({ version: 1, jobs: [{}, {}] }));
disk.set('kaymak-hidden-outbox-v1:u1', JSON.stringify({ version: 1, jobs: [{}] }));
disk.set('kaymak-watched-outbox-v1:bozuk', '{bozuk');
disk.set('dil', 'tr');
T.ok('Iki kuyrugun isleri toplanir, bozuk kayit sayilmaz', (await C.bekleyenIsSayisi()) === 3);

T.H('Cikis temizligi');
disk.set('akis-disk-kopyasi', '[]');
disk.set('kaymakMyUsername', 'Arda_Gunal'); // web: secureStorage → localStorage = ayni depo
for (const k of TELEMETRI) disk.set(k, 'x');
disk.set(SURUM, '{"minRequiredBuild":13}');
disk.set('@kaymak_surum_kapisi_v1', '{"minRequiredVersion":"2.6.8"}');
await C.cihazAnahtarlariniSil();
T.ok('Kuyruklar ve v1 silinir, telemetri ve v2 surum kaydi korunur', disk.size === KALAN.length && KALAN.every((k) => disk.has(k))
  && disk.get(SURUM) === '{"minRequiredBuild":13}', [...disk.keys()].join(','));
for (const k of KALAN) disk.delete(k);
T.ok('Bos kuyrukta uyari yok', (await C.bekleyenIsSayisi()) === 0);
await C.gorselOnbelleginiSil();
T.ok('Gorsel onbellegi (disk + bellek) silindi', gorselSilindi === 2);
await C.googleOturumunuKapat();
T.ok('🔴 Yerel Google oturumu configure() ONCESI de kapanir (M518; sonraki giriste hesap secilir)', googleCikti === 1 && yapilandi);

T.H('Baglanti (AuthContext.removeKeys)');
const auth = oku('context/AuthContext.tsx');
const govde = auth.slice(auth.indexOf('const removeKeys = async'), auth.indexOf('return (\n    <AuthContext.Provider') > 0 ? auth.indexOf('return (\n    <AuthContext.Provider') : undefined);
T.ok('removeKeys tum cihaz anahtarlarini siliyor', govde.includes('await cihazAnahtarlariniSil();'));
T.ok('Eski kuyruk istisnasi (OUTBOX_PREFIX filtresi) YOK', !/startsWith\(OUTBOX_PREFIX\)|startsWith\(HIDDEN_OUTBOX_PREFIX\)/.test(auth));
T.ok('Google yerel oturumu ve gorsel onbellegi kapaniyor', govde.includes('await googleOturumunuKapat();') && govde.includes('await gorselOnbelleginiSil();'));
const anahtarlar = oku('services/auth/oturumAnahtarlari.ts');
T.ok('Push bagi oturum silinmeden ONCE yerel kuyruga aliniyor', govde.indexOf('const pushBirakma = unregisterPushToken();') > -1 && govde.indexOf('await pushBirakma;') < govde.indexOf('await oturumAnahtarlariniKapat();') && /await kimlikAnahtarlariniSil\(\)/.test(anahtarlar));

// K8: cihaz kimligi ve bekleyen push birakmalari hesapsiz acilista kullanilir.
const pushDeposu = oku('features/notifications/services/pushBagDeposu.ts');
T.ok('K8 cihaz kimligi ve birakma kuyrugu cikistan sonra kalir',
  ['kaymakPushKurulumV2', 'kaymakPushBaglarV2'].every((anahtar) =>
    pushDeposu.includes(`'${anahtar}'`) && !(govde + anahtarlar).includes(`SecureStore.deleteItemAsync('${anahtar}')`)));
// Diger SecureStore anahtarlari cikista silinmeli (web'de localStorage).
const tara = (dir, out = []) => {
  for (const ad of fs.readdirSync(path.join(root, dir), { withFileTypes: true })) {
    const yol = path.join(dir, ad.name);
    if (ad.isDirectory()) tara(yol, out);
    else if (/\.(ts|tsx)$/.test(ad.name)) out.push(yol);
  }
  return out;
};
const dosyalar = ['app', 'components', 'context', 'features', 'hooks', 'services', 'store', 'utils'].flatMap((d) => tara(d));
const yazilan = new Set();
for (const f of dosyalar) for (const m of oku(f).matchAll(/SecureStore\.setItemAsync\(\s*['"`]([^'"`]+)['"`]/g)) yazilan.add(m[1]);
const eksik = [...yazilan].filter((k) => !(govde + anahtarlar).includes(`SecureStore.deleteItemAsync('${k}')`));
T.ok(`Yazilan ${yazilan.size} SecureStore anahtarinin HEPSI cikista siliniyor`, yazilan.size >= 6 && eksik.length === 0, eksik.join(','));

T.H('Uyari (useSettings.handleLogout)');
const ayar = oku('hooks/useSettings.ts');
const cikis = ayar.slice(ayar.indexOf('const handleLogout'), ayar.indexOf('const handleDeleteAccount'));
T.ok('Bekleyen is varsa ONCE onay, vazgecerse cikis YOK', /const metin = bekleyenIsMetni\(t, await bekleyenIsDokumu\(\), 'cikisBekleyenMetin'\);\s*if \(metin\)/.test(cikis) && /if \(!devam\) return;/.test(cikis) && cikis.indexOf('confirmAsync(') < cikis.indexOf('await removeKeys()'));
for (const dil of ['tr', 'en']) {
  const s = JSON.parse(oku(`locales/${dil}/settings.json`));
  T.ok(`${dil}: uyari metinleri var, sayi {{n}} ile`, !!s.cikisBekleyenBaslik && /\{\{n\}\}/.test(s.cikisBekleyenMetin || '') && !!s.cikisYineDeCik);
}
T.bitir();
