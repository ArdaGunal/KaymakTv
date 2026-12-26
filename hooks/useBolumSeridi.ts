import { useEffect, useRef, useState } from 'react';
import { Animated, Platform } from 'react-native';
import { oturumKusagi } from '../services/auth/sessionEpoch';
import { useBolumSeridiStore, type SeritKaydi } from '../store/bolumSeridiStore';
import { hareketAzaltilsinMi } from '../utils/hareketAzalt';

const GIRIS_MS = 200;
const CIKIS_MS = 160;

/** Yayınlanmamış bölümün geri sayım kartı (Yaklaşanlar) aynı dizinin şeridini göstermez. */
export const seritUygunMu = (yayinMs: number | null | undefined): boolean => !yayinMs || yayinMs <= Date.now();

/**
 * Kartın bölüm şeridi: çizilecek kayıt ve 0→1 açılış değeri. Şerit kapanırken
 * son kayıt çıkış animasyonu bitene kadar tutulur. Kart başka diziye geçerse,
 * hesap değişirse ya da `acik` kapanırsa (bitiş anı) bekletmeden kaybolur.
 */
export function useBolumSeridi(id: number | undefined, acik: boolean) {
  const kayit = useBolumSeridiStore((s) => (acik && id ? s.kayitlar[id] : undefined));
  const ilerleyis = useRef(new Animated.Value(kayit ? 1 : 0)).current;
  const [son, setSon] = useState<SeritKaydi | null>(kayit ?? null);
  const gecerli = (k: SeritKaydi | null) => (acik && k && k.id === id && k.kusak === oturumKusagi() ? k : null);

  useEffect(() => {
    if (kayit) setSon(kayit);
    else if (!gecerli(son)) {
      ilerleyis.setValue(0);
      if (son) setSon(null);
      return;
    }
    const hedef = kayit ? 1 : 0;
    const animasyon = Animated.timing(ilerleyis, {
      toValue: hedef,
      duration: hareketAzaltilsinMi() ? 0 : kayit ? GIRIS_MS : CIKIS_MS,
      useNativeDriver: Platform.OS !== 'web',
    });
    animasyon.start(({ finished }) => { if (finished && !hedef) setSon(null); });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kayit, id, acik]);

  return { serit: kayit ?? gecerli(son), ilerleyis };
}
