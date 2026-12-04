import { oturumKorumasiniAl } from '../services/auth/sessionEpoch';
import { useCallback, useState } from 'react';
import { tumunuKaldirOnayi } from '../utils/izlemeGeriAlma';
import { akisYazimHataAnahtari } from '../features/feed/services/akisYazimHatasi';
import { notify } from '../utils/confirmDialog';
import { useLibrarySelector, useLibraryActions } from '../context/LibraryContext';
import { useAuth } from '../context/AuthContext';

interface UseShowDetailHandlersProps {
  traktIdNum: number;
  t: any;
}

export function useShowDetailHandlers({
  traktIdNum,
  t,
}: UseShowDetailHandlersProps) {
  // Granüler: yalnızca kullanıcının dizi puanları izlenir — kütüphanedeki
  // ilerleme/watchlist/yorum gibi ilgisiz dilimler artık bu hook'u tetiklemez.
  const userRatingsEpisodes = useLibrarySelector((s) => s.userRatingsEpisodes);
  const userRatingsShows = useLibrarySelector((s) => s.userRatingsShows);
  // Aksiyon fonksiyonları store'a abone olmaz (bkz. useLibraryActions).
  const {
    setLocalRating,
    removeLocalRating,
    unwatchEpisode,
    unwatchLastEpisodePlay,
    rewatchEpisode,
    // Puan yalnız bizde durur, Trakt'a gitmez (bkz. mutations/ratings.ts).
    rateMedia,
    unrateMedia,
    rateEpisodeMedia,
    unrateEpisodeMedia,
  } = useLibraryActions();
  const { isGuest } = useAuth();

  const [localLoadingOption, setLocalLoadingOption] = useState<'remove' | 'rewatch' | 'last' | null>(null);
  const [snackbarData, setSnackbarData] = useState<{showId: number, season: number, episode: number} | null>(null);

  const userRatingObj = userRatingsShows?.find((r: any) => r.show?.ids?.trakt === traktIdNum);
  const userRating = userRatingObj ? userRatingObj.rating : null;

  // NOT: `MediaHero`/`EpisodeOptionsModal` bu aksiyonların tetikleyici
  // butonlarını zaten `isGuest` ile koruyor — buradaki kontroller bilinçli bir
  // ikinci savunma katmanı (bu dosyadaki diğer handler'larla — `handleUnwatchEpisode`,
  // `handleRewatchEpisode` — aynı desen). Misafir bir
  // token olmadan doğrudan buraya ulaşırsa (örn. ileride eklenecek yeni bir
  // tetikleyici korumayı unutursa) Trakt'a token'sız istek gidip genel bir
  // hata mesajı göstermek yerine, burada da net bir uyarı verilir.
  const handleRate = useCallback(async (rating: number) => {
    const guncel = oturumKorumasiniAl();
    if (isGuest) {
      notify(t('common:error'), t('common:guestRestrictedMessage', 'Bu işlemi gerçekleştirmek için giriş yapmalısınız.'));
      return;
    }
    // StarSlider zaten 1-10 dahili ölçekte değer döndürür (Trakt ile aynı) — tekrar ×2 yapılmamalı.
    try {
      setLocalRating(traktIdNum, 'show', rating);
      await rateMedia(traktIdNum, 'show', rating);
    } catch (e) {
      if (!guncel()) return false;
      if (userRating != null) setLocalRating(traktIdNum, 'show', userRating);
      else removeLocalRating(traktIdNum, 'show');
      notify(t('common:error'), t(akisYazimHataAnahtari(e) ?? 'common:ratingSaveError'));
      console.error(e);
    }
  }, [isGuest, traktIdNum, setLocalRating, removeLocalRating, rateMedia, userRating, t]);

  const handleRateEpisode = useCallback(async (episodeTraktId: number, rating: number) => {
    const guncel = oturumKorumasiniAl();
    if (isGuest) {
      notify(t('common:error'), t('common:guestRestrictedMessage', 'Bu işlemi gerçekleştirmek için giriş yapmalısınız.'));
      return false;
    }
    const onceki = userRatingsEpisodes?.find((r: any) => r.episode?.ids?.trakt === episodeTraktId)?.rating;
    try {
      setLocalRating(episodeTraktId, 'episode', rating);
      await rateEpisodeMedia(episodeTraktId, rating);
      return guncel();
    } catch (e) {
      if (!guncel()) return false;
      if (onceki != null) setLocalRating(episodeTraktId, 'episode', onceki);
      else removeLocalRating(episodeTraktId, 'episode');
      notify(t('common:error'), t(akisYazimHataAnahtari(e) ?? 'common:episodeRatingSaveError'));
      console.error(e);
      return false;
    }
  }, [isGuest, setLocalRating, removeLocalRating, rateEpisodeMedia, userRatingsEpisodes, t]);

  const handleRemoveEpisodeRating = useCallback(async (episodeTraktId: number) => {
    const guncel = oturumKorumasiniAl();
    if (isGuest) {
      notify(t('common:error'), t('common:guestRestrictedMessage', 'Bu işlemi gerçekleştirmek için giriş yapmalısınız.'));
      return false;
    }
    const onceki = userRatingsEpisodes?.find((r: any) => r.episode?.ids?.trakt === episodeTraktId)?.rating;
    try {
      removeLocalRating(episodeTraktId, 'episode');
      await unrateEpisodeMedia(episodeTraktId);
      return guncel();
    } catch (e) {
      if (!guncel()) return false;
      if (onceki != null) setLocalRating(episodeTraktId, 'episode', onceki);
      notify(t('common:error'), t(akisYazimHataAnahtari(e) ?? 'common:episodeRatingRemoveError'));
      console.error(e);
      return false;
    }
  }, [isGuest, removeLocalRating, unrateEpisodeMedia, t]);

  const handleRemoveRating = useCallback(async () => {
    const guncel = oturumKorumasiniAl();
    if (isGuest) {
      notify(t('common:error'), t('common:guestRestrictedMessage', 'Bu işlemi gerçekleştirmek için giriş yapmalısınız.'));
      return;
    }
    try {
      removeLocalRating(traktIdNum, 'show');
      await unrateMedia(traktIdNum, 'show');
    } catch (e) {
      if (!guncel()) return false;
      if (userRating != null) setLocalRating(traktIdNum, 'show', userRating);
      notify(t('common:error'), t(akisYazimHataAnahtari(e) ?? 'common:ratingRemoveError'));
      console.error(e);
    }
  }, [isGuest, traktIdNum, removeLocalRating, unrateMedia, t]);

  const handleUnwatchEpisode = useCallback(async (selectedEpisode: {season: number, episode: number, playCount?: number} | null) => {
    const guncel = oturumKorumasiniAl();
    if (isGuest) {
      notify(t('common:error'), t('common:guestRestrictedMessage', 'Bu işlemi gerçekleştirmek için giriş yapmalısınız.'));
      return;
    }
    if (!selectedEpisode) return;
    // 1.0.1 Dal 4 · 2+ izlemede «hepsini kaldır» ayrıca onaylanır (1x'te soru yok).
    if (!(await tumunuKaldirOnayi(t, selectedEpisode.playCount ?? 1)) || !guncel()) return false;
    setLocalLoadingOption('remove');
    try {
      await unwatchEpisode(traktIdNum, selectedEpisode.season, selectedEpisode.episode);
      if (!guncel()) return false;
      setSnackbarData({ showId: traktIdNum, season: selectedEpisode.season, episode: selectedEpisode.episode });
      return guncel();
    } catch (e) {
      if (!guncel()) return false;
      console.error(e);
      notify(t('common:error'), t(akisYazimHataAnahtari(e) ?? 'common:actionFailedMessage'));
      return false;
    } finally {
      if (guncel()) setLocalLoadingOption(null);
    }
  }, [isGuest, traktIdNum, unwatchEpisode, t]);

  /** 1.0.1 Dal 4 · yalnız son izlemeyi geri al (3x → 2x). */
  const handleUnwatchLastPlay = useCallback(async (selectedEpisode: {season: number, episode: number} | null) => {
    const guncel = oturumKorumasiniAl();
    if (isGuest) {
      notify(t('common:error'), t('common:guestRestrictedMessage', 'Bu işlemi gerçekleştirmek için giriş yapmalısınız.'));
      return false;
    }
    if (!selectedEpisode) return false;
    setLocalLoadingOption('last');
    try {
      await unwatchLastEpisodePlay(traktIdNum, selectedEpisode.season, selectedEpisode.episode);
      return guncel();
    } catch (e) {
      if (!guncel()) return false;
      console.error(e);
      notify(t('common:error'), t(akisYazimHataAnahtari(e) ?? 'media:unwatchLastPlayError'));
      return false;
    } finally {
      if (guncel()) setLocalLoadingOption(null);
    }
  }, [isGuest, traktIdNum, unwatchLastEpisodePlay, t]);

  const handleRewatchEpisode = useCallback(async (selectedEpisode: {season: number, episode: number} | null) => {
    const guncel = oturumKorumasiniAl();
    if (isGuest) {
      notify(t('common:error'), t('common:guestRestrictedMessage', 'Bu işlemi gerçekleştirmek için giriş yapmalısınız.'));
      return;
    }
    if (!selectedEpisode) return;
    setLocalLoadingOption('rewatch');
    try {
      await rewatchEpisode(traktIdNum, selectedEpisode.season, selectedEpisode.episode);
      return guncel();
    } catch (e) {
      if (!guncel()) return false;
      console.error(e);
      notify(t('common:error'), t(akisYazimHataAnahtari(e) ?? 'common:actionFailedMessage'));
      return false;
    } finally {
      if (guncel()) setLocalLoadingOption(null);
    }
  }, [isGuest, traktIdNum, rewatchEpisode, t]);

  const handleUndoUnwatch = useCallback(async () => {
    const guncel = oturumKorumasiniAl();
    if (!snackbarData) return;
    try {
      await rewatchEpisode(snackbarData.showId, snackbarData.season, snackbarData.episode);
      setSnackbarData(null);
      return guncel();
    } catch (e) {
      if (!guncel()) return false;
      console.error(e);
      notify(t('common:error'), t(akisYazimHataAnahtari(e) ?? 'common:actionFailedMessage'));
      return false;
    }
  }, [snackbarData, rewatchEpisode, t]);

  return {
    userRating,
    localLoadingOption,
    handleRate,
    handleRemoveRating,
    handleRateEpisode,
    handleRemoveEpisodeRating,
    handleUnwatchEpisode,
    handleUnwatchLastPlay,
    handleRewatchEpisode,
    handleUndoUnwatch,
  };
}
