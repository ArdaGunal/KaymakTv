import { onOturumKusagiDegisti, oturumDiskIsi } from '../../auth/sessionEpoch';
import { sahipUyusmadi } from '../../auth/oturumOlaylari';
import { kaymakBelgeYuku } from '../../auth/oturumBelgesi';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { getMySupabaseUserId } from '../../../features/feed/services/userBlocks';
import { isKaymakSessionToken, refreshAccessToken } from '../../api/traktClient';
import { yanitiSekillendir } from '../kaymakSekil';
import { CACHE_KEYS, safeStorageSet, persistShowProgressMap } from '../utils';
import { useLibraryStore } from '../../../store/useLibraryStore';
import { useWatchedOutboxStore } from '../../../store/watchedOutboxStore';
import { createWatchedOutbox } from './engine';
import { setWatchedProjection, clearSettledProjection } from './projection';
import { expandWatchedSeason, writeKaymakWatched, writeTraktWatched, readWatchedSnapshot } from './transport';
import { logWarning, logError } from '../../../utils/errorLog';
import type { WatchedDraft } from './types';

let version = 0;
let retryAt = 0;
let starting: { token: string; version: number; promise: Promise<void> } | null = null;
const engine = createWatchedOutbox({
  read: (key) => AsyncStorage.getItem(key),
  write: (key, value) => oturumDiskIsi(() => AsyncStorage.setItem(key, value)),
  expand: expandWatchedSeason, kaymak: writeKaymakWatched,
  trakt: writeTraktWatched,
  refresh: async (s) => {
    if (engine.current() !== s) return;
    const response = await readWatchedSnapshot(s);
    if (engine.current() !== s) return;
    if (!response.success || response.kirpildi) throw new Error('Sunucu okuması tamamlanamadı; günlük korunuyor.');
    const data = yanitiSekillendir(response);
    const store = useLibraryStore.getState();
    store.setShowProgressMap(data.showProgressMap);
    store.setWatchedShows(data.watchedShows);
    store.setWatchedMovies(data.watchedMovies);
    // Bekleyen daha yeni işlerin yaması dahil anlık görüntü diske yazılır.
    persistShowProgressMap(useLibraryStore.getState().showProgressMap);
    void safeStorageSet(CACHE_KEYS.watchedShows, JSON.stringify(useLibraryStore.getState().watchedShows));
    void safeStorageSet(CACHE_KEYS.watchedMovies, JSON.stringify(useLibraryStore.getState().watchedMovies));
  },
  changed: (jobs, hasError, basarisiz) => {
    setWatchedProjection(jobs);
    // Sunucu okuması ve disk checkpoint'i bitene kadar kart nihai caughtUp
    // sayılmaz. Identiteler hesap değişiminde changed([]) ile temizlenir.
    const pendingShowIds = [...new Set(jobs.filter((j) => j.mediaType === 'show').map((j) => j.mediaId))];
    const bekliyor = hasError || Date.now() < retryAt;
    useWatchedOutboxStore.setState({ pendingCount: jobs.length, pendingShowIds, hasError: bekliyor,
      failedIds: basarisiz.map((job) => job.id), failedStatus: basarisiz.at(-1)?.basarisiz, ...(bekliyor ? {} : { durum: undefined }) });
    if (!jobs.length) return;
    const store = useLibraryStore.getState();
    store.setShowProgressMap(store.showProgressMap);
    store.setWatchedShows(store.watchedShows);
    store.setWatchedMovies(store.watchedMovies);
    store.setWatchlistShows(store.watchlistShows);
    store.setWatchlistMovies(store.watchlistMovies);
  },
});

export function stopWatchedOutbox() {
  version++;
  retryAt = 0;
  starting = null;
  setWatchedProjection([], true);
  engine.stop();
  useWatchedOutboxStore.setState({ ready: false, saveError: false });
}
/**
 * `beklenenSahip`: oturumun hesabı (`AuthContext.oturumSahibi`); verilmezse Google belgesinin `sub`'ı.
 * Ç7 Kenar 2: diskteki «ben» kimliği bu kişi değilse kuyruk BAŞLAMAZ (web'de öbür sekme hesap değiştirdi).
 */
export function startWatchedOutbox(token: string, beklenenSahip: string | null = null): Promise<void> {
  if (starting?.token === token && starting.version === version) return starting.promise;
  if (engine.current()?.token === token && useWatchedOutboxStore.getState().ready) {
    resumeWatchedOutbox();
    return Promise.resolve();
  }
  stopWatchedOutbox();
  const expected = version;
  const promise = (async () => {
    // Sabit users.id ağsız diskten okunur; token günlüğe yazılmaz.
    const owner = await getMySupabaseUserId();
    if (expected !== version) return;
    if (!owner) throw new Error('İşaretleme için hesap kimliği çözülemedi.');
    const beklenen = beklenenSahip ?? kaymakBelgeYuku(token)?.sub;
    if (beklenen && beklenen.toLowerCase() !== owner.toLowerCase()) {
      sahipUyusmadi();
      throw new Error('İşaretleme kuyruğu bu oturumun hesabına ait değil; başlatılmadı.');
    }
    await engine.start({ owner, token, trakt: !isKaymakSessionToken(token) });
    if (expected !== version) return;
    useWatchedOutboxStore.setState({ ready: true });
    resumeWatchedOutbox();
  })().finally(() => { if (starting?.promise === promise) starting = null; });
  starting = { token, version: expected, promise };
  return promise;
}
export const queueWatched = async (draft: WatchedDraft) => {
  const expected = version;
  try {
    await starting?.promise;
    if (expected !== version) throw new Error('İşaretleme oturumu değişti.');
    const job = await engine.enqueue(draft);
    if (expected === version) useWatchedOutboxStore.setState({ saveError: false });
    return job;
  } catch (error) {
    if (expected === version) {
      useWatchedOutboxStore.setState({ saveError: true });
      logError('watchedOutbox.save', new Error('Yerel işaretleme ACK alınamadı; başarı gösterilmedi.'));
    }
    throw error;
  }
};
export function resumeWatchedOutbox() {
  if (Date.now() < retryAt) return;
  const expected = version;
  void engine.drain().then(() => {
    // Eski uçuş kapanırken diske eklenen yeni niyet 30sn zamanlayıcıyı beklemez.
    if (expected === version && useWatchedOutboxStore.getState().ready && engine.pending().length) resumeWatchedOutbox();
  }).catch((error) => {
    if (expected !== version) return;
    const status = error?.response?.status;
    const retryAfter = error?.response?.headers?.['retry-after'];
    const seconds = Number(retryAfter);
    const delay = Number.isFinite(seconds) ? seconds * 1000 : Date.parse(retryAfter) - Date.now();
    if (status === 412) {
      // Ç7 Kenar 2: iş başka hesabın belgesiyle gidiyordu; sunucu hiçbir şey yazmadı. Kuyruk durur,
      // iş diskte sahibinin anahtarında kalır; kimlik yeniden çözülünce kuyruk yeniden başlar.
      logWarning('watchedOutbox.sahip', new Error('İşaretleme sahibi oturumla uyuşmuyor (412).'));
      stopWatchedOutbox();
      sahipUyusmadi();
      return;
    }
    useWatchedOutboxStore.setState({ durum: status });
    const bekle = status === 429 || status === 503;
    retryAt = Date.now() + (bekle ? Math.max(30000, Number.isFinite(delay) ? delay : status === 503 ? 30000 : 60000) : 5000);
    // Token/gövde loglanmaz. Kayıt korunur; bant kullanıcıya durum bildirir.
    logWarning('watchedOutbox.retry', new Error(error?.response?.status
      ? `İşaretleme gönderimi bekliyor (${error.response.status}).` : 'İşaretleme gönderimi bekliyor.'));
    // Yakalanmış token eskidiyse ortak tek-uçuş yenilemeyi kullan. Auth'ın
    // token olayı kök sürücüyü yeniden başlatır; Google-only ASLA yenilemez.
    if (status === 401 && engine.current()?.trakt) void refreshAccessToken().catch(() => {});
  });
}
export async function retryWatchedOutbox() {
  const expected = version;
  try {
    await engine.retryFailed();
    if (expected !== version) return;
    retryAt = 0;
    useWatchedOutboxStore.setState({ saveError: false });
    resumeWatchedOutbox();
  } catch (error) {
    if (expected !== version) return;
    useWatchedOutboxStore.setState({ saveError: true });
    logError("watchedOutbox.retryFailed", error);
  }
}

export async function discardFailedWatchedOutbox(ids: readonly string[]) {
  if (!useWatchedOutboxStore.getState().ready) return;
  const expected = version;
  try {
    await engine.discardFailed(ids);
    if (expected === version) useWatchedOutboxStore.setState({ saveError: false });
  } catch (error) {
    if (expected !== version) return;
    useWatchedOutboxStore.setState({ saveError: true });
    logError("watchedOutbox.discardFailed", error);
  }
}

/** Geri alma/silme önceki bekleyen eklemeyi SOLLAMAZ. Ağ yoksa silme yapılmaz. */
export async function flushWatchedOutbox() {
  if (!engine.current()) throw new Error('İşaretleme oturumu hazır değil.');
  const expected = version;
  await engine.drain();
  if (expected !== version) throw new Error("İşaretleme oturumu değişti.");
  if (engine.pending().length) throw new Error('Önce bekleyen işaretlemelerin gönderilmesi gerekiyor.');
  clearSettledProjection();
}

onOturumKusagiDegisti(stopWatchedOutbox);
