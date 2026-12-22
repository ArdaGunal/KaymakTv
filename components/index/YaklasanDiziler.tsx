import React, { memo, useEffect, useMemo, useState } from 'react';
import { InteractionManager, View } from 'react-native';
import { EdgeInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useLibrarySelector } from '../../context/LibraryContext';
import { useDashboardData } from '../../hooks/useDashboardData';
import { groupByDateGroup } from '../../utils/groupByDateGroup';
import SyncErrorState from '../SyncErrorState';
import BosKutuphane from '../library/BosKutuphane';
import UpcomingSectionList from './UpcomingSectionList';

// Diziler › Yaklaşanlar sayfası (v1.0.4 UI, 2026-12-22). İzleme Listesi'nin
// yanında HEP bağlı durur (kaydırarak geçiş), ama takvim hesabı ağırdır:
// arka planda gelen her senkron parçasında yeniden koşmasın diye yalnız
//   • sayfa seçiliyken ya da parmak kaydırırken (`etkin`), ve
//   • bir kez, kütüphane yüklendikten sonra ekran boştayken (ilk kaydırmada
//     boş sayfa görünmesin)
// yapılır. Arada `useDashboardData` son sonucu verir; kaydırma başlar başlamaz
// tazelenir.

interface YaklasanDizilerProps {
  etkin: boolean;
  kutuphaneYukleniyor: boolean;
  aktarimSuruyor: boolean;
  refreshing: boolean;
  onRefresh: () => void;
  insets: EdgeInsets;
}

function YaklasanDiziler({
  etkin, kutuphaneYukleniyor, aktarimSuruyor, refreshing, onRefresh, insets,
}: YaklasanDizilerProps) {
  const { i18n } = useTranslation('media');
  const [onHazirlik, setOnHazirlik] = useState<'bekliyor' | 'simdi' | 'bitti'>('bekliyor');
  useEffect(() => {
    if (onHazirlik === 'simdi') setOnHazirlik('bitti');
    if (onHazirlik !== 'bekliyor' || kutuphaneYukleniyor) return;
    const is = InteractionManager.runAfterInteractions(() => setOnHazirlik('simdi'));
    return () => is.cancel();
  }, [onHazirlik, kutuphaneYukleniyor]);
  const hesapla = etkin || onHazirlik === 'simdi';

  const { calendarShows, calendarSeasonsMap, watchedShows, watchlistShows, showProgressMap, hiddenShowIds, hasSyncError } = useLibrarySelector((s) => ({
    calendarShows: s.calendarShows,
    calendarSeasonsMap: s.calendarSeasonsMap,
    watchedShows: s.watchedShows,
    watchlistShows: s.watchlistShows,
    showProgressMap: s.showProgressMap,
    hiddenShowIds: s.hiddenShowIds,
    hasSyncError: s.hasSyncError,
  }));
  const { upcomingShows } = useDashboardData(
    watchedShows,
    watchlistShows,
    calendarShows,
    showProgressMap,
    calendarSeasonsMap,
    i18n.language,
    hiddenShowIds,
    hesapla
  );
  const gruplar = useMemo(() => groupByDateGroup(upcomingShows), [upcomingShows]);

  // "Boş" ile "senkron başarısız oldu" ayrımı — bkz. SyncErrorState.tsx.
  if (gruplar.length === 0 && hasSyncError && !aktarimSuruyor) {
    return <SyncErrorState onRetry={onRefresh} />;
  }
  return (
    <UpcomingSectionList
      sections={gruplar}
      refreshing={refreshing}
      onRefresh={onRefresh}
      insets={insets}
      // Yüklenirken «takip etmiyorsun» denmez.
      bos={kutuphaneYukleniyor ? <View /> : <BosKutuphane tur="dizi" sekme="yaklasan" />}
    />
  );
}

export default memo(YaklasanDiziler);
