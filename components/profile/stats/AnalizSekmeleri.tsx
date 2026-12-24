import { nativeColor } from '../../../constants/mobilePalette';
import React from 'react';
import { Animated, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Film, Tv } from '../../icons';
import type { SekmeSecenegi } from '../../SekmeSecici';
import type { StatsTab } from '../../../hooks/useProfileStatistics';

// Detaylı Analiz'in «Diziler · Filmler» hapı. Görünümü BİLEREK ortak
// `SekmeSecici`'den farklı: kullanıcı bu ekranın hapını korudu (2026-12-22).
// Kaydırırken mavi zemin bir haptan ötekine geçer; durunca eskisiyle aynıdır.

const SIMGELER = { shows: Tv, movies: Film } as const;

export function useAnalizSekmeleri(): SekmeSecenegi<StatsTab>[] {
  const { t } = useTranslation('media');
  return [
    { key: 'shows', label: t('statsShowsTab', 'Diziler') },
    { key: 'movies', label: t('statsMoviesTab', 'Filmler') },
  ];
}

interface AnalizSekmeleriProps {
  secili: StatsTab;
  onSec: (sekme: StatsTab) => void;
  ilerleme: Animated.AnimatedInterpolation<number> | undefined;
}

export default function AnalizSekmeleri({ secili, onSec, ilerleme }: AnalizSekmeleriProps) {
  const sekmeler = useAnalizSekmeleri();
  return (
    <View style={styles.tabsWrap}>
      <View style={styles.tabsContainer} accessibilityRole="tablist">
        {sekmeler.map(({ key, label }, sira) => {
          const aktif = key === secili;
          const Simge = SIMGELER[key];
          const opacity = ilerleme
            ? ilerleme.interpolate({ inputRange: [0, 1], outputRange: sira === 0 ? [1, 0] : [0, 1] })
            : Number(aktif);
          return (
            <TouchableOpacity
              key={key}
              style={styles.tab}
              onPress={() => onSec(key)}
              activeOpacity={0.85}
              accessibilityRole="tab"
              accessibilityState={{ selected: aktif }}
            >
              <Animated.View pointerEvents="none" style={[styles.tabActive, { opacity }]} />
              <Simge size={13} color={aktif ? nativeColor('text', '#2563EB') : nativeColor('muted', '#94a3b8')} />
              <Text style={[styles.tabText, aktif && styles.tabTextActive]}>{label}</Text>
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  tabsWrap: {
    alignItems: 'center',
    marginBottom: 8,
  },
  tabsContainer: {
    flexDirection: 'row',
    gap: 6,
    backgroundColor: 'rgba(255,255,255,0.05)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
    borderRadius: 22,
    padding: 4,
  },
  tab: {
    flexDirection: 'row',
    gap: 6,
    paddingVertical: 8,
    paddingHorizontal: 18,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 18,
  },
  tabActive: {
    ...StyleSheet.absoluteFillObject,
    borderRadius: 18,
    backgroundColor: nativeColor('primary', 'rgba(37,99,235,0.16)'),
  },
  tabText: {
    fontSize: 13,
    fontWeight: '500',
    color: nativeColor('muted', '#94a3b8'),
  },
  tabTextActive: {
    color: nativeColor('text', '#2563EB'),
    fontWeight: '700',
  },
});
