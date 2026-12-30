import React, { memo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Check, Plus, Star } from '../icons';
import { useLibrarySelector } from '../../context/LibraryContext';
import { useListeyeEkle } from '../../hooks/useListeyeEkle';
import { getMediaFollowStatus } from '../../utils/followStatus';
import { formatRating } from '../../utils/formatRating';
import { gorunenBaslik } from '../../utils/gorunenBaslik';
import { generateMediaSlug } from '../../utils/slugHelper';
import { MOBILE_PALETTE } from '../../constants/mobilePalette';
import AfisKarti, { TIK_DUGMESI } from './AfisKarti';

/** Keşfet afişi: altında ad ve yıl, köşede puan; + fareyle çıkar, listedeki yapımda ✓ hep durur. */
function KesfetAfisi({ tur, media }: { tur: 'show' | 'movie'; media: any }) {
  const { t, i18n } = useTranslation('media');
  const kutuphane = useLibrarySelector((s) => ({
    watchlistShows: s.watchlistShows,
    watchlistMovies: s.watchlistMovies,
    watchedShows: s.watchedShows,
    watchedMovies: s.watchedMovies,
    hiddenShowIds: s.hiddenShowIds,
    hiddenMovieIds: s.hiddenMovieIds,
  }));
  const id = media.ids.trakt;
  const { isWatchlisted, isWatched, isFollowing } = getMediaFollowStatus(id, tur, kutuphane);
  const ekle = useListeyeEkle({ media, type: tur, isWatchlisted, isWatched });
  const ad = gorunenBaslik(media, i18n.language);
  const Simge = isFollowing ? Check : Plus;

  return (
    <AfisKarti
      tur={tur}
      id={id}
      tmdbId={media.ids.tmdb}
      ad={ad}
      yil={media.year}
      adres={`/${tur}/${generateMediaSlug(id, media.ids.slug, media.title)}?tmdbId=${media.ids.tmdb || ''}` as any}
      kose={media.rating ? (
        <View style={styles.puan}>
          <Star size={13} color={MOBILE_PALETTE.rating} fill={MOBILE_PALETTE.rating} />
          <Text style={styles.puanMetni}>{formatRating(media.rating)}</Text>
        </View>
      ) : null}
      dugmeHep={isFollowing}
      dugme={(
        <Pressable
          role="button"
          aria-label={`${ad}: ${isWatched ? t('followingAction') : t(isWatchlisted ? 'removeFromWatchlist' : 'addToWatchlist')}`}
          disabled={isWatched}
          style={[styles.dugme, isFollowing && styles.takipte]}
          onPress={() => void ekle()}
        >
          <Simge size={21} color={isFollowing ? '#34d399' : '#ffffff'} strokeWidth={3} />
        </Pressable>
      )}
    />
  );
}

export default memo(KesfetAfisi);

const styles = StyleSheet.create({
  puan: { flexDirection: 'row', alignItems: 'center', gap: 5, borderRadius: 7, paddingHorizontal: 8, paddingVertical: 4, backgroundColor: 'rgba(7,16,27,0.85)' },
  puanMetni: { color: MOBILE_PALETTE.rating, fontSize: 14, fontWeight: '700' },
  dugme: { ...TIK_DUGMESI, alignItems: 'center', justifyContent: 'center' },
  takipte: { backgroundColor: 'rgba(6,50,40,0.92)', borderColor: '#10b981' },
});
