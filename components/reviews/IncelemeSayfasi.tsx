import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, RefreshControl, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { MOBILE_PALETTE } from '../../constants/mobilePalette';
import { useAuth } from '../../context/AuthContext';
import type { IncelemeSiralama } from '../../features/feed/services/feedApi';
import { useAppBack } from '../../hooks/useAppBack';
import { useIncelemeListesi } from '../../hooks/useIncelemeListesi';
import { useIncelemeYapimi, type IncelemeTuru } from '../../hooks/useIncelemeYapimi';
import { useMediaReviews } from '../../hooks/useMediaReviews';
import { useYapimPuani } from '../../hooks/useYapimPuani';
import { AlertTriangle, ChevronLeft, SlidersHorizontal } from '../icons';
import IncelemeKarti from './IncelemeKarti';
import IncelemeSirala from './IncelemeSirala';
import MediaCommentsSection from './MediaCommentsSection';
import { styles as ortak } from './mediaComments.styles';

const TURLER: Record<string, 'dizi' | 'film' | 'bolum'> = { show: 'dizi', movie: 'film', episode: 'bolum' };
const tek = (x: string | string[] | undefined) => (Array.isArray(x) ? x[0] : x) || undefined;
const DOKUNMA_PAYI = { top: 8, bottom: 8, left: 8, right: 8 };

/** Bir yapımın bütün incelemeleri: «Tümünü gör» (mobil uygulama ve dar web). Kendi incelemem hep en üstte. */
export default function IncelemeSayfasi() {
  const p = useLocalSearchParams<{ tur: string; id: string; tmdbId?: string; yorum?: string }>();
  const tur = (tek(p.tur) ?? '') in TURLER ? (tek(p.tur) as IncelemeTuru) : 'show';
  const { t } = useTranslation(['media', 'common']);
  const router = useRouter();
  const geri = useAppBack();
  const insets = useSafeAreaInsets();
  const { isGuest } = useAuth();
  const [siralama, setSiralama] = useState<IncelemeSiralama>('yeni');
  const [siralaAcik, setSiralaAcik] = useState(false);

  const { mediaId, mediaType, episodeNumber, ad, yayinAdi, tmdbId, puanHedefi } = useIncelemeYapimi(tur, tek(p.id) ?? '', tek(p.tmdbId));
  const puan = useYapimPuani(puanHedefi);
  const benim = useMediaReviews({ mediaId, mediaType, mediaTitle: yayinAdi, tmdbId, episodeNumber, yalnizKendi: true });
  const liste = useIncelemeListesi({ mediaId, mediaType, episodeNumber, siralama, odakId: tek(p.yorum) });
  const kartlar = liste.kartlar.filter((k) => k.id !== benim.myReview?.id && k.user.id !== benim.kullanici);

  const [vurgu, setVurgu] = useState(true);
  useEffect(() => {
    if (!liste.odakId) return undefined;
    const z = setTimeout(() => setVurgu(false), 3500);
    return () => clearTimeout(z);
  }, [liste.odakId]);

  // Yanıt sayfasından dönünce yalnız o kart okunur; kaydırma yeri bozulmaz.
  const gidilen = useRef<string | null>(null);
  const tazele = useRef(liste.kartiTazele);
  tazele.current = liste.kartiTazele;
  useFocusEffect(useCallback(() => {
    const id = gidilen.current;
    gidilen.current = null;
    if (id) void tazele.current(id);
  }, []));
  const yanitAc = (id: string, yanitVar: boolean) => {
    gidilen.current = id;
    router.push((`/activity/${id}` + (yanitVar ? '' : '?yorum=1')) as any);
  };

  const [cekiliyor, setCekiliyor] = useState(false);
  const cek = async () => {
    setCekiliyor(true);
    await Promise.all([liste.yenile(), benim.refresh(true)]);
    setCekiliyor(false);
  };

  const hata = (onPress: () => void) => (
    <View style={ortak.errorBox}>
      <AlertTriangle size={15} color="#f87171" />
      <Text style={ortak.errorText}>{t('reviewsError')}</Text>
      <TouchableOpacity onPress={onPress} style={ortak.retryBtn} activeOpacity={0.8} accessibilityRole="button">
        <Text style={ortak.retryText}>{t('common:retry')}</Text>
      </TouchableOpacity>
    </View>
  );
  const bos = isGuest ? null
    : liste.hasError ? hata(() => void liste.yenile())
      : liste.isLoading || benim.isLoading ? <ActivityIndicator size="small" color={MOBILE_PALETTE.steel} style={ortak.loader} />
        : benim.myReview || benim.kendiOkunamadi ? null
          : <Text style={ortak.emptyText}>{t('incelemeIlk')}</Text>;
  const son = !kartlar.length ? null
    : liste.devamHatasi ? hata(() => void liste.devam())
      : liste.devamYolda ? <ActivityIndicator size="small" color={MOBILE_PALETTE.steel} style={ortak.loader} /> : null;

  return (
    <View style={styles.sayfa}>
      <View style={[styles.ust, { paddingTop: (insets.top || 12) + 4 }]}>
        <TouchableOpacity onPress={geri} hitSlop={DOKUNMA_PAYI} style={styles.dugme} accessibilityRole="button" accessibilityLabel={t('common:back')}>
          <ChevronLeft size={24} color={MOBILE_PALETTE.text} />
        </TouchableOpacity>
        <View style={styles.basliklar}>
          <Text style={styles.baslik} numberOfLines={1} accessibilityRole="header">{t('kaymakReviewsTitle')}</Text>
          {!!ad && <Text style={styles.yapim} numberOfLines={1}>{ad}</Text>}
        </View>
        {!isGuest && (
          <TouchableOpacity onPress={() => setSiralaAcik(true)} hitSlop={DOKUNMA_PAYI} activeOpacity={0.8}
            style={[styles.dugme, styles.sirala, siralama !== 'yeni' && styles.siralaSecili]}
            accessibilityRole="button" accessibilityLabel={t('incelemeSirala')}>
            <SlidersHorizontal size={18} color={siralama !== 'yeni' ? MOBILE_PALETTE.background : MOBILE_PALETTE.text} />
          </TouchableOpacity>
        )}
      </View>

      <FlatList
        data={kartlar}
        keyExtractor={(k) => k.id}
        style={styles.liste}
        contentContainerStyle={[styles.icerik, { paddingBottom: insets.bottom + 24 }]}
        keyboardShouldPersistTaps="handled"
        ListHeaderComponent={
          <MediaCommentsSection yalnizBenim writeActionVariant="input" bolumSayfasi={tur === 'episode'}
            yapim={{ ad, tur: TURLER[tur] }} puan={puan} reviewsState={benim} />
        }
        ListEmptyComponent={bos}
        ListFooterComponent={son}
        renderItem={({ item }) => (
          <View style={item.id === liste.odakId && [ortak.focusKart, vurgu && ortak.focusKartOn]}>
            <IncelemeKarti
              review={item}
              isOwn={false}
              puan={item.rating}
              onToggleLike={() => void liste.begen(item.id)}
              onYanit={() => yanitAc(item.id, item.commentCount > 0)}
              onEngellendi={() => void liste.yenile()}
            />
          </View>
        )}
        onEndReachedThreshold={0.6}
        onEndReached={() => { if (!liste.devamHatasi) void liste.devam(); }}
        refreshControl={isGuest ? undefined : <RefreshControl refreshing={cekiliyor} onRefresh={cek} tintColor={MOBILE_PALETTE.steel} />}
      />

      <IncelemeSirala acik={siralaAcik} secili={siralama} sec={setSiralama} kapat={() => setSiralaAcik(false)} />
    </View>
  );
}

const styles = StyleSheet.create({
  sayfa: { flex: 1, backgroundColor: MOBILE_PALETTE.background },
  ust: {
    flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingBottom: 10,
    width: '100%', maxWidth: 680, alignSelf: 'center',
  },
  dugme: { width: 38, height: 38, alignItems: 'center', justifyContent: 'center' },
  sirala: { borderRadius: 11, borderWidth: 1, borderColor: MOBILE_PALETTE.border, backgroundColor: MOBILE_PALETTE.surface, marginRight: 4 },
  siralaSecili: { backgroundColor: MOBILE_PALETTE.steel, borderColor: MOBILE_PALETTE.steel },
  basliklar: { flex: 1 },
  baslik: { color: MOBILE_PALETTE.text, fontSize: 18, fontWeight: '700' },
  yapim: { color: MOBILE_PALETTE.muted, fontSize: 12, marginTop: 1 },
  liste: { flex: 1 },
  icerik: { gap: 10, paddingHorizontal: 16, paddingTop: 6, width: '100%', maxWidth: 680, alignSelf: 'center' },
});
