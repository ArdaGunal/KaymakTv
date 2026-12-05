import React from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { nativeColor, nativeTint } from '../../constants/mobilePalette';
import { List as ListIcon, Lock } from '../icons';
import type { ListeOzeti } from '../../services/api/kaymakListeler';
import ListeMetni from '../lists/ListeMetni';

const STEEL = nativeColor('steel', '#8CA5B5');

/** Profil/raf liste kartı: kapak alanı (ikon + gizlilik rozeti), ad ve içerik sayısı; dokununca listeyi açar. */
export default function ListCard({ data, cardWidth = 132, cardHeight = 142, gap = 10 }: {
  data: ListeOzeti; cardWidth?: number; cardHeight?: number; gap?: number;
}) {
  const router = useRouter();
  const { t } = useTranslation('media');
  const gizli = data.gizlilik !== 'herkes';
  return (
    <Pressable onPress={() => router.push({ pathname: '/list/[id]', params: { id: data.id } })}
      accessibilityRole="link"
      style={({ pressed }) => [styles.kart, { width: cardWidth, minHeight: Math.min(cardHeight, 180), marginRight: gap },
        pressed && styles.basili]}>
      <View style={styles.kapak}>
        <ListIcon size={26} color={STEEL} />
        {gizli && <View style={styles.kilit} accessibilityLabel={t('listeGizli')}><Lock size={11} color={STEEL} /></View>}
      </View>
      <View style={styles.metinler}>
        <ListeMetni style={styles.ad} numberOfLines={2}>{data.ad}</ListeMetni>
        <Text style={styles.sayi} numberOfLines={1}>{t('itemsCount', { count: data.oge_sayisi })}</Text>
      </View>
    </Pressable>
  );
}
const styles = StyleSheet.create({
  kart: {
    backgroundColor: nativeColor('surface', '#15222E'), borderRadius: 16, padding: 8, gap: 8,
    borderWidth: 1, borderColor: nativeColor('border', '#263B4F'),
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as object) : null),
  },
  basili: { opacity: 0.75 },
  kapak: {
    flex: 1, minHeight: 56, borderRadius: 11, justifyContent: 'center', alignItems: 'center',
    backgroundColor: nativeTint('primary', 0.32, 'rgba(15,74,128,0.32)'),
  },
  kilit: {
    position: 'absolute', top: 6, right: 6, width: 20, height: 20, borderRadius: 10,
    alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(12,29,43,0.7)',
  },
  metinler: { gap: 2, paddingHorizontal: 2, paddingBottom: 2 },
  ad: { color: nativeColor('text', '#E6E9E8'), fontSize: 14, fontWeight: '700' },
  sayi: { color: nativeColor('muted', '#9AAAB8'), fontSize: 12 },
});
