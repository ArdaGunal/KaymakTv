import { MOBILE_PALETTE, nativeColor } from '../../../constants/mobilePalette';
import React, { useCallback, useMemo, useRef, useState } from 'react';
import { View, Text, StyleSheet, FlatList, RefreshControl, TouchableOpacity, useWindowDimensions, Platform } from 'react-native';
import { ArrowUp, RefreshCw } from '../../../components/icons';
import { useTranslation } from 'react-i18next';
import { SafeAreaView } from 'react-native-safe-area-context';
import AkisKartSatiri from '../../../features/feed/components/AkisKartSatiri';
import FeedSkeleton from '../../../features/feed/components/FeedSkeleton';
import UserSearchButton from '../../../features/feed/components/UserSearchButton';
import ComposePostBar from '../../../features/feed/components/ComposePostBar';
import ComposePostModal from '../../../features/feed/components/ComposePostModal';
import DaySeparator from '../../../features/feed/components/DaySeparator';
import { FeedListEmpty, FeedListFooter } from '../../../features/feed/components/FeedListStates';
import { dayLabelsFor } from '../../../features/feed/utils/dayLabel';
import ScreenHeader from '../../../components/ScreenHeader';
import SectionErrorBoundary from '../../../components/SectionErrorBoundary';
import { useAkisSayfasi } from '../../../features/feed/hooks/useAkisSayfasi';
import type { AkisSekmesi } from '../../../features/feed/services/akisOku';
import { useAuth } from '../../../context/AuthContext';
import { FeedItem } from '../../../features/feed/types';

const DESKTOP_BREAKPOINT = 768;

export default function FeedScreen() {
  const { t, i18n } = useTranslation(['navigation', 'feed']);
  const { accessToken, isGuest } = useAuth();
  const [secim, setSecim] = useState<AkisSekmesi | null>(null);
  const sekme = secim ?? (isGuest ? 'kesfet' : 'takip');
  const {
    data,
    isLoading,
    isRefreshing,
    hasError,
    loadMoreFailed,
    retryLoadMore,
    isLoadingMore,
    hasMore,
    guncellemeVar,
    kilitli,
    ayril,
    refresh,
    loadMore,
    deleteActivity,
  } = useAkisSayfasi(sekme);

  // C5 · Zaman ayracı etiketleri — liste her değiştiğinde (yeni sayfa, Realtime)
  // yeniden hesaplanır; gün sınırı cihazın yerel saati.
  const gunEtiketleri = useMemo(
    () => dayLabelsFor(data, i18n.language, (k) => t(`feed:${k}`)),
    [data, i18n.language, t]
  );
  const { width } = useWindowDimensions();
  const isDesktop = width >= DESKTOP_BREAKPOINT;
  const listRef = useRef<FlatList<FeedItem>>(null);
  const [composeVisible, setComposeVisible] = useState(false);
  const yenileVeBasaDon = useCallback(() => {
    listRef.current?.scrollToOffset({ offset: 0, animated: true });
    void refresh();
  }, [refresh]);

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <View style={[styles.content, isDesktop && styles.contentDesktop]}>
        <ScreenHeader
          title={t('feed', 'Akış')}
          style={styles.header}
          actions={
            <>
              {/* react-native-web'de RefreshControl bir no-op (bkz. node_modules/
                  react-native-web/src/exports/RefreshControl — onRefresh'i hiç
                  çağırmaz, sadece düz bir View render eder). Yani mobilde parmakla
                  aşağı çekip yenileyebilirken web'de bunu tetiklemenin HİÇBİR yolu
                  yoktu — realtime kısa süreliğine koparsa web kullanıcısı sekmeyi
                  kapatıp açmadan asla tazeleyemezdi. Yalnızca web'de görünen bu
                  buton aynı `refresh()`'i çağırarak parite sağlıyor. */}
              {Platform.OS === 'web' && (
                <TouchableOpacity
                  style={styles.refreshButton}
                  onPress={refresh}
                  disabled={isRefreshing}
                  activeOpacity={0.7}
                >
                  <RefreshCw size={16} color={isRefreshing ? nativeColor('border', '#334155') : nativeColor('muted', '#94a3b8')} />
                </TouchableOpacity>
              )}
              {/* 🔎 Kişi arama artık bir SİMGE (2026-09-17). Kullanıcı: *"kişi arama
                  kısmını sembol haline getirelim, ona basınca kişi aranabilen bir
                  menü çıksın."* Panel ve arama mantığı `UserSearchButton` içinde;
                  aynı bileşen Profil → Ağım ekranında da kullanılıyor. */}
              <UserSearchButton />
            </>
          }
        />

        {/* 🆕 2026-09-17: arama çubuğu simgeye dönüşünce bu kutu sayfanın EN
            ÜSTÜNE çıktı (kullanıcı: *"en üstteki ne düşünüyorsun butonu sayfada
            en üstte durcak"*).

            "Ne düşünüyorsun?" kutusu — bağımsız gönderi ("Fikir Paylaş")
            özelliğinin TEK giriş noktası, kullanıcının kararı: FAB değil,
            akışın doğal bir parçası hissettiren sabit bir kutu. Misafirin
            paylaşacak bir kimliği yok, bu yüzden yalnızca gerçek kullanıcıya
            gösterilir (diğer feed-yazma eylemleriyle AYNI guard). */}
        {!!accessToken && !isGuest && (
          <ComposePostBar onPress={() => setComposeVisible(true)} />
        )}

        <View style={styles.sekmeler} accessibilityRole="tablist">
          {(['takip', 'kesfet'] as const).map((ad) => (
            <TouchableOpacity key={ad} accessibilityRole="tab" accessibilityState={{ selected: sekme === ad }}
              style={[styles.sekme, sekme === ad && styles.seciliSekme]} onPress={() => { if (sekme !== ad) { ayril(); setSecim(ad); } }}>
              <Text style={styles.sekmeMetni}>{ad === 'takip' ? t('feed:tabFollowing') : t('feed:tabDiscover')}</Text>
            </TouchableOpacity>
          ))}
        </View>
        {guncellemeVar && (
          <TouchableOpacity style={styles.newPostsPill} onPress={yenileVeBasaDon} activeOpacity={0.85}>
            <ArrowUp size={14} color={nativeColor('background', '#0B1120')} />
            <Text style={styles.newPostsPillText}>{t('feed:newUpdates')}</Text>
          </TouchableOpacity>
        )}
        {hasError && data.length > 0 && <FeedListEmpty sekme={sekme} showError onRetry={refresh} />}
        {isLoading ? (
          <FeedSkeleton />
        ) : (
          <FlatList<FeedItem>
            ref={listRef}
            key={sekme}
            data={data}
            keyExtractor={(item) => item.id}
            /* Y20: her kart KENDİ hata sınırında. Bir kartın render istisnası
               (bozuk veya eksik alanlı bir satır) eskiden kök ErrorBoundary'ye
               kadar çıkıp TÜM AKIŞI ErrorFallback ekranına düşürüyordu.
               silent: bozuk kart sessizce atlanır, akış akmaya devam eder —
               hata logError ile kaydedildiği için bu sessizlik kayıp değil
               (Geliştirici Paneli hata kaydını görüyor). */
            renderItem={({ item, index }) => (
              <SectionErrorBoundary label={"feed-card:" + item.id} silent>
                {/* C5 · gün değişince ince ayraç (Bugün / Dün / Çarşamba / 3 Eki). */}
                {gunEtiketleri[index] ? <DaySeparator label={gunEtiketleri[index]!} /> : null}
                <AkisKartSatiri kart={item} onDelete={deleteActivity} />
              </SectionErrorBoundary>
            )}
            contentContainerStyle={styles.listContent}
            showsVerticalScrollIndicator={false}
            // Sonsuz kaydırma. 0.5 = ekranın bir boyu kadar mesafe kala
            // tetiklenir; kullanıcı boşluğa çarpmadan sonraki sayfa gelir.
            // Eşzamanlı tetiklemelere karşı koruma `useFeed.loadMore`'da
            // (uçuştaki istek referansı) — bu callback güvenle birden fazla
            // kez çağrılabilir.
            onEndReached={loadMore}
            onEndReachedThreshold={0.5}
            ListFooterComponent={
              <FeedListFooter
                isLoadingMore={isLoadingMore}
                loadMoreFailed={loadMoreFailed}
                hasMore={hasMore}
                hasData={data.length > 0}
                onRetryLoadMore={retryLoadMore}
              />
            }
            refreshControl={
              <RefreshControl refreshing={isRefreshing} onRefresh={refresh} tintColor={nativeColor('steel', "#3b82f6")} />
            }
            ListEmptyComponent={
              <FeedListEmpty sekme={sekme} kilitli={kilitli} showError={hasError} onRetry={refresh} />
            }
          />
        )}

      </View>

      <ComposePostModal visible={composeVisible} onClose={() => setComposeVisible(false)} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: nativeColor('background', '#0B1120'),
  },
  sekmeler: { flexDirection: 'row', gap: 8, marginBottom: 12 },
  sekme: { flex: 1, alignItems: 'center', paddingVertical: 10, borderRadius: 10 },
  seciliSekme: { backgroundColor: MOBILE_PALETTE.steelTint },
  sekmeMetni: { color: MOBILE_PALETTE.steel, fontWeight: '700' },
  content: {
    flex: 1,
    paddingHorizontal: 16,
    paddingTop: 0,
    width: '100%',
  },
  contentDesktop: {
    maxWidth: 680,
    alignSelf: 'center',
  },
  header: {
    marginBottom: 8,
  },
  refreshButton: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: nativeColor('surface', '#172033'),
    borderWidth: 1,
    borderColor: nativeColor('border', '#22304A'),
  },
  listContent: {
    paddingBottom: 40,
    flexGrow: 1,
  },
  newPostsPill: {
    marginBottom: 10,
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 100,
    backgroundColor: nativeColor('steel', '#38bdf8'),
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.35,
    shadowRadius: 8,
    elevation: 6,
    zIndex: 20,
  },
  newPostsPillText: {
    color: nativeColor('background', '#0B1120'),
    fontSize: 13,
    fontWeight: '800',
  },
});
