import React, { createContext, useContext } from 'react';
import { Animated, StyleSheet, type LayoutChangeEvent, type StyleProp, type ViewStyle } from 'react-native';
import { MOBILE_PALETTE } from '../../constants/mobilePalette';
import type { Kayma, SatirOlc } from '../../hooks/useKartKaymasi';

export const KaymaContext = createContext<{ kayma: Kayma | null; olc: SatirOlc }>({ kayma: null, olc: () => {} });

interface HucreProps {
  cellKey: string;
  style?: StyleProp<ViewStyle>;
  onLayout?: (e: LayoutChangeEvent) => void;
  children?: React.ReactNode;
}

/** `upNext:header` → `#upNext`, `upNext:123` → `123`. */
export const satirAdi = (cellKey: string): string => {
  const [bolum, ad] = cellKey.split(':');
  return ad === 'header' ? `#${bolum}` : ad === 'footer' ? `/${bolum}` : ad;
};

/**
 * Takip listesinin hücresi. Yer değiştirmede eski yerinden yenisine kayar; yukarı
 * çıkan kart öne gelir, hafifçe büyür ve kenarı parlar. Hücrenin kendisi kaydırılır,
 * yoksa kart komşu hücrelerin altında kalırdı.
 */
export default function KayanHucre({ cellKey, style, onLayout, children, ...kalan }: HucreProps) {
  const { kayma, olc } = useContext(KaymaContext);
  const satir = satirAdi(cellKey);
  const yukselen = !!kayma?.yukselen.has(satir);
  const fark = kayma?.farklar.get(satir) ?? 0;

  return (
    <Animated.View
      {...kalan}
      onLayout={(e: LayoutChangeEvent) => {
        olc(satir, e.nativeEvent.layout.height);
        onLayout?.(e);
      }}
      style={[
        style,
        yukselen && styles.onde,
        !!kayma && !!fark && {
          transform: [
            { translateY: kayma.ilerleyis.interpolate({ inputRange: [0, 1], outputRange: [fark, 0] }) },
            { scale: yukselen ? kayma.ilerleyis.interpolate({ inputRange: [0, 0.5, 1], outputRange: [1, 1.03, 1] }) : 1 },
          ],
        },
      ]}
    >
      {children}
      {yukselen && <Animated.View style={[styles.kenar, { opacity: kayma!.vurgu, pointerEvents: 'none' }]} />}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  onde: { zIndex: 5 },
  // `EpisodeCardMobile` kartının tam üstü (alt boşluğu 12, köşesi 14).
  kenar: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 12,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: MOBILE_PALETTE.steel,
  },
});
