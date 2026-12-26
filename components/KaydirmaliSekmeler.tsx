import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated, LayoutChangeEvent, NativeScrollEvent, NativeSyntheticEvent,
  Platform, ScrollView, StyleProp, StyleSheet, View, ViewStyle,
} from 'react-native';
import SekmeSecici, { type SekmeSecenegi } from './SekmeSecici';

// Sekme seçici + altında yan yana sayfalar; telefonda sağa/sola kaydırarak
// geçilir (v1.0.4 UI). Akış (Takip Ettiklerim · Topluluk), Keşfet (Diziler ·
// Filmler), Diziler/Filmler (İzleme Listesi · Yaklaşanlar), Profil (Özet ·
// Aktiviteler) ve Detaylı Analiz (Diziler · Filmler) bunu kullanır. Web'de
// kaydırma kapalı, yalnız seçiciye dokunulur (tarayıcının geri hareketiyle ve fare tekerleğiyle çakışmasın).
//
// Kurallar (kullanıcı: «hassas olmasın, ortada tutup sağa sola oynayanlar
// sorun çıkarmasın, dönünce kaldığı yerden devam etsin»):
// - `pagingEnabled`: sayfa yarıdan fazla çekilmeden ya da fırlatılmadan
//   geçmez; az çekip bırakınca yerine döner. Dikey kaydırma başlayınca
//   Android yatay kaydırmayı kilitler.
// - Seçim YALNIZ sayfa tam oturunca (`onMomentumScrollEnd`) değişir; ara
//   konumlar veri isteğini oynatmaz.
// - Seçiciden başlayan geçiş sürerken «oturdu» haberi seçimi değiştirmez: seçiciye art arda basılınca
//   Android yarıda kesilen geçiş için de «oturdu» haberi yollar (konumu eski
//   sayfa); o haber seçimi geri alıyordu (kullanıcı, telefonda, 2026-12-22).
// - Bütün sayfalar hep bağlı kalır; kaydırma yerini her liste kendisi tutar.
//   Sayfa bileşenleri etkin/etkin değil arasında geçerken ağaçlarını
//   DEĞİŞTİRMEMELİ (ör. RefreshControl'ü kaldırmak Android'de listeyi yeniden
//   kurar ve kaydırma yeri sıfırlanır — APK'da görüldü, 2026-12-21).
// - Sayfa içindeki yatay şeritler `nestedScrollEnabled` ister (Android):
//   üstünde başlayan kaydırma şeridindir, sayfayı değiştirmez.

/** Sayfanın yatay konumu: sabit duran üst blok ve sayfa içi seçici için (Profil). */
export interface SayfaKonumu<K extends string = string> {
  scrollX: Animated.Value;
  ilerleme: Animated.AnimatedInterpolation<number> | undefined;
  /** Kendi seçicisini çizen ekran basışı BUNUNLA iletir (`onSec`'e doğrudan değil). */
  sec: (key: K) => void;
}

interface KaydirmaliSekmelerProps<K extends string> {
  secenekler: readonly SekmeSecenegi<K>[];
  secili: K;
  onSec: (key: K) => void;
  renderSayfa: (key: K, genislik: number, konum: SayfaKonumu<K>) => React.ReactElement;
  seciciStyle?: StyleProp<ViewStyle>;
  /** Sayfaların üstünde süzülen katman (ör. «yeni güncellemeler»); yer kaplamaz. */
  ustKatman?: React.ReactNode;
  /** Seçici ile sayfalar arasında duran, sayfalarla kaymayan içerik. */
  seciciAlti?: React.ReactNode;
  /**
   * Ortak `SekmeSecici` yerine ekranın kendi seçicisi (Detaylı Analiz'in hapı).
   * `null`: burada seçici yok, sayfalar kendi içinde çizer (Profil).
   */
  secici?: ((ilerleme: SayfaKonumu['ilerleme'], sec: (key: K) => void) => React.ReactElement) | null;
  /** Parmak kaydırmaya başlayınca `true`, sayfa oturunca `false`. */
  onKaydirma?: (suruyor: boolean) => void;
}

/** Seçiciden başlayan geçiş (~250 ms) ve geç gelen haberleri için pay. */
const GECIS_PAYI_MS = 1000;

export default function KaydirmaliSekmeler<K extends string>({
  secenekler, secili, onSec, renderSayfa, seciciStyle, ustKatman, seciciAlti, secici, onKaydirma,
}: KaydirmaliSekmelerProps<K>) {
  const anahtarlar = secenekler.map((s) => s.key);
  const [genislik, setGenislik] = useState(0);
  const pagerRef = useRef<ScrollView>(null);
  const oturan = useRef(Math.max(0, anahtarlar.indexOf(secili)));
  /** `basili`: parmak sayfada · `birakti`: parmağın geçişi oturuyor · `yok`: geçiş seçiciden. */
  const parmak = useRef<'yok' | 'basili' | 'birakti'>('yok');
  const sonGecis = useRef(0);
  const scrollX = useRef(new Animated.Value(0)).current;
  const kaydirilabilir = Platform.OS !== 'web';

  // Seçim dışarıdan değişince (seçiciye dokunma, misafir açılışı) sayfayı
  // oraya götür. Kaydırarak gelindiyse zaten oradadır.
  const hedef = anahtarlar.indexOf(secili);
  useEffect(() => {
    if (genislik > 0 && hedef >= 0 && hedef !== oturan.current) {
      oturan.current = hedef;
      parmak.current = 'yok';
      sonGecis.current = Date.now();
      pagerRef.current?.scrollTo({ x: hedef * genislik, animated: true });
    }
  }, [hedef, genislik]);

  // Fırlatılan sayfa otururken HÂLÂ seçili sekmeye basılırsa seçim değişmez, yukarıdaki etki
  // çalışmaz ve öteki sayfa açılırdı. Son basış kazanır: sayfa geri çağrılır.
  const sec = useCallback((key: K) => {
    const sira = anahtarlar.indexOf(key);
    if (parmak.current === 'birakti' && key === secili && sira >= 0 && genislik > 0) {
      oturan.current = sira;
      parmak.current = 'yok';
      sonGecis.current = Date.now();
      pagerRef.current?.scrollTo({ x: sira * genislik, animated: true });
    }
    onSec(key);
  }, [anahtarlar, secili, genislik, onSec]);

  // `scrollX` yalnız kaydırma olayıyla değişir. Sayfa açılışta (`contentOffset`) ya da genişlik değişince
  // animasyonsuz konumlanınca olay gelmez; değer 0'da kalır ve 2. sekmede açılan Profil'in sabit bloğu
  // (`SabitBlok`: scrollX − sayfaX) bir ekran sola kayardı (telefonda, 2026-12-26). Konum kurulurken değer de
  // ölçülürken kurulur (sayfa ondan sonra çizilip konumlanır); yalnız genişlik değişince — parmakla ya da
  // seçiciyle geçiş sürerken gelen yükseklik ölçümü (klavye vb.) değeri geri sıçratmaz.
  const olculenGenislik = useRef(0);
  const onLayout = useCallback((e: LayoutChangeEvent) => {
    const w = e.nativeEvent.layout.width;
    if (w <= 0) return;
    setGenislik((eski) => (eski === w ? eski : w));
    if (w !== olculenGenislik.current) {
      olculenGenislik.current = w;
      scrollX.setValue(oturan.current * w);
    }
    // Web: üstüne başka ekran açılınca sayfa gizlenir, tarayıcı `scrollX`'i 0'a
    // düşürür ve dönüşte haber vermez; çizgi ve sabit profil bloğu yanlış yerde
    // kalırdı. Görünür olunca (genişlik yeniden ölçülünce) oturan sayfaya eşitlenir.
    if (Platform.OS === 'web') {
      pagerRef.current?.scrollTo({ x: oturan.current * w, animated: false });
      scrollX.setValue(oturan.current * w);
    }
  }, [scrollX]);

  // İlk açılış ya da genişlik değişimi: seçili sayfaya animasyonsuz otur.
  // `contentOffset` web'de yok ve Android'de ilk çizimde güvenilmez; içerik
  // ölçüldükten sonra (onContentSizeChange) kesin konumlanır.
  const konumlananGenislik = useRef(0);
  const sayfaSayisi = anahtarlar.length;
  const onContentSizeChange = useCallback((icerikGenisligi: number) => {
    if (genislik > 0 && icerikGenisligi >= genislik * sayfaSayisi && konumlananGenislik.current !== genislik) {
      konumlananGenislik.current = genislik;
      pagerRef.current?.scrollTo({ x: oturan.current * genislik, animated: false });
    }
  }, [genislik, sayfaSayisi]);

  const onMomentumScrollEnd = useCallback((e: NativeSyntheticEvent<NativeScrollEvent>) => {
    // Parmak sayfayı tutuyorsa bu, yakalayıp durdurduğu geçişin haberidir.
    if (genislik <= 0 || parmak.current === 'basili') return;
    const index = Math.round(e.nativeEvent.contentOffset.x / genislik);
    const key = anahtarlar[index];
    // Parmaksız ve seçicisiz gelen geçiş: ekran okuyucunun sayfa çevirmesi.
    const gecerli = parmak.current === 'birakti' || Date.now() - sonGecis.current > GECIS_PAYI_MS;
    if (gecerli && key !== undefined && index !== oturan.current) {
      oturan.current = index;
      onSec(key);
    }
    onKaydirma?.(false);
  }, [genislik, anahtarlar, onSec, onKaydirma]);

  const onScrollBeginDrag = useCallback(() => {
    parmak.current = 'basili';
    onKaydirma?.(true);
  }, [onKaydirma]);
  const onScrollEndDrag = useCallback(() => { parmak.current = 'birakti'; }, []);

  // Kaç sekme olursa olsun: 0 = ilk, 1 = ikinci, 2 = üçüncü …
  const sonSira = Math.max(1, sayfaSayisi - 1);
  const ilerleme = useMemo(() => (genislik > 0
    ? scrollX.interpolate({ inputRange: [0, genislik * sonSira], outputRange: [0, sonSira], extrapolate: 'clamp' })
    : undefined), [genislik, scrollX, sonSira]);

  return (
    <View style={styles.kok}>
      {secici !== undefined ? secici?.(ilerleme, sec) : (
        <SekmeSecici style={seciciStyle} secenekler={secenekler} secili={secili} onSec={sec} ilerleme={ilerleme} />
      )}
      {seciciAlti}
      <View style={styles.kok} onLayout={onLayout}>
        {genislik > 0 ? (
          <Animated.ScrollView
            ref={pagerRef}
            horizontal
            pagingEnabled
            scrollEnabled={kaydirilabilir}
            showsHorizontalScrollIndicator={false}
            directionalLockEnabled
            bounces={false}
            overScrollMode="never"
            decelerationRate="fast"
            contentOffset={{ x: oturan.current * genislik, y: 0 }}
            scrollEventThrottle={16}
            onScroll={Animated.event([{ nativeEvent: { contentOffset: { x: scrollX } } }], { useNativeDriver: kaydirilabilir })}
            onScrollBeginDrag={onScrollBeginDrag}
            onScrollEndDrag={onScrollEndDrag}
            onMomentumScrollEnd={onMomentumScrollEnd}
            onContentSizeChange={onContentSizeChange}
            keyboardShouldPersistTaps="handled"
          >
            {/* Görünmeyen sayfayı ekran okuyucu okumaz. `collapsable`: bu özellikler değişince
                Android kutuyu ekleyip çıkarmasın (içindeki listenin kaydırma yeri sıfırlanırdı). */}
            {anahtarlar.map((key) => (
              <View
                key={key}
                style={[styles.sayfa, { width: genislik }]}
                collapsable={false}
                importantForAccessibility={key === secili ? 'auto' : 'no-hide-descendants'}
                accessibilityElementsHidden={key !== secili}
              >
                {renderSayfa(key, genislik, { scrollX, ilerleme, sec })}
              </View>
            ))}
          </Animated.ScrollView>
        ) : null}
        {ustKatman}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  kok: {
    flex: 1,
  },
  // Web sayfayı ek bir (dikey) kutuya sarar; boyu ekranla sınırlanmazsa içindeki
  // liste kendi kaymaz, sayfa uzar. Telefonda sayfa yatay sıranın doğrudan öğesidir:
  // orada `flex` genişliği bozardı, boy zaten sınırlıdır.
  sayfa: Platform.OS === 'web' ? { flex: 1 } : {},
});
