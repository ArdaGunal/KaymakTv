import React, { memo } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Animated } from 'react-native';
import { ChevronRight } from './icons';
import { useRouter } from 'expo-router';
import MediaPoster from './MediaPoster';
import ProgressBar from './ProgressBar';
import EpisodeCardActions from './EpisodeCardActions';
import TrackingCardMenu from './tracking/TrackingCardMenu';
import BitisIcerigi, { BITIS_RENK } from './tracking/BitisIcerigi';
import BolumSeridi from './tracking/BolumSeridi';
import { seritUygunMu, useBolumSeridi } from '../hooks/useBolumSeridi';
import { useBolumSeridiStore } from '../store/bolumSeridiStore';
import { useTranslation } from 'react-i18next';
import { generateMediaSlug, generateEpisodeSlug } from '../utils/slugHelper';
import { getProgressBarColor, ilerlemeYuzdesi, type ShowProgressStatus } from '../utils/progressBarColor';
import { MOBILE_PALETTE, nativeColor } from '../constants/mobilePalette';
import { PROGRESS_BAR_COLOR } from '../constants/progressBarColors';

interface EpisodeCardProps {
  data: any;
  progressStatus?: ShowProgressStatus;
  /** Verilirse posterin üzerinde 3-nokta menüsü (Bırakılanlara Ekle/Çıkar) gösterilir. */
  onToggleDropped?: (id: number) => void;
}

const EpisodeCard = memo(({ data, progressStatus, onToggleDropped }: EpisodeCardProps) => {
  const router = useRouter();
  const { t } = useTranslation('media');
  // BITIS-01: dizi az önce bitti — kart yerinde mavi «bitti» görünümünde
  // (yeşil «bölüm izlendi» anına ait kalır), birkaç saniye sonra listeden kayar.
  const bitti = !!data?.bitti;
  // Bölüm işaretlenince kart hemen sıradaki bölüme geçer; «izlendi» bilgisini alttaki
  // ince şerit verir. Geri sayımdaki (yayınlanmamış) kartta şerit yok.
  const { serit, ilerleyis } = useBolumSeridi(data?.rawTraktId || data?.id, !bitti && seritUygunMu(data?.rawDate));
  // Şerit kartın en alt satırının (etiket, yoksa yüzde) yerine oturur; içerik kaymaz.
  const altSatir = { opacity: ilerleyis.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }) };
  const etiketVar = !!data?.tags?.length;

  if (!data) {
    console.error('[UI ÇÖKME ÖNLENDİ] EpisodeCard eksik data aldı.');
    return null;
  }

  const handleCardPress = () => {
    const showTraktId = data?.showId || data?.rawTraktId || data?.id;
    if (!showTraktId) return;
    // Son bölüm işaretlenince düğme kalkar; peşinden gelen hızlı basış sayfa açmasın.
    if (bitti && useBolumSeridiStore.getState().kilitler[data.id]) return;
    const slug = generateEpisodeSlug(
      showTraktId,
      data?.slug,
      data?.showName,
      data?.season ?? 1, // 0 = özel bölümler
      data?.episode ?? 1,
      0 // kartın elinde yalnız dizinin kimliği var
    );
    router.push(`/episode/${slug}${data?.tmdbId ? `?showTmdbId=${data.tmdbId}` : ''}`);
  };

  const progressPct = ilerlemeYuzdesi(data);
  // "Bırak" ile gizlenmiş yapımlar bu kartın beslendiği hiçbir listede
  // (takip panosu kategorileri / yaklaşanlar) görünmez — bu yüzden burada
  // "bırakıldı" rengi diye bir durum yoktur.
  const progressColor = getProgressBarColor(
    false, !!data.tags?.includes('TAMAMLANDI'), PROGRESS_BAR_COLOR.paused, progressStatus
  );

  const episodeCode = !data.isCalculating && data.season !== undefined
    ? `S${String(data.season).padStart(2, '0')} | E${String(data.episode).padStart(2, '0')}`
    : null;

  return (
    <TouchableOpacity
      style={[styles.card, bitti && styles.cardBitti]}
      activeOpacity={0.8}
      onPress={handleCardPress}
    >
      {/* Poster */}
      <View style={styles.posterContainer}>
        <MediaPoster
          tmdbId={data.tmdbId}
          type="show"
          title={data.showName}
          style={styles.posterImage}
        />

        {/* Progress bar pinned to bottom of poster */}
        {progressPct !== null && !bitti && (
          <ProgressBar
            percentage={progressPct}
            height={3}
            fillColor={progressColor}
            trackColor="rgba(255,255,255,0.12)"
            style={styles.progressBar}
          />
        )}

        {onToggleDropped && !bitti && (
          <TrackingCardMenu
            style={styles.menuOverlay}
            id={data.id}
            title={data.showName}
            mediaType="show"
            tmdbId={data.tmdbId}
            slug={data.slug}
            onToggleDropped={() => onToggleDropped(data.id)}
          />
        )}
      </View>

      <View style={styles.contentContainer}>
        {/* Show Name */}
        <TouchableOpacity
          style={styles.showNamePill}
          onPress={() => {
            const showTraktId = data?.showId || data?.rawTraktId || data?.id;
            if (showTraktId) {
              const showSlug = generateMediaSlug(showTraktId, data?.slug, data?.showName);
              router.push(`/show/${showSlug}?tmdbId=${data?.tmdbId || ''}`);
            }
          }}
        >
          <Text style={styles.showNameText} numberOfLines={1}>
            {data.showName}
          </Text>
          <ChevronRight size={10} color={MOBILE_PALETTE.muted} style={{ marginLeft: 2 }} />
        </TouchableOpacity>

        {bitti ? (
          <BitisIcerigi tur="show" id={data.id} ad={data.showName} />
        ) : (
          <>
            {/* Episode Code */}
            {episodeCode ? (
              <Text style={styles.episodeNumberText}>{episodeCode}</Text>
            ) : null}

            {/* Episode Title */}
            <Text style={styles.episodeTitleText} numberOfLines={2}>
              {data.isCalculating ? t('lastWatchedSearching') : data.title}
            </Text>

            {/* Progress text */}
            {!data.isCalculating && progressPct !== null && (
              <Animated.Text style={[styles.progressText, !etiketVar && altSatir]}>
                {t('common:watchedPercent', '%{{pct}} izlendi', { pct: Math.round(progressPct) })}
              </Animated.Text>
            )}

            {/* Tags */}
            {etiketVar && (
              <Animated.View style={[styles.tagsContainer, altSatir]}>
                {data.tags.includes('PREMIERE') && (
                  <View style={[styles.tag, styles.tagWhite]}>
                    <Text style={styles.tagTextBlack}>{t('premiere')}</Text>
                  </View>
                )}
                {data.tags.includes('YENİ') && ( // ceviri-ok: iç etiket kimliği, ekranda mediaTagLabel ile çevrilir
                  <View style={[styles.tag, styles.tagYellow]}>
                    <Text style={styles.tagTextBlack}>{t('new')}</Text>
                  </View>
                )}
                {data.tags.includes('EN SON') && (
                  <View style={[styles.tag, styles.tagGhost]}>
                    <Text style={styles.tagTextGhost}>{t('last')}</Text>
                  </View>
                )}
                {data.tags.includes('TAMAMLANDI') && (
                  <View style={[styles.tag, styles.tagWhite]}>
                    <Text style={styles.tagTextBlack}>{t('completed')}</Text>
                  </View>
                )}
              </Animated.View>
            )}
          </>
        )}
      </View>

      {/* Right: Check Button or Countdown — timer bu izole bileşenin içinde yaşar */}
      {!bitti && (
        <EpisodeCardActions data={data} />
      )}

      {serit && <BolumSeridi serit={serit} ilerleyis={ilerleyis} />}
    </TouchableOpacity>
  );
});

export default EpisodeCard;

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    backgroundColor: MOBILE_PALETTE.surface,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: MOBILE_PALETTE.border,
    overflow: 'hidden',
    marginBottom: 12,
    minHeight: 120,
  },
  cardBitti: {
    backgroundColor: BITIS_RENK.zemin,
    borderColor: BITIS_RENK.kenar,
  },
  // Poster
  posterContainer: {
    width: 84,
    backgroundColor: MOBILE_PALETTE.surface,
    position: 'relative',
  },
  posterImage: {
    ...StyleSheet.absoluteFillObject,
    width: '100%',
    height: '100%',
  },
  progressBar: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
  },
  menuOverlay: {
    position: 'absolute',
    top: 6,
    right: 6,
  },
  // Content
  contentContainer: {
    flex: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    justifyContent: 'center',
    gap: 3,
  },
  showNamePill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    backgroundColor: MOBILE_PALETTE.raised,
    borderRadius: 20,
    paddingHorizontal: 8,
    paddingVertical: 3,
    marginBottom: 4,
  },
  showNameText: {
    color: MOBILE_PALETTE.muted,
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.6,
    maxWidth: 140,
  },
  episodeNumberText: {
    color: MOBILE_PALETTE.text,
    fontWeight: '800',
    fontSize: 16,
    letterSpacing: 0.3,
  },
  episodeTitleText: {
    color: MOBILE_PALETTE.muted,
    fontSize: 12,
    lineHeight: 17,
    fontWeight: '500',
  },
  progressText: {
    color: '#10b981',
    fontSize: 10,
    fontWeight: '600',
    letterSpacing: 0.3,
    marginTop: 1,
  },
  // Tags
  tagsContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 5,
    marginTop: 4,
  },
  tag: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  tagWhite: { backgroundColor: nativeColor('text', '#ffffff') },
  tagYellow: { backgroundColor: '#facc15' },
  tagTextBlack: {
    color: nativeColor('background', '#0B1120'),
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  tagGhost: {
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
  },
  tagTextGhost: {
    color: MOBILE_PALETTE.muted,
    fontSize: 9,
    fontWeight: '700',
    letterSpacing: 0.5,
  },
});
