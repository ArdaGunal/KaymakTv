import axios from 'axios';
import { kuralOnayiZorunlu } from '../../../services/kuralOnayiKapisi';
import { oturumKorumasiniAl } from '../../../services/auth/sessionEpoch';
import { akisUyeBelgesiniDogrula, supabase } from './supabaseClient';

// Akış Sosyal Katmanı — Kişisel Not/Alıntı, Yorum, Beğeni. bkz.
// docs/design/FEED_SOCIAL_PLAN.md. Okuma doğrudan Supabase'ten (anon key + RLS
// SELECT-only, diğer feed tablolarıyla AYNI desen); yazma Worker üzerinden
// (kimlik doğrulamalı + blok kontrolü, bkz. kaymaktv-feedback-worker).
const KAYMAK_WORKER_URL = process.env.EXPO_PUBLIC_KAYMAK_WORKER_URL || '';

export interface FeedComment {
  id: string;
  activityId: string;
  userId: string;
  username: string;
  /** `users.display_name` (083). Ad çizimi `utils/profilAdi.ts`. */
  displayName: string | null;
  avatarUrl: string | null;
  body: string;
  spoiler: boolean;
  likeCount: number;
  createdAt: string;
}

// MISAFIR-1B I-a (K-36): Trakt adı (`trakt_slug`) istemciden hiç istenmez; kilidi `tests/arayuz/trakt-slug-kilidi.test.mjs`.
const COMMENT_COLUMNS =
  'id, activity_id, body, spoiler, like_count, created_at, user:users!inner(id, username, display_name, avatar_url)';

interface CommentRow {
  id: string;
  activity_id: string;
  body: string;
  spoiler: boolean;
  like_count: number;
  created_at: string;
  user: { id: string; username: string; display_name: string | null; avatar_url: string | null };
}

function mapCommentRow(row: CommentRow): FeedComment {
  return {
    id: row.id,
    activityId: row.activity_id,
    userId: row.user.id,
    username: row.user.username,
    displayName: row.user.display_name ?? null,
    avatarUrl: row.user.avatar_url,
    body: row.body,
    spoiler: row.spoiler,
    likeCount: row.like_count,
    createdAt: row.created_at,
  };
}

/** Bir aktivitenin yorumları, eskiden yeniye (KaymakTV'nin kendi Supabase'inde). */
export async function fetchComments(activityId: string, misafir = false): Promise<FeedComment[]> {
  const guncel = oturumKorumasiniAl();
  if (!misafir) await akisUyeBelgesiniDogrula();
  if (!guncel()) return [];
  const { data, error } = await supabase
    .from('comments')
    .select(COMMENT_COLUMNS)
    .eq('activity_id', activityId)
    .order('created_at', { ascending: true });
  if (!guncel()) return [];
  if (error) throw error;
  return ((data ?? []) as unknown as CommentRow[]).map(mapCommentRow);
}

/** null/boş `note` → notu kaldırır. Yalnızca kendi aktivitende çalışır
 *  (Worker sahiplik kontrolü yapar). */
export async function setActivityNote(
  traktAccessToken: string,
  activityId: string,
  note: string | null,
  noteSpoiler: boolean
): Promise<{ id: string; note: string | null; noteSpoiler: boolean }> {
  if (!KAYMAK_WORKER_URL) throw new Error('EXPO_PUBLIC_KAYMAK_WORKER_URL tanımlı değil.');
  // Adım 4b (M609): not YAZMAK kural onayı ister; notu kaldırmak (`null`/boş) istemez.
  if (typeof note === 'string' && note.trim().length > 0) await kuralOnayiZorunlu();
  const response = await axios.post(
    `${KAYMAK_WORKER_URL}/feed/note`,
    { traktAccessToken, activityId, note, noteSpoiler },
    { headers: { 'Content-Type': 'application/json' }, timeout: 10000 }
  );
  if (!response.data?.success) throw new Error(response.data?.message || 'İşlem başarısız.');
  const { id, note_spoiler, note: metin } = response.data;
  if (typeof id !== 'string' || (metin !== null && typeof metin !== 'string') ||
      (typeof note_spoiler !== 'boolean' && !(metin === null && note_spoiler === null))) {
    throw new Error('Not yanıtı doğrulanamadı');
  }
  return { id, note: metin, noteSpoiler: note_spoiler === true };
}

/** Yorum yazma yetkisini Worker belirler. */
export async function addComment(
  traktAccessToken: string,
  activityId: string,
  body: string,
  spoiler: boolean
): Promise<{ id: string; count: number }> {
  if (!KAYMAK_WORKER_URL) throw new Error('EXPO_PUBLIC_KAYMAK_WORKER_URL tanımlı değil.');
  // Adım 4b (M609): yorum yazmadan önce Topluluk Kuralları onayı.
  await kuralOnayiZorunlu();
  const response = await axios.post(
    `${KAYMAK_WORKER_URL}/feed/comment`,
    { traktAccessToken, activityId, body, spoiler },
    { headers: { 'Content-Type': 'application/json' }, timeout: 10000 }
  );
  if (!response.data?.success) throw new Error(response.data?.message || 'İşlem başarısız.');
  return { id: response.data.yorum_id, count: yorumSayaci(response.data.comment_count) };
}

export async function deleteComment(traktAccessToken: string, commentId: string): Promise<number | null> {
  if (!KAYMAK_WORKER_URL) throw new Error('EXPO_PUBLIC_KAYMAK_WORKER_URL tanımlı değil.');
  const response = await axios.post(
    `${KAYMAK_WORKER_URL}/feed/comment/delete`,
    { traktAccessToken, commentId },
    { headers: { 'Content-Type': 'application/json' }, timeout: 10000 }
  );
  if (!response.data?.success) throw new Error(response.data?.message || 'İşlem başarısız.');
  return response.data.comment_count === null ? null : yorumSayaci(response.data.comment_count);
}

function yorumSayaci(deger: unknown): number {
  if (typeof deger !== 'number' || !Number.isInteger(deger) || deger < 0) throw new Error('Yorum sayacı doğrulanamadı');
  return deger;
}

export type LikeTargetType = 'activity' | 'comment';

/** Beğen/beğenmeyi geri al — toggle. Worker idempotent (çift tıklama
 *  no-op'tur, hata dönmez). */
export async function setLike(
  traktAccessToken: string,
  targetType: LikeTargetType,
  targetId: string,
  like: boolean
): Promise<{ begendim: boolean; sayac: number | null }> {
  if (!KAYMAK_WORKER_URL) throw new Error('EXPO_PUBLIC_KAYMAK_WORKER_URL tanımlı değil.');
  const response = await axios.post(
    `${KAYMAK_WORKER_URL}/feed/like`,
    { traktAccessToken, targetType, targetId, like },
    { headers: { 'Content-Type': 'application/json' }, timeout: 10000 }
  );
  if (!response.data?.success) throw new Error(response.data?.message || 'İşlem başarısız.');
  const { begendim, like_count } = response.data;
  if (begendim === false && like_count === null) return { begendim, sayac: null };
  if (typeof begendim !== 'boolean' || !Number.isInteger(like_count) || like_count < 0) {
    throw new Error('Beğeni yanıtı doğrulanamadı');
  }
  return { begendim, sayac: like_count };
}

// Yorum beğenileri yorum listesiyle sınırlıdır. Kart beğenisi RPC yanıtında gelir.
export async function getMyLikedCommentIds(myUserId: string, commentIds?: string[]): Promise<Set<string>> {
  const guncel = oturumKorumasiniAl();
  await akisUyeBelgesiniDogrula();
  if (!guncel()) return new Set();
  let query = supabase.from('feed_comment_likes').select('comment_id').eq('user_id', myUserId);
  if (commentIds && commentIds.length > 0) query = query.in('comment_id', commentIds);
  const { data, error } = await query;
  if (!guncel()) return new Set();
  if (error) throw error;
  return new Set(((data ?? []) as { comment_id: string }[]).map((r) => r.comment_id));
}
