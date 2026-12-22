import React, { useCallback, useMemo, useRef, useState } from 'react';
import {
  Animated, FlatList, LayoutChangeEvent, NativeScrollEvent, NativeSyntheticEvent, RefreshControl, ScrollView, StyleSheet, View,
} from 'react-native';
import KaydirmaliSekmeler, { type SayfaKonumu } from '../KaydirmaliSekmeler';
import SekmeSecici, { type SekmeSecenegi } from '../SekmeSecici';
import { nativeColor } from '../../constants/mobilePalette';

// Profil sayfaları: sekmeler arasında kaydırarak geçiş (v1.0.4 UI, kullanıcı
// isteği 2026-12-22). Kendi profilim (Özet · Aktiviteler) ve başkasının profili
// (Özet · Aktiviteler · İzlenenler) aynı bileşeni kullanır. Öteki ekranlardan
// farkı: profil bloğu (avatar, sayılar, sekme seçici) sayfayla birlikte DİKEY
// kayar ama yana kaydırırken YERİNDE durur.
//
// Nasıl: her sayfanın kendi dikey listesi ve en üstünde profil bloğunun kendi
// kopyası var. Yana kaydırınca blok, sayfanın kaydığı kadar ters yöne itilir;
// her sayfa kendi kenarından kırpıldığı için kopyalar ekranda tek ve sabit bir
// blok gibi görünür. Blok listenin İÇİNDE olduğundan üstünden de dikey
// kaydırılır ve düğmeleri çalışır (üstte süzülen katman bunu bozardı).
//
// Dikey yer: blok görünürken bütün sayfalar aynı yüksekliktedir (blok
// zıplamasın); blok ekrandan çıktıysa her sayfa kendi yerini korur.

/** Uzayan sayfa (aktiviteler): yalnız ekrana yakın satırlar çizilir. */
export interface ProfilListesi<T> {
  data: T[];
  anahtar: (oge: T) => string;
  ciz: (oge: T) => React.ReactElement;
  /** Liste boşken (yükleniyor, hata, «henüz yok»). */
  bos: React.ReactElement;
  alt?: React.ReactElement;
}

/** `icerik` ya da `liste`: sayfanın ömrü boyunca biri kalmalı (değişirse kaydırma yeri sıfırlanır). */
export interface ProfilSayfasi {
  icerik?: React.ReactElement;
  liste?: ProfilListesi<any>;
  /** Yalnız sayfa ekrandayken çağrılır (devamını yükle). */
  onScroll?: (e: NativeSyntheticEvent<NativeScrollEvent>) => void;
}

/**
 * Yana kaydırırken ekranda sabit duran blok: sayfanın kaymasını geri alır.
 * Bilinen sınır (videoda ölçüldü, 2026-12-22): parmak kalkınca, sayfanın kendi
 * kaymaya başladığı İLK karede blok ~4 px öne geçer, sonraki karede düzelir.
 * Olası neden: Android sayfanın yeni yerini o karede çizmez, dönüşümü çizer.
 */
function SabitBlok({ scrollX, sayfaX, onLayout, children }: {
  scrollX: Animated.Value;
  sayfaX: number;
  onLayout: (e: LayoutChangeEvent) => void;
  children: React.ReactNode;
}) {
  const stil = useMemo(() => ({ transform: [{ translateX: Animated.subtract(scrollX, sayfaX) }] }), [scrollX, sayfaX]);
  return <Animated.View style={stil} onLayout={onLayout}>{children}</Animated.View>;
}

interface ProfilSayfalariProps<K extends string> {
  sekmeler: readonly SekmeSecenegi<K>[];
  secili: K;
  onSec: (sekme: K) => void;
  /** Profil bloğu; her sayfada çizilir. */
  ust: React.ReactElement;
  sayfalar: Record<K, ProfilSayfasi>;
  onKaydirma?: (suruyor: boolean) => void;
  altBosluk: number;
  yenileniyor: boolean;
  onYenile: () => void;
}

type Kaydirilan = ScrollView | FlatList<any> | null;

function dikeyKaydir(liste: Kaydirilan, y: number) {
  if (!liste) return;
  if ('scrollToOffset' in liste) liste.scrollToOffset({ offset: y, animated: false });
  else liste.scrollTo({ y, animated: false });
}

export default function ProfilSayfalari<K extends string>({
  sekmeler, secili, onSec, ust, sayfalar, onKaydirma, altBosluk, yenileniyor, onYenile,
}: ProfilSayfalariProps<K>) {
  const listeler = useRef<Kaydirilan[]>([]);
  const yerler = useRef<number[]>([]);
  const [ustYuksekligi, setUstYuksekligi] = useState(0);
  const [sayfaYuksekligi, setSayfaYuksekligi] = useState(0);
  const sayfaSayisi = sekmeler.length;
  const etkinSira = Math.max(0, sekmeler.findIndex((s) => s.key === secili));
  const ustOlculdu = useCallback((e: LayoutChangeEvent) => setUstYuksekligi(e.nativeEvent.layout.height), []);

  const otekileriHizala = useCallback(() => {
    const y = Math.max(0, yerler.current[etkinSira] ?? 0);
    for (let sira = 0; sira < sayfaSayisi; sira++) {
      if (sira === etkinSira) continue;
      const simdiki = yerler.current[sira] ?? 0;
      // 2 px pay: Android kaydırma yerini piksele yuvarlar; blok tam gizliyken `y`
      // bir kesir eksik gelir ve öteki sayfanın yeri boşuna sıfırlanırdı.
      const hedef = y < ustYuksekligi - 2 ? y : Math.max(simdiki, ustYuksekligi);
      if (Math.abs(hedef - simdiki) < 1) continue;
      yerler.current[sira] = hedef;
      dikeyKaydir(listeler.current[sira], hedef);
    }
  }, [etkinSira, sayfaSayisi, ustYuksekligi]);

  const kaydirma = useCallback((suruyor: boolean) => {
    if (suruyor) otekileriHizala();
    onKaydirma?.(suruyor);
  }, [otekileriHizala, onKaydirma]);

  const sec = useCallback((sekme: K) => {
    otekileriHizala();
    onSec(sekme);
  }, [otekileriHizala, onSec]);

  const sayfa = (sekme: K, genislik: number, { scrollX, ilerleme }: SayfaKonumu) => {
    const sira = sekmeler.findIndex((s) => s.key === sekme);
    const etkin = sira === etkinSira;
    const { icerik, liste, onScroll } = sayfalar[sekme];
    const blok = (
      <SabitBlok scrollX={scrollX} sayfaX={sira * genislik} onLayout={ustOlculdu}>
        {ust}
        <SekmeSecici kayanSayfada style={styles.secici} secenekler={sekmeler} secili={secili} onSec={sec} ilerleme={ilerleme} />
      </SabitBlok>
    );
    const yerTut = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      yerler.current[sira] = e.nativeEvent.contentOffset.y;
      if (etkin) otekileriHizala();
    };
    const ortak = {
      style: styles.sayfa,
      // En az «blok + ekran» boyu: kısa sayfa da (boş aktivite) öteki sayfanın yerine inebilsin.
      contentContainerStyle: [styles.icerik, { paddingBottom: altBosluk, minHeight: sayfaYuksekligi + ustYuksekligi }],
      // Çubuk sayfa kenarında, sabit bloğun ortasından geçerdi.
      showsVerticalScrollIndicator: false,
      scrollEventThrottle: 64,
      onScroll: (e: NativeSyntheticEvent<NativeScrollEvent>) => {
        yerler.current[sira] = e.nativeEvent.contentOffset.y;
        if (etkin) onScroll?.(e);
      },
      onScrollEndDrag: yerTut,
      onMomentumScrollEnd: yerTut,
      // Yenileme denetimi hep verilir (eklenip çıkarılırsa Android listeyi yeniden kurar).
      refreshControl: (
        <RefreshControl
          enabled={etkin}
          refreshing={etkin && yenileniyor}
          onRefresh={onYenile}
          tintColor={nativeColor('text', '#ffffff')}
        />
      ),
    };
    return (
      <View
        style={styles.sayfa}
        onLayout={(e) => setSayfaYuksekligi(e.nativeEvent.layout.height)}
        importantForAccessibility={etkin ? 'auto' : 'no-hide-descendants'}
        accessibilityElementsHidden={!etkin}
      >
        {liste ? (
          <FlatList
            {...ortak}
            ref={(r) => { listeler.current[sira] = r; }}
            data={liste.data}
            keyExtractor={liste.anahtar}
            renderItem={({ item }) => liste.ciz(item)}
            ListHeaderComponent={blok}
            ListEmptyComponent={liste.bos}
            ListFooterComponent={liste.alt}
            initialNumToRender={8}
            // Blok yana kaydırırken çizim dönüşümüyle taşınır; kırpma onu yok sayabilirdi.
            removeClippedSubviews={false}
          />
        ) : (
          <ScrollView {...ortak} ref={(r) => { listeler.current[sira] = r; }}>
            {blok}
            {icerik}
          </ScrollView>
        )}
      </View>
    );
  };

  return (
    <KaydirmaliSekmeler<K>
      secenekler={sekmeler}
      secili={secili}
      onSec={onSec}
      secici={null}
      onKaydirma={kaydirma}
      renderSayfa={sayfa}
    />
  );
}

const styles = StyleSheet.create({
  sayfa: { flex: 1 },
  icerik: { paddingTop: 6 },
  secici: { marginBottom: 14 },
});
