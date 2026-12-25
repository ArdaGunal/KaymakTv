import { useEffect, useMemo, useState } from 'react';
import { getTrendingShows, getTrendingMovies, searchTrakt } from '../services/traktApi';
import { useAuth } from '../context/AuthContext';
import { useTranslation } from 'react-i18next';
import type { SearchTabType } from '../components/SearchTabs';
import { aramaAcikMi } from '../utils/arama';
import { OKUMA_SURESI, sureyleSinirla } from '../utils/okumaSuresi';

const PAGE_SIZE = 7;
const turler = ['show', 'movie'] as const;
const trendGetir = { show: getTrendingShows, movie: getTrendingMovies };
const listeYuvasi = () => ({
  veri: [] as any[], loading: true, hata: false, istek: undefined as object | undefined,
});
const trendYuvasi = () => ({
  ...listeYuvasi(), dil: undefined as string | undefined, istekDili: undefined as string | undefined,
  sayfa: 1, devam: undefined as object | undefined, devamDustu: false,
});

export function useExplore() {
  const { t, i18n } = useTranslation(['media', 'common']);
  const { accessToken, isGuest } = useAuth();
  const [searchQuery, setSearchQuery] = useState('');
  const [activeTab, setActiveTab] = useState<SearchTabType>('show');
  const [, yayinla] = useState(0);
  const guncelle = () => yayinla((n) => n + 1);
  const dil = i18n.language;
  const yetkili = !!accessToken || isGuest;
  const isSearching = aramaAcikMi(searchQuery);

  const trend = useMemo(() => ({
    aktif: true, show: trendYuvasi(), movie: trendYuvasi(),
  // Oturum yenilenince belirteç değişir, trend listesi hesaba bağlı değildir: elde kalır.
  }), [yetkili, isGuest]);
  const arama = useMemo(() => ({
    aktif: true, show: listeYuvasi(), movie: listeYuvasi(),
  }), [trend, searchQuery]);
  const yenileme = useMemo(() => ({ istek: undefined as object | undefined }), [arama, dil]);

  useEffect(() => {
    trend.aktif = true;
    return () => {
      trend.aktif = false;
      for (const tur of turler) {
        trend[tur].istek = undefined;
        trend[tur].devam = undefined;
      }
    };
  }, [trend]);
  useEffect(() => {
    arama.aktif = true;
    return () => {
      arama.aktif = false;
      for (const tur of turler) arama[tur].istek = undefined;
    };
  }, [arama]);

  // Dizi ve film ayrı yüklenir, ayrı hata taşır; biri öbürünü bekletmez. Düşen yenileme eldeki listeyi silmez.
  const fetchTrending = async (tur: SearchTabType, force = false) => {
    const liste = trend[tur];
    if (!yetkili || !trend.aktif || (!force && liste.istek && liste.istekDili === dil)) return;
    const istek = {};
    const gecerli = () => trend.aktif && liste.istek === istek;
    liste.istek = istek;
    liste.istekDili = dil;
    liste.devam = undefined;
    liste.loading = true;
    liste.hata = false;
    liste.devamDustu = false;
    guncelle();
    try {
      const veri = await trendGetir[tur](1, PAGE_SIZE, force);
      if (!gecerli()) return;
      if (!Array.isArray(veri)) throw new Error('Trend listesi okunamadı.');
      liste.veri = veri;
      liste.dil = dil;
      liste.sayfa = 1;
    } catch {
      if (gecerli()) liste.hata = true;
    } finally {
      if (gecerli()) {
        liste.istek = undefined;
        liste.loading = false;
        guncelle();
      }
    }
  };

  const fetchSearch = async (tur: SearchTabType) => {
    if (!yetkili || !arama.aktif) return;
    const liste = arama[tur];
    const istek = {};
    const gecerli = () => arama.aktif && liste.istek === istek;
    liste.istek = istek;
    liste.loading = true;
    liste.hata = false;
    guncelle();
    try {
      const veri = await sureyleSinirla(searchTrakt(searchQuery, tur), OKUMA_SURESI.trend);
      if (!Array.isArray(veri)) throw new Error('Arama listesi okunamadı.');
      if (gecerli()) liste.veri = veri;
    } catch {
      if (gecerli()) liste.hata = true;
    } finally {
      if (gecerli()) {
        liste.istek = undefined;
        liste.loading = false;
        guncelle();
      }
    }
  };

  useEffect(() => {
    for (const tur of turler) {
      const liste = trend[tur];
      if (isSearching) void fetchSearch(tur);
      else if (liste.dil !== dil) {
        const force = liste.dil !== undefined || (!!liste.istek && liste.istekDili !== dil);
        void fetchTrending(tur, force);
      }
    }
  }, [arama, dil]);

  const tekrarDene = (tur: SearchTabType) => isSearching ? fetchSearch(tur) : fetchTrending(tur, true);
  const onRefresh = async () => {
    if (!yetkili || !arama.aktif) return;
    const istek = {};
    yenileme.istek = istek;
    guncelle();
    await Promise.all(turler.map(tekrarDene));
    if (arama.aktif && yenileme.istek === istek) {
      yenileme.istek = undefined;
      guncelle();
    }
  };

  // 🔴 Sonsuz istek kapısı (2026-08-22): FlatList `onEndReached`'i her yerleşim turunda yeniden
  // çağırabilir. Düşen sayfa bu yüzden kendiliğinden denenmez; yalnız «Tekrar Dene» ya da taze liste.
  const doFetchMore = async (elle = false) => {
    const liste = trend[activeTab];
    if (!yetkili || !trend.aktif || isSearching || liste.loading || liste.dil === undefined || liste.devam ||
        (!elle && liste.devamDustu)) return;
    const istek = {};
    const gecerli = () => trend.aktif && liste.devam === istek;
    liste.devam = istek;
    guncelle();
    try {
      const sonraki = liste.sayfa + 1;
      const veri = await trendGetir[activeTab](sonraki, PAGE_SIZE);
      if (!gecerli()) return;
      if (!Array.isArray(veri)) throw new Error('Trend sayfası okunamadı.');
      liste.devamDustu = false;
      if (veri.length) {
        liste.veri = [...liste.veri, ...veri];
        liste.sayfa = sonraki;
      }
    } catch {
      if (gecerli()) liste.devamDustu = true;
    } finally {
      if (gecerli()) {
        liste.devam = undefined;
        guncelle();
      }
    }
  };

  const gorunen = isSearching ? arama : trend;
  const durum = (tur: SearchTabType) => ({
    loading: yetkili && gorunen[tur].loading,
    error: gorunen[tur].hata ? t(isSearching ? 'searchError' : 'trendLoadError') : null,
  });
  const sekmeler = { show: durum('show'), movie: durum('movie') };

  return {
    trendingShows: trend.show.veri, trendingMovies: trend.movie.veri,
    searchShows: arama.show.veri, searchMovies: arama.movie.veri,
    ...sekmeler[activeTab], sekmeler,
    loadingMore: !isSearching && !!trend[activeTab].devam,
    refreshing: !!yenileme.istek,
    loadMoreFailed: !isSearching && trend[activeTab].devamDustu,
    currentData: gorunen[activeTab].veri,
    searchQuery, activeTab, isSearching, setSearchQuery, setActiveTab, onRefresh, tekrarDene,
    fetchMore: () => void doFetchMore(), retryLoadMore: () => void doFetchMore(true),
  };
}
