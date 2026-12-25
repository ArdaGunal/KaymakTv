import { useLibraryStore } from '../../store/useLibraryStore';
import { gorunenBaslik } from '../../utils/gorunenBaslik';
import i18n from '../../locales/index';

/**
 * Bir dizi/filmin görsel meta verisi (başlık + tmdb id), kullanıcının kendi
 * kütüphane dilimlerinden çözülür.
 *
 * NEDEN VAR: Akış'a anında yayın yaparken kartı çizebilmek için başlık ve
 * poster (tmdb id) gerekiyor. Bu bilgiyi her çağrı noktasından prop olarak
 * geçirmek, ilgisiz 6 ekranın imzasını Akış yüzünden değiştirmek anlamına
 * gelirdi. Kullanıcı zaten izlediği/puanladığı bir yapıma dokunuyor, yani
 * yapım tanım gereği kütüphane dilimlerinden birinde mevcut — tek bir yerden
 * okumak hem daha az kod hem de her çağıran için tutarlı.
 *
 * Bulunamazsa boş başlık döner; yayın katmanı başlıksız aktiviteyi hiç
 * göndermez (Worker da reddederdi) — yanlış/eksik bir kart çizmektense hiç
 * çizmemek doğrudur, bir sonraki tam senkron onu Trakt'ın kanonik verisiyle
 * zaten getirir.
 */
export interface MediaMeta {
  title: string;
  tmdbId?: number;
}

export function resolveMediaMeta(traktId: number, type: 'show' | 'movie'): MediaMeta {
  const state = useLibraryStore.getState();

  const pools: any[][] =
    type === 'movie'
      ? [state.watchedMovies || [], state.watchlistMovies || [], state.favMovies || []]
      : [state.watchedShows || [], state.watchlistShows || [], state.favShows || []];

  const key = type === 'movie' ? 'movie' : 'show';
  for (const pool of pools) {
    const entry = pool.find((item: any) => item?.[key]?.ids?.trakt === traktId);
    if (entry?.[key]?.title) {
      return { title: gorunenBaslik(entry[key], i18n.language), tmdbId: entry[key]?.ids?.tmdb };
    }
  }
  return { title: '' };
}

/** Günlükte tam API payload'ı/kimlik/anahtar değil yalnız gerekli katalog alanları. */
export function mediaFor(id: number, type: 'show' | 'movie', data?: any) {
  const state = useLibraryStore.getState();
  const list = type === 'movie'
    ? [...state.watchlistMovies, ...state.watchedMovies]
    : [...state.watchlistShows, ...state.watchedShows];
  const media = data || list.find((p: any) => p?.[type]?.ids?.trakt === id)?.[type];
  const meta = resolveMediaMeta(id, type);
  return {
    ids: { trakt: id, tmdb: media?.ids?.tmdb ?? meta.tmdbId },
    title: media?.title || meta.title, year: media?.year, runtime: media?.runtime,
    images: media?.images,
    language: media?.language, original_title: media?.original_title, titles: media?.titles,
  };
}

export function takipteMi(id: number, tur: 'show' | 'movie'): boolean {
  const durum = useLibraryStore.getState();
  const liste = tur === 'show' ? durum.watchlistShows : durum.watchlistMovies;
  return liste.some((kayit) => kayit?.[tur]?.ids?.trakt === id);
}
