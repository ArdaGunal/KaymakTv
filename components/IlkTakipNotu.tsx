import React from 'react';
import { useWindowDimensions } from 'react-native';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Snackbar from './Snackbar';
import { useIlkTakipStore } from '../store/ilkTakipStore';

/** Hesabın ilk takibinden sonra bir kez: «nereye eklendi?» Kural `utils/ilkTakip.ts`'te. */
export default function IlkTakipNotu() {
  const { t } = useTranslation('media');
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const tur = useIlkTakipStore((s) => s.gosterilen);
  const kapat = useIlkTakipStore((s) => s.kapat);

  // Masaüstünde yan menü hep görünür; not telefon düzeni içindir.
  if (!tur || width >= 768) return null;
  return (
    <Snackbar
      visible
      message={t(tur === 'show' ? 'ilkTakipDizi' : 'ilkTakipFilm')}
      actionText={t('ilkTakipGoster')}
      onAction={() => router.navigate({
        pathname: tur === 'show' ? '/(protected)/(tabs)/shows' : '/(protected)/(tabs)/movies',
        params: { tab: 'izleme' },
      })}
      onDismiss={kapat}
      duration={7000}
      altBosluk={insets.bottom + 84}
    />
  );
}
