import React from 'react';
import { Platform, Pressable, StyleSheet, Text, type StyleProp, type ViewStyle } from 'react-native';
import { nativeColor, nativeTint } from '../../constants/mobilePalette';

export const TEHLIKE = '#E07A73';

type Props = {
  etiket: string;
  onPress: () => void;
  kapali?: boolean;
  ikon?: React.ReactNode;
  /** true: yalnız ikon görünür; etiket ekran okuyucu adıdır. */
  sadeceIkon?: boolean;
  tur?: 'normal' | 'vurgu' | 'tehlike';
  style?: StyleProp<ViewStyle>;
};

/** Liste ekranlarının ortak düğmesi: yumuşak kenarlı hap; yalnız ikonlu biçim satır içi eylemler için. */
export default function ListeDugmesi({ etiket, onPress, kapali = false, ikon, sadeceIkon = false, tur = 'normal', style }: Props) {
  const yalnizIkon = !!ikon && sadeceIkon;
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ disabled: kapali }} disabled={kapali}
      accessibilityLabel={yalnizIkon ? etiket : undefined} onPress={onPress}
      hitSlop={yalnizIkon ? 6 : undefined}
      style={({ pressed }) => [styles.dugme, yalnizIkon && styles.ikonDugme, tur === 'vurgu' && styles.vurgu,
        tur === 'tehlike' && styles.tehlike, pressed && styles.basili, kapali && styles.pasif, style]}>
      {ikon}
      {!yalnizIkon && <Text style={[styles.metin, tur === 'tehlike' && { color: TEHLIKE }]}>{etiket}</Text>}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  dugme: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
    minHeight: 36, paddingHorizontal: 14, borderRadius: 18,
    backgroundColor: nativeColor('raised', '#1D2C3A'), borderWidth: 1, borderColor: nativeColor('border', '#263B4F'),
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as object) : null),
  },
  ikonDugme: { width: 34, minHeight: 34, paddingHorizontal: 0, borderRadius: 17 },
  vurgu: { backgroundColor: nativeColor('primary', '#0F4A80'), borderColor: nativeTint('steel', 0.35, 'rgba(140,165,181,0.35)') },
  tehlike: { backgroundColor: 'rgba(224,122,115,0.10)', borderColor: 'rgba(224,122,115,0.35)' },
  basili: { opacity: 0.75 },
  pasif: { opacity: 0.35 },
  metin: { color: nativeColor('text', '#E6E9E8'), fontSize: 13, fontWeight: '600' },
});
