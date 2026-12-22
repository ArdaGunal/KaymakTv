import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { nativeColor } from '../../constants/mobilePalette';

/** Elle yeniden deneme. Bağlantı geri gelince kancalar zaten kendiliğinden dener. */
export function TekrarDeneDugmesi({ onPress }: { onPress: () => void }) {
  const { t } = useTranslation('common');
  return (
    <TouchableOpacity onPress={onPress} activeOpacity={0.7} accessibilityRole="button" hitSlop={14}>
      <Text style={styles.eylem}>{t('common:retry')}</Text>
    </TouchableOpacity>
  );
}

/**
 * Ayar bölümünün altındaki «okunamadı» satırı. Okunamayan ayar varsayılan değeriyle
 * GÖSTERİLMEZ: gizli hesabı olan kişi bağlantısızken anahtarı «kapalı» görüyordu.
 */
export default function OkunamadiNotu({ onRetry }: { onRetry: () => void }) {
  const { t } = useTranslation('settings');
  return (
    <View style={styles.satir} accessibilityLiveRegion="polite">
      <Text style={styles.metin}>{t('settings:ayarOkunamadi')}</Text>
      <TekrarDeneDugmesi onPress={onRetry} />
    </View>
  );
}

const styles = StyleSheet.create({
  satir: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 8, paddingHorizontal: 4 },
  metin: { flex: 1, color: nativeColor('muted', '#8c90a0'), fontSize: 12, lineHeight: 16 },
  eylem: { color: nativeColor('steel', '#60a5fa'), fontSize: 13, fontWeight: '700' },
});
