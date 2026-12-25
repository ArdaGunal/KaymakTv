import { nativeColor } from '../constants/mobilePalette';
import { Text, View, Pressable, StyleSheet } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { akisYazimHataAnahtari } from '../features/feed/services/akisYazimHatasi';
import { useWatchedOutboxStore } from '../store/watchedOutboxStore';
import { retryWatchedOutbox } from '../services/library/outbox/runtime';
import { useHiddenOutboxStore } from '../store/hiddenOutboxStore';
import { useWatchedOutboxDiscard } from '../hooks/useWatchedOutboxDiscard';
import { resumeHiddenOutbox } from '../services/library/hiddenOutbox/runtime';

/** Başarı = cihazda kalıcı. Sunucuya henüz gitmediyse bu bilgi saklanmaz. */
export default function WatchedOutboxBanner() {
  const { pendingCount, hasError, ready, saveError, durum, failedIds, failedStatus, failedTrakt } = useWatchedOutboxStore();
  const hidden = useHiddenOutboxStore();
  const { t } = useTranslation('common');
  const insets = useSafeAreaInsets();
  const failedCount = failedIds.length;
  const vazgec = useWatchedOutboxDiscard();
  const watchedVisible = !!(pendingCount || hasError || saveError);
  if (!failedCount && !watchedVisible && !hidden.pendingCount && !hidden.hasError && !hidden.saveError) return null;
  const beklemeAnahtari = akisYazimHataAnahtari({ durum });
  const failedKey = akisYazimHataAnahtari({ durum: failedStatus });
  const hiddenText = hidden.saveError ? 'hiddenSaveError' : hidden.ready ? 'hiddenQueued' : 'hiddenQueueUnavailable';
  return <View style={[styles.banner, { bottom: insets.bottom + 76 }]}>
    <Text style={styles.text}>{[
      watchedVisible ? t(saveError ? 'watchedSaveError' : ready ? beklemeAnahtari ?? 'watchedQueued' : 'watchedQueueUnavailable', { count: pendingCount }) : null,
      failedCount ? [t(failedTrakt ? "watchedFailedTrakt" : "watchedFailed", { count: failedCount }), failedKey && t(failedKey)].filter(Boolean).join(" ") : null,
      hidden.pendingCount || hidden.hasError || hidden.saveError ? t(hiddenText, { count: hidden.pendingCount }) : null,
    ].filter(Boolean).join('\n')}</Text>
    {((ready && (hasError || failedCount)) || (hidden.ready && hidden.hasError && !hidden.saveError)) && <Pressable
      onPress={() => { if (ready) void retryWatchedOutbox(); resumeHiddenOutbox('elle'); }} accessibilityRole="button">
      <Text style={styles.retry}>{t('retry')}</Text>
    </Pressable>}
    {ready && failedCount > 0 && <Pressable onPress={vazgec} accessibilityRole="button">
      <Text style={styles.retry}>{t("watchedDiscard")}</Text>
    </Pressable>}
  </View>;
}
const styles = StyleSheet.create({
  banner: { position: 'absolute', left: 12, right: 12, zIndex: 9998,
    backgroundColor: nativeColor('raised', '#1e293b'), borderRadius: 8, padding: 10, flexDirection: 'row', alignItems: 'center', gap: 8 },
  text: { color: nativeColor('body', '#cbd5e1'), flex: 1, fontSize: 12 },
  retry: { color: nativeColor('steel', '#60a5fa'), padding: 4 },
});
