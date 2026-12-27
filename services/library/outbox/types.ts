/** Token ASLA diske yazılmaz. owner yalnız yerel hesap izolasyonudur. */
export type KutuphaneNiyeti = 'tekil' | 'toplu_temsilci' | 'yok';
export type WatchedPart = { niyet?: KutuphaneNiyeti; season?: number; episodes?: number[] | '*'; kaymakDone?: boolean; traktStarted?: boolean; traktDone?: boolean };
export type WatchedDraft = {
  mediaType: 'show' | 'movie'; mediaId: number; watchedAt: string;
  parts: WatchedPart[]; media?: any; skeleton?: any[];
};
/** `okundu`: KaymakTV'ye yazıldı ve sunucudan geri okundu; yalnız Trakt adımı bekliyor (ekranda bekleyen değil). */
export type WatchedJob = WatchedDraft & { id: string; owner: string; trakt: boolean; feedDone?: boolean; okundu?: boolean; basarisiz?: number };
/** `kimlik`: KaymakTV isteklerinin kimliği (`kuyrukKimligi.ts`); yoksa `token`. Trakt'a hep `token` gider. */
export type OutboxSession = { owner: string; token: string; trakt: boolean; kimlik?: string };
/** Kaldırılan izleme. `watchedAt`: yalnız o andaki izleme kaldırıldı. */
export type TraktHedefi = { mediaType: 'show' | 'movie'; mediaId: number; season?: number; episode?: number; watchedAt?: string };
/** Trakt'a giden silmenin kimliği: `erisim` `sahip`indir (`users.id`), diskten okunmaz. */
export type TraktSilmeKimligi = { sahip: string; erisim: string };
/** Süren silme. `kapsanan`: başlarken KaymakTV'ye yazılmış işler; hedefteki öbürleri Trakt'a silme bitince gider. */
export type SurenSilme = { owner: string; hedef: TraktHedefi; kapsanan: ReadonlySet<string> };
export const OUTBOX_PREFIX = 'kaymak-watched-outbox-v1:';

export function validateJob(job: WatchedJob, owner: string): boolean {
  return !!job && job.owner === owner && typeof job.id === 'string'
    && (job.mediaType === 'show' || job.mediaType === 'movie')
    && Number.isInteger(job.mediaId) && job.mediaId > 0
    && Number.isFinite(Date.parse(job.watchedAt)) && typeof job.trakt === 'boolean'
    && Array.isArray(job.parts) && job.parts.length > 0
    && job.parts.every((p) => !!p && (p.niyet === undefined || ['tekil', 'toplu_temsilci', 'yok'].includes(p.niyet)) && (job.mediaType === 'movie'
      || (Number.isInteger(p.season) && p.season! >= 0 && (p.episodes === '*'
        || (Array.isArray(p.episodes) && p.episodes.length > 0
          && p.episodes.every((e) => Number.isInteger(e) && e > 0))))));
}


/** Eski günlüklerde niyet yoktur. Yazılmış parçalar korunur. */
export function izlemeNiyetleriniTamamla<T extends WatchedDraft>(job: T, diskten: boolean): T {
  if (job.parts.every((p) => p.niyet !== undefined)) return job;
  const bekleyenler = job.parts.map((p, i) => ({ p, i })).filter(({ p }) => !p.kaymakDone);
  const eski = diskten && job.parts.every((p) => p.niyet === undefined);
  const yayimlandi = eski && 'feedDone' in job && job.feedDone === true;
  if (eski && !yayimlandi && job.mediaType === 'show' && job.parts.some((p) => p.episodes === '*')) return job;
  const adaylar = yayimlandi ? [] : eski && job.mediaType === 'show'
    ? bekleyenler.filter(({ p }) => (p.season ?? 0) > 0 && Array.isArray(p.episodes)) : bekleyenler;
  const temsilci = adaylar.reduce((son, aday) =>
    (aday.p.season ?? -1) >= (son?.p.season ?? -1) ? aday : son, adaylar[0]);
  const tekil = job.mediaType === 'movie' || job.parts.length === 1 &&
    Array.isArray(job.parts[0].episodes) && job.parts[0].episodes.length === 1;
  return { ...job, parts: job.parts.map((p, i) => ({
    ...p, niyet: p.niyet ?? (temsilci?.i === i ? tekil && !eski ? 'tekil' : 'toplu_temsilci' : 'yok'),
  })) };
}

/** KaymakTV'ye yazıldı mı (Trakt adımı bekliyor olabilir). */
export const kaymakaYazildi = (job: WatchedJob): boolean => job.parts.every((p) => p.kaymakDone);
export const izlemeIsiTamam = (job: WatchedJob): boolean =>
  kaymakaYazildi(job) && (!job.trakt || job.parts.every((p) => p.traktDone));

const parcaUyar = (h: TraktHedefi) => (p: WatchedPart) => (h.season === undefined || p.season === h.season)
  && (h.episode === undefined || p.episodes === '*' || !!p.episodes?.includes(h.episode));

/** SAF — iş bu hedefin (yapım, sezon ya da bölüm) izlemesini taşıyor mu? */
export const isHedefte = (job: WatchedJob, h: TraktHedefi): boolean =>
  job.mediaType === h.mediaType && job.mediaId === h.mediaId && job.parts.some(parcaUyar(h));

/**
 * SAF — kaldırılan izlemenin bekleyen Trakt eklemesini düşürür; yoksa sonradan Trakt'a yazılıp günlük akışla
 * geri gelirdi. `kapsanan`: silme BAŞLARKEN var olan işler; sonradan işaretlenene dokunulmaz. Yalnız KaymakTV'ye
 * yazılmış parça düşer (Trakt'ın reddettiği iş dahil). Biten iş listeden çıkar.
 */
export function traktEklemesiniDusur(jobs: WatchedJob[], h: TraktHedefi, kapsanan: ReadonlySet<string>): WatchedJob[] {
  const hedefte = parcaUyar(h);
  const uyar = (p: WatchedPart) => !!p.kaymakDone && !p.traktDone && hedefte(p)
    && (h.episode === undefined || Array.isArray(p.episodes));
  let adaylar = jobs.filter((j) => kapsanan.has(j.id) && j.trakt && isHedefte(j, h) && j.parts.some(uyar));
  if (h.watchedAt) adaylar = enYakin(adaylar, Date.parse(h.watchedAt));
  if (!adaylar.length) return jobs;
  const secilen = new Set(adaylar.map((j) => j.id));
  return jobs.map((j) => !secilen.has(j.id) ? j : { ...j, parts: j.parts.map((p) => {
    if (!uyar(p)) return p;
    const kalan = h.episode === undefined ? [] : (p.episodes as number[]).filter((e) => e !== h.episode);
    return kalan.length ? { ...p, episodes: kalan } : { ...p, traktDone: true };
  }) }).filter((j) => !secilen.has(j.id) || !izlemeIsiTamam(j));
}

/**
 * Tek izleme silindi: en çok BİR iş. Kütüphane yanıtı damgayı aynen verir; akış kartınınki saniyeye kesilmiştir
 * (`system_events.activity_at = date_trunc('second', …)`). Bu yüzden önce aynı saniye, sonra en yakın.
 */
function enYakin(jobs: WatchedJob[], an: number): WatchedJob[] {
  const kesik = an % 1000 === 0;
  const puan = (j: WatchedJob) => {
    const at = Date.parse(j.watchedAt);
    const uzak = Math.abs(at - an);
    return kesik && uzak && Math.floor(at / 1000) * 1000 !== an ? uzak + 1000 : uzak;
  };
  const yakin = jobs.filter((j) => Math.abs(Date.parse(j.watchedAt) - an) < 1000).sort((a, b) => puan(a) - puan(b));
  return yakin.slice(0, 1);
}
