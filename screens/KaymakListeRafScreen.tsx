import React from 'react';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useAppBack } from '../hooks/useAppBack';
import { nativeColor } from '../constants/mobilePalette';
import { SettingsHeader } from '../components/settings/SettingsHeader';
import KaymakListeRafi from '../components/lists/KaymakListeRafi';

export default function KaymakListeRafScreen() {
  const { t } = useTranslation('media');
  const geri = useAppBack();
  return <SafeAreaView style={{ flex: 1, backgroundColor: nativeColor('background', '#0b1220') }}>
    <SettingsHeader title={t('myLists')} isDesktop={false} onBack={geri} />
    <KaymakListeRafi tam />
  </SafeAreaView>;
}
