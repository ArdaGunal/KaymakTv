import React from 'react';
import { StyleSheet, Text, TouchableOpacity } from 'react-native';
import { useTranslation } from 'react-i18next';
import { nativeColor } from '../constants/mobilePalette';

export default function SpoilerDugmesi({ onPress, disabled }: { onPress: () => void; disabled?: boolean }) {
  const { t } = useTranslation('feed');
  return (
    <TouchableOpacity onPress={onPress} disabled={disabled} accessibilityRole="button"
      accessibilityState={{ disabled }} accessibilityLabel={t('inlineSpoilerInsertLabel')} style={styles.dugme}>
      <Text style={[styles.yazi, disabled && styles.pasif]}>{t('inlineSpoilerInsert')}</Text>
    </TouchableOpacity>
  );
}

export function SpoilerUyarisi({ gorunur, degismedi }: { gorunur: boolean; degismedi: boolean }) {
  const { t } = useTranslation('feed');
  return (
    <>
      {gorunur && <Text accessibilityLiveRegion="polite" style={styles.uyari}>{t('inlineSpoilerUnmatched')}</Text>}
      {degismedi && <Text accessibilityLiveRegion="polite" style={styles.uyari}>{t('inlineSpoilerCannotInsert')}</Text>}
    </>
  );
}

const styles = StyleSheet.create({
  dugme: { alignSelf: 'flex-start', paddingHorizontal: 8, minHeight: 36, justifyContent: 'center' },
  yazi: { fontSize: 12, fontWeight: '700', color: nativeColor('steel', '#60a5fa') },
  pasif: { opacity: 0.5 },
  uyari: { color: nativeColor('muted', '#94a3b8'), fontSize: 12, marginTop: 4 },
});
