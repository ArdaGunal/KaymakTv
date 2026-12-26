import { nativeColor } from '../constants/mobilePalette';
import { useUpcomingTab } from '../hooks/useUpcomingTab';
import React, { useState, useMemo, useCallback } from 'react';
import { View, Text, ScrollView, StyleSheet, SectionList, FlatList, RefreshControl, Platform } from 'react-native';

import MovieCard from '../components/movies/MovieCard';
import LoginPaywall from '../components/LoginPaywall';
import SkeletonLoader from '../components/SkeletonLoader';
import SyncErrorState from '../components/SyncErrorState';
import { useAuth } from '../context/AuthContext';
import { useKaymakYetenekleri } from '../hooks/useKaymakYetenekleri';
import { useLibrarySelector, useLibraryActions } from '../context/LibraryContext';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useMoviesDashboardData } from '../hooks/useMoviesDashboardData';
import { groupByDateGroup } from '../utils/groupByDateGroup';
import BosKutuphane from '../components/library/BosKutuphane';
import { useKutuphaneHazir } from '../hooks/useKutuphaneHazir';
import KutuphaneUstu from '../components/library/KutuphaneUstu';
import KutuphaneSayfalari from '../components/library/KutuphaneSayfalari';
import AktarimBandi from '../components/library/AktarimBandi';
import { useAktarimGorunumu } from '../hooks/useAktarimGorunumu';
import { filmHataEkraniMi, filmIskeletiMi } from '../utils/filmIskeleti';


export default function MoviesScreen() {
  const insets = useSafeAreaInsets();
  const { activeTab, handleTabChange } = useUpcomingTab();
  const { t, i18n } = useTranslation('media');
  // §C33: aktarım sürerken "boş" / "senkron başarısız" YALANI gösterilmez.
  const aktarim = useAktarimGorunumu();


  const { accessToken, isGuest } = useAuth();


  const { kutuphane } = useKaymakYetenekleri();
  const kutuphaneHazir = useKutuphaneHazir();
  // Katı seçici: yalnızca film dilimleri okunur; dizi/progress güncellemeleri bu ekranı render etmez.
  const { watchlistMovies, calendarMovies, isMoviesLoading, hiddenMovieIds, hasSyncError } = useLibrarySelector(s => ({
    watchlistMovies: s.watchlistMovies,
    calendarMovies: s.calendarMovies,
    isMoviesLoading: s.isMoviesLoading,
    hiddenMovieIds: s.hiddenMovieIds,
    hasSyncError: s.hasSyncError,
  }));

  // Dizi kartlarındaki 3-nokta menüsüyle (Bırak/Listeye Ekle/Favorile/Paylaş)
  // aynı özellik film kartlarında da var — "Bırak" doğrudan Trakt'ın
  // "İlerlemeyi Gizle" uç noktasına bağlıdır (bkz. toggleHiddenFromProgress),
  // dizilerle birebir aynı mekanizma.
  const { toggleHiddenFromProgress, refreshLibrary } = useLibraryActions();

  // Pull-to-refresh: `refreshLibrary` zaten hata durumunda ("Tekrar Dene",
  // SyncErrorState) kullanılıyordu — burada aşağı çekme jestine bağlanıyor.
  // `force=true` ile çağırdığı için (bkz. useLibraryActions) TTL'yi atlar.
  const [isRefreshing, setIsRefreshing] = useState(false);
  const handleRefresh = useCallback(async () => {
    setIsRefreshing(true);
    try {
      await refreshLibrary();
    } finally {
      setIsRefreshing(false);
    }
  }, [refreshLibrary]);

  const { watchlistMoviesList, upcomingMovies } = useMoviesDashboardData(
    accessToken ? watchlistMovies : [],
    accessToken ? calendarMovies : [],
    i18n.language,
    hiddenMovieIds
  );

  const groupedUpcomingMovies = useMemo(() => groupByDateGroup(upcomingMovies), [upcomingMovies]);

  // "Boş" ile "senkron başarısız oldu" ayrımı — bkz. SyncErrorState.tsx /
  // screens/IndexMobile.tsx'teki AYNI mantık (`utils/filmIskeleti.ts`).
  const hataOrtak = { isMoviesLoading, hasSyncError, aktarimSuruyor: aktarim.aktarimSuruyor };
  const showWatchlistSyncError = filmHataEkraniMi({ sekme: 'izleme', listeBos: watchlistMoviesList.length === 0, ...hataOrtak });
  const showUpcomingSyncError = filmHataEkraniMi({ sekme: 'yaklasan', listeBos: groupedUpcomingMovies.length === 0, ...hataOrtak });

  const renderMovieItem = useCallback(
    ({ item }: { item: any }) => (
      <MovieCard
        data={item}
        onToggleDropped={() => toggleHiddenFromProgress(item.id, 'movie', false)}
      />
    ),
    [toggleHiddenFromProgress]
  );

  if (isGuest) {
    return (
      <View style={[styles.container, { paddingTop: insets.top }]}>
        <KutuphaneUstu baslik={t('navigation:movies')} />
        <View style={styles.kilitAlani}>
          <LoginPaywall message={t('loginToSeeCalendar', 'Yaklaşan filmlerinizi ve kendi izleme takviminizi oluşturmak için aramıza katılın!')} />
        </View>
      </View>
    );
  }

  // create_new — bkz. docs/HISTORY.md Madde 221. Google-only (Trakt'sız)
  // kullanıcı: Filmler sekmesi kişisel Trakt senkron verisi gerektirdiği
  // için "Trakt'a bağla" boş durumu gösterilir.
  // 🔓 KAPI AÇILDI (2026-09-07, Madde 318). Eskiden burada
  // `authProvider === 'google'` gören bir erken dönüş vardı ve "Trakt'a
  // Bağlan" gösteriyordu — Madde 221'de doğruydu çünkü Kaymak hesabında
  // kütüphane OKUMA yolu yoktu. Artık var (`kaymakSync.ts`).
  //
  // 🔴 KOŞULU BURAYA GERİ YAZMA. Kapı dört ekranda dört kopyaydı; karar
  // artık `useKaymakYetenekleri`'nde TEK yerde (`kutuphane`).
  if (!kutuphane) {
    return (
      <View style={[styles.container, { paddingTop: insets.top }]}>
        <KutuphaneUstu baslik={t('navigation:movies')} />
        <View style={styles.kilitAlani}>
          <LoginPaywall
            title={t('common:connectTraktTitle', 'Trakt Hesabını Bağla')}
            message={t('common:connectTraktDesc', 'Kütüphaneni görmek ve senkronlamak için Trakt hesabını bağlaman gerekiyor.')}
            buttonLabel={t('common:connectTraktButton', "Trakt'a Bağlan")}
          />
        </View>
      </View>
    );
  }

  const yaklasanSecili = activeTab === 'yaklasan';
  const altBosluk = { paddingBottom: insets.bottom + 100 };
  // HIZ-PAKETI A: iskelet sekme başına ve yalnız o sekmenin listesi boşken; diskteki liste eşitleme sürerken görünür.
  const iskeletOrtak = { isMoviesLoading, kutuphaneHazir, oturumVar: !!accessToken };
  const izlemeIskeleti = filmIskeletiMi({ listeBos: watchlistMoviesList.length === 0, ...iskeletOrtak });
  const yaklasanIskeleti = filmIskeletiMi({ listeBos: groupedUpcomingMovies.length === 0, ...iskeletOrtak });
  const iskelet = (
    <ScrollView style={styles.container} contentContainerStyle={styles.scrollContent}>
      <View style={{ marginBottom: 16 }}>
        <SkeletonLoader width={100} height={20} style={{ marginBottom: 12, marginLeft: 16 }} />
        <View style={{ paddingHorizontal: 16 }}>
          <SkeletonLoader width="100%" height={144} borderRadius={8} style={{ marginBottom: 12 }} />
          <SkeletonLoader width="100%" height={144} borderRadius={8} style={{ marginBottom: 12 }} />
          <SkeletonLoader width="100%" height={144} borderRadius={8} />
        </View>
      </View>
    </ScrollView>
  );

  const izleme = izlemeIskeleti ? iskelet : (showWatchlistSyncError ? (
    <SyncErrorState onRetry={refreshLibrary} />
  ) : (
    <FlatList
      data={watchlistMoviesList}
      keyExtractor={(item) => item.id.toString()}
      renderItem={renderMovieItem}
      contentContainerStyle={[styles.scrollContent, altBosluk]}
      style={styles.scrollView}
      initialNumToRender={5}
      maxToRenderPerBatch={5}
      windowSize={3}
      removeClippedSubviews={Platform.OS !== 'web'}
      refreshControl={
        <RefreshControl refreshing={isRefreshing && !yaklasanSecili} onRefresh={handleRefresh} tintColor={nativeColor('text', "#ffffff")} />
      }
      ListEmptyComponent={<BosKutuphane tur="film" sekme="izleme" />}
    />
  ));

  const yaklasan = yaklasanIskeleti ? iskelet : (showUpcomingSyncError ? (
    <SyncErrorState onRetry={refreshLibrary} />
  ) : (
    <SectionList
      sections={groupedUpcomingMovies}
      keyExtractor={(item) => item.id.toString()}
      renderItem={renderMovieItem}
      renderSectionHeader={({ section: { title } }) => (
        <Text style={styles.calendarDateHeader}>{title}</Text>
      )}
      contentContainerStyle={[styles.scrollContent, altBosluk]}
      style={styles.scrollView}
      stickySectionHeadersEnabled={false}
      initialNumToRender={5}
      maxToRenderPerBatch={5}
      windowSize={3}
      removeClippedSubviews={Platform.OS !== 'web'}
      refreshControl={
        <RefreshControl refreshing={isRefreshing && yaklasanSecili} onRefresh={handleRefresh} tintColor={nativeColor('text', "#ffffff")} />
      }
      ListEmptyComponent={<BosKutuphane tur="film" sekme="yaklasan" />}
    />
  ));

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <KutuphaneSayfalari
        baslik={t('navigation:movies')}
        secili={activeTab}
        onSec={handleTabChange}
        // §C33 — otomatik Trakt aktarımı sürerken ince, engellemeyen bant.
        bant={<AktarimBandi />}
        izleme={izleme}
        yaklasan={yaklasan}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  // Misafir/Trakt'sız kilit katmanı yalnız başlığın ALTINI kaplar; başlık net kalır.
  kilitAlani: { flex: 1 },
  container: { flex: 1, backgroundColor: nativeColor('background', '#0B1120') },

  scrollView: { flex: 1, paddingHorizontal: 12 },
  scrollContent: { paddingTop: 12 },
  calendarDateHeader: { color: nativeColor('muted', '#a3a3a3'), fontSize: 13, fontWeight: 'bold', letterSpacing: 1, marginTop: 16, marginBottom: 12, marginLeft: 4 },
});
