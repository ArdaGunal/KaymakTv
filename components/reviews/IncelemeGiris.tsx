import React from 'react';
import { StyleSheet, Text, TouchableOpacity } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useRouter } from 'expo-router';
import Avatar from '../Avatar';
import { ChevronRight, LogIn } from '../icons';
import { MOBILE_PALETTE } from '../../constants/mobilePalette';
import { useAuth } from '../../context/AuthContext';

/** Kendi incelemem yokken: dokununca yazma penceresini açan satır. */
export function IncelemeYazSatiri({ soru, onPress, disabled }: { soru: string; onPress: () => void; disabled: boolean }) {
  const { myAvatarUrl, myUsername } = useAuth();
  return (
    <TouchableOpacity style={styles.satir} onPress={onPress} disabled={disabled} activeOpacity={0.8} accessibilityRole="button">
      <Avatar url={myAvatarUrl} ad={myUsername} size={32} />
      <Text style={styles.yazi} numberOfLines={1}>{soru}</Text>
    </TouchableOpacity>
  );
}

/** Misafir listeyi okuyamaz; «kimse yazmadı» demek yanlış olurdu, giriş yolu gösterilir. */
export function IncelemeGirisNotu() {
  const { t } = useTranslation('media');
  const router = useRouter();
  return (
    <TouchableOpacity style={styles.satir} onPress={() => router.push('/(public)/settings')} activeOpacity={0.8} accessibilityRole="button">
      <LogIn size={18} color={MOBILE_PALETTE.steel} />
      <Text style={styles.yazi}>{t('incelemeGirisNotu')}</Text>
      <ChevronRight size={18} color={MOBILE_PALETTE.mutedDeep} />
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  satir: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 54,
    paddingHorizontal: 12,
    paddingVertical: 10,
    backgroundColor: MOBILE_PALETTE.surface,
    borderWidth: 1,
    borderColor: MOBILE_PALETTE.border,
    borderRadius: 14,
  },
  yazi: { flex: 1, color: MOBILE_PALETTE.muted, fontSize: 14 },
});
