import { useEffect, useMemo, useState } from 'react';
import { getMovieSummary, getRelatedMovies } from '../services/traktApi';
import { getMovieBackdrop, getMoviePoster, getTmdbCastStrict } from '../services/tmdbApi';
import { useFragman } from './useFragman';
import { invalidateMovieDetailCache } from '../services/library/mutations/invalidation';
import { benzerleriKisalt, useDetayParcalari } from './useDetayParcalari';
import type { OkumaSecenegi } from '../utils/okumaSuresi';

const tanim = {
  tur: 'movie' as const,
  ttl: 24 * 60 * 60 * 1000,
  ozet: getMovieSummary,
  gecersizKil: invalidateMovieDetailCache,
  parcalar: {
    kadro: async (_id: number, _secenek: OkumaSecenegi, tmdbId: number, dil: string) =>
      tmdbId ? getTmdbCastStrict(tmdbId, 'movie', dil) : [],
    benzerler: async (id: number, secenek: OkumaSecenegi) =>
      benzerleriKisalt(await getRelatedMovies(id, secenek) as any[]),
  },
};
const bosGorseller = { backdrop: null, poster: null };

export function useMovieDetail(traktIdNum: number, tmdbIdStr: string | string[] | undefined) {
  const urlTmdbId = parseInt(String(tmdbIdStr), 10) || 0;
  const { summary, parca, deneme, dil, ...durum } = useDetayParcalari(traktIdNum, urlTmdbId, tanim);
  const tmdbId = urlTmdbId || summary?.ids?.tmdb;
  const fragman = useFragman('movie', tmdbId, deneme);
  const kapsam = useMemo(() => ({}), [traktIdNum, tmdbId, deneme, dil]);
  const [gorseller, setGorseller] = useState<{ kapsam: object; backdrop: string | null; poster: string | null }>();

  useEffect(() => {
    if (!traktIdNum || !tmdbId) return;
    let aktif = true;
    void Promise.all([getMovieBackdrop(tmdbId, dil), getMoviePoster(tmdbId, dil)])
      .then(([backdrop, poster]) => { if (aktif) setGorseller({ kapsam, backdrop, poster }); })
      .catch(() => {});
    return () => { aktif = false; };
  }, [kapsam]);

  const benzerler = parca('benzerler');
  const related = useMemo(() => benzerler.map((item) => ({
    id: item.ids?.trakt,
    rawTraktId: item.ids?.trakt,
    tmdbId: item.ids?.tmdb,
    title: item.title,
    language: item.language,
    original_title: item.original_title,
  })), [benzerler]);

  return {
    ...durum,
    mediaData: { summary, cast: parca('kadro'), related },
    images: gorseller?.kapsam === kapsam ? { backdrop: gorseller.backdrop, poster: gorseller.poster } : bosGorseller,
    fragman,
  };
}
