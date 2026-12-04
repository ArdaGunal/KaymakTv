import { nativeColor } from '../../../constants/mobilePalette';
import SpoilerMetin from '../../../components/SpoilerMetin';
import React, { useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import Avatar from '../../../components/Avatar';
import { Heart } from '../../../components/icons';
import { useTranslation } from 'react-i18next';
import { FeedComment } from '../services/feedSocial';
import { formatRelativeTime } from '../../../utils/formatRelativeTime';
import { useAuth } from '../../../context/AuthContext';
import { useQuickBlock } from '../hooks/useQuickBlock';
import CardMenu from './CardMenu';
import ReportContentModal from './ReportContentModal';
import { profilAdSatirlari } from '../../../utils/profilAdi';

interface FeedCommentItemProps {
  comment: FeedComment;
  isOwn: boolean;
  isLiked: boolean;
  onToggleLike: () => void;
  onDelete: () => void;
}

export default function FeedCommentItem({ comment, isOwn, isLiked, onToggleLike, onDelete }: FeedCommentItemProps) {
  const { t } = useTranslation('feed');
  const { accessToken, isGuest } = useAuth();
  const { blockUserQuick } = useQuickBlock();
  const [reportModalVisible, setReportModalVisible] = useState(false);

  return (
    <View style={styles.row}>
      <Avatar url={comment.avatarUrl} ad={comment.username} size={30} />

      <View style={styles.body}>
        <View style={styles.headerRow}>
          <Text style={styles.username} numberOfLines={1}>{profilAdSatirlari(comment.displayName, comment.username).baslik}</Text>
          <Text style={styles.timestamp}>{formatRelativeTime(comment.createdAt, t)}</Text>
        </View>

        <SpoilerMetin metin={comment.body} perde={!!comment.spoiler} style={styles.text} />

        <View style={styles.actions}>
          <TouchableOpacity style={styles.likeBtn} onPress={onToggleLike} activeOpacity={0.7} hitSlop={6}>
            <Heart size={13} color={isLiked ? '#f87171' : nativeColor('mutedDeep', '#64748b')} fill={isLiked ? '#f87171' : 'none'} />
            {comment.likeCount > 0 && <Text style={styles.likeCount}>{comment.likeCount}</Text>}
          </TouchableOpacity>

          <CardMenu
            onDelete={isOwn ? onDelete : undefined}
            deleteConfirm={{
              title: t('commentDeleteConfirmTitle', 'Yorumu Sil'),
              message: t('commentDeleteConfirmMessage', 'Bu yorumu silmek istediğine emin misin? Bu işlem geri alınamaz.'),
            }}
            onReport={!isOwn ? () => setReportModalVisible(true) : undefined}
            onBlock={
              !isOwn && accessToken && !isGuest ? () => blockUserQuick({ userId: comment.userId }) : undefined
            }
          />
        </View>
      </View>

      {!isOwn && (
        <ReportContentModal
          visible={reportModalVisible}
          targetType="comment"
          targetId={comment.id}
          onClose={() => setReportModalVisible(false)}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    gap: 10,
    paddingVertical: 10,
  },
  body: {
    flex: 1,
    gap: 3,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  username: {
    color: nativeColor('text', '#e2e8f0'),
    fontWeight: '700',
    fontSize: 13,
  },
  timestamp: {
    color: nativeColor('mutedDeep', '#475569'),
    fontSize: 11,
  },
  text: {
    color: nativeColor('body', '#cbd5e1'),
    fontSize: 13,
    lineHeight: 18,
  },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    marginTop: 4,
  },
  likeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  likeCount: {
    color: nativeColor('mutedDeep', '#64748b'),
    fontSize: 11,
    fontWeight: '600',
  },
});
