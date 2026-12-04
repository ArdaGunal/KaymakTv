import { oturumKorumasiniAl } from '../../auth/sessionEpoch';
import { flushWatchedOutbox } from '../outbox/runtime';
import { queueHidden } from '../hiddenOutbox/runtime';
import {
  addToWatchlistTrakt,
  removeFromWatchlistTrakt,
  removeFromHistoryTrakt,
  toggleLikedMedia,
} from '../../traktApi';
// ==========================================================================
// 🎯 ADAPTÖR — Faz T · T1 (kullanıcı kararı, 2026-09-07)
// ==========================================================================
// `progress.ts` ile AYNI desen: token tipine bakıp isteği ya Trakt'a ya
// `services/api/library.ts`'e yönlendiriyoruz. 🔴 UI hiçbir şeyin
// değiştiğini bilmez — çağrı imzaları aynı kaldı.
//
// Kilit YALNIZCA bu yönlendirme için açıktır; 400 satır kuralı için genel
// bir refactor ya da temizlik YAPILMADI (kullanıcının dar kapsam kararı).
//
// ⚠️ ÖZEL LİSTE FONKSİYONLARI (`createNewList` · `toggleMediaInList` ·
// `deleteListById` · `getOrCreateDefaultList`) ADAPTE EDİLMEDİ — Worker'da
// liste ailesi, veritabanında `user_lists` tablosu YOK. Kapsam sürünmesini
// önlemek için bilinçli ertelendi (kullanıcı kararı, 2026-09-07):
// altyapı işi `BACKLOG.md` §T2'de, T1'in çekirdeği değil.
//
// 🔴 O YÜZDEN BU DÖRDÜ KAYMAK KULLANICISINDA AÇIKÇA HATA FIRLATIR
// (`KaymakDesteklenmiyorError`). Asıl koruma UI'da — bu fonksiyonlara
// götüren butonlar Kaymak kullanıcısına hiç GÖSTERİLMİYOR. Buradaki fırlatma
// SAVUNMA HATTI: yeni bir çağrı yeri eklenirse ham bir Trakt 401'i yerine
// ne olduğunu söyleyen bir hata alınsın.
import * as libraryApi from '../../api/library';
import {
  CACHE_KEYS,
  safeStorageSet,
  setWatchedShows,
  setWatchedMovies,
  setFavShows,
  setFavMovies,
  setWatchlistShows,
  setWatchlistMovies,
  setShowProgressMap,
  persistShowProgressMap,
  setCalendarShows,
  setCalendarSeasonsMap,
} from '../utils';
import { useLibraryStore } from '../../../store/useLibraryStore';
import { logError } from '../../../utils/errorLog';
import { recordMutationResult } from '../../../utils/metrics';
import { heryereYaz } from './yazimKapisi';
export { createNewList, getOrCreateDefaultList, toggleMediaInList, deleteListById, KaymakDesteklenmiyorError } from './customLists';

/**
 * UI'ın `(id, type)` ikilisini Worker'ın beklediği Trakt konumuna çevirir.
 * Tek satırlık ama DÖRT yerde tekrar ederdi; çeviri hatası bu dosyada
 * yanlış yapıma yazmak demek olurdu.
 */
const konumu = (id: number, type: 'show' | 'movie'): libraryApi.TraktKonumu =>
  type === 'show' ? { showId: id } : { movieId: id };

export const toggleWatchlistStatus = async (id: number, type: 'show' | 'movie', isCurrentlyWatchlisted: boolean, mediaData: any) => {
  const guncel = oturumKorumasiniAl();
  let previousWatchlistShows: any[] | null = null;
  let previousWatchlistMovies: any[] | null = null;

  if (type === 'show') {
    setWatchlistShows((prev: any) => {
      previousWatchlistShows = prev;
      const newWatchlist = isCurrentlyWatchlisted
        ? prev.filter((p: any) => p.show?.ids?.trakt !== id)
        : [{ listed_at: new Date().toISOString(), show: mediaData }, ...prev];
      safeStorageSet(CACHE_KEYS.watchlistShows, JSON.stringify(newWatchlist));
      return newWatchlist;
    });
  } else {
    setWatchlistMovies((prev: any) => {
      previousWatchlistMovies = prev;
      const newWatchlist = isCurrentlyWatchlisted
        ? prev.filter((p: any) => p.movie?.ids?.trakt !== id)
        : [{ listed_at: new Date().toISOString(), movie: mediaData }, ...prev];
      safeStorageSet(CACHE_KEYS.watchlistMovies, JSON.stringify(newWatchlist));
      return newWatchlist;
    });
  }

  try {
    const konum = konumu(id, type);
    await heryereYaz(
      () => (isCurrentlyWatchlisted ? libraryApi.removeFromWatchlist(konum) : libraryApi.addToWatchlist(konum)),
      () => (isCurrentlyWatchlisted ? removeFromWatchlistTrakt(id, type) : addToWatchlistTrakt(id, type)),
    );
    guncel.dogrula();
    recordMutationResult('toggleWatchlistStatus', true);
  } catch (err) {
    guncel.dogrula();
    console.error('Toggle watchlist hatası, rollback yapılıyor:', err);
    logError('mutations.collections.toggleWatchlistStatus', err);
    recordMutationResult('toggleWatchlistStatus', false);
    if (type === 'show' && previousWatchlistShows !== null) {
      setWatchlistShows(previousWatchlistShows);
      safeStorageSet(CACHE_KEYS.watchlistShows, JSON.stringify(previousWatchlistShows));
    } else if (type === 'movie' && previousWatchlistMovies !== null) {
      setWatchlistMovies(previousWatchlistMovies);
      safeStorageSet(CACHE_KEYS.watchlistMovies, JSON.stringify(previousWatchlistMovies));
    }
    throw err;
  }
};

export const toggleFavoriteStatus = async (id: number, type: 'show' | 'movie', isCurrentlyFavorited: boolean, mediaData: any) => {
  const guncel = oturumKorumasiniAl();
  let previousFavShows: any[] | null = null;
  let previousFavMovies: any[] | null = null;

  if (type === 'show') {
    setFavShows((prev: any) => {
      previousFavShows = prev;
      const newFavs = isCurrentlyFavorited
        ? prev.filter((p: any) => p.show?.ids?.trakt !== id)
        : [{ listed_at: new Date().toISOString(), show: mediaData }, ...prev];
      safeStorageSet(CACHE_KEYS.favShows, JSON.stringify(newFavs));
      return newFavs;
    });
  } else {
    setFavMovies((prev: any) => {
      previousFavMovies = prev;
      const newFavs = isCurrentlyFavorited
        ? prev.filter((p: any) => p.movie?.ids?.trakt !== id)
        : [{ listed_at: new Date().toISOString(), movie: mediaData }, ...prev];
      safeStorageSet(CACHE_KEYS.favMovies, JSON.stringify(newFavs));
      return newFavs;
    });
  }

  try {
    // ⚠️ Trakt'ta favori, gizli bir ÖZEL LİSTEDİR (`toggleLikedMedia`). Bizde
    // ayrı tablo: `user_favorites`; karşılığı `favorite` ailesidir.
    const konum = konumu(id, type);
    await heryereYaz(
      () => (isCurrentlyFavorited ? libraryApi.removeFromFavorites(konum) : libraryApi.addToFavorites(konum)),
      () => toggleLikedMedia(id, type, !isCurrentlyFavorited),
    );
    guncel.dogrula();
    recordMutationResult('toggleFavoriteStatus', true);
  } catch (err) {
    guncel.dogrula();
    console.error('Toggle favorite hatası, rollback yapılıyor:', err);
    logError('mutations.collections.toggleFavoriteStatus', err);
    recordMutationResult('toggleFavoriteStatus', false);
    if (type === 'show' && previousFavShows !== null) {
      setFavShows(previousFavShows);
      safeStorageSet(CACHE_KEYS.favShows, JSON.stringify(previousFavShows));
    } else if (type === 'movie' && previousFavMovies !== null) {
      setFavMovies(previousFavMovies);
      safeStorageSet(CACHE_KEYS.favMovies, JSON.stringify(previousFavMovies));
    }
    throw err;
  }
};

// M447: Bırak/Geri Al izleme geçmişini değiştirmez. Önce disk ACK;
// sonra UI + idempotent hidden API. Ağ hatasında niyet rollback ile kaybolmaz.
export const toggleHiddenFromProgress = async (id: number, type: 'show' | 'movie', isCurrentlyHidden: boolean) => {
  const guncel = oturumKorumasiniAl();
  try {
    await queueHidden({ mediaId: id, mediaType: type, hidden: !isCurrentlyHidden });
    guncel.dogrula();
    // Metrik cihazda kalıcı kabulü ölçer; sunucu teyidi bant/kuyruğa aittir.
    recordMutationResult('toggleHiddenFromProgress', true);
  } catch (err) {
    guncel.dogrula();
    recordMutationResult('toggleHiddenFromProgress', false);
    throw err;
  }
};

export const deleteMediaFromHistory = async (id: number, type: 'show' | 'movie') => {
  const guncel = oturumKorumasiniAl();
  await flushWatchedOutbox();
  guncel.dogrula();

  // 🔴 M421 (denetim C) — GERİ ALMA İÇİN FOTOĞRAF. Eski hâl iyimser siliyor,
  // yazma düşerse HİÇBİR ŞEY geri almıyordu; tek "telafi" `fetchFreshData(null)`
  // çağrısıydı ve o fonksiyon ilk satırında `if (!accessToken) return` diyor —
  // yani telafi HİÇBİR kullanıcıda çalışmıyordu (ölü kod).
  const onceki = {
    watchedShows: useLibraryStore.getState().watchedShows,
    watchedMovies: useLibraryStore.getState().watchedMovies,
    showProgressMap: useLibraryStore.getState().showProgressMap,
    calendarShows: useLibraryStore.getState().calendarShows,
    calendarSeasonsMap: useLibraryStore.getState().calendarSeasonsMap,
  };

  if (type === 'show') {
    setWatchedShows((prev: any) => {
      const newWatched = prev.filter((p: any) => p.show?.ids?.trakt !== id);
      safeStorageSet(CACHE_KEYS.watchedShows, JSON.stringify(newWatched));
      return newWatched;
    });
    setShowProgressMap((prev: any) => {
      const newMap = { ...prev };
      delete newMap[id];
      persistShowProgressMap(newMap);
      return newMap;
    });

    // "Yaklaşanlar" (calendar) sekmesi, watchedShows/showProgressMap'ten TAMAMEN
    // AYRI kendi kopyasını (calendarShows/calendarSeasonsMap) tutan bir dilim —
    // yukarıdaki iki temizlik bu kopyaya hiç dokunmaz. ESKİ DAVRANIŞ: dizi bu
    // iki dilimden kaldırılsa bile calendarShows'daki kopyası olduğu gibi
    // kalıyor, kullanıcı "Geçmişten Sil"e bastığı bir dizi bir sonraki doğal
    // senkrona (10 dk TTL) kadar hâlâ "Yaklaşanlar"da görünmeye devam ediyordu.
    // Dizi HÂLÂ watchlist'teyse (Trakt'ın takvimi watchlist'i de kapsar) calendar
    // kopyası KASITLI OLARAK dokunulmadan bırakılır — o dizi hâlâ meşru bir
    // şekilde takip ediliyor demektir, yalnızca izleme geçmişi silinmiştir.
    const stillWatchlisted = (useLibraryStore.getState().watchlistShows || [])
      .some((p: any) => p.show?.ids?.trakt === id);

    if (!stillWatchlisted) {
      setCalendarShows((prev: any) => {
        const newCal = prev.filter((p: any) => p.show?.ids?.trakt !== id);
        safeStorageSet(CACHE_KEYS.calendarShows, JSON.stringify(newCal));
        return newCal;
      });
      setCalendarSeasonsMap((prev: any) => {
        if (!prev[id]) return prev;
        const newMap = { ...prev };
        delete newMap[id];
        safeStorageSet(CACHE_KEYS.calendarSeasonsMap, JSON.stringify(newMap));
        return newMap;
      });
    }
  } else {
    setWatchedMovies((prev: any) => {
      const newWatched = prev.filter((p: any) => p.movie?.ids?.trakt !== id);
      safeStorageSet(CACHE_KEYS.watchedMovies, JSON.stringify(newWatched));
      return newWatched;
    });
  }

  try {
    // 🔴 DİZİ ile FİLM AYNI ÇAĞRI DEĞİL. `user_watched` satırları bölüm
    // kimliğinde durduğu için dizi, Worker'ın alt ağaç yolundan gitmek
    // zorunda (`unwatchShow` → `delete_watched_subtree`, migration 038).
    // `unwatchMovie`'yi dizi için çağırmak 200 döner, sıfır satır siler.
    await heryereYaz(
      () => (type === 'show' ? libraryApi.unwatchShow(id) : libraryApi.unwatchMovie(id)),
      () => removeFromHistoryTrakt(id, type),
    );
    guncel.dogrula();
    recordMutationResult('deleteMediaFromHistory', true);
  } catch (err) {
    guncel.dogrula();
    console.error('Delete from history hatası:', err);
    logError('mutations.collections.deleteMediaFromHistory', err);
    recordMutationResult('deleteMediaFromHistory', false);
    // 🔴 M421 — GERÇEK GERİ ALMA (eski "telafi" ölü koddu, bkz. yukarısı).
    setWatchedShows(onceki.watchedShows);
    safeStorageSet(CACHE_KEYS.watchedShows, JSON.stringify(onceki.watchedShows));
    setWatchedMovies(onceki.watchedMovies);
    safeStorageSet(CACHE_KEYS.watchedMovies, JSON.stringify(onceki.watchedMovies));
    setShowProgressMap(onceki.showProgressMap);
    persistShowProgressMap(onceki.showProgressMap);
    setCalendarShows(onceki.calendarShows);
    safeStorageSet(CACHE_KEYS.calendarShows, JSON.stringify(onceki.calendarShows));
    setCalendarSeasonsMap(onceki.calendarSeasonsMap);
    safeStorageSet(CACHE_KEYS.calendarSeasonsMap, JSON.stringify(onceki.calendarSeasonsMap));
    throw err;
  }
};
