import React, { type ReactNode } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { nativeColor } from '../../constants/mobilePalette';
import type { ParcaDurum } from '../../hooks/useDetayParcalari';
import { TekrarDeneDugmesi } from '../settings/OkunamadiNotu';

export default function ParcaDurumu({ baslik, durum, yenile, children }: {
  baslik: string;
  durum: ParcaDurum;
  yenile: () => void;
  children: ReactNode;
}) {
  const { t } = useTranslation('media');
  if (durum === 'tamam') return <>{children}</>;
  return (
    <View style={styles.bolum} accessibilityLiveRegion="polite">
      <Text style={styles.baslik}>{baslik}</Text>
      {durum === 'yukleniyor' ? <ActivityIndicator size="small" /> : (
        <View style={styles.satir}>
          <Text style={styles.metin}>{t('media:parcaYuklenemedi')}</Text>
          <TekrarDeneDugmesi onPress={yenile} />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  bolum: { paddingHorizontal: 16, paddingVertical: 12, alignItems: 'flex-start', gap: 8 },
  baslik: { fontSize: 18, fontWeight: '700', color: nativeColor('text', '#fff') },
  satir: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  metin: { color: nativeColor('muted', '#8c90a0') },
});
