import { strict as assert } from 'node:assert';
import { fileURLToPath } from 'node:url';
import yardimci from '../yardimci.js';
import { tsLoader } from '../ts-test-loader.mjs';

const T = yardimci.baslat('PUSH K8', { kokOneki: 'push-k8-' });
const root = fileURLToPath(new URL('../..', import.meta.url));
const authKey = 'traktAccessToken';
const kurulumKey = 'kaymakPushKurulumV2';
const baglarKey = 'kaymakPushBaglarV2';
const token = 'ExponentPushToken[ornek]';
const id = '1800ce27-614a-43ad-9748-6f73d38c78e7';
const metadata = { tz: 'UTC', dil: 'tr' };
const basariliKayit = { data: { success: true, bag_nesli: '9007199254740993' } };

function cihazKur(isDevice = true) {
  const disk = new Map();
  const istekler = [];
  let uuidSayisi = 0;
  let dismissCount = 0;
  let tokenCagrilari = 0;
  let simdi = 1_000_000;
  let cevapla = async () => basariliKayit;
  const load = () => tsLoader(root, {
    'react-native': { Platform: { OS: 'android' } },
    'expo-crypto': { randomUUID: () => {
      uuidSayisi++;
      return uuidSayisi === 1 ? id : `1800ce27-614a-43ad-9748-${String(uuidSayisi).padStart(12, '0')}`;
    } },
    'expo-device': { isDevice },
    'expo-notifications': {
      dismissAllNotificationsAsync: async () => { dismissCount++; },
      getPermissionsAsync: async () => ({ status: 'granted' }),
      getExpoPushTokenAsync: async () => {
        tokenCagrilari++;
        return { data: token };
      },
    },
    'expo-secure-store': {
      getItemAsync: async (key) => disk.get(key) ?? null,
      setItemAsync: async (key, value) => { disk.set(key, value); },
      deleteItemAsync: async (key) => { disk.delete(key); },
    },
    '../../../utils/errorLog': { logError() {}, logWarning() {} },
    axios: { default: { post: async (url, body) => {
      const yol = new URL(url).pathname;
      const govde = JSON.parse(JSON.stringify(body));
      istekler.push({ yol, body: govde });
      return cevapla(yol, govde);
    } } },
  }, {
    process: { env: {
      EXPO_PUBLIC_KAYMAK_WORKER_URL: 'https://worker.invalid',
      EXPO_PUBLIC_AG_IZLE: process.env.EXPO_PUBLIC_AG_IZLE,
    } },
    Date: class extends Date { static now() { return simdi; } },
    setTimeout: () => 1,
    clearTimeout() {},
  })('features/notifications/services/pushTokens.ts');
  return {
    disk, istekler, load,
    baglar: () => JSON.parse(disk.get(baglarKey)),
    uuidSayisi: () => uuidSayisi,
    dismissCount: () => dismissCount,
    tokenCagrilari: () => tokenCagrilari,
    yanit: (fn) => { cevapla = fn; },
    ilerle: (ms) => { simdi += ms; },
  };
}

T.H('Emulatorde push token kaydi');
{
  const oncekiBayrak = process.env.EXPO_PUBLIC_AG_IZLE;
  try {
    delete process.env.EXPO_PUBLIC_AG_IZLE;
    const bayraksiz = cihazKur(false);
    bayraksiz.disk.set(authKey, 'hesap-A');
    assert.equal(await bayraksiz.load().registerPushToken('hesap-A', metadata), false);
    assert.equal(bayraksiz.tokenCagrilari(), 0);
    assert.equal(bayraksiz.istekler.length, 0);
    T.ok('Bayrak yokken emulatorde Expo tokeni istenmez', true);

    process.env.EXPO_PUBLIC_AG_IZLE = '1';
    const agTest = cihazKur(false);
    agTest.disk.set(authKey, 'hesap-A');
    assert.equal(await agTest.load().registerPushToken('hesap-A', metadata), true);
    assert.equal(agTest.tokenCagrilari(), 1);
    assert.equal(agTest.istekler[0].yol, '/notifications/register');
    assert.equal(agTest.istekler[0].body.token, token);
    T.ok('AG test bayragi emulatorde Expo tokenini alip kaydeder', true);
  } finally {
    if (oncekiBayrak === undefined) delete process.env.EXPO_PUBLIC_AG_IZLE;
    else process.env.EXPO_PUBLIC_AG_IZLE = oncekiBayrak;
  }
}

T.H('Kurulum ve yaniti kaybolan kayit');
{
  const C = cihazKur();
  const app = C.load();
  await app.bekleyenPushBirakmalariniGonder();
  await C.load().bekleyenPushBirakmalariniGonder();
  assert.equal(C.disk.get(kurulumKey), id);
  assert.equal(C.uuidSayisi(), 1);
  T.ok('Oturumsuz ilk acilista UUID uretilir ve yeniden baslatmada korunur', true);

  C.disk.set(authKey, 'hesap-A');
  C.yanit(async (yol, govde) => {
    assert.equal(yol, '/notifications/register');
    assert.deepEqual(C.baglar().aktif, [{ token, kurulum_id: govde.kurulum_id }]);
    throw new Error('Worker kaydetti, yanit kayboldu');
  });
  assert.equal(await app.registerPushToken('hesap-A', metadata), false);
  const eski = C.baglar().aktif[0];
  app.pushAgiDegisti(false);
  assert.equal(await app.unregisterPushToken(), true);
  C.disk.delete(authKey);
  assert.deepEqual(C.baglar(), { aktif: [], bekleyen: [eski] });
  assert.equal(C.istekler.length, 1);
  T.ok('Kayit istegi oncesi yazilan yetki cevrimdisi cikista nesilsiz kuyruga girer', true);

  C.yanit(async () => ({ status: 429, headers: { 'retry-after': '60' } }));
  app.pushAgiDegisti(true);
  await app.bekleyenPushBirakmalariniGonder();
  assert.deepEqual(C.istekler.at(-1), { yol: '/notifications/release', body: eski });
  assert.deepEqual(C.baglar().bekleyen, [eski]);
  const once = C.istekler.length;
  C.ilerle(59_999);
  await app.bekleyenPushBirakmalariniGonder();
  assert.equal(C.istekler.length, once);
  T.ok('NetInfo donusu oturumsuz birakmayi tetikler ve 429 Retry-After korunur', true);

  C.ilerle(1);
  C.yanit(async () => ({ status: 503 }));
  await app.bekleyenPushBirakmalariniGonder();
  assert.deepEqual(C.baglar().bekleyen, [eski]);
  C.ilerle(10_000);
  C.yanit(async () => { throw new Error('Cevrimdisi'); });
  await app.bekleyenPushBirakmalariniGonder();
  assert.deepEqual(C.baglar().bekleyen, [eski]);
  app.pushAgiDegisti(false);
  C.yanit(async () => ({ status: 204 }));
  app.pushAgiDegisti(true);
  await app.bekleyenPushBirakmalariniGonder();
  assert.deepEqual(C.baglar().bekleyen, []);
  T.ok('503 ve ag hatasi kuyrugu korur, yalniz 204 kaldirir', true);
}

T.H('Cikis, geciken kayit ve hesap degisimi');
{
  const C = cihazKur();
  const app = C.load();
  C.disk.set(authKey, 'hesap-A');
  const basladi = Promise.withResolvers();
  const gecikmisKayit = Promise.withResolvers();
  C.yanit(async (yol, govde) => {
    if (yol === '/notifications/release') return { status: 503 };
    if (govde.traktAccessToken === 'hesap-B') return basariliKayit;
    basladi.resolve();
    return gecikmisKayit.promise;
  });
  const kayit = app.registerPushToken('hesap-A', metadata);
  await basladi.promise;
  const devamEt = app.pushKaydiniAskidaTut();
  assert.equal(await app.unregisterPushToken(), true);
  assert.equal(await app.registerPushToken('hesap-A', metadata), false);
  const eski = C.baglar().bekleyen[0];
  await app.bekleyenPushBirakmalariniGonder();
  assert.equal(C.istekler.length, 1);
  devamEt();

  C.disk.set(authKey, 'hesap-B');
  assert.equal(await app.registerPushToken('hesap-B', metadata), true);
  const yeni = C.baglar().aktif[0];
  assert.notEqual(yeni.kurulum_id, eski.kurulum_id);
  gecikmisKayit.resolve(basariliKayit);
  assert.equal(await kayit, true);
  await app.bekleyenPushBirakmalariniGonder();
  assert.deepEqual(C.baglar(), { aktif: [yeni], bekleyen: [eski] });
  assert.deepEqual(C.istekler.at(-1), { yol: '/notifications/release', body: eski });
  T.ok('A cikisi agi beklemez ve geciken A yaniti B bagina dokunmaz', true);
}

T.H('SecureStore gecisi ve bozuk kayit');
{
  const C = cihazKur();
  C.disk.set('kaymakPushCihazV1', JSON.stringify({ kurulum_id: id, aktif: null, bekleyen: [{ token, bag_nesli: '3' }] }));
  C.yanit(async () => ({ status: 503 }));
  await C.load().bekleyenPushBirakmalariniGonder();
  assert.deepEqual(C.baglar().bekleyen, [{ token, kurulum_id: id, bag_nesli: '3' }]);
  C.disk.set(kurulumKey, '{bozuk');
  await C.load().bekleyenPushBirakmalariniGonder();
  assert.deepEqual(C.baglar().bekleyen, [{ token, kurulum_id: id, bag_nesli: '3' }]);
  T.ok('Kimlik bozulsa da V1 birakmalari bagin kendi kimligiyle korunur', true);

  C.disk.set(baglarKey, '{bozuk');
  C.disk.set(authKey, 'hesap-A');
  C.yanit(async () => basariliKayit);
  assert.equal(await C.load().registerPushToken('hesap-A', metadata), true);
  assert.equal(C.disk.get(kurulumKey), id);
  assert.equal(C.baglar().aktif.length, 1);
  T.ok('Bozuk kuyruk yeni kaydi kilitlemez ve kurulum UUIDsi kalir', true);
}

T.H('Cikista tepsi temizligi');
{
  const cihaz = cihazKur();
  assert.equal(await cihaz.load().unregisterPushToken(), true);
  assert.equal(cihaz.dismissCount(), 1);
  T.ok('K8 cikisi tepsiyi bosaltir', true);
}

T.bitir();
