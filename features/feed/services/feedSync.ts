import axios from 'axios';
import { recordApiLatency, recordMutationResult } from '../../../utils/metrics';

const KAYMAK_WORKER_URL = process.env.EXPO_PUBLIC_KAYMAK_WORKER_URL || '';

/** Bir turda okunan en çok sayfa (sayfa başı 100 izleme). Worker sınırı kullanıcı başına dakikada 10 istek. */
export const FEED_SYNC_SAYFA_TAVANI = 5;

export type FeedSyncSayfasi = { yazilan: number; devam: boolean };

// Bu istek `traktClient.ts`'in axios interceptor'ından geçmiyor (ayrı bir
// `axios.post`, Trakt'a değil Worker'a gidiyor) — bu yüzden performans
// raporunda hiç görünmüyordu. App açılışında sessizce tetiklendiği için
// yavaşlığı fark etmek zordu; artık `api.latency.worker.feed.sync` altında
// diğer her şeyle aynı raporda görünür.
export const syncFeedActivity = async (traktAccessToken: string): Promise<FeedSyncSayfasi> => {
  if (!KAYMAK_WORKER_URL) return { yazilan: 0, devam: false };
  const start = Date.now();
  try {
    const { data } = await axios.post(
      `${KAYMAK_WORKER_URL}/feed/sync`,
      { traktAccessToken },
      { headers: { 'Content-Type': 'application/json' }, timeout: 15000 }
    );
    recordMutationResult('feedSync', true);
    const yazilan = Number(data?.synced?.yazilan);
    return { yazilan: yazilan > 0 ? yazilan : 0, devam: data?.synced?.devam === true };
  } catch (error) {
    recordMutationResult('feedSync', false);
    throw error;
  } finally {
    recordApiLatency('worker.feed.sync', Date.now() - start);
  }
};

/**
 * Trakt'ta uygulama dışında işaretlenenleri tavana kadar sayfa sayfa getirir. Hata (429 dahil) turu durdurur ama
 * fırlatılmaz: önceki sayfaların yazdığı kaybolmaz, `yazilan` ile döner. Kalan sayfa sonraki açılışta sürer.
 */
export async function feedSyncTuru(traktAccessToken: string, guncel: () => boolean): Promise<{ yazilan: number; hata?: unknown }> {
  let yazilan = 0;
  for (let i = 0; i < FEED_SYNC_SAYFA_TAVANI && guncel(); i += 1) {
    try {
      const sayfa = await syncFeedActivity(traktAccessToken);
      yazilan += sayfa.yazilan;
      if (!sayfa.devam) break;
    } catch (hata) {
      return { yazilan, hata };
    }
  }
  return { yazilan };
}
