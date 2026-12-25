import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import { Image } from 'expo-image';
import { OUTBOX_PREFIX } from '../library/outbox/types';
import { HIDDEN_OUTBOX_PREFIX } from '../library/hiddenOutbox/types';
import { TAKIP_NOTU_ONEKI } from '../library/takipNotu';
import { oturumDiskIsi, oturumKorumasiniAl } from './sessionEpoch';
import { LISTE_AKTARIM_ONEKI } from '../lists/listeAktarimAnahtari';
import { KURAL_ONAYI_ANAHTARI } from '../../utils/kuralOnayi';
import { SURUM_ONBELLEK_ANAHTARI } from '../../features/versionGate/services/surumKarari';

/**
 * ÇIKIŞ DENETİMİ — Kimlik planı Faz 4d (M517) · D8.
 *
 * Kullanıcı (2026-10-12): *«Bir kullanıcı "Çıkış Yap" butonuna basıyorsa, sistemin onu
 * tamamen unutmasını, cihazda hiçbir kırıntı (cookie, cache, isim) bırakmamasını beklerim.»*
 * (2026-10-13): *«Çıkış Yap eylemi cihazı %100 temizlemelidir (stateless)… Kullanıcı "Yine
 * de Çık" derse, çevrimdışı kuyruk dahil cihazdaki her şeyi (sıfır kırıntı) silelim.»*
 * → M439'daki «bekleyen izleme kuyruğu çıkışta korunur» kuralı KALKTI; yerine çıkıştan
 * önce uyarı (`bekleyenIsSayisi`).
 *
 * Çıkışta cihazda KALAN AsyncStorage anahtarları = bu izin listesi. Üç kimliksiz telemetri
 * anahtarı (M529) ve sürüm kapısı kaydı (K-71/1) kalır, dil seçimi dahil diğerleri gider.
 * Buraya anahtar eklemek = D8'e istisna → kullanıcıya sor,
 * gerekçeyi yanına yaz (`tests/arayuz/cikis-denetimi.test.mjs` bu listeyi denetler).
 *
 * SecureStore (web'de localStorage) anahtarları `AuthContext.removeKeys`'te tek tek
 * siliniyor — test, kodda yazılan HER SecureStore anahtarının orada silindiğini denetler.
 */
export const CIKISTA_KALAN_ANAHTARLAR: readonly string[] = [
  // D8 İSTİSNASI — DISCORD-01 (M529), kullanıcı onayı 2026-10-18: *«Normal 'Çıkış Yap' işleminde bu
  // 3 anahtar silinmesin.»* Üçü de KİMLİĞE BAĞLI DEĞİL (isim/e-posta/token yok):
  //   kurulum kimliği = rastgele `ins_…`; aynı cihazdan gelen hatalar ayırt edilsin diye.
  //   günlük 20 tavanı + 24 saat parmak izi = spam koruması. Silinince her çıkış-giriş korumayı
  //   sıfırlıyor, aynı hata Discord'a yeniden yağıyordu (12:28 seli).
  // Hesap SİLMEDE kurulum kimliği yenilenir (`telemetry.kurulumKimliginiYenile`), sayaçlar kalır.
  // Adlar `services/api/telemetry.ts` → `TELEMETRI_ANAHTARLARI` ile aynı (test denetler).
  '@kaymak_install_id_v1',
  '@kaymak_telemetry_quota_v1',
  '@kaymak_telemetry_seen_v1',
  // D8'e ikinci istisna (K-71/1): açılışta çevrimdışı engel için kalır, kişisel veri içermez.
  SURUM_ONBELLEK_ANAHTARI,
];

/** Sunucuya henüz gitmemiş işaretleme + gizleme işi sayısı (diskteki kuyruklardan). */
export async function bekleyenIsSayisi(): Promise<number> {
  try {
    const anahtarlar = (await AsyncStorage.getAllKeys()).filter(
      (k) => k.startsWith(OUTBOX_PREFIX) || k.startsWith(HIDDEN_OUTBOX_PREFIX)
    );
    if (anahtarlar.length === 0) return 0;
    let toplam = 0;
    for (const [, deger] of await AsyncStorage.multiGet(anahtarlar)) {
      try {
        const jobs = deger ? JSON.parse(deger)?.jobs : null;
        if (Array.isArray(jobs)) toplam += jobs.length;
      } catch {
        // Bozuk kayıt sayılmaz — zaten gönderilemez.
      }
    }
    return toplam;
  } catch {
    return 0;
  }
}

const KUYRUK_ONEKLERI = [OUTBOX_PREFIX, HIDDEN_OUTBOX_PREFIX];
const sahibi = (anahtar: string): string | null => {
  const onek = [...KUYRUK_ONEKLERI, LISTE_AKTARIM_ONEKI, TAKIP_NOTU_ONEKI].find((o) => anahtar.startsWith(o));
  return onek ? anahtar.slice(onek.length).toLowerCase() : null;
};

/**
 * v1.0.4 · Ç7: bekleyen iş sahibine göre. `benim` = `sahip`'in (giren hesabın) kuyruğu, `baska` = öbür
 * hesapların. Girişte uyarı yalnız `baska` için sorulur. `sahip` yoksa (yeni hesap) hepsi `baska`.
 */
export async function bekleyenIsSayilari(sahip: string | null): Promise<{ benim: number; baska: number }> {
  const sayi = { benim: 0, baska: 0 };
  const ben = sahip?.toLowerCase() ?? null;
  try {
    const anahtarlar = (await AsyncStorage.getAllKeys()).filter((k) => KUYRUK_ONEKLERI.some((o) => k.startsWith(o)));
    if (anahtarlar.length === 0) return sayi;
    for (const [anahtar, deger] of await AsyncStorage.multiGet(anahtarlar)) {
      try {
        const jobs = deger ? JSON.parse(deger)?.jobs : null;
        if (Array.isArray(jobs)) sayi[sahibi(anahtar) === ben ? 'benim' : 'baska'] += jobs.length;
      } catch {
        // Bozuk kayıt sayılmaz — zaten gönderilemez.
      }
    }
  } catch {
    // Okunamadı: uyarı yok (bugünkü `bekleyenIsSayisi` gibi).
  }
  return sayi;
}

/**
 * v1.0.4 · P2: uyarı metni için döküm. `kaymak` = henüz hiçbir yere yazılmamış iş; `trakt` = KaymakTV'de
 * kayıtlı, yalnız Trakt'a gönderilecek iş (kaybolacak denmez). `haric`: bu hesabın kuyruğu sayılmaz.
 */
export async function bekleyenIsDokumu(haric?: string | null): Promise<{ kaymak: number; trakt: number }> {
  const sayi = { kaymak: 0, trakt: 0 };
  try {
    const anahtarlar = (await AsyncStorage.getAllKeys()).filter((k) => KUYRUK_ONEKLERI.some((o) => k.startsWith(o))
      && (!haric || sahibi(k) !== haric.toLowerCase()));
    if (anahtarlar.length === 0) return sayi;
    for (const [, deger] of await AsyncStorage.multiGet(anahtarlar)) {
      try {
        const jobs = deger ? JSON.parse(deger)?.jobs : null;
        if (Array.isArray(jobs)) for (const job of jobs) sayi[job?.okundu === true ? 'trakt' : 'kaymak']++;
      } catch {
        // Bozuk kayıt sayılmaz — zaten gönderilemez.
      }
    }
  } catch {
    // Okunamadı: uyarı yok (bugünkü `bekleyenIsSayisi` gibi).
  }
  return sayi;
}

/**
 * Başka hesapla giriş onaylandı: öbür sahiplerin kuyrukları, takip notları ve liste aktarım kayıtları silinir; cihazdaki
 * kural onayı kaydı da gider ki yeni hesap onu devralmasın. `sahip`'in kendi kayıtları kalır.
 */
export async function baskaSahibinIzleriniSil(sahip: string | null, yalnizTakipNotlari = false): Promise<void> {
  const ben = sahip?.toLowerCase() ?? null;
  const guncel = oturumKorumasiniAl();
  await oturumDiskIsi(async () => {
    if (!guncel()) return;
    const silinecek = (await AsyncStorage.getAllKeys()).filter((k) => {
      if (yalnizTakipNotlari && !k.startsWith(TAKIP_NOTU_ONEKI)) return false;
      const s = sahibi(k);
      return s !== null && s !== ben;
    });
    if (!yalnizTakipNotlari) silinecek.push(KURAL_ONAYI_ANAHTARI);
    if (guncel() && silinecek.length) await AsyncStorage.multiRemove(silinecek);
  });
}

/** İzin listesi dışındaki BÜTÜN AsyncStorage anahtarları (kuyruklar dahil). */
export async function cihazAnahtarlariniSil(): Promise<void> {
  const silinecek = (await AsyncStorage.getAllKeys()).filter((k) => !CIKISTA_KALAN_ANAHTARLAR.includes(k));
  if (silinecek.length > 0) await AsyncStorage.multiRemove(silinecek);
}

/** Görsel önbelleği (profil fotoğrafları dahil). Hata çıkışı durdurmaz. */
export async function gorselOnbelleginiSil(): Promise<void> {
  try {
    await Promise.all([Image.clearDiskCache(), Image.clearMemoryCache()]);
  } catch (hata) {
    console.warn('[cikis] görsel önbelleği silinemedi:', hata);
  }
}

/**
 * Yerel Google oturumu — yapılmazsa telefon son Google hesabını hatırlar ve sonraki
 * girişte hesap SEÇTİRMEDEN aynı hesabı verebilir. Web'de yerel oturum yok.
 */
export async function googleOturumunuKapat(): Promise<void> {
  if (Platform.OS === 'web') return;
  try {
    // Tembel yükleme: web paketine girmesin. Yapılandırma dahil (M518 — eskiden
    // `configure()` yapılmadan çağrılıyor ve sessizce düşüyordu).
    const { googleSigninCikis } = require('./googleSignin');
    await googleSigninCikis();
  } catch (hata) {
    console.warn('[cikis] Google oturumu kapatılamadı:', hata);
  }
}
