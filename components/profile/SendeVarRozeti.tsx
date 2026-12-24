import React from 'react';
import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { PROGRESS_BAR_COLOR } from '../../constants/progressBarColors';
import { MOBILE_PALETTE } from '../../constants/mobilePalette';
import { Check } from '../icons';

/** Başkasının profilindeki afişte «Sen de izledin» işareti (uygulamanın izlendi yeşili). */
export default function SendeVarRozeti() {
  const { t } = useTranslation('media');
  return (
    <View style={styles.rozet} pointerEvents="none" accessible accessibilityLabel={t('sendeIzledin')}>
      <Check size={12} color={PROGRESS_BAR_COLOR.finished} strokeWidth={3.5} />
    </View>
  );
}

const styles = StyleSheet.create({
  // Afişin üstüne biner: kart sabit yükseklikte ve kırpılıyor, akışa eklenen öğe görünmezdi.
  rozet: {
    position: 'absolute',
    top: 6,
    right: 6,
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: MOBILE_PALETTE.navBackgroundAndroid,
  },
});
