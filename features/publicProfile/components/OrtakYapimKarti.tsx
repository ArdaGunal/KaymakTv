import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import MediaPoster from '../../../components/MediaPoster';
import { ChevronRight } from '../../../components/icons';
import { SECTION_PADDING_H, SECTION_SPACING } from '../../../components/profile/profileMetrics';
import { nativeColor } from '../../../constants/mobilePalette';
import type { YapimKarti } from '../../../utils/izlenenKart';

const AFIS_ADEDI = 3;

/** Özet'in başındaki kart: ikimizin de izlediği yapımlar. Dokununca tam liste açılır. */
export default function OrtakYapimKarti({ yapimlar, onPress }: { yapimlar: readonly YapimKarti[]; onPress: () => void }) {
  const { t } = useTranslation('media');
  const baslik = t('ortakYapim', { count: yapimlar.length });
  const ilkler = yapimlar.slice(0, AFIS_ADEDI);
  const adlar = ilkler.map((y) => y.title).filter(Boolean).join(', ');
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${baslik}. ${adlar}`}
      style={({ pressed }) => [styles.kart, pressed && styles.basili]}
    >
      <View style={styles.afisler}>
        {ilkler.map((y, i) => (
          <View key={y.key} style={[styles.afis, i > 0 && styles.binen, { zIndex: AFIS_ADEDI - i }]}>
            <MediaPoster tmdbId={y.tmdbId} type={y.tur} title={y.title} style={styles.gorsel} />
          </View>
        ))}
      </View>
      <View style={styles.metinler}>
        <Text style={styles.baslik} numberOfLines={1}>{baslik}</Text>
        <Text style={styles.adlar} numberOfLines={1}>{adlar}</Text>
      </View>
      <ChevronRight size={18} color={nativeColor('steel', '#60a5fa')} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  kart: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginHorizontal: SECTION_PADDING_H,
    marginBottom: SECTION_SPACING,
    padding: 12,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: nativeColor('border', '#263B4F'),
    backgroundColor: nativeColor('surface', '#15222E'),
  },
  basili: { opacity: 0.75 },
  afisler: { flexDirection: 'row' },
  afis: {
    width: 36,
    height: 54,
    borderRadius: 6,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: nativeColor('surface', '#15222E'),
    backgroundColor: nativeColor('raised', '#1D2C3A'),
  },
  binen: { marginLeft: -14 },
  gorsel: { width: '100%', height: '100%' },
  metinler: { flex: 1, gap: 2 },
  baslik: { color: nativeColor('text', '#E6E9E8'), fontSize: 15, fontWeight: '700' },
  adlar: { color: nativeColor('muted', '#9AAAB8'), fontSize: 12.5 },
});
