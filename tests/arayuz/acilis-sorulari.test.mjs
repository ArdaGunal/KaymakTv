// v1.0.4 P1 · Acilista tek soru: ad onayi → kural onayi → liste daveti → bildirim izni; davet hesapta tutulur.
// GERCEK korumali duzen, kapi, davet kancasi ve servisleri cizilir; ag, profil okumasi ve pencere taklit.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { test, mock } from 'node:test';
import { tsLoader } from '../ts-test-loader.mjs';
import { domKur } from '../spoiler-dom.mjs';

const root = fileURLToPath(new URL('../..', import.meta.url));
const require = createRequire(import.meta.url);
const BEN = '11111111-1111-4111-8111-111111111111';
const KAYIT = 'kaymak:liste-aktar:v1:' + BEN;
const liste = (n, durum = 'hazirlanacak') => ({ traktListId: n, ad: 'L' + n, tur: 'liste', durum });
const firsat = async () => { for (let i = 0; i < 40; i++) await Promise.resolve(); };

/** `h` = hesap (sunucu), `disk` = cihaz. `ac()` uygulamayi acar; `kapat()` cevapsiz kapatir. */
function dunya(t, h, disk = new Map(), { provider = 'trakt', misafir = false } = {}) {
  const dom = domKur(t, { tarayici: true });
  const React = require('react');
  const s = { sorular: [], gidilen: [], yazilan: [], izin: [], basla: 0, davetIstegi: 0, profilOkuma: 0, disk, hazir: true };
  const http = { post: async (url, g) => {
    const yol = new URL(url).pathname;
    if (yol === '/account/liste-daveti') {
      s.davetIstegi++;
      if (h.davetUcu) return h.davetUcu();
      assert.equal(g.beklenenSahip, BEN);
      s.yazilan.push(g.durum);
      if (g.durum === 'tamamlandi' || h.davet === null) h.davet = g.durum;
      return { data: { success: true } };
    }
    s.basla++;
    if (h.listeHatasi) throw { response: { status: 429, data: { code: 'trakt_limit' } } };
    return { data: { success: true, listeler: h.listeler } };
  } };
  const zustand = require('zustand');
  const { create } = zustand;
  const kural = create(() => ({ acik: false }));
  const depo = { getItem: async (k) => disk.get(k) ?? null, setItem: async (k, v) => { disk.set(k, v); } };
  const router = { navigate: (y) => s.gidilen.push(y), replace: (y) => s.gidilen.push(y) };
  const bos = () => null;
  const load = tsLoader(root, {
    react: { ...React, default: React }, 'react-native': dom.nativeWeb, axios: { default: http }, zustand,
    'react-i18next': { useTranslation: () => ({ t: s.t ??= (k) => k }) },
    'expo-router': { useRouter: () => router, Redirect: bos, Stack: Object.assign(({ children }) => children ?? null, { Screen: bos }) },
    '@react-native-async-storage/async-storage': { default: depo },
    '../../utils/secureStorage': { getItemAsync: async (k) => (k === 'traktAccessToken' ? 'erisim' : null) },
    '../../context/AuthContext': { useAuth: () => ({ accessToken: misafir ? null : 'erisim', isGuest: misafir, authProvider: provider }) },
    '../context/AuthContext': { useAuth: () => ({ accessToken: misafir ? null : 'erisim', isGuest: misafir, authProvider: provider }) },
    '../features/feed/services/profile': { getMyProfile: async () => {
      s.profilOkuma++;
      if (h.profilHatasi) throw new Error('ag');
      return { userId: BEN, adOnaylandi: h.ad !== false, listeDaveti: load('utils/listeDaveti.ts').listeDavetiniCoz(h.eskiWorker ? {} : { listeDaveti: h.davet }) };
    } },
    '../services/auth/benKimligi': { benKimliginiDogrula: async () => false, onKimlikDegisti: () => () => {} },
    '../features/feed/hooks/useOneGelince': { useOneGelince: () => {} },
    '../../features/feed/hooks/useFeedSyncTrigger': { useFeedSyncTrigger: bos },
    '../../features/notifications/hooks/useInboxSync': { useInboxSync: bos },
    '../../features/notifications/hooks/useNotificationTap': { useNotificationTap: bos },
    '../../hooks/useOtomatikAktarim': { useOtomatikAktarim: bos },
    '../../hooks/useKutuphaneHazir': { useKutuphaneHazir: () => s.hazir },
    '../../components/SyncStatusBanner': { default: bos },
    '../../store/kuralOnayiStore': { useKuralOnayiStore: kural },
    '../../features/notifications/components/NotificationPermissionCard': { NotificationPermissionCard: ({ userId }) => { s.izin.push(userId); return null; } },
    '../utils/confirmDialog': { confirmAsync: (...a) => new Promise((coz) => { s.sorular.push({ a, coz }); }) },
  }, { React, setTimeout: (...a) => globalThis.setTimeout(...a), clearTimeout: (...a) => globalThis.clearTimeout(...a),
    console: { ...console, warn() {} } });
  const Duzen = load('app/(protected)/_layout.tsx').default;
  s.act = async (f = () => {}) => dom.React.act(async () => { await f(); await firsat(); });
  s.ac = async () => { await dom.goster(React.createElement(Duzen)); await s.act(); };
  s.cevap = (basla, i = s.sorular.length - 1) => s.act(() => s.sorular[i].coz(basla));
  s.kuralAcik = (acik) => s.act(() => kural.setState({ acik }));
  s.izinSoruluyor = () => s.izin.at(-1) === BEN;
  s.load = load;
  return s;
}
const hesap = (y = {}) => ({ davet: null, listeler: [liste(1)], ...y });

test('Sıra: ad onayı bitmeden davet, davet cevaplanmadan bildirim izni sorulmaz', async (t) => {
  const s = dunya(t, hesap({ ad: false }));
  await s.ac();
  assert.deepEqual(s.gidilen, ['/(public)/profil-olustur']);
  assert.equal(s.sorular.length + s.basla, 0, 'ad ekranı varken davet açılmaz');
  assert.ok(!s.izin.includes(BEN));
  const s2 = dunya(t, hesap());
  await s2.ac();
  assert.equal(s2.sorular.length, 1);
  assert.ok(!s2.izin.includes(BEN), 'davet açıkken izin sorulmaz');
  assert.equal(s2.sorular[0].a[4]?.destructive, false, 'davet düğmesi kırmızı değil (K-46)');
  await s2.cevap(false);
  assert.ok(s2.izinSoruluyor());
});

test('Kural onayı penceresi açıkken davet ve bildirim izni bekler', async (t) => {
  const s = dunya(t, hesap());
  await s.kuralAcik(true);
  await s.ac();
  assert.equal(s.sorular.length, 0);
  await s.kuralAcik(false);
  assert.equal(s.sorular.length, 1);
  await s.cevap(false);
  await s.kuralAcik(true);
  assert.ok(!s.izinSoruluyor());
});

test('«Sonra»: hesaba yazılır; çıkış + giriş ve ikinci cihazda sorulmaz', async (t) => {
  const h = hesap();
  const s = dunya(t, h);
  await s.ac(); await s.cevap(false);
  assert.deepEqual([s.yazilan, h.davet, s.gidilen], [['soruldu'], 'soruldu', []]);
  const ikinci = dunya(t, h, new Map());
  await ikinci.ac();
  assert.deepEqual([ikinci.sorular.length, ikinci.basla, ikinci.izinSoruluyor()], [0, 0, true]);
});

test('Cevaplanmadan kapanan uygulama yeniden sorar; soru sorulmadan önce hiçbir kayıt yazılmaz', async (t) => {
  const h = hesap(), disk = new Map();
  await dunya(t, h, disk).ac();
  assert.deepEqual([disk.size, h.davet], [0, null]);
  const s = dunya(t, h, disk);
  await s.ac();
  assert.equal(s.sorular.length, 1);
});

test('«İçe al»: kayıt sürüyor olur ve bir kez ekrana gider; yarım kalmış aktarım sonraki açılışta zorla açılmaz', async (t) => {
  const h = hesap(), disk = new Map();
  const s = dunya(t, h, disk);
  await s.ac(); await s.cevap(true);
  assert.deepEqual([s.gidilen, JSON.parse(disk.get(KAYIT)).durum], [['/liste-aktar'], 'suruyor']);
  const s2 = dunya(t, h, disk);
  await s2.ac();
  assert.deepEqual([s2.gidilen, s2.sorular.length], [[], 0]);
});

test('Listesi olmayan ya da hepsi aktarılmış hesaba hiç sorulmaz ve hesaba «tamamlandi» yazılır', async (t) => {
  for (const listeler of [[], [liste(1, 'tamamlanmis'), liste(2, 'tamamlanmis')]]) {
    const h = hesap({ listeler });
    const s = dunya(t, h);
    await s.ac();
    assert.deepEqual([s.sorular.length, h.davet, s.izinSoruluyor()], [0, 'tamamlandi', true]);
  }
});

test('Cihazdaki eski cevap hesaba taşınır (K-76/1), sorulmaz', async (t) => {
  for (const [durum, beklenen] of [['sonra', 'soruldu'], ['suruyor', 'soruldu'], ['bitti', 'tamamlandi']]) {
    const h = hesap();
    const s = dunya(t, h, new Map([[KAYIT, JSON.stringify({ durum, satirlar: [] })]]));
    await s.ac();
    assert.deepEqual([s.sorular.length, s.basla, h.davet], [0, 0, beklenen]);
  }
});

test('Eski Worker (alan yok): cihaz kaydına bakılır, hesaba taşıma denenmez', async (t) => {
  const h = hesap({ eskiWorker: true, davetUcu: () => { throw { response: { status: 404 } }; } }), disk = new Map();
  const s = dunya(t, h, disk);
  await s.ac(); await s.cevap(false);
  assert.equal(JSON.parse(disk.get(KAYIT)).durum, 'sonra');
  const s2 = dunya(t, h, disk);
  await s2.ac();
  assert.deepEqual([s2.sorular.length, s2.basla, s2.davetIstegi, s2.izinSoruluyor()], [0, 0, 0, true]);
  const bos = dunya(t, hesap({ eskiWorker: true, listeler: [], davetUcu: h.davetUcu }));
  await bos.ac();
  assert.equal(JSON.parse(bos.disk.get(KAYIT)).durum, 'sonra', 'listesiz hesap bir kez bakılır');
});

test('Liste okuması düşerse bu açılışta sorulmaz, kayıt yazılmaz, sıradaki soru açılır', async (t) => {
  const h = hesap({ listeHatasi: true });
  const s = dunya(t, h);
  await s.ac();
  assert.deepEqual([s.sorular.length, s.disk.size, h.davet, s.izinSoruluyor()], [0, 0, null, true]);
});

test('Google oturumunda ve misafirde davet yok; Google oturumunda izin sorusu gecikmez', async (t) => {
  const s = dunya(t, hesap(), undefined, { provider: 'google' });
  await s.ac();
  assert.deepEqual([s.sorular.length, s.basla, s.izinSoruluyor()], [0, 0, true]);
  const m = dunya(t, hesap(), undefined, { misafir: true });
  await m.ac();
  assert.deepEqual([m.profilOkuma, m.sorular.length, m.izin.includes(BEN)], [0, 0, false]);
});

test('Hesap değişirken cevaplanan davet hiçbir yere yazılmaz', async (t) => {
  const s = dunya(t, hesap());
  await s.ac();
  await s.act(() => { s.load('services/auth/sessionEpoch.ts').oturumKusaginiIlerlet(); });
  await s.cevap(true);
  assert.deepEqual([s.disk.size, s.yazilan, s.gidilen], [0, [], []]);
});

test('Ad okuması düşerse 5, 15 ve 45 sn sonra yeniden denenir; kapı kilitlemez', async (t) => {
  mock.timers.enable({ apis: ['setTimeout'] });
  t.after(() => mock.timers.reset());
  const h = hesap({ profilHatasi: true });
  const s = dunya(t, h);
  await s.ac();
  assert.deepEqual([s.profilOkuma, s.gidilen], [1, []]);
  for (const [ms, n] of [[4999, 1], [1, 2], [14999, 2], [1, 3], [44999, 3], [1, 4], [600000, 4]]) {
    await s.act(() => mock.timers.tick(ms));
    assert.equal(s.profilOkuma, n);
  }
  const s2 = dunya(t, h);
  await s2.ac();
  h.profilHatasi = false; h.ad = false;
  await s2.act(() => mock.timers.tick(5000));
  assert.deepEqual(s2.gidilen, ['/(public)/profil-olustur'], 'yeniden okuyunca kapı çalışır');
});

test('Elle içe alma bitince hesaba «tamamlandi» yazılır; Ayarlar satırı davete bağlı değil', () => {
  const oku = (f) => fs.readFileSync(path.join(root, f), 'utf8');
  assert.match(oku('hooks/useListeAktarimi.ts'), /if \(kayit\.durum === 'bitti'\) void listeDavetiniYaz\(sahip, 'tamamlandi'\);/);
  assert.doesNotMatch(oku('components/settings/TraktImportSection.tsx'), /listeDaveti|ListeDaveti/);
});
