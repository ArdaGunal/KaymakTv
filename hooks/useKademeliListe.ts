import { useCallback, useState } from 'react';

/**
 * Uzun listeyi parça parça çizer: yüzlerce afiş aynı anda istenmesin. `dahaCiz` kaydırma
 * sona yaklaşınca çağrılır. Bir kez çizilen kart geri alınmaz (kaydırma yeri korunur).
 */
export function useKademeliListe<T>(liste: readonly T[], ilk: number, adim: number) {
  const [adet, setAdet] = useState(ilk);
  const sinir = Math.max(adet, ilk);
  const dahaCiz = useCallback(() => setAdet((a) => Math.max(a, ilk) + adim), [ilk, adim]);
  return { gorunen: liste.length > sinir ? liste.slice(0, sinir) : liste, dahasiVar: liste.length > sinir, dahaCiz };
}
