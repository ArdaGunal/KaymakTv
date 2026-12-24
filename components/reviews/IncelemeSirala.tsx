import React from 'react';
import { StyleSheet, Text, TouchableOpacity } from 'react-native';
import { useTranslation } from 'react-i18next';
import { MOBILE_PALETTE } from '../../constants/mobilePalette';
import type { IncelemeSiralama } from '../../features/feed/services/feedApi';
import { Check, Clock, Heart } from '../icons';
import OrtaPencere from '../modals/OrtaPencere';

interface Props {
  acik: boolean;
  secili: IncelemeSiralama;
  sec: (siralama: IncelemeSiralama) => void;
  kapat: () => void;
}

/** Sıralama seçimi: ekranın ortasında, kütüphane süzgeci ve dil seçimiyle aynı kabukta. */
export default function IncelemeSirala({ acik, secili, sec, kapat }: Props) {
  const { t } = useTranslation('media');
  const satirlar = [
    { deger: 'yeni', ad: t('incelemeEnYeni'), Simge: Clock },
    { deger: 'begenilen', ad: t('incelemeEnBegenilen'), Simge: Heart },
  ] as const;
  return (
    <OrtaPencere visible={acik} onClose={kapat} maxWidth={360}>
      <Text style={styles.baslik} accessibilityRole="header">{t('incelemeSirala')}</Text>
      {satirlar.map(({ deger, ad, Simge }) => (
        <TouchableOpacity key={deger} style={styles.satir} activeOpacity={0.7} accessibilityRole="button"
          accessibilityState={{ selected: deger === secili }} onPress={() => { sec(deger); kapat(); }}>
          <Simge size={19} color={MOBILE_PALETTE.steel} />
          <Text style={[styles.ad, deger === secili && styles.seciliAd]}>{ad}</Text>
          {deger === secili && <Check size={19} color={MOBILE_PALETTE.steel} strokeWidth={2.5} />}
        </TouchableOpacity>
      ))}
    </OrtaPencere>
  );
}

const styles = StyleSheet.create({
  baslik: { color: MOBILE_PALETTE.text, fontSize: 18, fontWeight: '800', marginBottom: 8 },
  satir: {
    flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 52,
    borderTopWidth: 1, borderTopColor: MOBILE_PALETTE.border,
  },
  ad: { flex: 1, color: MOBILE_PALETTE.body, fontSize: 15 },
  seciliAd: { color: MOBILE_PALETTE.text, fontWeight: '700' },
});
