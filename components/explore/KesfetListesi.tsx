import React from 'react';
import { ActivityIndicator, FlatList, Keyboard, RefreshControl, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import ShowCard from '../ShowCard';
import MediaRowSkeleton from '../skeletons/MediaRowSkeleton';
import { nativeColor } from '../../constants/mobilePalette';
import { sonucSayisiMetni } from '../SearchTabs';

// Keşfet'in telefon görünümünde TEK sayfa (Diziler ya da Filmler). İki sayfa
// `KaydirmaliSekmeler` içinde yan yana durur ve hep bağlı kalır; kaydırma yerini
// her liste kendisi tutar (v1.0.4 UI, 2026-12-21).
//
// `etkin` yalnız seçili sayfaya verilir: sonsuz kaydırma, yenileme ve «devamı
// yüklenemedi» yalnız onda çalışır (useExplore sayfalamayı seçili sekmeye göre
// yapar). Ağaç etkin/etkin değil arasında DEĞİŞMEZ — RefreshControl hep
// verilir, yalnız kapatılır (bkz. KaydirmaliSekmeler başlığı).

export interface KesfetEtkin {
  loadingMore: boolean;
  loadMoreFailed: boolean;
  fetchMore: () => void;
  retryLoadMore: () => void;
  refreshing: boolean;
  onRefresh: () => void;
}

/** Aramada bu sayfada sonuç yokken öteki sekmeye yönlendirme. */
export interface DigerSekmeIpucu {
  ad: string;
  sayi: number;
  git: () => void;
}

interface KesfetListesiProps {
  data: any[];
  loading: boolean;
  error: string | null;
  isSearching: boolean;
  etkin?: KesfetEtkin;
  digerSekme?: DigerSekmeIpucu | null;
  progressStatuses?: ReadonlyMap<number, 'upNext' | 'paused'>;
  altBosluk: number;
  onRetry: () => void;
}

const bosIslem = () => {};

export default function KesfetListesi({
  data, loading, error, isSearching, etkin, digerSekme, progressStatuses, altBosluk, onRetry,
}: KesfetListesiProps) {
  const { t } = useTranslation(['media', 'common']);
  const aramadaBos = isSearching && !loading && !error && data.length === 0;
  const hata = error && !loading ? (
    <View style={styles.hata}>
      <Text style={styles.hataMetin}>{error}</Text>
      <TouchableOpacity style={styles.tekrarDugme} onPress={onRetry}>
        <Text style={styles.tekrarDugmeMetin}>{t('common:retry')}</Text>
      </TouchableOpacity>
    </View>
  ) : null;

  return (
    <FlatList
      showsVerticalScrollIndicator={false}
      data={data}
      keyExtractor={(item, index) => {
        const media = item.show || item.movie;
        return media?.ids?.trakt ? `${media.ids.trakt}-${index}` : index.toString();
      }}
      renderItem={({ item }) => <ShowCard data={item} progressStatus={progressStatuses?.get(item.show?.ids?.trakt)} />}
      contentContainerStyle={[styles.liste, { paddingBottom: altBosluk }]}
      keyboardShouldPersistTaps="handled"
      onScrollBeginDrag={Keyboard.dismiss}
      onEndReached={etkin?.fetchMore}
      onEndReachedThreshold={0.5}
      ListHeaderComponent={
        aramadaBos ? (
          <View style={styles.bos}>
            <Text style={styles.bosMetin}>{t('common:noResults')}</Text>
            {digerSekme ? (
              <TouchableOpacity onPress={digerSekme.git} activeOpacity={0.75} style={styles.yonlendir}>
                <Text style={styles.yonlendirMetin}>
                  {t('media:exploreOtherTabResults', { tab: digerSekme.ad, count: digerSekme.sayi, sayi: sonucSayisiMetni(digerSekme.sayi) })}
                </Text>
              </TouchableOpacity>
            ) : null}
          </View>
        ) : data.length > 0 ? hata : null
      }
      ListFooterComponent={
        etkin?.loadingMore ? (
          <View style={styles.altYukleniyor}>
            <ActivityIndicator size="small" />
          </View>
        ) : etkin?.loadMoreFailed ? (
          // Otomatik yeniden deneme BİLİNÇLİ OLARAK yok (bkz. useExplore.ts
          // `showLoadMoreFailed` başlığı) — açık bir «Tekrar Dene» gösterilir.
          <View style={styles.devamHata}>
            <Text style={styles.devamHataMetin}>{t('media:exploreLoadMoreFailed', 'Devamı yüklenemedi.')}</Text>
            <TouchableOpacity style={styles.devamDugme} onPress={etkin.retryLoadMore} activeOpacity={0.8}>
              <Text style={styles.devamDugmeMetin}>{t('common:retry')}</Text>
            </TouchableOpacity>
          </View>
        ) : null
      }
      refreshControl={
        <RefreshControl
          enabled={!!etkin}
          refreshing={!!etkin?.refreshing}
          onRefresh={etkin?.onRefresh ?? bosIslem}
          tintColor={nativeColor('text', '#ffffff')}
        />
      }
      ListEmptyComponent={
        loading ? (
          <MediaRowSkeleton paddingHorizontal={0} />
        ) : hata
      }
    />
  );
}

const styles = StyleSheet.create({
  liste: {
    paddingHorizontal: 16,
  },
  bos: {
    alignItems: 'center',
    paddingTop: 32,
    gap: 14,
  },
  bosMetin: {
    color: nativeColor('muted', '#a3a3a3'),
    fontSize: 16,
  },
  yonlendir: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 100,
    borderWidth: 1,
    borderColor: nativeColor('border', '#2A364F'),
  },
  yonlendirMetin: {
    color: nativeColor('steel', '#8CA5B5'),
    fontSize: 14,
    fontWeight: '600',
  },
  hata: {
    alignItems: 'center',
    paddingTop: 40,
  },
  hataMetin: {
    color: '#ef4444',
    fontSize: 16,
    textAlign: 'center',
    marginBottom: 24,
    lineHeight: 24,
  },
  tekrarDugme: {
    backgroundColor: nativeColor('surface', '#172033'),
    paddingHorizontal: 24,
    paddingVertical: 12,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: nativeColor('border', '#2A364F'),
  },
  tekrarDugmeMetin: {
    color: nativeColor('text', '#ffffff'),
    fontWeight: 'bold',
    fontSize: 16,
  },
  altYukleniyor: {
    paddingVertical: 20,
    alignItems: 'center',
  },
  devamHata: {
    alignItems: 'center',
    gap: 10,
    paddingVertical: 20,
  },
  devamHataMetin: {
    color: nativeColor('muted', '#94a3b8'),
    fontSize: 13,
  },
  devamDugme: {
    backgroundColor: nativeColor('surface', '#172033'),
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: nativeColor('border', '#2A364F'),
  },
  devamDugmeMetin: {
    color: nativeColor('text', '#ffffff'),
    fontWeight: '600',
    fontSize: 14,
  },
});
