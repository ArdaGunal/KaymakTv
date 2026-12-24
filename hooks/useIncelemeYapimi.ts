import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { getEpisodeDetail, getMovieSummary, getShowSummary } from '../services/traktApi';
import { resolveMediaMeta } from '../services/library/mediaMeta';
import type { PuanHedefi } from '../services/library/mutations/puanYazimi';
import type { FeedMediaType } from '../features/feed/types';
import { formatEpisodeCode } from '../utils/formatEpisodeCode';
import { bolumKimligi, formatSlugToTitle, parseEpisodeSlug, parseMediaSlug } from '../utils/slugHelper';
import { gorunenBaslik } from '../utils/gorunenBaslik';
import { useTmdbBasliklari } from './useTmdbBasliklari';

export type IncelemeTuru = 'show' | 'movie' | 'episode';

interface Yuklenen { anahtar: string; ozet: any; bolum: any }

/**
 * «Tümünü gör» sayfasının yapımı. Adres yapım sayfasınınkiyle aynı kimliği taşır; ad ve numaralar
 * adresten değil katalogdan alınır, çünkü yazılan inceleme bunlarla kaydedilir.
 */
export function useIncelemeYapimi(tur: IncelemeTuru, slug: string, tmdbParam?: string) {
  const { i18n } = useTranslation();
  const film = tur === 'movie';
  const bolum = tur === 'episode' ? parseEpisodeSlug(slug) : null;
  const yapim = bolum ? null : parseMediaSlug(slug);
  const mediaId = (bolum ? bolum.showTraktId : yapim!.traktId) || 0;
  const sezon = bolum ? Number(bolum.season) : 0;
  const no = bolum ? Number(bolum.episode) : 0;
  const mediaType: FeedMediaType = film ? 'movie' : 'show';
  const anahtar = `${tur}:${mediaId}:${sezon}:${no}`;
  const [okunan, setOkunan] = useState<Yuklenen | null>(null);
  const veri = okunan?.anahtar === anahtar ? okunan : null;
  // Bölümde dizinin özeti yalnız TMDB numarası adreste yoksa gerekir.
  const ozetGerek = tur !== 'episode' || !Number(tmdbParam);

  useEffect(() => {
    if (!mediaId) return undefined;
    let canli = true;
    void Promise.allSettled([
      ozetGerek ? (film ? getMovieSummary(mediaId) : getShowSummary(mediaId)) : null,
      tur === 'episode' ? getEpisodeDetail(mediaId, sezon, no) : null,
    ]).then(([o, b]) => {
      if (canli) setOkunan({ anahtar, ozet: o.status === 'fulfilled' ? o.value : null, bolum: b.status === 'fulfilled' ? b.value : null });
    });
    return () => { canli = false; };
  }, [anahtar, mediaId, sezon, no, film, tur, ozetGerek]);

  const ozet = useTmdbBasliklari(veri?.ozet, film ? 'movie' : 'tv');
  const kayitliAd = mediaId ? resolveMediaMeta(mediaId, mediaType).title : '';
  const adresAdi = formatSlugToTitle((bolum ? bolum.showSlug : yapim!.slugText) || '');
  const kod = bolum ? formatEpisodeCode(sezon, no) : undefined;
  const diziAdi = kayitliAd || adresAdi;

  const bolumId = bolum && veri?.bolum ? bolumKimligi(veri.bolum, bolum.epTraktId, mediaId) : 0;
  const puanHedefi: PuanHedefi | null = !mediaId ? null
    : tur !== 'episode' ? { tur, id: mediaId }
      : bolumId ? { tur, id: bolumId, diziId: mediaId, sezon, bolum: no } : null;

  return {
    mediaId,
    mediaType,
    episodeNumber: kod,
    /** Başlığın altındaki ad; özet gelene dek kütüphanedeki ya da adresteki ad. */
    ad: bolum ? `${diziAdi} · ${kod}` : (ozet ? gorunenBaslik(ozet, i18n.language) : '') || kayitliAd || adresAdi,
    /** İncelemeye yazılan ad; dizi ve filmde özet gelmeden boştur (yazma kapalı kalır). */
    yayinAdi: bolum ? `${diziAdi} ${kod}` : ozet ? gorunenBaslik(ozet, i18n.language) : '',
    tmdbId: Number(ozet?.ids?.tmdb ?? tmdbParam) || undefined,
    puanHedefi,
  };
}
