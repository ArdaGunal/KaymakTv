import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { NativeScrollEvent, NativeSyntheticEvent } from 'react-native';
import { useAuth } from '../../../context/AuthContext';
import { onOturumKusagiDegisti, oturumKusagi } from '../../../services/auth/sessionEpoch';
import { akisSayfasiniOku, type AkisKaynagi, type AkisDevami } from '../services/akisOku';
import { akisAgdanMi, akisIstegi, akisIsteginiBirak, akisListesiniOku, BOS_AKIS_LISTESI, useFeedStore, type AkisListeAnahtari } from '../store/feedStore';
import { akisiDisktenOku, akisiDiskeYaz } from '../store/feedDiskCache';
import { getMySupabaseUserId } from '../services/userBlocks';
import { useMyUserId } from './useMyUserId';
import { useFeedDelete } from './useFeedDelete';
import { useFeedRealtime } from './useFeedRealtime';
import { useOneGelince } from './useOneGelince';
import { ikiBolumBirlestir } from '../utils/ikiBolumBirlestir';
import { akisBakisEkrani, akisBakisEkraniniOku, akisBakisiIste, akisUstteBildir } from '../services/akisBakis';

// `ekranAcik`: Akış ekranı odakta mı (AKIS-BALON: sessiz bakış yalnız açık ekranda; kapalıyken işaret birikir).
export function useAkisSayfasi(kaynak: AkisKaynagi | null, yenilemeIzni = true, ekranAcik = true) {
  const { accessToken, isGuest, isLoading } = useAuth();
  const epoch = useSyncExternalStore(onOturumKusagiDegisti, oturumKusagi);
  const [istekSahibi] = useState(() => Symbol());
  const etkinListe = useRef<AkisListeAnahtari | null>(null);
  const yenilemeIzinli = useRef(yenilemeIzni);
  yenilemeIzinli.current = yenilemeIzni;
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
    if (liste.yenilemeGerekli ? yenilemeIzinli.current : liste.kaynak !== 'ag') void yenile();
    return () => {
      etkinListe.current = null;
      akisIsteginiBirak(anahtar, istekSahibi);
    };
  }, [etkin, yenile, anahtar, sekme, degisiklik, istekSahibi]);

  useEffect(() => {
    if (!anahtar || !yenilemeIzni) return;
    const guncel = akisListesiniOku(anahtar);
    if (guncel.yenilemeGerekli && guncel.kaynak === 'yok' && !guncel.istek && !guncel.hata) void yenile();
  }, [anahtar, durum, yenile, yenilemeIzni]);

  const loadMore = useCallback(async () => {
    if (yenilemeIzni && etkin && anahtar && etkinListe.current === anahtar && epoch === oturumKusagi()) {
      await akisIstegi(anahtar, oku, true, undefined, istekSahibi);
    }
  }, [etkin, anahtar, epoch, oku, istekSahibi, yenilemeIzni]);

  const onScroll = useCallback(({ nativeEvent }: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (!anahtar || akisListesiniOku(anahtar).hata) return;
    const { contentSize, contentOffset, layoutMeasurement } = nativeEvent;
    if (layoutMeasurement.height > 0 && contentSize.height > 0 &&
      contentSize.height - contentOffset.y - layoutMeasurement.height <= layoutMeasurement.height / 2) {
      void loadMore();
    }
  }, [anahtar, loadMore]);

  useFeedRealtime(!!sekme && !isLoading && (isGuest || !!accessToken && !!sahip), isGuest, epoch, accessToken, sahip);
  // AKIS-BALON: öne geliş ve ağın dönmesi, liste ağdan geldiyse yalnız «bir bak» işareti bırakır; değilse bugünkü yenileme.
  useOneGelince(() => {
    if (akisAgdanMi(sekme)) akisBakisiIste(sekme);
    else void yenile();
  }, etkin && yenilemeIzni);

  const bakisSekmesi = etkin && sekme && ekranAcik && yenilemeIzni ? sekme : null;
  useEffect(() => {
    if (!bakisSekmesi) return;
    akisBakisEkrani({ sekme: bakisSekmesi, misafir: isGuest, sahip: isGuest ? null : sahip });
    return () => {
      if (akisBakisEkraniniOku()?.sekme === bakisSekmesi) akisBakisEkrani(null);
    };
  }, [bakisSekmesi, isGuest, sahip]);
  // «En üstte mi» sekme başına servis tutar (iki liste hep bağlı, kaydırma yerleri ayrı).
  const onUstteDegisti = useCallback((ustte: boolean) => {
    if (sekme) akisUstteBildir(sekme, ustte);
  }, [sekme]);

  // AKIS-IKI-BOLUM: art arda iki bölüm yalnız gösterimde tek kart; depo, disk ve imleç ham kalır.
  const gosterilen = useMemo(() => ikiBolumBirlestir(durum.kartlar), [durum.kartlar]);

  return {
    data: etkin ? gosterilen : [], kilitli, deleteActivity, onScroll, onUstteDegisti,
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
