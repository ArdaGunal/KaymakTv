import { Platform } from 'react-native';
import * as SecureStore from '../../utils/secureStorage';
import { onSupabaseKimlikReddi, supabaseKimliginiDurdur } from '../../features/feed/services/supabaseKimlik';
import { isKaymakSessionToken, refreshAccessToken } from '../api/traktClient';
import { belgeyiZorlaYenile } from './oturumYenile';
import { diskOturumunuDenetle, oturumSuresiDolduBildir } from './oturumDenetimi';
import { onOturumKusagiDegisti, oturumDiskIsi, oturumKorumasiniAl } from './sessionEpoch';

/**
 * v1.0.4 · WEB-ESKİ-SEKME-OTURUM (kullanıcının üç maddesi, bundan fazlası yok). Yalnız web.
 * Kök (F5 testi 12-25): diskteki anahtar geçerliydi, sekme bellektekini kullanıyordu.
 *   1. 401'de ya da sekme öne gelince ÖNCE diskteki anahtar okunur; farklıysa o kullanılır. Aynıysa bir
 *      kez yenileme denenir (Trakt: kasa; Google: oturum-yenile).
 *   2. Kurtarılamıyorsa Supabase belge isteğinin ~130 sn'lik 401 döngüsü durur.
 *   3. Kesin bittiyse mevcut çıkış yolu açık «süre doldu» uyarısıyla (sessiz misafir yok). İnternet
 *      yokluğu, 429, 5xx uyarı çıkarmaz, çıkış yaptırmaz: döngü durur, seyrek yeniden denenir
 *      (5 dk, sonra 15 dk'da bir; tarayıcı yeniden çevrimiçi olunca ve sekme öne gelince hemen).
 *      Her denemede önce disk okunur.
 *   Sunucu belgeyi «sağlam» dedi (`gerek_yok`) ama aynı belge yine reddedildiyse kesin bitmiş sayılır.
 */
export const YENIDEN_DENEME_MS = [5 * 60_000, 15 * 60_000] as const;

type Deneme = 'yolda' | 'gecici' | 'saglam';
let reddedilenBelge: string | null = null;
const denenen = new Map<string, Deneme>();
let zaman: ReturnType<typeof setTimeout> | undefined;
let sira = 0;

function sifirla(): void {
  clearTimeout(zaman);
  zaman = undefined;
  sira = 0;
  reddedilenBelge = null;
  denenen.clear();
}
// Çıkış ya da hesap değişimi: bekleyen yeniden deneme eski oturuma ait.
onOturumKusagiDegisti(sifirla);

function yenidenDenemeyiKur(belge: string): void {
  clearTimeout(zaman);
  const gecikme = YENIDEN_DENEME_MS[Math.min(sira, YENIDEN_DENEME_MS.length - 1)];
  sira++;
  zaman = setTimeout(() => {
    zaman = undefined;
    if (denenen.get(belge) !== 'gecici') return;
    denenen.delete(belge);
    void eskiSekmeyiKurtar(belge);
  }, gecikme);
}

export type KurtarmaSonucu = 'diskten' | 'yenileme' | 'denendi' | 'bitti';

export async function eskiSekmeyiKurtar(reddedilen: string): Promise<KurtarmaSonucu> {
  const guncel = oturumKorumasiniAl();
  reddedilenBelge = reddedilen;
  supabaseKimliginiDurdur(reddedilen);
  const disk = await oturumDiskIsi(() => SecureStore.getItemAsync('traktAccessToken'));
  if (disk !== reddedilen) {
    sifirla();
    diskOturumunuDenetle();
    return 'diskten';
  }
  const onceki = denenen.get(reddedilen);
  if (onceki === 'saglam') {
    // Sunucu belgeyi sağlam dedi, yenilemeye gerek görmedi; aynı belge yine reddedildi → kesin bitti.
    sifirla();
    oturumSuresiDolduBildir();
    return 'bitti';
  }
  if (onceki) return 'denendi';
  denenen.set(reddedilen, 'yolda');
  let gecici = false;
  try {
    if (isKaymakSessionToken(reddedilen)) {
      // 401 → `workerYanitKoruyucu` (süre doldu / hesap geçersiz).
      const sonuc = await belgeyiZorlaYenile(reddedilen);
      if (sonuc === 'gerek_yok') {
        denenen.set(reddedilen, 'saglam');
        reddedilenBelge = null;
        supabaseKimliginiDurdur(null);
      } else if (sonuc === 'ertelendi') {
        gecici = true;
      }
    } else {
      // Kasa yenilerse yeni anahtar olayla gelir; «oturum sona erdi» → süre doldu yolu.
      await refreshAccessToken(reddedilen);
    }
  } catch {
    gecici = true; // Geçici: uyarı yok, çıkış yok.
  }
  if (gecici && guncel() && denenen.get(reddedilen) === 'yolda') {
    denenen.set(reddedilen, 'gecici');
    yenidenDenemeyiKur(reddedilen);
  }
  return 'yenileme';
}

/** Geçici hatada bekleyen deneme varsa hemen dener (sekme öne geldi / bağlantı döndü). */
function bekleyeniDene(): boolean {
  if (!reddedilenBelge || denenen.get(reddedilenBelge) !== 'gecici') return false;
  clearTimeout(zaman);
  zaman = undefined;
  denenen.delete(reddedilenBelge);
  void eskiSekmeyiKurtar(reddedilenBelge);
  return true;
}

/** Sekme öne geldi: önce disk; geçici hatada bekleyen deneme hemen yapılır. */
export function eskiSekmeOneGeldi(): void {
  if (Platform.OS !== 'web') return;
  if (!bekleyeniDene()) diskOturumunuDenetle();
}

/** Yalnız web: Supabase belge reddini ve tarayıcının yeniden çevrimiçi olmasını dinler. */
export function eskiSekmeKurtariciniKur(): () => void {
  if (Platform.OS !== 'web') return () => {};
  const birak = onSupabaseKimlikReddi((belge) => { void eskiSekmeyiKurtar(belge); });
  const w = (globalThis as { window?: { addEventListener?: Function; removeEventListener?: Function } }).window;
  const cevrimici = () => { bekleyeniDene(); };
  w?.addEventListener?.('online', cevrimici);
  return () => {
    birak();
    w?.removeEventListener?.('online', cevrimici);
  };
}

/** Yalnız testler. */
export function eskiSekmeDurumunuSifirla(): void {
  sifirla();
}
