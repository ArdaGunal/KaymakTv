import React from 'react';
import { Animated, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Check } from '../icons';
import { seritMetinleri, seritMetni, type SeritBilgisi } from '../../utils/bolumSeridi';

const YUKSEKLIK = 27;
/** Mobil kartın afiş genişliği: şerit afişin sağından başlar. */
const AFIS_GENISLIGI = 84;
/** Bundan dar ekranda metin afişin sağına sığmaz; şerit bütün kartı kaplar. */
const DAR_EKRAN = 360;
/** Bundan uzun metin («12 episodes watched · 119 episodes left») bir punto küçülür. */
const UZUN_METIN = 36;

interface Props {
  serit: SeritBilgisi;
  /** 0→1 açılış değeri (`useBolumSeridi`). */
  ilerleyis: Animated.Value;
  /** `satir`: mobil kartın altı; `afis`: afişin altı; `afisIci`: afişin fare katmanı içi. */
  yerlesim?: 'satir' | 'afis' | 'afisIci';
}

/**
 * «S02 | E01 izlendi · 9 bölüm kaldı» şeridi. Yalnız çizer; dokunuşu altındaki
 * karta bırakır. Ekran okuyucu duyurusu burada değil (`utils/ekranOkuyucu.ts`).
 */
export default function BolumSeridi({ serit, ilerleyis, yerlesim = 'satir' }: Props) {
  const { t } = useTranslation('media');
  const { width } = useWindowDimensions();
  const satir = yerlesim === 'satir';
  const m = seritMetinleri(t, serit);
  const tekSatir = seritMetni(t, serit);
  return (
    <Animated.View
      pointerEvents="none"
      style={[
        styles.serit,
        styles[yerlesim],
        satir && width < DAR_EKRAN && styles.tamGenislik,
        satir
          ? { transform: [{ translateY: ilerleyis.interpolate({ inputRange: [0, 1], outputRange: [YUKSEKLIK, 0] }) }] }
          : { opacity: ilerleyis },
      ]}
    >
      <Check size={13} color="#6ee7b7" strokeWidth={3.5} />
      {satir ? (
        <Text
          style={[styles.metin, tekSatir.length > UZUN_METIN && styles.uzunMetin]}
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.7}
          maxFontSizeMultiplier={1.3}
        >
          {tekSatir}
        </Text>
      ) : (
        <View style={styles.sutun}>
          <Text style={styles.metin} numberOfLines={1}>{m.izlendi}</Text>
          {m.kalan && <Text style={[styles.metin, styles.kalan]} numberOfLines={1}>{m.kalan}</Text>}
        </View>
      )}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  serit: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#064e3b',
  },
  satir: {
    position: 'absolute',
    left: AFIS_GENISLIGI,
    right: 0,
    bottom: 0,
    height: YUKSEKLIK,
    paddingHorizontal: 10,
  },
  tamGenislik: { left: 0 },
  afis: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: 10,
    paddingVertical: 7,
    zIndex: 4,
  },
  afisIci: {
    borderRadius: 6,
    marginBottom: 8,
    paddingHorizontal: 8,
    paddingVertical: 5,
  },
  sutun: { flex: 1 },
  metin: { color: '#a7f3d0', fontSize: 12, fontWeight: '700', flexShrink: 1 },
  uzunMetin: { fontSize: 11 },
  kalan: { fontSize: 11, fontWeight: '600' },
});
