import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { MOBILE_PALETTE } from '../../constants/mobilePalette';
import { dilKodu } from '../../locales/diller';

/** Fragman uygulama dilinde değilse başlığın yanında sade dil etiketi (`EN`, `JA`); aynı dildeyse hiçbir şey. */
export default function FragmanDilRozeti({ dil }: { dil?: string | null }) {
  const { i18n } = useTranslation();
  if (!dil || dil === dilKodu(i18n.language)) return null;
  return (
    <View style={styles.rozet}>
      <Text style={styles.yazi}>{dil.toUpperCase()}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  rozet: {
    borderWidth: 1, borderColor: MOBILE_PALETTE.border, backgroundColor: MOBILE_PALETTE.raised,
    borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2, marginTop: 1,
  },
  yazi: { color: MOBILE_PALETTE.muted, fontSize: 11, fontWeight: '700', letterSpacing: 0.4 },
});
