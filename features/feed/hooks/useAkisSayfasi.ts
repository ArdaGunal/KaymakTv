import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { NativeScrollEvent, NativeSyntheticEvent } from 'react-native';
import { useAuth } from '../../../context/AuthContext';
import { onOturumKusagiDegisti, oturumKusagi } from '../../../services/auth/sessionEpoch';
import { akisSayfasiniOku, type AkisKaynagi, type AkisDevami } from '../services/akisOku';
import { agdanGelenAkisaBildir, akisIstegi, akisIsteginiBirak, akisListesiniOku, BOS_AKIS_LISTESI, useFeedStore, type AkisListeAnahtari } from '../store/feedStore';
import { akisiDisktenOku, akisiDiskeYaz } from '../store/feedDiskCache';
import { getMySupabaseUserId } from '../services/userBlocks';
import { useMyUserId } from './useMyUserId';
import { useFeedDelete } from './useFeedDelete';
import { useFeedRealtime } from './useFeedRealtime';
import { useOneGelince } from './useOneGelince';

export function useAkisSayfasi(kaynak: AkisKaynagi | null) {
  const { accessToken, isGuest, isLoading } = useAuth();
  const epoch = useSyncExternalStore(onOturumKusagiDegisti, oturumKusagi);
  const [istekSahibi] = useState(() => Symbol());
  const etkinListe = useRef<AkisListeAnahtari | null>(null);
  const sahip = useMyUserId();
  const sekme = typeof kaynak === 'string' ? kaynak : null;
  const yazar = typeof kaynak === 'object' ? kaynak?.yazar : undefined;
  const anahtar: AkisListeAnahtari | null = sekme ?? (yazar ? `profil:${yazar}` : null);
  const kilitli = isGuest && sekme === 'takip';
  const etkin = anahtar !== null && !isLoading && (!!accessToken || isGuest) && !kilitli;
  const durum = useFeedStore((s) => (anahtar && s.listeler[anahtar]) || BOS_AKIS_LISTESI);
  const degisiklik = useFeedStore((s) => s.degisiklik);
  const bildirim = useFeedStore((s) => s.bildirim);
  const deleteActivity = useFeedDelete();

  const oku = useCallback(
    (devam?: AkisDevami) => akisSayfasiniOku(sekme ?? { yazar: yazar! }, isGuest, devam),
    [sekme, yazar, isGuest],
  );

  const yenile = useCallback(async () => {
    if (!etkin || !anahtar || etkinListe.current !== anahtar || epoch !== oturumKusagi()) return;
    const disk = sekme && !isGuest ? async () => {
      const id = await getMySupabaseUserId().catch(() => null);
      return id && epoch === oturumKusagi() ? akisiDisktenOku(sekme, id) : null;
    } : undefined;
    await akisIstegi(anahtar, oku, false, disk, istekSahibi);
  }, [etkin, anahtar, sekme, oku, isGuest, epoch, istekSahibi]);

  useEffect(() => {
    if (etkin && sekme && !isGuest && sahip && durum.ilkSayfa && epoch === oturumKusagi()) {
      void akisiDiskeYaz(sekme, sahip, durum.ilkSayfa, epoch);
    }
  }, [etkin, sekme, isGuest, sahip, durum.ilkSayfa, epoch]);

  useLayoutEffect(() => {
    if (!etkin || !anahtar) return;
    etkinListe.current = anahtar;
    const liste = akisListesiniOku(anahtar);
    if (liste.kaynak !== 'ag' || liste.yenilemeGerekli) void yenile();
    return () => {
      etkinListe.current = null;
      akisIsteginiBirak(anahtar, istekSahibi);
    };
  }, [etkin, yenile, anahtar, sekme, degisiklik, istekSahibi]);

  useEffect(() => {
    if (durum.yenilemeGerekli && durum.kaynak === 'yok' && !durum.istek && !durum.hata) void yenile();
  }, [durum.yenilemeGerekli, durum.kaynak, durum.istek, durum.hata, yenile]);

  const loadMore = useCallback(async () => {
    if (etkin && anahtar && etkinListe.current === anahtar && epoch === oturumKusagi()) {
      await akisIstegi(anahtar, oku, true, undefined, istekSahibi);
    }
  }, [etkin, anahtar, epoch, oku, istekSahibi]);

  const onScroll = useCallback(({ nativeEvent }: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (!anahtar || akisListesiniOku(anahtar).hata) return;
    const { contentSize, contentOffset, layoutMeasurement } = nativeEvent;
    if (layoutMeasurement.height > 0 && contentSize.height > 0 &&
      contentSize.height - contentOffset.y - layoutMeasurement.height <= layoutMeasurement.height / 2) {
      void loadMore();
    }
  }, [anahtar, loadMore]);

  useFeedRealtime(!!sekme && !isLoading && (isGuest || !!accessToken && !!sahip), isGuest, epoch, accessToken, sahip);
  useOneGelince(() => {
    if (!agdanGelenAkisaBildir(sekme)) void yenile();
  }, etkin);

  return {
    data: etkin ? durum.kartlar : [], kilitli, deleteActivity, onScroll,
    ayril: () => {
      etkinListe.current = null;
      if (anahtar) akisIsteginiBirak(anahtar, istekSahibi);
    },
    isLoading: isLoading || etkin && durum.kaynak === 'yok' && !durum.hata,
    isRefreshing: durum.istek === 'ilk',
    isLoadingMore: durum.istek === 'devam',
    hasMore: durum.devam !== null || durum.kaynak === 'disk' || !!durum.yenilemeGerekli,
    hasError: durum.hata === 'ilk',
    loadMoreFailed: durum.hata === 'devam',
    guncellemeVar: etkin && !!sekme && durum.kaynak === 'ag' && bildirim[sekme] > durum.gorulenBildirim,
    refresh: yenile,
    loadMore: durum.hata ? undefined : loadMore,
    retryLoadMore: loadMore,
  };
}
