// 🎯 PUAN YALNIZ BİZDE (kullanıcı kararı, 2026-11-05, M575)
// Verilen ya da silinen puan yalnız `user_ratings`'e yazılır, Trakt'a hiçbir istek gitmez.
// Trakt'taki eski puanlar yalnız ilk aktarımda içeri alınır (`FARK_AILELERI` onları koşmaz).
// Bu dosya Trakt'a dokunursa `tests/arayuz/yazim-kapisi.test.mjs` kalır.
import * as libraryApi from '../../api/library';
import {
  CACHE_KEYS,
  safeStorageSet,
  setUserRatingsShows,
  setUserRatingsMovies,
  setUserRatingsEpisodes,
} from '../utils';

export const setLocalRating = (id: number, type: 'show' | 'movie' | 'episode', rating: number) => {
  const updateStateAndCache = (
    setFn: (updater: any) => void,
    cacheKey: string,
    itemKey: string
  ) => {
    setFn((prev: any) => {
      // Eğer zaten varsa güncelle
      const existsIndex = prev.findIndex((r: any) => r[itemKey]?.ids?.trakt === id);
      let updated;
      if (existsIndex >= 0) {
        updated = [...prev];
        updated[existsIndex] = { ...updated[existsIndex], rating };
      } else {
        // Yoksa ekle
        updated = [...prev, { rating, [itemKey]: { ids: { trakt: id } } }];
      }
      safeStorageSet(cacheKey, JSON.stringify(updated));
      return updated;
    });
  };

  if (type === 'show') updateStateAndCache(setUserRatingsShows, CACHE_KEYS.userRatingsShows, 'show');
  else if (type === 'movie') updateStateAndCache(setUserRatingsMovies, CACHE_KEYS.userRatingsMovies, 'movie');
  else if (type === 'episode') updateStateAndCache(setUserRatingsEpisodes, CACHE_KEYS.userRatingsEpisodes, 'episode');
};

export const removeLocalRating = (id: number, type: 'show' | 'movie' | 'episode') => {
  const removeStateAndCache = (
    setFn: (updater: any) => void,
    cacheKey: string,
    itemKey: string
  ) => {
    setFn((prev: any) => {
      const updated = prev.filter((r: any) => r[itemKey]?.ids?.trakt !== id);
      safeStorageSet(cacheKey, JSON.stringify(updated));
      return updated;
    });
  };

  if (type === 'show') removeStateAndCache(setUserRatingsShows, CACHE_KEYS.userRatingsShows, 'show');
  else if (type === 'movie') removeStateAndCache(setUserRatingsMovies, CACHE_KEYS.userRatingsMovies, 'movie');
  else if (type === 'episode') removeStateAndCache(setUserRatingsEpisodes, CACHE_KEYS.userRatingsEpisodes, 'episode');
};

/** Puan ve sistem kartı aynı kütüphane yazımında güncellenir. */
export const rateMedia = (id: number, type: 'show' | 'movie', rating: number) =>
  type === 'show' ? libraryApi.rateShow(id, rating) : libraryApi.rateMovie(id, rating);

export const unrateMedia = (id: number, type: 'show' | 'movie') =>
  type === 'show' ? libraryApi.unrateShow(id) : libraryApi.unrateMovie(id);

// 🔑 BÖLÜM PUANI: akışa yayın yok (şema dizi/film puanı taşıyor). Sunucuya bölümün numarası değil KONUMU gider;
// gerekçe `puanYazimi.ts`.
type BolumKonumu = { diziId: number; sezon: number; bolum: number };

export const rateEpisodeMedia = ({ diziId, sezon, bolum }: BolumKonumu, rating: number) =>
  libraryApi.rateEpisode(diziId, sezon, bolum, rating);

export const unrateEpisodeMedia = ({ diziId, sezon, bolum }: BolumKonumu) =>
  libraryApi.unrateEpisode(diziId, sezon, bolum);
