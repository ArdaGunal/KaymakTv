import { nativeColor } from '../../constants/mobilePalette';
import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Rss, WifiOff } from '../icons';
import AkisKartSatiri from '../../features/feed/components/AkisKartSatiri';
import FeedSkeleton from '../../features/feed/components/FeedSkeleton';
import { FeedListFooter, FeedRetryBanner } from '../../features/feed/components/FeedListStates';
import type { useUserActivity } from '../../features/feed/hooks/useUserActivity';
import { SECTION_PADDING_H } from './profileMetrics';

export default function ProfileActivityTab({ liste }: { liste: ReturnType<typeof useUserActivity> }) {
  const { t } = useTranslation(['media', 'common']);
  const { data, isLoading, hasError, refresh, deleteActivity, isLoadingMore, loadMoreFailed, hasMore, retryLoadMore } = liste;

  if (isLoading) {
    return (
      <View style={styles.container}>
        <FeedSkeleton />
      </View>
    );
  }

  if (hasError && data.length === 0) {
    return (
      <View style={styles.emptyState}>
        <WifiOff size={36} color={nativeColor('border', "#334155")} />
        <Text style={styles.emptyTitle}>{t('profileActivityErrorTitle', 'Aktiviteler Yüklenemedi')}</Text>
        <Text style={styles.emptyText}>
          {t('profileActivityErrorText', 'Bağlantını kontrol edip tekrar dene.')}
        </Text>
        <TouchableOpacity style={styles.retryButton} onPress={refresh} activeOpacity={0.8}>
          <Text style={styles.retryButtonText}>{t('common:retry')}</Text>
        </TouchableOpacity>
      </View>
    );
  }

  if (data.length === 0) {
    return (
      <View style={styles.emptyState}>
        <Rss size={36} color={nativeColor('border', "#334155")} />
        <Text style={styles.emptyTitle}>{t('profileActivityEmptyTitle', 'Henüz aktivite yok')}</Text>
        <Text style={styles.emptyText}>
          {t('profileActivityEmptyText', 'Dizi/film izledikçe veya puanladıkça burada görünecek.')}
        </Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <View style={styles.headerRow}>
        <Text style={styles.headerTitle}>{t('profileActivityTab')}</Text>
      </View>

      {hasError && <FeedRetryBanner profil onRetry={refresh} />}
      {data.map((item) => <AkisKartSatiri key={item.id} kart={item} onDelete={deleteActivity} />)}
      <FeedListFooter isLoadingMore={isLoadingMore} loadMoreFailed={loadMoreFailed}
        hasMore={hasMore} hasData={data.length > 0} onRetryLoadMore={retryLoadMore} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    paddingHorizontal: SECTION_PADDING_H,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  headerTitle: {
    color: nativeColor('text', '#f1f5f9'),
    fontSize: 14,
    fontWeight: '700',
  },
  emptyState: {
    alignItems: 'center',
    paddingTop: 40,
    paddingHorizontal: 40,
    gap: 8,
  },
  emptyTitle: {
    color: nativeColor('text', '#e2e8f0'),
    fontSize: 15,
    fontWeight: '700',
    marginTop: 6,
  },
  emptyText: {
    color: nativeColor('mutedDeep', '#64748b'),
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 18,
  },
  // Akış ekranındaki (feed.tsx) hata durumu retry butonuyla AYNI görsel dil.
  retryButton: {
    marginTop: 8,
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 100,
    backgroundColor: nativeColor('surface', '#172033'),
    borderWidth: 1,
    borderColor: nativeColor('border', '#22304A'),
  },
  retryButtonText: {
    color: nativeColor('steel', '#38bdf8'),
    fontSize: 13,
    fontWeight: '700',
  },
});
