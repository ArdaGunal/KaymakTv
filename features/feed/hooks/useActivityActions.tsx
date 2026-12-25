import { useCallback, useState } from 'react';
import { usePaylasim } from '../../../hooks/usePaylasim';
import { confirmAsync, notify } from '../../../utils/confirmDialog';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { FeedActivity } from '../types';
import { useLibraryActions } from '../../../context/LibraryContext';
import { unwatchByEvent } from '../../../services/api/library';
import { bekleyenTraktiDusur, flushWatchedOutbox } from '../../../services/library/outbox/runtime';
import { useAuth } from '../../../context/AuthContext';
import { useMyUserId } from './useMyUserId';
import { useQuickBlock } from './useQuickBlock';
import { useFeedStore } from '../store/feedStore';
import { setActivityNote } from '../services/feedSocial';
import { akisYazimHataAnahtari } from '../services/akisYazimHatasi';
import { akisKartiniOku } from '../services/akisOku';
import { useAkisBegenisi } from './useAkisBegenisi';
import { hataAskiMetni } from '../../../services/kuralOnayiKapisi';
import {
  deleteActivitiesBulk,
  invalidateFeedCache,
  invalidateMediaReviewsCache,
} from '../services/feedApi';
import { oturumKusagi } from '../../../services/auth/sessionEpoch';
import { buildMediaHref } from '../utils/feedNavigation';
import { isUserPublished } from '../utils/activityKind';
import { parseEpisodeCode, useOpenEpisode } from './useOpenEpisode';

/**
 * C2 · Bir aktivitenin kullanıcı eylemleri — akış kartı (FeedCard), detay
 * sayfası ve sistem kartı penceresi AYNI davranışı paylaşsın diye tek yerde.
 * (Eskiden hepsi FeedCard'ın içindeydi; detay sayfası gelince üç kopya olurdu.)
 *
 * `onLocalPatch`: aktivite feedStore'da OLMAYABİLİR (paylaşım linki, profil
 * listesi). Store'a yama her zaman yapılır (varsa uygulanır, yoksa no-op);
 * çağıranın yerel kopyası da bu geri çağrıyla güncellenir.
 */
export function useActivityActions(
  activity: FeedActivity,
  options: { onLocalPatch?: (patch: Partial<FeedActivity>) => void; onCardIdChanged?: (id: string) => void } = {}
) {
  const { onLocalPatch, onCardIdChanged } = options;
  const { t } = useTranslation('feed');
  const paylasHedefi = usePaylasim();
  const router = useRouter();
  const { accessToken, isGuest } = useAuth();
  const { refreshLibrary } = useLibraryActions();
  const myUserId = useMyUserId();
  const { blockUserQuick } = useQuickBlock();
  const { openEpisode } = useOpenEpisode();

  const isOwnActivity = !!myUserId && myUserId === activity.user.id;
  const published = isUserPublished(activity);
  // Yorum yalnız kullanıcının yayınına (Worker `handleFeedComment` aynı kural).
  const canComment = published && !!accessToken && !isGuest;
  const izlemeNotu = published && (activity.activityType === 'watched_episode' || activity.activityType === 'watched_movie');
  const hasShow = activity.showId != null && activity.mediaType != null;

  const { begeniler, degistir, uye } = useAkisBegenisi();
  const begeni = begeniler.get(`activity:${activity.id}`);
  const canLike = published && uye && begeni?.sayac !== null;
  const isLikedByMe = begeni?.begendim ?? activity.isLikedByMe ?? false;
  const likeCount = begeni ? begeni.sayac : activity.likeCount;
  const [noteModalVisible, setNoteModalVisible] = useState(false);
  const [isSavingNote, setIsSavingNote] = useState(false);
  const [noteError, setNoteError] = useState<string | null>(null);
  const [reportModalVisible, setReportModalVisible] = useState(false);

  const patch = useCallback(
    (p: Partial<FeedActivity>) => {
      useFeedStore.getState().patchActivity(activity.id, p);
      onLocalPatch?.(p);
    },
    [activity.id, onLocalPatch]
  );

  const toggleLike = () => canLike
    ? degistir('activity', activity.id, isLikedByMe, likeCount)
    : Promise.resolve();

  const saveNote = async (note: string, spoiler: boolean) => {
    // Oturum yoksa sessiz dönmek «buton çalışmıyor» hissi veriyordu (AI_RULES).
    if (!accessToken || isGuest || !isOwnActivity) {
      setNoteError(t('noteSaveAuthError', 'Oturumun bulunamadı, tekrar giriş yap.'));
      return;
    }
    if (isSavingNote) return;
    const epoch = oturumKusagi();
    setIsSavingNote(true);
    setNoteError(null);
    try {
      const metin = note.trim() || null;
      if (!metin && !izlemeNotu) return;
      if (!metin && izlemeNotu) {
        const guncel = await akisKartiniOku(activity.id, false);
        if (epoch !== oturumKusagi()) return;
        if (!guncel || guncel.kartTuru !== 'gonderi' || guncel.id !== activity.id) throw { durum: 404 };
        if ((guncel.commentCount > 0 || guncel.likeCount > 0) && !await confirmAsync(
          t('noteDeleteTitle'), t('noteDeleteText'), t('common:delete'), t('common:cancel'),
        )) return;
      }
      if (epoch !== oturumKusagi()) return;
      const saved = await setActivityNote(accessToken, activity.id, metin, spoiler);
      // ⚠️ activityAt BİLİNÇLİ OLARAK yamanmıyor — kart kronolojik yerinde kalır.
      if (epoch !== oturumKusagi()) return;
      if (saved.id === activity.id && published && saved.note !== null) {
        patch({ note: saved.note, noteSpoiler: saved.noteSpoiler });
        if (activity.activityType === 'reviewed' && activity.showId != null && activity.mediaType) {
          invalidateMediaReviewsCache(activity.showId, activity.mediaType, activity.episodeNumber);
        }
      } else {
        if (saved.id !== activity.id) useFeedStore.getState().removeActivity(activity.id);
        invalidateFeedCache();
        if (saved.id !== activity.id) onCardIdChanged?.(saved.id);
      }
      setNoteModalVisible(false);
    } catch (error: any) {
      if (epoch !== oturumKusagi()) return;
      console.warn('[Feed] Not kaydedilemedi:', error);
      // M613: askı reddi nedeniyle gösterilir.
      const anahtar = akisYazimHataAnahtari(error);
      setNoteError(hataAskiMetni(error) ?? (anahtar ? t(anahtar) : t('noteSaveError', 'Alıntı kaydedilemedi, tekrar dene.')));
    } finally {
      if (epoch === oturumKusagi()) setIsSavingNote(false);
    }
  };

  const share = useCallback(async () => {
    if (!published) return;
    await paylasHedefi({ tur: 'activity', id: activity.id }, t('shareActivityMsg'));
  }, [paylasHedefi, published, activity.id, t]);

  // Takip durumu kanonik slug ile anahtarlı ama rota kullanıcı adıyla çözülüyor
  // (bkz. eski FeedCard notu) — davranış aynen korunur.
  const openProfile = useCallback(() => {
    router.push(`/user/${activity.user.username}`);
  }, [router, activity.user.username]);

  const openMedia = useCallback(() => {
    if (!hasShow) return;
    router.push(buildMediaHref({ showId: activity.showId!, mediaType: activity.mediaType!, tmdbId: activity.tmdbId }) as any);
  }, [router, hasShow, activity.showId, activity.mediaType, activity.tmdbId]);

  /** C2 · Yayın → tam ekran detay; `yorum` true ise yorum kutusu odaklı açılır. */
  const openDetail = useCallback(
    (yorum = false) => {
      router.push((`/activity/${activity.id}` + (yorum ? '?yorum=1' : '')) as any);
    },
    [router, activity.id]
  );

  /**
   * C3 · Detay sayfasından KENDİ yayınını sil. Akıştaki silmeyle AYNI uç
   * (`/feed/delete`, hard delete + tombstone); kart iyimser kaldırılır, hata
   * olursa geri konur. Profil listesi, akış önbelleği ve (incelemeyse) yapım
   * sayfasının inceleme önbelleği de tazelenir — geri dönünce eski kart
   * görünmesin. true = silindi (çağıran sayfadan çıkar).
   */
  const deleteOwn = useCallback(async (): Promise<boolean> => {
    if (!isOwnActivity || !accessToken || isGuest) return false;
    const epoch = oturumKusagi();
    try {
      await deleteActivitiesBulk(accessToken, [activity.id]);
      if (epoch !== oturumKusagi()) return false;
      if (activity.activityType === 'reviewed' && activity.showId != null && activity.mediaType) {
        invalidateMediaReviewsCache(activity.showId, activity.mediaType, activity.episodeNumber);
      }
      return true;
    } catch (error) {
      if (epoch !== oturumKusagi()) return false;
      console.warn('[Feed] Aktivite silinemedi:', error);
      notify(
        t('common:error', 'Hata'),
        t(akisYazimHataAnahtari(error) ?? 'media:activityDeleteError')
      );
      return false;
    }
  }, [isOwnActivity, accessToken, isGuest, activity, t]);

  /**
   * C4 · Kişinin YAZISINA dokunma (kullanıcı kararı: «yoruma basınca yoruma gider;
   * gönderiye basınca kart detayı açılır»). İnceleme yapım sayfasının yorum
   * bölümünde yaşar → oraya `?yorum=<id>` ile gidilir, sayfa kaydırıp vurgular.
   * Gönderi/alıntı/puan yazısı yapım sayfasında YOK — onun «yorumu» detay
   * sayfasındadır, oraya gidilir. Bölüm incelemesinde bölüm kimliği çözülür
   * (bkz. useOpenEpisode); çözülemezse dizi sayfası.
   */
  const openText = useCallback(() => {
    if (activity.activityType !== 'reviewed' || !hasShow) return openDetail();
    if (activity.episodeNumber) {
      const diziHref = buildMediaHref({ showId: activity.showId!, mediaType: 'show', tmdbId: activity.tmdbId });
      const diziyeGit = () => router.push((diziHref + yorumEki(activity, diziHref.includes('?'))) as any);
      return void openEpisode(activity, diziyeGit, { yorum: activity.id });
    }
    const href = buildMediaHref({ showId: activity.showId!, mediaType: activity.mediaType!, tmdbId: activity.tmdbId });
    router.push((href + yorumEki(activity, href.includes('?'))) as any);
  }, [activity, hasShow, openDetail, openEpisode, router]);

  /** CardMenu'ye verilecek eylemler — `onDelete` çağıranın (silme yolu ekrana göre değişir). */
  // Silme onayı türüne göre (DIL-05). Kart menüsü ve detay AYNI metni kullanır —
  // eskiden yalnız detayda vardı, akış kartında gönderi silerken «Aktiviteyi Sil» yazıyordu.
  const deleteConfirm =
    activity.activityType === 'reviewed'
      ? { title: t('reviewDeleteConfirmTitle', 'İncelemeyi Sil'), message: t('reviewDeleteConfirmMessage', 'Bu incelemeyi silmek istediğine emin misin? Bu işlem geri alınamaz.') }
      : activity.activityType === 'posted'
        ? { title: t('postDeleteConfirmTitle', 'Gönderiyi Sil'), message: t('postDeleteConfirmMessage', 'Bu gönderiyi silmek istediğine emin misin? Bu işlem geri alınamaz.') }
        : undefined;

  const olayId = (activity.activityType === 'watched_episode' || activity.activityType === 'watched_movie')
    ? (published ? activity.kaynakOlayId : activity.id) : undefined;
  const deleteWatch = async () => {
    if (!isOwnActivity || !accessToken || isGuest || !olayId) return;
    const epoch = oturumKusagi();
    if (!await confirmAsync(t('deleteWatchTitle'), t('deleteWatchText'), t('common:delete'), t('common:cancel'))
        || epoch !== oturumKusagi()) return;
    try {
      await flushWatchedOutbox();
      if (epoch !== oturumKusagi()) return;
      await unwatchByEvent(olayId);
      if (epoch !== oturumKusagi()) return;
      if (activity.showId) void bekleyenTraktiDusur({
        mediaType: activity.activityType === 'watched_movie' ? 'movie' : 'show', mediaId: activity.showId,
        ...parseEpisodeCode(activity.episodeNumber), watchedAt: activity.activityAt,
      });
      invalidateFeedCache();
      await refreshLibrary().catch((error) => console.warn('[Kütüphane] Yenileme tamamlanamadı:', error));
      return epoch === oturumKusagi();
    } catch (error) {
      if (epoch === oturumKusagi()) notify(t('common:error'), t(akisYazimHataAnahtari(error) ?? 'feed:deleteWatchError'));
    }
  };

  const menuProps = {
    deleteConfirm,
    onDeleteWatch: isOwnActivity && olayId ? deleteWatch : undefined,
    onEdit: isOwnActivity && activity.activityType !== 'rated' ? () => setNoteModalVisible(true) : undefined,
    onShare: published ? share : undefined,
    onReport: canComment && !isGuest && !isOwnActivity ? () => setReportModalVisible(true) : undefined,
    onBlock:
      !isOwnActivity && accessToken && !isGuest
        ? () => blockUserQuick({ userId: activity.user.id })
        : undefined,
  };

  const noteEditor = menuProps.onEdit ? {
    visible: noteModalVisible,
    initialNote: activity.note ?? '',
    initialSpoiler: !!activity.noteSpoiler,
    allowEmpty: izlemeNotu,
    saving: isSavingNote,
    error: noteError,
    onSave: saveNote,
    onCancel: () => {
      setNoteError(null);
      setNoteModalVisible(false);
    },
  } : null;
  const reportEditor = menuProps.onReport ? {
    visible: reportModalVisible,
    targetType: 'activity' as const,
    targetId: activity.id,
    onClose: () => setReportModalVisible(false),
  } : null;

  return {
    isOwnActivity,
    published,
    canComment,
    hasShow,
    canLike, isLikedByMe, likeCount,
    toggleLike,
    share,
    openProfile,
    openMedia,
    openDetail,
    openNoteEditor: () => setNoteModalVisible(true),
    openText,
    deleteOwn,
    /** Store + çağıranın yerel kopyasına kısmi yama (C3 puan düzenleme). */
    patch,
    menuProps,
    noteEditor,
    reportEditor,
  };
}

/** `?yorum=<id>` ya da `&yorum=<id>` — yapım sayfasının kaydırma parametresi. */
function yorumEki(a: Pick<FeedActivity, 'id'>, sorguVar: boolean): string {
  return `${sorguVar ? '&' : '?'}yorum=${encodeURIComponent(a.id)}`;
}
