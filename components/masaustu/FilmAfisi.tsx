import React, { memo } from 'react';
import { Pressable, StyleSheet } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Check } from '../icons';
import { useFilmIzle } from '../../hooks/useFilmIzle';
import { gorunenBaslik } from '../../utils/gorunenBaslik';
import { generateMediaSlug } from '../../utils/slugHelper';
import AfisKarti, { TIK_DUGMESI } from './AfisKarti';
import { ayniKart } from './ayniKart';

interface Props {
  data: any;
  onToggleDropped: (id: number) => void | Promise<void>;
}

export const filmAdresi = (data: any) =>
  `/movie/${generateMediaSlug(data.id, data.slug, data.title)}?tmdbId=${data.tmdbId || ''}` as any;

/** «İzledim» düğmesi; yazım telefonla aynı kancadan (`useFilmIzle`). */
export function FilmTikDugmesi({ data, ad }: { data: any; ad: string }) {
  const { t } = useTranslation('media');
  const izle = useFilmIzle(data);
  return (
    <Pressable role="button" aria-label={t('izlediIsaretle', { ad })} style={styles.tik} onPress={izle}>
      <Check size={20} color="#ffffff" strokeWidth={3} />
    </Pressable>
  );
}

function FilmAfisi({ data, onToggleDropped }: Props) {
  const { i18n } = useTranslation('media');
  const ad = gorunenBaslik(data.raw, i18n.language) || data.title;
  return (
    <AfisKarti
      tur="movie"
      id={data.id}
      tmdbId={data.tmdbId}
      slug={data.slug}
      ad={ad}
      adres={filmAdresi(data)}
      satirlar={data.year ? [{ metin: String(data.year) }] : []}
      bitti={data.bitti}
      film={data.raw}
      onToggleDropped={onToggleDropped}
      dugme={<FilmTikDugmesi data={data} ad={ad} />}
    />
  );
}

export default memo(FilmAfisi, ayniKart);

const styles = StyleSheet.create({
  tik: { ...TIK_DUGMESI, alignItems: 'center', justifyContent: 'center' },
});
