import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Users, X } from '../../../components/icons';
import { MOBILE_PALETTE } from '../../../constants/mobilePalette';
import { useTakipDaveti } from '../hooks/useTakipDaveti';

/** Boş akıştaki davetin (`FeedListEmpty`) kartların üstünde duran ince hali; × ile kalıcı kapanır. */
export default function TakipDavetKarti({ onTopluluk }: { onTopluluk: () => void }) {
  const { t } = useTranslation(['feed', 'common']);
  const { gorunur, kapat } = useTakipDaveti();
  if (!gorunur) return null;
  return (
    <View style={styles.kart}>
      <TouchableOpacity style={styles.govde} onPress={onTopluluk} activeOpacity={0.75} accessibilityRole="button">
        <Users size={20} color={MOBILE_PALETTE.steel} strokeWidth={1.8} />
        <View style={styles.yazi}>
          <Text style={styles.baslik}>{t('feed:noFollowingTitle')}</Text>
          <Text style={styles.baglanti}>{t('feed:noFollowingButton')}</Text>
        </View>
      </TouchableOpacity>
      <TouchableOpacity
        style={styles.kapat}
        onPress={kapat}
        activeOpacity={0.6}
        accessibilityRole="button"
        accessibilityLabel={t('common:close')}
      >
        <X size={16} color={MOBILE_PALETTE.muted} />
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  kart: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: MOBILE_PALETTE.surface,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: MOBILE_PALETTE.border,
    marginBottom: 14,
  },
  govde: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, paddingLeft: 14, paddingVertical: 10 },
  yazi: { flex: 1, gap: 1 },
  baslik: { color: MOBILE_PALETTE.text, fontSize: 13.5, fontWeight: '600' },
  baglanti: { color: MOBILE_PALETTE.steel, fontSize: 12.5, fontWeight: '600' },
  // Çizim küçük, dokunma alanı 44×44.
  kapat: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
});
