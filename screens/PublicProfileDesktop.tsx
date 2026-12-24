import KaymakListeRafi from '../components/lists/KaymakListeRafi';
import React, { useState } from 'react';
import { View, Text, TouchableOpacity, ActivityIndicator, ScrollView, useWindowDimensions } from 'react-native';
import Avatar from '../components/Avatar';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useAppBack } from '../hooks/useAppBack';
import { ChevronLeft, Rss, Users, Check, Clock, UserPlus, Lock, WifiOff } from '../components/icons';
import { useTranslation } from 'react-i18next';
import { gosterilenTakipci } from '../utils/gosterilenTakipci';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useFollowState } from '../hooks/useFollowState';
import { usePublicProfileIdentity } from '../features/publicProfile/hooks/usePublicProfileIdentity';
import { useAkisSayfasi } from '../features/feed/hooks/useAkisSayfasi';
import { FeedListFooter, FeedRetryBanner } from '../features/feed/components/FeedListStates';
import { usePublicProfileLibrary } from '../features/publicProfile/hooks/usePublicProfileLibrary';
import AkisKartSatiri from '../features/feed/components/AkisKartSatiri';
import FeedSkeleton from '../features/feed/components/FeedSkeleton';
import SkeletonLoader from '../components/SkeletonLoader';
import ProfilBosNotu from '../features/publicProfile/components/ProfilBosNotu';
import ProfilMenusu from '../features/publicProfile/components/ProfilMenusu';
import MisafirNotu from '../features/publicProfile/components/MisafirNotu';
import { useMisafirProfil } from '../features/publicProfile/hooks/useMisafirProfil';
import BlockedProfileLock from '../features/feed/components/BlockedProfileLock';
import PrivateProfileLock from '../features/publicProfile/components/PrivateProfileLock';
import ReportContentModal from '../features/feed/components/ReportContentModal';
import { useBlockState } from '../features/feed/hooks/useBlockState';
import { useAuth } from '../context/AuthContext';
import MediaPoster from '../components/MediaPoster';
import { generateMediaSlug } from '../utils/slugHelper';
import { styles } from '../features/publicProfile/publicProfile.web.styles';
import { MOBILE_PALETTE } from '../constants/mobilePalette';
import ProfilAdBlogu from '../components/profile/ProfilAdBlogu';
import ProfilPaylasDugmesi from '../components/profile/ProfilPaylasDugmesi';
import { useKendiProfilineYonlendir } from '../hooks/useKendiProfilineYonlendir';
import { gorunenBaslik } from '../utils/gorunenBaslik';

// Başkasının profili, masaüstü web. Dar ekranı `app/(protected)/user/[slug].web.tsx`
// `PublicProfileMobile`'a verir; bu bileşen o durumda hiç kurulmaz.
export default function PublicProfileDesktop() {
  const { slug: rawSlug } = useLocalSearchParams();
  const slug = (Array.isArray(rawSlug) ? rawSlug[0] : rawSlug) ?? null;
  const router = useRouter();
  const handleBack = useAppBack();
  const insets = useSafeAreaInsets();
  const { t, i18n } = useTranslation(['feed', 'media', 'common']);

  // 🪪 KİMLİK BİZDEN, ZENGİNLEŞTİRME TRAKT'TAN — gerekçe `usePublicProfileIdentity`
  // başlığında (M338). 🔴 `useFollowState`'e `kaymakProfil.userId` DIŞINDA
  // hiçbir şey verilmez: iki parametre de `string | null`, TİP SİSTEMİ yanlış
  // kimliği YAKALAMAZ (M337).
  // Dar ekran dalı (`PublicProfileMobile`) AYNI hook'u kullanıyor.
  const {
    kaymakProfil,
    profile,
    followersCount: olculenTakipci,
    takipIliskisi,
    followingCount,
    isPrivate,
    traktSlug,
    gizliKilitli,
    isLoading: isProfileLoading,
    error,
    yenile: kimligiYenile,
  } = usePublicProfileIdentity(slug);
  // M522: kendi profilime (ör. /u/<benim no>) gelirsem kendi Profil sekmeme.
  useKendiProfilineYonlendir(kaymakProfil?.kendisi);

  const { connectionState, isLoadingConnection, isFollowPending, toggleFollow } = useFollowState(
    kaymakProfil?.profile.userId ?? null,
  );
  const followersCount = gosterilenTakipci(olculenTakipci, takipIliskisi, connectionState, isLoadingConnection);
  // 🪪 Aktivite ve engelleme `users.id` ile (M339 · `BACKLOG` §F6) — Google-only
  // kullanıcıda da çalışır. ⚠️ Diziler/Filmler sekmesi hâlâ TRAKT kütüphanesi:
  // yalnızca GERÇEK `traktSlug` ile okunur, Google-only'de boş kalır
  // (başkasının izleme geçmişini bizden okumak gizlilik kuralları ister → T6).
  const hedefUserId = kaymakProfil?.profile.userId ?? null;
  // Engelleme (bkz. docs/design/FEED_SOCIAL_PLAN.md §4) — KaymakTV'ye özel.
  // `isBlockedEitherWay` true ise sekmeler yerine kilit ekranı gösterilir.
  const { accessToken, isGuest } = useAuth();
  const { misafir, girisIste } = useMisafirProfil();
  const { isBlockedEitherWay, okundu: engelOkundu } = useBlockState(hedefUserId);
  // 🔒 §C29 (M409): gizli + takipçi değilse, engel varsa ya da engel bilgisi HENÜZ
  // okunmadıysa kütüphane, liste ve aktivite için HİÇ istek atılmaz.
  const kilitli = gizliKilitli || isBlockedEitherWay || !engelOkundu;
  // Kendi profilimde düğme YOK — `kendisi` sunucudan geliyor (eskiden iki slug
  // karşılaştırılıyordu; Google-only'de ikisi de yoktu, düğme hiç çıkmıyordu).
  const canShowBlockButton = !!accessToken && !isGuest && !!kaymakProfil && !kaymakProfil.kendisi;

  const [activeTab, setActiveTab] = useState<'activity' | 'shows' | 'movies'>('activity');
  const aktiviteler = useAkisSayfasi(activeTab === 'activity' && !kilitli && hedefUserId ? { yazar: hedefUserId } : null);
  const { data: activityData, isLoading: isActivityLoading, hasError: isActivityError, refresh: refreshActivity } = aktiviteler;
  // Kütüphane yalnız açılan sekme için okunur; geri dönüş 5 dakikalık bellekten gelir.
  const { shows, movies, isLoadingShows, isLoadingMovies, showsHata, moviesHata, yenile: izledikleriniYenile } =
    usePublicProfileLibrary(kilitli || activeTab === 'activity' ? null : traktSlug, activeTab === 'movies' ? 'movie' : 'show');
  const izlenenHatasi = activeTab === 'shows' ? showsHata : moviesHata;
  // T4 · `043` — açıklama raporu. Yalnızca BİZİM açıklamamız, başkasının profilinde.
  const [bioRaporAcik, setBioRaporAcik] = useState(false);
  const { width } = useWindowDimensions();

  // Desktop için sabit grid boyutları
  const gridContainerWidth = Math.min(width - 48, 720); // paddingHorizontal 24*2 = 48
  const NUM_COLUMNS = 5;
  const SPACING = 12;
  const cardWidth = Math.round((gridContainerWidth - SPACING * (NUM_COLUMNS + 1)) / NUM_COLUMNS);
  const cardHeight = Math.round(cardWidth * 1.5);

  const isFollowBusy = isFollowPending || isLoadingConnection;

  return (
    <View style={styles.pageBackground}>
      <ScrollView
        onScroll={activeTab === 'activity' ? aktiviteler.onScroll : undefined}
        scrollEventThrottle={64}
        style={styles.container}
        contentContainerStyle={[
          styles.contentContainer,
          { paddingTop: insets.top + 24, paddingBottom: insets.bottom + 100 },
        ]}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.topBar}>
          <TouchableOpacity onPress={handleBack} style={styles.backButton} activeOpacity={0.8}>
            <ChevronLeft size={18} color="#cbd5e1" />
            <Text style={styles.backButtonText}>{t('media:goBack', 'Geri Dön')}</Text>
          </TouchableOpacity>
          {/* 1.0.1 (2026-11-15): «⋮» — Profili bildir + Engelle / Engeli kaldır (eskiden ayrı simge + ad altında bağlantı). */}
          {canShowBlockButton && !!hedefUserId && (
            <ProfilMenusu targetUserId={hedefUserId} onReport={() => setBioRaporAcik(true)} />
          )}
        </View>

        {isProfileLoading || kaymakProfil?.kendisi ? (
          <View style={styles.headerCard}>
            <SkeletonLoader width={88} height={88} borderRadius={44} />
            <View style={styles.skeletonIdentity}>
              <SkeletonLoader width={180} height={20} borderRadius={5} />
              <SkeletonLoader width={110} height={14} borderRadius={4} />
            </View>
          </View>
        ) : error === 'giris_gerekli' ? (
          <MisafirNotu konu="misafirProfil" />
        ) : error || !profile ? (
          <View style={styles.errorState}>
            {error === 'not_found'
              ? <Text style={styles.errorText}>{t('feed:publicProfileNotFound', 'Bu kullanıcı bulunamadı.')}</Text>
              : <ProfilBosNotu metin={t('feed:publicProfileLoadError', 'Profil yüklenemedi. Lütfen tekrar deneyin.')} onTekrar={kimligiYenile} />}
          </View>
        ) : (
          <>
            <View style={styles.headerCard}>
              <Avatar url={profile.images?.avatar?.full} ad={profile.username} size={88} halka />

              <View style={styles.identityCol}>
                {/* 1.0.1 Dal 2: ad (+ farklıysa @kullanıcı adı); Kaymak numarası başlıkta yok. */}
                <ProfilAdBlogu
                  name={profile.name}
                  username={profile.username}
                  baslikStili={styles.name}
                  altStili={styles.handle}
                  baslikSonu={isPrivate ? <Lock size={14} color="#94a3b8" /> : null}
                />

                {!!profile.about && (
                  <Text style={styles.bio} numberOfLines={3}>
                    {profile.about}
                  </Text>
                )}

                <View style={styles.statsRow}>
                  <TouchableOpacity 
                    style={styles.statItem} 
                    activeOpacity={0.7}
                    onPress={girisIste(() => router.push({ pathname: `/user/${profile.username}/network`, params: { type: 'followers' } }), 'misafirAg')}
                  >
                    <Text style={styles.statValue}>{followersCount}</Text>
                    <Text style={styles.statLabel}>{t('media:profileFollowers', 'Takipçi')}</Text>
                  </TouchableOpacity>
                  <View style={styles.statDivider} />
                  <TouchableOpacity 
                    style={styles.statItem} 
                    activeOpacity={0.7}
                    onPress={girisIste(() => router.push({ pathname: `/user/${profile.username}/network`, params: { type: 'following' } }), 'misafirAg')}
                  >
                    <Text style={styles.statValue}>{followingCount}</Text>
                    <Text style={styles.statLabel}>{t('media:profileFollowing', 'Takip Edilen')}</Text>
                  </TouchableOpacity>
                </View>
              </View>

              {/* 1.0.1 Dal 2: paylaş, «Takip Et»in hemen sağında. */}
              <View style={styles.actionRow}>
              <TouchableOpacity
                style={[
                  styles.followBtn,
                  connectionState === 'following' && styles.followingBtn,
                  connectionState === 'pending' && styles.pendingBtn,
                ]}
                onPress={girisIste(toggleFollow, 'misafirTakip')}
                disabled={isFollowBusy}
                activeOpacity={0.85}
              >
                {isFollowBusy ? (
                  <ActivityIndicator size="small" color={connectionState === 'none' ? '#fff' : '#94a3b8'} />
                ) : connectionState === 'following' ? (
                  <>
                    <Check size={14} color="#4ade80" />
                    <Text style={styles.followingBtnText}>{t('feed:following', 'Takip Ediliyor')}</Text>
                  </>
                ) : connectionState === 'pending' ? (
                  <>
                    <Clock size={14} color="#facc15" />
                    <Text style={styles.pendingBtnText}>{t('feed:pending', 'Onay Bekleniyor')}</Text>
                  </>
                ) : (
                  <>
                    <UserPlus size={14} color="#fff" />
                    <Text style={styles.followBtnText}>{t('feed:follow', 'Takip Et')}</Text>
                  </>
                )}
              </TouchableOpacity>
              <ProfilPaylasDugmesi kaymakNo={kaymakProfil?.profile.kaymakNo} boyut={40} />
              </View>
            </View>

            {isBlockedEitherWay ? (
              <BlockedProfileLock />
            ) : gizliKilitli ? (
              <PrivateProfileLock />
            ) : !engelOkundu ? (
              <View style={styles.feedColumn}><FeedSkeleton /></View>
            ) : (
              <>
                <KaymakListeRafi userId={hedefUserId} />
            <View style={styles.tabsContainer}>
              <TouchableOpacity style={[styles.tab, activeTab === 'activity' && styles.activeTab]} onPress={() => setActiveTab('activity')}>
                <Text style={[styles.tabText, activeTab === 'activity' && styles.activeTabText]}>{t('media:profileActivityTab', 'Aktiviteler')}</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.tab, activeTab === 'shows' && styles.activeTab]} onPress={() => setActiveTab('shows')}>
                <Text style={[styles.tabText, activeTab === 'shows' && styles.activeTabText]}>{t('media:statsShowsTab', 'Diziler')}</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.tab, activeTab === 'movies' && styles.activeTab]} onPress={() => setActiveTab('movies')}>
                <Text style={[styles.tabText, activeTab === 'movies' && styles.activeTabText]}>{t('media:statsMoviesTab', 'Filmler')}</Text>
              </TouchableOpacity>
            </View>

            {activeTab === 'activity' ? (
              <View style={styles.feedColumn}>
                {isActivityLoading ? (
                  <FeedSkeleton />
                ) : isActivityError && activityData.length === 0 ? (
                  // "Veri yok" ile "yüklenemedi" AYRI durumlar (bkz. ProfileActivityTab.tsx/
                  // PublicProfileMobile.tsx'teki AYNI ayrım, docs/AI_RULES.md § Sessiz
                  // başarısızlık YASAKTIR).
                  <View style={styles.emptyState}>
                    <WifiOff size={36} color={MOBILE_PALETTE.mutedDeep} />
                    <Text style={styles.emptyTitle}>{t('feed:publicProfileActivityErrorTitle', 'Aktiviteler Yüklenemedi')}</Text>
                    <Text style={styles.emptyText}>
                      {t('feed:publicProfileActivityErrorText', 'Bağlantını kontrol edip tekrar dene.')}
                    </Text>
                    <TouchableOpacity style={styles.retryButton} onPress={refreshActivity} activeOpacity={0.8}>
                      <Text style={styles.retryButtonText}>{t('common:retry')}</Text>
                    </TouchableOpacity>
                  </View>
                ) : misafir && activityData.length === 0 ? (
                  <MisafirNotu konu="misafirAktivite" />
                ) : activityData.length === 0 ? (
                  <View style={styles.emptyState}>
                    <Users size={36} color={MOBILE_PALETTE.mutedDeep} />
                    <Text style={styles.emptyTitle}>{t('feed:publicProfileEmptyTitle', 'Henüz aktivite yok')}</Text>
                    <Text style={styles.emptyText}>
                      {t('feed:publicProfileEmptyText', 'Bu kullanıcı henüz bir şey izlemedi veya puanlamadı.')}
                    </Text>
                  </View>
                ) : (
                  activityData.map((item) => <AkisKartSatiri key={item.id} kart={item} />)
                )}
                <>
                {isActivityError && activityData.length > 0 && <FeedRetryBanner profil onRetry={refreshActivity} />}
                <FeedListFooter isLoadingMore={aktiviteler.isLoadingMore} loadMoreFailed={aktiviteler.loadMoreFailed}
                  hasMore={aktiviteler.hasMore} hasData={activityData.length > 0} onRetryLoadMore={aktiviteler.retryLoadMore} />
              </>
              </View>
            ) : misafir ? (
              <MisafirNotu konu="misafirIzledikleri" />
            ) : (
              <View style={styles.gridContainer}>
                {((activeTab === 'shows' && isLoadingShows) || (activeTab === 'movies' && isLoadingMovies)) ? (
                  <ActivityIndicator size="large" color={MOBILE_PALETTE.steel} style={{ marginTop: 40, alignSelf: 'center', width: '100%' }} />
                ) : izlenenHatasi === 'genel' ? (
                  // «Veri yok» ile «yüklenemedi» ve «Trakt'ta kapalı» AYRI durumlar (telefondaki İzlenenler ile aynı metinler).
                  <View style={styles.tamSatir}><ProfilBosNotu metin={t('media:izledikleriOkunamadi')} onTekrar={izledikleriniYenile} /></View>
                ) : izlenenHatasi === 'kapali' || !traktSlug ? (
                  <View style={styles.tamSatir}><ProfilBosNotu konu="izleme" metin={t('media:izledikleriKapali')} /></View>
                ) : (activeTab === 'shows' && shows.length === 0) || (activeTab === 'movies' && movies.length === 0) ? (
                  <View style={styles.emptyState}>
                    <Rss size={36} color={MOBILE_PALETTE.mutedDeep} />
                    <Text style={styles.emptyTitle}>{t('feed:publicProfileEmptyTitle', 'Henüz içerik yok')}</Text>
                    <Text style={styles.emptyText}>
                      {t('feed:publicProfileEmptyText', 'Bu listede henüz içerik bulunmuyor.')}
                    </Text>
                  </View>
                ) : (
                  (activeTab === 'shows' ? shows : movies).map((item, index) => {
                    const type = activeTab === 'shows' ? 'show' : 'movie';
                    const media = item[type];
                    const tmdbId = media?.ids?.tmdb;
                    const title = gorunenBaslik(media, i18n.language);

                    return (
                      <TouchableOpacity 
                        key={media?.ids?.trakt || index}
                        style={[styles.gridCard, { width: cardWidth, height: cardHeight, margin: SPACING / 2 }]}
                        activeOpacity={0.7}
                        onPress={() => {
                          if (media?.ids?.trakt) {
                            const mediaSlug = generateMediaSlug(media.ids.trakt, media.ids.slug, media.title);
                            router.push(`/${type}/${mediaSlug}?tmdbId=${tmdbId || ''}`);
                          }
                        }}
                      >
                        <MediaPoster
                          tmdbId={tmdbId}
                          type={type}
                          title={title}
                          style={styles.poster}
                        />
                      </TouchableOpacity>
                    );
                  })
                )}
              </View>
            )}
              </>
            )}
          </>
        )}
      </ScrollView>
      {hedefUserId && (
        <ReportContentModal
          visible={bioRaporAcik}
          targetType="user_bio"
          targetId={hedefUserId}
          onClose={() => setBioRaporAcik(false)}
        />
      )}
    </View>
  );
}
