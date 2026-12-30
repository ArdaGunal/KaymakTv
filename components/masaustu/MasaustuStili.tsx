import React from 'react';
import { MOBILE_PALETTE as p } from '../../constants/mobilePalette';
import { KAYDIRMA_ENI, TON } from './olculer';

/**
 * Masaüstü webin fare ve klavye davranışı. React Native Web `:hover` yazamıyor; fareyi JS
 * olaylarıyla izlemek de yanlış: işaretlenen kart kalkınca farenin altına gelen kart «üzerinde»
 * sayılmıyordu (`WEB-KART-FARE`). Tarayıcının kendi `:hover`'ı bunu bilir.
 *
 * Dokunmatik ekranda ya da faresiz cihazda düğmeler hep görünür; karar genişliğe göre verilmez.
 */
const CSS = `
[data-kt-menu] { color: ${TON.sakin}; transition: background-color .15s; }
[data-kt-menu]:hover { color: ${TON.parlak}; background-color: rgba(255,255,255,.06); }
[data-kt-menu][aria-current="page"] { color: ${TON.parlak}; background-color: rgba(15,74,128,.55); border-color: rgba(107,170,224,.35); }
[data-kt-giris]:hover { background-color: #145A9A; }
[data-kt-profil]:hover { border-color: ${p.steel}; }
[data-kt-arama]:focus-within { border-color: ${TON.cizgi}; }
[data-kt-masaustu] :is(a, [role="button"], [role="tab"], [tabindex="0"]):focus-visible { outline: 2px solid ${p.steel}; outline-offset: 2px; }
[data-kt-kart] [data-kt-ust] { opacity: 0; transition: opacity .15s; }
[data-kt-kart]:hover [data-kt-ust] { opacity: 1; }
[data-kt-kart]:has(:focus-visible) [data-kt-ust] { opacity: 1; }
[data-kt-kart]:hover [data-kart-kenar] { box-shadow: 0 0 0 2px ${p.steel}; }
[data-kt-kart]:has(a:focus-visible) [data-kart-kenar] { box-shadow: 0 0 0 2px ${p.steel}; }
[data-kt-kart]:hover [data-kt-yuzey] { background-color: ${TON.kartUst}; }
[data-kt-tik] > * { transition: background-color .15s; }
[data-kt-tik] > *:hover { background-color: ${p.primary} !important; border-color: #2B6BA6 !important; }
[data-kt-satir] { transition: background-color .15s; }
[data-kt-satir]:hover { background-color: ${TON.kartUst}; }
[data-kt-ok]:hover { background-color: ${p.primary}; }
[data-kt-baglanti]:hover { color: ${TON.parlak}; }
[data-kt-kayan]::-webkit-scrollbar { display: none; }
[data-kt-kaydirma] { scrollbar-gutter: stable; }
::-webkit-scrollbar { width: ${KAYDIRMA_ENI}px; height: ${KAYDIRMA_ENI}px; }
::-webkit-scrollbar-track, ::-webkit-scrollbar-corner { background: transparent; }
::-webkit-scrollbar-thumb { background-color: #2B4459; border: 2px solid transparent; background-clip: padding-box; border-radius: 8px; }
::-webkit-scrollbar-thumb:hover { background-color: #3D5C76; }
@supports not selector(::-webkit-scrollbar) { * { scrollbar-width: thin; scrollbar-color: #2B4459 transparent; } }
@media (any-pointer: coarse), (hover: none) { [data-kt-kart] [data-kt-ust="dugme"] { opacity: 1; } }
@media (prefers-reduced-motion: reduce) { [data-kt-kart] [data-kt-ust], [data-kt-satir], [data-kt-menu], [data-kt-tik] > * { transition: none; } }
`;

export default function MasaustuStili() {
  return <style href="kt-masaustu" precedence="default">{CSS}</style>;
}

/** `data-kt-*` işaretleri (React Native Web `dataSet`). */
export const isaret = (alanlar: Record<string, string>): object => ({ dataSet: alanlar });
