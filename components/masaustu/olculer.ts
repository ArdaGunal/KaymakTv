import { useWindowDimensions } from 'react-native';

/** Üst çubuğun yüksekliği (alt çizgisi dahil). */
export const UST_CUBUK = 72;
/** Üst çubuk ve bütün sekmeler aynı kenardan başlar. */
export const SAYFA_GENISLIGI = 1520;
export const SAYFA_KENARI = 40;
/** Kaydırma çubuğunun eni: üst çubuk da bu kadar pay bırakır, sayfayla aynı hizada kalır. */
export const KAYDIRMA_ENI = 10;
/** Afişler arası boşluk. */
export const ARALIK = 22;

/** Masaüstünün ek tonları; zemin, düğme ve kenarlar `MOBILE_PALETTE`'ten gelir. */
export const TON = {
  cubuk: '#0A1825',
  kart: '#152A3D',
  kartUst: '#1A3349',
  cizgi: '#6BAAE0',
  parlak: '#F8FAFC',
  ikincil: '#CBD5E1',
  sakin: '#B4C3D0',
} as const;

/** Genişliğe göre yan yana afiş sayısı. */
export const afisSutunu = (genislik: number): number => (genislik >= 1700 ? 7 : genislik >= 1280 ? 6 : 5);
/** Genişliğe göre yan yana yatay kart sayısı (Aktif İzlenenler). */
export const yatayKartSutunu = (genislik: number): number => (genislik >= 1400 ? 4 : 3);

/** Izgaradaki bir kartın tam piksel eni. */
export const kartEni = (genislik: number, sutun: number): number =>
  Math.floor((Math.min(genislik - KAYDIRMA_ENI, SAYFA_GENISLIGI) - 2 * SAYFA_KENARI - (sutun - 1) * ARALIK) / sutun);

export const useKartSutunu = (yatay = false): number => {
  const { width } = useWindowDimensions();
  return yatay ? yatayKartSutunu(width) : afisSutunu(width);
};
