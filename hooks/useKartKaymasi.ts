import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, Platform } from 'react-native';
import { hareketAzaltilsinMi } from '../utils/hareketAzalt';
import { KAYMA_MS, VURGU_SONME_MS, kaymaHesapla, type Tasinan } from '../utils/kartSirasi';

export interface Kayma {
  /** Satır → eski yerinin yeni yerine uzaklığı (px). */
  farklar: Map<string, number>;
  yukselen: Set<string>;
  /** 0 → 1: eski yerden yeni yere. */
  ilerleyis: Animated.Value;
  /** 1 → 0: yukarı çıkan kartın parlak kenarı. */
  vurgu: Animated.Value;
}

export type SatirOlc = (satir: string, boy: number) => void;

/**
 * Telefon listesinde (SectionList) kartların yeni yerlerine kayması. `LayoutAnimation`
 * listenin hücre yönetimiyle çakıştığı için kullanılmaz: satırlar yeni yerlerine
 * konur, `translateY` ile eski yerlerinden başlatılır.
 */
export function useKartKaymasi(satirlar: string[], tasinan: Tasinan | null) {
  const olculer = useRef(new Map<string, number>()).current;
  const ekrandaki = useRef(satirlar);
  const son = useRef<Kayma | null>(null);
  const [biten, setBiten] = useState<Kayma | null>(null);

  const yeni = useMemo<Kayma | null>(() => {
    if (!tasinan) return null;
    return {
      farklar: hareketAzaltilsinMi() ? new Map() : kaymaHesapla(ekrandaki.current, satirlar, (s) => olculer.get(s)),
      yukselen: new Set(tasinan.ids.map(String)),
      ilerleyis: new Animated.Value(0),
      vurgu: new Animated.Value(1),
    };
    // Olay başına bir kez: satırlar olayla aynı çizimde gelir.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tasinan]);
  // Kayma sürerken liste yeniden çizilirse (arka plan tazelemesi) yarıda kesilmez.
  const etkin = yeni ?? son.current;

  useEffect(() => { ekrandaki.current = satirlar; }, [satirlar]);

  useLayoutEffect(() => {
    if (!yeni) return;
    son.current = yeni;
    const useNativeDriver = Platform.OS !== 'web';
    Animated.sequence([
      Animated.timing(yeni.ilerleyis, { toValue: 1, duration: KAYMA_MS, easing: Easing.inOut(Easing.cubic), useNativeDriver }),
      Animated.timing(yeni.vurgu, { toValue: 0, duration: VURGU_SONME_MS, useNativeDriver }),
    ]).start(() => {
      if (son.current === yeni) son.current = null;
      setBiten(yeni);
    });
  }, [yeni]);

  const olc = useCallback<SatirOlc>((satir, boy) => { olculer.set(satir, boy); }, [olculer]);

  const kayma = etkin === biten ? null : etkin;
  /** `KaymaContext` değeri: yalnız kayma başlayınca ve bitince değişir. */
  const hucreler = useMemo(() => ({ kayma, olc }), [kayma, olc]);
  return hucreler;
}
