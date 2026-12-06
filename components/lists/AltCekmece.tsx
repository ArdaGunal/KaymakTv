import React, { useEffect, useRef } from 'react';
import { Animated, Modal, PanResponder, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { nativeColor } from '../../constants/mobilePalette';
import { useKlavyeUstuSayfa } from '../../hooks/useKlavyeKacinma';

const WEB = Platform.OS === 'web';
const KAPATMA_ESIGI = 80;

type Props = {
  gorunur: boolean;
  kapat: () => void;
  baslik?: string;
  /** Başlık satırının sağı (ör. «+ yeni liste»). */
  sagUst?: React.ReactNode;
  children: React.ReactNode;
  /** Altta sabit kalan alan (ör. tam genişlik «Kaydet»). */
  alt?: React.ReactNode;
};

/**
 * Alttan açılan çekmece (mobil) / ortalanmış pencere (web). Üstte tutamaç; dışarı dokununca ya da tutamaçtan aşağı
 * çekince kapanır. Klavye açılınca çekmece klavyenin üstüne oturur (useKlavyeUstuSayfa). Kapat satırı yoktur.
 */
export default function AltCekmece({ gorunur, kapat, baslik, sagUst, children, alt }: Props) {
  const insets = useSafeAreaInsets();
  const klavye = useKlavyeUstuSayfa(insets.top + 24);
  const kayma = useRef(new Animated.Value(0)).current;
  const kapatRef = useRef(kapat);
  kapatRef.current = kapat;
  useEffect(() => { if (gorunur) kayma.setValue(0); }, [gorunur, kayma]);

  const surukle = useRef(PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: (_e, g) => g.dy > 4,
    onPanResponderMove: (_e, g) => kayma.setValue(Math.max(0, g.dy)),
    onPanResponderRelease: (_e, g) => {
      if (g.dy > KAPATMA_ESIGI || g.vy > 1.2) kapatRef.current();
      else Animated.spring(kayma, { toValue: 0, useNativeDriver: true, bounciness: 4 }).start();
    },
  })).current;

  return (
    <Modal visible={gorunur} transparent animationType={WEB ? 'fade' : 'slide'} statusBarTranslucent onRequestClose={kapat}>
      <View style={[styles.kap, WEB && styles.kapWeb, klavye.kapStili]} onLayout={klavye.onLayout}>
        <Pressable style={StyleSheet.absoluteFill} onPress={kapat} accessibilityRole="button" accessibilityLabel={baslik} />
        <Animated.View accessibilityViewIsModal
          style={[styles.sayfa, WEB ? styles.sayfaWeb : { paddingBottom: Math.max(insets.bottom, 12) },
            klavye.sayfaStili && { maxHeight: klavye.sayfaStili.maxHeight }, { transform: [{ translateY: kayma }] }]}>
          <View {...(WEB ? {} : surukle.panHandlers)} style={styles.tutamacAlani}>
            {!WEB && <View style={styles.tutamac} />}
            {(!!baslik || sagUst) && <View style={styles.baslikSatiri}>
              {!!baslik && <Text accessibilityRole="header" style={styles.baslik} numberOfLines={1}>{baslik}</Text>}
              {sagUst}
            </View>}
          </View>
          <View style={styles.govde}>{children}</View>
          {alt && <View style={styles.alt}>{alt}</View>}
        </Animated.View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  kap: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(5,12,20,0.6)' },
  kapWeb: { justifyContent: 'center', alignItems: 'center', padding: 24 },
  sayfa: {
    maxHeight: '88%', backgroundColor: nativeColor('surface', '#15222E'),
    borderTopLeftRadius: 22, borderTopRightRadius: 22, borderWidth: 1, borderBottomWidth: 0,
    borderColor: nativeColor('border', '#263B4F'),
  },
  sayfaWeb: { width: '100%', maxWidth: 460, borderRadius: 20, borderBottomWidth: 1, paddingBottom: 16 },
  tutamacAlani: { paddingTop: 10, paddingHorizontal: 18, paddingBottom: 6 },
  tutamac: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: nativeColor('border', '#263B4F'), marginBottom: 10 },
  baslikSatiri: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, minHeight: 36, paddingTop: WEB ? 8 : 0 },
  baslik: { flex: 1, fontSize: 18, fontWeight: '800', color: nativeColor('text', '#E6E9E8') },
  govde: { flexShrink: 1, paddingHorizontal: 18 },
  alt: { paddingHorizontal: 18, paddingTop: 12 },
});
