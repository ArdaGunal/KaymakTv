import { nativeColor, nativeTint } from '../constants/mobilePalette';
import React, { useCallback, useMemo, useState } from 'react';
import { View, Text, ScrollView, StyleSheet, StatusBar, TouchableOpacity, RefreshControl } from 'react-native';

import { useFocusEffect } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Heart, Settings, List as ListIcon, Tv, Film, Plus } from '../components/icons';
import HorizontalShowList from '../components/HorizontalShowList';
import { useAuth } from '../context/AuthContext';
import { useLibrarySelector, useLibraryActions } from '../context/LibraryContext';
import { useKaymakYetenekleri } from '../hooks/useKaymakYetenekleri';
import { useRouter } from 'expo-router';
import SkeletonLoader from '../components/SkeletonLoader';
import ListCard from '../components/profile/ListCard';
import ProfileStats from '../components/profile/ProfileStats';
import ProfileHeader from '../components/profile/ProfileHeader';
import ProfileHeaderSkeleton from '../components/profile/ProfileHeaderSkeleton';
import ProfileTabs, { ProfileTabKey } from '../components/profile/ProfileTabs';
import ProfileActivityTab from '../components/profile/ProfileActivityTab';
import { useUserActivity } from '../features/feed/hooks/useUserActivity';
import ListCardSkeleton from '../components/profile/ListCardSkeleton';
import ListsEmptyCard from '../components/profile/ListsEmptyCard';
import SectionHeader from '../components/profile/SectionHeader';
import {
  POSTER_CARD_WIDTH,
  POSTER_CARD_HEIGHT,
  CARD_GAP,
  SECTION_PADDING_H,
  SECTION_SPACING,
} from '../components/profile/profileMetrics';
import { useProfileLists } from '../hooks/useProfileLists';
import { useMyTraktProfile } from '../hooks/useMyTraktProfile';
import { useTranslation } from 'react-i18next';
import LoginPaywall from '../components/LoginPaywall';
import { NotificationBadge } from '../features/notifications/components/NotificationBadge';
import ScreenHeader from '../components/ScreenHeader';
import { gorunenBaslik } from '../utils/gorunenBaslik';

const mapMedia = (items: any[], type: 'show' | 'movie', dil: string) =>
  items.map((item: any) => ({
    id: type === 'show' ? item.show?.ids?.trakt : item.movie?.ids?.trakt,
    title: gorunenBaslik(type === 'show' ? item.show : item.movie, dil),
    tmdbId: type === 'show' ? item.show?.ids?.tmdb : item.movie?.ids?.tmdb,
  }));

const sortRecent = (items: any[]) =>
  [...items].sort((a: any, b: any) => new Date(b.last_watched_at).getTime() - new Date(a.last_watched_at).getTime());

// Bölüm iskeleti: yalnızca o bölümün verisi henüz yokken gösterilir.
// Ölçüler gerçek şeritlerle aynı kaynaktan gelir → veri gelince layout kaymaz.
const SectionSkeleton = () => (
  <View style={{ marginBottom: SECTION_SPACING, marginLeft: SECTION_PADDING_H }}>
    <SkeletonLoader width={120} height={20} borderRadius={6} style={{ marginBottom: 12 }} />
    <View style={{ flexDirection: 'row', gap: CARD_GAP }}>
      <SkeletonLoader width={POSTER_CARD_WIDTH} height={POSTER_CARD_HEIGHT} borderRadius={8} />
      <SkeletonLoader width={POSTER_CARD_WIDTH} height={POSTER_CARD_HEIGHT} borderRadius={8} />
      <SkeletonLoader width={POSTER_CARD_WIDTH} height={POSTER_CARD_HEIGHT} borderRadius={8} />
    </View>
  </View>
);

export default function ProfileScreen() {
  const { accessToken, isGuest } = useAuth();
  const { ozelListeler } = useKaymakYetenekleri();
  const router = useRouter();
  const { t, i18n } = useTranslation('media');
  const insets = useSafeAreaInsets();

  // Katı seçici: yalnızca profilin ihtiyacı olan dilimler.
  const { watchedShows, watchedMovies, customLists, favShows, favMovies, isLibraryLoading, isMoviesLoading } = useLibrarySelector(s => ({
    watchedShows: s.watchedShows,
    watchedMovies: s.watchedMovies,
    customLists: s.customLists,
    favShows: s.favShows,
    favMovies: s.favMovies,
    isLibraryLoading: s.isLoading,
    isMoviesLoading: s.isMoviesLoading,
  }));

  const { lists, isLoading: isListsLoading } = useProfileLists(customLists, isLibraryLoading);
  const { profile, followersCount, followingCount, isLoading: isProfileLoading, kaymakNo, refetch: refetchProfile, tazeleGerekirse } = useMyTraktProfile();
  const [activeTab, setActiveTab] = useState<ProfileTabKey>('summary');
  const aktiviteler = useUserActivity(activeTab === 'activity');

  // Pull-to-refresh: bu ekran İKİ ayrı kaynaktan okuyor — Trakt profili
  // (`refetchProfile`, zaten odak-tazeleme için vardı) ve kütüphane verisi
  // (`refreshLibrary`, MoviesMobile/LibraryMobile ile AYNI kaynak). İkisi de
  // tazelenmezse "yenile" jesti yarım bir tazeleme olurdu.
  const { refreshLibrary } = useLibraryActions();
  const [isRefreshing, setIsRefreshing] = useState(false);
  const handleRefresh = useCallback(async () => {
    setIsRefreshing(true);
    try {
      await Promise.all([refetchProfile(), refreshLibrary(), aktiviteler.refresh()]);
    } finally {
      setIsRefreshing(false);
    }
  }, [refetchProfile, refreshLibrary, aktiviteler.refresh]);

  // Ekran her odağa geldiğinde profili tazeler — kullanıcı Trakt.tv'de
  // adını/bio'sunu değiştirip uygulamaya döndüğünde (bkz. docs/HISTORY.md
  // Madde 134: düzenleme yalnızca trakt.tv'de yapılabiliyor) değişiklik
  // uygulamayı yeniden başlatmaya gerek kalmadan görünsün.
  useFocusEffect(
    useCallback(() => {
      // M544: bayatsa (30 sn) — açılışta bağlanma turuyla üst üste ikinci tur atılmaz.
      void tazeleGerekirse();
    }, [tazeleGerekirse])
  );

  const seeAllLabel = t('seeAll', 'Tümü');

  // Kopya state yok: her bölüm doğrudan store'dan memoize türetilir,
  // veri dilimi geldiği AN ekranda belirir (kademeli yükleme).
  const shows = useMemo(() => mapMedia(sortRecent(watchedShows || []).slice(0, 100), 'show', i18n.language), [watchedShows, i18n.language]);
  const movies = useMemo(() => mapMedia(sortRecent(watchedMovies || []).slice(0, 100), 'movie', i18n.language), [watchedMovies, i18n.language]);
  const favShowsList = useMemo(() => mapMedia((favShows || []).slice(0, 100), 'show', i18n.language), [favShows, i18n.language]);
  const favMoviesList = useMemo(() => mapMedia((favMovies || []).slice(0, 100), 'movie', i18n.language), [favMovies, i18n.language]);

  if (!accessToken || isGuest) {
    return (
      <View style={[styles.safeArea, { paddingTop: insets.top, paddingBottom: insets.bottom }]}>
        <LoginPaywall message={t('profileLoginReq', 'Profilinizi görüntülemek ve istatistiklerinize ulaşmak için giriş yapın.')} />
      </View>
    );
  }

  return (
    <View style={[styles.safeArea, { paddingTop: insets.top }]}>
      <StatusBar barStyle="light-content" />

      {/* Güvenli Alana (Safe Area) Hizalı Üst Başlık Satırı */}
      <ScreenHeader
        title={t('profileTitle', 'Profil')}
        style={styles.headerBar}
        actions={
          <>
            <NotificationBadge />
            <TouchableOpacity
              style={styles.settingsButton}
              onPress={() => router.push('/(protected)/account')}
              activeOpacity={0.7}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <Settings size={20} color={nativeColor('body', "#cbd5e1")} />
            </TouchableOpacity>
          </>
        }
      />

      <ScrollView
        onScroll={activeTab === 'activity' ? aktiviteler.onScroll : undefined}
        scrollEventThrottle={64}
        style={styles.container}
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 100 }]}
        refreshControl={
          <RefreshControl refreshing={isRefreshing} onRefresh={handleRefresh} tintColor={nativeColor('text', "#ffffff")} />
        }
      >
        {isProfileLoading || !profile ? (
          <ProfileHeaderSkeleton />
        ) : (
          <ProfileHeader 
            profile={profile} 
            kaymakNo={kaymakNo}
            followersCount={followersCount} 
            followingCount={followingCount} 
            onPressFollowers={() => router.push({ pathname: '/user/me/network', params: { type: 'followers' } })}
            onPressFollowing={() => router.push({ pathname: '/user/me/network', params: { type: 'following' } })}
          />
        )}

        <ProfileTabs activeTab={activeTab} onChange={setActiveTab} />

        {activeTab === 'activity' ? (
          <ProfileActivityTab liste={aktiviteler} />
        ) : (
          <>
            <ProfileStats />

            {/* Listelerim — her zaman görünür bölüm: doluysa kartlar, boşsa davetkâr
                bilgilendirici kart, veri gelmemişse iskelet.
                ⚠️ "Her zaman" artık Kaymak hesabını KAPSAMIYOR: orada özel liste
                altyapısı yok, boş durum kartı da kullanıcıyı çalışmayan bir
                akışa davet ederdi (bkz. useKaymakYetenekleri). */}
            {ozelListeler && (
            <View style={styles.listsSection}>
              <SectionHeader
                title={t('myLists', 'Listelerim')}
                icon={<ListIcon size={14} color={nativeColor('steel', "#60a5fa")} />}
                iconTint={nativeColor('steel', "#60a5fa")}
                count={lists.length}
                seeAllLabel={seeAllLabel}
                onSeeAll={lists.length > 0 ? () => router.push('/(protected)/library/lists') : undefined}
              />

              {lists.length > 0 ? (
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.listsScrollContent}
                >
                  {lists.map((item) => (
                    <ListCard key={String(item.id)} data={item} />
                  ))}
                </ScrollView>
              ) : isListsLoading ? (
                <ListCardSkeleton />
              ) : (
                <View style={styles.sectionInset}>
                  <ListsEmptyCard onPress={() => router.push('/(protected)/(tabs)/explore')} />
                </View>
              )}
            </View>
            )}

            {/* Diziler — Tier 1 verisi, ilk gelen bölüm */}
            {shows.length > 0 ? (
              <HorizontalShowList
                title={t('shows')}
                titleIcon={<Tv size={14} color={nativeColor('steel', "#60a5fa")} />}
                titleTint={nativeColor('steel', "#60a5fa")}
                data={shows}
                seeAllLabel={seeAllLabel}
                onShowAll={() => router.push('/(protected)/library/shows')}
              />
            ) : isLibraryLoading ? (
              <SectionSkeleton />
            ) : null}

            {favShowsList.length > 0 && (
              <HorizontalShowList
                title={t('favShows')}
                titleIcon={<Heart size={13} color="#f87171" fill="#f87171" />}
                titleTint="#f87171"
                data={favShowsList}
                seeAllLabel={seeAllLabel}
                onShowAll={() => router.push('/(protected)/library/favShows')}
              />
            )}

            {/* Filmler — Tier 2/3 verisi, kendi iskeletiyle gelir */}
            {movies.length > 0 ? (
              <HorizontalShowList
                title={t('movies')}
                titleIcon={<Film size={14} color={nativeColor('steel', "#60a5fa")} />}
                titleTint={nativeColor('steel', "#60a5fa")}
                data={movies}
                seeAllLabel={seeAllLabel}
                onShowAll={() => router.push('/(protected)/library/movies')}
                type="movie"
              />
            ) : isMoviesLoading ? (
              <SectionSkeleton />
            ) : null}

            {favMoviesList.length > 0 ? (
              <HorizontalShowList
                title={t('favMovies')}
                titleIcon={<Heart size={13} color="#f87171" fill="#f87171" />}
                titleTint="#f87171"
                data={favMoviesList}
                seeAllLabel={seeAllLabel}
                onShowAll={() => router.push('/(protected)/library/favMovies')}
                type="movie"
              />
            ) : !isLibraryLoading && !isMoviesLoading ? (
              <View style={styles.emptyFavSection}>
                <SectionHeader
                  title={t('favMovies')}
                  icon={<Heart size={13} color="#f87171" fill="#f87171" />}
                  iconTint="#f87171"
                  seeAllLabel={seeAllLabel}
                />
                <View style={styles.sectionInset}>
                  <TouchableOpacity
                    style={styles.emptyFavCard}
                    activeOpacity={0.75}
                    onPress={() => router.push('/(protected)/(tabs)/explore')}
                  >
                    <View style={styles.emptyFavPlusChip}>
                      <Plus size={18} color={nativeColor('steel', "#93c5fd")} />
                    </View>
                    <Text style={styles.emptyFavText}>{t('addFavMovies')}</Text>
                  </TouchableOpacity>
                </View>
              </View>
            ) : null}
          </>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: nativeColor('background', '#0B1120') },
  headerBar: {
    paddingHorizontal: SECTION_PADDING_H,
  },
  settingsButton: {
    padding: 8,
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.06)',
  },
  container: { flex: 1 },
  content: { paddingTop: 6, paddingBottom: 40 },
  sectionInset: { paddingHorizontal: SECTION_PADDING_H },
  listsSection: { marginBottom: SECTION_SPACING },
  listsScrollContent: { paddingHorizontal: SECTION_PADDING_H, paddingBottom: 4 },
  emptyFavSection: { marginBottom: SECTION_SPACING },
  emptyFavCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    height: 88,
    backgroundColor: 'rgba(255,255,255,0.03)',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: nativeTint('steel', 0.18, 'rgba(96,165,250,0.18)'),
    borderStyle: 'dashed',
  },
  emptyFavPlusChip: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: nativeTint('primary', 0.12, 'rgba(59,130,246,0.12)'),
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyFavText: { color: nativeColor('muted', '#94a3b8'), fontSize: 12.5, fontWeight: '600', letterSpacing: 0.3 },
});
