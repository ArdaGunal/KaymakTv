import React from 'react';
import { View, StyleSheet } from 'react-native';
import ScreenHeader from '../ScreenHeader';

// Diziler ve Filmler sekmelerinin başlığı: Akış · Keşfet · Profil ile AYNI
// başlık satırı (v1.0.4 UI, 2026-12-21). Sekme seçici ve sayfalar
// `KutuphaneSayfalari`'nda; misafir / Trakt'sız boş durumda yalnız bu görünür,
// başlık yine aynı noktada durur.

export default function KutuphaneUstu({ baslik }: { baslik: string }) {
  return (
    <View style={styles.blok}>
      <ScreenHeader title={baslik} />
    </View>
  );
}

const styles = StyleSheet.create({
  blok: {
    paddingHorizontal: 16,
  },
});
