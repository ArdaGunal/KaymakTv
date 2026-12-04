import { useTranslation } from 'react-i18next';
import { discardFailedWatchedOutbox } from '../services/library/outbox/runtime';
import { oturumKorumasiniAl } from '../services/auth/sessionEpoch';
import { useWatchedOutboxStore } from '../store/watchedOutboxStore';
import { confirmAsync } from '../utils/confirmDialog';

export function useWatchedOutboxDiscard() {
  const { t } = useTranslation('common');
  return async () => {
    const { ready, failedIds } = useWatchedOutboxStore.getState();
    if (!ready || !failedIds.length) return;
    const guncel = oturumKorumasiniAl();
    const onay = await confirmAsync(t('watchedDiscardTitle'),
      t('watchedDiscardText', { count: failedIds.length }), t('watchedDiscard'), t('cancel'));
    if (onay && guncel()) await discardFailedWatchedOutbox(failedIds);
  };
}
