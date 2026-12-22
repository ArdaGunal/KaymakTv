/**
 * CustomTabBar — mobil alt navigasyon (v1.0.4 UI, 2026-12-22).
 *
 * Kullanıcı kararı: yazısız, sabit, kaymayan çubuk. Beş simge EŞİT genişlikte
 * yuvalarda durur; seçim değişse de hiçbir simge yer değiştirmez. Seçili sekme
 * açık renkli simge ve çubuğun üst kenarındaki kısa çizgiyle belli olur; çizgi
 * yeni sekmenin üstüne kayar (sayfa içi `SekmeSecici` şeridiyle aynı renk).
 * Sekme adı ekranda yazmaz ama ekran okuyucuya `accessibilityLabel` olarak
 * gider; sayfanın adı her sekmenin üstündeki başlık satırında (`ScreenHeader`).
 *
 * Alt boşluk (`insets.bottom`) Android'in kendi tuşlarının / kaydırma
 * çizgisinin payıdır: simgeler her zaman onun ÜSTÜNDE kalır.
 */

import React, { memo, useEffect, useRef, useState } from 'react';
import { View, Pressable, StyleSheet, Platform, Animated, Easing, LayoutChangeEvent } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BlurView } from 'expo-blur';
import { Tv, Film, Users, Compass, User } from './icons';
import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { useTranslation } from 'react-i18next';
import { MOBILE_PALETTE } from '../constants/mobilePalette';

const TAB_ICONS: Record<string, React.ComponentType<any>> = {
  shows: Tv,
  movies: Film,
  feed: Users,
  explore: Compass,
  profile: User,
};

const ACTIVE_COLOR = MOBILE_PALETTE.text;
const INACTIVE_COLOR = MOBILE_PALETTE.mutedDeep;
const CIZGI_GENISLIGI = 28;

interface TabItemProps {
  isFocused: boolean;
  label: string;
  IconComponent: React.ComponentType<any>;
  onPress: () => void;
  onLongPress: () => void;
  testID?: string;
}

const TabItem = memo(function TabItem({ isFocused, label, IconComponent, onPress, onLongPress, testID }: TabItemProps) {
  return (
    <Pressable
      accessibilityRole="tab"
      accessibilityState={{ selected: isFocused }}
      accessibilityLabel={label}
      testID={testID}
      onPress={onPress}
      onLongPress={onLongPress}
      style={({ pressed }) => [styles.slot, pressed && styles.slotPressed]}
    >
      <IconComponent
        size={24}
        color={isFocused ? ACTIVE_COLOR : INACTIVE_COLOR}
        strokeWidth={isFocused ? 2.1 : 1.8}
      />
    </Pressable>
  );
});

/** Seçili sekmenin üstündeki çizgi. İlk ölçümde ve döndürmede kaymadan yerine oturur. */
function SeciliCizgi({ index, yuva }: { index: number; yuva: number }) {
  const x = useRef(new Animated.Value(index * yuva)).current;
  const sonYuva = useRef(yuva);

  useEffect(() => {
    const hedef = index * yuva;
    if (sonYuva.current !== yuva) {
      sonYuva.current = yuva;
      x.setValue(hedef);
      return;
    }
    const kayma = Animated.timing(x, {
      toValue: hedef,
      duration: 220,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: Platform.OS !== 'web',
    });
    kayma.start();
    return () => kayma.stop();
  }, [index, yuva, x]);

  return (
    <Animated.View
      pointerEvents="none"
      style={[styles.cizgi, { left: (yuva - CIZGI_GENISLIGI) / 2, transform: [{ translateX: x }] }]}
    />
  );
}

function CustomTabBar({ state, descriptors, navigation }: BottomTabBarProps) {
  const insets = useSafeAreaInsets();
  const { t } = useTranslation('navigation');
  const [genislik, setGenislik] = useState(0);
  const paddingBottom = Math.max(insets.bottom, 8);
  const yuva = genislik / state.routes.length;
  const onLayout = (e: LayoutChangeEvent) => setGenislik(e.nativeEvent.layout.width);

  return (
    <View style={[styles.outerWrapper, { paddingBottom }]}>
      <BlurView intensity={40} tint="dark" style={styles.blurContainer}>
        <View style={styles.tabBarContent} accessibilityRole="tablist" onLayout={onLayout}>
          {state.routes.map((route, index) => {
            const { options } = descriptors[route.key];
            const isFocused = state.index === index;
            const label = options.title ?? t(route.name, { defaultValue: route.name });
            const IconComponent = TAB_ICONS[route.name] || Tv;

            const onPress = () => {
              const event = navigation.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
              if (!isFocused && !event.defaultPrevented) {
                navigation.navigate(route.name, route.params);
              }
            };
            const onLongPress = () => {
              navigation.emit({ type: 'tabLongPress', target: route.key });
            };

            return (
              <TabItem
                key={route.key}
                isFocused={isFocused}
                label={options.tabBarAccessibilityLabel ?? label}
                IconComponent={IconComponent}
                onPress={onPress}
                onLongPress={onLongPress}
                testID={options.tabBarButtonTestID}
              />
            );
          })}
        </View>
      </BlurView>
      {yuva > 0 ? <SeciliCizgi index={state.index} yuva={yuva} /> : null}
    </View>
  );
}

export default memo(CustomTabBar);

const styles = StyleSheet.create({
  outerWrapper: {
    backgroundColor: MOBILE_PALETTE.background,
    borderTopWidth: 1,
    borderTopColor: MOBILE_PALETTE.border,
  },
  blurContainer: {
    backgroundColor: Platform.OS === 'android'
      ? MOBILE_PALETTE.navBackgroundAndroid
      : MOBILE_PALETTE.navBackgroundIos,
  },
  tabBarContent: {
    flexDirection: 'row',
    alignItems: 'stretch',
    paddingTop: 4,
  },
  slot: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 52,
  },
  slotPressed: {
    opacity: 0.6,
  },
  // Çubuğun üst kenar çizgisinin üstüne biner (-1): iki çizgi yan yana durmaz.
  cizgi: {
    position: 'absolute',
    top: -1,
    width: CIZGI_GENISLIGI,
    height: 2,
    borderRadius: 1,
    backgroundColor: MOBILE_PALETTE.steel,
  },
});
