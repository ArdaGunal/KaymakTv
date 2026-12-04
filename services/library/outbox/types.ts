/** Token ASLA diske yazılmaz. owner yalnız yerel hesap izolasyonudur. */
export type KutuphaneNiyeti = 'tekil' | 'toplu_temsilci' | 'yok';
export type WatchedPart = { niyet?: KutuphaneNiyeti; season?: number; episodes?: number[] | '*'; kaymakDone?: boolean; traktStarted?: boolean; traktDone?: boolean };
export type WatchedDraft = {
  mediaType: 'show' | 'movie'; mediaId: number; watchedAt: string;
  parts: WatchedPart[]; media?: any; skeleton?: any[];
};
export type WatchedJob = WatchedDraft & { id: string; owner: string; trakt: boolean; feedDone?: boolean; basarisiz?: number };
export type OutboxSession = { owner: string; token: string; trakt: boolean };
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

export const izlemeIsiTamam = (job: WatchedJob): boolean =>
  job.parts.every((p) => p.kaymakDone && (!job.trakt || p.traktDone));
