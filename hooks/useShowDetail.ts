import { useMemo } from 'react';
import { bolumIzlemeSayisi } from '../utils/izlemeSayisi';
import { getShowSummary, getShowSeasons, getRelatedShows } from '../services/traktApi';
import { getTmdbCastStrict } from '../services/tmdbApi';
import { invalidateShowDetailCache } from '../services/library/mutations/invalidation';
import { benzerleriKisalt, useDetayParcalari } from './useDetayParcalari';
import type { OkumaSecenegi } from '../utils/okumaSuresi';
import { gorunenSezonlar } from '../utils/duyurulanSezon';

const tanim = {
  tur: 'show' as const,
  ozet: getShowSummary,
  gecersizKil: invalidateShowDetailCache,
  parcalar: {
    sezonlar: async (id: number, secenek: OkumaSecenegi) => {
      const sezonlar = await getShowSeasons(id, secenek) as any[];
      return sezonlar.filter((s) => s.number >= 0).map((s) => ({
        number: s.number,
        aired_episodes: s.aired_episodes || 0,
        first_aired: s.first_aired,
        episodes: (Array.isArray(s.episodes) ? s.episodes : []).map((ep: any) => ({
          number: ep.number, title: ep.title, first_aired: ep.first_aired, ids: { trakt: ep.ids?.trakt },
        })),
      }));
    },
    kadro: async (_id: number, _secenek: OkumaSecenegi, tmdbId: number, dil: string) =>
      tmdbId ? getTmdbCastStrict(tmdbId, 'tv', dil) : [],
    benzerler: async (id: number, secenek: OkumaSecenegi) =>
      benzerleriKisalt(await getRelatedShows(id, secenek) as any[]),
  },
};

// `showProgress`: ilerleme haritasının TÜMÜ değil, yalnız BU dizinin nesnesi (granüler seçici);
// başka dizinin ilerlemesi değişince `computedSeasons` yeniden hesaplanmaz.
export const useShowDetail = (traktIdNum: number, tmdbId: string | string[] | undefined, showProgress: any) => {
  const { summary, parca, deneme: _deneme, dil: _dil, ...durum } = useDetayParcalari(traktIdNum, Number(tmdbId) || 0, tanim);
  const mediaData = { summary, seasons: parca('sezonlar'), cast: parca('kadro'), related: parca('benzerler') };

  const computedSeasons = useMemo(() => {
    // İlerlemeyi sezon ve bölüm numaralarıyla eşleştir.
    const seasonProgressByNumber = new Map<number, any>(
      (showProgress?.seasons || []).map((s: any) => [s.number, s])
    );

    return gorunenSezonlar(mediaData.seasons, summary?.status).map((season) => {
      const seasonProgress = seasonProgressByNumber.get(season.number);

      const playsByEpisodeNumber = new Map<number, number>(
        (seasonProgress?.episodes || []).map((e: any) => [e.number, bolumIzlemeSayisi(e)])
      );

      return {
        ...season,
        isSeasonWatchedLocal: !season.duyuruldu && seasonProgress?.completed > 0,
        seasonProgress: seasonProgress || null,
        episodes: season.episodes?.map((ep: any) => ({
          ...ep,
          isWatchedLocal: (playsByEpisodeNumber.get(ep.number) ?? 0) > 0,
          playCount: playsByEpisodeNumber.get(ep.number) ?? 0,
        })) || []
      };
    });
  }, [mediaData.seasons, summary?.status, showProgress]);

  return { mediaData, computedSeasons, ...durum };
};
