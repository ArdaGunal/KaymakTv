import * as SecureStore from '../../utils/secureStorage';
import { isKaymakSessionToken, refreshAccessToken } from '../api/traktClient';
import { onOturumKusagiDegisti, oturumDiskIsi, oturumKorumasiniAl } from './sessionEpoch';

/**
 * K-92 (v1.0.4) · Worker eski Trakt anahtarını 401'lerse: anahtarı yenile, isteği EN ÇOK bir kez tekrarla.
 * Kök (M806): kasadaki anahtar yenilenince cihazdaki eskisi ölür; açılışın ilk istekleri onunla gidiyordu.
 *
 *   Tek yenileme   uçuş `refreshAccessToken`'da ortak. Yenileme bittikten SONRA gelen 401 diskteki yeni
 *                  anahtarı alır, ağa çıkmaz (`traktOturumunuYenile`).
 *   Döngü yok      yenilemeyle gelen anahtar kabul görmeden diskteki anahtar yine reddedilirse yenilenmez
 *                  (ör. Trakt 403): yoksa «yenile → olay → bildirim kaydı → 401 → zorla yenile» sürerdi.
 *
 * Google belgesi ve misafir buraya girmez; onların 401'i bugünkü yolundan gider. Anahtar günlüğe yazılmaz.
 */

/**
 * Engel, yeni anahtar bir kez kabul görünce ya da bu süre dolunca kalkar. 1 saat = kuyrukların «yenilenen
 * erişim de 401» beklemesinin ilk basamağı (`KILIT_ARALIKLARI_MS`): Worker'ın ~10 dk'lık kimlik önbelleğinden
 * uzun, anahtarın günler süren ömründen kısa (açık kalan uygulamada gerçek süre dolumu yine kurtarılır).
 */
export const YENIDEN_YENILEME_MS = 60 * 60_000;

type Koruma = ReturnType<typeof oturumKorumasiniAl>;
let engel: { reddedilen: string; an: number } | null = null;
onOturumKusagiDegisti(() => { engel = null; });

/** Sunucu bu anahtarı kabul etti. */
export function anahtarKabulEdildi(anahtar: string | null): void {
  if (engel && anahtar !== engel.reddedilen) engel = null;
}

/**
 * Reddedilen anahtarın yerine kullanılacak olanı verir; `null` = kurtarılamaz, 401 aynen bildirilir.
 * Oturum bittiyse, değiştiyse ya da yenileme geçici düştüyse `ERR_CANCELED` fırlatır: Discord'a gitmez,
 * istek tekrarlanmaz (geçici düşmede yerel uyarıyı `traktClient` yazar).
 */
export async function eskiAnahtariKurtar(reddedilen: string | null, guncel: Koruma): Promise<string | null> {
  guncel.dogrula();
  if (!reddedilen || isKaymakSessionToken(reddedilen)) return null;
  const [saglayici, disk] = await oturumDiskIsi(() => Promise.all([
    SecureStore.getItemAsync('traktAuthProvider'), SecureStore.getItemAsync('traktAccessToken'),
  ]));
  guncel.dogrula();
  if (saglayici === 'google') return null;
  const yenilenecek = disk === reddedilen;
  if (yenilenecek && engel && Date.now() - engel.an < YENIDEN_YENILEME_MS) return null;
  let yeni: string;
  try {
    yeni = await refreshAccessToken(reddedilen);
  } catch {
    guncel.dogrula();
    throw Object.assign(new Error('Trakt anahtarı şu an yenilenemedi; istek ertelendi.'), { code: 'ERR_CANCELED' });
  }
  guncel.dogrula();
  // Aynı anahtar geldi (ör. zorla yenilemenin dakikalık sınırı): yenileme olmadı, engel kurulmaz.
  if (yeni === reddedilen) return null;
  if (yenilenecek) engel = { reddedilen, an: Date.now() };
  return yeni;
}

/** Oturumun anahtarıyla giden salt-okur Worker istekleri. `gonder` 401'de kurtarır ve isteği bir kez tekrarlar. */
export async function anahtarliOkuma() {
  const guncel = oturumKorumasiniAl();
  let anahtar = await SecureStore.getItemAsync('traktAccessToken');
  return {
    anahtar,
    async gonder<T>(istek: (anahtar: string | null) => Promise<T>): Promise<T> {
      try {
        const yanit = await istek(anahtar);
        anahtarKabulEdildi(anahtar);
        return yanit;
      } catch (hata) {
        if ((hata as { response?: { status?: number } })?.response?.status !== 401) throw hata;
        const yeni = await eskiAnahtariKurtar(anahtar, guncel);
        if (!yeni) throw hata;
        anahtar = yeni;
      }
      const yanit = await istek(anahtar);
      guncel.dogrula();
      anahtarKabulEdildi(anahtar);
      return yanit;
    },
  };
}
