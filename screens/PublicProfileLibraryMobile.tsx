import React, { useCallback, useMemo, useState } from 'react';
import { FlatList, Platform, RefreshControl, StatusBar, StyleSheet, Text, TouchableOpacity, useWindowDimensions, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { ChevronLeft } from '../components/icons';
import LibraryGridItem from '../components/library/LibraryGridItem';
import PosterGridSkeleton from '../components/skeletons/PosterGridSkeleton';
import { nativeColor } from '../constants/mobilePalette';
import { useBlockState } from '../features/feed/hooks/useBlockState';
import BlockedProfileLock from '../features/feed/components/BlockedProfileLock';
import PrivateProfileLock from '../features/publicProfile/components/PrivateProfileLock';
import MisafirNotu from '../features/publicProfile/components/MisafirNotu';
import ProfilBosNotu from '../features/publicProfile/components/ProfilBosNotu';
import type { IzlenenTuru } from '../features/publicProfile/components/ProfilIzledikleri';
import { useBaskasininIzledikleri } from '../features/publicProfile/hooks/useBaskasininIzledikleri';
import { useMisafirProfil } from '../features/publicProfile/hooks/useMisafirProfil';
import { usePublicProfileIdentity } from '../features/publicProfile/hooks/usePublicProfileIdentity';
import { useAppBack } from '../hooks/useAppBack';
import type { YapimKarti } from '../utils/izlenenKart';
import { generateMediaSlug } from '../utils/slugHelper';

const BOSLUK = 8;
// Sütun sayısı SABİT (FlatList çalışırken değiştirilemez); geniş ekranda ızgara ortalanır.
const SUTUN = 3;
const EN_GENIS = 720;

const BASLIK: Record<IzlenenTuru, string> = { shows: 'media:shows', movies: 'media:movies', ortak: 'media:ortakYapimlar' };

/**
 * Başkasının «Tümünü Gör» ızgarası: Diziler, Filmler ya da ortak yapımlar.
 * Doğrudan adresle de açılabildiği için gizlilik burada da kendi başına sorulur.
 */
export default function PublicProfileLibraryMobile() {
  const params = useLocalSearchParams<{ slug: string; type?: string }>();
  const username = (Array.isArray(params.slug) ? params.slug[0] : params.slug) ?? null;
  const tur: IzlenenTuru = params.type === 'movies' || params.type === 'ortak' ? params.type : 'shows';
  const router = useRouter();
  const geri = useAppBack();
  const insets = useSafeAreaInsets();
  const { t } = useTranslation(['media', 'feed']);
  const { width } = useWindowDimensions();

  const { kaymakProfil, traktSlug, gizliKilitli, isLoading, error, yenile: kimligiYenile } = usePublicProfileIdentity(username);
  const { misafir } = useMisafirProfil();
  const { isBlockedEitherWay, okundu: engelOkundu } = useBlockState(kaymakProfil?.profile.userId ?? null);
  const izledikleri = useBaskasininIzledikleri(gizliKilitli || isBlockedEitherWay || !engelOkundu ? null : traktSlug);
  const { yenile: izledikleriniYenile } = izledikleri;
  const kaynak = tur === 'ortak'
    ? { kartlar: izledikleri.ortaklar, yukleniyor: izledikleri.yukleniyor, hata: izledikleri.hata }
    : { ...izledikleri[tur === 'shows' ? 'diziler' : 'filmler'], hata: izledikleri.hata };

  const [yenileniyor, setYenileniyor] = useState(false);
  const yenile = useCallback(async () => {
    setYenileniyor(true);
    try {
      await Promise.all([kimligiYenile(), izledikleriniYenile()]);
    } finally {
      setYenileniyor(false);
    }
  }, [kimligiYenile, izledikleriniYenile]);

  const olcu = useMemo(() => {
    const kartG = Math.round((Math.min(width, EN_GENIS) - BOSLUK * (SUTUN + 1)) / SUTUN);
    const kartY = Math.round(kartG * 1.5);
    return { kartG, kartY, satirY: kartY + BOSLUK, stil: [styles.kart, { width: kartG, height: kartY }] };
  }, [width]);

  const ac = useCallback((yapim: YapimKarti) => {
    if (!yapim.id) return;
    router.push(`/${yapim.tur}/${generateMediaSlug(yapim.id, undefined, yapim.title)}?tmdbId=${yapim.tmdbId || ''}`);
  }, [router]);

  const ciz = useCallback(({ item }: { item: YapimKarti }) => (
    <LibraryGridItem
      item={item}
      type={item.tur === 'show' ? 'shows' : 'movies'}
      cardStyle={olcu.stil}
      onPress={ac as (oge: { id: number | undefined }) => void}
      yuzde={0}
      renk=""
      // Ortaklar ızgarasında hepsini izledim: işaret bilgi taşımaz.
      sendeVar={tur !== 'ortak' && item.sendeVar}
    />
  ), [olcu.stil, ac, tur]);

  const baslik = t(BASLIK[tur]);
  const { kartlar } = kaynak;

  const govde = misafir ? (
    <MisafirNotu konu="misafirIzledikleri" />
  ) : isLoading || !engelOkundu || kaynak.yukleniyor ? (
    <View style={styles.izgara}>
      <PosterGridSkeleton columns={SUTUN} cardWidth={olcu.kartG} cardHeight={olcu.kartY} paddingHorizontal={BOSLUK} gap={BOSLUK} />
    </View>
  ) : error ? (
    <ProfilBosNotu metin={t(error === 'not_found' ? 'feed:publicProfileNotFound' : 'feed:publicProfileLoadError')} onTekrar={error === 'not_found' ? undefined : yenile} />
  ) : isBlockedEitherWay ? (
    <BlockedProfileLock />
  ) : gizliKilitli ? (
    <PrivateProfileLock />
  ) : kartlar.length === 0 ? (
    kaynak.hata
      ? <ProfilBosNotu metin={t('media:izledikleriOkunamadi')} onTekrar={yenile} />
      : <ProfilBosNotu konu="izleme" metin={t(izledikleri.kapali ? 'media:izledikleriKapali' : tur === 'ortak' ? 'media:ortakYapimYok' : 'media:izledikleriBos')} />
  ) : (
    <FlatList
      data={kartlar}
      keyExtractor={(yapim) => yapim.key}
      renderItem={ciz}
      numColumns={SUTUN}
      style={styles.izgara}
      contentContainerStyle={[styles.izgaraIci, { paddingBottom: insets.bottom + 40 }]}
      // `index` SATIR sırasıdır (numColumns > 1 iken FlatList satır satır verir).
      getItemLayout={(_veri, satir) => ({ length: olcu.satirY, offset: BOSLUK + olcu.satirY * satir, index: satir })}
      refreshControl={<RefreshControl refreshing={yenileniyor} onRefresh={yenile} tintColor={nativeColor('text', '#ffffff')} />}
      removeClippedSubviews={Platform.OS === 'android'}
      initialNumToRender={12}
      maxToRenderPerBatch={9}
      windowSize={7}
    />
  );

  return (
    <View style={[styles.ekran, { paddingTop: insets.top }]}>
      <StatusBar barStyle="light-content" />
      <View style={styles.ustSatir}>
        <TouchableOpacity style={styles.geri} onPress={geri} accessibilityRole="button" accessibilityLabel={t('media:goBack')}>
          <ChevronLeft size={28} color={nativeColor('text', '#ffffff')} />
        </TouchableOpacity>
        <Text style={styles.baslik} numberOfLines={1} accessibilityRole="header">{baslik}</Text>
        <View style={styles.denge} />
      </View>
      {govde}
    </View>
  );
}

// Üst satır kendi «Tümünü Gör» ekranımla (`LibraryMobile`) aynı ölçülerde.
const styles = StyleSheet.create({
  ekran: { flex: 1, backgroundColor: nativeColor('background', '#0a0a0a') },
  ustSatir: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: nativeColor('surface', '#171717'),
  },
  geri: { padding: 4, marginLeft: -4 },
  baslik: { color: nativeColor('text', '#ffffff'), fontSize: 20, fontWeight: 'bold', flexShrink: 1 },
  denge: { width: 28 },
  izgara: { flex: 1, width: '100%', maxWidth: EN_GENIS, alignSelf: 'center' },
  izgaraIci: { paddingHorizontal: BOSLUK / 2, paddingTop: BOSLUK },
  kart: {
    margin: BOSLUK / 2,
    borderRadius: 10,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: nativeColor('border', '#22304A'),
    backgroundColor: nativeColor('surface', '#172033'),
  },
});
