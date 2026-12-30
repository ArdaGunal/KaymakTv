type Nesne = Record<string, unknown>;

/** Aynı değer ya da öğeleri aynı liste (`tags` her hesapta yeni dizi olarak geliyor). */
const ayniDeger = (a: unknown, b: unknown): boolean =>
  Object.is(a, b)
  || (Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((x, i) => Object.is(x, b[i])));

const yuzeyselAyni = (a: Nesne, b: Nesne, atla?: string): boolean => {
  const anahtarlar = Object.keys(a);
  return anahtarlar.length === Object.keys(b).length
    && anahtarlar.every((k) => k === atla || (k in b && ayniDeger(a[k], b[k])));
};

/**
 * Kartın `memo` karşılaştırması. Takip hesabı her işaretlemede bütün kartları yeni nesne olarak
 * üretiyor; içeriği aynı kalan yüzlerce kart yeniden çizilmesin diye `data` alan alan karşılaştırılır.
 */
export const ayniKart = (a: { data: object }, b: { data: object }): boolean =>
  yuzeyselAyni(a as Nesne, b as Nesne, 'data') && yuzeyselAyni(a.data as Nesne, b.data as Nesne);
