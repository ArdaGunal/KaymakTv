import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { dilKodu } from '../locales/diller';
import { getShowBackdrop, getShowPoster } from '../services/tmdbApi';
import { useFragman } from './useFragman';

/**
 * Dizi sayfasının TMDB görselleri (arka plan, afiş, fragman). M513'te
 * `app/show/[id].tsx`'ten taşındı (400 satır sınırı; veri çekme hook'ta).
 * İkisi paralel, ekran kapandıysa yazılmaz, hata yalnız loglanır. Fragman ayrı: dili izler.
 */
export function useShowTmdbGorselleri(etkinTmdbId: string | number | null | undefined) {
  const { i18n } = useTranslation();
  const dil = dilKodu(i18n.language);
  const tmdbId = parseInt(String(etkinTmdbId), 10) || 0;
  const kapsam = useMemo(() => ({}), [tmdbId, dil]);
  const [arkaPlan, setBackdrop] = useState<{ tmdbId: number; url: string | null }>();
  const [afis, setPoster] = useState<{ kapsam: object; url: string | null }>();
  const fragman = useFragman('tv', etkinTmdbId);

  useEffect(() => {
    if (!tmdbId) return;
    let aktif = true;
    void getShowBackdrop(tmdbId)
      .then((url) => { if (aktif) setBackdrop({ tmdbId, url }); })
      .catch((error) => console.error('TMDB dizi arka planı alınamadı:', error));
    return () => { aktif = false; };
  }, [tmdbId]);

  useEffect(() => {
    if (!tmdbId) return;
    let aktif = true;
    void getShowPoster(tmdbId, dil)
      .then((url) => { if (aktif) setPoster({ kapsam, url }); })
      .catch((error) => console.error('TMDB dizi afişi alınamadı:', error));
    return () => { aktif = false; };
  }, [kapsam]);

  return {
    backdrop: arkaPlan?.tmdbId === tmdbId ? arkaPlan.url : null,
    poster: afis?.kapsam === kapsam ? afis.url : null,
    fragman,
  };
}
