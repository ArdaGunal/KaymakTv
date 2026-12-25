import { useState, useEffect, useMemo } from 'react';
import { getEpisodeDetail, getShowSummary } from '../services/traktApi';
import { getEpisodeStill } from '../services/tmdbApi';
import { cacheManager } from '../utils/cacheManager';
import { OKUMA_SURESI, sureyleSinirla } from '../utils/okumaSuresi';
import { showDetayAnahtari } from './useDetayParcalari';

const bos = {
  detail: null as any, stillUrl: null as string | null, cast: [] as any[], showTmdbId: null as number | null,
};

// Sayfa yalnız bölümün KENDİ verisini bekler. O gelmezse `hasError` (🔴 Y17: yoksa ekran «Tarih yok»
// diye sahte veri çizer). Görsel ve kadro süslemedir, sonradan eklenir; kimlik paylaşım linkinde özetten çözülür.
export const useEpisodeDetail = (
  showId: string | string[] | undefined,
  showTmdbId: string | string[] | undefined,
  season: string | string[] | undefined,
  episode: string | string[] | undefined,
) => {
  const [deneme, setDeneme] = useState(0);
  const [id, tmdb, sNum, eNum] = [showId, showTmdbId, season, episode].map((alan) => parseInt(String(alan), 10) || 0);
  const gecerli = !!id && !!String(season ?? '').trim() && !!eNum;
  const kapsam = useMemo(() => ({}), [id, tmdb, sNum, eNum, deneme, gecerli]);
  const ilk = () => ({ kapsam, mediaData: bos, isLoading: gecerli, hasError: false, isCircuitBreakerError: false });
  const [durum, setDurum] = useState(ilk);

  useEffect(() => {
    let aktif = true;
    setDurum(ilk());
    if (!gecerli) return;
    const guncelle = (veri: Partial<typeof bos>, ek?: Partial<typeof durum>) => {
      if (aktif) setDurum((onceki) => ({ ...onceki, ...ek, mediaData: { ...onceki.mediaData, ...veri } }));
    };
    const sureMs = OKUMA_SURESI.bolum;
    void sureyleSinirla(getEpisodeDetail(id, sNum, eNum, { sureMs }), sureMs)
      .then((detail) => guncelle({ detail }, { isLoading: false, hasError: !detail }))
      .catch((error) => guncelle({}, { isLoading: false, hasError: true, isCircuitBreakerError: !!error?.isCircuitBreakerRejection }));

    const onbellek = sureyleSinirla(cacheManager.get<any>(showDetayAnahtari + id), sureMs).catch(() => null);
    void onbellek.then((kayit) => {
      guncelle({ cast: Array.isArray(kayit?.cast) ? kayit.cast.slice(0, 5) : [] });
    });
    void (async () => {
      let stillUrl = null;
      try {
        const ozetSuresi = OKUMA_SURESI.ozet;
        let kimlik = tmdb || Number((await onbellek)?.summary?.ids?.tmdb);
        if (!aktif) return;
        if (!kimlik) {
          const ozet: any = await sureyleSinirla(getShowSummary(id, { sureMs: ozetSuresi }), ozetSuresi);
          kimlik = Number(ozet?.ids?.tmdb);
        }
        if (aktif && kimlik) {
          guncelle({ showTmdbId: kimlik });
          stillUrl = await sureyleSinirla(getEpisodeStill(kimlik, sNum, eNum), OKUMA_SURESI.tmdb);
        }
      } catch {
        // Görsel gelmezse dizi arka planı kullanılır.
      }
      if (aktif) guncelle({ stillUrl: stillUrl || (await onbellek)?.summary?.images?.backdrop || null });
    })();
    return () => { aktif = false; };
  }, [kapsam]);

  const { mediaData, isLoading, hasError, isCircuitBreakerError } = durum.kapsam === kapsam ? durum : ilk();
  return { mediaData, isLoading, hasError, isCircuitBreakerError, refreshData: () => setDeneme((n) => n + 1) };
};
