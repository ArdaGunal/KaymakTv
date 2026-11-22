import { Platform } from 'react-native';
import { randomUUID } from 'expo-crypto';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
// ⚠️ `expo-secure-store` DEĞİL, projenin platform-farkında sarmalayıcısı:
// web'de yerel keychain yok, sarmalayıcı `localStorage`'a düşüyor. Doğrudan
// `expo-secure-store` kullanmak web'de patlardı (`utils/secureStorage.ts`).
import * as SecureStore from '../../../utils/secureStorage';
import axios from 'axios';

import { logError, logWarning } from '../../../utils/errorLog';

/**
 * F3 — push token kayıt/silme (docs/design/notifications.md F3).
 *
 * ==========================================================================
 * 🔴 BU KLASÖR F3'E KADAR BİLEREK AÇILMADI — ve bu dosya BAĞLI DOĞUYOR
 * ==========================================================================
 * `features/notifications/services/` bir kez açılmıştı: beş dosya
 * (`types.ts`, `hooks/useNotifications.ts`, `services/{expoPush,webPush,
 * notificationApi}.ts`) `return null` / `console.log` döndüren, hiçbir
 * yerden import edilmeyen TODO stub'ları olarak yazıldı ve **silindi**
 * (HISTORY Madde 165). `AI_RULES` §2.5: *"ileride lazım olur diye
 * bağlanmamış state/fonksiyon ekleme."*
 *
 * Bu dosya aynı turda `useNotificationSetup` ve `AuthContext`'e bağlanıyor.
 *
 * ==========================================================================
 * 🔴 TOKEN DOĞRUDAN SUPABASE'E YAZILMAZ
 * ==========================================================================
 * `push_tokens` tablosunda RLS açık ve HİÇBİR politika yok
 * (`supabase/schema/035_push_tokens.sql`) — anon anahtarla erişilemez.
 * Sebebi ciddi: Expo'nun gönderim ucu geçerli bir token için kimlik
 * doğrulaması İSTEMEZ, yani token sızarsa onu ele geçiren herkes o cihaza
 * bildirim gönderebilir. Kimlik Worker'da doğrulanır, yazımı `service_role`
 * yapar. (Aynı desen: `feedApi.ts` → Worker → Supabase.)
 */

const KAYMAK_WORKER_URL = process.env.EXPO_PUBLIC_KAYMAK_WORKER_URL || '';

/** `push_tokens.platform` CHECK kısıtıyla AYNI küme. */
type PushPlatform = 'ios' | 'android' | 'web';

type PushBag = { token: string; bag_nesli: string };
type PushCihaz = { kurulum_id: string; aktif: PushBag | null; bekleyen: PushBag[] };

// K8: yerel kullanıcı anahtarları silinse de kurulum kimliği ve bırakma kuyruğu kalır.
const PUSH_CIHAZ_ANAHTARI = 'kaymakPushCihazV1';
let cihazIslemleri = Promise.resolve();

function cihazIslemi<T>(islem: () => Promise<T>): Promise<T> {
  const sonuc = cihazIslemleri.then(islem);
  cihazIslemleri = sonuc.then(() => {}, () => {});
  return sonuc;
}

async function cihazOku(): Promise<PushCihaz> {
  const ham = await SecureStore.getItemAsync(PUSH_CIHAZ_ANAHTARI);
  if (ham) return JSON.parse(ham);
  const cihaz = { kurulum_id: randomUUID(), aktif: null, bekleyen: [] };
  await cihazYaz(cihaz);
  return cihaz;
}

function cihazYaz(cihaz: PushCihaz): Promise<void> {
  return SecureStore.setItemAsync(PUSH_CIHAZ_ANAHTARI, JSON.stringify(cihaz));
}

const pushIstekSecenekleri = { headers: { 'Content-Type': 'application/json' }, timeout: 8000 };
let bekleyenBirakmaTuru: Promise<void> | null = null;

/** AuthProvider açılışında ve öne gelişte; oturum ya da bildirim izni gerekmez. */
export function bekleyenPushBirakmalariniGonder(): Promise<void> {
  if (!currentPlatform()) return Promise.resolve();
  if (bekleyenBirakmaTuru) return bekleyenBirakmaTuru;
  bekleyenBirakmaTuru = cihazIslemi(async () => {
    try {
      await bekleyenleriBirak(await cihazOku());
    } catch (error) {
      logError('pushTokens.release', error);
    }
  }).finally(() => { bekleyenBirakmaTuru = null; });
  return bekleyenBirakmaTuru;
}

async function bekleyenleriBirak(cihaz: PushCihaz): Promise<void> {
  if (!KAYMAK_WORKER_URL) return;
  while (cihaz.bekleyen.length > 0) {
    const [bag, ...kalan] = cihaz.bekleyen;
    const res = await axios.post(
      `${KAYMAK_WORKER_URL}/notifications/release`,
      { ...bag, kurulum_id: cihaz.kurulum_id },
      pushIstekSecenekleri,
    );
    if (res.status !== 204) return;
    await cihazYaz({ ...cihaz, bekleyen: kalan });
    cihaz.bekleyen = kalan;
  }
}

function currentPlatform(): PushPlatform | null {
  if (Platform.OS === 'ios') return 'ios';
  if (Platform.OS === 'android') return 'android';
  // Web push F4'ün işi — bugün kayıt yapmıyoruz. `null` dönmek, çağıranın
  // sessizce vazgeçmesini sağlıyor.
  return null;
}

/**
 * Cihazın Expo push token'ını alır.
 *
 * 🔴 `Device.isDevice` KONTROLÜ ZORUNLU: emülatörde `getExpoPushTokenAsync`
 * hata fırlatır. Kontrol olmasaydı her emülatör açılışında bir hata
 * loglanırdı ve gerçek sorunlar o gürültüde kaybolurdu.
 *
 * @returns token ya da `null` (asla throw etmez)
 */
export async function getExpoPushToken(): Promise<string | null> {
  try {
    if (!Device.isDevice) return null;

    const izin = await Notifications.getPermissionsAsync();
    // İzin yoksa token istemek anlamsız — ve bazı sürümlerde hata verir.
    // İzin akışı `useNotificationSetup`'ın işi; burada yalnızca kontrol.
    if (izin.status !== 'granted') return null;

    // ⚠️ `projectId` OLMADAN çağırmak EAS build'lerinde çalışır ama bazı
    // ortamlarda "No projectId found" ile patlar. `app.json`'daki
    // `extra.eas.projectId` zaten var (notifications.md F0 satırı).
    const sonuc = await Notifications.getExpoPushTokenAsync();
    const token = sonuc?.data;
    return typeof token === 'string' && token ? token : null;
  } catch (error) {
    logError('pushTokens.getExpoPushToken', error);
    return null;
  }
}

/** Worker çağrısı için kimlik. Yoksa `null` → çağrı hiç yapılmaz. */
async function getAuthToken(): Promise<string | null> {
  try {
    return await SecureStore.getItemAsync('traktAccessToken');
  } catch (error) {
    logError('pushTokens.auth', error);
    return null;
  }
}

/**
 * Cihazı kullanıcıya bağlar. Uygulama her açılışta çağırır.
 *
 * 🔴 HER AÇILIŞTA ÇAĞRILMASI BİLİNÇLİ: Worker `last_seen_at`'i tazeliyor ve
 * 90 günlük ölü token süpürmesi buna bakıyor (035_push_tokens.sql). Yalnızca
 * "ilk kurulumda bir kez" çağırsaydık, uygulamayı düzenli kullanan ama 3
 * aydır kimseden bildirim almamış bir kullanıcının token'ı silinirdi.
 *
 * 🔴 ASLA THROW ETMEZ. Açılış akışından çağrılıyor; buradan sızacak bir hata
 * bildirim kurulumunun tamamını düşürürdü.
 */
// ==========================================================================
// 🔴 M466 · KAYIT TEKRARLANAMAZ — Discord `pushTokens.register` 429 (2026-10-09)
// ==========================================================================
// Çağıran (`useNotificationSetup`) bunu planlama efektinin İÇİNDEN, imza
// karşılaştırmasından ÖNCE çağırıyor; efekt izlenenler/takvim/ilerleme her
// değiştiğinde yeniden koşuyor. Bir senkron/içe aktarma sırasında dakikada
// onlarca kayıt gidiyor, Worker'ın dakikada 20 sınırı 429 dönüyordu.
// Çözüm ÇAĞIRANDA değil BURADA: kim ne sıklıkla çağırırsa çağırsın aynı
// hesap + aynı token için süreç başına en çok bir istek (12 sa'te bir tazele).
// Soğuk açılışta bellek sıfırlandığı için «her açılışta last_seen_at» kuralı
// (yukarı) aynen korunur. 429'da 10 dk denenmez ve Discord'a hata gitmez.
const TAZELEME_ARALIGI_MS = 12 * 60 * 60 * 1000;
const SINIR_BEKLEMESI_MS = 10 * 60 * 1000;
let sonKayit: { anahtar: string; zaman: number } | null = null;
let beklemeBitis = 0;
let ucan: Promise<boolean> | null = null;
let cikisSayisi = 0;

/** Çıkış tamamlanana kadar eski oturumdan yeni kayıt başlatma. */
export function pushKaydiniAskidaTut(): () => void {
  cikisSayisi++;
  return () => { cikisSayisi--; };
}

function kayitHafizasiniSifirla(): void {
  sonKayit = null;
  beklemeBitis = 0;
}

export function registerPushToken(accessToken: string): Promise<boolean> {
  if (cikisSayisi) return Promise.resolve(false);
  if (ucan) return ucan;
  const p = cihazIslemi(() => registerTekil(accessToken)).finally(() => { ucan = null; });
  ucan = p;
  return p;
}

async function registerTekil(accessToken: string): Promise<boolean> {
  try {
    if (!KAYMAK_WORKER_URL || cikisSayisi) return false;
    if (Date.now() < beklemeBitis) return false;

    const platform = currentPlatform();
    if (!platform) return false;

    const token = await getExpoPushToken();
    if (!token) return false;

    const auth = await getAuthToken();
    if (!auth || auth !== accessToken || cikisSayisi) return false;

    // Hesap ayrımı için kimliğin yalnız kuyruğu tutulur (tam kimlik bellekte değil).
    const anahtar = `${platform}|${token}|${auth.slice(-16)}`;
    if (sonKayit?.anahtar === anahtar && Date.now() - sonKayit.zaman < TAZELEME_ARALIGI_MS) {
      return true;
    }

    const cihaz = await cihazOku();
    // Aynı token yeniden bağlanmadan önce eski bırakma tamamlanmalı. Aynı hesap
    // tekrar giriş yaptığında Worker mevcut bağın neslini koruyabilir.
    if (cihaz.bekleyen.some((bag) => bag.token === token)) {
      await bekleyenleriBirak(cihaz);
      if (cihaz.bekleyen.some((bag) => bag.token === token)) return false;
    }
    if ((await getAuthToken()) !== auth || cikisSayisi) return false;

    const res = await axios.post(
      `${KAYMAK_WORKER_URL}/notifications/register`,
      { traktAccessToken: auth, platform, token, kurulum_id: cihaz.kurulum_id },
      { ...pushIstekSecenekleri, timeout: 12000 },
    );
    const ok = res.data?.success === true;
    if (ok) {
      const nesil = res.data.bag_nesli;
      if (typeof nesil === 'string' && /^[1-9][0-9]{0,18}$/.test(nesil)) {
        if (cihaz.aktif && cihaz.aktif.token !== token) cihaz.bekleyen.push(cihaz.aktif);
        cihaz.aktif = { token, bag_nesli: nesil };
        await cihazYaz(cihaz);
      }
      sonKayit = { anahtar, zaman: Date.now() };
    }
    return ok;
  } catch (error: any) {
    if (error?.response?.status === 429) {
      beklemeBitis = Date.now() + SINIR_BEKLEMESI_MS;
      logWarning('pushTokens.register.429', error);
      return false;
    }
    logError('pushTokens.register', error);
    return false;
  }
}

/** Kimlik silinmeden çağrılır. Yoldaki register sonucu önce diske yazılır. */
export function unregisterPushToken(): Promise<boolean> {
  return cihazIslemi(unregisterTekil);
}

async function unregisterTekil(): Promise<boolean> {
  kayitHafizasiniSifirla();
  try {
    const platform = currentPlatform();
    if (!platform) return false;

    const cihaz = await cihazOku();
    const bag = cihaz.aktif;
    if (bag) {
      // Ağ çağrısından önce kalıcılaştır: zaman aşımında ve uygulama kapanırsa tekrar denenir.
      cihaz.aktif = null;
      cihaz.bekleyen.push(bag);
      await cihazYaz(cihaz);
    }
    if (!KAYMAK_WORKER_URL) return false;

    const token = bag?.token ?? await getExpoPushToken();
    if (!token) return false;

    const auth = await getAuthToken();
    if (!auth) return false;

    const res = await axios.post(
      `${KAYMAK_WORKER_URL}/notifications/unregister`,
      { traktAccessToken: auth, platform, token, ...(bag ? { bag_nesli: bag.bag_nesli } : {}) },
      pushIstekSecenekleri,
    );
    const ok = res.data?.success === true;
    if (ok && bag) {
      cihaz.bekleyen.pop();
      await cihazYaz(cihaz);
    }
    return ok;
  } catch (error) {
    logError('pushTokens.unregister', error);
    return false;
  }
}
