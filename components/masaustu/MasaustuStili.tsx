import React from 'react';
import { MOBILE_PALETTE as p } from '../../constants/mobilePalette';

/**
 * Masaüstü webin fare ve klavye davranışı. React Native Web `:hover` yazamıyor; fareyi JS
 * olaylarıyla izlemek de yanlış: işaretlenen kart kalkınca farenin altına gelen kart «üzerinde»
 * sayılmıyordu (`WEB-KART-FARE`). Tarayıcının kendi `:hover`'ı bunu bilir.
 *
 * Dokunmatik ekranda ya da faresiz cihazda düğmeler hep görünür; karar genişliğe göre verilmez.
 */
const CSS = `
[data-kt-menu] { color: ${p.mutedDeep}; }
[data-kt-menu]:hover { color: ${p.body}; }
[data-kt-menu][aria-current="page"] { color: ${p.text}; }
[data-kt-masaustu] :is(a, [role="button"], [role="tab"], [tabindex="0"]):focus-visible { outline: 2px solid ${p.steel}; outline-offset: 2px; }
[data-kt-kart] [data-kt-ust] { opacity: 0; transition: opacity .15s; }
[data-kt-kart]:hover [data-kt-ust] { opacity: 1; }
[data-kt-kart]:has(:focus-visible) [data-kt-ust] { opacity: 1; }
[data-kt-kart]:hover [data-kt-dinlenme] { opacity: 0; }
[data-kt-kart]:has(:focus-visible) [data-kt-dinlenme] { opacity: 0; }
[data-kt-kart]:hover [data-kart-kenar] { box-shadow: 0 0 0 2px ${p.steel}; }
[data-kt-kart]:has(> a:focus-visible) [data-kart-kenar] { box-shadow: 0 0 0 2px ${p.steel}; }
[data-kt-satir] { transition: background-color .15s; }
[data-kt-satir]:hover { background-color: #192937; }
[data-kt-ok]:hover { background-color: ${p.primary}; }
[data-kt-baglanti]:hover { color: ${p.text}; }
[data-kt-kayan]::-webkit-scrollbar { display: none; }
@media (any-pointer: coarse), (hover: none) { [data-kt-kart] [data-kt-ust="dugme"] { opacity: 1; } }
@media (prefers-reduced-motion: reduce) { [data-kt-kart] [data-kt-ust], [data-kt-satir] { transition: none; } }
`;

export default function MasaustuStili() {
  return <style href="kt-masaustu" precedence="default">{CSS}</style>;
}

/** `data-kt-*` işaretleri (React Native Web `dataSet`). */
export const isaret = (alanlar: Record<string, string>): object => ({ dataSet: alanlar });
