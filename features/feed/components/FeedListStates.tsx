import { nativeColor } from '../../../constants/mobilePalette';
import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ActivityIndicator, Platform, useWindowDimensions } from 'react-native';
import { useTranslation } from 'react-i18next';
import BosDurum from '../../../components/BosDurum';
import { Rss, Users, WifiOff } from '../../../components/icons';
import { useFollowStore } from '../../../store/followStore';
import type { AkisSekmesi } from '../services/akisOku';

/**
 * Akış listesinin boş/alt durumları — `feed.tsx` 400 satırı aşınca (C6) oradan
 * taşındı; davranış ve gerekçeler aynen.
 */

interface EmptyProps {
  kilitli?: boolean;
  sekme: AkisSekmesi;
  /** "Veri yok" ile "yüklenemedi" AYRI durumlar — hata yutulup «Akışın Boş»
   *  denirse kullanıcıya yanlış bilgi verilir. */
  showError: boolean;
  onRetry: () => void;
  /** «Kimseyi takip etmiyorsun» halindeki düğme Topluluk sekmesini açar. */
  onTopluluk: () => void;
}

type TakipBilgisi = 'yok' | 'var' | 'okunuyor' | 'bilinmiyor';

export function FeedListEmpty({ kilitli, sekme, showError, onRetry, onTopluluk }: EmptyProps) {
  const { t } = useTranslation('feed');
  // Akışın boş olması kimseyi takip etmemek demek DEĞİL: bu yalnız takip listesi okunduysa söylenir.
  // Gönderilip onaylanmamış istek takip sayılmaz.
  const takip = useFollowStore((s): TakipBilgisi => {
    if (Object.values(s.connectionStates).includes('following')) return 'var';
    return s.isFetched ? 'yok' : s.isLoading ? 'okunuyor' : 'bilinmiyor';
  });
  const { width } = useWindowDimensions();
  const masaustuWeb = Platform.OS === 'web' && width >= 768;
  if (showError) {
    return (
      <View style={styles.emptyState}>
        <WifiOff size={40} color={nativeColor('border', "#334155")} />
        <Text style={styles.emptyTitle}>{t('errorTitle', 'Akış Yüklenemedi')}</Text>
        <Text style={styles.emptyText}>{t('errorText', 'Bağlantını kontrol edip tekrar dene.')}</Text>
        <TouchableOpacity style={styles.retryButton} onPress={onRetry} activeOpacity={0.8}>
          <Text style={styles.retryButtonText}>{t('retry', 'Tekrar Dene')}</Text>
        </TouchableOpacity>
      </View>
    );
  }
  if (sekme === 'takip' && !kilitli && !masaustuWeb) {
    if (takip === 'okunuyor') return null;
    if (takip === 'yok') {
      return (
        <BosDurum
          Simge={Users}
          baslik={t('noFollowingTitle')}
          metin={t('noFollowingText')}
          dugme={{ ad: t('noFollowingButton'), onPress: onTopluluk }}
        />
      );
    }
  }
  return (
    <View style={styles.emptyState}>
      <Rss size={40} color={nativeColor('border', "#334155")} />
      <Text style={styles.emptyTitle}>
        {kilitli ? t('followingLockedTitle') : sekme === 'kesfet' ? t('discoverEmptyTitle') : t('emptyTitle')}
      </Text>
      <Text style={styles.emptyText}>
        {kilitli ? t('followingLockedText') : sekme === 'kesfet' ? t('discoverEmptyText') : t('emptyText')}
      </Text>
    </View>
  );
}

export function FeedRetryBanner({ onRetry, profil = false, mesaj }: { onRetry: () => void; profil?: boolean; mesaj?: string }) {
  const { t } = useTranslation(['feed', 'media', 'common']);
  return (
    <View style={styles.retryBanner}>
      <Text style={styles.loadMoreFailedText}>{mesaj ?? t(profil ? 'media:profileActivityErrorTitle' : 'feed:errorTitle')}</Text>
      <TouchableOpacity onPress={onRetry} style={styles.loadMoreRetryBtn} accessibilityRole="button">
        <Text style={styles.loadMoreRetryText}>{t('common:retry')}</Text>
      </TouchableOpacity>
    </View>
  );
}

interface FooterProps {
  isLoadingMore: boolean;
  loadMoreFailed: boolean;
  hasMore: boolean;
  hasData: boolean;
  onRetryLoadMore: () => void;
}

/**
 * Sonsuz kaydırmanın alt bilgisi: yükleniyor → spinner; devamı yüklenemedi →
 * «Tekrar Dene» (Y21 — otomatik yeniden deneme YOK); devamı yok → «Hepsi bu kadar».
 * ⚠️ SIRA ÖNEMLİ: `isLoadingMore` ÖNCE — kullanıcı «Tekrar Dene»ye basınca istek
 * uçarken hata kutusu durmasın (AI_RULES §2, useExplore ile aynı sıra).
 */
export function FeedListFooter({ isLoadingMore, loadMoreFailed, hasMore, hasData, onRetryLoadMore }: FooterProps) {
  const { t } = useTranslation(['feed', 'common']);
  if (isLoadingMore) {
    return (
      <View style={styles.footer}>
        <ActivityIndicator size="small" color={nativeColor('steel', "#38bdf8")} />
      </View>
    );
  }
  if (loadMoreFailed) {
    return (
      <View style={styles.loadMoreFailedBox}>
        <Text style={styles.loadMoreFailedText}>{t('feed:loadMoreFailed', 'Devamı yüklenemedi.')}</Text>
        <TouchableOpacity onPress={onRetryLoadMore} style={styles.loadMoreRetryBtn} activeOpacity={0.8}>
          <Text style={styles.loadMoreRetryText}>{t('common:retry', 'Tekrar Dene')}</Text>
        </TouchableOpacity>
      </View>
    );
  }
  if (!hasMore && hasData) {
    return (
      <View style={styles.footer}>
        <Text style={styles.footerText}>{t('feed:endOfFeed', 'Hepsi bu kadar')}</Text>
      </View>
    );
  }
  return null;
}

const styles = StyleSheet.create({
  emptyState: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingTop: 80, gap: 8 },
  emptyTitle: { color: nativeColor('text', '#e2e8f0'), fontSize: 16, fontWeight: '700', marginTop: 8 },
  emptyText: { color: nativeColor('mutedDeep', '#64748b'), fontSize: 13, textAlign: 'center', paddingHorizontal: 40, lineHeight: 18 },
  retryButton: {
    marginTop: 16,
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 100,
    backgroundColor: nativeColor('surface', '#172033'),
    borderWidth: 1,
    borderColor: nativeColor('border', '#22304A'),
  },
  retryButtonText: { color: nativeColor('steel', '#38bdf8'), fontSize: 13, fontWeight: '700' },
  retryBanner: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 8, gap: 8 },
  loadMoreFailedBox: { alignItems: 'center', gap: 8, paddingVertical: 18 },
  loadMoreFailedText: { color: nativeColor('muted', '#94a3b8'), fontSize: 12 },
  loadMoreRetryBtn: { paddingHorizontal: 16, paddingVertical: 7, backgroundColor: nativeColor('surface', '#172033'), borderRadius: 8 },
  loadMoreRetryText: { color: '#e5e5e5', fontSize: 12, fontWeight: '700' },
  footer: { paddingVertical: 20, alignItems: 'center', justifyContent: 'center' },
  footerText: { color: nativeColor('mutedDeep', '#475569'), fontSize: 12, fontWeight: '600', letterSpacing: 0.3 },
});
