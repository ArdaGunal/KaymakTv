import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { View, Text, ScrollView, TouchableOpacity, StyleSheet, RefreshControl } from 'react-native';

import EpisodeCard from '../../../components/EpisodeCard';
import ShowTrackCardWeb from '../../../components/tracking/ShowTrackCardWeb';
import KartKaymasiWeb from '../../../components/tracking/KartKaymasiWeb';
import SkeletonLoader from '../../../components/SkeletonLoader';
import { getTrendingShows } from '../../../services/traktApi';
import { useAuth } from '../../../context/AuthContext';
import { useKaymakYetenekleri } from '../../../hooks/useKaymakYetenekleri';
import { useLibrarySelector, useLibraryActions } from '../../../context/LibraryContext';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import WebCarousel from '../../../components/web/WebCarousel';
import { useRouter } from 'expo-router';
import { useDetailLayout } from '../../../hooks/useDetailLayout';
import { useResponsive } from '../../../hooks/useResponsive';
import DizilerMasaustu from '../../../screens/DizilerMasaustu';
import IndexMobile from '../../../screens/IndexMobile';
import LoginPaywall from '../../../components/LoginPaywall';
import { useDashboardData } from '../../../hooks/useDashboardData';
import type { TrackingCard } from '../../../store/tracking/trackingLogic';
import type { TrackingCategoryKey } from '../../../store/tracking/useTrackingStore';
import { useTrackingShows } from '../../../hooks/useTrackingShows';
import { groupByDateGroup } from '../../../utils/groupByDateGroup';
import AktarimBandi from '../../../components/library/AktarimBandi';
import { useAktarimGorunumu } from '../../../hooks/useAktarimGorunumu';
import { buyukBaslik } from '../../../utils/gorunenBaslik';
import { nativeColor } from '../../../constants/mobilePalette';
import { useUpcomingTab } from '../../../hooks/useUpcomingTab';

/** ≥1024 px yeni masaüstü ekranı; altı (tablet ve telefon tarayıcısı) aşağıdaki eski ekran. */
export default function DizilerScreenWeb() {
  const { isDesktopWeb } = useDetailLayout();
  return isDesktopWeb ? <DizilerMasaustu /> : <DizilerTablet />;
}

function DizilerTablet() {
  const { isDesktop } = useResponsive();
  const insets = useSafeAreaInsets();
  const router = useRouter();

  const { activeTab, renderedTab, handleTabChange } = useUpcomingTab();
  const { t, i18n } = useTranslation('media');
  // §C33: aktarım sürerken "boş" YALANI gösterilmez (mobil ikizle aynı kural).
  const aktarim = useAktarimGorunumu();

  const [trendingFallback, setTrendingFallback] = useState<any[]>([]);
  const [isTrendingLoading, setIsTrendingLoading] = useState(false);

  const { accessToken, isGuest } = useAuth();

  const { kutuphane } = useKaymakYetenekleri();
  const [refreshing, setRefreshing] = useState(false);

  // ── Yeni izole takip modülü (İzleme sekmesi kategorileri). Masaüstü görünümü
  // bilinçli olarak Netflix tarzı yatay carousel'ler kullanır (mobildeki
  // aç/kapa akordeon YERİNE) — geniş masaüstü ekranında bu, kullanıcının
  // tercih ettiği görsel dil. Kategorizasyon verisi (categories) mobille
  // BİREBİR aynı `useTrackingShows`'tan geliyor, yalnızca GÖSTERİM farklı.
  const { categories, tasinan, isLoading: trackingLoading, isEmpty, dropShow } = useTrackingShows();

  // ── Yaklaşan (takvim) sekmesi eski, sağlam hattı kullanmaya devam eder.
  const { watchedShows, watchlistShows, calendarShows, showProgressMap, calendarSeasonsMap, hiddenShowIds } = useLibrarySelector((s) => ({
    watchedShows: s.watchedShows,
    watchlistShows: s.watchlistShows,
    calendarShows: s.calendarShows,
    showProgressMap: s.showProgressMap,
    calendarSeasonsMap: s.calendarSeasonsMap,
    hiddenShowIds: s.hiddenShowIds,
  }));
  const { refreshLibrary } = useLibraryActions();

  // "Yaklaşan" sekmesi görünür değilken bu ağır hesap tamamen atlanır (bkz.
  // useDashboardData'nın `enabled` parametresi).
  const { upcomingShows } = useDashboardData(
    watchedShows,
    watchlistShows,
    calendarShows,
    showProgressMap,
    calendarSeasonsMap,
    i18n.language,
    hiddenShowIds,
    renderedTab === 'yaklasan'
  );
  const groupedUpcomingShows = useMemo(() => groupByDateGroup(upcomingShows), [upcomingShows]);

  const fetchTrendingFallback = useCallback(async () => {
    setIsTrendingLoading(true);
    try {
      const data = await getTrendingShows();
      const formattedData = data.map((item: any, index: number) => ({
        id: item.show.ids.trakt,
        showName: buyukBaslik(item.show, i18n.language, t('unnamedShow')),
        season: 1,
        episode: 1,
        title: `${item.show.year || ''} - ${item.watchers} ${t('watching')}`,
        tags: index < 3 ? ['TRENDING'] : [],
        image: null,
      }));
      setTrendingFallback(formattedData);
    } catch (error) {
      console.log('Trendler çekilemedi', error);
    } finally {
      setIsTrendingLoading(false);
    }
  }, [t]);

  useEffect(() => {
    if (!accessToken && !isGuest) {
      fetchTrendingFallback();
    }
  }, [accessToken, isGuest, fetchTrendingFallback]);

  const onRefresh = useCallback(async () => {
    if (!accessToken) return;
    setRefreshing(true);
    await refreshLibrary();
    setRefreshing(false);
  }, [accessToken, refreshLibrary]);

  // Trend/yaklaşan için eski yatay EpisodeCard hâlâ kullanılır.
  const renderEpisodeItem = useCallback(
    ({ item }: { item: any }) => <EpisodeCard data={item} />,
    []
  );

  // Mobildeki gibi tam teşekküllü arama+filtre ekranına gider. Kategori
  // carousel'lerinin oku, ekranın o kategoriyle SÜZÜLMÜŞ açılması için
  // `?status=` parametresini taşır (bkz. useLibraryFilters `initialStatuses`) —
  // eskiden üç ok da parametresiz gidip TÜM dizileri gösteriyordu.
  const openViewAllShows = useCallback((statusKey?: string) => {
    router.push((statusKey ? `/(protected)/library/shows?status=${statusKey}` : '/(protected)/library/shows') as any);
  }, [router]);

  const renderTrackCarousel = (title: string, data: TrackingCard[], statusKey: TrackingCategoryKey) =>
    data.length > 0 ? (
      <WebCarousel
        title={title}
        data={data}
        renderItem={({ item }) => <ShowTrackCardWeb data={item} progressStatus={statusKey} onToggleDropped={dropShow} />}
        onViewAll={() => openViewAllShows(statusKey)}
      />
    ) : null;

  // `showViewAll=false`: misafirin gördüğü trend dizileri carousel'i için —
  // `/library/shows` kişisel kütüphaneyi gösterir, misafirin hiç kütüphanesi
  // yok, o yüzden orada "Tümünü Gör" butonu hiç gösterilmiyor (boş bir ekrana
  // düşürmek yerine).
  const renderCarousel = (title: string, data: any[], showViewAll: boolean = true) => (
    // Sarmalayıcı şart: openViewAllShows doğrudan verilirse Pressable'ın
    // onPress event nesnesi `statusKey` parametresine sızıp URL'i bozar.
    <WebCarousel title={title} data={data} renderItem={renderEpisodeItem} onViewAll={showViewAll ? () => openViewAllShows() : undefined} />
  );

  if (!isDesktop) {
    return <IndexMobile />;
  }

  if (isGuest) {
    return (
      <View style={styles.pageBackground}>
        <View style={[styles.container, { paddingTop: insets.top + 24 }]}>
          <LoginPaywall message={t('media:loginToSeeShowsCalendar', 'Yaklaşan dizilerinizi ve kendi bölüm takviminizi oluşturmak için aramıza katılın!')} />
        </View>
      </View>
    );
  }

  // create_new — bkz. docs/HISTORY.md Madde 221. Google-only (Trakt'sız)
  // kullanıcı: masaüstü Diziler görünümü de mobil eşdeğeriyle (IndexMobile)
  // AYNI kısıtlamaya tabi — kişisel Trakt senkron verisi gerektirir.
  // 🔓 KAPI AÇILDI (2026-09-07, Madde 318). Kütüphane OKUMA yolu artık var
  // (`kaymakSync.ts`); Madde 221'in gerekçesi düştü.
  // 🔴 Koşulu buraya geri yazma — karar `useKaymakYetenekleri`'nde TEK yerde.
  if (!kutuphane) {
    return (
      <View style={styles.pageBackground}>
        <View style={[styles.container, { paddingTop: insets.top + 24 }]}>
          <LoginPaywall
            title={t('common:connectTraktTitle', 'Trakt Hesabını Bağla')}
            message={t('common:connectTraktDesc', 'Kütüphaneni görmek ve senkronlamak için Trakt hesabını bağlaman gerekiyor.')}
            buttonLabel={t('common:connectTraktButton', "Trakt'a Bağlan")}
          />
        </View>
      </View>
    );
  }

  const trackingSkeleton = accessToken && renderedTab === 'izleme' && trackingLoading && isEmpty;

  return (
    <View style={styles.pageBackground}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        style={styles.container}
        contentContainerStyle={[styles.contentContainer, { paddingTop: insets.top + 24, paddingBottom: insets.bottom + 100 }]}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#ffffff" colors={['#ffffff']} progressBackgroundColor="#262626" />
        }
      >
        <View style={styles.segmentedControlContainer}>
          <TouchableOpacity
            style={[styles.segmentedTab, activeTab === 'izleme' && styles.segmentedTabActive]}
            onPress={() => handleTabChange('izleme')}
            activeOpacity={0.8}
          >
            <Text style={[styles.segmentedTabText, activeTab === 'izleme' && styles.segmentedTabTextActive]}>{t('watchlistTab')}</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.segmentedTab, activeTab === 'yaklasan' && styles.segmentedTabActive]}
            onPress={() => handleTabChange('yaklasan')}
            activeOpacity={0.8}
          >
            <Text style={[styles.segmentedTabText, activeTab === 'yaklasan' && styles.segmentedTabTextActive]}>{t('upcomingTab')}</Text>
          </TouchableOpacity>
        </View>

        {/* §C33 — otomatik Trakt aktarımı bandı (mobil ikiziyle aynı bileşen). */}
        <AktarimBandi />

        {trackingSkeleton ? (
          <View style={{ marginTop: 8 }}>
            <Text style={styles.categoryTitle}>{t('upNext')}</Text>
            <View style={styles.skeletonRow}>
              <SkeletonLoader width={180} height={270} borderRadius={8} />
              <SkeletonLoader width={180} height={270} borderRadius={8} />
              <SkeletonLoader width={180} height={270} borderRadius={8} />
              <SkeletonLoader width={180} height={270} borderRadius={8} />
            </View>
          </View>
        ) : isTrendingLoading && !accessToken ? (
          <View style={styles.skeletonRow}>
            <SkeletonLoader width={180} height={270} borderRadius={8} />
            <SkeletonLoader width={180} height={270} borderRadius={8} />
            <SkeletonLoader width={180} height={270} borderRadius={8} />
          </View>
        ) : renderedTab === 'yaklasan' && accessToken ? (
          groupedUpcomingShows.length > 0 ? (
            groupedUpcomingShows.map((group) => <React.Fragment key={group.title}>{renderCarousel(group.title, group.data)}</React.Fragment>)
          ) : (
            <Text style={styles.emptyText}>{aktarim.bosNedeni || (aktarim.aktarimSuruyor ? aktarim.bosMetni : t('noUpcomingShows'))}</Text>
          )
        ) : !accessToken ? (
          <>
            <View style={styles.filterRow}>
              <View style={styles.filterPill}>
                <Text style={styles.filterPillText}>{t('trendShowsApi')}</Text>
              </View>
            </View>
            {renderCarousel(t('trendShowsApi'), trendingFallback, false)}
          </>
        ) : (
          <KartKaymasiWeb tasinan={tasinan}>
            {renderTrackCarousel(t('upNext'), categories.upNext, 'upNext')}
            {renderTrackCarousel(t('paused'), categories.paused, 'paused')}
            {renderTrackCarousel(t('notStarted'), categories.notStarted, 'notStarted')}

            {isEmpty && <Text style={styles.emptyText}>{aktarim.bosNedeni || (aktarim.aktarimSuruyor ? aktarim.bosMetni : t('noShowsInCategory'))}</Text>}
          </KartKaymasiWeb>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  pageBackground: { flex: 1, backgroundColor: nativeColor('background', '#0B1120') },
  container: { flex: 1 },
  contentContainer: {
    maxWidth: 1200,
    width: '100%',
    alignSelf: 'center',
    paddingHorizontal: 32,
  },
  segmentedControlContainer: {
    flexDirection: 'row',
    backgroundColor: nativeColor('surface', 'rgba(255,255,255,0.06)'),
    borderWidth: 1,
    borderColor: nativeColor('border', 'rgba(255,255,255,0.08)'),
    borderRadius: 24,
    padding: 4,
    marginBottom: 32,
    alignSelf: 'flex-start',
    minWidth: 300,
  },
  segmentedTab: { flex: 1, paddingVertical: 10, paddingHorizontal: 18, alignItems: 'center', borderRadius: 20 },
  segmentedTabActive: {
    backgroundColor: nativeColor('primary', '#2563EB'),
    shadowColor: nativeColor('primary', '#3B82F6'),
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.35,
    shadowRadius: 6,
    elevation: 4,
  },
  segmentedTabText: { fontWeight: '600', color: nativeColor('muted', '#94a3b8'), fontSize: 13, letterSpacing: 0.5 },
  segmentedTabTextActive: { color: nativeColor('text', '#ffffff'), fontWeight: 'bold' },
  filterRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 24 },
  filterPill: { backgroundColor: 'rgba(82, 82, 82, 0.5)', paddingHorizontal: 16, paddingVertical: 6, borderRadius: 9999 },
  filterPillText: { color: nativeColor('text', '#ffffff'), fontSize: 12, fontWeight: '600', letterSpacing: 1 },
  categoryTitle: { color: nativeColor('text', '#f8fafc'), fontSize: 24, fontWeight: 'bold', marginBottom: 16, letterSpacing: 0.5 },
  skeletonRow: { flexDirection: 'row', gap: 16, marginBottom: 32, flexWrap: 'wrap' },
  emptyText: { color: nativeColor('mutedDeep', '#64748b'), paddingVertical: 40, fontStyle: 'italic', fontSize: 16 },
});
