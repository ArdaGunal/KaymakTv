import { oturumKorumasiniAl } from '../../services/auth/sessionEpoch';
import React, { useState } from 'react';
import { filmIzlemeSayisi, izlendiMetni } from '../../utils/izlemeSayisi';
import { geriAlmaSor } from '../../utils/izlemeGeriAlma';
import { View, StyleSheet, ScrollView, TouchableOpacity, Text, Platform, UIManager } from 'react-native';
import { notify } from '../../utils/confirmDialog';
import DetailHeroSkeleton from '../../components/skeletons/DetailHeroSkeleton';

import { useLocalSearchParams, Stack } from 'expo-router';
import { Check, CheckCheck } from '../../components/icons';

import LoadFailedState from '../../components/LoadFailedState';
import { useMovieDetail } from '../../hooks/useMovieDetail';
import { useMediaReviews } from '../../hooks/useMediaReviews';

import { useLibrarySelector, useLibraryActions } from '../../context/LibraryContext';
import { parseMediaSlug } from '../../utils/slugHelper';
import { eylemHatasiGoster } from '../../utils/eylemHatasi';
import { ilkTakipNotuyla } from '../../utils/ilkTakip';
import MediaHero from '../../components/MediaHero';
import DetayKaydirma from '../../components/detail/DetayKaydirma';
import IncelemeNotu from '../../components/reviews/IncelemeNotu';
import { useAppBack } from '../../hooks/useAppBack';
import { useDetailLayout } from '../../hooks/useDetailLayout';
import DetailWebLayout from '../../components/detail/DetailWebLayout';
import MediaCast from '../../components/MediaCast';
import HorizontalMediaList from '../../components/HorizontalMediaList';
import MediaCommentsSection from '../../components/reviews/MediaCommentsSection';
import { useScrollToComment } from '../../hooks/useScrollToComment';
import SectionErrorBoundary from '../../components/SectionErrorBoundary';
import Snackbar from '../../components/Snackbar';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../context/AuthContext';
import { akisYazimHataAnahtari } from '../../features/feed/services/akisYazimHatasi';
import { gorunenBaslik } from '../../utils/gorunenBaslik';
import { useTmdbBasliklari } from '../../hooks/useTmdbBasliklari';
import MediaTrailer from '../../components/detail/MediaTrailer';
import { MOBILE_PALETTE, nativeColor } from '../../constants/mobilePalette';

if (Platform.OS === 'android' && UIManager.setLayoutAnimationEnabledExperimental) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

export default function MovieDetailScreen() {
  const handleBack = useAppBack();
  // Film ekrani da MediaHero'yu paylasiyor; masaustunde ayni kabugu
  // kullanmazsa hero ortalanmamis/kenara yapisik kalirdi.
  const layout = useDetailLayout();
  const { id, tmdbId } = useLocalSearchParams(); // id is traktId
    const { t, i18n } = useTranslation('media');
  
  
  const [actionLoading, setActionLoading] = useState(false);
  // "..." menüsündeki "Tekrar İzle": film zaten izlenmiş olduğundan ana
  // "İzledim" butonunun görünümü değişmiyor — görsel geri bildirim olmadan
  // işlem "çalışmıyor gibi" hissettiriyordu, bu yüzden kısa bir onay eklendi.
  const [rewatchSnackbarVisible, setRewatchSnackbarVisible] = useState(false);
  
  // Katı seçici: yalnızca film dilimleri okunur; dizi ilerlemesi gibi ilgisiz
  // store değişimlerinde bu ekran artık yeniden render olmaz.
  const { userRatingsMovies, watchedMovies, watchlistMovies, favMovies, hiddenMovieIds } = useLibrarySelector(s => ({
    userRatingsMovies: s.userRatingsMovies,
    watchedMovies: s.watchedMovies,
    watchlistMovies: s.watchlistMovies,
    favMovies: s.favMovies,
    hiddenMovieIds: s.hiddenMovieIds,
  }));
  const {
    setLocalRating,
    removeLocalRating,
    markMovieAsWatched,
    toggleWatchlistStatus,
    toggleFavoriteStatus,
    toggleHiddenFromProgress,
    deleteMediaFromHistory,
    unwatchLastMoviePlay,
    // Film puanı mutasyon katmanından geçiyor: Trakt'a yazar VE aynı damgayla
    // Akış'a yayınlar (bkz. services/library/mutations/ratings.ts).
    rateMedia,
    unrateMedia,
  } = useLibraryActions();
  const { isGuest } = useAuth();

  const idStr = Array.isArray(id) ? id[0] : id;
  const { traktId: traktIdNum } = parseMediaSlug(idStr as string);

  // `refreshData` → `LoadFailedState.onRetry` (bkz. app/show/[id].tsx'teki aynı not).
  const { mediaData, images, fragman, isLoading, hasError, isCircuitBreakerError, refreshData } = useMovieDetail(traktIdNum, tmdbId as string);
  const movieData = useTmdbBasliklari(mediaData.summary, 'movie');
  const castData = mediaData.cast;
  const relatedMovies = mediaData.related;

  // Y6 (Madde 244): bkz. app/show/[id].tsx'teki aynı not.
  // C4 · akıştan `?yorum=<id>` ile gelindiyse o incelemeye kaydır + vurgula.
  const yorumOdagi = useScrollToComment();
  const reviewsState = useMediaReviews({
    mediaId: traktIdNum,
    mediaType: 'movie',
    mediaTitle: gorunenBaslik(movieData, i18n.language),
    tmdbId: Number(movieData?.ids?.tmdb ?? tmdbId) || undefined,
  });

  const backdrop = images.backdrop;
  const poster = images.poster;

  // Kullanıcının puanını bul
  const userRatingObj = userRatingsMovies?.find((r: any) => r.movie?.ids?.trakt === traktIdNum);
  const userRating = userRatingObj ? userRatingObj.rating : null;

  // Kullanıcı filmi izlemiş mi?
  // 1.0.1 Dal 4 · izleme sayısı (0 = izlenmedi): `2x` etiketi ve geri alma seçimi.
  const playCount = filmIzlemeSayisi(watchedMovies, traktIdNum);
  const isWatched = playCount > 0;
  const isWatchlisted = watchlistMovies?.some((m: any) => m.movie?.ids?.trakt === traktIdNum);
  const isFavorited = favMovies?.some((m: any) => m.movie?.ids?.trakt === traktIdNum);
  const isHidden = hiddenMovieIds.includes(traktIdNum);

  const handleRate = async (rating: number) => {
    const guncel = oturumKorumasiniAl();
    if (isGuest) {
      notify(t('common:error'), t('common:guestRestrictedMessage', 'Bu işlemi gerçekleştirmek için giriş yapmalısınız.'));
      return;
    }
    try {
      setLocalRating(traktIdNum, 'movie', rating);
      await rateMedia(traktIdNum, 'movie', rating);
    } catch (e) {
      if (!guncel()) return;
      if (userRating != null) setLocalRating(traktIdNum, 'movie', userRating);
      else removeLocalRating(traktIdNum, 'movie');
      notify(t('common:error'), t(akisYazimHataAnahtari(e) ?? 'common:ratingSaveError'));
      console.error(e);
    }
  };

  const handleRemoveRating = async () => {
    const guncel = oturumKorumasiniAl();
    if (isGuest) {
      notify(t('common:error'), t('common:guestRestrictedMessage', 'Bu işlemi gerçekleştirmek için giriş yapmalısınız.'));
      return;
    }
    try {
      removeLocalRating(traktIdNum, 'movie');
      await unrateMedia(traktIdNum, 'movie');
    } catch (e) {
      if (!guncel()) return;
      if (userRating != null) setLocalRating(traktIdNum, 'movie', userRating);
      notify(t('common:error'), t(akisYazimHataAnahtari(e) ?? 'common:ratingRemoveError'));
      console.error(e);
    }
  };

  const handleToggleWatched = async () => {
    const guncel = oturumKorumasiniAl();
    if (isGuest) {
      notify(t('common:error'), t('common:guestRestrictedMessage', 'Bu işlemi gerçekleştirmek için giriş yapmalısınız.'));
      return;
    }
    if (actionLoading) return;
    try {
      setActionLoading(true);
      if (isWatched) {
        const secim = await geriAlmaSor(t, playCount);
        if (!guncel()) return;
        if (secim === 'son') await unwatchLastMoviePlay(traktIdNum);
        else if (secim === 'tumu') await deleteMediaFromHistory(traktIdNum, 'movie');
      } else {
        await markMovieAsWatched(traktIdNum, movieData);
      }
    } catch (e) {
      if (!guncel()) return;
      console.error(e);
      notify(t('common:error'), t(akisYazimHataAnahtari(e) ?? 'common:actionFailedMessage'));
    } finally {
      setActionLoading(false);
    }
  };

  const handleRewatch = async () => {
    const guncel = oturumKorumasiniAl();
    if (isGuest) {
      notify(t('common:error'), t('common:guestRestrictedMessage', 'Bu işlemi gerçekleştirmek için giriş yapmalısınız.'));
      return;
    }
    try {
      await markMovieAsWatched(traktIdNum, movieData);
      if (guncel()) setRewatchSnackbarVisible(true);
    } catch (e) {
      if (!guncel()) return;
      console.error(e);
      notify(t('common:error'), t(akisYazimHataAnahtari(e) ?? 'common:actionFailedMessage'));
    }
  };

  const isReleased = movieData?.released ? new Date(movieData.released) <= new Date() : true;
  const compactWebActions = Platform.OS === 'web' && !layout.isDesktopWeb;

  if (isLoading && traktIdNum) {
    return <DetailHeroSkeleton />;
  }
  // yalnızca yüklenemedi; üstelik "Tekrar Dene" sunulmuyordu.
  if (hasError || !movieData) {
    return (
      <LoadFailedState
        onRetry={refreshData}
        onBack={handleBack}
        text={isCircuitBreakerError ? t('loadFailedCircuitBreakerText', 'Çok fazla deneme yapıldı — birkaç saniye bekleyip tekrar dene.') : undefined}
      />
    );
  }
  const watchButton = isReleased ? (
          <TouchableOpacity
            style={[styles.actionButton, (Platform.OS !== 'web' || compactWebActions) && styles.nativeActionButton, isWatched && styles.actionButtonActive]}
            onPress={handleToggleWatched}
            disabled={actionLoading}
            activeOpacity={0.8}
          >
            {isWatched ? (
              <>
                <CheckCheck color={nativeColor('text', "#ffffff")} size={20} style={{ marginRight: 8 }} />
                <Text style={[styles.actionButtonText, (Platform.OS !== 'web' || compactWebActions) && styles.nativeActionButtonText]}>{izlendiMetni(t('watched'), playCount)}</Text>
              </>
            ) : (
              <>
                <Check color={nativeColor('text', "#ffffff")} size={20} style={{ marginRight: 8 }} />
                <Text style={[styles.actionButtonText, (Platform.OS !== 'web' || compactWebActions) && styles.nativeActionButtonText]}>{t('iWatched')}</Text>
              </>
            )}
          </TouchableOpacity>
        ) : (
          <View style={[styles.actionButton, (Platform.OS !== 'web' || compactWebActions) && styles.nativeActionButton, { backgroundColor: MOBILE_PALETTE.raised }]}>
            <Text style={[styles.actionButtonText, (Platform.OS !== 'web' || compactWebActions) && styles.nativeActionButtonText]}>{t('notAiredYet')}</Text>
          </View>
        );
  const watchAction = <View style={styles.actionRow}>{watchButton}</View>;

  // ── Her iki duzenin PAYLASTIGI parcalar (AI_RULES 2.5: kopya yok) ─────
  const hero = (
    <SectionErrorBoundary label="movie-hero">
      <MediaHero
        type="movie"
        data={movieData}
        backdrop={backdrop}
        poster={poster}
        fragman={fragman}
        inceleme={reviewsState.canSubmit ? { ac: yorumOdagi.yazmayiAc, duzenle: !!reviewsState.myReview } : undefined}
        userRating={userRating}
        isWatched={isWatched}
        isWatchlisted={isWatchlisted}
        isFavorited={isFavorited}
        onRate={handleRate}
        onRemoveRating={handleRemoveRating}
        onToggleWatchlist={() => eylemHatasiGoster(ilkTakipNotuyla('movie', !isWatchlisted, () => toggleWatchlistStatus(traktIdNum, 'movie', isWatchlisted, movieData)))}
        onToggleFavorite={() => eylemHatasiGoster(toggleFavoriteStatus(traktIdNum, 'movie', isFavorited, movieData))}
        onDeleteFromHistory={() => eylemHatasiGoster(deleteMediaFromHistory(traktIdNum, 'movie'))}
        onRewatch={handleRewatch}
        isHidden={isHidden}
        onHideFromProgress={() => eylemHatasiGoster(toggleHiddenFromProgress(traktIdNum, 'movie', isHidden))}
        movieWatchAction={watchButton}
      />
    </SectionErrorBoundary>
  );

  const commentsSection = (
    <MediaCommentsSection
      writeActionVariant={Platform.OS === 'web' && layout.isDesktopWeb ? 'default' : 'input'}
      reviewsState={reviewsState}
      focusReviewId={yorumOdagi.focusId}
      onFocusTarget={yorumOdagi.onFocusTarget}
      yazma={yorumOdagi.yazma}
    />
  );

  const castSection = (
    <SectionErrorBoundary label="movie-cast">
      <MediaCast cast={castData} />
    </SectionErrorBoundary>
  );

  const relatedSection = relatedMovies && relatedMovies.length > 0 ? (
    <SectionErrorBoundary label="movie-related">
      <HorizontalMediaList title={t('relatedMovies')} data={relatedMovies} type="movie" />
    </SectionErrorBoundary>
  ) : null;

  const overlays = (
    <>
      <Snackbar
        visible={rewatchSnackbarVisible}
        message={t('rewatchConfirmation')}
        onDismiss={() => setRewatchSnackbarVisible(false)}
        duration={2500}
      />
      <IncelemeNotu not={yorumOdagi.yayinNotu} />
    </>
  );

  // ── MASAUSTU WEB (>=1024px) ───────────────────────────────────────────
  // Filmde sezon rayi YOK: tek sutun, ortalanmis 1200px kapsayici.
  if (layout.isDesktopWeb) {
    return (
      <View style={styles.container}>
        <Stack.Screen options={{ headerShown: false }} />
        <ScrollView ref={yorumOdagi.scrollRef} contentContainerStyle={{ paddingBottom: 48 }} showsVerticalScrollIndicator={false}>
          <DetailWebLayout
            metrics={layout}
            backdrop={backdrop}
            left={
              <>
                {hero}
                <View style={[styles.webBlock, styles.webAction]}>{watchAction}</View>
                <View style={styles.webBlock}>{commentsSection}</View>
                <View style={[styles.webBlock, styles.webFlush]}>{castSection}</View>
                {relatedSection ? <View style={[styles.webBlock, styles.webFlush]}>{relatedSection}</View> : null}
              </>
            }
          />
        </ScrollView>
        {overlays}
      </View>
    );
  }

  // ── MOBIL (ve dar web) — native'de oyuncular incelemelerin üstünde ────
  return (
    <View style={styles.container}>
      <Stack.Screen options={{ headerShown: false }} />
      <DetayKaydirma scrollRef={yorumOdagi.scrollRef}>
        {/* Y20: bkz. app/show/[id].tsx'teki aynı sınır ve gerekçesi. */}
        {hero}

        <View style={styles.contentArea}>
          {castSection}

          {/* ── KaymakTV İncelemeleri ──────────────────────────────────
              bkz. app/show/[id].tsx'teki aynı blok ve docs/design/REVIEWS_PLAN.md §4.2. */}
          <View style={styles.section}>{commentsSection}</View>

          <MediaTrailer fragman={fragman} yapimAdi={gorunenBaslik(movieData, i18n.language)} />

          {relatedSection}
        </View>

      </DetayKaydirma>

      {overlays}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Platform.OS === 'web' ? nativeColor('background', '#0B1120') : MOBILE_PALETTE.background,
  },
  contentArea: {
    paddingTop: 16,
  },
  actionRow: {
    flexDirection: 'row',
    paddingHorizontal: 16,
    marginBottom: 24,
  },
  actionButton: {
    flex: 1,
    flexDirection: 'row',
    backgroundColor: nativeColor('surface', '#172033'),
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
    borderRadius: 8,
  },
  actionButtonActive: {
    backgroundColor: '#10b981',
  },
  actionButtonText: {
    color: nativeColor('text', '#ffffff'),
    fontWeight: 'bold',
    fontSize: 16,
  },
  nativeActionButton: {
    minHeight: 46,
    borderRadius: 10,
    backgroundColor: MOBILE_PALETTE.raised,
    borderWidth: 1,
    borderColor: MOBILE_PALETTE.border,
  },
  nativeActionButtonText: { fontSize: 14, color: MOBILE_PALETTE.text },
  section: {
    paddingHorizontal: 16,
    marginBottom: 24,
  },
  // Masaustu sol sutununda bloklar arasi dikey ritim.
  webBlock: { marginTop: 28 },
  // MediaCast/HorizontalMediaList kendi 16px yatay dolgusunu tasiyor.
  webFlush: { marginHorizontal: -16 },
  // "Izledim" butonu mobilde tam genislikte; masaustunde ekran boyu bir
  // cubuga donusuyordu — icerige gore genisleyen makul bir olcuye alindi.
  webAction: { maxWidth: 260, marginHorizontal: -16 },
});
