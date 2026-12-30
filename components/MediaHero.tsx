import { useWatchlistKotasi } from '../hooks/useWatchlistKotasi';
import React, { useState } from 'react';
import { View, Text, TouchableOpacity, Platform } from 'react-native';
import { notify } from '../utils/confirmDialog';
import { Image } from 'expo-image';
import { Star, Heart, Bookmark } from './icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../context/AuthContext';
import RatingModal from './modals/RatingModal';
import OptionsModal from './modals/OptionsModal';
import { formatRuntime } from '../utils/formatters';
import { formatRating } from '../utils/formatRating';
import AddToListModal from './AddToListModal';
import ProgressBar from './ProgressBar';
import { useLibrary } from '../context/LibraryContext';
import { getProgressBarColor } from '../utils/progressBarColor';
import { useAppBack, useAppHome } from '../hooks/useAppBack';
import { useFragmanAc } from '../hooks/useFragmanAc';
import { useDetailLayout } from '../hooks/useDetailLayout';
import SekmeBasligi from './SekmeBasligi';
import MediaHeroWebView from './hero/MediaHeroWebView';
import { deriveFollowStatus, resolveFollowAction } from '../utils/followStatus';
import { styles, nativeStyles } from './MediaHero.styles';
import { useSecenekPenceresi } from './detail/DetayKaydirma';
import ExpandableText from './ExpandableText';
import type { Fragman } from '../utils/fragmanSec';
import { turAdlari } from '../utils/turAdi';
import { MOBILE_PALETTE } from '../constants/mobilePalette';
import { gorunenBaslik } from '../utils/gorunenBaslik';
import { tekIslem, yapimKilidi } from '../utils/tekIslem';
import IkincilBaslik from './hero/IkincilBaslik';
import HeroListeDugmesi from './hero/HeroListeDugmesi';
import { useKaymakUyelikleri } from '../hooks/useKaymakListeleri';

interface MediaHeroProps {
  type: 'show' | 'movie';
  data: any;
  backdrop: string | null;
  poster: string | null;
  fragman: Fragman | null;
  userRating: number | null;
  isWatchlisted?: boolean;
  isFavorited?: boolean;
  isWatched?: boolean;
  onRate: (rating: number) => void;
  onRemoveRating: () => void;
  /** Yapımı izleme listesine ekler/çıkarır. Takip butonu bunu YALNIZCA
   *  `resolveFollowAction` "addToWatchlist"/"removeFromWatchlist" dediğinde
   *  çağırır — izleme geçmişi olan yapımlarda doğru karşılık `Bırak`tır
   *  (bkz. utils/followStatus.ts). */
  onToggleWatchlist: () => unknown;
  /** Üç eylem de söz (promise) dönmeli: `tekIslem` kilidi o söz bitince açılır. */
  onToggleFavorite?: () => unknown;
  /** "Bırak" eylemi — Trakt'ta "İlerlemeyi Gizle/Göster", `isHidden` durumuna
   * göre iki yöne de çalışan bir toggle. Diziler için `hiddenShowIds`, filmler
   * için `hiddenMovieIds` üzerinden gelir — ilgili ekran hangisini besleyeceğini
   * bilir. */
  isHidden?: boolean;
  onHideFromProgress?: () => unknown;
  onDeleteFromHistory?: () => void;
  onRewatch?: () => void;
  /** Üç nokta menüsündeki «İnceleme Yaz»; yazılamıyorsa verilmez. */
  inceleme?: { ac: () => void; duzenle: boolean };
  /** Mobil yerleşimde (native ve dar web) film izleme eylemi takip eyleminin yanında gösterilir. */
  movieWatchAction?: React.ReactNode;
}

export default function MediaHero({
  type,
  data,
  backdrop,
  poster,
  fragman,
  userRating,
  isWatchlisted,
  isFavorited,
  isWatched,
  onRate,
  onRemoveRating,
  onToggleWatchlist,
  onToggleFavorite,
  isHidden,
  onHideFromProgress,
  onDeleteFromHistory,
  onRewatch,
  inceleme,
  movieWatchAction,
}: MediaHeroProps) {
  const insets = useSafeAreaInsets();
  const { t, i18n } = useTranslation(['media', 'common']);
  const { isGuest } = useAuth();
  const { showProgressMap } = useLibrary();
  const { isDesktopWeb } = useDetailLayout();
  const [ratingModalVisible, setRatingModalVisible] = useState(false);
  const [optionsModalVisible, setOptionsModalVisible] = useSecenekPenceresi();
  const [listModalVisible, setListModalVisible] = useState(false);
  const mediaId = Number(data?.ids?.trakt);
  const uyelik = useKaymakUyelikleri(mediaId, type, !isGuest);
  // Tazeleme sırasında son bilinen durumu göster (pencere açılınca ikon gri yanıp sönmesin); hata ya da geçersiz kılmada nötr.
  const listede = !uyelik.hata && !!uyelik.veri?.listeler.length;

  const progress = type === 'show' && data?.ids?.trakt ? showProgressMap[data.ids.trakt] : null;
  const hasProgress = progress && progress.aired > 0 && progress.completed > 0;
  const progressPercentage = hasProgress ? (progress.completed / progress.aired) * 100 : 0;
  const isFinished = !!hasProgress && progress.completed >= progress.aired;
  const native = Platform.OS !== 'web';
  const useMobileStyles = native || !isDesktopWeb;
  const progressColor = getProgressBarColor(!!isHidden, isFinished, useMobileStyles ? MOBILE_PALETTE.steel : undefined);


  const handleRate = (r: number) => {
    onRate(r);
    setRatingModalVisible(false);
  };

  // Geri/Ana sayfa davranışı tek kaynakta: hooks/useAppBack.ts (geçmiş
  // yoksa misafir dahil oturumu olan kullanıcı Keşfet'e döner — eskiden
  // karşılama/vitrin ekranında mahsur kalıyordu).
  const handleBack = useAppBack();
  const handleHome = useAppHome();
  const fragmanAc = useFragmanAc();
  // Masaüstü web'de hero TAMAMEN farklı bir düzende çiziliyor (bkz.
  // hooks/useDetailLayout.ts). Native'de `isDesktopWeb` HER ZAMAN false —
  // aşağıdaki mobil ağaç bit bit aynı kalır.
  const handleRemove = () => {
    onRemoveRating();
    setRatingModalVisible(false);
  };

  const handleToggleFavorite = () => {
    if (isGuest) {
      notify(t('common:error'), t('common:guestRestrictedMessage', 'Bu işlemi gerçekleştirmek için giriş yapmalısınız.'));
      setOptionsModalVisible(false);
      return;
    }
    if (onToggleFavorite) void tekIslem(yapimKilidi('favori', type, mediaId), onToggleFavorite);
    setOptionsModalVisible(false);
  };

  // ── Takip durumu ────────────────────────────────────────────────────────
  // ESKİ DAVRANIŞ: buton YALNIZCA `isWatchlisted`e bakıyordu. Bu uygulamada
  // izleme listesi "henüz başlanmadı" demek olduğundan, kullanıcının izlediği
  // ya da bitirdiği yüzlerce dizi/film için buton hâlâ "Takip Et" gösteriyordu.
  // Tanım artık tek yerde: utils/followStatus.ts.
  // Üç bayrak zaten prop olarak geliyor — store'u burada tekrar taramaya
  // gerek yok, kuralı doğrudan uygula.
  const followStatus = deriveFollowStatus({ isWatchlisted, isWatched, isDropped: isHidden });
  const kota = useWatchlistKotasi();
  const eklemeKapali = !!kota?.dolu && resolveFollowAction(followStatus) === 'addToWatchlist';
  const kotaMetni = kota?.dolu ? t('listeIzlemeKota', { toplam: kota.toplam, sinir: kota.sinir }) : undefined;

  // "..." menüsünde gizli duran İzleme Listesi satırı kaldırılıp buraya,
  // rozet satırına taşındı — Favori butonuyla birebir aynı desen (bkz. plan:
  // C:\Users\ardag\.claude\plans\iterative-sparking-hippo.md).
  const takipKilidi = yapimKilidi('takip', type, mediaId);
  const birakYaDaDevam = onHideFromProgress && (() => tekIslem(takipKilidi, onHideFromProgress));
  const handleToggleFollow = () => {
    if (isGuest) {
      notify(t('common:error'), t('common:guestRestrictedMessage', 'Bu işlemi gerçekleştirmek için giriş yapmalısınız.'));
      return;
    }
    // Hangi eylemin doğru olduğu duruma göre değişir — karar tablosu
    // utils/followStatus.ts'te (saf ve test edilebilir), burada yalnızca
    // uygulanıyor.
    const action = resolveFollowAction(followStatus);
    if (action === 'drop' || action === 'undrop') {
      // "Bırak"/"Devam Et" — izleme geçmişi ve puanlar KORUNUR, yapım yalnızca
      // vitrin listelerinden çıkar. `onHideFromProgress` verilmemişse (ör.
      // eski bir çağıran) sessizce hiçbir şey yapmak yerine watchlist'e
      // düşmüyoruz: yanlış eylem yapmaktansa hiç yapmamak doğrudur.
      void birakYaDaDevam?.();
      return;
    }
    void tekIslem(takipKilidi, onToggleWatchlist);
  };

  // Misafir kontrolü + modal açma tek yerde kalsın diye küçük sarmalayıcılar
  // (web görünümü SALT SUNUM — kendi kuralını bilmez).
  const openRating = () => {
    if (isGuest) {
      notify(t('common:error'), t('common:guestRestrictedMessage', 'Bu işlemi gerçekleştirmek için giriş yapmalısınız.'));
      return;
    }
    setRatingModalVisible(true);
  };
  const openList = () => {
    if (isGuest) {
      notify(t('common:error'), t('common:guestRestrictedMessage', 'Bu işlemi gerçekleştirmek için giriş yapmalısınız.'));
      return;
    }
    setListModalVisible(true);
  };

  return (
    <View style={styles.container}>
      <SekmeBasligi ad={gorunenBaslik(data, i18n.language)} />
      {isDesktopWeb ? (
        <MediaHeroWebView
          type={type}
          data={data}
          poster={poster}
          fragman={fragman}
          userRating={userRating}
          isFavorited={isFavorited}
          hasProgress={!!hasProgress}
          progressPercentage={progressPercentage}
          progressColor={progressColor}
          followStatus={followStatus}
          onBack={handleBack}
          onHome={handleHome}
          onOptions={() => setOptionsModalVisible(true)}
          onOpenRating={openRating}
          onToggleFavorite={handleToggleFavorite}
          onOpenList={openList}
          listede={listede}
          onToggleFollow={handleToggleFollow}
          takipKapali={eklemeKapali} kotaMetni={kotaMetni}
        />
      ) : (
      <>
      {/* BACKDROP */}
      <View style={[styles.backdropContainer, useMobileStyles && nativeStyles.backdropContainer]}>
        {backdrop ? (
          <Image source={{ uri: backdrop }} style={styles.backdropImage} contentFit="cover" transition={300} />
        ) : (
          <View style={styles.backdropPlaceholder} />
        )}
        <LinearGradient
          colors={['transparent', 'rgba(12,29,43,0.8)', MOBILE_PALETTE.background]}
          style={styles.gradientOverlay}
        />
        {/* Geri, ev ve üç nokta: detail/DetayKaydirma.tsx (sayfa kayınca yerinde kalır). */}
      </View>

      {/* FOREGROUND CONTENT */}
      <View style={[styles.contentContainer, { paddingLeft: 16 + insets.left, paddingRight: 16 + insets.right }]}>
        {poster ? (
          <Image source={{ uri: poster }} style={styles.posterImage} contentFit="cover" transition={300} />
        ) : (
          <View style={styles.posterPlaceholder} />
        )}
        
        <View style={styles.textContainer}>
          <Text style={[styles.title, useMobileStyles && nativeStyles.title]} numberOfLines={2}>{gorunenBaslik(data, i18n.language)}</Text>
          <IkincilBaslik yapim={data} style={[styles.ikincilBaslik, useMobileStyles && nativeStyles.muted]} />
          
          <Text style={[styles.meta, useMobileStyles && nativeStyles.muted]}>
            {data.year} 
            {type === 'show' && data.network ? ` • ${data.network}` : ''}
            {type === 'movie' && data.runtime ? ` • ${formatRuntime(data.runtime)}` : ''}
          </Text>

          <Text style={[styles.genres, useMobileStyles && nativeStyles.muted]} numberOfLines={1}>
            {turAdlari(data.genres, t)}
          </Text>

          {/* RATINGS ROW */}
          <View style={styles.ratingsRow}>
            {/* Global Trakt Rating */}
            <View style={[styles.ratingBadge, useMobileStyles && nativeStyles.ratingBadge]}>
              <Star size={14} color={MOBILE_PALETTE.rating} fill={MOBILE_PALETTE.rating} />
              <Text style={[styles.ratingText, useMobileStyles && nativeStyles.ratingText]}>
                {formatRating(data.rating)}
              </Text>
            </View>

            {/* User Rating (Delicate Button) */}
            <TouchableOpacity
              style={[styles.userRatingBadge, useMobileStyles && nativeStyles.userRatingBadge, (userRating !== undefined && userRating !== null) ? nativeStyles.userRatingActive : null]}
              onPress={openRating}
              activeOpacity={0.7}
              hitSlop={{ top: 8, bottom: 8, left: 4, right: 4 }}
            >
              <Star size={14} color={(userRating !== undefined && userRating !== null) ? MOBILE_PALETTE.rating : MOBILE_PALETTE.muted} fill={(userRating !== undefined && userRating !== null) ? MOBILE_PALETTE.rating : "transparent"} />
              <Text style={[styles.userRatingText, useMobileStyles && nativeStyles.muted, (userRating !== undefined && userRating !== null) ? nativeStyles.userRatingTextActive : null]}>
                {(userRating !== undefined && userRating !== null) ? `${formatRating(userRating)}/5` : t('rate')}
              </Text>
            </TouchableOpacity>

            {/* Quick Favorite Button */}
            <TouchableOpacity
              style={[
                styles.userRatingBadge,
                useMobileStyles && nativeStyles.userRatingBadge,
                styles.iconOnlyBadge,
                isFavorited ? { backgroundColor: 'rgba(239, 68, 68, 0.1)', borderColor: 'rgba(239, 68, 68, 0.3)' } : null
              ]}
              activeOpacity={0.7}
              onPress={handleToggleFavorite}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <Heart size={16} color={isFavorited ? "#ef4444" : MOBILE_PALETTE.muted} fill={isFavorited ? "#ef4444" : "transparent"} />
            </TouchableOpacity>

            <HeroListeDugmesi listede={listede} ac={openList}
              style={[styles.userRatingBadge, useMobileStyles && nativeStyles.userRatingBadge, styles.iconOnlyBadge]} />
          </View>
          
          {hasProgress && (
            <View style={styles.progressContainer}>
              <View style={styles.progressBarWrapper}>
                <ProgressBar percentage={progressPercentage} fillColor={progressColor} />
              </View>
              <Text style={[styles.progressText, useMobileStyles && nativeStyles.muted]}>%{Math.round(progressPercentage)}</Text>
            </View>
          )}
        </View>
      </View>

      {/* TAKİP ET (Watchlist) — rozet satırından BİLİNÇLİ OLARAK ayrıldı: 5
          rozetin (Puan/Kullanıcı Puanı/Favori/Takip Et/Listeye Ekle) tek
          satırda sıkışması mobilde karmaşık görünüyordu (proje sahibinin
          ekran görüntüsüyle bildirdiği sorun, bkz. docs/HISTORY.md). Artık
          kendi başına, tam genişlikte, tanınabilir bir aksiyon çubuğu —
          "kişiyi takip et" (Public Profile) butonuyla karışmasın diye hâlâ
          `Bookmark` ikonunu ve farklı bir sayfa bağlamını koruyor. */}
      <View style={[styles.watchlistSection, { paddingLeft: 16 + insets.left, paddingRight: 16 + insets.right }, useMobileStyles && type === 'movie' && nativeStyles.movieActions]}>
        <TouchableOpacity
          style={[styles.watchlistBtn, useMobileStyles && nativeStyles.watchlistBtn, followStatus.isFollowing && nativeStyles.watchlistBtnActive]}
          onPress={handleToggleFollow}
          disabled={eklemeKapali}
          activeOpacity={0.85}
        >
          <Bookmark
            size={18}
            color={followStatus.isFollowing ? MOBILE_PALETTE.text : MOBILE_PALETTE.steel}
            fill={followStatus.isFollowing ? MOBILE_PALETTE.text : 'transparent'}
          />
          <Text style={[styles.watchlistBtnText, useMobileStyles && nativeStyles.watchlistBtnText, followStatus.isFollowing && nativeStyles.watchlistBtnTextActive]}>
            {followStatus.isFollowing ? t('watchlistActive', 'Takip Ediliyor') : t('watchlistAction', 'Takip Et')}
          </Text>
        </TouchableOpacity>
        {useMobileStyles && type === 'movie' && movieWatchAction}
      </View>

      {!!kotaMetni && <Text style={styles.watchlistBtnText}>{kotaMetni}</Text>}

      {/* OVERVIEW */}
      {data.overview && (
        <View style={styles.overviewSection}>
          <ExpandableText text={data.overview} style={[styles.overviewText, useMobileStyles && nativeStyles.overviewText]} limit={150} />
        </View>
      )}

      </>
      )}

      {/* RATING MODAL */}
      <RatingModal
        visible={ratingModalVisible}
        onClose={() => setRatingModalVisible(false)}
        userRating={userRating}
        onRate={handleRate}
        onRemoveRating={handleRemove}
      />

      {/* OPTIONS MODAL */}
      <OptionsModal
        visible={optionsModalVisible}
        onClose={() => setOptionsModalVisible(false)}
        type={type}
        data={data}
        // İlerleme de izleme kaydıdır: iki dilim anlık ayrışırsa «sil» satırı kaybolmasın.
        durum={deriveFollowStatus({ isWatchlisted, isWatched: isWatched || !!hasProgress, isDropped: isHidden })}
        onHideFromProgress={birakYaDaDevam}
        onDeleteFromHistory={onDeleteFromHistory}
        onRewatch={onRewatch}
        onFragman={fragman ? () => fragmanAc(fragman, gorunenBaslik(data, i18n.language)) : undefined}
        inceleme={inceleme}
        liste={{ ac: openList, listede }}
      />

      {/* Modal da koşullu: rozeti gizleyip modalı bırakmak, `openList`e
          ulaşan başka bir yol çıktığında sessizce çalışmayan bir ekran
          açardı. */}
      <AddToListModal visible={listModalVisible} onClose={() => setListModalVisible(false)} mediaId={mediaId} mediaType={type} />
    </View>
  );
}
