import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Image } from 'expo-image';
import { useTranslation } from 'react-i18next';
import { Play } from '../icons';
import { MOBILE_PALETTE } from '../../constants/mobilePalette';
import type { Fragman } from '../../utils/fragmanSec';
import { useFragmanAc } from '../../hooks/useFragmanAc';
import FragmanDilRozeti from '../fragman/FragmanDilRozeti';

interface MediaTrailerProps {
  fragman?: Fragman | null;
  /** Oynatıcı ekranında başlığın altında yazılır. */
  yapimAdi?: string | null;
  /** Dizi içerik alanı zaten 16 px yatay dolgu taşıyor. */
  noPadding?: boolean;
}

/**
 * Dar ekran fragmanı: sayfada YALNIZ kapak; dokununca `useFragmanAc` açar.
 */
export default function MediaTrailer({ fragman, yapimAdi, noPadding = false }: MediaTrailerProps) {
  const { t } = useTranslation('media');
  const fragmanAc = useFragmanAc();
  if (!fragman) return null;

  return (
    <View style={[styles.section, noPadding && styles.noPadding]}>
      <View style={styles.baslikSatiri}>
        <Text style={styles.title}>{t('trailer')}</Text>
        <FragmanDilRozeti dil={fragman.dil} />
      </View>
      <TouchableOpacity
        style={styles.card}
        activeOpacity={0.8}
        accessibilityRole="button"
        accessibilityLabel={t('fragmaniOynat')}
        onPress={() => fragmanAc(fragman, yapimAdi)}
      >
        <Image
          source={{ uri: `https://img.youtube.com/vi/${fragman.key}/hqdefault.jpg` }}
          style={styles.image}
          contentFit="cover"
          transition={200}
        />
        <View style={styles.overlay}>
          <View style={styles.oynat}>
            <Play color={MOBILE_PALETTE.text} size={26} fill={MOBILE_PALETTE.text} />
          </View>
        </View>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  section: { paddingHorizontal: 16, marginBottom: 24 },
  noPadding: { paddingHorizontal: 0 },
  baslikSatiri: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 12 },
  title: { color: MOBILE_PALETTE.text, fontSize: 18, fontWeight: 'bold' },
  card: { height: 180, width: '100%', borderRadius: 12, overflow: 'hidden', position: 'relative', backgroundColor: MOBILE_PALETTE.surface },
  image: { width: '100%', height: '100%' },
  overlay: {
    position: 'absolute', top: 0, left: 0, right: 0, bottom: 0,
    backgroundColor: 'rgba(0,0,0,0.18)', justifyContent: 'center', alignItems: 'center',
  },
  oynat: {
    width: 60, height: 60, borderRadius: 30, paddingLeft: 3,
    alignItems: 'center', justifyContent: 'center',
    backgroundColor: 'rgba(5,11,18,0.78)', borderWidth: 1, borderColor: 'rgba(230,233,232,0.22)',
  },
});
