import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import AktarimBandi from '../library/AktarimBandi';
import SekmeBasligi from '../SekmeBasligi';
import { MOBILE_PALETTE } from '../../constants/mobilePalette';
import { isaret } from './MasaustuStili';
import SayfaAlti from './SayfaAlti';
import { SAYFA_GENISLIGI, SAYFA_KENARI, TON } from './olculer';

export interface MasaustuSekme { anahtar: string; ad: string; sayi?: number | string }

interface SekmeProps {
  sekmeler: MasaustuSekme[];
  secili: string;
  onSec: (sekme: string) => void;
  /** Sekmelerin sağındaki düğmeler. */
  sag?: React.ReactNode;
}

/** Sayfanın sekmeleri (İzleme Listesi · Yaklaşanlar). */
export function MasaustuSekmeler({ sekmeler, secili, onSec, sag }: SekmeProps) {
  return (
    <View style={styles.sekmeler}>
      <View style={styles.sekmeListesi} role="tablist">
        {sekmeler.map(({ anahtar, ad, sayi }) => {
          const acik = secili === anahtar;
          return (
            <Pressable key={anahtar} role="tab" aria-selected={acik} style={styles.sekme} onPress={() => onSec(anahtar)}>
              <Text {...isaret({ ktBaglanti: '' })} style={[styles.sekmeAdi, acik && styles.sekmeAdiSecili]}>{ad}</Text>
              {sayi !== undefined && <SayiKutusu sayi={sayi} />}
              {acik && <View style={styles.cizgi} />}
            </Pressable>
          );
        })}
      </View>
      {sag}
    </View>
  );
}

/** Başlığın yanındaki küçük sayı kutusu. */
export const SayiKutusu = ({ sayi }: { sayi: number | string }) => <Text style={styles.sayi}>{sayi}</Text>;

interface Props extends SekmeProps {
  /** Tarayıcı sekmesinde görünen ad. */
  baslik: string;
  /** Sekmelerin üstünde duran blok (Profil kimliği). */
  ust?: React.ReactNode;
  /** §C33: otomatik Trakt aktarımı bandı (telefonla aynı bileşen). */
  bant?: boolean;
  /** Sonu gelmeyen listede sayfa altı konmaz. */
  altsiz?: boolean;
  onScroll?: (e: NativeSyntheticEvent<NativeScrollEvent>) => void;
  kaydirmaRef?: React.Ref<ScrollView>;
  /** Kaydırılan içeriğin üstünde sabit duran katman. */
  ustKatman?: React.ReactNode;
  children: React.ReactNode;
}

/** Masaüstü sekmelerinin ortak iskeleti: sekmeler, içerik ve sayfa altı. */
export default function MasaustuSayfa({ baslik, ust, bant, altsiz, onScroll, kaydirmaRef, ustKatman, children, ...sekme }: Props) {
  return (
    <View style={styles.zemin} {...isaret({ ktMasaustu: '' })}>
      <SekmeBasligi ad={baslik} />
      <ScrollView {...isaret({ ktKaydirma: '' })} ref={kaydirmaRef} onScroll={onScroll} scrollEventThrottle={64} contentContainerStyle={styles.icerik}>
        {ust}
        <MasaustuSekmeler {...sekme} />
        {bant && <AktarimBandi />}
        <View style={styles.govde}>{children}</View>
        {!altsiz && <SayfaAlti />}
      </ScrollView>
      {ustKatman}
    </View>
  );
}

const styles = StyleSheet.create({
  zemin: { flex: 1, backgroundColor: MOBILE_PALETTE.background, overflow: 'hidden' },
  icerik: {
    width: '100%',
    maxWidth: SAYFA_GENISLIGI,
    alignSelf: 'center',
    flexGrow: 1,
    paddingHorizontal: SAYFA_KENARI,
    paddingTop: 18,
  },
  govde: { paddingBottom: 56 },
  sekmeler: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255,255,255,0.09)',
    marginBottom: 28,
  },
  sekmeListesi: { flexDirection: 'row', gap: 30 },
  sekme: { height: 52, flexDirection: 'row', alignItems: 'center', gap: 9, position: 'relative' },
  sekmeAdi: { color: TON.sakin, fontSize: 20, fontWeight: '700' },
  sekmeAdiSecili: { color: TON.parlak },
  cizgi: { position: 'absolute', left: 0, right: 0, bottom: -1, height: 3, borderRadius: 2, backgroundColor: TON.cizgi },
  sayi: {
    color: TON.ikincil,
    fontSize: 15,
    fontWeight: '600',
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderRadius: 7,
    paddingHorizontal: 9,
    paddingVertical: 2,
    overflow: 'hidden',
  },
});
