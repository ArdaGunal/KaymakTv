import { oturumKusagi, onOturumKusagiDegisti } from '../../../services/auth/sessionEpoch';
import { CACHE_TTL } from '../../../utils/cacheTTL';
import { begeniOkumaSurumu, begeniOkumasiniUygula } from './begeniKuyrugu';
import { akisKartlariniOku } from './akisOku';
import { akisUyeBelgesiniDogrula, supabase } from './supabaseClient';
import type { FeedActivity, FeedMediaType } from '../types';
import { REVIEW_LIST_LIMIT } from '../../../utils/reviewLimits';

const incelemeler = new Map<string, { kartlar: FeedActivity[]; an: number }>();
/** Yazım ya da silme olunca artar: ondan önce başlayan okuma eski listeyi önbelleğe koyamaz. */
let surum = 0;
const incelemeAnahtari = (showId: number, mediaType: FeedMediaType, episode?: string) =>
  `${mediaType}:${showId}:${episode ?? ''}`;

onOturumKusagiDegisti(() => incelemeler.clear());

export function invalidateMediaReviewsCache(showId: number, mediaType: FeedMediaType, episode?: string) {
  surum++;
  incelemeler.delete(incelemeAnahtari(showId, mediaType, episode));
}

export async function fetchMediaReviews(
  showId: number, mediaType: FeedMediaType, episodeNumber?: string, force = false, misafir = false,
): Promise<FeedActivity[]> {
  if (misafir) return [];
  const epoch = oturumKusagi();
  const key = incelemeAnahtari(showId, mediaType, episodeNumber);
  const cached = incelemeler.get(key);
  if (!force && cached && Date.now() - cached.an < CACHE_TTL.SHORT) return cached.kartlar;
  const okunanSurum = surum;
  await akisUyeBelgesiniDogrula();
  if (epoch !== oturumKusagi()) return [];
  const query = supabase.from('feed_posts').select('id,activity_at').eq('tur', 'inceleme')
    .eq('show_id', showId).eq('media_type', mediaType)
    .order('activity_at', { ascending: false }).order('id', { ascending: false }).limit(REVIEW_LIST_LIMIT);
  const { data, error } = await (episodeNumber ? query.eq('episode_number', episodeNumber) : query.is('episode_number', null));
  if (epoch !== oturumKusagi()) return [];
  if (error) throw error;
  const begeniSurumu = begeniOkumaSurumu();
  const bulunanlar = await akisKartlariniOku((data ?? []).map((aday) => aday.id), misafir);
  const kartlar = bulunanlar.filter((kart): kart is FeedActivity =>
    kart.kartTuru === 'gonderi' && kart.activityType === 'reviewed');
  if (epoch !== oturumKusagi()) return [];
  begeniOkumasiniUygula(begeniSurumu, kartlar);
  if (okunanSurum === surum) incelemeler.set(key, { kartlar, an: Date.now() });
  return kartlar;
}
