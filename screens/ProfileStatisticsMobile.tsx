import { nativeColor } from '../constants/mobilePalette';
import React, { useCallback, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, StatusBar } from 'react-native';
import { useAppBack } from '../hooks/useAppBack';
import { ChevronLeft } from '../components/icons';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { StatsTab } from '../hooks/useProfileStatistics';
import KaydirmaliSekmeler from '../components/KaydirmaliSekmeler';
import AnalizSekmeleri, { useAnalizSekmeleri } from '../components/profile/stats/AnalizSekmeleri';
import AnalizSayfasi from '../components/profile/stats/AnalizSayfasi';

export default function ProfileStatisticsScreen() {
  const handleBack = useAppBack();
  const insets = useSafeAreaInsets();
  const { t } = useTranslation('media');
  const sekmeler = useAnalizSekmeleri();
  const [activeTab, setActiveTab] = useState<StatsTab>('shows');
  // Filmler sayfası ilk istendiğinde (dokunma ya da kaydırmaya başlama) kurulur
  // ve sonra bağlı kalır: her sayfa aylık veriyi ayrı ister, bakılmayacaksa istenmesin.
  const [filmlerIstendi, setFilmlerIstendi] = useState(false);
  const kaydirma = useCallback((suruyor: boolean) => { if (suruyor) setFilmlerIstendi(true); }, []);
  const sec = useCallback((sekme: StatsTab) => {
    if (sekme === 'movies') setFilmlerIstendi(true);
    setActiveTab(sekme);
  }, []);

  return (
    <View style={[styles.safeArea, { paddingTop: insets.top }]}>
      <StatusBar barStyle="light-content" />

      <View style={styles.header}>
        <TouchableOpacity style={styles.backButton} onPress={handleBack} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
          <ChevronLeft size={26} color={nativeColor('text', "#ffffff")} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>{t('detailedAnalysis', 'Detaylı Analiz')}</Text>
        <View style={{ width: 26 }} />
      </View>

      <KaydirmaliSekmeler<StatsTab>
        secenekler={sekmeler}
        secili={activeTab}
        onSec={sec}
        onKaydirma={kaydirma}
        secici={(ilerleme) => <AnalizSekmeleri secili={activeTab} onSec={sec} ilerleme={ilerleme} />}
        renderSayfa={(sekme) => (
          sekme === 'shows' || filmlerIstendi
            ? <AnalizSayfasi sekme={sekme} etkin={sekme === activeTab} altBosluk={insets.bottom + 40} />
            : <View />
        )}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: nativeColor('background', '#0B1120'),
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  backButton: {
    padding: 4,
    marginLeft: -4,
  },
  headerTitle: {
    color: nativeColor('text', '#ffffff'),
    fontSize: 18,
    fontWeight: '700',
  },
});
