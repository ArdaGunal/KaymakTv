import { oturumKorumasiniAl } from '../services/auth/sessionEpoch';
import { useCallback, useState } from 'react';
import { tumunuKaldirOnayi } from '../utils/izlemeGeriAlma';
import { akisYazimHataAnahtari } from '../features/feed/services/akisYazimHatasi';
import { notify } from '../utils/confirmDialog';
import { useLibrarySelector, useLibraryActions } from '../context/LibraryContext';
import { useAuth } from '../context/AuthContext';
import { usePuanYaz } from './usePuanYaz';

type PuanlananBolum = { season: number; episode: number; traktId?: number };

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
  const userRatingsShows = useLibrarySelector((s) => s.userRatingsShows);
  // Aksiyon fonksiyonları store'a abone olmaz (bkz. useLibraryActions).
  const {
    unwatchEpisode,
    unwatchLastEpisodePlay,
    rewatchEpisode,
  } = useLibraryActions();
  const { isGuest } = useAuth();
  const puanYaz = usePuanYaz();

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
  const handleRate = useCallback((rating: number) => puanYaz({ tur: 'show', id: traktIdNum }, rating), [puanYaz, traktIdNum]);
  const handleRemoveRating = useCallback(() => puanYaz({ tur: 'show', id: traktIdNum }, null), [puanYaz, traktIdNum]);

  const bolumPuani = useCallback((b: PuanlananBolum, rating: number | null) =>
    puanYaz({ tur: 'episode', id: b.traktId ?? 0, diziId: traktIdNum, sezon: b.season, bolum: b.episode }, rating), [puanYaz, traktIdNum]);
  const handleRateEpisode = useCallback((bolum: PuanlananBolum, rating: number) => bolumPuani(bolum, rating), [bolumPuani]);
  const handleRemoveEpisodeRating = useCallback((bolum: PuanlananBolum) => bolumPuani(bolum, null), [bolumPuani]);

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
