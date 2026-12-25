import React, { useMemo } from 'react';
import { FlatList, RefreshControl, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import AkisKartSatiri from './AkisKartSatiri';
import FeedSkeleton from './FeedSkeleton';
import DaySeparator from './DaySeparator';
import { FeedListEmpty, FeedListFooter } from './FeedListStates';
import { dayLabelsFor } from '../utils/dayLabel';
import SectionErrorBoundary from '../../../components/SectionErrorBoundary';
import { MOBILE_PALETTE } from '../../../constants/mobilePalette';
import type { AkisSekmesi } from '../services/akisOku';
import type { FeedItem } from '../types';

// Akış'ın tek sayfası (Takip Ettiklerim ya da Topluluk). İki sayfa yan yana
// `AkisSayfalari` içinde durur; ikisi de hep bağlı kalır, böylece sekmeler
// arasında gidip gelince kaydırma yeri korunur (v1.0.4 UI, 2026-12-21).
//
// `etkin` yalnız seçili sayfaya verilir: yenileme, sonsuz kaydırma ve hata
// durumları yalnız onda çalışır. Öteki sayfa bellekteki kartları gösterir.

export interface EtkinSayfa {
  isRefreshing: boolean;
  refresh: () => void;
  loadMore?: () => void;
  isLoadingMore: boolean;
  loadMoreFailed: boolean;
  hasMore: boolean;
  retryLoadMore: () => void;
  hasError: boolean;
  /** AKIS-BALON: liste en üstte mi (sessiz bakış en üstteyken tazeler, aşağıdayken dokunmaz). */
  onUstteDegisti?: (ustte: boolean) => void;
}

const UST_ESIGI_PX = 8;

interface AkisSayfasiProps {
  sekme: AkisSekmesi;
  kartlar: FeedItem[];
  yukleniyor: boolean;
  kilitli: boolean;
  etkin?: EtkinSayfa;
  ustBilesen?: React.ReactElement | null;
  onDelete: (kart: FeedItem) => Promise<unknown>;
  onTopluluk: () => void;
  listRef?: React.Ref<FlatList<FeedItem>>;
}

const bosIslem = () => {};

export default function AkisSayfasi({ sekme, kartlar, yukleniyor, kilitli, etkin, ustBilesen, onDelete, onTopluluk, listRef }: AkisSayfasiProps) {
  const { t, i18n } = useTranslation('feed');
  // C5 · Zaman ayracı etiketleri — liste her değiştiğinde yeniden hesaplanır;
  // gün sınırı cihazın yerel saati.
  const gunEtiketleri = useMemo(
    () => dayLabelsFor(kartlar, i18n.language, (k) => t(`feed:${k}`)),
    [kartlar, i18n.language, t],
  );

  return (
    <View style={styles.kok}>
      {yukleniyor ? (
        <View style={styles.kenar}>
          {ustBilesen}
          <FeedSkeleton />
        </View>
      ) : (
        <FlatList<FeedItem>
          ref={listRef}
          data={kartlar}
          keyExtractor={(item) => item.id}
          /* Y20: her kart KENDİ hata sınırında; bozuk kart sessizce atlanır,
             hata logError ile kaydedilir. */
          renderItem={({ item, index }) => (
            <SectionErrorBoundary label={'feed-card:' + item.id} silent>
              {gunEtiketleri[index] ? <DaySeparator label={gunEtiketleri[index]!} /> : null}
              <AkisKartSatiri kart={item} onDelete={onDelete} />
            </SectionErrorBoundary>
          )}
          ListHeaderComponent={ustBilesen}
          contentContainerStyle={styles.liste}
          showsVerticalScrollIndicator={false}
          // Sonsuz kaydırma yalnız seçili sayfada; eşzamanlı tetiklemeye karşı
          // koruma `useAkisSayfasi.loadMore`'da.
          onScroll={etkin?.onUstteDegisti
            ? (e) => etkin.onUstteDegisti!(e.nativeEvent.contentOffset.y <= UST_ESIGI_PX)
            : undefined}
          scrollEventThrottle={100}
          onEndReached={etkin?.loadMore}
          onEndReachedThreshold={0.5}
          ListFooterComponent={
            etkin ? (
              <FeedListFooter
                isLoadingMore={etkin.isLoadingMore}
                loadMoreFailed={etkin.loadMoreFailed}
                hasMore={etkin.hasMore}
                hasData={kartlar.length > 0}
                onRetryLoadMore={etkin.retryLoadMore}
              />
            ) : null
          }
          // RefreshControl HER ZAMAN verilir, etkin olmayan sayfada yalnız
          // kapatılır: Android'de eklenip çıkarılması listeyi yeniden kurar ve
          // kaydırma yeri sıfırlanır (APK'da görüldü, 2026-12-21).
          refreshControl={
            <RefreshControl
              enabled={!!etkin}
              refreshing={!!etkin?.isRefreshing}
              onRefresh={etkin?.refresh ?? bosIslem}
              tintColor={MOBILE_PALETTE.steel}
            />
          }
          ListEmptyComponent={
            <FeedListEmpty
              sekme={sekme}
              kilitli={kilitli}
              showError={!!etkin?.hasError}
              onRetry={etkin?.refresh ?? bosIslem}
              onTopluluk={onTopluluk}
            />
          }
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  kok: {
    flex: 1,
  },
  kenar: {
    paddingHorizontal: 16,
  },
  liste: {
    paddingHorizontal: 16,
    paddingBottom: 40,
    flexGrow: 1,
  },
});
