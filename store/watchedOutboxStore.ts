import { create } from 'zustand';

export const useWatchedOutboxStore = create<{
  ready: boolean; pendingCount: number; pendingShowIds: number[]; hasError: boolean; failedIds: string[]; failedStatus?: number; durum?: number; saveError: boolean;
  /** Başarısızların hepsi KaymakTV'ye yazılmış, yalnız Trakt reddetmiş. */
  failedTrakt: boolean;
  /** KaymakTV'de kayıtlı, Trakt'a gönderilecek işaret sayısı ve Trakt 423 dedi mi. */
  traktBekleyen: number; traktKilitli: boolean;
}>(() => ({ ready: false, pendingCount: 0, pendingShowIds: [], hasError: false, failedIds: [], saveError: false,
  failedTrakt: false, traktBekleyen: 0, traktKilitli: false }));
