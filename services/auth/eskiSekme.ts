import { Platform } from 'react-native';
import * as SecureStore from '../../utils/secureStorage';
import { onSupabaseKimlikReddi, supabaseKimliginiDurdur } from '../../features/feed/services/supabaseKimlik';
import { isKaymakSessionToken, refreshAccessToken } from '../api/traktClient';
import { belgeyiZorlaYenile } from './oturumYenile';
import { diskOturumunuDenetle } from './oturumDenetimi';
import { oturumDiskIsi } from './sessionEpoch';

/**
 * v1.0.4 · WEB-ESKI-SEKME-OTURUM (kullanıcının üç maddesi, bundan fazlası yok). Yalnız web.
 * Kök (F5 testi 12-25): diskteki anahtar geçerliydi, sekme bellektekini kullanıyordu.
 *   1. 401'de ya da sekme öne gelince ÖNCE diskteki anahtar okunur; farklıysa o kullanılır. Aynıysa bir
 *      kez yenileme denenir (Trakt: kasa; Google: oturum-yenile).
 *   2. Kurtarılamıyorsa Supabase belge isteğinin ~130 sn'lik 401 döngüsü durur.
 *   3. Kesin bittiyse mevcut çıkış yolu açık «süre doldu» uyarısıyla (sessiz misafir yok). İnternet
 *      yokluğu, 429, 5xx uyarı çıkarmaz, çıkış yaptırmaz: döngü durur, sekme öne gelince yine denenir.
 */
let reddedilenBelge: string | null = null;
const denenen = new Set<string>();

export type KurtarmaSonucu = 'diskten' | 'yenileme' | 'denendi';

export async function eskiSekmeyiKurtar(reddedilen: string): Promise<KurtarmaSonucu> {
  reddedilenBelge = reddedilen;
  supabaseKimliginiDurdur(reddedilen);
  const disk = await oturumDiskIsi(() => SecureStore.getItemAsync('traktAccessToken'));
  if (disk !== reddedilen) {
    reddedilenBelge = null;
    diskOturumunuDenetle();
    return 'diskten';
  }
  if (denenen.has(reddedilen)) return 'denendi';
  denenen.add(reddedilen);
  try {
    if (isKaymakSessionToken(reddedilen)) {
      // 401 → `workerYanitKoruyucu` (süre doldu / hesap geçersiz). Belge sunucuda sağlamsa döngü açılır.
      if ((await belgeyiZorlaYenile(reddedilen)) === 'gerek_yok') supabaseKimliginiDurdur(null);
    } else {
      // Kasa yenilerse yeni anahtar olayla gelir; «oturum sona erdi» → süre doldu yolu.
      await refreshAccessToken(reddedilen);
    }
  } catch {
    // Geçici: uyarı yok, çıkış yok.
  }
  return 'yenileme';
}

/** Sekme öne geldi: reddedilmiş bir belge varsa disk yeniden okunur ve bir deneme hakkı daha doğar. */
export function eskiSekmeOneGeldi(): void {
  if (Platform.OS !== 'web') return;
  denenen.clear();
  if (reddedilenBelge) void eskiSekmeyiKurtar(reddedilenBelge);
  else diskOturumunuDenetle();
}

/** Yalnız web: Supabase belge reddini dinler. */
export function eskiSekmeKurtariciniKur(): () => void {
  if (Platform.OS !== 'web') return () => {};
  return onSupabaseKimlikReddi((belge) => { void eskiSekmeyiKurtar(belge); });
}

/** Yalnız testler. */
export function eskiSekmeDurumunuSifirla(): void {
  reddedilenBelge = null;
  denenen.clear();
}
