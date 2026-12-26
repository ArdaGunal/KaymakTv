import { useLibraryStore } from '../../store/useLibraryStore';
import { fetchTakvim } from '../api/library';
import {
  getWatchedShows,
  getWatchedMovies,
} from '../traktApi';
import {
  CACHE_KEYS,
  setWatchedShows,
  setWatchedMovies,
  setCalendarShows,
  setCalendarMovies,
  setIsLoading,
  setIsMoviesLoading,
  setHasSyncError,
  readChunkedRecord,
} from './utils';
import { oturumKorumasiniAl } from '../auth/sessionEpoch';
import { CACHE_TTL } from '../../utils/cacheTTL';
import { logError } from '../../utils/errorLog';
import { requestQueue, type RequestPriority } from '../api/requestQueue';
import { traktIlerlemeTazele } from './traktIlerlemeTazele';

import { safeMultiGet, safeStorageMultiSet } from './utils';

let isFetchingFreshData = false;
let fetchLockTimeoutId: ReturnType<typeof setTimeout> | null = null;
const FETCH_LOCK_TIMEOUT_MS = 5 * 60 * 1000; // senkron donarsa kilit sonsuza dek açık kalmasın

// Her kilit alımı kendi numarasını taşır: 5 dk zaman aşımından sonra başlayan yeni turun kilidini, geç biten
// eski tur (başarı ya da hata) açamaz (M725). Çıkış temizliği `releaseFetchLock`'u koşulsuz çağırır.
let kilitNo = 0;

export const releaseFetchLock = () => {
  isFetchingFreshData = false;
  if (fetchLockTimeoutId) {
    clearTimeout(fetchLockTimeoutId);
    fetchLockTimeoutId = null;
  }
};

const kilidiAl = () => {
  const no = ++kilitNo;
  isFetchingFreshData = true;
  fetchLockTimeoutId = setTimeout(() => kilidiBirak(no), FETCH_LOCK_TIMEOUT_MS);
  return no;
};

const kilidiBirak = (no: number) => {
  if (no === kilitNo) releaseFetchLock();
};

export async function traktEmniyetTuru(force: boolean, lastFetchTimeRef: { current: number }) {
  const guncel = oturumKorumasiniAl();
  const iste = <T>(oku: () => Promise<T>, oncelik: RequestPriority) =>
    requestQueue.enqueue(() => {
      guncel.dogrula();
      return oku();
    }, oncelik);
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
  const kilit = kilidiAl();

  setIsMoviesLoading(true);
  try {
    // ÖNCELİKLİ (KRİTİK) İSTEKLER - Ana ekran (Diziler) için gerekenler
    // requestQueue üzerinden CRITICAL öncelikle kuyruğa alınır — tarayıcının
    // 6 connection limitini aşmamak için zaten 3 istekle sınırlıydı, artık
    // aynı sınır (varsayılan eşzamanlılık: 3) merkezi kuyruk tarafından da
    // garanti ediliyor ve düşük öncelikli arka plan istekleriyle yarışmıyor.
    const pShowsData = iste(getWatchedShows, 'CRITICAL').catch((e) => { console.error('getWatchedShows failed', e.message); return null; });
    // 📅 T6.2b — TAKVİM ARTIK BİZDEN. Tek istek HEM diziyi HEM filmi
    // getiriyor; tier 2'deki ikinci Trakt takvim çağrısı bu yüzden kalktı.
    // `requestQueue`ya girmiyor: o kuyruk Trakt'ın oran sınırını korumak
    // için var, bu istek Trakt'a gitmiyor.
    const pTakvim = fetchTakvim(365);

    // ARKA PLAN (İKİNCİL) İSTEKLER - Aşağıda ayrı ele alınacak

    const [showsData, takvim] = await Promise.all([pShowsData, pTakvim]);

    // 🔴 `null` = ALAMADIM (önbellek korunur) · boş dizi = gerçekten yok.
    // Ayrım `fetchTakvim`de kuruluyor; burada sadece açılıyor.
    const calShows = takvim ? takvim.diziler : null;
    const calMovies = takvim ? takvim.filmler : null;

    if (!guncel()) return;
    // İkisi de null ise (her biri kendi .catch'iyle null'a düştüyse) kritik
    // Tier-1 isteklerinin TAMAMI başarısız demektir — ağ/sunucu sorunu. Kısmi
    // başarı (en az biri döndüyse) hata bayrağını temizler: elimizdeki veri
    // güvenilir sayılır, eski (stale ama geçerli) önbellek de aynı şekilde
    // güvenilir kabul edilir (bkz. aşağıdaki `if (x !== null) setX(x)` —
    // başarısız olan dilimler önbellekteki son bilinen değerini KORUR, asla
    // boşla ezilmez).
    setHasSyncError(showsData === null && calShows === null);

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

    const watchlistShows = useLibraryStore.getState().watchlistShows;
    watchlistShows.forEach((item: any) => {
      const traktId = item.show.ids.trakt;
      if (!oldProgressMap.has(traktId)) {
        showIds.add(traktId);
      }
    });

    console.log(`Delta Sync: Toplam ${(showsData?.length || 0) + watchlistShows.length} diziden sadece ${showIds.size} tanesinin ilerlemesi yeniden çekilecek.`);

    if (showsData !== null) setWatchedShows(showsData);
    if (calShows !== null) setCalendarShows(calShows);

    // UI KİLİDİNİ AÇ! Ana sayfa için gerekenler geldi.
    setIsLoading(false);

    if (calMovies !== null) setCalendarMovies(calMovies);
    setIsMoviesLoading(false);

    // TIER 3: ARKA PLAN İSTEKLERİ (Ağır Yük - Geçmiş, Puanlar vb.)
    // ESKİ DAVRANIŞ: bu 7 istek `Promise.all` ile HİÇBİR eşzamanlılık sınırı
    // olmadan aynı anda ateşleniyordu — tier1'in "sadece 3 istek" disiplinini
    // görmezden gelip Trakt'ı 429'a zorlayan asıl gizli darboğazlardan biri
    // buydu. Artık LOW öncelikle requestQueue'ya alınıp merkezi eşzamanlılık
    // sınırına (3) tabi oluyorlar; ayrıca TIER1/TIER2'nin CRITICAL/NORMAL
    // istekleriyle aynı kuyrukta yarıştıklarında öncelik her zaman onlarda kalır.
    setTimeout(() => {
      if (!guncel()) return;
      iste(getWatchedMovies, 'LOW').catch((e) => { console.error('getWatchedMovies failed', e.message); return null; }).then((moviesData) => {
        if (!guncel()) return;
        if (moviesData !== null) setWatchedMovies(moviesData);

        const multiSetDataInitial: [string, string][] = [];
        const setIfValidInitial = (key: string, data: any, prevData: any) => {
          const finalData = data !== null ? data : prevData;
          multiSetDataInitial.push([key, JSON.stringify(finalData)]);
        };

        setIfValidInitial(CACHE_KEYS.watchedShows, showsData, useLibraryStore.getState().watchedShows);
        setIfValidInitial(CACHE_KEYS.watchedMovies, moviesData, useLibraryStore.getState().watchedMovies);
        setIfValidInitial(CACHE_KEYS.calendarShows, calShows, useLibraryStore.getState().calendarShows);
        setIfValidInitial(CACHE_KEYS.calendarMovies, calMovies, useLibraryStore.getState().calendarMovies);
        void safeStorageMultiSet(multiSetDataInitial);
      });
    }, 500);

    // TIER 4: ilerleme + takvim sezonları + TTL damgası (`traktIlerlemeTazele`). Kilit bu iş bitince açılır
    // (v1.0.2'deki `backgroundWork.finally(releaseFetchLock)`); 7ee5c59'da dosya bölünürken çağrı düşmüş,
    // kilit yalnız 5 dk zaman aşımıyla açılıyordu (M725). Oturum değiştiyse kilidi çıkış temizliği
    // (`resetFetchState`) zaten açtı; zaman aşımından sonra yeni tur başladıysa kilit numarası tutmaz:
    // eski turun bitişi yeni turun kilidine dokunmaz.
    void traktIlerlemeTazele({
      showIds, oldProgressMap, oldWatchedShowsMap, oldSeasonsMap, calShows, showsData,
      wlistShows: watchlistShows, lastFetchTimeRef, guncel,
    }).catch((error) => {
      if (guncel()) logError('traktIlerlemeTazele', error);
    }).finally(() => {
      if (guncel()) kilidiBirak(kilit);
    });
  } catch (error) {
    if (!guncel()) return;
    console.log('Trakt veri çekme hatası:', error);
    logError('fetchFreshData', error);
    setIsLoading(false);
    setIsMoviesLoading(false);
    setHasSyncError(true);
    kilidiBirak(kilit);
  }
}
