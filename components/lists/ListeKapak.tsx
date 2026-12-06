import React from 'react';
import { StyleSheet, View } from 'react-native';
import { nativeColor, nativeTint } from '../../constants/mobilePalette';
import type { ListeKapagi } from '../../services/api/kaymakListeler';
import MediaPoster from '../MediaPoster';
import { List as ListIcon, Lock } from '../icons';

const STEEL = nativeColor('steel', '#8CA5B5');
const AFIS_ORANI = 2 / 3;

type Props = {
  kapaklar: readonly ListeKapagi[];
  genislik: number;
  yukseklik: number;
  gizli?: boolean;
  gizliEtiketi?: string;
  /** Küçük kapak (ör. «Listeye Ekle» satırı): kilit rozeti gösterilmez. */
  kucuk?: boolean;
};

/**
 * Liste kapağı. 0 yapım: koyu kutu + ikon; 1: tek afiş doğal 2:3 oranında ortada (kırpılmaz); 2+: ilk 4 afiş
 * soldan sağa üst üste binen şerit (dikey afiş kareye ezilmez, şerit kutuya sığacak kadar sıkışır).
 */
export default function ListeKapak({ kapaklar, genislik, yukseklik, gizli = false, gizliEtiketi, kucuk = false }: Props) {
  const afisG = Math.round(yukseklik * AFIS_ORANI);
  const ilk = kapaklar.slice(0, 4);
  const adim = ilk.length > 1 ? Math.min(afisG + 4, (genislik - afisG) / (ilk.length - 1)) : 0;
  const seritG = ilk.length > 1 ? afisG + adim * (ilk.length - 1) : afisG;
  return (
    <View style={[styles.kutu, { width: genislik, height: yukseklik, borderRadius: kucuk ? 8 : 11 }]}>
      {ilk.length === 0 ? <ListIcon size={kucuk ? 18 : 26} color={STEEL} />
        : <View style={{ width: seritG, height: yukseklik }}>
          {ilk.map((k, sira) => (
            <View key={k.kaymak_id} style={[styles.afisKabi, { left: sira * adim, width: afisG, height: yukseklik, zIndex: 10 - sira },
              sira > 0 && styles.golge]}>
              <MediaPoster tmdbId={k.tmdb_id} type={k.tip} style={{ width: afisG, height: yukseklik }} placeholderTextLines={0} />
            </View>
          ))}
        </View>}
      {gizli && !kucuk && (
        <View style={styles.kilit} accessibilityLabel={gizliEtiketi}><Lock size={11} color={nativeColor('text', '#E6E9E8')} /></View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  kutu: {
    overflow: 'hidden', alignItems: 'center', justifyContent: 'center',
    backgroundColor: nativeTint('primary', 0.32, 'rgba(15,74,128,0.32)'),
  },
  afisKabi: { position: 'absolute', top: 0, borderRadius: 6, overflow: 'hidden', backgroundColor: nativeColor('raised', '#1D2C3A') },
  golge: { shadowColor: '#000', shadowOpacity: 0.45, shadowRadius: 6, shadowOffset: { width: -2, height: 0 }, elevation: 4 },
  kilit: {
    position: 'absolute', top: 6, right: 6, zIndex: 20, elevation: 8, width: 22, height: 22, borderRadius: 11,
    alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(12,29,43,0.78)',
    borderWidth: 1, borderColor: 'rgba(230,233,232,0.18)',
  },
});
