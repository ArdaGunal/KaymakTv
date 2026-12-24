import { useEffect, useState } from 'react';
import { getShowBackdrop, getShowPoster } from '../services/tmdbApi';
import { useFragman } from './useFragman';

/**
 * Dizi sayfasının TMDB görselleri (arka plan, afiş, fragman). M513'te
 * `app/show/[id].tsx`'ten taşındı (400 satır sınırı; veri çekme hook'ta).
 * İkisi paralel, ekran kapandıysa yazılmaz, hata yalnız loglanır. Fragman ayrı: dili izler.
 */
export function useShowTmdbGorselleri(etkinTmdbId: string | number | null | undefined) {
  const [backdrop, setBackdrop] = useState<string | null>(null);
  const [poster, setPoster] = useState<string | null>(null);
  const fragman = useFragman('tv', etkinTmdbId);

  useEffect(() => {
    let isMounted = true;
    const fetchTmdb = async () => {
      if (etkinTmdbId) {
        const tmdbIdNum = parseInt(String(etkinTmdbId), 10);
        try {
          const [bd, pst] = await Promise.all([
            getShowBackdrop(tmdbIdNum),
            getShowPoster(tmdbIdNum)
          ]);
          if (isMounted) {
            setBackdrop(bd);
            setPoster(pst);
          }
        } catch (error) {
          console.error('TMDB veri çekme hatası (show detail):', error);
        }
      }
    };
    fetchTmdb();
    return () => { isMounted = false; };
  }, [etkinTmdbId]);

  return { backdrop, poster, fragman };
}
