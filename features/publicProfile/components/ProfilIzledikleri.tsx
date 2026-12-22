import React from 'react';
import { useTranslation } from 'react-i18next';
import HorizontalShowList from '../../../components/HorizontalShowList';
import { Film, Tv } from '../../../components/icons';
import RafIskeleti from '../../../components/profile/RafIskeleti';
import { nativeColor } from '../../../constants/mobilePalette';
import type { BaskasininIzledikleri } from '../hooks/useBaskasininIzledikleri';
import ProfilBosNotu from './ProfilBosNotu';

export type IzlenenTuru = 'shows' | 'movies' | 'ortak';

/** Rafta en çok bu kadar afiş; tamamı «Tümünü Gör» ızgarasında (kendi profilimle aynı sınır). */
const RAF_SINIRI = 100;

interface ProfilIzledikleriProps {
  izledikleri: BaskasininIzledikleri;
  onTumu: (tur: IzlenenTuru) => void;
}

/** «İzledikleri» sekmesi: kendi profilimdeki gibi Diziler ve Filmler rafları. */
export default function ProfilIzledikleri({ izledikleri, onTumu }: ProfilIzledikleriProps) {
  const { t } = useTranslation('media');
  const { diziler, filmler, kapali, hata, yenile } = izledikleri;
  const renk = nativeColor('steel', '#60a5fa');

  if (kapali) return <ProfilBosNotu konu="izleme" metin={t('izledikleriKapali')} />;

  const yukleniyor = diziler.yukleniyor || filmler.yukleniyor;
  const kartVar = diziler.kartlar.length > 0 || filmler.kartlar.length > 0;
  if (!yukleniyor && !kartVar) {
    return hata
      ? <ProfilBosNotu metin={t('izledikleriOkunamadi')} onTekrar={yenile} />
      : <ProfilBosNotu konu="izleme" metin={t('izledikleriBos')} />;
  }

  return (
    <>
      {diziler.yukleniyor ? <RafIskeleti /> : (
        <HorizontalShowList
          title={t('shows')}
          titleIcon={<Tv size={14} color={renk} />}
          titleTint={renk}
          data={diziler.kartlar.slice(0, RAF_SINIRI)}
          ilerlemeGoster={false}
          onShowAll={() => onTumu('shows')}
        />
      )}
      {filmler.yukleniyor ? <RafIskeleti /> : (
        <HorizontalShowList
          title={t('movies')}
          titleIcon={<Film size={14} color={renk} />}
          titleTint={renk}
          data={filmler.kartlar.slice(0, RAF_SINIRI)}
          ilerlemeGoster={false}
          onShowAll={() => onTumu('movies')}
          type="movie"
        />
      )}
      {/* Biri geldi, öteki düştü: eksik raf sessizce kaybolmasın. */}
      {hata && <ProfilBosNotu metin={t('izledikleriOkunamadi')} onTekrar={yenile} />}
    </>
  );
}
