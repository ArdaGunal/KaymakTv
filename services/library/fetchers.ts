import { useLibraryStore } from '../../store/useLibraryStore';
import { kaymakKullanicisiMi, fetchTakvim } from '../api/library';
import { sezonsuzlariTamamla } from './emniyetAgi';
import { kaymakKutuphaneSenkronu } from './kaymakSync';
import {
  CACHE_KEYS,
  safeStorageSet,
  setWatchedShows,
  setWatchedMovies,
  setFavShows,
  setFavMovies,
  setWatchlistShows,
  setCalendarShows,
  setWatchlistMovies,
  setCalendarMovies,
  setUserRatingsShows,
  setUserRatingsMovies,
  setUserRatingsEpisodes,
  setShowProgressMap,
  setCalendarSeasonsMap,
  setUserStats,
  setHiddenShowIds,
  setHiddenMovieIds,
  setIsLoading,
  setIsMoviesLoading,
  readChunkedRecord,
} from './utils';
import { isKaymakSessionToken } from '../api/traktClient';
import { oturumHalaBuMu } from '../auth/oturumDenetimi';
import { oturumKorumasiniAl, onOturumKusagiDegisti } from '../auth/sessionEpoch';
import { CACHE_TTL } from '../../utils/cacheTTL';
import { logError } from '../../utils/errorLog';

import { safeMultiGet } from './utils';
import { releaseFetchLock, traktEmniyetTuru } from './traktEmniyetTuru';

let lastFetchTimeRef = { current: 0 };
let suregelenTur: Promise<void> | null = null;

export const resetFetchState = () => {
  lastFetchTimeRef.current = 0;
  suregelenTur = null;
  releaseFetchLock();
};


export const loadCache = async () => {
  const guncel = oturumKorumasiniAl();
  try {
    const keys = Object.values(CACHE_KEYS);
    const cacheMap = await safeMultiGet(keys);

    // Her dilim BAĞIMSIZ parse edilir: biri bozuksa yalnızca o dilim atlanır.
    // ESKİ DAVRANIŞ: progress boş/bozuksa TÜM önbellek (takvim sezon haritası
    // dahil) yok sayılıyordu → o cihaz her açılışta sıfırdan tam senkrona
    // giriyor, kartlar dakikalarca "hesaplanıyor" spinner'ında kalıyordu.
    const getParsed = (key: string) => {
      try {
        const data = cacheMap[key];
        return data && data !== 'null' ? JSON.parse(data) : null;
      } catch {
        return null;
      }
    };

    // showProgressMap artık chunk'lanmış (100'lük parçalar) halde saklanıyor —
    // düz getParsed ile değil, parçaları birleştiren readChunkedRecord ile okunur.
    const parsedProgress = await readChunkedRecord(CACHE_KEYS.showProgressMap);
    if (!guncel()) return;

    setWatchedShows(getParsed(CACHE_KEYS.watchedShows) || []);
    setWatchedMovies(getParsed(CACHE_KEYS.watchedMovies) || []);
    setFavShows(getParsed(CACHE_KEYS.favShows) || []);
    setFavMovies(getParsed(CACHE_KEYS.favMovies) || []);
    setWatchlistShows(getParsed(CACHE_KEYS.watchlistShows) || []);
    setCalendarShows(getParsed(CACHE_KEYS.calendarShows) || []);
    setWatchlistMovies(getParsed(CACHE_KEYS.watchlistMovies) || []);
    setCalendarMovies(getParsed(CACHE_KEYS.calendarMovies) || []);
    setUserRatingsShows(getParsed(CACHE_KEYS.userRatingsShows) || []);
    setUserRatingsMovies(getParsed(CACHE_KEYS.userRatingsMovies) || []);
    setUserRatingsEpisodes(getParsed(CACHE_KEYS.userRatingsEpisodes) || []);
    setShowProgressMap(parsedProgress);
    setCalendarSeasonsMap(getParsed(CACHE_KEYS.calendarSeasonsMap) || {});
    setUserStats(getParsed(CACHE_KEYS.userStats) || null);
    setHiddenShowIds(getParsed(CACHE_KEYS.hiddenShowIds) || []);
    setHiddenMovieIds(getParsed(CACHE_KEYS.hiddenMovieIds) || []);

    // Progress haritası boşsa TTL'yi sıfırla: fetchFreshData kesin çalışsın.
    // Aksi halde 10 dakikalık TTL yüzünden kartlar spinner'da asılı kalırdı.
    const hasProgress = Object.keys(parsedProgress).length > 0;
    lastFetchTimeRef.current = hasProgress ? (getParsed(CACHE_KEYS.lastFetchTime) || 0) : 0;
  } catch (error) {
    if (guncel()) console.log('Cache okuma hatası:', error);
  } finally {
    // Hata yolunda bile UI kilidi açılmalı (eskiden catch'te unutulmuştu).
    if (guncel()) setIsLoading(false);
  }
};

export const fetchFreshData = async (accessToken: string | null, force = false) => {
  if (!accessToken) {
    setIsLoading(false);
    setIsMoviesLoading(false);
    return;
  }

  // Watchlist, favoriler ve gizlenenlerin tek kaynağı Worker. Trakt emniyet turu izleme geçmişini tamamlar.
  // 🔒 §D17 — süregelen tur varsa: kullanıcı beklesin, arka plan atlasın.
  if (suregelenTur) {
    if (force) {
      // 🔴 SESSİZ DÖNÜŞ YOK. Kullanıcı bu turu KENDİ başlattı; sonucunu
      // beklemek "hiçbir şey olmadı" göstermekten her koşulda iyidir.
      await suregelenTur.catch(() => {});
      return;
    }
    return;
  }

  // M525 (a): karar ÇAĞRININ token'ından — eskiden yalnız SecureStore'a bakılıyordu; çıkış/geçişte
  // SecureStore boşalınca Google-only tur «Trakt'lı» sanılıp Trakt fetcher'ları token'sız 401 alıyordu.
  const guncel = oturumKorumasiniAl();
  if (accessToken && !(await oturumHalaBuMu(accessToken))) return;
  const kaymakKullanici = isKaymakSessionToken(accessToken) || (await kaymakKullanicisiMi());
  if (!guncel()) return;
  const traktVar = !kaymakKullanici;
  // 🔒 §D17 — bu tur SÖZ olarak tutuluyor ki üst üste binen çağrı onu
  // bekleyebilsin (bkz. `suregelenTur` başlığı). Dönüş: tur BİTTİYSE
  // `true` (çağıran döner), emniyet turuna düşülecekse `false`.
  const turIsi = (async (): Promise<boolean> => {
    const now0 = Date.now();
    if (!force && (now0 - lastFetchTimeRef.current < CACHE_TTL.SYNC_INTERVAL)) {
      setIsLoading(false);
      setIsMoviesLoading(false);
      return true;
    }

    // Kütüphane ve takvim PARALEL: ikisi de bizim uçlarımız, birbirini
    // beklemelerinin sebebi yok.
    const [ok, takvim] = await Promise.all([
      kaymakKutuphaneSenkronu(),
      fetchTakvim(365),
    ]);
    // 🔒 M538 — istekler yoldayken çıkış olduysa HİÇBİR şey yazılmaz (takvim, TTL damgası) ve
    // emniyet turuna düşülmez: `oturumHalaBuMu` yalnız turun başına bakıyordu (D8 yarışı).
    if (!guncel()) return true;

    // 🔴 `null` = alamadım → önbellektekini KORU. Boşla ezmek takvimi
    // ekrandan silerdi (bkz. `fetchTakvim` başlığı).
    if (takvim) {
      setCalendarShows(takvim.diziler);
      setCalendarMovies(takvim.filmler);
      safeStorageSet(CACHE_KEYS.calendarShows, JSON.stringify(takvim.diziler));
      safeStorageSet(CACHE_KEYS.calendarMovies, JSON.stringify(takvim.filmler));
    }

    // 🛡️ Aynada sezon kırılımı olmayan diziler için onarım turu (tavanlı,
    // LOW öncelikli, yalnızca Trakt token'ı olanda). Bugünkü ölçümde 0 dizi
    // tetikliyor ama ayna geride kalırsa devreye girer.
    void sezonsuzlariTamamla(traktVar).catch((e) => logError('fetchers.emniyetAgi', e));

    if (ok) {
      // ⚠️ TTL yalnızca BAŞARIDA damgalanır — hata damgalansaydı kullanıcı
      // bir sonraki denemeye kadar (10 dk) eski veriyle kilitlenirdi.
      lastFetchTimeRef.current = Date.now();
      safeStorageSet(CACHE_KEYS.lastFetchTime, JSON.stringify(lastFetchTimeRef.current));
      return true;
    }

    // Buraya düşmek: BİZİM senkron başarısız oldu.
    if (kaymakKullanici) {
      setIsLoading(false);
      setIsMoviesLoading(false);
      return true;
    }
    console.warn('[T6.3] Kaymak senkronu düştü, Trakt emniyet turuna geçiliyor.');
    return false;
  })();

  suregelenTur = turIsi.then(() => undefined, () => undefined);
  let turBitti = false;
  try {
    turBitti = await turIsi;
  } finally {
    // 🔴 `finally` ŞART: tur hata fırlatırsa referans asılı kalır ve
    // sonraki HER çağrı ölü bir sözü beklerdi.
    if (guncel()) {
      suregelenTur = null;
      useLibraryStore.getState().setIlkTurBitti(true);
    }
  }

  if (turBitti) return;
  if (guncel()) await traktEmniyetTuru(force, lastFetchTimeRef);
};

/**
 * Sunucuya az önce yazılanı ekrana getirir. Süregelen tur yazmadan ÖNCE başlamış olabilir; `fetchFreshData(…, true)`
 * onu bekleyip yeni tur açmadan döner. Bu yüzden önce o bitirilir, sonra yeni tur koşulur.
 */
export const kutuphaneyiYenidenOku = async (accessToken: string) => {
  await suregelenTur?.catch(() => {});
  await fetchFreshData(accessToken, true);
};

onOturumKusagiDegisti(resetFetchState);
