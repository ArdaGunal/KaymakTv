import { nativeColor } from '../../../constants/mobilePalette';
import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Pressable } from 'react-native';
import Avatar from '../../../components/Avatar';
import { Heart, MessageCircle, Repeat } from '../../../components/icons';
import { useTranslation } from 'react-i18next';
import MediaPoster from '../../../components/MediaPoster';
import { FeedActivity } from '../types';
import { useAkisYapimi } from '../hooks/useAkisYapimi';
import { formatRelativeTime } from '../../../utils/formatRelativeTime';
import { activityLabel } from '../utils/activityLabel';
import { ACTIVITY_META } from '../utils/activityMeta';
import CardMenu from './CardMenu';
import FeedActivityNote from './FeedActivityNote';
import { useActivityActions } from '../hooks/useActivityActions';
import ActivityActionModals from './ActivityActionModals';
import { profilAdSatirlari } from '../../../utils/profilAdi';

interface FeedCardProps {
  activity: FeedActivity;
  /** Akış (feed.tsx) VE Profil › Aktiviteler'in İKİSİ de geçer — hangi
   *  ekranda olduğuna göre farklı bir silme yolu (feedStore vs. yerel liste)
   *  çağırırlar, kart bunu bilmek zorunda değil. Verilmezse (ör. Public
   *  Profile — başkasının aktivitesi) 3-nokta menüsünde "Sil" hiç görünmez. */
  onDeleteActivity?: () => void | Promise<void>;
}

export default function FeedCard({ activity: kaynak, onDeleteActivity }: FeedCardProps) {
  const [yerel, setYerel] = useState<Partial<FeedActivity>>({});
  useEffect(() => setYerel({}), [kaynak]);
  const activity = { ...kaynak, ...yerel };
  const { t } = useTranslation('feed');
  const { showTitle, posterUrl } = useAkisYapimi(activity);
  const meta = ACTIVITY_META[activity.activityType];
  const Icon = meta.icon;
  const ad = profilAdSatirlari(activity.user.displayName, activity.user.username);
  const label = activityLabel(activity, t);
  const actions = useActivityActions(activity, { onLocalPatch: (patch) => setYerel((onceki) => ({ ...onceki, ...patch })) });
  const { isOwnActivity, canComment, hasShow, canLike } = actions;
  const handlePressProfile = actions.openProfile;
  const handlePressShow = actions.openMedia;

  const card = (
    <Pressable
      onPress={() => actions.openDetail()}
      // `hovered` yalnız web'de gelir (react-native-web); native'de undefined.
      style={(state) => [
        styles.card,
        (state as { hovered?: boolean }).hovered && styles.cardHover,
        state.pressed && styles.cardPressed,
      ]}
    >
      <TouchableOpacity activeOpacity={0.7} onPress={handlePressProfile}>
        <Avatar url={activity.user.avatarUrl} ad={activity.user.username} size={40} />
      </TouchableOpacity>

      <View style={styles.body}>
        <View style={styles.headerRow}>
          <View style={styles.headerLeft}>
            <TouchableOpacity activeOpacity={0.7} onPress={handlePressProfile} style={styles.nameTouch}>
              <Text style={styles.username} numberOfLines={1}>{ad.baslik}</Text>
              {!!ad.altSatir && <Text style={styles.handle} numberOfLines={1}>{ad.altSatir}</Text>}
            </TouchableOpacity>
            <Icon size={14} color={meta.color} />
          </View>
          <CardMenu {...actions.menuProps} onDelete={isOwnActivity ? onDeleteActivity : undefined} />
        </View>

        {/* Görsel hiyerarşi (kullanıcı geri bildirimi): alıntı VARSA o
            BİRİNCİL içerik olmalı — "X izledi" satırı ikincil bir bağlam
            satırına düşer (Twitter'ın Alıntı Tweet'i: senin yeni metnin
            büyük/üstte, alıntıladığın gönderi küçük/altta). Alıntı YOKSA
            eskisi gibi "X izledi" tek ve birincil satır. */}
        {activity.note ? (
          <>
            {/* Kişisel not/alıntı — Twitter'ın "Alıntı Yap" modeline yakın bir
                tasarım (bkz. docs/design/FEED_SOCIAL_PLAN.md §3.1 + kullanıcı
                revizyonu). Alıntı zaten varsa ayrı bir "Düzenle" butonu YOK,
                bloğun kendisi tıklanınca düzenleme açılır. Trakt'ın kendi
                yorum sistemiyle KARIŞMASIN diye tamamen ayrı bir bileşen. */}
            <FeedActivityNote
              note={activity.note}
              spoiler={!!activity.noteSpoiler}
              onPressText={actions.openText}
            />

            {/* Bağlam satırı — artık küçük/soluk bir "chip": hangi yapımdan/
                bölümden bahsedildiğini hâlâ söylüyor ama alıntının önüne
                geçmiyor. 'posted' tipinde yapım OPSİYONEL (bkz.
                017_feed_posts.sql) — seçilmediyse chip hiç render edilmez,
                ayrıca "bir gönderi paylaştı" gibi bir fiil eklenmez, yalnızca
                yapımın adı gösterilir (chip zaten "bununla ilgili" demek). */}
            {hasShow && (
              <TouchableOpacity
                style={styles.contextChip}
                onPress={handlePressShow}
                activeOpacity={0.7}
              >
                <Icon size={10} color={meta.color} />
                <Text style={styles.contextChipText} numberOfLines={1}>
                  {`${label.before}${showTitle ?? ''}${label.after}`}
                </Text>
              </TouchableOpacity>
            )}
          </>
        ) : (
          <>
            <Text style={styles.label} numberOfLines={2}>
              {label.before}
              <Text style={styles.showNameLink} onPress={handlePressShow}>
                {showTitle}
              </Text>
              {label.after}
            </Text>
          </>
        )}

        <View style={styles.metaRow}>
          <Text style={styles.timestamp}>{formatRelativeTime(activity.activityAt, t)}</Text>
          {/* Yayınlanıyor göstergesi: kart ekranda ama sunucu onayı henüz
              gelmedi. Onaylanınca kaybolur, hata olursa kart geri alınır. */}
        </View>

        {(actions.published || isOwnActivity && activity.activityType !== 'rated') && (
          <View style={styles.socialRow}>
            {actions.published && <TouchableOpacity
              style={styles.socialBtn}
              onPress={actions.toggleLike}
              activeOpacity={0.7}
              disabled={!canLike}
              hitSlop={6}
            >
              <Heart
                size={15}
                color={actions.isLikedByMe ? '#f87171' : nativeColor('mutedDeep', '#64748b')}
                fill={actions.isLikedByMe ? '#f87171' : 'none'}
              />
              {actions.likeCount !== null && actions.likeCount > 0 && <Text style={styles.socialCount}>{actions.likeCount}</Text>}
            </TouchableOpacity>}

            {canComment && (
              <TouchableOpacity
                style={styles.socialBtn}
                // C2 · Yorum ikonu → detay sayfası, yorum kutusu odaklı.
                onPress={() => actions.openDetail(true)}
                activeOpacity={0.7}
                hitSlop={6}
              >
                <MessageCircle size={15} color={nativeColor('mutedDeep', "#64748b")} />
                {activity.commentCount > 0 && <Text style={styles.socialCount}>{activity.commentCount}</Text>}
              </TouchableOpacity>
            )}

            {/* Alıntı ekle — yalnızca kendi aktivitene ve henüz alıntın yokken
                (varsa düzenleme zaten notun kendisine tıklanınca açılıyor).
                Twitter'ın "retweet" ikonuna yakın, iki dönen ok — beğeni/
                yorumla BİREBİR aynı stil: salt gri ikon, etiket metni yok,
                vurgu rengi yok (önceki mor + "Alıntı" yazısı denemesi
                kullanıcı geri bildirimiyle geri alındı). */}
            {isOwnActivity && activity.activityType !== 'rated' && !activity.note && (
              <TouchableOpacity
                style={styles.socialBtn}
                onPress={actions.openNoteEditor}
                activeOpacity={0.7}
                hitSlop={6}
              >
                <Repeat size={15} color={nativeColor('mutedDeep', "#64748b")} />
              </TouchableOpacity>
            )}
          </View>
        )}
      </View>

      {/* Poster: bir sosyal akışın en güçlü görsel sinyali. ESKİDEN burada
          sabit gri bir film ikonu vardı — `show_poster_url` her zaman NULL
          yazılıyordu. Artık tmdb id'si saklanıyor (migration 013) ve poster
          uygulamanın var olan TMDB önbellekli bileşeniyle çiziliyor.
          `hasShow` yoksa (yapımsız 'posted' gönderisi) HİÇ render edilmez —
          boş bir gri kutu göstermek yerine metin tüm genişliği kullanır. */}
      {hasShow && (
        <TouchableOpacity activeOpacity={0.8} onPress={handlePressShow}>
          <MediaPoster
            catalogPoster={posterUrl} tmdbId={activity.tmdbId}
            type={activity.mediaType}
            title={showTitle}
            style={styles.poster}
            placeholderTextLines={2}
          />
        </TouchableOpacity>
      )}
    </Pressable>
  );

  return (
    <>
      {card}
      {/* Modaller kartın DIŞINDA (Akış VE Profil › Aktiviteler aynı davranış). */}
      <ActivityActionModals noteEditor={actions.noteEditor} reportEditor={actions.reportEditor} />
    </>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    // 'center' değil 'flex-start': sosyal satır/not eklenince body boyu
    // değişken hale geldi — avatar/poster her zaman üstte hizalı kalsın.
    alignItems: 'flex-start',
    backgroundColor: nativeColor('surface', '#172033'),
    borderRadius: 14,
    borderWidth: 1,
    borderColor: nativeColor('border', '#22304A'),
    padding: 14,
    marginBottom: 12,
    gap: 12,
  },
  // C1 · Dokunulabilir kart geri bildirimi — web'de fare üstünde, her yerde basılıyken.
  cardHover: {
    borderColor: nativeColor('steel', '#2E4166'),
  },
  cardPressed: {
    backgroundColor: nativeColor('raised', '#1A2540'),
  },
  body: {
    flex: 1,
    gap: 4,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 1,
  },
  nameTouch: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 5,
    flexShrink: 1,
  },
  username: {
    color: nativeColor('text', '#f8fafc'),
    fontWeight: '700',
    fontSize: 14,
    // Ad önce sığar; dar kartta önce @ad kısalır (shrink ağırlığı 1'e 3).
    flexShrink: 1,
  },
  handle: {
    color: nativeColor('mutedDeep', '#64748b'),
    fontSize: 13,
    flexShrink: 3,
  },
  label: {
    color: nativeColor('body', '#cbd5e1'),
    fontSize: 13,
    lineHeight: 18,
  },
  showNameLink: {
    color: nativeColor('text', '#f1f5f9'),
    fontWeight: '700',
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 2,
  },
  // Alıntı varken "X izledi" satırının küçülmüş hâli — Twitter'ın Alıntı
  // Tweet'indeki gömülü orijinal gönderi gibi, soluk ve ikincil.
  contextChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    alignSelf: 'flex-start',
    marginTop: 4,
    paddingVertical: 3,
    paddingHorizontal: 8,
    borderRadius: 6,
    backgroundColor: 'rgba(255,255,255,0.04)',
    maxWidth: '100%',
  },
  contextChipText: {
    color: nativeColor('mutedDeep', '#64748b'),
    fontSize: 11,
    fontWeight: '500',
    flexShrink: 1,
  },
  timestamp: {
    color: nativeColor('mutedDeep', '#64748b'),
    fontSize: 11,
  },
  poster: {
    width: 44,
    height: 62,
    borderRadius: 8,
    backgroundColor: nativeColor('background', '#0B1120'),
  },
  socialRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    marginTop: 6,
  },
  socialBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  socialCount: {
    color: nativeColor('mutedDeep', '#64748b'),
    fontSize: 11,
    fontWeight: '600',
  },
});
