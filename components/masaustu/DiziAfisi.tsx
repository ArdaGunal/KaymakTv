import React, { memo } from 'react';
import { useTranslation } from 'react-i18next';
import EpisodeCheckButton from '../EpisodeCheckButton';
import { useBolumSeridi } from '../../hooks/useBolumSeridi';
import { generateMediaSlug } from '../../utils/slugHelper';
import { getProgressBarColor, ilerlemeYuzdesi } from '../../utils/progressBarColor';
import type { TrackingCard } from '../../store/tracking/trackingLogic';
import type { TrackingCategoryKey } from '../../store/tracking/useTrackingStore';
import AfisKarti, { TIK_DUGMESI } from './AfisKarti';
import { ayniKart } from './ayniKart';

interface Props {
  data: TrackingCard;
  grup: TrackingCategoryKey;
  ad: string;
  yil?: number;
  onToggleDropped: (id: number) => void | Promise<void>;
}

const iki = (n: number) => String(n).padStart(2, '0');

/** Takip panosundaki dizi. Afiş dizi sayfasını açar; ✓ sıradaki bölümü işaretler. */
function DiziAfisi({ data, grup, ad, yil, onToggleDropped }: Props) {
  const { t } = useTranslation(['media', 'common']);
  const { serit, ilerleyis } = useBolumSeridi(data.id, !data.bitti);

  const kod = data.readyToWatch && data.season !== undefined ? `S${iki(data.season)} | E${iki(data.episode)}` : null;
  // Henüz başlanmayan dizide bölüm yazmaz: her birinde aynı `S01 | E01` olurdu.
  const baslanmadi = grup === 'notStarted';
  const yuzde = ilerlemeYuzdesi(data);
  const satirlar = baslanmadi
    ? yil ? [{ metin: String(yil) }] : []
    : [
      ...(kod ? [{ metin: kod, vurgu: 'kalin' as const }] : []),
      ...(data.title ? [{ metin: data.isCalculating ? t('lastWatchedSearching') : data.title }] : []),
      ...(yuzde !== null ? [{ metin: t('common:watchedPercent', { pct: Math.round(yuzde) }), vurgu: 'yesil' as const }] : []),
    ];

  return (
    <AfisKarti
      tur="show"
      id={data.id}
      tmdbId={data.tmdbId}
      slug={data.slug}
      ad={ad}
      adres={`/show/${generateMediaSlug(data.id, data.slug, data.showName)}?tmdbId=${data.tmdbId || ''}` as any}
      etiket={baslanmadi ? null : kod}
      satirlar={satirlar}
      yuzde={yuzde}
      renk={getProgressBarColor(false, false, undefined, grup)}
      serit={serit}
      ilerleyis={ilerleyis}
      bitti={data.bitti}
      onToggleDropped={onToggleDropped}
      dugme={data.isCalculating ? null : (
        <EpisodeCheckButton
          key={data.id}
          traktId={data.id}
          season={data.season}
          episode={data.episode}
          style={TIK_DUGMESI}
          etiket={t('izlediIsaretle', { ad: kod ? `${ad} ${kod}` : ad })}
          serit
        />
      )}
    />
  );
}

export default memo(DiziAfisi, ayniKart);
