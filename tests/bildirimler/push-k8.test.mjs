import { strict as assert } from 'node:assert';
import { fileURLToPath } from 'node:url';
import yardimci from '../yardimci.js';
import { tsLoader } from '../ts-test-loader.mjs';

const T = yardimci.baslat('PUSH K8', { kokOneki: 'push-k8-' });
const root = fileURLToPath(new URL('../..', import.meta.url));
const authKey = 'traktAccessToken';
const cihazKey = 'kaymakPushCihazV1';
const token = 'ExponentPushToken[ornek]';
const id = '1800ce27-614a-43ad-9748-6f73d38c78e7';
const nesil = '9007199254740993';
const basariliKayit = { data: { success: true, bag_nesli: nesil } };

function cihazKur() {
  const disk = new Map();
  const istekler = [];
  let uuidSayisi = 0;
  let expoToken = token;
  let cevapla = async () => basariliKayit;
  const load = () => tsLoader(root, {
    'react-native': { Platform: { OS: 'android' } },
    'expo-crypto': { randomUUID: () => { uuidSayisi++; return id; } },
    'expo-device': { isDevice: true },
    'expo-notifications': {
      getPermissionsAsync: async () => ({ status: 'granted' }),
      getExpoPushTokenAsync: async () => {
        if (!expoToken) throw new Error('Expo cevrimdisi');
        return { data: expoToken };
      },
    },
    'expo-secure-store': {
      getItemAsync: async (key) => disk.get(key) ?? null,
      setItemAsync: async (key, value) => disk.set(key, value),
    },
    '../../../utils/errorLog': { logError() {}, logWarning() {} },
    axios: { default: { post: async (url, body) => {
      const yol = new URL(url).pathname;
      istekler.push({ yol, body: JSON.parse(JSON.stringify(body)) });
      return cevapla(yol);
    } } },
  })('features/notifications/services/pushTokens.ts');
  return {
    disk, istekler, load,
    cihaz: () => JSON.parse(disk.get(cihazKey)),
    uuidSayisi: () => uuidSayisi,
    yanit: (fn) => { cevapla = fn; },
    expoToken: (deger) => { expoToken = deger; },
  };
}

T.H('Kurulum kimligi ve cevrimdisi cikis');
{
  const C = cihazKur();
  const app = C.load();
  await Promise.all([app.bekleyenPushBirakmalariniGonder(), app.bekleyenPushBirakmalariniGonder()]);
  await C.load().bekleyenPushBirakmalariniGonder();
  assert.equal(C.cihaz().kurulum_id, id);
  assert.equal(C.uuidSayisi(), 1);
  assert.equal(C.istekler.length, 0);
  T.ok('Oturumsuz ilk acilista UUID uretilir ve yeniden baslatmada korunur', true);

  C.disk.set(authKey, 'hesap-A');
  assert.equal(await app.registerPushToken('hesap-A'), true);
  assert.equal(C.istekler[0].body.kurulum_id, id);
  assert.equal(C.cihaz().aktif.bag_nesli, nesil);
  C.expoToken(null);
  C.yanit(async () => { throw new Error('Cevrimdisi'); });
  assert.equal(await app.unregisterPushToken(), false);
  assert.deepEqual(C.istekler.at(-1), {
    yol: '/notifications/unregister',
    body: { traktAccessToken: 'hesap-A', platform: 'android', token, bag_nesli: nesil },
  });
  assert.deepEqual(C.cihaz(), { kurulum_id: id, aktif: null, bekleyen: [{ token, bag_nesli: nesil }] });
  T.ok('Cikis kayitli tokeni ve hassasiyet kaybi olmadan nesli kullanip isi diskte birakir', true);

  C.disk.delete(authKey);
  await C.load().bekleyenPushBirakmalariniGonder();
  C.yanit(async () => ({ status: 200 }));
  await C.load().bekleyenPushBirakmalariniGonder();
  assert.equal(C.cihaz().bekleyen.length, 1);
  C.yanit(async () => ({ status: 204 }));
  const yeniAcilis = C.load();
  await yeniAcilis.bekleyenPushBirakmalariniGonder();
  assert.deepEqual(C.istekler.at(-1), {
    yol: '/notifications/release',
    body: { token, bag_nesli: nesil, kurulum_id: id },
  });
  assert.deepEqual(C.cihaz(), { kurulum_id: id, aktif: null, bekleyen: [] });
  const oncekiIstekSayisi = C.istekler.length;
  await yeniAcilis.bekleyenPushBirakmalariniGonder();
  assert.equal(C.istekler.length, oncekiIstekSayisi);
  T.ok('Oturumsuz tekrar kimlik gondermez ve kaydi yalniz 204 ile siler', true);
}

T.H('Kuyruk sirasi ve geciken kayit');
{
  const C = cihazKur();
  const app = C.load();
  C.disk.set(authKey, 'hesap-A');
  const basladi = Promise.withResolvers();
  const gecikmisKayit = Promise.withResolvers();
  C.yanit(async (yol) => {
    if (yol !== '/notifications/register') throw new Error('Cevrimdisi cikis');
    basladi.resolve();
    return gecikmisKayit.promise;
  });
  const kayit = app.registerPushToken('hesap-A');
  await basladi.promise;
  const devamEt = app.pushKaydiniAskidaTut();
  const cikis = app.unregisterPushToken();
  assert.equal(await app.registerPushToken('hesap-A'), false);
  gecikmisKayit.resolve(basariliKayit);
  assert.equal(await kayit, true);
  assert.equal(await cikis, false);
  assert.deepEqual(C.cihaz().bekleyen, [{ token, bag_nesli: nesil }]);
  devamEt();
  T.ok('Cikis yoldaki kaydin neslini yakalar ve yeni kayitlari durdurur', true);

  C.disk.set(authKey, 'hesap-B');
  C.yanit(async (yol) => yol === '/notifications/release'
    ? { status: 204 } : { data: { success: true, bag_nesli: '9007199254740995' } });
  assert.equal(await app.registerPushToken('hesap-B'), true);
  assert.deepEqual(C.istekler.slice(-2).map(({ yol }) => yol), ['/notifications/release', '/notifications/register']);
  assert.equal(C.cihaz().aktif.bag_nesli, '9007199254740995');
  assert.deepEqual(C.cihaz().bekleyen, []);
  T.ok('Ayni token yeniden baglanmadan once eski birakma tamamlanir', true);

  C.yanit(async () => ({ data: { success: true } }));
  assert.equal(await app.unregisterPushToken(), true);
  assert.deepEqual(C.cihaz(), { kurulum_id: id, aktif: null, bekleyen: [] });
  T.ok('Normal cikista onaylanan bag kuyruktan silinir', true);
}

T.H('Cikista tepsi temizligi');
{
  const adimlar = [];
  const load = tsLoader(root, {
    'react-native': { Platform: { OS: 'android' } },
    'expo-notifications': { dismissAllNotificationsAsync: async () => { adimlar.push('tepsi'); } },
    './scheduling/scheduler': { cancelAllOwnedNotifications: async () => { adimlar.push('takvim'); } },
    './inbox/useInboxStore': { resetInboxState: () => { adimlar.push('kutu'); } },
    './store/usePushPrefsStore': { resetPushPrefsState() {} },
    '../../store/notificationStore': { resetNotificationStoreState() {} },
  });
  await load('features/notifications/reset.ts').resetNotificationState();
  assert.deepEqual(adimlar, ['takvim', 'tepsi', 'kutu']);
  T.ok('Cikis zamanlanmis bildirimleri iptal eder ve tepsiyi bosaltir', true);
}

T.bitir();
