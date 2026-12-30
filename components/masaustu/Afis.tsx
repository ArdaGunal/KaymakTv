import React, { useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import MediaPoster from '../MediaPoster';
import { useEkranaYaklas } from '../../hooks/useEkranaYaklas';
import { MOBILE_PALETTE } from '../../constants/mobilePalette';
import { isaret } from './MasaustuStili';

/** Bu oturumda gösterilmiş afişler: kart grup değiştirip yeniden kurulunca bir an boş kalmasın. */
const gosterilen = new Set<string>();

/**
 * Masaüstü kartının afişi. Afiş ancak kart ekrana yaklaşınca istenir: uzun listede görünmeyen
 * yüzlerce afiş sunucunun kotasını harcamasın. Afişi olmayan (ya da inmeyen) yapımda ad yazar.
 */
export default function Afis({ tur, tmdbId, ad }: { tur: 'show' | 'movie'; tmdbId?: number; ad: string }) {
  const anahtar = `${tur}:${tmdbId}`;
  const ref = useRef<View>(null);
  const [yakin, setYakin] = useState(() => gosterilen.has(anahtar));
  useEkranaYaklas(ref, 200, () => { gosterilen.add(anahtar); setYakin(true); }, !yakin);

  const adli = (
    <View {...isaret({ ktDinlenme: '' })} style={styles.adli}>
      <Text style={styles.ad} numberOfLines={5}>{ad}</Text>
    </View>
  );
  return (
    <View ref={ref} style={styles.kap}>
      {!tmdbId ? adli : yakin && <MediaPoster tmdbId={tmdbId} type={tur} title={ad} style={styles.kap} yedek={adli} />}
    </View>
  );
}

const styles = StyleSheet.create({
  kap: { width: '100%', height: '100%' },
  adli: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12, paddingBottom: 24 },
  ad: { color: MOBILE_PALETTE.body, fontSize: 17, fontWeight: '700', lineHeight: 23, textAlign: 'center' },
});
