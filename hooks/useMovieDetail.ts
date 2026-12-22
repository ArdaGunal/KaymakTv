import { useState, useEffect, useCallback } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { getMovieSummary, getRelatedMovies } from '../services/traktApi';
import { getMovieBackdrop, getMoviePoster, getTmdbCast } from '../services/tmdbApi';
import { useFragman } from './useFragman';
import { invalidateMovieDetailCache } from '../services/library/mutations/invalidation';

export function useMovieDetail(traktIdNum: number, tmdbIdStr: string | string[] | undefined) {
  const [mediaData, setMediaData] = useState<{
    summary: any;
    cast: any[];
    related: any[];
  }>({ summary: null, cast: [], related: [] });

  const [images, setImages] = useState<{
    backdrop: string | null;
    poster: string | null;
  }>({ backdrop: null, poster: null });

  const [isLoading, setIsLoading] = useState(true);
  // Y17: hata ile "veri yok" ayrımı. Bu alan olmadan ekran, Trakt
  // düştüğünde "bulunamadı" diyordu — YANLIŞ TEŞHİS: içerik duruyor,
  // yalnızca yüklenemedi. Kullanıcıya "Tekrar Dene" sunulabilmesi de
  // buna bağlıydı.
  const [hasError, setHasError] = useState(false);
  // Y22 (F15 cihaz testi, HISTORY Madde 194) — bkz. useEpisodeDetail.ts'teki
  // aynı notun tam metni.
  const [isCircuitBreakerError, setIsCircuitBreakerError] = useState(false);

  const tmdbIdNum = tmdbIdStr ? parseInt(tmdbIdStr as string, 10) : null;
  const safeTmdbId = tmdbIdNum && !isNaN(tmdbIdNum) ? tmdbIdNum : null;

  // Fragman ayrı: uygulama dilini izler, sayfanın geri kalanını yeniden çektirmez.
  const [deneme, setDeneme] = useState(0);
  const fragman = useFragman('movie', safeTmdbId || mediaData.summary?.ids?.tmdb, deneme);

  const fetchDetails = useCallback(async (isMountedRef?: { current: boolean }) => {
    if (!traktIdNum) return;
    const alive = () => !isMountedRef || isMountedRef.current;

    // Görseller ekranı BLOKLAMAZ: dizi detayındaki desenle aynı — arka planda
    // çekilir, geldiğinde belirir. (Eskiden spinner 3 TMDB isteğini bekliyordu.)
    const fetchImagesInBackground = (finalTmdbId: number) => {
      Promise.all([
        getMovieBackdrop(finalTmdbId),
        getMoviePoster(finalTmdbId),
      ]).then(([bd, pst]) => {
        if (alive()) setImages({ backdrop: bd, poster: pst });
      }).catch(() => {});
    };

    try {
      setIsLoading(true);
      setHasError(false);
      setIsCircuitBreakerError(false);

      const cacheKey = `@movie_detail_v4_cache_${traktIdNum}`;
      const cached = await AsyncStorage.getItem(cacheKey);

      let summary: any, cast: any[] = [], related: any[] = [];

      if (cached) {
        const parsed = JSON.parse(cached);
        if (Date.now() - parsed.timestamp < 1000 * 60 * 60 * 24) { // 24 saat cache
          summary = parsed.data.summary;
          cast = parsed.data.cast;
          related = parsed.data.related;
        }
      }

      if (summary) {
        // CACHE HIT: sayfa anında açılır; yorumlar zaten yukarıda başlatıldı.
      } else {
        // CACHE MISS: tmdbId genelde URL'den (liste kartından) zaten biliniyor —
        // eskiden cast isteği Trakt verisi bittikten SONRA atılıyordu (fazladan
        // bir round-trip = filmlerin dizilere göre yavaş hissettirmesinin
        // sebebiydi). Artık tmdbId hazırsa cast isteği Trakt batch'iyle PARALEL başlar.
        const eagerCastPromise = safeTmdbId
          ? getTmdbCast(safeTmdbId, 'movie').catch(() => [])
          : null;

        // Yorumlar bu batch'te DEĞİL — bilinçli (S12, yukarıdaki not).
        const results = await Promise.allSettled([
          getMovieSummary(traktIdNum),
          getRelatedMovies(traktIdNum)
        ]);

        summary = results[0].status === 'fulfilled' ? results[0].value : null;
        // Yapımın KENDİ özeti gelmediyse bu bir HATADIR. related/cast
        // eksikliği hata değil — onların fallback'i var (Y17).
        if (!summary) {
          setHasError(true);
          if (results[0].status === 'rejected' && (results[0].reason as any)?.isCircuitBreakerRejection) {
            setIsCircuitBreakerError(true);
          }
        }
        related = results[1].status === 'fulfilled' ? results[1].value : [];

        if (eagerCastPromise) {
          cast = await eagerCastPromise;
        } else {
          // tmdbId URL'de yoktu — ancak şimdi Trakt özetinden öğrenildi.
          const finalTmdbId = summary?.ids?.tmdb;
          if (finalTmdbId) {
            try {
              cast = await getTmdbCast(finalTmdbId, 'movie');
            } catch (e) {
              cast = [];
            }
          } else {
            cast = [];
          }
        }

        const slimRelated = related.map((r: any) => ({
          title: r.title, language: r.language, original_title: r.original_title,
          ids: { trakt: r.ids?.trakt, tmdb: r.ids?.tmdb, slug: r.ids?.slug }
        }));

        // Önbelleğe yazma artık ekranın açılmasını BEKLETMİYOR (fire-and-forget).
        AsyncStorage.setItem(cacheKey, JSON.stringify({
          timestamp: Date.now(),
          data: { summary, cast, related: slimRelated }
        })).catch(async () => {
          console.warn('[Cache Kaydetme Hatası] Kota doldu. Eski cacheler temizleniyor...');
          try {
            const allKeys = await AsyncStorage.getAllKeys();
            const cacheKeys = allKeys.filter(k =>
              k.startsWith('@show_detail_') ||
              k.startsWith('@episode_detail_') ||
              k.startsWith('@movie_detail_')
            );

            if (cacheKeys.length > 0) {
              await AsyncStorage.multiRemove(cacheKeys);
              await AsyncStorage.setItem(cacheKey, JSON.stringify({
                timestamp: Date.now(),
                data: { summary, cast, related: slimRelated }
              }));
            }
          } catch(e) {
            console.error('Önbellek temizlenirken hata:', e);
          }
        });
      }

      const mappedRelated = (related || []).map((item: any) => ({
        id: item.ids?.trakt,
        rawTraktId: item.ids?.trakt,
        tmdbId: item.ids?.tmdb,
        title: item.title,
        language: item.language,
        original_title: item.original_title,
      }));

      if (alive()) {
        setMediaData(prev => ({ ...prev, summary, cast: cast || [], related: mappedRelated }));
      }

      const finalTmdbId = safeTmdbId || summary?.ids?.tmdb;
      if (finalTmdbId) {
        fetchImagesInBackground(finalTmdbId);
      }
    } catch (error) {
      console.error('Hata:', error);
    } finally {
      if (alive()) setIsLoading(false);
    }
  }, [traktIdNum, safeTmdbId]);

  useEffect(() => {
    const isMountedRef = { current: true };
    fetchDetails(isMountedRef);
    return () => { isMountedRef.current = false; };
  }, [fetchDetails]);

  // ESKİ DAVRANIŞ: doğrudan fetchDetails() çağırıyordu — fetchDetails de önce
  // diskteki önbelleği kontrol ettiğinden (TTL: 24 saat), TTL dolmadıysa bu
  // bir no-op'tu (aynı bayat veri geri dönüyordu). Artık önce disk önbelleği
  // açıkça temizleniyor, böylece fetchDetails() gerçek bir ağ isteği atmak
  // zorunda kalıyor — bkz. hooks/useShowDetail.ts'teki aynı düzeltme.
  const refreshData = async () => {
    await invalidateMovieDetailCache(traktIdNum);
    setDeneme((n) => n + 1);
    fetchDetails();
  };

  return { mediaData, images, fragman, isLoading, hasError, isCircuitBreakerError, refreshData };
}
