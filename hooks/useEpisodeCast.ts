import { useState, useEffect, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { dilKodu } from '../locales/diller';
import { getEpisodeTmdbCast } from '../services/tmdbApi';

const bosKadro: any[] = [];

export function useEpisodeCast(tmdbId: number | null | undefined, season: number, episode: number) {
  const { i18n } = useTranslation();
  const dil = dilKodu(i18n.language);
  const gecerli = !!tmdbId && !isNaN(season) && !isNaN(episode);
  const kapsam = useMemo(() => ({}), [tmdbId, season, episode, dil]);
  const [sonuc, setSonuc] = useState<{ kapsam: object; cast: any[] }>();

  useEffect(() => {
    let isMounted = true;
    
    if (!gecerli) return;

    const fetchCast = async () => {
      try {
        const cast = await getEpisodeTmdbCast(tmdbId, season, episode, dil);
        if (isMounted) setSonuc({ kapsam, cast });
      } catch (error) {
        console.error('Bölüm oyuncuları yüklenirken hata:', error);
        if (isMounted) setSonuc({ kapsam, cast: bosKadro });
      }
    };

    fetchCast();

    return () => {
      isMounted = false;
    };
  }, [kapsam]);

  return {
    cast: sonuc?.kapsam === kapsam ? sonuc.cast : bosKadro,
    isLoading: gecerli && sonuc?.kapsam !== kapsam,
  };
}
