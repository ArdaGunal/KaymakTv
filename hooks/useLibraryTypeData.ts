import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { getWatchedShows, getWatchedMovies } from '../services/traktApi';
import { useLibrarySelector } from '../context/LibraryContext';
import { onOturumKusagiDegisti, oturumKorumasiniAl, oturumKusagi } from '../services/auth/sessionEpoch';
import { gorunenBaslik } from '../utils/gorunenBaslik';
import { useTranslation } from 'react-i18next';

export type LibraryType = 'shows' | 'movies' | 'favShows' | 'favMovies' | 'lists';

export interface LibraryItem {
  /**
   * FlatList `keyExtractor`'ı için GARANTİLİ eşsiz anahtar. Eskiden anahtar
   * `${id}-${index}` ile üretiliyordu; index anahtara girdiği için liste
   * süzüldüğünde/sıralandığında aynı dizi her seferinde YENİ bir kimlik alıyor,
   * FlatList hücreleri geri dönüştüremeyip hepsini baştan monte ediyordu
   * (posterler yeniden yükleniyor, kaydırma takılıyordu). Anahtar artık
   * yalnızca kalıcı kimlikten türetiliyor.
   */
  key: string;
  id: number | undefined;
  title: string | undefined;
  tmdbId: number | undefined;
  yayinEtiketi?: string;
}

/**
 * Kimliğe göre tekilleştirir ve her öğeye kalıcı bir `key` yazar. Trakt aynı
 * diziyi/filmi bazı durumlarda (ör. birden fazla izleme kaydı) tekrar
 * döndürebiliyor; yinelenen anahtar React'te "aynı kart iki kez" ve bozuk
 * hücre geri dönüşümüne yol açıyordu.
 */
function withUniqueKeys(items: Omit<LibraryItem, 'key'>[], prefix: string): LibraryItem[] {
  const seen = new Set<string>();
  const result: LibraryItem[] = [];

  items.forEach((item, index) => {
    const key = item.id != null ? `${prefix}-${item.id}` : `${prefix}-idx${index}`;
    if (seen.has(key)) return;
    seen.add(key);
    result.push({ ...item, key });
  });

  return result;
}

function mapMediaItems(items: any[], itemType: 'show' | 'movie', dil: string): LibraryItem[] {
  return withUniqueKeys(
    items.map((item: any) => ({
      id: itemType === 'show' ? item.show?.ids?.trakt : item.movie?.ids?.trakt,
      title: gorunenBaslik(itemType === 'show' ? item.show : item.movie, dil),
      tmdbId: itemType === 'show' ? item.show?.ids?.tmdb : item.movie?.ids?.tmdb,
    })),
    itemType
  );
}

const sortByWatchedAt = (items: any[]) =>
  [...items].sort((a: any, b: any) => new Date(b.last_watched_at).getTime() - new Date(a.last_watched_at).getTime());

const TITLE_KEYS: Record<LibraryType, string> = {
  shows: 'shows',
  movies: 'movies',
  favShows: 'favShows',
  favMovies: 'favMovies',
  lists: 'lists',
};

export function getLibraryTitleKey(type: string | string[] | undefined): string {
  if (typeof type === 'string' && type in TITLE_KEYS) {
    return TITLE_KEYS[type as LibraryType];
  }
  return 'library';
}

/**
 * Kütüphane detay ekranlarının (mobil + web) ortak veri hook'u.
 *
 * Performans sözleşmesi: veri ÖNCE Zustand store'undan senkron okunur — ekran
 * anında açılır (eskiden her açılışta 600-700 öğe Trakt'tan yeniden indiriliyordu).
 * Yalnız izleme geçmişinde, ilgili dilim boşsa Trakt geri dönüşü çalışır;
 * store dolduğunda seçici abonelik sayesinde liste kendiliğinden güncellenir.
 */
export function useLibraryTypeData(type: string | string[] | undefined, accessToken: string | null | undefined) {
  const dil = useTranslation().i18n.language;
  const slices = useLibrarySelector(s => ({
    watchedShows: s.watchedShows,
    watchedMovies: s.watchedMovies,
    favShows: s.favShows,
    favMovies: s.favMovies,
    isLoading: s.isLoading,
  }));

  const kusak = useSyncExternalStore(onOturumKusagiDegisti, oturumKusagi);
  const [fallbackData, setFallbackData] = useState<{ type: string; kusak: number; items: LibraryItem[] } | null>(null);
  const [fallbackLoading, setFallbackLoading] = useState(false);

  const storeData = useMemo<LibraryItem[]>(() => {
    switch (type) {
      case 'shows': return mapMediaItems(sortByWatchedAt(slices.watchedShows || []), 'show', dil);
      case 'movies': return mapMediaItems(sortByWatchedAt(slices.watchedMovies || []), 'movie', dil);
      case 'favShows': return mapMediaItems(slices.favShows || [], 'show', dil);
      case 'favMovies': return mapMediaItems(slices.favMovies || [], 'movie', dil);
      default: return [];
    }
  }, [type, slices.watchedShows, slices.watchedMovies, slices.favShows, slices.favMovies, dil]);

  useEffect(() => {
    // Store bu dilim için doluysa fallback'e hiç gerek yok.
    if (!accessToken || storeData.length > 0 || slices.isLoading || (type !== 'shows' && type !== 'movies')) {
      setFallbackLoading(false);
      return;
    }
    const guncel = oturumKorumasiniAl(kusak);

    let cancelled = false;
    setFallbackLoading(true);
    const oku = type === 'shows' ? getWatchedShows : getWatchedMovies;
    oku().then((res) => {
      if (cancelled || !guncel()) return;
      setFallbackData({ type, kusak, items: mapMediaItems(sortByWatchedAt(res), type === 'shows' ? 'show' : 'movie', dil) });
    })
      .catch((error) => console.log('Kütüphane fallback veri hatası:', error))
      .finally(() => { if (!cancelled && guncel()) setFallbackLoading(false); });

    return () => { cancelled = true; };
  }, [type, accessToken, storeData.length, slices.isLoading, dil, kusak]);

  const yedek = fallbackData?.type === type && fallbackData?.kusak === kusak ? fallbackData.items : [];
  const data = storeData.length > 0 ? storeData : yedek;
  const loading = data.length === 0 && (slices.isLoading || fallbackLoading);

  return { data, loading };
}
