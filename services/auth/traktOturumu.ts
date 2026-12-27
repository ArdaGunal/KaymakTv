import * as SecureStore from '../../utils/secureStorage';
import { kasadanErisimIste, kasaOturumuAc, kasayaTasi, KasaHatasi, type KasaOturumu } from '../api/traktKasa';
import { kaymakBelgesiMi } from './oturumBelgesi';
import { belgeDegisiyor } from './oturumDenetimi';
import { oturumDiskIsi, oturumKorumasiniAl, oturumKusagi } from './sessionEpoch';

/**
 * Trakt oturumunun TEK karar yeri (`docs/design/TRAKT_KASA_PLANI.md` §4.7). Yenileme anahtarının
 * sahibi Worker; cihazda erişim anahtarı + KaymakTV oturumu durur. Eski cihazdaki yenileme anahtarı
 * bir kez kasaya taşınıp silinir.
 *
 * 🔴 Yalnız sunucunun açıkça «bitti» dediği kodlar oturumu kapatır. İnternet kopması, Worker ya da
 * Trakt hatası kullanıcıyı ÇIKIŞA ATMAZ (eskiden her yenileme hatası atıyordu): `gecici` döner,
 * yalnız o istek başarısız olur.
 *
 * 🔴 Denetim B4: istek yoldayken çıkış yapıldıysa (`oturumKusagi`) geç gelen cevap diske YAZILMAZ;
 * yazılsaydı çıkış sessizce geri alınırdı.
 */
export type YenilemeSonucu = { tur: 'tamam'; erisim: string } | { tur: 'bitti' } | { tur: 'gecici' };
export type TasimaSonucu = YenilemeSonucu | { tur: 'gecersiz' };

// `invalid_token` = oturum belgesi dolmuş / iptal edilmiş / hesap silinmiş. Liste DIŞINDAKİ her kod geçicidir.
const OTURUMU_BITIREN_KODLAR = new Set(['kasa_yok', 'kasa_koptu', 'invalid_token', 'gecersiz_istek']);
const GIRIS_DENEME_ARALIKLARI_MS = [1000, 3000];
const bekle = (ms: number) => new Promise((r) => setTimeout(r, ms));

function yaz(o: KasaOturumu, kusak: number, tasindi = false): Promise<void> {
  return oturumDiskIsi(async () => {
    if (kusak !== oturumKusagi()) return;
    await SecureStore.setItemAsync("traktAccessToken", o.erisim);
    await SecureStore.setItemAsync("kaymakOturum", o.kaymakOturum);
    if (tasindi) await SecureStore.deleteItemAsync("traktRefreshToken");
  });
}

const kodu = (e: unknown) => (e instanceof KasaHatasi ? e.kod : 'bilinmeyen');

/** Eski cihaz: yenileme anahtarını kasaya devret. `gecersiz` = anahtar ölü, silindi (oturum kapatmak çağıranın işi). */
export async function eskiAnahtariTasi(kusak = oturumKusagi()): Promise<TasimaSonucu | null> {
  const guncel = oturumKorumasiniAl(kusak);
  if (!guncel()) return { tur: 'gecici' };
  const [erisim, yenileme] = await Promise.all([
    SecureStore.getItemAsync('traktAccessToken'),
    SecureStore.getItemAsync('traktRefreshToken'),
  ]);
  if (!guncel()) return { tur: 'gecici' };
  if (!yenileme) return null;
  if (!erisim) return { tur: 'bitti' };
  try {
    const o = await kasayaTasi(erisim, yenileme);
    if (!guncel()) return { tur: 'gecici' };
    await yaz(o, kusak, true);
    return { tur: 'tamam', erisim: o.erisim };
  } catch (e) {
    if (!guncel()) return { tur: 'gecici' };
    if (kodu(e) !== 'tasi_gecersiz') {
      console.warn('[traktOturumu] Taşıma ertelendi:', kodu(e));
      return { tur: 'gecici' };
    }
    await oturumDiskIsi(async () => {
      if (kusak === oturumKusagi()) await SecureStore.deleteItemAsync('traktRefreshToken');
    });
    return { tur: 'gecersiz' };
  }
}

/** Yan sekme anahtarı harcadı ama cevabı henüz gelmedi: yazacağı oturum kısa süre beklenir (denetim B3). */
async function yanSekmeOturumu(): Promise<string | null> {
  for (const aralik of GIRIS_DENEME_ARALIKLARI_MS) {
    await bekle(aralik);
    const oturum = await SecureStore.getItemAsync('kaymakOturum');
    if (oturum) return oturum;
  }
  return null;
}

/**
 * 401 sonrası: geçerli erişim anahtarı al. Asla fırlatmaz. `reddedilen` = Trakt'ın az önce reddettiği erişim.
 * 🔴 Denetim B1: kasa aynı anahtarı geri verdiyse o anahtar ölüdür (ör. izin kaldırıldı) ama kasa süresine
 * bakıp bilemez → `zorla` ile yenilettirilir. Kesin retse kasa o an silinir, kişi kartı görür.
 * Farklı anahtar geldiyse (bu cihazınki yalnız eskimiş) zorlanmaz: yenileme boşa harcanmaz.
 * K-92: diskte reddedilenden başka anahtar varsa yenileme az önce bitti (geç gelen 401): o kullanılır, istek
 * gitmez. `reddedilen` kuyruğun Kaymak belgesiyse karşılaştırılmaz, her zaman kasaya sorulur.
 */
export async function traktOturumunuYenile(reddedilen?: string | null, kusak = oturumKusagi()): Promise<YenilemeSonucu> {
  const guncel = oturumKorumasiniAl(kusak);
  let kullanilan: string | null = null;
  try {
    const disk = await SecureStore.getItemAsync('traktAccessToken');
    if (reddedilen && disk && disk !== reddedilen && !kaymakBelgesiMi(reddedilen)) return { tur: 'tamam', erisim: disk };
    const onceki = reddedilen ?? disk;
    const tasima = await eskiAnahtariTasi(kusak);
    if (tasima && tasima.tur !== 'gecersiz') return tasima;
    // `gecersiz`: başka sekme az önce taşımış olabilir → aşağıda onun yazdığı oturum okunur.
    const oturum = (await SecureStore.getItemAsync('kaymakOturum')) ?? (tasima ? await yanSekmeOturumu() : null);
    if (!guncel()) return { tur: 'gecici' };
    if (!oturum) return { tur: 'bitti' };
    kullanilan = oturum;
    let o = await kasadanErisimIste(oturum);
    if (!guncel()) return { tur: 'gecici' };
    if (o.erisim === onceki) o = await kasadanErisimIste(o.kaymakOturum, true);
    if (!guncel()) return { tur: 'gecici' };
    await yaz(o, kusak);
    return { tur: 'tamam', erisim: o.erisim };
  } catch (e) {
    if (!guncel()) return { tur: 'gecici' };
    const kod = kodu(e);
    // Faz 6: reddedilen, bu cihazın az önce yenilenen ESKİ belgesi; güncel oturum sağlam, çıkış yok.
    if (kod === 'invalid_token' && (belgeDegisiyor() || (await SecureStore.getItemAsync('kaymakOturum')) !== kullanilan)) return { tur: 'gecici' };
    console.warn('[traktOturumu] Yenileme başarısız:', kod);
    return OTURUMU_BITIREN_KODLAR.has(kod) ? { tur: 'bitti' } : { tur: 'gecici' };
  }
}

/**
 * Hesap Seç silmeyi yaptıktan sonra hangi oturuma geçilecek. Karar `useHesapSec` başlığında:
 * `ayni` = oturum değişmez · nesne = bu erişim + oturuma geç · `giris` = oturum açılamadı/kanıtlanmadı,
 * çıkış + Trakt girişi (kasa yok, bilet doldu: kişi bir kez Trakt'a girer, veri kaybı yok).
 */
export async function hesapSecSonrasiOturum(
  r: { oturum: string; kalanBenMiyim: boolean },
  yeni: { access: string; kasaBileti: string } | undefined,
  mevcutErisim: string
): Promise<'ayni' | 'giris' | { access: string; oturum: KasaOturumu }> {
  if (r.oturum === 'trakt_ile_gir' || (r.oturum === 'yeni_trakt' && !yeni)) return 'giris';
  if (r.oturum !== 'yeni_trakt' && r.kalanBenMiyim) return 'ayni';
  try {
    if (r.oturum === 'yeni_trakt' && yeni) return { access: yeni.access, oturum: await girisOturumuAc(yeni.access, yeni.kasaBileti) };
    // Aynı Trakt erişimi artık kalan hesaba çözülür; kasası 072'de oraya taşındı, oturum belgesi yenilenir.
    const oturum = await kasayaTasi(mevcutErisim);
    return { access: oturum.erisim, oturum };
  } catch (e) {
    console.warn('[traktOturumu] Hesap Seç sonrası oturum açılamadı:', kodu(e));
    return 'giris';
  }
}

/**
 * Yeni girişi kasaya yazar. Trakt kodu çoktan harcandı, tekrar istenemez → geçici hatada aynı biletle
 * birkaç kez dener (bilet 15 dk geçerli, Worker aynı biletin tekrarını güvenle karşılar).
 */
export async function girisOturumuAc(erisim: string, kasaBileti: string): Promise<KasaOturumu> {
  for (const aralik of GIRIS_DENEME_ARALIKLARI_MS) {
    try {
      return await kasaOturumuAc(erisim, kasaBileti);
    } catch (e) {
      if (!['tekrar_dene', 'ag', 'sunucu'].includes(kodu(e))) throw e;
      await bekle(aralik);
    }
  }
  return kasaOturumuAc(erisim, kasaBileti);
}
