import { fetchFromTmdb } from './tmdbApi';
import { dilBilgisi } from '../locales/diller';
import { adTemizle, ceviriAdi } from '../locales/baslikElemesi.js';

export type TmdbBasliklari = {
  original_title: string | null; titles: Record<string, string>; posterUrl?: string; catalogTitle?: string; overview?: string;
};

/**
 * Detay ekranının başlık alanları (BASLIK §0). Aynı TMDB yanıtı afiş için de çekiliyor, Pi önbelleğinde
 * duruyor. Eleme kuralı aynaya gidenle tek dosyada. Hata ekranı bozmaz, `null` döner.
 *
 * Açıklama (K-63/4: kullanıcının dili, yoksa İngilizce): aynı yanıtın `overview`'ı. Trakt özeti İngilizce;
 * uygulama İngilizceyken o kalır. Çeviri yoksa (boş/boşluk/metin değil) alan HİÇ dönmez: kanca
 * `{...yapim, ...ek}` ile birleştirir, `undefined` Trakt metnini ezerdi. Bölüm açıklamaları ayrı (v1.0.5).
 */
export const getTmdbBasliklari = async (tmdbId: number, tur: 'tv' | 'movie', dil: string): Promise<TmdbBasliklari | null> => {
  const kayit = dilBilgisi(dil);
  try {
    const { data } = await fetchFromTmdb(`/${tur}/${tmdbId}`, { language: kayit.etiket });
    const ozgunAd = adTemizle(data?.original_name ?? data?.original_title);
    const ad = ceviriAdi({
      ad: data?.name ?? data?.title,
      ozgunAd,
      ozgunDil: data?.original_language,
      hedefDil: kayit.kod,
      hedefAlfabe: kayit.alfabe,
    });
    const yol = data?.poster_path;
    const posterUrl = typeof yol === 'string' && yol.startsWith('/') ? `https://image.tmdb.org/t/p/w500${yol}` : undefined;
    const catalogTitle = adTemizle(data?.name ?? data?.title) ?? ozgunAd ?? undefined;
    const ozet = data?.overview;
    const overview = kayit.kod !== 'en' && typeof ozet === 'string' ? ozet.trim() : '';
    return { original_title: ozgunAd, titles: ad ? { [kayit.kod]: ad } : {}, posterUrl, catalogTitle, ...(overview ? { overview } : {}) };
  } catch {
    return null;
  }
};
