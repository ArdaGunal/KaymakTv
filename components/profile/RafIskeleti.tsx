import React from 'react';
import { StyleSheet, View } from 'react-native';
import SkeletonLoader from '../SkeletonLoader';
import { CARD_GAP, POSTER_CARD_HEIGHT, POSTER_CARD_WIDTH, SECTION_PADDING_H, SECTION_SPACING } from './profileMetrics';

/** Poster rafının iskeleti. Ölçüler gerçek rafla aynı kaynaktan → veri gelince yer kaymaz. */
export default function RafIskeleti() {
  return (
    <View style={styles.kap}>
      <SkeletonLoader width={120} height={20} borderRadius={6} style={styles.baslik} />
      <View style={styles.satir}>
        {[0, 1, 2].map((i) => (
          <SkeletonLoader key={i} width={POSTER_CARD_WIDTH} height={POSTER_CARD_HEIGHT} borderRadius={8} />
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  kap: { marginBottom: SECTION_SPACING, marginLeft: SECTION_PADDING_H },
  baslik: { marginBottom: 12 },
  satir: { flexDirection: 'row', gap: CARD_GAP },
});
