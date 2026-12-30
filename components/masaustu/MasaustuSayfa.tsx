import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import AktarimBandi from '../library/AktarimBandi';
import { MOBILE_PALETTE } from '../../constants/mobilePalette';
import { isaret } from './MasaustuStili';
import { SAYFA_GENISLIGI, SAYFA_KENARI } from './olculer';

interface Props {
  secili: string;
  onSec: (sekme: string) => void;
  children: React.ReactNode;
}

/** Diziler ve Filmler'in ortak iskeleti: solda iki sekme, altında içerik. */
export default function MasaustuSayfa({ secili, onSec, children }: Props) {
  const { t } = useTranslation('media');
  const sekmeler = [['izleme', t('watchlistTab')], ['yaklasan', t('upcomingTab')]] as const;
  return (
    <View style={styles.zemin} {...isaret({ ktMasaustu: '' })}>
      <ScrollView {...isaret({ ktKaydirma: '' })} showsVerticalScrollIndicator={false} contentContainerStyle={styles.icerik}>
        <View style={styles.sekmeler} role="tablist">
          {sekmeler.map(([anahtar, ad]) => {
            const acik = secili === anahtar;
            return (
              <Pressable key={anahtar} role="tab" aria-selected={acik} style={styles.sekme} onPress={() => onSec(anahtar)}>
                <Text style={[styles.sekmeAdi, acik && styles.sekmeAdiSecili]}>{ad}</Text>
                {acik && <View style={styles.cizgi} />}
              </Pressable>
            );
          })}
        </View>
        {/* §C33: otomatik Trakt aktarımı bandı (telefonla aynı bileşen). */}
        <AktarimBandi />
        {children}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  zemin: { flex: 1, backgroundColor: MOBILE_PALETTE.background },
  icerik: {
    width: '100%',
    maxWidth: SAYFA_GENISLIGI,
    alignSelf: 'center',
    paddingHorizontal: SAYFA_KENARI,
    paddingTop: 26,
    paddingBottom: 100,
  },
  sekmeler: { flexDirection: 'row', gap: 40, borderBottomWidth: 1, borderBottomColor: MOBILE_PALETTE.border, marginBottom: 26 },
  sekme: { height: 54, justifyContent: 'center', position: 'relative' },
  sekmeAdi: { color: MOBILE_PALETTE.mutedDeep, fontSize: 21, fontWeight: '700' },
  sekmeAdiSecili: { color: MOBILE_PALETTE.text },
  cizgi: { position: 'absolute', left: 0, right: 0, bottom: -1, height: 3, borderRadius: 2, backgroundColor: MOBILE_PALETTE.steel },
});
