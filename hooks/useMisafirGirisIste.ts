import { useRef } from 'react';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { confirmAsync } from '../utils/confirmDialog';
import { oturumKorumasiniAl } from '../services/auth/sessionEpoch';

/** Keşfet'te misafir için yalnızca giriş yolunu açar. Ekleme isteğini saklamaz. */
export function useMisafirGirisIste() {
  const router = useRouter();
  const { t } = useTranslation('common');
  const bekliyor = useRef(false);

  return async () => {
    if (bekliyor.current) return;
    bekliyor.current = true;
    const guncel = oturumKorumasiniAl();
    try {
      const kabul = await confirmAsync(
        t('guestWatchlistTitle'), t('guestWatchlistMessage'),
        t('guestWatchlistLogin'), t('guestWatchlistCancel'),
        { destructive: false }
      );
      if (kabul && guncel()) router.push('/(public)/settings');
    } finally {
      bekliyor.current = false;
    }
  };
}
