import React from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { nativeColor } from '../../constants/mobilePalette';
import type { ListeOzeti } from '../../services/api/kaymakListeler';
import ListeKapak from '../lists/ListeKapak';
import ListeMetni from '../lists/ListeMetni';

const IC_BOSLUK = 8;
export const LISTE_KARTI_GENISLIGI = 164;

/** Raf liste kartı: dinamik kapak (afiş şeridi), ad ve «N yapım»; dokununca liste detayı. */
export default function ListCard({ data, cardWidth = LISTE_KARTI_GENISLIGI, gap = 12 }: {
  data: ListeOzeti; cardWidth?: number; cardHeight?: number; gap?: number;
}) {
  const router = useRouter();
  const { t } = useTranslation('media');
  const kapakG = cardWidth - IC_BOSLUK * 2;
  return (
    <Pressable onPress={() => router.push({ pathname: '/list/[id]', params: { id: data.id } })}
      accessibilityRole="link" accessibilityLabel={`${data.ad}, ${t('yapimSayisi', { count: data.oge_sayisi })}`}
      style={({ pressed }) => [styles.kart, { width: cardWidth, marginRight: gap }, pressed && styles.basili]}>
      <ListeKapak kapaklar={data.kapaklar ?? []} genislik={kapakG} yukseklik={Math.round(kapakG * 0.66)}
        gizli={data.gizlilik !== 'herkes'} gizliEtiketi={t('listeGizli')} />
      <View style={styles.metinler}>
        <ListeMetni style={styles.ad} numberOfLines={1}>{data.ad}</ListeMetni>
        <Text style={styles.sayi} numberOfLines={1}>{t('yapimSayisi', { count: data.oge_sayisi })}</Text>
      </View>
    </Pressable>
  );
}
const styles = StyleSheet.create({
  kart: {
    backgroundColor: nativeColor('surface', '#15222E'), borderRadius: 16, padding: IC_BOSLUK, gap: 8,
    borderWidth: 1, borderColor: nativeColor('border', '#263B4F'),
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as object) : null),
  },
  basili: { opacity: 0.75 },
  metinler: { gap: 2, paddingHorizontal: 2, paddingBottom: 2 },
  ad: { color: nativeColor('text', '#E6E9E8'), fontSize: 14, fontWeight: '700' },
  sayi: { color: nativeColor('muted', '#9AAAB8'), fontSize: 12 },
});
