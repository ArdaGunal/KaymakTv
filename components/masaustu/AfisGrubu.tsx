import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { kartIsareti } from '../tracking/KartKaymasiWeb';
import { MOBILE_PALETTE } from '../../constants/mobilePalette';
import AfisIzgarasi from './AfisIzgarasi';
import { isaret } from './MasaustuStili';
import { useAfisSutunu } from './olculer';

interface Props<T> {
  anahtar: string;
  baslik: string;
  liste: readonly T[];
  ciz: (oge: T) => React.ReactElement;
}

/** «Aktif İzlenenler 14 · Tümünü göster»: sığmayan grup yana kayar, istenirse aynı sayfada tamamı açılır. */
export default function AfisGrubu<T extends { id: number }>({ anahtar, baslik, liste, ciz }: Props<T>) {
  const { t } = useTranslation('media');
  const [acik, setAcik] = useState(false);
  const sigmayan = liste.length > useAfisSutunu();
  if (liste.length === 0) return null;
  return (
    <View style={styles.grup}>
      <View style={styles.ust} {...kartIsareti(`#${anahtar}`)}>
        <Text style={styles.baslik} role="heading" aria-level={2}>{baslik}</Text>
        <Text style={styles.sayi}>{liste.length}</Text>
        {sigmayan && (
          <Pressable role="button" aria-expanded={acik} style={styles.tumu} onPress={() => setAcik((a) => !a)}>
            <Text {...isaret({ ktBaglanti: '' })} style={styles.tumuMetni}>{t(acik ? 'grupDaralt' : 'grupTumu')}</Text>
          </Pressable>
        )}
      </View>
      <AfisIzgarasi liste={liste} ciz={ciz} kayan={!acik} />
    </View>
  );
}

const styles = StyleSheet.create({
  grup: { marginBottom: 36 },
  ust: { flexDirection: 'row', alignItems: 'baseline', gap: 12, marginBottom: 14 },
  baslik: { color: MOBILE_PALETTE.text, fontSize: 23, fontWeight: '700' },
  sayi: { color: MOBILE_PALETTE.mutedDeep, fontSize: 18, fontWeight: '600' },
  tumu: { marginLeft: 'auto', paddingVertical: 6 },
  tumuMetni: { color: MOBILE_PALETTE.steel, fontSize: 16, fontWeight: '600' },
});
