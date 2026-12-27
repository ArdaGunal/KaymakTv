import { onOturumKusagiDegisti, oturumDiskIsi, oturumKusagi } from '../../auth/sessionEpoch';
import { sahipUyusmadi } from '../../auth/oturumOlaylari';
import { kaymakBelgeYuku } from '../../auth/oturumBelgesi';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { getMySupabaseUserId } from '../../../features/feed/services/userBlocks';
import { isKaymakSessionToken, refreshAccessToken } from '../../api/traktClient';
import { useLibraryStore } from '../../../store/useLibraryStore';
import { useHiddenOutboxStore } from '../../../store/hiddenOutboxStore';
import { CACHE_KEYS, safeStorageSet } from '../utils';
import { logError, logWarning } from '../../../utils/errorLog';
import { kuyrukSeridi } from '../kuyrukSeridi';
import { kuyrukKimligi } from '../kuyrukKimligi';
import { createHiddenOutbox } from './engine';
import { setHiddenProjection } from './projection';
import { readHiddenSnapshot, sendHidden } from './transport';
import type { HiddenDraft } from './types';

let version = 0;
let sonKusak = 0;
let sonOturum: { owner: string; token: string } | null = null;
let starting: { token: string; version: number; promise: Promise<void> } | null = null;
function persistVisibleHidden() {
  const store = useLibraryStore.getState();
  void safeStorageSet(CACHE_KEYS.hiddenShowIds, JSON.stringify(store.hiddenShowIds));
  void safeStorageSet(CACHE_KEYS.hiddenMovieIds, JSON.stringify(store.hiddenMovieIds));
}
const engine = createHiddenOutbox({
  read: (key) => AsyncStorage.getItem(key), write: (key, value) => oturumDiskIsi(() => AsyncStorage.setItem(key, value)),
  send: sendHidden, snapshot: readHiddenSnapshot,
  apply: (snapshot) => {
    const store = useLibraryStore.getState();
    store.setHiddenShowIds(snapshot.show);
    store.setHiddenMovieIds(snapshot.movie);
    persistVisibleHidden();
  },
  changed: (jobs, hasError) => {
    setHiddenProjection(jobs);
    useHiddenOutboxStore.setState({ pendingCount: jobs.length, hasError });
    if (!jobs.length) return;
    const store = useLibraryStore.getState();
    store.setHiddenShowIds(store.hiddenShowIds);
    store.setHiddenMovieIds(store.hiddenMovieIds);
    persistVisibleHidden();
  },
});
export function stopHiddenOutbox() {
  version++;
  serit.durdur();
  starting = null;
  engine.stop();
  useHiddenOutboxStore.setState({ ready: false, saveError: false });
}
/** Ç7 Kenar 2: `beklenenSahip` (yoksa Google belgesinin `sub`'ı) diskteki kimlik değilse kuyruk başlamaz. */
export function startHiddenOutbox(token: string, beklenenSahip: string | null = null): Promise<void> {
  if (starting?.token === token && starting.version === version) return starting.promise;
  if (engine.current()?.token === token && useHiddenOutboxStore.getState().ready) {
    resumeHiddenOutbox();
    return Promise.resolve();
  }
  stopHiddenOutbox();
  const expected = version;
  const promise = (async () => {
    const owner = await getMySupabaseUserId();
    if (expected !== version) return;
    if (!owner) throw new Error('Gizleme için hesap kimliği çözülemedi.');
    const beklenen = beklenenSahip ?? kaymakBelgeYuku(token)?.sub;
    if (beklenen && beklenen.toLowerCase() !== owner.toLowerCase()) {
      sahipUyusmadi();
      throw new Error('Gizleme kuyruğu bu oturumun hesabına ait değil; başlatılmadı.');
    }
    // P2/Q2: erişim ve belge birlikte okunur; belge sahibinin değilse erişim kullanılır.
    const kimlik = isKaymakSessionToken(token) ? token : await kuyrukKimligi(token, owner);
    if (expected !== version) return;
    await engine.start({ owner, token, kimlik });
    if (expected !== version) return;
    // Bekleme aynı sahipte korunur; yeni giriş ya da başka sahip sıfırlar.
    if (sonKusak !== oturumKusagi() || sonOturum?.owner !== owner) serit.kur(null);
    else if (sonOturum.token !== token) serit.erisimYenilendi();
    sonKusak = oturumKusagi();
    sonOturum = { owner, token };
    useHiddenOutboxStore.setState({ ready: true });
    resumeHiddenOutbox();
  })().finally(() => { if (starting?.promise === promise) starting = null; });
  starting = { token, version: expected, promise };
  return promise;
}
export async function queueHidden(draft: HiddenDraft) {
  const expected = version;
  try {
    await starting?.promise;
    if (expected !== version) throw new Error('Gizleme oturumu değişti.');
    await engine.enqueue(draft);
    if (expected !== version) return;
    useHiddenOutboxStore.setState({ saveError: false });
    resumeHiddenOutbox();
  } catch (error) {
    if (expected === version) {
      useHiddenOutboxStore.setState({ saveError: true });
      logError('hiddenOutbox.save', new Error('Yerel gizleme ACK alınamadı; başarı gösterilmedi.'));
    }
    throw error;
  }
}
const serit = kuyrukSeridi({
  calis: () => engine.drain(),
  basarili: () => {
    if (useHiddenOutboxStore.getState().ready && engine.pending().length) serit.dene();
  },
  hata: (error) => {
    const status = error?.response?.status;
    if (status === 412) {
      // Ç7 Kenar 2: sunucu hiçbir şey yazmadı; iş diskte bekler, kuyruk kimlik yeniden çözülünce başlar.
      logWarning('hiddenOutbox.sahip', new Error('Gizleme sahibi oturumla uyuşmuyor (412).'));
      stopHiddenOutbox();
      sahipUyusmadi();
      return;
    }
    logWarning('hiddenOutbox.retry', new Error(status ? `Gizleme gönderimi bekliyor (${status}).` : 'Gizleme gönderimi bekliyor.'));
    const session = engine.current();
    // K-92: isteğin gönderdiği kimlik verilir; verilmezse diskteki TAZE anahtar reddedilmiş sayılıp zorla yenilenirdi.
    if (status === 401 && session && !isKaymakSessionToken(session.token)) void refreshAccessToken(session.kimlik ?? session.token).catch(() => {});
  },
});

/** `elle`: «Tekrar dene» (429 beklemesi de atlanır). `agGeldi`: bağlantı döndü, yalnız ağ hatası beklemesi atlanır. */
export function resumeHiddenOutbox(neden?: 'elle' | 'agGeldi') {
  if (!useHiddenOutboxStore.getState().ready) return; // açılınca kendisi başlar
  if (neden === 'elle') serit.elleDene();
  if (neden === 'agGeldi') serit.agGeldi();
  serit.dene();
}

onOturumKusagiDegisti(stopHiddenOutbox);
