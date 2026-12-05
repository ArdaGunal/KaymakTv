import { useEffect, useState } from 'react';
import { Keyboard, Platform, type LayoutChangeEvent } from 'react-native';

const PAY = 12;

/** Klavyenin üst kenarının ekran koordinatı; klavye kapalıysa (ve web'de) null. */
export function useKlavyeUst(): number | null {
  const [klavyeUst, setKlavyeUst] = useState<number | null>(null);
  useEffect(() => {
    if (Platform.OS === 'web') return undefined;
    const ac = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow',
      (e) => setKlavyeUst(e.endCoordinates.screenY));
    const kapa = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide',
      () => setKlavyeUst(null));
    return () => { ac.remove(); kapa.remove(); };
  }, []);
  return klavyeUst;
}

/**
 * Ortalanmış pencere için klavye kaçınması: kart ekranın ortasında SABİT durur; klavye kartın altını örtüyorsa
 * yalnız örtülen kadar (+ küçük pay) yukarı kayar, sığmıyorsa kart kalan alana sığacak kadar kısalır (gövde kayar).
 * `KeyboardAvoidingView` alanı klavye kadar küçültüp kartı yeniden ortaladığından, örtme olmasa da kartı yarım klavye
 * boyu yukarı itiyordu (cihazda görüldü). Kart konumu ekran koordinatıdır: kapsayıcı tam ekran olmalı
 * (Android'de `statusBarTranslucent`). Web'de klavye olayı yok; etkisizdir.
 */
export function useKlavyeKacinma(ustBosluk: number) {
  const klavyeUst = useKlavyeUst();
  const [kart, setKart] = useState<{ y: number; h: number } | null>(null);

  const onLayout = (e: LayoutChangeEvent) => {
    const { y, height } = e.nativeEvent.layout;
    setKart((onceki) => (onceki && onceki.y === y && onceki.h === height ? onceki : { y, h: height }));
  };

  if (klavyeUst === null) return { onLayout, stil: null };
  const alanAlt = klavyeUst - PAY;
  const sigan = Math.max(alanAlt - ustBosluk, 160);
  const kayma = kart ? Math.max(0, kart.y + kart.h - alanAlt) : 0;
  return { onLayout, stil: { maxHeight: sigan, transform: [{ translateY: -kayma }] } };
}

/**
 * Alt sayfa (bottom sheet) için: sayfa klavyenin hemen üstüne oturur. Kapsayıcı tam ekran olmalı; kapsayıcının
 * yüksekliği onLayout ile ölçülür, klavyenin kapladığı kısım alt boşluk olur, sayfa kalan alana sığacak kadar kısalır.
 */
export function useKlavyeUstuSayfa(ustBosluk: number) {
  const klavyeUst = useKlavyeUst();
  const [yukseklik, setYukseklik] = useState(0);
  const onLayout = (e: LayoutChangeEvent) => setYukseklik(e.nativeEvent.layout.height);
  if (klavyeUst === null || yukseklik === 0) return { onLayout, kapStili: null, sayfaStili: null };
  const alt = Math.max(0, yukseklik - klavyeUst);
  const sigan = Math.max(klavyeUst - ustBosluk, 200);
  return { onLayout, kapStili: { paddingBottom: alt }, sayfaStili: { maxHeight: sigan, minHeight: Math.min(380, sigan) } };
}
