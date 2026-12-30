import { useWindowDimensions } from 'react-native';

/** Üst çubuğun yüksekliği (alt çizgisi dahil). */
export const UST_CUBUK = 72;
/** Üst çubuk, Diziler ve Filmler aynı kenardan başlar. */
export const SAYFA_GENISLIGI = 1520;
export const SAYFA_KENARI = 40;
/** Afişler arası boşluk. */
export const ARALIK = 22;

/** Genişliğe göre yan yana afiş sayısı. */
export const afisSutunu = (genislik: number): number => (genislik >= 1700 ? 7 : genislik >= 1280 ? 6 : 5);

export const useAfisSutunu = (): number => afisSutunu(useWindowDimensions().width);
