import React from 'react';
import { StyleSheet, View } from 'react-native';
import SkeletonLoader from '../SkeletonLoader';
import { ARALIK, useKartSutunu } from './olculer';

/** Yüklenirken boş kartlar; gerçekleriyle aynı ölçüde olduğu için sayfa zıplamaz. */
export default function MasaustuIskelet({ yatay = false, sira = 1 }: { yatay?: boolean; sira?: number }) {
  const sutun = useKartSutunu(yatay);
  return (
    <View>
      {yatay && <SkeletonLoader width={190} height={28} style={styles.baslik} />}
      {Array.from({ length: sira }, (_, s) => (
        <View key={s} style={styles.sira}>
          {Array.from({ length: sutun }, (__, i) => (
            <View key={i} style={styles.kart}>
              <View style={yatay ? styles.genis : styles.afis}><SkeletonLoader width="100%" height="100%" borderRadius={yatay ? 14 : 12} /></View>
            </View>
          ))}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  baslik: { marginBottom: 18 },
  sira: { flexDirection: 'row', gap: ARALIK, marginBottom: 24 },
  kart: { flex: 1 },
  afis: { aspectRatio: 2 / 3 },
  // 16:9 görsel + altındaki yazı alanı (`YatayKart`).
  genis: { ...({ aspectRatio: '16 / 9', boxSizing: 'content-box', paddingBottom: 78 } as object) },
});
