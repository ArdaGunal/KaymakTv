import { Platform } from 'react-native';
import { randomUUID } from 'expo-crypto';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
// ⚠️ `expo-secure-store` DEĞİL, projenin platform-farkında sarmalayıcısı:
// web'de yerel keychain yok, sarmalayıcı `localStorage`'a düşüyor. Doğrudan
// `expo-secure-store` kullanmak web'de patlardı (`utils/secureStorage.ts`).
import * as SecureStore from '../../../utils/secureStorage';
import axios from 'axios';
import type { PushMetadata } from './pushMetadata';
import { pushBaglariniOku, pushBaglariniYaz, pushKurulumunuOku, type PushBag } from './pushBagDeposu';

import { logError, logWarning } from '../../../utils/errorLog';

const KAYMAK_WORKER_URL = process.env.EXPO_PUBLIC_KAYMAK_WORKER_URL || '';

/** `push_tokens.platform` CHECK kısıtıyla AYNI küme. */
type PushPlatform = 'ios' | 'android' | 'web';

let cihazIslemleri = Promise.resolve();

function cihazIslemi<T>(islem: () => Promise<T>): Promise<T> {
  const sonuc = cihazIslemleri.then(islem);
  cihazIslemleri = sonuc.then(() => {}, () => {});
  return sonuc;
}

const pushIstekSecenekleri = { headers: { 'Content-Type': 'application/json' }, timeout: 8000 };
const yoldakiKayitlar = new Set<string>();
const geriCekilmeler = new Map<string, { zaman: number; deneme: number; agHatasi: boolean }>();
let agVar = true;
let birakmaZamanlayicisi: ReturnType<typeof setTimeout> | undefined;
let bekleyenBirakmaTuru: Promise<void> | null = null;
let birakmaTuruTekrar = false;

export function pushAgiDegisti(bagli: boolean): void {
  const geriGeldi = !agVar && bagli;
  agVar = bagli;
  if (geriGeldi) {
    for (const geriCekilme of geriCekilmeler.values()) {
      if (geriCekilme.agHatasi) geriCekilme.zaman = 0;
    }
  }
  if (bagli) void bekleyenPushBirakmalariniGonder();
  else clearTimeout(birakmaZamanlayicisi);
}

/** Ağdan bağımsız yerel çıkıştan sonra ve oturumsuz açılışta çalışabilir. */
export function bekleyenPushBirakmalariniGonder(): Promise<void> {
  if (!currentPlatform() || !agVar) return Promise.resolve();
  if (bekleyenBirakmaTuru) {
    birakmaTuruTekrar = true;
    return bekleyenBirakmaTuru;
  }
  clearTimeout(birakmaZamanlayicisi);
  bekleyenBirakmaTuru = bekleyenleriBirak().catch(() => {
    logWarning('pushTokens.release', new Error('Bekleyen bırakmalar okunamadı veya yazılamadı'));
  }).finally(() => {
    bekleyenBirakmaTuru = null;
    if (birakmaTuruTekrar) {
      birakmaTuruTekrar = false;
      void bekleyenPushBirakmalariniGonder();
    }
  });
  return bekleyenBirakmaTuru;
}

function bagAnahtari({ token, kurulum_id, bag_nesli }: PushBag): string {
  return JSON.stringify([token, kurulum_id, bag_nesli]);
}

async function bekleyenleriBirak(): Promise<void> {
  if (!KAYMAK_WORKER_URL) return;
  const bekleyen = await cihazIslemi(async () => {
    await pushKurulumunuOku();
    return (await pushBaglariniOku()).bekleyen;
  });
  const bekleyenAnahtarlari = new Set(bekleyen.map(bagAnahtari));
  for (const anahtar of geriCekilmeler.keys()) {
    if (!bekleyenAnahtarlari.has(anahtar)) geriCekilmeler.delete(anahtar);
  }
  for (const bag of bekleyen) {
    if (!agVar) return;
    const anahtar = bagAnahtari(bag);
    if (yoldakiKayitlar.has(anahtar)) continue;
    if ((geriCekilmeler.get(anahtar)?.zaman ?? 0) > Date.now()) continue;

    let retryAfter = 0;
    let agHatasi = false;
    try {
      const res = await axios.post(
        `${KAYMAK_WORKER_URL}/notifications/release`, bag,
        { ...pushIstekSecenekleri, validateStatus: () => true },
      );
      if (res.status === 204) {
        await cihazIslemi(async () => {
          const baglar = await pushBaglariniOku();
          baglar.bekleyen = baglar.bekleyen.filter((b) => bagAnahtari(b) !== anahtar);
          await pushBaglariniYaz(baglar);
        });
        geriCekilmeler.delete(anahtar);
        continue;
      }
      const saniye = Number(res.headers?.['retry-after']);
      if (Number.isFinite(saniye) && saniye > 0) retryAfter = saniye * 1000;
    } catch {
      // ACK alınamadı. Aynı bırakma tekrar gönderilebilir.
      agHatasi = true;
    }
    const deneme = Math.min((geriCekilmeler.get(anahtar)?.deneme ?? 0) + 1, 8);
    const sure = Math.max(retryAfter, Math.min(15 * 60_000, 5_000 * 2 ** (deneme - 1)));
    geriCekilmeler.set(anahtar, { deneme, zaman: Date.now() + sure, agHatasi });
  }

  if (agVar && geriCekilmeler.size) {
    const sonraki = Math.min(...Array.from(geriCekilmeler.values(), ({ zaman }) => zaman));
    birakmaZamanlayicisi = setTimeout(() => void bekleyenPushBirakmalariniGonder(), Math.max(0, sonraki - Date.now()));
  }
}

function currentPlatform(): PushPlatform | null {
  if (Platform.OS === 'ios') return 'ios';
  if (Platform.OS === 'android') return 'android';
  // Web push F4'ün işi — bugün kayıt yapmıyoruz. `null` dönmek, çağıranın
  // sessizce vazgeçmesini sağlıyor.
  return null;
}

async function getExpoPushToken(): Promise<string | null> {
  try {
    // Google Play hizmetleri yoksa getExpoPushTokenAsync hata fırlatır. Yayında
    // bu log gürültüsünü önlemek için emülatörü atla. --ag test paketi, Google
    // Play hizmetli emülatörde push/K8 sınaması için token alımına izin verir.
    if (!Device.isDevice && process.env.EXPO_PUBLIC_AG_IZLE !== "1") return null;
    const permission = await Notifications.getPermissionsAsync();
    if (permission.status !== 'granted') return null;
    const token = (await Notifications.getExpoPushTokenAsync())?.data;
    return typeof token === 'string' && token ? token : null;
  } catch (error) {
    logError('pushTokens.getExpoPushToken', error);
    return null;
  }
}

async function getAuthToken(): Promise<string | null> {
  try {
    return await SecureStore.getItemAsync('traktAccessToken');
  } catch (error) {
    logError('pushTokens.auth', error);
    return null;
  }
}

// M466: 12 saat tazeleme ve 429 sonrasında 10 dakika bekleme.
const TAZELEME_ARALIGI_MS = 12 * 60 * 60 * 1000;
const SINIR_BEKLEMESI_MS = 10 * 60 * 1000;
let sonKayit: { anahtar: string; zaman: number } | null = null;
let beklemeBitis = 0;
let ucan: { auth: string; imza: string; sonuc: Promise<boolean> } | null = null;
let cikisSayisi = 0;
let kayitDonemi = 0;
let sonDeneme: { anahtar: string; bag: PushBag } | null = null;

/** Çıkış başladıktan sonra eski oturum için yeni istek başlatılmaz. */
export function pushKaydiniAskidaTut(): () => void {
  cikisSayisi++;
  kayitDonemi++;
  return () => { cikisSayisi--; };
}

export function registerPushToken(
  accessToken: string, metadata: PushMetadata, isCurrent = () => true,
): Promise<boolean> {
  if (cikisSayisi || !isCurrent()) return Promise.resolve(false);
  const imza = JSON.stringify(metadata);
  if (ucan?.auth === accessToken) {
    const mevcut = ucan;
    const donem = kayitDonemi;
    if (mevcut.imza === imza) return mevcut.sonuc;
    return mevcut.sonuc.then(() => donem === kayitDonemi && registerPushToken(accessToken, metadata, isCurrent));
  }
  const sonuc = registerTekil(accessToken, metadata, imza, kayitDonemi).finally(() => {
    if (ucan?.sonuc === sonuc) ucan = null;
  });
  ucan = { auth: accessToken, imza, sonuc };
  return sonuc;
}

async function registerTekil(auth: string, metadata: PushMetadata, imza: string, donem: number): Promise<boolean> {
  const oturumAcik = () => donem === kayitDonemi && !cikisSayisi;
  let istek: PushBag | undefined;
  try {
    if (!KAYMAK_WORKER_URL || Date.now() < beklemeBitis) return false;
    const platform = currentPlatform();
    if (!platform) return false;
    const token = await getExpoPushToken();
    if (!token || (await getAuthToken()) !== auth || !oturumAcik()) return false;

    const anahtar = JSON.stringify([platform, token, auth]);
    const kayitAnahtari = JSON.stringify([anahtar, imza]);
    if (sonKayit?.anahtar === kayitAnahtari && Date.now() - sonKayit.zaman < TAZELEME_ARALIGI_MS) return true;

    istek = await cihazIslemi(async () => {
      if (!oturumAcik()) return;
      const baglar = await pushBaglariniOku();
      const kurulum = await pushKurulumunuOku();
      const onceki = sonDeneme;
      if (onceki?.anahtar === anahtar && baglar.aktif.some((bag) => bag.kurulum_id === onceki.bag.kurulum_id)) {
        return onceki.bag;
      }
      // Yetkiyi HTTP isteğinden önce sakla. Yanıt kaybolsa da çıkışta bu bağ hedeflenebilir.
      const bag: PushBag = { token, kurulum_id: `k8.${kurulum}.${randomUUID()}` };
      baglar.aktif.push(bag);
      await pushBaglariniYaz(baglar);
      if (oturumAcik()) sonDeneme = { anahtar, bag };
      return bag;
    });
    if (!istek || !oturumAcik() || (await getAuthToken()) !== auth || !oturumAcik()) return false;
    const bag = istek;
    yoldakiKayitlar.add(bagAnahtari(bag));
    const res = await axios.post(
      `${KAYMAK_WORKER_URL}/notifications/register`,
      { traktAccessToken: auth, platform, ...bag, ...metadata },
      { ...pushIstekSecenekleri, timeout: 12000 },
    );
    if (res.data?.success !== true) return false;
    await cihazIslemi(async () => {
      const baglar = await pushBaglariniOku();
      const sira = baglar.aktif.findIndex((b) => b.kurulum_id === bag.kurulum_id);
      if (sira < 0 || !oturumAcik()) return;
      const eskiler = baglar.aktif.slice(0, sira);
      baglar.bekleyen.push(...eskiler.filter((b) => b.token !== token));
      baglar.aktif = baglar.aktif.slice(sira);
      await pushBaglariniYaz(baglar);
      if (sonDeneme?.bag.kurulum_id === bag.kurulum_id) sonDeneme = null;
      if (oturumAcik()) sonKayit = { anahtar: kayitAnahtari, zaman: Date.now() };
    });
    return true;
  } catch (error: any) {
    if (error?.response?.status === 429) {
      if (oturumAcik()) beklemeBitis = Date.now() + SINIR_BEKLEMESI_MS;
      logWarning('pushTokens.register.429', new Error('Push kaydı oran sınırında'));
      return false;
    }
    logError('pushTokens.register', new Error('Push kaydı tamamlanamadı'));
    return false;
  } finally {
    if (istek) {
      yoldakiKayitlar.delete(bagAnahtari(istek));
      void bekleyenPushBirakmalariniGonder();
    }
  }
}

/** Çıkış yalnızca kalıcı kuyruk yazımını bekler. HTTP çağrısı oturumsuz yürür. */
export async function unregisterPushToken(): Promise<boolean> {
  kayitDonemi++;
  sonKayit = null;
  sonDeneme = null;
  beklemeBitis = 0;
  ucan = null;
  if (!currentPlatform()) return true;
  try {
    await cihazIslemi(async () => {
      const baglar = await pushBaglariniOku();
      if (!baglar.aktif.length) return;
      baglar.bekleyen.push(...baglar.aktif);
      baglar.aktif = [];
      await pushBaglariniYaz(baglar);
    });
    void bekleyenPushBirakmalariniGonder();
    return true;
  } catch {
    logError('pushTokens.unregister', new Error('Cihaz bağı çıkış kuyruğuna yazılamadı'));
    return false;
  } finally {
    try {
      await Notifications.clearLastNotificationResponseAsync?.();
    } catch (error) {
      logError('pushTokens.clearResponse', error);
    }
    try {
      await Notifications.dismissAllNotificationsAsync();
    } catch (error) {
      logError('pushTokens.dismiss', error);
    }
  }
}
