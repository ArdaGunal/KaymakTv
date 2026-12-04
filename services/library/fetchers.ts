import { useLibraryStore } from '../../store/useLibraryStore';
import { kaymakKullanicisiMi, fetchTakvim } from '../api/library';
import { sezonsuzlariTamamla } from './emniyetAgi';
import { kaymakKutuphaneSenkronu } from './kaymakSync';
import {
  getWatchedMovies,
  getCustomLists,
  getShowProgress,
  getHiddenShows,
  getHiddenMovies,
} from '../traktApi';
import {
  CACHE_KEYS,
  safeStorageSet,
  safeStorageMultiSet,
  setWatchedShows,
  setWatchedMovies,
  setCustomLists,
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
import { reconcileHiddenIds } from './hiddenSyncGuard';
import { isKaymakSessionToken } from '../api/traktClient';
import { oturumHalaBuMu } from '../auth/oturumDenetimi';
import { oturumKusagi, oturumKorumasiniAl, onOturumKusagiDegisti } from '../auth/sessionEpoch';
import { CACHE_TTL } from '../../utils/cacheTTL';
import { logError } from '../../utils/errorLog';
import { requestQueue } from '../api/requestQueue';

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
    setCustomLists(getParsed(CACHE_KEYS.customLists) || []);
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

/**
 * "İzlemeyi Bırak" (gizlenen dizi/film) listelerinin BAĞIMSIZ hızlı yolu.
 *
 * NEDEN AYRI BİR FONKSİYON: Bu iki liste eskiden `fetchFreshData`'nın TIER3
 * turunda, 9 isteklik tek bir `Promise.all`'un içinde ve `LOW` öncelikte
 * çekiliyordu. Bu üç ayrı gecikme/atlama kaynağı yaratıyordu:
 *   1. `setHiddenShowIds` ancak o turdaki EN YAVAŞ istek (sayfalanan
 *      `getWatchedMovies`, 3 ayrı `getUserRatings`, iki `getLiked*` — ki
 *      bunlar ek bir "liked list" round-trip'i daha yapıyor) bitince
 *      çağrılıyordu. Kullanıcı Cihaz B'ye o an bakıyorsa bayat veri görüyordu.
 *   2. `LOW` öncelik, `backgroundWork`'ün onlarca/yüzlerce `getShowProgress`
 *      isteğiyle AYNI kuyruk seviyesinde yarışıyordu — büyük kütüphanelerde
 *      gizli listeler dakikalarca sıra bekleyebiliyordu.
 *   3. `fetchFreshData` TTL (10 dk) veya eşzamanlılık kilidi yüzünden erken
 *      dönerse TIER3'e HİÇ ulaşılmıyordu — yani gizli listeler o çağrıda hiç
 *      yenilenmiyordu.
 * Üçü birlikte "bazen senkron oluyor bazen olmuyor" tablosunu üretiyordu.
 *
 * Bu fonksiyon iki hafif isteği `NORMAL` öncelikte, kendi başına çalıştırır ve
 * `fetchFreshData`'nın TTL/kilit kontrollerinden ÖNCE çağrılır — böylece
 * "Bırak" durumu, tam senkron atlansa bile her tetiklemede tazelenir.
 * `reconcileHiddenIds` yine uygulanır: o an uçuşta olan yerel bir mutasyon
 * eski bir sunucu anlık görüntüsüyle geri alınamaz (bkz. hiddenSyncGuard.ts).
 */
export const syncHiddenLists = async (accessToken: string | null) => {
  // M525 (a): KaymakTV oturum belgesi Trakt'a gitmez (Google-only'de Trakt yok) ve oturum
  // bu arada değiştiyse (çıkış / hesap geçişi) Trakt'a token'sız istek atılmaz → 401 kirliliği biter.
  if (!accessToken || isKaymakSessionToken(accessToken) || !(await oturumHalaBuMu(accessToken))) return;

  // NOT: Hatalar `logError` ile KALICI günlüğe de yazılır. Eskiden bu iki
  // istek yalnızca `console.error` ile yutuluyordu — cihazda geliştirici
  // konsolu olmadığından, senkron sessizce başarısız olduğunda kullanıcının
  // "Hata Günlüğü" ekranında HİÇBİR iz kalmıyordu.
  const [hiddenData, hiddenMoviesData] = await Promise.all([
    requestQueue.enqueue(() => getHiddenShows(), 'NORMAL').catch((e) => {
      console.error('getHiddenShows failed', e?.message);
      logError('fetchers.syncHiddenLists.shows', e);
      return null;
    }),
    requestQueue.enqueue(() => getHiddenMovies(), 'NORMAL').catch((e) => {
      console.error('getHiddenMovies failed', e?.message);
      logError('fetchers.syncHiddenLists.movies', e);
      return null;
    }),
  ]);

  const pairs: [string, string][] = [];

  if (hiddenData !== null) {
    const ids = reconcileHiddenIds(
      'show',
      (hiddenData as any[]).map((item: any) => item.show?.ids?.trakt).filter((id: any): id is number => typeof id === 'number')
    );
    setHiddenShowIds(ids);
    pairs.push([CACHE_KEYS.hiddenShowIds, JSON.stringify(ids)]);
  }

  if (hiddenMoviesData !== null) {
    const ids = reconcileHiddenIds(
      'movie',
      (hiddenMoviesData as any[]).map((item: any) => item.movie?.ids?.trakt).filter((id: any): id is number => typeof id === 'number')
    );
    setHiddenMovieIds(ids);
    pairs.push([CACHE_KEYS.hiddenMovieIds, JSON.stringify(ids)]);
  }

  if (pairs.length > 0) {
    void safeStorageMultiSet(pairs);
  }
};


export const fetchFreshData = async (accessToken: string | null, force = false) => {
  if (!accessToken) {
    setIsLoading(false);
    setIsMoviesLoading(false);
    return;
  }

  // ══════════════════════════════════════════════════════════════════════
  // 🎯 ADAPTÖR — Faz T · T1 okuma (kullanıcı kararı, 2026-09-07)
  // ══════════════════════════════════════════════════════════════════════
  // Bu dosya `BACKLOG` §B'de DAR KAPSAMLI: kilit YALNIZCA bu yönlendirme
  // için açık, genel refactor YAPILMIYOR. Senkronun kendisi bilinçli olarak
  // ayrı bir dosyada (`kaymakSync.ts`) — buraya 250 satır eklemek o kararı
  // ihlal ederdi.
  //
  // 🔴 AŞAĞIDAKİ HİÇBİR ŞEY ÇALIŞTIRILMIYOR. Google-only kullanıcının Trakt
  // token'ı yok; `syncHiddenLists` dahil her çağrı 401 alır. Yalnızca yazma
  // yolunu yönlendirip okumayı akışına bırakmak, T1'i sessizce çalışmaz
  // hâlde bırakırdı (`progress.ts`'teki aynı ders).
  // ══════════════════════════════════════════════════════════════════════
  // 🎯 T6.3 — ARTIK HERKES BİZDEN OKUYOR (2026-09-14)
  // ══════════════════════════════════════════════════════════════════════
  // Bu dal eskiden YALNIZCA Google-only kullanıcınındı. Trakt'lı kullanıcı
  // aşağıdaki üç katmanlı Trakt turundan geçiyordu (~13 istek).
  //
  // T6.1 ilerlemeyi, T6.2 takvim ve istatistiği bize çevirdi; geriye
  // `kaymakSync`in ZATEN doldurduğu alanlar kaldı — izlenenler, izleme
  // listesi, puanlar, favoriler, gizliler. O yol Google-only kullanıcıda
  // aylardır çalışıyor; Trakt'lı kullanıcıyı dışarıda tutan tek şey
  // takvim/istatistik boşluğuydu ve o boşluk kapandı.
  //
  // 🔴 ESKİ YOL SİLİNMEDİ — AŞAĞIDA EMNİYET AĞI OLARAK DURUYOR. Bizim
  // senkron düşerse (`ok === false`) ve kullanıcının Trakt token'ı varsa
  // akış aşağı devam eder ve eski tur çalışır. Google-only kullanıcıda
  // düşülecek bir yol yok, orada `return` ediyoruz.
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
  const kusak = oturumKusagi();
  if (accessToken && !(await oturumHalaBuMu(accessToken))) return;
  const kaymakKullanici = isKaymakSessionToken(accessToken) || (await kaymakKullanicisiMi());
  const traktVar = !kaymakKullanici && !!accessToken;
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
    if (kusak !== oturumKusagi()) return true;

    // 🔴 `null` = alamadım → önbellektekini KORU. Boşla ezmek takvimi
    // ekrandan silerdi (bkz. `fetchTakvim` başlığı).
    if (takvim) {
      setCalendarShows(takvim.diziler);
      setCalendarMovies(takvim.filmler);
      safeStorageSet(CACHE_KEYS.calendarShows, JSON.stringify(takvim.diziler));
      safeStorageSet(CACHE_KEYS.calendarMovies, JSON.stringify(takvim.filmler));
    }

    // 📌 ÖZEL LİSTELER HÂLÂ TRAKT'TA — `BACKLOG` §D18. K5 gereği hiç
    // aktarılmadılar, bizde verileri YOK. Kullanıcı kararı (2026-09-14):
    // ertelendi, iptal edilmedi; ayrı faz. Faz T sonunda arayüzde kalan
    // TEK Trakt okuması bu.
    if (traktVar) {
      requestQueue.enqueue(() => getCustomLists(), 'LOW')
        .then((listeler) => {
          if (listeler) {
            setCustomLists(listeler);
            safeStorageSet(CACHE_KEYS.customLists, JSON.stringify(listeler));
          }
        })
        .catch((e) => logError('fetchers.customLists', e));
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
    if (kusak === oturumKusagi()) {
      suregelenTur = null;
      useLibraryStore.getState().setIlkTurBitti(true);
    }
  }

  if (turBitti) return;
  if (kusak === oturumKusagi()) await traktEmniyetTuru(accessToken, force, lastFetchTimeRef);
};

onOturumKusagiDegisti(resetFetchState);
