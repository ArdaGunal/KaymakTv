import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { nativeColor } from '../../constants/mobilePalette';
import { List as ListIcon } from '../icons';
import type { ListeOzeti } from '../../services/api/kaymakListeler';
import ListeMetni from '../lists/ListeMetni';

export default function ListCard({ data, cardWidth = 132, cardHeight = 142, gap = 10 }: {
  data: ListeOzeti; cardWidth?: number; cardHeight?: number; gap?: number;
}) {
  const router = useRouter();
  return (
    <Pressable onPress={() => router.push({ pathname: '/list/[id]', params: { id: data.id } })}
      accessibilityRole="link" style={[styles.kart, { width: cardWidth, minHeight: Math.min(cardHeight, 180), marginRight: gap }]}>
      <View style={styles.kapak}><ListIcon size={27} color={nativeColor('steel', '#60a5fa')} /></View>
      <ListeMetni style={styles.ad} numberOfLines={2}>{data.ad}</ListeMetni>
      <Text style={styles.ad}>{data.oge_sayisi}</Text>
    </Pressable>
  );
}
const styles = StyleSheet.create({
  kart: { backgroundColor: nativeColor('surface', '#172033'), borderRadius: 12, padding: 10, gap: 5 },
  kapak: { minHeight: 42, flex: 1, justifyContent: 'center', alignItems: 'center' },
  ad: { color: nativeColor('text', '#fff') },
});
