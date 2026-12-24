import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import type { LucideIcon } from 'lucide-react-native';
import { MOBILE_PALETTE } from '../constants/mobilePalette';

interface BosDurumProps {
  Simge: LucideIcon;
  baslik: string;
  metin: string;
  /** Yapılacak bir şey varsa; yoksa düğme çıkmaz. */
  dugme?: { ad: string; onPress: () => void };
}

/** Boş liste görünümü: simge, başlık, açıklama ve isteğe bağlı düğme (Diziler, Filmler, Akış). */
export default function BosDurum({ Simge, baslik, metin, dugme }: BosDurumProps) {
  return (
    <View style={styles.kap}>
      <Simge size={36} color={MOBILE_PALETTE.steel} strokeWidth={1.6} />
      <Text style={styles.baslik}>{baslik}</Text>
      <Text style={styles.metin}>{metin}</Text>
      {dugme && (
        <TouchableOpacity style={styles.dugme} activeOpacity={0.8} accessibilityRole="button" onPress={dugme.onPress}>
          <Text style={styles.dugmeMetni}>{dugme.ad}</Text>
        </TouchableOpacity>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  kap: { alignItems: 'center', paddingTop: 88, paddingHorizontal: 40, gap: 8 },
  baslik: { color: MOBILE_PALETTE.text, fontSize: 16, fontWeight: '700', textAlign: 'center', marginTop: 6 },
  metin: { color: MOBILE_PALETTE.muted, fontSize: 13.5, lineHeight: 19, textAlign: 'center' },
  dugme: {
    marginTop: 14,
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: 24,
    borderRadius: 12,
    backgroundColor: MOBILE_PALETTE.primary,
  },
  dugmeMetni: { color: MOBILE_PALETTE.text, fontSize: 15, fontWeight: '700' },
});
