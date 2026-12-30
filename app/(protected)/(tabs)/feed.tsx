import { nativeColor } from '../../../constants/mobilePalette';
import React, { useState } from 'react';
import { View, StyleSheet, TouchableOpacity, useWindowDimensions, Platform } from 'react-native';
import { RefreshCw } from '../../../components/icons';
import { useTranslation } from 'react-i18next';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useIsFocused } from '@react-navigation/native';
import UserSearchButton from '../../../features/feed/components/UserSearchButton';
import ComposePostBar from '../../../features/feed/components/ComposePostBar';
import ComposePostModal from '../../../features/feed/components/ComposePostModal';
import AkisSayfalari from '../../../features/feed/components/AkisSayfalari';
import ScreenHeader from '../../../components/ScreenHeader';
import { useAkisSayfasi } from '../../../features/feed/hooks/useAkisSayfasi';
import type { AkisSekmesi } from '../../../features/feed/services/akisOku';
import AkisMasaustu from '../../../screens/AkisMasaustu';
import { useDetailLayout } from '../../../hooks/useDetailLayout';
import { useAuth } from '../../../context/AuthContext';

const DESKTOP_BREAKPOINT = 768;

/** Masaüstü web (≥1024) iki sütunlu kendi yerleşimini kullanır; telefon, tablet ve dar web bu dosyadakini. */
export default function FeedScreen() {
  return useDetailLayout().isDesktopWeb ? <AkisMasaustu /> : <AkisEkrani />;
}

function AkisEkrani() {
  const { t } = useTranslation(['navigation', 'feed']);
  const { accessToken, isGuest } = useAuth();
  const [secim, setSecim] = useState<AkisSekmesi | null>(null);
  const sekme = secim ?? (isGuest ? 'kesfet' : 'takip');
  // AKIS-BALON: sessiz bakış yalnız ekran odaktayken; başka sekmedeyken işaret birikir, dönünce tek bakış.
  const odakta = useIsFocused();
  const akis = useAkisSayfasi(sekme, true, odakta);
  const { isRefreshing, refresh } = akis;
  const { width } = useWindowDimensions();
  const isDesktop = width >= DESKTOP_BREAKPOINT;
  const [composeVisible, setComposeVisible] = useState(false);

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
        {/* Takip Ettiklerim · Topluluk: yan yana iki sayfa, telefonda kaydırarak
            geçiş (v1.0.4 UI). «Ne düşünüyorsun?» kutusu (2026-09-17 kararı:
            sayfanın en üstünde) artık listenin BAŞINDA: açılışta yine en üstte,
            aşağı kaydırınca akışa yer açar. Misafirin paylaşacak kimliği yok,
            yalnız gerçek kullanıcıya gösterilir. */}
        <AkisSayfalari
          secili={sekme}
          onSekmeDegisti={setSecim}
          akis={akis}
          isGuest={isGuest}
          ustBilesen={!!accessToken && !isGuest ? <ComposePostBar onPress={() => setComposeVisible(true)} /> : null}
        />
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
  // Yatay kenar boşluğunu başlık ve her sayfa kendisi verir; kaydırmalı
  // sayfalar ekranın tam genişliğini kullanır.
  content: {
    flex: 1,
    paddingTop: 0,
    width: '100%',
  },
  contentDesktop: {
    maxWidth: 680,
    alignSelf: 'center',
  },
  header: {
    marginBottom: 8,
    paddingHorizontal: 16,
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
});
