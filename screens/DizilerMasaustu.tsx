import React, { useCallback, useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import LoginPaywall from '../components/LoginPaywall';
import SekmeBasligi from '../components/SekmeBasligi';
import SyncErrorState from '../components/SyncErrorState';
import BosKutuphane from '../components/library/BosKutuphane';
import KartKaymasiWeb from '../components/tracking/KartKaymasiWeb';
import AfisGrubu from '../components/masaustu/AfisGrubu';
import DiziAfisi from '../components/masaustu/DiziAfisi';
import MasaustuIskelet from '../components/masaustu/MasaustuIskelet';
import MasaustuSayfa from '../components/masaustu/MasaustuSayfa';
import YaklasanListesi from '../components/masaustu/YaklasanListesi';
import { MOBILE_PALETTE } from '../constants/mobilePalette';
import { useAuth } from '../context/AuthContext';
import { useLibraryActions, useLibrarySelector } from '../context/LibraryContext';
import { useAktarimGorunumu } from '../hooks/useAktarimGorunumu';
import { useDashboardData } from '../hooks/useDashboardData';
import { useKaymakYetenekleri } from '../hooks/useKaymakYetenekleri';
import { useKutuphaneHazir } from '../hooks/useKutuphaneHazir';
import { useTrackingShows } from '../hooks/useTrackingShows';
import { useUpcomingTab } from '../hooks/useUpcomingTab';
import type { TrackingCard } from '../store/tracking/trackingLogic';
import type { TrackingCategoryKey } from '../store/tracking/useTrackingStore';
import { gorunenBaslik } from '../utils/gorunenBaslik';
import { groupByDateGroup } from '../utils/groupByDateGroup';

/** İzlenenler yatay kartla iki sıra, ara verilenler tek kayan sıra; başlanmayanlar afişle. */
const GRUPLAR: { ad: TrackingCategoryKey; yatay?: boolean; satir?: number }[] = [
  { ad: 'upNext', yatay: true, satir: 2 }, { ad: 'paused', yatay: true }, { ad: 'notStarted' },
];

/** Diziler · masaüstü web (≥1024). Veri ve kurallar telefonla aynı kancalardan; yalnız yerleşim farklı. */
export default function DizilerMasaustu() {
  const { t, i18n } = useTranslation(['media', 'common', 'navigation']);
  const { activeTab, renderedTab, handleTabChange } = useUpcomingTab();
  const { isGuest } = useAuth();
  const { kutuphane } = useKaymakYetenekleri();
  const aktarim = useAktarimGorunumu();
  const kutuphaneHazir = useKutuphaneHazir();
  const { categories, tasinan, isLoading, isEmpty, dropShow } = useTrackingShows();
  const { refreshLibrary } = useLibraryActions();
  const s = useLibrarySelector((x) => ({
    watchedShows: x.watchedShows,
    watchlistShows: x.watchlistShows,
    calendarShows: x.calendarShows,
    showProgressMap: x.showProgressMap,
    calendarSeasonsMap: x.calendarSeasonsMap,
    hiddenShowIds: x.hiddenShowIds,
    hasSyncError: x.hasSyncError,
  }));

  const yaklasan = renderedTab === 'yaklasan';
  const { upcomingShows } = useDashboardData(
    s.watchedShows, s.watchlistShows, s.calendarShows, s.showProgressMap, s.calendarSeasonsMap,
    i18n.language, s.hiddenShowIds, yaklasan
  );
  const gruplar = useMemo(() => groupByDateGroup(upcomingShows), [upcomingShows]);

  // Takip kartı adı büyük harfle ve yılsız taşır; afişte ikisi de kütüphane kaydından okunur.
  const yapimlar = useMemo(() => {
    const m = new Map<number, { ad: string; yil?: number }>();
    for (const o of [...(s.watchedShows || []), ...(s.watchlistShows || [])]) {
      const id = o?.show?.ids?.trakt;
      if (id && !m.has(id)) m.set(id, { ad: gorunenBaslik(o.show, i18n.language), yil: o.show.year });
    }
    return m;
  }, [s.watchedShows, s.watchlistShows, i18n.language]);

  const ciz = useCallback((grup: TrackingCategoryKey) => function DiziCiz(kart: TrackingCard) {
    const y = yapimlar.get(kart.id);
    return <DiziAfisi data={kart} grup={grup} ad={y?.ad || kart.showName} yil={y?.yil} onToggleDropped={dropShow} />;
  }, [yapimlar, dropShow]);

  if (isGuest || !kutuphane) {
    return (
      <View style={styles.zemin}>
        <SekmeBasligi ad={t('navigation:shows')} />
        {isGuest
          ? <LoginPaywall saydam message={t('loginToSeeShowsCalendar')} />
          : <LoginPaywall saydam title={t('common:connectTraktTitle')} message={t('common:connectTraktDesc')} buttonLabel={t('common:connectTraktButton')} />}
      </View>
    );
  }

  const listeBos = yaklasan ? gruplar.length === 0 : isEmpty;
  // Önbellek boşken sunucu turu beklenir: dolu hesaba «takip etmiyorsun» denmez (telefonla aynı).
  const yukleniyor = listeBos && (isLoading || !kutuphaneHazir);
  const hata = listeBos && s.hasSyncError && !aktarim.aktarimSuruyor;

  return (
    <MasaustuSayfa
      baslik={t('navigation:shows')}
      sekmeler={[{ anahtar: 'izleme', ad: t('watchlistTab') }, { anahtar: 'yaklasan', ad: t('upcomingTab') }]}
      secili={activeTab}
      onSec={handleTabChange}
      bant
    >
      {yukleniyor ? <MasaustuIskelet yatay={!yaklasan} />
        : hata ? <SyncErrorState onRetry={refreshLibrary} />
          : listeBos ? <BosKutuphane tur="dizi" sekme={yaklasan ? 'yaklasan' : 'izleme'} />
            : yaklasan ? <YaklasanListesi tur="show" gruplar={gruplar} />
              : (
                <KartKaymasiWeb tasinan={tasinan}>
                  {GRUPLAR.map(({ ad, ...duzen }) => <AfisGrubu key={ad} anahtar={ad} baslik={t(ad)} liste={categories[ad]} ciz={ciz(ad)} {...duzen} />)}
                </KartKaymasiWeb>
              )}
    </MasaustuSayfa>
  );
}

const styles = StyleSheet.create({
  zemin: { flex: 1, backgroundColor: MOBILE_PALETTE.background },
});
