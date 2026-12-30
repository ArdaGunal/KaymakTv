import React, { useState, useMemo, useCallback } from 'react';
import { View, Text, ScrollView, TouchableOpacity, StyleSheet, RefreshControl } from 'react-native';

import MovieCard from '../../../components/movies/MovieCard';
import SkeletonLoader from '../../../components/SkeletonLoader';
import SyncErrorState from '../../../components/SyncErrorState';
import { useAuth } from '../../../context/AuthContext';
import { useKaymakYetenekleri } from '../../../hooks/useKaymakYetenekleri';
import { useLibrarySelector, useLibraryActions } from '../../../context/LibraryContext';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import WebCarousel from '../../../components/web/WebCarousel';
import { useRouter } from 'expo-router';
import { useDetailLayout } from '../../../hooks/useDetailLayout';
import { useResponsive } from '../../../hooks/useResponsive';
import FilmlerMasaustu from '../../../screens/FilmlerMasaustu';
import MoviesMobile from '../../../screens/MoviesMobile';
import LoginPaywall from '../../../components/LoginPaywall';
import { useMoviesDashboardData } from '../../../hooks/useMoviesDashboardData';
import { groupByDateGroup } from '../../../utils/groupByDateGroup';
import AktarimBandi from '../../../components/library/AktarimBandi';
import { useAktarimGorunumu } from '../../../hooks/useAktarimGorunumu';
import { nativeColor } from '../../../constants/mobilePalette';
import { useUpcomingTab } from '../../../hooks/useUpcomingTab';
import { useKutuphaneHazir } from '../../../hooks/useKutuphaneHazir';
import { filmHataEkraniMi, filmIskeletiMi } from '../../../utils/filmIskeleti';

/** ≥1024 px yeni masaüstü ekranı; altı (tablet ve telefon tarayıcısı) aşağıdaki eski ekran. */
export default function MoviesScreenWeb() {
  const { isDesktopWeb } = useDetailLayout();
  return isDesktopWeb ? <FilmlerMasaustu /> : <FilmlerTablet />;
}

function FilmlerTablet() {
  const { isDesktop } = useResponsive();
  const router = useRouter();

  const insets = useSafeAreaInsets();
  const { activeTab, renderedTab, handleTabChange } = useUpcomingTab();
  const { t, i18n } = useTranslation('media');
  // §C33: aktarım sürerken "boş" YALANI gösterilmez (mobil ikizle aynı kural).
  const aktarim = useAktarimGorunumu();


  const { accessToken, isGuest } = useAuth();

  const { kutuphane } = useKaymakYetenekleri();
  const kutuphaneHazir = useKutuphaneHazir();
  const [refreshing, setRefreshing] = useState(false);

  // Katı seçici: yalnızca film dilimleri — showProgressMap vb. değiştiğinde bu ekran render OLMAZ.
  const { watchlistMovies, calendarMovies, isMoviesLoading, hiddenMovieIds, hasSyncError } = useLibrarySelector(s => ({
    watchlistMovies: s.watchlistMovies,
    calendarMovies: s.calendarMovies,
    isMoviesLoading: s.isMoviesLoading,
    hiddenMovieIds: s.hiddenMovieIds,
    hasSyncError: s.hasSyncError,
  }));
  const { refreshLibrary, toggleHiddenFromProgress } = useLibraryActions();

  // Dizi kartlarındaki 3-nokta menüsüyle aynı özellik film kartlarında da var —
  // "Bırak" doğrudan Trakt'ın "İlerlemeyi Gizle" uç noktasına bağlıdır (bkz.
  // toggleHiddenFromProgress), dizilerle birebir aynı mekanizma.
  const { watchlistMoviesList, upcomingMovies } = useMoviesDashboardData(
    watchlistMovies,
    calendarMovies,
    i18n.language,
    hiddenMovieIds
  );

  const groupedUpcomingMovies = useMemo(() => groupByDateGroup(upcomingMovies), [upcomingMovies]);
  // HIZ-PAKETI A: iskelet yalnız çizilen sekmenin listesi boşken (telefonla aynı yardımcı).
  const iskelet = filmIskeletiMi({
    listeBos: renderedTab === 'yaklasan' ? groupedUpcomingMovies.length === 0 : watchlistMoviesList.length === 0,
    isMoviesLoading, kutuphaneHazir, oturumVar: !!accessToken,
  });

  // Eşitleme düşünce «film yok» denmez (telefonla aynı karar).
  const hata = filmHataEkraniMi({
    sekme: renderedTab === 'yaklasan' ? 'yaklasan' : 'izleme',
    listeBos: renderedTab === 'yaklasan' ? groupedUpcomingMovies.length === 0 : watchlistMoviesList.length === 0,
    isMoviesLoading, hasSyncError, aktarimSuruyor: aktarim.aktarimSuruyor,
  });

  const onRefresh = useCallback(async () => {
    if (!accessToken) return;
    setRefreshing(true);
    await refreshLibrary();
    setRefreshing(false);
  }, [accessToken, refreshLibrary]);

  const renderMovieItem = useCallback(
    ({ item }: { item: any }) => (
      <MovieCard
        data={item}
        onToggleDropped={() => toggleHiddenFromProgress(item.id, 'movie', false)}
      />
    ),
    [toggleHiddenFromProgress]
  );

  // Filmler sekmesindeki her carousel mobildeki gibi tam teşekküllü arama+filtre
  // ekranına gider. `/library/movies`'in varsayılan listesi İZLENENLER olduğu
  // için "İzlenecekler" carousel'inin oku `?status=watchlist` taşır — eskiden
  // parametresiz gidip alakasız bir liste (izlenen filmler) açıyordu.
  const openViewAllMovies = useCallback((statusKey?: string) => {
    router.push((statusKey ? `/(protected)/library/movies?status=${statusKey}` : '/(protected)/library/movies') as any);
  }, [router]);

  const renderCarousel = (title: string, data: any[], statusKey?: string) => (
    <WebCarousel
      title={title}
      data={data}
      renderItem={renderMovieItem}
      onViewAll={() => openViewAllMovies(statusKey)}
    />
  );

  if (!isDesktop) {
    return <MoviesMobile />;
  }

  if (isGuest) {
    return (
      <View style={styles.pageBackground}>
        <View style={[styles.container, { paddingTop: insets.top + 24 }]}>
          <LoginPaywall message={t('loginToSeeCalendar', 'Yaklaşan filmlerinizi ve kendi izleme takviminizi oluşturmak için aramıza katılın!')} />
        </View>
      </View>
    );
  }

  // create_new — bkz. docs/HISTORY.md Madde 221. Google-only (Trakt'sız)
  // kullanıcı: masaüstü Filmler görünümü de mobil eşdeğeriyle (MoviesMobile)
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

  return (
    <View style={styles.pageBackground}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        style={styles.container}
        contentContainerStyle={[styles.contentContainer, { paddingTop: insets.top + 24, paddingBottom: insets.bottom + 100 }]}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor="#ffffff"
            colors={['#ffffff']}
            progressBackgroundColor="#262626"
          />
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

        {iskelet ? (
          <View style={{ marginTop: 24 }}>
             {/* İskelet başlığı da gerçek karusel başlığıyla aynı olmalı ki
                 yükleme bitince metin zıplamasın. */}
             <Text style={styles.categoryTitle}>{t('filterWatchlist')}</Text>
             <View style={{ flexDirection: 'row', gap: 16, marginBottom: 32 }}>
                <SkeletonLoader width={180} height={270} borderRadius={8} />
                <SkeletonLoader width={180} height={270} borderRadius={8} />
                <SkeletonLoader width={180} height={270} borderRadius={8} />
                <SkeletonLoader width={180} height={270} borderRadius={8} />
             </View>
          </View>
        ) : hata ? (
          <SyncErrorState onRetry={refreshLibrary} />
        ) : renderedTab === 'yaklasan' ? (
          groupedUpcomingMovies.length > 0 ? (
            groupedUpcomingMovies.map(group => (
              <React.Fragment key={group.title}>
                {renderCarousel(group.title, group.data)}
              </React.Fragment>
            ))
          ) : (
            <Text style={styles.emptyText}>{aktarim.bosNedeni || (aktarim.aktarimSuruyor ? aktarim.bosMetni : t('noUpcomingMovies'))}</Text>
          )
        ) : (
          <>
            {/* ESKİ KALINTI: burada `t('notStarted')` — yani "Henüz Başlanmadı" —
                kullanılıyordu. O bir DİZİ terimi (takip modülünün 4 kategorisinden
                biri) ve filmlerde hiçbir karşılığı yok; filmler kopyalanırken
                dizilerden sızmış. Doğru terim "İzlenecekler". */}
            {renderCarousel(t('filterWatchlist'), watchlistMoviesList, 'watchlist')}

            {watchlistMoviesList.length === 0 && (
              <Text style={styles.emptyText}>{aktarim.bosNedeni || (aktarim.aktarimSuruyor ? aktarim.bosMetni : t('noWatchlistMovies'))}</Text>
            )}
          </>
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

  // Masaüstü seçicisi: cam yüzey + dolu mavi hap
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
  segmentedTab: {
    flex: 1,
    paddingVertical: 10,
    paddingHorizontal: 18,
    alignItems: 'center',
    borderRadius: 20,
  },
  segmentedTabActive: {
    backgroundColor: nativeColor('primary', '#2563EB'),
    shadowColor: nativeColor('primary', '#3B82F6'),
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.35,
    shadowRadius: 6,
    elevation: 4,
  },
  segmentedTabText: {
    fontWeight: '600',
    color: nativeColor('muted', '#94a3b8'),
    fontSize: 13,
    letterSpacing: 0.5,
  },
  segmentedTabTextActive: {
    color: nativeColor('text', '#ffffff'),
    fontWeight: 'bold',
  },

  categoryTitle: {
    color: nativeColor('text', '#f8fafc'),
    fontSize: 24,
    fontWeight: 'bold',
    marginBottom: 16,
    letterSpacing: 0.5,
  },

  emptyText: { color: nativeColor('mutedDeep', '#64748b'), paddingVertical: 40, fontStyle: 'italic', fontSize: 16 },
});
