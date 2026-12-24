import React, { createContext, useContext, useMemo, useRef, useState } from 'react';
import { Animated, NativeScrollEvent, NativeSyntheticEvent, Platform, ScrollView, StyleSheet, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { ChevronLeft, Home, MoreVertical, Share2 } from '../icons';
import { MOBILE_PALETTE } from '../../constants/mobilePalette';
import { useAppBack, useAppHome } from '../../hooks/useAppBack';

/** Bu kadar kaydırılınca simgeler soluklaşır; başa dönünce eski halini alır. */
const SOLMA_ESIGI = 120;
const SOLUK_SIMGE = 0.65;

type SecenekDurumu = readonly [boolean, (acik: boolean) => void];
const SecenekBaglami = createContext<SecenekDurumu | null>(null);

/** Üç nokta penceresinin durumu: mobilde düğme `DetayKaydirma`'da, pencere `MediaHero`'da. */
export function useSecenekPenceresi(): SecenekDurumu {
  const yerel = useState(false);
  return useContext(SecenekBaglami) ?? yerel;
}

/**
 * Dizi/film/bölüm detayının mobil kaydırma alanı (native ve dar web). Üst düğmeler kayan
 * içeriğin DIŞINDA durur: «benzer» yapımlardan açılan uzun zincirden, sayfanın en altında
 * bile tek dokunuşla çıkılabilsin.
 */
export default function DetayKaydirma({ scrollRef, paylas, bounces, children }: {
  scrollRef: React.RefObject<ScrollView | null>;
  /** Bölüm sayfası: üç nokta yerine paylaş düğmesi. */
  paylas?: () => void;
  bounces?: boolean;
  children: React.ReactNode;
}) {
  const { t } = useTranslation(['common', 'media']);
  const insets = useSafeAreaInsets();
  const geri = useAppBack();
  const ev = useAppHome();
  const [secenekAcik, setSecenekAcik] = useState(false);
  const baglam = useMemo(() => [secenekAcik, setSecenekAcik] as const, [secenekAcik]);
  const kayma = useRef(new Animated.Value(0)).current;
  const simgeSaydamligi = kayma.interpolate({ inputRange: [0, 1], outputRange: [1, SOLUK_SIMGE] });
  const soluk = useRef(false);

  const kaydi = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const yeni = e.nativeEvent.contentOffset.y > SOLMA_ESIGI;
    if (yeni === soluk.current) return;
    soluk.current = yeni;
    Animated.timing(kayma, {
      toValue: yeni ? 1 : 0,
      duration: 200,
      useNativeDriver: Platform.OS !== 'web',
    }).start();
  };

  const dugme = (ad: string, konum: object, bas: () => void, simge: React.ReactNode) => (
    <TouchableOpacity
      style={[styles.dugme, { top: insets.top + 10 }, konum]}
      onPress={bas}
      accessibilityRole="button"
      accessibilityLabel={ad}
      hitSlop={{ top: 10, bottom: 10, left: 4, right: 4 }}
    >
      {/* Kayınca zemin dolar: altından geçen yazı simgeyle karışmaz. */}
      <Animated.View style={[styles.dolgu, { opacity: kayma }]} />
      <Animated.View style={{ opacity: simgeSaydamligi }}>{simge}</Animated.View>
    </TouchableOpacity>
  );

  return (
    <SecenekBaglami.Provider value={baglam}>
      <ScrollView
        ref={scrollRef}
        bounces={bounces}
        // İçindeki pencereler (inceleme yazma) de buna bağlı: yoksa klavye açıkken ilk dokunuş yutulur.
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingBottom: insets.bottom + 40 }}
        showsVerticalScrollIndicator={false}
        onScroll={kaydi}
        scrollEventThrottle={32}
      >
        {children}
      </ScrollView>
      <View style={[styles.katman, { height: insets.top + 60 }]}>
        {dugme(t('common:back'), { left: insets.left + 20 }, geri, <ChevronLeft color="#fff" size={32} />)}
        {dugme(t('common:anaSayfa'), { right: insets.right + 64 }, ev, <Home color="#fff" size={24} />)}
        {paylas
          ? dugme(t('media:share'), { right: insets.right + 16 }, paylas, <Share2 color="#fff" size={22} />)
          : dugme(t('common:secenekler'), { right: insets.right + 16 }, () => setSecenekAcik(true), <MoreVertical color="#fff" size={24} />)}
      </View>
    </SecenekBaglami.Provider>
  );
}

const styles = StyleSheet.create({
  // Yalnız düğmeler dokunuş alır, aralarındaki boşluk sayfaya geçer.
  katman: { position: 'absolute', top: 0, left: 0, right: 0, pointerEvents: 'box-none' },
  dolgu: { ...StyleSheet.absoluteFillObject, borderRadius: 20, backgroundColor: MOBILE_PALETTE.surface },
  dugme: {
    position: 'absolute',
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(0,0,0,0.5)',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
