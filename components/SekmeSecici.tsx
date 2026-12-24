import React, { useRef, useState } from 'react';
import { View, Text, Pressable, Platform, StyleSheet, Animated, StyleProp, ViewStyle, LayoutChangeEvent, GestureResponderEvent } from 'react-native';
import { MOBILE_PALETTE } from '../constants/mobilePalette';

// Uygulamanın TEK sekme seçicisi (v1.0.4 UI, kullanıcı seçimi «A · alt çizgi»,
// 2026-12-21). Diziler/Filmler (İzleme Listesi · Yaklaşanlar), Akış (Takip
// Ettiklerim · Topluluk), Keşfet (Diziler · Filmler) ve Profil (Özet ·
// Aktiviteler) aynı görünümü buradan alır. Seçili sekme: açık metin + altında
// çelik mavisi şerit; diğerleri soluk. Dolu mavi vurgu asıl eylemlere kalır.
//
// `ilerleme` verilirse (Akış'ta kaydırarak geçiş) şerit parmağı izler:
// 0 = ilk sekme, 1 = ikinci … ara değerler kaydırma sırasında.

export interface SekmeSecenegi<K extends string> {
  key: K;
  label: string;
}

interface SekmeSeciciProps<K extends string> {
  secenekler: readonly SekmeSecenegi<K>[];
  secili: K;
  /** Aynı sekmeyle de çağrılabilir: yalnız seçimi yazmalı. */
  onSec: (key: K) => void;
  ilerleme?: Animated.Value | Animated.AnimatedInterpolation<number>;
  style?: StyleProp<ViewStyle>;
  /**
   * Seçici kayan sayfanın İÇİNDE (Profil). React Native, sayfa hareket ederken
   * içindeki `onPress`'i yutar; art arda basınca sekme geçmezdi. Ham dokunuş
   * yutulmaz, sekme ondan da seçilir.
   */
  kayanSayfada?: boolean;
}

const SERIT_ORANI = 0.6;
/** Parmak bundan çok oynadıysa basış değil kaydırmadır. */
const OYNAMA_PAYI = 10;

export default function SekmeSecici<K extends string>({ secenekler, secili, onSec, ilerleme, style, kayanSayfada = false }: SekmeSeciciProps<K>) {
  const [genislik, setGenislik] = useState(0);
  const dilim = secenekler.length > 0 ? genislik / secenekler.length : 0;
  const basis = useRef<{ x: number; y: number } | null>(null);
  const hamDokunus = (key: K) => (!kayanSayfada || Platform.OS === 'web' ? undefined : {
    onTouchStart: (e: GestureResponderEvent) => { basis.current = { x: e.nativeEvent.pageX, y: e.nativeEvent.pageY }; },
    onTouchCancel: () => { basis.current = null; },
    onTouchEnd: (e: GestureResponderEvent) => {
      const ilk = basis.current;
      basis.current = null;
      if (!ilk) return;
      if (Math.hypot(e.nativeEvent.pageX - ilk.x, e.nativeEvent.pageY - ilk.y) <= OYNAMA_PAYI) onSec(key);
    },
  });
  const onLayout = (e: LayoutChangeEvent) => setGenislik(e.nativeEvent.layout.width);

  return (
    <View style={[styles.satir, style]} accessibilityRole="tablist" onLayout={onLayout}>
      {secenekler.map((s) => {
        const aktif = s.key === secili;
        return (
          <Pressable
            key={s.key}
            accessibilityRole="tab"
            accessibilityState={{ selected: aktif }}
            // «Zaten seçili» diye elenmez: hızlı basışta ekran henüz çizilmemiştir,
            // eski seçime bakıp atlamak son basışı kaybettirirdi (telefonda, 2026-12-23).
            onPress={() => onSec(s.key)}
            style={styles.sekme}
            {...hamDokunus(s.key)}
          >
            <Text style={[styles.metin, aktif && styles.metinAktif]} numberOfLines={1}>
              {s.label}
            </Text>
            <View style={[styles.serit, !ilerleme && aktif && styles.seritAktif]} />
          </Pressable>
        );
      })}
      {ilerleme && dilim > 0 ? (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.seritAktif,
            styles.kayanSerit,
            {
              width: dilim * SERIT_ORANI,
              left: dilim * ((1 - SERIT_ORANI) / 2),
              transform: [{ translateX: Animated.multiply(ilerleme, dilim) }],
            },
          ]}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  satir: {
    flexDirection: 'row',
    borderBottomWidth: 1,
    borderBottomColor: MOBILE_PALETTE.border,
  },
  sekme: {
    flex: 1,
    alignItems: 'center',
    paddingTop: 10,
  },
  metin: {
    color: MOBILE_PALETTE.mutedDeep,
    fontSize: 14,
    fontWeight: '600',
  },
  metinAktif: {
    color: MOBILE_PALETTE.text,
  },
  // Şerit satırın alt çizgisinin ÜSTÜNE biner (-1), böylece iki çizgi yan
  // yana değil tek çizgi gibi görünür.
  serit: {
    marginTop: 10,
    marginBottom: -1,
    height: 2,
    width: `${SERIT_ORANI * 100}%`,
    borderRadius: 1,
    backgroundColor: 'transparent',
  },
  seritAktif: {
    backgroundColor: MOBILE_PALETTE.steel,
  },
  kayanSerit: {
    position: 'absolute',
    bottom: -1,
    height: 2,
    borderRadius: 1,
  },
});
