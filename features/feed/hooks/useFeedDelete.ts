import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { akisYazimHataAnahtari } from '../services/akisYazimHatasi';
import { notify } from '../../../utils/confirmDialog';
import { useAuth } from '../../../context/AuthContext';
import { deleteActivitiesBulk } from '../services/feedApi';
import { oturumKusagi } from '../../../services/auth/oturumDenetimi';
import { useMyUserId } from './useMyUserId';
import { resolveRawActivityIds } from '../utils/resolveRawActivityIds';
import { FeedItem } from '../types';

export function useFeedDelete(): (item: FeedItem) => Promise<void> {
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
        return;
      }

      const rawIds = resolveRawActivityIds(item);
      const epoch = oturumKusagi();
      try {
        await deleteActivitiesBulk(accessToken, rawIds);
      } catch (error) {
        if (epoch !== oturumKusagi()) return;
        console.warn('[Feed] Aktivite silinemedi:', error);
        notify(
          t('common:error'),
          t(akisYazimHataAnahtari(error) ?? 'media:activityDeleteError')
        );
      }
    },
    [accessToken, isGuest, myUserId, t]
  );
}
