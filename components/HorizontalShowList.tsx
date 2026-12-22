import { nativeColor } from '../constants/mobilePalette';
import { PROGRESS_BAR_COLOR } from '../constants/progressBarColors';
import { useTranslation } from 'react-i18next';
import React, { memo, useCallback } from 'react';
import { View, Text, FlatList, TouchableOpacity, StyleSheet, Platform } from 'react-native';
import { useRouter } from 'expo-router';
import MediaPoster from './MediaPoster';
import ProgressBar from './ProgressBar';
import { generateMediaSlug } from '../utils/slugHelper';
import { getProgressBarColor } from '../utils/progressBarColor';
import { useLibrarySelector } from '../context/LibraryContext';
import { useShowProgressStatuses } from '../hooks/useTrackingShows';
import SectionHeader from './profile/SectionHeader';
import SendeVarRozeti from './profile/SendeVarRozeti';
import {
  POSTER_CARD_WIDTH as CARD_WIDTH,
  POSTER_CARD_HEIGHT as CARD_HEIGHT,
  CARD_GAP as GAP,
  SECTION_PADDING_H,
  SECTION_SPACING,
  seritKayar,
} from './profile/profileMetrics';
import { gorunenBaslik } from '../utils/gorunenBaslik';

interface HorizontalShowListProps {
  title: string;
  titleIcon?: React.ReactNode;
  /** Başlık rozetinin rengi — `titleIcon` verildiğinde onunla uyumlu olmalı. */
  titleTint?: string;
  data: any[];
  /** Başkasının profilinde `false`: çubuk BENİM ilerlememdir, onunki sanılırdı. */
  ilerlemeGoster?: boolean;
  onShowAll?: () => void;
  seeAllLabel?: string;
  /** Rafın türü; karışık rafta kart kendi türünü taşır (`item.tur`). */
  type?: 'show' | 'movie' | 'list';
}

const keyExtractor = (item: any, index: number) => `${item.id}-${index}`;

// Sabit kart boyutu bilindiği için FlatList ölçüm yapmadan direkt konumlandırır.
const getItemLayout = (_data: any, index: number) => ({
  length: CARD_WIDTH + GAP,
  offset: (CARD_WIDTH + GAP) * index,
  index,
});

/**
 * 🔴 ABONELİK LİSTE DÜZEYİNDE, KART BAŞINA DEĞİL (§C17.1).
 *
 * `ShowCard.tsx`'in başındaki ders birebir geçerli: orada tam context
 * aboneliği listedeki HER kartı her store değişiminde yeniden çizdiriyordu ve
 * keşfet kaydırmasındaki takılmanın kaynağı buydu. Burada iki alana bir kez
 * abone olunuyor; `renderCard` yalnızca hazır haritadan okuyor.
 */
const ilerlemeSecici = (s: any) => ({
  showProgressMap: s.showProgressMap,
  hiddenShowIds: s.hiddenShowIds,
});

const HorizontalShowList = memo(({
  title,
  titleIcon,
  titleTint,
  data,
  ilerlemeGoster = true,
  onShowAll,
  seeAllLabel,
  type = 'show',
}: HorizontalShowListProps) => {
  const router = useRouter();
  const { t, i18n } = useTranslation('media');
  const { showProgressMap, hiddenShowIds } = useLibrarySelector(ilerlemeSecici);
  const progressStatuses = useShowProgressStatuses(ilerlemeGoster && type === 'show');

  const handleCardPress = useCallback((item: any) => {
    const traktId = item.rawTraktId || item.id || item.show?.ids?.trakt || item.movie?.ids?.trakt;
    const tmdbId = item.tmdbId || item.show?.ids?.tmdb || item.movie?.ids?.tmdb || '';
    const itemTitle = item.title || item.show?.title || item.movie?.title;
    const itemSlug = item.slug || item.show?.ids?.slug || item.movie?.ids?.slug;

    if (type === 'list') {
      router.push(`/list/${traktId}?name=${encodeURIComponent(item.title)}`);
    } else if (traktId) {
      const slug = generateMediaSlug(traktId, itemSlug, itemTitle);
      router.push(`/${item.tur ?? type}/${slug}?tmdbId=${tmdbId}`);
    }
  }, [type, router]);

  const renderCard = useCallback(({ item }: { item: any }) => {
    // ── İLERLEME ÇUBUĞU (§C17.1) ──────────────────────────────────────────
    // Kullanıcı raporu (2026-09-12): *"profil kısmındaki dizilerin altında
    // küçük ilerleme çubuğu vardı… o yok oldu."* Bileşen hiç kaybolmamıştı:
    // çubuğu `ShowCard` taşıyor ve o keşfet/akış ekranlarında kullanılıyor;
    // profil ise poster-only olan bu listeye geçmişti.
    //
    // Kaynağa göre kimlik farklı yerde durabiliyor (`handleCardPress`'in
    // aynı savunması) — hepsini dene, bulamazsan çubuk hiç çizilmez.
    const traktId = item.rawTraktId ?? item.show?.ids?.trakt ?? item.ids?.trakt ?? item.traktId ?? item.id;
    const ilerleme = ilerlemeGoster && type === 'show' && traktId ? showProgressMap?.[traktId] : null;
    const varMi = !!ilerleme && ilerleme.aired > 0 && ilerleme.completed > 0;
    const yuzde = varMi ? (ilerleme.completed / ilerleme.aired) * 100 : 0;
    const bitti = varMi && ilerleme.completed >= ilerleme.aired;
    const birakildi = !!traktId && !!hiddenShowIds?.includes?.(traktId);
    const durum = progressStatuses.get(traktId);
    const varsayilanRenk = Platform.OS === 'web' ? undefined : PROGRESS_BAR_COLOR.paused;

    return (
      <TouchableOpacity
        style={styles.card}
        activeOpacity={0.7}
        onPress={() => handleCardPress(item)}
      >
        {type === 'list' ? (
          <View style={[styles.poster, styles.listPosterFallback]}>
            <Text style={styles.listPosterText}>{item.title}</Text>
          </View>
        ) : (
          <MediaPoster
            tmdbId={item.tmdbId || item.show?.ids?.tmdb || item.movie?.ids?.tmdb}
            type={(item.tur ?? type) as 'show' | 'movie'}
            title={gorunenBaslik(item.show || item.movie || item, i18n.language)}
            style={styles.poster}
          />
        )}
        {item.sendeVar && <SendeVarRozeti />}
        {varMi && (
          <ProgressBar
            percentage={yuzde}
            fillColor={getProgressBarColor(birakildi, bitti, varsayilanRenk, durum)}
            style={styles.ilerleme}
          />
        )}
      </TouchableOpacity>
    );
  }, [type, ilerlemeGoster, handleCardPress, showProgressMap, hiddenShowIds, progressStatuses, i18n.language]);

  if (!data || data.length === 0) {
    return null; // Eğer veri yoksa kategoriyi hiç gösterme
  }

  return (
    <View style={styles.container}>
      <SectionHeader
        title={title}
        icon={titleIcon}
        iconTint={titleTint}
        onSeeAll={onShowAll}
        seeAllLabel={seeAllLabel ?? t('seeAll', 'Tümünü Gör')}
      />

      {/* Yatay Liste (FlatList ile optimize edildi, yüzlerce resimde kasmaması için) */}
      <FlatList
        data={data}
        keyExtractor={keyExtractor}
        horizontal
        nestedScrollEnabled={seritKayar(data.length)}
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.listContent}
        renderItem={renderCard}
        getItemLayout={getItemLayout}
        initialNumToRender={5}
        maxToRenderPerBatch={5}
        windowSize={3}
        removeClippedSubviews={Platform.OS !== 'web'}
      />
    </View>
  );
});

export default HorizontalShowList;

const styles = StyleSheet.create({
  container: {
    marginBottom: SECTION_SPACING,
  },
  listContent: {
    paddingHorizontal: SECTION_PADDING_H,
    gap: GAP, // FlatList 'gap' destekler (React Native >= 0.71) — getItemLayout ile senkron
  },
  card: {
    width: CARD_WIDTH,
    height: CARD_HEIGHT,
    borderRadius: 8,
    overflow: 'hidden',
    backgroundColor: nativeColor('surface', '#172033'),
    elevation: 3,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.3,
    shadowRadius: 3,
  },
  poster: {
    width: '100%',
    height: '100%',
  },
  placeholder: {
    width: '100%',
    height: '100%',
    backgroundColor: nativeColor('border', '#2A364F'),
    justifyContent: 'center',
    alignItems: 'center',
    padding: 8,
  },
  placeholderText: {
    color: nativeColor('muted', '#a3a3a3'),
    fontSize: 12,
    textAlign: 'center',
    fontWeight: '600',
  },
  listPosterFallback: {
    backgroundColor: nativeColor('raised', '#1e293b'),
    justifyContent: 'center',
    alignItems: 'center',
    padding: 10,
    borderWidth: 1,
    borderColor: nativeColor('border', '#334155'),
  },
  // 🔴 MUTLAK KONUM, POSTERİN DİBİNDE — `ShowCard`'daki `progressBar` ile AYNI.
  //
  // İlk denemede `marginTop: 6` ile posterin ALTINA konmuştu ve cihazda HİÇ
  // görünmedi (kullanıcı raporu, 2026-09-12). Sebep: `styles.card` SABİT
  // yükseklikte (`height: CARD_HEIGHT`) ve `overflow: 'hidden'`; poster o
  // yüksekliğin %100'ünü kaplıyor. Akış içinde eklenen çubuk kartın dışına
  // taşıyor ve KIRPILIYOR — yani çiziliyordu ama görünmüyordu.
  // 🎓 Sabit yükseklikli + `overflow: hidden` bir kaba akışla eleman eklemek
  // sessizce kaybolur; bindirme (absolute) tek doğru yol.
  ilerleme: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
  },
  listPosterText: {
    color: '#fff',
    fontSize: 14,
    fontWeight: 'bold',
    textAlign: 'center',
  }
});
