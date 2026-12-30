import { useEffect, useRef, type RefObject } from 'react';
import type { View } from 'react-native';

/**
 * Öğe, kaydırılan sayfanın görünen bölümüne `pay` piksel kalınca `onYaklas` çağırır (yalnız web).
 * Gözcünün kökü sayfanın kaydırma kutusudur (`ktKaydirma`): kök tarayıcı penceresi olsaydı pay,
 * kutunun kenarında kesildiği için hiç işlemezdi.
 */
export function useEkranaYaklas(ref: RefObject<View | null>, pay: number, onYaklas: () => void, acik = true) {
  const sonCagri = useRef(onYaklas);
  sonCagri.current = onYaklas;
  useEffect(() => {
    const oge = ref.current as unknown as Element | null;
    if (!acik || !oge) return undefined;
    const gozcu = new IntersectionObserver(
      (kayitlar) => { if (kayitlar.some((k) => k.isIntersecting)) sonCagri.current(); },
      { root: oge.closest('[data-kt-kaydirma]'), rootMargin: `${pay}px 0px` }
    );
    gozcu.observe(oge);
    return () => gozcu.disconnect();
  }, [ref, pay, acik]);
}
