import { useLibrarySelector } from '../../../context/LibraryContext';
import type { FeedActivity } from '../types';

/**
 * Kendi incelememin puanı: dizi ve filmde kütüphanemdeki canlı puan, yoksa sunucunun okurken eklediği puan.
 * Bölümde yalnız sunucununki kullanılır: kart bölümün yerel numarasını taşımıyor.
 */
export function useKendiPuanim(activity: FeedActivity, benim: boolean): number | null {
  const { mediaType, showId } = activity;
  const yerel = useLibrarySelector((s) => {
    if (!benim || !mediaType || activity.episodeNumber) return undefined;
    const liste: any[] = (mediaType === 'movie' ? s.userRatingsMovies : s.userRatingsShows) ?? [];
    return liste.find((r) => r?.[mediaType]?.ids?.trakt === showId)?.rating as number | undefined;
  });
  return yerel ?? activity.rating ?? null;
}
