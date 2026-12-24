import { nativeColor } from '../../../../constants/mobilePalette';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { View, Text, StyleSheet, FlatList, ActivityIndicator, KeyboardAvoidingView, Platform, TextInput, Keyboard } from 'react-native';
import { useNavigation } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MessageSquare } from '../../../../components/icons';
import { confirmAsync } from '../../../../utils/confirmDialog';
import { FeedActivity } from '../../types';
import { useActivityActions } from '../../hooks/useActivityActions';
import ActivityActionModals from '../ActivityActionModals';
import { useFeedComments } from '../../hooks/useFeedComments';
import { useActivityCommentTarget } from '../../hooks/useActivityCommentTarget';
import { useAppBack } from '../../../../hooks/useAppBack';
import { usePuanGizli } from '../../../../hooks/usePuanGizli';
import { useKendiPuanim } from '../../hooks/useKendiPuanim';
import FeedCommentItem from '../FeedCommentItem';
import ActivityDetailHero from './ActivityDetailHero';
import ActivityActionBar from './ActivityActionBar';
import CommentComposer from './CommentComposer';
import { normalizeNotificationId } from '../../../notifications/services/notificationRoutes';

interface Props {
  activity: FeedActivity;
  patchLocal: (patch: Partial<FeedActivity>) => void;
  /** Yorum ikonundan gelindiyse (`?yorum=1`) klavye yorum kutusunda açılır. */
  focusComposer: boolean;
  targetCommentId: string | null;
  onCardIdChanged: (id: string) => void;
}

/**
 * C2 · Kullanıcı yayınının tam ekran detayı (onaylanan taslak A): üstte yayın,
 * altında beğeni/yorum sayaçları ve eylem satırı, yorum listesi, en altta
 * sabit yorum kutusu. Eski alttan açılan yorum penceresinin yerini aldı.
 */
export default function PublishedActivityDetail({ activity, patchLocal, focusComposer, targetCommentId, onCardIdChanged }: Props) {
  const { t } = useTranslation('feed');
  const insets = useSafeAreaInsets();
  const navigation = useNavigation();
  const inputRef = useRef<TextInput>(null);
  const actions = useActivityActions(activity, { onLocalPatch: patchLocal, onCardIdChanged });
  const yorumlar = useFeedComments(activity.id, true);
  const commentTarget = useActivityCommentTarget(yorumlar.comments, targetCommentId, !yorumlar.isLoading && !yorumlar.hasError);
  const geri = useAppBack();
  const inceleme = activity.activityType === 'reviewed';
  const benimIncelemem = inceleme && actions.isOwnActivity;
  const puan = useKendiPuanim(activity, benimIncelemem);
  const puanGizli = usePuanGizli(Platform.OS !== 'web' && benimIncelemem && puan != null);
  // C3 · Kendi yayınının düzenle/sil yolları (bugün var olanlar).
  // Silme onayı metni (DIL-05) `actions.menuProps.deleteConfirm`'den gelir.
  const menuProps = {
    ...actions.menuProps,
    onDelete: actions.isOwnActivity
      ? async () => {
          if (await actions.deleteOwn()) geri();
        }
      : undefined,
  };

  // Klavye açıkken alt güvenli alan payı (insets.bottom) eklenmez — yoksa
  // yorum kutusuyla klavye arasında boş bir şerit kalıyordu (cihazda görüldü).
  const [klavyeAcik, setKlavyeAcik] = useState(false);
  useEffect(() => {
    const a = Keyboard.addListener('keyboardDidShow', () => setKlavyeAcik(true));
    const k = Keyboard.addListener('keyboardDidHide', () => setKlavyeAcik(false));
    return () => {
      a.remove();
      k.remove();
    };
  }, []);

  const [body, setBody] = useState('');
  const [spoiler, setSpoiler] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const send = async () => {
    const metin = body.trim();
    if (!metin) return;
    setSubmitError(null);
    const sonuc = await yorumlar.submitComment(metin, spoiler);
    if (sonuc.ok) {
      setBody('');
      setSpoiler(false);
      // Store'daki kopyayı hook kesin sayıyla yazıyor; yerel kopya (paylaşım linki) için:
      if (sonuc.count != null) patchLocal({ commentCount: sonuc.count });
    } else {
      setSubmitError(sonuc.askiMetni ?? t(sonuc.durumAnahtari ?? 'feed:commentSubmitError'));
    }
  };

  const removeComment = useCallback(
    async (id: string) => {
      const count = await yorumlar.removeComment(id);
      if (count != null) patchLocal({ commentCount: count });
    },
    [yorumlar, patchLocal]
  );

  // Y16 ile aynı koruma (eski yorum penceresinde vardı): yazılmış yorum varken
  // geri çıkış onay ister — uzun bir metin tek dokunuşla kaybolmasın.
  useEffect(() => {
    if (!body.trim()) return;
    const unsub = navigation.addListener('beforeRemove', (e: any) => {
      e.preventDefault();
      confirmAsync(
        t('commentDiscardTitle', 'Yorumdan çıkılsın mı?'),
        t('commentDiscardText', 'Yazdıkların kaydedilmeyecek.'),
        t('discardConfirm', 'Vazgeç'),
        t('keepEditing', 'Devam Et')
      ).then((ok) => {
        if (ok) navigation.dispatch(e.data.action);
      });
    });
    return unsub;
  }, [navigation, body, t]);

  const header = (
    <View>
      <ActivityDetailHero
        activity={benimIncelemem ? { ...activity, rating: puan ?? undefined } : activity}
        actions={actions}
        menuProps={menuProps}
        puanGizli={puanGizli}
      />
      <ActivityActionBar
        activity={{ ...activity, isLikedByMe: actions.isLikedByMe, likeCount: actions.likeCount }}
        onToggleLike={actions.toggleLike}
        likeDisabled={!actions.canLike}
        onShare={actions.share}
        onPressComment={actions.canComment ? () => inputRef.current?.focus() : undefined}
      />
    </View>
  );

  const bos = yorumlar.isLoading ? (
    <ActivityIndicator style={styles.loading} color={nativeColor('steel', "#3b82f6")} />
  ) : yorumlar.hasError ? (
    <Text style={styles.emptyText}>{t('commentsError', 'Yorumlar yüklenemedi.')}</Text>
  ) : (
    <View style={styles.empty}>
      <MessageSquare size={26} color={nativeColor('border', "#334155")} />
      <Text style={styles.emptyText}>{inceleme ? t('detailFirstReply') : t('detailFirstComment', 'İlk yorumu sen yaz.')}</Text>
    </View>
  );

  return (
    <KeyboardAvoidingView style={styles.flex} behavior="padding" enabled={Platform.OS === 'ios' || klavyeAcik}>
      <FlatList
        ref={commentTarget.listRef}
        onLayout={commentTarget.onLayout}
        onScrollToIndexFailed={commentTarget.onScrollToIndexFailed}
        style={styles.flex}
        contentContainerStyle={styles.content}
        data={yorumlar.isLoading || yorumlar.hasError ? [] : yorumlar.comments}
        keyExtractor={(c) => c.id}
        ListHeaderComponent={header}
        ListEmptyComponent={bos}
        keyboardShouldPersistTaps="handled"
        renderItem={({ item }) => (
          <View style={targetCommentId && normalizeNotificationId(item.id) === targetCommentId ? styles.focusedComment : undefined}>
            <FeedCommentItem
              comment={item}
              isOwn={!!yorumlar.myUserId && item.userId === yorumlar.myUserId}
              isLiked={yorumlar.likedCommentIds.has(item.id)}
              onToggleLike={() => yorumlar.toggleCommentLike(item.id)}
              onDelete={() => removeComment(item.id)}
            />
          </View>
        )}
        ItemSeparatorComponent={() => <View style={styles.separator} />}
      />
      {actions.canComment && (
        <View style={styles.composerWrap}>
          <CommentComposer
            ref={inputRef}
            value={body}
            onChange={setBody}
            spoiler={spoiler}
            onToggleSpoiler={() => setSpoiler((s) => !s)}
            onSend={send}
            isSubmitting={yorumlar.isSubmitting}
            error={submitError}
            autoFocus={focusComposer}
            yanit={inceleme}
            bottomInset={klavyeAcik ? 0 : insets.bottom}
          />
        </View>
      )}
      <ActivityActionModals noteEditor={actions.noteEditor} reportEditor={actions.reportEditor} />
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: { width: '100%', maxWidth: 680, alignSelf: 'center', paddingHorizontal: 16, paddingTop: 16, paddingBottom: 24 },
  composerWrap: { width: '100%', maxWidth: 680, alignSelf: 'center' },
  separator: { height: 1, backgroundColor: nativeColor('border', '#1a2438') },
  loading: { marginTop: 24 },
  focusedComment: { borderRadius: 10, backgroundColor: nativeColor('surface', '#18283f') },
  empty: { alignItems: 'center', gap: 8, paddingTop: 28 },
  emptyText: { color: nativeColor('mutedDeep', '#64748b'), fontSize: 13, textAlign: 'center', marginTop: 12 },
});
