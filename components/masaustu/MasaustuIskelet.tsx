import React from 'react';
import { StyleSheet, View } from 'react-native';
import SkeletonLoader from '../SkeletonLoader';
import { ARALIK, useAfisSutunu } from './olculer';

/** Yüklenirken tek sıra boş afiş; gerçek afişlerle aynı ölçüde olduğu için sayfa zıplamaz. */
export default function MasaustuIskelet({ baslikli = false }: { baslikli?: boolean }) {
  const sutun = useAfisSutunu();
  return (
    <View>
      {baslikli && <SkeletonLoader width={190} height={26} style={styles.baslik} />}
      <View style={styles.sira}>
        {Array.from({ length: sutun }, (_, i) => (
          <View key={i} style={styles.afis}><SkeletonLoader width="100%" height="100%" borderRadius={12} /></View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  baslik: { marginBottom: 18 },
  sira: { flexDirection: 'row', gap: ARALIK },
  afis: { flex: 1, aspectRatio: 2 / 3 },
});
