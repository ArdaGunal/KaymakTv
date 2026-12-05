import React, { useMemo, useState } from 'react';
import { Platform, StyleSheet, Text, TouchableOpacity, View, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
import { useTranslation } from 'react-i18next';
import { nativeColor, nativeTint } from '../constants/mobilePalette';
import { spoilerAyristir } from '../utils/spoiler';
import { EyeOff } from './icons';

/**
 * Gizli parçanın yerine konan SANSÜR ŞERİDİ metni. Gerçek harf ekrana/DOM'a hiç girmez: her görünür karakter
 * U+2007 (rakam genişliğinde, satırı bölmeyen boşluk) olur; kelime arası boşluk ve satır sonu korunur. Böylece şerit
 * metnin uzunluğunda satırlara doğal yayılır, kopyalansa da boşluk çıkar, ekran okuyucu dolguyu okumaz.
 */
export function sansurSeridi(metin: string): string {
  return Array.from(metin, (harf) => (harf === ' ' || harf === '\n' ? harf : '\u2007')).join('');
}

type Props = {
  metin: string;
  perde?: boolean;
  style?: StyleProp<TextStyle>;
  metinKabiStili?: StyleProp<ViewStyle>;
  perdeStili?: StyleProp<ViewStyle>;
  perdeYaziStili?: StyleProp<TextStyle>;
  perdeIkonBoyutu?: number;
  numberOfLines?: number;
  onPressText?: () => void;
  acikEk?: React.ReactNode;
};

export default function SpoilerMetin({
  metin, perde = false, style, metinKabiStili, perdeStili, perdeYaziStili, perdeIkonBoyutu = 11,
  numberOfLines, onPressText, acikEk,
}: Props) {
  const { t } = useTranslation('feed');
  const parcalar = useMemo(() => spoilerAyristir(metin), [metin]);
  const [durum, setDurum] = useState(() => ({ metin, perde, perdeAcik: !perde, aciklar: new Set<number>() }));

  if (durum.metin !== metin || durum.perde !== perde) {
    setDurum({ metin, perde, perdeAcik: !perde, aciklar: new Set() });
    return null;
  }

  if (!durum.perdeAcik) {
    return (
      <TouchableOpacity accessibilityRole="button" activeOpacity={0.7}
        onPress={() => setDurum((onceki) => ({ ...onceki, perdeAcik: true }))}
        style={[styles.perde, perdeStili]}>
        <EyeOff size={perdeIkonBoyutu} color={nativeColor('mutedDeep', '#64748b')} />
        <Text style={[styles.perdeYazisi, perdeYaziStili]}>{t('spoilerReveal')}</Text>
      </TouchableOpacity>
    );
  }

  const secilebilir = parcalar.some((parca, sira) => parca.tur === 'metin' || durum.aciklar.has(sira));
  const gizliVar = parcalar.some((parca, sira) => parca.tur !== 'metin' && !durum.aciklar.has(sira));
  // Aç / kapat: ilk dokunuş açar, ikincisi yeniden sansürler.
  const parcayiDegistir = (sira: number) => {
    setDurum((onceki) => {
      const aciklar = new Set(onceki.aciklar);
      if (aciklar.has(sira)) aciklar.delete(sira); else aciklar.add(sira);
      return { ...onceki, aciklar };
    });
  };
  const hepsiniDegistir = () => {
    setDurum((onceki) => ({ ...onceki, aciklar: gizliVar
      ? new Set(parcalar.flatMap((parca, sira) => (parca.tur === 'metin' ? [] : [sira]))) : new Set<number>() }));
  };
  // Android/iOS'ta iç içe Text'in kendi etiketi okunmaz: üst metin, gizli parçalar «spoiler» diye anılarak okunur,
  // açıp kapatma eylemler menüsünde. Web'de her parça kendi düğmesi (aria-label) olduğundan gerekmez.
  const ozelErisim = Platform.OS !== 'web' && parcalar.some((parca) => parca.tur !== 'metin') ? {
    accessibilityLabel: parcalar.map((parca, sira) => (parca.tur === 'metin' || durum.aciklar.has(sira)
      ? parca.metin : ' ' + t('inlineSpoilerReveal') + ' ')).join(''),
    accessibilityActions: [{ name: 'spoiler', label: t(gizliVar ? 'inlineSpoilerRevealAll' : 'inlineSpoilerHideAll') }],
    onAccessibilityAction: hepsiniDegistir,
  } : {};
  const govde = (
    <Text style={style} numberOfLines={numberOfLines} selectable={secilebilir} onPress={onPressText} {...ozelErisim}>
      {parcalar.map((parca, sira) => parca.tur === 'metin' ? (
        <Text key={sira} selectable>{parca.metin}</Text>
      ) : durum.aciklar.has(sira) ? (
        <Text key={sira} selectable accessibilityRole="button" accessibilityLabel={t('inlineSpoilerHide')}
          style={styles.acikParca}
          onPress={() => parcayiDegistir(sira)}>
          {parca.metin}
        </Text>
      ) : (
        <Text key={sira} selectable={false} accessibilityRole="button" accessibilityLabel={t('inlineSpoilerReveal')}
          style={styles.yerTutucu}
          onPress={() => parcayiDegistir(sira)}>
          {sansurSeridi(parca.metin)}
        </Text>
      ))}
    </Text>
  );

  return (
    <>
      {metinKabiStili ? <View style={metinKabiStili}>{govde}</View> : govde}
      {acikEk}
    </>
  );
}

const styles = StyleSheet.create({
  // Sansür şeridi: koyu, düz blok (dolgu boşluk olduğundan renk yalnız arka plan).
  yerTutucu: { backgroundColor: nativeColor('border', '#263B4F'), borderRadius: 3 },
  // Açık parça: spoiler olduğu belli olsun diye çok hafif ton.
  acikParca: { backgroundColor: nativeTint('steel', 0.14, 'rgba(140,165,181,0.14)'), borderRadius: 3 },
  perde: {
    flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start',
    paddingVertical: 3, paddingHorizontal: 8, borderRadius: 8, marginTop: 2,
    backgroundColor: nativeColor('raised', '#1e293b'),
  },
  perdeYazisi: { color: nativeColor('mutedDeep', '#64748b'), fontSize: 11, fontWeight: '600' },
});
