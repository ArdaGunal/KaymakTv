import axios from 'axios';
import { recordApiLatency, recordMutationResult } from '../../../utils/metrics';
import { oturumKusagi } from '../../../services/auth/oturumDenetimi';
import { akisDiskiniTemizle } from '../store/feedDiskCache';
import { useFeedStore } from '../store/feedStore';

export { fetchMediaReviews, invalidateMediaReviewsCache } from './akisBaglamOku';

const KAYMAK_WORKER_URL = process.env.EXPO_PUBLIC_KAYMAK_WORKER_URL || '';

export function invalidateFeedCache(): void {
  void akisDiskiniTemizle();
  useFeedStore.getState().gecersizKil();
}

export function akisGorunurlugunuYenile(): void {
  void akisDiskiniTemizle();
  useFeedStore.getState().gorunurlukDegisti();
}

export async function deleteActivitiesBulk(token: string, activityIds: string[]): Promise<void> {
  if (!token || !activityIds.length) return;
  if (!KAYMAK_WORKER_URL) throw new Error('EXPO_PUBLIC_KAYMAK_WORKER_URL tanımlı değil.');

  const start = Date.now();
  const epoch = oturumKusagi();
  let degisti = false;
  try {
    const ids = [...new Set(activityIds)];
    for (let i = 0; i < ids.length; i += 50) {
      if (epoch !== oturumKusagi()) return;
      const response = await axios.post(
        `${KAYMAK_WORKER_URL}/feed/delete`,
        { traktAccessToken: token, activityIds: ids.slice(i, i + 50) },
        { headers: { 'Content-Type': 'application/json' }, timeout: 10000 },
      );
      if (response.data?.success !== true || !Number.isInteger(response.data.deletedCount)) {
        throw new Error('Kart kaldırma yanıtı doğrulanamadı');
      }
      degisti = true;
    }
    recordMutationResult('deleteFeedActivities', true);
  } catch (error) {
    recordMutationResult('deleteFeedActivities', false);
    throw error;
  } finally {
    if (degisti && epoch === oturumKusagi()) invalidateFeedCache();
    recordApiLatency('worker.feed.delete', Date.now() - start);
  }
}

export async function deleteActivity(token: string, activityId: string): Promise<void> {
  return deleteActivitiesBulk(token, [activityId]);
}
