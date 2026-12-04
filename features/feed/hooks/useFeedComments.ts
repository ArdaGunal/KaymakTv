import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { onOturumKusagiDegisti, oturumKusagi } from '../../../services/auth/sessionEpoch';
import { useTranslation } from 'react-i18next';
import { notify } from '../../../utils/confirmDialog';
import { akisYazimHataAnahtari } from '../services/akisYazimHatasi';
import { begeniOkumaSurumu, begeniOkumasiniUygula } from '../services/begeniKuyrugu';
import { useAkisBegenisi } from './useAkisBegenisi';
import { useAuth } from '../../../context/AuthContext';
import {
  fetchComments,
  addComment,
  deleteComment,
  getMyLikedCommentIds,
  FeedComment,
} from '../services/feedSocial';
import { getMySupabaseUserId } from '../services/userBlocks';
import { hataAskiMetni } from '../../../services/kuralOnayiKapisi';
import { useFeedStore } from '../store/feedStore';
import { useOneGelince } from './useOneGelince';

export interface UseFeedCommentsResult {
  comments: FeedComment[];
  isLoading: boolean;
  hasError: boolean;
  isSubmitting: boolean;
  myUserId: string | null;
  likedCommentIds: Set<string>;
  /** Başarıda `count`: yeniden yüklenen görünür yorum sayısı (kesin değer). */
  /** Hata metni DÖNMEZ — arayüz t() ile gösterir (M490: ham metin ekrana sızıyordu). */
  submitComment: (body: string, spoiler: boolean) => Promise<{ ok: true; count: number | null } | { ok: false; askiMetni?: string | null; durumAnahtari?: ReturnType<typeof akisYazimHataAnahtari> }>;
  removeComment: (commentId: string) => Promise<number | null>;
  toggleCommentLike: (commentId: string) => Promise<void>;
  refresh: () => Promise<void>;
}

/**
 * Bir aktivitenin yorum sheet'i için veri hook'u — KaymakTV'nin kendi
 * Supabase `comments` tablosu (bkz. docs/design/FEED_SOCIAL_PLAN.md).
 */
export function useFeedComments(activityId: string, isOpen: boolean): UseFeedCommentsResult {
  const { accessToken, isGuest, isLoading: authLoading } = useAuth();
  const epoch = useSyncExternalStore(onOturumKusagiDegisti, oturumKusagi);
  const kapsam = `${epoch}:${activityId}:${isGuest}`;
  const [veriKapsami, setVeriKapsami] = useState<string | null>(null);
  const sira = useRef(0);
  const [comments, setComments] = useState<FeedComment[]>([]);
  const [likedCommentIds, setLikedCommentIds] = useState<Set<string>>(new Set());
  const { begeniler, degistir } = useAkisBegenisi();
  const { t } = useTranslation(['feed', 'common']);
  const [myUserId, setMyUserId] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [hasError, setHasError] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const load = useCallback(async (): Promise<FeedComment[] | null> => {
    if (authLoading || epoch !== oturumKusagi()) return null;
    const tur = ++sira.current;
    const begeniSurumu = begeniOkumaSurumu();
    const guncel = () => epoch === oturumKusagi() && tur === sira.current;
    setIsLoading(true);
    setHasError(false);
    try {
      const [list, myId] = await Promise.all([fetchComments(activityId, isGuest || !accessToken), accessToken && !isGuest ? getMySupabaseUserId() : null]);
      if (!guncel()) return null;
      if (myId && list.length > 0) {
        const liked = await getMyLikedCommentIds(
          myId,
          list.map((c) => c.id)
        );
        if (!guncel()) return null;
        begeniOkumasiniUygula(begeniSurumu, list.map((c) => ({
          id: c.id, likeCount: c.likeCount, isLikedByMe: liked.has(c.id),
        })), 'comment');
        setLikedCommentIds(liked);
      } else {
        setLikedCommentIds(new Set());
      }
      setMyUserId(myId);
      setComments(list);
      setVeriKapsami(kapsam);
      return list;
    } catch (error) {
      if (!guncel()) return null;
      console.warn('[Feed] Yorumlar yüklenemedi:', error);
      setHasError(true);
      return null;
    } finally {
      if (guncel()) setIsLoading(false);
    }
  }, [activityId, epoch, kapsam, accessToken, isGuest, authLoading]);

  useEffect(() => {
    if (!isOpen) return;
    setIsSubmitting(false);
    void load();
    return () => { sira.current++; };
  }, [isOpen, load]);

  useOneGelince(load, isOpen);

  const submitComment = useCallback(
    async (body: string, spoiler: boolean): Promise<{ ok: true; count: number | null } | { ok: false; askiMetni?: string | null; durumAnahtari?: ReturnType<typeof akisYazimHataAnahtari> }> => {
      if (!accessToken || isGuest || epoch !== oturumKusagi()) return { ok: false };
      setIsSubmitting(true);
      try {
        const { count } = await addComment(accessToken, activityId, body, spoiler);
        if (epoch !== oturumKusagi()) return { ok: false };
        await load();
        if (epoch !== oturumKusagi()) return { ok: false };
        if (count != null) useFeedStore.getState().patchActivity(activityId, { commentCount: count });
        return { ok: true, count };
      } catch (error: any) {
        if (epoch !== oturumKusagi()) return { ok: false };
        console.warn('[Feed] Yorum gönderilemedi:', error);
        // M613: askı reddi yorum satırında nedeniyle gösterilir.
        return { ok: false, askiMetni: hataAskiMetni(error), durumAnahtari: akisYazimHataAnahtari(error) };
      } finally {
        if (epoch === oturumKusagi()) setIsSubmitting(false);
      }
    },
    [accessToken, isGuest, epoch, activityId, load, t]
  );

  const removeComment = useCallback(async (commentId: string) => {
    if (!accessToken || isGuest || epoch !== oturumKusagi()) return null;
    try {
      const count = await deleteComment(accessToken, commentId);
      if (epoch !== oturumKusagi()) return null;
      setComments((list) => list.filter((c) => c.id !== commentId));
      if (count != null) useFeedStore.getState().patchActivity(activityId, { commentCount: count });
      return count;
    } catch (error) {
      if (epoch === oturumKusagi()) {
        notify(t('common:error'), t(akisYazimHataAnahtari(error) ?? 'feed:commentDeleteError'));
      }
      return null;
    }
  }, [accessToken, isGuest, epoch, activityId, t]);

  const gorunenYorumlar = veriKapsami === kapsam ? comments : [];
  const gorunenBegeniler = new Set<string>();
  const kartlar = gorunenYorumlar.flatMap((yorum) => {
    const begeni = begeniler.get(`comment:${yorum.id}`);
    if (begeni?.sayac === null) return [];
    if (begeni?.begendim ?? likedCommentIds.has(yorum.id)) gorunenBegeniler.add(yorum.id);
    return [begeni ? { ...yorum, likeCount: begeni.sayac } : yorum];
  });

  const toggleCommentLike = async (commentId: string) => {
    const yorum = kartlar.find((c) => c.id === commentId);
    if (yorum) await degistir('comment', commentId, gorunenBegeniler.has(commentId), yorum.likeCount);
  };

  return {
    comments: kartlar,
    isLoading,
    hasError,
    isSubmitting,
    myUserId: veriKapsami === kapsam ? myUserId : null,
    likedCommentIds: gorunenBegeniler,
    submitComment,
    removeComment,
    toggleCommentLike,
    refresh: async () => {
      await load();
    },
  };
}
