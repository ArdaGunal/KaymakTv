import { nativeColor } from '../../../constants/mobilePalette';
/**
 * MarathonFeedCard — Gruplanmış Maraton Aktivitesi Kartı
 *
 * Normal FeedCard'ın yanında gösterilen özel kart.
 * Kullanıcının aynı diziden art arda izlediği bölümleri tek, zengin bir kart olarak temsil eder:
 * ≥3 bölümü sunucu toplar, art arda iki bölümü (≤ 6 sa, K-72 D5) istemci gösterimde birleştirir
 * (`utils/ikiBolumBirlestir.ts`, K-91).
 *
 * Tasarım:
 * - Sol:  Kullanıcı avatarı (baş harf), level renginde kenarlık
 * - Orta: Seviye rozeti + dinamik başlık + dizi · bölüm aralığı + zaman
 * - Sağ:  Büyük "×N bölüm" sayacı (accent renginde)
 */

import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Pressable } from 'react-native';
import Avatar from '../../../components/Avatar';
import { Zap } from '../../../components/icons';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import MediaPoster from '../../../components/MediaPoster';
import { MarathonActivity } from '../types';
import { useAkisYapimi } from '../hooks/useAkisYapimi';
import { getMarathonMessage } from '../utils/marathonMessages';
import { formatRelativeTime } from '../../../utils/formatRelativeTime';
import { buildMediaHref } from '../utils/feedNavigation';
import { useMyUserId } from '../hooks/useMyUserId';
import { useQuickBlock } from '../hooks/useQuickBlock';
import { useAuth } from '../../../context/AuthContext';
import CardMenu from './CardMenu';
import { profilAdSatirlari } from '../../../utils/profilAdi';

interface MarathonFeedCardProps {
  activity: MarathonActivity;
  detayda?: boolean;
  onDeleteActivity?: () => void | Promise<void>;
}

export default function MarathonFeedCard({ activity, onDeleteActivity, detayda = false }: MarathonFeedCardProps) {
  const { t } = useTranslation('feed');
  const { showTitle, posterUrl } = useAkisYapimi(activity);
  const router = useRouter();
  const myUserId = useMyUserId();
  const { accessToken, isGuest } = useAuth();
  const { blockUserQuick } = useQuickBlock();
  // "Hayalet silme" düzeltmesi (bkz. docs/HISTORY.md) — FeedCard.tsx'teki
  // AYNI kontrol, buradan hiç kopyalanmamıştı: "Sil" yalnızca kendi
  // maratonunda görünmeli. Sunucu tarafı (Worker `handleFeedDelete`, WHERE
  // user_id = doğrulanan kullanıcı) başkasının satırını zaten SİLEMİYORDU —
  // ama istemci iyimser olarak kartı yine de kendi ekranından kaldırıyordu,
  // "sildim" yanılsaması yaratıyordu.
  // 🪪 `users.id` ile (M339 · §F6) — bkz. FeedCard'daki aynı not.
  const isOwnActivity = !!myUserId && myUserId === activity.user.id;
  const name = profilAdSatirlari(activity.user.displayName, activity.user.username).baslik;
  const message = getMarathonMessage(name, activity.episodeCount, t);
  const accentColor = nativeColor('steel', message.color);

  const handlePressProfile = () => {
    // bkz. FeedCard.tsx'teki AYNI düzeltme notu — takip durumu (followStore)
    // kanonik `slug`'a göre anahtarlanıyor, username'e göre değil.
    router.push(`/user/${activity.user.username}`);
  };

  // bkz. utils/feedNavigation.ts — dizi/film ayrımına göre doğru rota.
  // (Maraton her zaman dizidir ama yönlendirme mantığı tek yerde tutuluyor.)
  const handlePressShow = () => { if (activity.showId != null) router.push(buildMediaHref({ ...activity, showId: activity.showId }) as any); };

  // Hex rengine opaklık katmak için basit yardımcı (inline stil gerektiğinde)
  const colorAlpha = (hex: string, alpha: string) => `${hex}${alpha}`;

  const card = (
    <Pressable
      onPress={detayda ? undefined : () => router.push(`/activity/${activity.id}`)}
      // `hovered` yalnız web'de gelir (react-native-web).
      style={(state) => [
        styles.card,
        { borderColor: colorAlpha(accentColor, (state as { hovered?: boolean }).hovered ? '66' : '2e') },
        state.pressed && styles.cardPressed,
      ]}
    >
      <CardMenu
        onDelete={isOwnActivity ? onDeleteActivity : undefined}
        onBlock={
          !isOwnActivity && accessToken && !isGuest
            ? () => blockUserQuick({ userId: activity.user.id })
            : undefined
        }
        style={styles.menuTrigger}
      />

      {/* ── Sol: Avatar ──────────────────────────────────────────────────── */}
      <TouchableOpacity activeOpacity={0.7} onPress={handlePressProfile}>
        <Avatar
          url={activity.user.avatarUrl}
          ad={activity.user.username}
          size={40}
          borderWidth={1.5}
          borderColor={colorAlpha(accentColor, '55')}
        />
      </TouchableOpacity>

      {/* ── Orta: İçerik ─────────────────────────────────────────────────── */}
      <View style={styles.body}>
        {/* Seviye rozeti */}
        <View style={[styles.badge, { backgroundColor: colorAlpha(accentColor, '1a') }]}>
          <Zap size={9} color={accentColor} fill={accentColor} />
          <Text style={[styles.badgeText, { color: accentColor }]}>
            {message.badge}
          </Text>
        </View>

        {/* Dinamik başlık (marathonMessages'tan gelir) */}
        <TouchableOpacity activeOpacity={0.7} onPress={handlePressProfile}>
          <Text style={styles.headline} numberOfLines={2}>
            {activity.tekrar ? t('marathonRewatched', { name }) : message.headline}
          </Text>
        </TouchableOpacity>

        {/* Dizi adı (tıklanabilir → dizi sayfası) + bölüm aralığı */}
        {/* Dar ekranda bölüm aralığı kesilmesin: iki satıra kadar (K-72 eki). */}
        <Text style={styles.subtitle} numberOfLines={2}>
          <Text style={styles.showNameLink} onPress={handlePressShow}>
            {showTitle}
          </Text>
          {' • '}
          {activity.episodeCount <= 1
            ? t('marathonSingleWatched', { episode: activity.firstEpisode })
            : activity.episodeRange
              ? t('marathonRangeWatched', { range: activity.episodeRange })
              : t('marathonEpisodesWatched', { count: activity.episodeCount })}
        </Text>

        {activity.tekrarSayisi > 0 && <Text style={styles.timestamp}>{t('marathonRewatchCount', { count: activity.tekrarSayisi })}</Text>}
        {/* Göreceli zaman */}
        <Text style={styles.timestamp}>{formatRelativeTime(activity.activityAt, t)}</Text>
      </View>

      {/* ── Sağ: Poster + Bölüm Sayacı rozeti ────────────────────────────── */}
      <TouchableOpacity activeOpacity={0.8} onPress={handlePressShow} style={styles.posterWrap}>
        <MediaPoster
          catalogPoster={posterUrl} tmdbId={activity.tmdbId}
          type="show"
          title={showTitle}
          style={styles.poster}
          placeholderTextLines={2}
        />
        <View style={[styles.counterBadge, { backgroundColor: colorAlpha(accentColor, 'e6') }]}>
          <Text style={styles.counterBadgeText}>×{activity.episodeCount}</Text>
        </View>
      </TouchableOpacity>
    </Pressable>
  );

  return card;
}

const styles = StyleSheet.create({
  cardPressed: {
    opacity: 0.85,
  },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: nativeColor('surface', '#131f35'),
    borderRadius: 16,
    borderWidth: 1,
    padding: 14,
    marginBottom: 12,
    gap: 12,
  },
  // ── Avatar ──────────────────────────────────────────────────────────────
  // ── Gövde ────────────────────────────────────────────────────────────────
  body: {
    flex: 1,
    gap: 3,
  },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    alignSelf: 'flex-start',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 100,
    marginBottom: 2,
  },
  badgeText: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.3,
  },
  headline: {
    color: nativeColor('text', '#f1f5f9'),
    fontSize: 13.5,
    fontWeight: '700',
    lineHeight: 19,
  },
  subtitle: {
    color: nativeColor('muted', '#94a3b8'),
    fontSize: 12,
    lineHeight: 17,
  },
  showNameLink: {
    color: nativeColor('text', '#e2e8f0'),
    fontWeight: '700',
  },
  timestamp: {
    color: nativeColor('mutedDeep', '#475569'),
    fontSize: 11,
    marginTop: 2,
  },
  menuTrigger: {
    position: 'absolute',
    top: 8,
    right: 8,
    zIndex: 1,
  },
  // ── Sağ: Poster + sayaç rozeti ───────────────────────────────────────────
  posterWrap: {
    flexShrink: 0,
    position: 'relative',
  },
  poster: {
    width: 44,
    height: 62,
    borderRadius: 8,
    backgroundColor: nativeColor('background', '#0B1120'),
  },
  // Sayaç posterin üstünde bir rozet: hem bölüm sayısını korur hem de
  // kartın görsel ağırlığını postere taşır (sosyal akış hissi).
  counterBadge: {
    position: 'absolute',
    bottom: -4,
    right: -4,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 100,
    borderWidth: 1.5,
    borderColor: nativeColor('surface', '#131f35'),
  },
  counterBadgeText: {
    color: nativeColor('background', '#0B1120'),
    fontSize: 10,
    fontWeight: '800',
  },
});
