import React, { useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useRouter } from 'expo-router';
import Avatar from '../Avatar';
import SpoilerMetin from '../SpoilerMetin';
import { Heart, MessageCircle, Pencil } from '../icons';
import { MOBILE_PALETTE } from '../../constants/mobilePalette';
import { useAuth } from '../../context/AuthContext';
import type { FeedActivity } from '../../features/feed/types';
import { useQuickBlock } from '../../features/feed/hooks/useQuickBlock';
import CardMenu from '../../features/feed/components/CardMenu';
import ReportContentModal from '../../features/feed/components/ReportContentModal';
import { formatRating } from '../../utils/formatRating';
import { formatRelativeTime } from '../../utils/formatRelativeTime';
import { profilAdSatirlari } from '../../utils/profilAdi';
import { spoilerMaskele } from '../../utils/spoiler';

const KISA_SATIR = 5;
const UZUN_METIN = 240;

interface Props {
  review: FeedActivity;
  isOwn: boolean;
  /** 1–10. Kendi kartımda sayfanın üstündeki puan; başkasında sunucunun okurken eklediği puan. */
  puan?: number | null;
  /** Kendi kartımda: puan paylaşımım kapalı. */
  puanGizli?: boolean;
  onToggleLike: () => void;
  onYanit: () => void;
  onEdit?: () => void;
  onDelete?: () => void | Promise<void>;
  onEngellendi?: () => void;
}

/** Dizi/film/bölüm sayfasının mobil inceleme kartı. Masaüstü web `ReviewItem` kullanır. */
export default function IncelemeKarti({ review, isOwn, puan, puanGizli, onToggleLike, onYanit, onEdit, onDelete, onEngellendi }: Props) {
  const { t } = useTranslation(['media', 'feed', 'common']);
  const { accessToken, isGuest } = useAuth();
  const { blockUserQuick } = useQuickBlock();
  const router = useRouter();
  const [sikayetAcik, setSikayetAcik] = useState(false);
  const [tamMetin, setTamMetin] = useState(false);
  const uye = !!accessToken && !isGuest;
  const ad = isOwn ? t('incelemeSenin') : profilAdSatirlari(review.user.displayName, review.user.username).baslik;
  const profilAc = () => router.push(`/user/${review.user.username}`);
  const metin = review.note ?? '';
  const uzun = spoilerMaskele(metin).length > UZUN_METIN || metin.split('\n').length > KISA_SATIR;
  const yanit = review.commentCount;

  return (
    <View style={[styles.kart, isOwn && styles.benim]}>
      <View style={styles.ust}>
        <TouchableOpacity activeOpacity={0.7} onPress={profilAc} accessibilityRole="button" accessibilityLabel={ad}>
          <Avatar url={review.user.avatarUrl} ad={review.user.username} size={36} />
        </TouchableOpacity>
        <TouchableOpacity activeOpacity={0.7} onPress={profilAc} style={styles.kisi}>
          <Text style={styles.ad} numberOfLines={1}>{ad}</Text>
          <Text style={styles.tarih}>{formatRelativeTime(review.activityAt, t)}</Text>
        </TouchableOpacity>
        {!!puan && <Text style={styles.puan}>{`${formatRating(puan)}/5`}</Text>}
        <CardMenu
          onEdit={isOwn ? onEdit : undefined}
          onDelete={isOwn ? onDelete : undefined}
          deleteConfirm={{ title: t('feed:reviewDeleteConfirmTitle'), message: t('feed:reviewDeleteConfirmMessage') }}
          onReport={!isOwn && uye ? () => setSikayetAcik(true) : undefined}
          onBlock={!isOwn && uye ? async () => { await blockUserQuick({ userId: review.user.id }); onEngellendi?.(); } : undefined}
        />
      </View>

      {isOwn && puanGizli && !!puan && <Text style={styles.gizli}>{t('incelemePuanYalnizSen')}</Text>}

      <SpoilerMetin
        metin={metin}
        perde={!!review.noteSpoiler}
        style={styles.metin}
        numberOfLines={uzun && !tamMetin ? KISA_SATIR : undefined}
        acikEk={uzun && (
          <TouchableOpacity onPress={() => setTamMetin((acik) => !acik)} hitSlop={8} style={styles.devam} accessibilityRole="button">
            <Text style={styles.devamYazi}>{t(tamMetin ? 'common:showLess' : 'common:readMore')}</Text>
          </TouchableOpacity>
        )}
      />

      <View style={styles.alt}>
        <TouchableOpacity style={styles.eylem} onPress={onToggleLike} disabled={!uye} activeOpacity={0.7}
          accessibilityRole="button" accessibilityLabel={t('feed:detailLike')} accessibilityState={{ selected: !!review.isLikedByMe }}>
          <Heart size={17} color={review.isLikedByMe ? '#f87171' : MOBILE_PALETTE.muted} fill={review.isLikedByMe ? '#f87171' : 'none'} />
          {review.likeCount > 0 && <Text style={styles.eylemYazi}>{review.likeCount}</Text>}
        </TouchableOpacity>
        <TouchableOpacity style={styles.eylem} onPress={onYanit} activeOpacity={0.7} accessibilityRole="button">
          <MessageCircle size={17} color={MOBILE_PALETTE.muted} />
          <Text style={styles.eylemYazi}>
            {yanit === 0 ? t('incelemeYanitla') : yanit === 1 ? t('incelemeYanitBir') : t('incelemeYanitCok', { sayi: yanit })}
          </Text>
        </TouchableOpacity>
        {isOwn && onEdit && (
          <TouchableOpacity style={[styles.eylem, styles.sagda]} onPress={onEdit} activeOpacity={0.7} accessibilityRole="button">
            <Pencil size={15} color={MOBILE_PALETTE.steel} />
            <Text style={[styles.eylemYazi, styles.duzenle]}>{t('common:edit')}</Text>
          </TouchableOpacity>
        )}
      </View>

      {!isOwn && (
        <ReportContentModal visible={sikayetAcik} targetType="activity" targetId={review.id} onClose={() => setSikayetAcik(false)} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  kart: {
    backgroundColor: MOBILE_PALETTE.surface,
    borderWidth: 1,
    borderColor: MOBILE_PALETTE.border,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingTop: 12,
    paddingBottom: 4,
  },
  benim: { borderColor: MOBILE_PALETTE.steel },
  ust: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 10 },
  kisi: { flex: 1, gap: 1 },
  ad: { color: MOBILE_PALETTE.text, fontSize: 14, fontWeight: '700' },
  tarih: { color: MOBILE_PALETTE.mutedDeep, fontSize: 12 },
  puan: { color: MOBILE_PALETTE.rating, fontSize: 15, fontWeight: '700' },
  gizli: { color: MOBILE_PALETTE.muted, fontSize: 12, marginTop: -4, marginBottom: 8 },
  metin: { color: MOBILE_PALETTE.body, fontSize: 14, lineHeight: 21 },
  devam: { alignSelf: 'flex-start', paddingTop: 6 },
  devamYazi: { color: MOBILE_PALETTE.steel, fontSize: 13, fontWeight: '700' },
  alt: { flexDirection: 'row', alignItems: 'center', gap: 20, marginTop: 4 },
  eylem: { flexDirection: 'row', alignItems: 'center', gap: 7, minHeight: 44 },
  eylemYazi: { color: MOBILE_PALETTE.muted, fontSize: 13, fontWeight: '600' },
  sagda: { marginLeft: 'auto' },
  duzenle: { color: MOBILE_PALETTE.steel },
});
