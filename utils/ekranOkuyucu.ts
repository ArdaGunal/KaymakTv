import { AccessibilityInfo, Platform } from 'react-native';
import { onOturumKusagiDegisti } from '../services/auth/sessionEpoch';

/** Peş peşe işlemler tek duyuruda birleşsin: son işlemden bu kadar sonra okunur. */
export const DUYURU_BEKLEME_MS = 1000;

const bekleyenler = new Map<string, ReturnType<typeof setTimeout>>();
let webBolgesi: any = null;

/** react-native-web'de `announceForAccessibility` boştur; gizli bir `aria-live` bölgesi kullanılır. */
function webdeDuyur(metin: string) {
  if (typeof document === 'undefined') return;
  if (!webBolgesi) {
    webBolgesi = document.createElement('div');
    webBolgesi.setAttribute('aria-live', 'polite');
    webBolgesi.style.cssText = 'position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap';
    document.body.appendChild(webBolgesi);
  }
  webBolgesi.textContent = '';
  setTimeout(() => { webBolgesi.textContent = metin; }, 50);
}

export function duyuruyuIptal(anahtar: string) {
  clearTimeout(bekleyenler.get(anahtar));
  bekleyenler.delete(anahtar);
}

/** Aynı anahtarla gelen yeni metin öncekinin yerine geçer; yalnız sonuncusu okunur. */
export function duyuruyuPlanla(anahtar: string, metin: string) {
  duyuruyuIptal(anahtar);
  bekleyenler.set(anahtar, setTimeout(() => {
    bekleyenler.delete(anahtar);
    if (Platform.OS === 'web') webdeDuyur(metin);
    else AccessibilityInfo.announceForAccessibility(metin);
  }, DUYURU_BEKLEME_MS));
}

onOturumKusagiDegisti(() => { for (const a of [...bekleyenler.keys()]) duyuruyuIptal(a); });
