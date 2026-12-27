import { spoilerMaskele } from '../../../utils/spoiler';

/** Akış kartındaki yazı bu kadar karakteri ya da satırı geçince 4 satıra kesilir, «Devamını gör» çıkar. */
export const NOT_KARAKTER_SINIRI = 220;
export const NOT_SATIR_SINIRI = 4;

/**
 * K-91 · Uzun yazı yalnız karakterle değil satırla da ölçülür (26 kısa satır bütün ekranı kaplıyordu); inceleme
 * kartıyla (`IncelemeKarti`) aynı mantık. Ölçü spoiler maskesinden geçmiş metinde; sondaki boş satırlar sayılmaz.
 */
export function notUzunMu(not: string): boolean {
  const maskeli = spoilerMaskele(not);
  if (maskeli.length > NOT_KARAKTER_SINIRI) return true;
  return maskeli.replace(/\s+$/, '').split('\n').length > NOT_SATIR_SINIRI;
}
