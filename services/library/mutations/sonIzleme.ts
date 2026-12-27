import { oturumKorumasiniAl } from '../../auth/sessionEpoch';
// ==========================================================================
// SON İZLEMEYİ GERİ AL — 3x → 2x (1.0.1 Dal 4 · ISIM_TEKRAR_ANALIZ_PLANI §3 Dal 4 madde 3)
// ==========================================================================
// «Tüm izlemeleri kaldır» bugünkü `unwatchEpisode` / `deleteMediaFromHistory` (hepsini siler).
// Bu dosya YALNIZ en son izlemeyi siler. Hangi izleme olduğunu SUNUCU bulur (`sonuncu: true`):
// önceki izlemenin damgası yerelde bilinmiyor, istemci damgası art arda iki geri almada bayat kalırdı.
// Worker aynı atomik RPC ile yalnız o satırı ve yalnız o izlemenin akış kartını geri çeker.
// 🔴 K-94 · «Son izleme» HİÇBİR koşulda toplu silmeye (`tumu`, Trakt toplu silme) dönmez: pencere açıkken yerel sayı
// Trakt'ınkiyle ezilebiliyor (emniyet turu) ve 1 görünen içeriğin sunucuda 2 izlemesi olabiliyordu. Yerel sayı yalnız
// iyimser çizim içindir; güvenilmediği yerde gerçek sayı sunucudan okunur.
//
// ⚠️ Trakt aynası YOK: tek izlemeyi Trakt'tan silmek geçmiş kaydının kimliğini ister, elimizde yok.
// Trakt'ta ek izleme kalır; bizim kayıt (otorite) doğrudur. BACKLOG'a yazıldı.

import * as libraryApi from '../../api/library';
import { useLibraryStore } from '../../../store/useLibraryStore';
import { sonIzlemeyiGeriAl } from './optimistikIlerleme';
import { filmIzlemesiniGeriAl } from './optimistikFilm';
import { takibiGeriGetir } from './collections';
import { kaymakYoluMu } from './yazimKapisi';
import { CACHE_KEYS, safeStorageSet, setShowProgressMap, setWatchedMovies } from '../utils';
import { izlemeleriTazele, silmeIslemi } from '../outbox/runtime';
import { mediaFor } from '../mediaMeta';
import { isaretDegisimi, takipAnahtari } from '../takipNotu';
import { recordMutationResult } from '../../../utils/metrics';
import { logError } from '../../../utils/errorLog';
import { filmIzlemeSayisi, ilerlemedenBolumSayisi } from '../../../utils/izlemeSayisi';
import { nesliArtir, mevcutIlerleme, tazelemeyiPlanla, geriAlVeyaTazele } from './progressState';

/**
 * Ekran sunucuyla eşitlenir. İzlemesi kalmayan içeriğin takibi yalnız Google oturumunda geri gelir: Trakt'ta izleme
 * durduğu için «Tümünü kaldır»daki kural burada da geçerli. Beklenmez.
 */
const gercegeEsitle = (tur: 'show' | 'movie', id: number, media: ReturnType<typeof mediaFor>, oncekiIsaret: symbol | undefined) => {
  const guncel = oturumKorumasiniAl();
  return izlemeleriTazele().then(async (okundu) => {
    if (!guncel()) return;
    if (!okundu) {
      if (tur === 'show') tazelemeyiPlanla(id);
      return;
    }
    if (tur === 'movie' && filmIzlemeSayisi(useLibraryStore.getState().watchedMovies, id) > 0) return;
    if (await kaymakYoluMu() && guncel()) takibiGeriGetir(id, tur, media, oncekiIsaret, tur === 'movie');
  }).catch((error) => logError('mutations.sonIzleme.gercegeEsitle', error));
};

export const unwatchLastEpisodePlay = async (showId: number, season: number, episode: number) =>
  // Bekleyen ekleme önce sunucuya iner: «en son izleme» sunucuda da en son olmalı.
  silmeIslemi({ mediaType: 'show', mediaId: showId, season, episode }, async (silme) => {
  const guncel = oturumKorumasiniAl();
  const media = mediaFor(showId, 'show');
  const oncekiIsaret = isaretDegisimi(takipAnahtari('show', showId));
  const ilerleme = mevcutIlerleme(showId);
  const nesilBaslangic = nesliArtir(showId);
  setShowProgressMap((prev: any) => {
    const yamali = sonIzlemeyiGeriAl(prev[showId], season, episode);
    return yamali ? { ...prev, [showId]: yamali } : prev;
  });
  try {
    const yanit = await libraryApi.unwatchLastEpisodePlay(showId, season, episode, silme.sahip);
    guncel.dogrula();
    recordMutationResult('unwatchLastEpisodePlay', true);
    // Yalnız sunucunun sildiği izlemenin işi düşer; damga yoksa hangisi olduğu bilinmez, dokunulmaz.
    if (yanit.watchedAt) void silme.dusur(yanit.watchedAt);
    // Önceki izlemenin damgası ve süreler sunucudan gelir (nesil korumalı, gecikmeli).
    if (ilerlemedenBolumSayisi(ilerleme, season, episode) > 1 && yanit.silinen !== 0) tazelemeyiPlanla(showId);
    else void gercegeEsitle('show', showId, media, oncekiIsaret);
    return mevcutIlerleme(showId);
  } catch (error) {
    guncel.dogrula();
    logError('mutations.sonIzleme.unwatchLastEpisodePlay', error);
    recordMutationResult('unwatchLastEpisodePlay', false);
    geriAlVeyaTazele(showId, nesilBaslangic, ilerleme);
    throw error;
  }
  });

export const unwatchLastMoviePlay = async (movieId: number) =>
  silmeIslemi({ mediaType: 'movie', mediaId: movieId }, async (silme) => {
  const guncel = oturumKorumasiniAl();
  const media = mediaFor(movieId, 'movie');
  const oncekiIsaret = isaretDegisimi(takipAnahtari('movie', movieId));
  const onceki = useLibraryStore.getState().watchedMovies;
  const yaz = (liste: any[]) => {
    setWatchedMovies(liste);
    safeStorageSet(CACHE_KEYS.watchedMovies, JSON.stringify(liste));
  };
  yaz(filmIzlemesiniGeriAl(onceki, movieId));
  try {
    const yanit = await libraryApi.unwatchLastMoviePlay(movieId, silme.sahip);
    guncel.dogrula();
    recordMutationResult('unwatchLastMoviePlay', true);
    if (yanit.watchedAt) void silme.dusur(yanit.watchedAt);
    // Filmin tek kayıtlık okuması yok: gerçek sayı her zaman tam okumayla gelir.
    void gercegeEsitle('movie', movieId, media, oncekiIsaret);
  } catch (error) {
    guncel.dogrula();
    logError('mutations.sonIzleme.unwatchLastMoviePlay', error);
    recordMutationResult('unwatchLastMoviePlay', false);
    yaz(onceki);
    throw error;
  }
  });
