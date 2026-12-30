import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { NativeScrollEvent, NativeSyntheticEvent, ScrollView } from 'react-native';

/** Bu kadar aşağı inilince «yukarı çık» düğmesi belirir. */
const YUKARI_ESIGI = 900;

/** Tek kaydırma kutusunu paylaşan sekmelerde her sekmenin yerini saklar, dönünce geri açar. */
export function useSekmeYeri(sekme: string) {
  const ref = useRef<ScrollView>(null);
  const yerler = useRef<Record<string, number>>({});
  const suanki = useRef(sekme);
  const [asagida, setAsagida] = useState(false);

  useLayoutEffect(() => {
    if (suanki.current === sekme) return;
    suanki.current = sekme;
    ref.current?.scrollTo({ y: yerler.current[sekme] ?? 0, animated: false });
  }, [sekme]);
  useEffect(() => setAsagida((yerler.current[sekme] ?? 0) > YUKARI_ESIGI), [sekme]);

  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const y = e.nativeEvent.contentOffset.y;
    yerler.current[suanki.current] = y;
    setAsagida(y > YUKARI_ESIGI);
  };
  const basaDon = () => ref.current?.scrollTo({ y: 0, animated: true });
  return { ref, onScroll, asagida, basaDon };
}
