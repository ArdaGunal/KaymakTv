export type HiddenDraft = { mediaType: 'show' | 'movie'; mediaId: number; hidden: boolean };
export type HiddenJob = HiddenDraft & { id: string; owner: string };
/** `kimlik`: KaymakTV isteklerinin kimliği (`kuyrukKimligi.ts`); yoksa `token`. */
export type HiddenSession = { owner: string; token: string; kimlik?: string };
export type HiddenSnapshot = { show: number[]; movie: number[] };
export const HIDDEN_OUTBOX_PREFIX = 'kaymak-hidden-outbox-v1:';

// v1 günlüklerinde kalan sağlayıcı işareti kabul edilir. Sahip kimliği değişmez.
export function validHiddenJob(job: HiddenJob & { trakt?: unknown }, owner: string): boolean {
  return !!job && job.owner === owner && typeof job.id === 'string' && !!job.id
    && (job.mediaType === 'show' || job.mediaType === 'movie')
    && Number.isSafeInteger(job.mediaId) && job.mediaId > 0
    && typeof job.hidden === 'boolean' && (!('trakt' in job) || typeof job.trakt === 'boolean')
    && Object.keys(job).every((key) => ['id', 'owner', 'trakt', 'mediaType', 'mediaId', 'hidden'].includes(key));
}
