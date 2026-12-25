import { AppState } from 'react-native';
import { onOturumKusagiDegisti, oturumKusagi } from '../../../services/auth/sessionEpoch';
import { akisSayfasiniOku, type AkisSekmesi } from './akisOku';
import {
  akisDegisimKusagi, akisIlkSayfasiniSessizYaz, akisListesiniOku, ilkOkumayiDinle, useFeedStore,
} from '../store/feedStore';
import { bakisKarari, type BakisKarari } from '../utils/yeniKart';
import { bakisZamanlayicisi, type ZamanlayiciOrtami } from '../utils/bakisZamanlayici';

// AKIS-BALON (v1.0.4) · «Yeni güncellemeler var» yalnız gerçekten yeni kartta.
// Canlılık olayı (kendi izlemesi dahil), öne geliş ve ağın dönmesi artık sayacı doğrudan artırmaz; «bir bak»
// işareti bırakır. Bakış ilk sayfayı ağa TEK istekle sessizce okur, ekrandakiyle karşılaştırır (`yeniKart.ts`):
// balon, en üstteyse sessiz tazeleme ya da hiçbir şey. Hata, aşım ya da bozuk yanıt sessizce geçilir: hata
// bandı, dönen simge, uyarı yok; ekrandaki kartlar aynen kalır. Zamanlama `bakisZamanlayici.ts`'te.

export interface AkisBakisEkrani {
  sekme: AkisSekmesi;
  misafir: boolean;
  sahip: string | null;
  enUstte: boolean;
}

let ekran: AkisBakisEkrani | null = null;

const onde = () => AppState.currentState === 'active';

function balonGorunur(sekme: AkisSekmesi): boolean {
  const durum = akisListesiniOku(sekme);
  return durum.kaynak === 'ag' && useFeedStore.getState().bildirim[sekme] > durum.gorulenBildirim;
}

function uygun(sekme: AkisSekmesi): boolean {
  const durum = akisListesiniOku(sekme);
  return !!ekran && ekran.sekme === sekme && onde() && durum.kaynak === 'ag' && !durum.istek && !balonGorunur(sekme);
}

/** Tek sessiz bakış. Sonuç uçarken liste, oturum, sekme ya da kişi değişirse atılır (`null`). */
export async function akisSessizBak(sekme: AkisSekmesi): Promise<BakisKarari | null> {
  const bas = ekran;
  if (!bas || bas.sekme !== sekme) return null;
  const kusak = akisDegisimKusagi();
  const epoch = oturumKusagi();
  let sayfa;
  try {
    sayfa = await akisSayfasiniOku(sekme, bas.misafir, undefined, true);
  } catch {
    return null; // Sessiz: ağ yok, 5xx/522, 10 sn aşımı, bozuk yanıt. Sonraki bakış zamanlayıcının kuralıyla.
  }
  const son = ekran;
  if (kusak !== akisDegisimKusagi() || epoch !== oturumKusagi() || !son || son.sekme !== sekme ||
      son.misafir !== bas.misafir || son.sahip !== bas.sahip) return null;
  const durum = akisListesiniOku(sekme);
  if (durum.kaynak !== 'ag' || durum.istek) return null;
  const karar = bakisKarari(sayfa.kartlar, durum.kartlar, son.sahip, son.enUstte);
  if (karar === 'balon') useFeedStore.getState().guncellemeBildir(sekme);
  else if (karar === 'sessiz-tazele' && !akisIlkSayfasiniSessizYaz(sekme, sayfa)) return null;
  return karar;
}

type Ayar = Partial<Pick<ZamanlayiciOrtami<AkisSekmesi>, 'simdi' | 'zamanla' | 'iptal' | 'birlestirmeMs' | 'aralikMs' | 'bak'>>;
const kur = (ayar: Ayar = {}) => bakisZamanlayicisi<AkisSekmesi>({
  simdi: Date.now,
  zamanla: (ms, is) => setTimeout(is, ms),
  iptal: (t) => clearTimeout(t as ReturnType<typeof setTimeout>),
  bak: akisSessizBak,
  ...ayar,
  uygun,
});
let zaman = kur();

/** Yalnız sınama: zamanlayıcıyı kısa süre ya da sahte saatle yeniden kurar. */
export function akisBakisZamanlayicisiniKur(ayar: Ayar = {}) {
  zaman.kapat();
  zaman = kur(ayar);
  return zaman;
}

/** Bir olay ya da öne geliş: «bir bak». `olayAt` 30 günden eskiyse yok sayılır. */
export function akisBakisiIste(sekme: AkisSekmesi, olayAt?: string | null): void {
  zaman.isaretle(sekme, olayAt);
}

/** Akış ekranı: açık ve seçili sekme (`null` = ekran kapalı). En üstte mi bilgisi de buradan gelir. */
export function akisBakisEkrani(yeni: AkisBakisEkrani | null): void {
  ekran = yeni;
  zaman.uygunlukDegisti();
}

export const akisBakisEkraniniOku = () => ekran;

ilkOkumayiDinle((anahtar) => {
  if (anahtar === 'takip' || anahtar === 'kesfet') zaman.karsilandi(anahtar);
});
// Balon kapandı, okuma bitti, liste ağdan geldi: bekleyen işaret varsa yeniden planlanır.
useFeedStore.subscribe(() => zaman.uygunlukDegisti());
AppState.addEventListener('change', () => zaman.uygunlukDegisti());
onOturumKusagiDegisti(() => { zaman = (zaman.kapat(), kur()); });
