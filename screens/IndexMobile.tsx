import React, { useEffect, useMemo, useCallback, useState } from 'react';
import { View, ScrollView, StyleSheet } from 'react-native';
import SkeletonLoader from '../components/SkeletonLoader';
import LoginPaywall from '../components/LoginPaywall';
import SyncErrorState from '../components/SyncErrorState';
import { useAuth } from '../context/AuthContext';
import { useKaymakYetenekleri } from '../hooks/useKaymakYetenekleri';
import { useLibrarySelector, useLibraryActions } from '../context/LibraryContext';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useTrackingShows } from '../hooks/useTrackingShows';
import { useTrackingStore } from '../store/tracking/useTrackingStore';
import { useKutuphaneHazir } from '../hooks/useKutuphaneHazir';
import BosKutuphane from '../components/library/BosKutuphane';
import KutuphaneUstu from '../components/library/KutuphaneUstu';
import KutuphaneSayfalari from '../components/library/KutuphaneSayfalari';
import YaklasanDiziler from '../components/index/YaklasanDiziler';
import TrackingAccordionList from '../components/tracking/TrackingAccordionList';
import AktarimBandi from '../components/library/AktarimBandi';
import { useAktarimGorunumu } from '../hooks/useAktarimGorunumu';
import { MOBILE_PALETTE } from '../constants/mobilePalette';
import { useUpcomingTab } from '../hooks/useUpcomingTab';

export default function DizilerScreen() {
  const insets = useSafeAreaInsets();
  const { activeTab, handleTabChange } = useUpcomingTab();
  const { t, i18n } = useTranslation('media');
  // §C33: aktarım sürerken "boş" / "senkron başarısız" YALANI gösterilmez.
  const aktarim = useAktarimGorunumu();

  const [refreshing, setRefreshing] = useState(false);
  const [kaydiriliyor, setKaydiriliyor] = useState(false);

  const { accessToken, isGuest } = useAuth();


  const { kutuphane } = useKaymakYetenekleri();
  // ── Yeni izole takip modülü: kategorizasyon store/hook'ta, UI durumu ayrı store'da.
  const { categories, tasinan, isLoading: trackingLoading, isEmpty, dropShow } = useTrackingShows();
  const kutuphaneHazir = useKutuphaneHazir();
  const yukleniyor = trackingLoading || (isEmpty && !kutuphaneHazir);
  const collapsed = useTrackingStore((s) => s.collapsed);
  const toggle = useTrackingStore((s) => s.toggle);
  const hydrateCollapsed = useTrackingStore((s) => s.hydrate);

  useEffect(() => {
    hydrateCollapsed();
  }, [hydrateCollapsed]);

  // İlk dizisini takip eden kişi kapalı bir başlık değil dizisini görsün: tek dolu bölüm
  // «Henüz Başlanmadı» ise açılır. Kullanıcı bölümü bir kez elle kapattıysa karışılmaz.
  const tekBolumuAc = useTrackingStore((s) => s.tekBolumuAc);
  const kayitOkundu = useTrackingStore((s) => s.okundu);
  // Yükleme ya da aktarım sürerken izleme geçmişi eksik olabilir, karar verilmez.
  const yalnizBaslanmamis = kutuphaneHazir && !aktarim.aktarimSuruyor && categories.notStarted.length > 0 && !categories.upNext.length && !categories.paused.length;
  useEffect(() => {
    if (kayitOkundu && yalnizBaslanmamis) tekBolumuAc('notStarted');
  }, [kayitOkundu, yalnizBaslanmamis, tekBolumuAc]);

  // Yaklaşan (takvim) verisini `YaklasanDiziler` kendisi okur.
  const { hasSyncError } = useLibrarySelector((s) => ({ hasSyncError: s.hasSyncError }));
  const { refreshLibrary } = useLibraryActions();

  const accordionLabels = useMemo(
    () => ({
      upNext: t('upNext'),
      paused: t('paused'),
      notStarted: t('notStarted'),
    }),
    [t, i18n.language]
  );

  const onRefresh = useCallback(async () => {
    if (!accessToken) return;
    setRefreshing(true);
    await refreshLibrary();
    setRefreshing(false);
  }, [accessToken, refreshLibrary]);

  if (isGuest) {
    return (
      <View style={[styles.container, { paddingTop: insets.top }]}>
        <KutuphaneUstu baslik={t('navigation:shows')} />
        <View style={styles.kilitAlani}>
          <LoginPaywall message={t('loginToSeeShowsCalendar', 'Yaklaşan dizilerinizi ve kendi bölüm takviminizi oluşturmak için aramıza katılın!')} />
        </View>
      </View>
    );
  }

  // create_new — bkz. docs/HISTORY.md Madde 221. Google-only (Trakt'sız)
  // kullanıcı: Diziler sekmesi kişisel Trakt senkron verisi gerektirdiği
  // için "Trakt'a bağla" boş durumu gösterilir — Keşfet/Akış/Detay
  // ekranları bu kısıtlamaya TABİ DEĞİL.
  // 🔓 KAPI AÇILDI (2026-09-07, Madde 318). Eskiden burada
  // `authProvider === 'google'` gören bir erken dönüş vardı ve "Trakt'a
  // Bağlan" gösteriyordu — Madde 221'de doğruydu çünkü Kaymak hesabında
  // kütüphane OKUMA yolu yoktu. Artık var (`kaymakSync.ts`).
  //
  // 🔴 KOŞULU BURAYA GERİ YAZMA. Kapı dört ekranda dört kopyaydı; karar
  // artık `useKaymakYetenekleri`'nde TEK yerde (`kutuphane`).
  if (!kutuphane) {
    return (
      <View style={[styles.container, { paddingTop: insets.top }]}>
        <KutuphaneUstu baslik={t('navigation:shows')} />
        <View style={styles.kilitAlani}>
          <LoginPaywall
            title={t('common:connectTraktTitle', 'Trakt Hesabını Bağla')}
            message={t('common:connectTraktDesc', 'Kütüphaneni görmek ve senkronlamak için Trakt hesabını bağlaman gerekiyor.')}
            buttonLabel={t('common:connectTraktButton', "Trakt'a Bağlan")}
          />
        </View>
      </View>
    );
  }

  // Önbellek boşsa sunucu turu beklenir: yeni cihazda dolu hesaba «takip etmiyorsun» yazıp düzeltmeyelim.
  const showSkeleton = yukleniyor && isEmpty;
  // "Boş" ile "senkron başarısız oldu" ayrımı — bkz. SyncErrorState.tsx.
  // `trackingLoading` bittikten SONRA hâlâ boşsa VE son senkron tamamen
  // başarısız olduysa (internet yok vb.), gerçek bir boş durum yerine hata +
  // "Tekrar Dene" gösterilir.
  const showTrackingSyncError = !yukleniyor && isEmpty && hasSyncError && !aktarim.aktarimSuruyor;
  const yaklasanSecili = activeTab === 'yaklasan';

  const izleme = showSkeleton ? (
    <ScrollView style={styles.container} contentContainerStyle={styles.scrollContent}>
      <View style={styles.skeletonBlock}>
        <SkeletonLoader width={100} height={20} style={styles.skeletonTitle} />
        <View style={styles.skeletonRows}>
          <SkeletonLoader width="100%" height={144} borderRadius={8} style={styles.skeletonRow} />
          <SkeletonLoader width="100%" height={144} borderRadius={8} style={styles.skeletonRow} />
          <SkeletonLoader width="100%" height={144} borderRadius={8} />
        </View>
      </View>
    </ScrollView>
  ) : showTrackingSyncError ? (
    <SyncErrorState onRetry={onRefresh} />
  ) : (
    <TrackingAccordionList
      categories={categories}
      tasinan={tasinan}
      collapsed={collapsed}
      onToggle={toggle}
      labels={accordionLabels}
      onToggleDropped={dropShow}
      refreshing={refreshing && !yaklasanSecili}
      onRefresh={onRefresh}
      insets={insets}
      bos={<BosKutuphane tur="dizi" sekme="izleme" />}
    />
  );

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <KutuphaneSayfalari
        baslik={t('navigation:shows')}
        secili={activeTab}
        onSec={handleTabChange}
        onKaydirma={setKaydiriliyor}
        // §C33 — otomatik Trakt aktarımı sürerken ince, engellemeyen bant.
        bant={<AktarimBandi />}
        izleme={izleme}
        yaklasan={
          <YaklasanDiziler
            etkin={yaklasanSecili || kaydiriliyor}
            kutuphaneYukleniyor={yukleniyor}
            aktarimSuruyor={aktarim.aktarimSuruyor}
            refreshing={refreshing && yaklasanSecili}
            onRefresh={onRefresh}
            insets={insets}
          />
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  // Misafir/Trakt'sız kilit katmanı yalnız başlığın ALTINI kaplar; başlık net kalır.
  kilitAlani: { flex: 1 },
  container: { flex: 1, backgroundColor: MOBILE_PALETTE.background },
  scrollContent: { paddingTop: 12 },
  skeletonBlock: { marginBottom: 16 },
  skeletonTitle: { marginBottom: 12, marginLeft: 16 },
  skeletonRows: { paddingHorizontal: 16 },
  skeletonRow: { marginBottom: 12 },
});
