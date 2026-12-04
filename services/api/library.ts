import axios from 'axios';
import { akisGorunurlugunuYenile } from '../../features/feed/services/feedApi';
import { oturumKusagi } from '../auth/sessionEpoch';
// 🔴 `expo-secure-store` DEĞİL, PLATFORM FARKINDA SARMALAYICI (2026-09-10).
// Web'de yerel bir anahtarlık yok; ham SecureStore orada FIRLATIYOR. Bu dosya
// havuzdaki 13 token okuyucudan (`social.ts`, `traktClient.ts`, `feedPublish.ts`
// …) sapan İKİ dosyadan biriydi ve sapma sessizdi: aşağıdaki
// `kaymakKullanicisiMi` her web isteğinde `catch`'e düşüp `false` dönüyordu —
// yani Google-only kullanıcının TÜM kütüphane yazmaları Trakt'a yönleniyor ve
// 401 alıyordu. Web'e Faz T kodu hiç dağıtılmadığı için turlarca görünmedi.
import * as SecureStore from '../../utils/secureStorage';
import { geciciseBirKezDaha } from '../../utils/geciciseTekrarla';

import { isKaymakSessionToken } from './traktClient';
import type { DiziYayinBilgisi } from '../../utils/diziYayinDurumu';
import type { KutuphaneIlerlemesi, KutuphaneYaniti } from './libraryTypes';
export type { KutuphaneIlerlemesi, KutuphaneYaniti } from './libraryTypes';

// HIZ-02 (M574): Worker'ın en kötü süresinden büyük (kimlik okuması 8 sn + RPC 12 sn). 15 sn'de vazgeçen istemci,
// Worker hâlâ çalışırken ikinci isteği yolluyordu. Takılmada Worker çoğunlukla 2–7 sn'de döner.
const KUTUPHANE_SINIRI_MS = 22_000;

/**
 * KÜTÜPHANE API'si — Worker'ın `/library/*` uçlarının istemci tarafı.
 * Faz T · T1. Hedef tablolar `supabase/schema/037_user_data.sql`.
 *
 * ==========================================================================
 * 🎯 BU DOSYA BİR ADAPTÖRÜN YARISIDIR
 * ==========================================================================
 * Diğer yarısı `services/library/mutations/progress.ts` ve
 * `collections.ts` içinde: oradaki fonksiyonlar kullanıcının token tipine
 * bakıp isteği ya Trakt'a ya BURAYA yönlendiriyor.
 *
 * 🔴 ADAPTÖRÜN KAPSAMI — buradan oku, tahmin etme (2026-09-07):
 *   ✅ `progress.ts` — izleme yazmaları
 *   ✅ `collections.ts` — izleme listesi · favori · gizleme · geçmiş silme
 *      (dizi dalı `unwatchShow` → `delete_watched_subtree`, migration 038)
 *   ✅ `fetchers.ts` → `kaymakSync.ts` — OKUMA. `POST /library/sync`:
 *      · izleme + ilerleme (katalogdan hesaplanıyor; 039'un `first_aired`'ı
 *        olmadan `aired` yanlış olurdu)
 *      · **puanlar · izleme listesi · favoriler · gizlenenler** (2026-09-08)
 *   ❌ ÖZEL LİSTELER — Worker'da liste ailesi, DB'de `user_lists` YOK.
 *      Kapsam sürünmesini önlemek için ertelendi (`BACKLOG` §D8);
 *      UI'da gizli (`useKaymakYetenekleri`), serviste `listeKapisi` fırlatır
 *   ❌ `state` (bırakıldı) — istemcide ne yazılıyor ne okunuyor; "Bırak"
 *      eylemi `hidden`'a bağlı (`useTrackingStore`'un kendi notu)
 *
 * ⚠️ HÂLÂ TRAKT'TAN OKUNAN: takvim ("Yaklaşanlar") ve kullanıcı
 * istatistikleri. Kaymak kullanıcısında bunlar BOŞ gelir.
 *
 * 🔴 UI HİÇBİR ŞEYİN DEĞİŞTİĞİNİ BİLMEZ (kullanıcı kararı, 2026-09-07).
 * Bileşenler hâlâ `markEpisodeAsWatched(showId, season, episode)` çağırıyor;
 * yönlendirme adaptörün içinde, çağrı yerlerinde DEĞİL.
 *
 * ==========================================================================
 * 🔑 NEDEN TRAKT KİMLİKLERİ GÖNDERİYORUZ, `kaymak_id` DEĞİL
 * ==========================================================================
 * İstemcinin elinde `kaymak_id` YOK — yıllardır Trakt id'leriyle çalışıyor.
 * Çeviriyi Worker yapıyor (`lib/catalog.js` → `resolveTraktLocator`):
 * `trakt:show <id>` → dizi, sonra `parent_id`+`season_number` → sezon,
 * sonra `parent_id`+`episode_number` → bölüm.
 *
 * ⚡ Bir sezonun 20 bölümü de sorulsa Worker tarafında **3 istek** eder;
 * bölüm başına sorgu, plan §6.2'nin (Y28) yasakladığı desendir. Bu yüzden
 * `markEpisodesWatched` bir DİZİ alıyor — döngü içinde tek tek çağırma.
 */

const KAYMAK_WORKER_URL = process.env.EXPO_PUBLIC_KAYMAK_WORKER_URL || '';

/** Worker'ın `AILELER` haritasıyla AYNI olmak zorunda. */
export type LibraryAilesi =
  | 'watched'
  | 'rating'
  | 'watchlist'
  | 'favorite'
  | 'hidden'
  | 'state';

/** Trakt konumu — Worker bunu `kaymak_id`'ye çevirir. */
export type TraktKonumu =
  | { movieId: number }
  | { showId: number }
  | { showId: number; season: number }
  | { showId: number; season: number; episode: number }
  | { showId: number; season: number; episodes: number[] }
  /** `"*"` = sezonun TÜM bölümleri — listeyi katalog biliyor. */
  | { showId: number; season: number; episodes: "*" };

export type LibraryYanit = {
  success: boolean;
  /** `'katalogda_yok'` → kapsam boşluğu, kullanıcı hatası DEĞİL. */
  code?: string;
  message?: string;
  yazilan?: number;
  /** Alt ağaç silmede kaç satır gitti (bkz. `unwatchShow`). */
  silinen?: number;
  /** Kısmen çözülemeyen konum (ör. sezonun bir bölümü katalogda yok). */
  eksik?: string;
  /** `sonuncu: true` silmede sunucunun bulup sildiği izlemenin damgası (yoksa `null`). */
  watchedAt?: string | null;
};

/**
 * 🔴 BU KULLANICI BİZİM SİSTEMİMİZE Mİ YAZMALI?
 *
 * Ayrım token tipinde: Google-only kullanıcının `accessToken`'ı Trakt
 * token'ı DEĞİL, `kaymak_session_v1.` önekli bir Worker oturum token'ıdır
 * (bkz. `traktClient.ts` → `isKaymakSessionToken`, plan §5.8).
 *
 * ⚠️ Trakt'lı kullanıcı bugün HÂLÂ Trakt'a yazıyor — T5 (içe aktarım) ve
 * T6 (geri yazma kararı) bitene kadar bu bilinçli. Yani bu fonksiyon
 * "Faz T yolunu kullan mı?" sorusunun cevabıdır, "giriş yapmış mı?" değil.
 */
export const kaymakKullanicisiMi = async (): Promise<boolean> => {
  try {
    const token = await SecureStore.getItemAsync('traktAccessToken');
    return isKaymakSessionToken(token);
  } catch {
    // SecureStore okunamıyorsa GÜVENLİ TARAF Trakt yoludur: bilinmeyen bir
    // durumda kullanıcının verisini bizim sisteme yazmak, iki yerde yarım
    // geçmiş bırakırdı.
    return false;
  }
};

const istek = async (
  aile: LibraryAilesi,
  govde: Record<string, unknown>,
): Promise<LibraryYanit> => {
  if (!KAYMAK_WORKER_URL) throw new Error('EXPO_PUBLIC_KAYMAK_WORKER_URL tanımlı değil.');

  // 🔴 `user_id` GÖNDERİLMİYOR — Worker onu TOKEN'DAN çözüyor (plan §5.3).
  // Buraya bir `userId` alanı eklemek klasik mass-assignment açığı olurdu.
  const epoch = oturumKusagi();
  const token = await SecureStore.getItemAsync('traktAccessToken');
  if (!token || epoch !== oturumKusagi()) throw new Error('Oturum bulunamadı.');

  try {
    const res = await axios.post(
      `${KAYMAK_WORKER_URL}/library/${aile}`,
      { ...govde, traktAccessToken: token },
      { headers: { 'Content-Type': 'application/json' }, timeout: 15000 },
    );
    if (res.data?.success !== true) throw new Error('Kütüphane yazımı doğrulanamadı.');
    if (epoch === oturumKusagi() && (aile === 'rating' || aile === 'watched' && govde.op === 'sil')) {
      akisGorunurlugunuYenile();
    }
    return res.data as LibraryYanit;
  } catch (error: any) {
    // Worker hata durumlarında da JSON gövde döner; axios 4xx/5xx'i
    // exception'a çeviriyor ama gövde `error.response.data`'da duruyor
    // (googleAuth.ts ile aynı desen).
    const govdeHata = error?.response?.data;
    if (govdeHata) {
      // ⚠️ `katalogda_yok` (409) ÇAĞIRANA AYNEN GEÇİYOR, yutulmuyor.
      // Bu kullanıcı hatası değil KAPSAM boşluğu (plan §6.5): arşivimizde
      // olmayan bir yapım. T5'in eksikler kuyruğu buraya bağlanacak.
      const e: any = new Error(govdeHata.message || 'Kütüphane isteği başarısız.');
      e.libraryCode = govdeHata.code;
      e.libraryEksik = govdeHata.eksik;
      e.status = error?.response?.status;
      throw e;
    }
    throw error;
  }
};

// ── İzleme ────────────────────────────────────────────────────────────────

/** Tek bölüm. `watchedAt` verilmezse sunucu şimdiyi kullanır. */
export const markEpisodeWatched = (
  showId: number, season: number, episode: number, watchedAt?: string,
) => istek('watched', { op: 'ekle', trakt: { showId, season, episode }, watchedAt, niyet: 'tekil' });

/**
 * Aynı sezondan ÇOK bölüm — TEK istek.
 * ⚡ Döngü içinde `markEpisodeWatched` çağırmak yerine bunu kullan.
 */
export const markEpisodesWatched = (
  showId: number, season: number, episodes: number[], watchedAt?: string,
) => istek('watched', { op: 'ekle', trakt: { showId, season, episodes }, watchedAt, niyet: 'toplu_temsilci' });

export const unwatchByEvent = (olayId: string) =>
  istek('watched', { op: 'sil', olayId });

export const unwatchSeason = (showId: number, season: number) =>
  istek('watched', { op: 'sil', trakt: { showId, season, episodes: '*' }, tumu: true });

/**
 * İzleme kaydını kaldırır.
 *
 * 🔴 `tumu: true` ŞART — Worker `watchedAt` ya da `tumu` istiyor. Aksi hâlde
 * "bu izlemeyi sil" isteği sessizce TÜM geçmişi silerdi. UI'daki "izlemedim"
 * eylemi zaten "hepsini kaldır" demek.
 */
export const unwatchEpisode = (showId: number, season: number, episode: number) =>
  istek('watched', { op: 'sil', trakt: { showId, season, episode }, tumu: true });

export const unwatchMovie = (movieId: number) =>
  istek('watched', { op: 'sil', trakt: { movieId }, tumu: true });

/**
 * 1.0.1 Dal 4 · YALNIZ en son izlemeyi siler (3x → 2x). Damgayı SUNUCU bulur (`sonuncu: true`):
 * yereldeki `last_watched_at` art arda iki geri almada bayat kalırdı. Akıştan yalnız o izlemenin
 * kartı geri çekilir (`061`); yanıtta silinen damga döner.
 */
export const unwatchLastEpisodePlay = (showId: number, season: number, episode: number) =>
  istek('watched', { op: 'sil', trakt: { showId, season, episode }, sonuncu: true });

export const unwatchLastMoviePlay = (movieId: number) =>
  istek('watched', { op: 'sil', trakt: { movieId }, sonuncu: true });

/**
 * "Bu diziyi hiç izlemedim" — TÜM bölümlerinin izleme kaydını siler.
 *
 * 🔴 SUNUCUDA ÖZEL YOL VAR, DÜZ SİLME DEĞİL. `user_watched` satırları BÖLÜM
 * kimliğinde durur; `{ showId }` ise DİZİ kimliğine çözülür. Worker bunu
 * fark edip `delete_watched_subtree`'ye (migration 038) yönlendiriyor —
 * tek istek, tek işlem. Bu ayrım olmadan istek 200 döner ve SIFIR satır
 * silerdi; ilk turda tam olarak bu oluyordu.
 *
 * Yanıtta `silinen` (satır sayısı) gelir. Sıfır bir hata DEĞİLDİR
 * ("zaten izlememiştim") ama çağıran ayırt edebilsin diye taşınıyor.
 */
export const unwatchShow = (showId: number) =>
  istek('watched', { op: 'sil', trakt: { showId }, tumu: true });

// Puan ölçeği 1–10, Trakt'a puan yazılmaz.
export const rateShow = (showId: number, rating: number) =>
  istek('rating', { op: 'ekle', trakt: { showId }, rating, ratedType: 'show', niyet: 'tekil' });

export const rateMovie = (movieId: number, rating: number) =>
  istek('rating', { op: 'ekle', trakt: { movieId }, rating, ratedType: 'movie', niyet: 'tekil' });

export const rateEpisode = (showId: number, season: number, episode: number, rating: number) =>
  istek('rating', { op: 'ekle', trakt: { showId, season, episode }, rating, ratedType: 'episode', niyet: 'yok' });

export const unrateShow = (showId: number) =>
  istek('rating', { op: 'sil', trakt: { showId } });

export const unrateMovie = (movieId: number) =>
  istek('rating', { op: 'sil', trakt: { movieId } });

/** Worker bölümün Trakt kimliğini katalogdan çözer. */
export const rateEpisodeById = (episodeId: number, rating: number) =>
  istek('rating', { op: 'ekle', trakt: { episodeId }, rating, ratedType: 'episode', niyet: 'yok' });

export const unrateEpisodeById = (episodeId: number) =>
  istek('rating', { op: 'sil', trakt: { episodeId } });

// ── Listeler ──────────────────────────────────────────────────────────────

export const addToWatchlist = (konum: TraktKonumu) =>
  istek('watchlist', { op: 'ekle', trakt: konum });

export const removeFromWatchlist = (konum: TraktKonumu) =>
  istek('watchlist', { op: 'sil', trakt: konum });

export const addToFavorites = (konum: TraktKonumu) =>
  istek('favorite', { op: 'ekle', trakt: konum });

export const removeFromFavorites = (konum: TraktKonumu) =>
  istek('favorite', { op: 'sil', trakt: konum });

// ── Okuma ─────────────────────────────────────────────────────────────────

/** Takvim okunamazsa null, başarılı boş listede boş diziler döner. */
export const fetchTakvim = async (
  gun = 33,
): Promise<{ diziler: any[]; filmler: any[] } | null> => {
  if (!KAYMAK_WORKER_URL) return null;
  try {
    const token = await SecureStore.getItemAsync('traktAccessToken');
    // HIZ-01 (M542): takılan ilk bağlantıda boş takvim yerine bir kez daha (salt-okur).
    const res = await geciciseBirKezDaha(() => axios.post(
      `${KAYMAK_WORKER_URL}/library/takvim`,
      { traktAccessToken: token, gun },
      { headers: { 'Content-Type': 'application/json' }, timeout: KUTUPHANE_SINIRI_MS },
    ));
    return {
      diziler: Array.isArray(res.data?.diziler) ? res.data.diziler : [],
      filmler: Array.isArray(res.data?.filmler) ? res.data.filmler : [],
    };
  } catch (error) {
    // Sessiz DEĞİL — M366/M370'in dersi: çökertmemek doğru, "yapıldı"
    // göstermek yanlış. Boş takvim ekranda görünür bir sinyaldir.
    console.warn('[takvim] alınamadı:', (error as any)?.message || error);
    return null;
  }
};

export async function fetchDiziYayinBilgileri(traktIds: number[]): Promise<Array<DiziYayinBilgisi & { traktId: number }>> {
  if (!traktIds.length) return [];
  if (!KAYMAK_WORKER_URL) throw new Error('EXPO_PUBLIC_KAYMAK_WORKER_URL tanımlı değil.');
  const token = await SecureStore.getItemAsync('traktAccessToken');
  if (!token) throw new Error('Oturum bulunamadı.');
  const satirlar: Array<DiziYayinBilgisi & { traktId: number }> = [];
  const parti = 120;
  for (let i = 0; i < traktIds.length; i += parti) {
    const { data } = await axios.post(`${KAYMAK_WORKER_URL}/library/yayin-durumu`, {
      traktAccessToken: token, traktIds: traktIds.slice(i, i + parti),
    }, { timeout: KUTUPHANE_SINIRI_MS });
    if (!data?.success || !Array.isArray(data.diziler)) throw new Error('Yayın durumu okunamadı.');
    satirlar.push(...data.diziler);
  }
  return satirlar;
}

export const syncLibrary = async (yayinDurumu = false): Promise<KutuphaneYaniti> => {
  if (!KAYMAK_WORKER_URL) throw new Error('EXPO_PUBLIC_KAYMAK_WORKER_URL tanımlı değil.');
  const token = await SecureStore.getItemAsync('traktAccessToken');

  // HIZ-01 (M542): canlıda ilk istek 21,5 sn bekleyip 502 alıyordu, ikincisi 1,2 sn. Geçici hatada
  // bir kez daha. Sarı uyarı / Trakt emniyet turu yalnız İKİNCİ deneme de düşerse (çağıran).
  const res = await geciciseBirKezDaha(() => axios.post(
    `${KAYMAK_WORKER_URL}/library/sync`,
    { traktAccessToken: token, ...(yayinDurumu ? { yayinDurumu } : {}) },
    { headers: { 'Content-Type': 'application/json' }, timeout: KUTUPHANE_SINIRI_MS },
  ));
  const d = res.data || {};
  const dizi = (x: any) => (Array.isArray(x) ? x : []);
  return {
    success: d.success === true,
    diziler: dizi(d.diziler),
    filmler: dizi(d.filmler),
    kirpildi: d.kirpildi === true,
    puanDiziler: dizi(d.puanDiziler),
    puanFilmler: dizi(d.puanFilmler),
    puanBolumler: dizi(d.puanBolumler),
    izlemeListesiDiziler: dizi(d.izlemeListesiDiziler),
    izlemeListesiFilmler: dizi(d.izlemeListesiFilmler),
    favoriDiziler: dizi(d.favoriDiziler),
    favoriFilmler: dizi(d.favoriFilmler),
    gizliDiziler: dizi(d.gizliDiziler),
    gizliFilmler: dizi(d.gizliFilmler),
  };
};

/**
 * TEK dizinin gerçek ilerlemesi — Trakt'ın `getShowProgress(showId)`'inin
 * birebir karşılığı, aynı şekli döndürür.
 *
 * 🔴 NEDEN ŞART (M319): işaretleme sonrası iyimser güncelleme YALNIZCA
 * `next_episode`'u ilerletiyor, `seasons[].episodes[].completed`'a
 * DOKUNMUYOR (`progress.ts`). Takip kartı birincisini, dizi detay ekranı
 * ikincisini okuyor — tazeleme olmadan kart ilerliyor ama bölüm
 * "izlenmemiş" görünmeye devam ediyordu. Cihazda görülen tam olarak buydu.
 *
 * ⚠️ `syncLibrary()` ÇAĞIRMA: o TÜM kütüphaneyi getirir. Her işaretlemeden
 * sonra onlarca dizinin bölüm listesini indirmek olurdu.
 *
 * @returns ilerleme, ya da dizi katalogda yoksa `null`.
 */
export const fetchShowProgress = async (
  showId: number,
): Promise<KutuphaneIlerlemesi | null> => {
  if (!KAYMAK_WORKER_URL) throw new Error('EXPO_PUBLIC_KAYMAK_WORKER_URL tanımlı değil.');
  const token = await SecureStore.getItemAsync('traktAccessToken');

  const res = await axios.post(
    `${KAYMAK_WORKER_URL}/library/sync`,
    { traktAccessToken: token, traktShowId: showId },
    { headers: { 'Content-Type': 'application/json' }, timeout: 20000 },
  );
  const dizi = Array.isArray(res.data?.diziler) ? res.data.diziler[0] : null;

  // 🔴 KİMLİĞİ DOĞRULA, KÖRLEMESİNE `[0]` ALMA.
  // Dar kapsam kipi herhangi bir sebeple devreye girmezse (gövde alanı adı
  // değişir, eski bir isolate cevap verir, araya giren bir vekil gövdeyi
  // kırpar) Worker TÜM kütüphaneyi döner ve `diziler[0]` BAŞKA bir dizinin
  // ilerlemesi olur. O da `showProgressMap[showId]` altına yazılırdı:
  // bölüm numaraları tutmaz, hiçbir tik görünmez, HİÇBİR HATA da fırlamaz.
  // Aranan hatanın semptomunu birebir üreten sessiz bir yol.
  if (dizi && dizi.traktId !== showId) {
    throw new Error(
      `library/sync yanlış dizi döndürdü: istenen ${showId}, gelen ${dizi.traktId}. ` +
      `Dar kapsam kipi devrede olmayabilir.`,
    );
  }
  return dizi?.ilerleme ?? null;
};
