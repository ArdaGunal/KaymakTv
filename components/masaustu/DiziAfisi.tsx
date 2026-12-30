import React, { memo } from 'react';
import { useTranslation } from 'react-i18next';
import EpisodeCheckButton from '../EpisodeCheckButton';
import { useBolumSeridi } from '../../hooks/useBolumSeridi';
import { generateMediaSlug } from '../../utils/slugHelper';
import { getProgressBarColor, ilerlemeYuzdesi } from '../../utils/progressBarColor';
import type { TrackingCard } from '../../store/tracking/trackingLogic';
import type { TrackingCategoryKey } from '../../store/tracking/useTrackingStore';
import AfisKarti, { TIK_DUGMESI } from './AfisKarti';
import YatayKart, { SAKIN_TIK } from './YatayKart';
import { TON } from './olculer';
import { ayniKart } from './ayniKart';

interface Props {
  data: TrackingCard;
  grup: TrackingCategoryKey;
  ad: string;
  yil?: number;
  onToggleDropped: (id: number) => void | Promise<void>;
}

const iki = (n: number) => String(n).padStart(2, '0');

/** Takip panosundaki dizi: izlenen yatay kart, henüz başlanmayan afiş. Kart dizi sayfasını açar; ✓ sıradaki bölümü işaretler. */
function DiziAfisi({ data, grup, ad, yil, onToggleDropped }: Props) {
  const { t } = useTranslation('media');
  const { serit, ilerleyis } = useBolumSeridi(data.id, !data.bitti);

  const kod = data.readyToWatch && data.season !== undefined ? `S${iki(data.season)} | E${iki(data.episode)}` : null;
  // Henüz başlanmayan dizide bölüm yazmaz: her birinde aynı `S01 | E01` olurdu.
  const baslanmadi = grup === 'notStarted';
  const ortak = {
    tur: 'show' as const,
    id: data.id,
    tmdbId: data.tmdbId,
    slug: data.slug,
    ad,
    adres: `/show/${generateMediaSlug(data.id, data.slug, data.showName)}?tmdbId=${data.tmdbId || ''}` as any,
    serit,
    ilerleyis,
    bitti: data.bitti,
    onToggleDropped,
    dugme: data.isCalculating ? null : (
      <EpisodeCheckButton
        key={data.id}
        traktId={data.id}
        season={data.season}
        episode={data.episode}
        style={baslanmadi ? TIK_DUGMESI : SAKIN_TIK}
        etiket={t('izlediIsaretle', { ad: kod ? `${ad} ${kod}` : ad })}
        serit
      />
    ),
  };
  if (baslanmadi) return <AfisKarti {...ortak} yil={yil} />;
  return (
    <YatayKart
      {...ortak}
      etiket={kod}
      altMetin={data.isCalculating ? t('lastWatchedSearching') : data.title}
      yuzde={ilerlemeYuzdesi(data)}
      // Uygulamanın parlak mavisi masaüstünün mat tonlarında sırıtıyordu; ara verilen aynı gri kalır.
      renk={grup === 'upNext' ? TON.cizgi : getProgressBarColor(false, false, undefined, grup)}
    />
  );
}

export default memo(DiziAfisi, ayniKart);
