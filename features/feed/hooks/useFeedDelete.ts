import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { akisYazimHataAnahtari } from '../services/akisYazimHatasi';
import { notify } from '../../../utils/confirmDialog';
import { useAuth } from '../../../context/AuthContext';
import { deleteActivitiesBulk, invalidateMediaReviewsCache } from '../services/feedApi';
import { oturumKusagi } from '../../../services/auth/sessionEpoch';
import { useMyUserId } from './useMyUserId';
import { resolveRawActivityIds } from '../utils/resolveRawActivityIds';
import { FeedItem, isMarathonActivity } from '../types';

export function useFeedDelete(): (item: FeedItem) => Promise<boolean> {
  const { accessToken, isGuest } = useAuth();
  const myUserId = useMyUserId();
  const { t } = useTranslation(['media', 'common']);

  return useCallback(
    async (item: FeedItem) => {
      if (!accessToken || isGuest || item.user.id !== myUserId) {
        notify(
          t('activityDeleteGuestTitle', 'Giriş Gerekli'),
          t('activityDeleteGuestText', 'Bu işlem için Trakt hesabınızla giriş yapmış olmanız gerekir.')
        );
        return false;
      }

      const rawIds = resolveRawActivityIds(item);
      const epoch = oturumKusagi();
      try {
        await deleteActivitiesBulk(accessToken, rawIds);
        if (epoch !== oturumKusagi()) return false;
        if (!isMarathonActivity(item) && item.activityType === "reviewed" && item.showId != null && item.mediaType) {
          invalidateMediaReviewsCache(item.showId, item.mediaType, item.episodeNumber);
        }
        return true;
      } catch (error) {
        if (epoch !== oturumKusagi()) return false;
        console.warn('[Feed] Aktivite silinemedi:', error);
        notify(
          t('common:error'),
          t(akisYazimHataAnahtari(error) ?? 'media:activityDeleteError')
        );
        return false;
      }
    },
    [accessToken, isGuest, myUserId, t]
  );
}
