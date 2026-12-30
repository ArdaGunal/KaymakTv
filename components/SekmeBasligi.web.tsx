import { useEffect } from 'react';
import { useIsFocused } from '@react-navigation/native';

/**
 * Tarayıcı sekmesinde «Dark · KaymakTV» yazar. Altta bağlı duran sayfalar karışmasın diye yalnız
 * odaktaki ekran yazar; ekrandan çıkınca ad geri alınır (başlığı olmayan sayfada eskisi kalmaz).
 */
export default function SekmeBasligi({ ad }: { ad?: string }) {
  const odakta = useIsFocused();
  useEffect(() => {
    if (!odakta || !ad) return undefined;
    const baslik = `${ad} · KaymakTV`;
    document.title = baslik;
    return () => { if (document.title === baslik) document.title = 'KaymakTV'; };
  }, [odakta, ad]);
  return null;
}
