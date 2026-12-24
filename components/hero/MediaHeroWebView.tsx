import React from 'react';
import { View, Text, TouchableOpacity, Linking } from 'react-native';
import { Image } from 'expo-image';
import { useTranslation } from 'react-i18next';
import { ChevronLeft, Home, MoreVertical, Play, Star, Heart, Bookmark } from '../icons';
import ProgressBar from '../ProgressBar';
import ExpandableText from '../ExpandableText';
import { formatRuntime } from '../../utils/formatters';
import { turAdlari } from '../../utils/turAdi';
import { youtubeAdresi, type Fragman } from '../../utils/fragmanSec';
import FragmanDilRozeti from '../fragman/FragmanDilRozeti';
import { formatRating } from '../../utils/formatRating';
import { MediaFollowStatus } from '../../utils/followStatus';
import { webHeroStyles as s } from './mediaHeroWeb.styles';
import { gorunenBaslik } from '../../utils/gorunenBaslik';
import IkincilBaslik from './IkincilBaslik';
import { MOBILE_PALETTE } from '../../constants/mobilePalette';
import HeroListeDugmesi from './HeroListeDugmesi';

interface MediaHeroWebViewProps {
  type: 'show' | 'movie';
  data: any;
  poster?: string | null;
  fragman?: Fragman | null;
  userRating?: number | null;
  isFavorited?: boolean;
  hasProgress: boolean;
  progressPercentage: number;
  progressColor: string;
  followStatus: MediaFollowStatus;
  onBack: () => void;
  onHome: () => void;
  onOptions: () => void;
  onOpenRating: () => void;
  onToggleFavorite: () => void;
  onOpenList: () => void;
  listede: boolean;
  /** Kaymak hesabında özel liste altyapısı yok — hap gizlenir.
   *  🔴 Karar burada DEĞİL `MediaHero`'da alınır; bu bileşen saf görünüm. */
  takipKapali: boolean;
  kotaMetni?: string;
  onToggleFollow: () => void;
}

/**
 * Dizi/film detayının MASAÜSTÜ WEB başlığı.
 *
 * ⚠️ Mobil hero'nun (components/MediaHero.tsx içindeki JSX) yerine GEÇMEZ —
 * yalnızca `useDetailLayout().isDesktopWeb` true iken render edilir. Bütün
 * iş mantığı (misafir kontrolü, takip kararı, modallar) hâlâ `MediaHero.tsx`'te;
 * bu dosya SALT SUNUM (AI_RULES §1 "UI & Logic Ayrımı").
 *
 * Kapak görseli burada YOK: masaüstünde onu `DetailWebLayout` sayfanın arka
 * planı olarak çiziyor, bu blok onun üstünde duruyor.
 */
export default function MediaHeroWebView({
  type,
  data,
  poster,
  fragman,
  userRating,
  isFavorited,
  hasProgress,
  progressPercentage,
  progressColor,
  followStatus,
  onBack,
  onHome,
  onOptions,
  onOpenRating,
  onToggleFavorite,
  onOpenList,
  listede,
  onToggleFollow, takipKapali, kotaMetni,
}: MediaHeroWebViewProps) {
  const { t, i18n } = useTranslation(['media', 'common']);
  const hasUserRating = userRating !== undefined && userRating !== null;

  return (
    <View style={s.webHeroContainer}>
      {/* Arac cubugu — mobildeki yuzen dairelerin masaustu karsiligi.
          Ikonlar BILINCLI olarak solda toplandi: sag sutun ayri bir kolon
          oldugu icin sola yaslanmayan bir ikon, sayfanin ORTASINDA asili
          duruyormus gibi gorunuyordu (canli goruntuden duzeltildi). */}
      <View style={s.toolbar}>
        <TouchableOpacity style={s.ghostButton} onPress={onBack} activeOpacity={0.75}>
          <ChevronLeft color={MOBILE_PALETTE.text} size={18} />
          <Text style={s.ghostButtonText}>{t('common:back', 'Geri')}</Text>
        </TouchableOpacity>
        <TouchableOpacity style={s.ghostIconButton} onPress={onHome} activeOpacity={0.75}>
          <Home color={MOBILE_PALETTE.text} size={18} />
        </TouchableOpacity>
        <TouchableOpacity style={s.ghostIconButton} onPress={onOptions} activeOpacity={0.75}>
          <MoreVertical color={MOBILE_PALETTE.text} size={18} />
        </TouchableOpacity>
      </View>

      <View style={s.headRow}>
        <Image
          source={poster ? { uri: poster } : undefined}
          style={s.poster}
          contentFit="cover"
          transition={300}
        />

        <View style={s.headText}>
          <Text style={s.title} numberOfLines={2}>{gorunenBaslik(data, i18n.language)}</Text>
          <IkincilBaslik yapim={data} style={s.ikincilBaslik} />

          <Text style={s.meta}>
            {data?.year}
            {type === 'show' && data?.network ? ` • ${data.network}` : ''}
            {type === 'movie' && data?.runtime ? ` • ${formatRuntime(data.runtime)}` : ''}
          </Text>

          {!!data?.genres?.length && (
            <Text style={s.genres} numberOfLines={1}>{turAdlari(data.genres, t)}</Text>
          )}

          {!!kotaMetni && <Text style={s.pillText}>{kotaMetni}</Text>}
          <View style={s.actionRow}>
            {/* Takip Et: satırın BİRİNCİ ve tek dolgulu öğesi — masaüstünde
                birincil eylemin hangisi olduğu bir bakışta anlaşılsın. */}
            <TouchableOpacity
              style={[s.followButton, followStatus.isFollowing && s.followButtonActive]}
              onPress={onToggleFollow}
              disabled={takipKapali}
              activeOpacity={0.85}
            >
              <Bookmark
                size={17}
                color={followStatus.isFollowing ? MOBILE_PALETTE.text : MOBILE_PALETTE.text}
                fill={followStatus.isFollowing ? MOBILE_PALETTE.text : 'transparent'}
              />
              <Text style={[s.followButtonText, followStatus.isFollowing && s.followButtonTextActive]}>
                {followStatus.isFollowing ? t('watchlistActive', 'Takip Ediliyor') : t('watchlistAction', 'Takip Et')}
              </Text>
            </TouchableOpacity>

            <View style={[s.pill, s.pillStatic, s.pillRating]}>
              <Star size={15} color={MOBILE_PALETTE.rating} fill={MOBILE_PALETTE.rating} />
              <Text style={[s.pillText, s.pillRatingText]}>{formatRating(data?.rating)}</Text>
            </View>

            <TouchableOpacity
              style={[s.pill, hasUserRating && s.pillActive]}
              onPress={onOpenRating}
              activeOpacity={0.75}
            >
              <Star
                size={15}
                color={hasUserRating ? MOBILE_PALETTE.steel : MOBILE_PALETTE.muted}
                fill={hasUserRating ? MOBILE_PALETTE.steel : 'transparent'}
              />
              <Text style={[s.pillText, hasUserRating && s.pillActiveText]}>
                {hasUserRating ? `${formatRating(userRating)}/5` : t('rate', 'Puanla')}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[s.pill, s.pillIconOnly, isFavorited && s.pillFavActive]}
              onPress={onToggleFavorite}
              activeOpacity={0.75}
            >
              <Heart size={17} color={isFavorited ? '#ef4444' : '#94a3b8'} fill={isFavorited ? '#ef4444' : 'transparent'} />
            </TouchableOpacity>

            <HeroListeDugmesi masaustu listede={listede} ac={onOpenList} style={[s.pill, s.pillIconOnly]} />

          </View>

          {hasProgress && (
            <View style={s.progressRow}>
              <View style={s.progressBarWrapper}>
                <ProgressBar percentage={progressPercentage} fillColor={progressColor} height={6} />
              </View>
              <Text style={s.progressText}>%{Math.round(progressPercentage)}</Text>
            </View>
          )}

          {/* Ozet afisin ALTINDA degil YANINDA — bkz. stil dosyasindaki not. */}
          {!!data?.overview && <ExpandableText text={data.overview} style={s.overview} limit={250} />}
        </View>
      </View>

      {!!fragman && (
        <View style={s.trailerSection}>
          <View style={s.trailerBaslik}>
            <Text style={s.sectionTitle}>{t('trailer')}</Text>
            <FragmanDilRozeti dil={fragman.dil} />
          </View>
          <TouchableOpacity
            style={s.trailerCard}
            activeOpacity={0.85}
            onPress={() => Linking.openURL(youtubeAdresi(fragman.key))}
          >
            <Image
              source={{ uri: `https://img.youtube.com/vi/${fragman.key}/hqdefault.jpg` }}
              style={s.trailerImage}
              contentFit="cover"
              transition={200}
            />
            <View style={s.trailerOverlay}>
              <Play color="#fff" size={44} fill="#fff" />
            </View>
          </TouchableOpacity>
        </View>
      )}
    </View>
  );
}
