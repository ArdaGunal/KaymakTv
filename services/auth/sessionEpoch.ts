type Dinleyici = () => void;

let kusak = 0;
const kusakDinleyicileri = new Set<Dinleyici>();
export const oturumKusagi = (): number => kusak;
/** Senkron — `removeKeys`in ilk satırı; ondan sonra çözülen eski istekler hiçbir şey yazmaz. */
export function oturumKusaginiIlerlet(): void {
  kusak++;
  for (const dinleyici of kusakDinleyicileri) dinleyici();
}

export function onOturumKusagiDegisti(dinleyici: Dinleyici): () => void {
  kusakDinleyicileri.add(dinleyici);
  return () => { kusakDinleyicileri.delete(dinleyici); };
}

