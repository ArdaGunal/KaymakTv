import React, { useRef, memo } from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { notify } from '../utils/confirmDialog';
import { oturumKorumasiniAl } from '../services/auth/sessionEpoch';
import { eylemHatasiniBildir } from '../utils/eylemHatasi';
import { Star, Plus, Check } from './icons';
import { useRouter } from 'expo-router';
import MediaPoster from './MediaPoster';
import ProgressBar from './ProgressBar';
import { useLibrarySelector, useLibraryActions } from '../context/LibraryContext';
import { useAuth } from '../context/AuthContext';
import { generateMediaSlug } from '../utils/slugHelper';
import { getProgressBarColor, type ShowProgressStatus } from '../utils/progressBarColor';
import { getMediaFollowStatus } from '../utils/followStatus';
import { ilkTakipNotuyla } from '../utils/ilkTakip';
import { useTranslation } from 'react-i18next';
import { formatRating } from '../utils/formatRating';
import { gorunenBaslik } from '../utils/gorunenBaslik';
import { MOBILE_PALETTE, nativeColor } from '../constants/mobilePalette';
import { PROGRESS_BAR_COLOR } from '../constants/progressBarColors';

const ShowCard = memo(({ data, progressStatus }: { data: any; progressStatus?: ShowProgressStatus }) => {
  const { t, i18n } = useTranslation(['media', 'common']);
  const router = useRouter();
  // Katı seçici: tam context aboneliği listedeki HER kartı her store
  // değişiminde yeniden çiziyordu — keşfet kaydırmasındaki takılmanın kaynağı.
  const { watchlistShows, watchlistMovies, watchedShows, watchedMovies, showProgressMap, hiddenShowIds, hiddenMovieIds } = useLibrarySelector(s => ({
    watchlistShows: s.watchlistShows,
    watchlistMovies: s.watchlistMovies,
    watchedShows: s.watchedShows,
    watchedMovies: s.watchedMovies,
    showProgressMap: s.showProgressMap,
    hiddenShowIds: s.hiddenShowIds,
    hiddenMovieIds: s.hiddenMovieIds,
  }));
  const { toggleWatchlistStatus } = useLibraryActions();
  const { isGuest } = useAuth();

  const media = data?.show || data?.movie;
  
  // Eğer data hiç yoksa sessizce render etme, çökme!
  if (!data || !media) {
    console.error('[UI ÇÖKME ÖNLENDİ] ShowCard eksik data aldı:', data);
    return null; 
  }

  const type = data.movie ? 'movie' : 'show';
  const traktId = media?.ids?.trakt;
  const tmdbId = media?.ids?.tmdb || '';

  // Takip durumu tek gerçek kaynaktan (bkz. utils/followStatus.ts) —
  // eskiden bu üç `.some()` taraması burada, ExploreWebGrid'de ve detay
  // sayfasında AYRI AYRI (ve detay sayfasında YANLIŞ) yazılmıştı.
  const { isWatchlisted, isWatched, isDropped, isFollowing } = getMediaFollowStatus(traktId, type, {
    watchlistShows,
    watchlistMovies,
    watchedShows,
    watchedMovies,
    hiddenShowIds,
    hiddenMovieIds,
  });

  const progress = type === 'show' && traktId ? showProgressMap[traktId] : null;
  const hasProgress = progress && progress.aired > 0 && progress.completed > 0;
  const progressPercentage = hasProgress ? (progress.completed / progress.aired) * 100 : 0;
  const isFinished = !!hasProgress && progress.completed >= progress.aired;
  const progressColor = getProgressBarColor(isDropped, isFinished, PROGRESS_BAR_COLOR.paused, progressStatus);

  // 🔴 M416 — DÖNEN SİMGE YOK, DURUM ZATEN ANINDA DOĞRU.
  // `toggleWatchlistStatus` mağazayı İYİMSER günceller (collections.ts:105-121)
  // ve hata olursa kendisi geri alır. Eski hâl ağ turu bitene kadar
  // `ActivityIndicator` gösteriyordu; yani zaten güncellenmiş olan yeşil tiki
  // GİZLİYORDU. §C30'dan sonra o tur eksikte çekmeyi de içerebiliyor
  // (ölçüldü: 0,5–2,5 sn) — kullanıcı «3-4 sn buton dönüyor» diye bildirdi.
  // Çift basış `busyRef` ile engelleniyor (görünür durum değişmeden).
  const busyRef = useRef(false);
  const handleToggleWatchlist = async (e: any) => {
    e.stopPropagation();
    // 🔴 M419 — MİSAFİR KAPISI. Eskiden misafir basınca kart iyimser yeşile
    // dönüyor, istek 401 alıyor, geri alınıyordu ve kullanıcı "listeye
    // eklenemedi" gibi YANLIŞ TEŞHİS eden bir mesaj görüyordu. Proje
    // genelindeki desen (EpisodeCheckButton, MediaHero, OptionsModal…).
    if (isGuest) {
      notify(t('common:error'), t('common:guestRestrictedMessage', 'Bu işlemi gerçekleştirmek için giriş yapmalısınız.'));
      return;
    }
    if (!traktId || busyRef.current) return;

    busyRef.current = true;
    const guncel = oturumKorumasiniAl();
    try {
      await ilkTakipNotuyla(type, !isWatchlisted, () => toggleWatchlistStatus(traktId, type, isWatchlisted, media));
    } catch (error) {
      if (guncel()) eylemHatasiniBildir(error);
    } finally {
      busyRef.current = false;
    }
  };

  return (
    <TouchableOpacity 
      style={styles.card} 
      activeOpacity={0.8}
      onPress={() => {
        if (traktId) {
          const slug = generateMediaSlug(traktId, media?.ids?.slug, media?.title);
          router.push(`/${type}/${slug}?tmdbId=${tmdbId}`);
        }
      }}
    >
      <View style={styles.posterContainer}>
        <MediaPoster 
          tmdbId={media?.ids?.tmdb} 
          type={data.movie ? 'movie' : 'show'} 
          title={gorunenBaslik(media, i18n.language)} 
          style={styles.posterImage} 
        />
      </View>
      
      <View style={styles.contentContainer}>
        <View style={styles.titleHeader}>
          <Text style={styles.titleText} numberOfLines={1}>{gorunenBaslik(media, i18n.language)}</Text>
          {/* Hızlı ekle/çıkar butonu. İzleme geçmişi olan yapımlarda BASILAMAZ:
              buradaki tek anlamlı "takibi bırak" karşılığı "Bırak"tır ve o,
              bir liste kartındaki küçük bir + butonundan yapılacak kadar
              hafif bir eylem değil — detay sayfasındaki takip butonundan ya da
              "..." menüsünden yapılır (bkz. utils/followStatus.ts). */}
          <TouchableOpacity
            style={[styles.watchlistButton, isFollowing && styles.watchlistButtonActive]}
            onPress={handleToggleWatchlist}
            disabled={isWatched}
          >
            {isFollowing ? (
              <Check size={18} color="#10b981" strokeWidth={3} />
            ) : (
              <Plus size={18} color={nativeColor('muted', "#a3a3a3")} strokeWidth={2.5} />
            )}
          </TouchableOpacity>
        </View>
        
        <View style={styles.infoRow}>
          <Text style={styles.yearText}>{media?.year || t('unknown')}</Text>
          <View style={styles.separator} />
          <View style={styles.ratingContainer}>
            <Star size={14} color={MOBILE_PALETTE.rating} fill={MOBILE_PALETTE.rating} />
            <Text style={styles.ratingText}>
              {formatRating(media?.rating)}
            </Text>
          </View>
          {data.watchers !== undefined && (
            <>
              <View style={styles.separator} />
              <Text style={styles.watchersText} numberOfLines={1}>{data.watchers} {t('watching')}</Text>
            </>
          )}
        </View>
        
        {media?.overview ? (
          <Text style={styles.overviewText} numberOfLines={3}>{media.overview}</Text>
        ) : (
          <Text style={styles.noOverviewText}>{t('noOverview')}</Text>
        )}
      </View>
      {hasProgress && (
        <ProgressBar
          percentage={progressPercentage}
          fillColor={progressColor}
          style={styles.progressBar}
        />
      )}
    </TouchableOpacity>
  );
});

export default ShowCard;

const styles = StyleSheet.create({
  // Dizi/film kartlarıyla aynı tasarım dili: slate yüzey + ince kenarlık + yumuşak köşe
  card: {
    flexDirection: 'row',
    backgroundColor: nativeColor('surface', '#172033'),
    borderRadius: 14,
    overflow: 'hidden',
    marginBottom: 12,
    height: 144,
    borderWidth: 1,
    borderColor: nativeColor('border', '#22304A'),
    position: 'relative',
  },
  progressBar: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
  },
  posterContainer: {
    width: 96,
    backgroundColor: nativeColor('raised', '#1e293b'),
  },
  posterImage: {
    width: '100%',
    height: '100%',
  },
  posterPlaceholder: {
    width: '100%',
    height: '100%',
    backgroundColor: nativeColor('background', '#0B1120'),
  },
  contentContainer: {
    flex: 1,
    padding: 12,
    justifyContent: 'center',
  },
  titleHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 6,
  },
  titleText: {
    color: nativeColor('text', '#ffffff'),
    fontSize: 16,
    fontWeight: 'bold',
    flex: 1,
    marginRight: 8,
  },
  watchlistButton: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.12)',
    justifyContent: 'center',
    alignItems: 'center',
    marginLeft: 8,
  },
  watchlistButtonActive: {
    backgroundColor: 'rgba(6, 78, 59, 0.6)',
    borderColor: 'rgba(16, 185, 129, 0.45)',
  },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 8,
  },
  yearText: {
    color: nativeColor('muted', '#a3a3a3'),
    fontSize: 12,
  },
  separator: {
    width: 4,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#525252',
    marginHorizontal: 8,
  },
  ratingContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  ratingText: {
    color: MOBILE_PALETTE.rating,
    fontSize: 12,
    fontWeight: 'bold',
  },
  watchersText: {
    color: nativeColor('muted', '#a3a3a3'),
    fontSize: 12,
    flexShrink: 1,
  },
  overviewText: {
    color: '#d4d4d4',
    fontSize: 12,
    lineHeight: 18,
  },
  noOverviewText: {
    color: '#737373',
    fontSize: 12,
    fontStyle: 'italic',
  },
});
