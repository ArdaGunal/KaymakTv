import React, { memo, useRef } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Animated, Easing, Platform, type StyleProp, type ViewStyle } from 'react-native';
import { ChevronDown, PlayCircle, Bookmark, PauseCircle } from '../icons';
import type { TrackingCategoryKey } from '../../store/tracking/useTrackingStore';
import { MOBILE_PALETTE } from '../../constants/mobilePalette';

const SECTION_META: Record<TrackingCategoryKey, { Icon: React.ComponentType<any>; tint: string; bg: string }> = {
  upNext: { Icon: PlayCircle, tint: MOBILE_PALETTE.steel, bg: MOBILE_PALETTE.steelTint },
  paused: { Icon: PauseCircle, tint: MOBILE_PALETTE.steel, bg: MOBILE_PALETTE.steelTint },
  notStarted: { Icon: Bookmark, tint: MOBILE_PALETTE.steel, bg: MOBILE_PALETTE.steelTint },
};

// Başlık, hem liste İÇİNDE hem de yapışkan OVERLAY olarak aynı bileşenle
// render edilir — ikisinin birebir aynı görünmesi bu tekilliğin garantisi.
// Tek fark dış sarmalayıcının stili (`wrapperStyle`): listede negatif margin
// ile `styles.list`in yatay padding'ini iptal eder, overlay'de ise mutlak
// konumlanır. İçerideki "hap" (pill) tasarımı iki durumda da aynıdır.
const TakipBolumBasligi = memo(function TakipBolumBasligi({
  sectionKey,
  title,
  count,
  collapsed,
  onToggle,
  wrapperStyle,
}: {
  sectionKey: TrackingCategoryKey;
  title: string;
  count: number;
  collapsed: boolean;
  onToggle: (key: TrackingCategoryKey) => void;
  wrapperStyle: StyleProp<ViewStyle>;
}) {
  const rotateAnim = useRef(new Animated.Value(collapsed ? 0 : 1)).current;

  React.useEffect(() => {
    Animated.timing(rotateAnim, {
      toValue: collapsed ? 0 : 1,
      duration: 220,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: Platform.OS !== 'web',
    }).start();
  }, [collapsed, rotateAnim]);

  const rotate = rotateAnim.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '180deg'] });
  const meta = SECTION_META[sectionKey];
  const Icon = meta.Icon;

  return (
    // Sarmalayıcının KATI (opak) arka planı zorunlu: overlay başlık listenin
    // üstünde asılı dururken altından kayan afişler yarı saydam bir zeminden
    // sızıp içerikle çakışırdı. BlurView (glassmorphism) yerine bilinçli olarak
    // katı renk seçildi — her kare yeniden çizilen bir GPU efekti Android'de
    // ekstra render riski katardı.
    <View style={wrapperStyle}>
      <TouchableOpacity style={styles.categoryHeader} activeOpacity={0.7} onPress={() => onToggle(sectionKey)}>
        <View style={styles.categoryHeaderLeft}>
          <View style={[styles.categoryIconBox, { backgroundColor: meta.bg }]}>
            <Icon size={16} color={meta.tint} />
          </View>
          <Text style={styles.categoryTitle}>{title}</Text>
          <View style={styles.badgeContainer}>
            <Text style={styles.badgeText}>{count}</Text>
          </View>
        </View>
        <Animated.View style={{ transform: [{ rotate }] }}>
          <ChevronDown size={20} color={MOBILE_PALETTE.mutedDeep} />
        </Animated.View>
      </TouchableOpacity>
    </View>
  );
});

export default TakipBolumBasligi;

const styles = StyleSheet.create({
  categoryHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 13,
    marginBottom: 12,
    backgroundColor: MOBILE_PALETTE.surface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: MOBILE_PALETTE.border,
  },
  categoryHeaderLeft: { flexDirection: 'row', alignItems: 'center', flex: 1 },
  categoryIconBox: {
    width: 30,
    height: 30,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
  },
  categoryTitle: { color: MOBILE_PALETTE.text, fontSize: 15, fontWeight: '700', letterSpacing: 0.2 },
  badgeContainer: {
    backgroundColor: MOBILE_PALETTE.raised,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 10,
    marginLeft: 10,
    minWidth: 26,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: { color: MOBILE_PALETTE.muted, fontSize: 12, fontWeight: '700' },
});
