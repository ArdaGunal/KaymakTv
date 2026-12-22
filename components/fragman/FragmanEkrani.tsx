import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, AppState, BackHandler, Linking, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { WebView } from 'react-native-webview';
import { ExternalLink, X } from '../icons';
import { MOBILE_PALETTE } from '../../constants/mobilePalette';
import { useAppBack } from '../../hooks/useAppBack';
import { useDikeyKilit } from '../../hooks/useDikeyKilit';
import { useNetworkStatus } from '../../hooks/useNetworkStatus';
import { gecerliYoutubeKimligi, youtubeAdresi } from '../../utils/fragmanSec';
import { DURAKLAT, FRAGMAN_KOKENI, TAM_EKRANDAN_CIK, fragmanHtml, oynaticidanAyrildiMi, oynaticiMesajiOku, youtubeSayfasiMi } from '../../utils/fragmanHtml';

/** Bu sürede «hazır» gelmezse (çevrimdışı, takılan bağlantı) boş ekran yerine hata gösterilir. */
const HAZIR_BEKLEME_MS = 15000;
/** Bağlantı kopuk görünüyorsa kısa bekleme. Sıfır DEĞİL: bağlantı ölçümü yanılırsa çalışan video yine açılabilsin. */
const CEVRIMDISI_BEKLEME_MS = 4000;
/** Ekran açıkken video süreci üst üste düşerse sonsuz yeniden kurma yerine hata. */
const EN_COK_YENIDEN = 2;

const disaridaAc = (adres: string) => { Linking.openURL(adres).catch(() => {}); };

/** Uygulama içi fragman oynatıcısı (Android). Web karşılığı: `FragmanEkrani.web.tsx`. */
export default function FragmanEkrani() {
  const { t } = useTranslation('media');
  const insets = useSafeAreaInsets();
  const kapat = useAppBack();
  const params = useLocalSearchParams<{ key: string; ad?: string }>();
  const key = gecerliYoutubeKimligi(params.key) ? params.key : null;

  const bagli = useNetworkStatus();
  const webRef = useRef<WebView>(null);
  const tamEkran = useRef(false);
  const [durum, setDurum] = useState<'yukleniyor' | 'hazir' | 'uykuda' | 'gomme' | 'ag'>(key ? 'yukleniyor' : 'gomme');
  const konum = useRef(0);
  const yenidenSayisi = useRef(0);
  const [kurulum, setKurulum] = useState({ no: 0, basla: 0, otomatik: true });
  const kaynak = useMemo(
    () => ({ html: key ? fragmanHtml(key, kurulum.basla, kurulum.otomatik) : '', baseUrl: FRAGMAN_KOKENI }),
    [key, kurulum],
  );
  const yenidenKur = useCallback((otomatik: boolean) => {
    setKurulum((k) => ({ no: k.no + 1, basla: konum.current, otomatik }));
    setDurum('yukleniyor');
  }, []);

  const calistir = useCallback((komut: string) => webRef.current?.injectJavaScript(komut), []);
  const yonuAyarla = useDikeyKilit({
    arkaPlana: () => calistir(DURAKLAT),
    oneGelince: () => {
      if (tamEkran.current) calistir(TAM_EKRANDAN_CIK);
      if (durum === 'uykuda') yenidenKur(false);
    },
  });

  const hataVer = useCallback((tur: 'gomme' | 'ag') => {
    calistir(TAM_EKRANDAN_CIK);
    tamEkran.current = false;
    yonuAyarla(false);
    setDurum(tur);
  }, [calistir, yonuAyarla]);

  // Android bellek için video sürecini kapatabilir (YouTube'a geçince sık). Arka plandaysa
  // dönünce, ekrandaysa hemen kaldığı yerde ve duraklatılmış kurulur.
  const surecKapandi = () => {
    tamEkran.current = false;
    yonuAyarla(false);
    if (AppState.currentState !== 'active') setDurum('uykuda');
    else if (yenidenSayisi.current++ < EN_COK_YENIDEN) yenidenKur(false);
    else hataVer('ag');
  };

  useEffect(() => {
    if (durum !== 'yukleniyor') return;
    const sayac = setTimeout(() => hataVer('ag'), bagli ? HAZIR_BEKLEME_MS : CEVRIMDISI_BEKLEME_MS);
    return () => clearTimeout(sayac);
  }, [durum, kurulum, bagli, hataVer]);

  // Geri: önce tam ekrandan çıkar, sonraki basış ekranı kapatır. Odak gidince (bildirimden
  // başka sayfa açılması gibi) video durur, tam ekran kapanır.
  useFocusEffect(useCallback(() => {
    const abonelik = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!tamEkran.current) return false;
      calistir(TAM_EKRANDAN_CIK);
      return true;
    });
    return () => {
      abonelik.remove();
      calistir(DURAKLAT);
      calistir(TAM_EKRANDAN_CIK);
      yonuAyarla(false);
    };
  }, [calistir, yonuAyarla]));

  const mesaj = (ham: string) => {
    const m = oynaticiMesajiOku(ham);
    if (!m) return;
    if (m.tur === 'hazir') setDurum((d) => (d === 'yukleniyor' ? 'hazir' : d));
    else if (m.tur === 'konum') konum.current = m.sn;
    else if (m.tur === 'ag') hataVer('ag');
    else if (m.tur === 'hata') hataVer('gomme');
    else {
      tamEkran.current = m.acik;
      yonuAyarla(m.acik);
    }
  };

  const hatali = durum === 'gomme' || durum === 'ag';
  return (
    <View style={[styles.ekran, { paddingTop: insets.top, paddingBottom: insets.bottom }]}>
      <Stack.Screen options={{ headerShown: false, animation: 'fade' }} />

      <View style={styles.ust}>
        <View style={styles.ustYazi}>
          <Text style={styles.baslik}>{t('trailer')}</Text>
          {!!params.ad && <Text style={styles.ad} numberOfLines={1}>{params.ad}</Text>}
        </View>
        <TouchableOpacity style={styles.kapat} onPress={kapat} accessibilityRole="button" accessibilityLabel={t('common:close')} hitSlop={8}>
          <X size={20} color={MOBILE_PALETTE.text} />
        </TouchableOpacity>
      </View>

      <View style={styles.video}>
        {hatali ? (
          <View style={styles.hata}>
            <Text style={styles.hataBaslik}>{t(durum === 'ag' ? 'fragmanYuklenemedi' : 'fragmanOynatilamiyor')}</Text>
            <Text style={styles.hataAlt}>{t(durum === 'ag' ? 'syncErrorText' : 'fragmanYoutubeIzle')}</Text>
            {durum === 'ag' && (
              <TouchableOpacity
                style={styles.tekrar}
                onPress={() => { yenidenSayisi.current = 0; yenidenKur(true); }}
                accessibilityRole="button"
              >
                <Text style={styles.tekrarYazi}>{t('common:retry')}</Text>
              </TouchableOpacity>
            )}
          </View>
        ) : durum !== 'uykuda' && (
          <>
            <WebView
              key={kurulum.no}
              ref={webRef}
              source={kaynak}
              style={styles.web}
              allowsFullscreenVideo
              allowsInlineMediaPlayback
              mediaPlaybackRequiresUserAction={false}
              scrollEnabled={false}
              overScrollMode="never"
              onMessage={(e) => mesaj(e.nativeEvent.data)}
              onError={() => hataVer('ag')}
              onRenderProcessGone={surecKapandi}
              onNavigationStateChange={({ url }) => {
                if (!oynaticidanAyrildiMi(url)) return;
                disaridaAc(url);
                yenidenKur(false);
              }}
              onOpenWindow={(e) => disaridaAc(e.nativeEvent.targetUrl)}
              onShouldStartLoadWithRequest={({ url }) => {
                if (!youtubeSayfasiMi(url)) return true;
                disaridaAc(url);
                return false;
              }}
            />
            {durum === 'yukleniyor' && (
              <View style={styles.bekle} pointerEvents="none">
                <ActivityIndicator color={MOBILE_PALETTE.steel} size="large" />
              </View>
            )}
          </>
        )}
      </View>

      <View style={styles.alt}>
        {!!key && (
          <TouchableOpacity
            style={styles.youtube}
            activeOpacity={0.8}
            accessibilityRole="button"
            onPress={() => { calistir(DURAKLAT); disaridaAc(youtubeAdresi(key)); }}
          >
            <ExternalLink size={18} color={MOBILE_PALETTE.text} />
            <Text style={styles.youtubeYazi}>{t('fragmanYoutubedaAc')}</Text>
          </TouchableOpacity>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  ekran: { flex: 1, backgroundColor: '#050B12' },
  // Üst ve alt eşit pay alır → video dikey ortada kalır.
  ust: { flex: 1, flexDirection: 'row', alignItems: 'flex-end', paddingHorizontal: 16, paddingBottom: 14, gap: 12 },
  ustYazi: { flex: 1 },
  baslik: { color: MOBILE_PALETTE.text, fontSize: 18, fontWeight: 'bold' },
  ad: { color: MOBILE_PALETTE.muted, fontSize: 14, marginTop: 2 },
  kapat: {
    width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center',
    backgroundColor: MOBILE_PALETTE.surface, borderWidth: 1, borderColor: MOBILE_PALETTE.border,
  },
  video: { width: '100%', aspectRatio: 16 / 9, backgroundColor: '#000' },
  web: { flex: 1, backgroundColor: '#000' },
  bekle: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center' },
  hata: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 24, backgroundColor: MOBILE_PALETTE.surface },
  hataBaslik: { color: MOBILE_PALETTE.text, fontSize: 16, fontWeight: '700', textAlign: 'center' },
  hataAlt: { color: MOBILE_PALETTE.muted, fontSize: 14, marginTop: 6, textAlign: 'center' },
  tekrar: { marginTop: 12, paddingHorizontal: 16, paddingVertical: 8 },
  tekrarYazi: { color: MOBILE_PALETTE.steel, fontSize: 14, fontWeight: '700' },
  alt: { flex: 1, paddingHorizontal: 16, paddingTop: 20 },
  youtube: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, minHeight: 46, borderRadius: 10,
    backgroundColor: MOBILE_PALETTE.surface, borderWidth: 1, borderColor: MOBILE_PALETTE.border,
  },
  youtubeYazi: { color: MOBILE_PALETTE.text, fontSize: 15, fontWeight: '600' },
});
