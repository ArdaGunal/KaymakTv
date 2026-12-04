import { useEffect, useRef, useSyncExternalStore } from 'react';
import { onOturumKusagiDegisti, oturumKusagi } from '../../../services/auth/oturumDenetimi';
import { syncFeedActivity } from '../services/feedSync';
import { feedSyncAtlanirMi, feedSyncSonTurOku, feedSyncSonTurYaz } from '../services/feedSyncAraligi';

// App açılışında (bkz. docs/design/feed.md "Option B") Feed aktivitelerini Trakt'tan
// Supabase'e senkronize eder. Sessizce başarısız olur — Feed senkronizasyonu
// çökse bile uygulamanın geri kalanı hiç etkilenmemeli.
// ISTEK-SEL (M607): son başarılı (ya da 429 alan) turdan bu yana 2 dk geçmediyse atlanır
// (art arda F5 Worker sınırına çarpıyordu) — bkz. `feedSyncAraligi.ts`.
export function useFeedSyncTrigger(accessToken: string | null, isGuest: boolean, traktBagli: boolean) {
  const epoch = useSyncExternalStore(onOturumKusagiDegisti, oturumKusagi);
  const syncedEpoch = useRef<number | null>(null);

  useEffect(() => {
    if (!traktBagli || !accessToken || isGuest || syncedEpoch.current === epoch) return;
    syncedEpoch.current = epoch;
    void (async () => {
      if (feedSyncAtlanirMi(await feedSyncSonTurOku(), Date.now()) || epoch !== oturumKusagi()) return;
      try {
        await syncFeedActivity(accessToken);
        if (epoch === oturumKusagi()) feedSyncSonTurYaz();
      } catch (error: any) {
        if (epoch === oturumKusagi() && error?.response?.status === 429) feedSyncSonTurYaz();
        console.warn('[Feed] Senkronizasyon başarısız:', error?.message);
      }
    })();
  }, [accessToken, isGuest, traktBagli, epoch]);
}
