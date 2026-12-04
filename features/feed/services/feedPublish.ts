import axios from 'axios';
import { oturumKusagi } from '../../../services/auth/sessionEpoch';
import { kuralOnayiSagla } from '../../../services/kuralOnayiKapisi';
import * as SecureStore from '../../../utils/secureStorage';
import { recordApiLatency, recordMutationResult } from '../../../utils/metrics';
import { askiYanitiCoz, type AskiBilgisi } from '../../../utils/hesapAskisi';
import { invalidateFeedCache } from './feedApi';
import type { FeedMediaType } from '../types';

const KAYMAK_WORKER_URL = process.env.EXPO_PUBLIC_KAYMAK_WORKER_URL || '';

export interface PublishablePost {
  body: string;
  spoiler: boolean;
  show?: { showId: number; mediaType: FeedMediaType; showTitle: string; tmdbId?: number };
}

export async function publishPost(input: PublishablePost): Promise<
  { ok: true; id: string; noteSpoiler: boolean } | { ok: false; durum?: number; aski?: AskiBilgisi | null }
> {
  if (!KAYMAK_WORKER_URL) return { ok: false };
  const epoch = oturumKusagi();
  const token = await SecureStore.getItemAsync('traktAccessToken');
  if (!token || epoch !== oturumKusagi()) return { ok: false };
  if (!(await kuralOnayiSagla()) || epoch !== oturumKusagi()) return { ok: false };

  const start = Date.now();
  try {
    const { data } = await axios.post(`${KAYMAK_WORKER_URL}/feed/post`, {
      traktAccessToken: token, body: input.body, spoiler: input.spoiler, ...input.show,
    }, { timeout: 12000 });
    if (data?.success !== true || typeof data.activity?.id !== 'string' || typeof data.noteSpoiler !== 'boolean') {
      throw new Error('Gönderi yanıtı doğrulanamadı');
    }
    if (epoch !== oturumKusagi()) return { ok: false };
    invalidateFeedCache();
    recordMutationResult('publishPost', true);
    return { ok: true, id: data.activity.id, noteSpoiler: data.noteSpoiler };
  } catch (error: any) {
    recordMutationResult('publishPost', false);
    if (!axios.isAxiosError(error)) return { ok: false };
    return { ok: false, durum: error.response?.status,
      aski: askiYanitiCoz(error?.response?.status, error?.response?.data) };
  } finally {
    recordApiLatency('worker.feed.post', Date.now() - start);
  }
}
