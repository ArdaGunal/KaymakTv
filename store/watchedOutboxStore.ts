import { create } from 'zustand';

export const useWatchedOutboxStore = create<{
  ready: boolean; pendingCount: number; pendingShowIds: number[]; hasError: boolean; failedCount: number; failedStatus?: number; durum?: number; saveError: boolean;
}>(() => ({ ready: false, pendingCount: 0, pendingShowIds: [], hasError: false, failedCount: 0, saveError: false }));
