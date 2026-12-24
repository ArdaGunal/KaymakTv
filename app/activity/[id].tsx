import { nativeColor } from '../../constants/mobilePalette';
import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ActivityIndicator, ScrollView } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ChevronLeft, SearchX } from '../../components/icons';
import { useTranslation } from 'react-i18next';
import RatingModal from '../../components/modals/RatingModal';
import { FeedRetryBanner } from '../../features/feed/components/FeedListStates';
import { useFeedDelete } from '../../features/feed/hooks/useFeedDelete';
import { useActivityDetail } from '../../features/feed/hooks/useActivityDetail';
import { useActivityActions } from '../../features/feed/hooks/useActivityActions';
import ActivityActionModals from '../../features/feed/components/ActivityActionModals';
import { isUserPublished } from '../../features/feed/utils/activityKind';
import PublishedActivityDetail from '../../features/feed/components/detail/PublishedActivityDetail';
import { useOwnRatingEdit } from '../../features/feed/hooks/useOwnRatingEdit';
import ActivityDetailHero from '../../features/feed/components/detail/ActivityDetailHero';
import SystemActivityBody from '../../features/feed/components/detail/SystemActivityBody';
import MarathonFeedCard from '../../features/feed/components/MarathonFeedCard';
import { isMarathonActivity, FeedActivity } from '../../features/feed/types';
import { useAppBack } from '../../hooks/useAppBack';
import { normalizeNotificationId } from '../../features/notifications/services/notificationRoutes';

// Tek bir aktivitenin kalıcı bağlantısı — "Paylaş" menü satırının hedefi
// (bkz. features/feed/components/FeedCard.tsx handleShare). `app/episode/
// [id].tsx` ile AYNI konum deseni: `(protected)`/`(public)` gruplarının
// DIŞINDA, tek dosya (Akış zaten "tek dosya hem mobil hem web'i besliyor"
// konvansiyonunda — bkz. docs/HISTORY.md Madde 148), herkese açık.
//
export default function ActivityDetailScreen() {
  const { id: rawId, yorum } = useLocalSearchParams();
  const id = (Array.isArray(rawId) ? rawId[0] : rawId) ?? null;
  const commentId = normalizeNotificationId(yorum);
  const insets = useSafeAreaInsets();
  const { t } = useTranslation('feed');
  const { activity, isLoading, patchLocal, hasError, retry } = useActivityDetail(id);
  // Bu ekran TANIM GEREĞİ paylaşım linkiyle (yani yığının ilk ekranı olarak)
  // açılıyor — çıplak `router.back()` orada hiçbir şey yapmıyordu.
  const handleBack = useAppBack();
  const deleteActivity = useFeedDelete();
  const router = useRouter();
  const onCardIdChanged = (yeniId: string) => router.replace({ pathname: "/activity/[id]", params: { id: yeniId } });

  return (
    <View style={styles.container}>
      <View style={[styles.header, { paddingTop: insets.top || 20 }]}>
        <TouchableOpacity
          onPress={handleBack}
          style={styles.backBtn}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        >
          <ChevronLeft size={22} color={nativeColor('text', "#f1f5f9")} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>{t('activityPageTitle', 'Gönderi')}</Text>
        <View style={styles.headerSpacer} />
      </View>

      {/* C2 · Kullanıcı yayını → tam ekran detay + yorumlar (taslak A).
          Sistem kaydı paylaşım linkiyle açıldıysa arkasında akış yok → yarım
          pencerenin içeriği tam sayfa (taslak B). */}
      {hasError && <FeedRetryBanner onRetry={retry} mesaj={t("detailReadError")} />}
      {!isLoading && activity && isMarathonActivity(activity) ? (
        <ScrollView contentContainerStyle={styles.content}><MarathonFeedCard activity={activity} detayda onDeleteActivity={async () => {
          if (await deleteActivity(activity)) handleBack();
        }} /></ScrollView>
      ) : !isLoading && activity && !isMarathonActivity(activity) && isUserPublished(activity) ? (
        <PublishedActivityDetail key={activity.id} activity={activity} patchLocal={patchLocal}
          onCardIdChanged={onCardIdChanged} focusComposer={yorum === '1'} targetCommentId={commentId} />
      ) : !isLoading && activity && !isMarathonActivity(activity) ? (
        <SystemActivityPage activity={activity} patchLocal={patchLocal} onCardIdChanged={onCardIdChanged} tazele={retry} />
      ) : (
      <View style={styles.content}>
        {isLoading ? (
          <ActivityIndicator size="large" color={nativeColor('steel', "#3b82f6")} style={styles.loader} />
        ) : !hasError && (
          <View style={styles.emptyState}>
            <SearchX size={40} color={nativeColor('border', "#334155")} />
            <Text style={styles.emptyTitle}>{t('activityNotFoundTitle', 'Bu Gönderi Artık Yok')}</Text>
            <Text style={styles.emptyText}>{t('activityNotFoundText', 'Silinmiş olabilir ya da hiç var olmadı.')}</Text>
          </View>
        )}
      </View>
      )}
    </View>
  );
}

/** Paylaşım linkiyle açılan sistem kaydı: yarım pencerenin içeriği, tam sayfada. */
function SystemActivityPage({ activity, patchLocal, onCardIdChanged, tazele }: {
  activity: FeedActivity; patchLocal: (p: Partial<FeedActivity>) => void; onCardIdChanged: (id: string) => void; tazele: () => void;
}) {
  const actions = useActivityActions(activity, { onLocalPatch: patchLocal, onCardIdChanged });
  const geri = useAppBack();
  const puan = useOwnRatingEdit(activity, actions, geri, tazele);
  return (
    <ScrollView contentContainerStyle={styles.content}>
      {activity.activityType === 'rated' ? (
        <ActivityDetailHero activity={activity} actions={actions}
          menuProps={{ ...actions.menuProps, onDelete: actions.isOwnActivity ? async () => {
            if (await actions.deleteOwn()) geri();
          } : undefined }}
          onPressRating={puan.canEditRating ? puan.openRatingEditor : undefined} />
      ) : <SystemActivityBody activity={activity} actions={actions} onRemoved={geri} />}
      {puan.ratingEditor && <RatingModal {...puan.ratingEditor} />}
      <ActivityActionModals noteEditor={actions.noteEditor} reportEditor={actions.reportEditor} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: nativeColor('background', '#0B1120'),
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: 16,
    paddingHorizontal: 16,
    borderBottomWidth: 1,
    borderBottomColor: nativeColor('border', '#22304A'),
  },
  backBtn: {
    padding: 4,
  },
  headerTitle: {
    color: nativeColor('text', '#f1f5f9'),
    fontSize: 16,
    fontWeight: '700',
  },
  headerSpacer: {
    width: 30,
  },
  content: {
    flex: 1,
    width: '100%',
    maxWidth: 680,
    alignSelf: 'center',
    padding: 16,
  },
  loader: {
    marginTop: 60,
  },
  emptyState: {
    alignItems: 'center',
    paddingTop: 80,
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
});
