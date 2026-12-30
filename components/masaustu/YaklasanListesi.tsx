import React from 'react';
import { StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useKademeliListe } from '../../hooks/useKademeliListe';
import type { DateGroupSection } from '../../utils/groupByDateGroup';
import { MOBILE_PALETTE } from '../../constants/mobilePalette';
import DevamIsareti from './DevamIsareti';
import YaklasanKarti from './YaklasanKarti';

interface Props {
  tur: 'show' | 'movie';
  gruplar: DateGroupSection[];
  onToggleDropped?: (id: number) => void | Promise<void>;
}

/** Tarih başlıkları altında iki (çok geniş ekranda üç) sütun satır kartı. */
export default function YaklasanListesi({ tur, gruplar, onToggleDropped }: Props) {
  const sutun = useWindowDimensions().width >= 1700 ? 3 : 2;
  const { gorunen, dahasiVar, dahaCiz } = useKademeliListe(gruplar, 10, 10);
  return (
    <View>
      {gorunen.map((g) => (
        <View key={g.title} style={styles.grup}>
          <Text style={styles.tarih} role="heading" aria-level={2}>{g.title}</Text>
          <View style={[styles.izgara, { gridTemplateColumns: `repeat(${sutun}, minmax(0, 1fr))` } as object]}>
            {g.data.map((oge) => <YaklasanKarti key={oge.id} tur={tur} data={oge} onToggleDropped={onToggleDropped} />)}
          </View>
        </View>
      ))}
      {dahasiVar && <DevamIsareti key={gorunen.length} onYaklas={dahaCiz} />}
    </View>
  );
}

const styles = StyleSheet.create({
  grup: { marginBottom: 26 },
  tarih: { color: MOBILE_PALETTE.muted, fontSize: 15, fontWeight: '700', letterSpacing: 1, marginBottom: 14, marginLeft: 2 },
  izgara: { ...({ display: 'grid', columnGap: 20, rowGap: 18 } as object) },
});
