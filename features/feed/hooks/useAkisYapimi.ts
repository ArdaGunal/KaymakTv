import { useTmdbBasliklari } from '../../../hooks/useTmdbBasliklari';
import type { FeedItem } from '../types';

export function useAkisYapimi(kart: FeedItem) {
  const yapim = useTmdbBasliklari<{ ids: { tmdb?: number }; catalogTitle?: string; posterUrl?: string }>(
    { ids: { tmdb: kart.tmdbId } },
    kart.mediaType === 'movie' ? 'movie' : 'tv');
  return { showTitle: yapim.catalogTitle ?? kart.showTitle, posterUrl: yapim.posterUrl ?? null };
}
