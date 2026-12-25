import { oturumKorumasiniAl } from '../../auth/sessionEpoch';
// M439: kalıcı işaretleme sınırı. YEŞİL TİK ancak günlük diske yazıldıktan sonra.
// Kuyruk/taşıma outbox/ içinde; eski yarış ve geri alma ayrı modüllerde.
import { bolumleriIsaretle, sezonuIsaretle, sezonunIsaretlenecekleri, iskeletKur } from './optimistikIlerleme';
import { izlenenFilmeEkle } from './optimistikFilm';
import { useLibraryStore } from '../../../store/useLibraryStore';
import { CACHE_KEYS, safeStorageSet, persistShowProgressMap, setShowProgressMap, setWatchlistMovies, setWatchedMovies, setCalendarMovies } from '../utils';
import { queueWatched, resumeWatchedOutbox } from '../outbox/runtime';
import type { WatchedDraft } from '../outbox/types';
import { recordMutationResult } from '../../../utils/metrics';
import { resolveMediaMeta } from '../mediaMeta';
import { nesliArtir, reactivateShowTracking, unhideMovieIfNeeded, mevcutIlerleme, cancelProgressRefresh } from './progressState';
export { unwatchEpisode, unwatchSeason } from './progressUndo';

export type IsaretlemePlani = { sezon: number; bolumler: number[] };

/** Günlükte tam API payload'ı/kimlik/anahtar değil yalnız gerekli katalog alanları. */
function mediaFor(id: number, type: 'show' | 'movie', data?: any) {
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
function compactSkeleton(seasons?: any[] | null) {
  return seasons?.map((s) => ({
    number: s.number, episodes: s.episodes?.map((e: any) => ({
      number: e.number, title: e.title, first_aired: e.first_aired,
    })),
  }));
}
const bolumsuz = (sezon: any) => Array.isArray(sezon?.episodes) && sezon.episodes.length === 0;
const sezonBul = (sezonlar: any[] | null | undefined, numara: number) => sezonlar?.find((s) => s?.number === numara);
/** Bölümü olmadığı BİLİNEN (yalnız duyurulmuş) sezon. Katalog sezonu tanıyorsa söz onundur: ilerleme kaydı eski olabilir. */
const bolumsuzSezon = (iskelet: any[] | null | undefined, ilerleme: any, numara: number) =>
  bolumsuz(sezonBul(iskelet, numara) ?? sezonBul(ilerleme?.seasons, numara));

const saveIntent = async (draft: WatchedDraft, metric: string) => {
  const guncel = oturumKorumasiniAl();
  try { return await queueWatched(draft); }
  catch (error) {
    // Disk hatası: store/yeşil tik değişmeden çağıran görünür hata verir.
    guncel.dogrula();
    recordMutationResult(metric, false);
    throw error;
  }
};
const finishShow = (showId: number, metric: string) => {
  cancelProgressRefresh(showId);
  persistShowProgressMap(useLibraryStore.getState().showProgressMap);
  recordMutationResult(metric, true);
  // Arka plan sürücüsü bu yerel ACK'den sonra ağ işini üstlenir.
  resumeWatchedOutbox();
  return mevcutIlerleme(showId);
};

export const markEpisodeAsWatched = async (showId: number, season: number, episode: number, mediaData?: any, iskeletSezonlar?: any[] | null) => {
  const guncel = oturumKorumasiniAl();
  const watchedAt = new Date().toISOString();
  await saveIntent({
    mediaType: 'show', mediaId: showId, watchedAt, parts: [{ season, episodes: [episode], niyet: 'tekil' }],
    media: mediaFor(showId, 'show', mediaData), skeleton: compactSkeleton(iskeletSezonlar),
  }, 'markEpisodeAsWatched');
  guncel.dogrula();
  nesliArtir(showId);
  reactivateShowTracking(showId, mediaData);
  setShowProgressMap((prev: any) => {
    const yamali = bolumleriIsaretle(prev[showId] || iskeletKur(iskeletSezonlar), season, [episode], watchedAt);
    return yamali ? { ...prev, [showId]: yamali } : prev;
  });
  return finishShow(showId, 'markEpisodeAsWatched');
};

export const rewatchEpisode = async (showId: number, season: number, episode: number) =>
  markEpisodeAsWatched(showId, season, episode);

// `tekrar`: «Tekrar İzle» bütün yayınlanmış bölümlere yeni izleme yazar; düz işaretleme yalnız
// izlenmemişlere (izlenmiş bölüm sahte `2x` almasın — `sezonunIsaretlenecekleri`).
const sezonuYaz = async (showId: number, season: number, tekrar: boolean, mediaData?: any, iskeletSezonlar?: any[] | null) => {
  const guncel = oturumKorumasiniAl();
  const watchedAt = new Date().toISOString();
  const ilerleme = useLibraryStore.getState().showProgressMap[showId];
  if (bolumsuzSezon(iskeletSezonlar, ilerleme, season)) return mevcutIlerleme(showId);
  const kayitVar = ilerleme && !bolumsuz(sezonBul(ilerleme.seasons, season));
  const episodes = sezonunIsaretlenecekleri(kayitVar ? ilerleme : iskeletKur(iskeletSezonlar), season, watchedAt, tekrar);
  // Sezon biliniyor ve yazılacak yayınlanmış bölüm yok.
  if (episodes?.length === 0) return mevcutIlerleme(showId);
  await saveIntent({
    mediaType: 'show', mediaId: showId, watchedAt,
    // Sezon yerelde bilinmiyorsa sezon düzeyi istek (sunucu yayınlanmışları çözer).
    parts: [{ season, episodes: episodes ?? '*', niyet: 'toplu_temsilci' }],
    media: mediaFor(showId, 'show', mediaData), skeleton: compactSkeleton(iskeletSezonlar),
  }, 'markSeasonAsWatched');
  guncel.dogrula();
  nesliArtir(showId);
  reactivateShowTracking(showId, mediaData);
  setShowProgressMap((prev: any) => {
    const onceki = prev[showId] || iskeletKur(iskeletSezonlar);
    // Kuyruk projeksiyonuyla aynı yama: açık liste → `bolumleriIsaretle`, `'*'` → `sezonuIsaretle`.
    const yamali = episodes
      ? bolumleriIsaretle(onceki, season, episodes, watchedAt)
      : sezonuIsaretle(onceki, season, watchedAt);
    return yamali ? { ...prev, [showId]: yamali } : prev;
  });
  return finishShow(showId, 'markSeasonAsWatched');
};

export const markSeasonAsWatched = async (showId: number, season: number, mediaData?: any, iskeletSezonlar?: any[] | null) =>
  sezonuYaz(showId, season, false, mediaData, iskeletSezonlar);

export const rewatchSeason = async (showId: number, season: number, mediaData?: any, iskeletSezonlar?: any[] | null) =>
  sezonuYaz(showId, season, true, mediaData, iskeletSezonlar);

export const planiIsaretle = async (
  showId: number, plan: IsaretlemePlani[], mediaData?: any, iskeletSezonlar?: any[] | null,
) => {
  const ilerleme = useLibraryStore.getState().showProgressMap[showId];
  const temiz = (plan || [])
    .filter((p) => p && Number.isInteger(p.sezon) && Array.isArray(p.bolumler) && p.bolumler.length > 0)
    .filter((p) => !bolumsuzSezon(iskeletSezonlar, ilerleme, p.sezon))
    .map((p) => ({ sezon: p.sezon, bolumler: [...new Set(p.bolumler)].sort((a, b) => a - b) }))
    .sort((a, b) => a.sezon - b.sezon);
  if (temiz.length === 0) return mevcutIlerleme(showId);
  const guncel = oturumKorumasiniAl();
  const watchedAt = new Date().toISOString();
  await saveIntent({
    mediaType: 'show', mediaId: showId, watchedAt,
    parts: temiz.map((p, i) => ({ season: p.sezon, episodes: p.bolumler,
      niyet: i === temiz.length - 1 ? 'toplu_temsilci' : 'yok' })),
    media: mediaFor(showId, 'show', mediaData), skeleton: compactSkeleton(iskeletSezonlar),
  }, 'markEpisodesUpToAsWatched');
  guncel.dogrula();
  nesliArtir(showId);
  reactivateShowTracking(showId, mediaData);
  setShowProgressMap((prev: any) => {
    let yamali = prev[showId] || iskeletKur(iskeletSezonlar);
    for (const p of temiz) {
      const sonuc = bolumleriIsaretle(yamali, p.sezon, p.bolumler, watchedAt);
      if (sonuc) yamali = sonuc;
    }
    return yamali ? { ...prev, [showId]: yamali } : prev;
  });
  return finishShow(showId, 'markEpisodesUpToAsWatched');
};

export const markEpisodesUpToAsWatched = async (
  showId: number, season: number, episodes: number[], mediaData?: any, iskeletSezonlar?: any[] | null,
) => planiIsaretle(showId, [{ sezon: season, bolumler: episodes }], mediaData, iskeletSezonlar);

export const markMovieAsWatched = async (movieId: number, mediaData?: any) => {
  const guncel = oturumKorumasiniAl();
  const watchedAt = new Date().toISOString();
  await saveIntent({
    mediaType: 'movie', mediaId: movieId, watchedAt, parts: [{ niyet: 'tekil' }],
    media: mediaFor(movieId, 'movie', mediaData),
  }, 'markMovieAsWatched');
  guncel.dogrula();
  unhideMovieIfNeeded(movieId);
  let movieItemToMove: any = null;
  setWatchlistMovies((prev: any[]) => {
    movieItemToMove = prev.find((p: any) => p.movie?.ids?.trakt === movieId);
    const list = prev.filter((p: any) => p.movie?.ids?.trakt !== movieId);
    safeStorageSet(CACHE_KEYS.watchlistMovies, JSON.stringify(list));
    return list;
  });
  setWatchedMovies((prev: any[]) => {
    // İşin damgası verilmeli: kuyruk projeksiyonu bu izlemeyi zaten W damgasıyla saydı; ayrı bir
    // `new Date()` W'den yeni olur ve tekrar izleme İKİ KEZ sayılırdı (1x → 3x, emülatör 2026-11-16).
    const list = izlenenFilmeEkle(prev, movieId, movieItemToMove?.movie || mediaData, watchedAt);
    safeStorageSet(CACHE_KEYS.watchedMovies, JSON.stringify(list));
    return list;
  });
  setCalendarMovies((prev: any[]) => {
    const list = (prev || []).filter((p: any) => p.movie?.ids?.trakt !== movieId);
    safeStorageSet(CACHE_KEYS.calendarMovies, JSON.stringify(list));
    return list;
  });
  recordMutationResult('markMovieAsWatched', true);
  resumeWatchedOutbox();
};
