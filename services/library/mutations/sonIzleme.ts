import { oturumKorumasiniAl } from '../../auth/sessionEpoch';
// ==========================================================================
// SON İZLEMEYİ GERİ AL — 3x → 2x (1.0.1 Dal 4 · ISIM_TEKRAR_ANALIZ_PLANI §3 Dal 4 madde 3)
// ==========================================================================
// «Tüm izlemeleri kaldır» bugünkü `unwatchEpisode` / `deleteMediaFromHistory` (hepsini siler).
// Bu dosya YALNIZ en son izlemeyi siler. Hangi izleme olduğunu SUNUCU bulur (`sonuncu: true`):
// önceki izlemenin damgası yerelde bilinmiyor, istemci damgası art arda iki geri almada bayat kalırdı.
// Worker aynı atomik RPC ile yalnız o satırı ve yalnız o izlemenin akış kartını geri çeker.
// Tek izlemesi kalan içerikte iki eylem aynıdır → tam silme yoluna devredilir (davranış korunur).
//
// ⚠️ Trakt aynası YOK: tek izlemeyi Trakt'tan silmek geçmiş kaydının kimliğini ister, elimizde yok.
// Trakt'ta ek izleme kalır; bizim kayıt (otorite) doğrudur. BACKLOG'a yazıldı.

import * as libraryApi from '../../api/library';
import { useLibraryStore } from '../../../store/useLibraryStore';
import { sonIzlemeyiGeriAl } from './optimistikIlerleme';
import { filmIzlemesiniGeriAl } from './optimistikFilm';
import { unwatchEpisode } from './progressUndo';
import { deleteMediaFromHistory } from './collections';
import { CACHE_KEYS, safeStorageSet, setShowProgressMap, setWatchedMovies } from '../utils';
import { bekleyenTraktiDusur, flushWatchedOutbox } from '../outbox/runtime';
import type { TraktHedefi } from '../outbox/types';
import { recordMutationResult } from '../../../utils/metrics';
import { logError } from '../../../utils/errorLog';
import { filmIzlemeSayisi, ilerlemedenBolumSayisi } from '../../../utils/izlemeSayisi';
import { nesliArtir, mevcutIlerleme, tazelemeyiPlanla, geriAlVeyaTazele } from './progressState';

/** Yalnız sunucunun sildiği izlemenin bekleyen Trakt eklemesi düşer; damga yoksa hangisi olduğu bilinmez, dokunulmaz. */
const silineniDusur = (yanit: { watchedAt?: string | null } | undefined, hedef: TraktHedefi) => {
  if (yanit?.watchedAt) void bekleyenTraktiDusur({ ...hedef, watchedAt: yanit.watchedAt });
};

export const unwatchLastEpisodePlay = async (showId: number, season: number, episode: number) => {
  const guncel = oturumKorumasiniAl();
  // Bekleyen ekleme önce sunucuya iner: «en son izleme» sunucuda da en son olmalı.
  await flushWatchedOutbox();
  guncel.dogrula();
  const ilerleme = mevcutIlerleme(showId);
  if (ilerlemedenBolumSayisi(ilerleme, season, episode) <= 1) return unwatchEpisode(showId, season, episode);

  const nesilBaslangic = nesliArtir(showId);
  setShowProgressMap((prev: any) => {
    const yamali = sonIzlemeyiGeriAl(prev[showId], season, episode);
    return yamali ? { ...prev, [showId]: yamali } : prev;
  });
  try {
    const yanit = await libraryApi.unwatchLastEpisodePlay(showId, season, episode);
    guncel.dogrula();
    recordMutationResult('unwatchLastEpisodePlay', true);
    silineniDusur(yanit, { mediaType: 'show', mediaId: showId, season, episode });
    // Önceki izlemenin damgası ve süreler sunucudan gelir (nesil korumalı, gecikmeli).
    tazelemeyiPlanla(showId);
    return mevcutIlerleme(showId);
  } catch (error) {
    guncel.dogrula();
    logError('mutations.sonIzleme.unwatchLastEpisodePlay', error);
    recordMutationResult('unwatchLastEpisodePlay', false);
    geriAlVeyaTazele(showId, nesilBaslangic, ilerleme);
    throw error;
  }
};

export const unwatchLastMoviePlay = async (movieId: number) => {
  const guncel = oturumKorumasiniAl();
  await flushWatchedOutbox();
  guncel.dogrula();
  const onceki = useLibraryStore.getState().watchedMovies;
  if (filmIzlemeSayisi(onceki, movieId) <= 1) return deleteMediaFromHistory(movieId, 'movie');

  const yaz = (liste: any[]) => {
    setWatchedMovies(liste);
    safeStorageSet(CACHE_KEYS.watchedMovies, JSON.stringify(liste));
  };
  yaz(filmIzlemesiniGeriAl(onceki, movieId));
  try {
    const yanit = await libraryApi.unwatchLastMoviePlay(movieId);
    guncel.dogrula();
    recordMutationResult('unwatchLastMoviePlay', true);
    silineniDusur(yanit, { mediaType: 'movie', mediaId: movieId });
  } catch (error) {
    guncel.dogrula();
    logError('mutations.sonIzleme.unwatchLastMoviePlay', error);
    recordMutationResult('unwatchLastMoviePlay', false);
    yaz(onceki);
    throw error;
  }
};
