// 🎯 PUANIN TEK YAZIM KAPISI (v1.0.4)
// Yerel yaz → sunucuya yaz → hatada son onaylı puana dön. Dizi, film ve bölüm puanını veren, değiştiren ve silen
// bütün yüzeyler buradan geçer; ekranlar `hooks/usePuanYaz.ts` üzerinden çağırır.
//
// Bölüm puanı sunucuya KONUMLA gider (dizi + sezon + bölüm), bölümün trakt numarası gönderilmez: numara yanlışsa
// puan sessizce başka bir bölüme yazılıyordu. Numara yalnız yerel mağazanın anahtarıdır.
import { useLibraryStore } from '../../../store/useLibraryStore';
import { oturumKorumasiniAl, oturumKusagi } from '../../auth/sessionEpoch';
import { rateEpisodeMedia, rateMedia, removeLocalRating, setLocalRating, unrateEpisodeMedia, unrateMedia } from './ratings';

export type PuanHedefi =
  | { tur: 'show' | 'movie'; id: number }
  | { tur: 'episode'; id: number; diziId: number; sezon: number; bolum: number };

export type PuanSonucu =
  | { durum: 'tamam' }
  /** Kimlik ya da konum bilinmiyor: hiçbir yere yazılmadı. */
  | { durum: 'kimliksiz' }
  /** Oturum değişti ya da daha yeni bir puan verildi: ekrana dokunma, hata gösterme. */
  | { durum: 'asildi' }
  /** Yazılamadı; yerel puan `onceki` değerine geri alındı. */
  | { durum: 'hata'; hata: unknown; onceki: number | null };

const tamSayi = (n: unknown, enAz: number) => Number.isInteger(n) && (n as number) >= enAz;

/** Sezon 0 (özel bölümler) geçerlidir. */
const yazilabilir = (h: PuanHedefi) => tamSayi(h.id, 1)
  && (h.tur !== 'episode' || (tamSayi(h.diziId, 1) && tamSayi(h.sezon, 0) && tamSayi(h.bolum, 0)));

const yerelPuan = ({ tur, id }: PuanHedefi): number | null => {
  const s = useLibraryStore.getState();
  const liste: any[] = (tur === 'show' ? s.userRatingsShows : tur === 'movie' ? s.userRatingsMovies : s.userRatingsEpisodes) ?? [];
  return liste.find((r) => r?.[tur]?.ids?.trakt === id)?.rating ?? null;
};

const yereleYaz = ({ tur, id }: PuanHedefi, puan: number | null) =>
  puan == null ? removeLocalRating(id, tur) : setLocalRating(id, tur, puan);

const sunucuyaYaz = (h: PuanHedefi, puan: number | null) => h.tur === 'episode'
  ? (puan == null ? unrateEpisodeMedia(h) : rateEpisodeMedia(h, puan))
  : (puan == null ? unrateMedia(h.id, h.tur) : rateMedia(h.id, h.tur, puan));

/**
 * Yoldaki yazımlar, kayıt başına. Aynı kayda art arda verilen puanlar SIRAYLA gider: sunucuya son verilen en son varır
 * ve `onayli` her zaman sunucunun kabul ettiği son puandır.
 */
const yoldakiler = new Map<string, { zincir: Promise<unknown>; sonSira: number; acik: number; onayli: number | null }>();

/** `puan: null` siler. `bilinen`: mağazada kayıt yokken geri dönülecek puan (akış kartı gösteriyor olabilir). ASLA THROW ETMEZ. */
export async function puaniYaz(hedef: PuanHedefi, puan: number | null, bilinen: number | null = null): Promise<PuanSonucu> {
  if (!yazilabilir(hedef)) return { durum: 'kimliksiz' };
  const guncel = oturumKorumasiniAl();
  // Kuşak anahtarda: çıkıştan sonra gelen hesap, öncekinin yoldaki yazımını beklemez.
  const anahtar = `${oturumKusagi()}:${hedef.tur}:${hedef.id}`;
  const kayit = yoldakiler.get(anahtar)
    ?? { zincir: Promise.resolve(), sonSira: 0, acik: 0, onayli: yerelPuan(hedef) ?? bilinen };
  yoldakiler.set(anahtar, kayit);
  const sira = ++kayit.sonSira;
  kayit.acik++;
  yereleYaz(hedef, puan);

  const is = kayit.zincir.then(() => {
    guncel.dogrula(); // sırada beklerken hesap değiştiyse yeni hesaba yazma
    return sunucuyaYaz(hedef, puan);
  });
  kayit.zincir = is.catch(() => {});
  try {
    await is;
    kayit.onayli = puan;
    return { durum: guncel() ? 'tamam' : 'asildi' };
  } catch (hata) {
    if (!guncel() || sira !== kayit.sonSira) return { durum: 'asildi' };
    yereleYaz(hedef, kayit.onayli);
    return { durum: 'hata', hata, onceki: kayit.onayli };
  } finally {
    if (--kayit.acik === 0) yoldakiler.delete(anahtar);
  }
}
