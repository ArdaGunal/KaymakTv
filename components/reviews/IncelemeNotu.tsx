import React from 'react';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Snackbar from '../Snackbar';
import type { useScrollToComment } from '../../hooks/useScrollToComment';

/** Üç nokta menüsünden yazılan inceleme yayınlanınca: sayfa yerinde kalır, isteyen «Göster»le iner. */
export default function IncelemeNotu({ not }: { not: ReturnType<typeof useScrollToComment>['yayinNotu'] }) {
  const { t } = useTranslation('media');
  const insets = useSafeAreaInsets();
  return (
    <Snackbar
      visible={not.gorunur}
      message={t('incelemeYayinlandi')}
      actionText={t('ilkTakipGoster')}
      onAction={not.goster}
      onDismiss={not.kapat}
      duration={5000}
      altBosluk={insets.bottom + 24}
    />
  );
}
