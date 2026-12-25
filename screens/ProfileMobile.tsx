import { nativeColor, nativeTint } from '../constants/mobilePalette';
import React, { useCallback, useMemo, useState } from 'react';
import { View, Text, StyleSheet, StatusBar, TouchableOpacity } from 'react-native';

import { useFocusEffect } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Heart, Settings, Tv, Film, Plus } from '../components/icons';
import HorizontalShowList from '../components/HorizontalShowList';
import { useAuth } from '../context/AuthContext';
import { useLibrarySelector, useLibraryActions } from '../context/LibraryContext';
import { useRouter } from 'expo-router';
import ListeSeridi from '../components/profile/ListeSeridi';
import RafIskeleti from '../components/profile/RafIskeleti';
import { listeBolumu } from '../utils/listeBolumu';
import ProfileStats from '../components/profile/ProfileStats';
import ProfileHeader from '../components/profile/ProfileHeader';
import ProfileHeaderSkeleton from '../components/profile/ProfileHeaderSkeleton';
import { useProfilSekmeleri, type ProfileTabKey } from '../components/profile/ProfileTabs';
import ProfilSayfalari from '../components/profile/ProfilSayfalari';
import { TekrarDeneDugmesi } from '../components/settings/OkunamadiNotu';
import ProfileActivityTab from '../components/profile/ProfileActivityTab';
import { useUserActivity } from '../features/feed/hooks/useUserActivity';
import ListCardSkeleton from '../components/profile/ListCardSkeleton';
import ListsEmptyCard from '../components/profile/ListsEmptyCard';
import SectionHeader from '../components/profile/SectionHeader';
import { SECTION_PADDING_H, SECTION_SPACING } from '../components/profile/profileMetrics';
import { useKaymakListeleri } from '../hooks/useKaymakListeleri';
import { useMyTraktProfile } from '../hooks/useMyTraktProfile';
import { useTranslation } from 'react-i18next';
import LoginPaywall from '../components/LoginPaywall';
import { NotificationBadge } from '../features/notifications/components/NotificationBadge';
import ScreenHeader from '../components/ScreenHeader';
import { gorunenBaslik } from '../utils/gorunenBaslik';
import { izlenenKartlari } from '../utils/izlenenKart';

const mapMedia = (items: any[], type: 'show' | 'movie', dil: string) =>
  items.map((item: any) => ({
    id: type === 'show' ? item.show?.ids?.trakt : item.movie?.ids?.trakt,
    title: gorunenBaslik(type === 'show' ? item.show : item.movie, dil),
    tmdbId: type === 'show' ? item.show?.ids?.tmdb : item.movie?.ids?.tmdb,
  }));

export default function ProfileScreen() {
  const { accessToken, isGuest } = useAuth();
  const router = useRouter();
  const { t, i18n } = useTranslation('media');
  const insets = useSafeAreaInsets();

  // Katı seçici: yalnızca profilin ihtiyacı olan dilimler.
  const { watchedShows, watchedMovies, favShows, favMovies, isLibraryLoading, isMoviesLoading } = useLibrarySelector(s => ({
    watchedShows: s.watchedShows,
    watchedMovies: s.watchedMovies,
    favShows: s.favShows,
    favMovies: s.favMovies,
    isLibraryLoading: s.isLoading,
    isMoviesLoading: s.isMoviesLoading,
  }));

  const listeRafi = useKaymakListeleri();
  const { yenile: listeleriYenile } = listeRafi;
  const lists = listeRafi.veri?.listeler ?? [];
  const listeBolumuBilgi = listeBolumu(lists, t('myLists'));
  const isListsLoading = listeRafi.yukleniyor;
  const { profile, followersCount, followingCount, isLoading: isProfileLoading, kaymakNo, refetch: refetchProfile, tazeleGerekirse } = useMyTraktProfile();
  const sekmeler = useProfilSekmeleri();
  const [activeTab, setActiveTab] = useState<ProfileTabKey>('summary');
  // Aktiviteler ilk açılışta (ya da parmak kaydırmaya başlayınca) istenir ve
  // sonra bağlı kalır: Özet'e dönünce kartlar ve kaydırma yeri kaybolmaz.
  const [aktiviteIstendi, setAktiviteIstendi] = useState(false);
  const aktiviteler = useUserActivity(aktiviteIstendi || activeTab === 'activity', activeTab === 'activity');
  const aktiviteIste = useCallback((istendi: boolean) => { if (istendi) setAktiviteIstendi(true); }, []);
  const sekmeSec = useCallback((sekme: ProfileTabKey) => {
    if (sekme === 'activity') setAktiviteIstendi(true);
    setActiveTab(sekme);
  }, []);

  // Pull-to-refresh: bu ekran ayrı kaynaklardan okuyor — Trakt profili
  // (`refetchProfile`, zaten odak-tazeleme için vardı) ve kütüphane verisi
  // (`refreshLibrary`, MoviesMobile/LibraryMobile ile AYNI kaynak), listeler ve aktivite. Hepsi
  // tazelenmezse "yenile" jesti yarım bir tazeleme olurdu.
  const { refreshLibrary } = useLibraryActions();
  const [isRefreshing, setIsRefreshing] = useState(false);
  const handleRefresh = useCallback(async () => {
    setIsRefreshing(true);
    try {
      await Promise.all([refetchProfile(), refreshLibrary(), listeleriYenile(), aktiviteler.refresh()]);
    } finally {
      setIsRefreshing(false);
    }
  }, [refetchProfile, refreshLibrary, listeleriYenile, aktiviteler.refresh]);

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
  const shows = useMemo(() => izlenenKartlari(watchedShows, 'show', i18n.language).slice(0, 100), [watchedShows, i18n.language]);
  const movies = useMemo(() => izlenenKartlari(watchedMovies, 'movie', i18n.language).slice(0, 100), [watchedMovies, i18n.language]);
  const favShowsList = useMemo(() => mapMedia((favShows || []).slice(0, 100), 'show', i18n.language), [favShows, i18n.language]);
  const favMoviesList = useMemo(() => mapMedia((favMovies || []).slice(0, 100), 'movie', i18n.language), [favMovies, i18n.language]);

  if (!accessToken || isGuest) {
    return (
      <View style={[styles.safeArea, { paddingTop: insets.top, paddingBottom: insets.bottom }]}>
        <ScreenHeader title={t('profileTitle', 'Profil')} style={styles.headerBar} />
        <View style={styles.kilitAlani}>
          <LoginPaywall message={t('profileLoginReq', 'Profilinizi görüntülemek ve istatistiklerinize ulaşmak için giriş yapın.')} />
        </View>
      </View>
    );
  }

  const ust = isProfileLoading || !profile ? (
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
  );

  const ozet = (
    <>
      <ProfileStats />

      {/* Listelerim */}
      {accessToken && (
        <ListeSeridi
          baslik={listeBolumuBilgi.baslik}
          listeler={lists}
          sayi={listeBolumuBilgi.sayi}
          onTumu={listeBolumuBilgi.hedef ? () => router.push(listeBolumuBilgi.hedef!) : undefined}
          bos={listeRafi.hata ? (
            <View style={[styles.sectionInset, styles.listeHata]}><TekrarDeneDugmesi onPress={listeRafi.yenile} /></View>
          ) : isListsLoading ? (
            <ListCardSkeleton />
          ) : (
            <View style={styles.sectionInset}>
              <ListsEmptyCard onPress={() => router.push('/(protected)/(tabs)/explore')} />
            </View>
          )}
        />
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
        <RafIskeleti />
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
        <RafIskeleti />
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
  );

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

      <ProfilSayfalari
        sekmeler={sekmeler}
        secili={activeTab}
        onSec={sekmeSec}
        ust={ust}
        sayfalar={{
          summary: { icerik: ozet },
          activity: { icerik: <ProfileActivityTab liste={aktiviteler} />, onScroll: aktiviteler.onScroll },
        }}
        onKaydirma={aktiviteIste}
        altBosluk={insets.bottom + 100}
        yenileniyor={isRefreshing}
        onYenile={handleRefresh}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  // Misafir kilit katmanı yalnız başlığın ALTINI kaplar (v1.0.4 UI).
  kilitAlani: { flex: 1 },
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
  sectionInset: { paddingHorizontal: SECTION_PADDING_H },
  listeHata: { alignItems: 'flex-start' },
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
