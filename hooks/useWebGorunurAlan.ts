import { useEffect, useState } from 'react';
import { Platform } from 'react-native';

const KAPALI = { ust: 0, alt: 0 };

/**
 * Telefon tarayıcısında ekran klavyesinin örttüğü pay. Tarayıcı klavye açılınca sabit
 * konumlu pencereyi daraltmaz, `KeyboardAvoidingView` de web'de iş yapmaz; ortadaki kutu
 * klavyenin altında kalır. Yerelde her zaman 0 (orada `KeyboardAvoidingView` çalışır).
 */
export function useWebGorunurAlan(etkin: boolean) {
  const [pay, setPay] = useState(KAPALI);

  useEffect(() => {
    const alan = Platform.OS === 'web' && etkin ? window.visualViewport : null;
    if (!alan) {
      setPay(KAPALI);
      return;
    }
    const olc = () => {
      // İki parmakla yakınlaştırma da görünür alanı küçültür; o klavye değildir.
      const yakin = alan.scale > 1.01;
      const ust = yakin ? 0 : Math.max(0, Math.round(alan.offsetTop));
      const alt = yakin ? 0 : Math.max(0, Math.round(window.innerHeight - alan.height - alan.offsetTop));
      setPay((o) => (o.ust === ust && o.alt === alt ? o : { ust, alt }));
    };
    olc();
    alan.addEventListener('resize', olc);
    alan.addEventListener('scroll', olc);
    return () => {
      alan.removeEventListener('resize', olc);
      alan.removeEventListener('scroll', olc);
    };
  }, [etkin]);

  return pay;
}
