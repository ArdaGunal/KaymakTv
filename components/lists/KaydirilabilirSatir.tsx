import React, { useEffect, useRef, useState } from 'react';
import { Animated, PanResponder, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { nativeColor } from '../../constants/mobilePalette';
import { Trash2 } from '../icons';

const ACIKLIK = 88;
const WEB = Platform.OS === 'web';

type Props = {
  acik: boolean;
  /** true: aç, false: kapat (üst bileşen aynı anda tek satır açık tutar). */
  degistir: (acik: boolean) => void;
  silEtiketi: string;
  sil: () => void;
  etkin: boolean;
  children: React.ReactNode;
};

/**
 * Sağa kaydırınca solda kırmızı «Sil» açılır; kaydırmak silmez, yalnız düğmeye dokunmak siler. Web'de kaydırma
 * yok: satırın üstüne gelince sağda silme ikonu belirir. `etkin` değilse (sahip değil / düzenleme kipi) düz satır.
 */
export default function KaydirilabilirSatir({ acik, degistir, silEtiketi, sil, etkin, children }: Props) {
  const x = useRef(new Animated.Value(0)).current;
  const [uzerinde, setUzerinde] = useState(false);
  const durum = useRef({ acik, degistir });
  durum.current = { acik, degistir };

  useEffect(() => {
    Animated.spring(x, { toValue: acik ? ACIKLIK : 0, useNativeDriver: true, bounciness: 0, speed: 18 }).start();
  }, [acik, x]);

  const pan = useRef(PanResponder.create({
    onMoveShouldSetPanResponder: (_e, g) => Math.abs(g.dx) > 10 && Math.abs(g.dx) > Math.abs(g.dy) * 1.6,
    onPanResponderTerminationRequest: () => false,
    onPanResponderMove: (_e, g) => {
      const taban = durum.current.acik ? ACIKLIK : 0;
      x.setValue(Math.min(ACIKLIK * 1.15, Math.max(0, taban + g.dx)));
    },
    onPanResponderRelease: (_e, g) => {
      const son = (durum.current.acik ? ACIKLIK : 0) + g.dx;
      const ac = son > ACIKLIK / 2;
      if (ac === durum.current.acik) {
        Animated.spring(x, { toValue: ac ? ACIKLIK : 0, useNativeDriver: true, bounciness: 0, speed: 18 }).start();
      }
      durum.current.degistir(ac);
    },
    onPanResponderTerminate: () => {
      Animated.spring(x, { toValue: durum.current.acik ? ACIKLIK : 0, useNativeDriver: true }).start();
    },
  })).current;

  if (!etkin) return <>{children}</>;
  if (WEB) {
    return (
      <Pressable onHoverIn={() => setUzerinde(true)} onHoverOut={() => setUzerinde(false)} style={styles.webKap}>
        {children}
        <Pressable accessibilityRole="button" accessibilityLabel={silEtiketi} onPress={sil}
          style={[styles.webSil, { opacity: uzerinde ? 1 : 0 }]}>
          <Trash2 size={16} color={TEHLIKE_METIN} />
        </Pressable>
      </Pressable>
    );
  }
  return (
    <View style={styles.kap}>
      <View style={styles.arka}>
        <Pressable accessibilityRole="button" accessibilityLabel={silEtiketi} onPress={sil} disabled={!acik}
          style={styles.silDugmesi}>
          <Trash2 size={20} color="#fff" />
          <Text style={styles.silMetni} numberOfLines={1}>{silEtiketi}</Text>
        </Pressable>
      </View>
      <Animated.View {...pan.panHandlers} style={{ transform: [{ translateX: x }] }}>
        {children}
        {acik && <Pressable style={StyleSheet.absoluteFill} onPress={() => degistir(false)} />}
      </Animated.View>
    </View>
  );
}

const TEHLIKE_METIN = '#E07A73';
const styles = StyleSheet.create({
  kap: { borderRadius: 14, overflow: 'hidden' },
  arka: { ...StyleSheet.absoluteFillObject, backgroundColor: '#B4443C', borderRadius: 14, justifyContent: 'center' },
  silDugmesi: { width: ACIKLIK, height: '100%', alignItems: 'center', justifyContent: 'center', gap: 4 },
  silMetni: { color: '#fff', fontSize: 12, fontWeight: '700', paddingHorizontal: 4 },
  webKap: { position: 'relative' },
  webSil: {
    position: 'absolute', right: 12, top: '50%', marginTop: -17, width: 34, height: 34, borderRadius: 17,
    alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(224,122,115,0.12)',
    borderWidth: 1, borderColor: 'rgba(224,122,115,0.35)', cursor: 'pointer',
  } as object,
});
