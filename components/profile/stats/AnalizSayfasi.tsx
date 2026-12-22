import { nativeColor } from '../../../constants/mobilePalette';
import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useProfileStatistics, type StatsTab } from '../../../hooks/useProfileStatistics';
import StatsSummaryRow from './StatsSummaryRow';
import GenreDonutChart from './GenreDonutChart';
import MonthlyFrequencyChart from './MonthlyFrequencyChart';
import RatingDistributionChart from './RatingDistributionChart';
import CompletionProgressBar from './CompletionProgressBar';

interface AnalizSayfasiProps {
  sekme: StatsTab;
  etkin: boolean;
  altBosluk: number;
}

/** Detaylı Analiz'in tek sayfası (Diziler ya da Filmler); kaydırma yerini ve seçimlerini kendisi tutar. */
function AnalizSayfasi({ sekme, etkin, altBosluk }: AnalizSayfasiProps) {
  const { t } = useTranslation('media');
  const { summary, completion, genres, monthly, monthlyStatus, ratings, hasStats, hasContent } =
    useProfileStatistics(sekme);

  return (
    <ScrollView
      style={styles.scroll}
      contentContainerStyle={[styles.content, { paddingBottom: altBosluk }]}
      showsVerticalScrollIndicator={false}
      importantForAccessibility={etkin ? 'auto' : 'no-hide-descendants'}
      accessibilityElementsHidden={!etkin}
    >
      {hasStats && <StatsSummaryRow summary={summary} activeTab={sekme} />}

      {hasContent ? (
        <>
          <GenreDonutChart data={genres} />
          <MonthlyFrequencyChart data={monthly} activeTab={sekme} status={monthlyStatus} />
          <RatingDistributionChart ratings={ratings} />
          <CompletionProgressBar completion={completion} activeTab={sekme} />
        </>
      ) : (
        <View style={styles.emptyState}>
          <Text style={styles.emptyTitle}>
            {t('statsEmptyTitle', 'Henüz analiz edilecek veri yok')}
          </Text>
          <Text style={styles.emptyText}>
            {t('statsEmptyText', 'Dizi ve film izledikçe burada kişisel istatistiklerin oluşacak.')}
          </Text>
        </View>
      )}
    </ScrollView>
  );
}

export default React.memo(AnalizSayfasi);

const styles = StyleSheet.create({
  scroll: {
    flex: 1,
  },
  content: {
    paddingTop: 12,
  },
  emptyState: {
    marginHorizontal: 16,
    marginTop: 8,
    padding: 24,
    borderRadius: 22,
    backgroundColor: 'rgba(255,255,255,0.04)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.07)',
    alignItems: 'center',
  },
  emptyTitle: {
    color: nativeColor('text', '#e2e8f0'),
    fontSize: 15,
    fontWeight: '700',
    marginBottom: 6,
    textAlign: 'center',
  },
  emptyText: {
    color: nativeColor('muted', '#94a3b8'),
    fontSize: 12.5,
    lineHeight: 18,
    textAlign: 'center',
  },
});
