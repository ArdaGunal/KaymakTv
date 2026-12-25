import { useEffect, useRef, useSyncExternalStore } from 'react';
import { onOturumKusagiDegisti, oturumKusagi } from '../../../services/auth/sessionEpoch';
import { kutuphaneyiYenidenOku } from '../../../services/library/fetchers';
import { feedSyncTuru } from '../services/feedSync';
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
      const { yazilan, hata } = await feedSyncTuru(accessToken, () => epoch === oturumKusagi());
      if (hata) console.warn('[Feed] Senkronizasyon başarısız:', (hata as Error)?.message);
      if (epoch !== oturumKusagi()) return;
      if (!hata || (hata as any)?.response?.status === 429) feedSyncSonTurYaz();
      // Trakt'tan gelen yeni izleme 10 dakikalık aralığı beklemeden ekrana gelsin: tur başına bir kez.
      if (yazilan > 0) await kutuphaneyiYenidenOku(accessToken).catch(() => {});
    })();
  }, [accessToken, isGuest, traktBagli, epoch]);
}
