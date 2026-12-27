import { onOturumKusagiDegisti, oturumDiskIsi, oturumKorumasiniAl, oturumKusagi } from '../../auth/sessionEpoch';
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
import { beklemeyiOku, kuyrukSeridi } from '../kuyrukSeridi';
import { kuyrukKimligi } from '../kuyrukKimligi';
import { kaymakaYazildi, type SurenSilme, type TraktHedefi, type TraktSilmeKimligi, type WatchedDraft } from './types';
import { izlemeYaziminiBildir } from '../izlemeBildirimi';

let version = 0;
let sonKusak = 0;
let sonOturum: { owner: string; token: string } | null = null;
let starting: { token: string; version: number; promise: Promise<void> } | null = null;
// Okuma düşerse yazım bilgisi sonraki başarılı şerit turuna kadar kalır.
let yazimYapildi = false;
let yazimOkundu = false;
const engine = createWatchedOutbox({
  read: (key) => AsyncStorage.getItem(key),
  write: (key, value) => oturumDiskIsi(() => AsyncStorage.setItem(key, value)),
  expand: expandWatchedSeason,
  kaymak: async (job, part, s) => {
    await writeKaymakWatched(job, part, s);
    if (engine.current() === s) yazimYapildi = true;
  },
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
    yazimOkundu = yazimYapildi;
  },
  changed: (jobs, hasError, basarisiz, traktBekleyen) => {
    setWatchedProjection(jobs);
    // Sunucu okuması ve disk checkpoint'i bitene kadar kart nihai caughtUp
    // sayılmaz. Identiteler hesap değişiminde changed([]) ile temizlenir.
    const pendingShowIds = [...new Set(jobs.filter((j) => j.mediaType === 'show').map((j) => j.mediaId))];
    const bekliyor = hasError || kaymakSeridi.bekliyor();
    useWatchedOutboxStore.setState({ pendingCount: jobs.length, pendingShowIds, hasError: bekliyor,
      failedIds: basarisiz.map((job) => job.id), failedStatus: basarisiz.at(-1)?.basarisiz,
      failedTrakt: basarisiz.length > 0 && basarisiz.every(kaymakaYazildi), traktBekleyen, ...(bekliyor ? {} : { durum: undefined }) });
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
  yazimYapildi = yazimOkundu = false;
  kaymakSeridi.durdur();
  traktSeridi.durdur();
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
    const trakt = !isKaymakSessionToken(token);
    // Erişim ve belge birlikte okunur (Q2); belge sahibinin değilse erişim kullanılır.
    const kimlik = trakt ? await kuyrukKimligi(token, owner) : token;
    if (expected !== version) return;
    await engine.start({ owner, token, trakt, kimlik });
    if (expected !== version) return;
    beklemeleriKur(owner, token);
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
export const watchedOutboxOwner = () => engine.current()?.owner;
export const watchedOutboxOwnerFromDisk = getMySupabaseUserId;

/** Bekleme aynı sahipte korunur: yenilenen erişimle yeniden başlamak sayacı sıfırlamaz. Yeni giriş sıfırlar. */
function beklemeleriKur(owner: string, token: string) {
  const yeniGiris = sonKusak !== oturumKusagi();
  if (yeniGiris || sonOturum?.owner !== owner) {
    kaymakSeridi.kur(null);
    traktSeridi.kur(yeniGiris ? null : beklemeyiOku(engine.kilit(), Date.now()));
    if (yeniGiris) void kilidiSakla(null);
  } else if (sonOturum.token !== token) {
    kaymakSeridi.erisimYenilendi();
    traktSeridi.erisimYenilendi();
  }
  sonKusak = oturumKusagi();
  sonOturum = { owner, token };
}
const kilidiSakla = async (kilit: object | null) => {
  try { await engine.kilidiYaz(kilit); }
  catch { logWarning('watchedOutbox.kilit', new Error('Trakt beklemesi diske yazılamadı.')); }
};

/** Token/gövde loglanmaz. Kayıt korunur. */
const beklemeKaydi = (ad: string, status?: number) =>
  logWarning(ad, new Error(status ? `İşaretleme gönderimi bekliyor (${status}).` : 'İşaretleme gönderimi bekliyor.'));

/**
 * Ç7 Kenar 2: istek başka hesabın belgesiyle gidiyordu (412); sunucu hiçbir şey yazmadı. Kuyruk durur, iş diskte
 * sahibinin anahtarında kalır; kimlik yeniden çözülünce kuyruk yeniden başlar.
 */
function sahipReddedildi() {
  logWarning('watchedOutbox.sahip', new Error('İşaretleme sahibi oturumla uyuşmuyor (412).'));
  stopWatchedOutbox();
  sahipUyusmadi();
}

const kaymakSeridi = kuyrukSeridi({
  calis: () => engine.kaymakaYaz(),
  basarili: () => {
    const owner = engine.current()?.owner;
    if (owner && yazimOkundu) {
      yazimYapildi = yazimOkundu = false;
      izlemeYaziminiBildir(owner);
    }
    // Eski uçuş kapanırken diske eklenen yeni niyet 30sn zamanlayıcıyı beklemez.
    if (useWatchedOutboxStore.getState().ready && engine.pending().length) kaymakSeridi.dene();
    else traktSeridi.dene();
  },
  hata: (error) => {
    const status = error?.response?.status;
    if (status === 412) {
      sahipReddedildi();
      return;
    }
    useWatchedOutboxStore.setState({ durum: status });
    beklemeKaydi('watchedOutbox.retry', status);
    // Yakalanmış kimlik eskidiyse ortak tek-uçuş yenilemeyi kullan. Auth'ın
    // token olayı kök sürücüyü yeniden başlatır; Google-only ASLA yenilemez.
    // K-92: isteğin gönderdiği kimlik verilir; verilmezse diskteki TAZE anahtar reddedilmiş sayılıp zorla yenilenirdi.
    const oturum = engine.current();
    if (status === 401 && oturum?.trakt) void refreshAccessToken(oturum.kimlik ?? oturum.token).catch(() => {});
    // Yazımlar bitti, yalnız sunucu okuması düştüyse Trakt adımı onu beklemez.
    else if (engine.yazimBitti()) traktSeridi.dene();
  },
});

/** Trakt adımı: KaymakTV yazımı bittikten sonra. Hatası ekranda «kaydedilmedi» göstermez. */
const traktSeridi = kuyrukSeridi({
  calis: () => engine.traktaYaz(),
  hata: (error, bekleme) => {
    beklemeKaydi('watchedOutbox.trakt', error?.response?.status);
    if (error?.response?.status === 401) void refreshAccessToken(engine.current()?.token).catch(() => {});
    useWatchedOutboxStore.setState({ traktKilitli: bekleme.durum === 423 });
  },
  degisti: (bekleme) => {
    if (!bekleme) useWatchedOutboxStore.setState({ traktKilitli: false });
    void kilidiSakla(bekleme && bekleme.kilit > 0 ? bekleme : null);
  },
});

/** `agGeldi`: bağlantı koptuktan sonra döndü; ağ hatası beklemesi atlanır (429 ve kilit atlanmaz). */
export function resumeWatchedOutbox(agGeldi = false) {
  if (!useWatchedOutboxStore.getState().ready) return; // açılınca kendisi başlar
  if (agGeldi) {
    kaymakSeridi.agGeldi();
    traktSeridi.agGeldi();
  }
  kaymakSeridi.dene();
}
export async function retryWatchedOutbox() {
  const expected = version;
  try {
    await engine.retryFailed();
    if (expected !== version) return;
    kaymakSeridi.elleDene();
    traktSeridi.elleDene();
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

/** Geri alma/silme bekleyen KaymakTV yazımını SOLLAMAZ; ağ yoksa silme yapılmaz. Trakt adımını beklemez. */
export async function flushWatchedOutbox() {
  if (!engine.current()) throw new Error('İşaretleme oturumu hazır değil.');
  const expected = version;
  await engine.kaymakaYaz();
  if (expected !== version) throw new Error("İşaretleme oturumu değişti.");
  if (engine.pending().length) throw new Error('Önce bekleyen işaretlemelerin gönderilmesi gerekiyor.');
  clearSettledProjection();
}

export type Silme = {
  /** Silmenin hesabı (`users.id`); KaymakTV isteği `beklenenSahip` olarak taşır. */
  sahip: string;
  /** KaymakTV'den kaldırma BAŞARILI olduktan sonra, bir kez: bekleyen Trakt eklemesi düşer. `watchedAt`: yalnız o izlemeninki. */
  dusur: (watchedAt?: string | null) => Promise<void>;
  /** Trakt'tan silmenin TEK yolu: önce bekleyen ekleme düşer (yoldaki POST'u en çok 15 sn bekler). */
  traktanSil: (sil: (kimlik: TraktSilmeKimligi) => Promise<unknown>) => Promise<void>;
};

/**
 * K-94 · Doğrudan silmelerin ortak kapısı. Sahip ve erişim çağrıldığı ANDA bellekten sabitlenir: web'de öbür sekme
 * diski başka hesaba çevirse de istek o hesaba yazamaz (Worker 412). Silme sürerken aynı içeriğe eklenen işaret
 * KaymakTV'ye hemen, Trakt'a silme bitince gider; silme nasıl biterse bitsin bekletme kalkar.
 * `hedef` yoksa (akış kaydı yapımı tanımıyor) kuyruğa dokunulmaz.
 */
export async function silmeIslemi<T>(hedef: TraktHedefi | null, is: (silme: Silme) => Promise<T>): Promise<T> {
  const guncel = oturumKorumasiniAl();
  const oturum = engine.current();
  // Kuyruk hazır değilse (sahip bilinmiyor) burada durur, silme gönderilmez.
  await flushWatchedOutbox();
  guncel.dogrula();
  if (!oturum || engine.current()?.owner !== oturum.owner) throw new Error('İşaretleme oturumu değişti.');
  const suren = hedef && engine.silmeyeBasla(hedef);
  let dusme: Promise<void> | undefined;
  const dusur = (watchedAt?: string | null) =>
    dusme ??= suren ? traktiDusur(suren, watchedAt ?? undefined) : Promise.resolve();
  try {
    return await is({
      sahip: oturum.owner, dusur,
      traktanSil: async (sil) => {
        await dusur();
        guncel.dogrula();
        if (!oturum.trakt) throw new Error('Silme: oturumun Trakt erişimi yok.');
        // Erişim silme sürerken yenilendiyse yenisi; o da aynı hesabın kuyruğundan.
        const simdi = engine.current();
        await sil({ sahip: oturum.owner, erisim: simdi?.owner === oturum.owner && simdi.trakt ? simdi.token : oturum.token });
      },
    });
  } catch (error) {
    // Ekran önce geri alınıp hatayı göstersin; sonra kuyruktaki 412 ile aynı yol: kimlik ve disk yeniden okunur.
    if ((error as { status?: number })?.status === 412) setTimeout(() => { if (guncel()) sahipReddedildi(); }, 0);
    throw error;
  } finally {
    if (suren) void Promise.resolve(dusme).then(() => {
      engine.silmeyiBitir(suren);
      resumeWatchedOutbox();
    });
  }
}

async function traktiDusur(suren: SurenSilme, watchedAt?: string) {
  const expected = oturumKusagi();
  try {
    await starting?.promise.catch(() => {}); // erişim yenilendi, kuyruk diskten yeniden okunuyor
    await engine.traktiDusur(suren, watchedAt);
  } catch (error) {
    if (expected === oturumKusagi()) logError('watchedOutbox.traktiDusur', error);
  }
  if (expected === oturumKusagi()) resumeWatchedOutbox(); // öbür içeriklerin Trakt yazımı silmeyi beklemez
}

/**
 * Sunucudaki gerçek izlemeler mağazaya yazılır (yerel sayıya güvenilmeyen geri almadan sonra). Okunamazsa `false`;
 * sonraki işler bunun için bekletilmez, olağan eşitleme düzeltir.
 */
export async function izlemeleriTazele(): Promise<boolean> {
  const guncel = oturumKorumasiniAl();
  for (let deneme = 0; deneme < 2; deneme++) {
    await starting?.promise.catch(() => {}); // erişim yenilendiyse kuyruk yeniden açılıyor
    if (!guncel()) return false;
    const expected = version;
    if (await engine.oku() && expected === version) return true;
  }
  if (guncel()) logWarning('watchedOutbox.tazele', new Error('Geri almadan sonra izlemeler okunamadı.'));
  return false;
}

onOturumKusagiDegisti(() => {
  stopWatchedOutbox();
  engine.silmeleriBirak();
});
