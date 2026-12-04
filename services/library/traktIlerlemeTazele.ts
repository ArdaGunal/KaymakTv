import { useLibraryStore } from '../../store/useLibraryStore';
import { syncLibrary } from '../api/library';
import { getShowProgress, getShowSeasons, getUpNextProgress } from '../traktApi';
import {
  CACHE_KEYS,
  safeStorageSet,
  setShowProgressMap,
  setCalendarSeasonsMap,
  writeChunkedRecord,
} from './utils';
import { CACHE_TTL } from '../../utils/cacheTTL';
import { logError } from '../../utils/errorLog';
import { requestQueue } from '../api/requestQueue';
import { setMemoryGauge } from '../../utils/metrics';

type IlerlemeTuru = {
  showIds: Set<number>;
  oldProgressMap: Map<number, any>;
  oldWatchedShowsMap: Map<number, string>;
  oldSeasonsMap: Record<string, any>;
  calShows: unknown[] | null;
  showsData: unknown[] | null;
  wlistShows: unknown[] | null;
  lastFetchTimeRef: { current: number };
  guncel: () => boolean;
};

export async function traktIlerlemeTazele({ showIds, oldProgressMap, oldWatchedShowsMap, oldSeasonsMap, calShows, showsData, wlistShows, lastFetchTimeRef, guncel }: IlerlemeTuru) {
  const uniqueIds = Array.from(showIds);
  const CHUNK_SIZE = 6;

  // ── FAZ 0: TOPLU TOHUMLAMA (bulk seed) ─────────────────────────────
  // ESKİ DAVRANIŞ: ilerlemesi eksik/bayat HER dizi için tek tek
  // `/shows/:id/progress/watched` çekiliyordu. İlk girişte (önbellek boş)
  // bu, yüzlerce LOW öncelikli isteğe dönüşüp 2-3 DAKİKA sürüyordu; o
  // süre boyunca progress'i henüz gelmemiş her dizi "hesaplanıyor"
  // kartıyla Aktif İzlenenler'e düşüyor, verisi gelince gerçek kovasına
  // (Ara Verilenler / Güncel / ...) taşınıyordu — kullanıcının gördüğü
  // "diziler bir listeden diğerine akıyor" kargaşasının kök nedeni buydu.
  // ÇÖZÜM: eksik sayısı eşiği aşıyorsa önce Trakt'ın TOPLU özet uç
  // noktasından (`/sync/progress/up_next_nitro?intent=all`, ~100 dizi/istek)
  // tüm özetler tek seferde alınıp haritaya yazılır → kategoriler birkaç
  // saniyede doğru oturur. Sezon/bölüm kırılımı (`seasons`) özet yanıtında
  // OLMADIĞI için, bölüm bazlı ekranların ihtiyacı olan tam çekim aşağıdaki
  // döngüde arka planda DEVAM eder; ama artık kullanıcı bunu hissetmez.
  // Toplu istek başarısız olursa (ağ/CORS/uç nokta) eski yol aynen çalışır.
  const BULK_SEED_MIN_IDS = 10;
  let remainingIds = uniqueIds;
  if (uniqueIds.length >= BULK_SEED_MIN_IDS) {
    try {
      const seeded: Record<string, any> = {};
      const currentMap = useLibraryStore.getState().showProgressMap;

      // ══════════════════════════════════════════════════════════════
      // 🔄 T6.1 — TOHUMU BİZDEN AL (2026-09-13)
      // ══════════════════════════════════════════════════════════════
      // 🔬 §D14'ÜN KÖKÜ TAM OLARAK BURASI. Trakt'ın toplu ucu
      // (`getUpNextProgress`) dizi ÖZETİ veriyor ama SEZON KIRILIMI
      // VERMİYOR — bu yüzden aşağıdaki filtre "sezonu yok" diyen her
      // diziyi tam çekim kuyruğuna atıyor ve kuyruk dizi başına BİR
      // Trakt isteği açıyordu. Kullanıcının raporunda ölçülen desen:
      // 57 × `/shows/:id/progress/watched`, ortalama 282 ms,
      // toplam 16,1 sn.
      //
      // ✅ Bizim `/library/sync` ucumuz ilerlemeyi SEZONLARIYLA ve TEK
      // İSTEKTE veriyor. Tohum buradan gelince filtre hiçbir diziyi
      // kuyrukta bırakmıyor — 57 istek 1'e iniyor.
      //
      // 🔴 KAPI YOK — CEVABI VERİNİN KENDİSİ VERİR (M372).
      // İlk sürüm bunu `kaymak_trakt_import_onay_v1` bayrağına bağlamıştı.
      // Kırılgandı ve daha kötüsü GÖZLEMLENEMEZDİ: bayrağın cihazda ne
      // olduğu uzaktan okunamıyor, `console.log` kurulu APK'da
      // görünmüyor — yani "tohum çalıştı mı?" sorusunun CEVAPLANACAK bir
      // yolu yoktu. Üç tur boyunca ayırt edilemedi.
      //
      // ✅ Şimdi her zaman soruyoruz ve YANITA bakıyoruz: anlamlı sayıda
      // dizi geldiyse tohum bizden, gelmediyse Trakt'ın toplu özetine
      // düşülür. Kendi kendini doğruluyor (tablolar boşsa zaten geri
      // düşer) ve `wrangler tail`de GÖRÜNÜYOR. Maliyet aynı: atılmayan
      // `getUpNextProgress` de tek istekti.
      //
      // ⚠️ Takvim · özel listeler · istatistik HÂLÂ Trakt'tan — onların
      // Kaymak karşılığı yok (T6.2'nin işi). Bu yüzden burası okuma
      // yolunun TAMAMINI değil, YALNIZCA ilerleme tohumunu çeviriyor.
      const sezonluTohum = new Set<number>();
      let bizdenAlindi = false;
      {
        try {
          const yanit = await syncLibrary();
        if (!guncel()) return;
          for (const d of yanit?.diziler ?? []) {
            const id = d?.traktId;
            if (!id || !d?.ilerleme) continue;
            const sezonSayisi = (d.ilerleme as any)?.seasons?.length ?? 0;

            // 🔴 BOŞ İLERLEME MAĞAZAYI EZMESİN — `kaymakIlerlemeTazele`
            // ile AYNI guard. Aynada sezon/bölüm kırılımı olmayan
            // diziler var (ölçüldü: 541 dizinin 18i). Elimizde DOLU bir
            // kayıt varken boş bir kayıtla değiştirmek kullanıcının tüm
            // tiklerini ekrandan silerdi. Böyle dizide özet alanları
            // tazelenir, sezon kırılımı KORUNUR — ve dizi tam çekim
            // kuyruğunda KALIR (`sezonluTohum`a eklenmiyor).
            const existing = currentMap[id];
            if (sezonSayisi === 0 && existing?.seasons?.length) {
              seeded[id] = { ...existing, ...(d.ilerleme as any), seasons: existing.seasons };
              continue;
            }

            seeded[id] = d.ilerleme;
            if (sezonSayisi > 0) sezonluTohum.add(id);
          }
          // 🔑 ÖLÇÜT: SEZONLU tohumun KAPSAMI. "Kaç dizi döndü" yetmez,
          // "kaçında sezon kırılımı var" gerekir.
          //
          // 🔴 NEDEN YARISI: tohumumuz çoğunlukla sezonsuz gelirse Trakt'ın
          // toplu özetini atlamak, kalan her diziyi tam çekim kuyruğuna
          // yollardı — yani §D14'ün 57 isteğini AZALTMAK yerine
          // ÇOĞALTIRDIK. Kapsam yarıyı bulmuyorsa Trakt özetine düşmek
          // hem daha hızlı hem daha güvenli.
          bizdenAlindi = sezonluTohum.size >= Math.max(1, Math.floor(uniqueIds.length / 2));
          console.log(`[T6.1] Tohum BİZDEN: ${Object.keys(seeded).length} dizi, ${sezonluTohum.size}/${uniqueIds.length} sezonlu, kullanildi=${bizdenAlindi}`);
        } catch (e) {
          // Fail-soft: bizim uç düşerse Trakt yolu aynen çalışır.
          // Sessiz değil — M366/M370'in dersi.
          console.warn('[T6.1] Kaymak tohumu alınamadı, Trakt toplu özetine düşülüyor:', e);
        }
      }

      if (!bizdenAlindi) {
        const bulk = await requestQueue.enqueue(() => getUpNextProgress(), 'NORMAL');
        if (!guncel()) return;
        for (const item of bulk as any[]) {
          const id = item?.show?.ids?.trakt;
          if (!id || !item?.progress) continue;
          const existing = currentMap[id];
          // Mevcut TAM kaydın sezon kırılımı korunur, özet alanları
          // (aired/completed/next_episode/last_watched_at) tazelenir.
          seeded[id] = existing ? { ...existing, ...item.progress } : item.progress;
        }
      }
      if (Object.keys(seeded).length > 0) {
        setShowProgressMap((prev: any) => ({ ...prev, ...seeded }));
        // Kalıcılık: kullanıcı uygulamayı hemen kapatsa bile özetler
        // diskte — bir sonraki açılış spinner'sız başlar.
        writeChunkedRecord(
          CACHE_KEYS.showProgressMap,
          useLibraryStore.getState().showProgressMap,
          { silent: true }
        ).catch(() => {});
      }

      // Özet yeterli olan dizileri tam çekim kuyruğundan düş: yalnızca
      // sezon kırılımı hiç olmayanlar (ilk giriş / yeni dizi) veya son
      // izlemesi değişenler (kırılımı bayat) kuyrukta kalır. "Hâlâ
      // yayında + tamamlanmış görünüyor" tedbir çekimleri (looksComplete)
      // artık gereksiz — taze next_episode bilgisini toplu özet verdi.
      const newWatchedAtMap = new Map<number, string>();
      showsData?.forEach((item: any) => {
        const id = item?.show?.ids?.trakt;
        if (id) newWatchedAtMap.set(id, item.last_watched_at);
      });
      remainingIds = uniqueIds.filter((id) => {
        // 🔄 T6.1: bizden SEZONLU tohumlanan dizinin tam çekime
        // ihtiyacı YOK — kırılım zaten elimizde. §D14'ün 57 isteğini
        // sıfıra indiren satır bu.
        if (sezonluTohum.has(id as number)) return false;
        const cached = oldProgressMap.get(id as number);
        const hadSeasons = !!cached?.seasons;
        const watchedAtUnchanged = oldWatchedShowsMap.get(id) === newWatchedAtMap.get(id as number);
        return !(hadSeasons && watchedAtUnchanged);
      });
      // En yakın zamanda izlenen en önce: kullanıcının asıl etkileşime
      // gireceği dizilerin sezon kırılımı ilk saniyelerde hazır olsun.
      const watchedTime = (id: unknown) => {
        const at = newWatchedAtMap.get(id as number);
        const t = at ? new Date(at).getTime() : 0;
        return Number.isFinite(t) ? t : 0;
      };
      remainingIds = [...remainingIds].sort((a, b) => watchedTime(b) - watchedTime(a));
      console.log(`Bulk seed: ${Object.keys(seeded).length} dizi özeti tek turda yüklendi; ${remainingIds.length}/${uniqueIds.length} dizi tam (sezonlu) çekim kuyruğunda kaldı.`);
    } catch (e) {
      console.log('Up Next toplu özet alınamadı, tek tek çekime devam ediliyor:', e);
      logError('fetchers.upNextBulkSeed', e);
    }
  }
  // Diske her yayında değil, birkaç yayında bir yaz (büyük haritayı
  // sürekli serileştirmemek için).
  const PERSIST_EVERY_PUBLISHES = 4;
  // ESKİ DAVRANIŞ: her ağ chunk'ı (6 dizi) bittiği ANDA store'a yazılıyordu.
  // Büyük kütüphanelerde (ör. 300 dizi → 50 chunk) bu, art arda 50 kez
  // "store güncellendi → kategorizasyon baştan hesaplandı → SectionList
  // yeniden çizildi" dalgasına yol açıp senkron sırasında arayüzü
  // kilitliyordu. ÇÖZÜM: sonuçlar bir tampona (`pendingResults`) birikir,
  // store'a yalnızca ~400ms'de bir (ya da son chunk'ta) TEK seferde
  // yayınlanır. Ağ isteklerinin hızı/sırası DEĞİŞMEDİ — yalnızca kaç kez
  // render tetiklendiği azaldı.
  const PUBLISH_INTERVAL_MS = 400;
  let pendingResults: Record<string, any> = {};
  let lastPublishAt = Date.now();
  let publishCount = 0;

  const flushPending = () => {
    if (!guncel()) return;
    if (Object.keys(pendingResults).length === 0) return;
    setShowProgressMap((prev: any) => ({ ...prev, ...pendingResults }));
    pendingResults = {};
    lastPublishAt = Date.now();

    // KADEMELİ KALICILIK: senkron yarıda kesilirse (kullanıcı uygulamayı
    // kapatırsa) o ana kadarki ilerleme diskte kalır; sonraki açılış delta
    // sayesinde yalnızca eksikleri çeker. Eskiden hiçbir şey kaydedilmediği
    // için her açılış sıfırdan başlıyordu — "hiç bitmeyen senkron" döngüsü.
    publishCount++;
    if (publishCount % PERSIST_EVERY_PUBLISHES === 0) {
      // silent:true — bu arka plan checkpoint'i her birkaç yayında bir
      // tetiklenir; hata durumunda kullanıcıya art arda "Depolama Dolu"
      // uyarısı spam'lenmesin diye sessizce loglanır.
      writeChunkedRecord(
        CACHE_KEYS.showProgressMap,
        useLibraryStore.getState().showProgressMap,
        { silent: true }
      ).catch(() => {});
    }
  };

  for (let i = 0; i < remainingIds.length; i += CHUNK_SIZE) {
    if (!guncel()) return;
    const chunk = remainingIds.slice(i, i + CHUNK_SIZE);
    await Promise.all(chunk.map(async (id) => {
      try {
        pendingResults[id as number] = await requestQueue.enqueue(() => getShowProgress(id as number), 'LOW');
      } catch(e) {
        console.log('Progress çekilemedi: ', id);
      }
    }));

    const isLastChunk = i + CHUNK_SIZE >= remainingIds.length;
    if (isLastChunk || Date.now() - lastPublishAt >= PUBLISH_INTERVAL_MS) {
      flushPending();
    }

    if (!isLastChunk) {
      await new Promise(resolve => setTimeout(resolve, 150));
    }
  }
  // Güvence: döngü zaten son chunk'ta flush ediyor ama olası bir kalıntı
  // (örn. hatalı `isLastChunk` hesaplamasına karşı) için ek çağrı zararsız
  // (fonksiyon boş tamponda hiçbir şey yapmıyor).
  flushPending();

  // Son birleşim: eski harita + store'daki güncel hali (senkron sırasında
  // kullanıcının yaptığı işaretlemeler dahil). oldProgressMap artık bir Map
  // olduğu için object spread öncesi düz obje haline çevrilir.
  if (!guncel()) return;
  const mergedProgress = { ...Object.fromEntries(oldProgressMap), ...useLibraryStore.getState().showProgressMap };
  setShowProgressMap(mergedProgress);
  // Faz 7 — bellek/depolama ayak izi gözlemlenebilirliği: tam senkron
  // başına bir kez (chunk başına değil) kaydedilir, gereksiz gauge churn'ü
  // önlenir.
  setMemoryGauge('showProgressMap.entries', Object.keys(mergedProgress).length);

  const updatedTime = Date.now();
  lastFetchTimeRef.current = updatedTime;

  // showProgressMap artık 100'lük parçalara bölünerek ayrı anahtarlara
  // yazılıyor (Android SQLite CursorWindow limiti koruması) — lastFetchTime
  // küçük olduğu için ayrı, düz bir anahtar olarak kalıyor.
  writeChunkedRecord(CACHE_KEYS.showProgressMap, mergedProgress, { silent: true }).catch((err) => {
    console.error('AsyncStorage progress save error:', err);
  });
  void safeStorageSet(CACHE_KEYS.lastFetchTime, JSON.stringify(updatedTime));

  {
    try {
      const calShowIds = new Set<number>();
      if (calShows) {
        calShows.forEach((item: any) => {
          const id = item.show?.ids?.trakt;
          if (id) calShowIds.add(id);
        });
      }

      if (showsData) {
        showsData.forEach((item: any) => {
          const id = item.show?.ids?.trakt;
          const status = item.show?.status;
          if (id && status !== 'ended' && status !== 'canceled') {
            calShowIds.add(id);
          }
        });
      }

      if (wlistShows) {
        wlistShows.forEach((item: any) => {
          const id = item.show?.ids?.trakt;
          const status = item.show?.status;
          if (id && status !== 'ended' && status !== 'canceled') {
            calShowIds.add(id);
          }
        });
      }

      const calUniqueIds = Array.from(calShowIds);
      let updatedSeasonsMap = { ...oldSeasonsMap };
      let fetchedAny = false;

      const nowMillis = Date.now();

      // Progress döngüsündeki aynı toplulaştırma tekniği: store'a her ağ
      // chunk'ında değil, ~400ms'de bir (veya son chunk'ta) tek seferde
      // yayınlanır — aksi halde bu döngü de progress döngüsüyle aynı anda
      // koşarken kendi render dalgasını üstüne bindirirdi.
      const SEASONS_PUBLISH_INTERVAL_MS = 400;
      let pendingSeasonsEntries: Record<string, any> = {};
      let lastSeasonsPublishAt = Date.now();
      let seasonsPublishCount = 0;

      const flushPendingSeasons = () => {
        if (!guncel()) return;
        if (Object.keys(pendingSeasonsEntries).length === 0) return;
        setCalendarSeasonsMap((prev: any) => ({ ...prev, ...pendingSeasonsEntries }));
        pendingSeasonsEntries = {};
        lastSeasonsPublishAt = Date.now();

        // KADEMELİ KALICILIK: "Yaklaşanlar", 33 günlük takvimin ötesindeki
        // bölümleri BU haritadan görür. Eskiden harita yalnızca tüm döngü
        // bitince yazıldığından, senkronu hiç tamamlanamayan cihazlarda 33
        // günden ötesi asla görünmüyordu — "bende 100 gün sonrası var, onda
        // yok" farkının sebebi buydu.
        seasonsPublishCount++;
        if (seasonsPublishCount % 3 === 0) {
          void safeStorageSet(CACHE_KEYS.calendarSeasonsMap, JSON.stringify(updatedSeasonsMap));
        }
      };

      for (let i = 0; i < calUniqueIds.length; i += CHUNK_SIZE) {
        if (!guncel()) return;
        const chunk = calUniqueIds.slice(i, i + CHUNK_SIZE);
        await Promise.all(chunk.map(async (id) => {
          const cachedData = updatedSeasonsMap[id];
          if (!cachedData || !cachedData.fetchedAt || (nowMillis - cachedData.fetchedAt > CACHE_TTL.CALENDAR_SEASONS)) {
            try {
              const seasons = await requestQueue.enqueue(() => getShowSeasons(id), 'LOW');

              // VERİ BUDAMA (Data Pruning): Sadece gelecekte olan bölümleri ve minimum veriyi tut.
              // AsyncStorage (SQLite) boyut limitini (CursorWindow size limit) aşmamak için kritik.
              const minimalSeasons = seasons.map((s: any) => ({
                number: s.number,
                episodes: s.episodes?.filter((ep: any) => {
                  if (!ep.first_aired) return false;
                  const airedTime = new Date(ep.first_aired).getTime();
                  return airedTime > nowMillis;
                }).map((ep: any) => ({
                  season: ep.season,
                  number: ep.number,
                  title: ep.title,
                  first_aired: ep.first_aired
                })) || []
              })).filter((s: any) => s.episodes.length > 0);

              const entry = {
                fetchedAt: nowMillis,
                data: minimalSeasons
              };
              updatedSeasonsMap[id] = entry;
              pendingSeasonsEntries[id] = entry;
              fetchedAny = true;
            } catch(e) {
              console.log('Seasons çekilemedi: ', id);
            }
          }
        }));

        const isLastSeasonsChunk = i + CHUNK_SIZE >= calUniqueIds.length;
        if (isLastSeasonsChunk || Date.now() - lastSeasonsPublishAt >= SEASONS_PUBLISH_INTERVAL_MS) {
          flushPendingSeasons();
        }

        if (!isLastSeasonsChunk) {
          await new Promise(resolve => setTimeout(resolve, 150));
        }
      }
      flushPendingSeasons();

      if (!guncel()) return;
      setCalendarSeasonsMap((prev: any) => ({ ...prev, ...updatedSeasonsMap }));

      if (fetchedAny) {
        safeStorageSet(CACHE_KEYS.calendarSeasonsMap, JSON.stringify(updatedSeasonsMap));
      }
    } catch (e) {
      console.log('Calendar seasons background fetch error', e);
    }
  }
}
