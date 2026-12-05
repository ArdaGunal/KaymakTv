import KaymakListeRafScreen from '../../../screens/KaymakListeRafScreen';
import React, { memo, useCallback, useMemo, useState } from 'react';
import { View, Text, StyleSheet, FlatList, TouchableOpacity } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useAppBack } from '../../../hooks/useAppBack';
import { ChevronLeft, Inbox, SearchX } from '../../../components/icons';
import { useTranslation } from 'react-i18next';

import { useAuth } from '../../../context/AuthContext';
import MediaPoster from '../../../components/MediaPoster';
import ProgressBar from '../../../components/ProgressBar';
import { cubukVerisi } from '../../../utils/ilerlemeCubugu';
import { useShowProgressStatuses } from '../../../hooks/useTrackingShows';
import { useLibrarySelector } from '../../../context/LibraryContext';
import { generateMediaSlug } from '../../../utils/slugHelper';
import PosterGridSkeleton from '../../../components/skeletons/PosterGridSkeleton';
import { useResponsive } from '../../../hooks/useResponsive';
import LibraryMobile from '../../../screens/LibraryMobile';
import { useLibraryTypeData, getLibraryTitleKey, LibraryItem } from '../../../hooks/useLibraryTypeData';
import { useLibraryFilters } from '../../../hooks/useLibraryFilters';
import LibraryFilterBar from '../../../components/library/LibraryFilterBar';
import LibraryFilterModal from '../../../components/library/LibraryFilterModal';
import { MOBILE_PALETTE } from '../../../constants/mobilePalette';

const SPACING = 16;
// Sabit sütun sayısı: FlatList'te numColumns çalışma anında değişirse React
// Native hata fırlatıyor. Genişlik yüzdeyle (calc) ayarlandığı için pencere
// boyutu değişse de sütun sayısı sabit kalabiliyor.
const NUM_COLUMNS = 6;

interface GridItemProps {
  item: LibraryItem;
  type: string | string[] | undefined;
  onPress: (item: LibraryItem) => void;
  /** 0 = çubuk çizilmez (§C17.1). İlkel değer — `memo` bozulmasın. */
  yuzde: number;
  renk: string;
}

const LibraryGridItemWeb = memo(({ item, type, onPress, yuzde, renk }: GridItemProps) => (
  <TouchableOpacity
    style={styles.card}
    {...{ className: 'web-library-card' }}
    activeOpacity={0.8}
    onPress={() => onPress(item)}
  >
    <View style={styles.imageContainer}>
      <MediaPoster
        tmdbId={item.tmdbId}
        type={type === 'shows' || type === 'favShows' ? 'show' : 'movie'}
        title={item.title}
        style={styles.poster}
      />
      <View style={styles.hoverOverlay} {...{ className: 'hover-overlay' }} />
      {/* §C17.1 — mobil ile AYNI: posterin dibine bindirme. Kabın içinde
          duruyor ki kart yüksekliğini değiştirmesin. */}
      {yuzde > 0 && (
        <ProgressBar percentage={yuzde} fillColor={renk} style={styles.ilerleme} />
      )}
    </View>
    <Text style={styles.titleText} numberOfLines={1}>{item.title}</Text>
    {item.yayinEtiketi && <Text style={styles.yayinEtiketi} numberOfLines={1}>{item.yayinEtiketi}</Text>}
  </TouchableOpacity>
));

export default function LibraryScreenWeb() {
  const { isDesktop } = useResponsive();
  const { type, status } = useLocalSearchParams();
  const progressStatuses = useShowProgressStatuses(isDesktop && (type === 'shows' || type === 'favShows'));
  const router = useRouter();
  const handleBack = useAppBack();
  // 🔴 Abonelik EKRAN düzeyinde, hücre başına DEĞİL (`ShowCard.tsx` dersi).
  const { showProgressMap, hiddenShowIds } = useLibrarySelector((s: any) => ({
    showProgressMap: s.showProgressMap,
    hiddenShowIds: s.hiddenShowIds,
  }));
  const { accessToken } = useAuth();
  const { t } = useTranslation('navigation');

  // Takip panosundaki "Tümünü Gör" okları kategori bilgisini `?status=` ile
  // taşır (ör. upNext / paused / notStarted) — ekran o kategoriyle süzülmüş
  // açılır. Parametre yoksa eski davranış (tüm liste) değişmez.
  const initialStatuses = useMemo(
    () => (typeof status === 'string' && status.length > 0 ? status.split(',') : undefined),
    [status]
  );

  const { data, loading } = useLibraryTypeData(isDesktop ? type : undefined, accessToken);

  // Süzme "Diziler" ve "Filmler" ekranlarında açık; favoriler ve listeler
  // bilerek eski davranışlarında bırakıldı. Dar ekranda bu dosya zaten
  // `LibraryMobile`'a devrediyor, bu yüzden tip de `isDesktop` ile kapatılıyor.
  const [filterOpen, setFilterOpen] = useState(false);
  const {
    enabled: filtersEnabled,
    filteredData,
    searchInput,
    setSearchInput,
    clearSearch,
    activeStatuses,
    applyStatuses,
    isFiltering,
    options: filterOptions,
    filterTitle,
  } = useLibraryFilters(data, isDesktop ? type : undefined, initialStatuses);
  const supportsFilters = isDesktop && filtersEnabled;

  const handleItemPress = useCallback((item: LibraryItem) => {
    if (!item.id) return;
    const routeType = type === 'shows' || type === 'favShows' ? 'show' : 'movie';
    const slug = generateMediaSlug(item.id, undefined, item.title);
    router.push(`/${routeType}/${slug}?tmdbId=${item.tmdbId || ''}`);
  }, [type, router]);

  const renderItem = useCallback(({ item }: { item: LibraryItem }) => {
    const diziMi = type === 'shows' || type === 'favShows';
    const ilerleme = diziMi && item.id ? showProgressMap?.[item.id] : null;
    const birakildi = !!item.id && !!hiddenShowIds?.includes?.(item.id);
    const durum = item.id == null ? undefined : progressStatuses.get(item.id);
    const { yuzde, renk } = cubukVerisi(ilerleme, birakildi, undefined, durum);
    return (
      <LibraryGridItemWeb
        item={item} type={type} onPress={handleItemPress}
        yuzde={yuzde} renk={renk}
      />
    );
  }, [showProgressMap, hiddenShowIds, progressStatuses, type, handleItemPress]);

  const keyExtractor = useCallback((item: LibraryItem) => item.key, []);

  if (type === 'lists') return <KaymakListeRafScreen />;
  if (!isDesktop) {
    return <LibraryMobile />;
  }

  const title = t(getLibraryTitleKey(type));
  const hasData = data.length > 0;
  const noMatches = hasData && filteredData.length === 0;
  const caption = isFiltering
    ? t('filteredCount', { shown: filteredData.length, total: data.length })
    : t('totalCount', { count: data.length, title });

  return (
    <View style={styles.safeArea}>
      <style dangerouslySetInnerHTML={{ __html: `
        .web-library-card:hover { transform: scale(1.05); z-index: 10; }
        .web-library-card:hover .hover-overlay { background-color: rgba(255,255,255,0.1) !important; }
      `}} />
      <View style={styles.webContainer}>
        <View style={styles.header}>
          <TouchableOpacity onPress={handleBack} style={styles.backButton}>
            <ChevronLeft color={MOBILE_PALETTE.text} size={28} />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>{title}</Text>
        </View>

        {!loading && hasData ? (
          supportsFilters ? (
            <LibraryFilterBar
              wide
              value={searchInput}
              onChangeText={setSearchInput}
              onClear={clearSearch}
              onOpenFilters={() => setFilterOpen(true)}
              activeFilterCount={activeStatuses.length}
              placeholder={t('searchInList', 'Bu listede ara')}
              filterLabel={t('filterAction', 'Filtrele')}
              caption={caption}
            />
          ) : (
            <View style={styles.statsContainer}>
              <Text style={styles.statsText}>{caption}</Text>
            </View>
          )
        ) : null}

        {loading ? (
          <PosterGridSkeleton
            columns={NUM_COLUMNS}
            cardWidth={`calc(16.666% - ${(SPACING * 5) / 6}px)`}
            aspectRatio={2 / 3}
            gap={SPACING}
            paddingHorizontal={20}
          />
        ) : !hasData ? (
          <View style={styles.loadingContainer}>
            <View style={styles.emptyIconWrap}>
            <Inbox size={40} color={MOBILE_PALETTE.mutedDeep} />
            </View>
            <Text style={styles.emptyTitle}>{t('libraryEmptyTitle', 'Burada henüz bir şey yok')}</Text>
            <Text style={styles.emptyText}>{t('libraryEmptyText', 'İçerik ekledikçe burada görünecek.')}</Text>
          </View>
        ) : noMatches ? (
          <View style={styles.loadingContainer}>
            <View style={styles.emptyIconWrap}>
            <SearchX size={40} color={MOBILE_PALETTE.mutedDeep} />
            </View>
            <Text style={styles.emptyTitle}>{t('noMatchTitle', 'Sonuç bulunamadı')}</Text>
            <Text style={styles.emptyText}>{t('noMatchText', 'Aramayı veya seçtiğin filtreleri değiştirmeyi dene.')}</Text>
          </View>
        ) : (
          <FlatList
            key={`library-grid-${NUM_COLUMNS}`}
            data={filteredData}
            keyExtractor={keyExtractor}
            renderItem={renderItem}
            numColumns={NUM_COLUMNS}
            contentContainerStyle={styles.listContent}
            columnWrapperStyle={styles.row}
            showsVerticalScrollIndicator={false}
            initialNumToRender={18}
            maxToRenderPerBatch={12}
            windowSize={9}
            updateCellsBatchingPeriod={50}
          />
        )}
      </View>

      {supportsFilters ? (
        <LibraryFilterModal
          visible={filterOpen}
          options={filterOptions}
          selected={activeStatuses}
          title={filterTitle}
          onApply={applyStatuses}
          onClose={() => setFilterOpen(false)}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: MOBILE_PALETTE.background,
    alignItems: 'center',
  },
  webContainer: {
    width: '100%',
    maxWidth: 1200,
    flex: 1,
    paddingTop: 20,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingBottom: 20,
  },
  backButton: {
    marginRight: 16,
    padding: 8,
    backgroundColor: MOBILE_PALETTE.raised,
    borderRadius: 20,
    ...( { cursor: 'pointer', transition: 'all 0.2s ease' } as any)
  },
  headerTitle: {
    fontSize: 28,
    fontWeight: 'bold',
    color: MOBILE_PALETTE.text
  },
  statsContainer: {
    paddingHorizontal: 20,
    paddingBottom: 12,
  },
  statsText: {
    color: MOBILE_PALETTE.muted,
    fontSize: 13,
    fontWeight: '600',
    letterSpacing: 0.4,
  },
  listContent: {
    paddingHorizontal: 20,
    paddingBottom: 100
  },
  row: {
    justifyContent: 'flex-start',
    gap: SPACING,
    marginBottom: SPACING * 2,
  },
  card: {
    width: `calc(16.666% - ${SPACING * 5 / 6}px)`,
    ...( { cursor: 'pointer', transition: 'transform 0.3s ease' } as any)
  },
  imageContainer: {
    width: '100%',
    aspectRatio: 2/3,
    borderRadius: 8,
    overflow: 'hidden',
    backgroundColor: MOBILE_PALETTE.surface,
    marginBottom: 8,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 5,
    elevation: 5,
  },
  poster: {
    width: '100%',
    height: '100%',
    resizeMode: 'cover'
  },
  ilerleme: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
  },
  hoverOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(255,255,255,0)',
    ...( { transition: 'background-color 0.3s ease' } as any)
  },
  yayinEtiketi: {
    color: MOBILE_PALETTE.muted,
    fontSize: 12,
  },
  titleText: {
    color: MOBILE_PALETTE.text,
    fontSize: 14,
    fontWeight: '500',
    textAlign: 'center'
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center'
  },
  emptyIconWrap: {
    width: 84,
    height: 84,
    borderRadius: 42,
    backgroundColor: MOBILE_PALETTE.surface,
    borderWidth: 1,
    borderColor: MOBILE_PALETTE.border,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 18,
  },
  emptyTitle: {
    color: MOBILE_PALETTE.text,
    fontSize: 18,
    fontWeight: '700',
    marginBottom: 6,
  },
  emptyText: {
    color: MOBILE_PALETTE.muted,
    fontSize: 14,
  },
});
