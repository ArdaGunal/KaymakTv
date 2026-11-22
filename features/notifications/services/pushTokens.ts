import { Platform } from 'react-native';
import { randomUUID } from 'expo-crypto';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
// ⚠️ `expo-secure-store` DEĞİL, projenin platform-farkında sarmalayıcısı:
// web'de yerel keychain yok, sarmalayıcı `localStorage`'a düşüyor. Doğrudan
// `expo-secure-store` kullanmak web'de patlardı (`utils/secureStorage.ts`).
import * as SecureStore from '../../../utils/secureStorage';
import axios from 'axios';
import { pushBaglariniOku, pushBaglariniYaz, pushKurulumunuOku, type PushBag } from './pushBagDeposu';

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
let ucan: { auth: string; sonuc: Promise<boolean> } | null = null;
let cikisSayisi = 0;
let kayitDonemi = 0;
let sonDeneme: { anahtar: string; bag: PushBag } | null = null;

/** Çıkış başladıktan sonra eski oturum için yeni istek başlatılmaz. */
export function pushKaydiniAskidaTut(): () => void {
  cikisSayisi++;
  kayitDonemi++;
  return () => { cikisSayisi--; };
}

export function registerPushToken(accessToken: string): Promise<boolean> {
  if (cikisSayisi) return Promise.resolve(false);
  if (ucan?.auth === accessToken) return ucan.sonuc;
  const sonuc = registerTekil(accessToken, kayitDonemi).finally(() => {
    if (ucan?.sonuc === sonuc) ucan = null;
  });
  ucan = { auth: accessToken, sonuc };
  return sonuc;
}

async function registerTekil(auth: string, donem: number): Promise<boolean> {
  const oturumAcik = () => donem === kayitDonemi && !cikisSayisi;
  let istek: PushBag | undefined;
  try {
    if (!KAYMAK_WORKER_URL || Date.now() < beklemeBitis) return false;
    const platform = currentPlatform();
    if (!platform) return false;
    const token = await getExpoPushToken();
    if (!token || (await getAuthToken()) !== auth || !oturumAcik()) return false;

    const anahtar = JSON.stringify([platform, token, auth]);
    if (sonKayit?.anahtar === anahtar && Date.now() - sonKayit.zaman < TAZELEME_ARALIGI_MS) return true;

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
      { traktAccessToken: auth, platform, ...bag },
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
      if (oturumAcik()) sonKayit = { anahtar, zaman: Date.now() };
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
  }
}
