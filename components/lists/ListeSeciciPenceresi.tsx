import React from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { nativeColor } from '../../constants/mobilePalette';
import { useKlavyeKacinma } from '../../hooks/useKlavyeKacinma';
import { X } from '../icons';
import ListeDugmesi from './ListeDugmesi';

export default function ListeSeciciPenceresi({ baslik, kapatEtiketi, kapat, mesgul, children, alt }: {
  baslik: string;
  kapatEtiketi: string;
  kapat: () => void;
  mesgul: boolean;
  children: React.ReactNode;
  alt?: React.ReactNode;
}) {
  const insets = useSafeAreaInsets();
  const dikeyBosluk = Math.max(insets.top, insets.bottom, 16);
  const yatayBosluk = Math.max(insets.left, insets.right, 16);
  const klavye = useKlavyeKacinma(dikeyBosluk);
  const kapatIstegi = () => { if (!mesgul) kapat(); };

  return (
    <Modal transparent animationType="fade" statusBarTranslucent navigationBarTranslucent
      aria-label={baslik} onRequestClose={kapatIstegi}>
      <View style={[styles.dis, { paddingVertical: dikeyBosluk, paddingHorizontal: yatayBosluk }]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={kapatIstegi} disabled={mesgul}
          accessible={false} aria-hidden importantForAccessibility="no" tabIndex={-1} />
        <View accessibilityViewIsModal onLayout={klavye.onLayout} style={[styles.kart, klavye.stil]}>
          <View style={styles.ust}>
            <Text accessibilityRole="header" style={styles.baslik}>{baslik}</Text>
            <ListeDugmesi sadeceIkon etiket={kapatEtiketi} onPress={kapatIstegi} kapali={mesgul}
              ikon={<X size={19} color={nativeColor('text', '#E6E9E8')} />} style={styles.kapat} />
          </View>
          <ScrollView style={styles.kaydirma} contentContainerStyle={styles.govde} keyboardShouldPersistTaps="handled">
            {children}
          </ScrollView>
          {alt}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  dis: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: 'rgba(5,12,20,0.68)' },
  kart: {
    width: '100%', maxWidth: 448, maxHeight: '100%', flexShrink: 1,
    backgroundColor: nativeColor('surface', '#15222E'),
    borderRadius: 22, borderWidth: 1, borderColor: nativeColor('border', '#263B4F'), overflow: 'hidden',
  },
  ust: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 8 },
  baslik: { flex: 1, fontSize: 20, fontWeight: '800', color: nativeColor('text', '#E6E9E8') },
  kapat: { width: 44, minHeight: 44, borderRadius: 22, backgroundColor: 'transparent', borderWidth: 0 },
  kaydirma: { flexGrow: 0, flexShrink: 1 },
  govde: { paddingHorizontal: 16, paddingBottom: 12, gap: 10 },
});
