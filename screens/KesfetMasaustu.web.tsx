import React, { useCallback, useEffect } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useIsFocused } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import { sonucSayisiMetni, type SearchTabType } from '../components/SearchTabs';
import AfisIzgarasi from '../components/masaustu/AfisIzgarasi';
import KesfetAfisi from '../components/masaustu/KesfetAfisi';
import ListeDevami, { HataNotu } from '../components/masaustu/ListeDevami';
import MasaustuIskelet from '../components/masaustu/MasaustuIskelet';
import MasaustuSayfa from '../components/masaustu/MasaustuSayfa';
import YukariCik from '../components/masaustu/YukariCik';
import { TON } from '../components/masaustu/olculer';
import { MOBILE_PALETTE } from '../constants/mobilePalette';
import { useExplore } from '../hooks/useExplore';
import { useSekmeYeri } from '../hooks/useSekmeYeri';
import { useUstAramaStore } from '../store/ustAramaStore';

/** Yazı durunca aranır; her harfte istek gitmez. */
const ARAMA_BEKLEMESI_MS = 400;

/** Trakt sayfaları üst üste binebilir: aynı yapım ikinci kez çizilmez. */
const kartlar = (liste: any[], tur: SearchTabType) => {
  const gorulen = new Set<number>();
  return liste.flatMap((oge) => {
    const media = oge?.[tur];
    const id = media?.ids?.trakt;
    if (!id || gorulen.has(id)) return [];
    gorulen.add(id);
    return [{ id: id as number, media }];
  });
};

/** Keşfet · masaüstü web (≥1024). Arama üst çubuktan gelir; veri telefonla aynı kancadan. */
export default function KesfetMasaustu() {
  const { t } = useTranslation(['media', 'navigation', 'common']);
  const router = useRouter();
  const k = useExplore();
  const { activeTab: tur, setActiveTab, setSearchQuery, isSearching } = k;
  const odakta = useIsFocused();
  const metin = useUstAramaStore((s) => s.metin).trim();
  const yer = useSekmeYeri(`${isSearching ? k.searchQuery : ''}:${tur}`);

  // Başka sayfadayken yazılan, Keşfet'e gelince aranır.
  useEffect(() => {
    if (!odakta || metin === k.searchQuery) return undefined;
    const s = setTimeout(() => setSearchQuery(metin), metin ? ARAMA_BEKLEMESI_MS : 0);
    return () => clearTimeout(s);
  }, [odakta, metin, k.searchQuery, setSearchQuery]);

  // Diziler/Filmler'in boş halindeki «Dizi bul» / «Film bul» ilgili sekmeyi açar (BosKutuphane).
  const { tur: istenen } = useLocalSearchParams<{ tur?: string }>();
  useEffect(() => {
    if (istenen !== 'show' && istenen !== 'movie') return;
    setActiveTab(istenen);
    router.setParams({ tur: undefined });
  }, [istenen, router, setActiveTab]);

  const liste = kartlar(k.currentData, tur);
  const sayi = (s: SearchTabType) => {
    if (!isSearching || k.sekmeler[s].loading || k.sekmeler[s].error) return undefined;
    return (s === 'show' ? k.searchShows : k.searchMovies).length;
  };
  const sekme = (s: SearchTabType) => {
    const n = sayi(s);
    return { anahtar: s, ad: t(s === 'show' ? 'navigation:shows' : 'navigation:movies'), sayi: n === undefined ? undefined : sonucSayisiMetni(n) };
  };
  const ciz = useCallback((oge: { media: any }) => <KesfetAfisi tur={tur} media={oge.media} />, [tur]);

  const diger: SearchTabType = tur === 'show' ? 'movie' : 'show';
  const digerSayi = sayi(diger) ?? 0;

  return (
    <MasaustuSayfa
      baslik={t('navigation:explore')}
      sekmeler={[sekme('show'), sekme('movie')]}
      secili={tur}
      onSec={(s) => setActiveTab(s as SearchTabType)}
      kaydirmaRef={yer.ref}
      onScroll={yer.onScroll}
      ustKatman={yer.asagida ? <YukariCik onPress={yer.basaDon} /> : null}
      altsiz
    >
      <Text style={styles.baslik} role="heading" aria-level={2} numberOfLines={1}>
        {isSearching ? t('aramaSonuclari', { aranan: k.searchQuery }) : t(tur === 'show' ? 'trendShows' : 'trendMovies')}
      </Text>
      {liste.length === 0 && k.loading ? <MasaustuIskelet sira={2} />
        : liste.length === 0 && k.error ? <HataNotu metin={k.error} onTekrar={() => void k.tekrarDene(tur)} />
          : liste.length === 0 ? (
            <View style={styles.bos}>
              <Text style={styles.bosMetin}>{t('common:noResults')}</Text>
              {digerSayi > 0 && (
                <Pressable role="button" style={styles.yonlendir} onPress={() => setActiveTab(diger)}>
                  <Text style={styles.yonlendirMetni}>
                    {t('exploreOtherTabResults', { tab: sekme(diger).ad, count: digerSayi, sayi: sonucSayisiMetni(digerSayi) })}
                  </Text>
                </Pressable>
              )}
            </View>
          ) : (
            <>
              {!!k.error && <HataNotu metin={k.error} onTekrar={() => void k.tekrarDene(tur)} />}
              <AfisIzgarasi key={tur} liste={liste} ciz={ciz} hepsi />
              {!isSearching && !k.loading && (
                <ListeDevami adet={k.currentData.length} yukleniyor={k.loadingMore} dustu={k.loadMoreFailed} onDevam={k.fetchMore} onTekrar={k.retryLoadMore} />
              )}
            </>
          )}
    </MasaustuSayfa>
  );
}

const styles = StyleSheet.create({
  baslik: { color: TON.parlak, fontSize: 24, fontWeight: '700', marginBottom: 16 },
  bos: { alignItems: 'center', gap: 16, paddingTop: 60 },
  bosMetin: { color: TON.ikincil, fontSize: 18 },
  yonlendir: { borderRadius: 10, paddingHorizontal: 20, paddingVertical: 11, backgroundColor: MOBILE_PALETTE.primary },
  yonlendirMetni: { color: '#ffffff', fontSize: 16, fontWeight: '600' },
});
