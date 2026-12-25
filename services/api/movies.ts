import axios from 'axios';
import { OKUMA_SURESI, type OkumaSecenegi } from '../../utils/okumaSuresi';
import { getTraktClient } from './traktClient';
// 🆕 L7+ — film katalog uçları da Pi'nin önbellekli geçidinden geçiyor.
// Desen ve geri düşüş sözleşmesi shows.ts ile BİREBİR aynı; gerekçeler
// `traktCatalogClient.ts` `fetchCatalogOrFallback` başlığında.
import { fetchCatalogOrFallback } from './traktCatalogClient';
import i18n from '../../locales/index';
import { dilKodu } from '../../locales/diller';
import { CACHE_TTL } from '../../utils/cacheTTL';

// bkz. services/api/shows.ts — getTrendingShows'taki aynı önbellek VE
// CORS-proxy gerekçesi (`/api/trakt-proxy`, server/security.js beyaz listesi).
const trendingMoviesCache = new Map<number, { data: any; fetchedAt: number }>();

const TRAKT_PROXY_URL = process.env.EXPO_PUBLIC_API_URL
  ? `${process.env.EXPO_PUBLIC_API_URL}/api/trakt-proxy`
  : '/api/trakt-proxy';

export const getTrendingMovies = async (page = 1, limit = 7, force = false) => {
  const cached = trendingMoviesCache.get(page);
  if (!force && cached && Date.now() - cached.fetchedAt < CACHE_TTL.SHORT) {
    return cached.data;
  }
  try {
    const response = await axios.get(TRAKT_PROXY_URL, {
      params: { endpoint: '/movies/trending', extended: 'full', page, limit },
      timeout: OKUMA_SURESI.trend,
    });
    trendingMoviesCache.set(page, { data: response.data, fetchedAt: Date.now() });
    return response.data;
  } catch (error) {
    console.error('Trakt API Hatası (getTrendingMovies):', error);
    throw error;
  }
};

export const getMovieSummary = async (movieId: number | string, secenek?: OkumaSecenegi) => {
  const lang = dilKodu(i18n.language);
  try {
    const ham = await fetchCatalogOrFallback(
      'L7/getMovieSummary',
      `/movies/${movieId}`,
      { extended: 'full', translations: lang },
      async (config) => (await (await getTraktClient()).get(`/movies/${movieId}?extended=full&translations=${lang}`, config)).data,
      { movieId: String(movieId) },
      secenek?.sureMs
    );
    return ham;
  } catch (error) {
    console.error(`Trakt API Hatasi (getMovieSummary - ${movieId}):`, error);
    throw error;
  }
};

export const getRelatedMovies = async (movieId: number | string, secenek?: OkumaSecenegi) => {
  try {
    return await fetchCatalogOrFallback(
      'L7/getRelatedMovies',
      `/movies/${movieId}/related`,
      { extended: 'full' },
      async (config) => (await (await getTraktClient()).get(`/movies/${movieId}/related?extended=full`, config)).data,
      { movieId: String(movieId) },
      secenek?.sureMs
    );
  } catch (error) {
    console.error(`Trakt API Hatasi (getRelatedMovies - ${movieId}):`, error);
    throw error;
  }
};
