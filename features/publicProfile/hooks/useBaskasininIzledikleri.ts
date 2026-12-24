import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { useLibrarySelector } from '../../../context/LibraryContext';
import { izlenenKartlari, kartlariBirlestir, kitaplikKumesi } from '../../../utils/izlenenKart';
import { usePublicProfileLibrary } from './usePublicProfileLibrary';

/** Özet'teki «Son İzledikleri» rafında en çok bu kadar yapım. */
const SON_IZLENEN_ADEDI = 12;

/**
 * Başkasının profilindeki izleme verisinin TEK okuma noktası: raflar, son
 * izledikleri, ortak yapımlar ve «Tümünü Gör» ızgarası buradan beslenir.
 * Karşılaştırma telefonda yapılır (benim kitaplığım zaten bellekte); sunucuya
 * benim ne izlediğim gönderilmez.
 */
export function useBaskasininIzledikleri(traktSlug: string | null) {
  const { i18n } = useTranslation();
  const dil = i18n.language;
  const kaynak = usePublicProfileLibrary(traktSlug);
  const { shows, movies, isLoadingShows, isLoadingMovies, showsHata, moviesHata, yenile } = kaynak;
  const { watchedShows, watchedMovies } = useLibrarySelector((s) => ({
    watchedShows: s.watchedShows,
    watchedMovies: s.watchedMovies,
  }));

  const benimkiler = useMemo(() => kitaplikKumesi(watchedShows, watchedMovies), [watchedShows, watchedMovies]);
  const diziler = useMemo(() => izlenenKartlari(shows, 'show', dil, benimkiler), [shows, dil, benimkiler]);
  const filmler = useMemo(() => izlenenKartlari(movies, 'movie', dil, benimkiler), [movies, dil, benimkiler]);
  const hepsi = useMemo(() => kartlariBirlestir(diziler, filmler), [diziler, filmler]);
  const sonIzlenenler = useMemo(() => hepsi.filter((k) => k.izlendi > 0).slice(0, SON_IZLENEN_ADEDI), [hepsi]);
  const ortaklar = useMemo(() => hepsi.filter((k) => k.sendeVar), [hepsi]);

  return {
    /** Trakt bağlı değil ya da kişi Trakt'ta kapalı: gösterilecek veri hiç gelmeyecek. */
    kapali: !traktSlug || (showsHata === 'kapali' && moviesHata === 'kapali'),
    diziler: { kartlar: diziler, yukleniyor: isLoadingShows, hata: showsHata },
    filmler: { kartlar: filmler, yukleniyor: isLoadingMovies, hata: moviesHata },
    sonIzlenenler,
    ortaklar,
    yukleniyor: isLoadingShows || isLoadingMovies,
    hata: showsHata === 'genel' || moviesHata === 'genel',
    yenile,
  };
}

export type BaskasininIzledikleri = ReturnType<typeof useBaskasininIzledikleri>;
