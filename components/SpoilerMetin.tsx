import React, { useMemo, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
import { useTranslation } from 'react-i18next';
import { nativeColor } from '../constants/mobilePalette';
import { spoilerAyristir } from '../utils/spoiler';
import { EyeOff } from './icons';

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
  const parcayiAc = (sira: number) => {
    setDurum((onceki) => ({ ...onceki, aciklar: new Set([...onceki.aciklar, sira]) }));
  };
  const govde = (
    <Text style={style} numberOfLines={numberOfLines} selectable={secilebilir} onPress={onPressText}>
      {parcalar.map((parca, sira) => parca.tur === 'metin' || durum.aciklar.has(sira) ? (
        <Text key={sira} selectable>{parca.metin}</Text>
      ) : (
        <Text key={sira} selectable={false} accessibilityRole="button" accessibilityLabel={t('inlineSpoilerReveal')}
          style={styles.yerTutucu}
          onPress={() => parcayiAc(sira)}>
          {t('inlineSpoilerHidden')}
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
  yerTutucu: { backgroundColor: nativeColor('raised', '#1e293b'), color: nativeColor('steel', '#60a5fa'), fontWeight: '700' },
  perde: {
    flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start',
    paddingVertical: 3, paddingHorizontal: 8, borderRadius: 8, marginTop: 2,
    backgroundColor: nativeColor('raised', '#1e293b'),
  },
  perdeYazisi: { color: nativeColor('mutedDeep', '#64748b'), fontSize: 11, fontWeight: '600' },
});
