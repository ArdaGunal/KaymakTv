import React, { useEffect, useMemo, useState, memo } from 'react';
import { useTranslation } from 'react-i18next';
import { View, Text, StyleSheet, ActivityIndicator, ViewStyle, StyleProp } from 'react-native';
import { Image, ImageStyle } from 'expo-image';
import { getShowPoster, getMoviePoster, peekPosterCache } from '../services/tmdbApi';
import { dilKodu } from '../locales/diller';

interface MediaPosterProps {
  tmdbId?: number;
  type?: 'show' | 'movie';
  title?: string;
  catalogPoster?: string | null;
  style?: StyleProp<ImageStyle | ViewStyle>;
  placeholderTextLines?: number;
  /** Afiş yoksa ya da inmediyse çizilecek içerik (masaüstü web kartı). Verilmezse hiçbir şey değişmez. */
  yedek?: React.ReactNode;
}

// Izgara/liste ekranlarında hücreler kaydırma sırasında sürekli mount/unmount
// olur (virtualization). Önbellekte olan bir posteri senkron kontrol etmeden
// önce isLoading'i true yapmak, her yeniden mount'ta bir "spinner flaşı"na
// sebep oluyordu — özellikle listenin sonunda hızlı geri-sekmede (overscroll)
// onlarca hücre birden yeniden mount olunca "habire yükleniyor" hissi veriyordu.
const initialStateFor = (tmdbId: number | undefined, type: 'show' | 'movie', dil: string) => {
  if (!tmdbId) return { imageUrl: null, isLoading: false };
  const cached = peekPosterCache(type, tmdbId, dil);
  if (cached.hit) return { imageUrl: cached.url, isLoading: false };
  return { imageUrl: null, isLoading: true };
};

const MediaPoster = memo(({ tmdbId, type = 'show', title, catalogPoster, style, placeholderTextLines = 2, yedek }: MediaPosterProps) => {
  const { t, i18n } = useTranslation('common');
  const dil = dilKodu(i18n.language);
  const kapsam = useMemo(() => ({}), [tmdbId, type, catalogPoster, dil]);
  const [state, setState] = useState<{ kapsam: object; imageUrl: string | null; isLoading: boolean }>();
  const { imageUrl: varsayilanAfis, isLoading: varsayilanYukleniyor } =
    state?.kapsam === kapsam ? state : initialStateFor(tmdbId, type, dil);

  const imageUrl = catalogPoster === undefined ? varsayilanAfis : catalogPoster;
  const isLoading = catalogPoster === undefined && varsayilanYukleniyor;
  const [inmeyen, setInmeyen] = useState<string | null>(null);

  useEffect(() => {
    if (catalogPoster !== undefined || !tmdbId) return;
    let isMounted = true;

    // Önbellekte zaten varsa (senkron isabet), ağa hiç gitmeden anında göster.
    const ilk = initialStateFor(tmdbId, type, dil);
    if (!ilk.isLoading) {
      setState({ kapsam, ...ilk });
      return;
    }

    const fetchImage = async () => {
      try {
        const url = type === 'show' ? await getShowPoster(tmdbId, dil) : await getMoviePoster(tmdbId, dil);

        if (isMounted) {
          setState({ kapsam, imageUrl: url, isLoading: false });
        }
      } catch (err) {
        // Hata sessizce yutulabilir, yedek UI (placeholder) gösterilecek
        if (isMounted) setState({ kapsam, imageUrl: null, isLoading: false });
      }
    };

    fetchImage();

    return () => {
      isMounted = false;
    };
  }, [kapsam]);

  if (yedek !== undefined && !isLoading && (!imageUrl || inmeyen === imageUrl)) return <>{yedek}</>;
  if (yedek !== undefined && !imageUrl) return null;

  // Yükleniyorsa ve henüz URL yoksa (İskelet/Yükleniyor görünümü)
  if (isLoading && !imageUrl) {
    return (
      <View style={[styles.placeholder, style]}>
        <ActivityIndicator color="#e50914" size="small" />
      </View>
    );
  }

  // Resim URL'i bulunduysa expo-image ile göster
  if (imageUrl) {
    return (
      <Image
        key={catalogPoster === undefined ? dil : undefined}
        source={imageUrl}
        style={style as any}
        contentFit="cover"
        transition={250}
        cachePolicy="disk" // expo-image caching
        onError={yedek === undefined ? undefined : () => setInmeyen(imageUrl)}
      />
    );
  }

  // tmdbId yoksa veya resim bulunamadıysa (Fallback)
  return (
    <View style={[styles.placeholder, style]}>
      <Text style={styles.placeholderText} numberOfLines={placeholderTextLines} ellipsizeMode="tail">
        {title || t('untitled', 'İsimsiz')}
      </Text>
    </View>
  );
});

export default MediaPoster;

const styles = StyleSheet.create({
  placeholder: {
    backgroundColor: '#1f1f1f',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 8,
  },
  placeholderText: {
    color: '#888',
    fontSize: 12,
    textAlign: 'center',
    fontWeight: '600',
  }
});
