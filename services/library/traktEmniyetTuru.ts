import { useLibraryStore } from '../../store/useLibraryStore';
import { fetchTakvim } from '../api/library';
import {
  getWatchedShows,
  getWatchedMovies,
  getCustomLists,
  getWatchlistShows,
  getWatchlistMovies,
  getLikedShows,
  getLikedMovies,
} from '../traktApi';
import {
  CACHE_KEYS,
  setWatchedShows,
  setWatchedMovies,
  setCustomLists,
  setFavShows,
  setFavMovies,
  setWatchlistShows,
  setCalendarShows,
  setWatchlistMovies,
  setCalendarMovies,
  setIsLoading,
  setIsMoviesLoading,
  setHasSyncError,
  readChunkedRecord,
} from './utils';
import { oturumKorumasiniAl } from '../auth/sessionEpoch';
import { CACHE_TTL } from '../../utils/cacheTTL';
import { logError } from '../../utils/errorLog';
import { requestQueue } from '../api/requestQueue';

import { syncHiddenLists } from './fetchers';
import { traktIlerlemeTazele } from './traktIlerlemeTazele';
import { safeMultiGet, safeStorageMultiSet } from './utils';

let isFetchingFreshData = false;
let fetchLockTimeoutId: ReturnType<typeof setTimeout> | null = null;
const FETCH_LOCK_TIMEOUT_MS = 5 * 60 * 1000; // senkron donarsa kilit sonsuza dek açık kalmasın

export const releaseFetchLock = () => {
  isFetchingFreshData = false;
  if (fetchLockTimeoutId) {
    clearTimeout(fetchLockTimeoutId);
    fetchLockTimeoutId = null;
  }
};

export async function traktEmniyetTuru(accessToken: string | null, force: boolean, lastFetchTimeRef: { current: number }) {
  const guncel = oturumKorumasiniAl();
  // 🛡️ BURADAN AŞAĞISI ARTIK EMNİYET TURU (T6.3, 2026-09-14)
  // ══════════════════════════════════════════════════════════════════════
  // Üç katmanlı Trakt turu NORMAL AKIŞTA ÇALIŞMIYOR. Buraya yalnızca
  // yukarıdaki Kaymak senkronu DÜŞTÜYSE ve kullanıcının Trakt token'ı
  // VARSA düşülüyor. Silinmedi çünkü gerçek bir emniyet ağı: bizim uçlar
  // ya da Supabase geçici olarak erişilemezse kullanıcı boş ekran değil,
  // eski (yavaş ama çalışan) yolu görür.
  //
  // ⚠️ Aşağıdaki yorumlarda geçen "her açılışta / her dönüşte" ifadeleri
  // ARTIK GEÇERLİ DEĞİL — o cümleler bu blok ana yolken yazılmıştı.

  // "Bırak" listeleri TTL ve eşzamanlılık kilidinden ÖNCE, ateşle-ve-unut
  // olarak tazelenir: iki hafif istek karşılığında cihazlar arası "Bırak"
  // durumu güncellenir. (Ana yolda bu veri `kaymakSync` üzerinden
  // `user_hidden`dan geliyor; burada yalnızca emniyet turu için.)
  syncHiddenLists(accessToken).catch((e) => logError('fetchers.syncHiddenLists', e));

  const now = Date.now();
  if (!force && (now - lastFetchTimeRef.current < CACHE_TTL.SYNC_INTERVAL)) {
    console.log('TTL geçerli, arka plan fetch işlemi atlanıyor...');
    setIsLoading(false);
    setIsMoviesLoading(false);
    return;
  }

  if (isFetchingFreshData) {
    // 🔴 §D17: BAYRAKLARI TEMİZLEMEDEN DÖNMEK yanlıştı. Aynı fonksiyonun
    // TTL dönüşü onları temizliyor; burası temizlemiyordu, yani mağazada
    // "yükleniyor" durumu asılı kalabiliyordu. Erken dönüşlerin HEPSİ aynı
    // temizliği yapmalı — biri yapıp diğeri yapmazsa fark ancak yarışan
    // bir senaryoda görünür ve o senaryo nadiren test edilir.
    console.log(
      force
        ? '[D17] Zorlamali tazeleme: emniyet turu zaten calisiyor, atlaniyor.'
        : 'fetchFreshData zaten çalışıyor, üst üste binen çağrı atlanıyor...'
    );
    setIsLoading(false);
    setIsMoviesLoading(false);
    return;
  }
  isFetchingFreshData = true;
  fetchLockTimeoutId = setTimeout(releaseFetchLock, FETCH_LOCK_TIMEOUT_MS);

  setIsMoviesLoading(true);
  try {
    // ÖNCELİKLİ (KRİTİK) İSTEKLER - Ana ekran (Diziler) için gerekenler
    // requestQueue üzerinden CRITICAL öncelikle kuyruğa alınır — tarayıcının
    // 6 connection limitini aşmamak için zaten 3 istekle sınırlıydı, artık
    // aynı sınır (varsayılan eşzamanlılık: 3) merkezi kuyruk tarafından da
    // garanti ediliyor ve düşük öncelikli arka plan istekleriyle yarışmıyor.
    const pShowsData = requestQueue.enqueue(() => getWatchedShows(), 'CRITICAL').catch((e) => { console.error('getWatchedShows failed', e.message); return null; });
    const pWlistShows = requestQueue.enqueue(() => getWatchlistShows(), 'CRITICAL').catch((e) => { console.error('getWatchlistShows failed', e.message); return null; });
    // 📅 T6.2b — TAKVİM ARTIK BİZDEN. Tek istek HEM diziyi HEM filmi
    // getiriyor; tier 2'deki ikinci Trakt takvim çağrısı bu yüzden kalktı.
    // `requestQueue`ya girmiyor: o kuyruk Trakt'ın oran sınırını korumak
    // için var, bu istek Trakt'a gitmiyor.
    const pTakvim = fetchTakvim(365);

    // ARKA PLAN (İKİNCİL) İSTEKLER - Aşağıda ayrı ele alınacak

    const [showsData, wlistShows, takvim] = await Promise.all([pShowsData, pWlistShows, pTakvim]);

    // 🔴 `null` = ALAMADIM (önbellek korunur) · boş dizi = gerçekten yok.
    // Ayrım `fetchTakvim`de kuruluyor; burada sadece açılıyor.
    const calShows = takvim ? takvim.diziler : null;
    const calMovies = takvim ? takvim.filmler : null;

    if (!guncel()) return;
    // Üçü de null ise (her biri kendi .catch'iyle null'a düştüyse) kritik
    // Tier-1 isteklerinin TAMAMI başarısız demektir — ağ/sunucu sorunu. Kısmi
    // başarı (en az biri döndüyse) hata bayrağını temizler: elimizdeki veri
    // güvenilir sayılır, eski (stale ama geçerli) önbellek de aynı şekilde
    // güvenilir kabul edilir (bkz. aşağıdaki `if (x !== null) setX(x)` —
    // başarısız olan dilimler önbellekteki son bilinen değerini KORUR, asla
    // boşla ezilmez).
    setHasSyncError(showsData === null && wlistShows === null && calShows === null);

    if (!guncel()) return;
    const deltaCache = await safeMultiGet([
      CACHE_KEYS.watchedShows,
      CACHE_KEYS.calendarSeasonsMap
    ]);

    const oldWatchedShowsMap = new Map<number, string>();
    let oldSeasonsMap: Record<string, any> = {};

    if (deltaCache[CACHE_KEYS.watchedShows]) {
      try {
        const arr = JSON.parse(deltaCache[CACHE_KEYS.watchedShows] as string);
        arr.forEach((item: any) => {
          if (item.show?.ids?.trakt) {
            oldWatchedShowsMap.set(item.show.ids.trakt, item.last_watched_at);
          }
        });
      } catch (e) {}
    }

    // Chunk'lanmış format: artık safeMultiGet'in düz anahtar listesinde değil,
    // ayrı bir okuma ile (parçaları birleştirerek) alınıyor. Object yerine
    // gerçek bir Map'e çevrilir: binlerce dizili büyük kütüphanelerde düz
    // obje üzerinde `obj[id]` erişimi V8'de "dictionary mode"a düşüp
    // yavaşlayabilir; Map her koşulda garantili O(1) hash erişimi sağlar —
    // aşağıdaki iki forEach döngüsünde (satır ~178, ~186) tekrar tekrar
    // sorgulanan bu haritanın performansı doğrudan delta-sync'in hızını belirler.
    const rawOldProgressMap = await readChunkedRecord(CACHE_KEYS.showProgressMap);
    const oldProgressMap = new Map<number, any>(
      Object.entries(rawOldProgressMap).map(([showId, progress]) => [Number(showId), progress])
    );

    if (deltaCache[CACHE_KEYS.calendarSeasonsMap]) {
      try { oldSeasonsMap = JSON.parse(deltaCache[CACHE_KEYS.calendarSeasonsMap] as string); } catch (e) {}
    }

    if (!guncel()) return;
    const showIds = new Set<number>();
    let fetchCount = 0;

    // ESKİ DAVRANIŞ: bir dizinin ilerlemesi (getShowProgress) SADECE kullanıcı
    // o dizide yeni bir şey izlediğinde (last_watched_at değiştiğinde) yeniden
    // çekiliyordu. Sorun: Trakt'ta yeni bir sezon/bölüm duyurulması kullanıcının
    // eyleminden TAMAMEN bağımsız bir olaydır — kullanıcı hiçbir şey izlemese
    // bile olabilir. Bir diziyi bitirip (next_episode: null, tamamlandı) aylarca
    // dokunmayan kullanıcı için, dizi yeniden onaylansa/yeni sezon duyurulsa
    // bile uygulama bunu ASLA öğrenmiyordu — dizi ya "tamamlandı" sayılıp tüm
    // takip listelerinden kayboluyordu ya da (ancak bir tam senkron/cache
    // temizleme sonrası) yanlış kategoriye düşüyordu.
    // ÇÖZÜM: dizi hâlâ yayında ise (status 'ended'/'canceled' DEĞİLSE) VE yerel
    // önbellek onu "tamamlandı" (next_episode yok) olarak biliyorsa, bu tam
    // olarak "belki yenilendi, kontrol etmemiz lazım" sinyalidir — yeniden
    // çekme setine eklenir. Zaten bir next_episode'u OLAN diziler bu ek
    // kontrole ihtiyaç duymaz: onların ilerlemesi zaten kullanıcı o dizide bir
    // sonraki bölümü izlediğinde mutation'lar tarafından (services/library/
    // mutations/progress.ts) doğrudan güncelleniyor. Bu, aşağıdaki calShowIds'te
    // (takvim sezonları için) zaten kullanılan "hâlâ yayında mı" kontrolüyle
    // AYNI mantık — API maliyetini yalnızca gerçekten riskli diziler için artırır,
    // her senkronda TÜM aktif dizileri yeniden çekmez.
    showsData?.forEach((item: any) => {
      const traktId = item.show.ids.trakt;
      const oldWatchedAt = oldWatchedShowsMap.get(traktId);
      const status = item.show?.status;
      const stillAiring = status !== 'ended' && status !== 'canceled';
      const cachedProgress = oldProgressMap.get(traktId);
      const looksComplete = !!cachedProgress && !cachedProgress.next_episode;

      if (oldWatchedAt !== item.last_watched_at || !oldProgressMap.has(traktId) || (stillAiring && looksComplete)) {
        showIds.add(traktId);
        fetchCount++;
      }
    });

    wlistShows?.forEach((item: any) => {
      const traktId = item.show.ids.trakt;
      if (!oldProgressMap.has(traktId)) {
        showIds.add(traktId);
      }
    });

    console.log(`Delta Sync: Toplam ${(showsData?.length || 0) + (wlistShows?.length || 0)} diziden sadece ${showIds.size} tanesinin ilerlemesi yeniden çekilecek.`);

    if (showsData !== null) setWatchedShows(showsData);
    if (wlistShows !== null) setWatchlistShows(wlistShows);
    if (calShows !== null) setCalendarShows(calShows);

    // UI KİLİDİNİ AÇ! Ana sayfa için gerekenler geldi.
    setIsLoading(false);

    // TIER 2: FİLMLER SEKME İHTİYAÇLARI (Acil)
    //
    // ⛔ `getUserStats()` KALDIRILDI (T6.2, 2026-09-14). Trakt'ın
    // `/users/me/stats`ı profil istatistiğini besliyordu; artık o hesap
    // BİZDE yapılıyor (`utils/yerelIstatistik.ts` → `gosterilecekIstatistik`,
    // T6.2'de öncelik yerele çevrildi). Girdileri (`watchedShows`,
    // `watchedMovies`, `showProgressMap`) T6.1'den beri zaten bizden geliyor
    // ve eksiksiz; Trakt'a sormaya devam etmek kendi verimiz dururken dış
    // servise sormak olurdu.
    //
    // 🔑 Önbellekteki `userStats` SİLİNMİYOR: `gosterilecekIstatistik` onu
    // yerel hesap BOŞKEN yedek olarak kullanıyor (ilk senkron bitmeden profil
    // açılırsa "0 saat" göstermekten iyi). Yalnızca TAZELENMİYOR.
    // ⛔ `getMyCalendarMovies()` de KALKTI (T6.2b): film takvimi artık
    // tier 1'deki TEK `fetchTakvim` çağrısından geliyor. İki Trakt takvim
    // isteği → sıfır.
    Promise.all([
      requestQueue.enqueue(() => getWatchlistMovies(), 'NORMAL').catch((e) => { console.error('getWatchlistMovies failed', e.message); return null; }),
    ]).then(([wlistMovies]) => {
        if (!guncel()) return;
      if (wlistMovies !== null) setWatchlistMovies(wlistMovies);
      if (calMovies !== null) setCalendarMovies(calMovies);

      setIsMoviesLoading(false); // Filmler kalkanı kalktı!

      const multiSetDataMovies: [string, string][] = [];
      const prevWatchlistMovies = wlistMovies !== null ? wlistMovies : useLibraryStore.getState().watchlistMovies;
      const prevCalendarMovies = calMovies !== null ? calMovies : useLibraryStore.getState().calendarMovies;

      multiSetDataMovies.push([CACHE_KEYS.watchlistMovies, JSON.stringify(prevWatchlistMovies)]);
      multiSetDataMovies.push([CACHE_KEYS.calendarMovies, JSON.stringify(prevCalendarMovies)]);
      void safeStorageMultiSet(multiSetDataMovies);
    });

    // TIER 3: ARKA PLAN İSTEKLERİ (Ağır Yük - Geçmiş, Puanlar vb.)
    // ESKİ DAVRANIŞ: bu 7 istek `Promise.all` ile HİÇBİR eşzamanlılık sınırı
    // olmadan aynı anda ateşleniyordu — tier1'in "sadece 3 istek" disiplinini
    // görmezden gelip Trakt'ı 429'a zorlayan asıl gizli darboğazlardan biri
    // buydu. Artık LOW öncelikle requestQueue'ya alınıp merkezi eşzamanlılık
    // sınırına (3) tabi oluyorlar; ayrıca TIER1/TIER2'nin CRITICAL/NORMAL
    // istekleriyle aynı kuyrukta yarıştıklarında öncelik her zaman onlarda kalır.
    setTimeout(() => {
      if (!guncel()) return;
      Promise.all([
        requestQueue.enqueue(() => getWatchedMovies(), 'LOW').catch((e) => { console.error('getWatchedMovies failed', e.message); return null; }),
        requestQueue.enqueue(() => getCustomLists(), 'LOW').catch((e) => { console.error('getCustomLists failed', e.message); return null; }),
        requestQueue.enqueue(() => getLikedShows(), 'LOW').catch((e) => { console.error('getLikedShows failed', e.message); return null; }),
        requestQueue.enqueue(() => getLikedMovies(), 'LOW').catch((e) => { console.error('getLikedMovies failed', e.message); return null; }),
        // NOT: `getHiddenShows`/`getHiddenMovies` BİLİNÇLİ OLARAK bu turdan
        // ÇIKARILDI — artık `syncHiddenLists` ile, bu ağır `Promise.all`'un
        // ve `LOW` önceliğin arkasında beklemeden, çok daha erken çekiliyorlar
        // (sebebi için o fonksiyonun başındaki nota bakınız).
      ]).then(([moviesData, listsData, fShowsData, fMoviesData]) => {
        if (!guncel()) return;
        if (moviesData !== null) setWatchedMovies(moviesData);
        if (listsData !== null) setCustomLists(listsData);
        if (fShowsData !== null) setFavShows(fShowsData);
        if (fMoviesData !== null) setFavMovies(fMoviesData);

        const multiSetDataInitial: [string, string][] = [];
        const setIfValidInitial = (key: string, data: any, prevData: any) => {
          const finalData = data !== null ? data : prevData;
          multiSetDataInitial.push([key, JSON.stringify(finalData)]);
        };

        setIfValidInitial(CACHE_KEYS.watchedShows, showsData, useLibraryStore.getState().watchedShows);
        setIfValidInitial(CACHE_KEYS.watchedMovies, moviesData, useLibraryStore.getState().watchedMovies);
        setIfValidInitial(CACHE_KEYS.customLists, listsData, useLibraryStore.getState().customLists);
        setIfValidInitial(CACHE_KEYS.favShows, fShowsData, useLibraryStore.getState().favShows);
        setIfValidInitial(CACHE_KEYS.favMovies, fMoviesData, useLibraryStore.getState().favMovies);
        setIfValidInitial(CACHE_KEYS.watchlistShows, wlistShows, useLibraryStore.getState().watchlistShows);
        setIfValidInitial(CACHE_KEYS.calendarShows, calShows, useLibraryStore.getState().calendarShows);        // hiddenShowIds/hiddenMovieIds burada YAZILMAZ — kendi kalıcılığını
        // `syncHiddenLists` yapıyor. Buradan da yazmak, o hızlı yolun az önce
        // kaydettiği TAZE listeyi, bu geç biten turun elindeki daha ESKİ
        // store anlık görüntüsüyle geri ezme riski taşırdı.

        void safeStorageMultiSet(multiSetDataInitial);
      });
    }, 500);

    // `backgroundWork`in referansı tutuluyor: bu IIFE bitene kadar (ilerleme +
  } catch (error) {
    if (!guncel()) return;
    console.log('Trakt veri çekme hatası:', error);
    logError('fetchFreshData', error);
    setIsLoading(false);
    setHasSyncError(true);
    releaseFetchLock();
  }
}
