import React, { useEffect, useRef, useState, useMemo } from 'react';
import { View, StyleSheet, ScrollView, Platform, UIManager, LayoutAnimation } from 'react-native';
import DetailHeroSkeleton from '../../components/skeletons/DetailHeroSkeleton';

import { useLocalSearchParams, Stack } from 'expo-router';

import LoadFailedState from '../../components/LoadFailedState';
import SectionErrorBoundary from '../../components/SectionErrorBoundary';
import { useShowDetail } from '../../hooks/useShowDetail';
import { useShowDetailHandlers } from '../../hooks/useShowDetailHandlers';
import { useMediaReviews } from '../../hooks/useMediaReviews';
import { useShowTmdbGorselleri } from '../../hooks/useShowTmdbGorselleri';
import { useLibrarySelector, useLibraryActions } from '../../context/LibraryContext';
import { parseMediaSlug } from '../../utils/slugHelper';
import { paylasimSezonunuAyristir } from '../../utils/paylasimUrl';
import { eylemHatasiGoster } from '../../utils/eylemHatasi';
import { ilkTakipNotuyla } from '../../utils/ilkTakip';
import MediaHero from '../../components/MediaHero';
import DetayKaydirma from '../../components/detail/DetayKaydirma';
import { useAppBack } from '../../hooks/useAppBack';
import ParcaDurumu from '../../components/detail/ParcaDurumu';
import MediaCast from '../../components/MediaCast';
import HorizontalMediaList from '../../components/HorizontalMediaList';
import MediaCommentsSection from '../../components/reviews/MediaCommentsSection';
import { useScrollToComment } from '../../hooks/useScrollToComment';
import { useTranslation } from 'react-i18next';
import { useDetailLayout } from '../../hooks/useDetailLayout';
import DetailWebLayout from '../../components/detail/DetailWebLayout';
import SeasonsRailWeb from '../../components/detail/SeasonsRailWeb';
import SeasonsListMobile from '../../components/detail/SeasonsListMobile';
import MediaTrailer from '../../components/detail/MediaTrailer';
import { MOBILE_PALETTE, nativeColor } from '../../constants/mobilePalette';
import { diziSayfaSirasi } from '../../utils/diziSayfaSirasi';
import { sezonEvreniKur } from '../../utils/sezonEvreni';
import ShowDetailOverlays, { type SelectedEpisode } from '../../components/detail/ShowDetailOverlays';
import { gorunenBaslik } from '../../utils/gorunenBaslik';
import { useTmdbBasliklari } from '../../hooks/useTmdbBasliklari';


if (Platform.OS === 'android' && UIManager.setLayoutAnimationEnabledExperimental) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

export default function ShowDetailScreen() {
  const handleBack = useAppBack();
  // Masaustu web'de duzen cift sutuna gecer; native'de HER ZAMAN false.
  const layout = useDetailLayout();
  const { id, tmdbId, season } = useLocalSearchParams(); // id is traktId
  const { t, i18n } = useTranslation('media');

  const idStr = Array.isArray(id) ? id[0] : id;
  const { traktId: traktIdNum } = parseMediaSlug(idStr as string);

  // GRANÜLER SELECTOR'lar: eskiden useLibrary() ile TÜM store subscribe
  // ediliyordu — kütüphanedeki BAŞKA bir dizinin ilerlemesi/puanı/watchlist
  // durumu (örn. arka plan senkronu) değiştiğinde bile bu ekran ve altındaki
  // useShowDetail memoizasyonu gereksiz yere yeniden render/hesaplanıyordu.
  // Her seçici yalnızca kendi dilimini okur; referansı/değeri, o dilim gerçekten
  // değişmediği sürece sabit kalır (store'daki immutable güncelleme deseni
  // sayesinde — bkz. services/library/mutations/*.ts).
  const showProgress = useLibrarySelector((s) => s.showProgressMap[traktIdNum]);
  const isWatchlisted = useLibrarySelector((s) => s.watchlistShows?.some((item: any) => item.show?.ids?.trakt === traktIdNum));
  // Takip butonu için ŞART: bu uygulamada izleme listesi "henüz başlanmadı"
  // demek — izlemeye başlanan dizi watchlist'ten düşer. `isWatched` olmadan
  // buton, kullanıcının yıllardır izlediği diziler için bile "Takip Et"
  // gösteriyordu (bkz. utils/followStatus.ts).
  const isWatched = useLibrarySelector((s) => s.watchedShows?.some((item: any) => item.show?.ids?.trakt === traktIdNum));
  const isFavorited = useLibrarySelector((s) => s.favShows?.some((item: any) => item.show?.ids?.trakt === traktIdNum));
  const isHidden = useLibrarySelector((s) => s.hiddenShowIds?.includes(traktIdNum));
  const userRatingsEpisodes = useLibrarySelector((s) => s.userRatingsEpisodes);

  // Aksiyon fonksiyonları store'a ABONE OLMAZ (bkz. context/LibraryContext.tsx
  // — useLibraryActions): servis fonksiyonları modül seviyesinde sabittir, bu
  // hook yalnızca accessToken değişince yenilenir. Store'daki hiçbir değişiklik
  // bu satırlar yüzünden ekstra render tetiklemez.
  const { toggleWatchlistStatus, toggleFavoriteStatus, toggleHiddenFromProgress, deleteMediaFromHistory } = useLibraryActions();

  const { mediaData, computedSeasons, isLoading, hasError, isCircuitBreakerError, refreshData, parcalar, parcayiYenile } = useShowDetail(traktIdNum, tmdbId, showProgress);
  const showData = useTmdbBasliklari(mediaData.summary, 'tv');
  // 2.6.5 madde 6: paylaşım linkinde `?tmdbId=` yok → afiş/arka plan hiç istenmiyordu.
  const etkinTmdbId = (tmdbId as string | undefined) || (showData?.ids?.tmdb ? String(showData.ids.tmdb) : undefined);
  const castData = mediaData.cast;
  const relatedShows = mediaData.related;

  // Y6 (Madde 244): incelemeler ekranda tek çağrıyla okunur, `MediaCommentsSection`'a geçilir.
  // C4 · akıştan `?yorum=<id>` ile gelindiyse o incelemeye kaydır + vurgula.
  const yorumOdagi = useScrollToComment();
  const reviewsState = useMediaReviews({
    mediaId: traktIdNum,
    mediaType: 'show',
    mediaTitle: gorunenBaslik(showData, i18n.language),
    tmdbId: Number(showData?.ids?.tmdb ?? tmdbId) || undefined,
  });

  const { backdrop, poster, fragman } = useShowTmdbGorselleri(etkinTmdbId);

  const sezonOdagi = paylasimSezonunuAyristir(season);
  const [expandedSeasons, setExpandedSeasons] = useState<Record<number, boolean>>({});
  // Sezon listesi geldiğinde yalnız mevcut sezonlar çizilir. Veri yenilemesi,
  // kullanıcının daha sonra açtığı veya kapattığı sezonlara dokunmaz.
  useEffect(() => {
    setExpandedSeasons(sezonOdagi === null ? {} : { [sezonOdagi]: true });
  }, [traktIdNum, sezonOdagi]);
  const [selectedEpisode, setSelectedEpisode] = useState<SelectedEpisode | null>(null);
  const [episodeRatingModalVisible, setEpisodeRatingModalVisible] = useState(false);
  /** Şu an penceresi açık olan bölüm; geç biten puan yalnız KENDİ penceresini kapatır. */
  const acikBolum = useRef(selectedEpisode);
  acikBolum.current = selectedEpisode;
  const bolumPenceresiniKapat = (bolum: SelectedEpisode) => {
    if (acikBolum.current !== bolum) return;
    setEpisodeRatingModalVisible(false);
    setSelectedEpisode(null);
  };
  const [snackbarVisible, setSnackbarVisible] = useState(false);
  // "Tekrar İzle" isteği aslında Trakt'a doğru gidiyordu ama kullanıcıya HİÇBİR
  // görsel geri bildirim yoktu (modal kapanıp bitiyordu) — bu yüzden "çalışmıyor
  // gibi" hissettiriyordu. Diğer aksiyonlarla (izlemeyi geri al) aynı Snackbar
  // deseniyle kısa bir onay mesajı eklendi.
  const [rewatchSnackbarVisible, setRewatchSnackbarVisible] = useState(false);

  // Handler hook'u.
  // Sezon işaretleme `useSezonIsaretleme`'de (SeasonAccordion); «geri al» verisini hook kendisi
  // yazar ve okur (`handleUnwatchEpisode` → `handleUndoUnwatch`).
  const {
    userRating,
    localLoadingOption,
    handleRate,
    handleRemoveRating,
    handleRateEpisode: hookHandleRateEpisode,
    handleRemoveEpisodeRating: hookHandleRemoveEpisodeRating,
    handleUnwatchEpisode: hookHandleUnwatchEpisode,
    handleUnwatchLastPlay: hookHandleUnwatchLastPlay,
    handleRewatchEpisode: hookHandleRewatchEpisode,
    handleUndoUnwatch,
  } = useShowDetailHandlers({
    traktIdNum,
    t,
  });

  // 🆕 M421/M425 — ORTAK TÜREV (utils/sezonEvreni.ts): "öncekileri de işaretle"
  // planı (M421) ve iyimser iskelet (M422) için. Eskiden burada elle
  // yazılıydı ve yalnız MOBİL dala bağlanmıştı; web ayrı ağaçtan geçtiği
  // için üç düzeltme de webde devre dışıydı.
  const { tumSezonlar, iskeletSezonlar } = useMemo(
    () => sezonEvreniKur(computedSeasons),
    [computedSeasons],
  );

  const handleUnwatchEpisode = async () => {
    if (!(await hookHandleUnwatchEpisode(selectedEpisode))) return;
    // «Geri al» yalnız tek izlemede: birden çok izleme tek dokunuşla geri gelmez (1.0.1 Dal 4).
    if ((selectedEpisode?.playCount ?? 1) < 2) setSnackbarVisible(true);
    setSelectedEpisode(null);
  };
  const handleUnwatchLastPlay = async () => {
    if (await hookHandleUnwatchLastPlay(selectedEpisode)) setSelectedEpisode(null);
  };

  const handleRewatchEpisode = async () => {
    const success = await hookHandleRewatchEpisode(selectedEpisode);
    if (success) {
      setSelectedEpisode(null);
      setRewatchSnackbarVisible(true);
    }
  };

  const handleUndoUnwatchClick = async () => {
    const success = await handleUndoUnwatch();
    if (success) {
      setSnackbarVisible(false);
    }
  };

  const handleRateEpisode = async (rating: number) => {
    if (!selectedEpisode) return;
    if (await hookHandleRateEpisode(selectedEpisode, rating)) bolumPenceresiniKapat(selectedEpisode);
  };

  const handleRemoveEpisodeRating = async () => {
    if (!selectedEpisode) return;
    if (await hookHandleRemoveEpisodeRating(selectedEpisode)) bolumPenceresiniKapat(selectedEpisode);
  };

  const toggleSeason = (seasonNum: number) => {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setExpandedSeasons((prev) => ({ ...prev, [seasonNum]: !prev[seasonNum] }));
  };

  // Sayısal kimliksiz bağlantıda kanca ağa hiç çıkmaz; iskelet sonsuza dek kalırdı (C34).
  if (isLoading && traktIdNum) {
    return <DetailHeroSkeleton />;
  }

  // 🔴 Y17: burada eskiden "Dizi bulunamadı" yazıyordu — YANLIŞ TEŞHİS.
  // Dizi duruyor; Trakt erişilemediği için yüklenemedi. Ve "Tekrar Dene"
  // yoktu, yani geçici bir ağ hatası kullanıcıyı sayfadan kovuyordu.
  if (hasError || !showData) {
    return (
      <LoadFailedState
        onRetry={refreshData}
        onBack={handleBack}
        text={isCircuitBreakerError ? t('loadFailedCircuitBreakerText', 'Çok fazla deneme yapıldı — birkaç saniye bekleyip tekrar dene.') : undefined}
      />
    );
  }

  // ── Her iki duzenin PAYLASTIGI parcalar (AI_RULES 2.5: kopya yok) ─────
  // Y20: her blok kendi hata sinirinda — tek bir render istisnasi eskiden
  // kok ErrorBoundary'ye cikip TUM SAYFAYI beyaz ekrana dusuruyordu.
  const hero = (
    <SectionErrorBoundary label="show-hero">
      <MediaHero
        type="show"
        data={showData}
        backdrop={backdrop}
        poster={poster}
        fragman={fragman}
        inceleme={reviewsState.canSubmit ? { ac: yorumOdagi.yazmayiAc, duzenle: !!reviewsState.myReview } : undefined}
        userRating={userRating}
        isWatchlisted={isWatchlisted}
        isWatched={isWatched}
        isFavorited={isFavorited}
        isHidden={!!isHidden}
        onRate={handleRate}
        onRemoveRating={handleRemoveRating}
        onToggleWatchlist={() => eylemHatasiGoster(ilkTakipNotuyla('show', !isWatchlisted, () => toggleWatchlistStatus(traktIdNum, 'show', isWatchlisted, showData)))}
        onToggleFavorite={() => eylemHatasiGoster(toggleFavoriteStatus(traktIdNum, 'show', isFavorited, showData))}
        onHideFromProgress={() => eylemHatasiGoster(toggleHiddenFromProgress(traktIdNum, 'show', !!isHidden))}
        onDeleteFromHistory={() => eylemHatasiGoster(deleteMediaFromHistory(traktIdNum, 'show'))}
      />
    </SectionErrorBoundary>
  );

  const castSection = (
    <ParcaDurumu baslik={t('castTitle')} durum={parcalar.kadro} yenile={() => parcayiYenile('kadro')}>
      <SectionErrorBoundary label="show-cast">
        <MediaCast cast={castData} />
      </SectionErrorBoundary>
    </ParcaDurumu>
  );

  const commentsSection = (
    <MediaCommentsSection
      writeActionVariant={Platform.OS === 'web' && layout.isDesktopWeb ? 'default' : 'input'}
      reviewsState={reviewsState}
      focusReviewId={yorumOdagi.focusId}
      onFocusTarget={yorumOdagi.onFocusTarget}
      yazma={yorumOdagi.yazma}
      yapim={{ ad: gorunenBaslik(showData, i18n.language), tur: 'dizi' }}
      tumuAdres={{ tur: 'show', id: idStr as string, tmdbId: etkinTmdbId }}
      puan={{ deger: userRating, ver: handleRate, kaldir: handleRemoveRating }}
    />
  );

  const relatedSection = (
    <ParcaDurumu baslik={t('relatedShows')} durum={parcalar.benzerler} yenile={() => parcayiYenile('benzerler')}>
      {relatedShows.length > 0 ? (
        <SectionErrorBoundary label="show-related">
          <HorizontalMediaList title={t('relatedShows')} data={relatedShows} type="show" />
        </SectionErrorBoundary>
      ) : null}
    </ParcaDurumu>
  );

  const selectedEpisodeRating = userRatingsEpisodes?.find((r: any) => r.episode?.ids?.trakt === selectedEpisode?.traktId);

  const overlays = (
    <ShowDetailOverlays
      incelemeNotu={yorumOdagi.yayinNotu}
      selectedEpisode={selectedEpisode}
      onCloseEpisodeOptions={() => setSelectedEpisode(null)}
      loadingOption={localLoadingOption}
      onOpenEpisodeRating={() => setEpisodeRatingModalVisible(true)}
      onRewatchEpisode={handleRewatchEpisode}
      onUnwatchEpisode={handleUnwatchEpisode}
      onUnwatchLastPlay={handleUnwatchLastPlay}
      episodeRatingVisible={episodeRatingModalVisible}
      onCloseEpisodeRating={() => setEpisodeRatingModalVisible(false)}
      episodeInitialRating={selectedEpisodeRating?.rating}
      onRateEpisode={handleRateEpisode}
      onRemoveEpisodeRating={selectedEpisodeRating ? handleRemoveEpisodeRating : undefined}
      unwatchSnackbarVisible={snackbarVisible}
      onUndoUnwatch={handleUndoUnwatchClick}
      onDismissUnwatchSnackbar={() => setSnackbarVisible(false)}
      rewatchSnackbarVisible={rewatchSnackbarVisible}
      onDismissRewatchSnackbar={() => setRewatchSnackbarVisible(false)}
    />
  );

  // ── MASAUSTU WEB (>=1024px) ───────────────────────────────────────────
  // Asimetrik cift sutun: solda icerik, sagda YAPISKAN sezon rayi. Sezonlar
  // mobilde oldugu yerde (icerigin icinde, alt alta) kalmaya devam ediyor.
  if (layout.isDesktopWeb) {
    return (
      <View style={styles.container}>
        <Stack.Screen options={{ headerShown: false }} />
        <ScrollView ref={yorumOdagi.scrollRef} keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: 48 }} showsVerticalScrollIndicator={false}>
          <DetailWebLayout
            metrics={layout}
            backdrop={backdrop}
            left={
              <>
                {hero}
                <View style={[styles.webBlock, styles.webFlush]}>{castSection}</View>
                <View style={styles.webBlock}>{commentsSection}</View>
                {(parcalar.benzerler !== 'tamam' || relatedShows.length > 0) && <View style={[styles.webBlock, styles.webFlush]}>{relatedSection}</View>}
              </>
            }
            rail={
              <ParcaDurumu baslik={t('seasons')} durum={parcalar.sezonlar} yenile={() => parcayiYenile('sezonlar')}>
                <SeasonsRailWeb
                  seasons={computedSeasons || []}
                  showTraktId={traktIdNum}
                  showSlug={showData?.ids?.slug}
                  showTitle={gorunenBaslik(showData, i18n.language)}
                  showTmdbId={etkinTmdbId}
                  expandedSeasons={expandedSeasons}
                  onToggleSeason={toggleSeason}
                  onSelectEpisode={(ep, seasonNumber) => setSelectedEpisode({ season: seasonNumber, episode: ep.number, title: ep.title, traktId: ep?.ids?.trakt, playCount: ep.playCount })}
                  tumSezonlar={tumSezonlar}
                  iskeletSezonlar={iskeletSezonlar}
                  showMedia={showData}
                />
              </ParcaDurumu>
            }
          />
        </ScrollView>
        {overlays}
      </View>
    );
  }

  // ── MOBIL (ve dar web) — sira: utils/diziSayfaSirasi.ts (DIZI-SAYFA-01) ──────────────────────
  return (
    <View style={styles.container}>
      <Stack.Screen options={{ headerShown: false }} />
      <DetayKaydirma scrollRef={yorumOdagi.scrollRef}>
        
        {/* Y20: MediaHero Trakt/TMDB HAM verisini en çok okuyan bileşen
            (yayın tarihi, süre, tür listesi, puan) — yani beklenmedik bir
            alan geldiğinde ilk çöken burası. Sınır olmadan bu istisna kök
            ErrorBoundary'ye çıkıp TÜM SAYFAYI beyaz ekrana düşürüyordu;
            artık yalnızca hero kutusu düşüyor, kadro/inceleme/sezonlar
            çalışmaya devam ediyor. `silent` DEĞİL: hero sayfanın birincil
            içeriği, sessizce kaybolması kullanıcıyı yanıltır. */}
        {hero}

        <View style={styles.contentArea}>
          {/* Y20: Trakt/TMDB ham verisini okuyan bloklar kendi hata
              sınırlarında. Eskiden tek bir render istisnası kök
              ErrorBoundary'ye çıkıp TÜM SAYFAYI düşürüyordu — S13'ün
              gerekçesi buydu ama pratikte yalnızca bir yerde uygulanmıştı. */}
          {/* DIZI-SAYFA-01 (M587): sıra utils/diziSayfaSirasi.ts'te — mobil web ve native'de
              oyuncular, sezonlar, incelemeler, fragman, benzerler; masaüstü kendi düzeninde.
              KaymakTV İncelemeleri: kendi sosyal evrenimiz, "Trakt Topluluğu"
              bölümünden BİLİNÇLİ olarak ayrı (bkz. docs/design/REVIEWS_PLAN.md §4.2). */}
          {diziSayfaSirasi(layout.isDesktopWeb ? 'web' : 'native').map((bolum) => (
            <React.Fragment key={bolum}>
              {bolum === 'oyuncular' && <View style={styles.webFlush}>{castSection}</View>}
              {bolum === 'fragman' && <MediaTrailer fragman={fragman} yapimAdi={gorunenBaslik(showData, i18n.language)} noPadding />}
              {bolum === 'yorumlar' && <View style={styles.section}>{commentsSection}</View>}
              {bolum === 'sezonlar' && (
                <ParcaDurumu baslik={t('seasons')} durum={parcalar.sezonlar} yenile={() => parcayiYenile('sezonlar')}>
                  <SeasonsListMobile
                    seasons={computedSeasons}
                    showTraktId={traktIdNum}
                    showSlug={showData?.ids?.slug}
                    showTitle={gorunenBaslik(showData, i18n.language)}
                    showTmdbId={etkinTmdbId}
                    expandedSeasons={expandedSeasons}
                    onToggleSeason={toggleSeason}
                    onSelectEpisode={(ep, seasonNumber) => setSelectedEpisode({ season: seasonNumber, episode: ep.number, title: ep.title, traktId: ep?.ids?.trakt, playCount: ep.playCount })}
                    tumSezonlar={tumSezonlar}
                    iskeletSezonlar={iskeletSezonlar}
                    showMedia={showData}
                  />
                </ParcaDurumu>
              )}
              {bolum === 'benzerler' && (parcalar.benzerler !== 'tamam' || relatedShows.length > 0) && <View style={styles.webFlush}>{relatedSection}</View>}
            </React.Fragment>
          ))}
        </View>
      </DetayKaydirma>

      {overlays}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Platform.OS === 'web' ? nativeColor('background', '#0B1120') : MOBILE_PALETTE.background },
  contentArea: { padding: 16 },
  section: { marginBottom: 24 },
  // Masaustu sol sutununda bloklar arasi dikey ritim.
  webBlock: { marginTop: 28 },
  // MediaCast/HorizontalMediaList kendi 16px yatay dolgusunu tasiyor — icerlek
  // kaliyor, kartlar kenardan akmiyordu; negatif margin hizaliyor (mobil + masaustu).
  webFlush: { marginHorizontal: -16 },
});
