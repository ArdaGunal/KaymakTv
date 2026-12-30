import { nativeColor } from '../../../constants/mobilePalette';
import React, { useEffect, useState, useRef, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  RefreshControl,
  TouchableOpacity,
  KeyboardAvoidingView,
  Platform,
  useWindowDimensions,
} from 'react-native';
import { ArrowUp } from '../../../components/icons';
import SearchBar from '../../../components/SearchBar';
import SearchTabs, { searchTabOptions, type SearchTabCounts, type SearchTabType } from '../../../components/SearchTabs';
import ScreenHeader from '../../../components/ScreenHeader';
import KaydirmaliSekmeler from '../../../components/KaydirmaliSekmeler';
import ExploreWebGrid from '../../../components/explore/ExploreWebGrid';
import KesfetListesi from '../../../components/explore/KesfetListesi';
import KesfetMasaustu from '../../../screens/KesfetMasaustu';
import { useDetailLayout } from '../../../hooks/useDetailLayout';
import { useExplore } from '../../../hooks/useExplore';
import { useShowProgressStatuses } from '../../../hooks/useTrackingShows';
import { useAuth } from '../../../context/AuthContext';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';

const DESKTOP_BREAKPOINT = 768;
// Bu kadar aşağı kaydırılınca "Yukarı Çık" butonu belirir.
const SCROLL_TOP_THRESHOLD = 240;

/** Masaüstü web (≥1024) kendi yerleşimini kullanır; telefon, tablet ve dar web bu dosyadaki ekranı. */
export default function ExploreScreen() {
  const { isDesktopWeb } = useDetailLayout();
  const { accessToken, isGuest } = useAuth();
  return isDesktopWeb && (accessToken || isGuest) ? <KesfetMasaustu /> : <KesfetEkrani />;
}

function KesfetEkrani() {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const isDesktop = width >= DESKTOP_BREAKPOINT;
  const { t } = useTranslation(['media', 'navigation', 'common']);
  const { accessToken, isGuest } = useAuth();
  const router = useRouter();
  const desktopGridRef = useRef<FlatList<any>>(null);
  const scrollOffsetsRef = useRef({ show: 0, movie: 0 });
  const currentScrollOffsetRef = useRef(0);
  const pendingScrollRestoreRef = useRef<number | null>(null);
  const [showScrollTop, setShowScrollTop] = useState(false);

  const scrollToTop = useCallback(() => {
    desktopGridRef.current?.scrollToOffset({ offset: 0, animated: true });
  }, []);

  const {
    loading,
    sekmeler,
    tekrarDene,
    loadingMore,
    refreshing,
    error,
    searchQuery,
    activeTab,
    isSearching,
    currentData,
    trendingShows,
    trendingMovies,
    searchShows,
    searchMovies,
    setSearchQuery,
    setActiveTab,
    onRefresh,
    fetchMore,
    loadMoreFailed,
    retryLoadMore,
  } = useExplore();
  // Diziler/Filmler'in boş halindeki «Dizi bul» / «Film bul» ilgili sekmeyi açar (BosKutuphane).
  const { tur } = useLocalSearchParams<{ tur?: string }>();
  useEffect(() => {
    if (tur !== 'show' && tur !== 'movie') return;
    setActiveTab(tur);
    router.setParams({ tur: undefined });
  }, [tur, router, setActiveTab]);

  // Telefonda Diziler sayfası hep bağlı (kaydırmalı sekmeler) → ilerleme
  // rozetleri sekmeden bağımsız gerekir.
  const progressStatuses = useShowProgressStatuses(!isDesktop);

  // Masaüstü web: tek grid, sekme değişince kaydırma yeri elle geri yüklenir.
  // Telefonda her sayfa kendi listesini tutar, buna gerek yok.
  const handleTabChange = useCallback((nextTab: 'show' | 'movie') => {
    if (nextTab === activeTab) return;
    scrollOffsetsRef.current[activeTab] = currentScrollOffsetRef.current;
    pendingScrollRestoreRef.current = scrollOffsetsRef.current[nextTab];
    currentScrollOffsetRef.current = pendingScrollRestoreRef.current;
    setActiveTab(nextTab);
  }, [activeTab, setActiveTab]);

  useEffect(() => {
    if (pendingScrollRestoreRef.current === null || loading) return;
    const offset = pendingScrollRestoreRef.current;
    pendingScrollRestoreRef.current = null;
    requestAnimationFrame(() => {
      desktopGridRef.current?.scrollToOffset({ offset, animated: false });
    });
  }, [activeTab, currentData.length, isDesktop, loading]);

  const handleDesktopScroll = useCallback((offsetY: number) => {
    currentScrollOffsetRef.current = offsetY;
    scrollOffsetsRef.current[activeTab] = offsetY;
    setShowScrollTop(offsetY > SCROLL_TOP_THRESHOLD);
  }, [activeTab]);

  // Auth guard
  if (!accessToken && !isGuest) {
    return (
      <View style={styles.centerContainer}>
        <Text style={styles.errorText}>{t('exploreLoginReq')}</Text>
        <TouchableOpacity
          style={styles.settingsButton}
          onPress={() => router.push('/(protected)/account')}
        >
          <Text style={styles.settingsButtonText}>{t('common:goToSettings')}</Text>
        </TouchableOpacity>
      </View>
    );
  }

  // Aramada sekme başına sonuç sayısı (yüklenirken yok).
  const aramaSayilari: SearchTabCounts | undefined = isSearching ? {
    show: sekmeler.show.loading || sekmeler.show.error ? undefined : searchShows.length,
    movie: sekmeler.movie.loading || sekmeler.movie.error ? undefined : searchMovies.length,
  } : undefined;

  // Web: arama çubuğu artık `position: sticky` ile DEĞİL, mobildeki
  // `renderPinnedBar()` ile AYNI güvenilir desende — listenin/grid'in
  // TAMAMEN DIŞINDA, gerçek bir kardeş eleman olarak — her zaman görünür
  // kalıyor. Önceki `position: sticky` + yarı saydam siyah/blur yaklaşımı,
  // FlatList'in (react-native-web'de sanallaştırılmış/kaydırılan bir alt
  // ağaç) `ListHeaderComponent`'i içinde güvenilir çalışmıyordu: kaydırma
  // sırasında takılıp kalıyor, tepede "yapışık" görünüyor ve arkasındaki
  // koyu/siyah yarı saydam katman içerikle beklenmedik şekilde çakışıyordu.
  // Diziler/Filmler sekmesi ise SABİT DEĞİL — grid'in `ListHeaderComponent`'i
  // (aşağıdaki `renderDesktopScrollHeader`) içinde, sayfayla birlikte kayar.
  const renderDesktopSearchBar = () => (
    <View style={styles.desktopSearchBarWeb}>
      <ScreenHeader title={t('navigation:explore')} style={styles.desktopTitleWeb} />
      <View style={styles.desktopSearchInnerWeb}>
        <SearchBar
          value={searchQuery}
          onChangeText={setSearchQuery}
          placeholder={t('exploreSearchPH')}
          style={styles.searchBarFlexWeb}
        />
        {showScrollTop && (
          <TouchableOpacity
            style={styles.scrollTopBtnWeb}
            onPress={scrollToTop}
            activeOpacity={0.75}
          >
            <ArrowUp size={18} color={nativeColor('text', "#e2e8f0")} />
          </TouchableOpacity>
        )}
      </View>
    </View>
  );

  // Kaydırılabilir kısım: Diziler/Filmler sekmesi + boş durum metni — bunlar
  // sabitlenmez, `ExploreWebGrid`'in `ListHeaderComponent`'i olarak içerikle
  // birlikte kayar. Başlık mobildeki gibi en üstte, sabit blokta.
  const renderDesktopScrollHeader = () => (
    <>
      <View style={styles.desktopTopSectionWeb}>
        <SearchTabs
          activeTab={activeTab}
          onTabChange={handleTabChange}
          style={styles.searchTabsFullWeb}
          sayilar={aramaSayilari}
        />
      </View>

      <View style={styles.headerContainerWeb}>
        {isSearching && !loading && !error && currentData.length === 0 && (
          <Text style={styles.emptyText}>{t('common:noResults')}</Text>
        )}
      </View>
    </>
  );

  const refreshControl = (
    <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={nativeColor('text', "#ffffff")} />
  );

  // ── Desktop: poster grid ─────────────────────────────────────────────────
  if (isDesktop) {
    return (
      <View style={[styles.container, { paddingTop: insets.top }]}>
        {renderDesktopSearchBar()}
        <ExploreWebGrid
          ref={desktopGridRef}
          data={currentData}
          loading={loading}
          loadingMore={loadingMore}
          error={error}
          onRetry={() => tekrarDene(activeTab)}
          onEndReached={fetchMore}
          header={renderDesktopScrollHeader()}
          refreshControl={refreshControl}
          screenWidth={width}
          onScroll={handleDesktopScroll}
          loadMoreFailed={loadMoreFailed}
          onRetryLoadMore={retryLoadMore}
        />
      </View>
    );
  }

  // ── Telefon: başlık + arama sabit; Diziler · Filmler yan yana, kaydırarak ──
  // Arama sabit kalır (Keşfet'in ana işi); seçici `KaydirmaliSekmeler`'de.
  const sekmeVerisi = (sekme: SearchTabType) => isSearching
    ? (sekme === 'show' ? searchShows : searchMovies)
    : (sekme === 'show' ? trendingShows : trendingMovies);
  const sekmeAdi = (sekme: SearchTabType) => t(sekme === 'show' ? 'navigation:shows' : 'navigation:movies');

  const sayfa = (sekme: SearchTabType) => {
    const aktif = sekme === activeTab;
    const diger: SearchTabType = sekme === 'show' ? 'movie' : 'show';
    const digerSayi = aramaSayilari?.[diger] ?? 0;
    return (
      <KesfetListesi
        data={sekmeVerisi(sekme)}
        loading={sekmeler[sekme].loading}
        error={sekmeler[sekme].error}
        isSearching={isSearching}
        etkin={aktif ? { loadingMore, loadMoreFailed, fetchMore, retryLoadMore, refreshing, onRefresh } : undefined}
        digerSekme={digerSayi > 0 ? { ad: sekmeAdi(diger), sayi: digerSayi, git: () => setActiveTab(diger) } : null}
        progressStatuses={sekme === 'show' ? progressStatuses : undefined}
        altBosluk={insets.bottom + 100}
        onRetry={() => tekrarDene(sekme)}
      />
    );
  };

  return (
    <KeyboardAvoidingView
      style={[styles.container, { paddingTop: insets.top }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <View style={styles.pinnedBar}>
        <ScreenHeader title={t('navigation:explore')} />
        <SearchBar
          value={searchQuery}
          onChangeText={setSearchQuery}
          placeholder={t('exploreSearchPH')}
        />
      </View>
      <KaydirmaliSekmeler<SearchTabType>
        seciciStyle={styles.mobilSecici}
        secenekler={searchTabOptions(t, aramaSayilari)}
        secili={activeTab}
        onSec={setActiveTab}
        renderSayfa={sayfa}
      />
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: nativeColor('background', '#0B1120'),
  },
  centerContainer: {
    flex: 1,
    backgroundColor: nativeColor('background', '#0B1120'),
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  pinnedBar: {
    paddingHorizontal: 16,
    paddingTop: 0,
    backgroundColor: nativeColor('background', '#0B1120'),
  },
  mobilSecici: {
    marginHorizontal: 16,
    marginBottom: 12,
  },
  // Üst bölüm (başlık + tam genişlik Diziler/Filmler sekmesi): SABİT DEĞİL,
  // içerikle birlikte kayıp gözden kaybolur.
  desktopTopSectionWeb: {
    width: '100%',
    maxWidth: 1280,
    alignSelf: 'center',
    paddingHorizontal: 32,
    paddingTop: 16,
    paddingBottom: 4,
  },
  // Tam genişlik sekme: SearchTabs'ın kendi container'ı flexDirection:'row'
  // olduğundan, dikey (column) bir ebeveyn içinde stretch ile doğal olarak
  // tam genişliğe yayılır — ekstra width stili gerekmez.
  searchTabsFullWeb: {
    marginBottom: 16,
  },
  // Arama çubuğu: mobildeki `pinnedBar` ile AYNI güvenilir desen — grid'in
  // TAMAMEN DIŞINDA, gerçek (`position: sticky` OLMAYAN) bir kardeş eleman.
  // Sayfanın kendi koyu-lacivert arka planıyla aynı, opak renk — önceki yarı
  // saydam siyah/blur katmanın içerikle çakışma sorunu artık mümkün değil.
  desktopSearchBarWeb: {
    width: '100%',
    alignItems: 'center',
    backgroundColor: nativeColor('background', '#0B1120'),
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255,255,255,0.08)',
  },
  desktopTitleWeb: {
    width: '100%',
    maxWidth: 1280,
    paddingHorizontal: 32,
  },
  desktopSearchInnerWeb: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    width: '100%',
    maxWidth: 1280,
    paddingHorizontal: 32,
    paddingVertical: 10,
  },
  searchBarFlexWeb: {
    flex: 1,
    marginVertical: 0,
  },
  // Küçük, zarif "Yukarı Çık" butonu — yalnızca yeterince kaydırılınca belirir.
  scrollTopBtnWeb: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.14)',
    flexShrink: 0,
    ...(Platform.OS === 'web' && {
      cursor: 'pointer',
      transition: 'background-color 0.2s ease',
    } as any),
  },
  headerContainerWeb: {
    paddingBottom: 8,
    maxWidth: 1280,
    alignSelf: 'center',
    width: '100%',
    paddingHorizontal: 32,
  },
  errorText: {
    color: '#ef4444',
    fontSize: 16,
    textAlign: 'center',
    marginBottom: 24,
    lineHeight: 24,
  },
  emptyText: {
    color: nativeColor('muted', '#a3a3a3'),
    textAlign: 'center',
    fontSize: 16,
    marginTop: 24,
  },
  settingsButton: {
    backgroundColor: nativeColor('primary', '#2563eb'),
    paddingHorizontal: 24,
    paddingVertical: 12,
    borderRadius: 8,
  },
  settingsButtonText: {
    color: nativeColor('text', '#ffffff'),
    fontWeight: 'bold',
    fontSize: 16,
  },
});
